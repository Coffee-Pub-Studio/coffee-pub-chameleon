#!/usr/bin/env node
/*
 * check-timesheets-actions.mjs -- Timesheets' actions library (src/timesheets-lib-actions.js, ACTION_HANDLERS), run the two ways it
 * is carried out: through the server's runner (its worker process and vm, then its outcomeOf check) and through the SDK's page
 * adapter (host.actions.fromLibrary) on a stand-in host, both from tools/module-actions-harness.mjs, expecting the same answer.
 * addTime names the person who asked (an agent's entry is the agent's), takes minutes or hours, the day (today where it is carried
 * out when left out), a task it may point at and a phase; updateTime changes only what is given. Exits 1 on failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { onPage, onRunner, library } from '../../../tools/module-actions-harness.mjs';

let n = 0;
const test = async (name, fn) => { try { await fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); } };
const WHO = { name: 'Timesheets', kinds: ['time'] };
async function same(action, input, world, o = {}) {
  const r = { page: await onPage('timesheets', action, input, world, { ...WHO, ...o }), runner: await onRunner('timesheets', action, input, world, { ...WHO, ...o, carrier: 'server' }) };
  assert.ok(!r.runner.fault, `${action}: the runner faulted (${r.runner.fault})`);
  if (r.page.refused !== undefined || r.runner.refused !== undefined) {
    assert.equal(r.runner.refused, r.page.refused, `${action}: the same refusal`);
    return r.page;
  }
  assert.deepEqual(r.runner.writes, r.page.writes, `${action}: the same writes`);
  assert.deepEqual(r.runner.ref, r.page.ref, `${action}: the same pointer`);
  assert.deepEqual(r.runner.data, r.page.data, `${action}: the same note`);
  return r.page;
}
const refuses = async (action, input, w, words) => assert.equal((await same(action, input, w)).refused, words);
const written = (r, id) => (r.writes.find((w) => w.key === `time:${id}`) || {}).value;
const ref = (id) => ({ module: 'timesheets', kind: 'time', id, scope: 'space', space: 's1' });
const TASK = { module: 'todo', kind: 'task', id: 't1', scope: 'space', space: 's1' };
const HIDDEN = { module: 'todo', kind: 'task', id: 't9', scope: 'space', space: 's1' };
const PEOPLE = [{ key: 'u-ana', name: 'Ana' }, { key: 'u-bo', name: 'Bo' }];
const ANA = { day: '2027-01-04', minutes: 90, note: 'Sketches', billable: false, title: 'Sketches', byKey: 'u-ana', by: 'Ana' };
const BO = { day: '2027-01-05', minutes: 30, note: '', billable: true, title: 'Draw the map', ref: TASK, phase: 'build', byKey: 'u-bo', by: 'Bo' };
const world = (rows = { 'time:a1': ANA, 'time:b1': BO }) => ({
  space: { id: 's1', name: 'Studio' },
  phases: [{ id: 'build', label: 'Build' }, { id: 'ship', label: 'Ship it' }],
  people: PEOPLE,
  summaries: [{ ref: TASK, title: 'Draw the map', kind: 'task' }],
  rows,
});

await test('addTime: the same both ways; an agent\'s entry names the agent who asked', async () => {
  const r = await same('addTime', { day: '2027-01-06', hours: 1.5, note: 'Read the brief', billable: true }, world());
  assert.deepEqual(written(r, 'n1'), { day: '2027-01-06', minutes: 90, note: 'Read the brief', billable: true, title: 'Read the brief', byKey: 'agent1', by: 'Claude (agent)' });
  assert.deepEqual(r.ref, ref('n1'));
});
await test('addTime: a person who asks is named; minutes, a task and a phase', async () => {
  const credit = { name: 'Bo', key: 'u-bo' };
  const r = await same('addTime', { day: '2027-01-06', minutes: 45, ref: TASK, phase: 'ship it' }, world(), { credit, asker: 'other' });
  assert.deepEqual(written(r, 'n1'), { day: '2027-01-06', minutes: 45, note: '', billable: false, title: 'Draw the map', ref: TASK, phase: 'ship', byKey: 'u-bo', by: 'Bo' }, 'no note: the task\'s title');
});
await test('addTime: the day is today where it is carried out when left out', async () => {
  const at = Date.UTC(2026, 11, 31, 23, 30);
  const page = await onPage('timesheets', 'addTime', { minutes: 20 }, world(), WHO);
  assert.match(written(page, 'n1').day, /^\d{4}-\d{2}-\d{2}$/);
  const r = await onRunner('timesheets', 'addTime', { minutes: 20 }, world(), { ...WHO, carrier: 'server', now: at, tz: 'Europe/Berlin' });
  assert.equal(written(r, 'n1').day, '2027-01-01');
});
await test('addTime: the refusals, in plain words', async () => {
  const w = world();
  await refuses('addTime', { note: 'x' }, w, 'Say how long: minutes, such as 90, or hours, such as 1.5.');
  await refuses('addTime', { minutes: 30, hours: 1 }, w, 'Give minutes or hours, not both.');
  await refuses('addTime', { minutes: 0 }, w, 'A time entry is at least 1 minute.');
  await refuses('addTime', { hours: -1 }, w, 'A time entry can\'t be less than zero.');
  await refuses('addTime', { hours: 25 }, w, 'A time entry is at most 24 hours on one day.');
  await refuses('addTime', { minutes: 1441 }, w, 'A time entry is at most 24 hours on one day.');
  await refuses('addTime', { minutes: 30, day: '2027-02-30' }, w, 'The day is a date, such as 2026-10-14.');
  await refuses('addTime', { minutes: 30, ref: HIDDEN }, w, 'That task isn\'t one this time entry can point at.');
  await refuses('addTime', { minutes: 30, phase: 'Test' }, w, 'There is no phase called "Test" (the phases are Build, Ship it).');
});

await test('updateTime: only the fields given; whose hours never changes', async () => {
  const r = await same('updateTime', { time: ref('a1'), hours: 2 }, world());
  assert.deepEqual(written(r, 'a1'), { ...ANA, minutes: 120 });
  const b = await same('updateTime', { time: ref('b1'), note: '', phase: '' }, world());
  const { phase, ...rest } = BO;
  assert.deepEqual(written(b, 'b1'), rest, 'note and phase cleared; the task\'s title kept');
  const t = await same('updateTime', { time: ref('a1'), note: '', ref: TASK, billable: true, day: '2027-01-07' }, world());
  assert.deepEqual(written(t, 'a1'), { ...ANA, note: '', title: 'Draw the map', ref: TASK, billable: true, day: '2027-01-07' });
  const kept = await same('updateTime', { time: ref('a1'), minutes: 90 }, world());
  assert.deepEqual([kept.writes, kept.data], [[], { note: 'That is already so; nothing changed.' }]);
});
await test('updateTime: the refusals', async () => {
  const w = world();
  await refuses('updateTime', { time: ref('zz'), minutes: 5 }, w, 'That time entry isn\'t here.');
  await refuses('updateTime', { time: { ...ref('a1'), space: 's2' }, minutes: 5 }, w, 'That time entry isn\'t here.');
  await refuses('updateTime', { time: ref('a1') }, w, 'Say what to change: the day, minutes or hours, the note, billable, the task or the phase. Send "" to clear the note or the phase.');
  await refuses('updateTime', { time: ref('a1'), minutes: 0 }, w, 'A time entry is at least 1 minute.');
  await refuses('updateTime', { time: ref('a1'), billable: 'yes' }, w, 'Say whether it is billable with true or false.');
});

await test('the manifest: inputs, effects, and the library carries every handler', async () => {
  const m = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
  const by = (name) => m.actions.provides.find((a) => a.name === name);
  assert.equal(by('addTime').effect, 'write');
  assert.equal(by('updateTime').effect, 'write');
  assert.equal(by('deleteTime').effect, 'delete', 'never carried out for an agent without a person\'s approval');
  assert.deepEqual(by('updateTime').clears, ['note', 'phase']);
  for (const a of m.actions.provides) {
    assert.match(a.description, /^[^.]+\.$/, `${a.name}: one sentence`);
    for (const [k, v] of Object.entries(a.inputHints || {})) assert.ok(k in a.input && v.length <= 200, `${a.name}.${k}`);
  }
  assert.equal(m.actions.server, 'src/timesheets-lib-actions.js');
  const lib = library('timesheets').js;
  for (const name of m.actions.provides.filter((a) => a.effect !== 'delete').map((a) => a.name)) assert.match(lib, new RegExp(`\\n      ${name}\\(input, ctx\\) \\{`), `${name} is a handler in the library`);
});

if (!process.exitCode) console.log(`check-timesheets-actions: OK (${n} tests)`);
