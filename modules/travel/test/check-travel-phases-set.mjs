#!/usr/bin/env node
/*
 * check-travel-phases-set.mjs -- the Itinerary reads the space's own set of phases (plan-space-phases.md, step 7). Read from the
 * source: the Phase field offers host.util.phaseChoices and keeps a phase that has left the set, the save never clears a phase
 * it did not show, the plan redraws on any change of the set (also from none and back to some), and with the phases hidden its
 * days are the entries' own (a space without phases). Exits 1 on any failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (n) => fs.readFileSync(path.join(ROOT, 'modules', 'travel', 'src', n), 'utf8');
const js = read('travel.js');
const planJs = read('travel-lib-plan.js');
const part = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));

let n = 0;
const failures = [];
const test = (name, fn) => { try { fn(); n += 1; } catch (err) { failures.push(`${name}: ${err.message}`); } };

const fill = part(js, 'function fillPhaseSelect(item) {', 'function syncPhaseField() {');
const refresh = part(planJs, 'const phaseSignature', 'const phased = () =>');

test('the Phase field is the SDK\'s choices, with the held phase always in the list', () => {
  assert.ok(fill.includes('host.util.phaseChoices(held)'), 'phaseChoices with the entry\'s phase');
  assert.ok(fill.includes('select.value = held && choices.some((p) => p.id === held) ? held'), 'the held phase is selected');
  assert.ok(!fill.includes('templatePhases()'), 'no copy of the list');
});

test('a hidden Phase field leaves the entry\'s phase as it was', () => {
  assert.ok(js.includes("...($('f-phase-row') && !$('f-phase-row').hidden ? { phase: $('f-phase').value || null } : {})"), 'phase only written when the field is shown');
  assert.ok(planJs.includes('cleanItem({ ...cur.item, ...patch, id })'), 'an update keeps what the patch leaves out');
  assert.ok(js.includes("hide(row, !undated || !templatePhases().length)"), 'hidden with no phases');
});

test('the plan redraws on any change of the set, also from none and to none', () => {
  assert.ok(!/if \(!here \|\| !templatePhases\(\)\.length\) return false/.test(refresh + planJs), 'no early return on an empty set');
  for (const k of ['p.id', 'p.label', 'p.color', 'p.main', 'p.skipped', 'measure', 'createdAt', 'here.phases']) assert.ok(refresh.includes(k), `compares ${k}`);
  assert.ok(planJs.includes('function refreshPhases() {') && /refreshPhases\(\) \{\s*const here[^]*?if \(!here\) return false;/.test(planJs), 'only a missing space stops it');
  assert.ok(js.includes("host.on('phases', () => { if (state.loaded) plan.refreshPhases(); });"), 'heard on the host\'s phases event');
});

test('with the phases hidden the plan has no bands: its days are the entries\' own or the dates typed', () => {
  assert.ok(planJs.includes('const phased = () => templatePhases().length > 0;'), 'phased is false for an empty set');
  assert.ok(planJs.includes('if (!phased()) return t;'), 'the stored trip is used as it is');
  assert.ok(planJs.includes("if (!templatePhases().length || !host.util || typeof host.util.phaseTimeline !== 'function') return [];"), 'no bands for an empty set');
});

test('an entry whose phase has left the set is grouped and worded as removed', () => {
  assert.ok(js.includes('host.util.phaseChoices(id)'), 'its label from the SDK');
  assert.ok(js.includes('A phase that is gone'), 'with no name left');
});

if (failures.length) { console.error(failures.join('\n')); process.exit(1); }
console.log(`check-travel-phases-set: ${n} ok`);
