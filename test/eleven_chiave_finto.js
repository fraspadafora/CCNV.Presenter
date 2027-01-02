// come il vero: accetta il collegamento e poi risponde auth_error; con «chiave-gettone» funziona solo il gettone
const http=require('http'),{WebSocketServer}=require('../programma/node_modules/ws');
const h=http.createServer((q,r)=>{const k=q.headers['xi-api-key'];if(k==='chiave-gettone'){r.end('{"token":"sutkn_1"}');}else{r.statusCode=401;r.end(JSON.stringify({detail:k==='chiave-permesso'?{status:'missing_permissions',message:'The API key you used is missing the permission speech_to_text to execute this operation.'}:{status:'invalid_api_key',message:'Invalid API key'}}));}}).listen(4801);
new WebSocketServer({server:h}).on('connection',(w,q)=>{if(!/token=sutkn_1/.test(q.url)){w.send(JSON.stringify({message_type:'auth_error',error:'You must be authenticated to use this endpoint.'}));return w.close();}
w.send('{"message_type":"session_started"}');w.on('message',d=>{if(JSON.parse(d).commit)w.send('{"message_type":"committed_transcript","text":"gloria a Dio"}');});});
