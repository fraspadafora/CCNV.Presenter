/* Confronta il suggeritore in JavaScript con le prove fatte in Python: node test/sugg_sim.js lib.json trascrizione.json */
const fs = require('fs'), M = require('../programma/canti-match.js');
const L = new M.Library(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
const d = JSON.parse(fs.readFileSync(process.argv[3], 'utf8').replace(/[\u0000-\u001f]/g, ' '));
const S = d.transcription.map(s => [s.offsets.from / 1000, s.offsets.to / 1000, s.text.trim()]);
const sg = new M.Suggester(L), end = S[S.length - 1][1], mm = t => Math.floor(t / 3600) + ':' + String(Math.floor(t % 3600 / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0');
let ms = 0, n = 0;
for (let t = 30; t <= end; t += 10) {
  const txt = S.filter(x => x[1] > t - 30 && x[1] <= t).map(x => x[2]).join(' ');
  const t0 = Date.now(); const ev = sg.step(txt, t); ms += Date.now() - t0; n++;
  ev.forEach(e => { if (e.k !== 'sezione') console.log(mm(t), e.k === 'propone' ? 'PROPONE' : 'nessun canto da 4 min', e.k === 'propone' ? e.song.title + ' [' + e.song.sec + '] w=' + Math.round(e.w) : ''); });
}
console.error('media ms per finestra', (ms / n).toFixed(1));
