'use strict';
/* Finestre di Proietta: regia e proiezione. Il resto vive in server.js e nella cartella web. */
const { app, BrowserWindow, screen, ipcMain, session, powerSaveBlocker, Menu, shell, dialog, net, utilityProcess, webFrameMain, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const { Worker } = require('worker_threads');
const server = require('./server');
const updater = require('./aggiorna');
const suggeritore = require('./suggeritore');
const eleven = require('./eleven.js');
const strofa = require('./strofa');

function start(cfg) {
  const preload = path.join(cfg.codeDir, 'preload.js');
  let srv = null, regia = null, out = null, outDisplay = null, base = '';

  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
  /* audio più robusto: con il computer sotto sforzo (si apre una finestra, Esplora file, Edge…) il suono non deve saltare.
     Riserva più ampia nell'uscita audio di Chromium e processo audio a priorità alta su Windows. Vale dal prossimo avvio. */
  const AVVIO = path.join(cfg.dataDir, 'avvio.json');
  // spento di serie: il 20 dicembre con Dante Virtual Soundcard in modalità Windows l'audio non usciva più con questa opzione
  let avvio = { audioRobusto: false };
  try { avvio = Object.assign(avvio, JSON.parse(fs.readFileSync(AVVIO, 'utf8'))); } catch (e) {}
  const avvioAttivo = Object.assign({}, avvio);
  if (avvio.audioRobusto) {
    app.commandLine.appendSwitch('audio-buffer-size', '2048');
    if (process.platform === 'win32') app.commandLine.appendSwitch('audio-process-high-priority');
  }
  if (!app.requestSingleInstanceLock()) { app.quit(); return; }
  app.on('second-instance', () => { if (regia) { if (regia.isMinimized()) regia.restore(); regia.focus(); } });

  const isOurs = wc => !!wc && [regia, out].some(w => w && !w.isDestroyed() && w.webContents === wc);
  function displays() {
    const here = regia && !regia.isDestroyed() ? screen.getDisplayMatching(regia.getBounds()).id : null;
    const prim = screen.getPrimaryDisplay().id;
    return screen.getAllDisplays().map((d, i) => ({
      id: String(d.id), label: d.label || ('Schermo ' + (i + 1)), width: d.size.width, height: d.size.height,
      primary: d.id === prim, sameAsRegia: d.id === here, hasOutput: outDisplay !== null && String(outDisplay) === String(d.id)
    }));
  }
  const notify = () => { if (regia && !regia.isDestroyed()) regia.webContents.send('displays'); };
  function closeOutput() {
    const w = out; out = null; outDisplay = null;
    if (w && !w.isDestroyed()) w.destroy();
    notify();
  }
  function openOutput(id) {
    const d = screen.getAllDisplays().find(x => String(x.id) === String(id));
    if (!d) return false;
    closeOutput();
    const same = regia && !regia.isDestroyed() && screen.getDisplayMatching(regia.getBounds()).id === d.id;
    const b = same ? { x: d.workArea.x + 40, y: d.workArea.y + 40, width: 960, height: 540 } : d.bounds;
    const w = new BrowserWindow({
      x: b.x, y: b.y, width: b.width, height: b.height, show: false, frame: same, title: 'Proietta, proiezione di prova',
      backgroundColor: '#000000', skipTaskbar: !same, autoHideMenuBar: true, useContentSize: same,
      webPreferences: { preload: preload, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
    });
    out = w; outDisplay = d.id;
    w.setMenuBarVisibility(false);
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.loadURL(base + '/?main=1#uscita');
    w.once('ready-to-show', () => {
      if (w.isDestroyed()) return;
      if (!same) {
        w.setBounds(d.bounds);
        w.showInactive();
        if (process.platform === 'darwin') w.setSimpleFullScreen(true); else w.setFullScreen(true);
      } else w.showInactive();
    });
    w.on('closed', () => { if (out === w) { out = null; outDisplay = null; notify(); } });
    notify();
    return true;
  }

  /* ---------- uscita ASIO: motore audio in un processo separato ---------- */
  const asioOk = process.platform === 'win32' || !!process.env.PROIETTA_ASIO_FAKE || !!process.env.PROIETTA_ASIO_API;
  const asio = { proc: null, seq: 0, wait: new Map(), want: null, quitting: false, restarts: 0, stats: null,
    state: { available: asioOk, open: false, dev: null, rate: 0, frameSize: 0, latency: 0, gen: 0, err: '' } };
  const alog = (...a) => { try { if (srv) srv.log('audio', ...a); } catch (e) {} };
  const asioBroadcast = () => [regia, out].forEach(w => { if (w && !w.isDestroyed()) w.webContents.send('asio', asio.state); });
  function asioProc() {
    if (asio.proc) return asio.proc;
    const p = utilityProcess.fork(path.join(cfg.codeDir, 'asio-host.js'), [], {
      serviceName: 'Proietta audio', stdio: 'pipe',
      env: Object.assign({}, process.env, { PROIETTA_ASIO_DIR: path.join(cfg.codeDir, 'asio', process.platform + '-' + process.arch) })
    });
    if (p.stdout) p.stdout.on('data', d => alog(String(d).trim()));
    if (p.stderr) p.stderr.on('data', d => alog(String(d).trim()));
    p.on('message', m => {
      if (m && m.id && asio.wait.has(m.id)) { const f = asio.wait.get(m.id); asio.wait.delete(m.id); f(m); return; }
      if (!m) return;
      if (m.t === 'stats') { asio.stats = m; return; }
      if (m.t === 'inlev') { if (regia && !regia.isDestroyed()) regia.webContents.send('in:lev', m); levTrack(m); sugg.levels(m); return; }
      if (m.t === 'recst' && !m.rec.on) { inp.diary = null; inp.rec = { on: false, err: m.rec.err || '', last: m.rec.dir || '' }; inBroadcast(); return; }
      if (m.t === 'recst') { inp.rec = Object.assign({}, m.rec, { started: inp.rec && inp.rec.started, auto: inp.rec && inp.rec.auto }); inBroadcast(); return; }
      if (m.t === 'log') { alog(m.msg); return; }
      if (m.t === 'error') { alog('errore:', m.msg, m.raw || ''); asio.state.err = m.msg; asioBroadcast(); }
    });
    p.on('exit', code => {
      if (asio.proc !== p) return;
      asio.proc = null;
      asio.wait.forEach(f => f({ ok: false, err: 'Il motore audio si è fermato.' })); asio.wait.clear();
      const was = asio.state.open;
      Object.assign(asio.state, { open: false, gen: asio.state.gen + 1 });
      if (asio.quitting) return;
      alog('il motore audio è uscito, codice', code);
      if (inp.rec && inp.rec.on) { alog('registrazione interrotta: il motore audio si è fermato'); inp.rec = { on: false, err: 'La registrazione si è interrotta perché il motore audio si è fermato. I file fino a quel momento sono salvi.' }; }
      Object.assign(inp.state, { open: false });
      if (inp.cfg.on && asio.restarts < 5) setTimeout(() => { if (inp.cfg.on && !inp.state.open) inApply(); }, 1500);
      inBroadcast();
      if (was && asio.want && asio.restarts < 5) {
        asio.restarts++;
        asio.state.err = 'Il motore audio si è fermato: lo riavvio.';
        asioBroadcast();
        setTimeout(() => { if (asio.want && !asio.state.open) asioOpen(asio.want); }, 1000);
      } else asioBroadcast();
    });
    asio.proc = p;
    return p;
  }
  function asioCall(msg, ms) {
    return new Promise(res => {
      const id = ++asio.seq;
      asio.wait.set(id, res);
      try { asioProc().postMessage(Object.assign({ id: id }, msg)); } catch (e) { asio.wait.delete(id); res({ ok: false, err: 'Il motore audio non parte.', raw: String(e) }); return; }
      setTimeout(() => { if (asio.wait.has(id)) { asio.wait.delete(id); res({ ok: false, err: 'Il motore audio non risponde.' }); } }, ms || 15000);
    });
  }
  async function asioOpen(dev) {
    asio.want = dev;
    const r = await asioCall({ t: 'open', dev: dev }, 20000);
    if (r.ok) { Object.assign(asio.state, { open: true, dev: dev, rate: r.rate, frameSize: r.frameSize, latency: r.latency || 0, err: '' }); if (!r.same) alog('ASIO aperto:', dev.name, 'canali', dev.first + 1, '-', dev.first + 2, r.rate, 'Hz, blocco', r.frameSize); }
    else { Object.assign(asio.state, { open: false, dev: dev, err: r.err || 'ASIO non si apre.' }); alog('ASIO non si apre:', dev.name, r.err || '', r.raw || ''); }
    asioBroadcast();
    return Object.assign({}, r, { state: asio.state });
  }
  async function asioClose() {
    asio.want = null; asio.restarts = 0;
    if (asio.proc) await asioCall({ t: 'close' });
    Object.assign(asio.state, { open: false, dev: null, err: '' });
    asioBroadcast();
    return { ok: true, state: asio.state };
  }
  ipcMain.handle('asio:state', e => (isOurs(e.sender) ? asio.state : null));
  ipcMain.handle('asio:list', e => (isOurs(e.sender) && asioOk ? asioCall({ t: 'list' }, 20000) : { ok: false, devices: [] }));
  ipcMain.handle('asio:open', (e, d) => {
    if (!isOurs(e.sender) || !asioOk) return { ok: false, err: 'ASIO non è disponibile su questo computer.' };
    return asioOpen({ name: String((d && d.name) || ''), first: Math.max(0, parseInt(d && d.first, 10) || 0) });
  });
  ipcMain.handle('asio:close', e => (isOurs(e.sender) ? asioClose() : null));
  ipcMain.handle('asio:test', (e, m) => (isOurs(e.sender) && process.env.PROIETTA_ASIO_FAKE ? (m === 'stats' ? asio.stats : asioCall({ t: 'dump' })) : null));
  ipcMain.on('asio:port', e => {
    const port = e.ports && e.ports[0];
    if (!port) return;
    if (!isOurs(e.sender) || !asioOk) { try { port.close(); } catch (_) {} return; }
    asioProc().postMessage({ t: 'src', id: e.sender.id + '-' + (++asio.seq) }, [port]);
  });

  /* ---------- uscita NDI: finestre invisibili disegnano la proiezione, un thread la manda in rete ---------- */
  const NDI_DEF = { schermo: false, testo: false, audio: false, nome: 'Proietta', fps: 30 };
  const ndiFile = path.join(cfg.dataDir, 'ndi.json');
  const ndi = { cfg: Object.assign({}, NDI_DEF), worker: null, wins: {}, sigs: {}, available: null, err: '', version: '', sources: [], quitting: false };
  try { Object.assign(ndi.cfg, JSON.parse(fs.readFileSync(ndiFile, 'utf8'))); } catch (e) {}
  const ndiLibs = () => [process.env.PROIETTA_NDI_LIB, path.join(cfg.codeDir, 'ndi', process.platform === 'win32' ? 'Processing.NDI.Lib.x64.dll' : process.platform === 'darwin' ? 'libndi.dylib' : 'libndi.so.6')].filter(Boolean);
  const nlog = (...a) => { try { if (srv) srv.log('ndi', ...a); } catch (e) {} };
  const ndiPublic = () => ({ cfg: ndi.cfg, available: ndi.available, err: ndi.err, version: ndi.version, sources: ndi.sources });
  const ndiBroadcast = () => { if (regia && !regia.isDestroyed()) regia.webContents.send('ndi', ndiPublic()); };
  function ndiCheck() {
    if (ndi.available !== null) return ndi.available;
    try { const m = require('./ndi'); ndi.available = !!m.load(ndiLibs()); ndi.err = ndi.available ? '' : m.error(); ndi.version = ndi.available ? m.version() : ''; }
    catch (e) { ndi.available = false; ndi.err = String(e && e.message || e); }
    if (!ndi.available) nlog('libreria NDI non disponibile:', ndi.err);
    return ndi.available;
  }
  function ndiWorker() {
    if (ndi.worker) return ndi.worker;
    const w = new Worker(path.join(cfg.codeDir, 'ndi-worker.js'), { workerData: { libs: ndiLibs(), debug: !!process.env.PROIETTA_NDI_DEBUG, numlog: process.env.PROIETTA_NDI_NUMLOG || '' } });
    w.on('message', m => {
      if (m.t === 'error') { ndi.err = m.msg; nlog('errore:', m.msg); ndiBroadcast(); }
      else if (m.t === 'open') { ndi.err = ''; nlog('sorgente attiva:', m.name, '(' + m.version + ')'); }
      else if (m.t === 'stats') { ndi.sources = m.sources; ndiBroadcast(); }
      else if (m.t === 'conns') ndiConns(m.id, m.n);
      else if (m.t === 'log') nlog(m.msg);
    });
    w.on('error', e => nlog('il thread NDI si è fermato:', String(e && e.stack || e)));
    w.on('exit', () => {
      if (ndi.worker !== w) return;
      ndi.worker = null; ndi.sources = [];
      if (ndi.quitting) return;
      Object.keys(ndi.wins).forEach(ndiClose);
      setTimeout(ndiApply, 2000);                               // riparte da solo
      ndiBroadcast();
    });
    ndi.worker = w;
    return w;
  }
  function ndiOpen(kind) {
    const c = ndi.cfg, name = (c.nome || 'Proietta') + ' - ' + (kind === 'testo' ? 'Testo' : 'Schermo');
    const audio = kind === 'schermo' && !!c.audio, alpha = kind === 'testo';
    ndiWorker().postMessage({ t: 'open', id: kind, name: name, alpha: alpha, fps: c.fps });
    const w = new BrowserWindow({
      // mezza misura a doppia densità: l'immagine esce sempre a 1920×1080, anche su un portatile con lo schermo più piccolo
      show: false, width: 960, height: 540, useContentSize: true, frame: false, resizable: false, transparent: alpha,
      backgroundColor: alpha ? '#00000000' : '#000000', skipTaskbar: true,
      webPreferences: { offscreen: { deviceScaleFactor: 2 }, preload: preload, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
    });
    w.webContents.setFrameRate(c.fps);
    w.webContents.on('paint', (e, dirty, img) => {
      if (!ndi.worker) return;
      const sz = img.getSize(), bm = img.toBitmap();
      if ((sz.width !== 1920 || sz.height !== 1080) && !w._warned) { w._warned = true; nlog('la pagina NDI ' + kind + ' esce a ' + sz.width + '×' + sz.height + ': la porto a 1920×1080'); }
      // passo i pixel al thread NDI senza copiarli di nuovo (8 MB a fotogramma), se il buffer è tutto loro
      let ab = bm.buffer;
      if (bm.byteOffset !== 0 || bm.byteLength !== ab.byteLength) ab = ab.slice(bm.byteOffset, bm.byteOffset + bm.byteLength);
      try { ndi.worker.postMessage({ t: 'frame', id: kind, buf: ab, w: sz.width, h: sz.height }, [ab]); }
      catch (err) { const c = bm.buffer.slice(bm.byteOffset, bm.byteOffset + bm.byteLength); ndi.worker.postMessage({ t: 'frame', id: kind, buf: c, w: sz.width, h: sz.height }, [c]); }
    });
    w.webContents.on('render-process-gone', () => { nlog('pagina NDI ' + kind + ' fermata: la riapro'); setTimeout(() => { if (ndi.wins[kind] === w && !w.isDestroyed()) w.reload(); }, 1000); });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.loadURL(base + '/?ndi=' + kind + (audio ? '&ndiaudio=1' : '') + '#' + (alpha ? 'testo' : 'uscita'));
    ndi.wins[kind] = w;
    ndi.sigs[kind] = [c.nome, c.fps, audio].join('|');
  }
  /* nessuno riceve la sorgente: dopo 10 s la pagina ferma i video e disegna al massimo 2 volte al secondo (testi e immagini si aggiornano comunque);
     quando arriva un ricevitore riparte subito */
  function ndiSleep(kind, on) {
    const w = ndi.wins[kind]; if (!w || w.isDestroyed() || !!w._sleep === on) return;
    w._sleep = on;
    try { w.webContents.setFrameRate(on ? 2 : ndi.cfg.fps); w.webContents.send('ndi:riposo', on); if (!on) w.webContents.invalidate(); } catch (e) {}
    if (!on && ndi.worker) ndi.worker.postMessage({ t: 'sveglia', id: kind });
    nlog('Proietta - ' + (kind === 'testo' ? 'Testo' : 'Schermo') + ':', on ? 'nessun ricevitore, a riposo' : 'ricevitore collegato, riparte');
  }
  function ndiConns(kind, n) {
    const w = ndi.wins[kind]; if (!w) return;
    clearTimeout(w._sleepT);
    if (n > 0) ndiSleep(kind, false); else w._sleepT = setTimeout(() => { if (ndi.wins[kind] === w) ndiSleep(kind, true); }, 10000);
  }
  function ndiClose(kind) {
    const w = ndi.wins[kind];
    if (w) clearTimeout(w._sleepT);
    delete ndi.wins[kind]; delete ndi.sigs[kind];
    if (w && !w.isDestroyed()) w.destroy();
    if (ndi.worker) ndi.worker.postMessage({ t: 'close', id: kind });
  }
  function ndiApply() {
    if (!base) return;
    const want = ['schermo', 'testo'].filter(k => ndi.cfg[k]);
    if (want.length && !ndiCheck()) { ndiBroadcast(); return; }
    ['schermo', 'testo'].forEach(k => {
      const sig = [ndi.cfg.nome, ndi.cfg.fps, k === 'schermo' && !!ndi.cfg.audio].join('|');
      if (want.indexOf(k) < 0) { if (ndi.wins[k]) ndiClose(k); return; }
      if (ndi.wins[k] && ndi.sigs[k] === sig) return;
      if (ndi.wins[k]) ndiClose(k);
      ndiOpen(k);
    });
    if (!want.length && ndi.worker) { const w = ndi.worker; ndi.worker = null; ndi.sources = []; w.postMessage({ t: 'stop' }); }
    ndiBroadcast();
  }
  const isNdiWin = wc => Object.keys(ndi.wins).find(k => ndi.wins[k] && !ndi.wins[k].isDestroyed() && ndi.wins[k].webContents === wc);
  ipcMain.handle('avvio:state', e => (isOurs(e.sender) ? { now: avvio, active: avvioAttivo } : null));
  ipcMain.on('avvio:report', (e, r) => {
    if (!isOurs(e.sender) || !r) return;
    alog('uscita audio: riserva ' + (+r.base * 1000).toFixed(1) + ' ms, ritardo di uscita ' + (+r.out * 1000).toFixed(1) + ' ms; audio robusto ' + (avvioAttivo.audioRobusto ? 'attivo' : 'spento'));
  });
  ipcMain.handle('avvio:set', (e, k) => {
    if (!isOurs(e.sender) || !k) return null;
    if ('audioRobusto' in k) avvio.audioRobusto = !!k.audioRobusto;
    try { fs.writeFileSync(AVVIO, JSON.stringify(avvio, null, 1)); } catch (err) {}
    return { now: avvio, active: avvioAttivo };
  });
  ipcMain.handle('ndi:state', e => { if (!isOurs(e.sender)) return null; ndiCheck(); return ndiPublic(); });
  ipcMain.handle('ndi:set', (e, c) => {
    if (!isOurs(e.sender) || !c) return null;
    const n = ndi.cfg;
    n.schermo = !!c.schermo; n.testo = !!c.testo; n.audio = !!c.audio;
    if (typeof c.nome === 'string' && c.nome.trim()) n.nome = c.nome.trim().slice(0, 40);
    if ([25, 30, 50, 60].indexOf(+c.fps) >= 0) n.fps = +c.fps;
    try { fs.writeFileSync(ndiFile, JSON.stringify(n, null, 1)); } catch (err) { nlog('non riesco a salvare ndi.json', String(err)); }
    nlog('impostazioni:', JSON.stringify(n));
    ndiApply();
    return ndiPublic();
  });
  ipcMain.on('ndi:port', e => {
    const port = e.ports && e.ports[0];
    if (!port) return;
    const kind = isNdiWin(e.sender);
    if (!kind) { try { port.close(); } catch (_) {} return; }
    port.on('message', ev => { if (ndi.worker && ndi.wins[kind]) ndi.worker.postMessage({ t: 'audio', id: kind, buf: ev.data, rate: 48000 }); });
    port.start();
  });

  ipcMain.handle('displays', e => (isOurs(e.sender) ? displays() : []));
  /* aggiornamento dall'interno del programma: la cartella dati non viene mai toccata */
  const upd = updater.create({ codeDir: cfg.codeDir, dataDir: cfg.dataDir, external: cfg.external, fetch: (u, o) => net.fetch(u, o),
    log: function () { try { if (srv) srv.log.apply(null, arguments); } catch (e) {} } });
  upd.onChange(s => { if (regia && !regia.isDestroyed()) regia.webContents.send('upd', s); });
  const updCall = async (e, fn) => {
    if (!isOurs(e.sender)) return null;
    try { const r = await fn(); return { ok: true, result: r, state: upd.state() }; }
    catch (err) { return { ok: false, error: String((err && err.message) || err), code: err && err.code, state: upd.state() }; }
  };
  ipcMain.handle('upd:state', e => (isOurs(e.sender) ? upd.state() : null));
  ipcMain.handle('upd:check', e => updCall(e, () => upd.check()));
  ipcMain.handle('upd:download', e => updCall(e, () => upd.download()));
  ipcMain.handle('upd:file', e => updCall(e, async () => {
    const r = await dialog.showOpenDialog(regia, { title: 'Scegli il pacchetto di Proietta', buttonLabel: 'Usa questo file',
      filters: [{ name: 'Pacchetto di Proietta (.zip)', extensions: ['zip'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    return upd.fromFile(r.filePaths[0]);
  }));
  ipcMain.handle('upd:discard', e => updCall(e, async () => upd.discard()));
  ipcMain.handle('upd:restart', (e, mode) => updCall(e, async () => upd.restart(mode === 'ripristina' ? 'ripristina' : 'aggiorna', () => app.quit())));

  /* ---------- ingresso da Dante (ASIO): livelli, registrazione per le prove, diario della proiezione ---------- */
  const IN_FILE = path.join(cfg.dataDir, 'ingresso.json');
  const IN_LABELS = ['Voce 1', 'Voce 2', 'Voce 3', 'Voce 4', 'Pastore 1', 'Pastore 2', 'Streaming Sx', 'Streaming Dx'];
  const IN_ROLES = ['voce', 'voce', 'voce', 'voce', 'pastore', 'pastore', 'mix', 'mix'];
  function inDefaults() {
    return { on: false, api: 'asio', name: '', parts: [], first: 0, n: 8,
      ch: Array.from({ length: 32 }, (_, i) => ({ label: IN_LABELS[i] || 'Canale ' + (i + 1), role: IN_ROLES[i] || 'altro', rec: i < 8 })) };
  }
  function inClean(c) {
    const d = inDefaults(), o = Object.assign({}, d, c || {});
    o.on = !!o.on; o.name = String(o.name || ''); o.api = o.api === 'wasapi' ? 'wasapi' : 'asio';
    delete o.auto;
    o.parts = Array.isArray(o.parts) ? o.parts.map(String).slice(0, 32) : []; o.first = Math.max(0, Math.min(63, o.first | 0)); o.n = Math.max(1, Math.min(32, o.n | 0 || 8));
    o.ch = d.ch.map((x, i) => {
      const y = (c && Array.isArray(c.ch) && c.ch[i]) || {};
      return { label: String(y.label != null ? y.label : x.label).slice(0, 40), role: ['voce', 'pastore', 'mix', 'altro'].indexOf(y.role) >= 0 ? y.role : x.role, rec: y.rec != null ? !!y.rec : x.rec };
    });
    return o;
  }
  let inCfg0 = null; try { inCfg0 = JSON.parse(fs.readFileSync(IN_FILE, 'utf8')); } catch (e) {}
  const inp = { cfg: inClean(inCfg0), state: { open: false, rate: 0, inN: 0, inMax: 0, err: '' }, rec: { on: false }, diary: null };
  function inSave() { try { fs.writeFileSync(IN_FILE, JSON.stringify(inp.cfg, null, 2)); } catch (e) { alog('ingresso: non salvo le impostazioni', e.message); } }
  function inView() { return { available: asioOk, cfg: inp.cfg, state: inp.state, rec: inp.rec, prog: progGet(), progNext: nextGet(), dir: path.join(cfg.dataDir, 'registrazioni') }; }
  function inBroadcast() { if (regia && !regia.isDestroyed()) regia.webContents.send('in:state', inView()); }
  async function inApply() {
    const c = inp.cfg;
    const r = await asioCall({ t: 'input', cfg: c.on && c.name ? { api: c.api, name: c.name, parts: c.parts, first: c.first, n: c.n } : null }, 20000);
    if (!(c.on && c.name)) Object.assign(inp.state, { open: false, rate: 0, inN: 0, err: '' });
    else if (r.ok) { Object.assign(inp.state, { open: true, rate: r.rate || 0, inN: r.inN || 0, inMax: r.inMax || 0, err: '' }); if (!r.same) alog('ingresso aperto (' + (c.api === 'wasapi' ? 'Windows' : 'ASIO') + '):', c.name, 'canali', c.first + 1, '-', c.first + (r.inN || 0), r.rate, 'Hz'); }
    else { Object.assign(inp.state, { open: false, err: r.err || 'L’ingresso non si apre.' }); alog('ingresso non si apre (' + c.api + '):', c.name, r.err || '', r.raw || ''); }
    if (inp.rec.on && !inp.state.open) inp.rec = { on: false };
    sugg.inputChanged();
    inBroadcast();
    return inView();
  }
  function stamp() { const d = new Date(), p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()); }
  function diaryLine(st) {                     // una riga per ogni cambio di ciò che è in onda, con i secondi dall'inizio della registrazione
    const D = inp.diary; if (!D || !st) return;
    const e = st.elemento || {}, m = st.media || {};
    const key = [st.nero ? 'nero' : '', e.tipo, e.titolo, e.slide, m.nome, m.inRiproduzione].join('|');
    if (key === D.key) return;
    D.key = key;
    const row = { t: +((Date.now() - D.t0) / 1000).toFixed(1), nero: !!st.nero, tipo: e.tipo || null, titolo: e.titolo || null, slide: e.slide || null,
      sezione: (st.testo && st.testo.sezione) || null, media: m.nome || null, inRiproduzione: !!m.inRiproduzione };
    try { fs.appendFileSync(D.file, JSON.stringify(row) + '\n'); } catch (e) {}
  }
  async function inRec(on, auto) {
    if (!on) {
      const r = await asioCall({ t: 'rec', on: false });
      if (inp.diary) alog('registrazione fermata:', inp.diary.dir, Math.round(r.seconds || 0), 's');
      inp.diary = null; inp.rec = { on: false, last: r.dir || (inp.rec && inp.rec.dir) || '' };
      inBroadcast(); return Object.assign({ ok: true }, inView());
    }
    if (!inp.state.open) return Object.assign({ ok: false, err: 'Attiva prima l’ingresso da Dante.' }, inView());
    const dir = path.join(cfg.dataDir, 'registrazioni', stamp());
    const chans = []; for (let i = 0; i < inp.state.inN; i++) if (inp.cfg.ch[i].rec) chans.push({ i: i, label: inp.cfg.ch[i].label });
    const r = await asioCall({ t: 'rec', on: true, dir: dir, chans: chans });
    if (!r.ok) return Object.assign({ ok: false, err: r.err }, inView());
    const info = { inizio: new Date().toISOString(), programma: 'Proietta ' + server.VERSION, scheda: inp.cfg.name, tipo: inp.cfg.api === 'wasapi' ? 'Windows (WDM)' : 'ASIO', frequenza: 16000, frequenzaScheda: inp.state.rate,
      canali: chans.map((c, k) => ({ canale: inp.cfg.first + c.i + 1, nome: c.label, ruolo: inp.cfg.ch[c.i].role, file: r.files[k] })) };
    try { fs.writeFileSync(path.join(dir, 'info.json'), JSON.stringify(info, null, 2)); } catch (e) {}
    inp.diary = { dir: dir, file: path.join(dir, 'proiezione.jsonl'), t0: Date.now(), key: null };
    try { diaryLine(srv.stato()); } catch (e) {}
    inp.rec = { on: true, dir: dir, seconds: 0, bytes: 0, started: Date.now(), auto: !!auto };
    lev.recMax = new Float32Array(32);
    alog('registrazione iniziata:', dir, chans.length, 'canali');
    inBroadcast();
    return Object.assign({ ok: true }, inView());
  }
  inp.onOut = st => { if (inp.diary) diaryLine(st); };
  ipcMain.handle('in:state', e => (isOurs(e.sender) ? inView() : null));
  ipcMain.handle('in:list', async e => {
    if (!isOurs(e.sender) || !asioOk) return { ok: false, devices: [], inputs: [] };
    const r = await asioCall({ t: 'list', inputs: true }, 20000);
    alog('ingresso: schede trovate', 'ASIO', ((r.devices || []).filter(d => d.in > 0).map(d => d.name).join(', ') || 'nessuna') + ';', 'Windows', (r.inputs || []).map(d => d.name + ' (' + d.in + ')').join(', ') || 'nessuno', r.err ? '— ' + r.err : '');
    return r;
  });
  ipcMain.handle('in:set', (e, c) => {
    if (!isOurs(e.sender) || !asioOk) return inView();
    const prev = inp.cfg; inp.cfg = inClean(Object.assign({}, prev, c || {}));
    inSave();
    const dev = ['on', 'api', 'name', 'first', 'n'].some(k => prev[k] !== inp.cfg[k]) || JSON.stringify(prev.parts) !== JSON.stringify(inp.cfg.parts);
    if (dev) return inApply();
    inBroadcast(); return inView();
  });
  ipcMain.handle('in:rec', (e, on) => {
    if (!isOurs(e.sender) || !asioOk) return null;
    if (!on && autoWin()) {
      autoSkip = autoKey(); alog('registrazione automatica: fermata a mano, oggi non riparte');
      // lo scrivo nel file, così non riparte nemmeno se Proietta viene riavviato (per esempio per un aggiornamento)
      const p = progGet(); if (p) { p.stato = 'fermata'; progPut(p); }
    }
    return inRec(!!on);
  });

  /* ---------- registrazioni programmate, solo per le date scelte: dati/registrazione-programmata.json ----------
     { "data": "2026-12-20", "dalle": "09:45", "alle": "12:45" }; finita la finestra diventa "fatta" (o "saltata") e non riparte più.
     Le date dopo aspettano in dati/registrazioni-prossime.json (un elenco): chiusa una, si passa alla successiva; finito l'elenco non si registra più. */
  const PROG_FILE = path.join(cfg.dataDir, 'registrazione-programmata.json'), NEXT_FILE = path.join(cfg.dataDir, 'registrazioni-prossime.json'), NEXT_MAX = 12;
  let autoSkip = '', autoBusy = false;
  const p2 = n => String(n).padStart(2, '0');
  const autoKey = () => { const d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
  const HM = /^([01]\d|2[0-3]):[0-5]\d$/, mm = x => +x.slice(0, 2) * 60 + +x.slice(3);
  const progOk = p => !!p && /^\d{4}-\d{2}-\d{2}$/.test(p.data) && HM.test(p.dalle) && HM.test(p.alle) && mm(p.alle) > mm(p.dalle);
  function progGet() {
    try {
      const p = JSON.parse(fs.readFileSync(PROG_FILE, 'utf8'));
      if (!progOk(p)) return null;
      return { data: p.data, dalle: p.dalle, alle: p.alle, stato: p.stato || 'in attesa', iniziata: p.iniziata || null, prima: p.prima };
    } catch (e) { return null; }
  }
  function progPut(p) { try { if (p) fs.writeFileSync(PROG_FILE, JSON.stringify(p, null, 2)); else fs.unlinkSync(PROG_FILE); } catch (e) {} }
  const progActive = p => !!p && (p.stato === 'in attesa' || p.stato === 'in corso');
  function nextGet() { try { const l = JSON.parse(fs.readFileSync(NEXT_FILE, 'utf8')); return (Array.isArray(l) ? l : []).filter(progOk).map(p => ({ data: p.data, dalle: p.dalle, alle: p.alle })).sort((a, b) => (a.data < b.data ? -1 : 1)).slice(0, NEXT_MAX); } catch (e) { return []; } }
  function nextPut(l) { try { if (l.length) fs.writeFileSync(NEXT_FILE, JSON.stringify(l, null, 2)); else fs.unlinkSync(NEXT_FILE); } catch (e) {} }
  const progPast = p => { const d = new Date(), k = autoKey(); return p.data < k || (p.data === k && d.getHours() * 60 + d.getMinutes() >= mm(p.alle)); };
  /* chiusa una registrazione (fatta, saltata, annullata, fermata) si passa alla data dopo */
  function progNext() {
    const cur = progGet(); if (progActive(cur)) return;
    const l = nextGet(); if (!l.length) return;
    while (l.length) {
      const p = l.shift();
      if (progPast(p)) { if (!cur || cur.data !== p.data) alog('registrazione programmata: saltata', p.data); continue; }
      if (cur && cur.data === p.data) continue;                    // quel giorno è già stata fatta, fermata o annullata
      progPut({ data: p.data, dalle: p.dalle, alle: p.alle, stato: 'in attesa', prima: cur ? { data: cur.data, stato: cur.stato } : undefined }); alog('registrazione programmata: la prossima è', p.data, p.dalle, '-', p.alle); break;
    }
    nextPut(l); inBroadcast();
  }
  /* aggiunge una data (se c'è già, cambia l'orario): la più vicina è quella in programma, le altre aspettano */
  function progAdd(p) {
    const q = { data: p.data, dalle: p.dalle, alle: p.alle }, cur = progGet(), act = progActive(cur), rest = nextGet().filter(x => x.data !== q.data);
    if (act && cur.data !== q.data && cur.stato === 'in corso') { nextPut(rest.concat(q)); return; }
    const all = rest.concat(act && cur.data !== q.data ? [{ data: cur.data, dalle: cur.dalle, alle: cur.alle }] : [], [q]).sort((a, b) => (a.data < b.data ? -1 : 1)), f = all.shift();
    if (f.data === q.data || !act) autoSkip = '';
    progPut(Object.assign(f, { stato: 'in attesa' })); nextPut(all);
  }
  function autoWin() {
    const p = progGet(); if (!progActive(p) || p.data !== autoKey()) return false;
    const d = new Date(), m = d.getHours() * 60 + d.getMinutes();
    return m >= mm(p.dalle) && m < mm(p.alle);
  }
  function progExpire() {                        // finestra passata: la programmazione si chiude da sola
    const p = progGet(); if (!progActive(p)) return;
    const d = new Date(), m = d.getHours() * 60 + d.getMinutes(), k = autoKey();
    if (p.data < k || (p.data === k && m >= mm(p.alle))) { p.stato = p.iniziata ? 'fatta' : 'saltata'; progPut(p); alog('registrazione programmata:', p.stato, p.data); inBroadcast(); }
  }
  async function autoTick() {
    if (autoBusy || !asioOk) return;
    autoBusy = true;
    try {
      if (autoWin()) {
        if (inp.rec.on || autoSkip === autoKey()) return;
        if (!inp.cfg.name) { if (!lev.autoSaid) { lev.autoSaid = true; alog('registrazione automatica: nessuna scheda d’ingresso scelta'); } return; }
        if (!inp.state.open) { if (!inp.cfg.on) { inp.cfg.on = true; inSave(); } await inApply(); }
        if (!inp.state.open) return;
        const r = await inRec(true, true);
        if (r.ok) { lev.autoErr = ''; alog('registrazione automatica: iniziata'); }
        else if (lev.autoErr !== (r.err || '?')) { lev.autoErr = r.err || '?'; alog('registrazione automatica: non parte —', r.err || ''); inp.rec = { on: false, err: r.err || '' }; inBroadcast(); }
        if (r.ok) { const p = progGet(); if (p) { p.stato = 'in corso'; p.iniziata = p.iniziata || new Date().toISOString(); progPut(p); inBroadcast(); } }
      } else if (inp.rec.on && inp.rec.auto) {
        await inRec(false); alog('registrazione automatica: finita');
      }
      progExpire(); progNext();
    } catch (e) { alog('registrazione automatica: errore', String(e && e.message || e)); }
    finally { autoBusy = false; }
  }
  setInterval(autoTick, 15000);

  /* ---------- livelli per il controllo a distanza: dati/registrazioni/stato.json ogni 30 s ---------- */
  const lev = { min: [], recMax: new Float32Array(32), autoSaid: false };
  function levTrack(m) {
    const now = Date.now(), pk = m.peak || [];
    lev.min.push([now, pk]); while (lev.min.length && lev.min[0][0] < now - 60000) lev.min.shift();
    if (inp.rec.on) for (let i = 0; i < pk.length && i < 32; i++) if (pk[i] > lev.recMax[i]) lev.recMax[i] = pk[i];
  }
  const dbOf = x => (x > 0.00001 ? Math.round(20 * Math.log10(x) * 10) / 10 : null);
  function statusWrite() {
    const n = inp.state.open ? inp.state.inN : 0, mx = new Float32Array(32);
    lev.min.forEach(([, pk]) => { for (let i = 0; i < pk.length && i < 32; i++) if (pk[i] > mx[i]) mx[i] = pk[i]; });
    const pg = progGet(), r = inp.rec || {}, sv = sugg.view();
    const st = {
      aggiornato: new Date().toISOString(), oraLocale: new Date().toString(), programma: 'Proietta ' + server.VERSION,
      ingresso: { attivo: !!inp.state.open, scheda: inp.cfg.name, tipo: inp.cfg.api === 'wasapi' ? 'Windows (WDM)' : 'ASIO', canali: n, frequenza: inp.state.rate, errore: inp.state.err || '' },
      registrazione: { inCorso: !!r.on, automatica: !!r.auto, cartella: r.dir || r.last || '', secondi: Math.round(r.seconds || 0), mb: Math.round((r.bytes || 0) / 1048576),
        liberiGb: r.free ? Math.round(r.free / 1073741824 * 10) / 10 : null, errore: r.err || '' },
      programmata: pg ? { data: pg.data, dalle: pg.dalle, alle: pg.alle, stato: pg.stato, oraNellaFinestra: autoWin(), fermataAMano: autoSkip === autoKey(), prossime: nextGet().map(x => x.data) } : null,
      canali: Array.from({ length: n }, (_, i) => ({ canale: inp.cfg.first + i + 1, nome: inp.cfg.ch[i].label, ruolo: inp.cfg.ch[i].role, registra: inp.cfg.ch[i].rec,
        piccoUltimoMinutoDb: dbOf(mx[i]), piccoDallInizioDb: r.on ? dbOf(lev.recMax[i]) : null })),
      suggeritore: { acceso: sv.on, stato: sv.status, canto: sv.song ? sv.song.title : null }
    };
    const d = path.join(cfg.dataDir, 'registrazioni');
    try { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'stato.json.tmp'), JSON.stringify(st, null, 2)); fs.renameSync(path.join(d, 'stato.json.tmp'), path.join(d, 'stato.json')); } catch (e) {}
  }
  setInterval(statusWrite, +process.env.PROIETTA_STATO_MS || 30000);

  /* ---------- suggeritore dei canti ---------- */
  const el0 = { t: 0 };
  const sugg = suggeritore.create({ dataDir: cfg.dataDir, codeDir: cfg.codeDir, log: (...a) => alog(...a), call: (m, ms) => asioCall(m, ms),
    input: () => ({ open: !!inp.state.open, inN: inp.state.inN || 0, ch: inp.cfg.ch }),
    send: v => { if (regia && !regia.isDestroyed()) regia.webContents.send('sg:state', v); },
    fetch: u => net.fetch(u), calm: () => segui.calm(), note: k => { try { el.note('locale', k); } catch (e) {} } });
  /* ---------- ElevenLabs in parallelo, solo per confronto: la regia resta del motore locale ---------- */
  const el = eleven.create(Object.assign({ dataDir: cfg.dataDir, codeDir: cfg.codeDir, log: (...a) => alog(...a), call: (m, ms) => asioCall(m, ms),
    http: (u, x) => net.fetch(u, x), encrypt: s => (safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(s).toString('base64') : null), decrypt: s => safeStorage.decryptString(Buffer.from(s, 'base64')),
    changed: () => { clearTimeout(el0.t); el0.t = setTimeout(() => { if (regia && !regia.isDestroyed()) regia.webContents.send('el:state', el.view()); }, 300); } }, sugg.shared));
  /* ---------- strofa in risalto: la regia dice che canto è in onda, qui si riconosce la strofa ---------- */
  const segui = strofa.create({ dataDir: cfg.dataDir, codeDir: cfg.codeDir, log: (...a) => alog(...a), call: (m, ms) => asioCall(m, ms), ear: sugg.ear,
    input: () => ({ open: !!inp.state.open }),
    send: v => { if (regia && !regia.isDestroyed()) regia.webContents.send('sf:state', v); },
    fetch: u => net.fetch(u),
    fork: (f, env) => { const p = utilityProcess.fork(f, [], { serviceName: 'Proietta strofa', stdio: 'pipe', env: Object.assign({}, process.env, env) }); [p.stdout, p.stderr].forEach(q => { if (q) q.on('data', d => alog('strofa:', String(d).trim().slice(0, 400))); }); return p; } });
  const earOn = async () => { if (inp.cfg.name && !inp.cfg.on) { inp.cfg.on = true; inSave(); try { await inApply(); } catch (e) {} } };
  /* ---------- audio di YouTube: il video sta in una pagina di YouTube, che da sola suona sull'uscita predefinita di Windows.
     Qui le si fa scegliere la stessa uscita di Proietta, cercandola per nome (gli identificativi cambiano da un sito all'altro). */
  const YT_ORIGIN = /^https:\/\/www\.youtube(-nocookie)?\.com(\/|$)/;
  const ytCode = label => '(' + (async want => {
    const S = window.__proiettaSink = window.__proiettaSink || {}, norm = s => String(s || '').replace(/\s+/g, ' ').trim(); S.want = want;
    const put = async () => {
      const v = document.querySelector('video'); if (!v) return 'attesa';
      let id = ''; if (S.want) { const d = (await navigator.mediaDevices.enumerateDevices()).find(x => x.kind === 'audiooutput' && x.deviceId !== 'default' && x.deviceId !== 'communications' && norm(x.label) === norm(S.want)); if (!d) return 'non trovata'; id = d.deviceId; }
      if (v.sinkId !== id) await v.setSinkId(id); return 'ok';
    };
    if (!S.timer) S.timer = setInterval(() => { put().catch(() => {}); }, 2000);      // se la pagina cambia video (pubblicità, video dopo), l'uscita resta quella
    try { return await put(); } catch (e) { return 'errore ' + e.name; }
  }).toString() + ')(' + JSON.stringify(label) + ')';
  /* name: il nome della pagina giusta. Con «Ricomincia» per un attimo ce ne sono due, la vecchia che sfuma e la nuova: va aspettata la nuova.
     In più, ogni pagina di YouTube appena caricata riceve da sola l'ultima uscita scelta */
  const ytLast = new WeakMap();
  ipcMain.handle('yt:sink', async (e, label, name) => {
    if (!isOurs(e.sender)) return false;
    label = String(label || '').slice(0, 300); name = String(name || ''); let r = 'attesa';
    if (!ytLast.has(e.sender)) e.sender.on('did-frame-finish-load', (ev, main, pid, rid) => {
      try { const f = main ? null : webFrameMain.fromId(pid, rid); if (f && YT_ORIGIN.test(f.url)) f.executeJavaScript(ytCode(ytLast.get(e.sender)), true).catch(() => {}); } catch (x) {}
    });
    ytLast.set(e.sender, label);
    for (let i = 0; i < 40 && (r === 'attesa' || i < 1); i++) {
      if (i) await new Promise(q => setTimeout(q, 200));
      if (e.sender.isDestroyed()) return false;
      try {
        const fs2 = e.sender.mainFrame.framesInSubtree.filter(f => YT_ORIGIN.test(f.url) && (!name || f.name === name || f.url.endsWith('#' + name))), l = await Promise.all(fs2.map(f => f.executeJavaScript(ytCode(label), true).catch(() => 'attesa')));
        if (l.length) r = l[l.length - 1];
      } catch (x) {}
    }
    alog('youtube: audio su', label || 'uscita predefinita', '-', r); return r === 'ok';
  });
  ipcMain.handle('sf:state', e => (isOurs(e.sender) ? segui.view() : null));
  ipcMain.handle('sf:set', async (e, on) => { if (!isOurs(e.sender) || !asioOk) return segui.view(); if (on) await earOn(); return segui.setOn(!!on); });
  ipcMain.handle('sf:song', (e, s) => { if (isOurs(e.sender) && asioOk) segui.song(s); return true; });
  ipcMain.handle('in:prog', (e, p) => {
    if (!isOurs(e.sender) || !asioOk) return inView();
    if (!p || p.togli) {            // annulla quella in programma, oppure una delle prossime
      const q = progGet();
      if (q && progActive(q) && (!p || p.togli === q.data)) { q.stato = 'annullata'; progPut(q); alog('registrazione programmata: annullata', q.data); }
      else if (p) { nextPut(nextGet().filter(x => x.data !== p.togli)); alog('registrazione programmata: annullata', String(p.togli).slice(0, 10)); }
    }
    else if (/^\d{4}-\d{2}-\d{2}$/.test(p.data) && HM.test(p.dalle) && HM.test(p.alle) && mm(p.alle) > mm(p.dalle)) {
      progAdd(p); alog('registrazione programmata:', p.data, p.dalle, '-', p.alle);
    }
    inBroadcast(); setTimeout(autoTick, 200); return inView();
  });
  ipcMain.handle('sg:state', e => (isOurs(e.sender) ? sugg.view() : null));
  ipcMain.handle('sg:set', async (e, on) => {
    if (!isOurs(e.sender) || !asioOk) return sugg.view();
    if (on && inp.cfg.name && !inp.cfg.on) { inp.cfg.on = true; inSave(); await inApply(); }
    return sugg.setOn(!!on);
  });
  ipcMain.handle('sg:boot', (e, v) => (isOurs(e.sender) ? sugg.setBoot(!!v) : null));
  ipcMain.handle('el:state', e => (isOurs(e.sender) ? el.view() : null));
  ipcMain.handle('el:set', (e, v) => (isOurs(e.sender) ? el.setOn(!!v) : null));
  ipcMain.handle('el:key', (e, k) => (isOurs(e.sender) ? el.setKey(k) : null));
  ipcMain.handle('el:test', e => (isOurs(e.sender) ? el.test() : null));
  ipcMain.handle('sg:vers', (e, v) => (isOurs(e.sender) ? sugg.setVers(!!v) : null));
  ipcMain.handle('sg:noverse', e => (isOurs(e.sender) ? sugg.rejectVerse() : null));
  ipcMain.handle('sg:reject', (e, id) => (isOurs(e.sender) ? sugg.reject(id) : null));
  ipcMain.handle('sg:scaletta', (e, ids) => { if (isOurs(e.sender)) sugg.scaletta(ids); return true; });
  ipcMain.handle('in:folder', (e, which) => {
    if (!isOurs(e.sender)) return false;
    const root = path.join(cfg.dataDir, 'registrazioni');
    const d = which === 'ultima' && inp.rec && (inp.rec.dir || inp.rec.last) ? (inp.rec.dir || inp.rec.last) : root;
    try { fs.mkdirSync(d, { recursive: true }); } catch (err) {}
    return shell.openPath(d).then(x => !x);
  });

  ipcMain.handle('output:open', (e, id) => (isOurs(e.sender) ? openOutput(id) : false));
  ipcMain.handle('output:close', e => { if (isOurs(e.sender)) closeOutput(); return true; });

  /* ---------- carico del computer: una riga nel registro ogni minuto quando si proietta, ogni 10 altrimenti ----------
     100% = un core del processore; «PC» è tutto il computer. Serve a sapere come lavora davvero durante il culto. */
  const load = { prev: new Map(), cpu: null, at: 0, n: 0, hist: null };
  function loadName(p) {
    if (p.type === 'Browser') return 'principale';
    if (p.type === 'GPU') return 'grafica';
    if (p.serviceName === 'Proietta audio' || p.name === 'Proietta audio') return 'ingresso Dante';
    if (p.serviceName === 'Proietta strofa' || p.name === 'Proietta strofa') return 'strofa';
    if (p.type !== 'Tab') return 'altro';
    const is = w => { try { return w && !w.isDestroyed() && w.webContents.getOSProcessId() === p.pid; } catch (e) { return false; } };
    if (is(regia)) return 'regia'; if (is(out)) return 'proiettore';
    return Object.keys(ndi.wins).some(k => is(ndi.wins[k])) ? 'pagina NDI' : 'altro';
  }
  function loadTick() {
    try {
      const os = require('os'), now = Date.now(), cpu = os.cpus().reduce((a, c) => { const t = c.times; a[0] += t.user + t.nice + t.sys + t.irq; a[1] += t.idle; return a; }, [0, 0]);
      const by = {}, cur = new Map(), sec = (now - load.at) / 1000, big = ['', 0]; let mem = 0, priv = 0;
      app.getAppMetrics().forEach(p => {
        const c = p.cpu.cumulativeCPUUsage, k = loadName(p); mem += p.memory.workingSetSize || 0; priv += p.memory.privateBytes || 0; if ((p.memory.privateBytes || 0) > big[1]) { big[0] = k; big[1] = p.memory.privateBytes; }
        if (c != null) { cur.set(p.pid, c); if (load.at && sec > 0) by[k] = (by[k] || 0) + (c - (load.prev.get(p.pid) || 0)) / sec * 100; }
        else by[k] = (by[k] || 0) + p.cpu.percentCPUUsage * os.cpus().length;
      });
      const pc = load.cpu ? Math.round((cpu[0] - load.cpu[0]) / Math.max(1, cpu[0] - load.cpu[0] + cpu[1] - load.cpu[1]) * 100) : null;
      const lag = load.hist ? Math.round(load.hist.max / 1e6) : 0; if (load.hist) load.hist.reset();
      const sg = sugg.stats(), sf = segui.stats(), rx = ndi.sources.reduce((a, x) => a + (x.conns || 0), 0), first = !load.cpu;
      load.prev = cur; load.cpu = cpu; load.at = now; load.n++;
      const live = !!out || rx > 0 || inp.rec.on || sg.n > 0 || sf.n > 0;
      if (first || (!live && load.n % 10)) return null;
      const sm = process.getSystemMemoryInfo(), left = sm.swapTotal ? sm.swapFree / sm.swapTotal : 1;
      if (left < 0.15) whoMem('memoria quasi finita');
      const line = 'PC ' + pc + '%; ' + Object.keys(by).map(k => [k, Math.round(by[k])]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).map(x => x[0] + ' ' + x[1] + '%').join(', ') +
        '; memoria ' + Math.round(mem / 1024) + ' MB, libera nel PC ' + Math.round(os.freemem() / 1048576) + ' MB' + (priv ? ', riservata ' + Math.round(priv / 1024) + ' MB (di più: ' + big[0] + ' ' + Math.round(big[1] / 1024) + ')' : '') + (sm.swapTotal ? ', ancora riservabile nel PC ' + Math.round(sm.swapFree / 1024) + ' di ' + Math.round(sm.swapTotal / 1024) + ' MB' : '') + '; attesa massima ' + lag + ' ms; ricevitori NDI ' + rx +
        (sg.n ? '; suggeritore ' + sg.n + ' ascolti, ' + (sg.ms / 1000).toFixed(1).replace('.', ',') + ' s in media, massimo ' + (sg.max / 1000).toFixed(1).replace('.', ',') + ' s' + (sg.slow ? ', ' + sg.slow + ' troppo lenti' : '') : '') +
        (sf.n ? '; strofa ' + sf.n + ' ascolti, ' + (sf.tot / sf.n / 1000).toFixed(1).replace('.', ',') + ' s in media, massimo ' + (sf.max / 1000).toFixed(1).replace('.', ',') + ' s, accesa ' + Math.round(sf.lit / Math.max(1, sf.on) * 100) + '% del canto' : '');
      srv.log('carico:', line); return line;
    } catch (e) { return null; }
  }
  /* chi occupa la memoria del PC (2 gennaio: Chrome diceva «memoria esaurita» e non si sapeva per colpa di chi). Solo nomi dei programmi e quantità,
     90 secondi dopo l'avvio e quando la memoria sta per finire, al massimo ogni 5 minuti */
  let whoAt = 0;
  function whoMem(why) {
    if (process.platform !== 'win32' && !process.env.PROIETTA_PS) return; const now = Date.now(); if (now - whoAt < 300000) return; whoAt = now;
    const q = "Get-Process | Group-Object ProcessName | ForEach-Object { [pscustomobject]@{ n = $_.Name; c = $_.Count; m = [math]::Round(($_.Group | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB) } } | Sort-Object m -Descending | Select-Object -First 10 | ForEach-Object { $_.n + ' ' + $_.m + ' MB (' + $_.c + ')' }";
    try {
      const c = require('child_process').execFile(process.env.PROIETTA_PS || 'powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', q], { windowsHide: true, timeout: 20000 }, (e, out) => srv.log('memoria del PC (' + why + '):', e && !out ? 'non riesco a leggerla' : String(out).trim().split(/\r?\n/).join('; ').slice(0, 600)));
      try { require('os').setPriority(c.pid, 10); } catch (e) {}
    } catch (e) {}
  }
  function loadStart() {
    setTimeout(() => whoMem('dopo l’avvio'), +process.env.PROIETTA_CHI_MS || 90000);
    try { load.hist = require('perf_hooks').monitorEventLoopDelay({ resolution: 20 }); load.hist.enable(); } catch (e) {}
    loadTick(); setInterval(loadTick, +process.env.PROIETTA_CARICO_MS || 60000);
    setTimeout(() => { try { const g = app.getGPUFeatureStatus(); srv.log('scheda grafica: decodifica video', g.video_decode, '- disegno', g.gpu_compositing, '- rasterizzazione', g.rasterization); } catch (e) {} }, 8000);
  }

  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => { ndi.quitting = true; Object.keys(ndi.wins).forEach(k => { try { ndi.wins[k].destroy(); } catch (e) {} }); if (ndi.worker) { try { ndi.worker.terminate(); } catch (e) {} }
    asio.quitting = true; segui.quit(); try { if (asio.proc && inp.rec.on) asio.proc.postMessage({ t: 'rec', on: false, id: 0 }); } catch (e) {} try { if (asio.proc) setTimeout(() => { try { asio.proc && asio.proc.kill(); } catch (e) {} }, inp.rec.on ? 400 : 0); } catch (e) {} try { if (srv) srv.close(); } catch (e) {} });
  process.on('uncaughtException', e => { try { if (srv) srv.log('errore', e); } catch (_) {} });

  app.whenReady().then(async () => {
    try { srv = await server.start({ dataDir: cfg.dataDir, webDir: path.join(cfg.codeDir, 'web'), port: +process.env.PROIETTA_PORT || 4680, fetch: (u, o) => net.fetch(u, o), onOut: st => inp.onOut(st) }); }
    catch (e) { dialog.showErrorBox('Proietta', 'Il programma non riesce ad avviarsi.\n\n' + String((e && e.message) || e)); app.quit(); return; }
    base = 'http://127.0.0.1:' + srv.port;
    srv.log('finestre: codice in', cfg.codeDir, cfg.external ? '(cartella esterna)' : '(incluso)', 'electron', process.versions.electron, process.platform, process.arch);

    const allow = ['media', 'speaker-selection', 'fullscreen', 'clipboard-sanitized-write', 'clipboard-read'];
    const mine = u => typeof u === 'string' && u.indexOf(base) === 0;
    session.defaultSession.setPermissionRequestHandler((wc, perm, cb, det) => cb(isOurs(wc) && allow.indexOf(perm) >= 0 && mine((det && det.requestingUrl) || wc.getURL())));
    // la pagina di YouTube può solo vedere l'elenco delle uscite audio e sceglierne una (yt:sink); microfono e camera restano vietati dalla riga sopra
    session.defaultSession.setPermissionCheckHandler((wc, perm, origin, det) => (allow.indexOf(perm) >= 0 && mine(origin)) || (YT_ORIGIN.test(origin || '') && (perm === 'speaker-selection' || (perm === 'media' && !!det && det.mediaType === 'audio'))));
    try { powerSaveBlocker.start('prevent-display-sleep'); } catch (e) {}

    const mac = process.platform === 'darwin';
    Menu.setApplicationMenu(Menu.buildFromTemplate([].concat(mac ? [{ role: 'appMenu' }] : [], [
      { role: 'editMenu' },
      { label: 'Vista', submenu: [{ role: 'reload', label: 'Ricarica' }, { role: 'toggleDevTools', label: 'Strumenti di sviluppo' }, { type: 'separator' }, { role: 'togglefullscreen', label: 'Schermo intero' }] },
      { role: 'windowMenu' }
    ])));

    regia = new BrowserWindow({
      width: 1440, height: 900, minWidth: 980, minHeight: 620, show: false, backgroundColor: '#12151a', title: 'Proietta', autoHideMenuBar: true,
      webPreferences: { preload: preload, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
    });
    regia.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url) && url.indexOf(base) !== 0) shell.openExternal(url); return { action: 'deny' }; });
    regia.webContents.on('will-navigate', (e, url) => { if (url.indexOf(base) !== 0) { e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url); } });
    // tasto destro: taglia, copia, incolla nei campi di testo; sul testo selezionato altrove solo «Copia»
    regia.webContents.on('context-menu', (e, q) => {
      const w = regia && regia.webContents, f = q.editFlags || {}, sel = !!(q.selectionText || '').trim(); if (!w || (!q.isEditable && !sel)) return;
      const copia = { label: 'Copia', enabled: !!f.canCopy, click: () => w.copy() };
      Menu.buildFromTemplate(!q.isEditable ? [copia] : [
        { label: 'Annulla modifica', enabled: !!f.canUndo, click: () => w.undo() }, { type: 'separator' },
        { label: 'Taglia', enabled: !!f.canCut, click: () => w.cut() }, copia,
        { label: 'Incolla', enabled: !!f.canPaste, click: () => w.pasteAndMatchStyle() }, { type: 'separator' },
        { label: 'Seleziona tutto', enabled: !!f.canSelectAll, click: () => w.selectAll() }]).popup({ window: regia });
    });
    regia.once('ready-to-show', () => regia.show());
    regia.on('closed', () => { regia = null; closeOutput(); app.quit(); });
    regia.on('move', notify);
    regia.loadURL(base + '/');
    if (ndi.cfg.schermo || ndi.cfg.testo) setTimeout(ndiApply, 800);        // l'uscita NDI riparte da sola
    if (asioOk && inp.cfg.on && inp.cfg.name) setTimeout(inApply, 1200);     // anche l'ingresso da Dante
    if (asioOk) setTimeout(async () => {                                      // e il suggeritore, se va acceso all'avvio
      if (sugg.view().atBoot || segui.wants()) await earOn();
      sugg.boot(); segui.boot(); el.boot(); autoTick();
    }, 2500);

    loadStart();
    const onScreens = () => { if (outDisplay !== null && !screen.getAllDisplays().some(d => d.id === outDisplay)) closeOutput(); else notify(); };
    screen.on('display-added', onScreens); screen.on('display-removed', onScreens); screen.on('display-metrics-changed', onScreens);

    if (process.env.PROIETTA_TEST) require(process.env.PROIETTA_TEST)({ app: app, regia: regia, base: base, srv: srv, openOutput: openOutput, closeOutput: closeOutput, displays: displays, getOut: () => out, asio: asio, ndi: ndi, upd: upd, inp: inp, sugg: sugg, el: el, segui: segui, autoTick: autoTick, ndiConns: ndiConns, loadTick: loadTick });
  });
}

module.exports = { start: start };
