/* 0.17: gruppo delle categorie e playlist di audio e video. */
const fs = require('fs'), path = require('path');
module.exports = function (t) {
  const R = {}, wc = t.regia.webContents, js = c => { R.ultimo = c.slice(0, 90); return wc.executeJavaScript(c, true); }, wait = ms => new Promise(r => setTimeout(r, ms)), done = () => { console.log('RISULTATO ' + JSON.stringify(R)); t.app.exit(0); };
  const rd = k => { try { return JSON.parse(fs.readFileSync(path.join(process.env.PROIETTA_HOME, 'dati/archivio', k + '.json'), 'utf8')); } catch (e) { return null; } };
  setTimeout(() => { R.timeout = true; done(); }, 80000);
  const gruppi = () => js("Object.fromEntries([...document.querySelectorAll('.lib-cat optgroup')].map(g=>[g.label,[...g.children].map(o=>o.value)]))");
  const cat = v => js("(()=>{const s=document.querySelector('.lib-cat select');s.value='" + v + "';s.dispatchEvent(new Event('change'));})()"), salva = () => js("document.querySelector('dialog[open] [type=submit]').click()");
  const righe = q => js("[...document.querySelectorAll('" + q + " .row .t')].map(x=>x.firstChild.textContent)");
  wc.once('did-finish-load', async () => {
    try {
      const N = process.env.PROIETTA_HOME + '/dati/prova'; await wait(4000);
      R.prima = await gruppi();
      await cat('+'); await wait(300); await js("document.querySelector('#cat-name').value='Prova media';document.querySelector('#cat-grp').value='media'"); await salva(); await wait(400); R.creata = await gruppi(); R.pulsanti = await js("document.querySelector('.sec--lib .sec-h').innerText.replace(/\\n+/g,' | ')");
      await js("document.querySelector('.lib-cat .ic').click()"); await wait(300); R.letto = await js("document.querySelector('#cat-grp').value"); await js("document.querySelector('#cat-name').value='Prova spostata';document.querySelector('#cat-grp').value='pres'"); await salva(); await wait(400); R.spostata = await gruppi(); R.disco = rd('catg');
      // file di prova nella playlist
      await js("document.querySelector('#tab-playlist').click()"); await wait(300); R.vuota = await js("document.querySelector('.panel').innerText.slice(0,90)");
      await js("document.querySelector('#pls-new').click()"); await wait(300); await js("(()=>{const i=document.querySelector('#pls-name');i.value='Prima del culto';i.dispatchEvent(new Event('input'));})()");
      await js("(()=>{const w=n=>{const b=new Uint8Array(44+16000);b.set([82,73,70,70,164,62,0,0,87,65,86,69,102,109,116,32,16,0,0,0,1,0,1,0,64,31,0,0,128,62,0,0,2,0,16,0,100,97,116,97,128,62,0,0]);return new File([b],n,{type:'audio/wav'});};const d=new DataTransfer();['Brano uno.wav','Brano due.wav','Brano tre.wav'].forEach(n=>d.items.add(w(n)));const i=document.querySelector('#pls-file');i.files=d.files;i.dispatchEvent(new Event('change'));})()"); await wait(2500);
      R.file = await righe('#pls-items');
      await js("(()=>{const i=document.querySelector('#pls-q');i.focus();i.value='brano due';i.dispatchEvent(new Event('input'));})()"); await wait(200); R.cerca = await righe('#pls-res'); R.fuoco = await js("document.activeElement.id");
      await js("document.querySelector('#pls-res .ic').click()"); await wait(300);
      await js("document.querySelectorAll('#pls-items .row')[2].querySelectorAll('.ic')[0].click()"); await wait(300); R.ordine = await righe('#pls-items');
      t.regia.setContentSize(1600, 960); await js("(()=>{const i=document.querySelector('#pls-q');i.value='';i.dispatchEvent(new Event('input'));document.querySelector('.panel').scrollTop=0;})()"); await wait(900);
      fs.writeFileSync(process.env.T_SHOT, (await wc.capturePage()).toPNG());
      const n0 = (rd('pl').items || []).length; await js("document.querySelector('#pls-add').click()"); await wait(900); R.scaletta = rd('pl').items.slice(n0).map(x => x.type + ':' + (x.title || x.name)); R.avviso = await js("(document.body.innerText.match(/[0-9]+ element[io] aggiunt[^\\n]*/)||[''])[0]");
      // tolgo un file dalla libreria: la playlist lo segnala e lo salta
      const pl = rd('plists'); R.salvata = pl.map(x => [x.name, x.items.map(i => i.t)]);
      await cat('Audio'); await wait(400); await js("(()=>{const r=[...document.querySelectorAll('.sec--lib .list .row')].find(x=>/Brano uno/.test(x.innerText)).querySelector('.ic--del');r.click();r.click();})()"); await wait(800); R.mancante = await righe('#pls-items');
      wc.reload(); await wait(4500); await js("document.querySelector('#tab-playlist').click()"); await wait(400); R.dopoRiavvio = [await js("document.querySelector('#pls-name').value"), await righe('#pls-items')];
      await js("document.querySelector('#pls-del').click();document.querySelector('#pls-del').click()"); await wait(700); R.eliminata = rd('plists');
    } catch (e) { R.errore = String(e && e.stack || e); }
    done();
  });
};
