#!/usr/bin/env node
/*
 * check-studyguide.mjs -- Study Guide's rules and its actions (documentation/plans/plan-study-guide.md, step 1), run through
 * the server's runner and the SDK's page adapter (tools/module-actions-harness.mjs): the limits, cut JSON refused, an
 * agent's work a draft with `approveFirst` on and live with it off, a waiting draft still waiting after the switch goes off,
 * no adding to what a person approved, the study order; and the server's guards on the manifest (who may approve, a test
 * that was taken keeps its questions, results written only by their learner); and the size of both, 250 entries: taken, 251
 * refused, added to up to the cap, and stored and read back whole (server/module-data.js). Exits 1 on failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { onPage, onRunner, library } from '../../../tools/module-actions-harness.mjs';

const require = createRequire(import.meta.url);
const { cleanGuards, checkPut, checkDelete, childrenOf } = require('../../../server/module-guards.js');
const { ModuleData } = require('../../../server/module-data.js');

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
  const many = await both('createDeck', { title: 'Cells', content: JSON.stringify(Array.from({ length: 251 }, () => ({ front: 'a', back: 'b' }))) }, world());
  assert.match(many.refused, /250 at most/);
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

// Lists at the size a real one has, or as `o` says (the field limits).
const cards = (count, o = {}) => Array.from({ length: count }, (_, i) => ({ front: `Card ${i} `.padEnd(o.front || 60, 'f'), back: `Back ${i} `.padEnd(o.back || 120, 'b') }));
const asks = (count, o = {}) => Array.from({ length: count }, (_, i) => ({ ask: `Question ${i} `.padEnd(o.ask || 90, 'q'), choices: Array.from({ length: o.choices || 3 }, (__, c) => `Choice ${c} `.padEnd(o.choice || 35, 'c')), right: i % 2, why: 'Because '.padEnd(o.why || 60, 'w') }));
const withIds = (list) => list.map((e, i) => ({ id: `e${i}`, ...e }));
const lib = new Function(`${library('studyguide').js}\nreturn { sgEntries, SG_LIMITS, SG_KINDS };`)();

await test('250 at most: a whole list from the form and from an agent, one more refused', async () => {
  let ids = 0;
  const id = () => `e${ids += 1}`;
  assert.equal(lib.sgEntries('deck', cards(250), [], id).length, 250);
  assert.throws(() => lib.sgEntries('deck', cards(251), [], id), /^Error: A deck holds 250 at most\.$/);
  assert.equal(lib.sgEntries('test', asks(250), [], id).length, 250);
  assert.throws(() => lib.sgEntries('test', asks(251), [], id), /^Error: A practice test holds 250 questions at most\.$/);
  const short = JSON.stringify(Array.from({ length: 250 }, (_, i) => ({ front: `${i}`, back: 'b' })));
  assert.equal((await both('createDeck', { title: 'Cells', content: short }, world())).writes[0].value.pairs.length, 250);
});

await test('addPairs and addQuestions go up to 250 and stop there', async () => {
  const base = { title: 'T', draft: true, byKey: 'agent1', by: 'Claude (agent)', createdAt: 1 };
  const add = (count) => both('addPairs', { deck: ref('deck', 'd1'), content: PAIRS }, world({ 'deck:d1': { ...base, id: 'd1', pairs: withIds(cards(count)) } }));
  const full = await add(248);
  assert.equal(full.writes[0].value.pairs.length, 250);
  const over = await add(249);
  assert.equal(over.refused, 'A deck holds 250 at most.');
  assert.ok(!(over.writes || []).length, 'nothing is saved');
  const ask = (count) => both('addQuestions', { test: ref('test', 't1'), content: QUESTIONS }, world({ 'test:t1': { ...base, id: 't1', questions: withIds(asks(count)) } }));
  assert.equal((await ask(249)).writes[0].value.questions.length, 250);
  assert.equal((await ask(250)).refused, 'A practice test holds 250 questions at most.');
});

await test('the server keeps 250 and refuses 251: the guards, then the store, read back from disk', async () => {
  const m = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
  const guards = cleanGuards(m.guards, m.permissions.map((p) => p.key), Error);
  const kid = { key: 'kid1', name: 'Kid', can: (p) => ['view', 'study', 'create'].includes(p), owner: false };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-studyguide-'));
  try {
    const data = new ModuleData(dir);
    const where = ['studyguide', 'space:abcd1234'];
    const put = (key, value) => {
      const r = checkPut(guards, { key, before: null, value, who: kid, read: (k) => data.get(...where, k)?.value ?? null, keys: () => data.list(...where).map((x) => x.key) });
      if (r.error) return r;
      return { item: data.put(...where, key, r.value, { by: kid.key }) };
    };
    const deck = (id, pairs) => ({ id, title: 'Deck', pairs: withIds(pairs), draft: false, createdAt: 1, by: 'Kid', byKey: 'kid1' });
    const quiz = (id, questions) => ({ id, title: 'Test', questions: withIds(questions), draft: false, createdAt: 1, by: 'Kid', byKey: 'kid1' });
    const most = { ask: lib.SG_LIMITS.ask, choices: lib.SG_LIMITS.maxChoices, choice: lib.SG_LIMITS.choice, why: lib.SG_LIMITS.why };
    const kept = {
      'deck:d1': deck('d1', cards(250)), 'test:t1': quiz('t1', asks(250)),
      'deck:d2': deck('d2', cards(250, { front: lib.SG_LIMITS.front, back: lib.SG_LIMITS.back })), 'test:t2': quiz('t2', asks(250, most)),
      'attempt:t1:kid1:a': { answers: Array.from({ length: 250 }, () => 1), score: 250, total: 250, at: 1 },
      'progress:d1:kid1': { pairs: Object.fromEntries(Array.from({ length: 250 }, (_, i) => [`e${i}`, { known: true, at: 1767000000000 }])) },
    };
    for (const [key, value] of Object.entries(kept)) assert.ok(put(key, value).item, `${key} is kept`);
    assert.ok(JSON.stringify(kept['test:t1']).length > 60 * 1024, 'a usual test of 250 is past the old 60 KB');
    const fresh = new ModuleData(dir);
    for (const [key, value] of Object.entries(kept)) {
      const back = fresh.get(...where, key).value;
      for (const k of ['pairs', 'questions', 'answers', 'score', 'total']) assert.deepEqual(back[k], value[k], `${key} ${k} back as it went`);
    }
    assert.match(put('deck:d3', deck('d3', cards(251))).error, /at most 250 entries/);
    assert.match(put('test:t3', quiz('t3', asks(251))).error, /at most 250 entries/);
    assert.equal(put('attempt:t1:kid1:b', { answers: Array.from({ length: 251 }, () => 1), score: 1, total: 1, at: 1 }).status, 400);
    assert.equal(put('attempt:t1:kid1:b', { answers: [1], score: 251, total: 251, at: 1 }).status, 400);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

console.log(`check-studyguide: ${n} passed`);
