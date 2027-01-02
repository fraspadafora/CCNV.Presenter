/* Prova di perdita di memoria: ingresso Dante, suggeritore, versetti in onda e lettura seguita, proiettore aperto; misura ogni processo. */
const fs = require('fs');
module.exports = function (t) {
  const wc = t.regia.webContents, js = c => wc.executeJavaScript(c, true), wait = ms => new Promise(r => setTimeout(r, ms)), N = +process.env.T_GIRI || 16, H = {};
  const read = () => t.app.getAppMetrics().forEach(p => { let a = 0; try { const s = fs.readFileSync('/proc/' + p.pid + '/smaps_rollup', 'utf8'); a = +/Anonymous:\s+(\d+)/.exec(s)[1] + (+(/Swap:\s+(\d+)/.exec(s) || [0, 0])[1]); } catch (e) {} const k = (p.name || p.type) + ':' + p.pid; (H[k] = H[k] || []).push(Math.round(a / 1024)); });
  wc.once('did-finish-load', async () => {
    await wait(4000); await js("window.proietta.sgSet(true).then(()=>1)"); t.openOutput(t.displays()[0].id); let onda = 0;
    const iv = setInterval(async () => { try { if (!onda && await js("(()=>{const b=document.querySelector('#vs-live');if(b){b.click();return 1}return 0})()")) onda = 1; } catch (e) {} }, 1000);
    for (let i = 0; i < N; i++) { await wait(30000); read(); }
    clearInterval(iv); console.log('RISULTATO ' + JSON.stringify({ onda: onda, H: H, s: t.sugg.stats(), f: t.segui.stats() })); t.app.exit(0);
  });
};
