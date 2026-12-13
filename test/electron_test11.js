/* 0.10.1: PC senza schede ASIO, Dante Virtual Soundcard in modalità WDM (coppie "DVS Receive"). */
const fs=require('fs');
module.exports=function(t){
  const R={}, wc=t.regia.webContents, js=c=>wc.executeJavaScript(c,true), wait=ms=>new Promise(r=>setTimeout(r,ms));
  const done=()=>{ console.log('RISULTATO '+JSON.stringify(R)); t.app.exit(0); };
  setTimeout(()=>{ R.timeout=true; done(); },90000);
  wc.once('did-finish-load',async()=>{
    try{
      await wait(1500);
      await js("document.querySelector('#tab-ingressi').click()"); await wait(3000);
      R.opzioni=await js("[...document.querySelectorAll('#in-dev option')].map(o=>(o.parentElement.label||'')+' | '+o.textContent)");
      R.scelta=await js("document.querySelector('#in-dev').value");
      R.statoPrima=await js("document.querySelector('.in-box [role=status]').textContent");
      await js("document.querySelector('#in-on').click()"); await wait(2500);
      R.stato=await js("document.querySelector('.in-box [role=status]').textContent");
      R.livelli=await js("[...document.querySelectorAll('.in-db')].map(x=>x.textContent)");
      await js("document.querySelector('#in-rec').click()"); await wait(3000);
      R.puntino=await js("document.querySelector('#tab-ingressi').className");
      if(process.env.T_SHOT2){ const s2=await wc.capturePage(); fs.writeFileSync(process.env.T_SHOT2, s2.toPNG()); }
      await wait(3500);
      await js("document.querySelector('#in-rec').click()"); await wait(1200);
      R.dopo=await js("document.querySelector('.in-box .bar .note').textContent");
      R.cartella=t.inp.rec.last;
      const sc=await wc.capturePage(); fs.writeFileSync(process.env.T_SHOT, sc.toPNG());
    }catch(e){ R.errore=String(e&&e.stack||e); }
    done();
  });
};
