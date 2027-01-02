'use strict';
/* L'inseguitore: per ogni parola del testo la probabilità che sia quella cantata adesso, più uno stato «altro»
   (parlato, strumentale, un altro canto). Il tempo passa a mezzi secondi: si avanza lungo il testo a velocità diverse,
   a fine strofa si passa alla dopo, si ripete la stessa o se ne prende un'altra. Ogni ascolto rinforza i punti del testo che spiegano l'audio.
   Accende la strofa quando è sicuro, la tiene finché resta plausibile, la spegne se torna il dubbio. */
const DT = 0.5, RATE = [0.7, 1.1, 1.6, 2.2, 3.0], R = RATE.length;
/* taratura sul culto del 20 dicembre 2026 (cinque canti, sempre provata sul canto lasciato fuori): accesa 6 volte su 10, giusta 93 su 100 */
const DEF = { salto: 0.2, rip: 0.5, alt: 0.2, ov: 0.01, pin: 0.005, pout: 0.08, b: 4, al: 0.4, base: 0.002, c0: -2, rms: 0.0015, on: 0.8, off: 0.6, hold: 1, lead: 0 };

class Follower {
  constructor(c, o) {
    this.c = c; this.o = Object.assign({}, DEF, o); const N = this.N = c.nWords;
    // per ogni parola: fine di riga (1) o di strofa (2), dove comincia la sua riga, la sua strofa e la strofa dopo
    const W = c.wLine, K = c.wBlk, F = c.first, has = Array.from(new Set(K)), bs = {}; has.forEach(b => { bs[b] = K.indexOf(b); });
    this.isS = new Uint8Array(N); F.forEach(w => { this.isS[w] = 1; }); this.nS = F.length;
    this.end = Uint8Array.from({ length: N }, (_, j) => (j === N - 1 || K[j + 1] !== K[j] ? 2 : W[j + 1] !== W[j] ? 1 : 0));
    this.lst = Int32Array.from({ length: N }, (_, j) => F[W[j]]); this.bst = Int32Array.from({ length: N }, (_, j) => bs[K[j]]);
    this.bnx = Int32Array.from({ length: N }, (_, j) => { const i = has.indexOf(K[j]) + 1; return i < has.length ? bs[has[i]] : this.o.fermo ? j : bs[has[0]]; });      // «fermo»: a fine lettura non si ricomincia da capo
    this.A = new Float64Array(R * N).fill(0.5 / (R * N)); this.X = 0.5; this.t = null; this.mv = 1; this.F = null; this.cur = null; this.last = 0;
  }
  step(A, X, mv) {
    const N = this.N, o = this.o, B = new Float64Array(R * N), y = new Float64Array(N), z = new Float64Array(N), en = this.end; let tot = 0; for (let i = 0; i < A.length; i++) tot += A[i];
    for (let i = 0; i < R; i++) {
      const q = Math.min(RATE[i] * DT * mv, 1.5), mm = Math.min(q, 1) * 0.92, a = i * N; let free = 0; y.fill(0);
      for (let j = 0; j < N; j++) {
        const m = A[a + j] * mm;
        if (!en[j]) y[j + 1] += m;
        else if (en[j] === 1) { y[j + 1] += m * (1 - o.salto); y[this.lst[j]] += m * o.salto / 2; free += m * o.salto / 2; }
        else { y[this.bnx[j]] += m * (1 - o.rip - o.alt); y[this.bst[j]] += m * o.rip; free += m * o.alt; }
      }
      for (let j = 0; j < N; j++) if (this.isS[j]) y[j] += free / this.nS;
      if (q > 1) { z.fill(0); for (let j = 0; j < N; j++) z[en[j] ? j : j + 1] += y[j]; for (let j = 0; j < N; j++) y[j] = y[j] * (2 - q) + z[j] * (q - 1); }
      for (let j = 0; j < N; j++) B[a + j] = (A[a + j] * (1 - mm) + y[j]) * (1 - o.ov - o.pin);
    }
    const ent = (o.ov * tot + o.pout * X) / (this.nS * R);
    for (let j = 0; j < N; j++) { let s = 0; for (let i = 0; i < R; i++) { if (this.isS[j]) B[i * N + j] += ent; s += B[i * N + j]; } for (let i = 0; i < R; i++) B[i * N + j] = 0.96 * B[i * N + j] + 0.04 * s / R; }
    let X2 = X * (1 - o.pout) + o.pin * tot, s = X2; for (let i = 0; i < B.length; i++) s += B[i];
    for (let i = 0; i < B.length; i++) B[i] /= s; return [B, X2 / s];
  }
  /* porta lo stato fino all'istante t (millisecondi) */
  to(t) { if (this.t === null) this.t = t; let n = 0; while (t - this.t >= DT * 1000 && n++ < 240) { [this.A, this.X] = this.step(this.A, this.X, this.mv); this.t += DT * 1000; } if (n >= 240) this.t = t; this.F = null; }
  sound(rms, t) { if (t > (this.t || 0)) this.to(t); this.mv = rms < this.o.rms ? 0 : 1; }      // senza voce non si avanza nel testo
  pause(t) { this.to(t); this.mv = 0; const k = 0.7; for (let i = 0; i < this.A.length; i++) this.A[i] *= k; this.X = 1 - (1 - this.X) * k; this.F = null; }
  /* hs: [parola finale, pezzi, logaritmo della probabilità] dell'audio che finisce all'istante t */
  heard(hs, t) {
    const N = this.N, o = this.o, v = new Float64Array(N).fill(-60); this.to(t);
    let mx = o.c0; hs.forEach(h => { const s = h[2] + o.b * h[1]; if (s > v[h[0]]) v[h[0]] = s; if (s > mx) mx = s; });
    for (let j = 0; j < N; j++) { const l = Math.exp((v[j] - mx) * o.al) + o.base; for (let i = 0; i < R; i++) this.A[i * N + j] *= l; }
    this.X *= Math.exp((o.c0 - mx) * o.al) + o.base;
    let s = this.X; for (let i = 0; i < this.A.length; i++) s += this.A[i]; for (let i = 0; i < this.A.length; i++) this.A[i] /= s; this.X /= s; this.F = null;
  }
  /* la strofa da mostrare all'istante t: lo stato portato avanti, più un anticipo per la dissolvenza */
  now(t) {
    if (this.t === null) return { blk: null, p: 0 };
    const n = Math.min(24, Math.max(0, Math.round((t - this.t) / 1000 / DT + this.o.lead / DT)));
    if (!this.F || this.F.n > n) this.F = { n: 0, A: this.A, X: this.X };
    while (this.F.n < n) { const q = this.step(this.F.A, this.F.X, this.mv); this.F = { n: this.F.n + 1, A: q[0], X: q[1] }; }
    const pb = new Float64Array(this.c.nBlocks), N = this.N; for (let j = 0; j < N; j++) for (let i = 0; i < R; i++) pb[this.c.wBlk[j]] += this.F.A[i * N + j];
    let b = 0; for (let i = 1; i < pb.length; i++) if (pb[i] > pb[b]) b = i;
    if (pb[b] >= this.o.on) { this.cur = b; this.last = t; }
    else if (this.cur !== null && pb[this.cur] >= this.o.off) this.last = t;
    else if (this.cur !== null && t - this.last >= this.o.hold * 1000) this.cur = null;
    return { blk: this.cur, p: this.cur === null ? pb[b] : pb[this.cur], altro: this.F.X };
  }
}
module.exports = { Follower: Follower, DEF: DEF };
