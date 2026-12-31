/* 0.16.2: l'audio di YouTube segue l'uscita scelta. YouTube è finto (stesso indirizzo, pagina di prova): conta uscita, muto, microfono.
   Avviare Electron con --use-fake-device-for-media-stream. */
const { session, ipcMain } = require('electron');
const PAGINA = `<!doctype html><video id=v loop></video><script>
const v=document.getElementById('v'); v.muted=/mute=1/.test(location.search); window.eventi=[['inizio',v.muted,v.sinkId]];
const di=()=>parent.postMessage(JSON.stringify({info:{currentTime:1,duration:60,playerState:1}}),'*');
addEventListener('message',e=>{let d;try{d=JSON.parse(e.data)}catch(_){return} if(d.event==='listening')di(); if(d.func==='unMute'||d.func==='mute'){v.muted=d.func==='mute';eventi.push([d.func,v.muted,v.sinkId?'scelta':'predefinita']);}});
</script>`;
module.exports = function (t) {
  const R = {}, wc = t.regia.webContents, js = c => wc.executeJavaScript(c, true), wait = ms => new Promise(r => setTimeout(r, ms)), done = () => { console.log('RISULTATO ' + JSON.stringify(R)); t.app.exit(0); };
  setTimeout(() => { R.timeout = true; done(); }, 70000);
  session.defaultSession.protocol.handle('https', q => new Response(/youtube-nocookie\.com\/embed/.test(q.url) ? PAGINA : '', { headers: { 'content-type': 'text/html' } }));
  const yt = w => w.mainFrame.framesInSubtree.filter(f => /youtube-nocookie/.test(f.url)).pop();
  const stato = async w => { const f = yt(w); if (!f) return null; return f.executeJavaScript("(async()=>{const d=await navigator.mediaDevices.enumerateDevices(),v=document.getElementById('v'),x=d.find(q=>q.kind==='audiooutput'&&q.deviceId===v.sinkId);return{uscita:v.sinkId?(x?x.label:'?'):'predefinita',muto:v.muted,eventi:window.eventi,mic:await navigator.mediaDevices.getUserMedia({audio:true}).then(()=>'CONCESSO',e=>e.name),cam:await navigator.mediaDevices.getUserMedia({video:true}).then(()=>'CONCESSA',e=>e.name)}})()", true); };
  const scegli = async txt => { await js("document.querySelector('#tab-audio').click()"); await wait(700); return js("(()=>{const s=document.querySelector('#au-sink'),o=[...s.options].find(x=>x.textContent===" + JSON.stringify(txt) + ");if(!o)return [...s.options].map(x=>x.textContent);s.value=o.value;s.dispatchEvent(new Event('change'));return o.textContent;})()"); };
  const onda = async () => { await js("document.querySelector('.grid .thumb, .grid .media-go, .grid .btn--cue').click()"); await wait(2500); };
  wc.once('did-finish-load', async () => {
    try {
      await wait(4000);
      R.scelta = await scegli('Fake Audio Output 2');
      await js("[...document.querySelectorAll('.pl-add .btn')].find(b=>/YouTube/.test(b.textContent)).click()"); await wait(400);
      await js("(()=>{const i=document.querySelector('#yt-url');i.value='https://www.youtube.com/watch?v=abcdefghijk';i.dispatchEvent(new Event('input'));i.closest('form,dialog').querySelector('.btn--cue,[type=submit]').click();})()"); await wait(900);
      R.titolo = await js("document.querySelector('.item-h h1').textContent"); R.nota = await js("(document.querySelector('.grid').innerText.match(/Il video va in onda[^\\n]*/)||[''])[0]");
      await onda(); R.regia = await stato(wc);
      R.cambio = await scegli('Fake Audio Output 1'); await wait(1500); R.dopoCambio = (await stato(wc) || {}).uscita;
      R.predef = await scegli('Predefinita del computer'); await wait(1500); R.dopoPredef = (await stato(wc) || {}).uscita;
      await scegli('Fake Audio Output 2'); await wait(800);
      t.openOutput(t.displays()[0].id); await wait(3500);
      R.sala = await stato(t.getOut().webContents); R.regiaMentreSala = await stato(wc);
      // «Ricomincia» con il video ancora in onda: la pagina nuova parte mentre la vecchia sfuma, e deve prendere l'uscita anche lei
      R.ricomincia = [];
      for (let i = 0; i < 3; i++) { await onda(); const q = await stato(t.getOut().webContents); R.ricomincia.push([q.uscita, q.muto, q.eventi.length]); }
      t.closeOutput(); await wait(800); await onda(); const q2 = await stato(wc); R.ricominciaRegia = [q2.uscita, q2.muto];
      // se la pagina non riesce a prendere l'uscita, il video si deve sentire lo stesso (dalla predefinita) e la regia avvisa
      t.closeOutput(); await wait(800); ipcMain.removeHandler('yt:sink'); ipcMain.handle('yt:sink', () => false);
      await js("[...document.querySelectorAll('.clear .btn')].find(b=>/Togli tutto/.test(b.textContent)).click()"); await wait(800); await onda();
      R.senzaUscita = await stato(wc); R.avviso = await js("(document.body.innerText.match(/L’audio di YouTube non riesce[^\\n]*/)||[''])[0]");
    } catch (e) { R.errore = String(e && e.stack || e); }
    done();
  });
};
