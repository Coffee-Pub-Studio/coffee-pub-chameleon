#!/usr/bin/env node
/*
 * check-schedule-skipped-phases.mjs -- Project reads the space's own phases through host.util.phaseChoices (plan-space-phases step 6):
 *   - the editor and the Filters take their choices from phaseChoices, keeping the phase the work (or the filter) holds;
 *   - with no choices (none, or hidden) the Phase field is hidden and a save keeps the phase the work had;
 *   - a row names the held phase from phaseChoices ("Booking (skipped)", "Booking (removed)"), nothing when hidden;
 *   - the page listens to `phaseStates` and to `phases` (a skip alone);
 *   - scPhaseOptions is gone.
 * Usage: node modules/schedule/test/check-schedule-skipped-phases.mjs. Exits 1 on any failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => fs.readFileSync(path.join(dir, ...p), 'utf8');
const page = read('src', 'schedule.js');
const lib = read('src', 'schedule-lib.js');

let n = 0;
const fails = [];
const test = (name, fn) => { try { fn(); n += 1; } catch (err) { fails.push(`${name}: ${err.message}`); } };

test('the editor takes its choices from phaseChoices with the held phase', () => {
  assert.match(page, /const phases = host\.util\.phaseChoices\(shown\.phase\);/);
  assert.match(page, /hide\(\$\('f-phase-field'\), !phases\);/, 'null choices hide the field');
  assert.match(page, /state\.editing\.phaseField = Boolean\(phases\);/);
});
test('a save keeps the stored phase when the field is not there', () => {
  assert.match(page, /phase: ed\.phaseField \? \$\('f-phase'\)\.value : \(ed\.phase \|\| ''\)/);
  assert.match(page, /order: shown\.order, phase: shown\.phase,/, 'the editing state holds the phase the work had');
});
test('the Filters take phaseChoices, and none means no filter', () => {
  assert.match(page, /const phaseChoices = host\.util\.phaseChoices\(f\.phase\);\s*(\/\/[^\n]*)?\n\s*if \(phaseChoices\) \{/);
});
test('a row names the held phase from phaseChoices', () => {
  assert.match(page, /const phaseWord = \(id\) => \{ const p = \(host\.util\.phaseChoices\(id\) \|\| \[\]\)\.find\(\(c\) => c\.id === id\);/);
  assert.match(page, /const ph = e\.phase && phaseWord\(e\.phase\);/);
});
test('the page listens to phaseStates and to phases', () => {
  assert.match(page, /host\.on\('phaseStates', \(\) => \{ takePhases\(\); redraw\(\); \}\);/);
  assert.match(page, /host\.on\('phases', \(\) => \{ takePhases\(\); redraw\(\); \}\);/);
});
test('scPhaseOptions is gone', () => {
  assert.doesNotMatch(lib, /scPhaseOptions/);
  assert.doesNotMatch(page, /scPhaseOptions/);
});

if (fails.length) { console.error(`check-schedule-skipped-phases: ${fails.length} failed\n  ${fails.join('\n  ')}`); process.exit(1); }
console.log(`check-schedule-skipped-phases: ${n} tests pass`);
