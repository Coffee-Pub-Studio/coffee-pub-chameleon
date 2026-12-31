#!/usr/bin/env node
/*
 * check-phase-set.mjs -- the page's one editor of a set of phases (public/phase-set.js; plan-space-phases.md, step 4) and Set up's Phases
 * tab, which draws a space's own set with it. In node, no browser: the pure rules run with the real public/phases.js, the drawing is
 * read as code (check-setup-tabs and check-space-look measure the tab in a browser). Fails when:
 *   - an edit changes the set it was given, or an id; a new phase takes an id something still names, or a colour another phase wears;
 *   - a save sends a set nobody changed, or the template's own instead of null, or anything while phases stay hidden;
 *   - a phase brought back loses its id, its dates where they still fit, or lands out of order; the template's set loses the dates of the
 *     phases both have;
 *   - the words of the questions differ from the plan's;
 *   - the editor or the tab draws an icon, colour, menu, switch or question of its own instead of the shared piece.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const rule = createRequire(import.meta.url)('../public/phases.js');
const server = createRequire(import.meta.url)('../server/phase-set.js');
let passed = 0;
const failures = [];
function test(name, fn) { try { fn(); passed += 1; } catch (err) { failures.push(`${name}: ${err.message}`); } }

// The panel's file and what it imports from beside it, copied so node reads them as modules.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'check-phase-set-'));
fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
const copy = (file, seen = new Set()) => {
  if (seen.has(file)) return;
  seen.add(file);
  fs.copyFileSync(path.join(ROOT, 'public', file), path.join(tmp, file));
  for (const m of read(`public/${file}`).matchAll(/^import\s[^;]*?from\s+'\.\/([\w.-]+\.js)'/gm)) copy(m[1], seen);
};
copy('space-setup.js');
const S = await import(pathToFileURL(path.join(tmp, 'phase-set.js')).href);
const { setupPatch, problemField, setupSaidWords } = await import(pathToFileURL(path.join(tmp, 'space-setup.js')).href);
const { changeQuestion } = await import(pathToFileURL(path.join(tmp, 'template-choice.js')).href);
fs.rmSync(tmp, { recursive: true, force: true });

const created = '2026-09-01T10:00:00.000Z';
const TRAVEL = { measure: 'dates', phases: server.drawnPhases([{ id: 'planning', label: 'Planning', icon: 'map' }, { id: 'booking', label: 'Booking' }, { id: 'pre-trip', label: 'Pre-trip' }, { id: 'trip', label: 'Trip', main: true }, { id: 'post-trip', label: 'Post-trip' }]) };
const DATES = { planning: { start: '2026-09-01' }, booking: { start: '2026-09-11' }, 'pre-trip': { start: '2026-09-21' }, trip: { start: '2026-10-01', end: '2026-10-10' }, 'post-trip': { start: '2026-10-11' } };
const ids = (set) => set.phases.map((p) => p.id);
const frozen = JSON.stringify([TRAVEL, DATES]);

test('an edit answers a new set, keeps every id and never touches the one given', () => {
  const renamed = S.withPhase(TRAVEL, 'booking', { label: 'Reserve', icon: 'ticket', color: '#123456', id: 'other' });
  assert.deepEqual(renamed.phases[1], { id: 'booking', label: 'Reserve', color: '#123456', icon: 'ticket' });
  assert.ok(!('icon' in S.withPhase(TRAVEL, 'planning', { icon: '' }).phases[0]), 'No icon stores none');
  assert.deepEqual(S.withMain(TRAVEL, 'booking').phases.filter((p) => p.main).map((p) => p.id), ['booking'], 'one main phase');
  assert.deepEqual(ids(S.withMoved(TRAVEL, 'trip', 0)), ['trip', 'planning', 'booking', 'pre-trip', 'post-trip']);
  assert.deepEqual(ids(S.withoutPhase(TRAVEL, 'booking')), ['planning', 'pre-trip', 'trip', 'post-trip']);
  assert.equal(JSON.stringify([TRAVEL, DATES]), frozen);
});
test('a new phase: last, a new id, a colour no other wears, at most 12, never without a name', () => {
  const one = S.withAdded(TRAVEL, '  Visas ', { rule, taken: ['visas'] });
  const made = one.phases.at(-1);
  assert.equal(made.label, 'Visas');
  assert.ok(/^visas-[a-z0-9]{3}$/.test(made.id), `an id something still names is not taken: ${made.id}`);
  assert.ok(!TRAVEL.phases.some((p) => p.color === made.color), 'its own colour');
  assert.equal(server.setProblem(S.copySet(one)), null, 'the server takes it');
  assert.equal(S.withAdded(TRAVEL, '   ', { rule }), TRAVEL);
  let full = TRAVEL;
  for (let i = 0; i < 20; i += 1) full = S.withAdded(full, `Phase ${i}`, { rule });
  assert.equal(full.phases.length, S.PHASE_MAX);
  assert.equal(S.PHASE_MAX, server.MAX_PHASES);
  assert.deepEqual(S.MEASURES.map(([v]) => v), server.PHASE_MEASURES);
});
test('what a save sends: nothing unchanged, null for the template\'s, else the whole set and no count', () => {
  const own = S.withPhase(TRAVEL, 'booking', { label: 'Reserve' });
  assert.equal(S.setToSend(TRAVEL, S.copySet(TRAVEL), TRAVEL), undefined);
  assert.equal(S.setToSend(own, TRAVEL, TRAVEL), null);
  assert.deepEqual(S.setToSend(TRAVEL, { ...own, phases: own.phases.map((p) => ({ ...p, named: 3 })) }, TRAVEL), S.copySet(own));
  const before = { phaseSet: TRAVEL, phasesOff: false, phases: DATES };
  const sent = (after, opts = {}) => setupPatch({ ...before, ...opts.before }, { ...before, ...opts.before, ...after }, { phaseIds: ids(after.phaseSet || TRAVEL), templateSet: TRAVEL });
  assert.deepEqual(sent({}), {});
  assert.deepEqual(sent({ phaseSet: own }), { phaseSet: S.copySet(own) });
  assert.deepEqual(sent({ phasesOff: true }), { phasesOff: true });
  assert.deepEqual(sent({ phaseSet: S.withoutPhase(TRAVEL, 'booking') }), { phaseSet: S.copySet(S.withoutPhase(TRAVEL, 'booking')) }, 'the dates of a phase removed are neither sent nor a change');
  assert.deepEqual(sent({ phaseSet: own, phases: {} }, { before: { phasesOff: true } }), {}, 'hidden and staying hidden: nothing goes');
  assert.deepEqual(sent({ phaseSet: own, phasesOff: false }, { before: { phasesOff: true } }), { phasesOff: false, phaseSet: S.copySet(own) });
});
test('the sentence of a refusal goes to the phases, not to another field that shares its words', () => {
  const patch = { linkIcon: 'x', tone: '#000000', phaseSet: {}, phases: {} };
  assert.equal(problemField(patch, 'Phase 2: there is no icon called "zz".'), 'phaseSet');
  assert.equal(problemField(patch, 'Phase 2: pick a colour, such as #00796b.'), 'phaseSet');
  assert.equal(problemField(patch, 'Booking must start after Planning starts, 2026-09-11.'), 'phases');
  assert.equal(problemField({ name: 'a', phaseSet: {} }, 'Booking must start after Planning starts, 2026-09-11.'), 'phaseSet', 'the set alone, against the stored dates');
  assert.match(setupSaidWords({ failed: 'phaseSet', problem: 'x' }), /^The phases were not saved\. X\./);
});
test('Removed: the ones this edit took out first, then the ones that left before, none that is back', () => {
  const gone = [{ id: 'visas', label: 'Visas' }, { id: 'booking', label: 'Old' }];
  assert.deepEqual(S.goneOf(TRAVEL.phases, gone, S.withoutPhase(TRAVEL, 'booking')).map((p) => p.label), ['Booking', 'Visas']);
  assert.deepEqual(S.goneOf(TRAVEL.phases, gone, TRAVEL).map((p) => p.id), ['visas']);
});
test('Bring back: its id, its place by its dates (else its template\'s), its dates while they fit, main only while none is', () => {
  const [without, booking] = [S.withoutPhase(TRAVEL, 'booking'), TRAVEL.phases[1]];
  const back = S.withBack(without, DATES, booking, { rule, created, template: TRAVEL });
  assert.deepEqual([ids(back.set), back.dates, back.lost], [ids(TRAVEL), DATES, false], 'as it was');
  assert.deepEqual(S.withBack(without, DATES, { id: 'booking', label: 'Reserve' }, { rule, created, template: { ...TRAVEL, phases: TRAVEL.phases.map((p) => ({ ...p, icon: 'ticket' })) } }).set.phases[1], { id: 'booking', label: 'Reserve', icon: 'ticket', color: booking.color }, 'remembered by name alone: the template\'s icon and colour');
  const { booking: _b, ...undated } = DATES;
  assert.deepEqual(ids(S.withBack(without, undated, booking, { rule, created, template: TRAVEL }).set), ids(TRAVEL), 'no dates: after the phase its template has before it');
  assert.equal(ids(S.withBack(without, undated, { id: 'visas', label: 'Visas' }, { rule, created, template: TRAVEL }).set).at(-1), 'visas', 'unknown to the template: last');
  const clash = S.withBack(without, { ...DATES, booking: { start: '2026-09-21' } }, booking, { rule, created, template: TRAVEL });
  assert.equal(clash.lost, true, 'its first day is another\'s now');
  assert.ok(!('booking' in clash.dates) && clash.dates.trip.end === '2026-10-10', 'only its own dates go');
  assert.equal(S.brokenBy(clash.set, clash.dates, { rule, created }), null);
  const main = S.withBack(S.withMain(S.withoutPhase(TRAVEL, 'trip'), 'booking'), DATES, TRAVEL.phases[3], { rule, created });
  assert.deepEqual(main.set.phases.filter((p) => p.main).map((p) => p.id), ['booking']);
});
test('the template\'s set taken over: its phases and order, the dates kept on the phases both have', () => {
  let own = S.withoutPhase(S.withPhase(TRAVEL, 'planning', { label: 'Dreaming' }), 'booking');
  own = S.withAdded(own, 'Visas', { rule });
  const moved = rule.movePhase(own.phases, DATES, 'pre-trip', 0, { created });
  assert.equal(moved.ok, true);
  const taken = S.templateSetOver({ ...own, phases: moved.phases }, moved.dates, TRAVEL, { rule, created });
  assert.ok(S.sameSet(taken.set, TRAVEL));
  assert.equal(S.brokenBy(taken.set, taken.dates, { rule, created }), null, 'and Save would not be refused');
  for (const id of ['planning', 'pre-trip', 'trip']) assert.ok(taken.dates[id] && taken.dates[id].start, `${id} still has dates`);
  assert.deepEqual(S.templateSetOver(S.withPhase(TRAVEL, 'trip', { label: 'Away' }), DATES, TRAVEL, { rule, created }).dates, DATES, 'only a name differed: no date moves');
});
test('side by side bars that overlap, put back in order, are said to be wrong until they fit', () => {
  const over = { ...DATES, booking: { start: '2026-09-01', end: '2026-09-30' } };
  assert.equal(S.brokenBy({ ...TRAVEL, measure: 'parallel' }, over, { rule, created }), null);
  assert.match(S.brokenBy(TRAVEL, rule.fitDates(TRAVEL.phases, over, { measure: 'dates' }), { rule, created }), /^Booking must start after Planning/);
});
test('the questions, in the plan\'s words', () => {
  const booking = TRAVEL.phases[1];
  assert.equal(S.removeQuestion(booking, {}), null, 'nothing names it: no question');
  assert.deepEqual(S.removeQuestion(booking, { named: 4 }), { title: 'Remove Booking?', message: '4 goals and tasks name it. They keep it, and count again if you bring it back.', action: 'Remove', kind: 'destructive' });
  assert.equal(S.removeQuestion(booking, { main: true }).message, 'It is the main phase. Choose another so the plan knows its days.');
  const word = (k) => ({ space: 'trip', module: 'tool', environment: 'club' })[k];
  const own = changeQuestion('Project', word, { own: true });
  assert.equal(own.title, 'Change this trip to Project?');
  assert.equal(own.message, 'Its words and tool names change now. Nothing is deleted. This trip has its own phases.');
  assert.deepEqual(own.choices, [{ id: 'keep', label: 'Keep our phases' }, { id: 'template', label: "Use the template's phases" }]);
  assert.ok(!('choices' in changeQuestion('Project', word)), 'a space that follows its template is asked as before');
});
test('the icons offered: none, the ones in use, then the environment\'s solid ones, once each', () => {
  const list = S.phaseIcons([{ id: 'l', classes: 'fa-solid fa-link', label: 'Link' }, { id: 'gh', classes: 'fa-brands fa-github' }, { id: 'm', classes: 'fa-solid fa-map' }], [TRAVEL]);
  assert.deepEqual(list.map((i) => i.id), ['', 'map', 'link']);
});
test('both template editors draw a template\'s set with the same editor', () => {
  assert.match(read('public/template-pages.js'), /phaseEditors\.set\(box, phaseSetEditor\(/);
  for (const page of ['public/admin.js', 'public/host-templates.js']) assert.match(read(page), /mountPhases\(/, page);
});
test('the editor and the tab are made of the shared pieces', () => {
  const src = read('public/phase-set.js');
  const setup = read('public/space-setup.js');
  assert.match(src, /openIconPicker\(\{ anchor: t, icons: icons\(\)/, 'the icon picker');
  assert.match(src, /page\.field\(li\.querySelector\('\[data-colour\]'\), \{ opacity: false/, 'the colour picker\'s field');
  assert.match(src, /moveButtonsHtml\(\{ name: esc\(p\.label\)/, 'Move up and Move down');
  assert.match(src, /openMenu\(button, \[/, 'the page\'s menu');
  assert.match(setup, /apply: applyPhaseEdit,/);
  assert.match(setup, /if \(ask && !await confirmDialog\(ask\)\) return null;/, 'the shared question');
  assert.match(setup, /class="sdk-switch" role="switch" id="setup-phases-show"/, 'the shared switch');
  assert.match(setup, /changeQuestion\(chosen \? chosen\.label : '', word, \{ own: ownPhases\(\) \}\)/);
  assert.match(setup, /if \(answer === 'template'\) \{ patch\.phaseSet = null; delete patch\.phases; \}/);
  assert.match(read('public/sdk/system.css'), /\.sdk-phase-set \{/);
  assert.match(read('public/design-system/components-3.js'), /sel: '\.sdk-phase-set'/, 'the Design System has it');
  assert.match(read('documentation/designsystem/design-theme.md'), /public\/phase-set\.js/);
});

test('a space\'s Home card finds its work bar, never a pace band of its track, so counted work in the current phase never stops an entry', () => {
  assert.match(read('public/journey-layout.js'), /band\.dataset\.work = ''/, 'a band wears data-work too');
  assert.ok(!/['"]\[data-work\]['"]/.test(read('public/space.js')), 'no bare [data-work] on the card');
});

if (failures.length) {
  console.error(`check-phase-set: ${failures.length} failed\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}
console.log(`check-phase-set: ${passed} checks passed`);
