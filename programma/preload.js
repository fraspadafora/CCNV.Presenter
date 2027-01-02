'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('proietta', {
  /* percorso sul disco di un file scelto dall'utente: serve a usarlo dove si trova, senza copiarlo */
  pathFor: file => { try { return webUtils.getPathForFile(file) || ''; } catch (e) { return ''; } },
  displays: () => ipcRenderer.invoke('displays'),
  openOutput: id => ipcRenderer.invoke('output:open', id),
  closeOutput: () => ipcRenderer.invoke('output:close'),
  onDisplays: cb => { ipcRenderer.on('displays', () => { try { cb(); } catch (e) {} }); },
  /* uscita ASIO (solo Windows): il suono passa al motore audio di Proietta */
  asioState: () => ipcRenderer.invoke('asio:state'),
  asioList: () => ipcRenderer.invoke('asio:list'),
  asioOpen: dev => ipcRenderer.invoke('asio:open', dev),
  asioClose: () => ipcRenderer.invoke('asio:close'),
  asioTest: what => ipcRenderer.invoke('asio:test', what),
  onAsio: cb => { ipcRenderer.on('asio', (e, s) => { try { cb(s); } catch (_) {} }); },
  /* uscita NDI */
  ndiState: () => ipcRenderer.invoke('ndi:state'),
  avvioState: () => ipcRenderer.invoke('avvio:state'),
  avvioSet: k => ipcRenderer.invoke('avvio:set', k),
  avvioReport: r => ipcRenderer.send('avvio:report', r),
  ndiSet: c => ipcRenderer.invoke('ndi:set', c),
  onNdi: cb => { ipcRenderer.on('ndi', (e, s) => { try { cb(s); } catch (_) {} }); },
  onNdiSleep: cb => { ipcRenderer.on('ndi:riposo', (e, v) => { try { cb(v); } catch (_) {} }); },
  /* ingresso da Dante: livelli e registrazione per le prove */
  inState: () => ipcRenderer.invoke('in:state'),
  inList: () => ipcRenderer.invoke('in:list'),
  inSet: c => ipcRenderer.invoke('in:set', c),
  inRec: on => ipcRenderer.invoke('in:rec', on),
  inFolder: which => ipcRenderer.invoke('in:folder', which),
  onIn: cb => { ipcRenderer.on('in:state', (e, s) => { try { cb(s); } catch (_) {} }); },
  onInLev: cb => { ipcRenderer.on('in:lev', (e, s) => { try { cb(s); } catch (_) {} }); },
  inProg: p => ipcRenderer.invoke('in:prog', p || null),
  ytSink: (label, name) => ipcRenderer.invoke('yt:sink', String(label || ''), String(name || '')),
  sfState: () => ipcRenderer.invoke('sf:state'),
  sfSet: on => ipcRenderer.invoke('sf:set', !!on),
  sfSong: s => ipcRenderer.invoke('sf:song', s),
  onSf: cb => { ipcRenderer.on('sf:state', (e, s) => { try { cb(s); } catch (_) {} }); },
  sgState: () => ipcRenderer.invoke('sg:state'),
  sgSet: on => ipcRenderer.invoke('sg:set', !!on),
  sgBoot: v => ipcRenderer.invoke('sg:boot', !!v),
  elState: () => ipcRenderer.invoke('el:state'),
  elSet: v => ipcRenderer.invoke('el:set', !!v),
  elKey: k => ipcRenderer.invoke('el:key', String(k || '')),
  elTest: () => ipcRenderer.invoke('el:test'),
  onEl: cb => { ipcRenderer.on('el:state', (e, s) => { try { cb(s); } catch (_) {} }); },
  sgVers: v => ipcRenderer.invoke('sg:vers', !!v),
  sgNoVerse: () => ipcRenderer.invoke('sg:noverse'),
  sgReject: id => ipcRenderer.invoke('sg:reject', String(id)),
  sgScaletta: ids => ipcRenderer.invoke('sg:scaletta', ids),
  onSg: cb => { ipcRenderer.on('sg:state', (e, s) => { try { cb(s); } catch (_) {} }); },
  /* aggiornamento del programma */
  updState: () => ipcRenderer.invoke('upd:state'),
  updCheck: () => ipcRenderer.invoke('upd:check'),
  updDownload: () => ipcRenderer.invoke('upd:download'),
  updFile: () => ipcRenderer.invoke('upd:file'),
  updDiscard: () => ipcRenderer.invoke('upd:discard'),
  updRestart: mode => ipcRenderer.invoke('upd:restart', mode),
  onUpd: cb => { ipcRenderer.on('upd', (e, s) => { try { cb(s); } catch (_) {} }); }
});

/* la pagina consegna qui il canale del suono; lo giro al processo principale senza passare dalla pagina */
window.addEventListener('message', e => {
  if (e.source !== window || !e.data || !e.ports || !e.ports[0]) return;
  if (e.data.proiettaAsio === 1) ipcRenderer.postMessage('asio:port', null, [e.ports[0]]);
  else if (e.data.proiettaNdi === 1) ipcRenderer.postMessage('ndi:port', null, [e.ports[0]]);
});
