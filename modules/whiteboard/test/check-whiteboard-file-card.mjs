#!/usr/bin/env node
/*
 * check-whiteboard-file-card.mjs -- the file card (plan-vault-drop.md, step 4b; whiteboard-lib-e-block-file.js): a Vault file that is
 * not a picture, on the board as a block that holds only `file: { module, id }` (the name, type and size are never kept: the chip reads
 * them from the Vault, so a rename and the Vault's privacy rule follow).
 * Guards: its stored shape (a pointer the server's own rules would take, a size inside its limits, nothing else of a file), that it is
 * saved and read back as it was and comes back whole through the history's undo of a delete; that the board's file links count cards
 * with pictures (a file held by a card and a picture is linked once and stays while either holds it); and that a card put on links its
 * file, a card deleted unlinks it and an undo links it again. The chip, the open and the drop are seen live (check-whiteboard-vault-live.mjs).
 * It runs the module's own libs (lib-a, lib-e-*, lib-g, lib-i) in one scope as the page has them, with a fake host. No network.
 * Usage: node modules/whiteboard/test/check-whiteboard-file-card.mjs [path to the module's src folder]. Exits 1 on any failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const src = path.resolve(process.argv[2] || path.join(root, 'modules/whiteboard/src'));
const NAMES = ['blockTypes', 'wbClean', 'wbFileKeys', 'wbFileLinkPlan', 'createFileLinks', 'createHistory'];

let passed = 0;
const fails = [];
const check = (ok, what) => { if (ok) passed += 1; else fails.push(what); };

let lib = {};
try {
  const parts = fs.readdirSync(src).filter((f) => /^whiteboard-lib-[a-z]-.*\.js$/.test(f)).sort().map((f) => fs.readFileSync(path.join(src, f), 'utf8'));
  const grab = NAMES.map((n) => `${n}: typeof ${n} === 'undefined' ? undefined : ${n}`).join(', ');
  lib = new Function('window', 'document', `${parts.join('\n')}\nreturn { ${grab} };`)({ devicePixelRatio: 1 }, undefined);
} catch (err) {
  fails.push(`the libs do not load: ${err.message}`);
}
const need = (...names) => { const missing = names.filter((n) => typeof lib[n] === 'undefined'); if (missing.length) throw new Error(`the lib has no ${missing.join(', ')}`); };

const FILE = { module: 'vault', id: 'pdf1' };
const card = (extra) => lib.wbClean({ id: 'c', type: 'file', x: 10, y: 20, ...extra });
const pic = (extra) => lib.wbClean({ id: 'p', type: 'image', x: 10, y: 20, w: 100, h: 80, ...extra });
const pointer = (f) => ({ module: f.module, kind: 'file', id: f.id, scope: 'space', space: 's1' });
const object = (id) => ({ module: 'whiteboard', kind: 'board', id, scope: 'space', space: 's1' });

function fakeHost() {
  const calls = [];
  return {
    calls,
    files: {
      link: async (o, p) => { calls.push(['link', o.id, p.map((x) => x.id)]); },
      unlink: async (o, p) => { calls.push(['unlink', o.id, p.map((x) => x.id)]); },
    },
    objects: { setLinks: async (o, p, opt) => { calls.push(['replace', o.id, p.map((x) => x.id), opt && opt.kind]); } },
  };
}
const links = (host) => { need('createFileLinks'); return lib.createFileLinks({ host, pointer, object }); };

const cases = {
  async 'a file card keeps its file pointer, its size and nothing of the file'() {
    need('wbClean');
    const b = card({ file: { ...FILE, space: 'other', kind: 'file' }, name: 'Booking.pdf', mime: 'application/pdf', size: 99, w: 300, h: 70 });
    check(b && b.type === 'file' && Object.keys(b.file).join() === 'module,id' && b.file.id === 'pdf1', `the pointer is kept, only the module and the id (got ${JSON.stringify(b)})`);
    check(b && b.w === 300 && b.h === 70, 'its size is kept');
    check(b && b.name === undefined && b.size === undefined && b.mime === undefined && b.upload === undefined && b.alt === undefined, 'no name, size, type or upload is kept on the block');
    const small = card({ file: FILE, w: 5, h: 5 });
    check(small && small.w >= 160 && small.h >= 48, `a size below the least is raised (got ${small && small.w}x${small && small.h})`);
    const none = card({ file: FILE });
    check(none && none.w === 280 && none.h === 64, 'a card with no size has the usual one');
  },
  async 'a file pointer the server would not take is no card'() {
    need('wbClean');
    const bad = { none: undefined, 'no id': { module: 'vault' }, 'no module': { id: 'f1' }, 'path id': { module: 'vault', id: '../x' }, 'long id': { module: 'vault', id: 'a'.repeat(65) }, 'upper module': { module: 'Vault', id: 'f1' }, 'a string': 'vault:f1', array: [FILE], null: null };
    for (const [what, file] of Object.entries(bad)) check(card({ file }) === null, `a file that is ${what}: no block`);
  },
  async 'a card is saved and read back as it was, and an undo of its delete brings it back whole'() {
    need('wbClean', 'createHistory');
    const b = card({ file: FILE, w: 300, h: 70, locked: true });
    const back = lib.wbClean(JSON.parse(JSON.stringify(b)));
    check(JSON.stringify(back) === JSON.stringify(b), 'saved (JSON) and read again: the same block');
    const h = lib.createHistory({ cap: 10, onChange() {} });
    h.record(b.id, b, null);
    h.close();
    let target = null;
    h.undo((list) => { target = list[0] && list[0].target; });
    const undone = target && lib.wbClean(JSON.parse(JSON.stringify(target)));
    check(undone && undone.type === 'file' && undone.file.id === 'pdf1' && undone.w === 300, 'undo of a delete: the card is back with its file pointer and its size');
  },
  async 'the card is a block type of its own, with a box and a resize'() {
    need('blockTypes');
    const def = lib.blockTypes.get('file');
    check(Boolean(def) && def.label === 'File' && def.describe({}) === 'File', 'registered as the file block');
    const box = def && def.box({ w: 280, h: 64 });
    check(box && box.w === 280 && box.h === 64, 'its box is its size');
    check(def && def.resize && def.resize.handles === 'corners', 'a corner resizes it');
  },
  async 'the files a board holds count cards with pictures, once each'() {
    need('wbFileKeys');
    const other = { module: 'vault', id: 'g2' };
    const m = lib.wbFileKeys([card({ file: FILE }), { ...card({ file: FILE }), id: 'c2' }, pic({ file: FILE }), pic({ file: other }), { type: 'note', id: 'n' }, null]);
    check(m.size === 2 && m.has('vault|pdf1') && m.has('vault|g2'), `two files, a file held by a card and a picture once (got ${[...m.keys()]})`);
    check(lib.wbFileKeys([card({ file: FILE })]).size === 1, 'a board of one card holds one file');
  },
  async 'a card put on links its file, a card deleted unlinks it, an undo links it again'() {
    const host = fakeHost();
    const fl = links(host);
    const c = card({ file: FILE });
    await fl.sync('b1', []);
    check(host.calls.length === 0, 'a board opened with no files: nothing is sent');
    await fl.sync('b1', [c]);
    check(JSON.stringify(host.calls) === JSON.stringify([['link', 'b1', ['pdf1']]]), `a card put on: its file is linked (got ${JSON.stringify(host.calls)})`);
    host.calls.length = 0;
    await fl.sync('b1', [c, pic({ file: FILE })]);
    await fl.sync('b1', [pic({ file: FILE })]);
    check(host.calls.length === 0, 'the same file held by a picture too: the card deleted leaves the link');
    await fl.sync('b1', []);
    check(JSON.stringify(host.calls) === JSON.stringify([['unlink', 'b1', ['pdf1']]]), `the last block holding it deleted: unlinked (got ${JSON.stringify(host.calls)})`);
    host.calls.length = 0;
    await fl.sync('b1', [c]);
    check(JSON.stringify(host.calls) === JSON.stringify([['link', 'b1', ['pdf1']]]), 'undone: linked again');
  },
  async 'a board opened with a card replaces the file links whole'() {
    const host = fakeHost();
    const fl = links(host);
    await fl.sync('b2', [card({ file: FILE })]);
    check(JSON.stringify(host.calls) === JSON.stringify([['replace', 'b2', ['pdf1'], 'file']]), `replace, kind file (got ${JSON.stringify(host.calls)})`);
  },
};

for (const [name, run] of Object.entries(cases)) {
  try { await run(); } catch (err) { fails.push(`${name}: ${err.message}`); }
}
if (fails.length) {
  for (const f of fails) console.error(`FAIL ${f}`);
  console.error(`check-whiteboard-file-card: ${fails.length} failed, ${passed} passed (${path.relative(root, src)})`);
  process.exit(1);
}
console.log(`check-whiteboard-file-card: OK, ${passed} cases`);
