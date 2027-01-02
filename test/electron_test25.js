/* 0.18: versetti riconosciuti durante la predica (voce vera su un canale «pastore» finto) e lettura seguita frase per frase. */
const fs = require('fs');
module.exports = function (t) {
  const R = { linea: [] }, wc = t.regia.webContents, js = c => { R.ultimo = c.slice(0, 90); return wc.executeJavaScript(c, true); }, wait = ms => new Promise(r => setTimeout(r, ms)), done = () => { console.log('RISULTATO ' + JSON.stringify(R)); t.app.exit(0); };
  setTimeout(() => { R.timeout = true; done(); }, +process.env.T_MAX || 150000);
  const SG = "(()=>{const s=document.querySelector('.sg');return s.hidden?'':s.innerText.replace(/\\n+/g,' | ');})()", HL = "(()=>{const l=document.querySelector('.mon .st-box:not(.leaving) .st-lines');if(!l)return null;const x=l.querySelector('.st-fr.hl-on');return l.classList.contains('hl')&&x?x.textContent.trim():'';})()";
  wc.once('did-finish-load', async () => {
    try {
      await wait(3500); await js("document.querySelector('#tab-ingressi').click()"); await wait(500); R.casella = await js("document.querySelector('#sg-vers').checked"); R.acceso = await js("window.proietta.sgSet(true).then(v=>v.status)");
      const t0 = Date.now(), T = () => Math.round((Date.now() - t0) / 100) / 10; let prop = '', onda = 0, a = null, b = null;
      while (T() < (+process.env.T_SEC || 85)) {
        await wait(250); const s = await js(SG); if (s !== prop) { R.linea.push([T(), 'PROPOSTA', s]); prop = s; if (s && !R.foto1) { R.foto1 = 1; fs.writeFileSync(process.env.T_SHOT + '1.png', (await wc.capturePage()).toPNG()); } }
        if (s && !onda && new RegExp(process.env.T_REF||'Isaia 51:1').test(s)) { await js("document.querySelector('#vs-live').click()"); onda = T(); R.onda = [onda, await js("document.querySelector('.item-h h1').textContent"), await js("document.querySelectorAll('.grid .thumb').length")]; t.openOutput(t.displays()[0].id); }
        if (onda) { if (/premi Avanti/.test(await js("document.querySelector('.sfbar').innerText"))) { R.linea.push([T(), 'AVANTI', await js("document.querySelector('.sfbar').innerText.replace(/\\n+/g,' | ')")]); await js("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))"); await wait(300); R.linea.push([T(), 'DOPO', await js(HL)]); }
          const h = await js(HL); if (h !== a) { a = h; R.linea.push([T(), 'FRASE', h, await js("document.querySelector('.sfbar').innerText.replace(/\\n+/g,' | ')")]); if (h && !R.foto2) { R.foto2 = 1; await wait(1500); fs.writeFileSync(process.env.T_SHOT + '2.png', (await wc.capturePage()).toPNG()); R.sala = await t.getOut().webContents.executeJavaScript("[...document.querySelectorAll('.stage .st-box:not(.leaving) .st-fr')].map(x=>getComputedStyle(x).opacity)"); } } }
      }
      R.tempi = t.sugg.stats(); R.strofa = t.segui.stats();
      await js("window.proietta.sgVers(false).then(()=>1)"); await wait(300); R.spento = [await js(SG), t.sugg.view().verse, t.sugg.view().vers];
    } catch (e) { R.errore = String(e && e.stack || e); }
    done();
  });
};
