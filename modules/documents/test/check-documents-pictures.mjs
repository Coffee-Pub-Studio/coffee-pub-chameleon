#!/usr/bin/env node
/*
 * check-documents-pictures.mjs -- pictures in a document (plan-documents-pictures.md, step 2: Add and show), in Node with no page:
 *
 * 1. THE ONE FORM. Only ![words](upload:<24 hex>) is a picture: no title, words of at most 200 characters. Any other picture
 *    (another address, a short or capital id, a title, an outside address) stays source text, written back word for word.
 * 2. THE READER. A picture is an <img> only when the page gives dlBuild a picture hook; with none (a thumbnail) it is its words,
 *    and nothing is fetched. Search and excerpts see the words it was given, if any.
 * 3. THE ADD ORDER. dlPicturesAdd with a stand-in for the host's uploads: prepare, then put, then thumb (none when prepare made
 *    none), and only then is a picture handed back; a refusal at any step leaves nothing for the text; the sentence is the host's own;
 *    a file that fails does not stop the next one; a wait on a 429 goes through retry.
 * 4. THE EDITORS. insertPictures puts pictures in as ONE change (one undo step), at the caret, in a list row and a grid cell, after
 *    a code block where none can stand; the text reads back exactly; a read-only editor takes nothing; the size cap refuses.
 * 5. THE FILES. Only picture files are taken from a clipboard or a drop; the Markdown box's text sets pictures apart by blank lines.
 * 6. THE DOWNLOAD. Each picture keeps its words and loses its address (![words]()); fenced code is left alone.
 *
 * Usage: node modules/documents/test/check-documents-pictures.mjs [path to the src folder]. Exits 1 on any failure.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadRich } from './support/rich-corpus.mjs';

const t0 = Date.now();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const src = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) || path.join(root, 'modules/documents/src'));
const { PM, L, lex } = loadRich(src, ['DL', 'dlFileIds', 'dlPictureAddress', 'dlPictureIdOf', 'dlPictureIsFile', 'DL_MARKED_MATH', 'DL_MARKED_HOOKS', 'dlDescribe', 'dlDescribedText', 'dlBuild', 'dlRichSchema', 'dlRichRead', 'dlRichText', 'dlRichEditor',
  'dlPictureAdd', 'dlPicturesAdd', 'dlPictureFiles', 'dlPictureText', 'dlPictureUnused', 'dlCleanCaption', 'dlExportMarkdown', 'dlExportPictureIds', 'dlExportName', 'dlZip', 'dlCrc32', 'DL_PICTURE']);
const N = L.dlRichSchema(PM).nodes;

let passed = 0;
const fails = [];
const pending = [];
function test(name, fn) {
  const done = () => { passed += 1; };
  const bad = (err) => { fails.push(`${name}: ${err.message}`); };
  try { const r = fn(); if (r && typeof r.then === 'function') pending.push(r.then(done, bad)); else done(); } catch (err) { bad(err); }
}

const ID = '0123456789abcdef01234567';
const ID2 = 'fedcba9876543210fedcba98';
const open = (md) => { const ed = L.dlRichEditor(PM, null, lex, null); ed.setText(md); return ed; };
const fakeDoc = () => {
  const node = (tag) => {
    const n = { tag, attrs: {}, kids: [], className: '', _t: '' };
    n.setAttribute = (k, v) => { n.attrs[k] = String(v); };
    n.appendChild = (c) => { n.kids.push(c); return c; };
    n.removeChild = (c) => { n.kids = n.kids.filter((k) => k !== c); };
    Object.defineProperty(n, 'firstChild', { get: () => n.kids[0] || null });
    Object.defineProperty(n, 'textContent', { get: () => n._t + n.kids.map((k) => k.textContent).join(''), set: (v) => { n.kids = []; n._t = String(v); } });
    return n;
  };
  return { createElement: node, createTextNode: (v) => ({ tag: '#text', textContent: v, kids: [] }) };
};
const all = (n, out = []) => { out.push(n); (n.kids || []).forEach((k) => all(k, out)); return out; };
const built = (md, hooks) => { const root = L.dlBuild(L.dlDescribe(md, lex), fakeDoc(), hooks); return all(root); };

// ---- 1. the one form ----------------------------------------------------------------------------------------------------------
test('a picture is exactly ![words](upload:<24 hex>)', () => {
  const doc = L.dlRichRead(PM, `A ![a map](upload:${ID}) b\n`, lex).doc;
  let found = null;
  doc.descendants((n) => { if (n.type === N.picture) found = n; });
  assert.ok(found);
  assert.equal(found.attrs.id, ID);
  assert.equal(found.attrs.alt, 'a map');
});
for (const [name, md] of [
  ['a short id', '![a](upload:0123456789abcdef0123456)'],
  ['a capital id', '![a](upload:0123456789ABCDEF01234567)'],
  ['a title', `![a](upload:${ID} "t")`],
  ['an outside address', '![a](https://example.com/a.png)'],
  ['a relative address', `![a](/upload:${ID})`],
  ['words over 200 characters', `![${'x'.repeat(201)}](upload:${ID})`],
]) {
  test(`${name}: not a picture, kept as source, written back as it was`, () => {
    const read = L.dlRichRead(PM, `${md}\n`, lex);
    let pic = false;
    read.doc.descendants((n) => { if (n.type === N.picture) pic = true; });
    assert.equal(pic, false);
    const ed = open(`${md}\n`);
    assert.equal(ed.getText(), `${md}\n`);
  });
}
test('words and pictures read, written and read again are the same text', () => {
  const md = `One ![a \\[b\\] \\* c](upload:${ID}) two **![](upload:${ID2})**\n\n- row ![x](upload:${ID})\n\n| h |\n| --- |\n| ![y](upload:${ID2}) |\n`;
  const ed = open(md);
  assert.equal(ed.getText(), md);
});

// ---- 2. the reader ------------------------------------------------------------------------------------------------------------
test('with no picture hook a picture is its words and no <img>', () => {
  const nodes = built(`![the map](upload:${ID}) and ![](upload:${ID2})`);
  assert.ok(!nodes.some((n) => n.tag === 'img'));
  const text = nodes.map((n) => n.textContent).join('|');
  assert.ok(text.includes('the map') && text.includes('Picture'));
});
test('a caption: read from the title after a colon, drawn as a figure with its words, kept in the search words, exported as an italic line', () => {
  const md = `![a map](upload:${ID} "45% right: The old harbour, 1998")`;
  const doc = L.dlRichRead(PM, `${md}\n`, lex).doc;
  let pic = null; doc.descendants((n) => { if (n.type === N.picture) pic = n; });
  assert.deepEqual([pic.attrs.width, pic.attrs.align, pic.attrs.caption], [45, 'right', 'The old harbour, 1998']);
  const nodes = built(md, { picture: (img) => img.setAttribute('src', 'x') });
  const fig = nodes.find((n) => n.tag === 'figure');
  assert.ok(fig, 'a figure');
  assert.match(fig.className, /dl-picture-right/);
  assert.equal(nodes.find((n) => n.tag === 'figcaption').textContent, 'The old harbour, 1998');
  assert.match(L.dlDescribedText(L.dlDescribe(md, lex)), /a map The old harbour, 1998/);
  assert.equal(L.dlExportMarkdown(md), '![a map]()\n\n*The old harbour, 1998*');
  assert.equal(L.dlCleanCaption('  a "b" \\ c | d\n e '), 'a b c d e');
  assert.equal(L.dlCleanCaption('x'.repeat(300)).length, 200);
  const none = built(`![a](upload:${ID})`, { picture: (img) => img.setAttribute('src', 'x') });
  assert.equal(none.some((n) => n.tag === 'figure'), false, 'no caption, no figure');
});
test('download with pictures: the ids once in order (not in code), the files named, the empty address for the rest, a real zip', async () => {
  const text = `a ![x](upload:${ID}) b ![y](upload:${ID2} "50%: Cap") ![x again](upload:${ID})\n\n\`\`\`\n![z](upload:${'a'.repeat(24)})\n\`\`\`\n`;
  assert.deepEqual(L.dlExportPictureIds(text), [ID, ID2]);
  assert.equal(L.dlExportMarkdown(`![x](upload:${ID}) ![y](upload:${ID2})`, { [ID]: 'pictures/1.jpg' }), '![x](pictures/1.jpg) ![y]()');
  assert.equal(L.dlExportMarkdown(`![y](upload:${ID2} "50%: Cap")`, { [ID2]: 'pictures/2.png' }), '![y](pictures/2.png)\n\n*Cap*');
  assert.equal(L.dlExportName('Plan', 'Document', 'zip'), 'Plan.zip');
  assert.equal(L.dlExportName('Plan'), 'Plan.md');
  const bytes = new Uint8Array([1, 2, 3, 250, 251, 252, 0, 9]);
  const md = new TextEncoder().encode('# Café\n![x](pictures/1.jpg)\n');
  const zip = L.dlZip([{ name: 'Café.md', bytes: md }, { name: 'pictures/1.jpg', bytes }], new Date(2026, 11, 7, 10, 30, 12));
  assert.equal(L.dlCrc32(new TextEncoder().encode('123456789')), 0xcbf43926, 'the standard check value of CRC-32');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dlzip-'));
  try {
    const file = path.join(dir, 'a.zip');
    fs.writeFileSync(file, zip);
    const have = spawnSync('unzip', ['-v'], { encoding: 'utf8' });
    if (!have.error) {
      const t = spawnSync('unzip', ['-t', file], { encoding: 'utf8' });
      assert.equal(t.status, 0, `unzip -t: ${t.stdout}${t.stderr}`);
      const back = spawnSync('unzip', ['-p', file, 'pictures/1.jpg']);
      assert.deepEqual([...back.stdout], [...bytes], 'the picture comes back byte for byte');
      const m = spawnSync('unzip', ['-p', file, 'Café.md'], { encoding: 'utf8' });
      assert.equal(m.stdout, '# Café\n![x](pictures/1.jpg)\n');
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  assert.throws(() => L.dlZip(new Array(65536).fill({ name: 'a', bytes: new Uint8Array(0) })), /Too many/);
});
// ---- a picture from the Vault: ![words](object:<module>:file:<id>) (decision 15)
const FILE_ID = 'vault:file:abc_DEF-123';
test('a Vault picture: read from the object address, written back as it was, with its size, place and caption', () => {
  const md = `A ![the box](object:${FILE_ID} "50% right: At dusk") b\n`;
  const doc = L.dlRichRead(PM, md, lex).doc;
  let found = null;
  doc.descendants((n) => { if (n.type === N.picture) found = n; });
  assert.ok(found, 'a picture');
  assert.equal(found.attrs.id, FILE_ID);
  assert.equal(found.attrs.alt, 'the box');
  assert.equal(found.attrs.caption, 'At dusk');
  assert.equal(open(md).getText(), md);
  assert.equal(L.dlPictureAddress(FILE_ID), `object:${FILE_ID}`);
  assert.equal(L.dlPictureAddress(ID), `upload:${ID}`);
  assert.equal(L.dlPictureIsFile(FILE_ID), true);
  assert.equal(L.dlPictureIsFile(ID), false);
  assert.equal(L.dlPictureIdOf('object:vault:file:x1'), 'vault:file:x1');
  assert.equal(L.dlPictureIdOf('object:vault:note:x1'), null, 'only a file is a picture');
  assert.equal(L.dlPictureIdOf('object:vault:file:a/b'), null);
});
test('a Vault picture reads as a picture (an <img> with its id) and a link to the same file stays a link', () => {
  const imgs = [];
  const d = fakeDoc();
  const root = L.dlBuild(L.dlDescribe(`![x](object:${FILE_ID})`, lex), d, { picture: (img, p) => { imgs.push(p.id); } });
  assert.deepEqual(imgs, [FILE_ID]);
  assert.ok(root);
  const kinds = JSON.stringify(L.dlDescribe(`[the file](object:${FILE_ID})`, lex));
  assert.ok(!kinds.includes('"picture"'), 'a link is not a picture');
});
test('Vault files in a text (a picture or a link line): once each, in order, not an upload; the download names the pictures like the others', () => {
  const text = `![a](object:${FILE_ID}) ![b](upload:${ID}) [c](object:vault:file:zzz) ![d](object:${FILE_ID} "30%") ![e](object:vault:file:two)\n`;
  assert.deepEqual(L.dlFileIds(text), [FILE_ID, 'vault:file:zzz', 'vault:file:two'], 'a link line to a file is a file the document links, as a picture is');
  assert.deepEqual(L.dlExportPictureIds(text), [FILE_ID, ID, 'vault:file:two']);
  assert.equal(L.dlExportMarkdown(`![a](object:${FILE_ID} "30%: Cap") [l](object:vault:file:q)`, { [FILE_ID]: 'pictures/1.png' }), '![a](pictures/1.png)\n\n*Cap* l');
  assert.equal(L.dlExportMarkdown(`![a](object:${FILE_ID})`, {}), '![a]()');
  assert.deepEqual(L.dlFileIds('```\n![a](object:vault:file:x)\n```'), ['vault:file:x'], 'the one place that reads fences is the tidy-up and the download, not this list');
});
test('the Markdown box: a Vault picture is written as its object address', () => {
  assert.equal(L.dlPictureText([{ id: FILE_ID, alt: 'a' }], '', ''), `![a](object:${FILE_ID})`);
});
test('with the page\'s hook a picture is an <img> with its id and words, and the hook gives the address', () => {
  const seen = [];
  const nodes = built(`![the map](upload:${ID})`, { picture: (img, ref) => { seen.push(ref); img.setAttribute('src', 'x'); } });
  const img = nodes.find((n) => n.tag === 'img');
  assert.ok(img);
  assert.equal(img.attrs.alt, 'the map');
  assert.equal(img.attrs['data-id'], ID);
  assert.deepEqual(seen, [{ id: ID, alt: 'the map' }]);
  assert.equal(img.className, 'dl-picture');
});
test('search and excerpts see the words a picture was given, and nothing when there are none', () => {
  assert.equal(L.dlDescribedText(L.dlDescribe(`![the map](upload:${ID})`, lex)).trim(), 'the map');
  assert.equal(L.dlDescribedText(L.dlDescribe(`![](upload:${ID})`, lex)).trim(), '');
  assert.equal(L.dlDescribedText(L.dlDescribe(`# ![](upload:${ID})Past tense`, lex)).trim(), 'Past tense');
});

// ---- 3. the add order ---------------------------------------------------------------------------------------------------------
const stand = (o = {}) => {
  const log = [];
  let n = 0;
  const up = {
    log,
    prepare: async (f, opt) => {
      log.push(`prepare ${f.name} ${opt && opt.maxBytes}`);
      if (o.refuse && o.refuse.includes(f.name)) throw Object.assign(new Error('Use a JPEG, PNG, WebP or GIF picture.'), { code: 'type' });
      return { main: { of: f.name }, thumb: o.noThumb ? null : { small: f.name }, width: 10, height: 10, type: 'image/png' };
    },
    retry: async (fn, opt) => {
      for (let i = 0; ; i += 1) {
        try { return await fn(); } catch (err) { if (err.status === 429 && i < 3) { if (opt && opt.onBusy) opt.onBusy(err, 2); continue; } throw err; }
      }
    },
    put: async (blob, opt) => {
      log.push(`put ${blob.of} ${opt.scope}`);
      if (o.busy && o.busy > 0) { o.busy -= 1; throw Object.assign(new Error('busy'), { status: 429 }); }
      if (o.full) throw Object.assign(new Error('This space has too many pictures.'), { status: 413 });
      n += 1;
      return { id: String(n).padStart(24, '0').replace(/0/g, 'a') };
    },
    thumb: async (id, blob, opt) => { log.push(`thumb ${id} ${blob.small} ${opt.scope}`); },
  };
  return up;
};
const file = (name) => ({ name, type: 'image/png', size: 5 });

test('tidy-up: a picture is unused when no stored text has it and it is over a week old; only the adder (or an owner) may remove it', () => {
  const ID = (c) => c.repeat(24);
  const now = Date.parse('2026-12-05T12:00:00Z');
  const day = 86400000;
  const f = (c, by, daysOld, size = 100) => ({ id: ID(c), by, at: new Date(now - daysOld * day).toISOString(), size });
  const files = [f('a', 'u1', 30), f('b', 'u2', 30), f('c', 'u1', 3), f('d', 'u1', 30), f('e', 'u1', 8)];
  const r = L.dlPictureUnused(files, ['words ![x](upload:' + ID('d') + ')', '![](upload:' + ID('a') + ')'], { now, me: 'u1' });
  assert.deepEqual(r.unused.map((x) => x.id[0]), ['b', 'e'], 'a and d are in a text; c is too new');
  assert.deepEqual(r.mine.map((x) => x.id[0]), ['e'], 'b was added by someone else');
  assert.equal(r.bytes, 100);
  assert.deepEqual(L.dlPictureUnused(files, [], { now, me: 'u1', all: true }).mine.map((x) => x.id[0]), ['a', 'b', 'd', 'e'], 'an owner may remove any; c stays for its first week');
  assert.deepEqual(L.dlPictureUnused(files, ['upload:' + ID('b').toUpperCase()], { now, me: 'u9' }).mine, [], 'a capital id is not an address; a stranger removes none');
  assert.deepEqual(L.dlPictureUnused(null, null, { now }), { unused: [], mine: [], bytes: 0 });
});
test('add order: prepare, put, thumb; then the picture (empty words)', async () => {
  const up = stand();
  const got = await L.dlPictureAdd(up, file('a.png'));
  assert.deepEqual(up.log, ['prepare a.png 10485760', 'put a.png space', `thumb ${got.id} a.png space`]);
  assert.match(got.id, /^[0-9a-f]{24}$/);
  assert.equal(got.alt, '');
});
test('no thumb is sent when prepare made none', async () => {
  const up = stand({ noThumb: true });
  await L.dlPictureAdd(up, file('a.png'));
  assert.deepEqual(up.log.map((l) => l.split(' ')[0]), ['prepare', 'put']);
});
test('a refusal by prepare sends nothing and says the host\'s own sentence', async () => {
  const up = stand({ refuse: ['x.txt'] });
  const got = await L.dlPicturesAdd(up, [file('x.txt')]);
  assert.deepEqual(got.added, []);
  assert.equal(got.error, 'Use a JPEG, PNG, WebP or GIF picture.');
  assert.deepEqual(up.log, ['prepare x.txt 10485760']);
});
test('a refusal by the server (too many) hands nothing to the text', async () => {
  const up = stand({ full: true });
  const got = await L.dlPicturesAdd(up, [file('a.png')]);
  assert.deepEqual(got.added, []);
  assert.equal(got.error, 'This space has too many pictures.');
  assert.ok(!up.log.some((l) => l.startsWith('thumb')));
});
test('a file that fails does not stop the next; the first sentence is kept; the order is the files\' order', async () => {
  const up = stand({ refuse: ['b.txt'] });
  const got = await L.dlPicturesAdd(up, [file('a.png'), file('b.txt'), file('c.png')]);
  assert.equal(got.added.length, 2);
  assert.equal(got.error, 'Use a JPEG, PNG, WebP or GIF picture.');
  assert.deepEqual(up.log.filter((l) => l.startsWith('put')), ['put a.png space', 'put c.png space']);
});
test('a wait on "too many in a minute" goes through retry, and onBusy hears it', async () => {
  const up = stand({ busy: 2 });
  const heard = [];
  const got = await L.dlPicturesAdd(up, [file('a.png')], { onBusy: (err, s) => heard.push(s) });
  assert.equal(got.added.length, 1);
  assert.deepEqual(heard, [2, 2]);
});
test('live() false stops before the next file', async () => {
  const up = stand();
  let k = 0;
  const got = await L.dlPicturesAdd(up, [file('a.png'), file('b.png'), file('c.png')], { live: () => (k += 1) <= 1 });
  assert.equal(got.added.length, 1);
});

// ---- 4. the editors -----------------------------------------------------------------------------------------------------------
const endOfWord = (ed, word) => { let at = -1; ed.state().doc.descendants((n, pos) => { if (at < 0 && n.isText && n.text.includes(word)) at = pos + n.text.indexOf(word) + word.length; }); return at; };
const put = (ed, pos) => { const st = ed.state(); ed.dispatch(st.tr.setSelection(PM.Selection.near(st.doc.resolve(pos)))); };
test('insertPictures: at the caret, one change, exact text, one undo', () => {
  const ed = open('Hello world\n');
  put(ed, 7);
  const before = ed.state().doc;
  assert.equal(ed.insertPictures([{ id: ID, alt: 'a' }, { id: ID2, alt: '' }]), true);
  assert.equal(ed.getText(), `Hello ![a](upload:${ID})![](upload:${ID2})world\n`);
  const undo = PM.undo || null;
  if (undo) { undo(ed.state(), ed.dispatch); assert.ok(ed.state().doc.eq(before), 'one undo takes both out'); }
});
test('insertPictures: in a list row and a grid cell', () => {
  const ed = open('- one\n- two\n');
  put(ed, endOfWord(ed, 'one'));
  assert.equal(ed.insertPictures([{ id: ID, alt: 'x' }]), true);
  assert.equal(ed.getText(), `- one![x](upload:${ID})\n- two\n`);
  const g = open('| a |\n| --- |\n| b |\n');
  const st = g.state();
  let cell = -1;
  st.doc.descendants((n, pos) => { if (n.type.name === 'grid_cell' && cell < 0) cell = pos + 1; });
  put(g, cell + 1);
  assert.equal(g.insertPictures([{ id: ID, alt: 'y' }]), true);
  assert.equal(g.getText(), `| a |\n| --- |\n| b![y](upload:${ID}) |\n`);
});
test('insertPictures: in a code block they go in a paragraph after it', () => {
  const ed = open('```\ncode\n```\n');
  put(ed, 3);
  assert.equal(ed.insertPictures([{ id: ID, alt: '' }]), true);
  assert.equal(ed.getText(), `\`\`\`\ncode\n\`\`\`\n\n![](upload:${ID})\n`);
});
test('insertPictures: a read-only editor and an empty list take nothing', () => {
  const ed = open('x\n');
  ed.setReadOnly(true);
  assert.equal(ed.insertPictures([{ id: ID, alt: '' }]), false);
  ed.setReadOnly(false);
  assert.equal(ed.insertPictures([]), false);
  assert.equal(ed.getText(), 'x\n');
});
test('insertPictures: over the size cap nothing goes in and the page is told', () => {
  let told = 0;
  const ed = L.dlRichEditor(PM, null, lex, null, { sizeMax: 12, onTooBig: () => { told += 1; } });
  ed.setText('Hello world\n');
  put(ed, 3);
  assert.equal(ed.insertPictures([{ id: ID, alt: 'a' }]), false);
  assert.equal(told, 1);
  assert.equal(ed.getText(), 'Hello world\n');
});

// ---- 5. the files and the Markdown box ----------------------------------------------------------------------------------------
test('only picture files are taken from a clipboard or a drop', () => {
  const list = [{ type: 'image/png', name: 'a' }, { type: 'text/plain', name: 'b' }, { type: '', name: 'c' }, { type: 'IMAGE/JPEG', name: 'd' }];
  assert.deepEqual(L.dlPictureFiles(list).map((f) => f.name), ['a', 'd']);
  assert.deepEqual(L.dlPictureFiles(null), []);
});
test('the Markdown box sets pictures apart by blank lines', () => {
  const p = [{ id: ID, alt: 'a' }, { id: ID2, alt: '' }];
  assert.equal(L.dlPictureText(p, '', ''), `![a](upload:${ID})\n\n![](upload:${ID2})`);
  assert.equal(L.dlPictureText(p.slice(0, 1), 'words', 'more'), `\n\n![a](upload:${ID})\n\n`);
  assert.equal(L.dlPictureText(p.slice(0, 1), 'words\n', '\nmore'), `\n![a](upload:${ID})\n`);
  assert.equal(L.dlPictureText(p.slice(0, 1), 'words\n\n', '\n\nmore'), `![a](upload:${ID})`);
});

// ---- size and place -----------------------------------------------------------------------------------------------------------
test('width and place are read from the title, in any order, and kept in the node', () => {
  const ed = open(`![a](upload:${ID} "right 45%")\n`);
  let n = null;
  ed.state().doc.descendants((x) => { if (x.type === N.picture) n = x; });
  assert.equal(n.attrs.width, 45);
  assert.equal(n.attrs.align, 'right');
  ed.insertPictures([{ id: ID2, alt: '' }]); // a change, so the text is written by the serialiser
  assert.ok(ed.getText().includes(`![a](upload:${ID} "45% right")`));
});
test('the schema refuses a width or a place the reader would not make', () => {
  for (const bad of [{ width: 4 }, { width: 101 }, { width: 45.5 }, { width: '45' }, { align: 'middle' }, { align: 'justify' }]) assert.throws(() => N.picture.create({ id: ID, alt: '', ...bad }).check(), RangeError);
  N.picture.create({ id: ID, alt: '', width: 5, align: 'center' }).check();
});
test('with the hook a sized picture is an <img> with its width and place; with none it is its words', () => {
  const nodes = built(`![a](upload:${ID} "45% right")`, { picture: () => {} });
  const img = nodes.find((n) => n.tag === 'img');
  assert.equal(img.attrs.style, 'width:45%');
  assert.equal(img.className, 'dl-picture dl-picture-right');
  assert.ok(!built(`![a](upload:${ID} "45% right")`).some((n) => n.tag === 'img'));
});
test('setPicture: the editor changes the picture at a position, one change, text exact; a read-only editor and a bad value change nothing', () => {
  const ed = open(`A ![a](upload:${ID}) b\n`);
  let pos = -1;
  ed.state().doc.descendants((x, p) => { if (x.type === N.picture) pos = p; });
  assert.equal(ed.setPicture(pos, { width: 30, align: 'center' }), true);
  assert.equal(ed.getText(), `A ![a](upload:${ID} "30% center") b\n`);
  assert.equal(ed.setPicture(pos, { width: 3 }), false);
  assert.equal(ed.setPicture(0, { width: 50 }), false);
  assert.equal(ed.setPicture(pos, { width: null, align: null }), true);
  assert.equal(ed.getText(), `A ![a](upload:${ID}) b\n`);
  ed.setReadOnly(true);
  assert.equal(ed.setPicture(pos, { width: 50 }), false);
});

// ---- 6. the download ----------------------------------------------------------------------------------------------------------
test('the download keeps each picture\'s words and drops its address; fenced code is left alone', () => {
  const md = `A ![a map](upload:${ID} "50% left") b ![](upload:${ID2})\n\n\`\`\`\n![code](upload:${ID})\n\`\`\`\n`;
  assert.equal(L.dlExportMarkdown(md), `A ![a map]() b ![]()\n\n\`\`\`\n![code](upload:${ID})\n\`\`\`\n`);
});

await Promise.all(pending);
const ms = Date.now() - t0;
if (fails.length) {
  console.error(`documents pictures: ${fails.length} failed, ${passed} passed`);
  for (const f of fails) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`documents pictures: ${passed} tests passed in ${(ms / 1000).toFixed(1)} s`);
