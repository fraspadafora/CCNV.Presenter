/* Prova lunga: 25 secondi di brano in regia e video nella finestra di proiezione insieme, con la scheda simulata. */
const fs=require('fs');
module.exports=function(t){
  const R={}, wc=t.regia.webContents, js=(w,c)=>w.executeJavaScript(c,true), wait=ms=>new Promise(r=>setTimeout(r,ms));
  const done=()=>{ console.log('RISULTATO '+JSON.stringify(R)); t.app.exit(0); };
  setTimeout(()=>{ R.timeout=true; done(); },90000);
  const lv="[...document.querySelectorAll('.mbar i')].map(i=>Math.round(parseFloat(i.style.getPropertyValue('--v'))||0))";
  t.regia.webContents.once('did-finish-load',async()=>{
    try{
      await wait(1500);
      const dbg=wc.debugger; dbg.attach('1.3');
      const setFiles=async(sel,files)=>{ const doc=await dbg.sendCommand('DOM.getDocument'); const q=await dbg.sendCommand('DOM.querySelector',{nodeId:doc.root.nodeId,selector:sel}); await dbg.sendCommand('DOM.setFileInputFiles',{nodeId:q.nodeId,files:files}); };
      await js(wc,"document.querySelector('#tab-audio').click()"); await wait(1200);
      await setFiles('#au-file',[process.env.T_LONG]); await wait(1200);
      await js(wc,"(()=>{const s=document.querySelector('#au-sink'); s.value='asio:Dante Virtual Soundcard (prova)|0'; s.dispatchEvent(new Event('change'));})()"); await wait(1200);
      await js(wc,"[...document.querySelectorAll('.tracks .row')].find(r=>r.textContent.includes('Lungo')).querySelector('.row-main').click()"); await wait(1000);
      const t0=Date.now();
      await wait(22000);
      const s=await js(wc,"window.proietta.asioTest('stats')"); R.statistiche=s&&{q:s.queue,src:s.sources,devUnder:s.deviceUnderruns};
      const d=await js(wc,"window.proietta.asioTest('dump')"); if(d&&d.file) fs.copyFileSync(d.file,process.env.T_WAV3);
      // torno a Windows: le barre devono muoversi ancora
      await js(wc,"(()=>{const s=document.querySelector('#au-sink'); s.value=''; s.dispatchEvent(new Event('change'));})()"); await wait(1500);
      R.windows={aperto:t.asio.state.open, livello:await js(wc,lv)};
    }catch(e){ R.errore=String(e&&e.stack||e); }
    done();
  });
};
