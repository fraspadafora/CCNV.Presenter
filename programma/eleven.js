'use strict';
/* ElevenLabs Scribe accanto al riconoscimento locale, per confrontarli nello stesso culto.
   Ascolta gli stessi canali, trascrive via internet e fa le proprie proposte con le stesse regole, ma NON tocca la regia:
   in onda e in cima alle slide comanda sempre il motore locale. Se internet, chiave o crediti mancano, si ferma solo questo.
   Tutto finisce in dati/confronto/<data>.jsonl, una riga per evento, con il motore che l'ha prodotto. */
const fs = require('fs'), path = require('path'), { Worker } = require('worker_threads'), WebSocket = require('ws');
const { Suggester } = require('./canti-match.js'), { LIBRI } = require('./versetti-match.js');
const URL_ = 'wss://api.elevenlabs.io/v1/speech-to-text/realtime', MODEL = 'scribe_v3_live';
const SEND = 500, WIN = 30, STEP = 5000, CAP_MIN = 170, QUIET = 10000;     // CAP_MIN: minuti di audio al giorno, per non finire i crediti per sbaglio
const ERR = {
  auth: 'ElevenLabs non accetta la chiave. Controlla che sia attiva e che abbia il permesso «Speech to Text».', quota_exceeded: 'Crediti ElevenLabs finiti.',
  unaccepted_terms: 'Accetta prima le condizioni d’uso sul sito di ElevenLabs.', invalid_request: 'ElevenLabs rifiuta la richiesta.'
};
const norm = c => String(c || '').replace(/^scribe_/, '').replace(/_error$/, '');     // «scribe_auth_error» nella documentazione, «auth_error» dal vivo

/* testo degli ultimi secondi, da pezzi definitivi e provvisorio, ognuno con il suo tempo */
class Nastro {
  constructor() { this.seg = []; this.part = ''; this.from = 0; }
  partial(x, t) { if (!this.part && x) this.from = Math.max(t - 1.5, this.seg.length ? this.seg[this.seg.length - 1].b : 0); this.part = x; }
  commit(x, t) { if (x) this.seg.push({ a: this.part ? this.from : Math.max(t - 2, this.seg.length ? this.seg[this.seg.length - 1].b : 0), b: t, w: x.split(/\s+/) }); this.part = ''; while (this.seg.length && this.seg[0].b < t - 120) this.seg.shift(); }
  text(t, sec) {
    const from = t - sec, all = this.part ? this.seg.concat({ a: this.from, b: t, w: this.part.split(/\s+/) }) : this.seg;
    return all.filter(s => s.b > from).map(s => (s.a >= from ? s.w : s.w.slice(Math.floor(s.w.length * (from - s.a) / Math.max(0.1, s.b - s.a)))).join(' ')).join(' ').trim();
  }
}

function create(o) {
  const file = path.join(o.dataDir, 'elevenlabs.json'), dir = path.join(o.dataDir, 'confronto');
  let cfg = { on: false, key: '', day: '', sec: 0 }; try { cfg = Object.assign(cfg, JSON.parse(fs.readFileSync(file, 'utf8'))); } catch (e) {}
  const st = { on: !!cfg.on, hasKey: !!cfg.key, status: 'spento', msg: '', song: '', verse: '', text: '', min: 0, test: '' };
  let ws = null, ready = false, timer = null, slot = '', pos = null, pk = 0.01, quiet = 0, retry = 0, nextTry = 0, stop = '', busy = false, lastStep = 0, lastSave = 0, tape = new Nastro(), sug = null, vw = null, vFile = '', vq = null, curV = '', drop = 0, old = '';
  const day = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const view = () => Object.assign({}, st, { min: Math.round((cfg.day === day() ? cfg.sec : 0) / 60) });
  const set = k => { const a = JSON.stringify(st); Object.assign(st, k); if (JSON.stringify(st) !== a) o.changed(); };
  const save = () => { try { fs.writeFileSync(file + '.tmp', JSON.stringify(cfg)); fs.renameSync(file + '.tmp', file); } catch (e) {} };
  const key = () => { try { return cfg.enc ? o.decrypt(cfg.key) : cfg.key; } catch (e) { return ''; } };
  function note(motore, k) { if (!st.on) return; try { fs.mkdirSync(dir, { recursive: true }); fs.appendFile(path.join(dir, day() + '.jsonl'), JSON.stringify(Object.assign({ ora: new Date().toISOString(), motore: motore }, k)) + '\n', () => {}); } catch (e) {} }
  const clean = s => String(s || '').replace(/[\w-]{24,}/g, '…').slice(0, 300);

  /* seconda via d'accesso: un gettone usa e getta chiesto con la chiave. Se lo rifiutano, la risposta dice anche perché */
  async function token(k) {
    try {
      const r = await o.http((process.env.PROIETTA_ELEVEN_API || 'https://api.elevenlabs.io') + '/v1/single-use-token/realtime_scribe', { method: 'POST', headers: { 'xi-api-key': k } });
      const j = await r.json().catch(() => ({})); if (r.ok && j.token) return { token: j.token };
      const d = j.detail || {}, c = String(d.status || d.code || r.status), m = clean(d.message || (typeof d === 'string' ? d : ''));
      o.log('elevenlabs: gettone rifiutato,', r.status, c, m);
      return { err: /missing_permission/.test(c + m) ? 'Alla chiave manca un permesso: ' + m + ' Modificala sul sito di ElevenLabs e attiva «Speech to Text».' : /invalid_api_key/.test(c) ? 'ElevenLabs dice che la chiave non è valida: creane una nuova e incollala di nuovo.' : 'ElevenLabs non accetta la chiave (' + c + '). ' + m };
    } catch (e) { return { err: 'Non riesco a collegarmi: ' + clean(e.message), net: true }; }
  }
  const open = (k, on) => dial(k, null, Object.assign({}, on, { end: async (code, msg) => {
    if (code !== 'auth') return on.end(code, msg);
    const t = await token(k); if (!t.token) return on.end(t.net ? 'rete' : 'auth', t.err, t.err);
    o.log('elevenlabs: accesso con gettone'); on.swap(dial(k, t.token, on));
  } }));
  function dial(k, tk, on) {
    const q = new URLSearchParams({ model_id: MODEL, audio_format: 'pcm_16000', language_code: 'it', commit_strategy: 'vad', vad_silence_threshold_secs: '1.2' }); if (tk) q.set('token', tk);
    const s = new WebSocket((process.env.PROIETTA_ELEVEN_URL || URL_) + '?' + q, { headers: tk ? {} : { 'xi-api-key': k }, handshakeTimeout: 8000, perMessageDeflate: false });
    let ended = false; const end = (code, msg) => { if (!ended) { ended = true; try { s.terminate(); } catch (e) {} on.end(code, msg); } };
    s.on('message', d => {
      let m; try { m = JSON.parse(String(d)); } catch (e) { return; } const t = m.message_type || '';
      if (t === 'session_started') on.ready();
      else if (t === 'partial_transcript') on.partial(String(m.text || ''));
      else if (t === 'committed_transcript') on.commit(String(m.text || ''));
      else if (/throttled|insufficient/.test(t)) o.log('elevenlabs: avviso', t);      // non grave: se chiudono loro, ci si ricollega
      else if (/error/.test(t) || m.error) end(norm(t) || 'errore', clean(m.error || m.message || t));
    });
    s.on('unexpected-response', (rq, r) => end(r.statusCode === 401 || r.statusCode === 403 ? 'auth' : r.statusCode === 402 ? 'quota_exceeded' : 'http ' + r.statusCode, 'risposta ' + r.statusCode));
    s.on('error', e => end('rete', clean(e.message))); s.on('close', (c, r) => end('chiuso ' + c, clean(r)));
    return s;
  }
  const chunk = (pcm, commit) => JSON.stringify({ message_type: 'input_audio_chunk', audio_base_64: pcm ? Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString('base64') : '', commit: !!commit, sample_rate: 16000 });
  /* chiude la frase in corso, se ce n'è una (una chiusura a vuoto viene rifiutata) */
  function flush() { if (ready && ws && ws.readyState === 1 && tape.part) { ws.send(chunk(null, true)); return true; } return false; }
  function close() { const s = ws; ws = null; ready = false; pos = null; if (s) { s.removeAllListeners(); s.on('error', () => {}); try { s.close(); } catch (e) {} } }
  function connect() {
    const k = key(); if (!k) { stop = 'Inserisci la chiave di ElevenLabs.'; return; }
    ready = false; let s = ws = open(k, {
      swap(n) { if (ws !== s) { try { n.terminate(); } catch (e) {} return; } s = ws = n; },
      ready() { if (ws !== s) return; ready = true; retry = 0; o.log('elevenlabs: collegato'); },
      partial(x) { if (ws === s && Date.now() > drop) tape.partial(x, Date.now() / 1000); },
      commit(x) { if (ws !== s) return; if (Date.now() < drop) { drop = 0; if (x) note('elevenlabs', { tipo: 'testo', parte: old, testo: x }); return; } tape.commit(x, Date.now() / 1000); if (x) note('elevenlabs', { tipo: 'testo', parte: slot, testo: x }); },
      end(code, msg, why) {
        if (ws !== s) return; ws = null; ready = false; pos = null; tape.commit(tape.part, Date.now() / 1000);
        o.log('elevenlabs: chiuso,', code, msg); note('elevenlabs', { tipo: 'errore', codice: code });
        if (ERR[code]) stop = why || ERR[code]; else { retry++; nextTry = Date.now() + Math.min(60000, 2000 * Math.pow(2, retry)); }
      }
    });
  }

  function verses(text) {
    const f = o.bible(); if (!f) return;
    if (!vw) { vw = new Worker(path.join(o.codeDir, 'versetti-worker.js'), { workerData: { ids: f.ids } }); vFile = '';
      const w = vw; w.on('message', r => { if (vw !== w || !('cur' in r)) return; vq = null; const c = r.cur, n = c ? LIBRI[c.b][0] + ' ' + c.c + (c.v1 ? ':' + c.v1 + (c.v2 ? '-' + c.v2 : '') : '') + (c.v && c.v !== c.v1 ? ' (legge il ' + c.v + ')' : '') : '';
        if (n !== curV) { curV = n; if (n) { note('elevenlabs', { tipo: 'versetto', cosa: n, via: c.via }); o.log('elevenlabs: versetto', n); } set({ verse: n }); } });
      w.on('error', e => { o.log('elevenlabs: versetti', e.message); if (vw === w) vw = null; }); }
    if (vFile !== f.file) { vFile = f.file; vw.postMessage({ id: 1, t: 'bibbia', file: f.file }); }
    if (vq && Date.now() - vq < 15000) return; vq = Date.now(); vw.postMessage({ id: 2, t: 'testo', text: text, at: Date.now() / 1000 });
  }
  function step(mo) {
    const now = Date.now(), t = now / 1000; if (now - lastStep < STEP) return; lastStep = now;
    const lib = o.library(); if (!sug) { sug = new Suggester(lib); } else if (sug.lib !== lib) sug.setLibrary(lib); sug.setScaletta(o.scaletta());
    const x = tape.text(t, WIN), ev = mo === 'ascolto' && slot === 'voci' ? (x ? sug.step(x, t) : []) : sug.idle(t);
    ev.forEach(e => { note('elevenlabs', { tipo: 'canto', evento: e.k, cosa: e.song.title, sezione: e.song.sec || '' }); o.log('elevenlabs:', e.k, e.song.title); });
    if (slot === 'pastore' && x) verses(x);
    set({ song: sug.cur ? sug.cur.title : '', text: x.slice(-160) });
  }

  async function tick() {
    if (!st.on || busy) return; busy = true;
    try {
      const now = Date.now();
      if (cfg.day !== day()) { cfg.day = day(); cfg.sec = 0; }
      if (!stop && cfg.sec > CAP_MIN * 60) stop = 'Limite di oggi raggiunto (' + CAP_MIN + ' minuti).';
      if (stop) { close(); set({ status: 'fermo', msg: stop }); return; }
      if (!o.active()) { close(); set({ status: 'attesa', msg: 'Parte insieme al suggeritore.' }); return; }
      const f = await o.sync(), mo = o.moment(), want = mo === 'ascolto' && f.chans.length ? 'voci' : mo === 'predica' && f.past.length ? 'pastore' : '';
      if (!want) {
        // silenzio: non si manda nulla (si paga anche quello); dopo un po' si chiude e si riapre alla prima voce
        if (!quiet) { quiet = now; flush(); } pos = null;
        if (now - quiet > QUIET) { close(); } set({ status: 'pausa', msg: 'In pausa: silenzio.' }); step(mo); return;
      }
      quiet = 0;
      if (want !== slot) { if (slot && flush()) { old = slot; drop = now + 3000; } tape = new Nastro(); slot = want; pos = null; }
      if (!ws && now >= nextTry) connect();
      const g = await o.call({ t: 'stail', slot: slot, from: pos }, 3000);
      if (!g || !g.ok) { set({ status: 'attesa', msg: 'Aspetto l’audio da Dante.' }); return; }
      if (ready && ws && ws.readyState === 1 && ws.bufferedAmount < 400000) {
        if (pos !== null && g.pcm && g.pcm.length) {
          const a = g.pcm instanceof Float32Array ? g.pcm : new Float32Array(g.pcm), out = new Int16Array(a.length); let p = 0; for (let i = 0; i < a.length; i++) { const v = Math.abs(a[i]); if (v > p) p = v; }
          pk = Math.max(p, pk * 0.97, 0.001); const gain = Math.min(0.7 / pk, 10); for (let i = 0; i < a.length; i++) out[i] = Math.max(-1, Math.min(1, a[i] * gain)) * 32767;
          ws.send(chunk(out, false)); cfg.sec += a.length / 16000;
        }
        pos = g.pos;
      } else pos = null;
      if (now - lastSave > 30000) { lastSave = now; save(); }
      set(ready ? { status: 'ascolto', msg: '' } : { status: 'collego', msg: retry ? 'Non riesco a collegarmi: riprovo da solo.' : 'Mi collego…' });
      step(mo);
    } catch (e) { o.log('elevenlabs: errore', clean(e && e.stack)); }
    finally { busy = false; }
  }
  function run() { if (!timer) timer = setInterval(tick, SEND); }
  function halt() { if (timer) { clearInterval(timer); timer = null; } close(); if (vw) { vw.terminate(); vw = null; } sug = null; curV = ''; tape = new Nastro(); slot = ''; save(); set({ status: 'spento', msg: '', song: '', verse: '', text: '' }); }

  /* prova: 15 secondi dell'ultima registrazione (quelli con più voce), mandati come dal vivo */
  function sample() {
    const d = path.join(o.dataDir, 'registrazioni'); let all = []; try { all = fs.readdirSync(d).filter(x => /^\d{4}-/.test(x)).sort().reverse(); } catch (e) {}
    for (const r of all) for (const f of fs.readdirSync(path.join(d, r)).filter(x => /\.wav$/i.test(x)).sort((a, b) => /stream/i.test(b) - /stream/i.test(a))) {
      const p = path.join(d, r, f), sz = fs.statSync(p).size; if (sz < 32000 * 60) continue;
      const fd = fs.openSync(p, 'r'), b = Buffer.alloc(32000); let best = -1, at = 0;
      try { for (let i = 0; i < 120; i++) { const q = 44 + 2 * Math.floor((sz - 32000 * 20) * i / 240); fs.readSync(fd, b, 0, b.length, q); let s = 0; for (let j = 0; j < b.length; j += 16) { const v = b.readInt16LE(j); s += v * v; } if (s > best) { best = s; at = q; } }
        const x = Buffer.alloc(32000 * 15); fs.readSync(fd, x, 0, x.length, at); return new Int16Array(x.buffer, x.byteOffset, x.length / 2); } finally { fs.closeSync(fd); }
    }
    return null;
  }
  async function test() {
    const k = key(); if (!k) { set({ test: 'Inserisci prima la chiave.' }); return view(); }
    set({ test: 'Provo…' }); stop = ''; nextTry = 0; let pcm = null; try { pcm = sample(); } catch (e) {}
    const r = await new Promise(res => {
      let txt = '', part = '', done = false; const fin = m => { if (!done) { done = true; clearTimeout(to); res(m); try { s.removeAllListeners(); s.on('error', () => {}); s.close(); } catch (e) {} } }, to = setTimeout(() => fin(txt || part ? 'ok' : 'Nessuna risposta: controlla internet.'), 30000);
      let s = open(k, {
        swap(n) { s = n; },
        ready() { if (!pcm) return fin('ok'); let i = 0; const iv = setInterval(() => { if (done) return clearInterval(iv); if (i >= pcm.length) { clearInterval(iv); s.send(chunk(null, true)); setTimeout(() => fin('ok'), 4000); return; } s.send(chunk(pcm.slice(i, i + 8000), false)); i += 8000; }, 150); },
        partial(x) { part = x; }, commit(x) { txt += ' ' + x; part = ''; },
        end(code, msg, why) { fin(why || ERR[code] || (code === 'rete' ? 'Non riesco a collegarmi: ' + msg : 'ElevenLabs risponde: ' + code + ' ' + msg)); }
      });
      test.get = () => (txt + ' ' + part).trim();
    });
    const x = test.get ? test.get() : '', msg = r === 'ok' ? (pcm ? (x ? 'Funziona. Ha sentito: «' + x.slice(0, 200) + '»' : 'Collegato, ma non ha riconosciuto parole nella registrazione di prova.') : 'Funziona: la chiave è valida.') : r;
    o.log('elevenlabs: prova,', r === 'ok' ? 'riuscita' + (pcm ? ', ' + x.split(/\s+/).filter(Boolean).length + ' parole' : '') : r); set({ test: msg }); return view();
  }

  return {
    view: view, test: test, note: note,
    setOn(v) { cfg.on = st.on = !!v; stop = ''; nextTry = 0; retry = 0; save(); o.log('elevenlabs:', v ? 'acceso (confronto)' : 'spento'); if (v) { set({ status: 'attesa' }); run(); } else halt(); o.changed(); return view(); },
    setKey(k) { k = String(k || '').trim(); const e = k ? o.encrypt(k) : null; cfg.enc = !!e; cfg.key = e || k; stop = ''; nextTry = 0; close(); save(); set({ hasKey: !!k, test: '' }); o.log('elevenlabs: chiave', k ? 'salvata' + (e ? ' (cifrata)' : '') : 'tolta'); return view(); },
    boot() { if (st.on) { set({ status: 'attesa' }); run(); } }
  };
}
module.exports = { create: create, Nastro: Nastro };
