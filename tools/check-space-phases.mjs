#!/usr/bin/env node
/*
 * check-space-phases.mjs -- a space's own phases, and hiding them (documentation/plans/plan-space-phases.md, step 1).
 *
 * Part 1, in node:
 *   - public/phases.js: a new phase's id is never a taken one; movePhase (dated, undated, skipped, open-ended, side by side, a gap)
 *     and fitDates;
 *   - the store: a space follows its template live, a set of its own does not, a set equal to the template's is not stored; add,
 *     remove, rename, move, bring back; ids for good; the dates with each; both answers to a template change, and `template` alone;
 *     hidden and back with everything kept; what a stored file may hold; the remembered names and their bound; one refusal changes
 *     nothing.
 * Part 2, on a throwaway hosted server with two environments (PORT=0, DATA_DIR under the system tmpdir, stopped by its pid):
 *   who may (owner, moderator; never a member, a guest, an agent, a moderator of another space, another environment), every refusal
 *   with its status and sentence, what each reader is answered (Set up's read, /look, /phases, a module's context, presence), the
 *   counts and the ids work names, saves at once, and an owner's copy put back.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

process.env.TZ = 'UTC';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const P = require('../public/phases.js');
const { Store } = require('../server/store.js');
const { MAX_GONE } = require('../server/phase-set.js');

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`check-space-phases: ${name}: ${err.stack || err.message}`); }
};
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-space-phases-'));

// --- the rule for moving and naming ---------------------------------------------------------------------------------

const CREATED = '2027-01-01T09:00:00.000Z';
const ABC = [{ id: 'a', label: 'A' }, { id: 'b', label: 'B', main: true }, { id: 'c', label: 'C' }];
const ids = (list) => list.map((p) => p.id).join(' ');
const spans = (phases, dates, opts) => Object.fromEntries(P.timelineOf(phases, dates, { created: CREATED, ...opts }).map((b) => [b.id, b.dated ? `${b.start.slice(5)}..${b.end ? b.end.slice(5) : ''}` : null]));

await test('a new phase\'s id comes from its name, fits the rule and is never a taken one', () => {
  assert.equal(P.newPhaseId('Pre-trip checks'), 'pre-trip-checks');
  assert.equal(P.newPhaseId('  Été 2027! '), 'ete-2027');
  assert.equal(P.newPhaseId('2027'), 'phase');
  assert.equal(P.newPhaseId('旅行'), 'phase');
  for (const label of ['Booking', '', '9', 'x'.repeat(90), `${'ab '.repeat(30)}`, 'constructor', '__proto__']) {
    const taken = [];
    for (let i = 0; i < 60; i += 1) {
      const id = P.newPhaseId(label, taken);
      assert.match(id, /^[a-z][a-z0-9-]{0,31}$/, `${label}: ${id}`);
      assert.equal(taken.includes(id), false, id);
      taken.push(id);
    }
  }
});

await test('movePhase: each keeps its length, laid end to end from the same first day', () => {
  const dates = { a: { start: '2027-02-01' }, b: { start: '2027-02-11', end: '2027-02-15' }, c: { start: '2027-02-16', end: '2027-02-28' } };
  const m = P.movePhase(ABC, dates, 'c', 1, { created: CREATED });
  assert.equal(m.ok, true, m.problem);
  assert.equal(ids(m.phases), 'a c b');
  assert.deepEqual(spans(m.phases, m.dates), { a: '02-01..02-10', c: '02-11..02-23', b: '02-24..02-28' });
  assert.deepEqual(m.phases.map((p) => p.color), [0, 2, 1].map((i) => P.COLORS[i]), 'each keeps the colour it was drawn in');
  const back = P.movePhase(m.phases, m.dates, 'c', 2, { created: CREATED });
  assert.deepEqual([ids(back.phases), spans(back.phases, back.dates)], ['a b c', spans(ABC, dates)], 'and back');
  const first = P.movePhase(ABC, dates, 'b', 0, { created: CREATED });
  assert.deepEqual(spans(first.phases, first.dates), { b: '02-01..02-05', a: '02-06..02-15', c: '02-16..02-28' });
  assert.deepEqual(dates, { a: { start: '2027-02-01' }, b: { start: '2027-02-11', end: '2027-02-15' }, c: { start: '2027-02-16', end: '2027-02-28' } }, 'the dates given are not touched');
});

await test('movePhase: open-ended, undated, skipped, a first phase with no start of its own, side by side', () => {
  // C has no end: moved off the last place it has no length, so it is not scheduled.
  const open = P.movePhase(ABC, { b: { start: '2027-02-11', end: '2027-02-15' }, c: { start: '2027-02-16' } }, 'c', 1, { created: CREATED });
  assert.equal(open.ok, true, open.problem);
  assert.deepEqual(spans(open.phases, open.dates), { a: '01-01..02-10', c: null, b: '02-11..02-15' });
  // Pushed off the last place by another: the same.
  const pushed = P.movePhase(ABC, { a: { start: '2027-02-01' }, b: { start: '2027-02-11', end: '2027-02-15' }, c: { start: '2027-02-16' } }, 'a', 2, { created: CREATED });
  assert.deepEqual(spans(pushed.phases, pushed.dates), { b: '02-01..02-05', c: null, a: '02-06..02-15' });
  // An undated one moved among dated ones: nobody's dates move, a gap stays a gap.
  const gap = { a: { start: '2027-02-01' }, b: { start: '2027-02-03', end: '2027-02-05' }, c: { start: '2027-03-01' } };
  const four = [...ABC, { id: 'd', label: 'D' }];
  const undated = P.movePhase(four, gap, 'd', 1, { created: CREATED });
  assert.deepEqual([undated.ok, ids(undated.phases), undated.dates], [true, 'a d b c', gap]);
  // To the first place: the first phase always has a start, so with no free day before the others it takes one.
  const front = P.movePhase([{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], {}, 'b', 0, { created: CREATED });
  assert.equal(front.ok, true, front.problem);
  assert.deepEqual(spans(front.phases, front.dates), { b: '01-01..01-01', a: '01-02..' });
  // A skipped one moved there is not skipped any more; elsewhere it stays skipped.
  const skipped = { a: { start: '2027-02-01' }, b: { skipped: true }, c: { start: '2027-02-05', end: '2027-02-08' } };
  const s = P.movePhase(ABC, skipped, 'b', 0, { created: CREATED });
  assert.deepEqual([s.ok, s.dates.b === undefined || !s.dates.b.skipped], [true, true], s.problem);
  assert.deepEqual(P.movePhase(ABC, skipped, 'b', 2, { created: CREATED }).dates.b, { skipped: true });
  // Side by side: the dates stay, overlapping.
  const bars = { a: { start: '2027-02-01', end: '2027-03-01' }, b: { start: '2027-01-05', end: '2027-02-20' } };
  assert.deepEqual(P.movePhase(ABC, bars, 'b', 0, { created: CREATED, measure: 'parallel' }).dates, bars);
  // A place outside the list is held inside it; the same place changes nothing; an unknown phase is refused; a stale date is kept.
  assert.equal(ids(P.movePhase(ABC, {}, 'a', 99, { created: CREATED }).phases), 'b c a');
  assert.deepEqual(P.movePhase(ABC, gap, 'b', 1, { created: CREATED }).dates, gap);
  assert.deepEqual(P.movePhase(ABC, {}, 'zz', 0, {}), { ok: false, problem: 'There is no phase called "zz".' });
  assert.deepEqual(P.movePhase(ABC, { old: { start: '2027-05-01' } }, 'c', 0, { created: CREATED }).dates.old, { start: '2027-05-01' });
});

await test('movePhase: any order of any dates gives dates the rule allows', () => {
  let seed = 7;
  const rnd = (k) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % k; };
  let dated = 0;
  for (let i = 0; i < 4000; i += 1) {
    const size = 1 + rnd(6);
    const mainAt = rnd(size + 1);
    const phases = Array.from({ length: size }, (_, k) => ({ id: `p${k}`, label: `P${k}`, ...(k === mainAt ? { main: true } : {}) }));
    const dates = {};
    let day = P.addDays('2026-12-25', rnd(20));
    phases.forEach((p, k) => {
      const kind = rnd(5);
      if (kind === 0) return;
      if (kind === 1 && k) { dates[p.id] = { skipped: true }; return; }
      dates[p.id] = { start: day };
      const len = 1 + rnd(9);
      if ((p.main || k === size - 1) && rnd(2)) dates[p.id].end = P.addDays(day, len - 1);
      day = P.addDays(day, len + (rnd(3) ? 0 : rnd(5)));
    });
    if (P.problemOf(phases, dates, { created: CREATED })) continue;
    const id = `p${rnd(size)}`;
    const m = P.movePhase(phases, dates, id, rnd(size), { created: CREATED });
    assert.equal(m.ok, true, JSON.stringify([phases, dates, id, m.problem]));
    assert.equal(P.problemOf(m.phases, m.dates, { created: CREATED }), null);
    dated += 1;
  }
  assert.ok(dated > 1000, `${dated} cases`);
});

await test('fitDates: what a changed set can\'t hold is left out, the rest is as it was', () => {
  const dates = { a: { start: '2027-02-01' }, b: { start: '2027-02-11', end: '2027-02-15' }, c: { start: '2027-02-16', end: '2027-02-28' }, old: { skipped: true } };
  const added = [...ABC, { id: 'd', label: 'D' }];
  assert.ok(P.problemOf(added, dates, { created: CREATED, held: ['old'] }), 'an end on a phase no longer the last is refused');
  const fit = P.fitDates(added, dates);
  assert.deepEqual(fit, { ...dates, c: { start: '2027-02-16' } });
  assert.equal(P.problemOf(added, fit, { created: CREATED, held: ['old'] }), null);
  assert.deepEqual(P.fitDates(added, dates, { measure: 'parallel' }), dates);
  assert.deepEqual(P.fitDates([ABC[1], ABC[2]], { b: { skipped: true } }), {}, 'the phase now first is not skipped');
});

// --- the store ------------------------------------------------------------------------------------------------------

const TRIP = { id: 'travel', name: 'Travel', phaseMeasure: 'dates', phases: [{ id: 'planning', label: 'Planning', icon: 'flag' }, { id: 'booking', label: 'Booking', icon: 'ticket' }, { id: 'trip', label: 'Trip', main: true, icon: 'plane' }] };
const WORK = { id: 'project', name: 'Project', phaseMeasure: 'goals', phases: [{ id: 'planning', label: 'Plan', color: '#112233' }, { id: 'build', label: 'Build', main: true }] };
let made = 0;
function fresh() {
  const store = new Store(path.join(base, `store-${made += 1}`));
  const catalog = { travel: structuredClone(TRIP), project: structuredClone(WORK), bare: { id: 'bare', name: 'Bare', phaseMeasure: 'dates', phases: [] } };
  store.templateById = (id) => catalog[id] || null;
  let stamp = 0;
  store.lensStamp = () => String(stamp);
  const edit = (id, patch) => { Object.assign(catalog[id], patch); stamp += 1; };
  const { id } = store.addSpace({ name: 'Rome', template: 'travel' });
  const raw = () => store.data.spaces.find((s) => s.id === id);
  const save = (patch, opts) => store.updateSpace(id, patch, opts);
  const look = () => store.lookOf(id);
  const set = () => ({ measure: store.phaseSetOf(raw()).measure, phases: P.cleanPhases(store.phaseSetOf(raw()).phases).map(({ main, ...p }) => ({ ...p, ...(main ? { main } : {}) })) });
  const refused = (patch, status, sentence, opts) => {
    const before = JSON.stringify(raw());
    assert.throws(() => save(patch, opts), (err) => { assert.deepEqual([err.status, err.message], [status, sentence]); return true; });
    assert.equal(JSON.stringify(raw()), before, 'one refusal changes nothing');
  };
  return { store, id, raw, save, look, set, refused, edit };
}
const without = (set, id) => ({ ...set, phases: set.phases.filter((p) => p.id !== id) });

await test('a space follows its template live; a set of its own does not; a set equal to the template\'s is not stored', () => {
  const s = fresh();
  assert.deepEqual([ids(s.look().phases), s.look().phaseMeasure, 'phaseSet' in s.raw()], ['planning booking trip', 'dates', false]);
  s.edit('travel', { phases: [...TRIP.phases, { id: 'after', label: 'After' }] });
  assert.equal(ids(s.look().phases), 'planning booking trip after', 'an edit of the template is read at once');
  s.save({ phaseSet: s.set() });
  assert.equal('phaseSet' in s.raw(), false, 'the same set: it goes on following');
  const own = s.set();
  own.phases[1].label = 'Tickets';
  s.save({ phaseSet: own });
  assert.deepEqual(s.raw().phaseSet, own);
  s.edit('travel', { phases: TRIP.phases.slice(0, 1), phaseMeasure: 'goals' });
  assert.deepEqual([s.look().phases.map((p) => p.label), s.look().phaseMeasure], [['Planning', 'Tickets', 'Trip', 'After'], 'dates'], 'a set of its own does not follow');
  s.save({ phaseSet: null });
  assert.deepEqual([ids(s.look().phases), s.look().phaseMeasure, 'phaseSet' in s.raw()], ['planning', 'goals', false]);
});

await test('each thing a set says makes it the space\'s own', () => {
  for (const change of [(x) => { x.measure = 'parallel'; }, (x) => { x.phases[0].label = 'Plans'; }, (x) => { x.phases[0].icon = 'star'; }, (x) => { delete x.phases[0].icon; }, (x) => { x.phases[0].color = '#000000'; }, (x) => { delete x.phases[2].main; }, (x) => { x.phases.reverse(); }, (x) => { x.phases = []; }]) {
    const s = fresh();
    const own = s.set();
    change(own);
    s.save({ phaseSet: own });
    assert.deepEqual(s.raw().phaseSet, own, change.toString());
  }
});

await test('remove, bring back, rename, move: an id is a phase for good, and nothing it holds is lost', () => {
  const s = fresh();
  s.save({ phases: { booking: { start: '2099-01-10' }, trip: { start: '2099-02-01', end: '2099-02-05' } } });
  s.store.setPhaseDone(s.id, 'booking', true);
  const whole = s.set();
  s.save({ phaseSet: without(whole, 'booking') });
  assert.deepEqual(s.raw().phasesGone, [{ id: 'booking', label: 'Booking' }]);
  assert.deepEqual([s.raw().phases.booking, s.raw().phaseDone], [{ start: '2099-01-10' }, { booking: true }], 'its dates and Done switch stay');
  // A save of the others' dates keeps the removed one's.
  s.save({ phases: { trip: { start: '2099-02-02', end: '2099-02-05' } } });
  assert.deepEqual(s.raw().phases.booking, { start: '2099-01-10' });
  assert.throws(() => s.store.setPhaseDone(s.id, 'booking', false), { status: 404 });
  // Bring back, renamed and moved in the same save.
  const back = { measure: 'dates', phases: [whole.phases[0], { ...whole.phases[1], label: 'Tickets' }, whole.phases[2]] };
  s.save({ phaseSet: back });
  assert.deepEqual([s.raw().phaseSet, 'phasesGone' in s.raw(), s.raw().phases.booking, s.raw().phaseDone], [back, false, { start: '2099-01-10' }, { booking: true }]);
  // Two gone: the newest first; the name it had last.
  s.save({ phaseSet: without(back, 'booking') });
  s.save({ phaseSet: { measure: 'dates', phases: [] } });
  assert.deepEqual(s.raw().phasesGone.map((g) => g.label), ['Planning', 'Trip', 'Tickets']);
  assert.deepEqual([s.look().phases, s.raw().phaseSet.phases], [[], []], 'every phase removed is a set too, not the template\'s');
  // Back to the template: every one of them is there again.
  s.save({ phaseSet: null });
  assert.equal('phasesGone' in s.raw(), false);
  assert.deepEqual(s.raw().phaseDone, { booking: true });
});

await test('a new phase never takes an id something here still names', () => {
  const s = fresh();
  s.save({ phases: { booking: { start: '2099-01-10' } } });
  s.store.setPhaseDone(s.id, 'trip', true);
  // The template loses both: nothing was saved on the space, so nothing remembers their names.
  s.edit('travel', { phases: TRIP.phases.slice(0, 1) });
  const add = (id) => ({ phaseSet: { measure: 'dates', phases: [...s.set().phases, { id, label: 'New' }] } });
  const says = (id) => `"${id}" is the id of an earlier phase here. Give New another.`;
  s.refused(add('booking'), 400, says('booking')); // its dates are still stored
  s.refused(add('trip'), 400, says('trip')); // its Done switch
  s.refused(add('work'), 400, says('work'), { namedPhases: () => ['work'] }); // work names it
  s.save(add('fresh'), { namedPhases: () => ['work'] });
  assert.equal(ids(s.look().phases), 'planning fresh');
  assert.match(s.raw().phaseSet.phases[1].color, /^#[0-9a-f]{6}$/, 'a colour is always written');
  // The work is asked about only for a new id.
  s.save({ phaseSet: s.set() }, { namedPhases: () => { throw new Error('asked'); } });
});

await test('a colour left out keeps the one the phase is drawn in', () => {
  const s = fresh();
  const plain = s.set().phases.map(({ color, ...p }) => p);
  s.save({ phaseSet: { measure: 'dates', phases: [plain[2], plain[0], plain[1]] } });
  assert.deepEqual(s.raw().phaseSet.phases.map((p) => p.color), [2, 0, 1].map((i) => P.COLORS[i]));
});

await test('every bad set is refused with one sentence and changes nothing', () => {
  const s = fresh();
  s.save({ phases: { trip: { start: '2099-02-01' } } });
  const one = (p) => ({ phaseSet: { measure: 'dates', phases: [{ id: 'x', label: 'X', ...p }] } });
  const shape = 'A set of phases is { measure, phases }, or null for the template\'s.';
  for (const bad of ['x', 5, true, [], [{ id: 'x', label: 'X' }], { measure: 'dates', phases: [], extra: 1 }, JSON.parse('{"measure":"dates","phases":[],"__proto__":{}}')]) s.refused({ phaseSet: bad }, 400, shape);
  for (const measure of [undefined, null, 'time', 'constructor', ['dates']]) s.refused({ phaseSet: { measure, phases: [] } }, 400, 'Phases are measured by one of dates, goals, progress, parallel.');
  const thirteen = Array.from({ length: 13 }, (_, i) => ({ id: `p${i}`, label: `P${i}` }));
  for (const phases of [undefined, null, {}, 'x', { length: 1 }, thirteen]) s.refused({ phaseSet: { measure: 'dates', phases } }, 400, 'Send at most 12 phases, as a list.');
  for (const p of [null, 'x', [], 7]) s.refused({ phaseSet: { measure: 'dates', phases: [p] } }, 400, 'Phase 1 must have an id and a label.');
  const badId = 'Phase 1 needs an id of at most 32 lowercase letters, digits and dashes, starting with a letter.';
  for (const id of ['', ' ', 'Booking', '9a', '-a', 'a b', 'a/b', '../a', '__proto__', 'a\u0000', 'é', 'a'.repeat(33), 'a'.repeat(100000), null, 5, {}, ['a']]) s.refused(one({ id }), 400, badId);
  const badName = 'Phase 1 needs a name of 1 to 40 plain characters.';
  for (const label of ['', '   ', 'n'.repeat(41), 'n'.repeat(100000), '<b>x</b>', 'a\nb', 'a\u202eb', 'a\u200bb', null, undefined, 5, {}, ['a']]) s.refused(one({ label }), 400, badName);
  for (const icon of ['', 'no-such-icon', '../flag', 'FLAG', null, 5, {}]) s.refused(one({ icon }), 400, `Phase 1: there is no icon called "${String(icon).slice(0, 40)}".`);
  for (const color of ['red', '#fff', '#12345', '#1234567', 'url(x)', null, 5, {}]) s.refused(one({ color }), 400, 'Phase 1: pick a colour, such as #00796b.');
  for (const main of [false, 'true', 1, null]) s.refused(one({ main }), 400, 'Phase 1: "main" is true or left out.');
  s.refused(one({ named: 4 }), 400, 'Phase 1: "named" is not a phase field.');
  s.refused({ phaseSet: { measure: 'dates', phases: [{ id: 'x', label: 'X' }, { id: 'x', label: 'Y' }] } }, 400, 'The phase id "x" is listed twice.');
  s.refused({ phaseSet: { measure: 'dates', phases: [{ id: 'x', label: 'X', main: true }, { id: 'y', label: 'Y', main: true }] } }, 400, 'Only one phase can be the main one.');
  for (const off of ['true', 1, null, {}]) s.refused({ phasesOff: off }, 400, 'phasesOff is true or false.');
  // Names on Object's own members are names like any other.
  s.save({ phaseSet: { measure: 'progress', phases: [{ id: 'constructor', label: 'constructor' }, { id: 'tostring', label: 'toString' }] } });
  s.store.setPhaseDone(s.id, 'constructor', true);
  assert.deepEqual([ids(s.look().phases), s.raw().phaseDone], ['constructor tostring', { constructor: true }]);
  // Exactly twelve is fine.
  s.save({ phaseSet: { measure: 'progress', phases: thirteen.slice(1) } });
  assert.equal(s.look().phases.length, 12);
});

await test('the dates are checked against the set being saved, together or alone', () => {
  const s = fresh();
  s.save({ phases: { booking: { start: '2099-01-10' }, trip: { start: '2099-02-01', end: '2099-02-05' } } });
  const whole = s.set();
  const moved = { measure: 'dates', phases: [whole.phases[0], whole.phases[2], whole.phases[1]] };
  // Alone: the stored dates no longer go in that order.
  s.refused({ phaseSet: moved }, 400, 'Booking must start after Trip ends, 2099-02-05.');
  // Together: the new dates are read against the new set, and a bad one refuses both.
  s.refused({ phaseSet: moved, phases: { trip: { start: '2099-02-01' }, booking: { start: '2099-01-01' } } }, 400, 'Booking must start after Trip starts, 2099-02-01.');
  s.refused({ phaseSet: moved, phases: { nope: { start: '2099-02-01' } } }, 400, 'There is no phase called "nope".');
  s.refused({ phaseSet: { ...moved, measure: 'x' }, phases: null }, 400, 'Phases are measured by one of dates, goals, progress, parallel.');
  s.save({ phaseSet: moved, phases: { trip: { start: '2099-02-01', end: '2099-02-05' }, booking: { start: '2099-02-06' } } });
  assert.deepEqual([ids(s.look().phases), s.raw().phases.booking], ['planning trip booking', { start: '2099-02-06' }]);
  // Side by side bars overlap; going back to phases in order is refused until the dates fit.
  s.save({ phaseSet: { ...moved, measure: 'parallel' }, phases: { planning: { start: '2099-01-01', end: '2099-03-01' }, trip: { start: '2099-02-01', end: '2099-02-05' } } });
  s.refused({ phaseSet: moved }, 400, 'Only Trip, the main phase, and the last phase have an end.');
});

await test('the template changes: `template` alone keeps the space\'s own set, `phaseSet: null` takes the new one\'s', () => {
  const s = fresh();
  s.save({ phases: { planning: { start: '2099-01-01' }, booking: { start: '2099-01-10' }, trip: { start: '2099-02-01', end: '2099-02-05' } } });
  const own = without(s.set(), 'trip');
  own.phases[0].label = 'Thinking';
  own.phases.push({ id: 'visa', label: 'Visa', color: '#abcdef' });
  s.save({ phaseSet: own });
  const dates = structuredClone(s.raw().phases);
  s.save({ template: 'project' });
  assert.deepEqual([s.raw().template, s.raw().phaseSet, s.raw().phases], ['project', own, dates], 'keep: only the words and names change');
  assert.deepEqual(s.raw().phasesGone, [{ id: 'trip', label: 'Trip' }]);
  s.save({ template: 'travel', phaseSet: null, phasesOff: true });
  assert.deepEqual([s.raw().template, 'phaseSet' in s.raw(), s.raw().phasesOff], ['travel', false, true]);
  s.save({ template: 'project', phaseSet: null });
  assert.equal(s.raw().phasesOff, true, 'the switch stays as it was');
  s.save({ phasesOff: false });
  assert.deepEqual([ids(s.look().phases), s.look().phaseMeasure, s.raw().phases], ['planning build', 'goals', dates], 'the new template\'s, dates kept');
  assert.deepEqual(s.raw().phasesGone.map((g) => g.id), ['booking', 'trip', 'visa']);
  s.refused({ template: 'nope', phaseSet: null }, 400, 'There is no template called nope.');
  // A set sent with a new template is compared with that template's.
  s.save({ template: 'travel', phaseSet: { measure: 'dates', phases: P.cleanPhases(TRIP.phases).map(({ main, ...p }) => ({ ...p, ...(main ? { main } : {}) })) } });
  assert.equal('phaseSet' in s.raw(), false);
  // A template the server no longer has gives no phases; the space's own set stays.
  s.save({ phaseSet: own }, {});
  s.store.templateById = () => null;
  assert.equal(ids(s.look().phases), 'planning booking visa');
});

await test('hidden: no phases for anyone, nothing lost, dates and Done switches not taken, and back again', () => {
  const s = fresh();
  s.save({ phaseSet: { ...s.set(), measure: 'progress' }, phases: { trip: { start: '2099-02-01', end: '2099-02-05' } } });
  s.store.setPhaseDone(s.id, 'planning', true);
  s.save({ phaseSet: without(s.set(), 'booking') });
  const before = structuredClone(s.raw());
  const lookBefore = JSON.stringify(s.look());
  s.save({ phasesOff: true });
  assert.deepEqual([s.look().phases, s.look().phaseMeasure, s.store.phasesInForce(s.id)], [[], 'dates', { measure: 'dates', phases: [], gone: [] }]);
  const off = 'Phases are off in this space. Turn them on in Configuration.';
  s.refused({ phases: { trip: { start: '2099-03-01' } } }, 409, off);
  s.refused({ phases: null }, 409, off);
  s.refused({ phases: {}, phaseSet: null }, 409, off);
  const held = JSON.stringify(s.raw());
  assert.throws(() => s.store.setPhaseDone(s.id, 'planning', false), { status: 409, message: off });
  assert.equal(JSON.stringify(s.raw()), held);
  s.save({ phasesOff: true, description: '' });
  s.save({ phasesOff: false });
  assert.deepEqual(s.raw(), before, 'the set, the dates, the Done switches and the names are as they were');
  assert.equal(JSON.stringify(s.look()), lookBefore);
  // Turned on with dates in the same save, and off with them: both are taken.
  s.save({ phasesOff: true, phases: { trip: { start: '2099-04-01' } } });
  assert.deepEqual(s.raw().phases, { trip: { start: '2099-04-01' } });
  s.save({ phasesOff: false, phases: { trip: { start: '2099-05-01' } } });
  assert.deepEqual([s.raw().phases, 'phasesOff' in s.raw()], [{ trip: { start: '2099-05-01' } }, false]);
});

await test(`at most ${MAX_GONE} names are remembered, the newest first; one pushed off takes its dates and Done switch along`, () => {
  const s = fresh();
  for (let i = 0; i < MAX_GONE + 5; i += 1) {
    const id = `p${i}`;
    s.save({ phaseSet: { measure: 'progress', phases: [{ id: 'keep', label: 'Keep' }, { id, label: `P ${i}` }] }, phases: { [id]: { start: '2099-01-01' } } });
    s.store.setPhaseDone(s.id, id, true);
  }
  const { phasesGone, phases, phaseDone } = s.raw();
  assert.equal(phasesGone.length, MAX_GONE);
  assert.deepEqual([phasesGone[0].id, phasesGone.at(-1).id], [`p${MAX_GONE + 3}`, 'p4']);
  assert.deepEqual([Object.keys(phases).length, Object.hasOwn(phases, 'p3'), Object.hasOwn(phases, 'p4')], [MAX_GONE + 1, false, true]);
  assert.deepEqual([Object.hasOwn(phaseDone, 'p3'), Object.hasOwn(phaseDone, 'p4')], [false, true]);
});

await test('a stored file is read leniently, and what is good is kept as it is', () => {
  const s = fresh();
  const read = (extra) => s.store.sanitizeSpace({ id: 'abcd1234', name: 'X', ...extra });
  const good = { measure: 'goals', phases: [{ id: 'a', label: 'A', main: true, icon: 'flag', color: '#112233' }] };
  assert.deepEqual([read({ phaseSet: good }).phaseSet, read({ phasesOff: true }).phasesOff, read({ phasesGone: [{ id: 'a', label: 'A' }] }).phasesGone], [good, true, [{ id: 'a', label: 'A' }]]);
  assert.deepEqual(read({ phaseSet: { measure: 'dates', phases: [] } }).phaseSet, { measure: 'dates', phases: [] });
  for (const bad of [null, 'x', [], {}, { phases: 'x' }]) assert.equal('phaseSet' in read({ phaseSet: bad }), false);
  const mended = read({ phaseSet: { measure: 'x', phases: [null, { id: 'BAD', label: 'x' }, { id: 'a', label: '<b>' }, { id: 'a', label: 'A', main: true, color: 'red', icon: '../x', more: 1 }, { id: 'a', label: 'Twice' }, { id: 'b', label: 'B', main: true }] } }).phaseSet;
  assert.deepEqual(mended, { measure: 'dates', phases: [{ id: 'a', label: 'A', main: true, color: P.COLORS[0] }, { id: 'b', label: 'B', color: P.COLORS[1] }] });
  assert.equal(read({ phaseSet: { measure: 'dates', phases: Array.from({ length: 500 }, (_, i) => ({ id: `p${i}`, label: 'P' })) } }).phaseSet.phases.length, 12);
  assert.equal(read({ phasesGone: Array.from({ length: 500 }, (_, i) => ({ id: `p${i}`, label: 'P' })) }).phasesGone.length, MAX_GONE);
  for (const off of [false, 'true', 1]) assert.equal('phasesOff' in read({ phasesOff: off }), false);
});

// --- the routes -----------------------------------------------------------------------------------------------------

const servers = [];
const TRAVEL_NAME = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', 'travel.json'), 'utf8')).name;
async function startServer(dataDir) {
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, TZ: 'UTC', BASE_DOMAIN: 'localhost', ADMIN_LOGIN: 'boss', ADMIN_PASSWORD: 'host-password-1', AGENT_TOKENS: 'true', AGENT_SETUP: 'true' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const server = { child, out: '', port: 0 };
  child.stdout.on('data', (d) => { server.out += d; });
  child.stderr.on('data', (d) => { server.out += d; });
  servers.push(server);
  server.port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${server.out}`)); }, 25000);
    const onData = () => { const m = /listening on :(\d+)/.exec(server.out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${server.out}`)); });
  });
  server.stop = () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
  return server;
}
let server = null;
function call(host, method, urlPath, { body, cookie, token, raw } = {}) {
  const payload = raw || (body === undefined ? null : Buffer.from(JSON.stringify(body)));
  const headers = { host: `${host}.localhost:${server.port}`, accept: 'application/json' };
  if (payload) { headers['content-type'] = raw ? 'application/zip' : 'application/json'; headers['content-length'] = payload.length; }
  if (cookie) headers.cookie = cookie;
  if (token) headers.authorization = `Bearer ${token}`;
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: urlPath, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const bytes = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(bytes.toString('utf8')); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, json, bytes, text: bytes.toString('utf8'), headers: res.headers });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
const ok = (r, what, status = 200) => { assert.equal(r.status, status, `${what}: ${r.status} ${r.text.slice(0, 300)}`); return r.json; };
const refusal = (r) => [r.status, r.json?.error];
const signIn = async (host, login, password) => {
  const r = await call(host, 'POST', host === 'admin' ? '/api/host/login' : '/api/login', { body: { login, password } });
  ok(r, `${login} signs in at ${host}`);
  return [].concat(r.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
};

try {
  server = await startServer(path.join(base, 'hosted'));
  const boss = await signIn('admin', 'boss', 'host-password-1');
  for (const slug of ['acme', 'beta']) ok(await call('admin', 'POST', '/api/host/environments', { cookie: boss, body: { slug, name: slug, template: 'travel', owner: { login: 'owner', password: 'owner-password-1' } } }), `${slug} made`, 201);
  const cookie = { acme: await signIn('acme', 'owner', 'owner-password-1'), beta: await signIn('beta', 'owner', 'owner-password-1') };
  const owner = (method, url, body) => call('acme', method, url, { cookie: cookie.acme, body });
  const person = async (login, displayName) => {
    const user = ok(await owner('POST', '/api/users', { login, displayName, role: 'member', password: `${login}-password-1` }), login, 201).user;
    const jar = await signIn('acme', login, `${login}-password-1`);
    ok(await call('acme', 'POST', '/api/me/birth-date', { cookie: jar, body: { born: '1990-05-01' } }), `${login}'s birth date`); // a hosted server asks it first
    return { key: user.key, as: (method, url, body) => call('acme', method, url, { cookie: jar, body }) };
  };
  const mia = await person('mia', 'Mia'); // a member
  const mo = await person('mo', 'Mo'); // moderates the space
  const max = await person('max', 'Max'); // moderates another one only
  const ola = await person('ola', 'Ola'); // in neither
  ok(await owner('PATCH', '/api/settings', { agents: true, setupAgents: true }), 'agents on');
  const agentOf = async (extra) => {
    const user = ok(await owner('POST', '/api/users', { agent: true, ...extra }), 'an agent', 201).user;
    const { token } = ok(await owner('POST', `/api/users/${user.key}/token`), 'its token', 201);
    return { key: user.key, as: (method, url, body) => call('acme', method, url, { token, body }) };
  };
  const agent = await agentOf({});
  const setup = await agentOf({ kind: 'setup' });
  const space = ok(await owner('POST', '/api/spaces', { name: 'Rome', members: [mia.key, mo.key, max.key, agent.key], starter: false }), 'the space').space;
  const other = ok(await owner('POST', '/api/spaces', { name: 'Oslo', members: [mia.key, max.key], starter: false }), 'another').space;
  ok(await owner('PATCH', `/api/users/${mo.key}/spaces/${space.id}`, { level: 'moderator' }), 'Mo moderates it');
  ok(await owner('PATCH', `/api/users/${max.key}/spaces/${other.id}`, { level: 'moderator' }), 'Max moderates the other');
  const installed = await owner('POST', '/api/modules/bundled/todo/install', {});
  assert.ok([201, 409].includes(installed.status), installed.text);
  ok(await owner('PATCH', '/api/modules/todo', { enabled: true }), 'To-do on');
  const url = `/api/spaces/${space.id}`;
  const stored = (slug = 'acme', id = space.id) => {
    const file = path.join(base, 'hosted', 'environments', slug, 'app.json');
    return JSON.parse(fs.readFileSync(file, 'utf8')).spaces.find((s) => s.id === id);
  };
  const setupOf = async (who = owner) => ok(await who('GET', url), 'Set up\'s read').phaseSetup;
  const asSent = ({ named, ...p }) => p;
  const task = async (id, value) => ok(await owner('PUT', `/api/modules/todo/data/${encodeURIComponent(`task:${id}`)}?scope=space&space=${space.id}`, { value }), `task ${id}`);
  const context = async (who) => ok(await who('GET', `/api/modules/todo/context?scope=space&space=${space.id}`), 'the context');
  const presence = async (who) => ok(await who('GET', '/api/presence'), 'presence').spaces.find((s) => s.id === space.id);
  const guestToken = ok(await owner('POST', `${url}/guest-link`, {}), 'a guest link').space.guestToken;
  const guest = (method, at, body) => call('acme', method, `${at}${at.includes('?') ? '&' : '?'}guest=${guestToken}`, { body });

  await test('Set up\'s read: the set, whose it is, the template\'s, for the owner and the moderator, and nobody else', async () => {
    const got = await setupOf();
    assert.deepEqual([got.own, got.off, got.measure, got.gone, got.taken, got.template.name, got.template.measure], [false, false, 'dates', [], [], TRAVEL_NAME, 'dates']);
    assert.deepEqual(got.phases.map(asSent), got.template.phases);
    assert.equal(got.phases.every((p) => /^#[0-9a-f]{6}$/.test(p.color) && p.named === 0), true);
    assert.equal(ids(got.phases), 'planning booking pre-trip trip post-trip');
    assert.deepEqual(await setupOf(mo.as), got, 'the moderator reads the same');
    for (const who of [mia.as, max.as]) assert.deepEqual(refusal(await who('GET', url)), [403, 'owners only']);
    assert.equal((await ola.as('GET', url)).status, 404);
    assert.equal((await guest('GET', url)).status, 401);
    for (const who of [agent.as, setup.as]) assert.equal((await who('GET', url)).status, 403);
  });

  await test('who may change the set or the switch: the owner and this space\'s moderator', async () => {
    const before = JSON.stringify(stored());
    for (const body of [{ phasesOff: true }, { phaseSet: { measure: 'dates', phases: [] } }, { phaseSet: null }]) {
      assert.deepEqual(refusal(await mia.as('PATCH', url, body)), [403, 'owners only'], 'a member');
      assert.deepEqual(refusal(await max.as('PATCH', url, body)), [403, 'owners only'], 'a moderator of another space');
      assert.equal((await ola.as('PATCH', url, body)).status, 404, 'someone in neither');
      assert.equal((await guest('PATCH', url, body)).status, 401, 'a guest');
      assert.equal((await call('acme', 'PATCH', url, { body })).status, 401, 'nobody');
      assert.equal((await agent.as('PATCH', url, body)).status, 403, 'an agent');
      assert.equal((await setup.as('PATCH', url, body)).status, 403, 'a set-up agent');
      assert.notEqual((await setup.as('PATCH', `/api/agent${url.slice(4)}`, body)).status, 200, 'a set-up agent on its own route');
      assert.equal((await call('beta', 'PATCH', url, { cookie: cookie.beta, body })).status, 404, 'another environment\'s owner');
      assert.equal((await call('beta', 'PATCH', url, { cookie: cookie.acme, body })).status, 401, 'this owner\'s session at another environment');
    }
    assert.deepEqual(refusal(await mo.as('PATCH', url, { phaseSet: null, template: 'project' })), [403, 'owners only'], 'the template is not the moderator\'s');
    assert.deepEqual(refusal(await mo.as('PATCH', url, { phaseSet: null, phasesGone: [] })), [403, 'owners only']);
    ok(await owner('PATCH', url, { phasesGone: [{ id: 'evil', label: 'Evil' }] }), 'phasesGone is not a field');
    assert.equal(JSON.stringify(stored()), before, 'nothing changed');
    ok(await mo.as('PATCH', url, { phasesOff: true }), 'the moderator hides');
    ok(await mo.as('PATCH', url, { phasesOff: false }), 'and shows');
    assert.equal(JSON.stringify(stored()), before);
  });

  let set = null;
  await test('a set of its own: every reader reads it, a removed phase is told by name with its work, and the stamp changes', async () => {
    await task('t1', { title: 'Book the hotel', phase: 'booking', done: false });
    await task('t2', { title: 'Book the train', phase: 'booking', done: true });
    await task('t3', { title: 'Pack', phase: 'pre-trip', done: false });
    const was = await setupOf();
    assert.deepEqual(was.phases.map((p) => p.named), [0, 2, 1, 0, 0]);
    const stamp = (await presence(mia.as)).phaseStamp;
    assert.match(stamp, /^[0-9a-f]{16}$/);
    ok(await owner('PATCH', url, { phases: { booking: { start: '2099-01-10' }, trip: { start: '2099-02-01', end: '2099-02-05' } } }), 'dates');
    assert.equal((await presence(mia.as)).phaseStamp, stamp, 'dates are not the set');
    set = { measure: 'goals', phases: was.phases.map(asSent).filter((p) => p.id !== 'booking').map((p) => (p.id === 'trip' ? { ...p, label: 'City break' } : p)) };
    const answered = ok(await mo.as('PATCH', url, { phaseSet: set }), 'the moderator saves a set').space;
    assert.deepEqual(answered.phaseSet, set);
    const got = await setupOf();
    assert.deepEqual([got.own, got.measure, got.phases.map(asSent), got.gone, got.taken, ids(got.template.phases)], [true, 'goals', set.phases, [{ id: 'booking', label: 'Booking', named: 2 }], [], ids(was.phases)]);
    const gone = [{ id: 'booking', label: 'Booking' }];
    for (const [name, who] of [['a member', mia.as], ['a guest', guest], ['an agent', agent.as]]) {
      if (name !== 'an agent') {
        const look = ok(await who('GET', `${url}/look`), name).look;
        assert.deepEqual([look.phases, look.phaseMeasure], [set.phases, 'goals'], name);
        const states = ok(await who('GET', `${url}/phases`), name);
        assert.deepEqual([states.measure, states.phases.map((p) => p.label), states.gone], ['goals', ['Planning', 'Pre-Trip', 'City break', 'Post-Trip'], gone], name);
        assert.deepEqual(states.phases[1].work, { done: 0, total: 1 });
        assert.equal(states.phases.some((p) => p.work && p.work.total === 2), false, 'the removed phase\'s work counts nowhere');
      }
      if (name === 'a guest') continue;
      const ctx = await context(who);
      assert.deepEqual([ids(ctx.phases), ctx.phaseMeasure, ctx.gone, ctx.space.phases], [ids(set.phases), 'goals', gone, { trip: { start: '2099-02-01', end: '2099-02-05' } }], `${name}: only the dates of phases it shows`);
    }
    const here = await presence(mia.as);
    assert.notEqual(here.phaseStamp, stamp);
    assert.deepEqual([(await presence(owner)).phaseStamp, (await presence(guest)).phaseStamp], [here.phaseStamp, here.phaseStamp], 'one stamp for everyone');
    for (const k of ['phaseSet', 'phasesOff', 'phasesGone']) assert.equal(k in here, false, `presence does not tell ${k}`);
    // The other space, on the same template, is as it was.
    assert.deepEqual([ids(ok(await mia.as('GET', `/api/spaces/${other.id}/look`), 'the other').look.phases), 'phaseSet' in stored('acme', other.id)], [ids(was.phases), false]);
  });

  await test('refusals over the wire: a sentence, and nothing changed', async () => {
    const before = JSON.stringify(stored());
    const send = async (phaseSet) => refusal(await mo.as('PATCH', url, { phaseSet }));
    const add = (p) => ({ ...set, phases: [...set.phases, { id: 'new', label: 'New', ...p }] });
    await task('t4', { title: 'Old thing', phase: 'visa', done: false });
    assert.deepEqual((await setupOf()).taken, ['visa'], 'an id only work names');
    assert.deepEqual(await send(add({ id: 'visa', label: 'Visa' })), [400, '"visa" is the id of an earlier phase here. Give Visa another.']);
    assert.deepEqual(await send(add({ id: 'trip' })), [400, 'The phase id "trip" is listed twice.']);
    assert.deepEqual(await send(add({ id: 'x'.repeat(5000) })), [400, 'Phase 5 needs an id of at most 32 lowercase letters, digits and dashes, starting with a letter.']);
    assert.deepEqual(await send(add({ label: 'y'.repeat(5000) })), [400, 'Phase 5 needs a name of 1 to 40 plain characters.']);
    assert.deepEqual(await send({ ...set, phases: Array.from({ length: 13 }, (_, i) => ({ id: `p${i}`, label: 'P' })) }), [400, 'Send at most 12 phases, as a list.']);
    assert.deepEqual(refusal(await mo.as('PATCH', url, { phaseSet: set, phases: { booking: { start: 'soon' }, nope: {} } })), [400, 'There is no phase called "nope".']);
    assert.equal(JSON.stringify(stored()), before);
  });

  await test('two save at once: one whole set wins, and the other\'s phase is remembered, not lost', async () => {
    const mine = (id, label) => ({ phaseSet: { ...set, phases: [...set.phases, { id, label, color: '#101010' }] } });
    const many = await Promise.all(Array.from({ length: 12 }, (_, i) => (i % 2 ? mo.as : owner)('PATCH', url, mine(`new-${i}`, `New ${i}`))));
    for (const r of many) ok(r, 'a save');
    const now = stored();
    assert.equal(now.phaseSet.phases.length, set.phases.length + 1, 'one whole set');
    const last = now.phaseSet.phases.at(-1).id;
    assert.deepEqual([...now.phasesGone.map((g) => g.id).filter((id) => id.startsWith('new-')), last].sort(), many.map((_, i) => `new-${i}`).sort(), 'every other one is remembered');
    ok(await owner('PATCH', url, { phaseSet: set }), 'back to the set');
  });

  await test('hidden: nobody reads a phase, the dates and Done switches are refused, Set up still has it all, and it comes back', async () => {
    ok(await owner('PATCH', url, { phaseSet: { ...set, measure: 'progress' } }), 'by hand');
    ok(await mo.as('PUT', `${url}/phases/planning/done`, { done: true }), 'planning done');
    const before = stored();
    const statesBefore = ok(await mia.as('GET', `${url}/phases`), 'the states');
    const stamp = (await presence(mia.as)).phaseStamp;
    for (const at of [`${url}/dashboard`, '/api/today']) assert.equal(JSON.stringify(ok(await mia.as('GET', at), at)).includes('City break'), true, `${at}: phases now`);
    ok(await mo.as('PATCH', url, { phasesOff: true }), 'hidden');
    for (const who of [mia.as, guest, owner]) {
      assert.deepEqual([ok(await who('GET', `${url}/look`), 'look').look.phases, ok(await who('GET', `${url}/phases`), 'phases')], [[], { measure: 'dates', phases: [], gone: [] }]);
    }
    for (const who of [mia.as, agent.as]) {
      const ctx = await context(who);
      assert.deepEqual([ctx.phases, ctx.phaseMeasure, ctx.gone, ctx.space.phases], [[], 'dates', [], {}]);
    }
    for (const at of [`${url}/dashboard`, '/api/today']) assert.equal(JSON.stringify(ok(await mia.as('GET', at), at)).includes('City break'), false, `${at}: no phases`);
    const here = await presence(mia.as);
    assert.notEqual(here.phaseStamp, stamp);
    for (const k of ['phaseSet', 'phasesOff', 'phasesGone']) assert.equal(k in here, false, k);
    const off = [409, 'Phases are off in this trip. Turn them on in Configuration.'];
    assert.deepEqual(refusal(await mo.as('PATCH', url, { phases: { trip: { start: '2099-03-01' } } })), off);
    assert.deepEqual(refusal(await mo.as('PUT', `${url}/phases/planning/done`, { done: false })), off);
    assert.deepEqual(refusal(await mo.as('PUT', `${url}/phases/nope/done`, { done: false })), off);
    assert.deepEqual(refusal(await mia.as('PUT', `${url}/phases/planning/done`, { done: false })), [403, 'owners only'], 'who, first');
    assert.equal((await owner('POST', `${url}/phases/cover`, { day: '2099-02-08' })).status, 204, 'nothing to cover');
    const got = await setupOf(mo.as);
    assert.deepEqual([got.off, got.own, got.phases.map(asSent)], [true, true, set.phases]);
    ok(await mo.as('PATCH', url, { phasesOff: false }), 'shown');
    assert.deepEqual(stored(), before);
    assert.deepEqual(ok(await mia.as('GET', `${url}/phases`), 'the states'), statesBefore);
    assert.equal((await presence(mia.as)).phaseStamp, stamp, 'the same set, the same stamp');
  });

  await test('the template changes: keep, then use the new one\'s', async () => {
    ok(await owner('PATCH', url, { template: 'project' }), 'keep');
    assert.deepEqual([stored().template, stored().phaseSet.phases], ['project', set.phases]);
    ok(await owner('PATCH', url, { template: 'project', phaseSet: null }), 'use the template\'s');
    const got = await setupOf();
    assert.deepEqual([got.own, got.phases.map(asSent)], [false, got.template.phases]);
    assert.equal(set.phases.filter((p) => !got.phases.some((q) => q.id === p.id)).every((p) => got.gone.some((g) => g.id === p.id && g.label === p.label)), true, 'what left is remembered');
    ok(await owner('PATCH', url, { template: 'travel', phaseSet: set }), 'and back');
  });

  await test('an owner\'s copy, put back, has the set, the switch and the names', async () => {
    ok(await owner('PATCH', url, { phasesOff: true }), 'hidden');
    const before = stored();
    const copy = await call('acme', 'GET', '/api/environment/export', { cookie: cookie.acme });
    assert.equal(copy.status, 200, copy.text.slice(0, 200));
    ok(await owner('PATCH', url, { phasesOff: false, phaseSet: null, phases: null }), 'all of it undone');
    const put = await call('admin', 'POST', '/api/host/environments/acme/restore', { cookie: boss, raw: copy.bytes });
    assert.equal(put.status, 200, put.text.slice(0, 300));
    const after = stored();
    for (const k of ['phaseSet', 'phasesOff', 'phasesGone', 'phases', 'phaseDone']) assert.deepEqual(after[k], before[k], k);
    assert.deepEqual([before.phasesOff, before.phaseSet.phases.length, before.phasesGone.length > 0], [true, 4, true], 'and there was something to keep');
  });
} catch (err) {
  failed += 1;
  console.error(`check-space-phases: setting up: ${err.stack || err}`);
} finally {
  for (const s of servers) if (s.stop) await s.stop();
  fs.rmSync(base, { recursive: true, force: true });
}

if (failed) {
  console.error(`check-space-phases: ${failed} of ${n + failed} failed`);
  process.exit(1);
}
console.log(`check-space-phases: OK (${n} checks)`);
