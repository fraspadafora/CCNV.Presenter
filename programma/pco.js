'use strict';
/* Planning Center Services: scalette e testi dei canti (senza accordi). */
const BASE = 'https://api.planningcenteronline.com/services/v2';

function userError(status, msg) { const e = new Error(msg); e.status = status; e.userMessage = msg; return e; }

async function get(cfg, pathname, params) {
  const u = new URL((cfg.base || BASE) + pathname);
  Object.keys(params || {}).forEach(k => u.searchParams.set(k, params[k]));
  const headers = { Authorization: 'Basic ' + Buffer.from(cfg.appId + ':' + cfg.secret).toString('base64'), 'User-Agent': 'Proietta (programma di proiezione, uso interno)' };
  for (let attempt = 0; attempt < 6; attempt++) {
    let r;
    try { r = await (cfg.fetch || fetch)(u.toString(), { headers: headers, signal: AbortSignal.timeout(15000) }); }
    catch (e) { throw userError(502, 'Planning Center non è raggiungibile. Controlla la connessione a internet e riprova.'); }
    if (r.status === 429) { await new Promise(res => setTimeout(res, Math.min(20, +r.headers.get('retry-after') || 2) * 1000)); continue; }
    if (r.status === 401) throw userError(401, 'Planning Center rifiuta le credenziali. Controlla Application ID e Secret.');
    if (r.status === 403) throw userError(403, 'Queste credenziali non hanno il permesso di leggere Services in Planning Center.');
    if (r.status === 404) throw userError(404, 'Planning Center non trova questo elemento. Forse è stato eliminato.');
    if (!r.ok) throw userError(502, 'Planning Center ha risposto con un errore (' + r.status + '). Riprova fra poco.');
    return r.json();
  }
  throw userError(429, 'Planning Center chiede di rallentare. Riprova fra un minuto.');
}
async function all(cfg, pathname, params, maxPages) {
  const out = { data: [], included: [] };
  let offset = 0;
  for (let i = 0; i < (maxPages || 5); i++) {
    const j = await get(cfg, pathname, Object.assign({ per_page: 100, offset: offset }, params));
    out.data = out.data.concat(j.data || []); out.included = out.included.concat(j.included || []);
    const next = j.meta && j.meta.next && j.meta.next.offset;
    if (!next) break;
    offset = next;
  }
  return out;
}

async function serviceTypes(cfg) {
  const j = await all(cfg, '/service_types', {});
  return j.data.map(d => ({ id: d.id, name: (d.attributes && d.attributes.name) || 'Servizio' }));
}
function planView(d, past) {
  const a = d.attributes || {};
  return { id: d.id, dates: a.dates || a.short_dates || '', title: a.title || '', series: a.series_title || '', sortDate: a.sort_date || '', past: !!past };
}
async function plans(cfg, st) {
  if (!st) throw userError(400, 'Scegli prima un tipo di servizio.');
  const id = encodeURIComponent(st);
  const fut = await get(cfg, '/service_types/' + id + '/plans', { filter: 'future', order: 'sort_date', per_page: 15 });
  const past = await get(cfg, '/service_types/' + id + '/plans', { filter: 'past', order: '-sort_date', per_page: 3 });
  return (past.data || []).map(d => planView(d, true)).reverse().concat((fut.data || []).map(d => planView(d, false)));
}
async function plan(cfg, st, planId) {
  if (!st || !planId) throw userError(400, 'Scegli prima una scaletta.');
  const base = '/service_types/' + encodeURIComponent(st) + '/plans/' + encodeURIComponent(planId);
  const p = await get(cfg, base, {});
  let stName = '';
  try { const t = await get(cfg, '/service_types/' + encodeURIComponent(st), {}); stName = (t.data && t.data.attributes && t.data.attributes.name) || ''; } catch (e) {}
  const j = await all(cfg, base + '/items', { include: 'song,arrangement' });
  const inc = {}; j.included.forEach(x => { inc[x.type + ':' + x.id] = x; });
  const rel = (d, name) => { const r = d.relationships && d.relationships[name] && d.relationships[name].data; return r ? inc[r.type + ':' + r.id] || { id: r.id, attributes: {} } : null; };
  const items = j.data.slice().sort((a, b) => ((a.attributes || {}).sequence || 0) - ((b.attributes || {}).sequence || 0)).map(d => {
    const a = d.attributes || {}, song = rel(d, 'song'), arr = rel(d, 'arrangement');
    const it = { id: d.id, type: a.item_type || 'item', title: a.title || '' };
    if (it.type === 'song' && song) {
      const sa = song.attributes || {}, aa = (arr && arr.attributes) || {};
      it.song = {
        pcoSong: song.id, pcoArr: arr ? arr.id : null, title: sa.title || a.title || 'Canto', author: sa.author || '', ccli: sa.ccli_number || null,
        sections: lyricsToSections(aa.lyrics || aa.chord_chart || '')
      };
    }
    return it;
  });
  return { plan: Object.assign(planView(p.data || { id: planId }), { st: st, stName: stName }), items: items };
}

/* Una pagina della libreria dei canti, con il testo di ogni arrangiamento. Va piano per rispettare il limite di richieste. */
const pause = ms => new Promise(res => setTimeout(res, ms));
async function songsPage(cfg, offset) {
  const j = await get(cfg, '/songs', { per_page: 25, offset: offset || 0 });
  const list = (j.data || []).filter(d => !(d.attributes || {}).hidden);
  const out = new Array(list.length);
  let i = 0;
  async function worker() {
    while (i < list.length) {
      const k = i++, d = list[k], a = d.attributes || {};
      let arrs = [];
      try { arrs = (await get(cfg, '/songs/' + encodeURIComponent(d.id) + '/arrangements', { per_page: 25 })).data || []; }
      catch (e) { if (e.status !== 404) throw e; }
      out[k] = {
        pcoSong: d.id, title: a.title || 'Canto', author: a.author || '', ccli: a.ccli_number || null,
        arrs: arrs.map(x => { const xa = x.attributes || {}; return { id: x.id, name: xa.name || '', sections: lyricsToSections(xa.lyrics || xa.chord_chart || '') }; })
      };
      await pause(cfg.gap === undefined ? 300 : cfg.gap);
    }
  }
  await Promise.all([worker(), worker()]);
  const next = j.meta && j.meta.next && j.meta.next.offset;
  return { songs: out, next: next || null, total: (j.meta && j.meta.total_count) || null };
}

/* ---------- dal testo di Planning Center alle sezioni, senza accordi ---------- */
const CHORD = /^[A-G][#b♯♭]?(?:maj|min|m|M|dim|aug|sus|add|°|\+|-)?\d{0,2}(?:(?:maj|min|m|M|dim|aug|sus|add|b|#|\+|-)\d{0,2})*(?:\([^)]*\))?(?:\/[A-G][#b♯♭]?)?$/;
const HEADS = [
  [/^(?:pre[\s-]?chorus|pre[\s-]?ritornello|pre[\s-]?coro|pc)$/i, 'Pre-ritornello'],
  [/^(?:verse|strofa|verso|v)$/i, 'Strofa'],
  [/^(?:chorus|refrain|ritornello|rit|coro|c)$/i, 'Ritornello'],
  [/^(?:bridge|ponte|special|b)$/i, 'Bridge'],
  [/^(?:tag|inciso|t)$/i, 'Tag'],
  [/^(?:intro|introduzione)$/i, 'Intro'],
  [/^(?:outro|ending|end|finale|coda)$/i, 'Finale'],
  [/^(?:interlude|interludio|instrumental|strumentale|turnaround|vamp|solo|misc)$/i, 'Strumentale']
];
function headOf(line) {
  let s = line.trim().replace(/^[\[(]|[\])]$/g, '').replace(/:$/, '').trim();
  if (!s || s.length > 28) return null;
  s = s.replace(/\s*(?:[x×]\s*\d+|\d+\s*[x×])$/i, '').trim();
  const m = /^(.*?)[\s.]*(\d{0,2})$/.exec(s);
  if (!m) return null;
  const word = m[1].trim().replace(/\.$/, ''), num = m[2];
  if (/^[vcbt]$/i.test(word) && !num) return null;            // una lettera sola senza numero è testo, non un titolo
  for (const h of HEADS) if (h[0].test(word)) return h[1] + (num && (h[1] === 'Strofa' || +num > 1) ? ' ' + (+num) : (h[1] === 'Strofa' ? '' : ''));
  return null;
}
function isChordLine(line) {
  const toks = line.trim().split(/\s+/).filter(Boolean);
  if (!toks.length) return false;
  return toks.every(t => CHORD.test(t) || /^[|/%.\-–]+$/.test(t) || /^[x×]\d+$/i.test(t) || /^N\.?C\.?$/i.test(t));
}
function lyricsToSections(text) {
  if (!text) return [];
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  const secs = []; let cur = null, buf = [], heads = 0;
  const flush = () => { if (cur && buf.length) { const t = buf.join('\n').trim(); if (t) cur.slides.push(t); } buf = []; };
  const open = label => { flush(); cur = { label: label, slides: [] }; secs.push(cur); };
  lines.forEach(raw => {
    let line = raw.replace(/\t/g, ' ');
    if (/^\s*(?:COLUMN[_ ]BREAK|PAGE[_ ]BREAK)\s*$/i.test(line)) return;
    const dir = /^\s*\{\s*([a-z_]+)\s*:?\s*([^}]*)\}\s*$/i.exec(line);
    if (dir) {
      const k = dir[1].toLowerCase(), v = dir[2].trim();
      if (/^(?:c|comment|ci|comment_italic|cb|comment_box)$/.test(k)) { const hd = headOf(v); if (hd) open(hd); }
      else if (/^(?:soc|start_of_chorus)$/.test(k)) open('Ritornello');
      else if (/^(?:sov|start_of_verse)$/.test(k)) open('Strofa');
      else if (/^(?:sob|start_of_bridge)$/.test(k)) open('Bridge');
      return;
    }
    if (/^\s*#/.test(line)) return;
    line = line.replace(/\[[^\]\n]{0,14}\]/g, m => (headOf(m) ? m : ''));          // accordi fra parentesi quadre
    const hd = headOf(line);
    if (hd) { heads++; open(hd); return; }
    if (isChordLine(line)) return;
    if (/^\(?\s*(?:[x×]\s*\d+|\d+\s*[x×])\s*\)?$/i.test(line.trim())) return;
    line = line.replace(/\s+/g, ' ').trim();
    if (!line) { flush(); return; }
    if (!cur) open('Strofa');
    buf.push(line);
  });
  flush();
  if (!heads && secs.length === 1 && secs[0].slides.length > 1) return secs[0].slides.map((t, i) => ({ label: 'Strofa ' + (i + 1), slides: [t] }));
  const out = [], seen = {};
  secs.filter(s => s.slides.length && s.label !== 'Strumentale').forEach(s => {
    const body = s.slides.join('\n\n');
    let label = s.label === 'Strofa' ? 'Strofa 1' : s.label;
    if (seen[label] !== undefined) {
      if (seen[label] === body) return;                                              // stessa sezione ripetuta
      let n = 2; const base = label.replace(/\s+\d+$/, '');
      while (seen[base + ' ' + n] !== undefined) { if (seen[base + ' ' + n] === body) return; n++; }
      label = base + ' ' + n;
    }
    seen[label] = body; out.push({ label: label, slides: s.slides });
  });
  return out;
}

module.exports = { serviceTypes, plans, plan, songsPage, lyricsToSections };
