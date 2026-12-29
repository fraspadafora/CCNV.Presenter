/* 0.16.1: più registrazioni programmate, a date scelte: aggiungi, annulla, passa alla successiva, si ferma a fine elenco. */
const fs = require('fs'), path = require('path');
module.exports = function (t) {
  const R = {}, wc = t.regia.webContents, js = c => { R.ultimo = c.slice(0, 80); return wc.executeJavaScript(c, true); }, wait = ms => new Promise(r => setTimeout(r, ms)), D = f => path.join(process.env.PROIETTA_HOME, 'dati', f);
  const rd = f => { try { return JSON.parse(fs.readFileSync(D(f), 'utf8')); } catch (e) { return null; } }, st = () => { const a = rd('registrazione-programmata.json'), b = rd('registrazioni-prossime.json'); return [a && a.data + ' ' + a.stato, (b || []).map(x => x.data)]; };
  const p = n => String(n).padStart(2, '0'), day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }, hm = m => { const x = new Date(Date.now() + m * 60000); return p(x.getHours()) + ':' + p(x.getMinutes()); };
  const add = (d, a, b) => js("window.proietta.inProg({data:'" + d + "',dalle:'" + a + "',alle:'" + b + "'}).then(()=>1)"), ui = () => js("[...document.querySelectorAll('.in-auto,#in-prog-ult')].map(x=>x.innerText.replace(/\\n+/g,' '))");
  const done = () => { console.log('RISULTATO ' + JSON.stringify(R)); t.app.exit(0); };
  setTimeout(() => { R.timeout = true; done(); }, 90000);
  wc.once('did-finish-load', async () => {
    try {
      await wait(4500); await js("document.querySelector('#tab-ingressi').click()"); await wait(2000);
      R.avvio = st(); R.uiAvvio = await ui();
      const sc = await wc.capturePage(); fs.writeFileSync(process.env.T_SHOT, sc.toPNG());
      // una finestra adesso, più vicina delle altre: passa davanti
      await add(day(0), hm(-1), hm(2)); await wait(1500); await t.autoTick(); await wait(1200); R.oggi = st(); R.registra = [!!t.inp.rec.on, !!t.inp.rec.auto]; R.uiOggi = (await ui()).slice(0, 3);
      // durante la registrazione aggiungo una data e ne tolgo un'altra
      await add(day(2), '10:00', '11:00'); await wait(300); R.aggiunta = st();
      await js("window.proietta.inProg({togli:'" + (rd('registrazioni-prossime.json').pop() || {}).data + "'}).then(()=>1)"); await wait(300); R.tolta = st();
      // la fermo a mano: oggi non riparte, si passa alla prossima
      await js("window.proietta.inRec(false).then(()=>1)"); await wait(300); await t.autoTick(); await wait(300); await t.autoTick(); await wait(300); R.fermata = st(); R.ancora = !!t.inp.rec.on; R.uiFermata = (await ui()).filter(x => /Ultima|programmata:/.test(x));
      // finestra finita: fatta/saltata e avanti
      await add(day(0), hm(-3), hm(-1)); await wait(300); await t.autoTick(); await wait(300); R.passata = st();
      while ((rd('registrazione-programmata.json') || {}).stato === 'in attesa') { await js("window.proietta.inProg(null).then(()=>1)"); await wait(200); await t.autoTick(); await wait(200); }
      R.fine = st(); R.uiFine = await ui(); await t.autoTick(); R.dopo = [st(), !!t.inp.rec.on];
    } catch (e) { R.errore = String(e && e.stack || e); }
    done();
  });
};
