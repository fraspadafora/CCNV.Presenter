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
  srcs.set(m.id, { sender: sender, name: m.name, frame: null, w: 0, h: 0, alpha: !!m.alpha, fps: m.fps || 30, next: 0, sent: 0, audioSent: 0, at: Date.now() });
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
    s.frame = buf; s.w = w; s.h = h; s.stride = stride; s.fresh = true;
    if (workerData.debug) { let nz = 0; for (let i = 3; i < buf.length; i += 4 * 97) if (buf[i]) nz++; s.nz = nz; s.frames = (s.frames || 0) + 1; }
  } else if (m.t === 'audio') {
    const s = srcs.get(m.id); if (!s) return;
    const f = m.buf instanceof Float32Array ? m.buf : new Float32Array(m.buf);
    const n = f.length >> 1, pl = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { pl[i] = f[2 * i]; pl[n + i] = f[2 * i + 1]; }
    try { s.sender.audio(pl, 2, n, m.rate || 48000); s.audioSent += n; } catch (e) {}
  } else if (m.t === 'stop') {
    srcs.forEach((s, id) => close(id));
    process.exit(0);
  }
});

/* ritmo costante: ogni sorgente manda l'ultimo fotogramma alla sua frequenza */
function tick() {
  const now = performance.now();
  let wait = 20;
  srcs.forEach(s => {
    const per = 1000 / s.fps;
    if (!s.next) s.next = now;
    if (now >= s.next) {
      /* un fotogramma nuovo parte subito; se l'immagine è ferma lo ripeto solo due volte al secondo:
         la compressione NDI costa cara e chi riceve tiene comunque l'ultimo fotogramma */
      if (s.frame && (s.fresh || now - (s.lastSend || 0) >= 500)) {
        try { s.sender.video(s.frame, s.w, s.h, s.alpha, s.fps, 1, s.stride); s.sent++; } catch (e) {}
        s.fresh = false; s.lastSend = now;
      }
      s.next += per;
      if (now - s.next > per * 3) s.next = now + per;           // dopo un blocco non recupera a raffica
    }
    wait = Math.min(wait, Math.max(0, s.next - performance.now()));
  });
  setTimeout(tick, Math.max(1, Math.floor(wait)));
}
tick();

setInterval(() => {
  const st = [];
  srcs.forEach((s, id) => { st.push({ id: id, name: s.name, conns: s.sender.connections(), sent: s.sent, audio: s.audioSent, w: s.w, h: s.h, nz: s.nz, frames: s.frames }); });
  post({ t: 'stats', sources: st });
}, 2000);
