'use strict';
/* Processo audio di Proietta: tiene il motore ASIO separato dalle finestre.
   Se il driver si blocca o va in crash, si ferma solo questo processo e Proietta lo riavvia. */
const { Worker } = require('worker_threads');
const path = require('path');

let worker = null;
function engine() {
  if (worker) return worker;
  worker = new Worker(path.join(__dirname, 'asio-worker.js'), {
    workerData: {
      dir: process.env.PROIETTA_ASIO_DIR || '',
      api: process.env.PROIETTA_ASIO_API || 'WINDOWS_ASIO',
      fake: !!process.env.PROIETTA_ASIO_FAKE,
      fakeNoAsio: !!process.env.PROIETTA_ASIO_FAKE_NOASIO, fakeVoice: process.env.PROIETTA_ASIO_FAKE_VOICE || '', fakeVoiceAt: +process.env.PROIETTA_ASIO_FAKE_VOICE_AT || 0,
      speed: +process.env.PROIETTA_ASIO_FAKE_SPEED || 1,
      wav: process.env.PROIETTA_ASIO_FAKE_WAV || ''
    }
  });
  worker.on('message', m => process.parentPort.postMessage(m));
  worker.on('error', e => process.parentPort.postMessage({ t: 'error', msg: 'Il motore audio si è fermato per un errore.', raw: String((e && e.stack) || e) }));
  worker.on('exit', code => process.exit(code || 1));
  return worker;
}

process.parentPort.on('message', e => {
  const m = e.data;
  if (m && m.t === 'src') {
    const port = e.ports && e.ports[0];
    if (!port) return;
    const id = String(m.id);
    port.on('message', ev => {
      const d = ev.data;
      if (d && (d instanceof Float32Array || d instanceof ArrayBuffer || ArrayBuffer.isView(d))) engine().postMessage({ t: 'pcm', id: id, buf: d });
    });
    port.on('close', () => engine().postMessage({ t: 'end', id: id }));
    port.start();
    return;
  }
  engine().postMessage(m);
});
