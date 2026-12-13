'use strict';
/* Finestre di Proietta: regia e proiezione. Il resto vive in server.js e nella cartella web. */
const { app, BrowserWindow, screen, ipcMain, session, powerSaveBlocker, Menu, shell, dialog, net, utilityProcess } = require('electron');
const path = require('path');
const fs = require('fs');
const { Worker } = require('worker_threads');
const server = require('./server');
const updater = require('./aggiorna');

function start(cfg) {
  const preload = path.join(cfg.codeDir, 'preload.js');
  let srv = null, regia = null, out = null, outDisplay = null, base = '';

  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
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
    const w = new Worker(path.join(cfg.codeDir, 'ndi-worker.js'), { workerData: { libs: ndiLibs(), debug: !!process.env.PROIETTA_NDI_DEBUG } });
    w.on('message', m => {
      if (m.t === 'error') { ndi.err = m.msg; nlog('errore:', m.msg); ndiBroadcast(); }
      else if (m.t === 'open') { ndi.err = ''; nlog('sorgente attiva:', m.name, '(' + m.version + ')'); }
      else if (m.t === 'stats') { ndi.sources = m.sources; ndiBroadcast(); }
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
      if ((sz.width !== 1920 || sz.height !== 1080) && !w._warned) { w._warned = true; nlog('attenzione: la pagina NDI ' + kind + ' esce a ' + sz.width + '×' + sz.height); }
      const ab = bm.buffer.slice(bm.byteOffset, bm.byteOffset + bm.byteLength);
      ndi.worker.postMessage({ t: 'frame', id: kind, buf: ab, w: sz.width, h: sz.height }, [ab]);
    });
    w.webContents.on('render-process-gone', () => { nlog('pagina NDI ' + kind + ' fermata: la riapro'); setTimeout(() => { if (ndi.wins[kind] === w && !w.isDestroyed()) w.reload(); }, 1000); });
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.loadURL(base + '/?ndi=' + kind + (audio ? '&ndiaudio=1' : '') + '#' + (alpha ? 'testo' : 'uscita'));
    ndi.wins[kind] = w;
    ndi.sigs[kind] = [c.nome, c.fps, audio].join('|');
  }
  function ndiClose(kind) {
    const w = ndi.wins[kind];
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

  ipcMain.handle('output:open', (e, id) => (isOurs(e.sender) ? openOutput(id) : false));
  ipcMain.handle('output:close', e => { if (isOurs(e.sender)) closeOutput(); return true; });

  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => { ndi.quitting = true; Object.keys(ndi.wins).forEach(k => { try { ndi.wins[k].destroy(); } catch (e) {} }); if (ndi.worker) { try { ndi.worker.terminate(); } catch (e) {} }
    asio.quitting = true; try { if (asio.proc) asio.proc.kill(); } catch (e) {} try { if (srv) srv.close(); } catch (e) {} });
  process.on('uncaughtException', e => { try { if (srv) srv.log('errore', e); } catch (_) {} });

  app.whenReady().then(async () => {
    try { srv = await server.start({ dataDir: cfg.dataDir, webDir: path.join(cfg.codeDir, 'web'), port: +process.env.PROIETTA_PORT || 4680, fetch: (u, o) => net.fetch(u, o) }); }
    catch (e) { dialog.showErrorBox('Proietta', 'Il programma non riesce ad avviarsi.\n\n' + String((e && e.message) || e)); app.quit(); return; }
    base = 'http://127.0.0.1:' + srv.port;
    srv.log('finestre: codice in', cfg.codeDir, cfg.external ? '(cartella esterna)' : '(incluso)', 'electron', process.versions.electron, process.platform, process.arch);

    const allow = ['media', 'speaker-selection', 'fullscreen', 'clipboard-sanitized-write', 'clipboard-read'];
    const mine = u => typeof u === 'string' && u.indexOf(base) === 0;
    session.defaultSession.setPermissionRequestHandler((wc, perm, cb, det) => cb(isOurs(wc) && allow.indexOf(perm) >= 0 && mine((det && det.requestingUrl) || wc.getURL())));
    session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => allow.indexOf(perm) >= 0 && mine(origin));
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
    regia.once('ready-to-show', () => regia.show());
    regia.on('closed', () => { regia = null; closeOutput(); app.quit(); });
    regia.on('move', notify);
    regia.loadURL(base + '/');
    if (ndi.cfg.schermo || ndi.cfg.testo) setTimeout(ndiApply, 800);        // l'uscita NDI riparte da sola

    const onScreens = () => { if (outDisplay !== null && !screen.getAllDisplays().some(d => d.id === outDisplay)) closeOutput(); else notify(); };
    screen.on('display-added', onScreens); screen.on('display-removed', onScreens); screen.on('display-metrics-changed', onScreens);

    if (process.env.PROIETTA_TEST) require(process.env.PROIETTA_TEST)({ app: app, regia: regia, base: base, srv: srv, openOutput: openOutput, closeOutput: closeOutput, displays: displays, getOut: () => out, asio: asio, ndi: ndi, upd: upd });
  });
}

module.exports = { start: start };
