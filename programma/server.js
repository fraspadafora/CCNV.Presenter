'use strict';
/* Motore locale di Proietta: pagine, salvataggio su disco, file multimediali, collegamento fra finestre e rete. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const pco = require('./pco');
const cover = require('./cover');

const VERSION = '0.20.1';
const KV_KEYS = ['lib', 'pl', 'theme', 'bibs', 'bibCur', 'bgs', 'ui', 'cats', 'mcat', 'yt', 'logo', 'mvol', 'bguse', 'catg', 'plists'];
const KINDS = {
  video: ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi'],
  audio: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'oga', 'flac', 'wma', 'aiff', 'aif'],
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg']
};
const MIME = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon',
  woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', flac: 'audio/flac', wma: 'audio/x-ms-wma', aiff: 'audio/aiff', aif: 'audio/aiff'
};
const ext = f => (path.extname(f || '').slice(1) || '').toLowerCase();
const uid = () => crypto.randomBytes(6).toString('hex');
function kindOf(file) { const e = ext(file); for (const k in KINDS) if (KINDS[k].indexOf(e) >= 0) return k; return null; }
function isLocalAddr(a) { return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1'; }

function start(opts) {
  const dataDir = opts.dataDir, webDir = opts.webDir || path.join(__dirname, 'web');
  const dirs = { kv: path.join(dataDir, 'archivio'), bibbie: path.join(dataDir, 'bibbie'), media: path.join(dataDir, 'media'), fonts: path.join(dataDir, 'font'), anteprime: path.join(dataDir, 'anteprime') };
  Object.keys(dirs).forEach(k => fs.mkdirSync(dirs[k], { recursive: true }));
  const logFile = path.join(dataDir, 'registro.txt');
  function log() {
    const line = new Date().toISOString() + ' ' + Array.prototype.map.call(arguments, x => (x && x.stack) || (typeof x === 'string' ? x : JSON.stringify(x))).join(' ') + '\n';
    try { if (fs.existsSync(logFile) && fs.statSync(logFile).size > 1024 * 1024) fs.renameSync(logFile, logFile + '.vecchio'); fs.appendFileSync(logFile, line); } catch (e) {}
    if (opts.echo) process.stdout.write(line);
  }
  function readJson(file, def) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return def; } }
  /* scrive su un file a parte, aspetta che sia davvero sul disco e poi lo scambia: se manca la corrente resta quello di prima */
  function writeJson(file, val) {
    const tmp = file + '.tmp', fd = fs.openSync(tmp, 'w');
    try { fs.writeFileSync(fd, JSON.stringify(val)); try { fs.fsyncSync(fd); } catch (e) {} } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
  }

  /* ---------- copie di sicurezza: dati/copie/AAAA-MM-GG, una al giorno, le ultime 14 ----------
     Canti, scaletta, sfondi, impostazioni dell'aspetto ed elenco dei file. Se un file è rovinato si riprende dalla copia più recente. */
  const copie = path.join(dataDir, 'copie'), recupero = [];
  const NOMI = { lib: 'I canti', pl: 'La scaletta', media: 'L’elenco dei file', bgs: 'Gli sfondi', theme: 'L’aspetto del testo', cats: 'Le categorie', plists: 'Le playlist', yt: 'I video di YouTube', logo: 'Il logo' };
  const giorni = () => { try { return fs.readdirSync(copie).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort().reverse(); } catch (e) { return []; } };
  const oggi = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
  /* legge un file; se c'è ma non si capisce lo mette da parte (non si butta niente) e riprende la copia */
  function readSafe(file, key, def) {
    let raw; try { raw = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return def; log('non leggo', file, e); return def; }
    try { return JSON.parse(raw); } catch (e) {}
    const nome = NOMI[key] || 'Un file (' + key + ')';
    try { fs.renameSync(file, file + '.rovinato-' + Date.now()); } catch (e) {}
    for (const g of giorni()) {
      const v = readJson(path.join(copie, g, path.basename(file)), undefined);
      if (v === undefined) continue;
      try { writeJson(file, v); } catch (e) {}
      log('file rovinato:', file, '— ripreso dalla copia del', g);
      recupero.push(nome + ': il file era rovinato, ho ripreso la copia del ' + g.split('-').reverse().join('/') + '.');
      return v;
    }
    log('file rovinato:', file, '— nessuna copia');
    if (NOMI[key]) recupero.push(nome + ': il file era rovinato e non c’è una copia. L’ho messo da parte in dati.');
    return def;
  }
  function copiaDelGiorno() {
    const g = oggi(), dir = path.join(copie, g);
    if (fs.existsSync(dir)) return;
    const tmp = dir + '.tmp';
    try {
      fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
      let n = 0;
      KV_KEYS.forEach(k => { if (kv[k] !== undefined) { writeJson(path.join(tmp, k + '.json'), kv[k]); n++; } });
      if (media.length) { writeJson(path.join(tmp, 'media.json'), media); n++; }
      if (!n) { fs.rmSync(tmp, { recursive: true, force: true }); return; }
      fs.renameSync(tmp, dir);
      giorni().slice(14).forEach(x => fs.rmSync(path.join(copie, x), { recursive: true, force: true }));
      log('copia di sicurezza:', g, n, 'file');
    } catch (e) { log('copia di sicurezza non riuscita', e); }
  }

  const kv = {};
  KV_KEYS.forEach(k => { const v = readSafe(path.join(dirs.kv, k + '.json'), k, undefined); if (v !== undefined) kv[k] = v; });
  let settings = readJson(path.join(dataDir, 'impostazioni.json'), {});
  let media = readSafe(path.join(dataDir, 'media.json'), 'media', []);
  if (!Array.isArray(media)) media = [];
  copiaDelGiorno();
  const copiaT = setInterval(copiaDelGiorno, 3600000);       // se il programma resta aperto più giorni
  const saveMedia = () => writeJson(path.join(dataDir, 'media.json'), media);
  let mediaT = 0; const saveMediaSoon = () => { if (!mediaT) mediaT = setTimeout(() => { mediaT = 0; try { saveMedia(); } catch (e) { log('media.json', e); } }, 2000); };
  const saveSettings = () => writeJson(path.join(dataDir, 'impostazioni.json'), settings);
  let lastOut = null, lastOutAt = 0;

  function mediaView(m) {
    let st = null; try { st = fs.statSync(m.path); } catch (e) {}
    return { id: m.id, name: m.name, kind: m.kind, url: '/media/' + m.id + '/' + encodeURIComponent(m.name + '.' + ext(m.path)), missing: !st,
      thumb: m.thumb ? '/anteprima/' + m.id + '?v=' + (m.thumbV || 0) : null,
      size: st ? st.size : 0,
      dur: st && m.dur > 0 && m.durSize === st.size ? m.dur : null,       // vale finché il file è lo stesso
      /* data di aggiunta: registrata dalla 0.8; per i file più vecchi vale la data del file */
      added: m.added || (st ? Math.round(st.birthtimeMs || st.mtimeMs) : 0) };
  }
  /* anteprime della libreria: immagini e video le crea la pagina, gli audio usano la copertina incorporata */
  function dropThumb(m) {
    if (m.thumb) { try { fs.unlinkSync(path.join(dirs.anteprime, path.basename(m.thumb))); } catch (e) {} }
    delete m.thumb; delete m.thumbV; delete m.coverTried;
  }
  function setThumb(m, buf, e) {
    dropThumb(m);
    const name = m.id + '.' + e;
    fs.writeFileSync(path.join(dirs.anteprime, name), buf);
    m.thumb = name; m.thumbV = Date.now();
  }
  function audioCover(m) {
    if (m.kind !== 'audio' || m.thumb || m.coverTried) return false;
    m.coverTried = true;
    const c = cover.extract(m.path);
    if (c) { try { setThumb(m, c.data, c.ext); m.coverTried = true; } catch (e) { log('copertina', m.name, e); } }
    return true;
  }
  if (media.map(audioCover).some(Boolean)) saveMedia();
  function fontsList() {
    let files = []; try { files = fs.readdirSync(dirs.fonts); } catch (e) {}
    return files.filter(f => ['ttf', 'otf', 'woff', 'woff2'].indexOf(ext(f)) >= 0).map(f => ({ name: path.basename(f, path.extname(f)), file: f }));
  }
  function lanUrls(port) {
    const out = []; const ifs = os.networkInterfaces();
    Object.keys(ifs).forEach(n => (ifs[n] || []).forEach(i => { if (i.family === 'IPv4' && !i.internal) out.push('http://' + i.address + ':' + port); }));
    return out;
  }
  /* stato della proiezione per un programma di regia: sola lettura, PIN facoltativo */
  const pinOk = v => !settings.pin || String(v || '') === String(settings.pin);
  const plainText = t => !t ? '' : t.parts ? t.parts.map(p => (t.parts.length > 1 ? p.n + ' ' : '') + p.t).join(' ') : String(t.lines || '');
  function stato() {
    const o = lastOut || {}, i = o.info || {}, md = o.media || null, t = (o.textOn && o.text) ? o.text : null;
    const tm = { video: 'video', image: 'immagine', youtube: 'youtube' };
    let regia = false; clients.forEach(c => { if (c.view === 'regia') regia = true; });
    return {
      programma: 'Proietta', versione: VERSION, ora: new Date().toISOString(),
      aggiornato: lastOutAt ? new Date(lastOutAt).toISOString() : null,
      regiaAperta: regia,
      inOnda: o.black ? 'nero' : md ? (tm[md.kind] || 'video') : t ? 'testo' : (o.bg ? 'sfondo' : 'vuoto'),
      nero: !!o.black,
      elemento: i.tipo ? { tipo: i.tipo, titolo: i.titolo || '', categoria: i.categoria || null, slide: i.slide || null, slideTotali: i.totali || null } : null,
      testo: t ? { sezione: t.label || null, riferimento: t.ref || null, contenuto: plainText(t) } : null,
      media: md ? { tipo: tm[md.kind] || md.kind, nome: md.name || '', inRiproduzione: !!md.playing } : null,
      sfondo: o.bg ? { nome: o.bg.name || '', tipo: o.bg.kind || null } : null,
      brano: i.brano || null,
      scaletta: { titolo: i.scaletta || null, prossimo: o.next ? { sezione: o.next.label || null, contenuto: plainText(o.next) } : null }
    };
  }
  function pcoCfg() { const p = settings.pco || {}; return { appId: p.appId || '', secret: p.secret || '', fetch: opts.fetch, base: opts.pcoBase || process.env.PROIETTA_PCO_BASE || undefined, gap: process.env.PROIETTA_PCO_GAP ? +process.env.PROIETTA_PCO_GAP : undefined }; }

  function send(res, code, body, headers) {
    const h = Object.assign({ 'Cache-Control': 'no-store' }, headers || {});
    if (body !== null && typeof body === 'object' && !Buffer.isBuffer(body)) { body = JSON.stringify(body); h['Content-Type'] = MIME.json; }
    res.writeHead(code, h); res.end(body == null ? undefined : body);
  }
  function fail(res, code, msg) { send(res, code, { error: msg }); }
  function readBody(req, limit) {
    return new Promise((resolve, reject) => {
      const chunks = []; let n = 0;
      req.on('data', c => { n += c.length; if (n > limit) { reject(new Error('troppo grande')); req.destroy(); } else chunks.push(c); });
      req.on('end', () => resolve(Buffer.concat(chunks)));
      req.on('error', reject);
    });
  }
  function serveFile(req, res, file, type) {
    let st; try { st = fs.statSync(file); } catch (e) { return fail(res, 404, 'file non trovato'); }
    if (!st.isFile()) return fail(res, 404, 'file non trovato');
    const total = st.size, range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    const head = { 'Content-Type': type || MIME[ext(file)] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
    if (range && (range[1] || range[2])) {
      let a = range[1] ? parseInt(range[1], 10) : Math.max(0, total - parseInt(range[2], 10));
      let b = range[1] && range[2] ? parseInt(range[2], 10) : total - 1;
      if (b >= total) b = total - 1;
      if (isNaN(a) || isNaN(b) || a > b) { res.writeHead(416, { 'Content-Range': 'bytes */' + total }); return res.end(); }
      head['Content-Range'] = 'bytes ' + a + '-' + b + '/' + total; head['Content-Length'] = b - a + 1;
      res.writeHead(206, head);
      if (req.method === 'HEAD') return res.end();
      return fs.createReadStream(file, { start: a, end: b }).on('error', () => res.destroy()).pipe(res);
    }
    head['Content-Length'] = total; res.writeHead(200, head);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  }
  function clearLogo() { try { fs.readdirSync(dataDir).forEach(f => { if (/^logo\.[a-z0-9]+$/i.test(f)) fs.unlinkSync(path.join(dataDir, f)); }); } catch (e) {} }
  function addMedia(file, name, wantKinds, replaceId) {
    const kind = kindOf(file);
    if (!kind || (wantKinds && wantKinds.length && wantKinds.indexOf(kind) < 0)) return null;
    const same = !replaceId && media.find(x => x.path === file);
    if (same) return mediaView(same);                       // lo stesso file aggiunto due volte resta una voce sola
    const m = { id: replaceId || uid(), name: (name || path.basename(file)).replace(/\.[^.]+$/, ''), kind: kind, path: file, added: (replaceId && (media.find(x => x.id === replaceId) || {}).added) || Date.now() };
    const i = media.findIndex(x => x.id === m.id);
    if (i >= 0) { dropThumb(media[i]); media[i] = m; } else media.push(m);
    audioCover(m);
    saveMedia();
    return mediaView(m);
  }

  async function handleApi(req, res, url, local) {
    const p = url.pathname, q = url.searchParams, method = req.method;
    if (p === '/api/boot' && method === 'GET') {
      return send(res, 200, {
        local: local, kv: local ? kv : {}, media: local ? media.map(mediaView) : [], fonts: fontsList(),
        out: local ? lastOut : null, recupero: local ? recupero : [],
        info: { version: VERSION, port: port, urls: lanUrls(port), pco: !!(pcoCfg().appId && pcoCfg().secret), dataDir: local ? dataDir : '' }
      });
    }
    if (p === '/api/fonts' && method === 'GET') return send(res, 200, fontsList());
    if (p === '/api/stato' && method === 'GET') {
      if (!pinOk(q.get('pin') || req.headers['x-proietta-pin'])) return fail(res, 401, 'PIN mancante o sbagliato');
      res.setHeader('Access-Control-Allow-Origin', '*');
      return send(res, 200, stato());
    }
    if (!local) return fail(res, 403, 'solo dal computer della regia');
    if (req.headers['x-proietta'] !== '1') return fail(res, 403, 'richiesta non valida');

    let m;
    if ((m = /^\/api\/kv\/(\w+)$/.exec(p)) && method === 'PUT') {
      if (KV_KEYS.indexOf(m[1]) < 0) return fail(res, 400, 'chiave sconosciuta');
      const val = JSON.parse((await readBody(req, 64 << 20)).toString('utf8'));
      kv[m[1]] = val; writeJson(path.join(dirs.kv, m[1] + '.json'), val);
      return send(res, 200, { ok: true });
    }
    if ((m = /^\/api\/bible\/(\w+)$/.exec(p))) {
      const file = path.join(dirs.bibbie, m[1] + '.json');
      if (method === 'GET') return fs.existsSync(file) ? serveFile(req, res, file, MIME.json) : fail(res, 404, 'assente');
      if (method === 'PUT') { fs.writeFileSync(file, await readBody(req, 64 << 20)); return send(res, 200, { ok: true }); }
      if (method === 'DELETE') { try { fs.unlinkSync(file); } catch (e) {} return send(res, 200, { ok: true }); }
    }
    if (p === '/api/media/register' && method === 'POST') {
      const body = JSON.parse((await readBody(req, 1 << 20)).toString('utf8'));
      const file = String(body.path || '');
      if (!path.isAbsolute(file) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return fail(res, 404, 'file non trovato');
      const v = addMedia(file, q.get('name'), (q.get('kinds') || '').split(',').filter(Boolean), q.get('id'));
      return v ? send(res, 200, v) : fail(res, 415, 'tipo di file non adatto');
    }
    if (p === '/api/media/upload' && method === 'POST') {
      const name = path.basename(q.get('name') || 'file'), kinds = (q.get('kinds') || '').split(',').filter(Boolean), kind = kindOf(name);
      if (!kind || (kinds.length && kinds.indexOf(kind) < 0)) { req.resume(); return fail(res, 415, 'tipo di file non adatto'); }
      const file = path.join(dirs.media, uid() + '-' + name.replace(/[^\w.\- ]+/g, '_'));
      await new Promise((resolve, reject) => { const w = fs.createWriteStream(file); req.pipe(w); w.on('finish', resolve); w.on('error', reject); req.on('error', reject); });
      return send(res, 200, addMedia(file, name, kinds, q.get('id')));
    }
    if ((m = /^\/api\/media\/(\w+)$/.exec(p)) && method === 'PUT') {
      const body = JSON.parse((await readBody(req, 1 << 20)).toString('utf8'));
      const e = media.find(x => x.id === m[1]), name = String(body.name || '').replace(/[\\/\u0000-\u001f]+/g, ' ').trim().slice(0, 120);
      if (!e) return fail(res, 404, 'file non trovato');
      if (!name) return fail(res, 400, 'nome mancante');
      e.name = name; saveMedia();
      return send(res, 200, mediaView(e));
    }
    if ((m = /^\/api\/media\/(\w+)\/anteprima$/.exec(p)) && method === 'POST') {
      const e = media.find(x => x.id === m[1]);
      const buf = await readBody(req, 4 << 20), t = cover.sniff(buf);
      if (!e) return fail(res, 404, 'file non trovato');
      if (!t) return fail(res, 415, 'non è un\'immagine');
      setThumb(e, buf, t); saveMedia();
      return send(res, 200, mediaView(e));
    }
    if ((m = /^\/api\/media\/(\w+)\/durata$/.exec(p)) && method === 'POST') {
      const e = media.find(x => x.id === m[1]), d = +JSON.parse((await readBody(req, 1 << 10)).toString('utf8')).dur;
      if (!e) return fail(res, 404, 'file non trovato');
      if (!(d > 0) || !isFinite(d)) return fail(res, 400, 'durata non valida');
      try { e.durSize = fs.statSync(e.path).size; e.dur = Math.round(d * 1000) / 1000; saveMediaSoon(); } catch (err) { return fail(res, 404, 'file non trovato'); }
      return send(res, 200, { ok: true });
    }
    if (p === '/api/logo' && method === 'POST') {
      const e = ext(path.basename(q.get('name') || ''));
      if (KINDS.image.indexOf(e) < 0) { req.resume(); return fail(res, 415, 'non è un\'immagine'); }
      const buf = await readBody(req, 32 << 20);
      if (!buf.length) return fail(res, 400, 'file vuoto');
      clearLogo();
      fs.writeFileSync(path.join(dataDir, 'logo.' + e), buf);
      return send(res, 200, { url: '/logo/logo.' + e + '?v=' + Date.now() });
    }
    if (p === '/api/logo' && method === 'DELETE') { clearLogo(); return send(res, 200, { ok: true }); }
    if ((m = /^\/api\/media\/(\w+)$/.exec(p)) && method === 'DELETE') {
      const i = media.findIndex(x => x.id === m[1]);
      if (i >= 0) {
        const gone = media.splice(i, 1)[0]; dropThumb(gone); saveMedia();
        if (path.dirname(gone.path) === dirs.media) { try { fs.unlinkSync(gone.path); } catch (e) {} }
      }
      return send(res, 200, { ok: true });
    }
    if (p === '/api/fonts/upload' && method === 'POST') {
      const name = path.basename(q.get('name') || '').replace(/[^\w.\- ]+/g, ' ').trim();
      if (['ttf', 'otf', 'woff', 'woff2'].indexOf(ext(name)) < 0) { req.resume(); return fail(res, 415, 'non è un font'); }
      fs.writeFileSync(path.join(dirs.fonts, name), await readBody(req, 32 << 20));
      return send(res, 200, { name: path.basename(name, path.extname(name)), file: name });
    }
    if (p === '/api/settings' && method === 'GET') { const c = pcoCfg(); return send(res, 200, { pco: { appId: c.appId, hasSecret: !!c.secret }, pin: settings.pin || '' }); }
    if (p === '/api/settings' && method === 'PUT') {
      const body = JSON.parse((await readBody(req, 1 << 20)).toString('utf8'));
      if (body.pco) {
        settings.pco = settings.pco || {};
        if (typeof body.pco.appId === 'string') settings.pco.appId = body.pco.appId.trim();
        if (typeof body.pco.secret === 'string' && body.pco.secret.trim()) settings.pco.secret = body.pco.secret.trim();
        if (body.pco.clear) settings.pco = {};
      }
      if (typeof body.pin === 'string') settings.pin = body.pin.replace(/[^0-9A-Za-z]/g, '').slice(0, 12);
      saveSettings();
      const c = pcoCfg(); return send(res, 200, { pco: { appId: c.appId, hasSecret: !!c.secret }, pin: settings.pin || '' });
    }
    if (p.indexOf('/api/pco/') === 0 && method === 'GET') {
      const c = pcoCfg();
      if (!c.appId || !c.secret) return fail(res, 400, 'Inserisci prima Application ID e Secret di Planning Center.');
      try {
        if (p === '/api/pco/service_types') return send(res, 200, await pco.serviceTypes(c));
        if (p === '/api/pco/plans') return send(res, 200, await pco.plans(c, q.get('st')));
        if (p === '/api/pco/plan') return send(res, 200, await pco.plan(c, q.get('st'), q.get('plan')));
        if (p === '/api/pco/songs') return send(res, 200, await pco.songsPage(c, Math.max(0, parseInt(q.get('offset'), 10) || 0)));
      } catch (e) { log('pco', e); return fail(res, e.status || 502, e.userMessage || 'Planning Center non risponde. Controlla la connessione a internet e riprova.'); }
    }
    if (p === '/api/yt/info' && method === 'GET') {
      const id = (q.get('id') || '').replace(/[^\w-]/g, '');
      try {
        const r = await (opts.fetch || fetch)('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id), { signal: AbortSignal.timeout(6000) });
        if (r.ok) { const j = await r.json(); return send(res, 200, { title: j.title || '', author: j.author_name || '' }); }
      } catch (e) {}
      return send(res, 200, { title: '', author: '' });
    }
    return fail(res, 404, 'non trovato');
  }

  let port = opts.port || 4680;
  const server = http.createServer((req, res) => {
    let url; try { url = new URL(req.url, 'http://x'); } catch (e) { return fail(res, 400, 'indirizzo non valido'); }
    const local = isLocalAddr(req.socket.remoteAddress);
    const p = decodeURIComponent(url.pathname);
    if (p.indexOf('/api/') === 0) {
      return handleApi(req, res, url, local).catch(e => { log('api', req.method, p, e); if (!res.headersSent) fail(res, 500, 'errore interno'); else res.destroy(); });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(res, 405, 'metodo non ammesso');
    let m;
    if ((m = /^\/media\/(\w+)(?:\/.*)?$/.exec(p))) {
      const e = media.find(x => x.id === m[1]);
      return e ? serveFile(req, res, e.path) : fail(res, 404, 'file non trovato');
    }
    if ((m = /^\/anteprima\/(\w+)$/.exec(p))) {
      const e = media.find(x => x.id === m[1]);
      return e && e.thumb ? serveFile(req, res, path.join(dirs.anteprime, path.basename(e.thumb))) : fail(res, 404, 'nessuna anteprima');
    }
    if ((m = /^\/font-utente\/([^/\\]+)$/.exec(p))) return serveFile(req, res, path.join(dirs.fonts, path.basename(m[1])));
    if ((m = /^\/logo\/(logo\.[a-z0-9]+)$/i.exec(p))) return serveFile(req, res, path.join(dataDir, m[1]));
    const rel = p === '/' ? 'index.html' : p.replace(/^\/+/, '');
    const file = path.normalize(path.join(webDir, rel));
    if (file.indexOf(path.normalize(webDir + path.sep)) !== 0) return fail(res, 403, 'vietato');
    serveFile(req, res, file);
  });

  /* collegamento in tempo reale */
  const wss = new WebSocketServer({ noServer: true });
  const clients = new Set();
  const tell = (c, m) => { try { c.ws.send(JSON.stringify(m)); } catch (e) {} };
  function peers() {
    const list = []; clients.forEach(c => { if (c.view && c.view !== 'regia') list.push({ view: c.view, local: c.local, main: !!c.main, ndi: c.ndi || '' }); });
    clients.forEach(c => { if (c.view === 'regia') tell(c, { t: 'peers', peers: list }); });
    if (opts.onPeers) { try { opts.onPeers(list); } catch (e) {} }
  }
  server.on('upgrade', (req, socket, head) => {
    if (!/^\/ws(\?|$)/.test(req.url || '')) return socket.destroy();
    const origin = req.headers.origin;
    if (origin) { try { if (new URL(origin).host !== req.headers.host) return socket.destroy(); } catch (e) { return socket.destroy(); } }
    wss.handleUpgrade(req, socket, head, ws => {
      const c = { ws: ws, local: isLocalAddr(req.socket.remoteAddress), view: null, main: false, alive: true };
      clients.add(c);
      ws.on('pong', () => { c.alive = true; });
      ws.on('message', data => {
        let m; try { m = JSON.parse(data.toString()); } catch (e) { return; }
        if (m.t === 'hello') {
          if (m.view === 'stato') {
            if (!pinOk(m.pin)) { tell(c, { t: 'errore', msg: 'PIN mancante o sbagliato' }); try { c.ws.close(4001, 'pin'); } catch (e) {} return; }
            c.view = 'stato'; tell(c, { t: 'stato', stato: stato() }); peers(); return;
          }
          c.view = c.local ? String(m.view || 'uscita') : (['testo', 'palco'].indexOf(m.view) >= 0 ? m.view : 'uscita');
          c.main = c.local && !!m.main;
          c.ndi = c.local && /^(schermo|testo)$/.test(m.ndi || '') ? m.ndi : '';
          if (c.view !== 'regia' && lastOut) tell(c, { t: 'out', out: lastOut });
          peers();
        } else if (m.t === 'out') {
          if (!c.local || c.view !== 'regia') return;
          lastOut = m.out; lastOutAt = Date.now();
          let st = null;
          if (opts.onOut) { try { opts.onOut(st = stato()); } catch (e) {} }
          clients.forEach(o => {
            if (o === c || !o.view) return;
            if (o.view === 'stato') tell(o, { t: 'stato', stato: st || (st = stato()) });
            else tell(o, { t: 'out', out: lastOut });
          });
        } else if (m.t === 'cmd') {
          if (!c.local || c.view === 'stato') return;
          clients.forEach(o => { if (o.view === 'regia') tell(o, { t: 'cmd', cmd: m.cmd, run: m.run, val: m.val }); });
        }
      });
      ws.on('close', () => { clients.delete(c); peers(); });
      ws.on('error', () => {});
    });
  });
  const beat = setInterval(() => { clients.forEach(c => { if (!c.alive) { try { c.ws.terminate(); } catch (e) {} return; } c.alive = false; try { c.ws.ping(); } catch (e) {} }); }, 15000);

  return new Promise((resolve, reject) => {
    let tries = 0;
    server.on('error', e => { if (e.code === 'EADDRINUSE' && tries++ < 10 && !opts.strictPort) { port++; server.listen(port, opts.host || '0.0.0.0'); } else reject(e); });
    server.on('listening', () => {
      log('Proietta', VERSION, 'in ascolto sulla porta', port, 'dati in', dataDir);
      resolve({ port: port, version: VERSION, urls: () => lanUrls(port), log: log, stato: () => stato(), close: () => { clearInterval(beat); clearInterval(copiaT); if (mediaT) { clearTimeout(mediaT); mediaT = 0; try { saveMedia(); } catch (e) {} } clients.forEach(c => { try { c.ws.terminate(); } catch (e) {} }); server.close(); } });
    });
    server.listen(port, opts.host || '0.0.0.0');
  });
}

module.exports = { start: start, VERSION: VERSION };
if (require.main === module) {
  const dataDir = process.argv[2] || path.join(process.cwd(), 'dati');
  start({ dataDir: dataDir, port: +process.argv[3] || 4680, echo: true }).catch(e => { console.error(e); process.exit(1); });
}
