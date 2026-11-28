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
  catch (e) { post({ t: 'error', msg: String(e && e.message || e) }); return; }
  srcs.set(m.id, { sender: sender, name: m.name, frame: null, w: 0, h: 0, alpha: !!m.alpha, fps: m.fps || 30, next: 0, sent: 0, audioSent: 0, at: Date.now() });
  post({ t: 'open', id: m.id, name: m.name, version: ndi.version(), from: ndi.from() });
}
function close(id) {
  const s = srcs.get(id);
  if (!s) return;
  srcs.delete(id);
  s.sender.destroy();
}

parentPort.on('message', m => {
  if (m.t === 'open') open(m);
  else if (m.t === 'close') close(m.id);
  else if (m.t === 'frame') {
    const s = srcs.get(m.id); if (!s) return;
    const buf = Buffer.from(m.buf);
    if (s.alpha) unpremultiply(buf);
    s.frame = buf; s.w = m.w; s.h = m.h;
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
      if (s.frame) { try { s.sender.video(s.frame, s.w, s.h, s.alpha, s.fps, 1); s.sent++; } catch (e) {} }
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
