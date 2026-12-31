#!/usr/bin/env node
/*
 * check-budget-phases.mjs -- Budget follows the space's own phases (plan-space-phases.md, step 9). It has no Phase field, so only the
 * burndown reads them: the range from host.space().phases (shown phases only) and the bands from host.util.phaseTimeline(). It must
 * redraw the chart on the host's 'phases' and 'phaseStates' events (it listened only to 'space'), and never read the raw stored set.
 * Exits 1 on failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../src/budget.js', import.meta.url), 'utf8');
let n = 0;
const test = (name, fn) => { try { fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); } };

test('redraws on phases', () => assert.match(src, /host\.on\('phases',\s*redrawForPhases\)/));
test('redraws on phaseStates', () => assert.match(src, /host\.on\('phaseStates',\s*redrawForPhases\)/));
test('the redraw is the chart, only once loaded', () => assert.match(src, /redrawForPhases = \(\) => \{ if \(state\.loaded\) drawChart\(\); \}/));
test('the range comes from the space\'s dates, the bands from the timeline', () => {
  assert.match(src, /dates: \(host\.space\(\) && host\.space\(\)\.phases\) \|\| \{\}/);
  assert.match(src, /host\.util\.phaseTimeline/);
});
test('no raw read of the stored set', () => assert.doesNotMatch(src, /host\.storage[^\n]*phases|\/phases['"`]/));
if (!process.exitCode) console.log(`check-budget-phases: ${n} ok`);
