const fs = require('fs');
const OUT = '/tmp/upd/risultati.txt';
const say = (...a) => fs.appendFileSync(OUT, a.join(' ') + '\n');
module.exports = function ({ app, regia, upd }) {
  const js = c => regia.webContents.executeJavaScript(c);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const txt = () => js("(document.querySelector('.upd')||{}).innerText||''");
  const pill = () => js("(document.querySelector('.pill--upd')||{}).textContent||''");
  const shot = async n => { const img = await regia.webContents.capturePage(); fs.writeFileSync('/tmp/upd/' + n + '.png', img.toPNG()); };
  regia.webContents.once('did-finish-load', async () => {
    try {
      await wait(2500);
      const st = upd.state();
      const phase = st.current === '0.8.1' && !st.previous ? 1 : st.current === '0.9' ? 2 : 3;
      say('--- avvio, fase', phase, '| stato', JSON.stringify({ current: st.current, previous: st.previous, staged: st.staged, writable: st.writable }));
      say('canto conservato:', fs.readFileSync('/tmp/upd/pkg/Proietta-linux-x64/dati/archivio/lib.json', 'utf8').includes('Canto da conservare'));
      await js("document.getElementById('tab-programma').click()"); await wait(300);
      if (phase === 1) {
        await wait(8000);                                   // controllo automatico all'avvio
        say('pill:', await pill()); say('pannello:', (await txt()).replace(/\n+/g, ' | '));
        await shot('1-disponibile');
        await js("document.getElementById('upd-download').click()"); await wait(4000);
        say('dopo scarico:', (await txt()).replace(/\n+/g, ' | '), '| cartelle', fs.readdirSync('/tmp/upd/pkg/Proietta-linux-x64').join(','));
        await shot('2-pronto');
        await js("document.getElementById('upd-restart').click()");
      } else if (phase === 2) {
        say('pannello:', (await txt()).replace(/\n+/g, ' | '), '| pill:', await pill());
        await shot('3-aggiornato');
        await js("document.getElementById('upd-back').click()"); await wait(200);
        await js("document.getElementById('upd-back').click()");
      } else {
        say('pannello:', (await txt()).replace(/\n+/g, ' | '), '| cartelle', fs.readdirSync('/tmp/upd/pkg/Proietta-linux-x64').join(','));
        say('FINE'); setTimeout(() => app.quit(), 500);
      }
    } catch (e) { say('ERRORE', e.stack); app.quit(); }
  });
};
