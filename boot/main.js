'use strict';
/* Avvio: usa la cartella "programma" accanto all'applicazione, se c'è (così si aggiorna senza reinstallare); altrimenti quella inclusa. */
const { app, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

function external() {
  const exe = app.getPath('exe'), dirs = [];
  if (process.platform === 'darwin') dirs.push(path.dirname(path.resolve(exe, '..', '..', '..')));
  else { const d = path.dirname(exe); dirs.push(d, path.dirname(d)); }
  if (process.env.PROIETTA_HOME) dirs.unshift(process.env.PROIETTA_HOME);
  for (const d of dirs) {
    if (fs.existsSync(path.join(d, 'programma', 'main.js'))) return { codeDir: path.join(d, 'programma'), dataDir: path.join(d, 'dati'), external: true };
  }
  return null;
}
const cfg = external() || { codeDir: path.join(__dirname, 'programma'), dataDir: path.join(app.getPath('userData'), 'dati'), external: false };
try { require(path.join(cfg.codeDir, 'main.js')).start(cfg); }
catch (e) {
  app.whenReady().then(() => { dialog.showErrorBox('Proietta', 'Il programma non riesce ad avviarsi.\n\n' + String((e && e.stack) || e)); app.quit(); });
}
