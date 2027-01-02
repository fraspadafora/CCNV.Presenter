/* 0.20: togliere i versetti di un passo: uno, tutti, tenerne uno, conferma in onda, annulla. */
const fs = require('fs');
module.exports = function (t) {
  const R = [], wc = t.regia.webContents, js = c => wc.executeJavaScript(c, true), wait = ms => new Promise(r => setTimeout(r, ms)), done = () => { console.log('RISULTATO ' + JSON.stringify(R)); t.app.exit(0); };
  setTimeout(() => { R.push('TIMEOUT'); done(); }, 60000);
  const ST = "JSON.stringify({tit:(document.querySelector('.item-h h1')||{}).textContent,n:document.querySelectorAll('.grid .thumb').length,x:document.querySelectorAll('.grid .thumb-x').length,prov:(document.querySelector('.row.prov .t')||{}).innerText||'',uno:(document.querySelector('#bib-uno')||{}).textContent||'',chiede:!!document.querySelector('.askdel'),mon:(document.querySelector('.mon .st-box:not(.leaving) .st-ref')||document.querySelector('.mon .st-box:not(.leaving)')||{}).innerText||'',cur:(document.querySelector('.thumb.is-cur:not(.off) .l')||{}).textContent||'',toast:document.querySelector('.toast.show')?document.querySelector('.toast').innerText:'',righe:document.querySelectorAll('.row:not(.prov) .row-main').length})";
  const see = async k => { await wait(900); const s = JSON.parse(await js(ST)); s.mon = s.mon.slice(-16); R.push([k, s]); }, cl = q => js("(()=>{const b=document.querySelector(" + JSON.stringify(q) + ");if(!b)return 'MANCA';b.click();return 'ok';})()"), shot = async n => fs.writeFileSync('/tmp/v27_' + n + '.png', (await wc.capturePage()).toPNG());
  const verse = v => wc.send('sg:state', { on: true, status: 'predica', msg: '', vers: true, verse: Object.assign({ b: 42, c: 3, v1: 16, v2: null, v: 16, via: 'rif', name: 'Giovanni', id: '42.3.16' }, v) });
  const step = async (k, q) => { const r = await cl(q); if (r !== 'ok') R.push(k + ' MANCA ' + q); await see(k); };
  wc.once('did-finish-load', async () => {
    try {
      await wait(3000); verse({}); await wait(2500); verse({}); await wait(300);
      await step('apri', '#vs-open'); await shot(1);
      await step('togli 18', '.thumb-w:nth-child(3) .thumb-x'); await step('annulla', '#undo');
      await step('in onda 17', '.thumb-w:nth-child(2) .thumb'); await step('togli 16 (prima di quella in onda)', '.thumb-w:nth-child(1) .thumb-x'); await step('annulla', '#undo');
      await step('togli tutti → chiede', '#bib-tutti'); await shot(2); await step('lascia', '#del-no'); await step('× in scaletta → chiede', '#prov-x'); await step('togli', '#del-si'); await shot(3); await step('annulla', '#undo');
      await step('in onda 16', '.thumb-w:nth-child(1) .thumb'); await step('tieni solo', '#bib-uno'); await js("document.querySelector('.row:not(.prov) .row-main').click()"); await see('apro un canto'); await step('torno al passo', '.row.prov .row-main');
      await js("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))"); await wait(300); await step('togli (testo già tolto)', '#bib-tutti');
      verse({ v1: 16, v2: 17 }); await wait(400); await step('in scaletta', '#vs-add'); await js("[...document.querySelectorAll('.row:not(.prov) .row-main')].find(b=>/3:16-17/.test(b.textContent)).click()"); await see('apro quello in scaletta'); await step('togli 17', '.thumb-w:nth-child(1) .thumb-x');
    } catch (e) { R.push(String(e && e.stack || e)); }
    done();
  });
};
