#!/usr/bin/env node
/*
 * check-timesheets-phase.mjs -- an entry's phase choice is the space's own set (plan-space-phases.md, step 8): the page asks the SDK's
 * host.util.phaseChoices, labels a held phase "Booking (removed)" style, hides the field when the SDK answers null while a save keeps the
 * stored phase, and draws again (rows and an open form) on host.on('phases') and host.on('phaseStates').
 * Method: the page is too big to boot here, so the phase pieces are cut out of src/timesheets.js by their markers and run against
 * stand-ins (read-from-source, run as code; not a real browser). A marker that moves fails the check by name.
 * Usage: node modules/timesheets/test/check-timesheets-phase.mjs. Exits 1 on any failure.
 */
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(dir, 'src/timesheets.js'), 'utf8');
const cut = (from, to) => { const a = src.indexOf(from); const b = src.indexOf(to, a); assert.ok(a >= 0 && b > a, `marker not found: ${from}`); return src.slice(a, b + to.length); };
const labels = cut('const phaseChoices = (held)', 'return p ? p.label : \'\'; };');
const form = cut('function fillPhase(held)', "host.on('phaseStates', phasesChanged);");

function world({ phases, gone = [], editing = null }) {
  const set = { phases, gone };
  const els = new Map();
  const el = (id) => { if (!els.has(id)) els.set(id, { id, hidden: false, value: '', options: [], replaceChildren(...k) { this.options = k; } }); return els.get(id); };
  const handlers = {};
  let renders = 0;
  const host = {
    on: (t, fn) => { (handlers[t] ||= []).push(fn); },
    util: { phaseChoices: (held) => {
      const ps = set.phases;
      if (!ps.length) return null;
      const out = ps.filter((p) => !p.skipped || p.id === held).map((p) => ({ id: p.id, label: p.skipped ? `${p.label} (skipped)` : p.label }));
      if (typeof held === 'string' && held && !out.some((p) => p.id === held)) { const was = set.gone.find((g) => g.id === held); out.push({ id: held, label: was ? `${was.label} (removed)` : 'A phase that is gone' }); }
      return out;
    } },
  };
  const state = { loaded: true, editing };
  const ctx = { host, state, $: el, render: () => { renders += 1; }, document: { createElement: () => ({}) }, Object };
  vm.runInNewContext(`${labels}\n${form}\nthis.phaseLabel = phaseLabel; this.fillPhase = fillPhase;`, ctx);
  return { ctx, el, set, handlers, renders: () => renders, state };
}

const PHASES = [{ id: 'a', label: 'Design' }, { id: 'b', label: 'Build' }, { id: 'c', label: 'Ship', skipped: true }];
let passed = 0; const fails = [];
function test(name, fn) { try { fn(); passed += 1; } catch (e) { fails.push(`${name}: ${e.stack.split('\n').slice(0, 4).join(' | ')}`); } }

test('the choice is the SDK list, None first, the held phase kept ("(skipped)", "(removed)", or gone)', () => {
  const w = world({ phases: PHASES, gone: [{ id: 'x', label: 'Booking' }] });
  w.ctx.fillPhase('');
  assert.deepEqual(w.el('f-phase').options.map((o) => [o.value, o.textContent]), [['', 'None'], ['a', 'Design'], ['b', 'Build']]);
  w.ctx.fillPhase('c');
  assert.deepEqual(w.el('f-phase').options.find((o) => o.value === 'c').textContent, 'Ship (skipped)');
  assert.equal(w.el('f-phase').value, 'c');
  w.ctx.fillPhase('x');
  assert.equal(w.el('f-phase').options.at(-1).textContent, 'Booking (removed)');
  w.ctx.fillPhase('zz');
  assert.equal(w.el('f-phase').options.at(-1).textContent, 'A phase that is gone');
});

test('row labels come from the same list; none when the field is hidden', () => {
  const w = world({ phases: PHASES, gone: [{ id: 'x', label: 'Booking' }] });
  assert.equal(w.ctx.phaseLabel('b'), 'Build');
  assert.equal(w.ctx.phaseLabel('x'), 'Booking (removed)');
  assert.equal(w.ctx.phaseLabel('c'), 'Ship (skipped)');
  assert.equal(w.ctx.phaseLabel(''), '');
  w.set.phases = [];
  assert.equal(w.ctx.phaseLabel('b'), '');
});

test('hidden or no phases: the field is hidden', () => {
  const w = world({ phases: [] });
  w.ctx.fillPhase('b');
  assert.equal(w.el('f-phase-wrap').hidden, true);
});

test('both events redraw rows and keep an open form\'s choice; a hidden set hides it', () => {
  const w = world({ phases: PHASES, editing: { readOnly: false, phase: 'a' } });
  assert.ok(w.handlers.phases && w.handlers.phaseStates, 'listens to both');
  w.ctx.fillPhase('a');
  w.el('f-phase').value = 'b';
  w.set.phases = [PHASES[0], PHASES[1], { id: 'd', label: 'Extra' }];
  w.handlers.phaseStates[0]();
  assert.equal(w.el('f-phase').value, 'b', 'the choice, not the stored phase');
  assert.equal(w.el('f-phase').options.at(-1).textContent, 'Extra');
  assert.equal(w.renders(), 1);
  w.set.phases = [];
  w.handlers.phases[0]();
  assert.equal(w.el('f-phase-wrap').hidden, true);
  assert.equal(w.renders(), 2);
});

test('the save keeps the stored phase while the field is hidden', () => {
  assert.match(src, /phase: \$\('f-phase-wrap'\)\.hidden \? \(was \? was\.phase : ''\) : \$\('f-phase'\)\.value,/);
});

test('the page has no phase list of its own', () => {
  assert.equal(/host\.phases\s*\(/.test(src), false);
});

if (fails.length) { console.error(fails.join('\n')); console.error(`check-timesheets-phase: ${fails.length} failed, ${passed} passed`); process.exit(1); }
console.log(`check-timesheets-phase: OK (${passed} tests)`);
