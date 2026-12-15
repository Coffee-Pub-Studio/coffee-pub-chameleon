#!/usr/bin/env node
/*
 * check-whiteboard-vault-pictures.mjs -- a picture of the Vault on the board (plan-vault-drop.md, step 4): the SAME picture block as
 * a computer's picture, holding `file: { module, id }` (a pointer, never a copy) in place of `upload`.
 * Guards: the block keeps only a pointer the server's own pointer rules would accept, never both a file and an upload; it is saved
 * and read back as it was (and through the history's undo); the page reads it by its own key ('f.<module>.<id>', no ':'); the board's
 * links to files are the files its blocks hold (first time: replaced whole, nothing when empty; later: add what came, unlink what
 * went, once for a file two blocks hold; a delete unlinks, its undo links again; a call that failed is asked again at the next change;
 * a file just taken is unlinked if no block took it). It runs the module's own libs (lib-a, lib-e-*, lib-g, lib-i) in one scope as
 * the page has them, with a fake host. No network, no sleeps. A drop, the Add choice and a removed file are seen live (see the pull
 * request); they are the page's own wiring and the SDK's `host.files.take`, which tools/check-sdk-file-take.mjs covers.
 * Usage: node modules/whiteboard/test/check-whiteboard-vault-pictures.mjs [path to the module's src folder]. Exits 1 on any failure.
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
const settle = async () => { for (let i = 0; i < 10; i += 1) await new Promise((r) => { setImmediate(r); }); };

const UP = 'a'.repeat(24);
const FILE = { module: 'vault', id: 'f1x' };
const pic = (extra) => lib.wbClean({ id: 'p', type: 'image', x: 10, y: 20, w: 100, h: 80, ...extra });
const pointer = (f) => ({ module: f.module, kind: 'file', id: f.id, scope: 'space', space: 's1' });
const object = (id) => ({ module: 'whiteboard', kind: 'board', id, scope: 'space', space: 's1' });

// A fake host: every link call, in order, and one that can be made to fail.
function fakeHost() {
  const calls = [];
  let fail = false;
  const host = {
    calls,
    failNext: (v = true) => { fail = v; },
    files: {
      link: async (o, p) => { if (fail) throw new Error('down'); calls.push(['link', o.id, p.map((x) => x.id)]); },
      unlink: async (o, p) => { if (fail) throw new Error('down'); calls.push(['unlink', o.id, p.map((x) => x.id)]); },
    },
    objects: {
      setLinks: async (o, p, opt) => { if (fail) throw new Error('down'); calls.push(['replace', o.id, p.map((x) => x.id), opt && opt.kind]); },
    },
  };
  return host;
}
const links = (host) => { need('createFileLinks'); return lib.createFileLinks({ host, pointer, object }); };

const cases = {
  async 'a Vault picture block keeps its file pointer and no upload'() {
    need('wbClean');
    const b = pic({ file: FILE });
    check(b && b.file && b.file.module === 'vault' && b.file.id === 'f1x' && b.upload === undefined, `kept as { file }, no upload (got ${JSON.stringify(b)})`);
    check(pic({ file: { ...FILE, space: 'other', kind: 'file', extra: 1 } }).file && Object.keys(pic({ file: { ...FILE, space: 'other', extra: 1 } }).file).join() === 'module,id', 'only the module and the id are kept (the space is the board\'s own)');
    const both = pic({ file: FILE, upload: UP });
    check(both && both.file && both.upload === undefined, 'a file and an upload: the file, never both');
    check(pic({ upload: UP }).upload === UP && pic({ upload: UP }).file === undefined, 'a computer\'s picture is as it was');
  },
  async 'a file pointer the server would not take is no picture'() {
    need('wbClean');
    const bad = { 'no id': { module: 'vault' }, 'no module': { id: 'f1' }, 'path id': { module: 'vault', id: '../x' }, 'long id': { module: 'vault', id: 'a'.repeat(65) }, 'empty id': { module: 'vault', id: '' }, 'upper module': { module: 'Vault', id: 'f1' }, 'colon module': { module: 'va:ult', id: 'f1' }, 'a string': 'vault:f1', number: 5, array: [FILE], null: null };
    for (const [what, file] of Object.entries(bad)) check(pic({ file }) === null, `a file that is ${what}: no block`);
  },
  async 'a Vault picture is saved and read back as it was, and an undo of its delete brings it back whole'() {
    need('wbClean', 'createHistory');
    const b = pic({ file: FILE, alt: 'Harbour', crop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, radius: 8, shadow: 'soft' });
    const saved = JSON.parse(JSON.stringify(b));
    const back = lib.wbClean(saved);
    check(JSON.stringify(back) === JSON.stringify(b), 'saved (JSON) and read again: the same block');
    const h = lib.createHistory({ cap: 10, onChange() {} });
    h.record(b.id, b, null); // the delete
    h.close();
    let target = null;
    h.undo((list) => { target = list[0] && list[0].target; });
    const undone = target && lib.wbClean(JSON.parse(JSON.stringify(target)));
    check(undone && undone.file && undone.file.id === 'f1x' && undone.alt === 'Harbour' && undone.crop && undone.crop.w === 0.5, 'undo of a delete: the block is back with its file pointer and its edits');
  },
  async 'the page reads a Vault picture by a key with no colon, and an upload by its id'() {
    need('blockTypes');
    const def = lib.blockTypes.get('image');
    const k = def.keyOf({ file: FILE });
    check(k === 'f.vault.f1x' && !k.includes(':') && def.isFileKey(k), `the key is f.<module>.<id> (got ${k})`);
    const part = def.filePart(k);
    check(part.module === 'vault' && part.id === 'f1x', 'and it gives the pointer back');
    const odd = def.keyOf({ file: { module: 'vault', id: 'a_b-C9' } });
    check(def.filePart(odd).id === 'a_b-C9', 'an id with _ and - survives the key');
    check(def.keyOf({ upload: UP }) === UP && !def.isFileKey(UP), 'an upload\'s key is its id');
  },
  async 'the files a board holds: once each, only the Vault ones'() {
    need('wbFileKeys');
    const m = lib.wbFileKeys([pic({ file: FILE }), { ...pic({ file: FILE }), id: 'q' }, pic({ file: { module: 'vault', id: 'g2' } }), pic({ upload: UP }), { type: 'note', id: 'n' }, null]);
    check(m.size === 2 && m.has('vault|f1x') && m.has('vault|g2'), `two files, the repeat once (got ${[...m.keys()]})`);
  },
  async 'the links plan: first time whole or nothing, later only the difference'() {
    need('wbFileKeys', 'wbFileLinkPlan');
    const a = lib.wbFileKeys([pic({ file: FILE })]);
    const none = lib.wbFileKeys([]);
    let p = lib.wbFileLinkPlan(a, null);
    check(p.replace && p.replace.length === 1 && !p.add.length && !p.remove.length, 'first time with a file: replace');
    p = lib.wbFileLinkPlan(none, null);
    check(p.replace === null && !p.add.length && !p.remove.length, 'first time with none: nothing to say');
    p = lib.wbFileLinkPlan(a, none);
    check(p.replace === null && p.add.length === 1 && !p.remove.length, 'a file came: add it');
    p = lib.wbFileLinkPlan(none, a);
    check(p.replace === null && !p.add.length && p.remove.length === 1, 'a file went: unlink it');
    p = lib.wbFileLinkPlan(a, a);
    check(!p.add.length && !p.remove.length, 'no change: nothing');
  },
  async 'adding links, a delete unlinks, its undo links again'() {
    const host = fakeHost();
    const fl = links(host);
    const one = pic({ file: FILE });
    const two = { ...pic({ file: FILE }), id: 'q' };
    await fl.sync('b1', []); // opened empty: nothing sent
    check(host.calls.length === 0, 'a board opened with no Vault pictures: nothing is sent');
    await fl.sync('b1', [one]);
    check(JSON.stringify(host.calls) === JSON.stringify([['link', 'b1', ['f1x']]]), `a picture put on: the file is linked to the board (got ${JSON.stringify(host.calls)})`);
    host.calls.length = 0;
    await fl.sync('b1', [one, two]);
    check(host.calls.length === 0, 'a second block with the same file: nothing more');
    await fl.sync('b1', [two]);
    check(host.calls.length === 0, 'one of the two deleted: the link stays (the other holds it)');
    await fl.sync('b1', []);
    check(JSON.stringify(host.calls) === JSON.stringify([['unlink', 'b1', ['f1x']]]), `the last one deleted: the link is dropped with files.unlink (got ${JSON.stringify(host.calls)})`);
    host.calls.length = 0;
    await fl.sync('b1', [one]); // the undo
    check(JSON.stringify(host.calls) === JSON.stringify([['link', 'b1', ['f1x']]]), 'undone: linked again');
  },
  async 'a board opened with a Vault picture replaces the file links whole, for that board only'() {
    const host = fakeHost();
    const fl = links(host);
    await fl.sync('b2', [pic({ file: FILE })]);
    check(JSON.stringify(host.calls) === JSON.stringify([['replace', 'b2', ['f1x'], 'file']]), `replace, kind file, on board b2 (got ${JSON.stringify(host.calls)})`);
    await fl.sync('b3', []);
    check(host.calls.length === 1, 'another board with none: nothing');
  },
  async 'a call that failed is asked again at the next change'() {
    const host = fakeHost();
    const fl = links(host);
    await fl.sync('b1', []);
    host.failNext(true);
    const ok = await fl.sync('b1', [pic({ file: FILE })]);
    check(ok === false && host.calls.length === 0, 'refused: nothing recorded, false');
    host.failNext(false);
    await fl.sync('b1', [pic({ file: FILE })]);
    check(host.calls.length === 1 && host.calls[0][0] === 'link', 'the next sync links it');
  },
  async 'a file that was taken but never got a block is unlinked at the next sync'() {
    const host = fakeHost();
    const fl = links(host);
    await fl.sync('b1', []);
    fl.known('b1', [FILE]); // files.take linked it
    await fl.sync('b1', []);
    check(JSON.stringify(host.calls) === JSON.stringify([['unlink', 'b1', ['f1x']]]), `unlinked (got ${JSON.stringify(host.calls)})`);
  },
  async 'two syncs at once for one board go one after the other'() {
    const host = fakeHost();
    const fl = links(host);
    await fl.sync('b1', []);
    const a = fl.sync('b1', [pic({ file: FILE })]);
    const b = fl.sync('b1', [pic({ file: FILE })]);
    await Promise.all([a, b]);
    await settle();
    check(host.calls.length === 1, `the file is linked once (got ${JSON.stringify(host.calls)})`);
  },
};

for (const [name, run] of Object.entries(cases)) {
  try { await run(); } catch (err) { fails.push(`${name}: ${err.message}`); }
}
if (fails.length) {
  for (const f of fails) console.error(`FAIL ${f}`);
  console.error(`check-whiteboard-vault-pictures: ${fails.length} failed, ${passed} passed (${path.relative(root, src)})`);
  process.exit(1);
}
console.log(`check-whiteboard-vault-pictures: OK, ${passed} cases`);
