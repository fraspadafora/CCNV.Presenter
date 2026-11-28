/* Il vero componente RtAudio si carica nel processo audio separato e risponde. */
module.exports=function(t){
  const R={}, wc=t.regia.webContents, js=c=>wc.executeJavaScript(c,true), wait=ms=>new Promise(r=>setTimeout(r,ms));
  const done=()=>{ console.log('RISULTATO '+JSON.stringify(R)); t.app.exit(0); };
  setTimeout(()=>{ R.timeout=true; done(); },40000);
  wc.once('did-finish-load',async()=>{
    try{
      await wait(1200);
      R.elenco=await js("window.proietta.asioList()");
      R.apri=await js("window.proietta.asioOpen({name:'non esiste',first:0})");
      R.processoVivo=!!t.asio.proc;
      R.pagina=await js("(document.querySelector('#tab-audio').click(), new Promise(r=>setTimeout(()=>r([...document.querySelectorAll('.dock .note, .dock .err')].map(x=>x.textContent).join(' || ')),1500)))");
    }catch(e){ R.errore=String(e&&e.stack||e); }
    done();
  });
};
