/* Terza prova in Electron (0.5): barre del livello con e senza finestra di proiezione, logo, misure dei riquadri. */
const fs=require('fs');
module.exports=function(t){
  const R={}, done=()=>{ console.log('RISULTATO '+JSON.stringify(R)); t.app.exit(0); };
  const js=(wc,code)=>wc.executeJavaScript(code,true);
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const lv="[...document.querySelectorAll('.mbar i')].map(i=>parseFloat(i.style.getPropertyValue('--v'))||0)";
  setTimeout(()=>{ R.timeout=true; done(); },50000);
  t.regia.webContents.once('did-finish-load',async()=>{
    const wc=t.regia.webContents;
    try{
      await wait(1500);
      R.versione=await js(wc,"document.querySelector('.brand small').textContent");
      R.schede=await js(wc,"[...document.querySelectorAll('.tab')].map(x=>x.textContent).join(',')");
      R.categorie=await js(wc,"[...document.querySelectorAll('#lib-cat option')].map(o=>o.textContent).join(' | ')");
      const dbg=wc.debugger; dbg.attach('1.3');
      const setFile=async(sel,file)=>{ const doc=await dbg.sendCommand('DOM.getDocument'); const q=await dbg.sendCommand('DOM.querySelector',{nodeId:doc.root.nodeId,selector:sel}); await dbg.sendCommand('DOM.setFileInputFiles',{nodeId:q.nodeId,files:[file]}); };
      await setFile('#pl-media',process.env.PROIETTA_TESTFILE); await wait(1800);
      R.inLibreria=await js(wc,"(document.querySelector('#lib-cat').value='Video',document.querySelector('#lib-cat').dispatchEvent(new Event('change')),[...document.querySelectorAll('.sec--lib .row .t')].map(x=>x.textContent).join(';'))");
      // 1) senza finestra di proiezione: l'audio esce dalla regia
      await js(wc,"document.querySelector('.media .btn--cue').click()"); await wait(1800);
      R.soloRegia={livello:await js(wc,lv), video:await js(wc,"(()=>{const v=document.querySelector('.mon video');return {muted:v.muted,paused:v.paused,t:+v.currentTime.toFixed(2),tracce:v._tap?v._tap.stream.getTracks().map(x=>x.kind+':'+x.readyState).join(','):'nessuna copia'}})()")};
      await wait(700); R.soloRegia.avanza=await js(wc,"+document.querySelector('.mon video').currentTime.toFixed(2)");
      // 2) con la finestra di proiezione: l'audio esce da quella, la regia riceve i livelli
      const ds=await js(wc,"window.proietta.displays()");
      await js(wc,"window.proietta.openOutput('"+ds[0].id+"')"); await wait(2200);
      await js(wc,"document.querySelector('.media .btn--cue').click()"); await wait(1800);
      const out=t.getOut();
      R.conProiezione={livelloRegia:await js(wc,lv), regiaMuta:await js(wc,"document.querySelector('.mon video').muted"),
        uscita:out?await js(out.webContents,"(()=>{const v=document.querySelector('video');return {muted:v.muted,paused:v.paused,t:+v.currentTime.toFixed(2),tracce:v._tap?v._tap.stream.getTracks().map(x=>x.kind+':'+x.readyState).join(','):'nessuna copia'}})()"):null};
      await wait(700); R.conProiezione.avanza=out?await js(out.webContents,"+document.querySelector('video').currentTime.toFixed(2)"):null;
      // 3) logo
      const png=fs.readFileSync(process.env.PROIETTA_TESTLOGO).toString('base64');
      await js(wc,"fetch('data:image/png;base64,"+png+"').then(r=>r.blob()).then(b=>{const dt=new DataTransfer(); dt.items.add(new File([b],'logo.png',{type:'image/png'})); document.querySelector('#tab-logo').click(); const i=document.querySelector('#logo-file'); i.files=dt.files; i.dispatchEvent(new Event('change'));})"); await wait(1200);
      R.logo={regia:await js(wc,"!!document.querySelector('.mon .st-logo img')"), uscita:out?await js(out.webContents,"(()=>{const l=document.querySelector('.st-logo');return l.querySelector('img')?l.dataset.pos+' '+l.classList.contains('on'):null})()"):null, file:fs.readdirSync(process.env.PROIETTA_HOME+'/dati').filter(f=>/^logo/.test(f))};
      await js(wc,"window.proietta.closeOutput()"); await wait(500);
    }catch(e){ R.errore=String(e&&e.stack||e); }
    done();
  });
};
