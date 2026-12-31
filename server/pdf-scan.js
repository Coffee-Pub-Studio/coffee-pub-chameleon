// Whether a library PDF holds what makes it run, open something outside it, send something or play something
// (documentation/plans/plan-attachments-vault.md, decision 9, and Thomas's rule of 2026-10-30: links to web pages and
// fillable forms are taken, scripts and launches are not). It runs in a worker (server/vault-scan.js), never on the
// server's main thread, and it is linear: a forward pass over the file with a tokenizer, read in 1 MB windows (never
// the whole file at once), no regular expression over the file, every search bounded by the part it looks in, and a
// budget of objects, streams and decoded bytes on top of the worker's clock and memory limit.
//
// What it reads:
// - The file's own syntax, token by token (names with their #xx escapes, strings with their escapes, comments), every
//   object from its "N G obj". A name that makes a PDF act (ACTIVE_NAMES) anywhere in it is refused; so is a link (a
//   /URI string) to anything but a web page or an email address.
// - A reader finds objects by their offsets, not by reading the file from the start, so wherever the scan does not read
//   the bytes as syntax (a string, a comment, a stream's bytes) and they hold the start of an object ("N G obj") or a
//   "trailer", they are read again as syntax from that start (security QA round 2, round 2: a stream a reader ends
//   elsewhere hid a script).
// - Each stream's dictionary, parsed as tokens, not searched. Its end is its /Length when "endstream" stands there; a
//   /Length given by reference is read from that integer object, and one that can't be (missing, given twice, or not
//   ending at "endstream") leaves the PDF unchecked. A stream a reader could take objects out of (an object stream: its
//   dictionary has /N, /First or /Extends, or says /Type /ObjStm) is decoded through its whole filter chain (Flate,
//   LZW, ASCIIHex, ASCII85, RunLength, with PNG or TIFF predictors) within bounds and read the same way, and every name
//   in it is looked at, inside strings too; one whose chain can't be decoded here, or whose dictionary names its filters
//   by reference, or twice, or that was not ended by its own /Length and is cut short, is not checked (download only).
//   A reader needs /N and /First to take objects out of a stream, whatever its /Type says.
// - Every other stream's bytes (pictures, fonts, page contents) are not read as names, since compressed bytes would
//   match by chance.
// - The end: %%EOF and startxref (or a trailer) in the last kilobyte, and at least one object.
// - Its lock (an /Encrypt entry), first, from the end of the file (plan-vault-large-pdf.md, The contract, 5). One that opens
//   with the empty password (server/pdf-lock.js) is opened: object streams and link addresses are read through it, and
//   the file is judged as any other. Finding the lock never makes a file pass: the forward pass still reads all of it,
//   and any doubt leaves it unchecked: an entry that differs from the one read, a trailer without it, a
//   lock object given twice with different words or not where the file's own cross-reference leads a reader, a part with
//   a lock of its own, a kind of lock not known, or the empty password not opening it. A locked file that is not opened
//   is read as it stands, and its strings and streams can't be judged.
// A file inside the PDF (HELD_NAMES) does not stop it (plan-vault-large-pdf.md, decision 2): the scan reads on to the end
// and says so. The file inside is not judged, and the app never lists, opens or saves it.
// Answers null, { holdsFiles: true } when nothing stops it and a file is inside, { name, what } for what it holds,
// { refuse: 'damaged' } or { refuse: 'unchecked', why }. What it holds and a damaged file are refused; a PDF it could not judge is kept as download only (decision 18; server/index.js). `why`
// (documentation/plans/plan-vault-large-pdf.md, The contract, 2) is 'password' (its lock asks for one or could not be
// read, wherever the scan stopped), 'big' (over one of the scan's limits) or 'part' (a part it can't unpack or follow, or a
// doubt about a file whose lock the empty password opens: nobody is asked for a password there, so it is never said).
'use strict';

const fs = require('fs');
const zlib = require('zlib');
const { openLock, unlock } = require('./pdf-lock');

// The names that make a PDF act, and what kind of thing each is, for the sentence. /URI and /AcroForm are not here: a
// link's address is looked at instead, and a form that does not send itself anywhere or run a script is a form. A
// portfolio (/Collection) is refused: it is a PDF whose point is the files inside it.
// Actions decided conservatively while Thomas was away (2026-11-03): reading a file in (/ImportData) opens one, a form
// reset (/ResetForm) acts like a script, and media and 3D actions or annotations (/Rendition, /Movie, /Sound, /3D) carry
// files of their own. Not refused: plain links (/URI with a web or email address), going to a page (/GoTo), named
// actions (/Named), /Thread, /Hide, /SetOCGState, /Trans, fillable forms (/AcroForm without the above).
const ACTIVE_NAMES = new Map([
  ['JavaScript', 'scripts'], ['JS', 'scripts'], ['AA', 'scripts'], ['XFA', 'scripts'], ['ResetForm', 'scripts'],
  ['Launch', 'opens'], ['GoToR', 'opens'], ['GoToE', 'opens'], ['ImportData', 'opens'],
  ['SubmitForm', 'sends'],
  ['RichMedia', 'files'], ['Collection', 'files'], ['Rendition', 'files'], ['Movie', 'files'], ['Sound', 'files'], ['3D', 'files'],
]);
// The names that say a file is inside: the key that points at its bytes (/EF, in a file specification), associated files
// (/AF) and the names a writer gives them, which a reader does not need.
const HELD_NAMES = new Set(['EmbeddedFile', 'EmbeddedFiles', 'EF', 'AF']);

// The budget. Past any of it the PDF is not checked, so it is kept as download only.
const LIMITS = {
  objects: 4 * 1000 * 1000,
  streams: 1000 * 1000,
  decodedStreams: 5000, // object streams decoded (plan-vault-large-pdf.md, option B1); what they decode to is bounded by streamOut and allOut
  rawStream: 32 * 1024 * 1024, // an object stream's own bytes, held to decode it
  integerObjects: 500 * 1000, // integer objects kept to read a /Length given by reference
  streamOut: 16 * 1024 * 1024, // what one stream may decode to
  allOut: 64 * 1024 * 1024, // what they may decode to together
  filters: 8, // filters in one chain
  captured: 256, // tokens kept of one dictionary's /Filter, /DecodeParms, /Length, /N, /First, /Type, /Extends
  linkKept: 2048, // bytes of a link's address looked at
  lockTokens: 20000, // tokens of one dictionary read whole (a trailer, a lock)
  lockChecks: 4096, // trailers and lock entries looked at in one locked file
  sections: 1024, // cross-reference sections followed in a locked file
};

class Unchecked extends Error { constructor(why) { super('unchecked'); this.why = why; } }
const unchecked = () => { throw new Unchecked('part'); }; // a part it can't unpack or follow
const tooBig = () => { throw new Unchecked('big'); }; // over one of the scan's limits
const doubt = () => { throw new Unchecked('password'); }; // a locked PDF whose lock is not certain

const WS = 1;
const DELIM = 2;
const CLS = new Uint8Array(256);
for (const c of [0, 9, 10, 12, 13, 32]) CLS[c] = WS;
for (const c of '()<>[]{}/%') CLS[c.charCodeAt(0)] = DELIM;
const isDigit = (c) => c >= 0x30 && c <= 0x39;
const hexVal = (c) => (c >= 48 && c <= 57 ? c - 48 : c >= 65 && c <= 70 ? c - 55 : c >= 97 && c <= 102 ? c - 87 : -1);

// --- the tokenizer ---------------------------------------------------------------------------------------------------
// lex(b, i, to, keep) reads the token at or after `i` (whitespace skipped; a comment is a token of its own) and answers
// its kind; T_START is where it starts, T_END where it ends, T_VAL its value (a name's decoded text, or null past 64
// characters; a keyword's text, '' when long; with `keep`, a string's first bytes), T_INT an integer's value.
const EOF = 0; const NAME = 1; const INT = 2; const REAL = 3; const STR = 4; const DOPEN = 5; const DCLOSE = 6; const AOPEN = 7; const ACLOSE = 8; const KW = 9; const OTHER = 10; const COMMENT = 11;
let T_START = 0;
let T_END = 0;
let T_VAL = null;
let T_INT = 0;
let T_CUT = false; // a string whose end was not there
let T_WIDE = false; // a string (read with `keep`) with an escape past one byte (\\400 and up), which readers take differently

function lexName(b, i, to) {
  let j = i + 1;
  let s = '';
  let long = false;
  while (j < to && CLS[b[j]] === 0) {
    let c = b[j];
    if (c === 0x23 && j + 2 < to && hexVal(b[j + 1]) >= 0 && hexVal(b[j + 2]) >= 0) { c = hexVal(b[j + 1]) * 16 + hexVal(b[j + 2]); j += 3; } else j += 1;
    if (!long) { if (s.length >= 64) long = true; else s += String.fromCharCode(c); }
  }
  T_END = j;
  T_VAL = long ? null : s;
  return NAME;
}

function lexLiteral(b, i, to, keep) {
  const out = keep ? [] : null;
  let depth = 1;
  let j = i + 1;
  const put = (c) => { if (out && out.length < LIMITS.linkKept) out.push(c); };
  while (j < to) {
    const c = b[j];
    if (c === 0x5c) { // an escape
      const e = j + 1 < to ? b[j + 1] : -1;
      if (!out) { j += 2; continue; }
      if (e >= 0x30 && e <= 0x37) {
        let v = 0;
        let k = j + 1;
        while (k < to && k < j + 4 && b[k] >= 0x30 && b[k] <= 0x37) { v = v * 8 + b[k] - 0x30; k += 1; }
        if (v > 0xff) T_WIDE = true;
        put(v & 0xff);
        j = k;
        continue;
      }
      if (e === 0x0d) { j += b[j + 2] === 0x0a ? 3 : 2; continue; } // a line that goes on
      if (e === 0x0a) { j += 2; continue; }
      const map = { 0x6e: 10, 0x72: 13, 0x74: 9, 0x62: 8, 0x66: 12 };
      if (e >= 0) put(map[e] !== undefined ? map[e] : e);
      j += 2;
      continue;
    }
    if (c === 0x28) depth += 1;
    else if (c === 0x29) { depth -= 1; if (depth === 0) { T_END = j + 1; T_VAL = out; return STR; } }
    put(c);
    j += 1;
  }
  T_END = to;
  T_VAL = out;
  T_CUT = true;
  return STR;
}

function lexHex(b, i, to, keep) {
  const out = keep ? [] : null;
  let j = i + 1;
  let hi = -1;
  while (j < to && b[j] !== 0x3e) {
    if (out && out.length < LIMITS.linkKept) {
      const v = hexVal(b[j]);
      if (v >= 0) { if (hi < 0) hi = v; else { out.push(hi * 16 + v); hi = -1; } }
    }
    j += 1;
  }
  if (out && hi >= 0 && out.length < LIMITS.linkKept) out.push(hi * 16);
  T_END = Math.min(j + 1, to);
  T_CUT = j >= to;
  T_VAL = out;
  return STR;
}

// A number, ended where the viewer's pdf.js ends it: "7.0", "7-0" and "0obj" are not one word to it. Digits with at most a
// sign are INT; anything else it takes for a number is REAL, also one that comes out whole, so that no count, length,
// object number or reference is ever read from it. A sign or a dot with no digit is a number too (0) at the end of a word,
// and nothing (OTHER) before other bytes.
function lexNumber(b, i, to) {
  let j = i;
  if (b[j] === 0x2d) { j += 1; if (j < to && b[j] === 0x2d) j += 1; } else if (b[j] === 0x2b) j += 1;
  let whole = j - i < 2;
  while (j < to && (b[j] === 0x0a || b[j] === 0x0d)) { j += 1; whole = false; }
  let dot = j < to && b[j] === 0x2e;
  if (dot) { j += 1; whole = false; }
  if (j >= to || !isDigit(b[j])) {
    T_END = j;
    return j >= to || CLS[b[j]] === WS || b[j] === 0x28 || b[j] === 0x3c ? REAL : OTHER;
  }
  let v = 0;
  let digits = 0;
  for (; j < to; j += 1) {
    const d = b[j];
    if (isDigit(d)) { if (v || d !== 0x30) digits += 1; if (digits <= 15) v = v * 10 + d - 0x30; } else if (d === 0x2e && !dot) { dot = true; whole = false; } else if (d === 0x2d) whole = false;
    else break;
  }
  T_END = j;
  if (!whole) return REAL;
  T_INT = digits > 15 ? Infinity : b[i] === 0x2d ? -v : v;
  return INT;
}

function lex(b, i, to, keep) {
  T_CUT = false;
  T_WIDE = false;
  while (i < to && CLS[b[i]] === WS) i += 1;
  T_START = i;
  if (i >= to) { T_END = to; return EOF; }
  if (b[i] === 0x25) { // a comment, to the end of its line
    let j = i + 1;
    while (j < to && b[j] !== 0x0a && b[j] !== 0x0d) j += 1;
    T_END = j;
    return COMMENT;
  }
  const c = b[i];
  if (c === 0x2f) return lexName(b, i, to);
  if (c === 0x28) return lexLiteral(b, i, to, keep);
  if (c === 0x3c) { if (i + 1 < to && b[i + 1] === 0x3c) { T_END = i + 2; return DOPEN; } return lexHex(b, i, to, keep); }
  if (c === 0x3e) { if (i + 1 < to && b[i + 1] === 0x3e) { T_END = i + 2; return DCLOSE; } T_END = i + 1; return OTHER; }
  if (c === 0x5b) { T_END = i + 1; return AOPEN; }
  if (c === 0x5d) { T_END = i + 1; return ACLOSE; }
  if (CLS[c] === DELIM) { T_END = i + 1; return OTHER; } // ) { }
  if (isDigit(c) || c === 0x2b || c === 0x2d || c === 0x2e) return lexNumber(b, i, to);
  let j = i;
  while (j < to && CLS[b[j]] === 0) j += 1;
  T_END = j;
  T_VAL = j - i <= 12 ? b.latin1Slice(i, j) : '';
  return KW;
}

const LINK_FOUND = { name: 'URI', what: 'opens' }; // a link to no web or email address

// --- the shape of an object --------------------------------------------------------------------------------------------
// The rule the scan's pass rests on: a reader and the scan take the same bytes the same way only where an object is written
// plainly. Shape follows one object's tokens (after its "obj", a "trailer", or in an object stream) and says when it is not:
// a closer of the other kind, a key that is no name, a key with no value, a word that is no value, an "R" without two whole
// numbers before it, a /URI key with anything but a string (or the catalog's dictionary), a string with no end, or too many levels. Readers mend such an
// object, each in its own way, so a PDF that holds one is not judged (ctx.odd, run): the scan still reads on, since what it
// finds is refused.
const NEST = 256;
class Shape {
  constructor() { this.kinds = new Uint8Array(NEST + 1); this.states = new Uint8Array(NEST + 1); this.level = 0; this.open = false; this.dict = false; }

  // An object's value is next.
  begin() { this.level = 0; this.open = true; this.dict = false; }

  // Whether the bytes ended before the object did (`more`: a stream could still follow its dictionary).
  unfinished(more) { return this.open || (more && this.dict); }

  bad() { this.open = false; this.level = 0; return false; }

  // The next token: false when the object is not plainly written.
  step(kind) {
    this.dict = false;
    if (!this.open) return true;
    if (T_CUT) return this.bad();
    const whole = kind === INT && T_INT >= 0;
    const n = this.level;
    if (n) {
      const st = this.states[n];
      if (this.kinds[n] === AOPEN) { // st: how many whole numbers came last
        if (kind === ACLOSE) return this.close();
        if (kind === KW && T_VAL === 'R') { this.states[n] = 0; return st >= 2 || this.bad(); }
        this.states[n] = whole ? Math.min(2, st + 1) : 0;
      } else { // st: 0 a key is next, 1 its value, 2 after a whole number, 3 after two, 4 a link's address
        if (st === 3) { this.states[n] = 0; return (kind === KW && T_VAL === 'R') || this.bad(); }
        if (st === 2 && whole) { this.states[n] = 3; return true; }
        if (st === 0 || st === 2) {
          if (kind === DCLOSE) return this.close();
          this.states[n] = T_VAL === 'URI' ? 4 : 1;
          return kind === NAME || this.bad();
        }
        if (st === 4 && kind !== STR && kind !== DOPEN) return this.bad(); // a dictionary is the catalog's base address, never a link
        this.states[n] = whole ? 2 : 0;
      }
      if (kind === KW && T_VAL !== 'true' && T_VAL !== 'false' && T_VAL !== 'null') return this.bad();
    }
    if (kind === DOPEN || kind === AOPEN) {
      if (n >= NEST) return this.bad();
      this.level = n + 1;
      this.kinds[n + 1] = kind;
      this.states[n + 1] = 0;
      return true;
    }
    if (n) return kind !== DCLOSE && kind !== ACLOSE && kind !== OTHER ? true : this.bad();
    this.open = false; // a value that is one token
    return kind !== KW || T_VAL !== 'BI'; // the start of a picture inside a page: a stream, to a reader
  }

  close() {
    this.dict = this.level === 1 && this.kinds[1] === DOPEN;
    this.level -= 1;
    if (!this.level) this.open = false;
    return true;
  }
}

// --- links -------------------------------------------------------------------------------------------------------------
// A link's address (its first bytes, escapes read) is a web page or an email address, read the way a reader would:
// UTF-16 with its mark, or bytes; spaces and control characters around and inside it do not count.
function webLink(bytes) {
  let s = '';
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) for (let k = 2; k + 1 < bytes.length; k += 2) s += String.fromCharCode(bytes[k] * 256 + bytes[k + 1]);
  else {
    const from = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
    for (let k = from; k < bytes.length; k += 1) s += String.fromCharCode(bytes[k]);
  }
  let a = '';
  for (const ch of s) { const code = ch.charCodeAt(0); if (code > 0x20 && code !== 0x7f) a += ch; if (a.length >= 16) break; }
  a = a.toLowerCase();
  return a.startsWith('http://') || a.startsWith('https://') || a.startsWith('mailto:');
}

// What the name just read stops: { name, what }, or null. A file inside is only noted.
function refusedName(ctx) {
  if (T_VAL === null) return null;
  if (HELD_NAMES.has(T_VAL)) ctx.holdsFiles = true;
  return ACTIVE_NAMES.has(T_VAL) ? { name: T_VAL, what: ACTIVE_NAMES.get(T_VAL) } : null;
}

// Reads what an object stream holds as a reader does: its first `n` pairs of whole numbers name each object and say where it
// starts after `first`, and each is read by itself, to where the next one starts. Answers null or { name, what }. Notes
// anything but plain objects, one after another, as not judged (ctx.odd): a header that does not end before `first`, an
// object that starts before the one before it, is not whole (a name cut at the next one's start is another name) or has
// something after it.
const PACKED_MAX = 8 * 1000 * 1000; // object numbers noted (ctx.packed)
function packedObjects(ctx, b, n, first) {
  const odd = () => { ctx.odd = true; return null; };
  if (!Number.isInteger(n) || !Number.isInteger(first) || n < 0 || first < 0 || first > b.length || n > b.length) return odd();
  let i = 0;
  // The next pair: where its object starts, or -1.
  const pair = () => {
    if (lex(b, i, first, false) !== INT || T_INT < 0 || T_INT > PACKED_MAX) return -1;
    if (!ctx.packed) ctx.packed = new Uint8Array(PACKED_MAX / 8 + 1);
    ctx.packed[T_INT >> 3] |= 1 << (T_INT & 7);
    if (lex(b, T_END, first, false) !== INT || T_INT < 0) return -1;
    i = T_END;
    return first + T_INT;
  };
  const shape = new Shape();
  let next = n ? pair() : 0;
  for (let k = 0; k < n; k += 1) {
    const start = next;
    next = k + 1 < n ? pair() : b.length;
    const end = next;
    if (start < 0 || end <= start || end > b.length) return odd();
    shape.begin();
    for (let at = start; ;) {
      const kind = lex(b, at, end, false);
      if (kind === EOF) break;
      at = T_END;
      if (kind === COMMENT) continue;
      if (kind === NAME) { const refused = refusedName(ctx); if (refused) return refused; }
      if (!shape.open || !shape.step(kind)) return odd();
    }
    if (shape.unfinished(false)) return odd();
  }
  return null;
}

// Every name in `b` (from `from` to `to`) wherever it stands, inside a string or a comment too: each "/" read as the start
// of a name, so no string or comment can hide one. A reader takes each object of an object stream from its own offset,
// so an object that opens a string the one before it never closes is still read as syntax there. A refused name, or a
// /URI that is not a web or email address, found this way is found (step 3, decision 18: what the scan positively finds
// is refused, never kept as download only): null or { name, what }. A /URI whose address is held elsewhere, by
// reference, can't be judged: Unchecked.
function anyNameIn(ctx, b, from, to) {
  for (let at = b.indexOf(0x2f, from); at >= 0 && at < to;) {
    lexName(b, at, to);
    const next = Math.max(T_END, at + 1);
    const refused = refusedName(ctx);
    if (refused) return refused;
    if (T_VAL === 'URI') {
      let kind = lex(b, next, to, true);
      while (kind === COMMENT) kind = lex(b, T_END, to, true);
      if (kind === STR && !webLink(T_VAL)) return { name: 'URI', what: 'opens' };
      if (kind === INT) unchecked();
      if (kind === STR ? T_CUT || T_WIDE : kind !== NAME && kind !== DOPEN && kind !== DCLOSE && kind !== ACLOSE) ctx.odd = true;
    }
    at = b.indexOf(0x2f, next);
  }
  return null;
}

// Whether a link's address (its first bytes) is text a person could read: printable ASCII, tabs and line ends. In an
// encrypted PDF every string is encrypted, so an address that is not is no address the scan can judge.
function readableText(bytes) {
  for (const c of bytes) if ((c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d) || c > 0x7e) return false;
  return true;
}

// Whether it says itself that it is text (UTF-16's or UTF-8's mark), so an address read through a lock is no accident.
const marked = (b) => (b[0] === 0xfe && b[1] === 0xff) || (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf);

// --- filters -----------------------------------------------------------------------------------------------------------
// A growing output that never passes `cap` bytes (past it: Unchecked).
class Out {
  constructor(cap, hint) { this.cap = cap; this.b = Buffer.allocUnsafe(Math.max(64, Math.min(cap, hint))); this.n = 0; }
  fit(k) {
    if (this.n + k > this.cap) tooBig();
    if (this.n + k > this.b.length) { const nb = Buffer.allocUnsafe(Math.min(this.cap, Math.max(this.b.length * 2, this.n + k))); this.b.copy(nb, 0, 0, this.n); this.b = nb; }
  }
  push(c) { this.fit(1); this.b[this.n] = c; this.n += 1; }
  done() { return this.b.subarray(0, this.n); }
}

// Whether the filter that ran last met its end of data (Flate's end, LZW's code 257, ASCIIHex's ">", ASCII85's "~>",
// RunLength's 128) before the bytes ran out.
let ENDED = false;

function asciiHex(d, cap) {
  const o = new Out(cap, d.length / 2 + 1);
  let hi = -1;
  ENDED = false;
  for (let i = 0; i < d.length; i += 1) {
    if (d[i] === 0x3e) { ENDED = true; break; }
    const v = hexVal(d[i]);
    if (v < 0) { if (CLS[d[i]] === WS) continue; unchecked(); }
    if (hi < 0) hi = v; else { o.push(hi * 16 + v); hi = -1; }
  }
  if (hi >= 0) o.push(hi * 16);
  return o.done();
}

function ascii85(d, cap) {
  const o = new Out(cap, d.length);
  let i = 0;
  while (i < d.length && CLS[d[i]] === WS) i += 1;
  if (d[i] === 0x3c && d[i + 1] === 0x7e) i += 2;
  const group = [];
  ENDED = false;
  for (; i < d.length; i += 1) {
    const c = d[i];
    if (CLS[c] === WS) continue;
    if (c === 0x7e) { ENDED = true; break; } // ~>
    if (c === 0x7a && group.length === 0) { for (let k = 0; k < 4; k += 1) o.push(0); continue; }
    if (c < 0x21 || c > 0x75) unchecked();
    group.push(c - 0x21);
    if (group.length === 5) {
      let v = 0;
      for (const g of group) v = v * 85 + g;
      if (v > 0xffffffff) unchecked();
      o.push((v >>> 24) & 255); o.push((v >>> 16) & 255); o.push((v >>> 8) & 255); o.push(v & 255);
      group.length = 0;
    }
  }
  if (group.length === 1) unchecked();
  if (group.length) {
    const k = group.length;
    while (group.length < 5) group.push(84);
    let v = 0;
    for (const g of group) v = v * 85 + g;
    for (let s = 0; s < k - 1; s += 1) o.push((v >>> (24 - 8 * s)) & 255);
  }
  return o.done();
}

function runLength(d, cap) {
  const o = new Out(cap, d.length * 2);
  ENDED = false;
  for (let i = 0; i < d.length;) {
    const L = d[i];
    if (L === 128) { ENDED = true; break; }
    if (L < 128) {
      const e = Math.min(d.length, i + 2 + L);
      for (let k = i + 1; k < e; k += 1) o.push(d[k]);
      i += L + 2;
    } else {
      if (i + 1 >= d.length) break;
      for (let k = 0; k < 257 - L; k += 1) o.push(d[i + 1]);
      i += 2;
    }
  }
  return o.done();
}

function lzw(d, cap, early) {
  const o = new Out(cap, d.length * 3);
  const prefix = new Int32Array(4096);
  const suffix = new Uint8Array(4096);
  const first = new Uint8Array(4096);
  const len = new Uint16Array(4096);
  for (let k = 0; k < 256; k += 1) { prefix[k] = -1; suffix[k] = k; first[k] = k; len[k] = 1; }
  let next = 258;
  let width = 9;
  let prev = -1;
  let bits = 0;
  let nbits = 0;
  let i = 0;
  ENDED = false;
  const emit = (code) => {
    const L = len[code];
    o.fit(L);
    let at = o.n + L - 1;
    for (let c = code; c >= 0; c = prefix[c]) { o.b[at] = suffix[c]; at -= 1; }
    o.n += L;
  };
  for (;;) {
    while (nbits < width && i < d.length) { bits = ((bits << 8) | d[i]) & 0xffffff; nbits += 8; i += 1; }
    if (nbits < width) break;
    const code = (bits >>> (nbits - width)) & ((1 << width) - 1);
    nbits -= width;
    if (code === 256) { next = 258; width = 9; prev = -1; continue; }
    if (code === 257) { ENDED = true; break; }
    if (prev < 0) { if (code > 255) unchecked(); emit(code); prev = code; continue; }
    let f;
    if (code < next) f = first[code]; else if (code === next) f = first[prev]; else unchecked();
    if (next < 4096) { prefix[next] = prev; suffix[next] = f; first[next] = first[prev]; len[next] = len[prev] + 1; next += 1; }
    emit(code);
    prev = code;
    if (next + early >= (1 << width) && width < 12) width += 1;
  }
  return o.done();
}

// Whether the predictor that ran last met a row cut short, which readers fill in and this one leaves out.
let ROWS_CUT = false;
const int = (v, fallback) => (typeof v === 'number' && Number.isInteger(v) ? v : fallback);
function predict(d, parms, cap) {
  const p = int(parms.Predictor, 1);
  if (p <= 1) return d;
  const colors = int(parms.Colors, 1);
  const bpc = int(parms.BitsPerComponent, 8);
  const columns = int(parms.Columns, 1);
  if (colors < 1 || colors > 32 || ![1, 2, 4, 8, 16].includes(bpc) || columns < 1 || columns > 10 * 1000 * 1000) unchecked();
  const rowLen = Math.ceil((colors * bpc * columns) / 8);
  const bpp = Math.max(1, Math.ceil((colors * bpc) / 8));
  if (p === 2) {
    if (bpc !== 8) unchecked();
    const o = Buffer.from(d);
    for (let r = 0; r < o.length; r += rowLen) for (let k = r + colors; k < Math.min(r + rowLen, o.length); k += 1) o[k] = (o[k] + o[k - colors]) & 255;
    return o;
  }
  if (p < 10 || p > 15) unchecked();
  const rows = Math.floor(d.length / (rowLen + 1));
  if (rows * rowLen > cap) tooBig();
  if (rows * (rowLen + 1) !== d.length) ROWS_CUT = true;
  const o = Buffer.alloc(rows * rowLen);
  for (let r = 0; r < rows; r += 1) {
    const t = d[r * (rowLen + 1)];
    const src = r * (rowLen + 1) + 1;
    const at = r * rowLen;
    for (let k = 0; k < rowLen; k += 1) {
      const x = d[src + k];
      const a = k >= bpp ? o[at + k - bpp] : 0;
      const up = r ? o[at - rowLen + k] : 0;
      const c = r && k >= bpp ? o[at - rowLen + k - bpp] : 0;
      let v;
      if (t === 0) v = x;
      else if (t === 1) v = x + a;
      else if (t === 2) v = x + up;
      else if (t === 3) v = x + ((a + up) >> 1);
      else if (t === 4) { const pp = a + up - c; const pa = Math.abs(pp - a); const pb = Math.abs(pp - up); const pc = Math.abs(pp - c); v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? up : c); } else unchecked();
      o[at + k] = v & 255;
    }
  }
  return o;
}

const FILTERS = { FlateDecode: 'flate', Fl: 'flate', LZWDecode: 'lzw', LZW: 'lzw', ASCIIHexDecode: 'hex', AHx: 'hex', ASCII85Decode: 'a85', A85: 'a85', RunLengthDecode: 'rl', RL: 'rl' };
// One filter. With `whole`, its data must hold the filter's own end (a Flate stream that is not cut short, ...): where a
// stream ends was not given by a /Length a reader would use the same way, so a reader could have more of it.
function decodeOne(d, filter, parms, cap, whole = false) {
  // A predictor's numbers given by reference would be read by a reader and not here.
  for (const key of ['Predictor', 'Colors', 'BitsPerComponent', 'Columns', 'EarlyChange']) if (parms[key] !== undefined && !Number.isInteger(parms[key])) unchecked();
  if (filter === 'flate') {
    let out;
    try {
      out = zlib.inflateSync(d, whole ? { maxOutputLength: cap } : { maxOutputLength: cap, finishFlush: zlib.constants.Z_SYNC_FLUSH });
    } catch (err) {
      if (err.code === 'ERR_BUFFER_TOO_LARGE') tooBig();
      unchecked();
    }
    return predict(out, parms, cap);
  }
  let out;
  if (filter === 'lzw') out = predict(lzw(d, cap, int(parms.EarlyChange, 1) ? 1 : 0), parms, cap);
  else if (filter === 'hex') out = asciiHex(d, cap);
  else if (filter === 'a85') out = ascii85(d, cap);
  else out = runLength(d, cap);
  if (whole && !ENDED) unchecked();
  return out;
}

// --- a stream's dictionary -----------------------------------------------------------------------------------------------
// What is kept of the keys below: each value as a small tree ({ n } a name, a number, { r } a reference, { s } a string,
// { k } a keyword, { a: [...] } an array, { d: [...] } a dictionary as its tokens in order).
const KEPT_KEYS = new Set(['Length', 'Filter', 'F', 'DecodeParms', 'DP', 'N', 'First', 'Extends', 'Type']);
const pairs = (items) => {
  if (items.length % 2) unchecked();
  const m = new Map();
  for (let k = 0; k < items.length; k += 2) {
    if (!items[k] || items[k].n === undefined) unchecked();
    m.set(items[k].n, items[k + 1]);
  }
  return m;
};
// The one value of a kept key, or undefined; a key given twice, or a value that is not one, is Unchecked.
function oneValue(entries, key) {
  const list = entries.get(key);
  if (!list) return undefined;
  if (list.some((v) => v[0] && v[0].over)) tooBig();
  if (list.length !== 1 || list[0].length !== 1) unchecked();
  return list[0][0];
}
// Whether an object stream's filters are ones every reader undoes the same way: none, or Flate alone, with no predictor
// or a PNG one over whole bytes, its settings beside it in the same form (a name with a dictionary, an array with an
// array). The others are undone to look for what is refused, but what they give is not judged.
function plainFilters(entries) {
  const f = oneValue(entries, 'Filter');
  let p = oneValue(entries, 'DecodeParms');
  const none = (x) => x === undefined || x.k === 'null';
  if (f === undefined) return none(p);
  let name = f;
  if (f.a) {
    name = f.a[0];
    if (f.a.length !== 1 || !(none(p) || (p.a && p.a.length === 1))) return false;
    p = none(p) ? undefined : p.a[0];
  }
  if (FILTERS[name.n] !== 'flate') return false;
  if (none(p)) return true;
  if (!p.d) return false;
  const m = pairs(p.d);
  if (m.size * 2 !== p.d.length) return false;
  const predictor = m.has('Predictor') ? m.get('Predictor') : 1;
  if (predictor === 1) return true;
  const is = (key, v) => !m.has(key) || m.get(key) === v;
  return Number.isInteger(predictor) && predictor >= 10 && predictor <= 15 && is('Colors', 1) && is('BitsPerComponent', 8) && !m.has('BPC') && Number.isInteger(m.has('Columns') ? m.get('Columns') : 1);
}
function filterChain(entries) {
  // A reader takes /F and /DP for /Filter and /DecodeParms (the short names of a picture inside a page) here too.
  if (entries.has('F') || entries.has('DP')) unchecked();
  const f = oneValue(entries, 'Filter');
  const p = oneValue(entries, 'DecodeParms');
  if (f === undefined) return [];
  const names = f.n !== undefined ? [f] : f.a ? f.a : unchecked();
  if (names.length > LIMITS.filters) tooBig();
  let parms = [];
  if (p !== undefined && !(p.k === 'null')) parms = p.d ? [p] : p.a ? p.a : unchecked();
  return names.map((x, k) => {
    if (!x || x.n === undefined || !FILTERS[x.n]) unchecked();
    const q = parms[k];
    const map = q && q.d ? pairs(q.d) : q === undefined || q.k === 'null' ? new Map() : unchecked();
    const values = {};
    for (const [key, v] of map) values[key] = v;
    return { filter: FILTERS[x.n], parms: values };
  });
}

// --- the file ------------------------------------------------------------------------------------------------------------
// The file is read in windows of WINDOW bytes, each overlapping the next by OVERLAP, so a scan never holds the whole file:
// a token always lies whole inside the window it is read in, but for a string or a comment longer than a window, which
// is followed to its end a window at a time (any other token that long is not checked). An object
// stream's own bytes (at most LIMITS.rawStream) and what it decodes to are the only parts held whole.
const WINDOW = 1024 * 1024;
const OVERLAP = 64 * 1024;
// How deep a part read again as syntax (below) may lie inside another one that was.
const MAX_DEPTH = 4;
const ENDSTREAM = Buffer.from('endstream', 'latin1');
const ENDOBJ = Buffer.from('endobj', 'latin1');
const OBJ = Buffer.from('obj', 'latin1');
const TRAILER = Buffer.from('trailer', 'latin1');

// Where a scan's bytes come from: a Buffer (the checks), or an open file read with fs.readSync.
function readInto(fd, buf, pos, len) {
  let got = 0;
  while (got < len) {
    const r = fs.readSync(fd, buf, got, len - got, pos + got);
    if (!r) break;
    got += r;
  }
  return buf.subarray(0, got);
}
function bufferSource(b) {
  return { size: b.length, buffer: b, read: (pos, len) => b.subarray(pos, Math.min(b.length, pos + len)) };
}
function fileSource(fd, size) {
  return { size, fd, read: (pos, len) => { const k = Math.max(0, Math.min(len, size - pos)); return readInto(fd, Buffer.allocUnsafe(k), pos, k); } };
}
// `len` bytes from `pos` (at most a window and its overlap): a view of a Buffer, or read into the scan's one scratch
// buffer, good until the next call.
function chunk(ctx, pos, len) {
  len = Math.max(0, Math.min(len, WINDOW + OVERLAP, ctx.size - pos));
  if (ctx.src.buffer) return ctx.src.buffer.subarray(pos, pos + len);
  if (!ctx.scratch) ctx.scratch = Buffer.allocUnsafe(WINDOW + OVERLAP);
  return readInto(ctx.src.fd, ctx.scratch, pos, len);
}

// The object id ("N G") before the "obj" at `at` of `d`, whose first `lo` bytes are not looked at: { start, num, gen }; null
// where no reader could see one; or ODD where one could and the scan can't say which: with a comment between its parts, a
// number that is not only digits, or one that goes back past what is there to look at (`more`: `lo` is not where the
// bytes start). Whitespace and zeros of any length are looked through.
const ODD = 'odd';
const HEAD_BACK = 4096;
const isNumeric = (c) => isDigit(c) || c === 0x2b || c === 0x2d || c === 0x2e;
function idBefore(d, at, lo, more) {
  let k = at - 1;
  // Back over whitespace: false when a comment could end in it (a line end, with a "%" on the line before).
  const gap = () => {
    let line = false;
    while (k >= lo && CLS[d[k]] === WS) { if (d[k] === 0x0a || d[k] === 0x0d) line = true; k -= 1; }
    if (!line) return true;
    for (let j = k; j >= lo; j -= 1) { if (d[j] === 0x25) return false; if (d[j] === 0x0a || d[j] === 0x0d || k - j > HEAD_BACK) return k - j <= HEAD_BACK; }
    return !more;
  };
  const number = () => {
    let v = 0;
    let scale = 1;
    let n = 0;
    while (k >= lo && isNumeric(d[k])) { if (!isDigit(d[k])) v = NaN; else if (d[k] !== 0x30) v += (d[k] - 0x30) * scale; scale *= 10; k -= 1; n += 1; }
    return n ? v : -1;
  };
  if (!gap()) return ODD;
  if (k < lo) return more ? ODD : null;
  const gen = number();
  if (gen === -1) return null;
  if (k < lo && more) return ODD;
  const split = k >= lo && CLS[d[k]] === WS;
  if (Number.isNaN(gen)) return split || at - k > 2 ? ODD : null; // "3+0", "3.0.0", "3 0.0"; a dash alone after a word is none
  if (!split) return null;
  if (!gap()) return ODD;
  if (k < lo) return more ? ODD : null;
  const num = number();
  if (num === -1) return null;
  if (Number.isNaN(num) || (k < lo && more)) return ODD;
  return { start: k + 1, num, gen };
}

// The first place in `d` (from `from` to `to`) where a reader could start reading an object ("N G obj") or a trailer:
// its index, or -1. One that could be read in more than one way is noted as not judged (ctx.odd).
function objectStart(ctx, whole, from, to, more = false) {
  const d = whole.subarray(from, to); // every search ends at `to`
  let first = d.indexOf(TRAILER);
  for (let at = d.indexOf(OBJ); at >= 0 && (first < 0 || at < first); at = d.indexOf(OBJ, at + 3)) {
    if (at + 3 < d.length && CLS[d[at + 3]] === 0) continue; // "object", not "obj"
    const id = idBefore(d, at, 0, more);
    if (id === ODD) ctx.odd = true;
    else if (id) { first = first < 0 ? id.start : Math.min(first, id.start); break; }
  }
  return first < 0 ? -1 : from + first;
}
// The same over the scan's bytes from `from` to `to`, a window at a time: an absolute position, or -1.
function findObjectStart(ctx, from, to) {
  if (ctx.src.buffer) return objectStart(ctx, ctx.src.buffer, from, to);
  for (let p = from; p < to; p += WINDOW) {
    const cs = Math.max(from, p - HEAD_BACK);
    const d = chunk(ctx, cs, Math.min(to, p + WINDOW + 16) - cs);
    const at = objectStart(ctx, d, 0, d.length, cs > from);
    if (at >= 0) return cs + at;
  }
  return -1;
}
// Every "N G obj" in the file's bytes, wherever it stands: fn(id, the bytes, where they start, where what it holds does).
function eachHeader(ctx, fn) {
  for (let p = 0; p < ctx.size; p += WINDOW) {
    const cs = Math.max(0, p - HEAD_BACK);
    const d = chunk(ctx, cs, Math.min(ctx.size, p + WINDOW + 128) - cs);
    for (let at = d.indexOf(OBJ, p - cs); at >= 0 && at < p - cs + WINDOW; at = d.indexOf(OBJ, at + 3)) {
      const word = at + 3 < d.length && CLS[d[at + 3]] === 0;
      if (word && !isNumeric(d[at + 3])) continue;
      const id = idBefore(d, at, 0, cs > 0);
      if (word) { if (id) ctx.odd = true; continue; } // "5 0 obj123": the whole number 123, to the viewer
      if (id === ODD) ctx.odd = true; else if (id) fn(id, d, cs, at + 3);
    }
  }
}
// The first `needle` from `from` to `to`: an absolute position, or -1.
function findIn(ctx, needle, from, to) {
  if (ctx.src.buffer) { const at = ctx.src.buffer.subarray(from, to).indexOf(needle); return at >= 0 ? from + at : -1; }
  for (let p = from; p < to; p += WINDOW) {
    const d = chunk(ctx, p, Math.min(to - p, WINDOW + needle.length - 1));
    const at = d.indexOf(needle);
    if (at >= 0) return p + at;
  }
  return -1;
}

// Where a string or a comment that starts at `from` (its first byte `first`: "(", "<" or "%") and is longer than a window
// ends, read a window at a time as the tokenizer would: after its closing ")" (nested ones and escapes counted) or ">",
// at the end of its line, or at `to`.
function endOfLong(ctx, first, from, to) {
  let depth = 1;
  let escaped = false;
  for (let p = from + 1; p < to; p += WINDOW) {
    const d = chunk(ctx, p, Math.min(to - p, WINDOW));
    for (let k = 0; k < d.length; k += 1) {
      const c = d[k];
      if (first === 0x25) { if (c === 0x0a || c === 0x0d) return p + k; continue; }
      if (first === 0x3c) { if (c === 0x3e) return p + k + 1; continue; }
      if (escaped) { escaped = false; continue; }
      if (c === 0x5c) escaped = true;
      else if (c === 0x28) depth += 1;
      else if (c === 0x29) { depth -= 1; if (!depth) return p + k + 1; }
    }
  }
  return to;
}

// The integer objects ("N G obj <integer> endobj") of the whole file, for a stream whose /Length is a reference, found
// by a search of the bytes that no string, comment or stream can hide one from: idKey(num, gen) -> the integer, or null when
// that id is given more than once with different values or as something else too (a reader's cross-reference table
// picks one, and the scan can't know which). Made the first time a reference needs it, in two searches.
const idKey = (num, gen) => num * 65536 + gen;
function integerObjects(ctx) {
  if (ctx.lengths) return ctx.lengths;
  const found = new Map(); // id -> its place in the three lists: the value (NaN: more than one), how often an integer, how often at all
  const values = new Float64Array(LIMITS.integerObjects);
  const ints = new Uint32Array(LIMITS.integerObjects);
  const all = new Uint32Array(LIMITS.integerObjects);
  const each = (fn) => eachHeader(ctx, (id, d, cs, k) => { if (id.gen <= 65535 && Number.isSafeInteger(id.num)) fn(idKey(id.num, id.gen), d, k); });
  // Every id given as an integer, and how many times.
  each((key, d, k) => {
    const stop = Math.min(d.length, k + 64);
    while (k < stop && CLS[d[k]] === WS) k += 1;
    let v = 0;
    let n = 0;
    while (k < stop && isDigit(d[k])) { if (n < 15) v = v * 10 + d[k] - 0x30; k += 1; n += 1; }
    if (!n || n > 15 || k >= stop || CLS[d[k]] !== WS) return;
    while (k < stop && CLS[d[k]] === WS) k += 1;
    if (k + 6 > d.length || !d.subarray(k, k + 6).equals(ENDOBJ) || (k + 6 < d.length && CLS[d[k + 6]] === 0)) return;
    let at = found.get(key);
    if (at === undefined) {
      if (found.size >= LIMITS.integerObjects) tooBig();
      at = found.size;
      found.set(key, at);
      values[at] = v;
    } else if (values[at] !== v) values[at] = NaN;
    ints[at] += 1;
  });
  // Every time each of those ids is given at all.
  if (found.size) each((key) => { const at = found.get(key); if (at !== undefined) all[at] += 1; });
  ctx.lengths = { get: (key) => { const at = found.get(key); return at === undefined || all[at] !== ints[at] || Number.isNaN(values[at]) ? null : values[at]; } };
  return ctx.lengths;
}

// Where "endstream" stands at `p`, after at most 64 bytes of whitespace: its position, or -1.
function endstreamAt(ctx, p, to) {
  if (p > to) return -1;
  const d = chunk(ctx, p, Math.min(to - p, 64 + ENDSTREAM.length));
  let k = 0;
  while (k < Math.min(d.length, 64) && CLS[d[k]] === WS) k += 1;
  return k + ENDSTREAM.length <= d.length && d.subarray(k, k + ENDSTREAM.length).equals(ENDSTREAM) ? p + k : -1;
}

// A window for a scan `depth` deep, from `pos`, never past `to`. Each depth has its own buffer (for a file), used again
// by every scan at that depth.
function windowAt(ctx, depth, pos, to) {
  let w = ctx.wins[depth];
  if (!w) { w = { buf: ctx.src.buffer ? null : Buffer.allocUnsafe(WINDOW + OVERLAP), base: 0, b: null, last: true }; ctx.wins[depth] = w; }
  const len = Math.max(0, Math.min(WINDOW + OVERLAP, to - pos));
  w.base = pos;
  w.b = ctx.src.buffer ? ctx.src.buffer.subarray(pos, pos + len) : readInto(ctx.src.fd, w.buf, pos, len);
  w.last = pos + w.b.length >= to;
  return w;
}

// Runs `fn`, which reads other tokens, and puts the token just read back.
function keepingToken(fn) {
  const kept = [T_START, T_END, T_VAL, T_INT];
  const r = fn();
  [T_START, T_END, T_VAL, T_INT] = kept;
  return r;
}

// Reads the bytes from `from` to `to` as PDF syntax, token by token: null or { name, what }; throws Unchecked. A part it
// does not read as syntax (a string, a comment, a stream's bytes) that holds the start of an object is read again from
// that start, one level deeper.
function scanRange(ctx, from, to, depth) {
  if (depth > MAX_DEPTH) tooBig();
  const count = ctx.count;
  const lock = ctx.lock;
  if (depth) count.reread += 1;
  let w = windowAt(ctx, depth, from, to);
  let b = w.b;
  let i = 0;
  // Reads on from `abs`: in this window while a token there still has OVERLAP bytes after it (or the window is the
  // last), else from a new window that starts there (always, with `fresh`).
  const move = (abs, fresh = false) => {
    if (!fresh && abs >= w.base && abs <= w.base + b.length && (w.last || abs - w.base <= b.length - OVERLAP)) { i = abs - w.base; return; }
    w = windowAt(ctx, depth, abs, to);
    b = w.b;
    i = 0;
  };
  // A string's or a comment's bytes (lo to hi in the window), read again from the first object that starts in them.
  const inside = (lo, hi) => {
    const at = objectStart(ctx, b, lo, hi);
    return at >= 0 ? scanRange(ctx, w.base + at, w.base + hi, depth + 1) : null;
  };
  // Where the tokens are: how deep, whether the outermost is a dictionary, and in it whether a key was just read.
  let level = 0;
  let topDict = false;
  let afterKey = false;
  let entries = null; // the outermost dictionary's kept keys: key -> [value tokens, ...]
  let cap = null; // the value being kept: { items, stack, size }
  let closed = null; // entries of the dictionary that the last token closed
  let p1 = 0;
  let p2 = 0; // the kinds of the two tokens before
  let link = false;
  // For a locked PDF: the object being read, whose number its strings and streams are locked with; null where that is not
  // certain. And the outermost dictionary: where it starts, and whether it was read as a trailer.
  let owner = null;
  let v1 = 0;
  let v2 = 0; // the integers of the two tokens before
  let topAt = -1;
  let topRead = false;
  const shape = new Shape();
  const reset = () => { level = 0; topDict = false; afterKey = false; entries = null; cap = null; };
  const keep = (item) => {
    if (!cap) return;
    cap.size += 1;
    if (cap.size > LIMITS.captured) { cap.over = true; return; }
    const top = cap.stack[cap.stack.length - 1];
    if (item.k === 'R' && top.length >= 2 && typeof top[top.length - 1] === 'number' && typeof top[top.length - 2] === 'number') { const r = [top[top.length - 2], top[top.length - 1]]; top.length -= 2; top.push({ r }); return; }
    top.push(item);
  };
  const endValue = () => {
    if (!cap) return;
    // A value too long to keep counts as two, so it is never taken as the one value of its key.
    // A third value of one key says no more than the second did, and is not kept.
    const values = entries.get(cap.key);
    if (values.length < 2) values.push(cap.over ? [{ over: true }, { over: true }] : cap.items);
    cap = null;
  };

  for (;;) {
    if (!w.last && i > b.length - OVERLAP) move(w.base + i);
    if (i >= b.length) break;
    const kind = lex(b, i, b.length, link);
    // Whitespace to the window's end is skipped; a token that reaches it is read again from a window that starts with
    // it. A string or a comment longer than a window is followed to its end a window at a time (longEnd); any other
    // token that long is not checked.
    let longEnd = -1;
    if (!w.last && T_END >= b.length) {
      if (kind === EOF) { move(w.base + b.length, true); continue; }
      if (T_START !== 0) { move(w.base + T_START, true); continue; }
      if (kind !== STR && kind !== COMMENT) tooBig();
      longEnd = endOfLong(ctx, b[0], w.base, to);
    }
    if (kind === EOF) break;
    const start = T_START;
    const startAbs = w.base + start;
    i = T_END;
    // What the string or comment holds, read again from an object that starts in it.
    const body = () => {
      if (longEnd < 0) return inside(start + 1, i);
      const at = findObjectStart(ctx, startAbs + 1, longEnd);
      return at >= 0 ? scanRange(ctx, at, longEnd, depth + 1) : null;
    };
    const rereads = count.reread;
    if (kind === COMMENT) {
      const r = body();
      if (r) return r;
      if (count.reread !== rereads) owner = null;
      if (longEnd >= 0) move(longEnd, true);
      p1 = COMMENT; // not only whitespace between two parts of an object's header
      continue;
    }
    const wasClosed = closed;
    closed = null;
    if (longEnd >= 0) T_CUT = longEnd === to;
    if (!shape.step(kind)) ctx.odd = true;
    if (link && (kind === STR ? T_CUT || T_WIDE : kind !== NAME && kind !== DOPEN && kind !== DCLOSE && kind !== ACLOSE)) ctx.odd = true;
    if (link) {
      link = false;
      // An address that is readable text and not a web or email address is found at once. One that is not readable
      // text is what an encrypted PDF's strings look like: whether the file is encrypted is known only once its
      // trailer is read, so it is noted and judged at the end (run, below). With the lock open, the address is read
      // through it, and one that is no text there is doubt.
      if (kind === STR && lock) {
        const address = owner && unlock(lock, owner.num, owner.gen, Buffer.from(T_VAL), T_VAL.length >= LIMITS.linkKept);
        if (!address) doubt();
        if (!webLink(address)) return readableText(address) || marked(address) ? LINK_FOUND : doubt();
      } else if (kind === STR && !webLink(T_VAL)) { if (readableText(T_VAL)) return { name: 'URI', what: 'opens' }; ctx.unreadableLink = true; }
      if (kind === INT) unchecked();
    }
    if (kind === NAME) {
      const refused = refusedName(ctx);
      if (refused) return refused;
      if (T_VAL === 'URI') link = true;
      if (T_VAL === 'Encrypt') { ctx.encrypted = true; if (lock && said(keepingToken(() => lockValueAt(ctx, w.base + i))) !== lock.said) doubt(); }
      if (lock && T_VAL === 'Crypt') doubt(); // a part with its own lock
      if (lock && T_VAL === 'Root' && !topRead) {
        if (!topDict) doubt();
        topRead = true;
        const m = keepingToken(() => strictDictAt(ctx, topAt));
        sameLock(lock, m);
        if (m.has('Root')) ctx.trailers += 1;
      }
      if (level === 1 && topDict) {
        if (afterKey) { keep({ n: T_VAL }); afterKey = false; } else {
          endValue();
          afterKey = true;
          if (T_VAL !== null && KEPT_KEYS.has(T_VAL)) {
            const items = [];
            cap = { key: T_VAL, items, stack: [items], size: 0 };
            if (!entries.has(T_VAL)) entries.set(T_VAL, []);
          }
        }
      } else keep({ n: T_VAL });
    } else if (kind === INT || kind === REAL) {
      keep(kind === INT ? T_INT : 0.5);
      if (level === 1) afterKey = false;
    } else if (kind === STR) {
      const r = body();
      if (r) return r;
      if (count.reread !== rereads) owner = null;
      keep({ s: true });
      if (level === 1) afterKey = false;
      if (longEnd >= 0) move(longEnd, true);
    } else if (kind === DOPEN || kind === AOPEN) {
      if (level === 0) { reset(); topDict = kind === DOPEN; topAt = startAbs; topRead = false; if (topDict) entries = new Map(); } else {
        if (cap) { const box = []; keep(kind === DOPEN ? { d: box } : { a: box }); if (!cap.over) cap.stack.push(box); }
        if (level === 1) afterKey = false;
      }
      level += 1;
    } else if (kind === DCLOSE || kind === ACLOSE) {
      if (level > 0) level -= 1;
      if (level >= 1 && cap && cap.stack.length > 1) cap.stack.pop();
      if (level === 0 && topDict) {
        endValue();
        if (kind === DCLOSE) closed = entries;
        topDict = false;
        entries = null;
      }
    } else if (kind === KW) {
      const word = T_VAL;
      if (word === 'obj') {
        if (p1 === INT && p2 === INT) {
          ctx.sawObj = true;
          count.objects += 1;
          if (count.objects > LIMITS.objects) tooBig();
          // One that starts inside another's dictionary: a reader could be in either.
          owner = level === 0 && v2 >= 0 && v1 >= 0 ? { num: v2, gen: v1 } : null;
        } else { owner = null; ctx.odd = true; } // a header a reader could read in another way
        reset();
        shape.begin();
      } else if (word === 'stream' && wasClosed) {
        const r = stream(ctx, b, w.base, i, wasClosed, to, depth, owner);
        if (r.found) return r.found;
        move(r.resume);
        reset();
      } else if (word === 'endobj' || word === 'endstream' || word === 'trailer' || word === 'xref' || word === 'startxref') { reset(); if (word !== 'endstream') owner = null; if (word === 'trailer') shape.begin(); }
      else { keep({ k: word }); if (level === 1 && word !== 'R') afterKey = false; }
    }
    p2 = p1;
    p1 = kind;
    v2 = v1;
    v1 = kind === INT ? T_INT : 0;
  }
  // An object that goes on past the end of a part read again: a reader that started in it would read on, and see what the
  // scan reads as something else. At the end of the file it is one with no end.
  if (shape.unfinished(depth > 0)) ctx.odd = true;
  return null;
}

// Where a stream's data starts: on the line after its keyword, which ends at `i` of `b`; -1 where no line ends near it.
function dataStart(b, i) {
  for (let k = i; k < Math.min(b.length, i + 256); k += 1) {
    if (b[k] === 0x0a) return k + 1;
    if (b[k] === 0x0d) return b[k + 1] === 0x0a ? k + 2 : k + 1;
  }
  return -1;
}
// A stream's bytes through its filters, within the budget: what each filter gives counts, not only the last, so a chain
// that unpacks a lot and then gives nothing is stopped too. With `whole`, the first filter must end inside them.
function decodeChain(ctx, d, chain, whole) {
  const count = ctx.count;
  chain.forEach((step, k) => {
    const left = Math.min(LIMITS.streamOut, LIMITS.allOut - count.out);
    if (left <= 0) tooBig();
    d = decodeOne(d, step.filter, step.parms, left, whole && k === 0);
    count.out += d.length;
  });
  if (count.out > LIMITS.allOut) tooBig();
  return d;
}

// The stream whose keyword ends at `i` of the window `b` (which starts at `base`), with the dictionary before it. Where
// it ends: at its /Length when "endstream" stands there; a /Length given by reference is read from that integer object
// (integerObjects), and one that can't be, or that does not end at "endstream", leaves the PDF unchecked (security QA
// round 2, round 2: a reader uses the referenced length while the first "endstream" stood inside the data); with no
// /Length, or a direct one that does not end there, at the first "endstream". Its bytes, where they hold the start of
// an object, are read again as syntax from there; an object stream is also decoded and read. Answers { resume } (where
// its "endstream" is) or { found }. `owner` is the object it stands in ({ num, gen }, or null), which a locked one is
// opened with.
function stream(ctx, b, base, i, entries, to, depth, owner) {
  const count = ctx.count;
  count.streams += 1;
  if (count.streams > LIMITS.streams) tooBig();
  const line = dataStart(b, i);
  if (line < 0) ctx.odd = true;
  const s = base + (line < 0 ? i : line);
  let end = -1;
  let resume = -1;
  let byLength = false; // ended by a /Length given in the dictionary itself, which a reader reads the same way
  let byReference = -1; // or by one in that object
  const lengthItems = entries.get('Length');
  const L = lengthItems && lengthItems.length === 1 && lengthItems[0].length === 1 ? lengthItems[0][0] : null;
  if (typeof L === 'number' && Number.isInteger(L) && L >= 0 && s + L <= to) {
    const at = endstreamAt(ctx, s + L, to);
    if (at >= 0) { end = s + L; resume = at; byLength = true; }
  } else if (L && L.r) {
    const v = Number.isInteger(L.r[0]) && Number.isInteger(L.r[1]) && L.r[0] >= 0 && L.r[1] >= 0 && L.r[1] <= 65535 ? integerObjects(ctx).get(idKey(L.r[0], L.r[1])) : undefined;
    const at = Number.isInteger(v) && s + v <= to ? endstreamAt(ctx, s + v, to) : -1;
    if (at < 0) unchecked();
    end = s + v;
    resume = at;
    byReference = L.r[1] === 0 ? L.r[0] : Infinity; // of another generation, a reader may take the one before it
  }
  if (end < 0) {
    const at = findIn(ctx, ENDSTREAM, s, to);
    if (at < 0) { end = to; resume = to; } else {
      end = at;
      const before = chunk(ctx, Math.max(s, at - 2), at - Math.max(s, at - 2));
      if (end > s && before[before.length - 1] === 0x0a) end -= 1;
      if (end > s && before[before.length - 1 - (at - end)] === 0x0d) end -= 1;
      resume = at;
    }
  }
  // Its bytes, where they hold the start of an object.
  const at = findObjectStart(ctx, s, end);
  if (at >= 0) {
    const found = scanRange(ctx, at, end, depth + 1);
    if (found) return { found };
  }
  const typeList = entries.get('Type') || [];
  const objectStream = entries.has('N') || entries.has('First') || entries.has('Extends') || typeList.some((v) => v.some((x) => x && x.n === 'ObjStm'));
  if (objectStream) {
    count.decoded += 1;
    if (count.decoded > LIMITS.decodedStreams) tooBig();
    if (end - s > LIMITS.rawStream) tooBig();
    let d = ctx.src.read(s, end - s);
    const chain = filterChain(entries);
    // Not ended by its own /Length, a reader may take more of it: its first filter must end inside what the scan took.
    if (!byLength && !chain.length) unchecked();
    if (ctx.lock) {
      // Locked with its own object's number. One that is not plainly an object stream could be left unlocked by a reader.
      if (!owner || (typeList.length && !(typeList.length === 1 && typeList[0].length === 1 && typeList[0][0].n === 'ObjStm'))) doubt();
      d = unlock(ctx.lock, owner.num, owner.gen, d) || unchecked();
    }
    // Read through its whole filters where it can be; a part of it, only to look for what is refused.
    const raw = d;
    ROWS_CUT = false;
    let whole = true;
    try {
      d = decodeChain(ctx, raw, chain, true);
    } catch (err) {
      if (!(err instanceof Unchecked) || err.why !== 'part') throw err;
      whole = false;
      d = decodeChain(ctx, raw, chain, !byLength);
    }
    const plain = whole && !ROWS_CUT && plainFilters(entries);
    // Where it ends, as every reader finds it: at its own /Length, or at one in an object given once and never packed
    // in an object stream (run), with "endstream" there as a word of its own.
    // One with no /First (a colour profile, whose /N counts its colours) holds no objects to any reader.
    if (entries.has('First')) {
      if (byReference >= 0) { if (byReference > PACKED_MAX) ctx.odd = true; else ctx.lengthRefs.add(byReference); }
      const after = ctx.src.read(resume + ENDSTREAM.length, 1);
      if (!plain || (!byLength && byReference < 0) || (after.length && CLS[after[0]] === 0)) ctx.odd = true;
      const found = packedObjects(ctx, d, oneValue(entries, 'N'), oneValue(entries, 'First'));
      if (found) return { found };
    }
    // A name that reading did not see as one (inside what it read as a string, or where the objects are not plain) is
    // found as well.
    const inString = anyNameIn(ctx, d, 0, d.length);
    if (inString) return { found: inString };
  }
  return { resume };
}

// --- the lock ------------------------------------------------------------------------------------------------------------
// Where the file's lock entry (/Encrypt with a reference or a dictionary after it) has its value, looked for from the end
// of the file, where a reader finds it: a position, or -1. It says why a scan stopped, and which lock to open; it never
// makes a PDF pass.
const ENCRYPT = Buffer.from('/Encrypt', 'latin1');
function lockEntryAt(ctx) {
  for (let stop = ctx.size; stop > 0; stop -= WINDOW) {
    const from = Math.max(0, stop - WINDOW);
    const d = chunk(ctx, from, stop - from + 64); // the name and what follows it, across the window's edge
    for (let at = d.lastIndexOf(ENCRYPT); at >= 0; at = at ? d.lastIndexOf(ENCRYPT, at - 1) : -1) {
      let k = at + ENCRYPT.length;
      if (CLS[d[k]] === 0) continue; // a longer name (/EncryptMetadata)
      while (k < Math.min(d.length, at + 48) && CLS[d[k]] === WS) k += 1;
      if (isDigit(d[k]) || (d[k] === 0x3c && d[k + 1] === 0x3c)) return from + k;
    }
  }
  return -1;
}

// Reads tokens from `pos` on, comments left out, with a small window of its own. A token it can't hold whole is doubt.
const CURSOR = 64 * 1024;
class Cursor {
  constructor(ctx, pos) { this.ctx = ctx; this.fill(pos); }
  fill(pos) { this.base = pos; this.i = 0; this.b = Buffer.from(this.ctx.src.read(pos, CURSOR)); this.last = pos + this.b.length >= this.ctx.size; }
  get pos() { return this.base + this.i; }
  // The next token's kind (see lex); T_START and T_END are in this.b.
  next() {
    for (;;) {
      const kind = lex(this.b, this.i, this.b.length, true);
      if (!this.last && T_END >= this.b.length) {
        if (kind !== EOF && T_START === 0) doubt();
        this.fill(this.base + (kind === EOF ? this.b.length : T_START));
        continue;
      }
      this.i = T_END;
      if (kind !== COMMENT) return kind;
    }
  }
}

// One value read strictly, its first token already read (`kind`): the small tree of a kept key (above), with a string's
// bytes, and a dictionary as { d, m }: its tokens in order and a Map of its keys. A key that is not a name or is given
// twice, a word that is not a value, a string longer than the scan keeps or a value that does not end is doubt, since
// two readers could take it differently.
function strictValue(c, kind, budget = { left: LIMITS.lockTokens }, depth = 0) {
  budget.left -= 1;
  if (budget.left < 0 || depth > 8) doubt();
  if (kind === NAME) return T_VAL === null ? doubt() : { n: T_VAL };
  if (kind === INT) return Number.isSafeInteger(T_INT) ? T_INT : doubt();
  if (kind === REAL) return 0.5;
  if (kind === STR) return T_VAL.length < LIMITS.linkKept ? { s: Buffer.from(T_VAL) } : doubt();
  if (kind === KW) return ['true', 'false', 'null'].includes(T_VAL) ? { k: T_VAL } : doubt();
  if (kind !== DOPEN && kind !== AOPEN) doubt();
  const close = kind === DOPEN ? DCLOSE : ACLOSE;
  const list = [];
  for (let k = c.next(); k !== close; k = c.next()) {
    if (k === KW && T_VAL === 'R') {
      const gen = list.pop();
      const num = list.pop();
      if (!Number.isInteger(num) || !Number.isInteger(gen) || num < 0 || gen < 0) doubt();
      list.push({ r: [num, gen] });
    } else list.push(strictValue(c, k, budget, depth + 1));
  }
  if (kind === AOPEN) return { a: list };
  if (list.length % 2) doubt();
  const m = new Map();
  for (let k = 0; k < list.length; k += 2) {
    if (list[k].n === undefined || m.has(list[k].n)) doubt();
    m.set(list[k].n, list[k + 1]);
  }
  return { d: list, m };
}
// What a value says, for comparing two.
const said = (v) => (typeof v === 'number' ? String(v) : v.s ? `<${v.s.toString('hex')}>` : v.n !== undefined ? `/${JSON.stringify(v.n)}` : v.r ? `${v.r.join(' ')} R` : v.k ? v.k : `[${v.d ? 'd' : 'a'} ${(v.d || v.a).map(said).join(' ')}]`);

// The value of a lock entry at `pos`: a reference or a dictionary.
function lockValueAt(ctx, pos) {
  if ((ctx.count.locks += 1) > LIMITS.lockChecks) doubt();
  const c = new Cursor(ctx, pos);
  const kind = c.next();
  if (kind === DOPEN) return strictValue(c, kind);
  if (kind !== INT || !Number.isSafeInteger(T_INT) || T_INT < 0) doubt();
  const num = T_INT;
  if (c.next() !== INT || !Number.isSafeInteger(T_INT) || T_INT < 0) doubt();
  const gen = T_INT;
  if (c.next() !== KW || T_VAL !== 'R') doubt();
  return { r: [num, gen] };
}
function strictDictAt(ctx, pos) {
  if ((ctx.count.locks += 1) > LIMITS.lockChecks) doubt();
  const c = new Cursor(ctx, pos);
  return c.next() === DOPEN ? strictValue(c, DOPEN).m : doubt();
}
// The first part of a trailer's /ID, empty with none.
function firstId(m) {
  const id = m.get('ID');
  if (id === undefined) return Buffer.alloc(0);
  return id.a && id.a.length && id.a[0].s ? id.a[0].s : doubt();
}
// A dictionary a reader could take for the file's trailer (it has a /Root) names the same lock, and the same /ID where the
// key is made from it: a reader that took one without it would read the file as not locked, and see other things.
function sameLock(lock, m) {
  if (!m.has('Root')) return;
  const e = m.get('Encrypt');
  if (e === undefined || said(e) !== lock.said) doubt();
  if (lock.method !== 'aes256' && !firstId(m).equals(lock.id)) doubt();
}

// Every "<num> G obj" in the file's bytes, wherever it stands: [{ gen, start, after }] (where its number starts and where
// what it holds does).
function headersOf(ctx, num) {
  const out = [];
  eachHeader(ctx, (id, d, cs, after) => {
    if (id.num !== num) return;
    if (out.length >= 64) doubt();
    out.push({ gen: id.gen, start: cs + id.start, after: cs + after });
  });
  return out;
}

// Follows the file's own cross-reference from `start`, as a reader does, strictly: every section reads to its end, the first
// trailer names the lock, and each section that has the lock's object leads to one of `heads` (null when the lock is
// written in the trailer itself). Answers the first trailer. Anything else is doubt: a reader that did not find the lock's
// object would read the file as not locked.
function followXref(ctx, start, num, heads) {
  const queue = [start];
  const seen = new Set();
  let first = null;
  let led = heads === null;
  const row = (n, used, offset, gen) => {
    if (n === 0 && used !== 0) doubt(); // object 0 is always free; a reader gives the section up where it is not
    if (heads === null || n !== num) return;
    if (used !== 1) doubt();
    let at = offset;
    const d = ctx.src.read(offset, 64);
    while (at - offset < d.length && CLS[d[at - offset]] === WS) at += 1;
    if (!heads.some((h) => h.start === at && h.gen === gen)) doubt();
    led = true;
  };
  while (queue.length) {
    const pos = queue.shift();
    if (seen.has(pos)) continue;
    seen.add(pos);
    if (seen.size > LIMITS.sections || !Number.isInteger(pos) || pos <= 0 || pos >= ctx.size) doubt();
    const c = new Cursor(ctx, pos);
    const kind = c.next();
    let m;
    if (kind === KW && T_VAL === 'xref') {
      for (;;) {
        const k = c.next();
        if (k === KW && T_VAL === 'trailer') break;
        if (k !== INT) doubt();
        const from = T_INT;
        if (c.next() !== INT) doubt();
        const count = T_INT;
        if (!(from >= 0) || !(count >= 0)) doubt();
        for (let i = 0; i < count; i += 1) {
          if ((ctx.count.rows += 1) > LIMITS.objects) tooBig();
          if (c.next() !== INT) doubt();
          const offset = T_INT;
          if (c.next() !== INT) doubt();
          const gen = T_INT;
          if (c.next() !== KW || (T_VAL !== 'n' && T_VAL !== 'f')) doubt();
          const used = T_VAL === 'n' ? 1 : 0;
          if (i === 0 && !used && from === 1) doubt(); // a table that starts one late: readers mend it in their own ways
          row(from + i, used, offset, gen);
        }
      }
      if (c.next() !== DOPEN) doubt();
      m = strictValue(c, DOPEN).m;
      if (m.has('XRefStm')) queue.push(m.get('XRefStm'));
    } else if (kind === INT) {
      if (c.next() !== INT || c.next() !== KW || T_VAL !== 'obj' || c.next() !== DOPEN) doubt();
      m = strictValue(c, DOPEN).m;
      if (c.next() !== KW || T_VAL !== 'stream') doubt();
      xrefStream(ctx, m, c.pos, row);
    } else doubt();
    if (!first) first = m;
    if (m.has('Prev')) queue.push(m.get('Prev'));
  }
  return led && first.has('Root') ? first : doubt();
}
// A cross-reference stream's rows, its data after `pos` (the end of its "stream"), each given to `row`.
function xrefStream(ctx, m, pos, row) {
  const type = m.get('Type');
  const length = m.get('Length');
  const w = m.get('W');
  if (!type || type.n !== 'XRef' || !Number.isInteger(length) || length < 0 || length > LIMITS.rawStream) doubt();
  if (!w || !w.a || w.a.length !== 3 || !w.a.every((x) => Number.isInteger(x) && x >= 0 && x <= 8)) doubt();
  const size = w.a[0] + w.a[1] + w.a[2];
  const index = m.has('Index') ? m.get('Index').a : [0, m.get('Size')];
  if (!size || !index || index.length % 2 || !index.every((x) => Number.isInteger(x) && x >= 0)) doubt();
  const line = dataStart(ctx.src.read(pos, 256), 0);
  if (line < 0) doubt();
  const start = pos + line;
  if (endstreamAt(ctx, start + length, ctx.size) < 0) doubt();
  const d = decodeChain(ctx, ctx.src.read(start, length), filterChain(new Map([...m].map(([k, v]) => [k, [[v]]]))), true);
  let at = 0;
  const field = (n, none) => { if (!n) return none; let v = 0; for (let k = 0; k < n; k += 1) v = v * 256 + d[at + k]; at += n; return v; };
  for (let k = 0; k < index.length; k += 2) {
    if (at + index[k + 1] * size > d.length) doubt();
    for (let i = 0; i < index[k + 1]; i += 1) {
      if ((ctx.count.rows += 1) > LIMITS.objects) tooBig();
      const used = field(w.a[0], 1);
      const offset = field(w.a[1], 0);
      const gen = field(w.a[2], 0);
      if (used > 2) doubt();
      row(index[k] + i, used, offset, gen);
    }
  }
}
// Where a reader starts on the cross-reference: what the last "startxref" says, and, for a file laid out to open page by
// page (/Linearized in its first object), also right after its first object. Both must hold.
const STARTXREF = Buffer.from('startxref', 'latin1');
function xrefStarts(ctx) {
  const base = Math.max(0, ctx.size - 1024);
  const tail = ctx.src.read(base, 1024);
  const at = tail.lastIndexOf(STARTXREF);
  if (at < 0) doubt();
  // Its number right after it: a reader that met anything else there would not follow the cross-reference at all.
  let k = at + STARTXREF.length;
  while (CLS[tail[k]] === WS) k += 1;
  let start = 0;
  let digits = 0;
  while (isDigit(tail[k])) { start = start * 10 + tail[k] - 0x30; k += 1; digits += 1; }
  if (!digits || digits > 15 || CLS[tail[k]] !== WS) doubt();
  const starts = [start];
  const head = new Cursor(ctx, 0);
  for (let t = 0; t < 64; t += 1) {
    const kind = head.next();
    if (kind === EOF || (kind === KW && T_VAL === 'endobj')) break;
    if (kind === NAME && T_VAL === 'Linearized') {
      const end = findIn(ctx, ENDOBJ, 0, Math.min(ctx.size, 1024)); // as far as the viewer looks for it
      if (end < 0) doubt();
      starts.push(end + ENDOBJ.length);
      break;
    }
  }
  return starts;
}

// The file's lock, opened with the empty password: { method, key, said, id }, or null when there is any doubt. `pos` is where
// its entry's value stands.
function readLock(ctx, pos) {
  try {
    const entry = lockValueAt(ctx, pos);
    let heads = null;
    let m = entry.m;
    if (entry.r) {
      heads = headersOf(ctx, entry.r[0]);
      if (!heads.length || heads.some((h) => h.gen !== entry.r[1])) doubt();
      const all = heads.map((h) => {
        const c = new Cursor(ctx, h.after);
        if (c.next() !== DOPEN) doubt();
        const v = strictValue(c, DOPEN);
        return c.next() === KW && T_VAL === 'endobj' ? v : doubt();
      });
      if (all.some((v) => said(v) !== said(all[0]))) doubt(); // the same object given twice, with different locks
      m = all[0].m;
    }
    // An AES-256 lock says by itself whether the empty password opens it; the others need the file's /ID first (below).
    if (m.get('V') === 5 && openLock(m, Buffer.alloc(0))) ctx.opens = true;
    const tops = xrefStarts(ctx).map((at) => followXref(ctx, at, entry.r ? entry.r[0] : -1, heads));
    const id = firstId(tops[0]);
    const opened = openLock(m, id);
    if (!opened) return null;
    ctx.opens = true; // no password is asked, whatever else is in doubt
    const lock = { ...opened, said: said(entry), id };
    for (const top of tops) sameLock(lock, top);
    return lock;
  } catch (err) {
    if (err instanceof Unchecked) return null;
    throw err;
  }
}

// The reason a person reads: 'password' only when the lock asks for one or could not be read. A lock the empty password
// opened asks nobody for a password, so a doubt about the rest of the file is 'part'. It changes the words, never the answer.
const lockWhy = (ctx, why) => (why === 'password' && ctx.opens ? 'part' : why);

// What the scan answers (decision 18, step 3): a refused name or link it finds, first; then a damaged file (no %%EOF and
// startxref or trailer in its last kilobyte, or no object); then what it could not judge, { refuse: 'unchecked', why }:
// a part it could not read within its bounds, or a locked PDF (its /Encrypt) whose lock did not open with the empty
// password, whose strings and streams the scan can't read. The lock is read before anything else, so what a scan meets on
// its way (a link's locked address) is never taken for what it is not. A link whose address is not readable text in a PDF that is not encrypted is a link to no web or email
// address, so found, also when the scan then stopped at something it could not judge.
function run(src) {
  if (src.size < 8 || src.read(0, 5).latin1Slice(0, 5) !== '%PDF-') return { refuse: 'damaged' };
  const ctx = { src, size: src.size, count: { objects: 0, streams: 0, decoded: 0, out: 0, reread: 0, locks: 0, rows: 0 }, wins: [], lengths: null, scratch: null, sawObj: false, encrypted: false, unreadableLink: false, holdsFiles: false, lock: null, opens: false, trailers: 0, odd: false, packed: null, lengthRefs: new Set() };
  const tail = src.read(Math.max(0, src.size - 1024), 1024);
  const cutShort = tail.indexOf('%%EOF') < 0 || (tail.indexOf('startxref') < 0 && tail.indexOf(TRAILER) < 0);
  const lockAt = lockEntryAt(ctx);
  if (lockAt >= 0) ctx.lock = readLock(ctx, lockAt);
  let found;
  try {
    found = scanRange(ctx, 0, src.size, 0);
  } catch (err) {
    if (!(err instanceof Unchecked)) throw err;
    const shut = (ctx.encrypted || lockAt >= 0) && !ctx.lock; // not opened, or opened with something about it in doubt
    if (ctx.unreadableLink && !shut) return LINK_FOUND;
    if (cutShort) return { refuse: 'damaged' };
    return { refuse: 'unchecked', why: lockWhy(ctx, shut ? 'password' : err.why) };
  }
  if (found) return found;
  if (ctx.unreadableLink && !ctx.encrypted) return LINK_FOUND;
  if (!ctx.sawObj || cutShort) return { refuse: 'damaged' };
  // Locked and not opened; or opened, and no trailer in the file says it is locked.
  if (ctx.lock ? !ctx.trailers : ctx.encrypted) return { refuse: 'unchecked', why: lockWhy(ctx, 'password') };
  for (const n of ctx.lengthRefs) if (ctx.packed && ctx.packed[n >> 3] & (1 << (n & 7))) ctx.odd = true;
  // Something a reader could take another way than the scan did: what the scan saw is not all there may be.
  if (ctx.odd) return { refuse: 'unchecked', why: 'part' };
  return ctx.holdsFiles ? { holdsFiles: true } : null;
}
function answer(fn) {
  try {
    return fn();
  } catch (err) {
    if (err instanceof Unchecked) return { refuse: 'unchecked', why: err.why };
    throw err;
  }
}

// The scan of a whole PDF held in a Buffer: null, { holdsFiles: true }, { name, what }, { refuse: 'damaged' } or
// { refuse: 'unchecked', why }.
function pdfScan(b) {
  return answer(() => run(bufferSource(b)));
}
// The same for a file, read a window at a time.
function pdfScanFile(file) {
  const fd = fs.openSync(file, 'r');
  try {
    return answer(() => run(fileSource(fd, fs.fstatSync(fd).size)));
  } finally {
    fs.closeSync(fd);
  }
}

module.exports = { pdfScan, pdfScanFile, ACTIVE_NAMES, LIMITS, WINDOW };
