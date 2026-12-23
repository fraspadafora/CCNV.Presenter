'use strict';
/* Thread NDI: riceve i fotogrammi delle finestre invisibili e l'audio, e li spedisce in rete
   a ritmo costante (ripete l'ultimo fotogramma quando l'immagine è ferma). */
const { parentPort, workerData } = require('worker_threads');
const ndi = require('./ndi');

const srcs = new Map();   // nome sorgente → { sender, frame, w, h, alpha, fps, next, sent, audioSent }
const post = m => parentPort.postMessage(m);

function lib() {
  if (ndi.load(workerData.libs || [])) return true;
  post({ t: 'error', msg: ndi.error() });
  return false;
}

/* Chromium consegna i pixel con l'alfa già moltiplicato; NDI vuole i colori pieni con l'alfa a parte. */
/* ritaglia (o completa con nero trasparente) l'immagine alla misura giusta, tenendo l'angolo in alto a sinistra */
function fit(src, w, h, W, H) {
  const out = Buffer.alloc(W * H * 4), row = Math.min(w, W) * 4;
  for (let y = 0; y < Math.min(h, H); y++) src.copy(out, y * W * 4, y * w * 4, y * w * 4 + row);
  return out;
}
function unpremultiply(buf) {
  const px = new Uint32Array(buf.buffer, buf.byteOffset, buf.byteLength >> 2);
  for (let i = 0; i < px.length; i++) {
    const v = px[i], a = v >>> 24;
    if (a === 0 || a === 255) continue;
    const k = 255 / a;
    const b = Math.min(255, Math.round((v & 255) * k)), g = Math.min(255, Math.round(((v >>> 8) & 255) * k)), r = Math.min(255, Math.round(((v >>> 16) & 255) * k));
    px[i] = ((a << 24) | (r << 16) | (g << 8) | b) >>> 0;
  }
}

function open(m) {
  if (srcs.has(m.id)) close(m.id);
  if (!lib()) return;
  let sender;
  try { sender = new ndi.Sender(m.name, { libs: workerData.libs, clockVideo: false }); }
  catch (e) {
    const tries = (m.tries || 0) + 1;
    if (tries <= 5) { post({ t: 'log', msg: 'NDI non ha ancora creato "' + m.name + '": riprovo (' + tries + ')' }); setTimeout(() => { if (!srcs.has(m.id) && !closed.has(m.id)) open(Object.assign({}, m, { tries: tries })); }, 2000); return; }
    post({ t: 'error', msg: String(e && e.message || e) }); return;
  }
  closed.delete(m.id);
  srcs.set(m.id, { sender: sender, name: m.name, frame: null, w: 0, h: 0, alpha: !!m.alpha, fps: m.fps || 30, next: 0, sent: 0, audioSent: 0, at: Date.now(), gaps: [], fresh: 0 });
  post({ t: 'open', id: m.id, name: m.name, version: ndi.version(), from: ndi.from() });
}
const closed = new Set();
function close(id) {
  closed.add(id);
  const s = srcs.get(id);
  if (!s) return;
  srcs.delete(id);
  s.sender.destroy();
}

parentPort.on('message', m => {
  if (m.t === 'open') { closed.delete(m.id); open(m); }
  else if (m.t === 'close') close(m.id);
  else if (m.t === 'frame') {
    const s = srcs.get(m.id); if (!s) return;
    let buf = Buffer.from(m.buf), w = m.w, h = m.h, stride = w * 4;
    if (w >= 1920 && h >= 1080) { w = 1920; h = 1080; }                   // più grande (1924×1086 su Windows): basta il passo di riga, niente copia
    else if (w >= 1800 && h >= 1000) { buf = fit(buf, w, h, 1920, 1080); w = 1920; h = 1080; stride = w * 4; }
    if (s.alpha) unpremultiply(buf);
    if (workerData.numlog) {        // solo per le prove: numero del fotogramma scritto nel video di prova
      let n = 0; for (let b = 0; b < 11; b++) { const x = (b + 1) * 160 + 80; if (buf[540 * stride + x * 4 + 1] > 128) n |= 1 << b; }
      require('fs').appendFileSync(workerData.numlog, performance.now().toFixed(3) + ' ' + n + '\n');
    }
    /* il fotogramma nuovo parte subito, appena arriva: nessuno si perde e non dipende dalla precisione del timer
       (su Windows il timer va a passi di circa 15 ms: una coda a ritmo fisso restava indietro e buttava fotogrammi) */
    s.frame = { buf: buf, w: w, h: h, stride: stride };
    sendFrame(s, s.frame, true);
    if (workerData.debug) { let nz = 0; for (let i = 3; i < buf.length; i += 4 * 97) if (buf[i]) nz++; s.nz = nz; s.frames = (s.frames || 0) + 1; }
  } else if (m.t === 'audio') {
    const s = srcs.get(m.id); if (!s) return;
    const f = m.buf instanceof Float32Array ? m.buf : new Float32Array(m.buf);
    const n = f.length >> 1, pl = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { pl[i] = f[2 * i]; pl[n + i] = f[2 * i + 1]; }
    try { s.sender.audio(pl, 2, n, m.rate || 48000); s.audioSent += n; } catch (e) {}
  } else if (m.t === 'sveglia') { const s = srcs.get(m.id); if (s) s.lastNew = 0;      // la pausa non conta come un buco
  } else if (m.t === 'stop') {
    srcs.forEach((s, id) => close(id));
    process.exit(0);
  }
});

function sendFrame(s, f, fresh) {
  const now = performance.now();
  try { s.sender.video(f.buf, f.w, f.h, s.alpha, s.fps, 1, f.stride); s.sent++; } catch (e) {}
  if (fresh) { if (s.lastNew) s.gaps.push(now - s.lastNew); s.lastNew = now; s.fresh++; }
  s.lastSend = now;
}
/* ritmo costante: ogni sorgente manda l'ultimo fotogramma alla sua frequenza */
function tick() {
  const now = performance.now();
  let wait = 20;
  srcs.forEach(s => {
    const per = 1000 / s.fps;
    if (!s.next) s.next = now;
    if (now >= s.next) {
      /* immagine ferma: ripeto l'ultimo fotogramma solo due volte al secondo (la compressione NDI costa cara,
         chi riceve tiene comunque l'ultimo fotogramma) */
      if (s.frame && now - (s.lastSend || 0) >= 500) sendFrame(s, s.frame, false);
      s.next += per;
      if (now - s.next > per * 3) s.next = now + per;           // dopo un blocco non recupera a raffica
    }
    wait = Math.min(wait, Math.max(0, s.next - performance.now()));
  });
  setTimeout(tick, Math.max(1, Math.floor(wait)));
}
tick();

/* ogni 30 s, se sono passati fotogrammi nuovi (un video), una riga nel registro per capire se l'immagine scorre regolare */
setInterval(() => {
  srcs.forEach(s => {
    const g = s.gaps; s.gaps = [];
    if (g.length < 30) return;
    const per = 1000 / s.fps, big = g.filter(x => x > per * 1.5).length, mean = g.reduce((a, b) => a + b, 0) / g.length;
    const dev = Math.sqrt(g.reduce((a, b) => a + (b - mean) * (b - mean), 0) / g.length);
    post({ t: 'log', msg: s.name + ': ' + (1000 / mean).toFixed(1).replace('.', ',') + ' fotogrammi nuovi al secondo, buchi oltre ' + Math.round(per * 1.5) + ' ms: ' + big +
      ', irregolarità ' + dev.toFixed(1).replace('.', ',') + ' ms' });
  });
}, 30000);

/* chi riceve: controllato spesso, così quando vMix si collega l'immagine riparte subito */
setInterval(() => {
  srcs.forEach((s, id) => { const n = s.sender.connections(); if (n !== s.conns) { s.conns = n; post({ t: 'conns', id: id, n: n }); } });
}, 300);

setInterval(() => {
  const st = [];
  srcs.forEach((s, id) => { st.push({ id: id, name: s.name, conns: s.sender.connections(), sent: s.sent, audio: s.audioSent, w: s.frame ? s.frame.w : 0, h: s.frame ? s.frame.h : 0, nz: s.nz, frames: s.frames, fresh: s.fresh }); });
  post({ t: 'stats', sources: st });
}, 2000);
