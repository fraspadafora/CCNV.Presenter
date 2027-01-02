/* 0.19: ElevenLabs in parallelo (server finto): chiave, prova, proposta, caduta della rete, crediti finiti; il locale va avanti. */
const fs = require('fs');
module.exports = function (t) {
  const R = { linea: [] }, wc = t.regia.webContents, js = c => { R.ultimo = c.slice(0, 90); return wc.executeJavaScript(c, true); }, wait = ms => new Promise(r => setTimeout(r, ms)), done = () => { console.log('RISULTATO ' + JSON.stringify(R)); t.app.exit(0); };
  setTimeout(() => { R.timeout = true; done(); }, 150000); const tx = id => js("document.getElementById('" + id + "').textContent");
  wc.once('did-finish-load', async () => {
    try {
      await wait(3000); await js("document.querySelector('#tab-ingressi').click()"); await wait(500);
      R.vuoto = [await tx('el-st'), await js("document.querySelector('#el-on').disabled")];
      const put = k => js("document.querySelector('#el-key').value='" + k + "';document.querySelector('#el-save').click()");
      await put('chiave-sbagliata'); await wait(400); await js("document.querySelector('#el-test').click()"); await wait(1500); R.sbagliata = await tx('el-prova');
      await put('chiave-buona'); await wait(400); await js("document.querySelector('#el-test').click()"); await wait(8000); R.buona = await tx('el-prova');
      R.file = fs.readFileSync(process.env.PROIETTA_HOME + '/dati/elevenlabs.json', 'utf8').replace(/"key":"[^"]{20,}"/, '"key":"<cifrata>"');
      await js("window.proietta.sgSet(true).then(()=>1)"); await js("document.querySelector('#el-on').click()");
      const t0 = Date.now(), T = () => Math.round((Date.now() - t0) / 1000); let a = '';
      while (T() < 85) { await wait(500); const v = t.el.view(), s = v.status + ' | ' + v.msg + ' | ' + v.song + ' | locale: ' + ((t.sugg.view().song || {}).title || ''); if (s !== a) { a = s; R.linea.push([T(), s]); }
        if (T() === 40 && !R.foto) { R.foto = 1; await js("document.querySelector('#el-box').scrollIntoView()"); await wait(300); fs.writeFileSync('/tmp/v26.png', (await wc.capturePage()).toPNG()); }
        if (T() === 70) fs.writeFileSync('/tmp/quota', '1'); }
      R.fine = [await tx('el-st'), t.sugg.view().status];
    } catch (e) { R.errore = String(e && e.stack || e); }
    done();
  });
};
