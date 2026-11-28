/* Prova di fumo dentro Electron: finestre, ponte con la pagina, percorso dei file scelti. */
const fs=require('fs');
module.exports=function(t){
  const R={}, done=()=>{ console.log('RISULTATO '+JSON.stringify(R)); t.app.exit(0); };
  const js=(wc,code)=>wc.executeJavaScript(code,true);
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  setTimeout(()=>{ R.timeout=true; done(); },40000);
  t.regia.webContents.once('did-finish-load',async()=>{
    try{
      await wait(1500);
      R.versione=await js(t.regia.webContents,"document.querySelector('.brand small').textContent");
      R.ponte=await js(t.regia.webContents,"Object.keys(window.proietta||{}).join(',')");
      const ds=await js(t.regia.webContents,"window.proietta.displays()"); R.schermi=ds;
      R.uscite=await js(t.regia.webContents,"[...document.querySelectorAll('.outs .out-row')].map(r=>r.textContent)");
      await js(t.regia.webContents,"window.proietta.openOutput('"+ds[0].id+"')"); await wait(2500);
      const out=t.getOut(); R.finestraUscita=!!out; R.urlUscita=out?out.webContents.getURL():null;
      R.pills=await js(t.regia.webContents,"[...document.querySelectorAll('.pill')].map(x=>x.textContent+(x.classList.contains('on')?'*':''))");
      R.uscitaClasse=out?await js(out.webContents,"document.body.className+' hud:'+document.querySelector('.hud').hidden"):null;
      const dbg=t.regia.webContents.debugger; dbg.attach('1.3');
      const doc=await dbg.sendCommand('DOM.getDocument'); const q=await dbg.sendCommand('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#pl-media'});
      await dbg.sendCommand('DOM.setFileInputFiles',{nodeId:q.nodeId,files:[process.env.PROIETTA_TESTFILE]}); await wait(1800);
      R.toast=await js(t.regia.webContents,"document.querySelector('.toast').textContent");
      R.mediaRegistrati=JSON.parse(fs.readFileSync(process.env.PROIETTA_HOME+'/dati/media.json','utf8')).map(m=>m.path);
      await js(t.regia.webContents,"document.querySelector('.media .btn--cue').click()"); await wait(1500);
      R.video=await js(t.regia.webContents,"(()=>{const v=document.querySelector('.mon .st-video video');return v?{muted:v.muted,paused:v.paused,t:v.currentTime}:null})()");
      R.videoUscita=out?await js(out.webContents,"(()=>{const v=document.querySelector('.st-video video');return v?{muted:v.muted,paused:v.paused,t:v.currentTime}:null})()"):null;
      R.sinks=await js(t.regia.webContents,"navigator.mediaDevices.enumerateDevices().then(d=>d.filter(x=>x.kind==='audiooutput').map(x=>x.label||'(senza nome)'))");
      await js(t.regia.webContents,"window.proietta.closeOutput()"); await wait(600); R.chiusa=!t.getOut();
    }catch(e){ R.errore=String(e&&e.stack||e); }
    done();
  });
};
