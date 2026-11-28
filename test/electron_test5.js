/* Quinta prova (ASIO) dentro Electron, con la scheda ASIO simulata del motore audio. */
const fs=require('fs');
module.exports=function(t){
  const R={}, wc=t.regia.webContents, js=(w,c)=>w.executeJavaScript(c,true), wait=ms=>new Promise(r=>setTimeout(r,ms));
  const done=()=>{ console.log('RISULTATO '+JSON.stringify(R)); t.app.exit(0); };
  setTimeout(()=>{ R.timeout=true; done(); },90000);
  const lv="[...document.querySelectorAll('.mbar i')].map(i=>Math.round(parseFloat(i.style.getPropertyValue('--v'))||0))";
  const stats=async()=>{ const s=await js(wc,"window.proietta.asioTest('stats')"); return s?{q:s.queue,target:s.target,src:s.sources.map(x=>x.fill+'/'+x.ratio+(x.play?'':' fermo')+' u'+x.under+' d'+x.drop),devUnder:s.deviceUnderruns}:null; };
  t.regia.webContents.once('did-finish-load',async()=>{
    try{
      await wait(1500);
      const dbg=wc.debugger; dbg.attach('1.3');
      const setFiles=async(sel,files)=>{ const doc=await dbg.sendCommand('DOM.getDocument'); const q=await dbg.sendCommand('DOM.querySelector',{nodeId:doc.root.nodeId,selector:sel}); await dbg.sendCommand('DOM.setFileInputFiles',{nodeId:q.nodeId,files:files}); };
      await js(wc,"document.querySelector('#tab-audio').click()"); await wait(1500);
      R.elenco=await js(wc,"[...document.querySelectorAll('#au-sink optgroup')].map(g=>g.label+': '+[...g.children].map(o=>o.textContent).join(' | '))");
      await setFiles('#au-file',[process.env.T_STEREO]); await wait(1200);
      // scelgo ASIO, canali 3-4
      await js(wc,"(()=>{const s=document.querySelector('#au-sink'); s.value='asio:Dante Virtual Soundcard (prova)|2'; s.dispatchEvent(new Event('change'));})()"); await wait(1500);
      R.stato=await js(wc,"(document.querySelector('#au-asio')||{}).textContent");
      R.statoMain=JSON.stringify(t.asio.state);
      // brano
      await js(wc,"[...document.querySelectorAll('.tracks .row')].find(r=>r.textContent.includes('Stereo di prova')).querySelector('.row-main').click()"); await wait(3500);
      R.brano={livello:await js(wc,lv), statistiche:await stats(), suonaInRegia:await js(wc,"(()=>{const a=[...document.querySelectorAll('audio')]; return 'sinkId' in HTMLMediaElement.prototype})()")};
      await wait(3000);
      R.brano2=await stats();
      // video con la finestra di proiezione: suono dalla finestra di proiezione
      await setFiles('#pl-media',[process.env.T_VIDEO]); await wait(1500);
      const ds=await js(wc,"window.proietta.displays()");
      await js(wc,"window.proietta.openOutput('"+ds[0].id+"')"); await wait(2500);
      await js(wc,"document.querySelector('.media .btn--cue').click()"); await wait(3000);
      const out=t.getOut();
      R.video={livelloRegia:await js(wc,lv), statistiche:await stats(), uscita: out?await js(out.webContents,"(()=>{const v=document.querySelector('video'); return {muted:v.muted,paused:v.paused,t:+v.currentTime.toFixed(1),deviato:!!v._rsrc}})()"):null,
        regiaVideo:await js(wc,"(()=>{const v=document.querySelector('.mon video'); return v?{muted:v.muted,deviato:!!v._rsrc}:null})()")};
      await wait(2500);
      const d1=await js(wc,"window.proietta.asioTest('dump')"); R.registrazione=d1; if(d1&&d1.file) fs.copyFileSync(d1.file,process.env.T_WAV1);
      // crash del motore audio: deve ripartire da solo e riprendere il suono
      const g0=t.asio.state.gen; t.asio.proc.kill(); await wait(4500);
      R.dopoCrash={gen:t.asio.state.gen-g0, aperto:t.asio.state.open, err:t.asio.state.err, statistiche:await stats()};
      await js(wc,"document.querySelector('.media .btn--cue').click()"); await wait(3000);
      R.dopoCrash2=await stats();
      const d2=await js(wc,"window.proietta.asioTest('dump')"); if(d2&&d2.file) fs.copyFileSync(d2.file,process.env.T_WAV2);
      // ritorno all'uscita di Windows
      await js(wc,"(()=>{const s=document.querySelector('#au-sink'); s.value=''; s.dispatchEvent(new Event('change'));})()"); await wait(1500);
      R.ritorno={aperto:t.asio.state.open, stato:await js(wc,"!!document.querySelector('#au-asio')"), playerDeviato:await js(wc,"[...document.querySelectorAll('.tracks .row')].length>0")};
      await js(wc,"[...document.querySelectorAll('.tracks .row')].find(r=>r.textContent.includes('Stereo di prova')).querySelector('.row-main').click()"); await wait(1500);
      R.ritorno.livelloRegia=await js(wc,lv);
      // riavvio del programma con ASIO già scelto: lo riapre da solo
      await js(wc,"(()=>{const s=document.querySelector('#au-sink'); s.value='asio:Dante Virtual Soundcard (prova)|0'; s.dispatchEvent(new Event('change'));})()"); await wait(1200);
      await js(wc,"window.proietta.asioClose()"); await wait(500);
      wc.reload(); await wait(3500);
      R.dopoRicarica={aperto:t.asio.state.open, dev:t.asio.state.dev};
      await js(wc,"window.proietta.closeOutput()");
      R.registro=fs.readFileSync(process.env.PROIETTA_HOME+'/dati/registro.txt','utf8').split('\n').filter(l=>/audio/.test(l)).slice(-8);
    }catch(e){ R.errore=String(e&&e.stack||e); }
    done();
  });
};
