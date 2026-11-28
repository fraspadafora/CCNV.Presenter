/* Quarta prova: l'elenco delle uscite audio dentro Electron, con dispositivi finti. */
module.exports=function(t){
  const R={}, js=c=>t.regia.webContents.executeJavaScript(c,true), wait=ms=>new Promise(r=>setTimeout(r,ms));
  const done=()=>{ console.log('RISULTATO '+JSON.stringify(R)); t.app.exit(0); };
  setTimeout(()=>{ R.timeout=true; done(); },30000);
  t.regia.webContents.once('did-finish-load',async()=>{
    try{
      await wait(1500);
      R.tutti=await js("navigator.mediaDevices.enumerateDevices().then(d=>d.map(x=>x.kind+'|'+x.label+'|'+(x.deviceId||'').slice(0,8)))");
      await js("document.querySelector('#tab-audio').click()"); await wait(1000);
      R.pannello=await js("(()=>{const s=document.querySelector('#au-sink'); return s?[...s.options].map(o=>o.textContent):document.querySelector('.dock .panel').innerText.slice(-200)})()");
      R.permessi=await js("Promise.all(['microphone','speaker-selection'].map(n=>navigator.permissions.query({name:n}).then(p=>n+':'+p.state).catch(e=>n+':errore')))");
    }catch(e){ R.errore=String(e&&e.stack||e); }
    done();
  });
};
