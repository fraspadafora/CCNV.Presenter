'use strict';
// Copertina incorporata nei file audio (MP3 con ID3v2, FLAC, M4A/MP4): legge solo le parti che servono.
const fs = require('fs');

function readAt(fd, pos, len) { const b = Buffer.alloc(len); const n = fs.readSync(fd, b, 0, len, pos); return n < len ? b.subarray(0, n) : b; }
const syncsafe = b => (b[0] & 0x7f) << 21 | (b[1] & 0x7f) << 14 | (b[2] & 0x7f) << 7 | (b[3] & 0x7f);
const LIMIT = 24 << 20;

function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8) return 'jpg';
  if (buf.length > 8 && buf.readUInt32BE(0) === 0x89504e47) return 'png';
  if (buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}
function pic(data) { const e = sniff(data); return e ? { ext: e, data: data } : null; }

function unsync(b) { // rimuove gli 0x00 inseriti dopo 0xFF (unsynchronisation)
  const out = []; for (let i = 0; i < b.length; i++) { out.push(b[i]); if (b[i] === 0xff && b[i + 1] === 0x00) i++; } return Buffer.from(out);
}
function skipText(b, i, enc) { // salta una stringa terminata, secondo la codifica
  if (enc === 1 || enc === 2) { while (i + 1 < b.length && !(b[i] === 0 && b[i + 1] === 0)) i += 2; return i + 2; }
  while (i < b.length && b[i] !== 0) i++; return i + 1;
}
function id3(fd) {
  const h = readAt(fd, 0, 10);
  if (h.length < 10 || h.toString('latin1', 0, 3) !== 'ID3') return null;
  const ver = h[3], flags = h[5], size = syncsafe(h.subarray(6, 10));
  if (size <= 0 || size > LIMIT) return null;
  let t = readAt(fd, 10, size);
  if ((flags & 0x80) && ver < 4) t = unsync(t);
  let i = 0;
  if ((flags & 0x40) && ver >= 3) i += ver === 4 ? syncsafe(t.subarray(0, 4)) : t.readUInt32BE(0) + 4;
  const v2 = ver === 2, hl = v2 ? 6 : 10;
  while (i + hl <= t.length) {
    const id = t.toString('latin1', i, i + (v2 ? 3 : 4));
    if (!/^[A-Z0-9]{3,4}$/.test(id)) break;
    const fs_ = v2 ? (t[i + 3] << 16 | t[i + 4] << 8 | t[i + 5]) : ver === 4 ? syncsafe(t.subarray(i + 4, i + 8)) : t.readUInt32BE(i + 4);
    const start = i + hl, end = start + fs_;
    if (fs_ <= 0 || end > t.length) break;
    if (id === 'APIC' || id === 'PIC') {
      let f = t.subarray(start, end);
      if (ver === 4 && (t[i + 9] & 0x02)) f = unsync(f);
      if (ver === 4 && (t[i + 9] & 0x01)) f = f.subarray(4);
      const enc = f[0]; let j = 1;
      if (v2) j += 3; else { while (j < f.length && f[j] !== 0) j++; j++; }
      j++;                       // tipo di immagine
      j = skipText(f, j, enc);   // descrizione
      const r = pic(f.subarray(j)); if (r) return r;
    }
    i = end;
  }
  return null;
}
function flac(fd) {
  if (readAt(fd, 0, 4).toString('latin1') !== 'fLaC') return null;
  let pos = 4;
  for (let n = 0; n < 64; n++) {
    const h = readAt(fd, pos, 4); if (h.length < 4) return null;
    const last = h[0] & 0x80, type = h[0] & 0x7f, len = h[1] << 16 | h[2] << 8 | h[3];
    if (type === 6 && len < LIMIT) {
      const b = readAt(fd, pos + 4, len); let j = 4;
      j += 4 + b.readUInt32BE(j); j += 4 + b.readUInt32BE(j); j += 16;
      const dl = b.readUInt32BE(j); const r = pic(b.subarray(j + 4, j + 4 + dl)); if (r) return r;
    }
    if (last) return null;
    pos += 4 + len;
  }
  return null;
}
function mp4(fd, size) {
  let pos = 0, moov = null;
  while (pos + 8 <= size) {
    const h = readAt(fd, pos, 16); if (h.length < 8) break;
    let len = h.readUInt32BE(0); const type = h.toString('latin1', 4, 8);
    if (len === 1 && h.length >= 16) len = Number(h.readBigUInt64BE(8)); else if (len === 0) len = size - pos;
    if (len < 8) break;
    if (pos === 0 && type !== 'ftyp') return null;
    if (type === 'moov') { if (len > LIMIT) return null; moov = readAt(fd, pos, len); break; }
    pos += len;
  }
  if (!moov) return null;
  const k = moov.indexOf('covr', 0, 'latin1'); if (k < 4) return null;
  const d = moov.indexOf('data', k, 'latin1'); if (d < 4 || d > k + 32) return null;
  const dl = moov.readUInt32BE(d - 4);
  return pic(moov.subarray(d + 12, d - 4 + dl));
}
function extract(file) {
  let fd; try { fd = fs.openSync(file, 'r'); } catch (e) { return null; }
  try { const size = fs.fstatSync(fd).size; return id3(fd) || flac(fd) || mp4(fd, size); }
  catch (e) { return null; }
  finally { try { fs.closeSync(fd); } catch (e) {} }
}
module.exports = { extract, sniff };
