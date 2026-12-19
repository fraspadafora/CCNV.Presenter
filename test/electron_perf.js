/* Misura del carico mentre un video 1080p è in onda: CPU per processo (regia, proiettore, pagina NDI, GPU, principale). */
const fs = require('fs');
module.exports = function (t) {
  const { app, webContents, screen } = require('electron');
  const R = {}, wc = t.regia.webContents, js = (w, c) => w.executeJavaScript(c, true), wait = ms => new Promise(r => setTimeout(r, ms));
  const done = () => { console.log('RISULTATO ' + JSON.stringify(R)); t.app.exit(0); };
  setTimeout(() => { R.timeout = true; done(); }, 120000);
  function label(pid, type) {
    for (const w of webContents.getAllWebContents()) {
      if (w.getOSProcessId() !== pid) continue;
      const u = w.getURL();
      if (/ndi=schermo/.test(u)) return 'pagina NDI';
      if (/main=1/.test(u)) return 'proiettore';
      if (w === wc) return 'regia';
      return 'altra pagina';
    }
    return type === 'Browser' ? 'principale (con thread NDI)' : type;
  }
  const snap = () => { const m = {}; app.getAppMetrics().forEach(p => { m[p.pid] = { type: p.type, cpu: p.cpu.cumulativeCPUUsage || 0 }; }); return m; };
  wc.once('did-finish-load', async () => {
    try {
      await wait(1500);
      const dbg = wc.debugger; dbg.attach('1.3');
      const setFiles = async (sel, files) => { const doc = await dbg.sendCommand('DOM.getDocument'); const q = await dbg.sendCommand('DOM.querySelector', { nodeId: doc.root.nodeId, selector: sel }); await dbg.sendCommand('DOM.setFileInputFiles', { nodeId: q.nodeId, files: files }); };
      const ndiOn = process.env.PERF_NDI === '1';
      await js(wc, "window.proietta.ndiSet({schermo:" + ndiOn + ",testo:false,audio:" + ndiOn + ",nome:'Prova',fps:30})"); await wait(2500);
      R.ndi = Object.keys(t.ndi.wins);
      if (process.env.PERF_OUT === '1') { t.openOutput(screen.getPrimaryDisplay().id); await wait(2000); }
      await setFiles('#pl-media', [process.env.T_VIDEO]); await wait(1500);
      await js(wc, "document.querySelector('.media .btn--cue').click()"); await wait(6000);
      R.video = await js(wc, "(()=>{const v=document.querySelector('.mon video'); return v?{paused:v.paused,t:+v.currentTime.toFixed(1)}:null})()");
      const a = snap(), t0 = Date.now(); await wait(15000); const b = snap(), sec = (Date.now() - t0) / 1000;
      const by = {}; let tot = 0;
      Object.keys(b).forEach(pid => { const d = (b[pid].cpu - ((a[pid] || {}).cpu || 0)) / sec * 100; const l = label(+pid, b[pid].type); by[l] = Math.round(((by[l] || 0) + d) * 10) / 10; tot += d; });
      R.cpu = by; R.totale = Math.round(tot * 10) / 10;
      R.ndiStat = (t.ndi.sources || []).map(s => ({ sent: s.sent, w: s.w, h: s.h }));
    } catch (e) { R.errore = String(e && e.stack || e); }
    done();
  });
};
