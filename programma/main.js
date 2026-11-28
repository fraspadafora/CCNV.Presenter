'use strict';
/* Finestre di Proietta: regia e proiezione. Il resto vive in server.js e nella cartella web. */
const { app, BrowserWindow, screen, ipcMain, session, powerSaveBlocker, Menu, shell, dialog, net, utilityProcess } = require('electron');
const path = require('path');
const server = require('./server');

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

  ipcMain.handle('displays', e => (isOurs(e.sender) ? displays() : []));
  ipcMain.handle('output:open', (e, id) => (isOurs(e.sender) ? openOutput(id) : false));
  ipcMain.handle('output:close', e => { if (isOurs(e.sender)) closeOutput(); return true; });

  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => { asio.quitting = true; try { if (asio.proc) asio.proc.kill(); } catch (e) {} try { if (srv) srv.close(); } catch (e) {} });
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

    const onScreens = () => { if (outDisplay !== null && !screen.getAllDisplays().some(d => d.id === outDisplay)) closeOutput(); else notify(); };
    screen.on('display-added', onScreens); screen.on('display-removed', onScreens); screen.on('display-metrics-changed', onScreens);

    if (process.env.PROIETTA_TEST) require(process.env.PROIETTA_TEST)({ app: app, regia: regia, base: base, srv: srv, openOutput: openOutput, closeOutput: closeOutput, displays: displays, getOut: () => out, asio: asio });
  });
}

module.exports = { start: start };
