'use strict';
/* La parte di calcolo della «strofa in risalto»: audio → spettro, testo → pezzi (token) di whisper, e l'inseguitore,
   che tiene per ogni parola del canto la probabilità che sia quella cantata adesso. Senza dipendenze, così si prova da solo. */

/* ---------- spettro mel come lo vuole whisper: 80 bande, 25 ms ogni 10 ms ---------- */
const NF = 400, HOP = 160, MEL = 80, BINS = NF / 2 + 1;
const FB = (() => {
  const mls = 15, ls = Math.log(6.4) / 27, h2m = f => (f < 1000 ? f * 3 / 200 : mls + Math.log(f / 1000) / ls), m2h = m => (m < mls ? m * 200 / 3 : 1000 * Math.exp(ls * (m - mls)));
  const top = h2m(8000), p = Array.from({ length: MEL + 2 }, (_, i) => m2h(top * i / (MEL + 1))), out = [];
  for (let m = 0; m < MEL; m++) {
    const w = []; let from = -1;
    for (let k = 0; k < BINS; k++) {
      const f = k * 16000 / NF, v = Math.max(0, Math.min((f - p[m]) / (p[m + 1] - p[m]), (p[m + 2] - f) / (p[m + 2] - p[m + 1]))) * 2 / (p[m + 2] - p[m]);
      if (v > 0) { if (from < 0) from = k; w.push(v); }
    }
    out.push({ from: Math.max(0, from), w: Float64Array.from(w) });
  }
  return out;
})();
const HANN = Float64Array.from({ length: NF }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / NF));
/* trasformata su 400 punti = 16 × 25: fattori 5·5·2·2·2·2 */
function fft(re, im, n) {
  if (n === 1) return [re, im];
  const p = n % 5 === 0 ? 5 : 2, m = n / p, R = [], I = [];
  for (let s = 0; s < p; s++) {
    const a = new Float64Array(m), b = new Float64Array(m);
    for (let i = 0; i < m; i++) { a[i] = re[i * p + s]; b[i] = im[i * p + s]; }
    const q = fft(a, b, m); R.push(q[0]); I.push(q[1]);
  }
  const oR = new Float64Array(n), oI = new Float64Array(n), T = tw(n);
  for (let k = 0; k < n; k++) {
    let x = 0, y = 0;
    for (let s = 0; s < p; s++) { const j = (k * s) % n, c = T[0][j], d = T[1][j], a = R[s][k % m], b = I[s][k % m]; x += a * c - b * d; y += a * d + b * c; }
    oR[k] = x; oI[k] = y;
  }
  return [oR, oI];
}
const TW = {};
function tw(n) { if (!TW[n]) { const c = new Float64Array(n), s = new Float64Array(n); for (let i = 0; i < n; i++) { c[i] = Math.cos(2 * Math.PI * i / n); s[i] = -Math.sin(2 * Math.PI * i / n); } TW[n] = [c, s]; } return TW[n]; }
/* x: campioni a 16 kHz (da -1 a 1); dopo l'audio si aggiunge silenzio fino a «tot» secondi */
function mel(x, tot) {
  const N = Math.max(x.length, Math.round(tot * 16000)), T = Math.floor(N / HOP), out = new Float32Array(MEL * T), at = i => { if (i < 0) i = -i; if (i >= N) i = 2 * N - 2 - i; return i < x.length ? x[i] : 0; };
  let top = -1e9; const zi = new Float64Array(NF), zero = new Float64Array(NF);
  for (let t = 0; t < T; t += 2) {
    // due finestre reali in una sola trasformata
    const re = new Float64Array(NF), im = t + 1 < T ? zi : zero, a = t * HOP - NF / 2;
    for (let i = 0; i < NF; i++) { re[i] = at(a + i) * HANN[i]; if (t + 1 < T) zi[i] = at(a + HOP + i) * HANN[i]; }
    const [R, I] = fft(re, im, NF), pw = [new Float64Array(BINS), new Float64Array(BINS)];
    for (let k = 0; k < BINS; k++) {
      const j = (NF - k) % NF, ar = (R[k] + R[j]) / 2, ai = (I[k] - I[j]) / 2, br = (I[k] + I[j]) / 2, bi = (R[j] - R[k]) / 2;
      pw[0][k] = ar * ar + ai * ai; pw[1][k] = br * br + bi * bi;
    }
    for (let q = 0; q < 2 && t + q < T; q++) for (let m = 0; m < MEL; m++) {
      const f = FB[m]; let s = 0; for (let k = 0; k < f.w.length; k++) s += f.w[k] * pw[q][f.from + k];
      const v = Math.log10(Math.max(s, 1e-10)); out[m * T + t + q] = v; if (v > top) top = v;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i], top - 8) + 4) / 4;
  return { data: out, frames: T };
}

/* ---------- pezzi di parola (byte-pair encoding) dal file dei token di whisper ---------- */
const PAT = /'s|'t|'re|'ve|'m|'ll|'d| ?\p{L}+| ?\p{N}+| ?[^\s\p{L}\p{N}]+|\s+(?!\S)|\s+/gu;
function tokenizer(txt) {
  const rank = new Map();
  txt.split('\n').forEach(l => { const p = l.trim().split(' '); if (p.length === 2 && p[0] !== '=') rank.set(Buffer.from(p[0], 'base64').toString('latin1'), +p[1]); });
  return s => {
    const out = [];
    for (const w of s.match(PAT) || []) {
      let p = Array.from(Buffer.from(w, 'utf8').toString('latin1'));
      while (p.length > 1) {
        let b = -1, r = Infinity;
        for (let i = 0; i < p.length - 1; i++) { const q = rank.get(p[i] + p[i + 1]); if (q !== undefined && q < r) { r = q; b = i; } }
        if (b < 0) break;
        p = p.slice(0, b).concat(p[b] + p[b + 1], p.slice(b + 2));
      }
      p.forEach(x => { const q = rank.get(x); if (q !== undefined) out.push(q); });
    }
    return out;
  };
}

/* ---------- il testo del canto: blocchi (strofe) → righe → parole → pezzi ---------- */
const EOT = 50257, PRE = [50258, 50274, 50359, 50363];   // inizio, italiano, trascrivi, senza tempi
function canto(blocks, enc) {
  const tok = [], word = [], wLine = [], wBlk = [], first = [];
  blocks.forEach((b, bi) => String(b).split('\n').forEach(l => {
    const ws = l.replace(/\[[^\]]*\]/g, ' ').replace(/[’‘`]/g, "'").replace(/\(?\s*\b(?:x\s*\d+|\d+\s*x|bis|rit\.?)\s*\)?\s*$/i, '').split(/\s+/).map(w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}']+$/gu, '').toLowerCase()).filter(w => /[\p{L}\p{N}]/u.test(w));
    if (!ws.length) return;
    const li = first.length; first.push(wLine.length);
    ws.forEach(w => { const wi = wLine.length; wLine.push(li); wBlk.push(bi); enc(' ' + w).forEach(t => { tok.push(t); word.push(wi); }); });
  }));
  const starts = []; tok.forEach((t, i) => { if (!i || word[i] !== word[i - 1]) starts.push(i); });
  return { tok: tok, word: word, starts: starts, wLine: wLine, wBlk: wBlk, first: first, nWords: wLine.length, nBlocks: blocks.length, key: blocks.join('\n\n') };
}

/* ---------- quanto ogni punto del testo spiega gli ultimi secondi di audio ----------
   Non si trascrive e poi si confronta: si chiede al modello quanto è probabile ogni pezzo del testo del canto.
   dec(tokens, cerca) → logaritmi delle probabilità dei pezzi cercati, [B][n][K] in un Float32Array. */
async function punteggi(c, dec, o) {
  const T = c.tok, N = T.length, by = new Map(), k1 = o.k1 || 24, top = o.top || 12, nt = o.ntok || 22;
  c.starts.forEach(s => { if (!by.has(T[s])) by.set(T[s], []); by.get(T[s]).push(s); });
  const cs = Array.from(by.keys()), K0 = cs.length, q0 = []; for (let i = 0; i < 4; i++) q0.push(...cs);
  const a0 = await dec([PRE], q0, 1, 4, K0), l0 = cs.map((_, i) => a0[3 * K0 + i]);
  const best = cs.map((_, i) => i).sort((x, y) => l0[y] - l0[x]).slice(0, k1), mx = Math.max(...best.map(i => by.get(cs[i]).length)), q1 = [];
  best.forEach(i => { const l = by.get(cs[i]); for (let r = 0; r < 5; r++) for (let j = 0; j < mx; j++) q1.push(r === 4 && j < l.length && l[j] + 1 < N ? T[l[j] + 1] : EOT); });
  const a1 = await dec(best.map(i => PRE.concat(cs[i])), q1, best.length, 5, mx), cand = [];
  best.forEach((i, r) => by.get(cs[i]).forEach((s, j) => cand.push([l0[i] + a1[(r * 5 + 4) * mx + j], s])));
  cand.sort((x, y) => y[0] - x[0]);
  const ss = cand.slice(0, top).map(x => x[1]), n = nt + 4, seq = ss.map(s => { const q = PRE.concat(T.slice(s, s + nt)); while (q.length < n) q.push(EOT); return q; }), q2 = [];
  seq.forEach(q => { for (let i = 0; i < n; i++) q2.push(i + 1 < n ? q[i + 1] : EOT, EOT); });
  const a2 = await dec(seq, q2, ss.length, n, 2), out = [];
  ss.forEach((s, r) => {
    let cum = 0; const m = Math.min(nt, N - s);
    for (let j = 1; j <= m; j++) {
      cum += a2[(r * n + 3 + j - 1) * 2]; const e = s + j - 1;
      if (e === N - 1 || c.word[e + 1] !== c.word[e]) out.push([c.word[e], j, cum + a2[(r * n + 3 + j) * 2 + 1]]);
    }
  });
  return out;   // [parola finale, quanti pezzi, logaritmo della probabilità]
}

module.exports = { mel: mel, tokenizer: tokenizer, canto: canto, punteggi: punteggi, EOT: EOT, PRE: PRE };
