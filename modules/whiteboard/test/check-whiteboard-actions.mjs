#!/usr/bin/env node
/*
 * check-whiteboard-actions.mjs -- the Whiteboard's actions library (src/whiteboard-lib-actions.js, ACTION_HANDLERS), run the two ways it
 * is carried out (plan-agent-documents-whiteboard.md, step 6): through the server's runner (its worker process and vm, then its
 * outcomeOf check) and through the SDK's page adapter on a stand-in host, both from tools/module-actions-harness.mjs, expecting the
 * same answer. Then: addBlock (a note, a shape of each kind, a frame under the blocks, a timer; placed to the right of what is there;
 * a bad type, colour or board refused), updateBlock (only the fields given; a locked block refused), connect, addTable and
 * setCells, arrange (align, group, ungroup, lock, unlock, front, back; refusals), addBoard and renameBoard (the page's name rules),
 * and that every block an action writes reads back from wbClean unchanged: what an agent writes is what the page would have written.
 * Exits 1 on failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { both, onRunner } from '../../../tools/module-actions-harness.mjs';

const require = createRequire(import.meta.url);
const { libraryOf } = require('../../../server/module-build.js');
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'module.json'), 'utf8'));
let n = 0;
const test = async (name, fn) => { try { await fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); } };
const NOW = 1790000000000;
const SPACE = { id: 's1', name: 'Lesson' };
const world = (rows = {}) => ({ space: SPACE, rows, summaries: [] });
// The block as the page cleans it, from the same library text the runner loads.
const lib = vm.createContext({});
vm.runInContext(`${libraryOf(dir, 'whiteboard', { leaveOut: [] }).js}\n;globalThis.__clean = wbClean;`, lib);
// (Round-tripped through JSON: an object made inside the vm has another realm's prototype, which deepEqual would see.)
const clean = (b) => JSON.parse(JSON.stringify(lib.__clean(JSON.parse(JSON.stringify(b)))));
// Both carriers, the same answer (the author and the time are each carrier's own: the agent's key against the page person's).
const strip = (ws) => ws.map((w) => ({ key: w.key, value: w.value && typeof w.value === 'object' ? { ...w.value, by: typeof w.value.by, at: typeof w.value.at } : w.value }));
async function same(action, input, rows = {}) {
  const r = await both('whiteboard', action, input, world(rows), { name: 'Whiteboard', kinds: ['board'], now: NOW });
  assert.ok(!r.runner.fault, `${action}: the runner faulted (${r.runner.fault})`);
  if (r.page.refused !== undefined || r.runner.refused !== undefined) {
    assert.equal(r.runner.refused, r.page.refused, `${action}: the same refusal`);
    return r.page;
  }
  assert.deepEqual(strip(r.runner.writes), strip(r.page.writes), `${action}: the same writes`);
  assert.deepEqual(r.runner.ref, r.page.ref, `${action}: the same pointer`);
  assert.deepEqual(r.runner.data, r.page.data, `${action}: the same note`);
  for (const w of r.page.writes) if (w.key.startsWith('block:')) assert.deepEqual(clean(w.value), w.value, `${action}: ${w.key} is a block the page reads as it is`);
  return r.page;
}
const refuses = async (action, input, rows, words) => assert.equal((await same(action, input, rows)).refused, words);
const row = (id, b, board = 'main') => [`block:${board}:${id}`, { id, by: 'p1', at: '2026-12-01T00:00:00.000Z', z: 1, ...b }];
const rows = (...pairs) => Object.fromEntries(pairs);
const first = (r) => r.writes[0].value;

await test('the manifest declares the board kind with block parts, the actions and comments on the blocks', () => {
  assert.deepEqual(manifest.refs.produces.map((p) => [p.kind, p.key, p.parts]), [['board', 'board:{id}', ['block']]]);
  assert.equal(manifest.comments, true, 'comments are on; the board\'s block parts make a board with blocks alive');
  assert.equal(manifest.actions.server, 'src/whiteboard-lib-actions.js');
  assert.deepEqual(manifest.actions.provides.map((a) => a.name), ['addBlock', 'updateBlock', 'connect', 'addTable', 'setCells', 'arrange', 'addBoard', 'renameBoard', 'removeBlocks']);
  assert.ok(manifest.actions.provides.every((a) => a.effect === 'write' && a.aiChat === false), 'every action is a write, kept out of the AI chat');
  assert.deepEqual(manifest.actions.provides.filter((a) => a.ownParts).map((a) => a.name), ['removeBlocks'], 'only removeBlocks takes parts off, and only its own');
  assert.ok(!manifest.actions.provides.some((a) => /stroke|highlight|clear|purge|background|present|pointer/i.test(a.name)), 'nothing drawn by hand, no Clear or purge');
});

await test('addBlock: a note goes to the right of what is there, on top, as the agent\'s', async () => {
  const empty = await same('addBlock', { type: 'note', text: 'Hello **there**' });
  assert.equal(first(empty).type, 'note');
  assert.equal(first(empty).text, 'Hello **there**');
  assert.deepEqual([first(empty).x, first(empty).y], [80, 80]);
  assert.equal(empty.writes[0].key, `block:main:${first(empty).id}`);
  assert.deepEqual(empty.ref, { module: 'whiteboard', kind: 'board', id: 'main', scope: 'space', space: 's1' });
  const next = await same('addBlock', { type: 'note' }, rows(row('a', { type: 'note', x: 100, y: 60, w: 180, h: 180 })));
  assert.deepEqual([first(next).x, first(next).y], [320, 60], 'right of the note (100 + 180 + the gap), at its top');
  assert.equal(first(next).z, 2, 'on top');
});

await test('addBlock: a shape of each kind, a frame under the blocks, a timer', async () => {
  for (const shape of ['rect', 'ellipse', 'rounded', 'diamond', 'pill', 'parallelogram']) assert.equal(first(await same('addBlock', { type: 'shape', shape, text: 'x' })).type, shape);
  assert.equal(first(await same('addBlock', { type: 'shape' })).type, 'rect', 'a rectangle when no shape is named');
  const f = await same('addBlock', { type: 'frame', text: '  Plan  ' }, rows(row('a', { type: 'note', x: 0, y: 0, w: 100, h: 100, z: 5 })));
  assert.equal(first(f).type, 'frame');
  assert.equal(first(f).title, 'Plan');
  assert.ok(first(f).z < 5, 'a frame goes under the blocks');
  assert.equal(first(await same('addBlock', { type: 'timer' })).type, 'timer');
});

await test('addBlock: the fields, and what is refused', async () => {
  const r = await same('addBlock', { type: 'note', x: 10, y: 20, w: 240, h: 120, fill: 'blue', size: 'small' });
  assert.deepEqual([first(r).x, first(r).y, first(r).w, first(r).h, first(r).fill, first(r).size], [10, 20, 240, 120, 'blue', 'small']);
  await refuses('addBlock', { type: 'stroke' }, {}, 'type must be one of note, text, shape, frame, timer.');
  await refuses('addBlock', { type: 'note', fill: 'nope' }, {}, 'fill is not a colour the board has.');
  await refuses('addBlock', { type: 'note', shape: 'rect' }, {}, 'shape is only for a block of type shape.');
  await refuses('addBlock', { type: 'shape', shape: 'star' }, {}, 'shape must be one of rect, ellipse, rounded, diamond, pill, parallelogram.');
  await refuses('addBlock', { type: 'note', w: 'wide' }, {}, 'w must be a number from 20 to 4000.');
  await refuses('addBlock', { type: 'note', text: 'x'.repeat(4001) }, {}, 'text can be 4000 characters at most.');
  await refuses('addBlock', { type: 'note', board: 'nope' }, {}, 'that board is not here');
});

await test('addBlock: on another board, and not on a deleted one', async () => {
  const rec = { id: 'b2', type: 'board-record', name: 'Plan', order: 1, by: 'p1', at: '2026-12-01T00:00:00.000Z' };
  const r = await same('addBlock', { type: 'note', board: 'b2' }, rows(['board:b2', rec]));
  assert.equal(r.writes[0].key.startsWith('block:b2:'), true);
  assert.equal(r.ref.id, 'b2');
  await refuses('addBlock', { type: 'note', board: 'b2' }, rows(['board:b2', { ...rec, deleted: true, trashedAt: '2026-12-01T00:00:00.000Z' }]), 'that board is not here');
});

await test('updateBlock: only the fields given; locked and other kinds refused', async () => {
  const r0 = rows(row('a', { type: 'note', x: 5, y: 6, w: 180, h: 180, text: 'old', fill: 'gold' }));
  const r = await same('updateBlock', { block: 'a', text: 'new' }, r0);
  assert.equal(first(r).text, 'new');
  assert.equal(first(r).fill, 'gold', 'the colour is as it was');
  assert.deepEqual([first(r).x, first(r).y], [5, 6]);
  assert.equal(first(await same('updateBlock', { block: 'a', fill: 'green', x: 50 }, r0)).fill, 'green');
  await refuses('updateBlock', { block: 'a' }, r0, 'Say what to change.');
  await refuses('updateBlock', { block: 'zz', text: 'x' }, r0, 'that block is not on the board');
  await refuses('updateBlock', { block: 'a', text: 'x' }, rows(row('a', { type: 'note', x: 0, y: 0, locked: true })), 'that block is locked');
  await refuses('updateBlock', { block: 'a', locked: 'yes' }, r0, 'locked must be true or false.');
  await refuses('updateBlock', { block: 't', text: 'x' }, rows(row('t', { type: 'table', x: 0, y: 0, cols: [100], rows: [null], cells: [], w: 100 })), 'that kind of block is changed another way');
});

await test('connect: a connector between two blocks; the same block twice and a missing one refused', async () => {
  const r0 = rows(row('a', { type: 'note', x: 0, y: 0 }), row('b', { type: 'note', x: 300, y: 0 }));
  const r = await same('connect', { from: 'a', to: 'b', label: 'then', head: 'both' }, r0);
  assert.equal(first(r).type, 'connector');
  assert.deepEqual([first(r).from.block, first(r).to.block, first(r).label, first(r).head], ['a', 'b', 'then', 'both']);
  await refuses('connect', { from: 'a', to: 'a' }, r0, 'a connector joins two different blocks');
  await refuses('connect', { from: 'a', to: 'zz' }, r0, 'that block is not on the board');
});

await test('addTable and setCells: tab-separated rows, within the table\'s limits', async () => {
  const t = await same('addTable', { cells: 'Name\tScore\nAda\t9\nBo\t7' });
  assert.equal(first(t).type, 'table');
  assert.equal(first(t).rows.length, 3);
  assert.equal(first(t).cols.length, 2);
  await refuses('addTable', { cells: '  ' }, {}, 'A table needs some cells: rows on lines, columns separated by tabs.');
  const id = first(t).id;
  const s = await same('setCells', { block: id, cells: 'x\ty\tz' }, Object.fromEntries([[t.writes[0].key, t.writes[0].value]]));
  assert.equal(first(s).cols.length, 3);
  assert.equal(first(s).rows.length, 1);
  await refuses('setCells', { block: 'a', cells: 'x' }, rows(row('a', { type: 'note', x: 0, y: 0 })), 'that block is not a table');
});

await test('arrange: align, group, ungroup, lock, unlock, front, back; and the refusals', async () => {
  const r0 = rows(row('a', { type: 'note', x: 0, y: 0, w: 100, h: 100 }), row('b', { type: 'note', x: 300, y: 80, w: 100, h: 100 }), row('c', { type: 'note', x: 700, y: 30, w: 100, h: 100 }));
  const al = await same('arrange', { blocks: 'a,b', how: 'align-top' }, r0);
  assert.deepEqual(al.writes.map((w) => [w.value.id, w.value.y]), [['b', 0]], 'b goes up to a\'s top; a stays');
  const dist = await same('arrange', { blocks: 'a,b,c', how: 'distribute-horizontal' }, r0);
  assert.equal(dist.writes.length, 1);
  const g = await same('arrange', { blocks: 'a,b', how: 'group' }, r0);
  assert.equal(g.writes.length, 2);
  assert.equal(g.writes[0].value.group, g.writes[1].value.group);
  const grouped = rows(row('a', { type: 'note', x: 0, y: 0, group: 'g1' }), row('b', { type: 'note', x: 300, y: 0, group: 'g1' }));
  assert.equal((await same('arrange', { blocks: 'a', how: 'ungroup' }, grouped)).writes.every((w) => w.value.group === undefined), true);
  assert.equal(first(await same('arrange', { blocks: 'a', how: 'lock' }, r0)).locked, true);
  const locked = rows(row('a', { type: 'note', x: 0, y: 0, locked: true }));
  assert.equal(first(await same('arrange', { blocks: 'a', how: 'unlock' }, locked)).locked, undefined);
  assert.ok(first(await same('arrange', { blocks: 'a', how: 'front' }, r0)).z > 1);
  assert.ok(first(await same('arrange', { blocks: 'a', how: 'back' }, r0)).z < 1);
  await refuses('arrange', { blocks: 'a,b', how: 'spin' }, r0, 'how must be one of align-left, align-center, align-right, align-top, align-middle, align-bottom, distribute-horizontal, distribute-vertical, group, ungroup, lock, unlock, front, back.');
  await refuses('arrange', { blocks: '', how: 'group' }, r0, 'Name the blocks to arrange, their ids separated by commas.');
  await refuses('arrange', { blocks: 'a,zz', how: 'group' }, r0, 'that block is not on the board');
  await refuses('arrange', { blocks: 'a', how: 'align-left' }, r0, 'Nothing to change: locked blocks stay, and aligning needs two blocks, distributing three.');
});

await test('addBoard and renameBoard: the page\'s name rules and the limit', async () => {
  const b = await same('addBoard', { name: '  Plan  ' });
  assert.equal(b.writes[0].key.startsWith('board:'), true);
  assert.equal(b.writes[0].value.name, 'Plan');
  assert.equal(b.writes[0].value.type, 'board-record');
  const have = Object.fromEntries([[b.writes[0].key, b.writes[0].value]]);
  await refuses('addBoard', { name: 'plan' }, have, 'A board with that name is here already.');
  await refuses('addBoard', { name: '   ' }, {}, (await same('addBoard', { name: '   ' })).refused);
  const id = b.writes[0].value.id;
  const r = await same('renameBoard', { board: id, name: 'Plan B' }, have);
  assert.equal(r.writes[0].value.name, 'Plan B');
  assert.equal(r.writes[0].value.id, id);
  await refuses('renameBoard', { board: 'zz', name: 'x' }, have, 'that board is not here');
});

// removeBlocks answers deletes, which only a server-carried request may do (the page's adapter refuses any delete). The harness's runner
// does not pass an action's `ownParts` on to the outcome check as server/index.js does, so the handler is run here, from the library the
// runner loads, and its answer goes through the server's own outcomeOf with ownParts on. `as` is the asking agent's key.
const { outcomeOf } = require('../../../server/module-actions.js');
const handlers = vm.createContext({});
vm.runInContext(`${libraryOf(dir, 'whiteboard', { leaveOut: manifest.actions.pageOnly || [] }).js}\n;globalThis.__H = ACTION_HANDLERS;`, handlers);
let ids = 0;
function onServer(action, input, rs, as = 'agent1') {
  const store = JSON.parse(JSON.stringify(rs));
  const ctx = { byKey: as, now: NOW, space: SPACE, util: { id: () => `n${++ids}` }, read: (k) => (k in store ? JSON.parse(JSON.stringify(store[k])) : null), list: (p) => Object.keys(store).filter((k) => k.startsWith(p)).map((k) => ({ key: k, value: JSON.parse(JSON.stringify(store[k])) })) };
  let result;
  try { result = JSON.parse(JSON.stringify(handlers.__H[action](JSON.parse(JSON.stringify(input)), ctx))); } catch (e) { return { refused: e.message }; }
  const out = outcomeOf({ text: JSON.stringify({ result }) }, { ownParts: true, own: (ref) => ref.module === 'whiteboard' && ref.scope === 'space' && ref.space === SPACE.id && ref.kind === 'board' });
  return out.fault ? { fault: out.fault } : out;
}
const mine = (id, b, extra = {}) => row(id, { by: 'agent1', ...b, ...extra });
await test('removeBlocks: only blocks this agent added and nobody changed; its own connectors go, others stay', async () => {
  const r0 = rows(
    mine('a', { type: 'note', x: 0, y: 0 }), mine('b', { type: 'note', x: 300, y: 0 }),
    mine('c1', { type: 'connector', from: { block: 'a' }, to: { block: 'b' }, style: 'elbow', head: 'end', label: '' }),
    row('c2', { type: 'connector', from: { block: 'a' }, to: { block: 'b' }, style: 'elbow', head: 'end', label: '' }),
  );
  const r = onServer('removeBlocks', { blocks: 'a' }, r0);
  assert.ok(!r.fault && !r.refused, `removed (${r.fault || r.refused})`);
  assert.deepEqual(r.writes.map((w) => w.key).sort(), ['block:main:a', 'block:main:c1'], 'the block and the connector the agent drew; the one a person drew stays');
  assert.ok(r.writes.every((w) => w.delete === true && Object.keys(w).sort().join() === 'delete,key'), 'each is a delete of one key, nothing else');
  assert.equal(r.data.left, 1);
  assert.match(r.data.note, /left 1 connector someone else drew/);
  assert.deepEqual(r.ref, { module: 'whiteboard', kind: 'board', id: 'main', scope: 'space', space: 's1' });
  // someone else's, or changed since by someone else, or locked: the whole request is refused
  const theirs = onServer('removeBlocks', { blocks: 'a,b' }, rows(mine('a', { type: 'note', x: 0, y: 0 }), row('b', { type: 'note', x: 0, y: 0 })));
  assert.equal(theirs.refused, 'That block was added or changed by someone else, so taking it off needs a person\'s approval.');
  assert.equal((onServer('removeBlocks', { blocks: 'a' }, rows(mine('a', { type: 'note', x: 0, y: 0 })), 'agent2')).refused, 'That block was added or changed by someone else, so taking it off needs a person\'s approval.', 'another agent\'s block is not this one\'s');
  assert.equal((onServer('removeBlocks', { blocks: 'a' }, rows(mine('a', { type: 'note', x: 0, y: 0, locked: true })))).refused, 'that block is locked');
  assert.equal((onServer('removeBlocks', { blocks: 'zz' }, r0)).refused, 'that block is not on the board');
  assert.equal((onServer('removeBlocks', { blocks: ' ' }, r0)).refused, 'Name the blocks to remove, their ids separated by commas.');
  assert.equal((onServer('removeBlocks', { board: 'nope', blocks: 'a' }, r0)).refused, 'that board is not here');
});

await test('removeBlocks: at most what one request may write, connectors counted', async () => {
  const many = Object.fromEntries(Array.from({ length: 11 }, (_, i) => mine(`k${i}`, { type: 'note', x: i * 10, y: 0 })));
  const refusal = 'A request can take 10 blocks off at most, with the connectors that go with them.';
  assert.equal((onServer('removeBlocks', { blocks: Object.keys(many).map((k) => k.split(':')[2]).join(',') }, many)).refused, refusal);
  const ten = Object.fromEntries(Array.from({ length: 10 }, (_, i) => mine(`k${i}`, { type: 'note', x: i * 10, y: 0 })));
  const ok = onServer('removeBlocks', { blocks: Array.from({ length: 10 }, (_, i) => `k${i}`).join(',') }, ten);
  assert.equal(ok.writes.length, 10);
  const joined = { ...rows(mine('a', { type: 'note', x: 0, y: 0 }), mine('b', { type: 'note', x: 300, y: 0 })), ...rows(...Array.from({ length: 10 }, (_, i) => mine(`c${i}`, { type: 'connector', from: { block: 'a' }, to: { block: 'b' }, style: 'elbow', head: 'end', label: '' }))) };
  assert.equal((onServer('removeBlocks', { blocks: 'a' }, joined)).refused, refusal, 'the block and its ten connectors are eleven');
});

await test('removeBlocks: the page\'s adapter refuses any delete, so it is for an agent\'s request only', async () => {
  const r = await both('whiteboard', 'removeBlocks', { blocks: 'a' }, world(rows(mine('a', { type: 'note', x: 0, y: 0 }))), { name: 'Whiteboard', kinds: ['board'], now: NOW });
  assert.ok(r.page.refused !== undefined || r.page.fault !== undefined, 'the page does not carry out a delete');
});

await test('through the runner alone: a request writes at most what a request may', async () => {
  const r = await onRunner('whiteboard', 'addBlock', { type: 'note' }, world(), { kinds: ['board'], now: NOW, carrier: 'server' });
  assert.ok(!r.fault && r.writes.length === 1 && r.writes[0].key.startsWith('block:main:'));
});

console.log(process.exitCode ? 'check-whiteboard-actions: FAILED' : `check-whiteboard-actions: OK, ${n} groups`);
