'use strict';
/* Riconoscimento del canto dal testo trascritto: confronto con i testi della libreria.
   Stesse regole provate sui culti del 15/11, 22/11, 29/11 e 6/12 (claude/suggeritore-canti-prove.md):
   bigrammi e trigrammi pesati con l'idf, poi somiglianza della riga migliore (come rapidfuzz partial_ratio). */

function norm(t) {
  return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const STOP = new Set(('il lo la i gli le un uno una di a da in con su per tra fra e o ma che non mi ti si ci vi ne io tu lui lei noi voi loro ' +
  'mio mia tuo tua suo sua del della dei delle al alla ai alle nel nella sul sulla e è ed oh eh ah se come quando piu ' +
  'y el los las de en que mi tu su con por para es').split(' '));

function ngrams(text) {
  const w = text ? text.split(' ') : [], out = new Set();
  for (const n of [2, 3]) {
    for (let i = 0; i + n <= w.length; i++) {
      const g = w.slice(i, i + n);
      if (g.every(x => STOP.has(x))) continue;
      out.add(g.join(' '));
    }
  }
  return out;
}

/* somiglianza 0-100 come rapidfuzz.fuzz.ratio: 1 - distanza (solo inserimenti e cancellazioni) / lunghezza totale */
function lcs(a, b) {
  const m = a.length, n = b.length; if (!m || !n) return 0;
  let prev = new Uint16Array(n + 1), cur = new Uint16Array(n + 1);
  for (let i = 1; i <= m; i++) {
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) cur[j] = ca === b.charCodeAt(j - 1) ? prev[j - 1] + 1 : (prev[j] > cur[j - 1] ? prev[j] : cur[j - 1]);
    const t = prev; prev = cur; cur = t; cur.fill(0);
  }
  return prev[n];
}
function ratio(a, b) { const L = a.length + b.length; return L ? 100 * 2 * lcs(a, b) / L : 100; }
/* il pezzo più simile della stringa lunga alla stringa corta (come rapidfuzz.fuzz.partial_ratio) */
function partialRatio(a, b) {
  let s = a, l = b; if (s.length > l.length) { s = b; l = a; }
  const m = s.length, n = l.length; if (!m) return 0;
  let best = 0;
  for (let k = 1; k < m && best < 100; k++) { best = Math.max(best, ratio(s, l.slice(0, k)), ratio(s, l.slice(n - k))); }
  for (let i = 0; i + m <= n && best < 100; i++) best = Math.max(best, ratio(s, l.slice(i, i + m)));
  return best;
}

class Library {
  /* songs: array di canti come in dati/archivio/lib.json */
  constructor(list) {
    this.songs = [];
    for (const s of Array.isArray(list) ? list : []) {
      if (s.cat && s.cat !== 'Canti') continue;
      if (String(s.author || '').startsWith('Canto di esempio')) continue;
      const lines = [];
      for (const sec of Array.isArray(s.sections) ? s.sections : []) {
        for (const sl of Array.isArray(sec.slides) ? sec.slides : []) {
          for (const ln of String(sl).split('\n')) { const n = norm(ln); if (n.split(' ').length >= 2) lines.push([sec.label || '', n]); }
        }
      }
      if (lines.length) this.songs.push({ id: s.id, title: s.title, lines: lines, text: lines.map(x => x[1]).join(' ') });
    }
    this.df = new Map(); this.grams = [];
    for (const s of this.songs) { const g = ngrams(s.text); this.grams.push(g); g.forEach(k => this.df.set(k, (this.df.get(k) || 0) + 1)); }
    const N = this.songs.length;
    this.idf = new Map(); this.df.forEach((v, k) => this.idf.set(k, Math.log((N + 1) / (v + 0.5))));
  }
  score(text, top) {
    const nq = norm(text), q = ngrams(nq);
    if (!q.size) return [];
    const res = [];
    this.songs.forEach((s, i) => {
      let w = 0, n = 0;
      q.forEach(g => { if (this.grams[i].has(g)) { w += this.idf.get(g); n++; } });
      if (n) res.push({ w: w, i: i, n: n });
    });
    res.sort((a, b) => b.w - a.w || b.i - a.i);
    return res.slice(0, top || 5).map(r => {
      const s = this.songs[r.i];
      let best = null, sim = -1;
      for (const l of s.lines) { const v = partialRatio(l[1], nq); if (v > sim) { sim = v; best = l; } }
      return { id: s.id, title: s.title, w: Math.round(r.w * 100) / 100, n: r.n, sec: best[0], line: best[1], sim: Math.round(sim) };
    });
  }
}

/* Il suggeritore: ogni 5 s riceve il testo degli ultimi ~30 s e decide se proporre un canto.
   Regole provate sui culti di novembre e dicembre: proposta forte (w≥30, n≥7, 2,5 volte il secondo) oppure prove che si sommano
   (3 finestre distanti almeno 10 s in un minuto, sim≥90 su una riga di almeno 15 caratteri, n≥3, somma≥50);
   per i canti della scaletta basta una riga lunga riconosciuta bene (sim≥85, n≥3, 2 volte il secondo).
   Il canto resta finché una riga combacia bene (sim≥85); si chiude dopo 4 minuti senza conferme o 2 minuti di pausa. */
class Suggester {
  constructor(lib, opts) {
    this.lib = lib; this.cur = null; this.lastEv = -1e9; this.hist = []; this.reject = new Map(); this.bonus = new Set();
    this.p = Object.assign({ w: 30, n: 7, ratio: 2.5, accSim: 90, accN: 3, accHits: 3, accSum: 50, accRatio: 1.8, keep: 85, timeout: 240, pause: 120, accGap: 10, accLen: 15, bonus: 1.3, scN: 3, scSim: 85, scW: 12, scRatio: 2, scLen: 18 }, opts || {});
  }
  setLibrary(lib) { this.lib = lib; }
  setScaletta(ids) { this.bonus = new Set(ids || []); }
  rejectSong(id, t) { this.reject.set(id, t + 240); if (this.cur && this.cur.id === id) this.cur = null; }
  clear() { this.cur = null; this.hist = []; }
  step(text, t) {
    const ev = [];
    let r = this.lib ? this.lib.score(text, 3) : [];
    r = r.filter(x => !(this.reject.get(x.id) > t));
    const P = this.p;
    r.forEach(x => { if (this.bonus.has(x.id)) x.w = Math.round(x.w * P.bonus * 100) / 100; });
    r.sort((a, b) => b.w - a.w);
    if (r.length && this.cur && r.some(x => x.id === this.cur.id && x.sim >= P.keep)) this.lastEv = t;
    if (r.length) {
      const a = r[0], b = r.length > 1 ? r[1].w : 0;
      let strong = a.w >= P.w && a.n >= P.n && a.w >= P.ratio * Math.max(b, 1);
      /* canto della scaletta: basta una riga lunga riconosciuta bene (le righe brevi, come «nel nome di Gesù», si dicono anche parlando) */
      if (!strong && P.scN && this.bonus.has(a.id) && a.n >= P.scN && a.sim >= P.scSim && a.w >= P.scW && a.w >= P.scRatio * Math.max(b, 1) &&
        a.line.replace(/\s*x\d+\s*$/, '').length >= P.scLen) strong = true;
      /* le finestre si sovrappongono: per sommare prove servono finestre distanti almeno accGap secondi */
      if (a.sim >= P.accSim && a.n >= P.accN && a.line.length >= P.accLen && !this.hist.some(h => h[1] === a.id && t - h[0] < P.accGap)) this.hist.push([t, a.id, a.w, b]);
      while (this.hist.length && this.hist[0][0] <= t - 60) this.hist.shift();
      const same = this.hist.filter(h => h[1] === a.id && h[2] >= P.accRatio * Math.max(h[3], 1));
      if (!strong && same.length >= P.accHits && same.reduce((s, h) => s + h[2], 0) >= P.accSum) strong = true;
      if (strong) {
        this.lastEv = t;
        if (!this.cur || this.cur.id !== a.id) { this.cur = { id: a.id, title: a.title, sec: a.sec, since: t }; ev.push({ k: 'propone', song: this.cur, w: a.w }); }
        else if (this.cur.sec !== a.sec) { this.cur.sec = a.sec; ev.push({ k: 'sezione', song: this.cur }); }
      }
    }
    if (this.cur && t - this.lastEv > P.timeout) { ev.push({ k: 'fine', song: this.cur }); this.cur = null; }
    return ev;
  }
  /* in pausa (predica, silenzio): non si ascolta, ma il canto finito non deve restare proposto per tutta la predica */
  idle(t) {
    const ev = [];
    if (this.cur && t - this.lastEv > this.p.pause) { ev.push({ k: 'fine', song: this.cur }); this.cur = null; }
    return ev;
  }
}

module.exports = { norm, ngrams, partialRatio, Library, Suggester };
