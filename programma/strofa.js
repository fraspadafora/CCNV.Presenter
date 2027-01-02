'use strict';
/* Strofa in risalto: con il testo intero di un canto in onda, riconosce la strofa che si sta cantando e la dice alla regia,
   che abbassa appena le altre sugli schermi. Se non è sicuro, o se si parla, dice «nessuna» e si vede tutto il canto come sempre.
   Il calcolo sta in un processo a parte (strofa-host.js) e gira solo mentre c'è in onda il testo intero di un canto. */
const fs = require('fs'), path = require('path'), crypto = require('crypto');

// il modello lo pubblica l'automazione dei pacchetti insieme a questa versione (build/modello_strofa.py); le versioni dopo usano lo stesso file
const BASE = 'https://github.com/fraspadafora/CCNV.Presenter/releases/download/v0.16.0/';
const MODEL = require('./strofa-modello.json');       // [{ name, size, sha256 }]
const EVERY = 2000, WIN = 8, WIN_L = 5;                          // ogni 2 s ascolta gli ultimi 8 s

function create(o) {
  const dir = path.join(o.dataDir, 'strofa'), file = path.join(o.dataDir, 'strofa.json');
  let cfg = { on: true }; try { cfg = Object.assign(cfg, JSON.parse(fs.readFileSync(file, 'utf8'))); } catch (e) {}
  const st = { on: !!cfg.on, status: 'spento', msg: '', progress: 0, key: '', blk: null, p: 0 };
  let host = null, ready = false, prep = null, song = null, timer = null, busy = 0, last = 0, fails = 0, quit = false, mood = '';
  let ms = { n: 0, tot: 0, max: 0, lit: 0, on: 0 };
  const view = () => Object.assign({}, st);
  function set(k) { let ch = false; for (const x in k) if (st[x] !== k[x]) { st[x] = k[x]; ch = true; } if (ch) o.send(view()); }
  const modelDir = () => process.env.PROIETTA_STROFA_MODELLO || dir, ortDir = () => process.env.PROIETTA_ORT || path.join(o.codeDir, 'ort', 'node_modules');
  const have = () => MODEL.every(m => { try { return fs.statSync(path.join(modelDir(), m.name)).size === m.size; } catch (e) { return false; } });
  const possible = () => fs.existsSync(path.join(ortDir(), 'onnxruntime-node', 'bin', 'napi-v6', process.platform, process.arch, 'onnxruntime_binding.node'));

  async function download() {
    fs.mkdirSync(dir, { recursive: true });
    const total = MODEL.reduce((a, m) => a + m.size, 0); let done = 0;
    for (const m of MODEL) {
      const f = path.join(dir, m.name); try { if (fs.statSync(f).size === m.size) { done += m.size; continue; } } catch (e) {}
      const r = await o.fetch(BASE + m.name); if (!r.ok) throw new Error('il server ha risposto ' + r.status);
      const fd = fs.openSync(f + '.part', 'w'), h = crypto.createHash('sha256'), rd = r.body.getReader(); let got = 0;
      try { for (;;) { const { done: end, value } = await rd.read(); if (end) break; fs.writeSync(fd, value); h.update(value); got += value.length; set({ status: 'scarico', msg: 'Scarico il modello di riconoscimento (' + Math.round(total / 1e6) + ' MB, una volta sola)…', progress: Math.floor((done + got) / total * 100) }); } }
      finally { fs.closeSync(fd); }
      if (h.digest('hex') !== m.sha256) { try { fs.unlinkSync(f + '.part'); } catch (e) {} throw new Error('il file scaricato non è quello giusto'); }
      fs.renameSync(f + '.part', f); done += m.size;
    }
    o.log('strofa in risalto: modello scaricato');
  }
  function spawn() {
    if (host) return;
    ready = false; busy = 0;
    const p = host = o.fork(path.join(o.codeDir, 'strofa-host.js'), { PROIETTA_ORT: ortDir(), PROIETTA_STROFA_MODELLO: modelDir() });
    p.on('message', m => {
      if (p !== host || !m) return;
      if (m.t === 'pronto') { ready = true; o.log('strofa in risalto: pronta in', m.ms, 'ms'); if (song) p.postMessage({ t: 'canto', song: song }); state(); }
      else if (m.t === 'fatto') { busy = 0; fails = 0; ms.n++; ms.tot += m.ms; ms.max = Math.max(ms.max, m.ms); }
      else if (m.t === 'strofa') { if (!song || m.key !== song.key || !st.on) return; if (m.blk !== st.blk) o.log('strofa in risalto:', m.blk === null ? 'nessuna' : (m.blk + 1) + 'ª', '(' + Math.round(m.p * 100) + '%)', song.title); set({ blk: m.blk, p: m.p }); }
      else if (m.t === 'nota') o.log('strofa in risalto:', m.msg);
      else if (m.t === 'errore') { busy = 0; o.log('strofa in risalto: errore', m.msg); if (m.fatal) { fails = 9; stop(); set({ status: 'errore', msg: 'La strofa in risalto non riesce a partire: ' + m.msg.split('\n')[0] }); } }
    });
    p.on('exit', c => {
      if (p !== host) return; host = null; ready = false; busy = 0; set({ blk: null });
      if (quit || !st.on || !song) return;
      o.log('strofa in risalto: il processo è uscito, codice', c);
      if (++fails < 4) setTimeout(run, 1500 * fails); else set({ status: 'errore', msg: 'Il riconoscimento della strofa si è fermato. Spegni e riaccendi per riprovare.' });
    });
  }
  function stop() { const p = host; host = null; ready = false; busy = 0; if (p) { try { p.kill(); } catch (e) {} } }
  function state() {
    if (!st.on) return set({ status: 'spento', msg: '', blk: null });
    if (st.status === 'errore' && fails >= 4) return;
    if (prep) return;
    if (!possible()) return set({ status: 'non-disponibile', msg: 'Funziona con il programma installato su Windows.', blk: null });
    if (!song) return set({ status: 'pronto', msg: 'Si attiva quando è in onda il testo intero di un canto.', blk: null });
    if (!o.input().open) return set({ status: 'senza-ingresso', msg: 'L’ingresso da Dante è spento: accendilo in Strumenti → Suggeritore Canti.', blk: null });
    if (!ready) return set({ status: 'preparo', msg: 'Preparo il riconoscimento…' });
    set({ status: 'ascolto', msg: mood === 'silenzio' ? 'Non arriva voce: testo intero.' : mood === 'predica' && !song.letto ? 'Parla il pastore: testo intero.' : '' });
  }
  async function run() {
    if (!st.on || !possible()) return state();
    if (!have() && !process.env.PROIETTA_STROFA_MODELLO) {
      if (prep) return;
      prep = download().then(() => { prep = null; run(); }, e => { prep = null; o.log('strofa in risalto: modello', String(e.message || e)); set({ status: 'errore', msg: 'Non riesco a scaricare il modello: ' + String(e.message || e) + '. Controlla internet, poi spegni e riaccendi.' }); });
      return;
    }
    o.ear.need(!!song);
    if (song) { spawn(); if (!timer) timer = setInterval(tick, 250); }
    else if (timer) { clearInterval(timer); timer = null; }
    state();
  }
  async function tick() {
    if (!st.on || !song) return;
    ms.on += 0.25; if (st.blk !== null) ms.lit += 0.25;
    if (!ready || !host) return;
    const now = Date.now();
    if (busy) { if (now - busy > 20000) { o.log('strofa in risalto: troppo lenta, riavvio il calcolo'); fails++; stop(); set({ blk: null }); run(); } return; }
    if (now - last < EVERY) return;
    last = busy = now; let sent = false;
    try {
      if (!o.input().open) { mood = ''; state(); return; }
      const f = await o.ear.sync(), leg = song.letto; if (!(leg ? f.past : f.chans).length) { set({ status: 'senza-ingresso', msg: 'Dai il ruolo ' + (leg ? '«pastore»' : '«voce»') + ' (o «mix») ad almeno un canale.', blk: null }); return; }
      const mo = o.ear.moment(); if (mo !== mood) { mood = mo; state(); }
      if (leg ? mo === 'silenzio' : mo !== 'ascolto') { if (host) host.postMessage({ t: 'pausa' }); return; }
      const g = await o.call({ t: 'sgrab', sec: leg ? WIN_L : WIN, slot: leg && (mo === 'predica' || !f.chans.length) ? 'pastore' : 'voci' }, 3000);
      if (!g.ok || !g.pcm || g.seconds < 3 || !host || !song) return;
      state();
      host.postMessage({ t: 'audio', pcm: g.pcm, peak: g.peak, at: Date.now() }); sent = true;
    } catch (e) { o.log('strofa in risalto: errore', String(e && e.message || e)); }
    finally { if (!sent) busy = 0; }
  }
  return {
    view: view,
    setOn(v) { st.on = !!v; fails = 0; try { fs.writeFileSync(file, JSON.stringify({ on: st.on }, null, 2)); } catch (e) {} o.log('strofa in risalto', st.on ? 'accesa' : 'spenta'); if (st.on) { st.status = ''; run(); } else { o.ear.need(false); if (timer) { clearInterval(timer); timer = null; } stop(); state(); } return view(); },
    /* s: { key, title, blocks } oppure niente. Il processo resta pronto fra un canto e l'altro: caricarlo costa un paio di secondi */
    song(s) { s = s && s.key && Array.isArray(s.blocks) && s.blocks.length > 1 ? { key: String(s.key), title: String(s.title || ''), letto: !!s.letto, blocks: s.blocks.map(String).slice(0, s.letto ? 150 : 60) } : null;
      if ((s && s.key) === (song && song.key)) return; song = s; mood = ''; st.key = s ? s.key : ''; set({ blk: null, p: 0 });
      if (host && ready) host.postMessage({ t: 'canto', song: s }); run(); },
    calm: () => (st.on && st.blk !== null ? (song && song.letto ? 'letto' : 'canto') : 0),
    wants: () => st.on && possible(),
    boot() { run(); },
    stats() { const r = ms; ms = { n: 0, tot: 0, max: 0, lit: 0, on: 0 }; return r; },
    quit() { quit = true; stop(); }
  };
}
module.exports = { create: create, MODEL: MODEL };
