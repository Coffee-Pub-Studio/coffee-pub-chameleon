#!/usr/bin/env node
/*
 * check-timesheets-clock.mjs -- Timesheets' clock (src/timesheets-lib.js, the clock part): the stored clock read back safely, what a
 * clock that stops has run (whole minutes, held at the one-entry limit), when "Still working?" is due, and an entry that carries
 * the two instants it was clocked between (work from 10pm to 2am is one entry of 4 hours; the minutes are what are summed). Also
 * the manifest's side: the person scope the clock lives in, the hooks the reminder needs and the two fields the guard lets through.
 * Exits 1 on failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const lib = new Function(`${read('../src/timesheets-lib.js')}\nreturn { CLOCK_KEY, CLOCK_STILL_MS, CLOCK_STILL_CHOICES, stillMsOf, cleanClock, clockRun, clockAskAt, clockStillDue, cleanEntry, entryValue, cleanInstant, weekOf, everyoneOf, sumMinutes };`)();
const manifest = JSON.parse(read('../module.json'));

let n = 0;
const test = (name, fn) => { try { fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); } };
const T0 = Date.parse('2026-12-18T22:00:00.000Z');
const MIN = 60000;

test('a stored clock is read back only when it is one', () => {
  assert.equal(lib.CLOCK_KEY, 'clock');
  const c = lib.cleanClock({ spaceId: 'abc', space: 'Kitchen', startedAt: T0, askedAt: T0 + 5 * MIN });
  assert.deepEqual(c, { spaceId: 'abc', space: 'Kitchen', startedAt: T0, askedAt: T0 + 5 * MIN });
  assert.equal(lib.cleanClock(null), null);
  assert.equal(lib.cleanClock([]), null);
  assert.equal(lib.cleanClock({ spaceId: 'abc' }), null, 'no start');
  assert.equal(lib.cleanClock({ startedAt: T0 }), null, 'no place');
  assert.equal(lib.cleanClock({ spaceId: 'abc', startedAt: -5 }), null);
  assert.equal(lib.cleanClock({ spaceId: 'abc', startedAt: '1' }), null, 'a number only');
  assert.equal(lib.cleanClock({ spaceId: 'abc', startedAt: T0 }).askedAt, T0, 'asked at the start until answered');
  assert.equal(lib.cleanClock({ spaceId: 'abc', space: 'A\nB\u0000', startedAt: T0 }).space, 'A B');
});

test('what a stopped clock has run: whole minutes, held at one entry\'s limit', () => {
  const c = lib.cleanClock({ spaceId: 'abc', startedAt: T0 });
  assert.deepEqual(lib.clockRun(c, T0), { minutes: 0, tooLong: false });
  assert.deepEqual(lib.clockRun(c, T0 + 29 * 1000), { minutes: 0, tooLong: false }, 'under half a minute is nothing');
  assert.deepEqual(lib.clockRun(c, T0 + 31 * 1000), { minutes: 1, tooLong: false });
  assert.deepEqual(lib.clockRun(c, T0 + 4 * 60 * MIN), { minutes: 240, tooLong: false }, 'across midnight is just the total');
  assert.deepEqual(lib.clockRun(c, T0 + 1440 * MIN), { minutes: 1440, tooLong: false });
  assert.deepEqual(lib.clockRun(c, T0 + 1500 * MIN), { minutes: 1440, tooLong: true });
  assert.deepEqual(lib.clockRun(c, T0 - 10 * MIN), { minutes: 0, tooLong: false }, 'a clock set back never runs below zero');
});

test('"Still working?" is due a set time after the start, and after each answer', () => {
  const c = lib.cleanClock({ spaceId: 'abc', startedAt: T0 });
  assert.equal(lib.clockAskAt(c), T0 + lib.CLOCK_STILL_MS);
  assert.equal(lib.clockStillDue(c, T0 + lib.CLOCK_STILL_MS - 1), false);
  assert.equal(lib.clockStillDue(c, T0 + lib.CLOCK_STILL_MS), true);
  const answered = { ...c, askedAt: T0 + lib.CLOCK_STILL_MS + 3 * MIN };
  assert.equal(lib.clockStillDue(answered, T0 + lib.CLOCK_STILL_MS + 4 * MIN), false, 'answering holds the next ask off');
  assert.equal(lib.clockStillDue(answered, T0 + 2 * lib.CLOCK_STILL_MS + 3 * MIN), true);
});

test('how long before "Still working?" is the person\'s own choice, from a short list', () => {
  assert.equal(lib.CLOCK_STILL_MS, 2 * 60 * MIN, 'two hours when nothing is chosen');
  assert.equal(lib.stillMsOf({}), 2 * 60 * MIN);
  assert.equal(lib.stillMsOf(null), 2 * 60 * MIN);
  assert.equal(lib.stillMsOf({ stillWorking: '30' }), 30 * MIN, 'the setting is stored as text');
  assert.equal(lib.stillMsOf({ stillWorking: 240 }), 240 * MIN);
  assert.equal(lib.stillMsOf({ stillWorking: '7' }), 2 * 60 * MIN, 'a length not on the list falls back');
  assert.equal(lib.stillMsOf({ stillWorking: '-60' }), 2 * 60 * MIN);
  const c = lib.cleanClock({ spaceId: 'abc', startedAt: T0 });
  assert.equal(lib.clockAskAt(c, 30 * MIN), T0 + 30 * MIN);
  assert.equal(lib.clockStillDue(c, T0 + 29 * MIN, 30 * MIN), false);
  assert.equal(lib.clockStillDue(c, T0 + 30 * MIN, 30 * MIN), true);
  assert.equal(lib.clockStillDue(c, T0 + 30 * MIN), false, 'no length given: the default');
  const sets = manifest.settings.find((x) => x.key === 'stillWorking');
  assert.equal(sets.scope, 'person', 'each person chooses for themselves');
  assert.equal(sets.type, 'choice');
  assert.deepEqual(sets.options.map((o) => Number(o.value)), lib.CLOCK_STILL_CHOICES, 'the manifest and the page offer the same lengths');
  assert.ok(sets.options.some((o) => o.value === sets.default), 'the default is one of the options');
  assert.equal(lib.stillMsOf({ stillWorking: sets.default }), lib.CLOCK_STILL_MS, 'and it is the two hours the page falls back to');
});

test('an entry keeps the two instants it was clocked between, and the minutes are what is summed', () => {
  const stored = { day: '2026-12-18', minutes: 240, note: 'Late push', billable: false, title: 'Late push', start: '2026-12-18T22:00:00Z', end: '2026-12-19T02:00:00.000Z', byKey: 'k1', by: 'Ann' };
  const e = lib.cleanEntry('a', stored);
  assert.equal(e.start, '2026-12-18T22:00:00.000Z');
  assert.equal(e.end, '2026-12-19T02:00:00.000Z');
  assert.equal(e.day, '2026-12-18', 'the day it started');
  assert.deepEqual({ start: lib.entryValue(e).start, end: lib.entryValue(e).end }, { start: e.start, end: e.end });
  const week = lib.weekOf([e], '2026-12-14', 'k1');
  assert.equal(week.minutes, 240);
  assert.equal(week.days.find((d) => d.day === '2026-12-19').minutes, 0, 'nothing is split onto the next day');
  assert.equal(week.days.find((d) => d.day === '2026-12-18').minutes, 240);
});

test('a typed entry has no instants, and a bad pair is dropped, never half kept', () => {
  const typed = lib.cleanEntry('b', { day: '2026-12-18', minutes: 30, byKey: 'k1' });
  assert.equal(typed.start, '');
  assert.equal(typed.end, '');
  assert.equal('start' in lib.entryValue(typed), false, 'no field at all for what is empty');
  const backwards = lib.cleanEntry('c', { day: '2026-12-18', minutes: 30, start: '2026-12-19T02:00:00Z', end: '2026-12-18T22:00:00Z' });
  assert.deepEqual([backwards.start, backwards.end], ['', ''], 'an end before the start is no pair');
  const one = lib.cleanEntry('d', { day: '2026-12-18', minutes: 30, start: '2026-12-18T22:00:00Z' });
  assert.deepEqual([one.start, one.end], ['', '']);
  assert.equal(lib.cleanInstant('2026-12-18'), '');
  assert.equal(lib.cleanInstant('2026-13-40T00:00:00Z'), '');
  assert.equal(lib.cleanInstant(5), '');
});

test('the manifest: the clock lives in the person scope, the reminder needs the hooks, the guard lets the instants through', () => {
  assert.ok(manifest.scope.includes('space') && manifest.scope.includes('person'));
  assert.equal(manifest.access.personWrite, 'edit', 'only someone who may log hours keeps a clock');
  assert.deepEqual(manifest.hooks, { schedule: true, notify: true });
  const fields = manifest.guards.keys.find((k) => k.key === 'time:{id}').fields;
  assert.equal(fields.start.type, 'string');
  assert.equal(fields.end.type, 'string');
  assert.equal(fields.minutes.max, 1440, 'the limit of one entry is unchanged');
});

if (!process.exitCode) console.log(`check-timesheets-clock: OK (${n} tests)`);
