const U=require('/home/claude/ccnv.presenter/programma/aggiorna.js'), fs=require('fs');
const lat=JSON.parse(fs.readFileSync('/tmp/upd/gh/repos/fraspadafora/CCNV.Presenter/releases/latest','utf8'));
const fakeFetch=(sha)=>async(u)=>{
  if(u.includes('/releases/latest')){ const d=JSON.parse(JSON.stringify(lat)); if(sha) d.assets[0].digest='sha256:'+'0'.repeat(64); return {ok:true,status:200,json:async()=>d}; }
  const r=await fetch(u); return r;
};
(async()=>{
  const mk=f=>U.create({codeDir:'/tmp/upd/err/inst/programma',dataDir:'/tmp/upd/err/inst/dati',external:true,fetch:f});
  let u=mk(fakeFetch(true));
  try{ await u.download(); console.log('impronta sbagliata: ACCETTATO (male)'); }catch(e){ console.log('impronta sbagliata ->',e.message,'| pronta:',u.state().staged, '| file rimasti:',fs.readdirSync('/tmp/upd/err/inst').join(',')); }
  for(const f of ['rotto.zip','sbagliato.zip']){ try{ u.fromFile('/tmp/upd/err/'+f); console.log(f,'ACCETTATO (male)'); }catch(e){ console.log(f,'->',e.message,'| cartelle:',fs.readdirSync('/tmp/upd/err/inst').join(',')); } }
  console.log('zip completo Windows ->', u.fromFile('/tmp/upd/err/Windows.zip'), '| stato', JSON.stringify(u.state().staged), fs.readdirSync('/tmp/upd/err/inst').join(','));
  u.discard(); console.log('annullato ->', fs.readdirSync('/tmp/upd/err/inst').join(','));
  console.log('confronti', U.cmpVer('0.9','0.8.1'), U.cmpVer('0.8.1','0.8.1'), U.cmpVer('v0.10','0.9'), U.cmpVer('0.8','0.8.1'));
  u=U.create({codeDir:'/tmp/upd/err/inst/programma',dataDir:'/tmp/upd/err/inst/dati',external:true,fetch:async()=>({ok:false,status:404})});
  try{ await u.check(); }catch(e){ console.log('repository privato ->',e.message,e.code); }
})();
