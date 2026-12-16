#!/usr/bin/env node
/*
 * check-whiteboard-addfile.mjs -- the Whiteboard's `addFile` action (src/whiteboard-lib-actions.js; plan-agent-vault.md, step 2): an agent
 * (or a page) puts a file of the Vault on a board as the SAME block a person's drop makes (whiteboard.js addFromVault): a picture block
 * (a JPEG, PNG, WebP or GIF) or a file card (any other file), holding only `file: { module, id }`, and answers a `links` effect so the
 * board is linked to the file. Both carriers (the server's runner and the page's adapter) from tools/module-actions-harness.mjs, expecting
 * the same answer. Guards: the manifest's declaration and that its permissions, uploads and refs are as 0.2.8 had them; a picture, a card,
 * a type the Vault could not make a small picture of (the type decides, never the thumbnail); where it goes (to the right of what is there,
 * or x and y); the picture's size (w, h, one of them); the words (alt); the pointer refused when it is another space's, not a file, not
 * there, removed or hidden; the number limits; a board that is not here; the 21st different file; that no name, size or type is stored.
 * Exits 1 on failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { both } from '../../../tools/module-actions-harness.mjs';

const require = createRequire(import.meta.url);
const { libraryOf } = require('../../../server/module-build.js');
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'module.json'), 'utf8'));
let n = 0;
const test = async (name, fn) => { try { await fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); } };
const NOW = 1790000000000;
const SPACE = { id: 's1', name: 'Lesson' };
const lib = vm.createContext({});
vm.runInContext(`${libraryOf(dir, 'whiteboard', { leaveOut: [] }).js}\n;globalThis.__clean = wbClean;`, lib);
const clean = (b) => JSON.parse(JSON.stringify(lib.__clean(JSON.parse(JSON.stringify(b)))));

// A pointer to a Vault file of the space, and the summary the asker is given of it (title the name, subtitle the size and the type's word).
const ptr = (id, space = 's1') => ({ module: 'vault', kind: 'file', id, scope: 'space', space });
const sum = (id, name, subtitle, extra = {}) => ({ ref: ptr(id), title: name, subtitle, kind: 'file', ...extra });
const PNG = sum('f1', 'chart.png', '24 KB · PNG');
const world = (rows = {}, summaries = [PNG]) => ({ space: SPACE, rows, summaries });
const strip = (ws) => ws.map((w) => ({ key: w.key, value: w.value && typeof w.value === 'object' ? { ...w.value, by: typeof w.value.by, at: typeof w.value.at } : w.value }));
// Both carriers, the same answer; returns the page's.
async function same(input, w = world()) {
  const r = await both('whiteboard', 'addFile', input, w, { name: 'Whiteboard', kinds: ['board'], now: NOW });
  assert.ok(!r.runner.fault, `the runner faulted (${r.runner.fault})`);
  if (r.page.refused !== undefined || r.runner.refused !== undefined) {
    assert.equal(r.runner.refused, r.page.refused, 'the same refusal');
    return r.page;
  }
  assert.deepEqual(strip(r.runner.writes), strip(r.page.writes), 'the same writes');
  assert.deepEqual(r.runner.ref, r.page.ref, 'the same pointer');
  assert.deepEqual(r.runner.data, r.page.data, 'the same note');
  assert.deepEqual(r.runner.effects.links, r.page.effects.links, 'the same links');
  for (const x of r.page.writes.filter((w) => w.key.startsWith('block:'))) assert.deepEqual(clean(x.value), x.value, `${x.key} is a block the page reads as it is`);
  return r.page;
}
const refuses = async (input, w, words) => assert.equal((await same(input, w)).refused, words);
const row = (id, b, board = 'main') => [`block:${board}:${id}`, { id, by: 'p1', at: '2026-12-01T00:00:00.000Z', z: 1, ...b }];
const rows = (...pairs) => Object.fromEntries(pairs);
const first = (r) => r.writes.find((w) => w.key.startsWith('block:')).value;

await test('the manifest declares addFile, and permissions, uploads and refs are as 0.2.8 had them', () => {
  const a = manifest.actions.provides.find((x) => x.name === 'addFile');
  assert.ok(a, 'addFile is declared');
  assert.equal(a.effect, 'write');
  assert.equal(a.aiChat, false);
  assert.equal(a.input.file, 'ref:vault:file', 'the file is a pointer to a Vault file, so the route holds it to one');
  assert.deepEqual(manifest.refs.consumes, ['vault:file'], 'consumes is what 0.2.8 declared');
  assert.deepEqual(manifest.refs.produces.map((p) => p.kind), ['board']);
  assert.deepEqual(manifest.permissions.map((p) => p.key), ['view', 'edit']);
  assert.deepEqual(manifest.uploads.types, ['image/jpeg', 'image/png', 'image/webp'], 'no new upload type: a Vault file is never an upload');
  assert.ok(!Object.hasOwn(a, 'ownParts'), 'it adds only; nothing is taken off');
});

await test('a picture: the same block a drop makes, a pointer only, and the board is linked to the file', async () => {
  const r = await same({ file: ptr('f1') });
  const b = first(r);
  assert.deepEqual(r.writes.map((w) => w.key.split(':')[0]), ['block', 'board'], 'the block, and the first board\'s record (see below)');
  assert.equal(b.type, 'image');
  assert.deepEqual(b.file, { module: 'vault', id: 'f1' });
  assert.equal(b.upload, undefined, 'a file or an upload, never both');
  assert.deepEqual([b.w, b.h], [320, 240]);
  assert.equal(b.alt, '', 'no words unless given');
  assert.deepEqual([b.x, b.y], [80, 80]);
  assert.equal(r.writes[0].key, `block:main:${b.id}`);
  assert.equal(r.writes[1].key, 'board:main');
  assert.deepEqual(r.ref, { module: 'whiteboard', kind: 'board', id: 'main', scope: 'space', space: 's1' });
  assert.deepEqual(r.effects.links, [{ op: 'add', from: r.ref, to: ptr('f1') }], 'linked from the board to the file, as a drop\'s take links it');
  assert.equal(r.data.note, 'Added a picture from the Vault');
  for (const k of ['name', 'size', 'mime', 'title', 'thumb', 'bytes', 'data']) assert.equal(b[k], undefined, `the block never keeps the file's ${k}`);
  assert.deepEqual(Object.keys(b).sort(), ['alt', 'at', 'by', 'file', 'h', 'id', 'stroke', 'type', 'w', 'weight', 'x', 'y', 'z'].filter((k) => k in b).sort());
});

await test('every picture type the Vault draws is a picture; the file\'s small picture never decides', async () => {
  for (const word of ['JPEG', 'PNG', 'WebP', 'GIF']) {
    // An agent's file has no small picture (the Vault shows a type tile), so nothing in the summary says there is one: it still is a picture,
    // and host.files.src then reads the whole file.
    const w = world({}, [sum('f1', 'a.img', `3 KB · ${word}`, { hasThumb: false })]);
    assert.equal(first(await same({ file: ptr('f1') }, w)).type, 'image', word);
  }
});

await test('the file\'s group decides: image is a picture whatever the subtitle says, any other group a card; no group falls back to the type word', async () => {
  const pic = first(await same({ file: ptr('f1') }, world({}, [sum('f1', 'a', '', { group: 'image' })])));
  assert.equal(pic.type, 'image', 'group image, a subtitle with no type word: a picture');
  const card = first(await same({ file: ptr('f1') }, world({}, [sum('f1', 'a.png', '3 KB \u00b7 PNG', { group: 'document' })])));
  assert.equal(card.type, 'file', 'group document with a PNG-like subtitle: a card');
  assert.equal(first(await same({ file: ptr('f1') }, world({}, [sum('f1', 'a', '3 KB \u00b7 MP3', { group: 'audio' })]))).type, 'file');
  assert.equal(first(await same({ file: ptr('f1') }, world({}, [sum('f1', 'a', '3 KB \u00b7 GIF')]))).type, 'image', 'no group: the type word');
  assert.equal(first(await same({ file: ptr('f1') }, world({}, [sum('f1', 'a', '')]))).type, 'file', 'no group and no type word: a card');
});

await test('any other file is a file card, with the card\'s own size', async () => {
  for (const [name, subtitle] of [['plan.pdf', '1.2 MB · PDF'], ['notes.md', '2 KB · Markdown'], ['song.mp3', '3 MB · MP3'], ['clip.mp4', '9 MB · MP4'], ['odd', '']]) {
    const r = await same({ file: ptr('f1'), w: 999, h: 999, alt: 'ignored' }, world({}, [sum('f1', name, subtitle)]));
    const b = first(r);
    assert.equal(b.type, 'file', name);
    assert.deepEqual(b.file, { module: 'vault', id: 'f1' });
    assert.deepEqual([b.w, b.h], [280, 64], 'w, h and alt are for a picture only');
    assert.equal(b.alt, undefined);
    assert.equal(r.data.note, 'Added a file from the Vault');
    assert.deepEqual(r.effects.links, [{ op: 'add', from: r.ref, to: ptr('f1') }]);
  }
});

await test('the first board has no record until something names it, and a link is made only from an object that is there: the record goes in with the block, once', async () => {
  const empty = await same({ file: ptr('f1') });
  const rec = empty.writes.find((w) => w.key === 'board:main').value;
  assert.deepEqual([rec.id, rec.type, rec.name, rec.order], ['main', 'board-record', 'Board 1', 0], 'what the page reads for the implicit first board');
  assert.deepEqual(Object.keys(rec).sort(), ['at', 'by', 'id', 'name', 'order', 'type'], 'as addBoard keeps a record');
  const named = { id: 'main', type: 'board-record', name: 'Plan', order: 0, by: 'p1', at: '2026-12-01T00:00:00.000Z' };
  const had = await same({ file: ptr('f1') }, world(rows(['board:main', named])));
  assert.deepEqual(had.writes.map((w) => w.key.split(':')[0]), ['block'], 'a board that has its record is left as it is');
  const rec2 = { id: 'b2', type: 'board-record', name: 'Plan', order: 1, by: 'p1', at: '2026-12-01T00:00:00.000Z' };
  const other = await same({ file: ptr('f1'), board: 'b2' }, world(rows(['board:b2', rec2])));
  assert.deepEqual(other.writes.map((w) => w.key.split(':')[0]), ['block'], 'another board has its record already');
});

await test('where it goes: to the right of what is there, or x and y; on top; on another board', async () => {
  const next = await same({ file: ptr('f1') }, world(rows(row('a', { type: 'note', x: 100, y: 60, w: 180, h: 180, z: 4 }))));
  assert.deepEqual([first(next).x, first(next).y], [320, 60]);
  assert.equal(first(next).z, 5, 'on top');
  const at = await same({ file: ptr('f1'), x: -30, y: 12.34 });
  assert.deepEqual([first(at).x, first(at).y], [-30, 12.3]);
  const rec = { id: 'b2', type: 'board-record', name: 'Plan', order: 1, by: 'p1', at: '2026-12-01T00:00:00.000Z' };
  const other = await same({ file: ptr('f1'), board: 'b2' }, world(rows(['board:b2', rec])));
  assert.equal(other.writes[0].key.startsWith('block:b2:'), true);
  assert.equal(other.ref.id, 'b2');
  assert.deepEqual(other.effects.links[0].from, other.ref, 'linked from the board it went on');
});

await test('a picture\'s size and words: w, h, one of them, alt', async () => {
  const both2 = first(await same({ file: ptr('f1'), w: 600, h: 400, alt: 'A  chart of\nthe year' }));
  assert.deepEqual([both2.w, both2.h], [600, 400]);
  assert.equal(both2.alt, 'A  chart of the year', 'one line');
  const onlyW = first(await same({ file: ptr('f1'), w: 600 }));
  assert.deepEqual([onlyW.w, onlyW.h], [600, 450], 'the other follows at 4 by 3');
  const onlyH = first(await same({ file: ptr('f1'), h: 300 }));
  assert.deepEqual([onlyH.w, onlyH.h], [400, 300]);
  const wide = first(await same({ file: ptr('f1'), x: 0, y: 0, w: 4000 }, world(rows(row('a', { type: 'note', x: 0, y: 0, w: 10, h: 10 })))));
  assert.equal(wide.w, 4000);
  assert.equal(wide.h, 3000);
  assert.equal(first(await same({ file: ptr('f1'), alt: 'x'.repeat(300) })).alt.length, 300);
});

await test('the number limits are refused in words', async () => {
  await refuses({ file: ptr('f1'), w: 'wide' }, world(), 'w must be a number from 24 to 4000.');
  await refuses({ file: ptr('f1'), w: 23 }, world(), 'w must be a number from 24 to 4000.');
  await refuses({ file: ptr('f1'), h: 4001 }, world(), 'h must be a number from 24 to 4000.');
  await refuses({ file: ptr('f1'), x: 1000001, y: 0 }, world(), 'x must be a number from -1000000 to 1000000.');
  await refuses({ file: ptr('f1'), y: 'up' }, world(), 'y must be a number from -1000000 to 1000000.');
  await refuses({ file: ptr('f1'), alt: 'x'.repeat(301) }, world(), 'alt can be 300 characters at most.');
});

await test('another space\'s pointer, a pointer that is not a file, and no pointer, are refused', async () => {
  const away = { ...sum('f1', 'chart.png', '24 KB · PNG'), ref: ptr('f1', 's2') };
  await refuses({ file: ptr('f1', 's2') }, world({}, [away]), 'That file is not in this space.');
  await refuses({ file: ptr('f1', 's2') }, world({}, []), 'That file is not in this space.');
  await refuses({ file: { module: 'vault', kind: 'file', id: 'f1', scope: 'environment' } }, world(), 'That is not a file of the Vault.');
  await refuses({ file: { module: 'vault', kind: 'file', id: 'f1', scope: 'person' } }, world(), 'That is not a file of the Vault.');
  await refuses({ file: { module: 'whiteboard', kind: 'board', id: 'main', scope: 'space', space: 's1' } }, world(), 'That is not a file of the Vault.');
  await refuses({ file: { module: 'documents', kind: 'document', id: 'd1', scope: 'space', space: 's1' } }, world(), 'That is not a file of the Vault.');
  await refuses({ file: { module: 'vault', kind: 'file', id: 'no/slash', scope: 'space', space: 's1' } }, world(), 'That is not a file of the Vault.');
  const none = 'Name a file of the Vault: its pointer, as it was answered when the file was added.';
  await refuses({}, world(), none);
  await refuses({ file: 'f1' }, world(), none);
  await refuses({ file: null }, world(), none);
  await refuses({ file: [ptr('f1')] }, world(), none);
});

await test('a file that was removed or is hidden from the asker is refused, and nothing is written', async () => {
  const gone = await same({ file: ptr('f1') }, world({}, []));
  assert.equal(gone.refused, 'That file was removed from the Vault.');
  assert.equal(gone.writes, undefined);
  await refuses({ file: ptr('f1') }, world({}, [{ ref: ptr('f1'), error: 'hidden' }]), 'That file is not shared with you.');
  await refuses({ file: ptr('f1') }, world({}, [{ ref: ptr('f1'), title: 'x', subtitle: '', kind: 'board' }]), 'That is not a file of the Vault.');
});

await test('a board that is not here is refused', async () => {
  await refuses({ file: ptr('f1'), board: 'nope' }, world(), 'that board is not here');
  const rec = { id: 'b2', type: 'board-record', name: 'Plan', order: 1, by: 'p1', at: '2026-12-01T00:00:00.000Z', deleted: true, trashedAt: '2026-12-01T00:00:00.000Z' };
  await refuses({ file: ptr('f1'), board: 'b2' }, world(rows(['board:b2', rec])), 'that board is not here');
});

await test('a board holds 20 different files at most; the same file again is allowed', async () => {
  const held = (count) => rows(...Array.from({ length: count }, (_, i) => row(`p${i}`, { type: 'image', x: i * 10, y: 0, w: 100, h: 80, file: { module: 'vault', id: `g${i}` } })));
  const w = (count) => world(held(count), [PNG, sum('g0', 'a.png', '1 KB · PNG')]);
  assert.equal(first(await same({ file: ptr('f1') }, w(19))).type, 'image', 'the 20th goes on');
  await refuses({ file: ptr('f1') }, w(20), 'A board can hold 20 different files at most.');
  assert.equal(first(await same({ file: ptr('g0') }, w(20))).type, 'image', 'a file the board holds already is not another file');
});

await test('the file card and the picture block read back unchanged (what an agent writes is what the page would write)', async () => {
  const pic = first(await same({ file: ptr('f1'), alt: 'a chart', w: 500, h: 250 }));
  const card = first(await same({ file: ptr('f1') }, world({}, [sum('f1', 'plan.pdf', '1 MB · PDF')])));
  assert.deepEqual(clean(pic), pic);
  assert.deepEqual(clean(card), card);
  assert.deepEqual(card.file, { module: 'vault', id: 'f1' });
});

if (!process.exitCode) console.log(`ok: ${n} checks`);
