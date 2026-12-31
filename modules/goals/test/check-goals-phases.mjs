#!/usr/bin/env node
/*
 * check-goals-phases.mjs -- a goal's phase and the space's own phases (plan-space-phases.md, step 5): the form saves the phase a
 * goal holds when it is removed or skipped or the phases are hidden (phaseToSave), a row's label comes from host.util.phaseChoices
 * (phaseLabel), and src/goals.js uses phaseChoices, listens to 'phases' and 'phaseStates' and keeps no list of its own.
 * No page, no host, no network. Usage: node modules/goals/test/check-goals-phases.mjs. Exits 1 on any failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const MOD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const L = vm.runInNewContext(`${fs.readFileSync(path.join(MOD, 'src', 'goals-lib.js'), 'utf8')}\nGoalsLib`, {});
const page = fs.readFileSync(path.join(MOD, 'src', 'goals.js'), 'utf8');

let n = 0;
let failed = 0;
const test = (name, fn) => { try { fn(); n += 1; } catch (err) { failed += 1; console.error(`check-goals-phases: ${name}: ${err.stack || err.message}`); } };

const choices = [{ id: 'plan', label: 'Planning' }, { id: 'book', label: 'Booking (skipped)' }, { id: 'old', label: 'Old (removed)' }];

test('a removed phase keeps its id on save', () => assert.equal(L.phaseToSave(choices, 'old', 'old'), 'old'));
test('a skipped phase keeps its id on save', () => assert.equal(L.phaseToSave(choices, 'book', 'book'), 'book'));
test('a chosen phase and None are saved as picked', () => { assert.equal(L.phaseToSave(choices, 'old', 'plan'), 'plan'); assert.equal(L.phaseToSave(choices, 'old', ''), ''); });
test('hidden (no choices) saves the held id unchanged, whatever the field says', () => { assert.equal(L.phaseToSave(null, 'plan', ''), 'plan'); assert.equal(L.phaseToSave(null, 'plan', 'x'), 'plan'); });
test('hidden with no held phase saves none', () => { assert.equal(L.phaseToSave(null, '', 'plan'), ''); assert.equal(L.phaseToSave(null, undefined, 'plan'), ''); });
test('labels come from the choices, with the removed and skipped words', () => {
  assert.equal(L.phaseLabel(choices, 'old'), 'Old (removed)');
  assert.equal(L.phaseLabel(choices, 'book'), 'Booking (skipped)');
  assert.equal(L.phaseLabel(choices, 'plan'), 'Planning');
});
test('no label while hidden or when unknown', () => { assert.equal(L.phaseLabel(null, 'plan'), ''); assert.equal(L.phaseLabel(choices, 'zzz'), ''); });
test('the form uses host.util.phaseChoices and no list of its own', () => {
  assert.match(page, /host\.util\.phaseChoices\(held\)/);
  assert.doesNotMatch(page, /ph\.map\(\(p\) => \[p\.id, p\.label\]\)/);
});
test('save and the snapshot read the phase through phaseToSave', () => {
  assert.match(page, /phase: phaseValue\(\)/);
  assert.doesNotMatch(page, /phase: \$\('f-phase'\)\.value/);
  assert.match(page, /L\.phaseToSave\(/);
});
test('a row label comes from phaseLabel', () => assert.match(page, /L\.phaseLabel\(phaseChoices\(goal\.phase\), goal\.phase\)/));
test('the module redraws on phases and phaseStates', () => {
  assert.match(page, /host\.on\('phases', phasesChanged\)/);
  assert.match(page, /host\.on\('phaseStates', phasesChanged\)/);
  assert.match(page, /const phasesChanged = \(\) => \{[\s\S]*?fillPhase\([\s\S]*?queueRender\(\)/);
});
test('the Phase row is hidden when there are no choices', () => assert.match(page, /\$\('f-phase-row'\)\.hidden = !ch;/));

if (failed) { console.error(`check-goals-phases: ${failed} failed`); process.exit(1); }
console.log(`check-goals-phases: ${n} checks passed`);
