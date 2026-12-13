/* 0.11: suggeritore con voce vera sul canale finto, registrazione automatica, stato.json. */
const fs = require('fs'), path = require('path');
module.exports = function (t) {
  const R = {}, wc = t.regia.webContents, js = c => { R.ultimo = c.slice(0, 80); return wc.executeJavaScript(c, true); }, wait = ms => new Promise(r => setTimeout(r, ms));
  const done = () => { console.log('RISULTATO ' + JSON.stringify(R)); t.app.exit(0); };
  setTimeout(() => { R.timeout = true; done(); }, +process.env.T_MAX || 200000);
  wc.once('did-finish-load', async () => {
    try {
      await wait(1500);
      await js("document.querySelector('#tab-ingressi').click()"); await wait(2500);
      R.scelta = await js("document.querySelector('#in-dev').value");
      await js("document.querySelector('#sg-on').click()"); await wait(3000);       // accende anche l'ascolto
      R.statoSg = await js("document.querySelector('#sg-st').textContent");
      R.pill = await js("(document.querySelector('.pill.sgp')||{}).textContent");
      // registrazione automatica: finestra adesso
      const d = new Date(), p = n => String(n).padStart(2, '0'), hm = m => { const x = new Date(Date.now() + m * 60000); return p(x.getHours()) + ':' + p(x.getMinutes()); };
      const oggi = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
      await js("window.proietta.inProg({data:'" + oggi + "',dalle:'" + hm(-1) + "',alle:'" + hm(3) + "'})"); await wait(500);
      await t.autoTick(); await wait(1000);
      R.auto = { on: !!t.inp.rec.on, auto: !!t.inp.rec.auto };
      R.progInCorso = await js("(document.querySelector('#in-prog')||{}).textContent");
      R.recInfo = await js("document.querySelector('.in-box .bar .note[role=status]') ? document.querySelector('.in-box .bar .note[role=status]').textContent : ''");
      // aspetto la proposta
      let ok = false;
      for (let i = 0; i < 30 && !ok; i++) { await wait(4000); ok = await js("!document.querySelector('.sg').hidden"); }
      R.proposta = await js("document.querySelector('.sg').innerText");
      R.sentito = await js("(document.querySelector('#sg-heard')||{}).textContent");
      R.stato = JSON.parse(fs.readFileSync(path.join(process.env.PROIETTA_HOME, 'dati', 'registrazioni', 'stato.json'), 'utf8'));
      const sc = await wc.capturePage(); fs.writeFileSync(process.env.T_SHOT, sc.toPNG());
      const n0 = await js("document.querySelectorAll('.sec--pl .row').length");
      wc.sendInputEvent({ type: 'keyDown', keyCode: 's' }); wc.sendInputEvent({ type: 'char', keyCode: 's' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 's' });
      await wait(800);
      R.dopoS = { aggiunti: (await js("document.querySelectorAll('.sec--pl .row').length")) - n0, fascia: await js("document.querySelector('.sg').hidden"), titolo: await js("document.querySelector('.item-h h1')&&document.querySelector('.item-h h1').textContent"),
        evidenziata: await js("[...document.querySelectorAll('.row.sg-row')].map(r=>r.innerText.replace(/\\n/g,' '))") };
      const sc2 = await wc.capturePage(); fs.writeFileSync(process.env.T_SHOT2, sc2.toPNG());
      // fine della finestra automatica
      await js("window.proietta.inProg({data:'" + oggi + "',dalle:'" + hm(-3) + "',alle:'" + hm(-1) + "'})"); await wait(500);
      await t.autoTick(); await wait(1000);
      R.autoFine = { on: !!t.inp.rec.on, last: t.inp.rec.last, file: JSON.parse(fs.readFileSync(path.join(process.env.PROIETTA_HOME, 'dati', 'registrazione-programmata.json'), 'utf8')) };
      R.progUI = await js("[...document.querySelectorAll('.in-auto, .in-auto + .note')].map(x=>x.innerText).join(' | ')");
      await js("document.querySelector('#sg-on').click()"); await wait(1500);
      R.spento = { pill: await js("!!document.querySelector('.pill.sgp')"), fascia: await js("document.querySelector('.sg').hidden") };
    } catch (e) { R.errore = String(e && e.stack || e); }
    done();
  });
};
