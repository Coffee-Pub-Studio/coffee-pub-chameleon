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
import { both, onRunner, onPage } from '../../../tools/module-actions-harness.mjs';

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
  assert.deepEqual(manifest.actions.provides.map((a) => a.name), ['addBlock', 'addFile', 'updateBlock', 'connect', 'addTable', 'setCells', 'arrange', 'addBoard', 'setTags', 'renameBoard', 'removeBlocks', 'comment']);
  assert.equal(manifest.comments, true);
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

await test('addBoard: the agent is the author of the board it makes', async () => {
  const r = await onRunner('whiteboard', 'addBoard', { name: 'Plan' }, world(), { kinds: ['board'], now: NOW, carrier: 'server' });
  assert.ok(!r.refused && !r.fault, r.refused || r.fault);
  assert.equal(typeof r.writes[0].value.madeBy, 'string');
  assert.ok(r.writes[0].value.madeBy.length > 0, 'madeBy is the agent\'s key');
  assert.equal(typeof r.writes[0].value.madeByName, 'string');
});

await test('setTags: the space\'s own tags on and off a board, in the tags record only; a name it does not have, a missing board, the page without tags', async () => {
  const tags = [{ id: 'aaaaaaaa1', name: 'food' }, { id: 'bbbbbbbb2', name: 'must-see' }, { id: 'cccccccc3', name: 'rain-plan' }];
  const run = (input, rows = {}, o = {}) => onRunner('whiteboard', 'setTags', input, { ...world(rows), tags }, { kinds: ['board'], now: NOW, carrier: 'server', ...o });
  const on = await run({ add: ' Must See, food ' });
  assert.ok(!on.refused && !on.fault, on.refused || on.fault);
  assert.deepEqual(on.writes.map((w) => w.key), ['tags:main'], 'only the tags record (the first board when none is named)');
  assert.deepEqual(on.writes[0].value.tags, ['bbbbbbbb2', 'aaaaaaaa1']);
  assert.equal(on.writes[0].value.type, 'tags'); assert.equal(on.writes[0].value.id, 'main');
  assert.match(on.data.note, /^Its tags are now: must-see, food\.$/);
  const had = { 'tags:main': { id: 'main', type: 'tags', tags: ['aaaaaaaa1', 'bbbbbbbb2'], by: 'ann', at: '2026-12-01T00:00:00.000Z' } };
  const off = await run({ add: 'rain-plan', remove: 'food' }, had);
  assert.deepEqual(off.writes[0].value.tags, ['bbbbbbbb2', 'cccccccc3'], 'the stored list is changed, not replaced');
  const none = await run({ remove: 'food, must-see' }, had);
  assert.deepEqual(none.writes[0].value.tags, []); assert.match(none.data.note, /Took all its tags off/);
  const again = await run({ add: 'food' }, had);
  assert.equal(again.writes.length, 0); assert.match(again.data.note, /nothing changed/);
  assert.equal((await run({ add: 'beach' })).refused, "That tag isn't in this space. Tags here: food, must-see, rain-plan.", 'an agent never makes a tag, and is told which the space has');
  assert.match((await run({})).refused, /at least one tag/);
  assert.equal((await run({ board: 'zz', add: 'food' })).refused, 'that board is not here');
  const gone = { 'board:b2': { id: 'b2', type: 'board-record', name: 'Old', order: 1, by: 'p', at: '2026-12-01T00:00:00.000Z', deleted: true, trashedAt: '2026-12-02T00:00:00.000Z' } };
  assert.equal((await run({ board: 'b2', add: 'food' }, gone)).refused, 'that board is not here', 'a board in the trash');
  const nine = Array.from({ length: 9 }, (_x, i) => ({ id: `tagid${String(i).padStart(4, '0')}`, name: `t${i}` }));
  const r9 = await onRunner('whiteboard', 'setTags', { add: nine.map((t) => t.name).join(',') }, { ...world(), tags: nine }, { kinds: ['board'], now: NOW, carrier: 'server' });
  assert.match(r9.refused, /at most 8 tags/);
  const page = await onPage('whiteboard', 'setTags', { add: 'food' }, world(), { kinds: ['board'], now: NOW, carrier: 'server' });
  assert.equal(page.refused, 'Tags are not available here.', 'the page path gives no tag list');
  assert.match(manifest.actions.provides.find((a) => a.name === 'setTags').description, /^[^.!?]+\.$/);
});

// removeBlocks answers deletes, which only a server-carried request may do (the page's adapter refuses any delete): the runner's answer
// is checked here, through the harness, which passes the action's `ownParts` on to the outcome check as server/index.js does. `as` is the
// asking agent's key.
const onServer = (action, input, rs, as = 'agent1') => onRunner('whiteboard', action, input, world(rs), { kinds: ['board'], now: NOW, carrier: 'server', credit: { name: 'Claude (agent)', key: as } });
const mine = (id, b, extra = {}) => row(id, { by: 'agent1', ...b, ...extra });
await test('removeBlocks: only blocks this agent added and nobody changed; its own connectors go, others stay', async () => {
  const r0 = rows(
    mine('a', { type: 'note', x: 0, y: 0 }), mine('b', { type: 'note', x: 300, y: 0 }),
    mine('c1', { type: 'connector', from: { block: 'a' }, to: { block: 'b' }, style: 'elbow', head: 'end', label: '' }),
    row('c2', { type: 'connector', from: { block: 'a' }, to: { block: 'b' }, style: 'elbow', head: 'end', label: '' }),
  );
  const r = await onServer('removeBlocks', { blocks: 'a' }, r0);
  assert.ok(!r.fault && !r.refused, `removed (${r.fault || r.refused})`);
  assert.deepEqual(r.writes.map((w) => w.key).sort(), ['block:main:a', 'block:main:c1'], 'the block and the connector the agent drew; the one a person drew stays');
  assert.ok(r.writes.every((w) => w.delete === true && Object.keys(w).sort().join() === 'delete,key'), 'each is a delete of one key, nothing else');
  assert.equal(r.data.left, 1);
  assert.match(r.data.note, /left 1 connector someone else drew/);
  assert.deepEqual(r.ref, { module: 'whiteboard', kind: 'board', id: 'main', scope: 'space', space: 's1' });
  // someone else's, or changed since by someone else, or locked: the whole request is refused
  const theirs = await onServer('removeBlocks', { blocks: 'a,b' }, rows(mine('a', { type: 'note', x: 0, y: 0 }), row('b', { type: 'note', x: 0, y: 0 })));
  assert.equal(theirs.refused, 'That block was added or changed by someone else, so taking it off needs a person\'s approval.');
  assert.equal((await onServer('removeBlocks', { blocks: 'a' }, rows(mine('a', { type: 'note', x: 0, y: 0 })), 'agent2')).refused, 'That block was added or changed by someone else, so taking it off needs a person\'s approval.', 'another agent\'s block is not this one\'s');
  assert.equal((await onServer('removeBlocks', { blocks: 'a' }, rows(mine('a', { type: 'note', x: 0, y: 0, locked: true })))).refused, 'that block is locked');
  assert.equal((await onServer('removeBlocks', { blocks: 'zz' }, r0)).refused, 'that block is not on the board');
  assert.equal((await onServer('removeBlocks', { blocks: ' ' }, r0)).refused, 'Name the blocks to remove, their ids separated by commas.');
  assert.equal((await onServer('removeBlocks', { board: 'nope', blocks: 'a' }, r0)).refused, 'that board is not here');
});

await test('removeBlocks: at most what one request may write, connectors counted', async () => {
  const many = Object.fromEntries(Array.from({ length: 11 }, (_, i) => mine(`k${i}`, { type: 'note', x: i * 10, y: 0 })));
  const refusal = 'A request can take 10 blocks off at most, with the connectors that go with them.';
  assert.equal((await onServer('removeBlocks', { blocks: Object.keys(many).map((k) => k.split(':')[2]).join(',') }, many)).refused, refusal);
  const ten = Object.fromEntries(Array.from({ length: 10 }, (_, i) => mine(`k${i}`, { type: 'note', x: i * 10, y: 0 })));
  const ok = await onServer('removeBlocks', { blocks: Array.from({ length: 10 }, (_, i) => `k${i}`).join(',') }, ten);
  assert.equal(ok.writes.length, 10);
  const joined = { ...rows(mine('a', { type: 'note', x: 0, y: 0 }), mine('b', { type: 'note', x: 300, y: 0 })), ...rows(...Array.from({ length: 10 }, (_, i) => mine(`c${i}`, { type: 'connector', from: { block: 'a' }, to: { block: 'b' }, style: 'elbow', head: 'end', label: '' }))) };
  assert.equal((await onServer('removeBlocks', { blocks: 'a' }, joined)).refused, refusal, 'the block and its ten connectors are eleven');
});

// comment answers one thread for the host to keep (core's `comment` effect), never a write of the board: the page's own anchors, a quote
// as the page keeps it, every refusal in plain words. Through the runner (the effect needs the carrier of a server request).
await test('comment: a thread on a block or a spot, as the page\'s own anchor; refusals in plain words; no write of the board', async () => {
  const note = row('a', { type: 'note', x: 100, y: 60, w: 180, h: 180, text: 'Plan the **route**' });
  const frame = row('f', { type: 'frame', x: 0, y: 0, w: 600, h: 400, title: 'Day one' });
  const timer = row('t', { type: 'timer', x: 700, y: 60 });
  const words = row('w', { type: 'text', x: 900, y: 60, text: 'A line of words' });
  const w = world(rows(note, frame, timer, words));
  const run = (input, world2 = w) => onRunner('whiteboard', 'comment', input, world2, { kinds: ['board'], now: NOW, carrier: 'server', comments: true });
  const got = (r) => (r.effects ? r.effects.comment : r.comment);
  const on = await run({ block: 'a', text: ' Is this the best route? ' });
  assert.ok(!on.refused && !on.fault, on.refused || on.fault);
  const c = got(on);
  assert.ok(c, 'the effect is handed on');
  assert.deepEqual(Object.keys(c).sort(), ['anchor', 'object', 'quote', 'text', 'where']);
  assert.equal(c.object, 'board:main'); assert.equal(c.text, 'Is this the best route?'); assert.equal(c.where, 'Board 1');
  assert.deepEqual(c.anchor, { block: 'a' }, 'a block\'s thread, as the page makes it');
  assert.equal(c.quote, 'Plan the route', 'the quote is the block\'s words, without the markup marks');
  assert.equal(on.writes && on.writes.length ? on.writes.length : 0, 0, 'the board is not written');
  assert.deepEqual(on.ref, { module: 'whiteboard', kind: 'board', id: 'main', scope: 'space', space: 's1' });
  // A spot: on the deepest block there (the note in the frame), a share of its box; on a frame alone, the frame; off every block, a free point.
  const onNote = got(await run({ text: 'x', x: 190, y: 150 })).anchor;
  assert.equal(onNote.block, 'a'); assert.deepEqual(onNote.at, { x: 190, y: 150 }); assert.equal(onNote.dx, 0.5); assert.equal(onNote.dy, 0.5);
  const onFrame = got(await run({ text: 'x', x: 500, y: 300 })).anchor;
  assert.equal(onFrame.block, 'f'); assert.equal(onFrame.dx, 0.833); assert.equal(onFrame.dy, 0.75);
  const free = got(await run({ text: 'x', x: 1500, y: 900 }));
  assert.deepEqual(free.anchor, { at: { x: 1500, y: 900 } }); assert.equal(free.quote, 'a spot on the board');
  const named = got(await run({ text: 'x', block: 'a', x: 100, y: 60 })).anchor;
  assert.equal(named.block, 'a'); assert.equal(named.dx, 0); assert.equal(named.dy, 0);
  assert.ok(Buffer.byteLength(JSON.stringify(named)) <= 900, 'it fits the host\'s 1 KB');
  const bad = async (input, words, w2) => assert.equal((await run(input, w2)).refused, words);
  await bad({ block: 'a', text: '' }, 'Say what the comment says.');
  await bad({ block: 'a', text: 'x'.repeat(2001) }, 'A comment is at most 2,000 characters.');
  await bad({ text: 'x' }, 'Say where: a block, or the x and y of a spot on the board.');
  await bad({ text: 'x', x: 10 }, 'A spot needs both x and y.');
  await bad({ text: 'x', block: 'nope' }, 'that block is not on the board');
  await bad({ text: 'x', block: 'a', x: 900, y: 900 }, 'that spot is not on that block');
  await bad({ text: 'x', block: 'w', x: 900, y: 60 }, 'that block has no place of its own to point at; comment on the block itself');
  await bad({ text: 'x', board: 'zzz9' }, 'that board is not here');
  assert.ok(!(await run({ block: 't', text: 'x' })).refused, 'a block with no words is commented on by its name');
  assert.equal(got(await run({ block: 't', text: 'x' })).quote, 'a timer');
  assert.deepEqual(got(await run({ block: 'w', text: 'x' })).anchor, { block: 'w' }, 'a block whose height follows its words takes a thread on the block itself');
  assert.equal(got(await run({ text: 'x', x: 905, y: 65 })).anchor.block, undefined, 'a spot over such a block is a free point (its box is not known here)');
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
