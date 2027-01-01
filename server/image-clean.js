// What the app does to a photo a person uploads, without decoding it: find out what it is (from its own bytes, never from what the
// sender says), read the few facts it carries (when it was taken, the camera, where), and take out everything else that rides along
// (text chunks, thumbnails, maker notes, editing history, the position unless the person keeps it). The picture's own data is
// untouched, so this is fast, adds no dependency and cannot make a picture worse. Resizing and a thumbnail are made by the page
// before it sends (see the SDK guide); this is the server's check on what arrives.
//
// JPEG: every segment is dropped except the ones that draw the picture, and whatever follows its end (a second picture, a clip).
// PNG and WebP: only the chunks that draw the picture. In all three the orientation is kept as a tiny EXIF of its own, so a phone
// photo does not turn on its side, and its colour profile is kept, so its colours stay as they were.
// GIF (only for a caller that allows it): its frames, their timing and the loop count.
'use strict';

const zlib = require('zlib');

const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

// What the bytes are: 'image/jpeg', 'image/png', 'image/webp' or null.
function sniff(b) {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 24 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 20 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

// --- EXIF (a TIFF block) ---------------------------------------------------------------------------------------------------
function readTiff(t) {
  if (t.length < 8) return {};
  const le = t.toString('latin1', 0, 2) === 'II';
  if (!le && t.toString('latin1', 0, 2) !== 'MM') return {};
  const u16 = (o) => (o + 2 <= t.length ? (le ? t.readUInt16LE(o) : t.readUInt16BE(o)) : 0);
  const u32 = (o) => (o + 4 <= t.length ? (le ? t.readUInt32LE(o) : t.readUInt32BE(o)) : 0);
  const sizes = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
  const entries = (ifd) => {
    const out = new Map();
    if (!ifd || ifd + 2 > t.length) return out;
    const n = Math.min(u16(ifd), 200);
    for (let i = 0; i < n; i += 1) {
      const e = ifd + 2 + i * 12;
      if (e + 12 > t.length) break;
      const type = u16(e + 2);
      const count = u32(e + 4);
      const bytes = (sizes[type] || 1) * count;
      out.set(u16(e), { type, count, at: bytes <= 4 ? e + 8 : u32(e + 8), bytes });
    }
    return out;
  };
  const ascii = (en) => (en && en.at + en.bytes <= t.length ? t.toString('latin1', en.at, en.at + Math.max(0, en.bytes - 1)).replace(/\0.*$/, '').trim() : '');
  const rational = (at) => { const d = u32(at + 4); return d ? u32(at) / d : 0; };
  const dms = (en) => (en && en.count === 3 && en.at + 24 <= t.length ? rational(en.at) + rational(en.at + 8) / 60 + rational(en.at + 16) / 3600 : null);
  const ifd0 = entries(u32(4));
  const out = {};
  const orient = ifd0.get(0x0112);
  if (orient) out.orientation = u16(orient.at) || 1;
  const make = ascii(ifd0.get(0x010f));
  const model = ascii(ifd0.get(0x0110));
  if (make || model) out.camera = (model.startsWith(make) ? model : `${make} ${model}`).trim().slice(0, 60);
  const sub = ifd0.get(0x8769);
  if (sub) {
    const ex = entries(u32(sub.at));
    const taken = ascii(ex.get(0x9003) || ex.get(0x9004));
    const m = /^(\d{4}):(\d\d):(\d\d)[ T](\d\d):(\d\d):(\d\d)/.exec(taken);
    if (m && +m[1] > 1970) out.taken = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`; // the camera's own clock, no zone
  }
  const gpsAt = ifd0.get(0x8825);
  if (gpsAt) {
    const g = entries(u32(gpsAt.at));
    let lat = dms(g.get(2));
    let lng = dms(g.get(4));
    if (lat !== null && lng !== null) {
      if (ascii(g.get(1)).toUpperCase() === 'S') lat = -lat;
      if (ascii(g.get(3)).toUpperCase() === 'W') lng = -lng;
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng)) out.position = { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
    }
  }
  return out;
}

// An EXIF block holding only the orientation (big-endian): what is left of a photo's EXIF once the rest is taken out.
function orientationTiff(o) {
  const t = Buffer.alloc(8 + 2 + 12 + 4);
  t.write('MM', 0, 'latin1');
  t.writeUInt16BE(42, 2);
  t.writeUInt32BE(8, 4);
  t.writeUInt16BE(1, 8); // one entry
  t.writeUInt16BE(0x0112, 10);
  t.writeUInt16BE(3, 12); // SHORT
  t.writeUInt32BE(1, 14);
  t.writeUInt16BE(o, 18);
  return t;
}
const turned = (o) => Number.isInteger(o) && o > 1 && o <= 8;
// The same as a JPEG segment.
function orientationExif(o) {
  const t = orientationTiff(o);
  const head = Buffer.from('Exif\0\0', 'latin1');
  const body = Buffer.concat([head, t]);
  const seg = Buffer.alloc(4);
  seg[0] = 0xff; seg[1] = 0xe1;
  seg.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([seg, body]);
}

// What is kept of a picture, written into one buffer as it is read, so a file made of millions of tiny parts costs no more
// memory than its own size (an array of them cost many times that). One with more than MAX_PARTS parts is refused: a real
// picture has a few thousand at most, and each costs whoever opens it time too.
const MAX_PARTS = 100000;
class Kept {
  constructor(b) {
    this.b = b;
    this.out = Buffer.allocUnsafeSlow(b.length + 64); // never more than it was, but for a turn and an end of our own
    this.at = 0;
    this.from = 0;
    this.to = 0; // the run of the picture's bytes not yet copied: parts next to each other go as one
    this.parts = 0;
  }

  // One more part was read, kept or not.
  part() {
    this.parts += 1;
    if (this.parts > MAX_PARTS) throw new Error('that picture is made of too many parts');
  }

  flush() {
    this.at += this.b.copy(this.out, this.at, this.from, this.to);
    this.from = this.to;
  }

  // The picture's own bytes from `from` to `to`. Answers where they start in what is kept.
  range(from, to) {
    if (from !== this.to) { this.flush(); this.from = from; }
    const at = this.at + from - this.from;
    this.to = to;
    return at;
  }

  // Bytes of ours.
  add(bytes) {
    this.flush();
    this.at += bytes.copy(this.out, this.at);
  }

  // All of it, in a buffer of just its size (what is held is counted by its length).
  done() {
    this.flush();
    return Buffer.from(this.out.buffer.slice(0, this.at));
  }
}

// --- JPEG ------------------------------------------------------------------------------------------------------------------
// Where a scan's own data ends: the offset of the next marker that is not part of it (a stuffed 0, a restart or a fill byte is).
function scanEnd(b, from) {
  let i = b.indexOf(0xff, from);
  while (i !== -1 && i + 1 < b.length) {
    const m = b[i + 1];
    if (m !== 0 && m !== 0xff && !(m >= 0xd0 && m <= 0xd7)) return i;
    i = b.indexOf(0xff, m === 0xff ? i + 1 : i + 2);
  }
  return b.length;
}
function cleanJpeg(b, keepPosition) {
  const out = new Kept(b);
  out.range(0, 2);
  const facts = {};
  let i = 2;
  let wroteOrientation = false;
  let scans = 0;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) {
      if (scans) break; // damaged after its picture began: what was read of it is kept, as a browser shows it
      throw new Error('this is not a whole JPEG picture');
    }
    const marker = b[i + 1];
    if (marker === 0xff) { i += 1; continue; }
    if (marker === 0xd9) break;
    out.part();
    if (marker >= 0xd0 && marker <= 0xd7) { i += 2; continue; } // a restart outside a scan says nothing
    const len = b.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > b.length) {
      if (scans) break; // as above
      throw new Error('this is not a whole JPEG picture');
    }
    const next = i + 2 + len;
    const app = (name) => b.toString('latin1', i + 4, Math.min(next, i + 4 + name.length)) === name;
    if (marker === 0xda) { // the picture itself, up to the next marker (a progressive picture has several scans)
      const end = scanEnd(b, next);
      out.range(i, end);
      scans += 1;
      i = end;
      continue;
    }
    if (marker === 0xe1 && app('Exif\0\0')) {
      const info = readTiff(b.subarray(i + 10, next));
      Object.assign(facts, info);
      if (keepPosition) { out.range(i, next); wroteOrientation = true; } // the person chose to keep the whole EXIF
      else if (turned(info.orientation) && !wroteOrientation) { out.add(orientationExif(info.orientation)); wroteOrientation = true; }
    } else if (marker === 0xe0 || (marker >= 0xc0 && marker <= 0xcf) || marker === 0xdb || marker === 0xdc || marker === 0xdd || marker === 0xee || (marker === 0xe2 && app('ICC_PROFILE\0'))) {
      out.range(i, next); // JFIF, the frame, the tables, its height when it comes late, the restart interval, Adobe's colour flag, the colour profile
    } // everything else (other application data, comments, XMP) is not kept
    i = next;
  }
  if (!scans) throw new Error('this is not a whole JPEG picture');
  out.add(Buffer.from([0xff, 0xd9])); // nothing after the picture's end is kept
  return { bytes: out.done(), facts };
}

// --- PNG -------------------------------------------------------------------------------------------------------------------
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'pHYs', 'acTL', 'fcTL', 'fdAT']);
// The orientation alone, as PNG's own EXIF chunk.
function orientationChunk(o) {
  const body = Buffer.concat([Buffer.from('eXIf', 'latin1'), orientationTiff(o)]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(body.length - 4, 0);
  body.copy(out, 4);
  out.writeUInt32BE(zlib.crc32(body) >>> 0, body.length + 4);
  return out;
}
function cleanPng(b) {
  const out = new Kept(b);
  out.range(0, 8);
  let i = 8;
  let exif = false;
  let ended = false;
  while (i + 12 <= b.length) {
    out.part();
    const len = b.readUInt32BE(i);
    const type = b.toString('latin1', i + 4, i + 8);
    if (len > b.length || i + 12 + len > b.length) throw new Error('this is not a whole PNG picture');
    if (PNG_KEEP.has(type)) out.range(i, i + 12 + len);
    else if (type === 'eXIf' && !exif) {
      exif = true;
      const { orientation } = readTiff(b.subarray(i + 8, i + 8 + len));
      if (turned(orientation)) out.add(orientationChunk(orientation));
    }
    i += 12 + len;
    if (type === 'IEND') { ended = true; break; }
  }
  if (!ended) throw new Error('this is not a whole PNG picture');
  return { bytes: out.done(), facts: {} };
}

// --- WebP ------------------------------------------------------------------------------------------------------------------
const WEBP_KEEP = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);
function cleanWebp(b, keepPosition) {
  const size = b.readUInt32LE(4) + 8;
  if (size > b.length + 1) throw new Error('this is not a whole WebP picture');
  const out = new Kept(b);
  out.range(0, 12); // the size is set once it is known
  const facts = {};
  let flags = 0; // where the VP8X chunk's flags are in what is kept: they say what else the file holds
  let exif = false;
  let profile = false;
  let i = 12;
  while (i + 8 <= Math.min(size, b.length)) {
    out.part();
    const type = b.toString('latin1', i, i + 4);
    const len = b.readUInt32LE(i + 4);
    const total = 8 + len + (len % 2);
    if (i + 8 + len > b.length) throw new Error('this is not a whole WebP picture');
    const next = Math.min(i + total, b.length);
    if (type === 'EXIF') {
      const t = b.subarray(i + 8, i + 8 + len);
      const info = readTiff(t.toString('latin1', 0, 6) === 'Exif\0\0' ? t.subarray(6) : t);
      Object.assign(facts, info);
      if (keepPosition) { out.range(i, next); exif = true; } // the person chose to keep the whole EXIF
      else if (turned(info.orientation) && !exif) {
        const o = orientationTiff(info.orientation);
        const head = Buffer.alloc(8);
        head.write('EXIF', 0, 'latin1');
        head.writeUInt32LE(o.length, 4);
        out.add(head);
        out.add(o);
        exif = true;
      }
    } else if (WEBP_KEEP.has(type)) {
      const at = out.range(i, next);
      if (type === 'VP8X' && len >= 10 && !flags) flags = at + 8;
      if (type === 'ICCP') profile = true;
    }
    i += total;
  }
  const bytes = out.done();
  // Clear the flag for XMP (0x04), and those for EXIF (0x08) and a colour profile (0x20) unless there is one.
  if (flags) bytes[flags] &= 0xd3 | (exif ? 0x08 : 0) | (profile ? 0x20 : 0);
  bytes.writeUInt32LE(bytes.length - 8, 4);
  return { bytes, facts };
}

// --- GIF -------------------------------------------------------------------------------------------------------------------
// Kept: the header, the screen and its colours, every frame (its timing and transparency, its colours, its picture data) and the
// loop count (the NETSCAPE2.0 or ANIMEXTS1.0 block). Not kept: comments, plain-text blocks, every other application block (XMP,
// an editor's own) unless it is XMP and the person chose to keep where it was taken, and anything after the end.
const isGif = (b) => b.length >= 13 && (b.toString('latin1', 0, 6) === 'GIF87a' || b.toString('latin1', 0, 6) === 'GIF89a');
function cleanGif(b, keepPosition) {
  const damaged = () => { throw new Error('this is not a whole GIF picture'); };
  const paletteBytes = (packed) => (packed & 0x80 ? 3 * 2 ** ((packed & 7) + 1) : 0);
  // The end of the sub-blocks that start at `i` (the offset after their 0 terminator).
  const subBlocksEnd = (i) => { while (i < b.length && b[i] !== 0) i += 1 + b[i]; if (i >= b.length) damaged(); return i + 1; };
  let i = 13 + paletteBytes(b[10]);
  if (i > b.length) damaged();
  const out = new Kept(b);
  out.range(0, i);
  let frames = 0;
  while (i < b.length && b[i] !== 0x3b) {
    const at = i;
    out.part();
    if (b[i] === 0x2c) { // a frame: its descriptor, its own colours, the code size, then its data
      if (i + 10 > b.length) damaged();
      i += 10 + paletteBytes(b[i + 9]);
      if (i + 1 > b.length) damaged();
      i = subBlocksEnd(i + 1);
      out.range(at, i);
      frames += 1;
    } else if (b[i] === 0x21) {
      if (i + 2 > b.length) damaged();
      const label = b[i + 1];
      i = subBlocksEnd(i + 2);
      const app = label === 0xff && b[at + 2] === 11 ? b.toString('latin1', at + 3, at + 14) : '';
      if (label === 0xf9 || app === 'NETSCAPE2.0' || app === 'ANIMEXTS1.0' || (keepPosition && app === 'XMP DataXMP')) out.range(at, i);
    } else {
      damaged();
    }
  }
  if (!frames) damaged();
  out.add(Buffer.from([0x3b]));
  return { bytes: out.done(), facts: {} };
}

// The cleaned picture and what it carried: { type, bytes, taken, camera, hasPosition, position }. `position` is set only when the
// person chose to keep it; `hasPosition` says the photo had one (so the person can be offered the choice). Throws an Error with a
// plain message for anything that is not a whole picture of an allowed type.
function cleanImage(buf, allowed, keepPosition) {
  const type = sniff(buf) || (isGif(buf) ? 'image/gif' : null);
  if (!type || !allowed.includes(type)) throw new Error('that kind of file is not accepted here');
  const done = type === 'image/jpeg' ? cleanJpeg(buf, keepPosition) : type === 'image/png' ? cleanPng(buf) : type === 'image/gif' ? cleanGif(buf, keepPosition) : cleanWebp(buf, keepPosition);
  const f = done.facts;
  return { type, bytes: done.bytes, taken: f.taken || null, camera: f.camera || '', hasPosition: !!f.position, position: keepPosition && f.position ? f.position : null };
}

// What the start of a picture says about itself (its first few hundred KB is enough: a JPEG's EXIF and a WebP's EXIF chunk come
// before the picture data), for a page that is about to resize the picture and so lose it: { type, taken, camera, hasPosition,
// position }. Reads nothing that is not there and never throws on a cut-off file.
function inspectHead(b) {
  const type = sniff(b);
  const out = { type, taken: null, camera: '', hasPosition: false, position: null };
  let f = {};
  try {
    if (type === 'image/jpeg') {
      let i = 2;
      while (i + 4 <= b.length && b[i] === 0xff) {
        const m = b[i + 1];
        if (m === 0xda || m === 0xd9) break;
        if (m === 0xff) { i += 1; continue; }
        const len = b.readUInt16BE(i + 2);
        if (m === 0xe1 && b.toString('latin1', i + 4, i + 10) === 'Exif\0\0') { f = readTiff(b.subarray(i + 10, Math.min(b.length, i + 2 + len))); break; }
        i += 2 + len;
      }
    } else if (type === 'image/webp') {
      let i = 12;
      while (i + 8 <= b.length) {
        const t = b.toString('latin1', i, i + 4);
        const len = b.readUInt32LE(i + 4);
        if (t === 'EXIF') { const x = b.subarray(i + 8, Math.min(b.length, i + 8 + len)); f = readTiff(x.toString('latin1', 0, 6) === 'Exif\0\0' ? x.subarray(6) : x); break; }
        i += 8 + len + (len % 2);
      }
    }
  } catch {
    f = {};
  }
  out.taken = f.taken || null;
  out.camera = f.camera || '';
  out.hasPosition = !!f.position;
  out.position = f.position || null;
  return out;
}

module.exports = { MAX_PARTS, cleanImage, inspectHead, sniff, readTiff, TYPES };
