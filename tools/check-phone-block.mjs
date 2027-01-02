#!/usr/bin/env node
/*
 * check-phone-block.mjs -- a template's `phone` block (documentation/plans/plan-phone-app.md, "How templates choose"; step 5).
 *
 * The block is { bar, lead, add, hide }, all optional, a fixed menu checked by server/templates.js against the real manifests
 * (an add is <module id>.<action> and must be in that module's surfaces.phone.add). Each refusal is one plain sentence.
 * Store#lookOf answers it per space, live, and a space on no template reads {}. The five templates' bars (GitHub #2362) are valid,
 * and a space on a template of its own reads that template's bar, whatever the environment's is.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Store } = require('../server/store.js');
const templates = require('../server/templates.js');

let n = 0;
let failed = 0;
const test = (name, fn) => {
  try { fn(); n += 1; } catch (err) { failed += 1; console.error(`check-phone-block: ${name}: ${err.stack || err.message}`); }
};

const manifests = templates.bundledManifests();
const minimal = (extra = {}) => ({
  id: 'mini', name: 'Mini', description: 'A small one.',
  modules: { chat: {}, todo: {}, budget: {}, research: {}, travel: {} },
  ...extra,
});
const problems = (raw) => templates.problemsOf(raw, { manifests });
const phone = (p) => problems(minimal({ phone: p }));

test('good blocks are accepted: every key, some keys, none', () => {
  assert.deepEqual(phone({ bar: ['chat', 'todo'], lead: 'on', add: ['todo.addTask', 'budget.addCost'], hide: ['whiteboard', 'stream'] }), []);
  assert.deepEqual(phone({ lead: 'needs' }), []);
  assert.deepEqual(phone({}), []);
  assert.deepEqual(problems(minimal()), []);
});

test('bad blocks are refused with one plain sentence each', () => {
  const one = (p, text) => assert.deepEqual(phone(p), [text], JSON.stringify(p));
  assert.deepEqual(phone('x'), ['"phone" takes only bar, lead, add, hide.']);
  one({ tabs: [] }, '"phone" takes only bar, lead, add, hide.');
  one({ bar: [] }, 'phone.bar must be a list of 1 to 4 different module ids.');
  one({ bar: ['chat', 'todo', 'budget', 'research', 'travel'] }, 'phone.bar must be a list of 1 to 4 different module ids.');
  one({ bar: ['chat', 'chat'] }, 'phone.bar must be a list of 1 to 4 different module ids.');
  one({ bar: 'chat' }, 'phone.bar must be a list of 1 to 4 different module ids.');
  one({ bar: ['chat', 'nosuch'] }, 'phone.bar: "nosuch" is not a module this server has.');
  one({ lead: 'soon' }, 'phone.lead must be one of next, needs, on.');
  one({ add: 'todo.addTask' }, 'phone.add must be a list of at most 6 different adds, each written module.action.');
  one({ add: ['todo.addTask', 'todo.addTask'] }, 'phone.add must be a list of at most 6 different adds, each written module.action.');
  one({ add: ['addTask'] }, 'phone.add: "addTask" must be written module.action.');
  one({ add: ['nosuch.addTask'] }, 'phone.add: "nosuch" is not a module this server has.');
  one({ add: ['todo.addCost'] }, 'phone.add: To-do has no add called "addCost".');
  one({ add: ['travel.addTask'] }, 'phone.add: Itinerary has no add called "addTask".');
  one({ hide: ['nosuch'] }, 'phone.hide: "nosuch" is not a module this server has.');
  one({ hide: ['stream', 'stream'] }, 'phone.hide must be a list of different module ids.');
  one({ hide: 'stream' }, 'phone.hide must be a list of different module ids.');
});

test('the sentences are filed under the phone field', () => {
  assert.deepEqual(problems(minimal({ phone: { lead: 'x', add: ['nope'] } })).parts, ['phone', 'phone']);
});

test('cleanTemplate keeps the block as given, and {} for a template with none', () => {
  const block = { bar: ['chat', 'todo'], lead: 'on', add: ['todo.addTask'], hide: ['stream'] };
  assert.deepEqual(templates.cleanTemplate(minimal({ phone: block }), { manifests }).phone, block);
  assert.deepEqual(templates.cleanTemplate(minimal(), { manifests }).phone, {});
  assert.ok(templates.FIELDS.includes('phone'));
});

test('the templates carry the approved content, valid against the real manifests', () => {
  const travel = templates.get('travel').phone;
  assert.deepEqual(travel, { bar: ['travel', 'calendar', 'maps', 'budget'], lead: 'next', add: ['budget.addCost', 'research.savePhoto', 'research.addNote'], hide: ['whiteboard'] });
  const project = templates.get('project').phone;
  assert.deepEqual(project, { bar: ['schedule', 'todo', 'documents', 'calendar'], lead: 'needs', add: ['todo.addTask', 'research.addNote', 'research.savePhoto'], hide: ['whiteboard', 'stream'] });
  assert.deepEqual(templates.get('social').phone, { bar: ['chat', 'conference', 'polls', 'calendar'] }, 'Social leads with Chat and the Call: a built-in is a module id too');
  assert.deepEqual(templates.get('games').phone, { bar: ['documents', 'maps', 'research', 'calendar'] });
  assert.deepEqual(templates.get('learning').phone, { bar: ['goals', 'todo', 'documents', 'calendar'] });
  for (const id of ['travel', 'project', 'social', 'games', 'learning']) {
    const raw = JSON.parse(fs.readFileSync(new URL(`../templates/${id}.json`, import.meta.url), 'utf8'));
    assert.deepEqual(problems(raw), [], id);
    for (const m of raw.phone.bar) assert.ok(raw.modules[m], `${id}: ${m} is on the bar and in the template`);
  }
});

test('lookOf answers it per space, live; Home and a space on none read {}', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'check-phone-block-'));
  try {
    const store = new Store(tmp);
    store.templateById = (id) => templates.get(id) || null;
    templates.useLive(store, templates.get('travel'));
    const trip = store.addSpace({ name: 'Lisbon' });
    const work = store.addSpace({ name: 'Launch', template: 'project' });
    const games = store.addSpace({ name: 'Game night', template: 'games' });
    assert.equal(store.lookOf(trip.id).phone.lead, 'next');
    assert.equal(store.lookOf(work.id).phone.lead, 'needs');
    assert.deepEqual(store.lookOf(work.id).phone.hide, ['whiteboard', 'stream']);
    assert.deepEqual(store.lookOf(games.id).phone.bar, ['documents', 'maps', 'research', 'calendar'], 'its own template\'s bar, in an environment on Travel');
    assert.deepEqual(store.lookOf(store.addSpace({ name: 'Class', template: 'school' }).id).phone, {}, 'a template with no block');
    // a copy: changing the answer never changes the template
    store.lookOf(trip.id).phone.bar.push('x');
    assert.equal(templates.get('travel').phone.bar.length, 4);
    // live: the environment's template changes, Home follows
    templates.useLive(store, templates.get('project'));
    assert.equal(store.lookOf(null).phone.lead, 'needs');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('no phoneDefault anywhere in the server', () => {
  for (const f of ['store.js', 'templates.js', 'index.js']) assert.ok(!fs.readFileSync(new URL(`../server/${f}`, import.meta.url), 'utf8').includes('phoneDefault'), f);
});

if (failed) { console.error(`check-phone-block: ${failed} failed`); process.exit(1); }
console.log(`check-phone-block: ${n} checks passed`);
