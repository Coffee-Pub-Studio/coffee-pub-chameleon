#!/usr/bin/env node
/*
 * check-goals-finished.mjs -- when a goal or a step was finished (documentation/plans/plan-home-vision.md, "Finished this week
 * (decision 11)" and question 9, decided 2026-12-18: Goals stores `doneAt`, a time in milliseconds, as To-do does).
 *
 *   - The rules (src/goals-lib.js): doneAtOf stamps the time an entry turns done, keeps it while it stays done and drops it when
 *     it is opened; goalPatch gives a goal its time when its last step turns done and `doneAt: null` when one is opened again;
 *     readEntry, valueOf and stored carry `doneAt` only while done; a note never has one; an entry done before this has none.
 *   - The actions (src/goals-lib-actions.js), both ways (the page adapter and the server's runner, tools/module-actions-harness.mjs):
 *     setGoalDone on a step and on a goal with no steps writes the time, false takes it away, the last step done writes the
 *     goal's, an edit of a done entry keeps its time, an edit of one done before this gives it none.
 *   - The manifest: the plan kind's `today` names `finished: "doneAt"`, and the server's own cleanManifest (cleanToday) keeps it.
 * Exits 1 on failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { onPage, onRunner } from '../../../tools/module-actions-harness.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MOD = path.resolve(HERE, '..');
const ROOT = path.resolve(MOD, '..', '..');
const require = createRequire(import.meta.url);
const L = vm.runInNewContext(`${fs.readFileSync(path.join(MOD, 'src', 'goals-lib.js'), 'utf8')}\nGoalsLib`, {});
const plain = (x) => JSON.parse(JSON.stringify(x));

let n = 0;
const test = async (name, fn) => { try { await fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); } };

await test('doneAtOf: stamped when it turns done, kept while done, gone when opened', () => {
  assert.equal(L.doneAtOf(null, true, 5000), 5000, 'a new entry made done');
  assert.equal(L.doneAtOf(null, false, 5000), undefined);
  assert.equal(L.doneAtOf({ done: false }, true, 5000), 5000, 'turns done: now');
  assert.equal(L.doneAtOf({ done: true, doneAt: 1000 }, true, 5000), 1000, 'stays done: its own time');
  assert.equal(L.doneAtOf({ done: true, doneAt: 1000 }, false, 5000), undefined, 'opened again: none');
  assert.equal(L.doneAtOf({ done: true }, true, 5000), undefined, 'done before doneAt was kept: still none (no migration)');
  const t = L.doneAtOf(null, true);
  assert.ok(Number.isFinite(t) && Math.abs(t - Date.now()) < 5000, 'no now given: the clock');
});

await test('readEntry, valueOf and stored carry doneAt only while done; a note never', () => {
  assert.equal(L.readEntry('s', { kind: 'step', title: 's', parent: 'g', done: true, doneAt: 1000 }).doneAt, 1000);
  assert.equal('doneAt' in L.readEntry('s', { kind: 'step', title: 's', parent: 'g', done: false, doneAt: 1000 }), false, 'not done: dropped');
  assert.equal('doneAt' in L.readEntry('g', { kind: 'goal', title: 'g', done: true, doneAt: 'yesterday' }), false, 'not a time: dropped');
  assert.equal('doneAt' in L.readEntry('g', { kind: 'goal', title: 'g', done: true }), false, 'done before: none');
  assert.equal('doneAt' in L.readEntry('n', { kind: 'note', title: 'n', done: true, doneAt: 1000 }), false, 'a note is never done');
  assert.equal(L.valueOf('goal', { title: 'g', done: true, doneAt: 1000 }).doneAt, 1000);
  assert.equal('doneAt' in L.valueOf('goal', { title: 'g', done: false, doneAt: 1000 }), false);
  assert.equal('doneAt' in L.valueOf('note', { title: 'n', doneAt: 1000 }), false);
  const g = L.readEntry('g', { kind: 'goal', title: 'g', done: true, progress: 100, doneAt: 1000 });
  assert.equal(L.stored(g).doneAt, 1000);
  assert.equal('doneAt' in L.stored(L.readEntry('g', { kind: 'goal', title: 'g', done: true })), false);
});

await test('goalPatch: the last step done gives the goal its time; a step opened again takes it away', () => {
  const steps = (a, b) => [L.readEntry('a', { kind: 'step', title: 'a', parent: 'g', done: a }), L.readEntry('b', { kind: 'step', title: 'b', parent: 'g', done: b })];
  const open = L.readEntry('g', { kind: 'goal', title: 'g', done: false, progress: 50 });
  assert.deepEqual(plain(L.goalPatch(open, steps(true, true), 'steps', 5000)), { done: true, progress: 100, doneAt: 5000 });
  assert.deepEqual(plain(L.goalPatch(open, steps(true, false), 'steps', 5000)), null, 'not the last: nothing changes');
  const finished = L.readEntry('g', { kind: 'goal', title: 'g', done: true, progress: 100, doneAt: 1000 });
  assert.deepEqual(plain(L.goalPatch(finished, steps(true, false), 'steps', 5000)), { done: false, progress: 50, doneAt: null });
  const half = L.readEntry('g', { kind: 'goal', title: 'g', done: false, progress: 0 });
  assert.deepEqual(plain(L.goalPatch(half, steps(true, false), 'steps', 5000)), { done: false, progress: 50 }, 'progress alone: no doneAt');
});

// --- the actions, both ways ---------------------------------------------------------------------------------------------------
const ref = (id) => ({ module: 'goals', kind: 'plan', id, scope: 'space', space: 's1' });
const G1 = { kind: 'goal', title: 'Run a marathon', parent: null, order: 'V', done: false, progress: 50, createdAt: 1, by: 'u-ana' };
const G2 = { kind: 'goal', title: 'Learn Portuguese', parent: null, order: 'W', done: false, progress: 0, createdAt: 2, by: 'u-bo' };
const G3 = { kind: 'goal', title: 'Old and done', parent: null, order: 'X', done: true, progress: 100, createdAt: 3, by: 'u-bo' };
const ST1 = { kind: 'step', title: 'Buy shoes', parent: 'g1', order: 'V', done: false, createdAt: 3, by: 'u-ana' };
const ST2 = { kind: 'step', title: 'Run 5k', parent: 'g1', order: 'W', done: true, doneAt: 1000, createdAt: 4, by: 'u-ana' };
const ROWS = { 'plan:g1': G1, 'plan:g2': G2, 'plan:g3': G3, 'plan:st1': ST1, 'plan:st2': ST2 };
const world = (rows = ROWS) => ({ space: { id: 's1', name: 'Team' }, phases: [], people: [{ key: 'u-ana', name: 'Ana' }], rows });
const written = (r, id) => (r.writes.find((w) => w.key === `plan:${id}`) || {}).value;
// Each way, and its writes: the page takes Date.now(), the runner the server's ctx.now; both must land between `from` and now.
async function both(action, input, check) {
  for (const [way, run] of [['page', () => onPage('goals', action, input, world(), { name: 'Goals', kinds: ['plan'] })], ['runner', () => onRunner('goals', action, input, world(), { name: 'Goals', kinds: ['plan'], carrier: 'server' })]]) {
    const from = Date.now();
    const r = await run();
    assert.ok(!r.fault && r.refused === undefined, `${action} (${way}): ${r.fault || r.refused}`);
    const inWindow = (t) => Number.isFinite(t) && t >= from && t <= Date.now();
    check(r, inWindow, way);
  }
}

await test('setGoalDone: a step ticked gets its time; its goal turns done with it (goalPatch)', () => both('setGoalDone', { entry: ref('st1'), done: true }, (r, inWindow, way) => {
  assert.ok(inWindow(written(r, 'st1').doneAt), `${way}: the step's time`);
  assert.equal(written(r, 'g1').done, true);
  assert.ok(inWindow(written(r, 'g1').doneAt), `${way}: the goal turned done by its last step: its time`);
}));
await test('setGoalDone false: a step opened takes its time away, and its goal\'s stays absent', () => both('setGoalDone', { entry: ref('st2'), done: false }, (r) => {
  assert.equal('doneAt' in written(r, 'st2'), false);
  assert.equal(written(r, 'st2').done, false);
}));
await test('setGoalDone on a goal with no steps: its own tick gives its time', () => both('setGoalDone', { entry: ref('g2'), done: true }, (r, inWindow) => {
  assert.ok(inWindow(written(r, 'g2').doneAt));
}));
await test('setGoalDone false on a goal: the time is taken away, not set to null', () => both('setGoalDone', { entry: ref('g3'), done: false }, (r) => {
  assert.equal('doneAt' in written(r, 'g3'), false);
}));
await test('a goal that was done reopens when a step is added under it: its time is taken away', async () => {
  const rows = { ...ROWS, 'plan:g1': { ...G1, done: true, progress: 100, doneAt: 1000 }, 'plan:st1': { ...ST1, done: true, doneAt: 900 } };
  for (const run of [onPage, onRunner]) {
    const r = await run('goals', 'addStep', { title: 'Taper', goal: ref('g1') }, world(rows), { name: 'Goals', kinds: ['plan'], carrier: 'server' });
    assert.equal(written(r, 'g1').done, false);
    assert.equal('doneAt' in written(r, 'g1'), false);
  }
});
await test('an edit keeps a done entry\'s time', () => both('updateGoal', { entry: ref('st2'), title: 'Run 5k fast' }, (r) => {
  assert.equal(written(r, 'st2').doneAt, 1000, 'kept');
}));
await test('an edit of a goal done before doneAt was kept gives it no time', () => both('updateGoal', { entry: ref('g3'), title: 'Old, still done' }, (r) => {
  assert.equal('doneAt' in written(r, 'g3'), false, 'no migration: not counted as finished this week');
}));

await test('manifest: the plan kind names finished: doneAt, and the server keeps it', () => {
  const { cleanManifest } = require(path.join(ROOT, 'server', 'modules.js'));
  const raw = JSON.parse(fs.readFileSync(path.join(MOD, 'module.json'), 'utf8'));
  const plan = cleanManifest(raw, new Set(['module.json', 'page.html', 'canvas.html'])).refs.produces.find((p) => p.kind === 'plan');
  assert.deepEqual(plain(plan.today), { due: true, finished: 'doneAt' });
  assert.equal('people' in plan.today, false, 'no owners rule: an overdue step reaches everyone who can edit Goals (#1781)');
  assert.equal(plan.summary.done, 'done', 'finished needs summary.done');
  const without = JSON.parse(JSON.stringify(raw));
  delete without.refs.produces[0].summary.done;
  assert.throws(() => cleanManifest(without, new Set(['module.json', 'page.html', 'canvas.html'])), /today\.(due|finished) needs a summary\.done/);
});

if (!process.exitCode) console.log(`check-goals-finished: ${n} passed`);
