/* 0.10: ingresso da Dante con la scheda simulata. Uscita ASIO + ingresso insieme, livelli, registrazione, diario della proiezione. */
const fs=require('fs'), path=require('path');
module.exports=function(t){
  const R={}, wc=t.regia.webContents, js=c=>{ R.ultimo=c.slice(0,90); return wc.executeJavaScript(c,true); }, wait=ms=>new Promise(r=>setTimeout(r,ms));
  const done=()=>{ console.log('RISULTATO '+JSON.stringify(R)); t.app.exit(0); };
  setTimeout(()=>{ R.timeout=true; done(); },120000);
  wc.once('did-finish-load',async()=>{
    try{
      await wait(1500);
      const dbg=wc.debugger; dbg.attach('1.3');
      const setFiles=async(sel,files)=>{ const doc=await dbg.sendCommand('DOM.getDocument'); const q=await dbg.sendCommand('DOM.querySelector',{nodeId:doc.root.nodeId,selector:sel}); await dbg.sendCommand('DOM.setFileInputFiles',{nodeId:q.nodeId,files:files}); };
      const fase=process.env.T_FASE||'1';
      await js("document.querySelector('#tab-ingressi').click()"); await wait(1500);
      if(fase==='2'){                                   // dopo il riavvio l'ingresso deve ripartire da solo
        await wait(2500);
        R.riavvio={stato:await js("document.querySelector('.in-box [role=status]').textContent"), aperto:t.inp.state.open, nomi:await js("[...document.querySelectorAll('.in-name')].slice(0,3).map(x=>x.value)")};
        return done();
      }
      R.senzaIngresso=await js("document.querySelector('.in-box').innerText.slice(0,200)");
      // uscita ASIO e un brano che suona
      await js("document.querySelector('#tab-audio').click()"); await wait(800);
      await setFiles('#au-file',[process.env.T_LONG]); await wait(1200);
      await js("(()=>{const s=document.querySelector('#au-sink'); s.value='asio:Dante Virtual Soundcard (prova)|0'; s.dispatchEvent(new Event('change'));})()"); await wait(1500);
      await js("[...document.querySelectorAll('.tracks .row')].find(r=>r.textContent.includes('Lungo')).querySelector('.row-main').click()"); await wait(1500);
      // ingresso: scheda, 8 canali, ascolto
      await js("document.querySelector('#tab-ingressi').click()"); await wait(800);
      await js("(()=>{const s=document.querySelector('#in-dev'); s.value='asio:Dante Virtual Soundcard (prova)'; s.dispatchEvent(new Event('change'));})()"); await wait(1200);
      await js("document.querySelector('#in-on').click()"); await wait(2500);
      R.stato=await js("document.querySelector('.in-box [role=status]').textContent");
      R.righe=await js("document.querySelectorAll('.in-row').length");
      R.livelli=await js("[...document.querySelectorAll('.in-db')].map(x=>x.textContent)");
      // rinomino il primo canale
      await js("(()=>{const i=document.querySelector('.in-name'); i.value='Voce di prova'; i.dispatchEvent(new Event('change'));})()"); await wait(600);
      // registrazione mentre la proiezione cambia
      await js("document.querySelector('#in-rec').click()"); await wait(1500);
      await js("document.querySelector('.sec--pl .row .row-main').click()"); await wait(400);
      await js("document.querySelector('.thumb[data-idx=\"0\"]').click()"); await wait(2500);
      await js("document.querySelector('.thumb[data-idx=\"1\"]')&&document.querySelector('.thumb[data-idx=\"1\"]').click()"); await wait(2500);
      await js("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Nero').click()"); await wait(2000);
      R.duranteRec=await js("document.querySelector('#in-rec').textContent+' | '+document.querySelector('.in-box .bar .note').textContent");
      await wait(1500);
      await js("document.querySelector('#in-rec').click()"); await wait(1500);
      R.dopoRec=await js("document.querySelector('.in-box .bar .note').textContent");
      const s=await js("window.proietta.asioTest('stats')"); R.uscita={coda:s&&s.queue, sorgenti:s&&s.sources.map(x=>({under:x.under,drop:x.drop})), inN:s&&s.inN, out:s&&s.out};
      const d=await js("window.proietta.asioTest('dump')"); if(d&&d.file) fs.copyFileSync(d.file,process.env.T_DUMP);
      R.cartella=t.inp.rec.last;
      const sc=await wc.capturePage(); fs.writeFileSync(process.env.T_SHOT, sc.toPNG());
    }catch(e){ R.errore=String(e&&e.stack||e); }
    done();
  });
};
