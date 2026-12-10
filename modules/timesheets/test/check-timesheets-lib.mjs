#!/usr/bin/env node
/*
 * check-timesheets-lib.mjs -- Timesheets' model (src/timesheets-lib.js): the How long field read as whole minutes ("1:30", "1.5",
 * "90m", a plain number) and refused in plain sentences (nothing, zero, below zero, over 24 hours, junk); totals in words
 * ("12 h 30 m"); the week (Monday to Sunday) across a month and a year boundary; Everyone's rows and totals; By task or phase;
 * the stored value; and the manifest's summary, which maps no `done` so phase pace never counts a time entry as work. Exits 1 on
 * failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const lib = new Function(`${read('../src/timesheets-lib.js')}\nreturn { parseDuration, minutesOfNumber, durationWords, durationField, weekStart, weekDays, addDays, weekOf, everyoneOf, byWork, sumMinutes, statusWords, cleanEntry, entryValue, entryTitle, dayIn, phaseIdOf };`)();
const manifest = JSON.parse(read('../module.json'));

let n = 0;
const test = (name, fn) => { try { fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); } };
const minutes = (t) => { const r = lib.parseDuration(t); assert.ok(!r.error, `${JSON.stringify(t)} read (${r.error})`); return r.minutes; };
const refused = (t) => { const r = lib.parseDuration(t); assert.ok(r.error, `${JSON.stringify(t)} refused`); return r.error; };

test('durations: the three forms the field names, and the rest it reads', () => {
  assert.equal(minutes('1:30'), 90);
  assert.equal(minutes('1.5'), 90);
  assert.equal(minutes('90m'), 90);
  assert.equal(minutes(' 1,5 '), 90, 'a decimal comma');
  assert.equal(minutes('0:45'), 45);
  assert.equal(minutes('90 min'), 90);
  assert.equal(minutes('45 minutes'), 45);
  assert.equal(minutes('2h'), 120);
  assert.equal(minutes('1h 30m'), 90);
  assert.equal(minutes('1h30'), 90);
  assert.equal(minutes('1 h 30 m'), 90);
  assert.equal(minutes('1.5h'), 90);
  assert.equal(minutes('.5'), 30);
  assert.equal(minutes('24:00'), 1440, 'a whole day is the most');
  assert.equal(minutes('0.01'), 1, 'rounded to the nearest minute, at least one');
  assert.equal(minutes('1.333'), 80);
});
test('durations: a plain whole number is hours up to 24, minutes above (it can\'t be hours on one day)', () => {
  assert.equal(minutes('2'), 120);
  assert.equal(minutes('24'), 1440);
  assert.equal(minutes('25'), 25);
  assert.equal(minutes('90'), 90);
  assert.equal(minutes('1440'), 1440);
});
test('durations: refused in plain sentences', () => {
  assert.equal(refused(''), 'Say how long. Write it as 1:30, 1.5 or 90m.');
  assert.equal(refused('   '), 'Say how long. Write it as 1:30, 1.5 or 90m.');
  assert.equal(refused('0'), 'A time entry is at least 1 minute.');
  assert.equal(refused('0:00'), 'A time entry is at least 1 minute.');
  assert.equal(refused('0m'), 'A time entry is at least 1 minute.');
  assert.equal(refused('0.001'), 'A time entry is at least 1 minute.');
  assert.equal(refused('-1'), 'A time entry can\'t be less than zero.');
  assert.equal(refused('-1:30'), 'A time entry can\'t be less than zero.');
  assert.equal(refused('24:01'), 'A time entry is at most 24 hours on one day.');
  assert.equal(refused('25h'), 'A time entry is at most 24 hours on one day.');
  assert.equal(refused('1441'), 'A time entry is at most 24 hours on one day.');
  assert.equal(refused('1441m'), 'A time entry is at most 24 hours on one day.');
  assert.equal(refused('1:75'), 'The minutes after the colon go up to 59. Write it as 1:30, 1.5 or 90m.');
  for (const junk of ['abc', '1:3', '1..5', '1.5.2', 'h', 'm', '1:30:00', 'two hours', '1h 75m', '1.5h 30m', '$5', '1e3']) assert.match(refused(junk), /^(That isn't a length of time|The minutes go up to 59)\. Write it as 1:30, 1\.5 or 90m\.$/, junk);
});
test('durations from a request: minutes or hours, the same limits', () => {
  assert.deepEqual(lib.minutesOfNumber(90, 'minutes'), { minutes: 90 });
  assert.deepEqual(lib.minutesOfNumber(1.5, 'hours'), { minutes: 90 });
  assert.deepEqual(lib.minutesOfNumber(0, 'minutes'), { error: 'A time entry is at least 1 minute.' });
  assert.deepEqual(lib.minutesOfNumber(-2, 'hours'), { error: 'A time entry can\'t be less than zero.' });
  assert.deepEqual(lib.minutesOfNumber(25, 'hours'), { error: 'A time entry is at most 24 hours on one day.' });
  assert.deepEqual(lib.minutesOfNumber('90', 'minutes'), { error: 'Give the minutes as a number, such as 90.' });
});
test('totals in words', () => {
  assert.equal(lib.durationWords(750), '12 h 30 m');
  assert.equal(lib.durationWords(180), '3 h');
  assert.equal(lib.durationWords(45), '45 m');
  assert.equal(lib.durationWords(0), '0 m');
  assert.equal(lib.durationWords(3000), '50 h', 'a total goes past a day');
  assert.equal(lib.durationField(90), '1:30');
  assert.equal(lib.durationField(5), '0:05');
  assert.equal(lib.sumMinutes([{ minutes: 90 }, { minutes: 45 }, { minutes: 615 }]), 750);
  assert.equal(lib.durationWords(lib.sumMinutes([{ minutes: 90 }, { minutes: 45 }, { minutes: 615 }])), '12 h 30 m');
});

const E = (id, day, m, byKey = 'u-ana', extra = {}) => ({ id, day, minutes: m, note: '', billable: false, title: '', ref: null, phase: '', byKey, by: '', ...extra });
test('the week: Monday to Sunday, across a month and a year boundary', () => {
  assert.equal(lib.weekStart('2027-01-01'), '2026-12-28', 'a Friday on New Year\'s Day: the week began in December');
  assert.equal(lib.weekStart('2026-12-28'), '2026-12-28', 'a Monday is its own start');
  assert.equal(lib.weekStart('2027-01-03'), '2026-12-28', 'a Sunday ends the week');
  assert.equal(lib.weekStart('2027-01-04'), '2027-01-04');
  assert.equal(lib.weekStart('2026-03-01'), '2026-02-23', 'across the end of February');
  assert.equal(lib.weekStart('2028-03-01'), '2028-02-28', 'in a leap year');
  assert.deepEqual(lib.weekDays('2026-12-28'), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  assert.equal(lib.addDays('2026-12-28', -7), '2026-12-21');
  const entries = [E('a', '2026-12-27', 60), E('b', '2026-12-28', 30), E('c', '2026-12-31', 90), E('d', '2027-01-01', 45), E('e', '2027-01-01', 15, 'u-bo'), E('f', '2027-01-03', 120), E('g', '2027-01-04', 600)];
  const w = lib.weekOf(entries, '2026-12-28', 'u-ana');
  assert.equal(w.end, '2027-01-03');
  assert.deepEqual(w.days.map((d) => d.minutes), [30, 0, 0, 90, 45, 0, 120], 'only Ana\'s, only that week');
  assert.deepEqual(w.days[4].entries.map((e) => e.id), ['d']);
  assert.equal(w.minutes, 285);
});
test('Everyone: a row per person who logged, people in their order, each day\'s total and the week\'s', () => {
  const entries = [E('a', '2026-12-28', 30, 'u-bo'), E('b', '2026-12-28', 60), E('c', '2027-01-02', 90, 'u-gone'), E('d', '2027-01-02', 15), E('x', '2027-01-05', 999)];
  const w = lib.everyoneOf(entries, '2026-12-28', [{ key: 'u-ana', name: 'Ana' }, { key: 'u-bo', name: 'Bo' }]);
  assert.deepEqual(w.rows.map((r) => r.key), ['u-ana', 'u-bo', 'u-gone'], 'someone who left comes last');
  assert.deepEqual(w.rows[0].days, [60, 0, 0, 0, 0, 15, 0]);
  assert.equal(w.rows[0].minutes, 75);
  assert.deepEqual(w.dayTotals, [90, 0, 0, 0, 0, 105, 0]);
  assert.equal(w.minutes, 195);
  assert.equal(lib.everyoneOf([], '2026-12-28', []).rows.length, 0);
});
test('By task or phase: tasks first, then phases, then neither; biggest first; newest day first in each', () => {
  const task = { module: 'todo', kind: 'task', id: 't1', scope: 'space', space: 's1' };
  const other = { module: 'schedule', kind: 'plan', id: 'p1', scope: 'space', space: 's1' };
  const key = (r) => [r.module, r.kind, r.id, r.scope, r.space || ''].join('|');
  const groups = lib.byWork([E('a', '2027-01-01', 30, 'u-ana', { ref: task }), E('b', '2027-01-03', 30, 'u-bo', { ref: task, phase: 'build' }), E('c', '2027-01-02', 120, 'u-ana', { ref: other }), E('d', '2027-01-02', 20, 'u-ana', { phase: 'build' }), E('e', '2027-01-02', 600)], key);
  assert.deepEqual(groups.map((g) => [g.id.split('|')[0], g.minutes]), [['ref:schedule', 120], ['ref:todo', 60], ['phase:build', 20], ['none', 600]]);
  assert.deepEqual(groups[1].entries.map((e) => e.id), ['b', 'a']);
});
test('the status line', () => {
  const entries = [E('a', '2027-01-01', 210), E('b', '2026-12-29', 540), E('c', '2027-01-01', 60, 'u-bo')];
  assert.equal(lib.statusWords(entries, 'u-ana', '2027-01-01'), '3 h 30 m today · 12 h 30 m this week');
  assert.equal(lib.statusWords(entries, 'u-ana', '2027-01-02'), '12 h 30 m this week');
  assert.equal(lib.statusWords(entries, 'u-ana', '2027-01-04'), 'No time logged this week.');
});
test('the stored value: cleaned, read back, and nothing for what is empty', () => {
  const v = lib.entryValue({ day: '2027-01-01', minutes: 90, note: 'Sketches\nand more', billable: true, title: lib.entryTitle('Sketches\nand more', 'Draw', 90), ref: null, phase: '', byKey: 'u-ana', by: 'Ana' });
  assert.deepEqual(v, { day: '2027-01-01', minutes: 90, note: 'Sketches\nand more', billable: true, title: 'Sketches', byKey: 'u-ana', by: 'Ana' });
  assert.equal(lib.entryTitle('', 'Draw the map', 90), 'Draw the map', 'no note: the task\'s title');
  assert.equal(lib.entryTitle('', '', 90), '1 h 30 m', 'neither: how long');
  assert.equal(lib.cleanEntry('x', { day: '2027-02-30', minutes: 10 }), null, 'not a day');
  assert.equal(lib.cleanEntry('x', { day: '2027-01-01', minutes: 0 }), null);
  assert.equal(lib.cleanEntry('x', { day: '2027-01-01', minutes: 1441 }), null);
  assert.equal(lib.cleanEntry('x', { day: '2027-01-01', minutes: 1.5 }), null, 'whole minutes only');
  assert.equal(lib.cleanEntry('x', { day: '2027-01-01', minutes: 30, billable: 'yes' }).billable, false);
});
test('a phase by its id or its name', () => {
  const phases = [{ id: 'build', label: 'Build' }, { id: 'ship', label: 'Ship it' }];
  assert.equal(lib.phaseIdOf('ship it', phases), 'ship');
  assert.equal(lib.phaseIdOf('BUILD', phases), 'build');
  assert.throws(() => lib.phaseIdOf('Test', phases), /^Error: There is no phase called "Test" \(the phases are Build, Ship it\)\.$/);
  assert.throws(() => lib.phaseIdOf('Test', []), /^Error: There are no phases here\.$/);
});
test('today in a time zone', () => {
  const at = Date.UTC(2026, 11, 31, 23, 30);
  assert.equal(lib.dayIn('UTC', at), '2026-12-31');
  assert.equal(lib.dayIn('Europe/Berlin', at), '2027-01-01');
  assert.equal(lib.dayIn('America/Los_Angeles', at), '2026-12-31');
});
test('the manifest: the summary for refs maps no done; minutes, billable and person are mapped', () => {
  const time = manifest.refs.produces.find((p) => p.kind === 'time');
  assert.ok(time && time.backlinks === true, 'time entries show what links to them (an invoice)');
  assert.equal('done' in time.summary, false, 'no done: phase pace never counts a time entry as work');
  assert.deepEqual(time.summary, { title: 'title', when: 'day', minutes: 'minutes', billable: 'billable', person: 'byKey', phase: 'phase' });
  assert.deepEqual(manifest.permissions.map((p) => [p.key, p.label, p.default.member, p.default.moderator, p.default.guest]), [
    ['view', 'See hours', true, true, false],
    ['edit', 'Log your own hours', true, true, false],
    ['manage_any', 'Change anyone\'s hours', false, true, false],
  ]);
  // The code and markup without their comments (which say what the module leaves out).
  const bare = (t) => t.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/ \/\/ .*$/gm, '');
  const words = [read('../src/timesheets.html'), read('../src/timesheets.js'), read('../src/timesheets-lib.js'), read('../src/timesheets-lib-actions.js')].map(bare).concat(JSON.stringify(manifest)).join('\n');
  assert.doesNotMatch(words, /invoices['"]|\bmoney\b|\bclients?\b/i, 'works alone: names no money, no clients and no Invoices module');
});

if (!process.exitCode) console.log(`check-timesheets-lib: OK (${n} tests)`);
