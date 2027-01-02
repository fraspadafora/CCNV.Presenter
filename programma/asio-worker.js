'use strict';
/* Motore audio ASIO. Gira in un thread a parte dentro il processo audio di Proietta.
   Uscita: riceve il suono delle finestre (blocchi stereo a 32 bit), lo mescola e lo consegna
   alla scheda ASIO attraverso RtAudio (pacchetto audify), correggendo la piccola differenza
   di velocità fra l'orologio del computer e quello di Dante.
   Ingresso (dalla 0.10): legge i canali in arrivo dalla stessa scheda, ne misura il livello e,
   a richiesta, li registra uno per file (16 kHz, 16 bit) per le prove del suggeritore dei canti.
   ASIO apre una sola connessione per scheda: uscita e ingresso viaggiano nello stesso flusso. */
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
  if (/channel count|offset/i.test(s)) return 'Il driver ASIO non ha i canali scelti. Scegli altri canali.';
  if (/unable to load driver|driver .*error|error \(|not present|initialization/i.test(s)) return 'Il driver ASIO non si apre. Controlla che Dante Virtual Soundcard sia avviata in modalità ASIO e che nessun altro programma la stia usando.';
  return 'ASIO ha segnalato un errore: ' + s;
}

/* ---------- sorgenti dell'uscita: una per finestra di Proietta che manda suono ---------- */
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

/* ---------- ingresso: livelli e registrazione ---------- */
const OUT_RATE = 16000;
/* filtro passa-basso (finestra di Blackman) per scendere a 16 kHz senza ripiegamenti */
function lowpass(rate, taps) {
  const fc = 7200 / rate, h = new Float32Array(taps), M = taps - 1; let sum = 0;
  for (let i = 0; i < taps; i++) {
    const x = i - M / 2, s = x === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * x) / (Math.PI * x);
    const w = 0.42 - 0.5 * Math.cos(2 * Math.PI * i / M) + 0.08 * Math.cos(4 * Math.PI * i / M);
    h[i] = s * w; sum += h[i];
  }
  for (let i = 0; i < taps; i++) h[i] /= sum;
  return h;
}
class Down {                              // da rate a 16 kHz, un canale
  constructor(rate) {
    this.step = rate / OUT_RATE; this.h = lowpass(rate, rate >= 88200 ? 63 : 33); this.L = this.h.length;
    this.hist = new Float32Array(this.L * 2); this.hi = 0; this.pos = 0; this.n = 0;
  }
  /* aggiunge un campione; restituisce un campione a 16 kHz quando è il momento, altrimenti null */
  add(x) {
    const L = this.L; this.hist[this.hi] = x; this.hist[this.hi + L] = x; this.hi = (this.hi + 1) % L; this.n++;
    if (this.n < this.pos + 1) return null;
    this.pos += this.step;
    let acc = 0; const b = this.hi, H = this.hist, h = this.h;
    for (let k = 0; k < L; k++) acc += h[k] * H[b + k];
    return acc;
  }
}
class Wav {                               // WAV mono 16 bit che resta leggibile anche se il computer si spegne di colpo
  constructor(file) { this.file = file; this.fd = fs.openSync(file, 'w'); this.bytes = 0; fs.writeSync(this.fd, Wav.head(0)); }
  static head(n) {
    const h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + n, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
    h.writeUInt32LE(OUT_RATE, 24); h.writeUInt32LE(OUT_RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(n, 40);
    return h;
  }
  write(i16) { if (!i16.length) return; const b = Buffer.from(i16.buffer, i16.byteOffset, i16.byteLength); fs.writeSync(this.fd, b, 0, b.length, 44 + this.bytes); this.bytes += b.length; }
  patch() { fs.writeSync(this.fd, Wav.head(this.bytes), 0, 44, 0); }
  close() { try { this.patch(); } catch (e) {} try { fs.closeSync(this.fd); } catch (e) {} }
}
const inp = { n: 0, peak: null, sq: null, cnt: 0, clip: null, lastPost: 0 };
/* suggeritore: gli ultimi 32 s a 16 kHz dei canali scelti (di norma le voci), un anello per canale */
let sg = null;   // { rate, chans:[{i, slot, down, ring:Float32Array, w}] }; slot: 'voci' (canti) o 'pastore' (versetti)
const SG_LEN = OUT_RATE * 32;
function sgSet(chans, past) {
  const I = inInfo();
  chans = (Array.isArray(chans) ? chans : []).map(i => ({ i: i, slot: 'voci' })).concat((Array.isArray(past) ? past : []).map(i => ({ i: i, slot: 'pastore' })));
  if (!I || !chans.length) { sg = null; return { ok: true, on: false }; }
  sg = { rate: I.rate, chans: chans.filter(c => c.i >= 0 && c.i < I.inN).map(c => ({ i: c.i, slot: c.slot, down: new Down(I.rate), ring: new Float32Array(SG_LEN), w: 0 })) };
  if (!sg.chans.length) sg = null;
  return { ok: true, on: !!sg };
}
function sgPush(f, frames, nch, base) {
  for (const ch of sg.chans) {
    const c = ch.i - base;
    if (c < 0 || c >= nch) continue;
    for (let i = 0; i < frames; i++) { const y = ch.down.add(f[i * nch + c]); if (y !== null) { ch.ring[ch.w % SG_LEN] = y; ch.w++; } }
  }
}
/* audio nuovo dopo il campione «from», senza buchi né doppioni (per il riconoscimento via internet) */
function sgTail(slot, from) {
  const L = sg ? sg.chans.filter(c => c.slot === slot) : []; if (!L.length) return { ok: false, err: 'nessun canale' };
  let w = Infinity; for (const c of L) w = Math.min(w, c.w);
  if (from == null || from > w || w - from > SG_LEN / 2) return { ok: true, pos: w, pcm: null };
  const out = new Float32Array(w - from); for (const c of L) for (let k = 0; k < out.length; k++) out[k] += c.ring[(from + k) % SG_LEN];
  return { ok: true, pos: w, pcm: out };
}
/* somma dei canali degli ultimi sec secondi, portata a un livello comodo per il riconoscimento */
function sgGrab(sec, slot) {
  const L = sg ? sg.chans.filter(c => c.slot === (slot || 'voci')) : [];
  if (!L.length) return { ok: false, err: 'nessun canale' };
  const n = Math.min(SG_LEN, Math.round((sec || 30) * OUT_RATE)), out = new Float32Array(n);
  let have = n;
  for (const ch of L) {
    have = Math.min(have, ch.w);
    for (let k = 0; k < n; k++) { const j = ch.w - n + k; if (j >= 0) out[k] += ch.ring[j % SG_LEN]; }
  }
  let pk = 0; for (let k = 0; k < n; k++) { const a = Math.abs(out[k]); if (a > pk) pk = a; }
  const g = pk > 0.003 ? Math.min(0.9 / pk, 10) : 1, pcm = new Int16Array(n);   // al massimo +20 dB: il rumore dei microfoni spenti non va gonfiato
  for (let k = 0; k < n; k++) { const v = Math.max(-1, Math.min(1, out[k] * g)); pcm[k] = v < 0 ? v * 32768 : v * 32767; }
  return { ok: true, pcm: pcm, seconds: have / OUT_RATE, peak: pk };
}
let rec = null;   // { dir, chans:[{i, wav, down, buf:Int16Array, k}], t0, frames, rate, err, lastPatch, lastDisk }

function onInput(data) { if (dev && dev.inN) onInputPart(data, 0, dev.inN, dev.inN); }
/* informazioni sull'ingresso attivo: ASIO (insieme all'uscita) oppure Windows (WASAPI) */
function inInfo() { if (cap) return { inN: cap.inN, rate: cap.rate }; if (dev && dev.inN) return { inN: dev.inN, rate: dev.rate }; return null; }
function onInputPart(data, base, nch, N) {
  let f;
  if (data instanceof Float32Array) f = data;
  else if (data.byteOffset % 4 === 0) f = new Float32Array(data.buffer, data.byteOffset, data.byteLength >> 2);
  else { f = new Float32Array(data.byteLength >> 2); new Uint8Array(f.buffer).set(new Uint8Array(data.buffer, data.byteOffset, f.byteLength)); }
  const frames = (f.length / nch) | 0;
  if (!inp.peak || inp.peak.length !== N) { inp.peak = new Float32Array(N); inp.sq = new Float64Array(N); inp.clip = new Uint8Array(N); inp.n = new Float64Array(N); }
  for (let i = 0; i < frames; i++) {
    const o = i * nch;
    for (let c = 0; c < nch; c++) {
      const v = f[o + c], a = v < 0 ? -v : v, k = base + c;
      if (a > inp.peak[k]) inp.peak[k] = a;
      inp.sq[k] += v * v;
      if (a >= 0.999) inp.clip[k] = 1;
    }
  }
  for (let c = 0; c < nch; c++) inp.n[base + c] += frames;
  if (rec) recPush(f, frames, nch, base);
  if (sg) sgPush(f, frames, nch, base);
  const now = Date.now();
  if (now - inp.lastPost >= 100) {
    const peak = Array.from(inp.peak, x => +x.toFixed(4)), rms = Array.from(inp.sq, (x, k) => +Math.sqrt(inp.n[k] ? x / inp.n[k] : 0).toFixed(4)), clip = Array.from(inp.clip);
    post({ t: 'inlev', peak: peak, rms: rms, clip: clip });
    inp.peak.fill(0); inp.sq.fill(0); inp.clip.fill(0); inp.n.fill(0); inp.lastPost = now;
  }
}

function recPush(f, frames, nch, base) {
  const cur = rec;
  for (const ch of cur.chans) {
    const c = ch.i - base;
    if (c < 0 || c >= nch) continue;
    for (let i = 0; i < frames; i++) {
      const y = ch.down.add(f[i * nch + c]);
      if (y === null) continue;
      const v = Math.max(-1, Math.min(1, y));
      ch.buf[ch.k++] = v < 0 ? v * 32768 : v * 32767;
      if (ch.k === ch.buf.length) { recFlush(ch); if (rec !== cur) return; }      // si è fermata per un errore di scrittura
    }
  }
  if (base === 0) rec.frames += frames;
  const now = Date.now();
  if (now - rec.lastPatch > 10000) { rec.lastPatch = now; rec.chans.forEach(ch => { recFlush(ch); try { ch.wav.patch(); } catch (e) {} }); recDisk(); }
}
function recFlush(ch) {
  if (!ch.k) return;
  try { ch.wav.write(ch.buf.subarray(0, ch.k)); } catch (e) { recFail('Non riesco a scrivere la registrazione: ' + ((e && e.message) || e)); }
  ch.k = 0;
}
function recDisk() {
  if (!rec) return;
  const free = freeBytes(rec.dir); if (free === null) return;
  rec.free = free;
  if (free < MIN_FREE) recFail('Disco quasi pieno: ho fermato la registrazione. I file fino a qui sono salvi.');
}
/* si ferma da sola (disco pieno, ingresso cambiato): lo dico al programma, altrimenti la regia continuerebbe a mostrare «Registro» */
function recFail(msg) { if (!rec) return; const r = recStop(); post({ t: 'recst', rec: { on: false, dir: r.dir, seconds: r.seconds, err: msg } }); post({ t: 'log', msg: 'registrazione fermata: ' + msg }); }
const MIN_FREE = 300 * 1048576;
function freeBytes(dir) { try { const s = fs.statfsSync(dir); return s.bavail * s.bsize; } catch (e) { return null; } }
function recStart(m) {
  if (rec) recStop();
  const I = inInfo();
  if (!I) return { ok: false, err: 'L’ingresso non è attivo.' };
  try { fs.mkdirSync(path.dirname(m.dir), { recursive: true }); } catch (e) {}
  const free = freeBytes(path.dirname(m.dir));
  if (free !== null && free < MIN_FREE) return { ok: false, err: 'Disco quasi pieno (' + Math.round(free / 1048576) + ' MB liberi): libera spazio per registrare.' };
  try { fs.mkdirSync(m.dir, { recursive: true }); } catch (e) { return { ok: false, err: 'Non riesco a creare la cartella delle registrazioni.' }; }
  const chans = [];
  try {
    for (const c of m.chans || []) {
      if (c.i < 0 || c.i >= I.inN) continue;
      const name = String(c.i + 1).padStart(2, '0') + ' - ' + String(c.label || ('Canale ' + (c.i + 1))).replace(/[\\/:*?"<>|]+/g, '_').slice(0, 40) + '.wav';
      chans.push({ i: c.i, file: name, wav: new Wav(path.join(m.dir, name)), down: new Down(I.rate), buf: new Int16Array(OUT_RATE), k: 0 });
    }
  } catch (e) { chans.forEach(c => c.wav.close()); return { ok: false, err: 'Non riesco a creare i file della registrazione.' }; }
  if (!chans.length) return { ok: false, err: 'Scegli almeno un canale da registrare.' };
  rec = { dir: m.dir, chans: chans, t0: Date.now(), frames: 0, rate: I.rate, err: '', lastPatch: Date.now(), free: 0 };
  recDisk();
  return { ok: true, dir: m.dir, files: chans.map(c => c.file) };
}
function recStop() {
  if (!rec) return { ok: true };
  const r = rec; rec = null;
  r.chans.forEach(ch => { recFlush(ch); ch.wav.close(); });
  return { ok: true, dir: r.dir, seconds: r.frames / r.rate, err: r.err };
}
function recState() {
  if (!rec) return { on: false };
  return { on: true, dir: rec.dir, seconds: rec.frames / rec.rate, bytes: rec.chans.reduce((a, c) => a + c.wav.bytes, 0), free: rec.free, chans: rec.chans.map(c => c.i) };
}

/* ---------- dispositivo: un solo flusso ASIO per uscita e ingresso ---------- */
let dev = null, written = 0, consumed = 0, lastCb = 0, stallSaid = false, cache = [];
const want = { out: null, inp: null };          // out: {name, first}; inp: {name, first, n}
const queueLen = () => written - consumed;
function topUp() {
  if (!dev || !dev.out) return;
  const QN = dev.frameSize <= 256 ? 4 : 3;
  while (dev && queueLen() < QN) {
    const f = mix(dev.frameSize);
    try { dev.write(f); } catch (e) { post({ t: 'error', msg: msgFor(e), raw: String(e && e.message || e) }); return; }
    written++;
  }
}
function onFrame() { consumed++; lastCb = Date.now(); stallSaid = false; topUp(); }
function onErr(type, msg) { post({ t: type <= 1 ? 'log' : 'error', msg: type <= 1 ? 'avviso ASIO: ' + msg : msgFor(msg), raw: String(msg) }); }

function sameCfg(a, b) { return JSON.stringify(a || null) === JSON.stringify(b || null); }
function devName() { return (want.out && want.out.name) || (want.inp && want.inp.name) || ''; }

function openReal() {
  const L = lib();
  if (!L) return { ok: false, err: 'Il componente ASIO non si carica su questo computer.', raw: nativeErr };
  const name = devName(), o = want.out, ip = want.inp;
  if (o && ip && o.name !== ip.name) return { ok: false, err: 'Uscita e ingresso ASIO devono essere sulla stessa scheda (“' + o.name + '” e “' + ip.name + '”).' };
  let rt;
  try { rt = new L.RtAudio(API); } catch (e) { return { ok: false, err: msgFor(e), raw: String(e && e.message || e) }; }
  let list;
  try { list = rt.getDevices(); } catch (e) { return { ok: false, err: msgFor(e), raw: String(e && e.message || e) }; }
  cache = list.filter(x => x.outputChannels > 0 || x.inputChannels > 0).map(x => ({ name: x.name, out: x.outputChannels, in: x.inputChannels, rate: x.preferredSampleRate }));
  const info = list.find(x => x.name === name);
  if (!info) return { ok: false, err: 'Non trovo “' + name + '” fra i dispositivi ASIO. Controlla che Dante Virtual Soundcard sia avviata in modalità ASIO.' };
  if (o && o.first + 2 > info.outputChannels) return { ok: false, err: '“' + name + '” ha solo ' + info.outputChannels + ' canali in uscita: scegli un’altra coppia.' };
  let inN = 0;
  if (ip) {
    if (!info.inputChannels) return { ok: false, err: '“' + name + '” non ha canali in ingresso.' };
    inN = Math.max(1, Math.min(ip.n, info.inputChannels - ip.first));
    if (inN < 1) return { ok: false, err: '“' + name + '” ha solo ' + info.inputChannels + ' canali in ingresso.' };
  }
  const rates = [info.preferredSampleRate].concat(info.sampleRates || []).filter((x, i, a) => x && a.indexOf(x) === i);
  if (!rates.length) rates.push(48000);
  let last = null;
  for (const rate of rates) {
    try {
      const fsz = rt.openStream(o ? { deviceId: info.id, nChannels: 2, firstChannel: o.first } : null,
        ip ? { deviceId: info.id, nChannels: inN, firstChannel: ip.first } : null,
        F32, rate, API === APIS.WINDOWS_ASIO ? 0 : 512, 'Proietta', ip ? onInput : null, o ? onFrame : null, 0, onErr);
      dev = { rt: rt, name: name, out: !!o, first: o ? o.first : 0, inN: inN, inFirst: ip ? ip.first : 0, inMax: info.inputChannels,
        rate: rate, frameSize: fsz, write: f => rt.write(Buffer.from(f.buffer, f.byteOffset, f.byteLength)) };
      break;
    } catch (e) { last = e; }
  }
  if (!dev) return { ok: false, err: msgFor(last), raw: String(last && last.message || last) };
  written = consumed = 0; lastCb = Date.now();
  topUp();
  try { rt.start(); } catch (e) { try { rt.closeStream(); } catch (_) {} dev = null; return { ok: false, err: msgFor(e), raw: String(e && e.message || e) }; }
  let lat = 0; try { lat = rt.getStreamLatency(); } catch (e) {}
  return { ok: true, rate: dev.rate, frameSize: dev.frameSize, latency: lat, inN: inN, inMax: info.inputChannels };
}

/* scheda finta per le prove: consuma i blocchi con il suo orologio, registra quello che "suona"
   e, se l'ingresso è attivo, produce canali di prova (toni a intermittenza, uno diverso per canale) */
const REC_S = 30;
function openFake() {
  const rate = 48000, frameSize = 256, speed = workerData.speed || 1, o = want.out, ip = want.inp;
  const inN = ip ? Math.max(1, Math.min(ip.n, 16 - ip.first)) : 0;
  const rec_ = new Float32Array(rate * REC_S * 2);
  const q = [];
  dev = { fake: true, name: devName(), out: !!o, first: o ? o.first : 0, inN: inN, inFirst: ip ? ip.first : 0, inMax: 16,
    rate: rate, frameSize: frameSize, q: q, rec: rec_, recN: 0, played: 0, under: 0, t0: process.hrtime.bigint(), inPos: 0,
    write: f => q.push(f) };
  written = consumed = 0; lastCb = Date.now();
  topUp();
  const inBuf = new Float32Array(frameSize * Math.max(inN, 1));
  dev.timer = setInterval(() => {
    if (!dev || !dev.fake) return;
    const due = Number(process.hrtime.bigint() - dev.t0) / 1e9 * rate * speed;
    while (dev && dev.played + frameSize <= due) {
      if (dev.out) {
        const f = q.shift();
        const at = dev.recN % (rate * REC_S);
        if (f) rec_.set(f, at * 2); else { rec_.fill(0, at * 2, at * 2 + frameSize * 2); dev.under++; }
        dev.recN += frameSize;
        if (f) onFrame();
      }
      dev.played += frameSize;
      if (inN) {
        for (let i = 0; i < frameSize; i++) {
          const tt = (dev.inPos + i) / rate;
          for (let c = 0; c < inN; c++) {
            const v = fakeVoice();
            if (v) { const j = Math.floor((tt + (workerData.fakeVoiceAt || 0)) * 16000), x = j < v.length ? v[j] : 0; inBuf[i * inN + c] = c < 4 ? x : c === 6 || c === 7 ? x * 0.5 : 0; continue; }
            const on = Math.floor(tt / (1 + c * 0.5)) % 2 === 0;        // ogni canale si accende e si spegne con un suo ritmo
            inBuf[i * inN + c] = on ? (0.05 + 0.1 * c) * Math.sin(2 * Math.PI * 220 * (c + 1) * tt) : 0;
          }
        }
        dev.inPos += frameSize;
        onInput(inBuf);
      }
    }
  }, 2);
  return { ok: true, rate: rate, frameSize: frameSize, latency: frameSize, inN: inN, inMax: 16 };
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

/* ---------- ingresso da Windows (WASAPI), per Dante Virtual Soundcard in modalità WDM ---------- */
let cap = null;                         // { parts:[{rt, name, base, nch, timer}], rate, inN, fake }
const DVS_RX = /DVS Receive\s+(\d+)\s*-\s*(\d+)/i;
function wasapiInputs() {
  let devs;
  if (workerData.fake) devs = [1, 3, 5, 7, 9, 11, 13, 15].map(a => ({ name: 'DVS Receive  ' + a + '-' + (a + 1) + ' (Dante Virtual Soundcard)', in: 2, rate: 48000 }))
    .concat([{ name: 'Microfono (Realtek Audio)', in: 2, rate: 48000 }]);
  else {
    const L = lib(); if (!L) return [];
    try { devs = new L.RtAudio(APIS.WINDOWS_WASAPI).getDevices().filter(x => x.inputChannels > 0).map(x => ({ name: x.name, in: x.inputChannels, rate: x.preferredSampleRate })); }
    catch (e) { post({ t: 'log', msg: 'elenco dei dispositivi di Windows non riuscito: ' + ((e && e.message) || e) }); return []; }
  }
  const out = [], dvs = devs.map(d => ({ d: d, m: DVS_RX.exec(d.name) })).filter(x => x.m).sort((a, b) => +a.m[1] - +b.m[1]);
  if (dvs.length) out.push({ api: 'wasapi', name: 'Dante Virtual Soundcard (Windows)', in: dvs.length * 2, rate: dvs[0].d.rate, parts: dvs.map(x => x.d.name) });
  devs.filter(d => !DVS_RX.test(d.name)).forEach(d => out.push({ api: 'wasapi', name: d.name, in: d.in, rate: d.rate, parts: [d.name] }));
  return out;
}
function capClose() {
  if (!cap) return;
  const c = cap; cap = null;
  if (rec) recFail('L’ingresso da Dante è stato cambiato: la registrazione si è fermata.');
  sg = null;
  c.parts.forEach(p => { if (p.timer) clearInterval(p.timer); if (p.rt) { try { p.rt.stop(); } catch (e) {} try { p.rt.closeStream(); } catch (e) {} } });
}
/* per le prove: un file WAV mono a 16 kHz con un culto vero, che il canale 1 finto fa "cantare" */
let fakeV;
function fakeVoice() {
  if (fakeV !== undefined) return fakeV;
  fakeV = null;
  if (!workerData.fakeVoice) return null;
  try { const b = fs.readFileSync(workerData.fakeVoice); const i16 = new Int16Array(b.buffer, b.byteOffset + 44, (b.length - 44) >> 1); fakeV = Float32Array.from(i16, x => x / 32768); } catch (e) {}
  return fakeV;
}
function capOpen(cfg) {
  capClose();
  const parts = (cfg.parts && cfg.parts.length ? cfg.parts : [cfg.name]).map(String);
  // ogni parte (coppia di canali) porta i suoi canali; si prendono quelli da "first" per "n"
  const per = parts.length > 1 ? 2 : null, want = [];
  let ch = cfg.first, left = cfg.n;
  while (left > 0) {
    const pi = per ? Math.floor(ch / per) : 0, off = per ? ch % per : ch;
    if (pi >= parts.length) break;
    const take = per ? Math.min(per - off, left) : left;
    want.push({ name: parts[pi], off: off, nch: take });
    ch += take; left -= take;
    if (!per) break;
  }
  if (!want.length) return { ok: false, err: 'I canali scelti non esistono su questa scheda.' };
  const total = want.reduce((a, w) => a + w.nch, 0), c = { parts: [], rate: 48000, inN: total, fake: !!workerData.fake };
  let base = 0;
  if (workerData.fake) {
    want.forEach(w => {
      const b = base, n = w.nch, fsz = 480, buf = new Float32Array(fsz * n), part = { name: w.name, base: b, nch: n, pos: 0, t0: Date.now() };
      part.timer = setInterval(() => {
        const due = (Date.now() - part.t0) / 1000 * 48000;
        while (part.pos + fsz <= due) {
          for (let i = 0; i < fsz; i++) {
            const tt = (part.pos + i) / 48000;
            for (let k = 0; k < n; k++) {
              const cc = b + k, on = Math.floor(tt / (1 + cc * 0.5)) % 2 === 0;
              if (fakeVoice()) { const v = fakeVoice(), j = Math.floor((tt + (workerData.fakeVoiceAt || 0)) * 16000), x = j < v.length ? v[j] : 0; buf[i * n + k] = cc < 4 ? x : cc === 6 || cc === 7 ? x * 0.5 : 0; continue; }
              buf[i * n + k] = on ? (0.05 + 0.1 * cc) * Math.sin(2 * Math.PI * 220 * (cc + 1) * tt) : 0;
            }
          }
          part.pos += fsz; onInputPart(buf, b, n, total);
        }
      }, 5);
      c.parts.push(part); base += n;
    });
    cap = c;
    return { ok: true, rate: 48000, inN: total, inMax: parts.length * (per || 2) };
  }
  const L = lib();
  if (!L) return { ok: false, err: 'Il componente audio non si carica su questo computer.', raw: nativeErr };
  try {
    for (const w of want) {
      const rt = new L.RtAudio(APIS.WINDOWS_WASAPI);
      const info = rt.getDevices().find(x => x.name === w.name && x.inputChannels > 0);
      if (!info) throw new Error('Non trovo “' + w.name + '” fra i dispositivi di Windows. Controlla che Dante Virtual Soundcard sia avviata.');
      const rate = info.preferredSampleRate || 48000, b = base, n = w.nch;
      if (c.parts.length && rate !== c.rate) throw new Error('Le coppie di canali hanno frequenze diverse (' + c.rate + ' e ' + rate + ' Hz).');
      c.rate = rate;
      rt.openStream(null, { deviceId: info.id, nChannels: n, firstChannel: w.off }, F32, rate, Math.round(rate / 100), 'Proietta ingresso',
        data => onInputPart(data, b, n, total), null, 0, onErr);
      rt.start();
      c.parts.push({ rt: rt, name: w.name, base: b, nch: n });
      base += n;
    }
  } catch (e) {
    c.parts.forEach(p => { try { p.rt.stop(); } catch (_) {} try { p.rt.closeStream(); } catch (_) {} });
    const raw = String((e && e.message) || e);
    return { ok: false, err: /Non trovo|frequenze/.test(raw) ? raw : 'Windows non apre l’ingresso: ' + raw, raw: raw };
  }
  cap = c;
  return { ok: true, rate: c.rate, inN: total, inMax: parts.length * (per || (want[0] && want[0].nch) || 2) };
}

function closeDev() {
  if (!dev) return;
  const d = dev; dev = null;
  if (d.inN) sg = null;
  if (d.fake) clearInterval(d.timer);
  else { try { d.rt.stop(); } catch (e) {} try { d.rt.closeStream(); } catch (e) {} }
  sources.forEach(s => { s.play = false; s.r = s.w; });
}
/* porta il flusso a quello che è richiesto adesso (uscita, ingresso, entrambi o niente) */
let have = { out: null, inp: null };
function reconcile() {
  if (sameCfg(have, want) && (dev || (!want.out && !want.inp))) return { ok: true, same: true };
  if (rec && dev && dev.inN) recFail('L’ingresso da Dante è stato cambiato: la registrazione si è fermata.');
  closeDev();
  have = { out: null, inp: null };
  if (!want.out && !want.inp) return { ok: true };
  const r = workerData.fake ? openFake() : openReal();
  if (r.ok) have = JSON.parse(JSON.stringify(want));
  return r;
}
function list(m) {
  const extra = m && m.inputs ? { inputs: wasapiInputs() } : {};
  if (workerData.fake) return Object.assign({ ok: true, devices: workerData.fakeNoAsio ? [] : [{ name: 'Dante Virtual Soundcard (prova)', out: 8, in: 16, rate: 48000 }, { name: 'Scheda stereo (prova)', out: 2, in: 2, rate: 48000 }] }, extra);
  if (dev) return Object.assign({ ok: true, devices: cache, cached: true }, extra);
  const L = lib();
  if (!L) return { ok: false, devices: [], err: 'Il componente ASIO non si carica su questo computer.', raw: nativeErr };
  try {
    const rt = new L.RtAudio(API);
    cache = rt.getDevices().filter(x => x.outputChannels > 0 || x.inputChannels > 0).map(x => ({ name: x.name, out: x.outputChannels, in: x.inputChannels, rate: x.preferredSampleRate }));
    return Object.assign({ ok: true, devices: cache }, extra);
  } catch (e) { return Object.assign({ ok: false, devices: [], err: msgFor(e), raw: String(e && e.message || e) }, extra); }
}

parentPort.on('message', m => {
  if (m.t === 'pcm') {
    if (!dev || !dev.out) return;
    const f = m.buf instanceof Float32Array ? m.buf : new Float32Array(m.buf.buffer || m.buf, m.buf.byteOffset || 0, (m.buf.byteLength || m.buf.length * 4) >> 2);
    push(src(m.id), f);
    return;
  }
  if (m.t === 'end') { sources.delete(m.id); return; }
  let r;
  if (m.t === 'list') r = list(m);
  else if (m.t === 'open') {
    want.out = { name: String(m.dev && m.dev.name || ''), first: Math.max(0, m.dev && m.dev.first | 0) };
    r = reconcile();
    if (r.ok && dev) r = Object.assign({}, r, { rate: dev.rate, frameSize: dev.frameSize });
  }
  else if (m.t === 'close') { want.out = null; r = reconcile(); r = { ok: true }; }
  else if (m.t === 'input') {
    const c = m.cfg && m.cfg.name ? { api: m.cfg.api === 'wasapi' ? 'wasapi' : 'asio', name: String(m.cfg.name), parts: Array.isArray(m.cfg.parts) ? m.cfg.parts.map(String) : [],
      first: Math.max(0, m.cfg.first | 0), n: Math.max(1, Math.min(32, m.cfg.n | 0 || 8)) } : null;
    if (c && c.api === 'wasapi') {
      if (want.inp) { want.inp = null; reconcile(); }        // l'ingresso ASIO, se c'era, si chiude
      r = capOpen(c);
    } else {
      capClose();
      want.inp = c ? { name: c.name, first: c.first, n: c.n } : null;
      r = reconcile();
      if (r.ok && dev) r = Object.assign({}, r, { rate: dev.rate, inN: dev.inN, inMax: dev.inMax, out: dev.out });
    }
  }
  else if (m.t === 'rec') r = m.on ? recStart(m) : recStop();
  else if (m.t === 'sugg') r = sgSet(m.chans, m.past);
  else if (m.t === 'sgrab') r = sgGrab(m.sec, m.slot);
  else if (m.t === 'stail') r = sgTail(m.slot, m.from);
  else if (m.t === 'dump') r = dumpFake(m.file || workerData.wav);
  else r = { ok: false, err: 'richiesta sconosciuta' };
  post(Object.assign({ id: m.id }, r));
});

/* controlli periodici: statistiche, blocco del driver, stato della registrazione */
setInterval(() => {
  if (rec) post({ t: 'recst', rec: recState() });
  if (!dev) { if (cap) post({ t: 'stats', inN: cap.inN, out: false, sources: [], queue: 0 }); return; }
  if (dev.out && Date.now() - lastCb > 1000 && queueLen() > 0) {
    if (!stallSaid) { stallSaid = true; post({ t: 'log', msg: 'la scheda non chiede audio da più di un secondo' }); }
    if (!dev.fake) { try { dev.rt.clearOutputQueue(); } catch (e) {} }
    written = consumed; topUp();
  }
  const ss = []; sources.forEach((s, id) => ss.push({ id: id, fill: Math.round(s.w - s.r), ratio: +s.ratio.toFixed(5), play: s.play, under: s.under, drop: s.drop }));
  post({ t: 'stats', rate: dev.rate, frameSize: dev.frameSize, queue: queueLen(), target: target(), sources: ss, deviceUnderruns: dev.under || 0, inN: dev.inN, out: dev.out });
}, 1000);
