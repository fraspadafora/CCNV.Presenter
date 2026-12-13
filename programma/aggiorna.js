'use strict';
/*
  Aggiornamento di Proietta dall'interno del programma.

  Accanto all'applicazione ci sono le cartelle:
    programma/             il codice in uso
    programma-nuovo/       la versione scaricata, pronta (si installa al riavvio)
    programma-precedente/  la versione di prima, per tornare indietro
    dati/                  canti, scalette, file, impostazioni: NON viene mai toccata

  Scarica il pacchetto "aggiornamento" dall'ultima Release di GitHub (o lo legge da un file scelto),
  controlla dimensione e impronta SHA-256, lo estrae in programma-nuovo e, al riavvio, un piccolo
  processo separato aspetta che Proietta sia chiuso, scambia le cartelle e lo riapre.
*/
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawn } = require('child_process');

const REPO = process.env.PROIETTA_UPDATE_REPO || 'fraspadafora/CCNV.Presenter';
const API = process.env.PROIETTA_UPDATE_API || 'https://api.github.com';
const NEW = 'programma-nuovo', OLD = 'programma-precedente', CUR = 'programma';

function versionOf(dir) {
  try { const m = /const VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(dir, 'server.js'), 'utf8')); return m ? m[1] : null; }
  catch (e) { return null; }
}
function cmpVer(a, b) {
  const pa = String(a || '0').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b || '0').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d > 0 ? 1 : -1; }
  return 0;
}
function rm(p) { try { fs.rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) {} }

/* --- lettura di uno zip (deflate o senza compressione), senza librerie esterne --- */
function unzip(file, dest) {
  const buf = fs.readFileSync(file);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('il file non è uno zip valido');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const root = path.resolve(dest), out = [];
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('zip danneggiato');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), elen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const lho = buf.readUInt32LE(p + 42), flags = buf.readUInt16LE(p + 8);
    const name = buf.toString(flags & 0x800 ? 'utf8' : 'latin1', p + 46, p + 46 + nlen).replace(/\\/g, '/');
    const attr = buf.readUInt32LE(p + 38) >>> 16;
    p += 46 + nlen + elen + clen;
    const target = path.resolve(root, name);
    if (target !== root && target.indexOf(root + path.sep) !== 0) throw new Error('percorso non valido nello zip: ' + name);
    if (name.endsWith('/')) { fs.mkdirSync(target, { recursive: true }); continue; }
    if ((attr & 0xf000) === 0xa000) continue;   // collegamenti simbolici: non servono, si saltano
    const start = lho + 30 + buf.readUInt16LE(lho + 26) + buf.readUInt16LE(lho + 28);
    const raw = buf.subarray(start, start + csize);
    const data = method === 0 ? raw : method === 8 ? zlib.inflateRawSync(raw) : null;
    if (!data) throw new Error('compressione non supportata in ' + name);
    if (data.length !== usize) throw new Error('file danneggiato nello zip: ' + name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
    if (attr & 0o111) { try { fs.chmodSync(target, attr & 0o777); } catch (e) {} }
    out.push(name);
  }
  return out;
}
/* trova la cartella "programma" dentro quanto estratto (pacchetto aggiornamento, Windows completo o Mac completo) */
function findCode(dir, depth) {
  if (fs.existsSync(path.join(dir, 'main.js')) && fs.existsSync(path.join(dir, 'server.js')) && fs.existsSync(path.join(dir, 'web', 'index.html')) && path.basename(dir) === 'programma') return dir;
  if (!depth) return null;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory() && !/\.app$/i.test(e.name)) { const r = findCode(path.join(dir, e.name), depth - 1); if (r) return r; }
  }
  return null;
}

function create(opt) {
  const appDir = path.dirname(opt.codeDir);
  const log = opt.log || (() => {});
  const fetch = opt.fetch;
  const st = { busy: false, phase: '', done: 0, total: 0, error: '', latest: null, checkedAt: 0 };
  let onChange = () => {};

  function writable() {
    if (!opt.external) return false;
    try { const t = path.join(appDir, '.proietta-prova-scrittura'); fs.writeFileSync(t, 'x'); fs.unlinkSync(t); return true; }
    catch (e) { return false; }
  }
  function state() {
    return {
      supported: !!opt.external, writable: writable(), current: versionOf(opt.codeDir),
      staged: versionOf(path.join(appDir, NEW)), previous: versionOf(path.join(appDir, OLD)),
      latest: st.latest, checkedAt: st.checkedAt, busy: st.busy, phase: st.phase, done: st.done, total: st.total, error: st.error,
      repo: REPO
    };
  }
  const set = (o) => { Object.assign(st, o); onChange(state()); };

  async function check() {
    const r = await fetch(API + '/repos/' + REPO + '/releases/latest', { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Proietta' } });
    if (r.status === 404) throw Object.assign(new Error('Nessuna versione pubblicata, oppure il repository non è pubblico.'), { code: 'privato' });
    if (!r.ok) throw new Error('GitHub risponde ' + r.status);
    const d = await r.json();
    const a = (d.assets || []).find(x => /-aggiornamento\.zip$/i.test(x.name));
    const version = String(d.tag_name || '').replace(/^v/i, '');
    st.latest = {
      version: version, name: d.name || d.tag_name, notes: String(d.body || '').slice(0, 4000), url: d.html_url, date: d.published_at,
      asset: a ? { name: a.name, size: a.size, url: a.browser_download_url, sha256: /^sha256:([0-9a-f]{64})$/i.test(a.digest || '') ? a.digest.slice(7).toLowerCase() : '' } : null,
      newer: cmpVer(version, versionOf(opt.codeDir)) > 0
    };
    st.checkedAt = Date.now(); onChange(state());
    return st.latest;
  }

  /* estrae lo zip in una cartella temporanea accanto all'app, controlla il contenuto e lo mette in programma-nuovo */
  function stageZip(zipFile) {
    const tmp = path.join(appDir, '.proietta-estrazione');
    rm(tmp); fs.mkdirSync(tmp, { recursive: true });
    try {
      unzip(zipFile, tmp);
      const code = findCode(tmp, 3);
      if (!code) throw new Error('nel file non c\'è la cartella "programma" di Proietta');
      const v = versionOf(code);
      if (!v) throw new Error('non riesco a leggere la versione nel file');
      rm(path.join(appDir, NEW));
      fs.renameSync(code, path.join(appDir, NEW));
      log('aggiornamento: pronta la versione', v);
      return v;
    } finally { rm(tmp); }
  }

  async function download() {
    if (st.busy) throw new Error('un aggiornamento è già in corso');
    if (!writable()) throw new Error('non posso scrivere nella cartella del programma');
    const L = st.latest && st.latest.newer ? st.latest : await check();
    if (!L.newer) throw new Error('hai già l\'ultima versione');
    if (!L.asset) throw new Error('nella versione ' + L.version + ' manca il pacchetto di aggiornamento');
    const zipFile = path.join(appDir, '.proietta-scarico.zip');
    set({ busy: true, phase: 'scarico', done: 0, total: L.asset.size, error: '' });
    try {
      const r = await fetch(L.asset.url, { headers: { 'User-Agent': 'Proietta', Accept: 'application/octet-stream' } });
      if (!r.ok || !r.body) throw new Error('download non riuscito (' + r.status + ')');
      const hash = crypto.createHash('sha256'), fd = fs.openSync(zipFile, 'w');
      let done = 0, last = 0;
      try {
        const reader = r.body.getReader();
        for (;;) {
          const { done: end, value } = await reader.read();
          if (end) break;
          const b = Buffer.from(value); hash.update(b); fs.writeSync(fd, b); done += b.length;
          if (Date.now() - last > 250) { last = Date.now(); set({ done: done }); }
        }
      } finally { fs.closeSync(fd); }
      if (L.asset.size && done !== L.asset.size) throw new Error('download incompleto');
      if (L.asset.sha256 && hash.digest('hex') !== L.asset.sha256) throw new Error('il file scaricato non corrisponde (impronta diversa)');
      set({ phase: 'preparo', done: done });
      const v = stageZip(zipFile);
      set({ busy: false, phase: 'pronto', error: '' });
      return v;
    } catch (e) {
      log('aggiornamento: errore', e && e.message);
      set({ busy: false, phase: '', error: String((e && e.message) || e) });
      throw e;
    } finally { rm(zipFile); }
  }

  function fromFile(file) {
    if (st.busy) throw new Error('un aggiornamento è già in corso');
    if (!writable()) throw new Error('non posso scrivere nella cartella del programma');
    set({ busy: true, phase: 'preparo', error: '' });
    try { const v = stageZip(file); set({ busy: false, phase: 'pronto' }); return v; }
    catch (e) { set({ busy: false, phase: '', error: String((e && e.message) || e) }); throw e; }
  }

  function discard() { rm(path.join(appDir, NEW)); set({ phase: '' }); }

  /* fa partire il processo che scambia le cartelle quando Proietta si è chiuso; poi chiude Proietta */
  function restart(mode, quit) {
    if (mode === 'aggiorna' && !versionOf(path.join(appDir, NEW))) throw new Error('nessun aggiornamento pronto');
    if (mode === 'ripristina' && !versionOf(path.join(appDir, OLD))) throw new Error('nessuna versione precedente');
    const helper = path.join(os.tmpdir(), 'proietta-aggiorna-' + process.pid + '.js');
    fs.copyFileSync(path.join(__dirname, 'aggiorna-scambio.js'), helper);
    const relaunch = [process.execPath].concat(process.argv.slice(1));
    const logFile = path.join(opt.dataDir, 'aggiornamento.log');
    const child = spawn(process.execPath, [helper, String(process.pid), appDir, JSON.stringify(relaunch), logFile, mode], {
      detached: true, stdio: 'ignore', windowsHide: true, env: Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: '1' })
    });
    child.unref();
    /* chiude Proietta solo quando il processo di installazione ha confermato di essere partito */
    return new Promise((resolve, reject) => {
      const ok = helper + '.ok', t0 = Date.now();
      let died = false; child.on('error', () => { died = true; }); child.on('exit', () => { died = true; });
      (function poll() {
        if (fs.existsSync(ok)) { try { fs.unlinkSync(ok); } catch (e) {} log('aggiornamento: riavvio per', mode); resolve(true); setTimeout(quit, 150); return; }
        if (died || Date.now() - t0 > 5000) { log('aggiornamento: il processo di installazione non parte'); reject(new Error('non riesco ad avviare l\'installazione: Proietta resta aperto. Puoi aggiornare a mano sostituendo la cartella "programma".')); return; }
        setTimeout(poll, 100);
      })();
    });
  }

  return { state, check, download, fromFile, discard, restart, onChange: cb => { onChange = cb; } };
}

module.exports = { create, unzip, cmpVer, versionOf };
