#!/usr/bin/env node
/*
 * check-phases.mjs -- the phase timeline (documentation/plans/plan-one-bar.md, step 1): the pure rule in
 * public/phases.js run in node (contiguity refusals, a skipped undated phase, coverMain shifting later boundaries by
 * the same days and never moving an earlier one, chipWords before, during and after the main phase, no phases at
 * all, the status strip's phaseTrack words (plan-left-nav-layout.md, decision 7) under the dates, goals and progress, and countdown), then the routes on a throwaway server (PORT=0, DATA_DIR under the system tmpdir, stopped by its pid): a space
 * carries `phases`, PATCH /api/spaces/:id { phases } for the admin and a moderator (a moderator's `tabs` too; a
 * `defaultLayout` is no field of theirs any more, plan-settings-cleanup.md decision 12), refused for a member, each refusal
 * with its sentence, POST /api/spaces/:id/phases/cover for a member who can write in a module on in the space, and
 * the stored key.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

// Days are counted in UTC here and on the server it starts, so the created day is the same on both sides.
process.env.TZ = 'UTC';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const P = require('../public/phases.js');

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`check-phases: ${name}: ${err.stack || err.message}`); }
};

// The travel template's phases, as server/templates.js gives them.
const TRAVEL = [
  { id: 'planning', label: 'Planning' }, { id: 'booking', label: 'Booking' }, { id: 'buffer', label: 'Buffer' },
  { id: 'pre-trip', label: 'Pre-trip' }, { id: 'trip', label: 'Trip', main: true }, { id: 'post-trip', label: 'Post-trip' },
];
const CREATED = '2026-09-01T12:00:00.000Z';
const band = (b) => [b.id, b.start, b.end, b.dated, b.current];

// --- the pure rule ------------------------------------------------------------------------------------------------

await test('days: real days only, arithmetic, a moment read as its UTC day', () => {
  assert.deepEqual(['2026-02-29', '2026-13-01', '2026-2-1', 20260201, '', null].map(P.isDay), [false, false, false, false, false, false]);
  assert.deepEqual(['2024-02-29', '2026-10-13'].map(P.isDay), [true, true]);
  assert.equal(P.addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(P.daysBetween('2026-10-01', '2026-10-13'), 12);
  assert.equal(P.daysBetween('2026-10-13', '2026-10-01'), -12);
  assert.equal(P.dayOf('2026-09-01'), '2026-09-01');
  assert.equal(P.dayOf(CREATED), P.dayOf(new Date(CREATED)), 'a moment, as a day');
  assert.equal(P.dayOf('nope'), null);
  assert.equal(P.dayOf('2026-10-14T03:00:00.000Z'), '2026-10-14', 'the UTC day');
  assert.equal(P.dayOf(new Date('2026-10-14T23:30:00.000Z')), '2026-10-14', 'a Date, the UTC day');
});

// The created day is the same for the server and every viewer, whatever the process timezone: the pure rule run in
// node under several zones (TZ is read when the process starts, so each zone is its own process) for spaces created
// near midnight UTC gives the same answers, and the first phase starts on the UTC day.
await test('the created day does not depend on the timezone', () => {
  const script = `
    const P = require(${JSON.stringify(path.join(ROOT, 'public', 'phases.js'))});
    const T = ${JSON.stringify(TRAVEL)};
    const out = {};
    for (const created of ['2026-10-14T03:00:00.000Z', '2026-10-14T07:54:00.000Z', '2026-10-14T23:30:00.000Z']) {
      out[created] = {
        day: P.dayOf(created),
        dayOfDate: P.dayOf(new Date(created)),
        first: P.timelineOf(T, {}, { created })[0].start,
        sameDay: P.problemOf(T, { booking: { start: '2026-10-14' } }, { created }),
        nextDay: P.problemOf(T, { booking: { start: '2026-10-15' } }, { created }),
        add: P.addDatesFor(T, {}, 'booking', { created, today: '2026-10-14' }),
      };
    }
    process.stdout.write(JSON.stringify(out));`;
  const zones = ['UTC', 'America/Los_Angeles', 'Etc/GMT+12', 'Etc/GMT-14', 'Asia/Kolkata'];
  const runs = zones.map((TZ) => [TZ, JSON.parse(execFileSync(process.execPath, ['-e', script], { env: { PATH: process.env.PATH, TZ }, encoding: 'utf8' }))]);
  for (const [TZ, got] of runs) assert.deepEqual(got, runs[0][1], `${TZ} answers as UTC does`);
  for (const at of Object.values(runs[0][1])) {
    assert.deepEqual([at.day, at.dayOfDate, at.first], ['2026-10-14', '2026-10-14', '2026-10-14']);
    assert.equal(at.sameDay, 'Booking must start after Planning starts, 2026-10-14.');
    assert.equal(at.nextDay, null);
  }
});

await test('timelineOf: the first phase starts on the created day, a boundary is the first day of the next phase, the last dated band is open-ended unless it is main', () => {
  const bands = P.timelineOf(TRAVEL, { booking: { start: '2026-09-10' }, trip: { start: '2026-10-01', end: '2026-10-07' } }, { today: '2026-09-12', created: CREATED });
  assert.deepEqual(bands.map(band), [
    ['planning', P.dayOf(CREATED), '2026-09-09', true, false],
    ['booking', '2026-09-10', '2026-09-30', true, true],
    ['buffer', null, null, false, false],
    ['pre-trip', null, null, false, false],
    ['trip', '2026-10-01', '2026-10-07', true, false],
    ['post-trip', null, null, false, false],
  ]);
  assert.deepEqual(bands.map((b) => [b.label, b.main]), [['Planning', false], ['Booking', false], ['Buffer', false], ['Pre-trip', false], ['Trip', true], ['Post-trip', false]]);
  // Booking's band runs to the day before Trip starts: the undated Buffer and Pre-trip have zero width and are skipped.
  // A dated last phase that is not main is open-ended; a main last phase without an end is open-ended too.
  const open = P.timelineOf(TRAVEL, { trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-08' } }, { today: '2026-10-20', created: CREATED });
  assert.deepEqual(open.map(band).filter((b) => b[3]), [['planning', P.dayOf(CREATED), '2026-09-30', true, false], ['trip', '2026-10-01', '2026-10-07', true, false], ['post-trip', '2026-10-08', null, true, true]]);
  const mainLast = P.timelineOf([{ id: 'plan', label: 'Plan' }, { id: 'go', label: 'Go', main: true }], { go: { start: '2026-10-01' } }, { today: '2026-12-01', created: CREATED });
  assert.deepEqual(mainLast.map(band), [['plan', P.dayOf(CREATED), '2026-09-30', true, false], ['go', '2026-10-01', null, true, true]]);
  // Nothing dated: the first phase from the created day, open-ended; without a created day nothing is dated.
  assert.deepEqual(P.timelineOf(TRAVEL, {}, { today: '2026-10-01', created: CREATED }).map(band)[0], ['planning', P.dayOf(CREATED), null, true, true]);
  assert.deepEqual(P.timelineOf(TRAVEL, {}, { today: '2026-10-01' }).map((b) => b.dated), [false, false, false, false, false, false]);
  assert.deepEqual(P.timelineOf([], {}, { today: '2026-10-01', created: CREATED }), [], 'no phases, no bands');
  assert.deepEqual(P.timelineOf(TRAVEL, { trip: { start: '2026-10-01' } }, { created: CREATED }).map((b) => b.current), [false, false, false, false, false, false], 'no today, nothing current');
});

await test('problemOf: the refusals, each one sentence', () => {
  const problem = (dates, extra) => P.problemOf(TRAVEL, dates, { created: CREATED, ...extra });
  assert.equal(problem({}), null);
  assert.equal(problem({ booking: { start: '2026-09-10' }, trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-08' } }), null);
  assert.equal(problem({ nope: { start: '2026-09-10' } }), 'There is no phase called "nope".');
  assert.equal(problem(JSON.parse('{"__proto__":{"start":"2026-09-10"}}')), 'There is no phase called "__proto__".', 'an own key named like a built-in');
  assert.equal(problem(JSON.parse('{"constructor":{"start":"2026-09-10"}}')), 'There is no phase called "constructor".');
  assert.equal(problem({ booking: { start: '2026-09-10', end: '2026-09-20' } }), 'Only Trip, the main phase, and the last phase have an end.');
  assert.equal(P.problemOf([{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], { a: { end: '2026-09-20' } }, { created: CREATED }), 'Only the last phase has an end.');
  assert.equal(P.problemOf([{ id: 'a', label: 'A' }], { a: { end: '2026-09-20' } }, { created: CREATED }), null, 'the only phase is the last one: it may have an end');
  // The last phase may have an end of its own, after its start, and nothing may follow it.
  assert.equal(problem({ trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-08', end: '2026-10-25' } }), null, 'Post-trip given an end');
  assert.equal(problem({ trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-08', end: '2026-10-07' } }), 'Post-trip can\'t end before it starts, 2026-10-08.');
  assert.equal(problem({ booking: { start: '10/09/2026' } }), 'Booking\'s start must be a day written as YYYY-MM-DD.');
  assert.equal(problem({ trip: { start: '2026-10-01', end: '2026-02-30' } }), 'Trip\'s end must be a day written as YYYY-MM-DD.');
  assert.equal(problem({ booking: { begins: '2026-09-10' } }), 'Booking\'s dates are start and end.');
  assert.equal(problem({ booking: 'soon' }), 'Booking\'s dates are start and end.');
  assert.equal(problem('soon'), 'Phases must be a set of dates by phase id.');
  assert.equal(problem({ trip: { end: '2026-10-07' } }), 'Set when Trip starts before its end.');
  assert.equal(problem({ trip: { start: '2026-10-07', end: '2026-10-01' } }), 'Trip can\'t end before it starts, 2026-10-07.');
  assert.equal(problem({ trip: { start: '2026-10-01', end: '2026-10-01' } }), null, 'a one-day main phase');
  // Not after the previous boundary: the same day, or earlier.
  assert.equal(problem({ booking: { start: '2026-09-10' }, buffer: { start: '2026-09-10' } }), 'Buffer must start after Booking starts, 2026-09-10.');
  assert.equal(problem({ booking: { start: '2026-09-10' }, trip: { start: '2026-09-05' } }), 'Trip must start after Booking starts, 2026-09-10.');
  assert.equal(problem({ planning: { start: '2026-09-20' }, booking: { start: '2026-09-10' } }), 'Booking must start after Planning starts, 2026-09-20.');
  assert.equal(problem({ trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-07' } }), 'Post-trip must start after Trip ends, 2026-10-07.');
  // The first phase's start may be before the created day (there is no boundary before it).
  assert.equal(problem({ planning: { start: '2026-08-01' } }), null);
  // Read from the moved phase's side: not before the next.
  assert.equal(problem({ booking: { start: '2026-09-10' }, trip: { start: '2026-09-05' } }, { moved: 'booking' }), 'Booking must start before Trip starts, 2026-09-05.');
  assert.equal(problem({ trip: { start: '2026-10-01', end: '2026-10-09' }, 'post-trip': { start: '2026-10-08' } }, { moved: 'trip' }), 'Trip must end before Post-trip starts, 2026-10-08.');
  assert.equal(P.problemOf([], { trip: { start: '2026-10-01' } }, { created: CREATED }), 'There is no phase called "trip".', 'a space whose template has no phases');
});

await test('a space holding dates for a phase the template dropped can still add, move, skip and clear dates (stale ids are kept, never read)', () => {
  // `wrap` was a phase of an older template; the record still holds its dates. The edits answer with it carried on as stored.
  const held = { booking: { start: '2026-09-10' }, trip: { start: '2026-10-01', end: '2026-10-07' }, wrap: { start: '2026-10-08' } };
  const keep = { wrap: { start: '2026-10-08' } };
  const opts = { created: CREATED, today: '2026-10-13' };
  assert.equal(P.problemOf(TRAVEL, held, { created: CREATED }), 'There is no phase called "wrap".', 'the rule alone still refuses an id it is not told is held');
  assert.equal(P.problemOf(TRAVEL, held, { created: CREATED, held: ['wrap'] }), null, 'told the record holds it, the rule leaves it out');
  assert.equal(P.problemOf(TRAVEL, { ...held, nope: { start: '2026-10-09' } }, { created: CREATED, held: ['wrap'] }), 'There is no phase called "nope".', 'an id not held is refused still');
  assert.equal(P.problemOf(TRAVEL, { ...held, booking: { start: '2026-09-10', end: '2026-09-20' } }, { created: CREATED, held: ['wrap'] }), 'Only Trip, the main phase, and the last phase have an end.', 'the other refusals still apply');
  let r = P.addDatesFor(TRAVEL, held, 'buffer', opts);
  assert.deepEqual(r, { ok: true, dates: { ...held, buffer: { start: '2026-09-24' } } }, 'Add dates');
  assert.deepEqual(P.timelineOf(TRAVEL, r.dates, { created: CREATED }).map((b) => b.dated), [true, true, true, false, true, false], 'the stale id draws no band');
  r = P.setPhaseDate(TRAVEL, held, 'booking', 'start', '2026-09-12', opts);
  assert.deepEqual([r.ok, r.dates.booking, r.dates.wrap], [true, { start: '2026-09-12' }, keep.wrap], 'move a start');
  r = P.setPhaseDate(TRAVEL, held, 'trip', 'end', '2026-10-20', opts);
  assert.deepEqual([r.ok, r.dates.trip, r.dates.wrap], [true, { start: '2026-10-01', end: '2026-10-20' }, keep.wrap], 'move the main end');
  r = P.setPhaseDate(TRAVEL, held, 'post-trip', 'start', '2026-10-09', opts);
  assert.deepEqual([r.ok, r.dates['post-trip'], r.dates.wrap], [true, { start: '2026-10-09' }, keep.wrap], 'the last phase');
  r = P.setPhaseDate(TRAVEL, { ...held, 'post-trip': { start: '2026-10-08' } }, 'post-trip', 'end', '2026-10-25', opts);
  assert.deepEqual([r.ok, r.dates['post-trip'], r.dates.wrap], [true, { start: '2026-10-08', end: '2026-10-25' }, keep.wrap], 'an end on the last phase');
  r = P.setPhaseDate(TRAVEL, { ...held, 'post-trip': { start: '2026-10-08', end: '2026-10-25' } }, 'post-trip', 'end', null, opts);
  assert.deepEqual([r.ok, r.dates['post-trip'], r.dates.wrap], [true, { start: '2026-10-08' }, keep.wrap], 'an end cleared');
  r = P.skipPhase(TRAVEL, held, 'booking', opts);
  assert.deepEqual([r.ok, r.dates.booking, r.dates.wrap], [true, { skipped: true }, keep.wrap], 'skip: the dates go, the skip is kept in their place');
  // A refusal of the edit itself is still the edit's sentence, not the stale id's.
  assert.deepEqual(P.setPhaseDate(TRAVEL, held, 'booking', 'start', '2026-10-01', opts), { ok: false, problem: 'Booking can\'t start after it ends, 2026-09-30.' });
  // A new request that names an id the template lacks is refused, whether or not another stale id is held.
  assert.deepEqual(P.addDatesFor(TRAVEL, held, 'nope', opts), { ok: false, problem: 'There is no phase called "nope".' });
  assert.deepEqual(P.setPhaseDate(TRAVEL, held, 'wrap', 'start', '2026-10-09', opts), { ok: false, problem: 'There is no phase called "wrap".' }, 'a held stale id is not editable');
  assert.deepEqual(P.moveBoundary(TRAVEL, held, { id: 'wrap' }, '2026-10-09', { created: CREATED }), { ok: false, problem: 'There is no phase called "wrap".' }, 'nor through moveBoundary');
  assert.deepEqual(P.moveBoundary(TRAVEL, held, { id: 'nope' }, '2026-10-09', { created: CREATED }), { ok: false, problem: 'There is no phase called "nope".' });
});

await test('moveBoundary: a start or the main end, refused with the sentence and nothing changed, cleared with null', () => {
  const dates = { booking: { start: '2026-09-10' }, trip: { start: '2026-10-01', end: '2026-10-07' } };
  const ok = P.moveBoundary(TRAVEL, dates, { id: 'booking' }, '2026-09-12', { created: CREATED });
  assert.deepEqual(ok, { ok: true, dates: { booking: { start: '2026-09-12' }, trip: { start: '2026-10-01', end: '2026-10-07' } } });
  assert.deepEqual(P.moveBoundary(TRAVEL, dates, 'booking', '2026-10-01', { created: CREATED }), { ok: false, problem: 'Booking must start before Trip starts, 2026-10-01.' });
  assert.deepEqual(P.moveBoundary(TRAVEL, dates, { id: 'booking' }, P.dayOf(CREATED), { created: CREATED }), { ok: false, problem: `Booking must start after Planning starts, ${P.dayOf(CREATED)}.` });
  assert.deepEqual(P.moveBoundary(TRAVEL, dates, { id: 'trip', edge: 'end' }, '2026-10-20', { created: CREATED }).dates.trip, { start: '2026-10-01', end: '2026-10-20' });
  assert.deepEqual(P.moveBoundary(TRAVEL, dates, { id: 'booking', edge: 'end' }, '2026-09-20', { created: CREATED }), { ok: false, problem: 'Only Trip, the main phase, and the last phase have an end.' });
  assert.deepEqual(P.moveBoundary(TRAVEL, dates, { id: 'booking' }, null, { created: CREATED }).dates, { trip: { start: '2026-10-01', end: '2026-10-07' } }, 'cleared');
  assert.deepEqual(P.moveBoundary(TRAVEL, dates, { id: 'trip', edge: 'end' }, null, { created: CREATED }).dates.trip, { start: '2026-10-01' });
  assert.deepEqual(dates, { booking: { start: '2026-09-10' }, trip: { start: '2026-10-01', end: '2026-10-07' } }, 'the given dates are not touched');
});

await test('moveBoundary keeps the timeline contiguous: the main end and the next dated start are one boundary', () => {
  const dates = { trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-08' } };
  // The main end moved: the next dated phase starts the day after, later or earlier.
  assert.deepEqual(P.moveBoundary(TRAVEL, dates, { id: 'trip', edge: 'end' }, '2026-10-12', { created: CREATED }).dates, { trip: { start: '2026-10-01', end: '2026-10-12' }, 'post-trip': { start: '2026-10-13' } });
  assert.deepEqual(P.moveBoundary(TRAVEL, dates, { id: 'trip', edge: 'end' }, '2026-10-03', { created: CREATED }).dates, { trip: { start: '2026-10-01', end: '2026-10-03' }, 'post-trip': { start: '2026-10-04' } });
  // The next dated start moved: the main phase ends the day before.
  assert.deepEqual(P.moveBoundary(TRAVEL, dates, { id: 'post-trip' }, '2026-10-20', { created: CREATED }).dates, { trip: { start: '2026-10-01', end: '2026-10-19' }, 'post-trip': { start: '2026-10-20' } });
  // Moved onto the main phase's first day: the end would come before the start, refused.
  assert.deepEqual(P.moveBoundary(TRAVEL, dates, { id: 'post-trip' }, '2026-10-01', { created: CREATED }), { ok: false, problem: 'Trip can\'t end before it starts, 2026-10-01.' });
  // A later phase dated for the first time: the main end follows it too (the moved side wins).
  assert.deepEqual(P.moveBoundary(TRAVEL, { trip: { start: '2026-10-01', end: '2026-10-07' } }, { id: 'post-trip' }, '2026-10-20', { created: CREATED }).dates, { trip: { start: '2026-10-01', end: '2026-10-19' }, 'post-trip': { start: '2026-10-20' } });
  // An earlier boundary moved: the shared boundary stays as it is.
  assert.deepEqual(P.moveBoundary(TRAVEL, dates, { id: 'booking' }, '2026-09-10', { created: CREATED }).dates, { booking: { start: '2026-09-10' }, ...dates });
  // The phase after the main one cleared: the next dated phase after it takes the shared boundary.
  const three = { trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-08' } };
  const twoMain = [{ id: 'go', label: 'Go', main: true }, { id: 'rest', label: 'Rest' }, { id: 'after', label: 'After' }];
  const cleared = P.moveBoundary(twoMain, { go: { end: '2026-10-07' }, rest: { start: '2026-10-08' }, after: { start: '2026-10-20' } }, { id: 'rest' }, null, { created: CREATED });
  assert.deepEqual(cleared, { ok: true, dates: { go: { end: '2026-10-07' }, after: { start: '2026-10-08' } } });
  // Without a main end the next start is the only boundary and moves on its own.
  const noEnd = { trip: { start: '2026-10-01' }, 'post-trip': { start: '2026-10-08' } };
  assert.deepEqual(P.moveBoundary(TRAVEL, noEnd, { id: 'post-trip' }, '2026-10-20', { created: CREATED }).dates, { trip: { start: '2026-10-01' }, 'post-trip': { start: '2026-10-20' } });
  for (const d of [three, noEnd]) assert.equal(P.problemOf(TRAVEL, d, { created: CREATED }), null);
});

// The sheet's rows (public/phase-sheet.js): setPhaseDate, addDatesFor and skipPhase, each pure, each keeping the
// timeline contiguous and refusing with one sentence.
const c0 = P.dayOf(CREATED); // 2026-09-01, the first phase's own start when it has none
const setDate = (dates, id, edge, day) => P.setPhaseDate(TRAVEL, dates, id, edge, day, { created: CREATED });
const contiguous = (dates) => {
  assert.equal(P.problemOf(TRAVEL, dates, { created: CREATED }), null, 'the server takes it');
  const bands = P.timelineOf(TRAVEL, dates, { created: CREATED }).filter((b) => b.dated);
  for (let i = 1; i < bands.length; i += 1) assert.equal(bands[i].start, P.addDays(bands[i - 1].end, 1), `${bands[i].label} starts the day after ${bands[i - 1].label} ends`);
};

await test('setPhaseDate: an end moved moves the next dated start to the day after; the main end the same way', () => {
  const dates = { booking: { start: '2026-09-10' }, trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-08' } };
  // Planning's end (Sep 9) moved to Sep 14: Booking starts Sep 15.
  let r = setDate(dates, 'planning', 'end', '2026-09-14');
  assert.deepEqual(r, { ok: true, dates: { ...dates, booking: { start: '2026-09-15' } } });
  contiguous(r.dates);
  // Booking's end (Sep 30) moved earlier to Sep 20: Trip starts Sep 21, its end stays.
  r = setDate(dates, 'booking', 'end', '2026-09-20');
  assert.deepEqual(r.dates, { ...dates, trip: { start: '2026-09-21', end: '2026-10-07' } });
  contiguous(r.dates);
  // Trip's end (main) moved to Oct 12: Post-trip starts Oct 13.
  r = setDate(dates, 'trip', 'end', '2026-10-12');
  assert.deepEqual(r.dates, { ...dates, trip: { start: '2026-10-01', end: '2026-10-12' }, 'post-trip': { start: '2026-10-13' } });
  contiguous(r.dates);
  // Skipped phases between stay skipped: Booking's end moved with Buffer and Pre-trip undated moves Trip, not them.
  assert.deepEqual(Object.keys(setDate(dates, 'booking', 'end', '2026-09-25').dates).sort(), ['booking', 'post-trip', 'trip']);
  assert.deepEqual(dates, { booking: { start: '2026-09-10' }, trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-08' } }, 'the given dates are not touched');
});

await test('setPhaseDate: a start moved moves the previous dated end to the day before; the first start is its own', () => {
  const dates = { booking: { start: '2026-09-10' }, trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-08' } };
  // Booking starts Sep 12: Planning ends Sep 11 (derived; nothing else stored).
  let r = setDate(dates, 'booking', 'start', '2026-09-12');
  assert.deepEqual(r.dates, { ...dates, booking: { start: '2026-09-12' } });
  assert.equal(P.timelineOf(TRAVEL, r.dates, { created: CREATED })[0].end, '2026-09-11');
  // Post-trip starts Oct 10: Trip (main, the previous dated phase) ends Oct 9.
  r = setDate(dates, 'post-trip', 'start', '2026-10-10');
  assert.deepEqual(r.dates, { ...dates, trip: { start: '2026-10-01', end: '2026-10-09' }, 'post-trip': { start: '2026-10-10' } });
  contiguous(r.dates);
  // The first phase's start is its own: set to Aug 20, before the created day; nothing else moves.
  r = setDate(dates, 'planning', 'start', '2026-08-20');
  assert.deepEqual(r.dates, { planning: { start: '2026-08-20' }, ...dates });
  contiguous(r.dates);
  assert.equal(P.timelineOf(TRAVEL, {}, { created: CREATED })[0].start, c0, 'with none of its own it starts on the created day');
});

await test('setPhaseDate: the refusals, each one sentence and nothing changed', () => {
  const dates = { booking: { start: '2026-09-10' }, trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-08' } };
  const refused = (id, edge, day, problem) => assert.deepEqual(setDate(dates, id, edge, day), { ok: false, problem }, `${id} ${edge} ${day}`);
  refused('booking', 'end', '2026-09-09', 'Booking can\'t end before it starts, 2026-09-10.');
  refused('trip', 'end', '2026-09-30', 'Trip can\'t end before it starts, 2026-10-01.');
  refused('booking', 'start', '2026-10-01', 'Booking can\'t start after it ends, 2026-09-30.');
  refused('trip', 'start', '2026-10-08', 'Trip can\'t start after it ends, 2026-10-07.');
  refused('booking', 'start', '2026-09-01', 'Booking must start after Planning starts, 2026-09-01.');
  refused('booking', 'start', '2026-08-20', 'Booking must start after Planning starts, 2026-09-01.');
  // An end that would push the next phase past its own end.
  refused('booking', 'end', '2026-10-07', 'Trip can\'t start after it ends, 2026-10-07.');
  refused('planning', 'end', '2026-09-30', 'Booking can\'t start after it ends, 2026-09-30.');
  refused('post-trip', 'end', '2026-10-07', 'Post-trip can\'t end before it starts, 2026-10-08.');
  refused('booking', 'end', null, 'Booking ends the day before the next phase starts.');
  refused('buffer', 'end', '2026-09-20', 'Set when Buffer starts first.');
  refused('booking', 'end', 'soon', 'Booking\'s end must be a day written as YYYY-MM-DD.');
  refused('nope', 'start', '2026-09-20', 'There is no phase called "nope".');
  assert.equal(setDate(dates, 'trip', 'end', '2026-10-01').ok, true, 'a one-day main phase');
  assert.equal(setDate(dates, 'booking', 'end', '2026-09-10').ok, true, 'a one-day phase');
});

await test('setPhaseDate: the last phase takes an end of its own, and gives it up again; the timeline stays contiguous', () => {
  const dates = { booking: { start: '2026-09-10' }, trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-08' } };
  const ended = setDate(dates, 'post-trip', 'end', '2026-10-25');
  assert.deepEqual(ended, { ok: true, dates: { ...dates, 'post-trip': { start: '2026-10-08', end: '2026-10-25' } } });
  contiguous(ended.dates);
  const bands = P.timelineOf(TRAVEL, ended.dates, { created: CREATED, today: '2026-10-12' });
  assert.deepEqual(bands.map(band).filter((b) => b[3]).pop(), ['post-trip', '2026-10-08', '2026-10-25', true, true], 'Post-trip now runs to its end');
  assert.equal(P.setPhaseDate(TRAVEL, ended.dates, 'post-trip', 'end', '2026-10-08', { created: CREATED }).ok, true, 'a one-day last phase');
  // The main end moved later moves Post-trip's start, its own end kept; moved past it, refused.
  assert.deepEqual(setDate(ended.dates, 'trip', 'end', '2026-10-09').dates['post-trip'], { start: '2026-10-10', end: '2026-10-25' });
  assert.deepEqual(setDate(ended.dates, 'trip', 'end', '2026-10-25'), { ok: false, problem: 'Post-trip can\'t start after it ends, 2026-10-25.' });
  // The start of the last phase may not pass its end.
  assert.deepEqual(setDate(ended.dates, 'post-trip', 'start', '2026-10-26'), { ok: false, problem: 'Post-trip can\'t start after it ends, 2026-10-25.' });
  // Cleared: back to open-ended, nothing else touched; clearing an open one changes nothing.
  const cleared = P.setPhaseDate(TRAVEL, ended.dates, 'post-trip', 'end', '', { created: CREATED });
  assert.deepEqual(cleared, { ok: true, dates });
  assert.deepEqual(P.setPhaseDate(TRAVEL, ended.dates, 'post-trip', 'end', null, { created: CREATED }), cleared);
  assert.deepEqual(P.setPhaseDate(TRAVEL, dates, 'post-trip', 'end', '', { created: CREATED }), { ok: true, dates });
  // The main phase's end clears too (open-ended again), Post-trip's start staying.
  assert.deepEqual(P.setPhaseDate(TRAVEL, dates, 'trip', 'end', '', { created: CREATED }).dates, { booking: { start: '2026-09-10' }, trip: { start: '2026-10-01' }, 'post-trip': { start: '2026-10-08' } });
  // A last phase that is main keeps working, and a last phase with no start of its own can't take an end first.
  const mainLast = [{ id: 'plan', label: 'Plan' }, { id: 'go', label: 'Go', main: true }];
  assert.deepEqual(P.setPhaseDate(mainLast, { go: { start: '2026-10-01' } }, 'go', 'end', '2026-10-05', { created: CREATED }).dates, { go: { start: '2026-10-01', end: '2026-10-05' } });
  assert.deepEqual(setDate({ trip: { start: '2026-10-01', end: '2026-10-07' } }, 'post-trip', 'end', '2026-10-25'), { ok: false, problem: 'Set when Post-trip starts first.' });
  // The server's rule (problemOf) takes the same dates.
  assert.equal(P.problemOf(TRAVEL, ended.dates, { created: CREATED }), null);
  // Skipping the ended last phase drops its end with its start.
  const { 'post-trip': _gone, ...without } = dates;
  assert.deepEqual(P.skipPhase(TRAVEL, ended.dates, 'post-trip', { created: CREATED }), { ok: true, dates: { ...without, 'post-trip': { skipped: true } } });
});

await test('the phases\' colours: a phase\'s own, else the default of its place, on every band', () => {
  assert.deepEqual(P.COLORS, ['#1e5fd0', '#2e9e3e', '#008080', '#7b3fb5', '#f28c28', '#f48fb1', '#ffe135', '#d62828']);
  assert.deepEqual([0, 7, 8, -1].map((i) => P.colorOf({}, i)), ['#1e5fd0', '#d62828', '#1e5fd0', '#d62828'], 'eight, round again');
  assert.equal(P.colorOf({ color: '#AbCdEf' }, 3), '#abcdef', 'its own colour, lowercased');
  assert.equal(P.colorOf({ color: 'red' }, 1), '#2e9e3e', 'anything else is the default of its place');
  assert.equal(P.colorOf({ color: '#abc' }, 2), '#008080');
  const bands = P.timelineOf(TRAVEL, { trip: { start: '2026-10-01' } }, { created: CREATED });
  assert.deepEqual(bands.map((b) => b.color), ['#1e5fd0', '#2e9e3e', '#008080', '#7b3fb5', '#f28c28', '#f48fb1'], 'dated or not, a phase keeps its colour');
  assert.ok(bands.every((b) => !('tint' in b)), 'no tint name on a band');
  const own = TRAVEL.map((p, i) => (i === 1 ? { ...p, color: '#123456' } : p));
  assert.equal(P.timelineOf(own, {}, { created: CREATED })[1].color, '#123456', 'a phase\'s own colour is its band\'s');
  assert.equal(P.cleanPhases(own)[1].color, '#123456');
});

await test('setPhaseDate: an end on the last dated phase starts the next phase in order; all six Travel phases dated in one pass', () => {
  // From nothing: Planning starts on the created day; its end starts Booking the day after, and so on down the list.
  let dates = {};
  dates = setDate(dates, 'planning', 'end', '2026-09-10').dates;
  assert.deepEqual(dates, { booking: { start: '2026-09-11' } });
  dates = setDate(dates, 'booking', 'end', '2026-09-20').dates;
  dates = setDate(dates, 'buffer', 'end', '2026-09-25').dates;
  dates = setDate(dates, 'pre-trip', 'end', '2026-09-30').dates;
  assert.deepEqual(dates, { booking: { start: '2026-09-11' }, buffer: { start: '2026-09-21' }, 'pre-trip': { start: '2026-09-26' }, trip: { start: '2026-10-01' } });
  dates = setDate(dates, 'trip', 'end', '2026-10-07').dates;
  assert.deepEqual(dates.trip, { start: '2026-10-01', end: '2026-10-07' });
  assert.deepEqual(dates['post-trip'], { start: '2026-10-08' }, 'the main end set starts Post-trip too');
  contiguous(dates);
  const bands = P.timelineOf(TRAVEL, dates, { created: CREATED, today: '2026-10-03' });
  assert.deepEqual(bands.map(band), [
    ['planning', c0, '2026-09-10', true, false], ['booking', '2026-09-11', '2026-09-20', true, false], ['buffer', '2026-09-21', '2026-09-25', true, false],
    ['pre-trip', '2026-09-26', '2026-09-30', true, false], ['trip', '2026-10-01', '2026-10-07', true, true], ['post-trip', '2026-10-08', null, true, false],
  ]);
  assert.equal(P.chipWords(bands, '2026-10-03'), 'Trip · day 3 of 7');
  // The main end moved later afterwards keeps Post-trip on it, and coverMain still works on the result.
  const later = setDate(dates, 'trip', 'end', '2026-10-09').dates;
  assert.deepEqual(later['post-trip'], { start: '2026-10-10' });
  assert.deepEqual(P.coverMain(TRAVEL, later, '2026-10-15', { created: CREATED }).dates['post-trip'], { start: '2026-10-16' });
  // The first start set first, then the ends: the same.
  let own = setDate({}, 'planning', 'start', '2026-09-05').dates;
  own = setDate(own, 'planning', 'end', '2026-09-10').dates;
  assert.deepEqual(own, { planning: { start: '2026-09-05' }, booking: { start: '2026-09-11' } });
  // An undated phase given a start directly is dated from it (the rule holds the order).
  assert.deepEqual(setDate({ trip: { start: '2026-10-01', end: '2026-10-07' } }, 'booking', 'start', '2026-09-20').dates, { booking: { start: '2026-09-20' }, trip: { start: '2026-10-01', end: '2026-10-07' } });
  assert.equal(setDate({ trip: { start: '2026-10-01', end: '2026-10-07' } }, 'booking', 'start', '2026-10-01').ok, false);
});

await test('skipPhase: the dates cleared, the neighbours joined, the first phase never', () => {
  const dates = { booking: { start: '2026-09-10' }, buffer: { start: '2026-09-20' }, trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-08' } };
  let r = P.skipPhase(TRAVEL, dates, 'buffer', { created: CREATED });
  assert.deepEqual(r, { ok: true, dates: { booking: { start: '2026-09-10' }, buffer: { skipped: true }, trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-08' } } });
  assert.equal(P.timelineOf(TRAVEL, r.dates, { created: CREATED })[1].end, '2026-09-30', 'Booking now runs to the day before Trip');
  contiguous(r.dates);
  // The main phase skipped: its end goes too; Buffer runs to the day before Post-trip.
  r = P.skipPhase(TRAVEL, dates, 'trip', { created: CREATED });
  assert.deepEqual(r.dates, { booking: { start: '2026-09-10' }, buffer: { start: '2026-09-20' }, trip: { skipped: true }, 'post-trip': { start: '2026-10-08' } });
  assert.equal(P.timelineOf(TRAVEL, r.dates, { created: CREATED })[2].end, '2026-10-07');
  contiguous(r.dates);
  // The phase after the main one skipped: the main end stays, and the next dated phase after it starts the day after.
  const six = { ...dates, 'post-trip': { start: '2026-10-08' } };
  const twoAfter = [{ id: 'go', label: 'Go', main: true }, { id: 'rest', label: 'Rest' }, { id: 'after', label: 'After' }];
  assert.deepEqual(P.skipPhase(twoAfter, { go: { end: '2026-10-07' }, rest: { start: '2026-10-08' }, after: { start: '2026-10-20' } }, 'rest', { created: CREATED }).dates, { go: { end: '2026-10-07' }, rest: { skipped: true }, after: { start: '2026-10-08' } });
  assert.deepEqual(P.skipPhase(TRAVEL, six, 'post-trip', { created: CREATED }).dates.trip, { start: '2026-10-01', end: '2026-10-07' }, 'the last phase skipped: the main end stays');
  assert.deepEqual(P.skipPhase(TRAVEL, dates, 'planning', { created: CREATED }), { ok: false, problem: 'Planning is the first phase and can\'t be skipped.' });
  assert.deepEqual(P.skipPhase(TRAVEL, dates, 'pre-trip', { created: CREATED }), { ok: true, dates: { ...dates, 'pre-trip': { skipped: true } } }, 'a phase not scheduled yet is skipped on purpose now');
  assert.deepEqual(P.skipPhase(TRAVEL, r.dates, 'trip', { created: CREATED }), r, 'skipped already: nothing changes');
  assert.deepEqual(P.skipPhase(TRAVEL, dates, 'nope', { created: CREATED }).ok, false);
});

await test('a skipped phase is its own state: not scheduled is not skipped, Unskip gives back not scheduled, the strip leaves it out', () => {
  const dates = { booking: { start: '2026-09-10' }, buffer: { start: '2026-09-20' }, trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-08' } };
  // Stored as { skipped: true } and nothing else; junk is dropped, a skipped phase that also has dates is just skipped.
  assert.deepEqual(P.cleanDates({ buffer: { skipped: true }, booking: { skipped: 'yes' }, trip: { skipped: false }, 'pre-trip': { skipped: true, start: '2026-10-01' }, nope: 5 }), { buffer: { skipped: true }, 'pre-trip': { skipped: true } });
  // The timeline: a skipped band says so; one not scheduled does not; the first phase is never skipped.
  const skipped = P.skipPhase(TRAVEL, dates, 'buffer', { created: CREATED }).dates;
  let bands = P.timelineOf(TRAVEL, skipped, { today: '2026-09-12', created: CREATED });
  assert.deepEqual(bands.map((b) => [b.id, b.dated, b.skipped === true]), [['planning', true, false], ['booking', true, false], ['buffer', false, true], ['pre-trip', false, false], ['trip', true, false], ['post-trip', true, false]]);
  assert.equal(P.timelineOf(TRAVEL, { planning: { skipped: true } }, { created: CREATED })[0].skipped, undefined, 'the first phase is not skipped by a stored flag');
  assert.deepEqual(P.skipPhase(TRAVEL, dates, 'planning', { created: CREATED }).ok, false, 'the first phase has no Skip');
  // Unskip: back to not scheduled, no dates guessed, nothing else moved; unskipping what is not skipped changes nothing.
  const { buffer: _lost, ...datesWithoutBuffer } = dates; // Skip cleared Buffer's dates: Unskip does not guess them back
  assert.deepEqual(P.unskipPhase(TRAVEL, skipped, 'buffer'), { ok: true, dates: datesWithoutBuffer });
  assert.deepEqual(P.unskipPhase(TRAVEL, dates, 'buffer'), { ok: true, dates });
  assert.equal(P.unskipPhase(TRAVEL, dates, 'nope').ok, false);
  assert.equal(P.timelineOf(TRAVEL, P.unskipPhase(TRAVEL, skipped, 'buffer').dates, { created: CREATED }).find((b) => b.id === 'buffer').skipped, undefined);
  // Giving a skipped phase dates takes the skip off.
  const given = P.addDatesFor(TRAVEL, skipped, 'buffer', { created: CREATED, today: '2026-09-12' });
  assert.deepEqual([given.ok, given.dates.buffer && given.dates.buffer.skipped], [true, undefined], 'Add dates on a skipped phase');
  // The rule's refusals: the first phase, dates beside a skip, an id the template lacks (a stale one held is let through).
  assert.equal(P.problemOf(TRAVEL, { buffer: { skipped: true } }, { created: CREATED }), null);
  assert.equal(P.problemOf(TRAVEL, { buffer: { skipped: 'yes' } }, { created: CREATED }), null, 'junk in the key is not read, not refused');
  assert.equal(P.problemOf(TRAVEL, { planning: { skipped: true } }, { created: CREATED }), 'Planning is the first phase and can\'t be skipped.');
  assert.equal(P.problemOf(TRAVEL, { buffer: { skipped: true, start: '2026-09-20' } }, { created: CREATED }), 'Buffer is skipped, so it has no dates.');
  assert.equal(P.problemOf(TRAVEL, { gone: { skipped: true } }, { created: CREATED }), 'There is no phase called "gone".');
  assert.equal(P.problemOf(TRAVEL, { gone: { skipped: true } }, { created: CREATED, held: ['gone'] }), null);
  // The strip: not drawn, not in "Phase N of M" or the words; one not scheduled still is ("No dates").
  const track = (d, today = '2026-09-12', measured = null) => P.phaseTrack(P.timelineOf(TRAVEL, d, { today, created: CREATED }), today, measured);
  const both = { ...skipped, 'post-trip': { start: '2026-10-08' } };
  delete both.buffer;
  const mixed = { ...both, buffer: { skipped: true } }; // Pre-trip not scheduled, Buffer skipped
  let t = track(mixed);
  assert.deepEqual(t.segments.map((g) => g.id), ['planning', 'booking', 'pre-trip', 'trip', 'post-trip'], 'Buffer, skipped, is not a segment');
  assert.deepEqual(t.segments.find((g) => g.id === 'pre-trip').dates, ['No dates'], 'Pre-trip, not scheduled, still reads No dates');
  assert.deepEqual([t.total, t.label.of, t.label.name], [5, 'Phase 2 of 5', 'Booking']);
  assert.ok(!/Buffer/.test(JSON.stringify(t)), 'Buffer is nowhere in the strip, its words or its tip');
  t = track(mixed, '2026-10-03');
  assert.equal(t.label.of, 'Phase 4 of 5', 'Trip is the fourth of five when one is skipped');
  assert.equal(track(dates).total, 6, 'with nothing skipped all six count');
  // The measure: the tally counts only the phases not skipped, and the current one is the next not skipped.
  const measured = { measure: 'progress', phases: TRAVEL.map((p, i) => ({ id: p.id, done: i < 2, ...(p.id === 'buffer' ? { skipped: true, done: false } : {}), ...(p.id === 'pre-trip' ? { current: true } : {}) })) };
  t = track(mixed, '2026-09-12', measured);
  assert.equal(t.close.tally, '2 of 5 phases done');
  assert.deepEqual([t.label.of, t.label.name], ['Phase 3 of 5', 'Pre-trip'], 'Buffer would have been next: Pre-trip is');
  assert.equal(t.said.includes('Buffer'), false);
  // The countdown and the chip's words read the dates alone: a skipped main phase has none.
  assert.equal(P.countdown(P.timelineOf(TRAVEL, { ...mixed, trip: { skipped: true } }, { today: '2026-09-12', created: CREATED }), '2026-09-12'), null, 'a skipped main phase counts no days');
  assert.equal(P.chipWords(P.timelineOf(TRAVEL, mixed, { today: '2026-09-12', created: CREATED }), '2026-09-12').includes('Buffer'), false);
});

await test('host.phases() (public/sdk/host.js) carries skipped: true on a skipped phase only, read from the live dates; the timeline has it too', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public/sdk/host.js'), 'utf8');
  const at = src.indexOf('    phases: () => {\n');
  assert.ok(at > 0, 'host.phases is a function body here');
  const end = src.indexOf('\n    },\n', at) + 7;
  const make = (info) => new Function('info', 'global', `return ({\n${src.slice(at, end)}\n}).phases;`)(info, { Phases: P });
  const list = TRAVEL.map((p) => ({ ...p }));
  const info = { phases: list, phaseMeasure: 'dates', space: { createdAt: CREATED, phases: { booking: { start: '2026-09-10' }, buffer: { skipped: true }, 'post-trip': { skipped: true } } } };
  const got = make(info)();
  assert.deepEqual(got.map((p) => [p.id, p.skipped]), [['planning', undefined], ['booking', undefined], ['buffer', true], ['pre-trip', undefined], ['trip', undefined], ['post-trip', true]]);
  assert.equal(got.measure, 'dates');
  // The dates are live: the one the server sent as skipped is not, once the dates say so (an edit is heard at once).
  const told = make({ ...info, phases: list.map((p) => (p.id === 'buffer' ? { ...p, skipped: true } : p)), space: { createdAt: CREATED, phases: {} } })();
  assert.deepEqual(told.filter((p) => p.skipped), [], 'a phase not skipped by the dates is not skipped');
  assert.deepEqual(make({ phases: list, space: null })().filter((p) => p.skipped), [], 'outside a space nothing is skipped');
  // The timeline a module is given says it, and "not scheduled" does not.
  const bands = P.timelineOf(list, info.space.phases, { today: '2026-09-12', created: CREATED });
  assert.deepEqual(bands.filter((b) => b.skipped).map((b) => b.id), ['buffer', 'post-trip']);
  assert.equal(bands.find((b) => b.id === 'pre-trip').skipped, undefined);
});

await test('addDatesFor: a skipped phase given dates, nothing else shifted', () => {
  const dates = { booking: { start: '2026-09-10' }, trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-08' } };
  const add = (d, id, extra) => P.addDatesFor(TRAVEL, d, id, { created: CREATED, today: '2026-10-13', ...extra });
  // Before a later dated phase: the seven days just before Trip; Booking keeps the rest.
  let r = add(dates, 'buffer');
  assert.deepEqual(r, { ok: true, dates: { ...dates, buffer: { start: '2026-09-24' } } });
  assert.deepEqual(P.timelineOf(TRAVEL, r.dates, { created: CREATED }).slice(1, 3).map(band), [['booking', '2026-09-10', '2026-09-23', true, false], ['buffer', '2026-09-24', '2026-09-30', true, false]]);
  contiguous(r.dates);
  assert.equal(add(dates, 'buffer', { days: 3 }).dates.buffer.start, '2026-09-28', 'a length of its own');
  // The previous phase keeps at least one day: Booking Sep 10, Trip Oct 1 leaves 20 days; with Trip on Sep 12, 1 day.
  assert.equal(add({ booking: { start: '2026-09-10' }, trip: { start: '2026-09-12', end: '2026-09-20' } }, 'buffer').dates.buffer.start, '2026-09-11');
  assert.deepEqual(add({ booking: { start: '2026-09-10' }, trip: { start: '2026-09-11', end: '2026-09-20' } }, 'buffer'), { ok: false, problem: 'There are no free days for Buffer between Booking and Trip.' });
  // After the main phase's end, nothing dated after it: the day after the end, open-ended.
  r = add({ trip: { start: '2026-10-01', end: '2026-10-07' } }, 'post-trip');
  assert.deepEqual(r.dates['post-trip'], { start: '2026-10-08' });
  contiguous(r.dates);
  // After an open-ended phase that has begun: from today; one not begun: a week after it starts.
  assert.deepEqual(add({}, 'booking').dates, { booking: { start: '2026-10-13' } }, 'Planning began on the created day: Booking from today');
  assert.deepEqual(add({ planning: { start: '2026-11-01' } }, 'booking').dates.booking, { start: '2026-11-08' });
  assert.deepEqual(add({}, 'booking', { today: null }).dates.booking, { start: '2026-09-08' }, 'no today: a week after');
  // The main phase: an end too, a week long, or up to the next dated phase.
  r = add({ booking: { start: '2026-09-10' } }, 'trip');
  assert.deepEqual(r.dates.trip, { start: '2026-10-13', end: '2026-10-19' });
  contiguous(r.dates);
  r = add({ booking: { start: '2026-09-10' }, 'post-trip': { start: '2026-10-08' } }, 'trip');
  assert.deepEqual(r.dates.trip, { start: '2026-10-01', end: '2026-10-07' });
  contiguous(r.dates);
  // Right after the main phase when a later phase is dated: the main end gives way (it is the previous phase's end).
  const main = { trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-08' } };
  const three = [{ id: 'go', label: 'Go', main: true }, { id: 'rest', label: 'Rest' }, { id: 'after', label: 'After' }];
  r = P.addDatesFor(three, { go: { end: '2026-10-07' }, after: { start: '2026-10-08' } }, 'rest', { created: CREATED, today: '2026-10-13' });
  assert.deepEqual(r.dates, { go: { end: '2026-09-30' }, rest: { start: '2026-10-01' }, after: { start: '2026-10-08' } });
  assert.equal(P.problemOf(three, r.dates, { created: CREATED }), null);
  assert.deepEqual(add(main, 'trip'), { ok: false, problem: 'Trip has dates already.' });
  assert.deepEqual(add(dates, 'buffer', { days: 'lots' }).dates.buffer.start, '2026-09-24', 'an odd length is a week');
  assert.equal(add(dates, 'nope').ok, false);
});

await test('coverMain: the main end later, later boundaries shifted by the same days, earlier ones never moved', () => {
  const dates = { booking: { start: '2026-09-10' }, trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-08' } };
  const r = P.coverMain(TRAVEL, dates, '2026-10-10', { created: CREATED });
  assert.deepEqual(r, { moved: true, dates: { booking: { start: '2026-09-10' }, trip: { start: '2026-10-01', end: '2026-10-10' }, 'post-trip': { start: '2026-10-11' } } });
  assert.equal(P.problemOf(TRAVEL, r.dates, { created: CREATED }), null, 'still contiguous');
  // Covered already, before the main phase, on its first day: nothing moves.
  for (const day of ['2026-10-07', '2026-10-03', '2026-09-15', '2026-10-01']) assert.deepEqual(P.coverMain(TRAVEL, dates, day, { created: CREATED }), { moved: false, dates }, day);
  // No end yet: the main phase ends the day before the next boundary, and that boundary shifts.
  const noEnd = { trip: { start: '2026-10-01' }, 'post-trip': { start: '2026-10-05' } };
  assert.deepEqual(P.coverMain(TRAVEL, noEnd, '2026-10-09', { created: CREATED }).dates, { trip: { start: '2026-10-01', end: '2026-10-09' }, 'post-trip': { start: '2026-10-10' } });
  // No end and no later boundary: the end is set.
  assert.deepEqual(P.coverMain(TRAVEL, { trip: { start: '2026-10-01' } }, '2026-10-09', { created: CREATED }).dates, { trip: { start: '2026-10-01', end: '2026-10-09' } });
  // No dated main phase, no main phase, a day that is not a day: nothing moves.
  assert.equal(P.coverMain(TRAVEL, { booking: { start: '2026-09-10' } }, '2026-10-09', { created: CREATED }).moved, false);
  assert.equal(P.coverMain([{ id: 'a', label: 'A' }], { a: { start: '2026-09-10' } }, '2026-10-09', { created: CREATED }).moved, false);
  assert.equal(P.coverMain(TRAVEL, dates, 'tomorrow', { created: CREATED }).moved, false);
  // The main phase is the first phase: it starts on the created day.
  const mainFirst = [{ id: 'go', label: 'Go', main: true }, { id: 'after', label: 'After' }];
  const c = P.dayOf(CREATED);
  assert.deepEqual(P.coverMain(mainFirst, { after: { start: P.addDays(c, 3) } }, P.addDays(c, 5), { created: CREATED }).dates, { go: { end: P.addDays(c, 5) }, after: { start: P.addDays(c, 6) } });
});

await test('chipWords: day N of M in a band with an end, days to go before the next band, else the label', () => {
  const dates = { booking: { start: '2026-09-10' }, trip: { start: '2026-10-01', end: '2026-10-07' } };
  const words = (today, d = dates, phases = TRAVEL) => P.chipWords(P.timelineOf(phases, d, { today, created: CREATED }), today);
  assert.equal(words('2026-10-02'), 'Trip · day 2 of 7', 'during the main phase');
  assert.equal(words('2026-10-07'), 'Trip · day 7 of 7');
  assert.equal(words('2026-09-11'), 'Booking · day 2 of 21', 'before the main phase, in a band with an end');
  assert.equal(words('2026-10-08'), 'Trip', 'after the main phase, nothing dated after it: the last band\'s label');
  assert.equal(words('2026-10-08', { ...dates, 'post-trip': { start: '2026-10-08' } }), 'Post-trip', 'an open-ended band');
  assert.equal(words('2026-10-20', { ...dates, 'post-trip': { start: '2026-10-08' } }), 'Post-trip');
  assert.equal(words('2026-08-20', { planning: { start: '2026-09-01' }, ...dates }), 'Planning · 12 days to go', 'not started');
  assert.equal(words('2026-08-31', { planning: { start: '2026-09-01' }, ...dates }), 'Planning · 1 day to go');
  assert.equal(words('2026-10-09', { trip: { start: '2026-10-01', end: '2026-10-07' }, 'post-trip': { start: '2026-10-12' } }), 'Post-trip · 3 days to go', 'in a gap');
  assert.equal(words('2026-10-01', {}), 'Planning', 'nothing dated: the first phase, open-ended from the created day');
  assert.equal(words('2026-10-01', {}, []), '', 'no phases');
  assert.equal(P.chipWords(P.timelineOf(TRAVEL, dates, { created: CREATED }), null), 'Trip', 'no today: the last dated band');
});

await test('statedBands: the one rule of which phase is now (issue 2256): the measure says it under goals and progress, the dates under dates', () => {
  const dates = { booking: { start: '2026-09-10' }, trip: { start: '2026-10-01', end: '2026-10-07' } };
  const bands = P.timelineOf(TRAVEL, dates, { today: '2026-09-12', created: CREATED });
  const now = (b) => b.filter((x) => x.current).map((x) => x.id);
  assert.deepEqual(now(P.statedBands(bands, '2026-09-12', null)), ['booking']);
  assert.deepEqual(now(P.statedBands(bands, '2026-09-12', { measure: 'dates', phases: [{ id: 'planning' }] })), ['booking'], 'dates: unchanged');
  for (const measure of ['goals', 'progress']) {
    const measured = { measure, phases: TRAVEL.map((p) => ({ id: p.id, done: false })) };
    const ruled = P.statedBands(bands, '2026-09-12', measured);
    assert.deepEqual(now(ruled), ['planning'], 'the first phase not done, whatever the dates');
    assert.equal(P.chipWords(bands, '2026-09-12', measured), 'Planning', 'no day count where today is not');
    assert.equal(P.chipWords(ruled, '2026-09-12'), 'Planning', 'stated bands say it without the states');
    assert.equal(P.phaseTrack(bands, '2026-09-12', measured).label.name, 'Planning', 'as the strip');
    const all = { measure, phases: TRAVEL.map((p) => ({ id: p.id, done: true })) };
    assert.equal(P.chipWords(bands, '2026-09-12', all), 'Trip finished');
  }
  assert.deepEqual(now(P.statedBands(bands, '2026-09-12', { measure: 'progress', phases: [] })), ['booking'], 'before the states arrive, the dates');
  assert.deepEqual(now(P.statedBands(bands, '2026-09-12', { measure: 'parallel', phases: [] })), []);
});

await test('phaseTrack: "Phase N of M", each segment\'s words, the tally and what is next, under the dates, goals and progress (plan-left-nav-layout.md, decision 7)', () => {
  // Planning from the created day (09-01), Booking 09-10, Buffer 09-25, Pre-trip 09-28, Trip 10-05 to 10-14, Post-trip 10-15.
  const dates = { booking: { start: '2026-09-10' }, buffer: { start: '2026-09-25' }, 'pre-trip': { start: '2026-09-28' }, trip: { start: '2026-10-05', end: '2026-10-14' }, 'post-trip': { start: '2026-10-15' } };
  const track = (today, d = dates, phases = TRAVEL, measured = null, created = CREATED) => P.phaseTrack(P.timelineOf(phases, d, { today, created }), today, measured);
  const seg = (t, i) => t.segments[i];
  assert.equal(P.phaseTrack([], '2026-09-04', null), null, 'no phases');
  assert.equal(P.spanWords('2026-10-21', '2026-11-03'), 'Oct 21 to Nov 3');
  assert.equal(P.spanWords('2026-10-01', '2026-10-21'), 'Oct 1 to 21', 'one month: the end is the day');
  assert.equal(P.spanWords('2026-11-04', '2027-11-20'), 'Nov 4 to Nov 20', 'a year apart is not one month');
  assert.equal(P.spanWords('2026-11-04', '2026-11-04'), 'Nov 4', 'one day');
  // Under the dates: in a phase.
  let t = track('2026-09-12');
  assert.deepEqual([t.label.of, t.label.name, t.total], ['Phase 2 of 6', 'Booking', 6]);
  assert.deepEqual(t.segments.map((g) => [g.kind, g.state]), [['phase', 'past'], ['phase', 'current'], ['phase', 'ahead'], ['phase', 'ahead'], ['phase', 'ahead'], ['phase', 'ahead']]);
  assert.deepEqual(seg(t, 0).dates, ['Sep 1 to 9, done', 'Sep 1 to 9'], 'a past phase: its dates, done');
  assert.deepEqual(seg(t, 1).names, ['Booking, now', 'Booking'], 'the one we are in: now');
  assert.deepEqual(seg(t, 1).dates, ['Sep 10 to 24 · day 3 of 15', 'Sep 10 to 24'], 'and the day of its length');
  assert.deepEqual(seg(t, 2).dates, ['Sep 25 to 27'], 'ahead: the dates alone');
  assert.equal(seg(t, 1).tip, 'Booking, Sep 10 to 24 · day 3 of 15, now');
  assert.equal(seg(t, 0).tip, 'Planning, Sep 1 to 9, done');
  assert.ok(Math.abs(seg(t, 1).progress - 2.5 / 15) < 1e-9, 'how far into it: the middle of today\'s day');
  assert.equal(seg(t, 0).progress, null);
  assert.equal(seg(t, 1).days, 15);
  assert.deepEqual(t.close, { tally: '', pace: null, rule: 'Set by the dates on the timeline.', next: 'Buffer in 13 days' }, 'no tally under the dates, the rule is said; the next phase and when');
  assert.deepEqual(t.next, { label: 'Buffer', days: 13, main: false });
  assert.equal(t.said, 'Phase 2 of 6, Booking. Set by the dates on the timeline. Buffer in 13 days', 'the rule is in the words a screen reader hears (issue 1572)');
  assert.equal(track('2026-09-24').close.next, 'Buffer tomorrow', 'the day before');
  assert.equal(track('2026-09-20').segments[0].color, P.colorOf({}, 0), 'a segment wears its phase\'s colour');
  // The main phase is next: said by the closing block.
  t = track('2026-09-30');
  assert.deepEqual([t.label.of, t.close.next, t.next.main], ['Phase 4 of 6', 'Trip in 5 days', true]);
  // Inside the main phase, the last phase open-ended (two weeks past today in the segment).
  t = track('2026-10-07');
  assert.deepEqual([t.label.of, t.label.name, t.close.next], ['Phase 5 of 6', 'Trip', 'Post-trip in 8 days']);
  assert.deepEqual(seg(t, 4).dates, ['Oct 5 to 14 · day 3 of 10', 'Oct 5 to 14']);
  t = track('2026-10-20');
  assert.deepEqual([t.label.of, t.close.next], ['Phase 6 of 6', ''], 'the last phase, nothing next');
  assert.deepEqual(seg(t, 5).dates, ['from Oct 15 · day 6', 'from Oct 15'], 'no end: "from", and the day without a length');
  assert.equal(seg(t, 5).days, 6 + 14, 'it runs two weeks past today');
  assert.equal(seg(t, 4).state, 'past');
  // A phase with no dates is a segment of its own, counted in "N of M".
  t = track('2026-09-12', { booking: { start: '2026-09-10' }, trip: { start: '2026-10-05', end: '2026-10-14' } });
  assert.deepEqual(t.segments.map((g) => g.kind), ['phase', 'phase', 'off', 'off', 'phase', 'off']);
  assert.deepEqual(seg(t, 2).dates, ['No dates']);
  assert.equal(seg(t, 2).tip, 'Buffer, no dates');
  assert.equal(seg(t, 2).days, 0);
  assert.equal(t.label.of, 'Phase 2 of 6');
  // Before the first phase, and in a gap after the main phase.
  t = track('2026-08-20', { planning: { start: '2026-09-01' }, ...dates });
  assert.deepEqual([t.label.of, t.label.name, t.close.next], ['Up next, phase 1 of 6', 'Planning', 'Planning in 12 days']);
  assert.ok(t.segments.every((g) => g.state === 'ahead' && g.progress === null), 'nothing started: no line');
  t = track('2026-10-17', { trip: { start: '2026-10-05', end: '2026-10-14' }, 'post-trip': { start: '2026-10-20' } });
  assert.deepEqual([t.label.of, t.label.name, t.close.next], ['Up next, phase 6 of 6', 'Post-trip', 'Post-trip in 3 days']);
  const gap = t.segments.find((g) => g.kind === 'gap');
  assert.deepEqual([gap.days, gap.names, gap.dates, gap.tip], [5, [], [], ''], 'the days no phase covers: a slice with no words');
  assert.ok(Math.abs(gap.progress - 2.5 / 5) < 1e-9, 'and today\'s line in it');
  assert.equal(t.segments.filter((g) => g.progress !== null).length, 1, 'one line');
  // After the last phase, when it has an end: everything done.
  const ended = { ...dates, 'post-trip': { start: '2026-10-15', end: '2026-10-25' } };
  t = track('2026-10-26', ended);
  assert.deepEqual([t.label.of, t.label.name, t.close.next], ['Phase 6 of 6, done', 'Post-trip', 'Trip finished']);
  // ...but not with work open under it: the label says late, as the segment's tip does (issue 1740), never done.
  const openWork = (done) => ({ measure: 'dates', phases: [{ id: 'post-trip', work: { done, total: 5 } }] });
  t = track('2026-10-26', ended, TRAVEL, openWork(2));
  assert.deepEqual([t.label.of, t.label.name, seg(t, 5).tip], ['Phase 6 of 6, late', 'Post-trip', 'Post-trip, Oct 15 to 25, late, 3 left'], 'the last phase over with work open: late, not done');
  assert.ok(!/done/.test(t.label.of), 'the label does not say done');
  assert.equal(track('2026-10-26', ended, TRAVEL, openWork(5)).label.of, 'Phase 6 of 6, done', 'all its work done: still done');
  assert.ok(t.segments.every((g) => g.state === 'past' && g.progress === null));
  assert.equal(track('2026-11-30', { 'post-trip': { start: '2026-10-15', end: '2026-10-25' } }, TRAVEL.filter((p) => !p.main)).close.next, 'Post-trip finished', 'no main phase: the last phase\'s name');
  // One phase; no day.
  t = track('2026-09-04', {}, [{ id: 'all', label: 'Everything' }]);
  assert.deepEqual([t.label.of, t.label.name, t.close.next, t.segments.length], ['Phase 1 of 1', 'Everything', '', 1]);
  assert.deepEqual(seg(t, 0).dates, ['from Sep 1 · day 4', 'from Sep 1']);
  t = P.phaseTrack(P.timelineOf(TRAVEL, dates, { created: CREATED }), null, null);
  assert.equal(t.total, 6, 'no day: the track still draws');
  // Under progress: a phase is done as the measure says, whatever the dates; the tally counts phases done.
  const states = (phases) => ({ measure: 'progress', phases });
  t = track('2026-09-12', dates, TRAVEL, states([{ id: 'planning', done: true }, { id: 'booking', current: true }, { id: 'buffer' }, { id: 'pre-trip' }, { id: 'trip' }, { id: 'post-trip' }]));
  assert.deepEqual([t.label.of, t.label.name, t.close.tally, t.close.next], ['Phase 2 of 6', 'Booking', '1 of 6 phases done', 'Buffer in 13 days']);
  assert.equal(t.said, 'Phase 2 of 6, Booking. 1 of 6 phases done. Set by hand: an owner or moderator marks each phase done. Buffer in 13 days', 'the tally, then the rule that moves it');
  assert.equal(t.close.rule, 'Set by hand: an owner or moderator marks each phase done.');
  assert.equal(P.phaseTrack(P.timelineOf(TRAVEL, dates, { today: '2026-09-12', created: CREATED }), '2026-09-12', states([]), null, { owner: 'organizer', moderator: 'game master' }).close.rule, 'Set by hand: an organizer or game master marks each phase done.', 'the space\'s own words for the two roles, with the right article');
  // A phase the dates have passed but the measure has not finished is still not done, and the one it names is now.
  t = track('2026-10-07', dates, TRAVEL, states([{ id: 'planning', done: true }, { id: 'booking', done: true }, { id: 'buffer', current: true }, { id: 'pre-trip' }, { id: 'trip' }, { id: 'post-trip' }]));
  assert.deepEqual([t.label.of, t.label.name], ['Phase 3 of 6', 'Buffer'], 'the measure decides which is now');
  assert.deepEqual(t.segments.map((g) => g.state), ['past', 'past', 'current', 'ahead', 'ahead', 'ahead']);
  assert.deepEqual(seg(t, 2).dates, ['Sep 25 to 27'], 'no day count where today is not');
  assert.equal(seg(t, 2).progress, null);
  assert.ok(Math.abs(seg(t, 4).progress - 2.5 / 10) < 1e-9, 'the line is time: it stays where today falls');
  // Under goals: the goals done in the phase now.
  const goals = { measure: 'goals', phases: [{ id: 'planning', done: true, work: { done: 2, total: 2 } }, { id: 'booking', current: true, work: { done: 1, total: 3 } }, { id: 'buffer' }, { id: 'pre-trip' }, { id: 'trip' }, { id: 'post-trip' }] };
  t = track('2026-09-12', dates, TRAVEL, goals);
  assert.equal(t.close.tally, '1 of 3 done', 'work done (a goal, a task), in words');
  assert.equal(t.said, 'Phase 2 of 6, Booking. 1 of 3 done. Ahead by 2 days. Set by work: a phase is done when every goal and task in it is done. Buffer in 13 days', 'the label phase\'s pace after the count');
  assert.deepEqual([t.close.pace.state, t.close.pace.words, t.close.pace.tone], ['ahead', 'Ahead by 2 days', 'ok']);
  assert.ok(Math.abs(seg(t, 1).fill - 1 / 3) < 1e-9, 'the fill in the phase now is the work\'s share');
  assert.ok(Math.abs(seg(t, 1).progress - 2.5 / 15) < 1e-9, 'and the line stays at today');
  assert.equal(seg(t, 1).tip, 'Booking, Sep 10 to 24 · day 3 of 15, now, ahead by 2 days', 'the tip says the pace');
  assert.deepEqual([seg(t, 0).pace.state, seg(t, 0).fill], ['done', null], 'a past phase with all its work done: Done, and no fill (it is not the phase now)');
  assert.equal(t.close.rule, 'Set by work: a phase is done when every goal and task in it is done.');
  assert.equal(P.ruleWords(undefined), P.ruleWords('dates'), 'no measure is the dates');
  assert.equal(P.ruleWords('parallel'), 'Fills as work is done.');
  assert.ok(['dates', 'progress', 'goals', 'parallel'].every((m) => P.ruleWords(m).length <= 70 && P.ruleWords(m).endsWith('.')), 'plain and short');
  // Before the states arrive (the measure is the template's, the phases are not read yet) the rule is already the measure's.
  assert.equal(track('2026-09-12', dates, TRAVEL, { measure: 'goals', phases: [] }).close.rule, 'Set by work: a phase is done when every goal and task in it is done.');
  // Under goals, the phase now names no goals: the phases done.
  t = track('2026-09-12', dates, TRAVEL, { measure: 'goals', phases: [{ id: 'planning', done: true }, { id: 'booking', current: true }, { id: 'buffer' }, { id: 'pre-trip' }, { id: 'trip' }, { id: 'post-trip' }] });
  assert.equal(t.close.tally, '1 of 6 phases done');
  // Side by side: no current phase and no "Phase N of M", so no track; the words are ruleWords' and tallyWords'.
  const bars = (list) => ({ measure: 'parallel', phases: list });
  const work = [{ id: 'planning', done: false, work: { done: 4, total: 9 } }, { id: 'booking', done: true, work: { done: 8, total: 8 } }, { id: 'buffer', done: false, work: { done: 0, total: 0 } }, { id: 'pre-trip', skipped: true, done: false }, { id: 'trip', done: false, work: { done: 0, total: 13 } }];
  assert.equal(track('2026-09-12', dates, TRAVEL, bars(work)), null, 'parallel: no track to draw');
  assert.equal(track('2026-09-12', dates, TRAVEL, bars([])), null, 'parallel, states not in yet: still none');
  assert.equal(P.tallyWords(bars(work)), '12 of 30 done', 'all the work across the bars; a bar with none and a skipped one add nothing');
  assert.equal(P.tallyWords(bars([{ id: 'a', done: false, work: { done: 0, total: 0 } }, { id: 'b', done: false, work: { done: 0, total: 0 } }])), '', 'no work at all: no tally');
  assert.equal(P.tallyWords(bars([])), '');
  assert.equal(P.tallyWords(null), '');
  assert.equal(P.tallyWords({ measure: 'goals', phases: goals.phases }), '1 of 3 done', 'goals: the work in the phase now');
  assert.equal(P.tallyWords({ measure: 'progress', phases: [{ id: 'a', done: true }, { id: 'b', done: false }, { id: 's', skipped: true }] }), '1 of 2 phases done', 'a skipped phase counts nowhere');
  // Side by side, the timeline is not a timeline: every band undated and none current (the wash, rails and bands draw nothing).
  const sideBands = P.timelineOf(TRAVEL, dates, { today: '2026-09-12', created: CREATED, measure: 'parallel' });
  assert.equal(sideBands.length, 6);
  assert.ok(sideBands.every((b) => b.start === null && b.end === null && b.dated === false && b.current === false), 'undated');
  assert.deepEqual(sideBands.map((b) => [b.id, b.label, b.main, b.color]), P.timelineOf(TRAVEL, dates, { today: '2026-09-12', created: CREATED }).map((b) => [b.id, b.label, b.main, b.color]), 'the same phases, colours and order');
  assert.ok(P.timelineOf(TRAVEL, dates, { today: '2026-09-12', created: CREATED, measure: 'goals' }).some((b) => b.dated), 'any other measure is dated');
  assert.deepEqual(P.timelineOf(TRAVEL, { booking: { skipped: true } }, { created: CREATED, measure: 'parallel' }).filter((b) => b.skipped).map((b) => b.id), ['booking'], 'a skipped phase is still told');
  // Every phase done under a measure: the last, done.
  t = track('2026-09-12', dates, TRAVEL, states(TRAVEL.map((p) => ({ id: p.id, done: true }))));
  assert.deepEqual([t.label.of, t.label.name, t.close.tally, t.segments.every((g) => g.state === 'past')], ['Phase 6 of 6, done', 'Post-trip', '6 of 6 phases done', true]);
  // No state for the phases (a measure of dates, or none read yet): the dates decide.
  assert.equal(track('2026-09-12', dates, TRAVEL, { measure: 'progress', phases: [] }).label.of, 'Phase 2 of 6');
  // Only the template's labels: a template whose main phase is "Session" reads the same way.
  const GAME = [{ id: 'prep', label: 'Prep' }, { id: 'session', label: 'Session', main: true }];
  t = track('2026-09-04', { session: { start: '2026-09-11', end: '2026-09-11' } }, GAME);
  assert.deepEqual([t.label.of, t.label.name, t.close.next], ['Phase 1 of 2', 'Prep', 'Session in 7 days']);
  assert.deepEqual(t.segments[1].dates, ['Sep 11']);
});

await test('phaseBars: the side by side bars and their words (plan-progress-tracks.md, step 3)', () => {
  const side = (list) => ({ measure: 'parallel', phases: list });
  const THREE = [{ id: 'design', label: 'Design', icon: 'pen-ruler' }, { id: 'dev', label: 'Development' }, { id: 'product', label: 'Product', color: '#ABCDEF' }];
  // Three bars, in the template's order (the states may come in any), with their colours, icons and words.
  let b = P.phaseBars(side([{ id: 'product', work: { done: 0, total: 0 } }, { id: 'design', work: { done: 4, total: 9 } }, { id: 'dev', work: { done: 2, total: 10 } }]), { phases: THREE });
  assert.deepEqual(b.bars.map((x) => [x.id, x.label, x.done, x.total, x.words]), [['design', 'Design', 4, 9, '4 of 9'], ['dev', 'Development', 2, 10, '2 of 10'], ['product', 'Product', 0, 0, 'No work yet']]);
  assert.deepEqual(b.bars.map((x) => x.color), [P.colorOf(THREE[0], 0), P.colorOf(THREE[1], 1), '#abcdef'], 'the phase colour (colorOf)');
  assert.deepEqual(b.bars.map((x) => x.icon), ['pen-ruler', '', '']);
  assert.deepEqual(b.bars.map((x) => Math.round(x.fraction * 100)), [44, 20, 0]);
  assert.deepEqual(b.label, { of: 'Phases', name: '6 of 19 done' }, 'the label: all the work');
  assert.deepEqual(b.close, { tally: '6 of 19 done', pace: null, rule: 'Fills as work is done.' }, 'tallyWords and ruleWords; no dates, no pace');
  assert.equal(b.close.tally, P.tallyWords(side([{ id: 'design', work: { done: 4, total: 9 } }, { id: 'dev', work: { done: 2, total: 10 } }, { id: 'product', work: { done: 0, total: 0 } }])), 'the same count as tallyWords');
  assert.equal(b.said, 'Design, 4 of 9 done; Development, 2 of 10 done; Product, no work yet. 6 of 19 done. Fills as work is done');
  assert.deepEqual(b.bars.map((x) => x.said), ['Design, 4 of 9 done', 'Development, 2 of 10 done', 'Product, no work yet']);
  // An empty bar: no work, drawn empty and never done.
  b = P.phaseBars(side([{ id: 'design', work: { done: 0, total: 0 } }, { id: 'dev', done: true, work: { done: 0, total: 0 } }]), { phases: THREE.slice(0, 2) });
  assert.deepEqual(b.bars.map((x) => [x.words, x.fraction, x.done, x.total]), [['No work yet', 0, 0, 0], ['No work yet', 0, 0, 0]], 'never done with nothing in it');
  assert.deepEqual(b.label, { of: 'Phases', name: 'No work yet' });
  assert.equal(b.close.tally, '');
  // All done: "done" on each bar, full.
  b = P.phaseBars(side([{ id: 'design', done: true, work: { done: 9, total: 9 } }, { id: 'dev', done: true, work: { done: 10, total: 10 } }]), { phases: THREE.slice(0, 2) });
  assert.deepEqual(b.bars.map((x) => [x.words, x.fraction, x.said]), [['done', 1, 'Design, all 9 done'], ['done', 1, 'Development, all 10 done']]);
  assert.equal(b.label.name, '19 of 19 done');
  // One phase: one bar with its name, the single indicator.
  b = P.phaseBars(side([{ id: 'design', work: { done: 3, total: 4 } }]), { phases: THREE.slice(0, 1) });
  assert.equal(b.bars.length, 1);
  assert.deepEqual(b.label, { of: '3 of 4', name: 'Design' }, 'its words over its name');
  assert.equal(b.said, 'Design, 3 of 4 done. Fills as work is done', 'one bar: no second count');
  // A skipped phase is not drawn (it has no work) and counts nowhere.
  b = P.phaseBars(side([{ id: 'design', work: { done: 1, total: 2 } }, { id: 'dev', skipped: true, done: false }, { id: 'product', work: { done: 1, total: 1 } }]), { phases: THREE });
  assert.deepEqual(b.bars.map((x) => x.id), ['design', 'product']);
  assert.equal(b.close.tally, '2 of 3 done');
  // With no template list given, the states' own (as GET /api/spaces/:id/phases answers them).
  b = P.phaseBars(side([{ id: 'design', label: 'Design', color: '#112233', icon: 'pen', work: { done: 1, total: 3 } }]));
  assert.deepEqual([b.bars[0].label, b.bars[0].color, b.bars[0].icon, b.bars[0].words], ['Design', '#112233', 'pen', '1 of 3']);
  // Counts that are not whole are 0, and done never passes total.
  b = P.phaseBars(side([{ id: 'design', work: { done: 12, total: 9 } }, { id: 'dev', work: { done: 'x', total: -3 } }]), { phases: THREE.slice(0, 2) });
  assert.deepEqual(b.bars.map((x) => [x.done, x.total, x.words]), [[9, 9, 'done'], [0, 0, 'No work yet']]);
  // Nothing to draw: another measure, no states, every phase skipped, no phases.
  assert.equal(P.phaseBars({ measure: 'goals', phases: [{ id: 'design', current: true }] }, { phases: THREE }), null);
  assert.equal(P.phaseBars(null, { phases: THREE }), null);
  assert.equal(P.phaseBars(side([{ id: 'design', skipped: true }]), { phases: THREE.slice(0, 1) }), null);
  assert.equal(P.phaseBars(side([])), null, 'a space with no phases shows nothing');
});

await test('the SDK: host.phases() carries the side-by-side states, and host.util.phaseTimeline() is undated under parallel', async () => {
  const sdk = fs.readFileSync(path.join(ROOT, 'public/sdk/host.js'), 'utf8');
  const win = { addEventListener() {}, location: { search: '', href: 'http://x/' }, Phases: P };
  win.parent = win;
  const noop = () => {};
  const el = () => new Proxy(function () {}, { get: (t, k) => (k === 'style' ? {} : k === 'classList' ? { add: noop, remove: noop } : noop), set: () => true });
  const doc = { createElement: el, documentElement: el(), head: el(), body: el(), querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener: noop };
  new Function('window', 'document', sdk)(win, doc);
  const read = async (measure, phases) => {
    const { host } = win.createHost({ call: async (name) => (name === 'hello' ? { phases, phaseMeasure: measure, space: { id: 's1', createdAt: CREATED, phases: { booking: { start: '2026-09-10' } } } } : {}), root: doc, rootElement: doc.documentElement, elementAt: () => null, applyTheme: noop });
    await host.ready();
    return host;
  };
  const side = [{ id: 'design', label: 'Design', done: false, work: { done: 1, total: 3 } }, { id: 'dev', label: 'Development', done: true, work: { done: 2, total: 2 } }];
  let host = await read('parallel', side);
  const listed = host.phases();
  assert.equal(listed.measure, 'parallel');
  assert.deepEqual(listed.map((p) => [p.id, p.done, p.work, p.current]), [['design', false, { done: 1, total: 3 }, undefined], ['dev', true, { done: 2, total: 2 }, undefined]]);
  const bands = host.util.phaseTimeline({ today: '2026-09-12' });
  assert.equal(bands.length, 2);
  assert.ok(bands.every((b) => b.dated === false && b.start === null && b.end === null && b.current === false), 'undated bands: nothing for a wash, a rail or a band to draw');
  assert.ok(bands.every((b) => b.pace === null), 'undated bands have no pace');
  host = await read('goals', side.map(({ work, ...p }) => p));
  assert.ok(host.util.phaseTimeline({ today: '2026-09-12' })[0].dated, 'under any other measure the first phase starts the day the space was made');
  // Each band carries its pace (plan-phase-pace.md), from host.phases()'s work; host.util.phasePace(id) gives one phase's, under any measure.
  // The space: created CREATED (2026-09-01), Booking from 09-10 open-ended, so Planning runs 09-01 to 09-09.
  const TWO = [{ id: 'planning', label: 'Planning', work: { done: 1, total: 9 } }, { id: 'booking', label: 'Booking', work: { done: 0, total: 3 } }];
  for (const measure of ['dates', 'progress', 'goals']) {
    host = await read(measure, TWO);
    const paced = host.util.phaseTimeline({ today: '2026-09-05' });
    assert.deepEqual(paced.map((b) => b.pace && b.pace.words), ['Behind by 4 days', null], `${measure}: day 5 of 9, 1 of 9 done (4.5 - 1, rounded); the open-ended one is not judged`);
    assert.deepEqual(host.util.phasePace('planning', { today: '2026-09-05' }), paced[0].pace, `${measure}: phasePace is the band's`);
    assert.equal(host.util.phasePace('booking', { today: '2026-09-05' }), null);
    assert.equal(host.util.phasePace('nope'), null, 'no such phase');
    assert.deepEqual(host.util.phaseTimeline({ today: '2026-09-05', dates: { booking: { start: '2026-09-10' } } }).map((b) => b.pace), [null, null], 'another space\'s dates: no pace (the work is this space\'s)');
  }
  // Under parallel, the bar's own span: the space's dates give Booking a start only, so no pace; with a span, its pace.
  host = await read('parallel', TWO.map((p) => ({ ...p, done: false })));
  assert.equal(host.util.phasePace('booking', { today: '2026-09-12' }), null, 'a bar with only a start');
  const { host: barHost } = win.createHost({ call: async (name) => (name === 'hello' ? { phases: TWO.map((p) => ({ ...p, done: false })), phaseMeasure: 'parallel', space: { id: 's1', createdAt: CREATED, phases: { booking: { start: '2026-09-10', end: '2026-09-19' }, planning: { skipped: true } } } } : {}), root: doc, rootElement: doc.documentElement, elementAt: () => null, applyTheme: noop });
  await barHost.ready();
  assert.equal(barHost.util.phasePace('booking', { today: '2026-09-12' }).words, 'Behind by 3 days', 'day 3 of 10: 2.5 - 0, rounded 3');
  assert.ok(barHost.util.phaseTimeline({ today: '2026-09-12' }).every((b) => b.pace === null && !b.dated), 'the bands stay undated, with no pace');
});

await test('paceOf: the work against the dates (plan-phase-pace.md, "How on pace is computed")', () => {
  // A 10-day phase, Jan 1 to 10. Day k's expected share is (k - 0.5) / 10; the gap is (expected - done / total) * 10, rounded.
  const S = { start: '2026-01-01', end: '2026-01-10' };
  const pace = (done, total, today, span = S) => P.paceOf(span, { done, total }, today);
  assert.equal(pace(0, 10, '2025-12-31'), null, 'before its start: not judged');
  assert.deepEqual(pace(0, 10, '2026-01-01'), { state: 'on', days: 0, left: 10, words: 'On pace', said: 'on pace', tone: 'ok' }, 'the first day: half a day expected, within the slack');
  assert.deepEqual(pace(5, 10, '2026-01-05'), { state: 'on', days: 0, left: 5, words: 'On pace', said: 'on pace', tone: 'ok' }, 'mid-phase on pace');
  assert.deepEqual(pace(1, 10, '2026-01-05'), { state: 'behind', days: 4, left: 9, words: 'Behind by 4 days', said: 'behind by 4 days', tone: 'warn' }, 'behind: 4.5 - 1 = 3.5, rounded 4');
  assert.deepEqual(pace(2, 10, '2026-01-05').words, 'Behind by 3 days', 'behind by 3: 4.5 - 2 = 2.5, rounded 3');
  assert.deepEqual(pace(7, 10, '2026-01-05'), { state: 'ahead', days: 2, left: 3, words: 'Ahead by 2 days', said: 'ahead by 2 days', tone: 'ok' }, 'ahead by 2: 4.5 - 7 = -2.5, rounded -2');
  assert.deepEqual(pace(10, 10, '2026-01-03'), { state: 'done', days: 0, left: 0, words: 'Done', said: 'done', tone: 'neutral' }, 'all done early');
  assert.deepEqual(pace(10, 10, '2025-12-01').state, 'done', 'all done: Done at any time, even before the start');
  assert.deepEqual(pace(6, 10, '2026-01-13'), { state: 'late', days: 3, left: 4, words: 'Late: 4 left', said: 'late, 4 left', tone: 'danger' }, 'past its end with work open: Late, with what is left');
  assert.deepEqual(pace(9, 10, '2026-01-11').words, 'Late: 1 left', 'the day after the end');
  assert.equal(pace(0, 10, '2026-01-10').state, 'behind', 'its last day is still while it runs, never Late');
  // The slack: one day, or a twentieth of the phase's days when that is more.
  assert.deepEqual([pace(4, 10, '2026-01-05').state, pace(4, 10, '2026-01-05').days], ['on', 0], 'a gap of 1 day (0.5 rounded 1): on pace');
  assert.deepEqual([pace(3, 10, '2026-01-05').state, pace(3, 10, '2026-01-05').days], ['behind', 2], 'a gap of 2 days (1.5 rounded 2): behind, past the one-day slack');
  const LONG = { start: '2026-01-01', end: '2026-03-31' }; // 90 days: the slack is 4.5 days
  assert.equal(P.daysBetween(LONG.start, LONG.end) + 1, 90);
  // Day 46: expected 45.5 / 90. done / 100 * 90 gives a gap of 45.5 - 0.9 * done.
  assert.deepEqual([P.paceOf(LONG, { done: 46, total: 100 }, '2026-02-15').state], ['on'], 'gap 4.1, rounded 4: within 4.5');
  assert.deepEqual([P.paceOf(LONG, { done: 45, total: 100 }, '2026-02-15').state, P.paceOf(LONG, { done: 45, total: 100 }, '2026-02-15').days], ['behind', 5], 'gap 5, rounded 5: past 4.5');
  assert.deepEqual([P.paceOf(LONG, { done: 56, total: 100 }, '2026-02-15').state, P.paceOf(LONG, { done: 56, total: 100 }, '2026-02-15').days], ['ahead', 5], 'gap -4.9, rounded -5: past 4.5');
  assert.deepEqual([P.paceOf(LONG, { done: 55, total: 100 }, '2026-02-15').state], ['on'], 'gap -4, rounded -4: within 4.5');
  assert.deepEqual([P.paceOf(LONG, { done: 57, total: 100 }, '2026-02-15').state, P.paceOf(LONG, { done: 57, total: 100 }, '2026-02-15').days], ['ahead', 6], 'gap -5.8, rounded -6: ahead');
  // A one-day phase: expected 0.5; nothing done is half a day behind, within the slack.
  const ONE = { start: '2026-01-05', end: '2026-01-05' };
  assert.equal(P.paceOf(ONE, { done: 0, total: 4 }, '2026-01-05').state, 'on');
  assert.equal(P.paceOf(ONE, { done: 0, total: 4 }, '2026-01-06').words, 'Late: 4 left');
  // Not judged: no end (an open-ended phase), no start, no work, no day, nonsense.
  assert.equal(P.paceOf({ start: '2026-01-01', end: null }, { done: 1, total: 4 }, '2026-01-05'), null, 'no end');
  assert.equal(P.paceOf({ start: null, end: '2026-01-10' }, { done: 1, total: 4 }, '2026-01-05'), null, 'no start');
  assert.equal(pace(0, 0, '2026-01-05'), null, 'zero total work');
  assert.equal(P.paceOf(S, null, '2026-01-05'), null, 'no work at all');
  assert.equal(P.paceOf(S, { done: 1, total: 4 }, null), null, 'no day');
  assert.equal(P.paceOf(null, { done: 1, total: 4 }, '2026-01-05'), null, 'no span');
  assert.equal(P.paceOf({ start: '2026-01-10', end: '2026-01-01' }, { done: 1, total: 4 }, '2026-01-05'), null, 'an end before its start');
  assert.equal(pace(12, 10, '2026-01-05').state, 'done', 'done never passes total');
  // The words a person reads, from the plan's table.
  assert.equal(P.paceOf({ start: '2026-01-01', end: '2026-01-30' }, { done: 0, total: 30 }, '2026-01-03').words, 'Behind by 3 days');
  assert.equal(P.paceOf({ start: '2026-01-01', end: '2026-01-10' }, { done: 0, total: 10 }, '2026-01-02').words, 'Behind by 2 days');
  assert.equal(P.paceOf({ start: '2026-01-01', end: '2026-01-04' }, { done: 0, total: 1 }, '2026-01-02').words, 'Behind by 2 days', 'a 4-day phase, day 2, nothing done: 1.5 rounds to 2');
});

await test('pace on the track: each segment\'s pace, the fill is work, the line is today; a skipped phase has none; under dates the dates decide', () => {
  const dates = { booking: { start: '2026-09-10' }, buffer: { start: '2026-09-25' }, 'pre-trip': { start: '2026-09-28' }, trip: { start: '2026-10-05', end: '2026-10-14' }, 'post-trip': { start: '2026-10-15' } };
  const track = (today, measured, d = dates) => P.phaseTrack(P.timelineOf(TRAVEL, d, { today, created: CREATED }), today, measured);
  // Under dates the states carry only the work: the dates still say which phase is now, and the count is the phase now's work.
  const work = { measure: 'dates', phases: [{ id: 'planning', work: { done: 1, total: 4 } }, { id: 'booking', work: { done: 1, total: 15 } }, { id: 'buffer' }, { id: 'pre-trip' }, { id: 'trip', work: { done: 0, total: 2 } }, { id: 'post-trip' }] };
  let t = track('2026-09-16', work); // Booking, day 7 of 15: expected 6.5, done 1 / 15 * 15 = 1: behind by 6 (slack 1)
  assert.deepEqual([t.label.of, t.label.name], ['Phase 2 of 6', 'Booking'], 'the dates decide which is now');
  assert.deepEqual(t.segments.map((g) => g.state), ['past', 'current', 'ahead', 'ahead', 'ahead', 'ahead'], 'and which is past');
  assert.equal(t.close.tally, '1 of 15 done', 'the count of the phase now');
  assert.deepEqual([t.close.pace.state, t.close.pace.days, t.close.pace.words, t.close.pace.tone], ['behind', 6, 'Behind by 6 days', 'warn']);
  assert.equal(t.said, 'Phase 2 of 6, Booking. 1 of 15 done. Behind by 6 days. Set by the dates on the timeline. Buffer in 9 days');
  assert.deepEqual(t.segments.map((g) => (g.pace ? g.pace.words : null)), ['Late: 3 left', 'Behind by 6 days', null, null, null, null], 'a past phase with work open is late; ahead and workless phases are not judged');
  // A past phase with work open is late, and says only that: never "done" and "late" in one sentence (issue 1635).
  assert.deepEqual([t.segments[0].state, t.segments[0].dates, t.segments[0].tip], ['past', ['Sep 1 to 9'], 'Planning, Sep 1 to 9, late, 3 left'], 'late, not done');
  assert.ok(!t.segments.some((g) => /done.*late|late.*done/i.test(g.tip + g.dates.join())), 'no segment says both');
  // A past phase with all its work done, or with none named, is still "done".
  const allDone = track('2026-09-16', { measure: 'dates', phases: [{ id: 'planning', work: { done: 4, total: 4 } }] });
  assert.deepEqual([allDone.segments[0].dates[0], allDone.segments[0].tip], ['Sep 1 to 9, done', 'Planning, Sep 1 to 9, done'], 'done once, not twice');
  assert.equal(track('2026-09-16', work).segments[0].dates.length, 1);
  assert.equal(track('2026-09-16', null).segments[0].dates[0], 'Sep 1 to 9, done', 'no states: past by the dates is done');
  assert.ok(!t.segments.some((g) => /done.*late|late.*done/.test(g.tip)), 'no tip says both');
  assert.ok(Math.abs(t.segments[1].fill - 1 / 15) < 1e-9, 'the fill is the work');
  assert.ok(Math.abs(t.segments[1].progress - 6.5 / 15) < 1e-9, 'the line is today');
  assert.deepEqual(t.segments.filter((g) => g.state !== 'current').map((g) => g.fill), [null, null, null, null, null], 'only the phase now has a fill');
  // Without work in the phase now: no fill (the drawing runs it to the line, as time), no count, no pace.
  t = track('2026-09-26', work);
  assert.deepEqual([t.label.name, t.segments[2].fill, t.close.tally, t.close.pace], ['Buffer', null, '', null]);
  // The open-ended last phase has no pace (small choice 8); nor does a phase with no dates.
  t = track('2026-10-20', { measure: 'dates', phases: [{ id: 'post-trip', work: { done: 0, total: 5 } }] });
  assert.deepEqual([t.label.name, t.segments[5].pace, t.close.tally], ['Post-trip', null, '0 of 5 done']);
  t = track('2026-09-12', { measure: 'dates', phases: [{ id: 'buffer', work: { done: 0, total: 5 } }] }, { booking: { start: '2026-09-10' } });
  assert.equal(t.segments[2].kind, 'off');
  assert.equal(t.segments[2].pace, null, 'no dates: no pace');
  // A skipped phase is not drawn, so it has no pace and never pulls anything down.
  t = track('2026-09-16', { measure: 'dates', phases: [{ id: 'booking', skipped: true, work: { done: 0, total: 9 } }] }, { booking: { skipped: true }, buffer: { start: '2026-09-25' } });
  assert.ok(!t.segments.some((g) => g.id === 'booking'), 'not drawn');
  assert.ok(t.segments.every((g) => !g.pace || g.id !== 'booking'));
  // Under progress the switch decides done; the work gives the count and the pace.
  t = track('2026-09-16', { measure: 'progress', phases: [{ id: 'planning', done: true }, { id: 'booking', current: true, work: { done: 7, total: 15 } }, { id: 'buffer' }, { id: 'pre-trip' }, { id: 'trip' }, { id: 'post-trip' }] });
  assert.deepEqual([t.close.tally, t.close.pace.words], ['7 of 15 done', 'On pace'], 'progress reads the phase now\'s work when it has some');
  // No states at all (the page has not read them): as before, no pace.
  t = track('2026-09-16', null);
  assert.ok(t.segments.every((g) => g.pace === null && g.fill === null));
  assert.equal(t.close.pace, null);
  // The sheet's sentence for work that names a skipped phase, in the space's own object word (issue 1634).
  assert.equal(P.skippedWorkWords(2, { object: 'task', objects: 'tasks' }), '2 tasks name a skipped phase.');
  assert.equal(P.skippedWorkWords(1, { object: 'quest', objects: 'quests' }), '1 quest names a skipped phase.');
  assert.equal(P.skippedWorkWords(3), '3 objects name a skipped phase.', 'no words given: the plain object word');
  assert.deepEqual([P.skippedWorkWords(0, {}), P.skippedWorkWords(undefined), P.skippedWorkWords('x')], ['', '', ''], 'none: nothing said');
  // tallyWords reads `work` only: a `goals` field is not read.
  assert.equal(P.tallyWords({ measure: 'goals', phases: [{ id: 'a', current: true, goals: { done: 1, total: 3 } }] }), '0 of 1 phases done', 'the removed field is not read');
  assert.equal(P.tallyWords({ measure: 'goals', phases: [{ id: 'a', current: true, work: { done: 1, total: 3 } }] }), '1 of 3 done');
  assert.equal(P.tallyWords({ measure: 'dates', phases: [{ id: 'a', work: { done: 1, total: 3 } }] }), '', 'under dates, only the phase now (given) is counted');
  assert.equal(P.tallyWords({ measure: 'dates', phases: [{ id: 'a', work: { done: 1, total: 3 } }] }, 'a'), '1 of 3 done');
});

await test('barSpansOf and problemOf under parallel: each bar its own span, overlapping allowed (plan-phase-pace.md, decision 4)', () => {
  const THREE = [{ id: 'math', label: 'Math' }, { id: 'english', label: 'English' }, { id: 'chem', label: 'Chemistry' }];
  const dates = { math: { start: '2026-09-01', end: '2026-12-18' }, english: { start: '2026-09-01', end: '2026-12-18' }, chem: { start: '2026-10-01' } };
  assert.deepEqual(P.barSpansOf(THREE, dates), { math: { start: '2026-09-01', end: '2026-12-18' }, english: { start: '2026-09-01', end: '2026-12-18' }, chem: null }, 'overlapping bars; a bar with only a start has no span');
  assert.deepEqual(P.barSpansOf(THREE, {}), { math: null, english: null, chem: null }, 'no fallback to the day the space was made');
  assert.deepEqual(P.barSpansOf(THREE, { chem: { skipped: true }, english: { start: '2026-10-01', end: '2026-09-01' } }), { math: null, english: null, chem: null }, 'a skipped bar and one ending before it starts have none');
  assert.deepEqual(P.barSpansOf(null, dates), {});
  // problemOf under parallel: only real days, an end not before its start, no dates on a skipped bar; no sequence rules.
  const ok = (d) => P.problemOf(THREE, d, { measure: 'parallel' });
  assert.equal(ok(dates), null, 'overlap allowed, an end on every bar allowed, a start alone allowed');
  assert.equal(ok({ chem: { start: '2026-09-01', end: '2026-09-30' }, math: { start: '2026-10-01', end: '2026-10-31' } }), null, 'any order');
  assert.equal(ok({ math: { end: '2026-10-31' } }), null, 'an end alone');
  assert.equal(ok({ english: { start: '2026-10-02', end: '2026-10-01' } }), "English can't end before it starts, 2026-10-02.");
  assert.equal(ok({ english: { start: '2026-02-30' } }), "English's start must be a day written as YYYY-MM-DD.");
  assert.equal(ok({ english: { start: '2026-10-01', color: 'red' } }), "English's dates are start and end.");
  assert.equal(ok({ chem: { skipped: true, start: '2026-10-01' } }), 'Chemistry is skipped, so it has no dates.');
  assert.equal(ok({ math: { skipped: true } }), "Math is the first phase and can't be skipped.");
  assert.equal(ok({ physics: { start: '2026-10-01' } }), 'There is no phase called "physics".');
  assert.equal(P.problemOf(THREE, { physics: { start: '2026-10-01' } }, { measure: 'parallel', held: ['physics'] }), null, 'a stale id the record holds is not read');
  assert.equal(ok([]), 'Phases must be a set of dates by phase id.');
  assert.notEqual(P.problemOf(THREE, dates), null, 'in order, the same dates break the sequence\'s rules');
});

await test('phaseBars with dates: each bar\'s pace and today line; the closing words name the worst bar (small choice 5)', () => {
  const side = (list) => ({ measure: 'parallel', phases: list });
  const THREE = [{ id: 'math', label: 'Math' }, { id: 'english', label: 'English' }, { id: 'chem', label: 'Chemistry' }];
  const term = { start: '2026-09-01', end: '2026-09-10' };
  const dates = { math: term, english: term, chem: term };
  const bars = (work, today = '2026-09-05', d = dates) => P.phaseBars(side(THREE.map((p) => ({ id: p.id, work: work[p.id] || { done: 0, total: 0 } }))), { phases: THREE, dates: d, today });
  // Day 5 of 10: expected 4.5 of 10.
  let b = bars({ math: { done: 5, total: 10 }, english: { done: 2, total: 10 }, chem: { done: 4, total: 9 } });
  assert.deepEqual(b.bars.map((x) => [x.id, x.count, x.words, x.pace && x.pace.state]), [['math', '5 of 10', 'On pace', 'on'], ['english', '2 of 10', 'Behind by 3 days', 'behind'], ['chem', '4 of 9', 'On pace', 'on']], 'the pace words replace the count when judged; the count is kept');
  assert.deepEqual(b.bars.map((x) => [x.start, x.end]), [[term.start, term.end], [term.start, term.end], [term.start, term.end]]);
  assert.ok(b.bars.every((x) => Math.abs(x.today - 4.5 / 10) < 1e-9), 'today line: where today falls in its span');
  assert.equal(b.bars[1].said, 'English, 2 of 10 done, behind by 3 days', 'the screen-reader words, from the plan');
  assert.deepEqual(b.close.pace, { state: 'behind', words: 'English behind by 3 days', tone: 'warn', id: 'english' }, 'the worst bar named');
  assert.equal(b.said, 'Math, 5 of 10 done, on pace; English, 2 of 10 done, behind by 3 days; Chemistry, 4 of 9 done, on pace. 11 of 29 done. English behind by 3 days. Fills as work is done');
  // Two or more behind: "2 behind".
  b = bars({ math: { done: 0, total: 10 }, english: { done: 2, total: 10 } });
  assert.deepEqual([b.close.pace.words, b.close.pace.id, b.close.pace.tone], ['2 behind', null, 'warn']);
  assert.equal(b.bars[2].words, 'No work yet', 'no work: not judged');
  // Behind outranks late; else late; else on pace.
  b = bars({ math: { done: 0, total: 10 }, english: { done: 2, total: 10 } }, '2026-09-12', { math: term, english: { start: '2026-09-05', end: '2026-09-20' } });
  assert.deepEqual([b.bars[0].words, b.bars[1].words, b.close.pace.words], ['Late: 10 left', 'Behind by 4 days', 'English behind by 4 days'], 'the one behind, though another is late (day 8 of 16: 7.5 - 3.2)');
  b = bars({ math: { done: 3, total: 10 } }, '2026-09-12');
  assert.deepEqual([b.close.pace.words, b.close.pace.tone], ['Math late, 7 left', 'danger']);
  b = bars({ math: { done: 5, total: 10 }, english: { done: 10, total: 10 } });
  assert.deepEqual([b.bars[1].words, b.close.pace.words, b.close.pace.tone], ['done', 'On pace', 'ok'], 'a done bar keeps "done"; the rest on pace');
  b = bars({ math: { done: 10, total: 10 } });
  assert.equal(b.close.pace, null, 'every judged bar done: nothing more to say');
  // Without a span: no pace and no today line; outside its span: no line.
  b = bars({ math: { done: 1, total: 10 } }, '2026-09-05', { math: { start: '2026-09-01' } });
  assert.deepEqual([b.bars[0].pace, b.bars[0].today, b.bars[0].start, b.bars[0].words], [null, null, null, '1 of 10']);
  b = bars({ math: { done: 1, total: 10 } }, '2026-08-20');
  assert.deepEqual([b.bars[0].pace, b.bars[0].today], [null, null], 'before its start');
  // A skipped bar is not drawn and has no pace.
  b = P.phaseBars(side([{ id: 'math', work: { done: 0, total: 10 } }, { id: 'english', skipped: true, done: false }]), { phases: THREE.slice(0, 2), dates: { math: term, english: { skipped: true } }, today: '2026-09-05' });
  assert.deepEqual(b.bars.map((x) => x.id), ['math']);
  assert.deepEqual(b.close.pace.words, 'Math behind by 5 days', 'one bar behind: its name (4.5 rounded 5)');
  // One bar: the label reads its pace words.
  assert.deepEqual(P.phaseBars(side([{ id: 'math', work: { done: 2, total: 10 } }]), { phases: THREE.slice(0, 1), dates, today: '2026-09-05' }).label, { of: 'Behind by 3 days', name: 'Math' });
});

await test('countdown: days to the main phase, "starts today", nothing once it is under way or over', () => {
  const dates = { trip: { start: '2026-10-05', end: '2026-10-14' }, 'post-trip': { start: '2026-10-15' } };
  const togo = (today, d = dates) => P.countdown(P.timelineOf(TRAVEL, d, { today, created: CREATED }), today);
  assert.deepEqual(togo('2026-09-30'), { days: 5, words: '5 days to Trip' });
  assert.deepEqual(togo('2026-10-04'), { days: 1, words: '1 day to Trip' });
  assert.deepEqual(togo('2026-10-05'), { days: 0, words: 'Trip starts today' }, 'its first day');
  assert.equal(togo('2026-10-06'), null, 'under way: the sentence says the day');
  assert.equal(togo('2026-10-14'), null, 'its last day');
  assert.equal(togo('2026-10-15'), null, 'after the main phase');
  assert.equal(togo('2026-10-07', { trip: { start: '2026-10-05' } }), null, 'in a main phase with no end');
  assert.equal(togo('2026-09-30', {}), null, 'no dated main phase');
  assert.equal(P.countdown(P.timelineOf(TRAVEL, dates, { created: CREATED }), null), null, 'no day');
});

// --- the routes -----------------------------------------------------------------------------------------------------

const PRODUCT = 'Testname';
let child = null;
function startServer(dataDir, env = {}) {
  plainData(dataDir); // an environment with no template yet (a fresh install must name one), as these checks always started
  child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, TZ: 'UTC', PRODUCT_NAME: PRODUCT, ADMIN_PASSWORD: 'admin-password-1', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${out}`)); }, 20000);
    const onData = () => { const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve({ port: Number(m[1]), output: () => out }); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
}
// Stopped by its own pid (child.kill sends SIGTERM to that process only), never by name.
const stopServer = () => new Promise((resolve) => { if (!child || child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
function call(server, method, urlPath, { body, cookie } = {}) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
  const headers = { host: `127.0.0.1:${server.port}`, accept: 'application/json' };
  if (payload) { headers['content-type'] = 'application/json'; headers['content-length'] = payload.length; }
  if (cookie) headers.cookie = cookie;
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: urlPath, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, json, text, headers: res.headers });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
const cookieOf = (res) => [].concat(res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
const answer = (r) => [r.status, r.json];

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-phases-'));
const dataDir = path.join(base, 'data');
try {
  const server = await startServer(dataDir);
  const admin = cookieOf(await call(server, 'POST', '/api/login', { body: { login: 'admin', password: 'admin-password-1' } }));
  const asAdmin = (method, url, body) => call(server, method, url, { cookie: admin, body });
  const makeUser = async (login) => {
    const made = await asAdmin('POST', '/api/users', { login, displayName: login, role: 'member', password: `${login}-password-1` });
    assert.equal(made.status, 201, made.text);
    return { key: made.json.user.key, cookie: cookieOf(await call(server, 'POST', '/api/login', { body: { login, password: `${login}-password-1` } })) };
  };
  const mia = await makeUser('mia'); // a member of the trip
  const mo = await makeUser('mo'); // a member who moderates the trip
  const outsider = await makeUser('ola'); // not in the trip
  const asMember = (method, url, body) => call(server, method, url, { cookie: mia.cookie, body });
  const asModerator = (method, url, body) => call(server, method, url, { cookie: mo.cookie, body });
  const made = await asAdmin('POST', '/api/spaces', { name: 'Lisbon', members: [mia.key, mo.key] });
  assert.equal(made.status, 200, made.text);
  const trip = made.json.space;
  assert.equal((await asAdmin('PATCH', `/api/users/${mo.key}/spaces/${trip.id}`, { level: 'moderator' })).status, 200);
  const stored = () => JSON.parse(fs.readFileSync(path.join(dataDir, 'app.json'), 'utf8')).spaces.find((s) => s.id === trip.id);
  const ownersOnly = { error: 'owners only' };

  await test('a space carries phases, {} while none is set and no key stored; a template with none refuses any phase', async () => {
    assert.deepEqual(trip.phases, {}, 'on the space as made');
    assert.deepEqual((await asAdmin('GET', `/api/spaces/${trip.id}`)).json.space.phases, {});
    assert.deepEqual((await asAdmin('GET', '/api/spaces')).json.spaces.find((s) => s.id === trip.id).phases, {}, 'on the list');
    assert.equal('phases' in stored(), false, 'nothing stored');
    assert.deepEqual(answer(await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: { trip: { start: '2026-10-01' } } })), [400, { error: 'There is no phase called "trip".' }]);
    const { phaseStamp } = (await asAdmin('GET', '/api/presence')).json.spaces.find((s) => s.id === trip.id);
    assert.match(phaseStamp, /^[0-9a-f]{16}$/, 'presence says the stamp of the phases in force');
    assert.deepEqual(answer(await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: {} })), [200, { space: { ...trip, phases: {}, welcomeShow: 'once', welcomeEvery: 5, phaseStamp } }], 'the answer carries the same stamp as presence; an empty set is allowed and stores nothing (an editor\'s answer states the welcome note\'s how-often defaults, stored as nothing)');
    assert.equal('phases' in stored(), false);
    assert.equal((await asAdmin('POST', `/api/spaces/${trip.id}/phases/cover`, { day: '2026-10-09' })).status, 204, 'nothing to move without phases');
  });

  await test('branding carries the template\'s phases for the chip (step 3): [] with no template, the ordered list with one', async () => {
    assert.deepEqual((await call(server, 'GET', '/api/branding')).json.phases, [], 'a template with no phases: an empty list, not missing');
    assert.deepEqual((await asAdmin('GET', '/api/config')).json.phases, [], 'the same through /api/config');
    assert.equal((await asAdmin('PATCH', '/api/settings', { template: 'travel' })).status, 200);
    // The shipped Travel's own phases (the TRAVEL fixture above is a six-phase list for the pure functions; the shipped file dropped Buffer, plan-template-modules.md step 5).
    const SHIPPED = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', 'travel.json'), 'utf8')).phases;
    const expected = SHIPPED.map((p) => ({ id: p.id, label: p.label, ...(p.main ? { main: true } : {}), icon: p.icon }));
    assert.deepEqual((await call(server, 'GET', '/api/branding')).json.phases, expected, 'the travel template\'s phases, in order, main marked, with no restart');
    assert.deepEqual((await asAdmin('GET', '/api/config')).json.phases, expected);
    assert.deepEqual(P.cleanPhases(expected), SHIPPED.map((p, i) => ({ id: p.id, label: p.label, main: p.main === true, color: P.COLORS[i], icon: p.icon })), 'the shape the chip cleans');
    assert.equal((await asAdmin('PATCH', '/api/settings', { template: 'games' })).status, 200);
    // Games has three phases of its own since step 5 (plan-template-modules.md), each with its colour.
    const GAMING = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', 'games.json'), 'utf8')).phases;
    assert.deepEqual((await call(server, 'GET', '/api/branding')).json.phases.map((p) => [p.id, p.label, p.icon, p.color]), GAMING.map((p) => [p.id, p.label, p.icon, p.color]), 'the games template\'s own three phases');
  });

  // The travel template, for its phases; To-do on in the trip, for a member with write there.
  assert.equal((await asAdmin('PATCH', '/api/settings', { template: 'travel' })).status, 200);
  assert.equal((await asAdmin('PATCH', `/api/spaces/${trip.id}`, { template: 'travel' })).status, 200); // the trip was made before the environment had a template, so it reads none until set
  assert.equal((await asAdmin('POST', '/api/modules/bundled/todo/install')).status, 201);
  assert.equal((await asAdmin('PATCH', '/api/modules/todo', { enabled: true, spaces: [trip.id] })).status, 200);

  // The first phase starts on the day the space was created (today), so every date is counted from it.
  const c = P.dayOf(trip.createdAt);
  const d = (n) => P.addDays(c, n);
  const dates = { booking: { start: d(10) }, trip: { start: d(30), end: d(36) }, 'post-trip': { start: d(37) } };

  await test('PATCH phases: the admin sets the dates, each refusal is 400 with its sentence and changes nothing', async () => {
    const set = await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: dates });
    assert.deepEqual([set.status, set.json.space.phases], [200, dates], set.text);
    assert.deepEqual(stored().phases, dates, 'stored under phases on the space record');
    assert.deepEqual((await asAdmin('GET', `/api/spaces/${trip.id}`)).json.space.phases, dates);
    const refused = [
      [{ nope: { start: d(10) } }, 'There is no phase called "nope".'],
      [{ ['__proto__']: { start: d(10) } }, 'There is no phase called "__proto__".'],
      [{ booking: { start: d(10), end: d(20) } }, 'Only Trip, the main phase, and the last phase have an end.'],
      [{ booking: { start: d(10) }, 'pre-trip': { start: d(10) } }, `Pre-Trip must start after Booking starts, ${d(10)}.`],
      [{ booking: { start: d(10) }, trip: { start: d(5) } }, `Trip must start after Booking starts, ${d(10)}.`],
      [{ booking: { start: d(-5) } }, `Booking must start after Planning starts, ${c}.`],
      [{ trip: { start: d(30), end: d(36) }, 'post-trip': { start: d(36) } }, `Post-Trip must start after Trip ends, ${d(36)}.`],
      [{ trip: { start: d(36), end: d(30) } }, `Trip can't end before it starts, ${d(36)}.`],
      [{ trip: { start: 'October 1' } }, 'Trip\'s start must be a day written as YYYY-MM-DD.'],
      [{ trip: { end: d(36) } }, 'Set when Trip starts before its end.'],
      ['soon', 'Phases must be a set of dates by phase id.'],
    ];
    for (const [phases, error] of refused) assert.deepEqual(answer(await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases })), [400, { error }], JSON.stringify(phases));
    assert.deepEqual(stored().phases, dates, 'a refused set changes nothing');
    // A body over the JSON limit is a request too large, not an image (the 413 handler's sentence for an image upload).
    const big = await asAdmin('PATCH', `/api/spaces/${trip.id}`, { name: 'Lisbon', description: 'x'.repeat(70 * 1024) });
    assert.deepEqual(answer(big), [413, { error: 'that request is over 64 KB' }], big.text);
    assert.equal((await asAdmin('PATCH', `/api/spaces/${trip.id}`, { name: 'Lisbon in May', phases: 'soon' })).status, 400, 'a refused set refuses the whole change');
    assert.equal(stored().name, 'Lisbon');
    // Planning given a start before the created day: allowed, there is no boundary before the first phase.
    assert.equal((await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: { planning: { start: d(-20) }, booking: { start: d(-5) }, ...dates, booking: { start: d(-5) } } })).status, 200);
    // The whole set replaces what is stored; null clears it.
    const less = await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: { trip: { start: d(30), end: d(36) } } });
    assert.deepEqual([less.status, less.json.space.phases], [200, { trip: { start: d(30), end: d(36) } }]);
    assert.deepEqual((await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: null })).json.space.phases, {});
    assert.equal('phases' in stored(), false, 'cleared, no key stored');
    // The last phase may be given an end, and kept; one before its start is refused.
    const endedLast = { ...dates, 'post-trip': { start: d(37), end: d(45) } };
    const kept = await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: endedLast });
    assert.deepEqual([kept.status, kept.json.space.phases], [200, endedLast], kept.text);
    assert.deepEqual(stored().phases, endedLast);
    assert.deepEqual(answer(await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: { ...dates, 'post-trip': { start: d(37), end: d(36) } } })), [400, { error: `Post-Trip can't end before it starts, ${d(37)}.` }]);
    assert.equal((await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: dates })).status, 200);
  });

  await test('PATCH phases: a space whose template dropped a phase keeps its dates, saves the rest, and still refuses an id it never held', async () => {
    // The Travel dates stay on the record when the space reads Games (its own phases: ideation, planning, creation).
    assert.equal((await asAdmin('PATCH', `/api/spaces/${trip.id}`, { template: 'games' })).status, 200);
    const held = { booking: dates.booking, trip: dates.trip };
    assert.deepEqual(stored().phases, dates, 'the Travel dates are still stored');
    // The page's whole-map save echoes the stale ids and adds Creation's dates (Planning is in both templates; its date is the rule's to check).
    const saved = await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: { ...dates, creation: { start: d(60) } } });
    assert.equal(saved.status, 200, saved.text);
    assert.deepEqual(stored().phases, { ...dates, creation: { start: d(60) } }, 'the stale ids kept as stored, the new date added');
    // An id the record never held is refused, with the stale ones echoed beside it.
    assert.deepEqual(answer(await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: { ...dates, creation: { start: d(60) }, wrap: { start: d(70) } } })), [400, { error: 'There is no phase called "wrap".' }]);
    // A save without the stale ids does not drop them: they are the record's.
    assert.equal((await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: { creation: { start: d(61) } } })).status, 200);
    assert.deepEqual(stored().phases, { ...held, 'post-trip': dates['post-trip'], creation: { start: d(61) } });
    assert.equal((await asAdmin('PATCH', `/api/spaces/${trip.id}`, { template: 'travel' })).status, 200);
    assert.equal((await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: dates })).status, 200, 'back on Travel, the old dates are found and the Games one is the stale one');
    assert.deepEqual(stored().phases, { ...dates, creation: { start: d(61) } });
    assert.equal((await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: null })).status, 200);
    assert.equal((await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: dates })).status, 200);
    assert.deepEqual(stored().phases, dates);
  });

  await test('PATCH phases: a skipped phase is kept as { skipped: true }, the first never, junk is dropped, a stale one stays, and host.phases() carries it', async () => {
    const skippedSet = { ...dates, 'pre-trip': { skipped: true } };
    delete skippedSet['pre-trip'];
    skippedSet['pre-trip'] = { skipped: true };
    const saved = await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: skippedSet });
    assert.deepEqual([saved.status, saved.json.space.phases['pre-trip']], [200, { skipped: true }], saved.text);
    assert.deepEqual(stored().phases['pre-trip'], { skipped: true }, 'stored beside the dates');
    // Refused with a sentence, nothing changed: the first phase; dates beside a skip; an id the template lacks.
    for (const [phases, error] of [
      [{ ...dates, planning: { skipped: true } }, 'Planning is the first phase and can\'t be skipped.'],
      [{ ...dates, 'pre-trip': { skipped: true, start: d(20) } }, 'Pre-Trip is skipped, so it has no dates.'],
      [{ ...dates, wrap: { skipped: true } }, 'There is no phase called "wrap".'],
    ]) assert.deepEqual(answer(await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases })), [400, { error }], JSON.stringify(phases));
    assert.deepEqual(stored().phases['pre-trip'], { skipped: true }, 'a refused set changes nothing');
    // The module's context: the phase list carries skipped on that phase only (host.phases()), and its dates stay live.
    const ctx = await asMember('GET', `/api/modules/todo/context?scope=space&space=${trip.id}`);
    assert.deepEqual(ctx.json.phases.filter((p) => p.skipped).map((p) => p.id), ['pre-trip'], 'host.phases() says which one is skipped');
    assert.deepEqual(ctx.json.space.phases['pre-trip'], { skipped: true });
    const states = await asMember('GET', `/api/spaces/${trip.id}/phases`);
    assert.deepEqual(states.json.phases.filter((p) => p.skipped).map((p) => p.id), ['pre-trip']);
    // Junk in the key is not stored (and is not refused); false is no skip.
    const junk = await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: { ...dates, 'pre-trip': { skipped: 'yes' }, booking: { ...dates.booking, skipped: false } } });
    assert.deepEqual([junk.status, junk.json.space.phases], [200, dates], junk.text);
    assert.deepEqual(stored().phases, dates);
    // A stale skipped id (the template dropped the phase) stays on the record, as stale dates do.
    assert.equal((await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: skippedSet })).status, 200);
    assert.equal((await asAdmin('PATCH', `/api/spaces/${trip.id}`, { template: 'games' })).status, 200);
    assert.equal((await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: { creation: { start: d(60) } } })).status, 200);
    assert.deepEqual(stored().phases['pre-trip'], { skipped: true }, 'kept though the template no longer has the phase');
    assert.equal((await asAdmin('PATCH', `/api/spaces/${trip.id}`, { template: 'travel' })).status, 200);
    assert.equal((await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: null })).status, 200);
    assert.equal((await asAdmin('PATCH', `/api/spaces/${trip.id}`, { phases: dates })).status, 200);
    assert.deepEqual(stored().phases, dates);
  });

  await test('PATCH phases: a moderator may, a member and an outsider may not, a moderator may send nothing else', async () => {
    const moved = { ...dates, booking: { start: d(12) } };
    const r = await asModerator('PATCH', `/api/spaces/${trip.id}`, { phases: moved });
    assert.deepEqual([r.status, r.json.space.phases], [200, moved], r.text);
    assert.deepEqual(answer(await asModerator('PATCH', `/api/spaces/${trip.id}`, { phases: { ...dates, booking: { start: d(30) } } })), [400, { error: `Trip must start after Booking starts, ${d(30)}.` }], 'the same rule for a moderator');
    assert.deepEqual(answer(await asModerator('PATCH', `/api/spaces/${trip.id}`, { name: 'Porto' })), [403, ownersOnly], 'the name is not a moderator\'s');
    assert.deepEqual(answer(await asModerator('PATCH', `/api/spaces/${trip.id}`, { name: 'Porto', phases: moved })), [403, ownersOnly], 'not with phases beside it either');
    assert.deepEqual(answer(await asMember('PATCH', `/api/spaces/${trip.id}`, { phases: moved })), [403, ownersOnly], 'a member');
    assert.deepEqual(answer(await call(server, 'PATCH', `/api/spaces/${trip.id}`, { cookie: outsider.cookie, body: { phases: moved } })), [404, { error: 'no such trip' }], 'someone not in the space');
    assert.deepEqual(answer(await call(server, 'PATCH', `/api/spaces/${trip.id}`, { body: { phases: moved } })), [401, { error: 'sign in first' }]);
    assert.deepEqual(answer(await asModerator('PATCH', '/api/spaces/nope', { phases: moved })), [404, { error: 'no such trip' }]);
    assert.equal(stored().name, 'Lisbon');
    assert.deepEqual(stored().phases, moved);
  });

  await test('PATCH defaultLayout is gone (plan-settings-cleanup.md, decision 12): a moderator is refused it, alone or beside their fields; the admin\'s is ignored; a member may not; a layout is the template\'s', async () => {
    const url = `/api/spaces/${trip.id}`;
    assert.deepEqual(answer(await asModerator('PATCH', url, { layout: { shape: 'one', areas: [null] } })), [403, ownersOnly], 'a moderator may not send a layout: the template\'s');
    assert.equal('layout' in stored(), false, 'nothing stored');
    // A shared layout, made by the moderator (they may); they may not name it as a default any more.
    const made = await asModerator('POST', `${url}/layouts`, { name: 'Planning', shared: true, shape: 'two-equal', areas: [null, null] });
    assert.equal(made.status, 201, made.text);
    const layout = made.json.layout;
    for (const body of [{ defaultLayout: layout.id }, { defaultLayout: null }, { phases: stored().phases, defaultLayout: layout.id }, { defaultLayout: layout.id, layout: { shape: 'one', areas: [null] } }]) {
      assert.deepEqual(answer(await asModerator('PATCH', url, body)), [403, ownersOnly], `a moderator: ${JSON.stringify(body)}`);
    }
    // Their own fields alone, fine; anything else beside them, or alone, is the owners'.
    const both = await asModerator('PATCH', url, { phases: stored().phases });
    assert.equal(both.status, 200, both.text);
    for (const body of [{ name: 'Porto' }, { name: 'Porto', layout: { shape: 'one', areas: [null] } }, { description: 'x', tabs: null }, { allowGuests: true }, { profile: 'characters' }, { members: [mo.key] }]) {
      assert.deepEqual(answer(await asModerator('PATCH', url, body)), [403, ownersOnly], JSON.stringify(body));
    }
    assert.deepEqual(answer(await asMember('PATCH', url, { layout: { shape: 'one', areas: [null] } })), [403, ownersOnly], 'a member: a layout');
    assert.deepEqual(answer(await asMember('PATCH', url, { defaultLayout: layout.id })), [403, ownersOnly], 'a member: a default layout');
    assert.deepEqual(answer(await call(server, 'PATCH', url, { cookie: outsider.cookie, body: { layout: { shape: 'one', areas: [null] } } })), [404, { error: 'no such trip' }], 'someone not in the space');
    // The admin's defaultLayout is ignored: 200, nothing stored.
    const ignored = await asAdmin('PATCH', url, { defaultLayout: layout.id });
    assert.deepEqual([ignored.status, 'defaultLayout' in ignored.json.space], [200, false], ignored.text);
    assert.deepEqual([stored().name, 'opensWith' in stored(), 'defaultLayout' in stored()], ['Lisbon', false, false], 'the refusals changed nothing, and nothing was stored');
    // The admin, unchanged: anything at once.
    const own = await asAdmin('PATCH', url, { description: 'May' });
    assert.deepEqual([own.status, own.json.space.description], [200, 'May'], own.text);
    // What tells the page the caller's rights: /api/me's user.spaces[<id>].level (and hasOwnerRights for the rest).
    assert.equal((await asModerator('GET', '/api/me')).json.user.spaces[trip.id].level, 'moderator');
    assert.equal((await asMember('GET', '/api/me')).json.user.spaces[trip.id].level, 'member');
  });

  await test('the module context\'s space carries phases, for a member too', async () => {
    const ctx = await asMember('GET', `/api/modules/todo/context?scope=space&space=${trip.id}`);
    assert.equal(ctx.status, 200, ctx.text);
    assert.deepEqual(ctx.json.space, { id: trip.id, name: 'Lisbon', createdAt: trip.createdAt, phases: stored().phases, budget: null, flags: [{ key: 'traveler', one: 'traveler', many: 'travelers' }], guestsSeeHidden: false }, 'no budget target set: null (#216)');
    assert.deepEqual(ctx.json.phases.map((p) => p.id), ['planning', 'booking', 'pre-trip', 'trip', 'post-trip'], 'the template\'s phases');
  });

  await test('cover: a member who can write in a module on in the space moves the main end later and the later boundaries with it', async () => {
    const refusal = { error: 'Only someone who can write in a module that is on in this trip can move its dates.' };
    const r = await asMember('POST', `/api/spaces/${trip.id}/phases/cover`, { day: d(39) });
    assert.deepEqual(answer(r), [200, { phases: { booking: { start: d(12) }, trip: { start: d(30), end: d(39) }, 'post-trip': { start: d(40) } } }], r.text);
    assert.deepEqual(stored().phases, r.json.phases);
    for (const day of [d(39), d(33), d(20), d(30)]) {
      const again = await asMember('POST', `/api/spaces/${trip.id}/phases/cover`, { day });
      assert.deepEqual([again.status, again.text], [204, ''], `${day}: nothing moved`);
    }
    assert.deepEqual(stored().phases, r.json.phases, 'nothing moved');
    assert.deepEqual(answer(await asMember('POST', `/api/spaces/${trip.id}/phases/cover`, { day: 'tomorrow' })), [400, { error: 'Send the day to cover as YYYY-MM-DD.' }]);
    assert.deepEqual(answer(await asMember('POST', `/api/spaces/${trip.id}/phases/cover`, {})), [400, { error: 'Send the day to cover as YYYY-MM-DD.' }]);
    assert.deepEqual(answer(await call(server, 'POST', `/api/spaces/${trip.id}/phases/cover`, { cookie: outsider.cookie, body: { day: d(50) } })), [404, { error: 'no such trip' }]);
    assert.deepEqual(answer(await call(server, 'POST', `/api/spaces/${trip.id}/phases/cover`, { body: { day: d(50) } })), [401, { error: 'sign in first' }]);
    assert.deepEqual(answer(await asMember('POST', '/api/spaces/nope/phases/cover', { day: d(50) })), [404, { error: 'no such trip' }]);
    assert.equal((await asAdmin('PATCH', '/api/modules/todo', { enabled: false })).status, 200, 'To-do off');
    assert.deepEqual(answer(await asMember('POST', `/api/spaces/${trip.id}/phases/cover`, { day: d(45) })), [403, refusal], 'no module on in the space');
    assert.equal((await asAdmin('POST', `/api/spaces/${trip.id}/phases/cover`, { day: d(45) })).status, 200, 'the admin, with no module on');
    assert.equal(stored().phases.trip.end, d(45));
    assert.equal(stored().phases['post-trip'].start, d(46));
  });

  await test('the app keeps behaving as before: a space without the key reads as {} and a stored set survives a restart', async () => {
    const plain = (await asAdmin('POST', '/api/spaces', { name: 'Plain', members: [] })).json.space.id;
    await stopServer();
    const again = await startServer(dataDir);
    const cookie = cookieOf(await call(again, 'POST', '/api/login', { body: { login: 'admin', password: 'admin-password-1' } }));
    const got = await call(again, 'GET', `/api/spaces/${trip.id}`, { cookie });
    assert.deepEqual(got.json.space.phases, stored().phases);
    assert.deepEqual((await call(again, 'GET', `/api/spaces/${plain}`, { cookie })).json.space.phases, {});
    await stopServer();
  });
} finally {
  await stopServer();
  fs.rmSync(base, { recursive: true, force: true });
}

if (failed) {
  console.error(`check-phases: ${failed} of ${n + failed} failed`);
  process.exit(1);
}
console.log(`check-phases: OK (${n} checks)`);
