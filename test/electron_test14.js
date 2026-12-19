/* 0.13: fotogrammi del video nella scheda, tempo che manca, pulsante dell'anteprima sul monitor. */
const fs = require('fs');
module.exports = function (t) {
  const R = {}, wc = t.regia.webContents, js = c => wc.executeJavaScript(c, true), wait = ms => new Promise(r => setTimeout(r, ms));
  const done = () => { console.log('RISULTATO ' + JSON.stringify(R)); t.app.exit(0); };
  setTimeout(() => { R.timeout = true; done(); }, 120000);
  wc.once('did-finish-load', async () => {
    try {
      await wait(1500);
      const dbg = wc.debugger; dbg.attach('1.3');
      const setFiles = async (sel, files) => { const doc = await dbg.sendCommand('DOM.getDocument'); const q = await dbg.sendCommand('DOM.querySelector', { nodeId: doc.root.nodeId, selector: sel }); await dbg.sendCommand('DOM.setFileInputFiles', { nodeId: q.nodeId, files: files }); };
      const { screen } = require('electron'); t.openOutput(screen.getPrimaryDisplay().id); await wait(2000);
      await setFiles('#pl-media', [process.env.T_VIDEO]); await wait(1000);
      for (let i = 0; i < 20; i++) { await wait(500); if (await js("document.querySelectorAll('.mb-strip button').length")) break; }
      R.fotogrammi = await js("[...document.querySelectorAll('.mb-strip button span')].map(x=>x.textContent)");
      const b1 = await js("document.querySelector('.mb-big img').src.slice(-40)"); await wait(1500); const b2 = await js("document.querySelector('.mb-big img').src.slice(-40)");
      R.scorre = b1 !== b2;
      const card = await js("(()=>{const r=document.querySelector('.media').getBoundingClientRect(); return [r.x,r.y,r.width,r.height]})()");
      fs.writeFileSync(process.env.T_SHOT.replace('.png', '-scheda.png'), (await wc.capturePage({ x: Math.round(card[0]), y: Math.round(card[1]), width: Math.round(card[2]), height: Math.round(Math.min(card[3], 600)) })).toPNG());
      await js("document.querySelector('.media .btn--cue').click()"); await wait(3500);
      R.barra = await js("({nascosta:document.querySelector('.mon-bar').hidden, pulsante:document.querySelector('#mon-anteprima').textContent, tempo:document.querySelector('.mon-time').textContent, video:!!document.querySelector('.mon video')})");
      R.tempoScheda = await js("document.querySelector('.media .au-time').textContent");
      const mon = await js("(()=>{const r=document.querySelector('.monbox').getBoundingClientRect(); return [r.x,r.y,r.width,r.height]})()");
      const shot = async n => fs.writeFileSync(process.env.T_SHOT.replace('.png', '-' + n + '.png'), (await wc.capturePage({ x: Math.round(mon[0]), y: Math.round(mon[1]), width: Math.round(mon[2]), height: Math.round(mon[3]) })).toPNG());
      await shot('ferma');
      await js("document.querySelector('#mon-anteprima').click()"); await wait(1500);
      R.dopoClic = await js("({pulsante:document.querySelector('#mon-anteprima').textContent, video:!!document.querySelector('.mon video'), inPausa:(document.querySelector('.mon video')||{}).paused, tempo:document.querySelector('.mon-time').textContent})");
      await shot('movimento');
      await js("document.querySelector('#mon-anteprima').click()"); await wait(1000);
      R.secondoClic = await js("({pulsante:document.querySelector('#mon-anteprima').textContent, video:!!document.querySelector('.mon video')})");
      R.impostazione = await js("(document.querySelector('#tab-aspetto').click(), new Promise(r=>setTimeout(()=>r(document.querySelector('#mon-lite').checked),500)))");
      // audio: tempo sul monitor
      await js("document.querySelector('.media button:nth-child(3)')&&[...document.querySelectorAll('.media .bar .btn')].find(b=>b.textContent==='Ferma').click()"); await wait(1800);
      await js("document.querySelector('#tab-audio').click()"); await wait(600);
      await js("document.querySelector('.tracks .row .row-main').click()"); await wait(1500);
      R.audio = await js("({nascosta:document.querySelector('.mon-bar').hidden, pulsanteNascosto:document.querySelector('#mon-anteprima').hidden, tempo:document.querySelector('.mon-time').textContent, barraAudio:document.querySelector('.aubar .au-time').textContent})");
    } catch (e) { R.errore = String(e && e.stack || e); }
    done();
  });
};
