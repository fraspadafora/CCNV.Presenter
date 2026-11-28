'use strict';
/* Motore audio ASIO. Gira in un thread a parte dentro il processo audio di Proietta.
   Riceve il suono delle finestre (blocchi stereo a 32 bit), lo mescola e lo consegna
   alla scheda ASIO attraverso RtAudio (pacchetto audify). Corregge da solo la piccola
   differenza di velocità fra l'orologio del computer e quello di Dante. */
const { parentPort, workerData } = require('worker_threads');
const path = require('path');
const fs = require('fs');

const F32 = 0x10;
const APIS = { UNSPECIFIED: 0, MACOSX_CORE: 1, LINUX_ALSA: 2, UNIX_JACK: 3, LINUX_PULSE: 4, LINUX_OSS: 5, WINDOWS_ASIO: 6, WINDOWS_WASAPI: 7, WINDOWS_DS: 8, RTAUDIO_DUMMY: 9 };
const API = APIS[workerData.api] !== undefined ? APIS[workerData.api] : APIS.WINDOWS_ASIO;
const CAP = 1 << 15;                         // frame per sorgente (circa 0,7 s a 48 kHz)
const post = m => parentPort.postMessage(m);

let native = null, nativeErr = '';
function lib() {
  if (native || nativeErr) return native;
  try { native = require(path.join(workerData.dir || '', 'audify.node')); }
  catch (e) { nativeErr = String((e && e.message) || e); }
  return native;
}

function msgFor(e) {
  const s = String((e && e.message) || e || '');
  if (/single-threaded apartment/i.test(s)) return 'Il motore audio non riesce a preparare ASIO su questo computer (' + s + ').';
  if (/sample rate/i.test(s)) return 'Il driver ASIO non accetta la frequenza di campionamento. Controlla quella impostata per Dante Virtual Soundcard in Dante Controller.';
  if (/channel count|offset/i.test(s)) return 'Il driver ASIO non ha i canali scelti. Scegli un’altra coppia di canali.';
  if (/unable to load driver|driver .*error|error \(|not present|initialization/i.test(s)) return 'Il driver ASIO non si apre. Controlla che Dante Virtual Soundcard sia avviata in modalità ASIO e che nessun altro programma la stia usando.';
  return 'ASIO ha segnalato un errore: ' + s;
}

/* ---------- sorgenti: una per finestra di Proietta che manda suono ---------- */
const sources = new Map();
function src(id) {
  let s = sources.get(id);
  if (!s) { s = { buf: new Float32Array(CAP * 2), w: 0, r: 0, play: false, avg: 0, ratio: 1, under: 0, drop: 0 }; sources.set(id, s); }
  return s;
}
function target() { return dev ? Math.max(1536, dev.frameSize * 3) : 1536; }
function push(s, f) {
  const n = f.length >> 1;
  if (s.w - s.r + n > CAP - 8) { s.r = s.w - Math.min(target(), s.w - s.r); s.drop++; }   // troppo pieno: salta avanti
  for (let i = 0; i < n; i++) { const k = ((s.w + i) % CAP) * 2; s.buf[k] = f[2 * i]; s.buf[k + 1] = f[2 * i + 1]; }
  s.w += n;
}
function mix(n) {
  const out = new Float32Array(n * 2), T = target();
  for (const s of sources.values()) {
    const fill = s.w - s.r;
    if (!s.play) { if (fill < T) continue; s.play = true; s.avg = fill; }
    s.avg += (fill - s.avg) * 0.01;
    const ratio = 1 + Math.max(-0.004, Math.min(0.004, (s.avg - T) / T * 0.004));
    if (fill < n * ratio + 2) { s.play = false; s.under++; continue; }             // mancano dati: silenzio e si riparte
    let pos = s.r;
    for (let i = 0; i < n; i++) {
      const ip = Math.floor(pos), fr = pos - ip, a = (ip % CAP) * 2, b = ((ip + 1) % CAP) * 2, B = s.buf;
      out[2 * i] += B[a] + (B[b] - B[a]) * fr;
      out[2 * i + 1] += B[a + 1] + (B[b + 1] - B[a + 1]) * fr;
      pos += ratio;
    }
    s.r = pos; s.ratio = ratio;
  }
  for (let i = 0; i < out.length; i++) { const v = out[i]; if (v > 1) out[i] = 1; else if (v < -1) out[i] = -1; }
  return out;
}

/* ---------- dispositivo ---------- */
let dev = null, written = 0, consumed = 0, lastCb = 0, stallSaid = false, cache = [];
const queueLen = () => written - consumed;
function topUp() {
  if (!dev) return;
  const QN = dev.frameSize <= 256 ? 4 : 3;
  while (dev && queueLen() < QN) {
    const f = mix(dev.frameSize);
    try { dev.write(f); } catch (e) { post({ t: 'error', msg: msgFor(e), raw: String(e && e.message || e) }); return; }
    written++;
  }
}
function onFrame() { consumed++; lastCb = Date.now(); stallSaid = false; topUp(); }
function onErr(type, msg) { post({ t: type <= 1 ? 'log' : 'error', msg: type <= 1 ? 'avviso ASIO: ' + msg : msgFor(msg), raw: String(msg) }); }

function openReal(d) {
  const L = lib();
  if (!L) return { ok: false, err: 'Il componente ASIO non si carica su questo computer.', raw: nativeErr };
  let rt;
  try { rt = new L.RtAudio(API); } catch (e) { return { ok: false, err: msgFor(e), raw: String(e && e.message || e) }; }
  let list;
  try { list = rt.getDevices(); } catch (e) { return { ok: false, err: msgFor(e), raw: String(e && e.message || e) }; }
  const info = list.find(x => x.name === d.name && x.outputChannels > 0);
  if (!info) return { ok: false, err: 'Non trovo “' + d.name + '” fra i dispositivi ASIO. Controlla che Dante Virtual Soundcard sia avviata in modalità ASIO.' };
  if (d.first + 2 > info.outputChannels) return { ok: false, err: '“' + d.name + '” ha solo ' + info.outputChannels + ' canali in uscita: scegli un’altra coppia.' };
  const rates = [info.preferredSampleRate].concat(info.sampleRates || []).filter((x, i, a) => x && a.indexOf(x) === i);
  if (!rates.length) rates.push(48000);
  let last = null;
  for (const rate of rates) {
    try {
      const fsz = rt.openStream({ deviceId: info.id, nChannels: 2, firstChannel: d.first }, null, F32, rate,
        API === APIS.WINDOWS_ASIO ? 0 : 512, 'Proietta', null, onFrame, 0, onErr);
      dev = { rt: rt, name: d.name, first: d.first, rate: rate, frameSize: fsz, write: f => rt.write(Buffer.from(f.buffer, f.byteOffset, f.byteLength)) };
      break;
    } catch (e) { last = e; }
  }
  if (!dev) return { ok: false, err: msgFor(last), raw: String(last && last.message || last) };
  written = consumed = 0; lastCb = Date.now();
  topUp();
  try { rt.start(); } catch (e) { try { rt.closeStream(); } catch (_) {} dev = null; return { ok: false, err: msgFor(e), raw: String(e && e.message || e) }; }
  let lat = 0; try { lat = rt.getStreamLatency(); } catch (e) {}
  return { ok: true, rate: dev.rate, frameSize: dev.frameSize, latency: lat };
}

/* scheda finta per le prove: consuma i blocchi con il suo orologio e registra quello che "suona" */
const REC_S = 30;
function openFake(d) {
  const rate = 48000, frameSize = 256, speed = workerData.speed || 1;
  const rec = new Float32Array(rate * REC_S * 2);
  const q = [];
  dev = { fake: true, name: d.name, first: d.first, rate: rate, frameSize: frameSize, q: q, rec: rec, recN: 0, played: 0, under: 0, t0: process.hrtime.bigint(),
    write: f => q.push(f) };
  written = consumed = 0; lastCb = Date.now();
  topUp();
  dev.timer = setInterval(() => {
    if (!dev || !dev.fake) return;
    const due = Number(process.hrtime.bigint() - dev.t0) / 1e9 * rate * speed;
    while (dev && dev.played + frameSize <= due) {
      const f = q.shift();
      dev.played += frameSize;
      const at = dev.recN % (rate * REC_S);
      if (f) rec.set(f, at * 2); else { rec.fill(0, at * 2, at * 2 + frameSize * 2); dev.under++; }
      dev.recN += frameSize;
      if (f) onFrame();
    }
  }, 2);
  return { ok: true, rate: rate, frameSize: frameSize, latency: frameSize };
}
function dumpFake(file) {
  if (!dev || !dev.fake || !file) return { ok: false };
  const rate = dev.rate, total = Math.min(dev.recN, rate * REC_S), start = dev.recN - total;
  const pcm = new Int16Array(total * 2);
  for (let i = 0; i < total; i++) {
    const at = ((start + i) % (rate * REC_S)) * 2;
    pcm[2 * i] = Math.max(-32768, Math.min(32767, Math.round(dev.rec[at] * 32767)));
    pcm[2 * i + 1] = Math.max(-32768, Math.min(32767, Math.round(dev.rec[at + 1] * 32767)));
  }
  const h = Buffer.alloc(44), n = pcm.byteLength;
  h.write('RIFF', 0); h.writeUInt32LE(36 + n, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(n, 40);
  fs.writeFileSync(file, Buffer.concat([h, Buffer.from(pcm.buffer)]));
  return { ok: true, file: file, seconds: total / rate, deviceUnderruns: dev.under };
}

function close() {
  if (!dev) return;
  const d = dev; dev = null;
  if (d.fake) clearInterval(d.timer);
  else { try { d.rt.stop(); } catch (e) {} try { d.rt.closeStream(); } catch (e) {} }
  sources.forEach(s => { s.play = false; s.r = s.w; });
}
function list() {
  if (workerData.fake) return { ok: true, devices: [{ name: 'Dante Virtual Soundcard (prova)', out: 8, rate: 48000 }, { name: 'Scheda stereo (prova)', out: 2, rate: 48000 }] };
  if (dev) return { ok: true, devices: cache, cached: true };
  const L = lib();
  if (!L) return { ok: false, devices: [], err: 'Il componente ASIO non si carica su questo computer.', raw: nativeErr };
  try {
    const rt = new L.RtAudio(API);
    cache = rt.getDevices().filter(x => x.outputChannels > 0).map(x => ({ name: x.name, out: x.outputChannels, rate: x.preferredSampleRate }));
    return { ok: true, devices: cache };
  } catch (e) { return { ok: false, devices: [], err: msgFor(e), raw: String(e && e.message || e) }; }
}

parentPort.on('message', m => {
  if (m.t === 'pcm') {
    if (!dev) return;
    const f = m.buf instanceof Float32Array ? m.buf : new Float32Array(m.buf.buffer || m.buf, m.buf.byteOffset || 0, (m.buf.byteLength || m.buf.length * 4) >> 2);
    push(src(m.id), f);
    return;
  }
  if (m.t === 'end') { sources.delete(m.id); return; }
  let r;
  if (m.t === 'list') r = list();
  else if (m.t === 'open') {
    const d = { name: String(m.dev && m.dev.name || ''), first: Math.max(0, m.dev && m.dev.first | 0) };
    if (dev && dev.name === d.name && dev.first === d.first) r = { ok: true, rate: dev.rate, frameSize: dev.frameSize, same: true };
    else { close(); r = workerData.fake ? openFake(d) : openReal(d); }
  }
  else if (m.t === 'close') { close(); r = { ok: true }; }
  else if (m.t === 'dump') r = dumpFake(m.file || workerData.wav);
  else r = { ok: false, err: 'richiesta sconosciuta' };
  post(Object.assign({ id: m.id }, r));
});

/* controlli periodici: statistiche e blocco del driver */
setInterval(() => {
  if (!dev) return;
  if (Date.now() - lastCb > 1000 && queueLen() > 0) {
    if (!stallSaid) { stallSaid = true; post({ t: 'log', msg: 'la scheda non chiede audio da più di un secondo' }); }
    if (!dev.fake) { try { dev.rt.clearOutputQueue(); } catch (e) {} }
    written = consumed; topUp();
  }
  const ss = []; sources.forEach((s, id) => ss.push({ id: id, fill: Math.round(s.w - s.r), ratio: +s.ratio.toFixed(5), play: s.play, under: s.under, drop: s.drop }));
  post({ t: 'stats', rate: dev.rate, frameSize: dev.frameSize, queue: queueLen(), target: target(), sources: ss, deviceUnderruns: dev.under || 0 });
}, 1000);
