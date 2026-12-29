#!/usr/bin/env node
/*
 * check-studyguide.mjs -- Study Guide's rules and its actions (documentation/plans/plan-study-guide.md, step 1), run through
 * the server's runner and the SDK's page adapter (tools/module-actions-harness.mjs): the limits, cut JSON refused, an
 * agent's work a draft with `approveFirst` on and live with it off, a waiting draft still waiting after the switch goes off,
 * no adding to what a person approved, the study order; and the server's guards on the manifest (who may approve, a test
 * that was taken keeps its questions, results written only by their learner). Exits 1 on failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { onPage, onRunner, library } from '../../../tools/module-actions-harness.mjs';

const require = createRequire(import.meta.url);
const { cleanGuards, checkPut, checkDelete, childrenOf } = require('../../../server/module-guards.js');

let n = 0;
const test = async (name, fn) => { try { await fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); } };

const SPACE = { id: 's1', name: 'Grade 7' };
const world = (rows = {}, settings = { approveFirst: true }) => ({ space: SPACE, rows, settings });
const ref = (kind, id) => ({ module: 'studyguide', kind, id, scope: 'space', space: 's1' });
const opts = { name: 'Study Guide', kinds: ['deck', 'test'] };
async function both(action, input, w) {
  const page = await onPage('studyguide', action, input, w, opts);
  const runner = await onRunner('studyguide', action, input, w, { ...opts, carrier: 'server' });
  assert.ok(!runner.fault, `${action}: the runner faulted (${runner.fault})`);
  assert.equal(runner.refused, page.refused, `${action}: the same refusal`);
  const timeless = (r) => (r.writes || []).map((x) => ({ key: x.key, value: { ...x.value, createdAt: 0 } }));
  if (page.refused === undefined) assert.deepEqual(timeless(runner), timeless(page), `${action}: the same writes`);
  return page;
}
const PAIRS = JSON.stringify([{ front: 'Mitochondria', back: 'Makes energy' }, { front: 'Nucleus', back: 'Holds DNA' }]);
const QUESTIONS = JSON.stringify([{ ask: '2+2?', choices: ['3', '4'], right: '4', why: 'Count.' }]);

await test('createDeck: a draft with approving on, live with it off', async () => {
  const on = await both('createDeck', { title: 'Cells', content: PAIRS }, world());
  const v = on.writes[0].value;
  assert.equal(v.draft, true);
  assert.equal(v.pairs.length, 2);
  assert.equal(v.byKey, 'agent1');
  assert.ok(v.pairs.every((p) => p.id));
  const off = await both('createDeck', { title: 'Cells', content: PAIRS }, world({}, { approveFirst: false }));
  assert.equal(off.writes[0].value.draft, false);
});

await test('createTest: the right choice by its words, stored as its place', async () => {
  const r = await both('createTest', { title: 'Sums', content: QUESTIONS }, world());
  assert.equal(r.writes[0].value.questions[0].right, 1);
  const sums = await both('createTest', { title: 'Sums', content: JSON.stringify([{ ask: '1+1?', choices: [1, 2, 3], right: 2 }]) }, world());
  assert.equal(sums.writes[0].value.questions[0].right, 1, 'a number is the answer, not its place');
});

await test('refusals: cut JSON, too long, too many, a wrong right', async () => {
  const cut = await both('createDeck', { title: 'Cells', content: PAIRS.slice(0, 30) }, world());
  assert.match(cut.refused, /not whole JSON/);
  const long = await both('createDeck', { title: 'Cells', content: JSON.stringify([{ front: 'x'.repeat(201), back: 'y' }]) }, world());
  assert.match(long.refused, /200/);
  const many = await both('createDeck', { title: 'Cells', content: JSON.stringify(Array.from({ length: 81 }, () => ({ front: 'a', back: 'b' }))) }, world());
  assert.match(many.refused, /80 at most/);
  const bad = await both('createTest', { title: 'Sums', content: JSON.stringify([{ ask: 'q', choices: ['a', 'b'], right: 'c' }]) }, world());
  assert.match(bad.refused, /"right"/);
});

await test('addPairs: its own draft; not after a person approved; not another\'s', async () => {
  const deck = { id: 'd1', title: 'Cells', pairs: [{ id: 'p1', front: 'a', back: 'b' }], draft: true, byKey: 'agent1', by: 'Claude (agent)', createdAt: 1 };
  const add = (value, settings) => both('addPairs', { deck: ref('deck', 'd1'), content: PAIRS }, world({ 'deck:d1': value }, settings));
  assert.equal((await add(deck)).writes[0].value.pairs.length, 3);
  assert.match((await add({ ...deck, draft: false, approvedBy: 'ann' })).refused, /approved/);
  assert.match((await add({ ...deck, draft: false })).refused, /approved/);
  assert.equal((await add({ ...deck, draft: false }, { approveFirst: false })).writes[0].value.draft, false);
  // Turning the switch off publishes nothing that waits.
  assert.equal((await add(deck, { approveFirst: false })).writes[0].value.draft, true);
  assert.match((await add({ ...deck, byKey: 'ann' })).refused, /what you made/);
});

await test('the study order: still learning first, then unseen; known left out', async () => {
  const sgQueue = new Function(`${library('studyguide').js}\nreturn sgQueue;`)();
  const pairs = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const progress = { pairs: { a: { known: true, at: 1 }, c: { known: false, at: 5 }, d: { known: false, at: 2 } } };
  assert.deepEqual(sgQueue(pairs, progress), ['d', 'c', 'b']);
  assert.deepEqual(sgQueue(pairs, progress, true), ['d', 'c', 'b', 'a']);
});

await test('the guards: who may approve, a taken test keeps its questions, results are the learner\'s', async () => {
  const m = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
  const guards = cleanGuards(m.guards, m.permissions.map((p) => p.key), Error);
  const who = (key, ...perms) => ({ key, name: key, can: (p) => perms.includes(p), owner: false });
  const kid = who('kid', 'view', 'study', 'create');
  const mum = who('mum', 'view', 'study', 'create', 'approve');
  const q = [{ id: 'q1', ask: 'a', choices: ['x', 'y'], right: 0 }];
  const t = { id: 't1', title: 'T', questions: q, draft: true, byKey: 'agent1', by: 'Claude' };
  const read = (rows) => (k) => rows[k] ?? null;
  const put = (key, before, value, asWho, rows = {}) => checkPut(guards, { key, before, value, who: asWho, read: read(rows), keys: () => Object.keys(rows) });
  assert.equal(put('test:t1', t, { ...t, draft: false }, kid).status, 403, 'a learner cannot approve');
  assert.ok(put('test:t1', t, { ...t, draft: false }, mum).value, 'an approver can');
  const taken = { 'test:t1': t, 'attempt:t1:kid:a': { answers: [0] } };
  assert.equal(put('test:t1', t, { ...t, questions: [] }, mum, taken).status, 400);
  assert.equal(put('test:t1', t, { ...t, questions: [{ ...q[0], right: 1 }] }, mum, taken).status, 403, 'questions stay once taken');
  assert.equal(put('attempt:t1:kid:b', null, { answers: [0], score: 1, total: 1, at: 1 }, mum, taken).status, 403, 'only the learner writes their attempt');
  assert.equal(put('progress:d1:kid', null, { pairs: {} }, kid).status, 404, 'no progress without its deck');
  assert.deepEqual(childrenOf(guards, 'test:t1', Object.keys(taken)), ['attempt:t1:kid:a'], 'deleting a test takes its results');
  assert.equal(checkDelete(guards, { key: 'test:t1', before: t, who: kid, read: read(taken) }).status, 403);
});

console.log(`check-studyguide: ${n} passed`);
