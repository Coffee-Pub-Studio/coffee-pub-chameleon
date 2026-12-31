// Small PDFs made at run time for the checks of the PDF scan (tools/check-vault.mjs, tools/check-vault-scan-reader.mjs), so the
// repository holds no made-up PDF files.
import zlib from 'node:zlib';
import { createHash, createCipheriv } from 'node:crypto';

// A small PDF of one page, locked here with code of the checks' own (the scan's is server/pdf-lock.js): `kind` is the lock
// ('none': not locked), `password`
// what opens it (empty: any reader does). `objects` is [[number, body], ...]; a body is text, or made by a function given
// { str(text), stream(dict, data), shut(data, num) }, which lock a string, a stream or plain bytes with that object's number. `lock` changes the lock's
// own dictionary, `trailer` what the trailer holds, `extra` is put before the cross-reference (`extras(offsets)` too), `rows` changes the
// cross-reference's rows, `xref: 'stream'` writes it as a stream, and `end` replaces the last lines.
export const LOCK_KINDS = ['rc4-40', 'rc4-128', 'rc4-v4', 'aes-128', 'aes-256-r5', 'aes-256'];
export const lockedPdf = ({ kind = 'aes-256', password = '', objects = [], lock = (d) => d, trailer = (t) => t, extra = '', rows = (r) => r, xref = 'table', end, direct = false, first = '' } = {}) => {
  const hash = (name, ...parts) => { const h = createHash(name); for (const x of parts) h.update(x); return h.digest(); };
  const pad = Buffer.concat([Buffer.from(password, 'latin1'), Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex')]).subarray(0, 32);
  const rc4 = (key, data) => {
    const t = Array.from({ length: 256 }, (_, k) => k);
    let j = 0;
    for (let i = 0; i < 256; i += 1) { j = (j + t[i] + key[i % key.length]) % 256; [t[i], t[j]] = [t[j], t[i]]; }
    let i = 0;
    j = 0;
    return Buffer.from(data.map((c) => { i = (i + 1) % 256; j = (j + t[i]) % 256; [t[i], t[j]] = [t[j], t[i]]; return c ^ t[(t[i] + t[j]) % 256]; }));
  };
  const aes = (name, key, iv, data, padded = true) => { const c = createCipheriv(name, key, iv); c.setAutoPadding(padded); return Buffer.concat([c.update(data), c.final()]); };
  const id = Buffer.from('00112233445566778899aabbccddeeff', 'hex');
  const O = Buffer.alloc(32, 0x4f);
  const P = -1052;
  const p4 = Buffer.alloc(4);
  p4.writeInt32LE(P);
  const none = kind === 'none';
  let key;
  let dict = '';
  if (none) key = null; else if (kind.startsWith('aes-256')) {
    const R = kind === 'aes-256' ? 6 : 5;
    const word = Buffer.from(password, 'latin1');
    const hashed = (salt) => {
      let k = hash('sha256', word, salt);
      if (R === 5) return k;
      for (let n2 = 1; ; n2 += 1) {
        const e = aes('aes-128-cbc', k.subarray(0, 16), k.subarray(16, 32), Buffer.concat(Array(64).fill(Buffer.concat([word, k]))), false);
        k = hash(['sha256', 'sha384', 'sha512'][Number(BigInt(`0x${e.subarray(0, 16).toString('hex')}`) % 3n)], e);
        if (n2 >= 64 && e[e.length - 1] <= n2 - 32) return k.subarray(0, 32);
      }
    };
    key = Buffer.alloc(32, 0x6b);
    const salts = [Buffer.from('validate'), Buffer.from('keysalt!')];
    const U = Buffer.concat([hashed(salts[0]), ...salts]);
    const UE = aes('aes-256-cbc', hashed(salts[1]), Buffer.alloc(16), key, false);
    dict = `<< /Filter /Standard /V 5 /R ${R} /Length 256 /P ${P} /O <${Buffer.alloc(48, 0x4f).toString('hex')}> /U <${U.toString('hex')}> /OE <${Buffer.alloc(32, 1).toString('hex')}> /UE <${UE.toString('hex')}> /Perms <${Buffer.alloc(16, 2).toString('hex')}> /CF << /StdCF << /AuthEvent /DocOpen /CFM /AESV3 /Length 32 >> >> /StmF /StdCF /StrF /StdCF >>`;
  } else {
    const [V, R, size] = { 'rc4-40': [1, 2, 5], 'rc4-128': [2, 3, 16], 'rc4-v4': [4, 4, 16], 'aes-128': [4, 4, 16] }[kind];
    key = hash('md5', pad, O, p4, id);
    if (R > 2) for (let k = 0; k < 50; k += 1) key = hash('md5', key.subarray(0, size));
    key = key.subarray(0, size);
    const PAD = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex');
    let U = R === 2 ? rc4(key, PAD) : hash('md5', PAD, id);
    if (R > 2) { for (let k = 0; k < 20; k += 1) U = rc4(key.map((c) => c ^ k), U); U = Buffer.concat([U, Buffer.alloc(16)]); }
    dict = `<< /Filter /Standard /V ${V} /R ${R} ${V === 1 ? '' : '/Length 128'} /P ${P} /O <${O.toString('hex')}> /U <${U.toString('hex')}>${V === 4 ? ` /CF << /StdCF << /AuthEvent /DocOpen /CFM /${kind === 'aes-128' ? 'AESV2' : 'V2'} /Length 16 >> >> /StmF /StdCF /StrF /StdCF` : ''} >>`;
  }
  dict = lock(dict);
  const shut = (num, data) => {
    if (none) return data;
    const iv = Buffer.alloc(16, 0x31);
    if (kind.startsWith('aes-256')) return Buffer.concat([iv, aes('aes-256-cbc', key, iv, data)]);
    const own = hash('md5', key, Buffer.from([num & 255, num >> 8, 0, 0, 0]), kind === 'aes-128' ? Buffer.from('sAlT') : Buffer.alloc(0)).subarray(0, Math.min(16, key.length + 5));
    return kind === 'aes-128' ? Buffer.concat([iv, aes('aes-128-cbc', own, iv, data)]) : rc4(own, data);
  };
  const parts = [Buffer.from(`%PDF-1.7\n${first}`, 'latin1')];
  let at = parts[0].length;
  const offsets = new Map();
  const put = (b) => { const x = Buffer.isBuffer(b) ? b : Buffer.from(b, 'latin1'); parts.push(x); at += x.length; };
  const all = [[1, '<< /Type /Catalog /Pages 2 0 R >>'], [2, '<< /Type /Pages /Count 1 /Kids [3 0 R] >>'], [3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Annots 4 0 R >>'], ...objects, ...(direct || none ? [] : [[9, dict]])];
  for (const [num, body] of new Map(all)) {
    offsets.set(num, at);
    put(`${num} 0 obj\n`);
    put(typeof body !== 'function' ? body : body({
      str: (text) => `<${shut(num, Buffer.from(text, 'latin1')).toString('hex')}>`,
      stream: (d, data) => { const x = shut(num, Buffer.isBuffer(data) ? data : zlib.deflateSync(Buffer.from(data, 'latin1'))); return Buffer.concat([Buffer.from(`<< ${d} /Length ${x.length} >> stream\n`, 'latin1'), x, Buffer.from('\nendstream')]); },
      shut: (data, own = num) => shut(own, Buffer.isBuffer(data) ? data : Buffer.from(data, 'latin1')),
    }));
    put('\nendobj\n');
  }
  put(typeof extra === 'function' ? extra({ dict, offsets, at }) : extra);
  const start = at;
  const entry = trailer(`/Root 1 0 R ${none ? '' : `/Encrypt ${direct ? dict : '9 0 R'} `}/ID [<${id.toString('hex')}> <00>]`);
  let refs = rows([[0, 0, 65535, 'f'], ...[...offsets].map(([num, offset]) => [num, offset, 0, 'n'])]);
  if (xref === 'stream') {
    refs = [...refs, [20, start, 0, 'n']];
    const packed = zlib.deflateSync(Buffer.concat(refs.map(([, offset, gen, how]) => { const r = Buffer.alloc(7); r[0] = { f: 0, n: 1, c: 2 }[how]; r.writeUInt32BE(offset, 1); r.writeUInt16BE(gen, 5); return r; })));
    put(`20 0 obj << /Type /XRef /W [1 4 2] /Index [${refs.map((r) => `${r[0]} 1`).join(' ')}] /Size 21 ${entry} /Filter /FlateDecode /Length ${packed.length} >> stream\n`);
    put(packed);
    put('\nendstream endobj\n');
  } else put(`xref\n${refs.map(([num, offset, gen, how]) => `${num} 1\n${String(offset).padStart(10, '0')} ${String(gen).padStart(5, '0')} ${how} \n`).join('')}trailer << /Size 21 ${entry} >>\n`);
  put(end ? end(start) : `startxref\n${start}\n%%EOF\n`);
  return Buffer.concat(parts);
};
export const LINK = (address) => `[<< /Type /Annot /Subtype /Link /Rect [0 0 9 9] /A << /S /URI /URI ${address} >> >>]`;
