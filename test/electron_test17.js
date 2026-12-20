/* 0.14.7: canto con tutto il testo in una sola sezione ([Strofa 1]) e «Due colonne»: deve andare davvero su due colonne. */
const fs = require('fs');
module.exports = function (t) {
  const R = {}, wc = t.regia.webContents, js = c => wc.executeJavaScript(c, true), wait = ms => new Promise(r => setTimeout(r, ms));
  const done = () => { console.log('RISULTATO ' + JSON.stringify(R)); t.app.exit(0); };
  setTimeout(() => { R.timeout = true; done(); }, 60000);
  wc.once('did-finish-load', async () => {
    try {
      t.regia.setContentSize(1600, 900); await wait(2500);
      R.categorie = await js("[...document.querySelector('#lib-cat').options].map(o=>o.value+'='+o.text)");
      await js("(()=>{const c=document.querySelector('#lib-cat'); const o=[...c.options].find(o=>/^Tutt/.test(o.text)); if(o){c.value=o.value; c.dispatchEvent(new Event('change'));}})()"); await wait(500);
      await js("(()=>{const q=document.querySelector('#lib-q'); q.value=" + JSON.stringify(process.env.T_SONG || 'Júbilo') + "; q.dispatchEvent(new Event('input'));})()"); await wait(800);
      const want = JSON.stringify((process.env.T_SONG || 'Júbilo').slice(0, 6));
      R.aperto = await js("(()=>{const b=[...document.querySelectorAll('.row .row-main')].filter(b=>b.textContent.includes(" + want + ")).pop(); if(!b) return null; b.click(); return b.textContent.slice(0,40);})()"); await wait(1500);
      R.titolo = await js("(document.querySelector('.item-h h1')||{}).textContent");
      // tutte le anteprime del testo intero: in quante colonne finiscono i paragrafi
      R.colonne = await js("[...document.querySelectorAll('.st-lines.cols')].map(l=>{ const xs=new Set([...l.querySelectorAll('.st-blk')].flatMap(p=>[...p.getClientRects()].map(r=>Math.round(r.left)))); return {paragrafi:l.querySelectorAll('.st-blk').length, colonne:xs.size, libero:l.classList.contains('cols-free')}; })");
      fs.writeFileSync(process.env.T_SHOT, (await wc.capturePage()).toPNG());
    } catch (e) { R.errore = String(e && e.stack || e); }
    done();
  });
};
