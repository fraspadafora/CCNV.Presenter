const fs=require('fs'),E=require('../programma/eleven.js');fs.rmSync('/tmp/el12',{recursive:true,force:true});fs.mkdirSync('/tmp/el12');
const e=E.create({dataDir:'/tmp/el12',codeDir:'',log:(...a)=>console.log('  log',...a),http:fetch,encrypt:()=>null,changed(){},call:async()=>({ok:true,pos:0}),active:()=>true,sync:async()=>({chans:[0],past:[]}),moment:()=>'ascolto',library:()=>null,scaletta:()=>[],bible:()=>null});
(async()=>{for(const k of ['chiave-errata','chiave-permesso','chiave-gettone']){e.setKey(k);console.log(k,'→',(await e.test()).test);}
e.setOn(true);await new Promise(r=>setTimeout(r,2500));console.log('culto:',e.view().status,e.view().msg);e.setKey('chiave-errata');await new Promise(r=>setTimeout(r,2500));console.log('culto:',e.view().status,e.view().msg);process.exit();})();
