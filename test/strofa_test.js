/* Prova del processo di calcolo della strofa in risalto, fuori da Electron: la voce di prova (inglese) deve accendere la strofa
   che contiene le sue parole, e non accendere niente se il testo è un altro. Gira anche nell'automazione dei pacchetti, su Windows.
   PROIETTA_ORT, PROIETTA_STROFA_MODELLO, PROVA_WAV (16 kHz, mono) */
const fs = require('fs'), path = require('path'), { EventEmitter } = require('events');
const wav = fs.readFileSync(process.env.PROVA_WAV), all = new Int16Array(wav.buffer.slice(wav.byteOffset + 44, wav.byteOffset + wav.length - (wav.length % 2)));
const port = process.parentPort = new EventEmitter(); let on = () => {}; port.postMessage = m => on(m);
const send = d => port.emit('message', { data: d }), wait = ms => new Promise(r => setTimeout(r, ms));
const GIUSTO = ['Lascia la porta aperta\nquando arriva la sera\ne siediti con noi', 'After early nightfall\nthe yellow lamps would light up\nhere and there the squalid quarter', 'Questa strada è lunga\nma non cammino solo\nfino al mattino'];
async function canto(blocks) {
  const visti = []; let ms = [], fatto = null;
  on = m => { if (m.t === 'strofa') visti.push(m.blk); if (m.t === 'fatto') { ms.push(m.ms); if (fatto) fatto(); } if (m.t === 'errore') { console.error(m.msg); process.exit(1); } };
  send({ t: 'canto', song: { key: 'k', title: 'prova', blocks: blocks } });
  const t0 = Date.now();
  for (let s = 2; s <= 6; s += 1) {
    await wait(Math.max(0, t0 + s * 1000 - Date.now()));
    const x = all.slice(0, s * 16000); let pk = 0; x.forEach(v => { pk = Math.max(pk, Math.abs(v) / 32768); }); const g = Math.min(0.9 / pk, 10);
    const f = new Promise(r => { fatto = r; }); send({ t: 'audio', pcm: x.map(v => Math.max(-32768, Math.min(32767, v * g))), peak: pk, at: Date.now() }); await f;
  }
  await wait(600); return { visti: visti, ms: ms };
}
on = async m => {
  if (m.t === 'errore') { console.error('ERRORE', m.msg); process.exit(1); }
  if (m.t !== 'pronto') return;
  console.log('pronto in', m.ms, 'ms');
  const a = await canto(GIUSTO), b = await canto([GIUSTO[0], GIUSTO[2], 'Guarda il cielo stamattina\nche si apre sopra i tetti']);
  console.log('testo giusto: strofe accese', JSON.stringify(a.visti), 'ms', a.ms.join(' ')); console.log('testo sbagliato: strofe accese', JSON.stringify(b.visti), 'ms', b.ms.join(' '));
  const ok = a.visti.includes(1) && !a.visti.some(x => x === 0 || x === 2) && !b.visti.some(x => x !== null);
  console.log(ok ? 'BENE' : 'NON VA'); process.exit(ok ? 0 : 1);
};
setTimeout(() => { console.error('tempo scaduto'); process.exit(1); }, 120000);
require('../programma/strofa-host.js');
