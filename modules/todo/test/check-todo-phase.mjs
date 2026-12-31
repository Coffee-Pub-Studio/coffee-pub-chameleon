#!/usr/bin/env node
/*
 * check-todo-phase.mjs -- a To-do task can name a phase (documentation/plans/plan-progress-tracks.md, step 2): the manifest's summary
 * maps it, and the task editor offers it, run through the real page code (src/todo.js against a stand-in host and a stand-in form).
 * Covers: the manifest's task summary carries `phase` (and the server's own manifest reader keeps it); in a space the choice shows
 * while the template has phases, under any measure, with None first, the phases in the template's order and
 * a skipped one left out; a save writes the chosen phase, None writes none, and a task that already has one keeps it when the form is
 * saved on To-do's own page (choice hidden); on To-do's own page (many spaces' tasks) the choice is never shown and a save there keeps the stored
 * phase; a phase that is not offered (skipped, or gone from the template) stays as a choice so a save does not drop it.
 * What this does NOT cover: how it looks (see the screenshots in the pull request) or a real browser's select.
 * Usage: node modules/todo/test/check-todo-phase.mjs. Exits 1 on any failure.
 */
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const dir = path.join(root, 'modules/todo');
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'module.json'), 'utf8'));
const code = fs.readFileSync(path.join(dir, 'src/todo.js'), 'utf8').replace('/*__LIB__*/', () => ['todo-lib.js', 'todo-lib-actions.js'].map((f) => fs.readFileSync(path.join(dir, 'src', f), 'utf8')).join('\n'));

// A stand-in that answers anything: a function that returns itself, reads as '' and is a thenable-free object.
const loose = () => new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : k === 'length' ? 0 : k === Symbol.iterator ? function* () {} : loose()),
  apply: () => loose(),
  construct: () => loose(),
  set: () => true,
});
const soft = (o) => new Proxy(o, { get: (t, k) => (k in t ? t[k] : loose()) });

// The form's fields the page reads and writes, as real values; every other element answers anything.
function form() {
  const els = new Map();
  const make = (id) => {
    const listeners = {};
    const el = { id, value: '', checked: false, hidden: false, disabled: false, textContent: '', innerHTML: '', options: [], listeners,
      addEventListener: (type, fn) => { listeners[type] = fn; },
      replaceChildren: (...kids) => { el.options = kids; el.chosen = ''; },
      focus() {}, setAttribute() {}, append() {}, querySelectorAll: () => [], querySelector: () => null };
    let held = '';
    Object.defineProperty(el, 'value', {
      get: () => held,
      // A select takes only a value it has an option for, as a browser's does.
      set: (v) => { held = id === 'f-phase' && !el.options.some((o) => o.value === String(v)) ? '' : String(v); },
    });
    if (id === 'f-phase') held = '';
    return soft(el);
  };
  return { getElementById: (id) => { if (!els.has(id)) els.set(id, make(id)); return els.get(id); } };
}

// The page, opened in a space (`scope: 'space'`) or on To-do's own page (`'environment'`). `phases` is what host.phases() answers.
async function page({ scope = 'space', phases = [], measure = 'goals', tasks = {}, spaceTasks = [], gone = [] } = {}) {
  const store = new Map(Object.entries(tasks).map(([k, value]) => [k, { value, version: 1 }]));
  const writes = [];
  let list = Object.assign(phases.map((p) => ({ ...p })), { measure, gone });
  const handlers = {};
  const dom = form();
  let provided = null;
  let opener = null;
  const own = {
    root: dom,
    // The SDK's own answer (public/sdk/host.js, util.phaseChoices), as a stand-in: the set in force, skipped left out, the held one always kept.
    util: { phaseChoices: (held) => {
      const ps = own.space() ? own.phases() : [];
      if (!ps.length) return null;
      const out = ps.filter((p) => !p.skipped || p.id === held).map((p) => ({ id: p.id, label: p.skipped ? `${p.label} (skipped)` : p.label }));
      if (typeof held === 'string' && held && !out.some((p) => p.id === held)) { const was = (ps.gone || []).find((g) => g.id === held); out.push({ id: held, label: was ? `${was.label} (removed)` : 'A phase that is gone' }); }
      return out;
    }, esc: (v) => String(v), ymd: (d) => d.toISOString().slice(0, 10), parseYmd: (s) => new Date(`${s}T00:00:00`), id: () => 'new', word: (k) => k, label: (k) => k, objectKey: (r) => `${r.module}:${r.kind}:${r.id}:${r.scope || ''}:${r.space || ''}`, hour: () => '', parseWhen: () => ({}) },
    ready: async () => ({ context: { scope, environment: { name: 'Env' } }, user: { name: 'Mia' } }),
    can: () => true,
    spaces: async () => (scope === 'environment' ? [{ id: 's1', name: 'Launch', write: true }] : []),
    locale: () => ({ words: {} }),
    objects: { make: (kind, id, o) => ({ module: 'todo', kind, id, ...(o && o.space ? { scope: 'space', space: o.space } : { scope: scope === 'space' ? 'space' : 'environment', ...(scope === 'space' ? { space: 's1' } : {}) }) }), kinds: async () => [], setLinks: async () => {}, onOpen: (fn) => { opener = fn; }, resolve: async () => ({}) },
    actions: { list: async () => [], provide: (h) => { provided = h; }, request: async () => ({}), fromLibrary: () => ({}) },
    space: () => (scope === 'space' ? { id: 's1', name: 'Launch' } : null),
    phases: () => list,
    people: async () => [],
    events: { subscribe: () => {} },
    on: (type, fn) => { (handlers[type] ||= []).push(fn); },
    storage: {
      list: async (prefix, o) => (o && o.scope === 'spaces' ? spaceTasks.map((t) => ({ key: `task:${t.id}`, value: JSON.parse(JSON.stringify(t)), version: 1, spaceId: 's1' })) : [...store].filter(([k]) => k.startsWith(prefix)).map(([key, v]) => ({ key, value: JSON.parse(JSON.stringify(v.value)), version: v.version }))),
      set: async (key, value, o) => { const v = (store.get(key)?.version || 0) + 1; store.set(key, { value, version: v }); writes.push({ key, value: JSON.parse(JSON.stringify(value)), opts: o }); return { version: v }; },
    },
    cancelSchedule: async () => {},
    schedule: async () => {},
  };
  const host = new Proxy(own, { get: (t, k) => (k in t ? t[k] : loose()) });
  const sandbox = { host, document: { currentScript: { host }, createElement: () => soft({ value: '', textContent: '' }) }, window: {}, location: {}, setInterval: () => 0, MutationObserver: class { observe() {} }, ResizeObserver: class { observe() {} }, requestAnimationFrame: () => 0, matchMedia: () => ({ matches: false, addEventListener() {} }), clearInterval() {}, setTimeout: () => 0, clearTimeout() {}, console, Date, JSON, Math, Map, Set, Promise, Object, Array, String, Number, Error, RegExp, Intl, URL, CSS: { escape: (s) => s } };
  sandbox.window = sandbox;
  let died = null;
  Promise.resolve(vm.runInNewContext(code, sandbox, { filename: 'todo.js' })).catch((e) => { died = e; });
  for (let i = 0; i < 80 && !(provided && opener) && !died; i++) await new Promise((r) => setImmediate(r));
  if (died) throw died;
  assert.ok(provided && opener, 'the page started');
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
  const $ = dom.getElementById;
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  return {
    $, writes, store,
    // The space's set changed (what host.phases() answers now), then the SDK's events, as the host sends them.
    async change(next, g = []) { list = Object.assign(next.map((p) => ({ ...p })), { measure, gone: g }); for (const t of ['phaseStates', 'phases']) for (const fn of handlers[t] || []) fn({}); await settle(); },
    heard: () => [handlers.phases?.length || 0, handlers.phaseStates?.length || 0],
    // Open a new task's form, or an existing one's (a pointer, as another module's "show it" gives).
    async openNew() { await provided.addTask({ text: 'Write it' }); await settle(); },
    async openTask(id, space) { opener({ module: 'todo', kind: 'task', id, scope: 'space', space: space || 's1' }); await settle(); },
    async save() { $('f-save').listeners.click(); await settle(); },
    choices: () => $('f-phase').options.map((o) => [o.value, o.textContent]),
    shown: () => !$('f-phase-wrap').hidden,
  };
}

const PHASES = [{ id: 'design', label: 'Design' }, { id: 'dev', label: 'Development', main: true }, { id: 'ship', label: 'Ship', skipped: true }, { id: 'ops', label: 'Operations' }];
const TASK = { id: 'a', title: 'Wireframes', notes: '', due: null, remind: false, done: false, doneAt: null, createdAt: 1, by: 'Mia', links: [] };
const last = (p) => p.writes.at(-1).value;

let passed = 0; const fails = [];
async function test(name, fn) { try { await fn(); passed += 1; } catch (err) { fails.push(`${name}: ${err.stack.split('\n').slice(0, 4).join(' | ')}`); } }

await test('the manifest: the task summary maps phase to the stored phase, and the server\'s manifest reader keeps it', () => {
  const task = manifest.refs.produces.find((r) => r.kind === 'task');
  assert.equal(task.summary.phase, 'phase');
  assert.equal(task.summary.done, 'done', 'the count needs both');
  const { cleanManifest } = createRequire(import.meta.url)('../../../server/modules.js');
  const files = new Set([manifest.surfaces.page.entry, manifest.surfaces.canvas.entry]);
  const kept = cleanManifest(JSON.parse(JSON.stringify(manifest)), files).refs.produces.find((r) => r.kind === 'task').summary;
  assert.equal(kept.phase, 'phase');
  assert.equal(kept.done, 'done');
});

await test('in a space, under every measure: the choice shows, None first, then the template\'s phases in order, a skipped one left out', async () => {
  for (const measure of ['goals', 'parallel', 'dates', 'progress']) {
    const p = await page({ phases: PHASES, measure, tasks: { 'task:a': TASK } });
    await p.openNew();
    assert.equal(p.shown(), true, `${measure}: shown`);
    assert.deepEqual(p.choices(), [['', 'None'], ['design', 'Design'], ['dev', 'Development'], ['ops', 'Operations']], measure);
    assert.equal(p.$('f-phase').value, '', 'a new task starts on None');
    await p.openTask('a');
    assert.equal(p.shown(), true);
    assert.equal(p.$('f-phase-wrap').hidden, false);
  }
});

await test('with no phases, under any measure, the choice is not shown', async () => {
  for (const [measure, phases] of [['dates', []], ['progress', []], ['goals', []], ['parallel', []]]) {
    const p = await page({ phases, measure, tasks: { 'task:a': TASK } });
    await p.openNew();
    assert.equal(p.shown(), false, `${measure} with ${phases.length} phases`);
  }
});

await test('a save writes the chosen phase; None writes none; a task keeps the one it has', async () => {
  const p = await page({ phases: PHASES, tasks: { 'task:a': TASK } });
  await p.openNew();
  p.$('f-title').value = 'New one';
  p.$('f-phase').value = 'dev';
  await p.save();
  assert.equal(last(p).phase, 'dev');
  assert.equal(last(p).title, 'New one');
  // Open it, leave the choice alone: it is still there.
  await p.openTask('a');
  p.$('f-title').value = 'Wireframes v2';
  p.$('f-phase').value = 'design';
  await p.save();
  assert.equal(last(p).phase, 'design');
  await p.openTask('a');
  assert.equal(p.$('f-phase').value, 'design', 'the form opens on the task\'s phase');
  await p.save();
  assert.equal(last(p).phase, 'design', 'a save with the choice left alone keeps it');
  // None: the key is gone.
  await p.openTask('a');
  p.$('f-phase').value = '';
  await p.save();
  assert.equal('phase' in last(p), false, 'None stores nothing');
  assert.equal(last(p).title, 'Wireframes v2');
});

await test('a task\'s phase the choice does not offer (skipped, or gone from the template) is kept by a save', async () => {
  const p = await page({ phases: PHASES, tasks: { 'task:s': { ...TASK, id: 's', phase: 'ship' }, 'task:g': { ...TASK, id: 'g', phase: 'removed' } } });
  await p.openTask('s');
  assert.deepEqual(p.choices().find((c) => c[0] === 'ship'), ['ship', 'Ship (skipped)'], 'offered in its place, so it can stay');
  assert.equal(p.$('f-phase').value, 'ship');
  await p.save();
  assert.equal(last(p).phase, 'ship');
  await p.openTask('g');
  assert.deepEqual(p.choices().at(-1), ['removed', 'A phase that is gone']);
  const r = await page({ phases: PHASES, gone: [{ id: 'removed', label: 'Booking' }], tasks: { 'task:g': { ...TASK, id: 'g', phase: 'removed' } } });
  await r.openTask('g');
  assert.deepEqual(r.choices().at(-1), ['removed', 'Booking (removed)'], 'the removed phase keeps its name');
  await p.save();
  assert.equal(last(p).phase, 'removed');
  p.$('f-phase').value = '';
  await p.openTask('g');
  p.$('f-phase').value = 'design';
  await p.save();
  assert.equal(last(p).phase, 'design', 'and it can be moved');
});

await test('under dates and progress a task can be given a phase and keeps it', async () => {
  for (const measure of ['dates', 'progress']) {
    const p = await page({ phases: PHASES, measure, tasks: { 'task:a': { ...TASK, phase: 'dev' } } });
    await p.openTask('a');
    assert.equal(p.shown(), true, measure);
    assert.equal(p.$('f-phase').value, 'dev');
    p.$('f-title').value = 'Renamed';
    await p.save();
    assert.equal(last(p).phase, 'dev', measure);
    assert.equal(last(p).title, 'Renamed');
    await p.openTask('a');
    p.$('f-phase').value = 'ops';
    await p.save();
    assert.equal(last(p).phase, 'ops', measure);
  }
});

await test('on To-do\'s own page the choice is never shown, and a save of a space\'s task keeps its phase', async () => {
  const p = await page({ scope: 'environment', phases: [], measure: 'goals', spaceTasks: [{ ...TASK, id: 'sp', phase: 'dev' }] });
  await p.openNew();
  assert.equal(p.shown(), false, 'a new task');
  // Even where a host did answer phases here, this page offers none.
  const q = await page({ scope: 'environment', phases: PHASES, measure: 'parallel', spaceTasks: [{ ...TASK, id: 'sp', phase: 'dev' }] });
  await q.openNew();
  assert.equal(q.shown(), false);
  await q.openTask('sp');
  assert.equal(q.shown(), false, 'a space\'s task');
  q.$('f-title').value = 'Edited here';
  await q.save();
  assert.equal(last(q).phase, 'dev', 'the stored phase is kept');
  assert.equal(last(q).title, 'Edited here');
  assert.equal(q.writes.at(-1).opts.space, 's1', 'written to its own space\'s list');
});

await test('an open editor redraws on phases and phaseStates, keeps the chosen phase, and hides when the set is hidden (the stored phase is kept)', async () => {
  const p = await page({ phases: PHASES, tasks: { 'task:a': { ...TASK, phase: 'dev' } } });
  assert.deepEqual(p.heard().map((n) => n > 0), [true, true], 'it listens to both');
  await p.openTask('a');
  p.$('f-phase').value = 'design';
  await p.change([...PHASES, { id: 'qa', label: 'QA' }]);
  assert.deepEqual(p.choices().at(-1), ['qa', 'QA'], 'a phase added shows');
  assert.equal(p.$('f-phase').value, 'design', 'what was chosen stays, not the stored one');
  await p.change(PHASES.filter((x) => x.id !== 'design'), [{ id: 'design', label: 'Design' }]);
  assert.deepEqual(p.choices().at(-1), ['design', 'Design (removed)'], 'the chosen one removed stays, named');
  assert.equal(p.$('f-phase').value, 'design');
  await p.change([]);
  assert.equal(p.shown(), false, 'hidden: no field');
  await p.save();
  assert.equal(last(p).phase, 'dev', 'and the save keeps the stored phase');
  // Shown again: the field returns on the task's own phase.
  await p.openTask('a');
  await p.change([]);
  await p.change(PHASES);
  assert.equal(p.shown(), true);
  assert.equal(p.$('f-phase').value, 'dev');
});

if (fails.length) { console.error(fails.join('\n')); console.error(`check-todo-phase: ${fails.length} failed, ${passed} passed`); process.exit(1); }
console.log(`check-todo-phase: OK (${passed} tests)`);
