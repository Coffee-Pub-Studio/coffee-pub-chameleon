#!/usr/bin/env node
/*
 * check-schedule-skipped-phases.mjs -- a phase the space has skipped is not offered (#1612), run in Node:
 *   - scPhaseOptions leaves a skipped phase out of the choices;
 *   - a skipped phase the work (or the filter) already holds stays, as "<label> (skipped)", so a save never drops it;
 *   - the page uses it in the editor, the Filters and the card, and the card still names a skipped phase.
 * Usage: node modules/schedule/test/check-schedule-skipped-phases.mjs. Exits 1 on any failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => fs.readFileSync(path.join(dir, ...p), 'utf8');
const { scPhaseOptions } = new Function(`${read('src', 'schedule-lib.js')}\nreturn { scPhaseOptions };`)();
const page = read('src', 'schedule.js');

let n = 0;
const fails = [];
const test = (name, fn) => { try { fn(); n += 1; } catch (err) { fails.push(`${name}: ${err.message}`); } };
const phases = [{ id: 'plan', label: 'Plan' }, { id: 'design', label: 'Design', skipped: true }, { id: 'build', label: 'Build' }];

test('a skipped phase is left out of the choices', () => {
  assert.deepEqual(scPhaseOptions(phases, ''), [{ id: 'plan', label: 'Plan' }, { id: 'build', label: 'Build' }]);
  assert.deepEqual(scPhaseOptions(phases, 'plan'), [{ id: 'plan', label: 'Plan' }, { id: 'build', label: 'Build' }], 'work in another phase does not bring it back');
});
test('a skipped phase the work already holds stays, marked, in its place', () => {
  assert.deepEqual(scPhaseOptions(phases, 'design'), [{ id: 'plan', label: 'Plan' }, { id: 'design', label: 'Design (skipped)' }, { id: 'build', label: 'Build' }]);
});
test('no phases, or odd input, gives no choices and never throws', () => {
  assert.deepEqual(scPhaseOptions([], ''), []);
  assert.deepEqual(scPhaseOptions(null, 'x'), []);
  assert.deepEqual(scPhaseOptions([null, { label: 'no id' }, { id: 'a', label: 'A' }], ''), [{ id: 'a', label: 'A' }]);
  assert.deepEqual(scPhaseOptions([{ id: 'a', label: 'A', skipped: true }], ''), [], 'every phase skipped: nothing to pick');
});
test('the page: the editor, the Filters and the card', () => {
  assert.match(page, /const phases = scPhaseOptions\(state\.phases, shown\.phase\);/, 'the editor offers the options, keeping the one the work holds');
  assert.match(page, /const phaseChoices = scPhaseOptions\(state\.phases, f\.phase\);/, 'the Filters offer them, keeping the one chosen');
  assert.match(page, /if \(ph\) parts\.push\(ph\.skipped \? `\$\{ph\.label\} \(skipped\)` : ph\.label\);/, 'a card still names a skipped phase');
  assert.doesNotMatch(page, /\.\.\.state\.phases\.map\(\(p\) => \(\{ id: p\.id, label: p\.label, count:/, 'the Filters no longer list every phase');
});

if (fails.length) { console.error(`check-schedule-skipped-phases: ${fails.length} failed\n  ${fails.join('\n  ')}`); process.exit(1); }
console.log(`check-schedule-skipped-phases: ${n} tests pass`);
