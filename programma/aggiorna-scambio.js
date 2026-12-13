'use strict';
/*
  Processo separato che installa l'aggiornamento (o torna alla versione precedente).
  Viene copiato in una cartella temporanea e avviato da Proietta appena prima di chiudersi:
  aspetta che Proietta sia chiuso, scambia le cartelle e lo riapre. Non tocca mai "dati".
  Argomenti: pid di Proietta, cartella dell'app, comando di riavvio (JSON), file di registro, modo.
*/
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const [, , ppid, dir, relaunchJson, logFile, mode] = process.argv;
const P = n => path.join(dir, n);
function log() {
  const line = new Date().toISOString() + ' ' + Array.prototype.join.call(arguments, ' ') + '\n';
  try { fs.appendFileSync(logFile, line); } catch (e) {}
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
function alive(pid) { try { process.kill(+pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }
async function rename(a, b) {
  let err = null;
  for (let i = 0; i < 60; i++) {       // fino a 15 secondi: l'antivirus a volte tiene aperti i file per un attimo
    try { fs.renameSync(a, b); return; } catch (e) { err = e; await sleep(250); }
  }
  throw err;
}
function rm(p) { try { fs.rmSync(p, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch (e) { log('non riesco a cancellare', p, e.message); } }

async function main() {
  try { fs.writeFileSync(process.argv[1] + '.ok', String(process.pid)); } catch (e) {}
  log('scambio: inizio,', mode, 'in', dir);
  for (let i = 0; i < 120 && alive(ppid); i++) await sleep(250);
  await sleep(600);
  try {
    if (mode === 'aggiorna') {
      if (!fs.existsSync(path.join(P('programma-nuovo'), 'main.js'))) throw new Error('manca programma-nuovo');
      rm(P('programma-precedente'));
      await rename(P('programma'), P('programma-precedente'));
      try { await rename(P('programma-nuovo'), P('programma')); }
      catch (e) { await rename(P('programma-precedente'), P('programma')); throw e; }
      log('scambio: aggiornamento installato');
    } else if (mode === 'ripristina') {
      if (!fs.existsSync(path.join(P('programma-precedente'), 'main.js'))) throw new Error('manca programma-precedente');
      rm(P('programma-scambio'));
      await rename(P('programma'), P('programma-scambio'));
      try { await rename(P('programma-precedente'), P('programma')); }
      catch (e) { await rename(P('programma-scambio'), P('programma')); throw e; }
      await rename(P('programma-scambio'), P('programma-precedente'));
      log('scambio: tornato alla versione precedente');
    }
  } catch (e) {
    log('scambio: NON riuscito, resta la versione di prima:', e && e.message);
  }
  try {
    const cmd = JSON.parse(relaunchJson);
    const env = Object.assign({}, process.env); delete env.ELECTRON_RUN_AS_NODE;
    spawn(cmd[0], cmd.slice(1), { detached: true, stdio: 'ignore', env: env, cwd: dir }).unref();
    log('scambio: Proietta riaperto');
  } catch (e) { log('scambio: non riesco a riaprire Proietta:', e && e.message); }
  try { fs.unlinkSync(process.argv[1]); } catch (e) {}
  setTimeout(() => process.exit(0), 300);
}
main();
