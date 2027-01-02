'use strict';
/* Processo di calcolo della strofa in risalto: riceve l'audio delle voci e il testo del canto in onda, e dice quale strofa si canta.
   Sta da solo, a priorità bassa: se si blocca o rallenta, proiezione e audio non se ne accorgono. */
const fs = require('fs'), path = require('path'), os = require('os');
const S = require('./strofe.js'), { Follower } = require('./strofa-segui.js');
const port = process.parentPort, post = m => port.postMessage(m);
try { os.setPriority(process.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch (e) {}

const TAIL = 2, L = 6, D = 512;
let ort = null, enc = null, dec = null, tk = null, song = null, fol = null, want = null, busy = false, cur, lastP = 0, gruppo = 6;

async function start() {
  const t0 = Date.now(), dir = process.env.PROIETTA_STROFA_MODELLO;
  ort = require(path.join(process.env.PROIETTA_ORT, 'onnxruntime-node'));
  const so = { intraOpNumThreads: 2, interOpNumThreads: 1, executionMode: 'sequential', graphOptimizationLevel: 'all', enableCpuMemArena: false, logSeverityLevel: 3, extra: { session: { intra_op: { allow_spinning: '0' } } } };
  tk = S.tokenizer(fs.readFileSync(path.join(dir, 'strofa-pezzi.txt'), 'utf8'));
  enc = await ort.InferenceSession.create(path.join(dir, 'strofa-ascolto.onnx'), so);
  dec = await ort.InferenceSession.create(path.join(dir, 'strofa-testo.onnx'), so);
  post({ t: 'pronto', ms: Date.now() - t0 });
  if (want !== null) { setSong(want); want = null; }
}
function setSong(s) {
  song = s || null; fol = null; cur = undefined;
  if (!song) return;
  const c = S.canto(song.blocks, tk);
  if (c.nWords < 4) { song = null; return; }
  // un testo letto: si va avanti in ordine, quasi senza salti, e fra una frase e l'altra resta acceso (prove su nove letture, culti di novembre e dicembre)
  fol = new Follower(c, song.letto ? { salto: 0.05, rip: 0.03, alt: 0.05, on: 0.5, off: 0.3, hold: 2.5, fermo: true, lead: 0.5 } : null);
}
async function hear(m) {
  const t0 = Date.now(), f = fol, pcm = m.pcm, x = new Float32Array(pcm.length);
  for (let i = 0; i < x.length; i++) x[i] = pcm[i] / 32768;
  // l'audio arriva già alzato a un livello comodo: per sapere se c'è voce si torna al volume vero
  const gain = m.peak > 0.003 ? Math.min(0.9 / m.peak, 10) : 1, rms = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)) / gain; };
  f.sound(rms(Math.max(0, x.length - 16000), x.length), m.at);
  if (rms(0, x.length) >= f.o.rms) {
    const me = S.mel(x, x.length / 16000 + TAIL), r = await enc.run({ mel: new ort.Tensor('float32', me.data, [1, 80, me.frames]) });
    const ck = r.n_layer_cross_k, cv = r.n_layer_cross_v;
    const uno = async (tokens, cerca, B, n, K) => {
      const z = new Float32Array(L * B * n * D), big = a => { const q = new BigInt64Array(a.length); for (let i = 0; i < a.length; i++) q[i] = BigInt(a[i]); return q; };
      const o = await dec.run({ tokens: new ort.Tensor('int64', big([].concat(...tokens)), [B, n]), cerca: new ort.Tensor('int64', big(cerca), [B, n, K]),
        in_n_layer_self_k_cache: new ort.Tensor('float32', z, [L, B, n, D]), in_n_layer_self_v_cache: new ort.Tensor('float32', z, [L, B, n, D]), n_layer_cross_k: ck, n_layer_cross_v: cv, offset: new ort.Tensor('int64', new BigInt64Array(1), [1]) });
      return o.lp.data;
    };
    // a piccoli gruppi: tutto insieme chiede blocchi di memoria molto grandi, che sul PC della chiesa a volte vengono rifiutati (2 gennaio)
    const run = async (tokens, cerca, B, n, K) => {
      const out = new Float32Array(B * n * K);
      for (let i = 0; i < B;) {
        const m = Math.min(gruppo, B - i);
        try { out.set(await uno(tokens.slice(i, i + m), cerca.slice(i * n * K, (i + m) * n * K), m, n, K), i * n * K); i += m; }
        catch (e) { if (gruppo <= 1 || !/alloc|memor/i.test(String(e && e.message))) throw e; gruppo = Math.max(1, gruppo >> 1); post({ t: 'nota', msg: 'memoria scarsa (libera ' + Math.round(os.freemem() / 1048576) + ' MB): calcolo a gruppi di ' + gruppo }); }
      }
      return out;
    };
    const p = await S.punteggi(f.c, run, { ntok: song && song.letto ? 26 : 22 });
    if (fol === f) f.heard(p, m.at);
  }
  post({ t: 'fatto', ms: Date.now() - t0 });
}
setInterval(() => {
  if (!fol || !song) return;
  const r = fol.now(Date.now());
  if (r.blk !== cur) { cur = r.blk; post({ t: 'strofa', key: song.key, blk: r.blk, p: r.p }); }
}, 250);

port.on('message', e => {
  const m = e.data; if (!m) return;
  if (m.t === 'canto') { if (dec) setSong(m.song); else want = m.song; }
  else if (m.t === 'pausa') { if (fol) fol.pause(Date.now()); }
  else if (m.t === 'audio') {
    if (!fol || busy) { post({ t: 'fatto', ms: 0 }); return; }
    busy = true; hear(m).catch(err => post({ t: 'errore', msg: String(err && err.stack || err) })).finally(() => { busy = false; });
  }
});
start().catch(e => post({ t: 'errore', fatal: true, msg: String(e && e.message || e) }));
