'use strict';
/* Cerca i versetti fuori dal processo principale: preparare l'indice di 31.000 versetti prende un paio di secondi. */
const { parentPort, workerData } = require('worker_threads'), fs = require('fs'), V = require('./versetti-match.js');
const ID = workerData.ids, load = f => { const d = JSON.parse(fs.readFileSync(f, 'utf8')); if (Array.isArray(d.libri)) return d.libri.map(x => x[1]); return ID.map(k => (d.libri || d)[k] || []); };
let P = null;
parentPort.on('message', m => {
  let r = {};
  try {
    if (m.t === 'bibbia') { const t0 = Date.now(); P = new V.Predica(new V.Bibbia(load(m.file))); r = { n: P.bib.v.length, ms: Date.now() - t0 }; }
    else if (m.t === 'testo' && P) { const t0 = Date.now(), ch = P.step(m.text, m.at); r = { ch: ch, cur: P.cur, ms: Date.now() - t0 }; }
    else if (m.t === 'no' && P) P.reject(m.at);
    else if (m.t === 'via' && P) P.clear();
  } catch (e) { r = { err: String(e && e.message || e) }; }
  parentPort.postMessage(Object.assign({ id: m.id }, r));
});
