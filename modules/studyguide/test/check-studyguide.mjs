#!/usr/bin/env node
/*
 * check-studyguide.mjs -- Study Guide's rules and its actions (documentation/plans/plan-study-guide.md, step 1), run through
 * the server's runner and the SDK's page adapter (tools/module-actions-harness.mjs): the limits, cut JSON refused, an
 * agent's work a draft with `approveFirst` on and live with it off, a waiting draft still waiting after the switch goes off,
 * no adding to what a person approved; a person's place in a deck (as written, shuffled, continued, started over) and a run of
 * a test; and the server's guards on the manifest (who may approve, a test
 * that was taken keeps its questions, results and runs written only by their learner, a run
 * holding the test's questions); and the size of both, 250 entries: taken, 251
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

// A picture of the Vault, as the server hands its facts to a handler and as the page's host answers them.
const file = (id, space = 's1') => ({ module: 'vault', kind: 'file', id, scope: 'space', space });
const seeing = (rows, ...facts) => {
  const refs = Object.fromEntries(facts.map(({ ref: r, ...fact }) => [[r.module, r.kind, r.id, r.scope, r.space].join('|'), fact]));
  return { ...world(rows), refs, summaries: facts };
};
await test('addPicture: on a new deck or its own draft, linked to the picture; refused when hidden, not a picture or elsewhere', async () => {
  const sign = { ref: file('f1'), title: 'Stop.png', kind: 'file', group: 'image' };
  const made = await both('addPicture', { title: 'Signs', picture: file('f1'), back: 'Stop' }, seeing({}, sign));
  const v = made.writes[0].value;
  assert.deepEqual([v.title, v.draft, v.pairs.length], ['Signs', true, 1]);
  assert.deepEqual({ ...v.pairs[0], id: 0 }, { id: 0, style: 'picture', picture: { module: 'vault', id: 'f1' }, front: '', back: 'Stop' });
  const deck = { id: 'd1', title: 'Signs', pairs: [{ id: 'p1', front: 'a', back: 'b' }], draft: true, byKey: 'agent1', by: 'Claude (agent)', createdAt: 1 };
  const rows = { 'deck:d1': deck };
  const input = { deck: ref('deck', 'd1'), picture: file('f1'), front: 'What is this?', back: 'Stop' };
  assert.equal((await both('addPicture', input, seeing(rows, sign))).writes[0].value.pairs[1].front, 'What is this?');
  const ran = await onRunner('studyguide', 'addPicture', input, seeing(rows, sign), { ...opts, carrier: 'server' });
  assert.deepEqual(JSON.parse(JSON.stringify(ran.effects.links)), [{ op: 'add', from: ref('deck', 'd1'), to: file('f1') }], 'the deck is linked to it');
  assert.match((await both('addPicture', input, seeing(rows, { ref: file('f1'), title: 'Notes', kind: 'file', group: 'document' }))).refused, /not a picture/);
  assert.match((await both('addPicture', input, seeing(rows))).refused, /can see here/);
  assert.match((await both('addPicture', { ...input, picture: file('f1', 's2') }, seeing(rows, sign))).refused, /Vault/);
  assert.match((await both('addPicture', input, seeing({ 'deck:d1': { ...deck, draft: false, approvedBy: 'ann' } }, sign))).refused, /approved/);
  const full = Array.from({ length: 249 }, (_, i) => ({ id: `e${i}`, style: 'picture', picture: { module: 'vault', id: `x${i}` }, front: '', back: 'b' }));
  const source = { module: 'documents', kind: 'document', id: 'n1', scope: 'space', space: 's1' };
  assert.equal((await both('addPicture', input, seeing({ 'deck:d1': { ...deck, pairs: full } }, sign))).writes[0].value.pairs.length, 250, 'the 250th picture');
  assert.match((await both('addPicture', input, seeing({ 'deck:d1': { ...deck, pairs: full, source } }, sign))).refused, /249 different pictures/);
  const smuggled = JSON.stringify([{ style: 'picture', picture: { module: 'vault', id: 'f9' }, back: 'b' }]);
  assert.match((await both('createDeck', { title: 'Signs', content: smuggled }, world())).refused, /addPicture/, 'a picture in the text is never taken unchecked');
});

await test('createDeck and addPairs take flash cards with choices, mixed with plain ones; a number is the answer, not its place', async () => {
  const mixed = JSON.stringify([{ front: 'a', back: 'b' }, { style: 'choice', front: '1+1?', choices: [1, 2, 3], right: 2, back: 'Count.' }]);
  const v = (await both('createDeck', { title: 'Sums', content: mixed }, world())).writes[0].value;
  assert.deepEqual([v.pairs[0].style, v.pairs[1].choices, v.pairs[1].right], [undefined, ['1', '2', '3'], 1]);
  const deck = { ...v, id: 'd1' };
  assert.equal((await both('addPairs', { deck: ref('deck', 'd1'), content: mixed }, world({ 'deck:d1': deck }))).writes[0].value.pairs[3].style, 'choice');
});

await test('tags: named when made, set and cleared by their maker, also once approved, never the words; an unknown name refused', async () => {
  const tags = [{ id: 'tagaaaa1', name: 'road-signs' }, { id: 'tagaaaa2', name: 'week-1' }];
  const run = (action, input, rows = {}, list = tags) => onRunner('studyguide', action, input, { ...world(rows), tags: list }, { ...opts, carrier: 'server' });
  assert.deepEqual((await run('createDeck', { title: 'Cells', content: PAIRS, tags: 'Road signs, week-1' })).writes[0].value.tags, ['tagaaaa1', 'tagaaaa2']);
  assert.equal((await run('createTest', { title: 'Sums', content: QUESTIONS })).writes[0].value.tags, undefined);
  assert.match((await run('createDeck', { title: 'Cells', content: PAIRS, tags: 'maths' })).refused, /Tags here: road-signs, week-1/);
  const deck = { id: 'd1', title: 'Cells', pairs: [{ id: 'p1', front: 'a', back: 'b' }], draft: false, approvedBy: 'ann', byKey: 'agent1', by: 'Claude (agent)', createdAt: 1, tags: ['tagaaaa1'] };
  const set = (input, value = deck) => run('setTags', { deck: ref('deck', 'd1'), ...input }, { 'deck:d1': value });
  assert.deepEqual((await set({ add: 'week-1', remove: 'road-signs' })).writes[0].value, { ...deck, tags: ['tagaaaa2'] }, 'an approved deck: only its tags change');
  assert.ok(!(await set({ add: 'road-signs' })).writes?.length, 'nothing to change, nothing written');
  assert.match((await set({})).refused, /at least one tag/);
  assert.match((await set({ add: 'week-1' }, { ...deck, byKey: 'ann' })).refused, /what you made/);
  assert.match((await set({ add: 'week-1', test: ref('test', 't1') })).refused, /one deck or one test/);
  const nine = Array.from({ length: 9 }, (_, i) => ({ id: `tagbbbb${i}`, name: `t${i}` }));
  assert.match((await run('createDeck', { title: 'Cells', content: PAIRS, tags: nine.map((t) => t.name).join(',') }, {}, nine)).refused, /at most 8/);
});

await test('createDeck with what it was made from: kept and linked when the asker can see it, refused when not', async () => {
  const source = { module: 'documents', kind: 'document', id: 'n1', scope: 'space', space: 's1' };
  const made = await both('createDeck', { title: 'Cells', content: PAIRS, source }, seeing({}, { ref: source, title: 'Notes', kind: 'document' }));
  assert.deepEqual(made.writes?.[0].value.source, source, made.refused);
  assert.match((await both('createDeck', { title: 'Cells', content: PAIRS, source }, seeing({}))).refused, /can see here/);
});

const lib = new Function(`${library('studyguide').js}\nreturn { sgFirst, sgPictures, sgPicturesFit, sgEntries, SG_LIMITS, SG_KINDS, sgShuffle, sgOrder, sgNextAt, sgAnswered, sgShuffled, sgKnown, sgRun, sgRunOf, sgWritten, sgScore, sgMissed, sgRetested };`)();
const seeded = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; // the same "random" each time
const sorted = (list) => [...list].sort();
const wire = (v) => JSON.parse(JSON.stringify(v)); // as stored and read back
const PAIRS5 = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, front: id, back: id }));

await test('a deck as written: from the first, on to the next not known, round again until all are', async () => {
  let mine;
  const at = () => lib.sgNextAt(lib.sgOrder(PAIRS5, mine), mine, mine ? mine.position : 0);
  const seen = [];
  for (const known of [true, false, true, true, true, false, true]) {
    seen.push(PAIRS5[at()].id);
    mine = wire(lib.sgAnswered(PAIRS5, mine, at(), known, 1));
  }
  assert.deepEqual(seen, ['a', 'b', 'c', 'd', 'e', 'b', 'b'], 'the one still being learned comes round again until it is known');
  assert.equal(at(), -1);
  assert.equal(lib.sgKnown(PAIRS5, mine), 5);
  assert.equal(mine.order, undefined, 'no order is kept for a deck nobody shuffled');
});

await test('styles: none is two sides of words, a picture needs one, an unknown one is refused; the same picture counts once', async () => {
  const one = (e) => lib.sgEntries('deck', [e], [], () => 'n')[0];
  assert.deepEqual(one({ front: 'a', back: 'b' }), { id: 'n', front: 'a', back: 'b' }, 'as it was stored before styles');
  assert.throws(() => one({ style: 'picture', back: 'b' }), /no picture/);
  assert.throws(() => one({ style: 'picture', picture: { module: 'vault', id: 'f1' } }), /no back/);
  const asked = { style: 'choice', front: 'Red light?', choices: ['Go', 'Stop', 'Wait'], right: 'stop' };
  assert.deepEqual(one(asked), { id: 'n', style: 'choice', front: 'Red light?', choices: ['Go', 'Stop', 'Wait'], right: 1, back: '' }, 'three choices, the right one by its words, why optional');
  assert.deepEqual(one({ ...asked, picture: { module: 'vault', id: 'f1' } }).picture, { module: 'vault', id: 'f1' });
  assert.throws(() => one({ ...asked, right: 'Slow' }), /Number 1 needs "right"/);
  assert.throws(() => one({ ...asked, right: -1 }), /Mark the right choice for number 1/);
  assert.throws(() => one({ ...asked, choices: ['Stop'] }), /2 to 5/);
  assert.throws(() => one({ ...asked, style: undefined, back: 'b' }), /"style": "choice"/, 'choices are never dropped unsaid');
  assert.throws(() => one({ style: 'poem', front: 'a', back: 'b' }), /style/);
  const pics = Array.from({ length: 250 }, (_, i) => ({ picture: { module: 'vault', id: `f${i}` } }));
  lib.sgPicturesFit([...pics, pics[0]], null);
  assert.throws(() => lib.sgPicturesFit(pics, { id: 'n1' }), /249 different/, 'what it was made from takes one of the 250 links');
});

await test('a thumbnail shows the first front or question in the written order, never an answer, a choice or which one is right', () => {
  const pic = { module: 'vault', id: 'f1' };
  assert.deepEqual(lib.sgFirst('deck', { pairs: [{ id: 'a', style: 'choice', front: 'Red?', choices: ['Stop', 'Go'], right: 0, back: 'Because', picture: pic }, { id: 'b', front: 'x', back: 'y' }] }), { picture: pic, words: 'Red?' });
  assert.deepEqual(lib.sgFirst('test', { questions: [{ id: 'a', ask: 'Go?', choices: ['Yes', 'No'], right: 1, why: 'w' }] }), { picture: null, words: 'Go?' });
  assert.deepEqual(lib.sgFirst('deck', { pairs: [] }), { picture: null, words: '' });
});

await test('Continue lands on the one stopped on; a deck changed since still opens', async () => {
  const mine = wire(lib.sgAnswered(PAIRS5, lib.sgAnswered(PAIRS5, null, 0, true, 1), 1, false, 2));
  assert.equal(mine.position, 2);
  assert.equal(lib.sgNextAt(lib.sgOrder(PAIRS5, mine), mine, mine.position), 2);
  assert.equal(lib.sgNextAt(['a'], { pairs: {} }, 9), 0, 'a place past the end starts at the beginning');
  assert.deepEqual(lib.sgOrder([{ id: 'c' }, { id: 'n' }, { id: 'a' }], { order: ['b', 'a', 'c'] }), ['a', 'c', 'n'], 'what is gone is left out and what is new comes last');
  assert.equal(lib.sgNextAt(['a', 'b'], { pairs: { a: { known: true, at: 1 } } }, undefined), 1, 'marks with no place kept start at the first not known');
});

await test('Shuffle: every one once, never the order it was, kept on Continue, the marks and the deck untouched', async () => {
  const before = wire(PAIRS5);
  const one = wire(lib.sgShuffled(PAIRS5, { pairs: { b: { known: true, at: 1 } }, position: 3 }, seeded(7)));
  assert.deepEqual(sorted(one.order), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual([one.position, one.pairs.b.known], [0, true]);
  for (let seed = 1; seed < 40; seed += 1) assert.notDeepEqual(lib.sgShuffled(PAIRS5.slice(0, 2), one, seeded(seed)).order, lib.sgOrder(PAIRS5.slice(0, 2), one), 'even two trade places');
  const at = lib.sgNextAt(one.order, one, one.position);
  const on = wire(lib.sgAnswered(PAIRS5, one, at, false, 2));
  assert.deepEqual(on.order, one.order, 'an answer keeps the order');
  assert.notDeepEqual(lib.sgShuffled(PAIRS5, on, seeded(9)).order, on.order, 'Shuffle again makes a new one');
  assert.deepEqual(PAIRS5, before, 'the deck is as it was');
});

await test('Start over in a deck: the record goes, so nothing is known, the shuffle is gone and the deck is as written', async () => {
  const mine = wire({ ...lib.sgShuffled(PAIRS5, { pairs: { b: { known: true, at: 1 } } }, seeded(3)), name: 'Kid' });
  assert.notDeepEqual(lib.sgOrder(PAIRS5, mine), ['a', 'b', 'c', 'd', 'e']);
  // What the page reads once the record is gone.
  assert.deepEqual(lib.sgOrder(PAIRS5, undefined), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual([lib.sgKnown(PAIRS5, undefined), lib.sgNextAt(lib.sgOrder(PAIRS5, undefined), undefined, 0)], [0, 0]);
  const first = wire(lib.sgAnswered(PAIRS5, undefined, 0, true, 1));
  assert.equal(first.order, undefined, 'the first answer after it keeps no order');
});

await test('a test run: questions and choices shuffled each time, kept, and scored in the test\'s own order', async () => {
  const questions = Array.from({ length: 6 }, (_, i) => ({ id: `q${i}`, ask: 'a', choices: ['x', 'y', 'z'], right: i % 3 })); // three choices, as the driver's test
  const run = lib.sgRun(questions, seeded(11));
  assert.deepEqual(sorted(run.order), questions.map((q) => q.id));
  for (const q of questions) assert.deepEqual(sorted(run.choices[q.id]), [0, 1, 2]);
  assert.notDeepEqual(lib.sgRun(questions, seeded(12)).order, run.order, 'a new run is another order');
  const firsts = new Set(Array.from({ length: 40 }, (_, i) => lib.sgRun([{ id: 'q', choices: ['x', 'y'] }], seeded((i + 1) * 40009033)).choices.q[0]));
  assert.equal(firsts.size, 2, 'two choices are sometimes as written and sometimes not');
  const part = { ...run, answers: [0, 1], position: 2 };
  assert.deepEqual(lib.sgRunOf(questions, wire(part)), part, 'read back as it was left');
  assert.equal(lib.sgRunOf(questions.slice(1), part), null, 'a run of another set of questions is not taken up');
  assert.equal(lib.sgRunOf(questions, { ...part, position: 4 }), null, 'nor one past its answers');
  assert.equal(lib.sgRunOf(questions, undefined), null);
  const all = { ...run, answers: run.order.map((id, i) => (i === 2 ? (questions.find((q) => q.id === id).right + 1) % 3 : questions.find((q) => q.id === id).right)), position: 5 };
  const written = lib.sgWritten(questions, all);
  assert.equal(lib.sgScore(questions, written), 5);
  assert.equal(questions.findIndex((q, i) => written[i] !== q.right), questions.findIndex((q) => q.id === run.order[2]), 'the wrong one is the third asked');
  assert.equal(lib.sgWritten(questions, part).filter((x) => x === -1).length, 4);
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

await test('retest missed: the last go\'s wrong ones, less those got right since; another go starts a fresh list', () => {
  const questions = ['a', 'b', 'c', 'd'].map((id) => ({ id, ask: id, choices: ['x', 'y'], right: 0 }));
  const ids = (list) => list.map((q) => q.id);
  const last = { n: 'one', answers: [0, 1, 1, -1], score: 1, total: 4 };
  assert.deepEqual(ids(lib.sgMissed(questions, last, undefined)), ['b', 'c', 'd'], 'a score from before there was a retest has a list too');
  const kept = wire(lib.sgRetested(last, undefined, 'c'));
  assert.deepEqual(kept, { attempt: 'one', right: ['c'] });
  assert.deepEqual(ids(lib.sgMissed(questions, last, kept)), ['b', 'd'], 'one got right leaves; the others stay');
  assert.deepEqual(lib.sgRetested(last, kept, 'c').right, ['c'], 'never twice');
  assert.deepEqual(ids(lib.sgMissed(questions, last, ['b', 'd'].reduce((r, id) => lib.sgRetested(last, r, id), kept))), [], 'down to none');
  const again = { n: 'two', answers: [0, 0, 1, 0] };
  assert.deepEqual(ids(lib.sgMissed(questions, again, kept)), ['c'], 'finished again: what was right before does not count');
  assert.deepEqual(lib.sgRetested(again, kept, 'c'), { attempt: 'two', right: ['c'] });
  assert.deepEqual(lib.sgMissed(questions, undefined, kept), [], 'nothing before the first score');
});

await test('the guards: an unfinished run is its person\'s own and holds the test\'s questions until it goes', async () => {
  const m = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
  const guards = cleanGuards(m.guards, m.permissions.map((p) => p.key), Error);
  const who = (key, ...perms) => ({ key, name: key, can: (p) => perms.includes(p), owner: false });
  const kid = who('kid', 'view', 'study', 'create');
  const mum = who('mum', 'view', 'study', 'create', 'approve');
  const t = { id: 't1', title: 'T', questions: [{ id: 'q1', ask: 'a', choices: ['x', 'y'], right: 0 }], draft: false, byKey: 'mum', by: 'mum' };
  const run = { order: ['q1'], choices: { q1: [1, 0] }, answers: [1], position: 0 };
  const put = (key, before, value, asWho, rows) => checkPut(guards, { key, before, value, who: asWho, read: (k) => rows[k] ?? null, keys: () => Object.keys(rows) });
  const rows = { 'test:t1': t };
  assert.equal(put('run:t1:kid', null, run, kid, rows).value.name, 'kid', 'the learner saves theirs, in their own name');
  assert.equal(put('run:t1:kid', null, run, mum, rows).status, 403, 'nobody else writes it');
  assert.equal(put('run:t1:kid', null, run, who('kid', 'view'), rows).status, 403, 'only with Study');
  assert.equal(put('run:t2:kid', null, run, kid, rows).status, 404, 'no run without its test');
  assert.equal(put('run:t1:kid', null, { ...run, position: 'x' }, kid, rows).status, 400);
  const going = { ...rows, 'run:t1:kid': run };
  const back = { attempt: 'n1', right: ['q1'] };
  assert.equal(put('retest:t1:kid', null, back, kid, rows).value.name, 'kid', 'what they got right since is theirs');
  assert.equal(put('retest:t1:kid', null, back, mum, rows).status, 403, 'nobody else writes it');
  assert.equal(put('retest:t1:kid', null, back, who('kid', 'view'), rows).status, 403, 'only with Study');
  assert.equal(put('retest:t2:kid', null, back, kid, rows).status, 404, 'none without its test');
  for (const bad of [{ right: ['q1'] }, { attempt: 'n1' }, { ...back, right: ['q1', 'q1'] }, { ...back, right: Array.from({ length: 251 }, (_, i) => `q${i}`) }]) assert.equal(put('retest:t1:kid', null, bad, kid, rows).status, 400);
  assert.deepEqual(childrenOf(guards, 'test:t1', ['retest:t1:kid']), ['retest:t1:kid'], 'deleting a test takes it too');
  const edited = { ...t, questions: [{ ...t.questions[0], right: 1 }] };
  const refused = put('test:t1', t, edited, mum, going);
  assert.deepEqual([refused.status, refused.error], [403, "That already has answers, so questions can't be changed."]);
  assert.ok(put('test:t1', t, { ...t, title: 'New name' }, mum, going).value, 'its title still changes');
  assert.ok(put('test:t1', t, edited, mum, rows).value, 'and its questions, once the run is gone');
  const marks = { pairs: { a: { known: true, at: 1 } }, order: ['b', 'a'], position: 1, name: 'kid' }; // a deck's record goes the same way
  assert.ok(!checkDelete(guards, { key: 'progress:d1:kid', before: marks, who: kid, read: () => null }), 'their own marks and shuffle go');
  assert.equal(checkDelete(guards, { key: 'progress:d1:kid', before: marks, who: mum, read: () => null }).status, 403, 'nobody else clears them');
  assert.equal(checkDelete(guards, { key: 'run:t1:kid', before: run, who: mum, read: (k) => going[k] ?? null }).status, 403, 'only its person starts over');
  assert.equal(checkDelete(guards, { key: 'run:t1:kid', before: run, who: kid, read: (k) => going[k] ?? null }), null);
  assert.deepEqual(childrenOf(guards, 'test:t1', Object.keys(going)), ['run:t1:kid'], 'deleting a test takes its runs');
});

// Lists at the size a real one has, or as `o` says (the field limits).
const cards = (count, o = {}) => Array.from({ length: count }, (_, i) => ({ front: `Card ${i} `.padEnd(o.front || 60, 'f'), back: `Back ${i} `.padEnd(o.back || 120, 'b') }));
const asks = (count, o = {}) => Array.from({ length: count }, (_, i) => ({ ask: `Question ${i} `.padEnd(o.ask || 90, 'q'), choices: Array.from({ length: o.choices || 3 }, (__, c) => `Choice ${c} `.padEnd(o.choice || 35, 'c')), right: i % 2, why: 'Because '.padEnd(o.why || 60, 'w') }));
const withIds = (list) => list.map((e, i) => ({ id: `e${i}`, ...e }));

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
      'progress:d1:kid1': { pairs: Object.fromEntries(Array.from({ length: 250 }, (_, i) => [`e${i}`, { known: true, at: 1767000000000 }])), order: lib.sgShuffle(Array.from({ length: 250 }, (_, i) => `e${i}`)), position: 249 },
      'run:t1:kid1': { ...lib.sgRun(withIds(asks(250))), answers: Array.from({ length: 250 }, () => 1), position: 249 },
    };
    for (const [key, value] of Object.entries(kept)) assert.ok(put(key, value).item, `${key} is kept`);
    assert.ok(JSON.stringify(kept['test:t1']).length > 60 * 1024, 'a usual test of 250 is past the old 60 KB');
    const fresh = new ModuleData(dir);
    for (const [key, value] of Object.entries(kept)) {
      const back = fresh.get(...where, key).value;
      for (const k of ['pairs', 'questions', 'answers', 'score', 'total', 'order', 'position', 'choices']) assert.deepEqual(back[k], value[k], `${key} ${k} back as it went`);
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
