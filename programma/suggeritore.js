'use strict';
/* Suggeritore dei canti: ascolta le voci da Dante, le trascrive con whisper.cpp (modello base, sul computer,
   senza internet durante il culto) e propone il canto della libreria che si sta cantando.
   Non manda mai niente in onda: la regia sceglie sempre la slide. Si accende e si spegne in Strumenti → Suggeritore Canti. */
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { spawn } = require('child_process'), { Worker } = require('worker_threads');
const { Library, Suggester } = require('./canti-match.js'), { LIBRI } = require('./versetti-match.js');

const MODEL = { name: 'ggml-base-q5_1.bin', size: 59707625, sha256: '422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898',
  url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base-q5_1.bin' };
const STEP = 5000, CALM = 20000, WIN = 30;         // ogni 5 s guarda gli ultimi 30 s (se il calcolo dura di più, il giro dopo salta da solo)

function create(o) {
  const dir = path.join(o.dataDir, 'suggeritore'), file = path.join(o.dataDir, 'suggeritore.json');
  let cfg = { on: false }; try { cfg = Object.assign(cfg, JSON.parse(fs.readFileSync(file, 'utf8'))); } catch (e) {}
  // atBoot: acceso all'avvio di Proietta (scelta nella scheda); i file di prima avevano solo «on», che valeva come ultimo stato
  if (typeof cfg.atBoot !== 'boolean') cfg.atBoot = !!cfg.on;
  if (typeof cfg.vers !== 'boolean') cfg.vers = true;       // propone anche i versetti, durante la predica
  const st = { on: !!cfg.atBoot, atBoot: !!cfg.atBoot, status: 'spento', msg: '', progress: 0, song: null, feed: '', last: null, vers: cfg.vers, verse: null };
  let ms = { n: 0, tot: 0, max: 0, slow: 0 };        // tempi di calcolo, per la riga «carico» del registro
  const lv = [];                       // livelli degli ultimi 10 s: [ms, rms per canale]
  let sug = new Suggester(null), libM = 0, timer = null, busy = false, prep = null, feedKey = '', scal = [], need = false, lastRun = 0;   // need: l'ascolto serve anche alla strofa in risalto

  const bin = () => process.env.PROIETTA_WHISPER || path.join(o.codeDir, 'whisper', process.platform + '-' + process.arch, process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli');
  const modelPath = () => process.env.PROIETTA_WHISPER_MODEL || path.join(dir, MODEL.name);
  const view = () => Object.assign({}, st);
  function set(k) { Object.assign(st, k); o.send(view()); }
  function save() { try { fs.writeFileSync(file, JSON.stringify({ atBoot: st.atBoot, vers: st.vers }, null, 2)); } catch (e) {} }

  /* ---------- il modello: dalla cartella Download se c'è già, altrimenti da internet (una volta sola) ---------- */
  function sha(f) { return new Promise((res, rej) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('data', d => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej); }); }
  async function ensureModel() {
    const mp = modelPath();
    try { if (fs.statSync(mp).size > 1e6) return true; } catch (e) {}
    fs.mkdirSync(dir, { recursive: true });
    const cand = path.join(os.homedir(), 'Downloads', MODEL.name);
    try {
      if (fs.statSync(cand).size === MODEL.size && await sha(cand) === MODEL.sha256) { fs.copyFileSync(cand, mp); o.log('suggeritore: modello copiato da', cand); return true; }
    } catch (e) {}
    set({ status: 'scarico', msg: 'Scarico il modello di riconoscimento (60 MB, una volta sola)…', progress: 0 });
    const part = mp + '.part';
    const r = await o.fetch(MODEL.url);
    if (!r.ok) throw new Error('il server ha risposto ' + r.status);
    const total = +r.headers.get('content-length') || MODEL.size, fd = fs.openSync(part, 'w'), h = crypto.createHash('sha256');
    let got = 0, lastP = 0;
    try {
      const rd = r.body.getReader();
      for (;;) {
        const { done, value } = await rd.read(); if (done) break;
        fs.writeSync(fd, value); h.update(value); got += value.length;
        const p = Math.floor(got / total * 100); if (p !== lastP) { lastP = p; set({ progress: p }); }
      }
    } finally { fs.closeSync(fd); }
    if (h.digest('hex') !== MODEL.sha256) { try { fs.unlinkSync(part); } catch (e) {} throw new Error('il file scaricato non è quello giusto'); }
    fs.renameSync(part, mp);
    o.log('suggeritore: modello scaricato', got, 'byte');
    return true;
  }

  /* ---------- libreria dei canti ---------- */
  function loadLib() {
    const f = path.join(o.dataDir, 'archivio', 'lib.json');
    try { const m = fs.statSync(f).mtimeMs; if (m === libM && sug.lib) return; libM = m; sug.setLibrary(new Library(JSON.parse(fs.readFileSync(f, 'utf8')))); } catch (e) { if (!sug.lib) sug.setLibrary(new Library([])); }
  }

  /* ---------- versetti: la ricerca sta in un thread a parte (versetti-worker.js) ---------- */
  let vw = null, vFile = '', vSeq = 0, bibIds = []; const vWait = new Map();
  function vAsk(m) { return new Promise(res => { if (!vw) return res({}); const id = ++vSeq; vWait.set(id, res); setTimeout(() => { if (vWait.delete(id)) res({}); }, 15000); vw.postMessage(Object.assign({ id: id }, m)); }); }
  async function vReady() {
    // la versione della Bibbia scelta in regia, se il file c'è; altrimenti la Riveduta inclusa
    let f = path.join(o.codeDir, 'web', 'bibbie', 'riveduta.json');
    try { const id = JSON.parse(fs.readFileSync(path.join(o.dataDir, 'archivio', 'bibCur.json'), 'utf8')), g = path.join(o.dataDir, 'bibbie', String(id).replace(/[^\w-]/g, '') + '.json'); if (id !== 'riveduta' && fs.statSync(g).size > 2e6) f = g; } catch (e) {}
    if (vw && vFile === f) return true;
    if (!vw) {
      const ids = JSON.parse(fs.readFileSync(path.join(o.codeDir, 'web', 'bibbie', 'riveduta.json'), 'utf8')).libri.map(x => x[0]), w = vw = new Worker(path.join(o.codeDir, 'versetti-worker.js'), { workerData: { ids: bibIds = ids } });
      w.on('message', r => { const q = vWait.get(r.id); if (q) { vWait.delete(r.id); q(r); } });
      w.on('error', e => { o.log('versetti: errore', String(e.message || e)); if (vw === w) { vw = null; vFile = ''; } });
    }
    const r = await vAsk({ t: 'bibbia', file: f }); if (!r.n) { o.log('versetti: non leggo la Bibbia', path.basename(f), r.err || ''); return false; }
    vFile = f; o.log('versetti:', path.basename(f), r.n, 'versetti, pronti in', r.ms, 'ms'); return true;
  }
  async function verses(text) {
    if (!await vReady()) return;
    const r = await vAsk({ t: 'testo', text: text, at: Date.now() / 1000 }); if (r.err) { o.log('versetti: errore', r.err); return; }
    const c = r.cur ? Object.assign({ name: LIBRI[r.cur.b][0], id: [r.cur.b, r.cur.c, r.cur.v1, r.cur.v2].join('.') }, r.cur) : null;
    if (r.ch) o.log('versetti:', c ? c.name + ' ' + c.c + (c.v1 ? ':' + c.v1 + (c.v2 ? '-' + c.v2 : '') : '') + (c.v && c.v !== c.v1 ? ' (legge il ' + c.v + ')' : '') + (c.via === 'rif' ? ', detto' : ', citato') : 'fine');
    if (r.ch && c && o.note) o.note({ tipo: 'versetto', cosa: c.name + ' ' + c.c + (c.v1 ? ':' + c.v1 + (c.v2 ? '-' + c.v2 : '') : '') + (c.v && c.v !== c.v1 ? ' (legge il ' + c.v + ')' : ''), via: c.via });
    st.verse = c;
  }

  /* ---------- quali canali ascoltare: le voci; se non ce ne sono, il mix dello streaming ---------- */
  function feed() {
    const I = o.input();
    if (!I.open) return { chans: [], past: [], label: '' };
    const di = r => I.ch.map((c, i) => (c.role === r ? i : -1)).filter(i => i >= 0 && i < I.inN), past = di('pastore').length ? di('pastore') : di('mix');
    let ch = I.ch.map((c, i) => (c.role === 'voce' ? i : -1)).filter(i => i >= 0 && i < I.inN), what = 'voci';
    if (!ch.length) { ch = I.ch.map((c, i) => (c.role === 'mix' ? i : -1)).filter(i => i >= 0 && i < I.inN); what = 'mix'; }
    return { chans: ch, past: past, label: ch.length ? (what === 'voci' ? 'Ascolta le voci: ' : 'Nessun canale «voce»: ascolta il mix: ') + ch.map(i => I.ch[i].label).join(', ') : '' };
  }
  async function syncFeed() {
    const f = st.on || need ? feed() : { chans: [], past: [], label: '' }, key = f.chans.join(',') + '|' + f.past.join(',');
    if (key === feedKey) return f;
    feedKey = key; await o.call({ t: 'sugg', chans: f.chans, past: f.past }); st.feed = f.label;
    return f;
  }

  /* ---------- predica e silenzio: lì non serve trascrivere ---------- */
  function levels(m) {
    if (!(st.on || need) || !m || !m.rms) return;
    const now = Date.now(); lv.push([now, m.rms]); while (lv.length && lv[0][0] < now - 10000) lv.shift();
  }
  function moment() {
    const I = o.input(); if (lv.length < 20) return 'ascolto';
    const n = I.inN || 0, ms = new Float64Array(n);
    lv.forEach(([, r]) => { for (let i = 0; i < n && i < r.length; i++) ms[i] += r[i] * r[i]; });
    const db = i => 10 * Math.log10(ms[i] / lv.length + 1e-12), role = r => { let b = -120; for (let i = 0; i < n; i++) if (I.ch[i] && I.ch[i].role === r) b = Math.max(b, db(i)); return b; };
    const v = role('voce'), p = role('pastore'), x = role('mix'), hasV = I.ch.slice(0, n).some(c => c && c.role === 'voce');
    /* culto del 20 dicembre: canti con le voci fra -33 e -45 dB; in predica voci fra -70 e -80 e pastore intorno a -50.
       Si ascolta solo quando le voci cantano davvero; il pastore che parla più forte delle voci mette in pausa. */
    if (hasV) {
      if (v < -58) return (p > -65 && p > v + 6) ? 'predica' : 'silenzio';
      if (p > v + 10) return 'predica';
      return 'ascolto';
    }
    if (p > -60 && p > x + 6) return 'predica';
    if (x < -55) return 'silenzio';
    return 'ascolto';
  }

  /* ---------- un giro: prendi gli ultimi 30 s, trascrivi, confronta ---------- */
  function wav16(pcm) {
    const h = Buffer.alloc(44), n = pcm.byteLength;
    h.write('RIFF', 0); h.writeUInt32LE(36 + n, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
    h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(n, 40);
    return Buffer.concat([h, Buffer.from(pcm.buffer, pcm.byteOffset, n)]);
  }
  function whisper(wavFile) {
    return new Promise(res => {
      let out = '', err = '', done = false;
      const p = spawn(bin(), ['-m', modelPath(), '-f', wavFile, '-l', 'it', '-t', '2', '-np', '-nt', '-mc', '0'], { windowsHide: true });
      try { os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch (e) {}
      const end = r => { if (!done) { done = true; clearTimeout(k); res(r); } };
      const k = setTimeout(() => { try { p.kill(); } catch (e) {} end({ ok: false, err: 'troppo lento' }); }, 9000);
      p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err += d; if (err.length > 4000) err = err.slice(-4000); });
      p.on('error', e => end({ ok: false, err: String(e.message || e) }));
      p.on('close', code => end(code === 0 ? { ok: true, text: out.replace(/\s+/g, ' ').trim() } : { ok: false, err: 'uscito con codice ' + code + ' ' + err.split('\n').filter(Boolean).slice(-2).join(' ') }));
    });
  }
  async function listen(g) {
    const wf = path.join(os.tmpdir(), 'proietta-suggeritore.wav');
    fs.writeFileSync(wf, wav16(g.pcm instanceof Int16Array ? g.pcm : new Int16Array(g.pcm)));
    const t0 = lastRun = Date.now(), r = await whisper(wf), took = Date.now() - t0;
    ms.n++; ms.tot += took; ms.max = Math.max(ms.max, took); if (r.err === 'troppo lento') ms.slow++;
    if (o.note) o.note(r.ok ? { tipo: 'testo', ms: took, testo: r.text } : { tipo: 'errore', codice: r.err });
    return Object.assign(r, { took: took });
  }
  async function tick() {
    if (!st.on || busy || prep) return;
    const calm = o.calm ? o.calm() : 0; if (calm && Date.now() - lastRun < (calm === 'letto' ? 10000 : CALM)) return;      // la strofa in onda è già riconosciuta: il canto è quello, basta controllare ogni tanto
    busy = true;
    try {
      const I = o.input();
      if (!I.open) { if (st.status !== 'senza-ingresso') set({ status: 'senza-ingresso', msg: 'L’ingresso da Dante è spento: il suggeritore riparte quando arriva l’audio.' }); return; }
      const f = await syncFeed();
      if (!f.chans.length && !f.past.length) { set({ status: 'senza-ingresso', msg: 'Dai il ruolo «voce» (o «mix») ad almeno un canale.' }); return; }
      const mo = moment();
      if (mo !== 'ascolto') {
        const ie = sug.idle(Date.now() / 1000);
        ie.forEach(e => o.log('suggeritore:', e.k, e.song.title, '(pausa)'));
        const V = st.vers && mo === 'predica' && f.past.length;
        if (st.status !== mo || ie.length) set({ status: mo, msg: V ? 'Parla il pastore: cerco i versetti.' : mo === 'predica' ? 'In pausa: parla il pastore.' : 'In pausa: non arriva voce.', song: sug.cur ? Object.assign({}, sug.cur) : null });
        if (V) {
          const g = await o.call({ t: 'sgrab', sec: WIN, slot: 'pastore' }, 5000); if (!g.ok || !g.pcm || g.seconds < 5) return;
          const r = await listen(g); if (!st.on || !r.ok) return;
          await verses(r.text); st.last = { ms: r.took, text: r.text.slice(-200), at: Date.now() }; o.send(view());
        }
        return;
      }
      const g = await o.call({ t: 'sgrab', sec: WIN }, 5000);
      if (!g.ok || !g.pcm || g.seconds < 8) { set({ status: 'ascolto', msg: 'Sto raccogliendo l’audio…' }); return; }
      loadLib();
      const r = await listen(g), took = r.took;
      if (!st.on) return;      // spento mentre calcolava: il risultato non serve più
      if (!r.ok) { o.log('suggeritore: whisper', r.err); set({ status: 'errore', msg: 'Il riconoscimento non riesce: ' + r.err }); return; }
      // senza canali «voce» predica e canti arrivano insieme dal mix: si cercano anche i versetti
      if (st.vers && !I.ch.slice(0, I.inN).some(c => c && c.role === 'voce')) await verses(r.text);
      const ev = sug.step(r.text, Date.now() / 1000);
      ev.forEach(e => { o.log('suggeritore:', e.k, e.song.title, e.song.sec || ''); if (o.note) o.note({ tipo: 'canto', evento: e.k, cosa: e.song.title, sezione: e.song.sec || '' }); });
      st.last = { ms: took, text: r.text.slice(0, 200), at: Date.now() };
      set({ status: 'ascolto', msg: '', song: sug.cur ? Object.assign({}, sug.cur) : null });
    } catch (e) { o.log('suggeritore: errore', String(e && e.stack || e)); set({ status: 'errore', msg: 'Errore del suggeritore: ' + String(e.message || e) }); }
    finally { busy = false; }
  }

  async function start() {
    if (prep) return;
    if (!fs.existsSync(bin())) { set({ status: 'non-disponibile', msg: 'Il riconoscimento non è disponibile su questo computer (serve Windows a 64 bit).' }); return; }
    set({ status: 'preparo', msg: 'Preparo il suggeritore…' });
    prep = ensureModel().then(() => { prep = null; sug = new Suggester(sug.lib); sug.setScaletta(scal); loadLib(); lv.length = 0; set({ status: 'ascolto', msg: 'Sto raccogliendo l’audio…', progress: 0 });
      if (!timer) timer = setInterval(tick, STEP); }, e => { prep = null; o.log('suggeritore: modello', String(e.message || e)); set({ status: 'errore', msg: 'Non riesco a preparare il modello: ' + String(e.message || e) + '. Controlla internet e riprova.' }); });
    await prep;
  }
  async function stop() {
    if (timer) { clearInterval(timer); timer = null; }
    sug.clear();
    if (!need) { feedKey = ''; lv.length = 0; try { await o.call({ t: 'sugg', chans: [] }); } catch (e) {} }
    if (vw) { const w = vw; vw = null; vFile = ''; w.terminate(); }
    set({ status: 'spento', msg: '', song: null, verse: null, feed: '' });
  }

  return {
    view: view,
    setBoot(v) { st.atBoot = !!v; save(); o.log('suggeritore all\'avvio:', st.atBoot ? 'acceso' : 'spento'); o.send(view()); return view(); },
    async setOn(on) { st.on = !!on; o.log('suggeritore', st.on ? 'acceso' : 'spento'); if (st.on) await start(); else await stop(); return view(); },
    setVers(v) { st.vers = !!v; save(); o.log('versetti:', st.vers ? 'accesi' : 'spenti'); if (!st.vers) { st.verse = null; vAsk({ t: 'via' }); } o.send(view()); return view(); },
    rejectVerse() { vAsk({ t: 'no', at: Date.now() / 1000 }); set({ verse: null }); return view(); },
    reject(id) { sug.rejectSong(String(id), Date.now() / 1000); set({ song: null }); return view(); },
    scaletta(ids) { scal = Array.isArray(ids) ? ids.map(String).slice(0, 200) : []; sug.setScaletta(scal); },
    levels: levels,
    /* per il motore ElevenLabs, che usa gli stessi canali, la stessa libreria e la stessa Bibbia */
    shared: { active: () => st.on && o.input().open, sync: syncFeed, moment: moment, library: () => { loadLib(); return sug.lib; }, scaletta: () => scal, bible: () => (st.vers && vFile ? { file: vFile, ids: bibIds } : (st.vers && vReady().catch(() => {}), null)) },
    stats() { const r = { n: ms.n, ms: ms.n ? ms.tot / ms.n : 0, max: ms.max, slow: ms.slow }; ms = { n: 0, tot: 0, max: 0, slow: 0 }; return r; },
    inputChanged() { feedKey = ''; },
    /* l'orecchio è uno solo: la strofa in risalto usa gli stessi canali e gli stessi livelli, anche a suggeritore spento */
    ear: { need(v) { v = !!v; if (v === need) return; need = v; if (!need && !st.on) { feedKey = ''; lv.length = 0; o.call({ t: 'sugg', chans: [] }).catch(() => {}); } }, sync: syncFeed, moment: moment },
    boot() { if (st.on) start(); }
  };
}

module.exports = { create, MODEL };
