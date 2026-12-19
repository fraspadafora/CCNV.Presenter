/* 0.12: modalità di riproduzione, tono di prova eliminabile, valori in dB delle barre, anteprima ferma nella regia. */
const fs = require('fs');
module.exports = function (t) {
  const R = {}, wc = t.regia.webContents, js = c => wc.executeJavaScript(c, true), wait = ms => new Promise(r => setTimeout(r, ms));
  const done = () => { console.log('RISULTATO ' + JSON.stringify(R)); t.app.exit(0); };
  setTimeout(() => { R.timeout = true; done(); }, 150000);
  wc.once('did-finish-load', async () => {
    try {
      await wait(1500);
      const dbg = wc.debugger; dbg.attach('1.3');
      const setFiles = async (sel, files) => { const doc = await dbg.sendCommand('DOM.getDocument'); const q = await dbg.sendCommand('DOM.querySelector', { nodeId: doc.root.nodeId, selector: sel }); await dbg.sendCommand('DOM.setFileInputFiles', { nodeId: q.nodeId, files: files }); };
      const names = () => js("[...document.querySelectorAll('.tracks .row .t')].map(x=>x.textContent)");
      const now = () => js("document.querySelector('.au-now').textContent");
      const setMode = m => js("(()=>{const s=document.querySelector('#au-mode'); s.value='" + m + "'; s.dispatchEvent(new Event('change'));})()");
      await js("document.querySelector('#tab-audio').click()"); await wait(800);
      R.modi = await js("[...document.querySelectorAll('#au-mode option')].map(o=>o.value+'='+o.textContent)");
      R.modoIniziale = await js("document.querySelector('#au-mode').value");
      R.listaIniziale = await names();
      // tolgo il tono di prova
      await js("[...document.querySelectorAll('.tracks .row')].find(r=>r.textContent.includes('Tono')).querySelector('.row-acts .ic:last-child').click()"); await wait(600);
      R.senzaTono = await names(); R.pulsanteRimetti = await js("!!document.querySelector('#au-tone')");
      await setFiles('#au-file', ['/tmp/brano1.mp3', '/tmp/brano2.mp3', '/tmp/brano3.mp3']); await wait(2500);
      R.conBrani = await names();
      // tutta la lista una volta
      await setMode('tutti');
      await js("document.querySelector('.tracks .row .row-main').click()"); await wait(800);
      const seq = [await now()];
      for (let i = 0; i < 4; i++) { await wait(2000); seq.push(await now()); }
      R.tutti = seq;
      R.db = await js("[...document.querySelectorAll('.meter .db')].map(x=>x.textContent)");
      // ripeti tutta la lista: dopo l'ultimo ricomincia
      await setMode('ripeti');
      await js("[...document.querySelectorAll('.tracks .row .row-main')][2].click()"); await wait(1000);
      const r2 = [await now()]; await wait(2200); r2.push(await now()); R.ripeti = r2;
      // ripeti il brano
      await setMode('ripeti1'); await wait(200);
      R.ripeti1 = { loop: await js("(()=>{ for(const a of document.querySelectorAll('audio')) return a.loop; return null; })()") };
      await js("[...document.querySelectorAll('.tracks .row .row-main')][1].click()"); await wait(4500);
      R.ripeti1.dopo4s = await now();
      R.db = await js("[...document.querySelectorAll('.meter .db')].map(x=>x.textContent+(x.classList.contains('hot')?' (giallo)':'')+(x.classList.contains('clip')?' (rosso)':''))");
      fs.writeFileSync(process.env.T_SHOT.replace('.png','-meter.png'), (await wc.capturePage()).toPNG());
      // casuale
      await setMode('casuale');
      await js("[...document.querySelectorAll('.tracks .row .row-main')][0].click()"); await wait(800);
      const c = [await now()]; for (let i = 0; i < 4; i++) { await wait(2100); c.push(await now()); } R.casuale = c;
      // un brano e basta
      await setMode('uno');
      await js("[...document.querySelectorAll('.tracks .row .row-main')][0].click()"); await wait(3200);
      R.uno = await now();
      // rimetto il tono
      await js("document.querySelector('#au-tone').click()"); await wait(500);
      R.rimesso = await names();
      R.ui = JSON.parse(await (await fetch(t.base + '/api/kv/ui')).text());
      // anteprima ferma: video con il proiettore aperto
      const { screen } = require('electron'); t.openOutput(screen.getPrimaryDisplay().id); await wait(2500);
      await setFiles('#pl-media', [process.env.T_VIDEO]); await wait(1500);
      await js("document.querySelector('.media .btn--cue').click()"); await wait(3000);
      R.monitorFermo = await js("({video:!!document.querySelector('.mon video'), fermo:!!document.querySelector('.mon .mon-lite'), tag:(document.querySelector('.mon-lite-tag')||{}).textContent})");
      R.tempo = await js("(document.querySelector('.media .au-time')||document.querySelector('.media')||{}).textContent");
      const out = t.getOut(); R.proiettore = out ? await out.webContents.executeJavaScript("(()=>{const v=document.querySelector('video'); return v?{paused:v.paused,t:+v.currentTime.toFixed(1)}:null})()", true) : null;
      fs.writeFileSync(process.env.T_SHOT, (await wc.capturePage()).toPNG());
      await js("document.querySelector('#tab-aspetto').click()"); await wait(600);
      await js("document.querySelector('#mon-lite').click()"); await wait(1500);
      R.monitorMovimento = await js("({video:!!document.querySelector('.mon video'), fermo:!!document.querySelector('.mon .mon-lite')})");
    } catch (e) { R.errore = String(e && e.stack || e); }
    done();
  });
};
