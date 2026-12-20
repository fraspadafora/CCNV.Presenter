/* 0.14.4: la scheda Sfondi con 165 sfondi non deve tornare in cima mentre si lavora (slide, clic su uno sfondo, finestra ridimensionata). */
const fs = require('fs');
module.exports = function (t) {
  const R = { scroll: [] }, wc = t.regia.webContents, js = c => wc.executeJavaScript(c, true), wait = ms => new Promise(r => setTimeout(r, ms));
  const done = () => { console.log('RISULTATO ' + JSON.stringify(R)); t.app.exit(0); };
  setTimeout(() => { R.timeout = true; done(); }, 150000);
  let prepared = false;
  const pos = async lab => { const v = await js("(()=>{const p=document.querySelector('.panel'); return [Math.round(p.scrollTop), p.scrollHeight-p.clientHeight];})()"); R.scroll.push(lab + ':' + v[0] + '/' + v[1]); return v; };
  wc.on('did-finish-load', async () => {
    try {
      if (!prepared) {
        prepared = true; await wait(1000);
        const ids = [];
        for (const f of fs.readdirSync('/tmp/bgimg').sort()) {
          const r = await fetch('http://127.0.0.1:' + process.env.PROIETTA_PORT + '/api/media/register?kinds=image', { method: 'POST', headers: { 'x-proietta': '1' }, body: JSON.stringify({ path: '/tmp/bgimg/' + f }) });
          const v = await r.json(); ids.push(v.id);
        }
        await fetch('http://127.0.0.1:' + process.env.PROIETTA_PORT + '/api/kv/bgs', { method: 'PUT', headers: { 'x-proietta': '1' }, body: JSON.stringify(ids) });
        wc.reload(); return;
      }
      t.regia.setContentSize(1600, 900); await wait(2500);
      await js("document.querySelector('#tab-sfondi').click()"); await wait(3000);
      R.tessere = await js("document.querySelectorAll('.panel .tile[data-bg]').length");
      await js("(()=>{const p=document.querySelector('.panel'); p.scrollTop=p.scrollHeight;})()"); await wait(800);
      await pos('in fondo');
      // come durante un culto: slide che cambiano
      for (let i = 0; i < 4; i++) { await js("[...document.querySelectorAll('.transport .btn')].find(b=>/Avanti/.test(b.textContent)).click()"); await wait(1200); await pos('slide ' + (i + 1)); }
      // clic su uno sfondo in basso
      await js("(()=>{const t=[...document.querySelectorAll('.panel .tile[data-bg]')]; t[t.length-3].click();})()"); await wait(1200); await pos('clic su uno sfondo');
      // finestra che cambia un po' di larghezza (fa cambiare il numero di colonne)
      for (const w of [1590, 1570, 1550, 1530, 1510, 1490]) { t.regia.setContentSize(w, 900); await wait(700); await pos('finestra ' + w); }
      await wait(3000); await pos('dopo 3 s');
    } catch (e) { R.errore = String(e && e.stack || e); }
    done();
  });
};
