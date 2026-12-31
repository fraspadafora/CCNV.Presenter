/* 0.16.4: menu del tasto destro nei campi di testo. */
const { Menu, clipboard } = require('electron');
module.exports = function (t) {
  const R = {}, wc = t.regia.webContents, js = c => wc.executeJavaScript(c, true), wait = ms => new Promise(r => setTimeout(r, ms)), done = () => { console.log('RISULTATO ' + JSON.stringify(R)); t.app.exit(0); };
  let menu = null; Menu.prototype.popup = function () { menu = this; };
  setTimeout(() => { R.timeout = true; done(); }, 40000);
  const destro = async s => { menu = null; const p = await js("(()=>{const r=document.querySelector('" + s + "').getBoundingClientRect();return[Math.round(r.x+20),Math.round(r.y+r.height/2)]})()"); for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type: type, x: p[0], y: p[1], button: 'right', clickCount: 1 }); await wait(500); return menu && menu.items.filter(i => i.label).map(i => i.label + (i.enabled ? '' : ' (spento)')); };
  const premi = async l => { menu.items.find(i => i.label === l).click(); await wait(400); };
  wc.once('did-finish-load', async () => {
    try {
      await wait(4000); t.regia.focus(); wc.focus();
      await js("[...document.querySelectorAll('.pl-add .btn')].find(b=>/YouTube/.test(b.textContent)).click()"); await wait(500);
      clipboard.writeText('https://www.youtube.com/watch?v=abcdefghijk');
      R.campo = await destro('#yt-url'); await premi('Incolla'); R.incollato = await js("document.querySelector('#yt-url').value");
      await destro('#yt-url'); await premi('Seleziona tutto'); R.selezionato = await destro('#yt-url'); await premi('Taglia'); R.dopoTaglia = [await js("document.querySelector('#yt-url').value"), await clipboard.readText()];
      R.fuori = await destro('#yt-h');
    } catch (e) { R.errore = String(e && e.stack || e); }
    done();
  });
};
