/* 0.15: NDI a riposo senza ricevitori, sfondi video fermi quando non si vedono, durate salvate. Serve la libreria NDI finta con NDI_FAKE_CONN=file col numero di ricevitori. */
const fs = require('fs');
module.exports = function (t) {
  const { webContents, screen } = require('electron');
  const R = {}, wc = t.regia.webContents, js = (c, w) => (w || wc).executeJavaScript(c, true), wait = ms => new Promise(r => setTimeout(r, ms));
  const done = () => { console.log('RISULTATO ' + JSON.stringify(R)); t.app.exit(0); };
  setTimeout(() => { R.timeout = true; done(); }, 110000);
  const conn = n => fs.writeFileSync(process.env.NDI_FAKE_CONN, String(n));
  const vids = w => js("[...document.querySelectorAll('.stage video')].map(v=>v.parentElement.className+':'+(v.paused?'fermo':'gira')+':'+v.currentTime.toFixed(1))", w);
  const page = re => webContents.getAllWebContents().find(w => re.test(w.getURL()));
  wc.once('did-finish-load', async () => {
    try {
      await wait(3000); t.openOutput(screen.getPrimaryDisplay().id); await wait(3000);
      const ndi = () => page(/ndi=schermo/), out = () => page(/main=1/);
      const sel = async i => { await js("(()=>{const c=document.querySelector('#lib-cat');c.value='Video';c.dispatchEvent(new Event('change'));document.querySelectorAll('.row[data-key] .row-main')[" + i + "].click();})()"); await wait(700); };
      const song = () => js("document.querySelectorAll('.row[data-id] .row-main')[0].click();document.querySelector('.thumb').click()");
      R.durata = await js("(document.querySelector('.row[data-key] .sub')||{}).textContent");
      await js("[...document.querySelectorAll('.tile[data-bg]')].find(b=>b.dataset.bg==='b00000').click()"); await song(); await wait(2500);
      R.sfondo = { proiettore: await vids(out()), ndi: await vids(ndi()), regia: await vids(wc), regiaFerma: await js("!!document.querySelector('.mon .st-bg span')") };
      await sel(1); await js("document.querySelector('.media .btn--cue').click()"); await wait(2500);
      R.video = { proiettore: await vids(out()), ndi: await vids(ndi()) };
      conn(0); await wait(12500);
      R.riposo = { ndi: await vids(ndi()), fps: ndi().getFrameRate(), proiettore: await vids(out()) };
      conn(1); await wait(1500);
      R.sveglia = { ndi: await vids(ndi()), fps: ndi().getFrameRate(), proiettore: await vids(out()) };
      await song(); await wait(1500);
      R.tornato = { proiettore: await vids(out()), ndi: await vids(ndi()) };
      await js("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Nero').click()"); await wait(1200);
      R.nero = await vids(out());
      await js("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Nero').click()"); await wait(700);
      R.viaNero = await vids(out());
      R.carico = t.loadTick();
    } catch (e) { R.errore = String(e && e.stack || e); }
    done();
  });
};
