#!/usr/bin/env node
/*
 * check-calendar-phases.mjs -- Calendar follows the space's own phases (plan-space-phases.md, step 9). It reads them through
 * host.phases() (empty while the space hides them) and host.util.phaseTimeline(), and redraws on the host's 'phases' event.
 * A guard so it stays that way. Exits 1 on failure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../src/calendar.js', import.meta.url), 'utf8');
let n = 0;
const test = (name, fn) => { try { fn(); n += 1; } catch (e) { process.exitCode = 1; console.error(`FAIL ${name}\n${e.stack || e}`); } };

test('reads the set in force', () => assert.match(src, /!host\.phases\(\)\.length/));
test('bands come from the timeline', () => assert.match(src, /host\.util\.phaseTimeline\(\)/));
test('redraws on phases', () => assert.match(src, /host\.on\('phases',[^\n]*lookAtPhases\(/));
test('no raw read of the space\'s phase dates', () => assert.doesNotMatch(src, /host\.space\(\)\.phases/));
if (!process.exitCode) console.log(`check-calendar-phases: ${n} ok`);
