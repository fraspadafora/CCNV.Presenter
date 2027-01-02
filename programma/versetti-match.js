'use strict';
/* Riconoscimento dei versetti nella trascrizione della predica. Due strade:
   - il riferimento detto a voce («Giovanni 3, 16», «nel libro di Luca, capitolo 18, al versetto 1», poi solo «versetto 5»);
   - la citazione: le parole rare di un versetto dette in ordine, anche in un'altra traduzione, purché abbastanza vicina.
   Il capitolo nominato da poco vale come contesto: lì bastano meno parole. Propone e basta: non manda niente in onda. */
const norm = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/* nome, modi di dirlo (senza accenti), P = è anche un nome di persona o una parola comune: servono due numeri, o «capitolo»/«versetto» */
const LIBRI = [['Genesi', 'genesi'], ['Esodo', 'esodo'], ['Levitico', 'levitico'], ['Numeri', 'numeri', 'P'], ['Deuteronomio', 'deuteronomio'], ['Giosuè', 'giosue', 'P'], ['Giudici', 'giudici', 'P'], ['Rut', 'rut|ruth', 'P'],
  ['1 Samuele', '1 samuele'], ['2 Samuele', '2 samuele'], ['1 Re', '1 re'], ['2 Re', '2 re'], ['1 Cronache', '1 cronache'], ['2 Cronache', '2 cronache'], ['Esdra', 'esdra'], ['Neemia', 'neemia'], ['Ester', 'ester', 'P'], ['Giobbe', 'giobbe'],
  ['Salmi', 'salmo|salmi'], ['Proverbi', 'proverbi|proverbio'], ['Ecclesiaste', 'ecclesiaste|qoelet'], ['Cantico dei Cantici', 'cantico dei cantici|cantico'], ['Isaia', 'isaia'], ['Geremia', 'geremia'], ['Lamentazioni', 'lamentazioni'], ['Ezechiele', 'ezechiele'],
  ['Daniele', 'daniele', 'P'], ['Osea', 'osea'], ['Gioele', 'gioele', 'P'], ['Amos', 'amos', 'P'], ['Abdia', 'abdia'], ['Giona', 'giona', 'P'], ['Michea', 'michea'], ['Naum', 'naum'], ['Abacuc', 'abacuc|abacuch'], ['Sofonia', 'sofonia'], ['Aggeo', 'aggeo'], ['Zaccaria', 'zaccaria'], ['Malachia', 'malachia'],
  ['Matteo', 'matteo'], ['Marco', 'marco', 'P'], ['Luca', 'luca'], ['Giovanni', 'giovanni'], ['Atti', 'atti|atti degli apostoli'], ['Romani', 'romani'], ['1 Corinzi', '1 corinzi'], ['2 Corinzi', '2 corinzi'], ['Galati', 'galati'], ['Efesini', 'efesini'], ['Filippesi', 'filippesi'], ['Colossesi', 'colossesi'],
  ['1 Tessalonicesi', '1 tessalonicesi'], ['2 Tessalonicesi', '2 tessalonicesi'], ['1 Timoteo', '1 timoteo'], ['2 Timoteo', '2 timoteo'], ['Tito', 'tito', 'P'], ['Filemone', 'filemone'], ['Ebrei', 'ebrei'], ['Giacomo', 'giacomo'], ['1 Pietro', '1 pietro'], ['2 Pietro', '2 pietro'],
  ['1 Giovanni', '1 giovanni'], ['2 Giovanni', '2 giovanni'], ['3 Giovanni', '3 giovanni'], ['Giuda', 'giuda', 'P'], ['Apocalisse', 'apocalisse']];
const NAMES = []; LIBRI.forEach((l, i) => l[1].split('|').forEach(n => NAMES.push({ w: n.split(' '), b: i, p: l[2] === 'P' }))); NAMES.sort((a, b) => b.w.length - a.w.length);

const U = { zero: 0, un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10, undici: 11, dodici: 12, tredici: 13, quattordici: 14, quindici: 15, sedici: 16, diciassette: 17, diciotto: 18, diciannove: 19 };
const D = { venti: 20, trenta: 30, quaranta: 40, cinquanta: 50, sessanta: 60, settanta: 70, ottanta: 80, novanta: 90 };
const ORD = { primo: 1, prima: 1, secondo: 2, seconda: 2, terzo: 3, terza: 3, quarto: 4, quinto: 5, sesto: 6, settimo: 7, ottavo: 8, nono: 9, decimo: 10 };
const ROM = { ii: 2, iii: 3, iv: 4, vi: 6, vii: 7, viii: 8, ix: 9, xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15, xvi: 16 };
const NUM = new Map(Object.entries(U));
Object.entries(D).forEach(([k, v]) => { NUM.set(k, v); Object.entries(U).forEach(([u, n]) => { if (n > 0 && n < 10 && u !== 'un' && u !== 'una') NUM.set((/^[uo]/.test(u) ? k.slice(0, -1) : k) + u, v + n); }); });
NUM.set('cento', 100); Array.from(NUM).forEach(([k, v]) => { if (v > 0 && v < 51 && k !== 'un' && k !== 'una') NUM.set('cento' + k, 100 + v); });

/* parole e numeri; «3,16», «3:16», «2.7», «28/16» diventano 3 , 16 */
function tokens(text) {
  return (norm(text).replace(/(\d)\s*[,.:;\/]\s*(?=\d)/g, '$1 , ').replace(/(\d)\s*[-–]\s*(?=\d)/g, '$1 - ').replace(/[^a-z0-9,\- ]+/g, ' ').match(/\d+|[a-z]+|,|-/g) || [])
    .map(w => (/^\d+$/.test(w) ? +w : NUM.has(w) && w !== 'un' && w !== 'una' && w !== 'uno' ? NUM.get(w) : w)).filter(w => w !== '-' || true);
}
const isN = x => typeof x === 'number';
const CAP = /^(capitolo|capitoli|capito|capitol|cap)$/, VER = /^(versetto|versetti|verso|versi|alversetto|diversetto|diversetti|dalversetto|alversetti)$/;
const GLUE = new Set('al allo alla il lo la di del dal dello e nel nella in dice dove leggiamo troviamo scritto , a ai dai i'.split(' '));
const RANGE = new Set(['-', 'al', 'a', 'fino', 'ad']);
function bookAt(w, i) {
  for (const n of NAMES) {
    let k = i, ok = true;
    for (let j = 0; j < n.w.length; j++) {
      const t = w[k];
      if (j === 0 && /^[123]$/.test(n.w[0])) { const v = isN(t) ? t : ORD[t]; if (v !== +n.w[0]) { ok = false; break; } k++; while (k < i + 6 && /^(lettera|libro|epistola|di|dei|delle|ai|a|agli|paolo|il|la|apostolo|dell)$/.test(w[k])) k++; continue; }
      if (t !== n.w[j]) { ok = false; break; } k++;
    }
    if (ok) return { b: n.b, p: n.p, end: k };
  }
  return null;
}
/* riferimenti nel testo, in ordine: { b, c, v1, v2, at }; senza libro si appoggiano al contesto */
function refs(text, ctx) {
  const w = tokens(text), out = []; let cur = ctx ? { b: ctx.b, c: ctx.c } : null;
  const skip = (i, n) => { let k = i; while (k < w.length && k - i < n && GLUE.has(w[k])) k++; return k; };
  const verse = k => {          // da qui: [versetto] N [fino al M]
    k = skip(k, 3); let said = false; if (VER.test(w[k])) { said = true; k = skip(k + 1, 3); }
    if (!isN(w[k])) return null; const v1 = w[k]; let v2 = null, e = k + 1, r = e; while (r < w.length && r - e < 3 && (RANGE.has(w[r]) || VER.test(w[r]))) r++;
    if (r > e && isN(w[r]) && w[r] > v1) { v2 = w[r]; e = r + 1; } return { v1: v1, v2: v2, e: e, said: said };
  };
  for (let i = 0; i < w.length; i++) {
    const bk = bookAt(w, i);
    if (bk) {
      let k = skip(bk.end, 4), cap = false; if (CAP.test(w[k])) { cap = true; k = skip(k + 1, 2); if (w[k] === 'lo') k++; }
      let c = isN(w[k]) ? w[k] : ROM[w[k]] || (isN(w[k + 1]) || cap ? null : null); if (c == null && isN(w[bk.end])) c = w[bk.end];
      if (c >= 1 && c <= 150) {
        const near = w[k + 1] === ',' || w[k + 1] === undefined || isN(w[k + 1]), v = verse(k + 1);
        if (v && (v.said || near || v.e - k <= 3)) { out.push({ b: bk.b, c: c, v1: v.v1, v2: v.v2, at: i }); cur = { b: bk.b, c: c }; i = v.e - 1; continue; }
        if (!bk.p || cap) { out.push({ b: bk.b, c: c, v1: null, v2: null, at: i }); cur = { b: bk.b, c: c }; i = k; }
      }
      continue;
    }
    if (cur && CAP.test(w[i])) { const k = skip(i + 1, 2); if (isN(w[k]) && w[k] <= 150) { const v = verse(k + 1); cur = { b: cur.b, c: w[k] }; out.push({ b: cur.b, c: cur.c, v1: v && v.said ? v.v1 : null, v2: v && v.said ? v.v2 : null, at: i, ctx: true }); i = k; } continue; }
    if (cur && VER.test(w[i])) { const v = verse(i); if (v) { out.push({ b: cur.b, c: cur.c, v1: v.v1, v2: v.v2, at: i, ctx: true }); i = v.e - 1; } }
  }
  return out;
}

/* ---------- citazioni ---------- */
const STOP = new Set(('il lo la i gli le l un uno una di a da in con su per tra fra e ed o od ma che non mi ti si ci vi ne io tu egli ella lui lei noi voi loro esso essi mio mia tuo tua suo sua miei tuoi suoi sue mie tue nostro nostra vostro vostra ' +
  'del dello della dei degli delle al allo alla ai agli alle nel nello nella nei negli nelle sul sullo sulla dal dallo dalla dai dagli dalle col coi questo questa quello quella questi quelli quel quale quali chi cui se come quando poiche perche anche cosi piu gia poi ' +
  'sono sei siamo siete era erano fu sara stato ho hai ha abbiamo avete hanno aveva d c s quell dell all nell sull dall quest tutto tutti tutte tutta ecco ogni qui la allora essere fare fatto dice disse detto dico dire cosa').split(' '));
const stem = w => (w.length > 6 ? w.slice(0, 6) : w.length > 4 ? w.slice(0, w.length - 1) : w);
const words = t => (norm(t).replace(/[^a-z ]+/g, ' ').match(/[a-z]+/g) || []).filter(w => w.length > 1 && !STOP.has(w)).map(stem);

class Bibbia {
  /* libri: 66 elenchi di capitoli, ognuno un elenco di versetti (stringhe) */
  constructor(libri) {
    this.v = []; this.ix = new Map(); this.at = new Map(); this.libri = libri;
    libri.forEach((L, b) => (L || []).forEach((C, c) => (C || []).forEach((t, n) => { if (!t) return; const id = this.v.length, w = words(t); this.v.push({ b: b, c: c + 1, n: n + 1, w: w }); this.at.set(b + '.' + (c + 1) + '.' + (n + 1), id); new Set(w).forEach(x => { let l = this.ix.get(x); if (!l) this.ix.set(x, l = []); l.push(id); }); })));
    const N = this.v.length || 1; this.idf = new Map(); this.ix.forEach((l, k) => this.idf.set(k, Math.log(N / l.length)));
  }
  len(b, c) { const C = (this.libri[b] || [])[c - 1]; return C ? C.length : 0; }
  has(r) { const n = this.len(r.b, r.c); return n > 0 && (r.v1 == null || (r.v1 >= 1 && r.v1 <= n)); }
  /* allinea in ordine le parole dette con quelle del versetto: somma delle rarità, quante, quanto fitte, e quanto è recente l'ultima */
  align(q, w) {
    const m = q.length, n = w.length, S = [], F = []; let best = null;
    for (let i = 0; i <= m; i++) { S.push(new Float64Array(n + 1)); F.push(new Array(n + 1).fill(null)); }
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
      let s = 0, f = null;
      if (q[i - 1] === w[j - 1]) { const p = F[i - 1][j - 1], b0 = S[i - 1][j - 1], g = (this.idf.get(q[i - 1]) || 0); s = b0 + g; f = p && b0 > 0 ? { i0: p.i0, n: p.n + 1 } : { i0: i, n: 1 }; }
      const u = S[i - 1][j] - 1.6, l = S[i][j - 1] - 0.9;            // parola detta in più, parola del versetto saltata
      if (u > s) { s = u; f = F[i - 1][j]; } if (l > s) { s = l; f = F[i][j - 1]; }
      if (s <= 0) { s = 0; f = null; } S[i][j] = s; F[i][j] = f;
      if (f && q[i - 1] === w[j - 1] && (!best || s > best.s)) best = { s: s, n: f.n, i0: f.i0, i1: i, j1: j };
    }
    return best;
  }
  /* il versetto citato nelle ultime parole */
  quote(text, ctx) {
    const q = words(text).slice(-26); if (q.length < 4) return null;
    const acc = new Map(); new Set(q).forEach(x => { const l = this.ix.get(x); if (!l || l.length > 2500) return; const g = this.idf.get(x); l.forEach(id => acc.set(id, (acc.get(id) || 0) + g)); });
    const cand = Array.from(acc).sort((a, b) => b[1] - a[1]).slice(0, 60).map(x => x[0]);
    if (ctx) { const n = this.len(ctx.b, ctx.c); for (let k = 1; k <= n; k++) { const id = this.at.get(ctx.b + '.' + ctx.c + '.' + k); if (id !== undefined && cand.indexOf(id) < 0 && acc.has(id)) cand.push(id); } }
    const r = []; cand.forEach(id => { const v = this.v[id], a = this.align(q, v.w); if (!a) return; const inc = !!ctx && v.b === ctx.b && v.c === ctx.c; r.push({ b: v.b, c: v.c, v: v.n, s: a.s, n: a.n, back: q.length - a.i1, inc: inc, cov: a.n / Math.max(1, v.w.length), k: a.s * (inc ? 1.6 : 1) }); });
    r.sort((a, b) => b.k - a.k); const t = r[0]; if (!t) return null;
    const riv = r.find(x => !(x.b === t.b && x.c === t.c)); t.riv = riv ? riv.k : 0; return t;
  }
}
module.exports = { LIBRI: LIBRI, Bibbia: Bibbia, refs: refs, tokens: tokens, words: words, norm: norm };

/* ---------- la predica, passo dopo passo ----------
   step(testo degli ultimi 30 s, secondi) tiene la proposta corrente: { b, c, v1, v2, at, v, via, since }.
   v1-v2 è il passo annunciato, v il versetto che si sta leggendo adesso. Soglie provate su quattro sermoni (novembre-dicembre 2026). */
const CTX_T = 300, FINE = 120, NO_T = 240, K_MIN = 22, N_MIN = 4, BACK_MAX = 14;
class Predica {
  constructor(bib) { this.bib = bib; this.ctx = null; this.cur = null; this.seen = new Map(); this.no = new Map(); this.last = 0; }
  isNo(b, c, v, t) { const k = this.no.get(b + '.' + c + '.' + v); return k !== undefined && t - k < NO_T; }
  step(text, t) {
    const ctx = this.ctx && t - this.ctx.t < CTX_T ? this.ctx : null, now = new Map(), cur0 = this.cur ? JSON.stringify([this.cur.b, this.cur.c, this.cur.v1, this.cur.v2, this.cur.v]) : '';
    refs(text, ctx).filter(r => this.bib.has(r)).forEach(r => {
      if (r.v1 == null && this.cur && this.cur.b === r.b && this.cur.v1 != null && r.c !== this.cur.c && t - this.last < 30) return;
      const k = [r.b, r.c, r.v1, r.v2].join('.'), nuovo = !this.seen.has(k); now.set(k, t); if (!nuovo) return;
      // mentre la finestra scorre il riferimento si completa («Giovanni 14», poi «Giovanni 14:11»)
      if (!r.ctx || !this.ctx || this.ctx.b !== r.b || this.ctx.c !== r.c) this.ctx = { b: r.b, c: r.c, t: t }; else this.ctx.t = t;
      if (this.isNo(r.b, r.c, r.v1 || 0, t)) return;
      const same = this.cur && this.cur.b === r.b && this.cur.c === r.c; if (r.v1 == null && (same || (this.cur && this.cur.b === r.b && this.cur.v1 != null && t - this.last < 30))) return;   // «Matteo 1, versetto 18» sentito a metà non è Matteo 18
      this.cur = { b: r.b, c: r.c, v1: r.v1, v2: r.v2, v: r.v1, via: 'rif', since: same ? this.cur.since : t }; this.last = t;
    });
    this.seen = now;
    const q = this.bib.quote(text, this.ctx && t - this.ctx.t < CTX_T ? this.ctx : null);
    if (q && q.k >= K_MIN && q.n >= N_MIN && q.back < BACK_MAX && q.k > q.riv * 1.25 && !this.isNo(q.b, q.c, q.v, t)) {
      const c = this.cur, same = c && c.b === q.b && c.c === q.c;
      if (same) { c.v = q.v; if (c.v1 == null) c.v1 = q.v; else if (q.v < c.v1 || q.v > Math.max(c.v1, c.v2 || 0) + 3) { c.v1 = q.v; c.v2 = null; } }
      else this.cur = { b: q.b, c: q.c, v1: q.v, v2: null, v: q.v, via: 'cit', since: t };
      this.ctx = { b: q.b, c: q.c, t: t }; this.last = t;
    }
    if (this.cur && t - this.last > FINE) this.cur = null;
    return cur0 !== (this.cur ? JSON.stringify([this.cur.b, this.cur.c, this.cur.v1, this.cur.v2, this.cur.v]) : '');
  }
  reject(t) { const c = this.cur; if (c) { this.no.set(c.b + '.' + c.c + '.' + (c.v1 || 0), t); if (c.v) this.no.set(c.b + '.' + c.c + '.' + c.v, t); } this.cur = null; }
  clear() { this.cur = null; this.ctx = null; this.seen.clear(); }
}
module.exports.Predica = Predica;
