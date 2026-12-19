/* 0.13.1: la scheda di un video deve stare tutta nell'area centrale a varie misure della finestra. */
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
      await setFiles('#pl-media', [process.env.T_VIDEO]); await wait(1500);
      // apro il video dalla libreria (scheda con nome, categoria e «Togli dalla libreria», come nello screenshot)
      await js("(()=>{const s=document.querySelector('#lib-cat'); const o=[...s.options].find(o=>/^Video/.test(o.textContent)); s.value=o.value; s.dispatchEvent(new Event('change'));})()"); await wait(500);
      await js("document.querySelector('.sec--lib .row .row-main').click()"); await wait(2500);
      const sizes = [[1920, 1020], [1600, 900], [1366, 728], [1280, 680], [1024, 700]];
      R.misure = [];
      for (const [w, h] of sizes) {
        t.regia.setContentSize(w, h); await wait(1200);
        const r = await js(`(()=>{
          const g=document.querySelector('.grid'), gr=g.getBoundingClientRect();
          const els=[...document.querySelectorAll('.media-side > *, .media-vis')];
          const fuori=els.filter(e=>{ const r=e.getBoundingClientRect(); return r.bottom>gr.bottom+1||r.right>gr.right+1; }).map(e=>e.className||e.tagName);
          const side=document.querySelector('.media-side');
          const prev=document.querySelector('.mb-big .media-prev')||document.querySelector('.media-prev');
          const pr=prev.getBoundingClientRect();
          return {centro:Math.round(gr.width)+'×'+Math.round(gr.height), scorreScheda:g.scrollHeight>g.clientHeight+1, scorreComandi:side.scrollHeight>side.clientHeight+1, fuori:fuori, anteprima:Math.round(pr.width)+'×'+Math.round(pr.height), colonne:getComputedStyle(document.querySelector('.media')).gridTemplateColumns.split(' ').length};
        })()`);
        R.misure.push(Object.assign({ finestra: w + '×' + h }, r));
        fs.writeFileSync(process.env.T_SHOT.replace('.png', '-' + w + '.png'), (await wc.capturePage()).toPNG());
      }
    } catch (e) { R.errore = String(e && e.stack || e); }
    done();
  });
};
