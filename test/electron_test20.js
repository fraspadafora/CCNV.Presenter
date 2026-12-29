/* 0.16: strofa in risalto con voce vera sul canale finto: monitor, uscita, dissolvenza, spegnimento, «togli testo». */
const fs = require('fs'), path = require('path');
module.exports = function (t) {
  const R = { linea: [] }, wc = t.regia.webContents, js = c => { R.ultimo = c.slice(0, 80); return wc.executeJavaScript(c, true); }, wait = ms => new Promise(r => setTimeout(r, ms));
  const done = () => { console.log('RISULTATO ' + JSON.stringify(R)); t.app.exit(0); };
  setTimeout(() => { R.timeout = true; done(); }, +process.env.T_MAX || 400000);
  const HL = "(()=>{const l=document.querySelector('.mon .st-box:not(.leaving) .st-lines');if(!l)return null;const i=[...l.children].findIndex(p=>p.classList.contains('hl-on'));return l.classList.contains('hl')?i:-1;})()";
  wc.once('did-finish-load', async () => {
    try {
      await wait(4000); R.righe = await js("document.querySelectorAll(\".sec--lib .row\").length");
      await js("(()=>{const q=document.querySelector('#lib-q');q.value=" + JSON.stringify(process.env.T_CANTO) + ";q.dispatchEvent(new Event('input'));})()"); await wait(500);
      await js("[...document.querySelectorAll('.sec--lib .list .row')].find(r=>r.querySelector('.t').textContent.startsWith(" + JSON.stringify(process.env.T_CANTO) + ")).querySelector('.row-main').click()"); await wait(500);
      R.titolo = await js("document.querySelector('.item-h h1').textContent"); R.nascosta = await js("document.querySelector('.sfbar').hidden");
      await js("document.querySelector('.grid .thumb').click()"); const t0 = Date.now(); await wait(1500);
      if (process.env.T_USCITA) { try { const d = t.displays(); t.openOutput(d[0].id); } catch (e) { R.usc = String(e); } await wait(2500); }
      R.barra = await js("document.querySelector('.sfbar').innerText"); R.stato = t.segui.view(); R.ingresso = t.inp.state.open;
      const sec = +process.env.T_SEC || 120; let prev; const ms = [];
      let shot = 0;
      while ((Date.now() - t0) / 1000 < sec) {
        await wait(250); const h = await js(HL), s = Math.round((Date.now() - t0) / 100) / 10;
        if (h !== prev) { R.linea.push([s, h, await js("document.querySelector('.sfbar p').textContent")]); prev = h;
          if (h >= 0 && shot < 2) { shot++; await wait(2600); fs.writeFileSync(process.env.T_SHOT + shot + '.png', (await wc.capturePage()).toPNG()); if (t.getOut()) { const w = t.getOut().webContents; R['sala' + shot] = await w.executeJavaScript("(()=>{const l=document.querySelector('.stage .st-box:not(.leaving) .st-lines');return l?[l.className,[...l.children].map(p=>getComputedStyle(p).opacity)]:null;})()"); fs.writeFileSync(process.env.T_SHOT + 'sala' + shot + '.png', (await w.capturePage()).toPNG()); }
            R['opacita' + shot] = await js("[...document.querySelectorAll('.mon .st-blk')].map(p=>getComputedStyle(p).opacity)"); } }
      }
      const st = t.segui.stats(); R.tempi = { n: st.n, media: Math.round(st.tot / st.n), max: st.max, accesa: st.lit / st.on };
      R.carico = t.loadTick();
      await js("[...document.querySelectorAll('.clear .btn')][0].click()"); await wait(700);
      R.togliTesto = { barra: await js("document.querySelector('.sfbar').hidden"), v: t.segui.view() };
      await js("document.querySelector('.grid .thumb').click()"); await wait(700);
      await js("document.querySelector('#sf-on').click()"); await wait(800);
      R.spenta = { txt: await js("document.querySelector('.sfbar').innerText"), hl: await js(HL), v: t.segui.view() };
      await js("document.querySelector('#tab-ingressi').click()"); await wait(500); R.pannello = await js("[...document.querySelectorAll('.sg-box')].map(b=>b.innerText).pop()");
    } catch (e) { R.errore = String(e && e.stack || e); }
    done();
  });
};
