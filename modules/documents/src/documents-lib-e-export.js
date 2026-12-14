  // ---- documents-lib-e-export.js: the Markdown file (no page, no host) ------------------------------------------------------
  //
  // The text exactly as stored, except that each link with an object: address becomes its text alone (the address means nothing
  // outside the app). A picture's address means nothing outside it either, and the file holds no picture: each picture keeps its words
  // and an empty address, ![words]() (plan-documents-pictures.md, decision 7). Fenced code is left alone. The file is <title>.md.
  const DL_OBJECT_LINK = /(?<!!)\[((?:[^\[\]\\\n]|\\.)*)\]\(\s*<?\s*object:[^)\n]*\)/gi;
  const DL_PICTURE_LINK = /(!\[(?:[^\[\]\\\n]|\\.)*\])\((?:upload:[0-9a-f]{24}|object:[a-z][a-z0-9-]{1,31}:file:[A-Za-z0-9_-]{1,64})(?: "([^"\n]*)")?\)/g;
  // Which pictures a text holds, once each, in order, outside fenced code: [id]. The download fetches these.
  function dlExportPictureIds(text) {
    let fence = null;
    const seen = [];
    for (const line of String(text == null ? '' : text).split('\n')) {
      const f = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = null; continue; }
      if (fence) continue;
      for (const m of line.matchAll(DL_PICTURE_LINK)) { const id = dlPictureIdOf(/\((?:upload:[0-9a-f]{24}|object:[^\s)]+)/.exec(m[0])[0].slice(1)); if (!seen.includes(id)) seen.push(id); }
    }
    return seen;
  }
  // `files` (optional): { id: 'pictures/1.jpg' } for the pictures that go in the download; such a picture keeps its address, written as
  // that file; any other picture keeps its words with an empty address.
  function dlExportMarkdown(text, files) {
    let fence = null;
    return String(text == null ? '' : text).split('\n').map((line) => {
      const f = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (f) {
        if (!fence) fence = f[1][0];
        else if (f[1][0] === fence) fence = null;
        return line;
      }
      return fence ? line : line.replace(DL_OBJECT_LINK, (m, label) => label).replace(DL_PICTURE_LINK, (m, head, title) => { const bar = String(title || '').indexOf(':'); const cap = bar >= 0 ? title.slice(bar + 1).trim() : ''; const file = files && files[dlPictureIdOf(/\((?:upload:[0-9a-f]{24}|object:[^\s)]+)/.exec(m)[0].slice(1))]; return `${head}(${file || ''})${cap ? `\n\n*${cap}*` : ''}`; });
    }).join('\n');
  }
  // A file name: / \ : * ? " < > | and control characters dropped, cut to 80 characters, never empty, .md (or the given ending) added.
  function dlExportName(title, fallback = 'Untitled', ext = 'md') {
    const base = dlCut(dlCleanLine(String(title == null ? '' : title), 400).replace(/[\/\\:*?"<>|]/g, ''), 80).trim().replace(/^\.+/, '');
    return `${base || fallback}.${ext}`;
  }

  // A zip file of stored (not squeezed) entries: the pictures are already squeezed. entries: [{ name (UTF-8), bytes (Uint8Array) }], date: a Date.
  // -> Uint8Array. Plain zip (no zip64): at most 65,535 entries and 4 GB; more throws.
  const DL_CRC_STEPS = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function dlCrc32(bytes) { let c = 0xffffffff; for (let i = 0; i < bytes.length; i += 1) c = DL_CRC_STEPS[(c ^ bytes[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function dlZip(entries, date) {
    const enc = new TextEncoder();
    const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
    const dosTime = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff;
    const dosDate = ((Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff;
    if (entries.length > 65535) throw new Error('Too many files for one zip.');
    const parts = []; const central = []; let offset = 0;
    for (const e of entries) {
      const name = enc.encode(e.name);
      const crc = dlCrc32(e.bytes);
      const head = new DataView(new ArrayBuffer(30));
      head.setUint32(0, 0x04034b50, true); head.setUint16(4, 20, true); head.setUint16(6, 0x0800, true); head.setUint16(8, 0, true);
      head.setUint16(10, dosTime, true); head.setUint16(12, dosDate, true); head.setUint32(14, crc, true);
      head.setUint32(18, e.bytes.length, true); head.setUint32(22, e.bytes.length, true); head.setUint16(26, name.length, true); head.setUint16(28, 0, true);
      parts.push(new Uint8Array(head.buffer), name, e.bytes);
      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true); cen.setUint16(10, 0, true);
      cen.setUint16(12, dosTime, true); cen.setUint16(14, dosDate, true); cen.setUint32(16, crc, true);
      cen.setUint32(20, e.bytes.length, true); cen.setUint32(24, e.bytes.length, true); cen.setUint16(28, name.length, true);
      cen.setUint32(42, offset, true);
      central.push(new Uint8Array(cen.buffer), name);
      offset += 30 + name.length + e.bytes.length;
      if (offset > 0xfffffff0) throw new Error('Too big for one zip.');
    }
    const size = central.reduce((n, p) => n + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
    end.setUint32(12, size, true); end.setUint32(16, offset, true);
    const all = [...parts, ...central, new Uint8Array(end.buffer)];
    const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of all) { out.set(p, at); at += p.length; }
    return out;
  }
