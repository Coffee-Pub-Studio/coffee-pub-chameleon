// The lock of a PDF that opens without a password (documentation/plans/plan-vault-large-pdf.md, The contract, 5): the
// standard lock with an empty user password, which any reader opens without asking. server/pdf-scan.js finds and
// reads the lock's entry; this file only decides whether it is a kind known here, makes the key and undoes it for one
// string or stream. RC4 (40 to 128 bits), AES-128 and AES-256.
//
// Any doubt is no key (null): a value missing, of another kind or that two readers could take differently, strings and
// streams locked in different ways, or the empty password not opening it. The key stays in the worker the scan runs in:
// it is never logged, answered or written, and neither is what it unlocks.
'use strict';

const crypto = require('crypto');

const PAD = Buffer.from('28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a', 'hex');
const md5 = (...parts) => { const h = crypto.createHash('md5'); for (const p of parts) h.update(p); return h.digest(); };

// RC4, written here since Node's own crypto no longer has it.
function rc4(key, data) {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i += 1) s[i] = i;
  for (let i = 0, j = 0; i < 256; i += 1) { j = (j + s[i] + key[i % key.length]) & 255; const t = s[i]; s[i] = s[j]; s[j] = t; }
  const out = Buffer.allocUnsafe(data.length);
  for (let k = 0, i = 0, j = 0; k < data.length; k += 1) {
    i = (i + 1) & 255;
    const a = s[i];
    j = (j + a) & 255;
    const b = s[j];
    s[i] = b;
    s[j] = a;
    out[k] = data[k] ^ s[(a + b) & 255];
  }
  return out;
}

const cbc = (bits, key, iv, data, padded) => {
  const d = crypto.createDecipheriv(`aes-${bits}-cbc`, key, iv);
  d.setAutoPadding(padded);
  return Buffer.concat([d.update(data), d.final()]);
};

// The hash of an AES-256 lock for the empty password: revision 5's is one SHA-256, revision 6's is the standard's
// "2.B" (at least 64 rounds, until the last byte says stop; null past a count no real one comes near).
function hash256(revision, salt) {
  let k = crypto.createHash('sha256').update(salt).digest();
  if (revision === 5) return k;
  for (let round = 0, last = 0; round < 64 || last > round - 32; round += 1) {
    if (round > 1000) return null;
    const c = crypto.createCipheriv('aes-128-cbc', k.subarray(0, 16), k.subarray(16, 32));
    c.setAutoPadding(false);
    const e = Buffer.concat([c.update(Buffer.concat(Array.from({ length: 64 }, () => k))), c.final()]);
    let sum = 0;
    for (let i = 0; i < 16; i += 1) sum += e[i];
    k = crypto.createHash(['sha256', 'sha384', 'sha512'][sum % 3]).update(e).digest();
    last = e[e.length - 1];
  }
  return k.subarray(0, 32);
}

// How strings and streams are locked, from the entry's named filters (/CF with /StmF and /StrF): the one method both
// use, or null.
function namedMethod(m) {
  const stm = m.get('StmF');
  const str = m.get('StrF');
  const cf = m.get('CF');
  if (!stm || !str || !stm.n || stm.n !== str.n || stm.n === 'Identity' || !cf || !cf.m) return null;
  const eff = m.get('EFF');
  if (eff !== undefined && eff.n !== stm.n) return null;
  const f = cf.m.get(stm.n);
  if (!f || !f.m) return null;
  const event = f.m.get('AuthEvent');
  if (event !== undefined && event.n !== 'DocOpen') return null;
  const cfm = f.m.get('CFM');
  return cfm && cfm.n ? { cfm: cfm.n, length: f.m.get('Length') } : null;
}

// The opened lock, { method: 'rc4' | 'aes128' | 'aes256', key }, or null. `m` is the lock entry's dictionary as the
// scan reads one (Map: name -> { n } a name, a number, { s } a string's bytes, { k } a keyword, { m } a dictionary);
// `id` is the first part of the file's /ID (empty with none).
function openLock(m, id) {
  const name = m.get('Filter');
  const v = m.get('V');
  const r = m.get('R');
  const p = m.get('P');
  const o = m.get('O');
  const u = m.get('U');
  const bits = m.get('Length');
  if (!name || name.n !== 'Standard' || !Number.isInteger(p) || Math.abs(p) > 0xffffffff || !o || !o.s || !u || !u.s) return null;
  const meta = m.get('EncryptMetadata');
  if (meta !== undefined && meta.k !== 'true' && meta.k !== 'false') return null;

  if (v === 5) {
    const how = namedMethod(m);
    const ue = m.get('UE');
    if (!how || how.cfm !== 'AESV3' || ![undefined, 32, 256].includes(how.length) || ![undefined, 256].includes(bits)) return null;
    if ((r !== 5 && r !== 6) || u.s.length < 48 || u.s.subarray(48).some((c) => c !== 0) || !ue || !ue.s || ue.s.length !== 32) return null;
    // (Acrobat writes /U with zeros after its 48 bytes.)
    const check = hash256(r, u.s.subarray(32, 40));
    if (!check || !check.equals(u.s.subarray(0, 32))) return null;
    const over = hash256(r, u.s.subarray(40, 48));
    return over ? { method: 'aes256', key: cbc(256, over, Buffer.alloc(16), ue.s, false) } : null;
  }

  let method = 'rc4';
  let size;
  if (v === 1 && r === 2 && [undefined, 40].includes(bits)) size = 5;
  else if (v === 2 && r === 3 && (bits === undefined || (Number.isInteger(bits) && bits >= 40 && bits <= 128 && bits % 8 === 0))) size = (bits || 40) / 8;
  else if (v === 4 && r === 4 && [undefined, 128].includes(bits)) {
    const how = namedMethod(m);
    if (!how || !['V2', 'AESV2'].includes(how.cfm) || ![undefined, 16, 128].includes(how.length)) return null;
    if (how.cfm === 'AESV2') method = 'aes128';
    size = 16;
  } else return null;
  if (o.s.length !== 32 || u.s.length !== 32) return null;
  const rights = Buffer.alloc(4);
  rights.writeInt32LE(p | 0);
  let key = md5(PAD, o.s, rights, id, r === 4 && meta && meta.k === 'false' ? Buffer.alloc(4, 0xff) : Buffer.alloc(0));
  if (r >= 3) for (let i = 0; i < 50; i += 1) key = md5(key.subarray(0, size));
  key = Buffer.from(key.subarray(0, size));
  let check = r === 2 ? rc4(key, PAD) : md5(PAD, id);
  if (r >= 3) for (let i = 0; i < 20; i += 1) check = rc4(key.map((c) => c ^ i), check);
  return check.equals(u.s.subarray(0, check.length)) ? { method, key } : null;
}

// `data` (a string's or a stream's bytes in the object `num` `gen`) unlocked, or null when it can't be: not whole AES
// blocks, or wrong padding at its end. With `start`, `data` is only its beginning, and so is the answer.
function unlock(lock, num, gen, data, start = false) {
  let key = lock.key;
  if (lock.method !== 'aes256') {
    if (num > 0xffffff || gen > 0xffff) return null;
    const salt = Buffer.from([num & 255, (num >> 8) & 255, (num >> 16) & 255, gen & 255, (gen >> 8) & 255]);
    key = md5(key, salt, lock.method === 'aes128' ? Buffer.from('sAlT', 'latin1') : Buffer.alloc(0)).subarray(0, Math.min(16, key.length + 5));
    if (lock.method === 'rc4') return rc4(key, data);
  }
  const whole = start ? data.length - (data.length % 16) : data.length;
  if (whole < 32 || whole % 16) return null;
  try {
    return cbc(lock.method === 'aes256' ? 256 : 128, key, data.subarray(0, 16), data.subarray(16, whole), !start);
  } catch {
    return null;
  }
}

module.exports = { openLock, unlock, rc4, hash256, PAD };
