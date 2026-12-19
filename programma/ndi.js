'use strict';
/* Collegamento alla libreria NDI (NDI 6 o 5) senza compilare nulla: la libreria si carica con koffi.
   La libreria non è inclusa in Proietta: si installa con NDI Tools (gratuito), che la mette
   nella cartella indicata da NDI_RUNTIME_DIR_V6. */
const path = require('path');
const fs = require('fs');

let koffi = null;
try { koffi = require('koffi'); } catch (e) { koffi = null; }

const FOURCC = s => s.charCodeAt(0) | (s.charCodeAt(1) << 8) | (s.charCodeAt(2) << 16) | (s.charCodeAt(3) << 24);
const BGRA = FOURCC('BGRA') >>> 0, BGRX = FOURCC('BGRX') >>> 0;
const PROGRESSIVE = 1;
const SYNTH = 9223372036854775807n;           // NDIlib_send_timecode_synthesize

function candidates(extra) {
  const out = [];
  const add = p => { if (p && out.indexOf(p) < 0) out.push(p); };
  (extra || []).forEach(add);
  const names = process.platform === 'win32' ? ['Processing.NDI.Lib.x64.dll']
    : process.platform === 'darwin' ? ['libndi.dylib'] : ['libndi.so.6', 'libndi.so.5', 'libndi.so'];
  ['NDI_RUNTIME_DIR_V6', 'NDI_RUNTIME_DIR_V5'].forEach(v => { if (process.env[v]) names.forEach(n => add(path.join(process.env[v], n))); });
  if (process.platform === 'win32') {
    ['C:\\Program Files\\NDI\\NDI 6 Runtime\\v6', 'C:\\Program Files\\NDI\\NDI 6 Tools\\Runtime', 'C:\\Program Files\\NDI\\NDI 5 Runtime\\v5']
      .forEach(d => names.forEach(n => add(path.join(d, n))));
  } else if (process.platform === 'darwin') {
    ['/usr/local/lib', '/Library/NDI SDK for Apple/lib/macOS', '/Library/NDI 6 SDK/lib/macOS'].forEach(d => add(path.join(d, 'libndi.dylib')));
  } else {
    ['/usr/lib', '/usr/local/lib', '/usr/lib/x86_64-linux-gnu'].forEach(d => names.forEach(n => add(path.join(d, n))));
  }
  return out;
}

let api = null, loadErr = '', loadedFrom = '';
function load(extra) {
  if (api) return api;
  if (!koffi) { loadErr = 'manca il componente koffi'; return null; }
  for (const p of candidates(extra)) {
    if (path.isAbsolute(p) && !fs.existsSync(p)) continue;
    let lib;
    try { lib = koffi.load(p); } catch (e) { loadErr = String(e && e.message || e); continue; }
    try {
      const SendCreate = koffi.struct({ p_ndi_name: 'const char *', p_groups: 'const char *', clock_video: 'bool', clock_audio: 'bool' });
      const Video = koffi.struct({
        xres: 'int', yres: 'int', FourCC: 'uint32_t', frame_rate_N: 'int', frame_rate_D: 'int',
        picture_aspect_ratio: 'float', frame_format_type: 'int', timecode: 'int64_t',
        p_data: 'void *', line_stride_in_bytes: 'int', p_metadata: 'const char *', timestamp: 'int64_t'
      });
      const Audio = koffi.struct({
        sample_rate: 'int', no_channels: 'int', no_samples: 'int', timecode: 'int64_t',
        p_data: 'void *', channel_stride_in_bytes: 'int', p_metadata: 'const char *', timestamp: 'int64_t'
      });
      api = {
        initialize: lib.func('NDIlib_initialize', 'bool', []),
        create: lib.func('NDIlib_send_create', 'void *', [koffi.pointer(SendCreate)]),
        destroy: lib.func('NDIlib_send_destroy', 'void', ['void *']),
        video: lib.func('NDIlib_send_send_video_v2', 'void', ['void *', koffi.pointer(Video)]),
        audio: lib.func('NDIlib_send_send_audio_v2', 'void', ['void *', koffi.pointer(Audio)]),
        connections: lib.func('NDIlib_send_get_no_connections', 'int', ['void *', 'uint32_t']),
        version: lib.func('NDIlib_version', 'const char *', [])
      };
      if (!api.initialize()) { loadErr = 'la libreria NDI non parte su questo processore'; api = null; continue; }
      loadedFrom = p;
      return api;
    } catch (e) { loadErr = String(e && e.message || e); api = null; }
  }
  if (!loadErr) loadErr = 'libreria NDI non trovata';
  return null;
}

/* Un mittente NDI: video BGRA (con o senza alfa) e audio float a canali separati. */
class Sender {
  constructor(name, opts) {
    const A = load(opts && opts.libs);
    if (!A) throw new Error(loadErr);
    this.A = A;
    this.h = A.create({ p_ndi_name: name, p_groups: null, clock_video: !!(opts && opts.clockVideo), clock_audio: false });
    if (!this.h) throw new Error('NDI non ha creato la sorgente "' + name + '"');
    this.name = name;
  }
  video(buf, w, h, alpha, fpsN, fpsD, stride) {
    if (!this.h) return;
    this.A.video(this.h, {
      xres: w, yres: h, FourCC: alpha ? BGRA : BGRX, frame_rate_N: fpsN, frame_rate_D: fpsD || 1,
      picture_aspect_ratio: w / h, frame_format_type: PROGRESSIVE, timecode: SYNTH,
      p_data: buf, line_stride_in_bytes: stride || w * 4, p_metadata: null, timestamp: 0n
    });
  }
  audio(planar, channels, samples, rate) {
    if (!this.h) return;
    this.A.audio(this.h, {
      sample_rate: rate, no_channels: channels, no_samples: samples, timecode: SYNTH,
      p_data: planar, channel_stride_in_bytes: samples * 4, p_metadata: null, timestamp: 0n
    });
  }
  connections() { return this.h ? this.A.connections(this.h, 0) : 0; }
  destroy() { if (this.h) { try { this.A.destroy(this.h); } catch (e) {} this.h = null; } }
}

module.exports = {
  load, Sender,
  available: () => !!load(),
  error: () => loadErr,
  from: () => loadedFrom,
  version: () => { const A = load(); try { return A ? A.version() : ''; } catch (e) { return ''; } }
};
