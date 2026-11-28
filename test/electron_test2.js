/* Seconda prova in Electron: Planning Center attraverso la rete di Electron e permessi. */
module.exports=function(t){
  const R={}, js=(c)=>t.regia.webContents.executeJavaScript(c,true), wait=ms=>new Promise(r=>setTimeout(r,ms));
  const done=()=>{ console.log('RISULTATO '+JSON.stringify(R)); t.app.exit(0); };
  setTimeout(()=>{ R.timeout=true; done(); },30000);
  t.regia.webContents.once('did-finish-load',async()=>{
    try{
      await wait(1200);
      const api=(m,u,b)=>js("fetch("+JSON.stringify(u)+",{method:"+JSON.stringify(m)+",headers:{'X-Proietta':'1','Content-Type':'application/json'}"+(b?",body:"+JSON.stringify(JSON.stringify(b)):"")+"}).then(r=>r.json())");
      await api('PUT','/api/settings',{pco:{appId:'app123',secret:'secret456'}});
      R.tipi=await api('GET','/api/pco/service_types');
      const pl=await api('GET','/api/pco/plan?st=11&plan=p1'); R.elementi=pl.items.map(i=>i.type+':'+i.title);
      R.permesso=await js("navigator.permissions.query({name:'microphone'}).then(p=>p.state).catch(e=>'errore')");
      R.setSink=await js("typeof HTMLMediaElement.prototype.setSinkId");
    }catch(e){ R.errore=String(e&&e.stack||e); }
    done();
  });
};
