/* Finto Planning Center per le prove: stessa forma JSON:API. */
const http=require('http');
const state={ extra:false, hits:0, busy:0 };
const songs={
  s1:{title:'Roccia fedele',author:'Autore PCO',lyrics:'Verse 1\nTesto PCO che non deve sostituire quello locale'},
  s2:{title:'Canto nuovo da Planning Center',author:'Mario Rossi',lyrics:'VERSE 1\nPrima riga nuova\nSeconda riga nuova\n\nChorus 1\nRitornello nuovo\nAncora ritornello\n\nVerse 2\nTerza riga nuova\nQuarta riga nuova'},
  s3:{title:'Canto senza testo',author:'',lyrics:null,chord:null},
  s4:{title:'Canto con accordi',author:'',lyrics:null,chord:'Verse 1\n[G]Solo ac[D]cordi qui\n[Em]Seconda [C]riga\n\nChorus\nG   D   Em\nRitornello dagli accordi'},
  s5:{title:'Canto aggiunto dopo',author:'',lyrics:'Verse 1\nArrivato con l’aggiornamento'}
};
// libreria completa per l'allineamento: i canti sopra, uno uguale a quello locale, uno nascosto, uno con due arrangiamenti, e riempitivi per le pagine
const LUCE='Verse 1\nQuando il giorno si risveglia\nla tua luce è qui con me\n\nOgni ombra si dilegua\ne il mio cuore canta a te\n\nChorus\nCanterò la tua bontà\nper sempre, per sempre\n\nLa tua grazia basterà\nper sempre, mio Signor\n\nVerse 2\nNella valle e sulla cima\nla tua mano mi terrà\n\nA ogni passo del cammino\nla tua voce guiderà\n\nBridge\nNiente mi separerà\ndal tuo amore, dal tuo amore';
const libSongs=[];
Object.keys(songs).forEach(id=>libSongs.push({id:id,title:songs[id].title,author:songs[id].author,arrs:[{id:'a'+id,get lyrics(){ return songs[id].lyrics; },chord:songs[id].chord||null}]}));
libSongs.push({id:'s6',title:'Canto nascosto',author:'',hidden:true,arrs:[{id:'as6',lyrics:'Verse 1\nNon deve comparire'}]});
libSongs.push({id:'s7',title:'Luce del mattino',author:'Autore PCO',arrs:[{id:'as7',lyrics:LUCE}]});
libSongs.push({id:'s8',title:'Canto con due arrangiamenti',author:'',arrs:[{id:'as8a',lyrics:null},{id:'as8b',lyrics:'Verse 1\nSecondo arrangiamento con testo'}]});
for(let i=1;i<=31;i++) libSongs.push({id:'f'+i,title:'Riempitivo '+String(i).padStart(2,'0'),author:'',arrs:[{id:'af'+i,lyrics:'Verse 1\nTesto del riempitivo '+i}]});
function items(){
  const list=[['i1','header','Lode'],['i2','song','Roccia fedele','s1'],['i3','song','Canto nuovo da Planning Center','s2'],['i4','item','Annunci'],['i5','song','Canto senza testo','s3'],['i6','song','Canto con accordi','s4']];
  if(state.extra) list.splice(3,0,['i7','song','Canto aggiunto dopo','s5']);
  return list;
}
http.createServer((req,res)=>{
  state.hits++;
  const u=new URL(req.url,'http://x'), p=u.pathname.replace('/services/v2','');
  const send=(c,o)=>{ res.writeHead(c,{'Content-Type':'application/json'}); res.end(JSON.stringify(o)); };
  if(u.pathname==='/_extra'){ state.extra=true; return send(200,{ok:1}); }
  if(u.pathname==='/_edit'){ songs[u.searchParams.get('id')].lyrics=u.searchParams.get('lyrics'); return send(200,{ok:1}); }
  if(u.pathname==='/_busy'){ state.busy=+u.searchParams.get('n')||1; return send(200,{ok:1}); }
  const auth=Buffer.from((req.headers.authorization||'').replace('Basic ',''),'base64').toString();
  if(auth!=='app123:secret456') return send(401,{errors:[{status:'401'}]});
  if(p==='/songs'){
    const per=+u.searchParams.get('per_page')||25, off=+u.searchParams.get('offset')||0, page=libSongs.slice(off,off+per);
    const meta={total_count:libSongs.length,count:page.length}; if(off+per<libSongs.length) meta.next={offset:off+per};
    return send(200,{data:page.map(x=>({type:'Song',id:x.id,attributes:{title:x.title,author:x.author,hidden:!!x.hidden,ccli_number:null}})),meta:meta});
  }
  let ms;
  if((ms=/^\/songs\/(\w+)\/arrangements$/.exec(p))){
    if(state.busy>0){ state.busy--; res.writeHead(429,{'Content-Type':'application/json','Retry-After':'1'}); return res.end('{}'); }
    const x=libSongs.find(y=>y.id===ms[1]); if(!x) return send(404,{errors:[{status:'404'}]});
    return send(200,{data:x.arrs.map(a=>({type:'Arrangement',id:a.id,attributes:{name:'Default',lyrics:a.lyrics,chord_chart:a.chord||null}})),meta:{total_count:x.arrs.length}});
  }
  if(p==='/service_types') return send(200,{data:[{type:'ServiceType',id:'11',attributes:{name:'Culto domenica'}},{type:'ServiceType',id:'12',attributes:{name:'Giovani'}}],meta:{total_count:2}});
  let m;
  if((m=/^\/service_types\/(\d+)$/.exec(p))) return send(200,{data:{type:'ServiceType',id:m[1],attributes:{name:m[1]==='11'?'Culto domenica':'Giovani'}}});
  if((m=/^\/service_types\/(\d+)\/plans$/.exec(p))){
    if(m[1]!=='11') return send(200,{data:[]});
    if(u.searchParams.get('filter')==='past') return send(200,{data:[{type:'Plan',id:'p0',attributes:{dates:'8 novembre 2026',title:'',series_title:'',sort_date:'2026-11-08T10:00:00Z'}}]});
    return send(200,{data:[{type:'Plan',id:'p1',attributes:{dates:'15 novembre 2026',title:'Culto',series_title:'Serie di prova',sort_date:'2026-11-15T10:00:00Z'}},{type:'Plan',id:'p2',attributes:{dates:'22 novembre 2026',title:'',series_title:'',sort_date:'2026-11-22T10:00:00Z'}}]});
  }
  if((m=/^\/service_types\/(\d+)\/plans\/(\w+)$/.exec(p))) return send(200,{data:{type:'Plan',id:m[2],attributes:{dates:'15 novembre 2026',title:'Culto',series_title:'',sort_date:'2026-11-15T10:00:00Z'}}});
  if((m=/^\/service_types\/(\d+)\/plans\/(\w+)\/items$/.exec(p))){
    const data=[], inc=[];
    items().forEach((it,i)=>{
      const d={type:'Item',id:it[0],attributes:{title:it[2],item_type:it[1],sequence:i+1},relationships:{}};
      if(it[3]){ const s=songs[it[3]]; d.relationships.song={data:{type:'Song',id:it[3]}}; d.relationships.arrangement={data:{type:'Arrangement',id:'a'+it[3]}};
        inc.push({type:'Song',id:it[3],attributes:{title:s.title,author:s.author,ccli_number:123}}); inc.push({type:'Arrangement',id:'a'+it[3],attributes:{name:'Default',lyrics:s.lyrics,chord_chart:s.chord||null}}); }
      data.push(d);
    });
    return send(200,{data:data.reverse(),included:inc,meta:{total_count:data.length}});
  }
  send(404,{errors:[{status:'404'}]});
}).listen(+process.argv[2]||4699,'127.0.0.1',()=>console.log('mock pco pronto'));
