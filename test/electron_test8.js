/* Ottava prova (0.7): uscita NDI dentro Electron, ricevuta da un ricevitore NDI vero (script Python a parte). */
const fs=require('fs');
module.exports=function(t){
  const R={}, wc=t.regia.webContents, js=(w,c)=>w.executeJavaScript(c,true), wait=ms=>new Promise(r=>setTimeout(r,ms));
  const done=()=>{ console.log('RISULTATO '+JSON.stringify(R)); t.app.exit(0); };
  setTimeout(()=>{ R.timeout=true; done(); },110000);
  wc.once('did-finish-load',async()=>{
    try{
      await wait(1500);
      const dbg=wc.debugger; dbg.attach('1.3');
      const setFiles=async(sel,files)=>{ const doc=await dbg.sendCommand('DOM.getDocument'); const q=await dbg.sendCommand('DOM.querySelector',{nodeId:doc.root.nodeId,selector:sel}); await dbg.sendCommand('DOM.setFileInputFiles',{nodeId:q.nodeId,files:files}); };
      await js(wc,"window.proietta.ndiSet({schermo:false,testo:false,audio:false,nome:'Prova',fps:30})"); await wait(500);
      R.statoIniziale=await js(wc,"window.proietta.ndiState()");
      R.pannello=await js(wc,"(document.querySelector('#ndi-schermo')||{}).textContent||'nessun pannello'");
      // accendo schermo e testo con l'audio dei video
      await js(wc,"document.querySelector('#ndi-schermo').click()"); await wait(400);
      await js(wc,"document.querySelector('#ndi-testo').click()"); await wait(400);
      await js(wc,"document.querySelector('#ndi-audio').click()"); await wait(2500);
      R.finestre=Object.keys(t.ndi.wins); R.file=fs.readFileSync(process.env.PROIETTA_HOME+'/dati/ndi.json','utf8');
      // un canto in onda: prima slide
      await js(wc,"document.querySelector('.sec--lib .row .row-main').click()"); await wait(500);
      await js(wc,"document.querySelector('.thumb').click()"); await wait(1500);
      fs.writeFileSync('/tmp/ndi_fase','testo');
      await wait(9000);
      R.statoTesto=await (await fetch(t.base+'/api/stato')).json();
      // video con audio in onda
      await setFiles('#pl-media',[process.env.T_VIDEO]); await wait(1500);
      await js(wc,"document.querySelector('.media .btn--cue').click()"); await wait(1500);
      fs.writeFileSync('/tmp/ndi_fase','video');
      await wait(9000);
      R.statoVideo=await (await fetch(t.base+'/api/stato')).json();
      R.dopo=await js(wc,"window.proietta.ndiState()");
      R.pillole=await js(wc,"document.querySelector('.pills')?document.querySelector('.pills').textContent:[...document.querySelectorAll('.pill')].map(p=>p.textContent+(p.classList.contains('on')?'*':'')).join(' ')");
      // PIN
      await js(wc,"(()=>{const i=document.querySelector('#stato-pin'); i.value='4321'; i.dispatchEvent(new Event('change'));})()"); await wait(500);
      R.senzaPin=(await fetch(t.base+'/api/stato')).status; R.conPin=(await fetch(t.base+'/api/stato?pin=4321')).status;
      // spengo tutto
      await js(wc,"document.querySelector('#ndi-schermo').click()"); await wait(300);
      await js(wc,"document.querySelector('#ndi-testo').click()"); await wait(1500);
      R.spento={finestre:Object.keys(t.ndi.wins), thread:!!t.ndi.worker};
      R.registro=fs.readFileSync(process.env.PROIETTA_HOME+'/dati/registro.txt','utf8').split('\n').filter(l=>/ndi/.test(l)).slice(-6);
      fs.writeFileSync('/tmp/ndi_fase','fine');
    }catch(e){ R.errore=String(e&&e.stack||e); }
    done();
  });
};
