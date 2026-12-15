#!/usr/bin/env node
/*
 * check-sdk-file-take.mjs -- host.files.take and host.files.isFile (documentation/plans/plan-vault-drop.md, step 1): a file
 * dropped on a module, or chosen with its button, as a checked file, the same call for both.
 *
 * The SDK's half (fileTake and isFileRef in public/sdk/host.js), sliced out and run on a fake pick, resolve and link:
 *   - a drop (a { ref } as dropTarget hands it, or a bare pointer) is used as it is and the picker is not opened;
 *   - nothing dropped opens the picker (with multiple and title); a cancelled picker answers [];
 *   - accept none takes any file; accept ['image'] keeps pictures and says "Only pictures can go here." when none is left;
 *   - refuse resolves nothing, links nothing, opens nothing and rejects with its sentence;
 *   - a removed, missing or hidden file is left out and, when nothing is left, rejects with its sentence and err.state;
 *   - a pointer the person may not see (resolve says hidden) is never answered, never linked;
 *   - multiple keeps what is good and leaves the rest out; without multiple the picker's first only;
 *   - an object links the files left (and only those), none links nothing;
 *   - a pointer that is not a file (another kind, a person-scope pointer, a bad shape) is refused before resolve.
 * And the wiring, read from the file: host.files.take and isFile.
 * Usage: node tools/check-sdk-file-take.mjs. Exits 1 on any failure, one line each.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sdkSrc = fs.readFileSync(path.join(ROOT, 'public/sdk/host.js'), 'utf8');

function slice(startMark, endMark) {
  const start = sdkSrc.indexOf(startMark);
  const end = sdkSrc.indexOf(endMark, start);
  if (start === -1 || end === -1) {
    console.error(`check-sdk-file-take: could not find "${startMark}" ... "${endMark.trim()}" in public/sdk/host.js`);
    process.exit(1);
  }
  return sdkSrc.slice(start, end);
}
const has = (re, what) => assert.ok(re.test(sdkSrc), `missing: ${what}`);
let passed = 0;
const fails = [];
async function test(name, fn) {
  try { await fn(); passed += 1; } catch (err) { fails.push(`${name}: ${err.message}`); }
}

const code = [
  slice('  function cleanRef(ref) {', '\n  // host.files.src, the SDK\'s half'),
  slice('  function normalizeDragged(dragged) {', '\n  // The drop fill rules'),
].join('\n');
const { fileTake, isFileRef } = new Function(`${code}\nreturn { fileTake, isFileRef };`)();

const SPACE = 'sp1';
const pointer = (id, o = {}) => ({ module: 'vault', kind: 'file', id, scope: 'space', space: SPACE, ...o });
// What the server's resolve says, as resolveFiles shapes it: a table of files by id; an id not in it is hidden.
const FILES = {
  pic: { name: 'a.jpg', group: 'image', type: 'image/jpeg', size: 10 },
  pic2: { name: 'b.png', group: 'image', type: 'image/png', size: 20 },
  pdf: { name: 'c.pdf', group: 'document', type: 'application/pdf', size: 30 },
  gone: { state: 'removed' },
  lost: { name: 'd.jpg', state: 'missing' },
  secret: { state: 'hidden' },
};
function rig({ picked = [], files = FILES } = {}) {
  const seen = { picks: [], resolves: [], links: [] };
  const take = fileTake({
    pick: async (o) => { seen.picks.push(o); return picked; },
    resolve: async (list) => { seen.resolves.push(list.map((p) => p.id)); return list.map((ref) => ({ ref, ...(files[ref.id] || { state: 'hidden' }) })); },
    link: async (object, list) => { seen.links.push({ object, ids: list.map((p) => p.id) }); return { links: list.length }; },
  });
  return { take, seen };
}
const OBJECT = { module: 'docs', kind: 'doc', id: 'd1', scope: 'space', space: SPACE };
const rejects = async (p, message, status, state) => {
  let err = null;
  try { await p; } catch (e) { err = e; }
  assert.ok(err, 'it did not reject');
  assert.equal(err.message, message);
  assert.equal(err.status, status, `status ${err.status}`);
  if (state !== undefined) assert.equal(err.state, state, `state ${err.state}`);
};

await test('a drop is used as it is and the picker stays shut', async () => {
  for (const dropped of [{ ref: pointer('pic') }, pointer('pic')]) {
    const { take, seen } = rig();
    const got = await take(null, { dropped });
    assert.deepEqual(got, [{ pointer: pointer('pic'), name: 'a.jpg', group: 'image', type: 'image/jpeg', size: 10 }]);
    assert.equal(seen.picks.length, 0);
    assert.deepEqual(seen.resolves, [['pic']]);
  }
});

await test('nothing dropped opens the picker, with multiple and title, and the answer is checked', async () => {
  const { take, seen } = rig({ picked: [pointer('pic'), pointer('pdf')] });
  const got = await take(null, { multiple: true, title: 'Add from the Vault' });
  assert.deepEqual(seen.picks, [{ multiple: true, title: 'Add from the Vault' }]);
  assert.deepEqual(got.map((g) => g.pointer.id), ['pic', 'pdf']);
  const plain = rig({ picked: [pointer('pic')] });
  await plain.take(null);
  assert.deepEqual(plain.seen.picks, [{ multiple: false }]);
});

await test('a cancelled picker answers [] and asks nothing more', async () => {
  const { take, seen } = rig({ picked: [] });
  assert.deepEqual(await take(OBJECT, { accept: ['image'] }), []);
  assert.equal(seen.resolves.length + seen.links.length, 0);
});

await test('without multiple only the first picked file is taken', async () => {
  const { take, seen } = rig({ picked: [pointer('pic'), pointer('pic2')] });
  assert.deepEqual((await take(null)).map((g) => g.pointer.id), ['pic']);
  assert.deepEqual(seen.resolves, [['pic']]);
});

await test('accept none takes any file, a picture and a PDF alike', async () => {
  for (const id of ['pic', 'pdf']) {
    const { take } = rig();
    assert.equal((await take(null, { dropped: { ref: pointer(id) } })).length, 1);
    assert.equal((await rig().take(null, { dropped: { ref: pointer(id) }, accept: [] })).length, 1);
  }
});

await test('accept pictures keeps a picture and refuses a PDF with a sentence', async () => {
  const { take } = rig();
  assert.equal((await take(null, { dropped: { ref: pointer('pic') }, accept: ['image'] })).length, 1);
  await rejects(rig().take(null, { dropped: { ref: pointer('pdf') }, accept: ['image'] }), 'Only pictures can go here.', 415);
  await rejects(rig().take(null, { dropped: { ref: pointer('pic') }, accept: ['document'] }), 'That kind of file cannot go here.', 415);
});

await test('refuse resolves nothing, links nothing, opens nothing and throws its sentence', async () => {
  const { take, seen } = rig({ picked: [pointer('pic')] });
  for (const o of [{ dropped: { ref: pointer('pic') } }, {}, { dropped: { ref: null } }]) {
    await rejects(take(OBJECT, { ...o, refuse: 'Files go on a stay or a journey.' }), 'Files go on a stay or a journey.', 403);
  }
  assert.equal(seen.picks.length + seen.resolves.length + seen.links.length, 0);
  // an empty sentence refuses nothing
  assert.equal((await rig().take(null, { dropped: pointer('pic'), refuse: '  ' })).length, 1);
});

await test('a removed, missing or hidden file is refused with its sentence and err.state, and never linked', async () => {
  for (const [id, message, state] of [['gone', 'File removed.', 'removed'], ['lost', 'File missing.', 'missing'], ['secret', 'Not available to you.', 'hidden']]) {
    const { take, seen } = rig();
    await rejects(take(OBJECT, { dropped: { ref: pointer(id) } }), message, 404, state);
    assert.equal(seen.links.length, 0, `${id}: linked`);
  }
});

await test('a pointer the person may not see is not answered with its name and is not linked', async () => {
  const { take, seen } = rig({ files: { ...FILES, secret: { name: 'private.pdf', state: 'hidden' } } });
  let err = null;
  try { await take(OBJECT, { dropped: { ref: pointer('secret') } }); } catch (e) { err = e; }
  assert.ok(err && err.state === 'hidden' && !/private/.test(err.message));
  // a pointer the server does not know at all reads as hidden too
  await rejects(rig().take(OBJECT, { dropped: { ref: pointer('nobody') } }), 'Not available to you.', 404, 'hidden');
  assert.equal(seen.links.length, 0);
});

await test('multiple keeps the good files, leaves the bad ones out and links only the good', async () => {
  const { take, seen } = rig({ picked: [pointer('pic'), pointer('gone'), pointer('secret'), pointer('pdf'), pointer('pic')] });
  const got = await take(OBJECT, { multiple: true });
  assert.deepEqual(got.map((g) => g.pointer.id), ['pic', 'pdf']);
  assert.deepEqual(seen.resolves, [['pic', 'gone', 'secret', 'pdf']], 'a pointer given twice is asked once');
  assert.deepEqual(seen.links, [{ object: OBJECT, ids: ['pic', 'pdf'] }]);
  const none = rig({ picked: [pointer('gone'), pointer('secret')] });
  await rejects(none.take(OBJECT, { multiple: true }), 'File removed.', 404, 'removed');
  assert.equal(none.seen.links.length, 0);
});

await test('given an object it links before it answers; with none it links nothing', async () => {
  const { take, seen } = rig();
  await take(OBJECT, { dropped: { ref: pointer('pic') } });
  assert.deepEqual(seen.links, [{ object: OBJECT, ids: ['pic'] }]);
  const bare = rig();
  await bare.take(null, { dropped: { ref: pointer('pic') } });
  await bare.take(undefined, { dropped: { ref: pointer('pic') } });
  assert.equal(bare.seen.links.length, 0);
});

await test('a link the server refuses rejects the take', async () => {
  const take = fileTake({
    pick: async () => [],
    resolve: async (list) => list.map((ref) => ({ ref, ...FILES.pic })),
    link: async () => { throw Object.assign(new Error('that module has not been approved to link to those objects'), { status: 403 }); },
  });
  await assert.rejects(take(OBJECT, { dropped: { ref: pointer('pic') } }), (e) => e.status === 403);
});

await test('a pointer that is not a file is refused before anything is asked', async () => {
  const { take, seen } = rig();
  const bad = [{ ref: { ...pointer('pic'), kind: 'task' } }, { ref: { ...pointer('pic'), scope: 'person' } }, { ref: { ...pointer('pic'), id: '../x' } }, { ref: null }, { summary: { title: 'x' } }, 'x', 7, {}];
  for (const dropped of bad) await rejects(take(OBJECT, { dropped }), 'That is not a file.', 400);
  assert.equal(seen.picks.length + seen.resolves.length + seen.links.length, 0);
});

await test('isFile says a file of a space, from the pointer alone', async () => {
  assert.equal(isFileRef(pointer('a')), true);
  assert.equal(isFileRef({ ref: pointer('a') }), true);
  for (const no of [null, undefined, 'x', {}, { ref: null }, { ref: { ...pointer('a'), kind: 'task' } }, { ...pointer('a'), scope: 'person' }, { ...pointer('a'), scope: 'environment' }, { ...pointer('a'), id: 'a b' }]) {
    assert.equal(isFileRef(no), false, JSON.stringify(no));
  }
});

await test('the SDK makes take on its own pick, resolve and link and puts both calls on host.files', async () => {
  has(/const fileTaker = fileTake\(\{ pick: \(o\) => host\.files\.pick\(o\), resolve: \(pointers\) => resolveFiles\(pointers\), link: \(object, pointers\) => fileLinks\(object, pointers, 'add'\) \}\);/, 'take is made on pick, resolveFiles and fileLinks');
  has(/take: \(object, o\) => fileTaker\(object, o\),/, 'host.files.take');
  has(/isFile: \(ref\) => isFileRef\(ref\),/, 'host.files.isFile');
  assert.ok(!/console\./.test(code.slice(code.indexOf('function fileTake'))), 'take writes to the console');
});

for (const f of fails) console.error(`check-sdk-file-take: ${f}`);
console.log(`check-sdk-file-take: ${passed} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
