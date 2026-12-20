/* 0.14.8: «Accendi il suggeritore all'avvio di Proietta». Prima esecuzione: spunta la casella; seconda (T_FASE=2): deve partire acceso. */
const fs = require('fs'), path = require('path');
module.exports = function (t) {
  const R = { fase: process.env.T_FASE || '1' }, wc = t.regia.webContents, js = c => wc.executeJavaScript(c, true), wait = ms => new Promise(r => setTimeout(r, ms));
  const done = () => { console.log('RISULTATO ' + JSON.stringify(R)); t.app.exit(0); };
  setTimeout(() => { R.timeout = true; done(); }, 60000);
  const file = path.join(process.env.PROIETTA_HOME, 'dati', 'suggeritore.json');
  wc.once('did-finish-load', async () => {
    try {
      await wait(4500);
      await js("document.querySelector('#tab-ingressi').click()"); await wait(1500);
      R.casella = await js("(()=>{const c=document.querySelector('#sg-boot'); return c?c.checked:null;})()");
      R.acceso = await js("document.querySelector('#sg-on').getAttribute('aria-pressed')");
      if (R.fase === '1') {
        await js("document.querySelector('#sg-boot').click()"); await wait(800);
        R.file = JSON.parse(fs.readFileSync(file, 'utf8'));
        R.accesoDopo = await js("document.querySelector('#sg-on').getAttribute('aria-pressed')");
      } else {
        R.stato = t.sugg.view().status;
        await js("document.querySelector('#sg-boot').click()"); await wait(800);
        R.file = JSON.parse(fs.readFileSync(file, 'utf8'));
        R.ancoraAcceso = await js("document.querySelector('#sg-on').getAttribute('aria-pressed')");
      }
    } catch (e) { R.errore = String(e && e.stack || e); }
    done();
  });
};
