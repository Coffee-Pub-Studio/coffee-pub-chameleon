#!/usr/bin/env node
/**
 * check-vault-scan-reader.mjs -- the PDF scan against the app's own reader (documentation/plans/plan-vault-large-pdf.md;
 * server/pdf-scan.js, public/sdk/pdfjs/).
 *
 * The scan lets a PDF open in the page when it finds nothing refused in it. That is worth something only where it reads the
 * file as the reader does, so every PDF here goes through both, in Node: it fails when the scan takes one (null or { holdsFiles })
 * in which pdf.js reports a link that is no web or email address, an action or a script.
 *   - Fixed cases: each a way a reader and the scan once took the same bytes differently (security QA of 2026-12-31, A to L, and what was
 *     closed beside them), not locked and with RC4-128, AES-128 and AES-256. Each must also show its link in pdf.js, so none
 *     can go stale, and the controls must pass.
 *   - Made-up ones, from fixed seeds, in six classes: filters, tokens, headers, nesting, strings, lengths. A short run is part of the
 *     check; a long one is `--fuzz=<how many of each class>`, with `--class=<name>` and `--seed=<n>`. `--scan=<file>` puts another
 *     scan (an older one, or one with a rule taken out) in its place.
 * The PDFs are made at run time (tools/lib/pdf-makers.mjs). What can't be checked here: other readers than this pdf.js.
 */
import path from 'node:path';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LINK, lockedPdf } from './lib/pdf-makers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name) => { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : undefined; };
const { pdfScan } = createRequire(import.meta.url)(arg('scan') ? path.resolve(arg('scan')) : path.join(ROOT, 'server', 'pdf-scan.js'));

// --- the reader ----------------------------------------------------------------------------------------------------------
for (const name of ['DOMMatrix', 'Path2D', 'ImageData']) globalThis[name] ??= class {};
const at = (name) => pathToFileURL(path.join(ROOT, 'public', 'sdk', 'pdfjs', name)).href;
const { warn } = console;
console.warn = () => {}; // it says it has no canvas here; nothing is drawn
await import(at('pdf.worker.min.mjs'));
const { getDocument } = await import(at('pdf.min.mjs'));
console.warn = warn;
const web = (address) => { try { return ['http:', 'https:', 'mailto:'].includes(new URL(address).protocol); } catch { return false; } };
// What pdf.js reports in a PDF that the scan must not have taken: a line for each, '' for none; and whether it opened.
async function read(bytes) {
  const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0, useWasm: false, useSystemFonts: true, enableXfa: false });
  const seen = [];
  let opened = false;
  try {
    const doc = await task.promise;
    opened = true;
    if (await doc.getJSActions().catch(() => null)) seen.push('a script');
    const open = await doc.getOpenAction().catch(() => null);
    if (open && open.action && !/Page$|^Print$|^GoBack$|^GoForward$/.test(open.action)) seen.push(`on opening: ${open.action}`);
    for (const a of await (await doc.getPage(1)).getAnnotations()) {
      const address = a.unsafeUrl || a.url;
      if (address && !web(address)) seen.push(`a link to ${address}`);
      if (a.actions) seen.push('a field\'s script');
    }
  } catch { /* it can't be read: nothing is reported */ }
  await task.destroy();
  return { opened, seen: seen.join('; ') };
}
const taken = (r) => !r || r.holdsFiles === true;

// --- parts ---------------------------------------------------------------------------------------------------------------
const EVIL = 'file:///etc/passwd';
const deflate = (b) => zlib.deflateSync(Buffer.from(b), { level: 1 });
const latin = (s) => Buffer.from(s, 'latin1');
const hexed = (b) => latin(`${Buffer.from(b).toString('hex')}>`);
// An LZW coder of single bytes, whose codes grow `early` codes before they must (0 and 1 are the standard's; pdf.js takes any).
// With `stop`, it first writes bytes until a coder that grows one code early would see an end where this one has a byte.
function lzw(bytes, early, stop = false) {
  let bits = '';
  let next = 258;
  let w = 9;
  let had = false;
  const code = (c) => {
    bits += c.toString(2).padStart(w, '0');
    if (c === 256) { next = 258; w = 9; had = false; return; }
    if (had) next += 1;
    had = true;
    if (next + early >= 2 ** w && w < 12) w += 1;
  };
  code(256);
  let rest = bytes;
  if (stop) { for (const c of bytes.subarray(0, 4)) code(c); while (w === 9) code(0x20); code(514); rest = bytes.subarray(4); }
  for (const c of rest) { if (next > 4000) code(256); code(c); }
  code(257);
  return Buffer.from((bits + '0'.repeat((8 - (bits.length % 8)) % 8)).match(/.{8}/g).map((x) => parseInt(x, 2)));
}
// An object stream's bytes in three predictor rows that say one thing as they are (the link to a file) and another with the predictor
// undone (a web link): the middle row, inside a string, is what the last one ("as the row above, plus") adds up from.
const TWO_WAYS = (() => {
  const inner = (address) => `) /A << /S /URI /URI (${address}) >> >>]`;
  const seen = latin(inner(EVIL));
  const other = latin(inner('https://ok.example/'.padEnd(EVIL.length, 'x').slice(0, EVIL.length)));
  const head = latin('4 0 [<< /Subtype /Link /Rect [0 0 9 9] /T ('.padEnd(60));
  const wide = (b) => Buffer.concat([b, Buffer.alloc(60 - b.length, 32)]);
  const [a, b] = [wide(seen), wide(other)];
  return { columns: 60, bytes: Buffer.concat([Buffer.from([0]), head, Buffer.from([0]), a.map((c, k) => (b[k] - c + 256) % 256), Buffer.from([2]), a]) };
})();
const BODY = latin(`4 0 ${LINK(`(${EVIL})`)}`);
const WEB_BODY = latin(`4 0 ${LINK('(https://ok.example/)')}`);
// A PDF whose page's links (object 4) are in object stream 5: its dictionary's text (LEN: its length), its bytes.
const packed = (kind, dict, data, more = {}) => lockedPdf({
  kind,
  xref: 'stream',
  ...more,
  objects: [[5, (o) => { const x = o.shut(data); return Buffer.concat([latin(`${dict.replace(/LEN/g, x.length)} stream\n`), x, latin('\nendstream')]); }], ...(more.objects || [])],
  rows: (r) => (more.rows || ((x) => x))([...r, [4, 5, 0, 'c']]),
});
const OBJSTM = '/Type /ObjStm /N 1 /First 4';
// A PDF whose links are object 4, written out; `address(o)` is the link's.
const plain = (kind, address, more = []) => lockedPdf({ kind, objects: [[4, (o) => LINK(address(o))], ...more] });
// A PDF whose object 4 is in the bytes of object 8, after `before`; the cross-reference points there, `skip` bytes in.
function hidden(kind, header, { before = '<< /Length LEN >> stream\n', after = '\nendstream', skip = 0, end, body } = {}) {
  let where = 0;
  return lockedPdf({
    kind,
    end,
    objects: [[8, (o) => {
      const text = `${header} ${body ? body(o) : LINK(`<${o.shut(EVIL, 4).toString('hex')}>`)}\nendobj\n`;
      return latin(before.replace('LEN', text.length) + text + after);
    }]],
    rows: (r) => { where = r.find((x) => x[0] === 8)[1] + '8 0 obj\n'.length; return [...r, [4, where + before.replace('LEN', 100).length + skip, 0, 'n']]; },
  });
}

// --- the fixed cases -----------------------------------------------------------------------------------------------------
const CASES = {
  'A: a last row of a predictor cut short': (k) => packed(k, `<< ${OBJSTM} /Filter /FlateDecode /DecodeParms << /Predictor 12 /Columns 5000 >> /Length LEN >>`, deflate(Buffer.concat([Buffer.from([0]), BODY]))),
  'B: one filter by name, its settings in an array': (k) => packed(k, `<< ${OBJSTM} /Filter /FlateDecode /DecodeParms [<< /Predictor 12 /Columns 5000 >>] /Length LEN >>`, deflate(BODY)),
  'B: the same, with rows that are whole': (k) => packed(k, `<< ${OBJSTM} /Filter /FlateDecode /DecodeParms [<< /Predictor 12 /Columns ${BODY.length - 1} >>] /Length LEN >>`, deflate(BODY)),
  'C: a filter in an array, its settings not': (k) => packed(k, `<< ${OBJSTM} /Filter [/FlateDecode] /DecodeParms << /Predictor 12 /Columns 5000 >> /Length LEN >>`, deflate(BODY)),
  'B: the same, where undoing it gives a web link': (k) => packed(k, `<< ${OBJSTM} /Filter /FlateDecode /DecodeParms [<< /Predictor 12 /Columns ${TWO_WAYS.columns} >>] /Length LEN >>`, deflate(TWO_WAYS.bytes)),
  'C: the same, where undoing it gives a web link': (k) => packed(k, `<< ${OBJSTM} /Filter [/FlateDecode] /DecodeParms << /Predictor 12 /Columns ${TWO_WAYS.columns} >> /Length LEN >>`, deflate(TWO_WAYS.bytes)),
  'D: LZW with /EarlyChange 2': (k) => packed(k, `<< ${OBJSTM} /Filter /LZWDecode /DecodeParms << /EarlyChange 2 >> /Length LEN >>`, lzw(BODY, 2, true)),
  'E: a stray R in a dictionary': (k) => packed(k, '<< /A R /N 1 /B R /First 4 /C R /Type /ObjStm /Filter /AHx /Length LEN >>', hexed(BODY)),
  'F: a ">>" in an array': (k) => packed(k, `<< ${OBJSTM} /Filter /AHx /Length LEN /A [ >> ] >>`, hexed(BODY)),
  'G: the word obj in a dictionary': (k) => packed(k, `<< ${OBJSTM} /Filter /AHx /Length LEN /A obj >>`, hexed(BODY)),
  'G: the word endobj there': (k) => packed(k, `<< ${OBJSTM} /Filter /AHx /Length LEN /A endobj >>`, hexed(BODY)),
  'H: an address by a reference with 7.0 in it': (k) => plain(k, () => '7.0 0 R', [[7, (o) => o.str(EVIL)]]),
  'H: with 7. in it': (k) => plain(k, () => '7. 0 R', [[7, (o) => o.str(EVIL)]]),
  'H: with 1-2 in it': (k) => plain(k, () => '1-2 0 R', [[12, (o) => o.str(EVIL)]]),
  'I: a header with a comment in it': (k) => hidden(k, '4 0 %\nobj'),
  'J: a header with a generation of 0.0': (k) => hidden(k, '4 0.0 obj'),
  'J: a header with a number of 4.0': (k) => hidden(k, '4.0 0 obj'),
  'J: a header of 4.0.0': (k) => hidden(k, '4.0.0 obj'),
  'K: a header with 60 spaces in it': (k) => hidden(k, `4 ${' '.repeat(60)}0 obj`),
  'K: with 5,000 spaces': (k) => hidden(k, `4 ${' '.repeat(5000)}0 obj`),
  'L: a header with a generation of twelve zeros': (k) => hidden(k, '4 000000000000 obj'),
  'a header with twenty zeros before its number': (k) => hidden(k, '00000000000000000000004 0 obj'),
  'a filter given as /F': (k) => packed(k, `<< ${OBJSTM} /F /AHx /Length LEN >>`, hexed(BODY)),
};
const CONTROLS = {
  'the link in an object stream': [(k) => packed(k, `<< ${OBJSTM} /Filter /FlateDecode /Length LEN >>`, deflate(BODY)), true],
  'the link written out': [(k) => plain(k, (o) => o.str(EVIL)), true],
  'a web link in an object stream': [(k) => packed(k, `<< ${OBJSTM} /Filter /FlateDecode /Length LEN >>`, deflate(`4 0 ${LINK('(https://example.com/)')}`)), false],
  'the same behind a PNG predictor, in arrays': [(k) => { const b = latin(`4 0 ${LINK('(https://example.com/)')}`); return packed(k, `<< ${OBJSTM} /Filter [/FlateDecode] /DecodeParms [<< /Predictor 12 /Columns ${b.length} >>] /Length LEN >>`, deflate(Buffer.concat([Buffer.from([0]), b]))); }, false],
  'a web link written out': [(k) => plain(k, (o) => o.str('https://example.com/')), false],
};

// --- made-up ones --------------------------------------------------------------------------------------------------------
function maker(seed) {
  let s = seed >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const some = (p) => rnd() < p;
  const upTo = (n) => Math.floor(rnd() * (n + 1));
  const kind = () => (some(0.6) ? 'none' : pick(['rc4-40', 'rc4-128', 'rc4-v4', 'aes-128', 'aes-256-r5']));
  const gap = () => some(0.85) ? pick([' ', ' ', '\n']) : pick(['\n', '\r', '\r\n', '\t', '\0', '\f', '  ', '%\n', '% x\r', '%>>\n', ' '.repeat(1 + upTo(90)), '\v', '\xa0', '']);
  const number = (n) => some(0.6) ? `${n}` : pick([`+${n}`, `0${n}`, `${'0'.repeat(upTo(20))}${n}`, `${n}.0`, `${n}.`, `${n}-`, `${n}.0.0`, `-${n}`, `--${n}`, `+\n${n}`, `${n}e0`, `${n}.9`, `${n}\x01`]);
  const name = (t) => { let out = '/'; for (const c of t) out += some(0.06) ? `#${c.charCodeAt(0).toString(16)}` : some(0.02) ? pick([`#${c}`, `#4${c}`, `##${c}`]) : c; return out; };
  const JUNK = ['R', 'obj', 'endobj', 'stream', 'endstream', 'trailer', 'xref', 'true', 'null', 'false', 'nullx', '[', ']', '<<', '>>', '>', '<', '(', ')', '{', '}', '()', '(a)', '<61>', '1', '0', '1 0', '1 0 R', '1.0 0 R', '-1', '-', '+', '.', '--', '1-1', '4 0 obj', '4 0 obj <<', '/A', '/', '/#', '/URI', '/Length 3', '/N 2', '/First 9', '/Type /X', '/Filter /AHx', '%', '%\n', '\\', '\x01', '\x80', '\xff1', '/A /B', '[ >> ]', '<< ] >>', '/A R', '/A obj', '/A endobj', '1 0 1 0 R', 'R R', 'BI', 'ID', 'f', 'n'];
  // `parts` with up to `most` pieces of junk put between them.
  const soiled = (parts, most) => { const out = [...parts]; for (let k = upTo(most); k > 0; k -= 1) out.splice(Math.floor(rnd() * (out.length + 1)), 0, pick(JUNK)); return out.map((x) => x + gap()).join(''); };
  const shuffled = (a) => { const o = [...a]; for (let k = o.length - 1; k > 0; k -= 1) { const j = upTo(k); [o[k], o[j]] = [o[j], o[k]]; } return o; };
  const link = (address, most = 0) => soiled(['[', '<<', '/Subtype', '/Link', '/Rect', '[0 0 9 9]', '/A', '<<', '/S', '/URI', name('URI'), address, '>>', '>>', ']'], most);
  const broken = () => (some(0.12) ? { end: () => pick(['startxref\n0\n%%EOF\n', '%%EOF\n', 'startxref\n9\n%%EOF\n']) } : {});

  const rows = (b, columns) => { const out = []; for (let k = 0; k < b.length; k += columns) out.push(Buffer.from([0]), b.subarray(k, k + columns)); return Buffer.concat(out); };
  const STEP = {
    Fl: (b) => [deflate(b), ''],
    FlP: (b) => { const c = pick([1, 4, 7, b.length, b.length + 1 + upTo(40), 5000]); const full = some(0.5) ? Buffer.concat([b, Buffer.alloc((c - (b.length % c)) % c, 32)]) : b; return [deflate(rows(full, c)), `/Predictor ${pick([10, 11, 12, 12, 13, 14, 15])} /Columns ${c}`]; },
    AHx: (b) => [hexed(b), ''],
    LZW: (b) => { const e = pick([0, 1, 1, 2, 3]); return [lzw(b, e, some(0.3)), pick([`/EarlyChange ${e}`, `/EarlyChange ${e}`, ''])]; },
  };
  const LONG = { Fl: 'FlateDecode', FlP: 'FlateDecode', AHx: 'ASCIIHexDecode', LZW: 'LZWDecode' };
  // The bytes through a chain of filters, and its /Filter and /DecodeParms in some form, right or not.
  const chain = (b) => {
    const steps = Array.from({ length: pick([0, 1, 1, 1, 1, 2, 2, 3]) }, () => pick(['Fl', 'FlP', 'FlP', 'AHx', 'LZW']));
    let d = b;
    const parms = [];
    for (const x of [...steps].reverse()) { const [e, p] = STEP[x](d); d = e; parms.unshift(p); }
    if (some(0.1)) d = d.subarray(0, d.length - upTo(6));
    if (some(0.1)) d = Buffer.concat([d, latin(pick(['\n', '\0', ' x', '>', '~>']))]);
    const names = steps.map((x) => name(some(0.5) ? LONG[x] : x === 'FlP' ? 'Fl' : x));
    const sets = parms.map((p) => (p || some(0.2) ? `<< ${p}${some(0.12) ? pick([' /Colors 1', ' /BitsPerComponent 8', ' /BPC 8', ' /BPC 4', ' /Colors 2', ' /Predictor 1', ' /Columns 1', ' /Columns 3.0', ' /Predictor 2', ' /Colors 0', ' /Columns 0']) : ''} >>` : pick(['null', 'null', '<< >>', '7 0 R'])));
    const array = (a) => `[${a.join(' ')}]`;
    const f = steps.length === 1 && some(0.5) ? names[0] : array(names);
    const p = steps.length === 1 && some(0.5) ? sets[0] : array(sets);
    const entries = [];
    if (steps.length || some(0.1)) entries.push(`${pick(['/Filter', '/Filter', '/Filter', '/Filter', '/F'])} ${some(0.05) ? `[${f}]` : f}`);
    if (parms.some(Boolean) || some(0.2)) entries.push(`${pick(['/DecodeParms', '/DecodeParms', '/DecodeParms', '/DecodeParms', '/DP', '/DecodeParams'])} ${some(0.05) ? `[${p}]` : p}`);
    if (some(0.06)) entries.push(pick(['/Filter null', '/DecodeParms null', '/DecodeParms << /Predictor 12 /Columns 5000 >>', '/DecodeParms [<< /Predictor 12 /Columns 5000 >>]', '/Filter /AHx', '/Filter []']));
    return [d, entries];
  };
  const CLASSES = {
    filters: () => {
      let [d, entries] = chain(pick([BODY, BODY, WEB_BODY, WEB_BODY]));
      if (some(0.2)) { // the two-way bytes, with their settings in any form
        const set = `<< /Predictor ${pick([12, 12, 10, 15, 1, '12.0', 2])} /Columns ${pick([60, 60, 60, 59, 61, '60.0', '+60'])}${pick(['', '', ' /Colors 1', ' /BPC 8', ' /Colors 2', ' /Colors null'])} >>`;
        d = deflate(TWO_WAYS.bytes);
        entries = [`${pick(['/Filter', '/Filter', '/F'])} ${pick(['/FlateDecode', '[/FlateDecode]', '[/Fl]', '/Fl', '[[/Fl]]', '[/Fl null]'])}`, pick([`/DecodeParms ${set}`, `/DecodeParms [${set}]`, `/DecodeParms [null ${set}]`, `/DP ${set}`, `/DP [${set}]`, `/DecodeParms [${set} ${set}]`, `/DecodeParms [[${set}]]`, `/DecodeParms null /DecodeParms ${set}`, `/DecodeParms ${set} /DecodeParms null`, ''])];
      }
      return packed(kind(), `<< ${shuffled([OBJSTM, ...entries, '/Length LEN']).join(' ')} >>`, d, broken());
    },
    tokens: () => {
      if (some(0.5)) {
        const hex = some(0.7);
        return packed(kind(), `<<${soiled(shuffled(['/Type /ObjStm', `/N ${number(1)}`, `/First ${number(4)}`, hex ? '/Filter /AHx' : '/A /B', '/Length LEN']).flatMap((x) => x.split(' ')), 3)}>>`, hex ? hexed(BODY) : BODY, broken());
      }
      const by = some(0.5);
      return lockedPdf({ kind: kind(), ...broken(), objects: [[4, (o) => link(by ? `${number(7)}${gap() || ' '}${number(0)}${gap() || ' '}R` : o.str(EVIL), 3)], [7, (o) => o.str(EVIL)], [70, (o) => o.str(EVIL)]] });
    },
    headers: () => {
      const header = `${number(4)}${gap()}${number(0)}${gap()}obj${pick(['', '', '', '1', '%\n', '\x01'])}`;
      const [before, after] = pick([['<< /Length LEN >> stream\n', '\nendstream'], ['<< /Length LEN >> stream\n', '\nendstream'], ['<< /Length 0 >> stream\n', '\nendstream'], ['(', ')'], ['(\\', ')'], ['<< /A (', ') >>'], ['%', '\n'], ['<', '>'], ['[ ', ' ]'], ['/A', ''], ['x', ''], ['5 0 R ', '']]);
      const lead = pick(['', '', '', '\n', '1', 'x', '%', '(', '1 ', '/', '<<', `${' '.repeat(upTo(70))}`]);
      return hidden(kind(), header, { before: before + lead, after, skip: before.includes('LEN') ? undefined : pick([0, 0, 0, 1, -1]), ...broken(), body: (o) => link(`<${o.shut(EVIL, 4).toString('hex')}>`, some(0.2) ? 1 : 0) });
    },
    nesting: () => {
      const text = link(`(${EVIL})`, pick([0, 0, 1, 2]));
      const second = pick(['<< >>', '[', ')', '(', '<<', '<< /A', '(x) (y', '<< /S /Named >>', 'null', '1 0 R', '/A', '']);
      const inner = some(0.5) ? [text, second] : [second, text];
      const nums = inner[0] === text ? [4, 12] : [12, 4];
      const starts = [0, inner[0].length + 1];
      if (some(0.35)) starts[upTo(1)] += pick([-2, -1, 1, 2, 3, 9, -9]);
      if (some(0.1)) starts.reverse();
      const head = `${nums[0]}${gap() || ' '}${some(0.9) ? starts[0] : number(Math.abs(starts[0]))}${gap() || ' '}${nums[1]}${gap() || ' '}${starts[1]} `;
      const first = head.length + (some(0.15) ? pick([-1, 1, 2, -3]) : 0);
      const n = some(0.85) ? 2 : pick([1, 3, 0, 100]);
      const data = latin(`${head}${inner.join(' ')}${pick(['', '', '\n', ' x', ')', '>>'])}`);
      const dict = soiled(['/Type', '/ObjStm', '/N', `${n}`, '/First', `${first}`, '/Filter', '/AHx', '/Length', 'LEN'], some(0.3) ? 2 : 0);
      return packed(kind(), `<<${dict}>>`, hexed(data), { ...broken(), rows: (r) => r.map((x) => (x[0] === 4 ? [4, 5, nums.indexOf(4), 'c'] : x)) });
    },
    strings: () => {
      const wild = (t) => { let out = ''; for (const c of t) out += some(0.12) ? pick([`\\${c.charCodeAt(0).toString(8).padStart(3, '0')}`, `\\${(c.charCodeAt(0) + 256).toString(8)}`, `\\\n${c}`, `\\\r\n${c}`, `\\\r${c}`, `\\${c}`, `\\${c.charCodeAt(0).toString(8)}`]) : c; return `(${out})`; };
      const hexy = (t) => { let out = ''; for (const c of latin(t).toString('hex')) out += c + (some(0.08) ? pick([' ', '\n', '\0', 'x', '%', '(', '/', '<']) : ''); return `<${out}${some(0.1) ? pick(['0', 'g', ' ']) : ''}>`; };
      const target = pick([EVIL, EVIL, EVIL, 'https://ok.example/', 'http\x01s:x', '\0file:///x', 'www.ok.example', 'javascript:1', 'ttp://x', 'ftp://ok.example/x']);
      const address = some(0.6) ? wild(target) : hexy(target);
      const decoy = () => pick(['()', '(\\)', '(\\\\)', '(()', '(\\()', '(a\\\\\\)', '(%)', '%(\n', '(/URI)', '<(>', '<)>', '(<<)', '(\\\r)', '(>>)', '<%>', '(\\7)', '(\\', '(\\400)', '/#28', '/A#', '/A#2', '/(x)', '/A#28']);
      const parts = `[ << /Subtype /Link /Rect [0 0 9 9] /T ${decoy()} /U ${decoy()} /A << /S /URI ${name('URI')} ${address} >> /V ${decoy()} >> ]`;
      return some(0.6) ? packed(kind(), `<< ${OBJSTM} /Length LEN >>`, latin(`4 0 ${parts}`), broken()) : lockedPdf({ kind: 'none', ...broken(), objects: [[4, parts]] });
    },
    lengths: () => {
      const n = some(0.4) ? 7 : 0; // its length by reference
      const pad = pick(['', '', '\nendstream', ' endstream ', '\nendstream\nendobj\n', 'endstreamx', '\nendstrea ']);
      const both = Buffer.concat([WEB_BODY, latin(pad)]);
      const data = some(0.5) ? Buffer.concat([deflate(WEB_BODY), latin(pad), deflate(BODY)]) : some(0.5) ? Buffer.concat([both, BODY]) : Buffer.concat([BODY, latin(pad), WEB_BODY]);
      const lengths = [data.length, data.length, data.length + pick([1, 2, 9, -1, -3]), both.length, WEB_BODY.length, 0, 99999, -1];
      const length = () => (n ? `${number(7)} ${pick([0, 0, 0, 0, 1])} R` : some(0.8) ? `${pick(lengths)}` : number(pick(lengths)));
      const dict = `<< ${shuffled([OBJSTM, `/Length ${length()}`, ...(some(0.12) ? [`/Length ${length()}`] : []), ...(some(0.4) ? [pick(['/Filter /Fl', '/Filter [/Fl]', '/Filter null'])] : [])]).join(' ')} >>`;
      const whole = `${dict} ${pick(['stream\n', 'stream\r\n', 'stream\r', 'stream \n', 'stream', 'stream%x\n', 'stream\n\n', 'streamx\n'])}`;
      const lens = [[7, `${pick(lengths)}`], ...(some(0.3) ? [[13, `${pick(lengths)} endobj ${pick(['7 0 obj', '7 1 obj', '7 0 obj', '7 0.0 obj'])}${pick([' ', ' ', '', '%\n'])}${pick(lengths)}`]] : [])];
      const at7 = (r) => (some(0.3) ? r.map((x) => { const other = r.find((y) => y[0] === 13); return x[0] === 7 && other ? [7, other[1] + 9 + String(lens[1][1]).indexOf('endobj') + 6, 0, 'n'] : x; }) : r);
      return lockedPdf({
        kind: some(0.8) ? 'none' : kind(),
        xref: 'stream',
        ...broken(),
        objects: [[5, (o) => Buffer.concat([latin(whole), o.shut(data), latin(pick(['\nendstream', '\nendstream', '\r\nendstream', 'endstream', '\n%x\nendstream', '\nendstreamx', '\nendstrea ', '']))])], ...lens],
        rows: (r) => at7([...r, [4, 5, 0, 'c']]),
      });
    },
  };
  return CLASSES;
}

// --- the runs ------------------------------------------------------------------------------------------------------------
let failed = 0;
const fail = (message) => { failed += 1; console.log(`  FAIL ${message}`); };
const KINDS = ['none', 'rc4-128', 'aes-128', 'aes-256'];
const FUZZ = arg('fuzz') === undefined ? 0 : Math.max(0, Number(arg('fuzz')) || 0);
if (!FUZZ) {
  for (const [label, make] of Object.entries(CASES)) {
    for (const kind of KINDS) {
      const bytes = make(kind);
      const { seen } = await read(bytes);
      if (!seen) fail(`${label} (${kind}): the reader no longer shows its link, so the case checks nothing`);
      if (taken(pdfScan(bytes))) fail(`${label} (${kind}): the scan takes it, and the reader shows ${seen || 'nothing'}`);
    }
  }
  for (const [label, [make, refused]] of Object.entries(CONTROLS)) {
    for (const kind of KINDS) {
      const bytes = make(kind);
      const r = pdfScan(bytes);
      const { opened, seen } = await read(bytes);
      if (!opened || Boolean(seen) !== refused) fail(`${label} (${kind}): the reader shows ${opened ? seen || 'nothing' : 'no document'}`);
      if (refused ? !(r && r.name === 'URI') : r !== null) fail(`${label} (${kind}): the scan answers ${JSON.stringify(r)}`);
    }
  }
  console.log(`fixed cases: ${Object.keys(CASES).length} the reader sees through and ${Object.keys(CONTROLS).length} controls, each ${KINDS.length} ways, ${failed} failed`);
}
const seed = Number(arg('seed')) || 1;
const keep = arg('keep');
for (const cls of Object.keys(maker(1))) {
  if (arg('class') && arg('class') !== cls) continue;
  const t = Date.now();
  const count = FUZZ || 3000; // enough to catch each rule that only these find
  const make = maker(seed * 7919 + cls.length * 104729 + cls.charCodeAt(0))[cls];
  let took = 0;
  let missed = 0;
  let asked = 0;
  let shown = 0;
  for (let k = 0; k < count; k += 1) {
    const bytes = make();
    let r;
    try { r = pdfScan(bytes); } catch (err) { fail(`${cls} ${k}: the scan threw ${err.stack}`); break; }
    const ok = taken(r);
    if (ok) took += 1;
    else if (k % 20) continue; // of those it refused, one in twenty is read too: how many had something to find
    const { seen } = await read(bytes);
    if (!ok) { asked += 1; if (seen) shown += 1; continue; }
    if (!seen) continue;
    missed += 1;
    if (missed <= 5) { fail(`${cls}, seed ${seed}, number ${k}: the scan takes it, and the reader shows ${seen}`); if (keep) fs.writeFileSync(path.join(keep, `${cls}-${seed}-${k}.pdf`), bytes); }
  }
  console.log(`${cls}: ${count} made, ${took} taken by the scan and read, ${missed} of them with something it should have refused; of ${asked} refused ones read, the reader shows it in ${shown} (${Math.round((Date.now() - t) / 1000)} s)`);
  if (missed && !failed) failed += 1;
}
console.log(failed ? `check-vault-scan-reader: ${failed} failed` : 'check-vault-scan-reader: ok');
process.exit(failed ? 1 : 0);
