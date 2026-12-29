#!/usr/bin/env node
/*
 * check-template-lens.mjs -- the resolver per space (documentation/plans/plan-templates-redesign.md, "Resolution per space";
 * step 2 of "Left to build").
 *
 * Part 1, the store and the module manager in node: which template a place reads (a space's own, else the environment's,
 * else none; the Lobby, Home and an unknown id the environment's; an aside its origin's), never two
 * templates mixed; the words (only space and member move, every locked word reads the default); the module set (the
 * modules enabled for the environment, in the catalog's order, whatever the template lists: plan-template-modules.md,
 * decision 3) and ModuleManager#onInSpace (enabled with what it requires, and the Lobby's rule; no template); module
 * names and icons; labels and settings carried as stored, ready for the manifest marks of step 3; reactions and icons
 * (the environment's own lists in their order, then the template's additions, a repeat of the environment's dropped;
 * decision 12 as corrected 2026-11-16); phases, the measure, the call and the workspace
 * as stored; a template id that no longer exists reading no template; prototype keys; and the memo
 * of templates by id never outliving an edit (a save, the host's templates, the installed modules, a new lookup).
 *
 * Part 2, the routes on a throwaway server (PORT=0, DATA_DIR under the system tmpdir, stopped by its pid; TEMPLATE=project, so
 * the environment reads the Project template): two spaces on different templates list the same modules (every one enabled,
 * whatever each template lists) with different names and icons (GET /api/modules/for-space, the module context), and read
 * different reactions and icons (GET /api/spaces/:id/look); a module enabled and left out of the template is on there
 * (its data and context answer), and a change of template turns nothing off; a module turned off for the environment is
 * off in every space; a member, a moderator, the owner, a link guest, a door guest and an outsider (who reads what an unknown
 * id reads); Home (nav) listing every enabled module whatever the environment's template; the AI never refused for
 * a space's template; an edit of a template read at once (names, not modules); a deleted template falling back.
 *
 * Part 3, hosted (BASE_DOMAIN): one environment's own template is never read, offered or named by another.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { waitForOutput } from './lib/wait.mjs';

process.env.TZ = 'UTC';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { Store } = require('../server/store.js');
const { ModuleManager } = require('../server/modules.js');
const templates = require('../server/templates.js');
const { DEFAULT_REACTION_LIST, DEFAULT_ICON_LIST } = require('../server/default-lists.js');
const CORE_ICONS = DEFAULT_ICON_LIST.map((i) => i.id); // a new environment's icon list: the built-in one

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`check-template-lens: ${name}: ${err.stack || err.message}`); }
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'check-template-lens-'));
const manifests = templates.bundledManifests();
const CATALOG = [...manifests.keys(), ...templates.BUILTIN_MODULE_IDS];

// A template checked and cleaned as every template is (problemsOf must answer []), against `with` (extra manifests by id).
function made(raw, withManifests = null) {
  const all = new Map([...manifests, ...(withManifests || [])]);
  const problems = templates.problemsOf(raw, { manifests: all });
  assert.deepEqual(problems, [], `${raw.id} is a valid template`);
  return templates.cleanTemplate(raw, { manifests: all });
}
// Two templates of our own, beside the bundled ones: one with additions, one lean (no AI Assistant, no Maps).
const PROJECT_RAW = {
  id: 'project', name: 'Project', description: 'A project.',
  words: { space: { one: 'project', many: 'projects' } },
  modules: { travel: { name: 'Project plan', icon: 'diagram-project' }, maps: {}, budget: { name: 'Effort' }, assistant: {}, chat: {}, conference: {} },
  call: { joinOnEntry: false, position: 'left', layout: 'strip' },
  workspace: { shared: [{ name: 'Workspace', shape: 'wide-narrow', areas: ['travel', 'maps'] }], tabs: [{ shared: 'Workspace', show: true }, { id: 'maps', show: false }] },
  phases: [{ id: 'start', label: 'Start' }, { id: 'build', label: 'Build', main: true }],
  phaseMeasure: 'progress',
  reactions: [{ id: 'ship', glyph: '\u{1F680}', label: 'Ship it' }],
  iconSet: ['diagram-project'],
};
const PROJECT = made(PROJECT_RAW);
const LEAN = made({ id: 'lean', name: 'Lean', description: 'Only the plan.', modules: { travel: { name: 'Plan' }, chat: {} } });

const fresh = (name, { env = null, extra = {} } = {}) => {
  const store = new Store(fs.mkdtempSync(path.join(tmp, `${name}-`)));
  const known = { project: PROJECT, lean: LEAN, ...extra };
  store.templateById = (id) => known[id] || templates.get(id) || null;
  store.enabledModuleIds = () => [...CATALOG];
  if (env) templates.useLive(store, store.templateById(env));
  return store;
};

// --- part 1: the store ---------------------------------------------------------------------------------------------------

await test('an environment with no template: every enabled module, the core words, the environment\'s reactions and icons (the built-in set while unedited), nothing added', () => {
  const store = fresh('none');
  const a = store.addSpace({ name: 'A' });
  const look = store.lookOf(a.id);
  assert.equal(look.template, null);
  assert.deepEqual(look.modules, CATALOG, 'the enabled list, in its order');
  assert.equal(typeof store.moduleOffered, 'undefined', 'no template gate on the store');
  assert.deepEqual(look.reactions, DEFAULT_REACTION_LIST);
  assert.deepEqual(look.icons, DEFAULT_ICON_LIST);
  assert.deepEqual([look.phases, look.phaseMeasure, look.call, look.labels, look.settings], [[], 'dates', {}, {}, {}], 'no template: nothing the template would carry (the call settings fall back to the built-in ones in server/call-settings.js)');
  assert.deepEqual(look.words, store.resolvedWords());
  // sharedWords() is resolvedWords() kept: the same object until the owner's words (or the template's) change, then the new ones.
  const shared = store.sharedWords();
  assert.deepEqual(shared, store.resolvedWords());
  assert.equal(store.sharedWords(), shared, 'unchanged words: the same object');
  store.updateSettings({ words: { space: { one: 'voyage', many: 'voyages' } } });
  assert.equal(store.sharedWords().space.one, 'voyage', 'the owner changed a word: the new one shows');
  store.updateSettings({ words: { space: null } });
  assert.equal(store.sharedWords().space.one, 'space', 'and back to the default');
  assert.equal('template' in store.spaceById(a.id), false, 'and a space made there records none: there is none to record');
  // A Store on its own (no environment's build) knows of no enabled module.
  const alone = new Store(fs.mkdtempSync(path.join(tmp, 'alone-')));
  assert.deepEqual(alone.lookOf(null).modules, []);
});

await test('two spaces on two templates: the same modules (the enabled list), different names, icons, reactions and icons; nothing mixed from the environment', () => {
  const store = fresh('two', { env: 'games' });
  const p = store.addSpace({ name: 'Bridge', template: 'project' });
  const g = store.addSpace({ name: 'Plain' }); // reads the environment's: games
  const lp = store.lookOf(p.id);
  const lg = store.lookOf(g.id);
  assert.equal(lp.template, 'project');
  assert.equal(lg.template, 'games', "a space made with none named records the environment's, and reads it");
  assert.deepEqual(lp.modules, CATALOG, 'every enabled module, in the catalog\'s order, not the template\'s list');
  assert.deepEqual(lg.modules, CATALOG, 'the same in a space on games');
  // (Gaming lists the Whiteboard since step 5 and leaves out both planners it does not use: Projects here.)
  assert.equal(Object.hasOwn(templates.get('games').modules, 'schedule'), false, 'games leaves Projects out of its list');
  assert.ok(lg.modules.includes('schedule'), 'and Projects is listed there all the same: it is enabled');
  assert.ok(lp.modules.includes('calendar'), 'the project template leaves Calendar out of its list; listed all the same');
  assert.deepEqual(lp.names.travel, { name: 'Project plan', icon: 'diagram-project' });
  assert.deepEqual(lg.names.schedule, { name: null, icon: null }, "games names no module: the manifest's own");
  assert.deepEqual(lp.names.budget, { name: 'Effort', icon: null });
  assert.deepEqual(lp.names.maps, { name: null, icon: null }, "unnamed: the manifest's own, never the environment template's");
  assert.deepEqual(lp.names.calendar, { name: null, icon: null }, "a module the template does not list: named, by the manifest's own name");
  assert.equal(lp.words.space.one, 'project');
  assert.equal(lp.words.member.one, 'member', "the project template has no member word: the default, not games' player");
  assert.equal(lg.words.member.one, 'player');
  assert.deepEqual(lp.reactions.slice(0, DEFAULT_REACTION_LIST.length), DEFAULT_REACTION_LIST, 'the environment\'s list first, whole');
  assert.deepEqual(lp.reactions.slice(DEFAULT_REACTION_LIST.length), [{ id: 'ship', glyph: '\u{1F680}', label: 'Ship it' }]);
  assert.deepEqual(lg.reactions, DEFAULT_REACTION_LIST, 'games adds none');
  assert.deepEqual(lp.icons.at(-1), { id: 'diagram-project', classes: 'fa-solid fa-diagram-project', label: 'diagram project' });
  assert.equal(lp.icons.length, CORE_ICONS.length + 1);
  assert.equal(lg.icons.length, CORE_ICONS.length);
  assert.deepEqual(lp.phases.map((x) => x.id), ['start', 'build']);
  assert.equal(lp.phaseMeasure, 'progress');
  assert.deepEqual(lp.call, { joinOnEntry: false, position: 'left', layout: 'strip' }, 'the call as stored');
  assert.deepEqual(lp.workspace, { shared: [{ name: 'Workspace', shape: 'wide-narrow', areas: ['travel', 'maps'] }], tabs: [{ shared: 'Workspace', show: true }, { id: 'maps', show: false }, { id: 'conference', show: true }] }, 'the workspace as stored');
  assert.deepEqual([lg.call, lg.workspace.layout, lg.workspace.shared], [{ joinOnEntry: true, position: 'top', layout: 'grid' }, undefined, [{ name: 'Working view', icon: 'diagram-project', shape: 'wide-split', areas: ['whiteboard', 'documents', 'polls'] }]], 'Gaming\'s Working view (step 5)');
  // The answer is the reader's own: changing it changes nothing stored or read again.
  lp.modules.push('not-a-module');
  lp.names.travel.name = 'Changed';
  lp.reactions.length = 0;
  assert.equal(store.lookOf(p.id).modules.includes('not-a-module'), false);
  assert.equal(store.lookOf(p.id).names.travel.name, 'Project plan');
  assert.equal(store.lookOf(p.id).reactions.length, DEFAULT_REACTION_LIST.length + 1);
  assert.equal(PROJECT.reactions.length, 1);
});

await test('resolution reads the environment\'s own lists, in their order, then the template\'s additions; a repeat of the environment\'s is dropped', () => {
  const store = fresh('own-lists', { env: 'games' });
  const reactions = [{ id: 'yes', glyph: '✅', label: 'Yes' }, ...DEFAULT_REACTION_LIST.filter((r) => r.id !== 'heart').reverse()];
  const icons = [{ id: 'cat', classes: 'fa-solid fa-cat', label: 'cat' }, ...DEFAULT_ICON_LIST.filter((i) => i.id !== 'dragon').slice(0, 20)];
  store.updateSettings({ reactions, icons });
  const repeats = made({ ...PROJECT_RAW, id: 'repeats', reactions: [{ id: 'yes', glyph: '\u{1F197}', label: 'Yes again' }, { id: 'tick', glyph: '✅', label: 'Tick' }, { id: 'heart', glyph: '❤️', label: 'Heart' }, { id: 'ship', glyph: '\u{1F680}', label: 'Ship it' }], iconSet: ['cat', 'dragon', DEFAULT_ICON_LIST[1].id, 'diagram-project'] });
  store.templateById = (id) => (id === 'repeats' ? repeats : templates.get(id) || null);
  const r = store.addSpace({ name: 'Repeats', template: 'repeats' });
  const plain = store.addSpace({ name: 'Plain' });
  const lr = store.lookOf(r.id);
  assert.deepEqual(lr.reactions, [...reactions, { id: 'heart', glyph: '❤️', label: 'Heart' }, { id: 'ship', glyph: '\u{1F680}', label: 'Ship it' }], 'by id or by glyph: dropped; Heart, removed by the environment, is this template\'s addition');
  assert.deepEqual(lr.icons.map((i) => i.id), [...icons.map((i) => i.id), 'dragon', 'diagram-project'], 'by id: dropped');
  assert.deepEqual(lr.reactions.slice(0, 6).map((x) => x.id), reactions.slice(0, 6).map((x) => x.id), 'the first six, the call\'s keys, are the environment\'s first six');
  assert.deepEqual([store.lookOf(plain.id).reactions, store.lookOf(plain.id).icons], [reactions, icons], 'a space on the environment\'s template (games adds none): the environment\'s lists exactly');
  assert.deepEqual([store.lookOf(null).reactions, store.lookOf(null).icons], [reactions, icons], 'Home too');
  // An empty reaction list: only the template's additions.
  store.updateSettings({ reactions: [] });
  assert.deepEqual(store.lookOf(plain.id).reactions, []);
  assert.deepEqual(store.lookOf(r.id).reactions.map((x) => x.id), ['yes', 'tick', 'heart', 'ship']);
});

await test('labels and settings are carried as the template stores them, ready for the manifest marks (step 3)', () => {
  const extra = new Map([['notes', { id: 'notes', name: 'Notes', version: '1.0.0', scope: ['space'], labels: { note: { one: 'note', many: 'notes' } }, settings: [{ key: 'tone', label: 'Tone', type: 'choice', scope: 'space', template: 'driven', default: 'calm', options: [{ value: 'calm', label: 'Calm' }, { value: 'loud', label: 'Loud' }] }] }]]);
  const marked = made({ id: 'marked', name: 'Marked', description: 'Labels.', modules: { notes: { labels: { note: { one: 'memo', many: 'memos' } }, settings: { tone: 'loud' } }, chat: {} } }, extra);
  const store = fresh('marked', { extra: { marked } });
  store.enabledModuleIds = () => [...CATALOG, 'notes'];
  const s = store.addSpace({ name: 'M', template: 'marked' });
  const look = store.lookOf(s.id);
  assert.deepEqual(look.labels, { notes: { note: { one: 'memo', many: 'memos' } } });
  assert.deepEqual(look.settings, { notes: { tone: 'loud' } });
  // Today no bundled manifest declares any, so a bundled template carries none.
  assert.deepEqual([store.lookOf(store.addSpace({ name: 'P', template: 'project' }).id).labels, store.lookOf(null).settings], [{}, {}]);
  // A module not enabled is not listed, whatever the template lists, and has no labels or settings in the answer.
  store.enabledModuleIds = () => [...CATALOG];
  assert.deepEqual(store.lookOf(s.id).modules, CATALOG);
  assert.deepEqual([store.lookOf(s.id).labels, store.lookOf(s.id).settings], [{}, {}]);
});

await test('locked words read the defaults in every space; Home, the Lobby, no space and an unknown id read the environment', () => {
  const store = fresh('words', { env: 'games' });
  const p = store.addSpace({ name: 'P', template: 'project' });
  const look = store.lookOf(p.id);
  for (const k of ['environment', 'aside', 'canvas', 'module', 'object', 'owner', 'moderator', 'guest', 'host', 'admin']) {
    assert.equal(look.words[k].one, k, `${k} is locked`);
  }
  assert.equal(look.words.home.many, 'Games', 'home is the environment\'s');
  assert.deepEqual(look.verbs, { enter: 'Enter', layout: 'Layout' });
  for (const id of [null, 'lobby', 'nosuchspace', '__proto__', 'constructor', '']) {
    const l = store.lookOf(id);
    assert.equal(l.template, null, String(id));
    assert.deepEqual(l.modules, CATALOG, String(id));
    assert.equal(l.words.space.one, 'game', String(id));
  }
  store.data.spaces.find((r) => r.id === 'lobby').template = 'project';
  assert.deepEqual([store.lookOf('lobby').template, store.lookOf('lobby').words.space.one], [null, 'game'], 'the Lobby never reads a template of its own');
  assert.equal(store.lookOf(null).words.space.one, 'game', "Home reads the environment's (games)");
});

await test('a template id that no longer exists reads no template; and an aside', () => {
  const store = fresh('fallback', { env: 'lean' });
  const p = store.addSpace({ name: 'P', template: 'project' });
  assert.equal(store.lookOf(p.id).template, 'project');
  const warned = [];
  const was = console.warn;
  console.warn = (m) => warned.push(String(m));
  try {
    store.data.spaces.find((r) => r.id === p.id).template = 'gone';
    const gone = store.lookOf(p.id);
    assert.deepEqual(gone.modules, CATALOG, 'the same enabled list');
    assert.equal(gone.template, null);
    assert.equal(gone.names.travel.name, null, "no template: the module's own name, not the environment's (lean) Plan");
    assert.equal(gone.words.space.one, 'space', 'the core words');
    assert.deepEqual(gone.phases, []);
  } finally { console.warn = was; }
  assert.equal(warned.filter((m) => m.includes('"gone"')).length, 1);
  store.data.spaces.find((r) => r.id === p.id).template = 'project';
  assert.equal(store.lookOf(p.id).names.travel.name, 'Project plan');
  // An aside reads its origin space's template, words and names; its phases stay the environment's (it has none).
  const aside = store.addAside([], p.id);
  const la = store.lookOf(aside.id);
  assert.deepEqual([la.template, la.words.space.one, la.modules.includes('maps'), la.names.travel.name], ['project', 'project', true, 'Project plan']);
  assert.deepEqual(la.phases, store.templatePhases ?? []);
  assert.equal(la.reactions.at(-1).id, 'ship', "the origin's additions");
  const orphan = store.addAside([], 'gone1234');
  assert.deepEqual([store.lookOf(orphan.id).template, store.lookOf(orphan.id).names.travel.name], [null, 'Plan'], 'its origin gone: the environment');
  // Another store's space id is no space here.
  const other = fresh('other');
  const o = other.addSpace({ name: 'O', template: 'project' });
  assert.deepEqual([store.lookOf(o.id).template, store.lookOf(o.id).names.travel.name], [null, 'Plan'], "another environment's space id reads this environment's template");
});

await test('prototype keys and odd values never reach a prototype or count as a module', () => {
  const store = fresh('proto', { env: 'lean' });
  const p = store.addSpace({ name: 'P', template: 'project' });
  for (const id of ['__proto__', 'constructor', 'toString']) {
    const d = store.moduleDisplay(id, p.id);
    assert.deepEqual([d.name, d.icon, d.templateName], [null, null, null], id);
  }
  const def = fresh('proto-default');
  const look = store.lookOf(p.id);
  for (const k of ['names', 'labels', 'settings']) assert.equal(Object.hasOwn(look[k], '__proto__'), false, k);
  // An enabled list with a key that is no module id (a hand-edited registry), or no string: never a key of the answer.
  def.enabledModuleIds = () => [...CATALOG, '__proto__', 'constructor ', 'A', 7, null, {}, 'maps'];
  const odd = def.lookOf(null);
  assert.deepEqual(odd.modules, CATALOG);
  assert.equal(Object.getPrototypeOf(odd.names), Object.prototype, "the answer's prototype is untouched");
  // The phases handed out are a copy: changing them changes no template.
  const ph = store.lookOf(p.id).phases;
  ph.push({ id: 'x', label: 'X' });
  ph[0].label = 'Changed';
  assert.deepEqual(PROJECT.phases.map((x) => x.label), ['Start', 'Build']);
  assert.equal({}.polluted, undefined);
});

// Whether the template a place reads lists module `id` (its names and settings then come from it; nothing about being on).
const lists = (store, place, id) => { const t = store.lensTemplateOf(place).template; return Boolean(t && Object.hasOwn(t.modules || {}, id)); };

await test('the memo of templates by id never outlives an edit: a save, the host\'s templates, the modules, a new lookup', () => {
  const live = new Map([['project', PROJECT]]);
  const store = fresh('memo', { env: 'lean' });
  store.templateById = (id) => live.get(id) || null;
  let host = 0;
  store.lensStamp = () => `h${host}`;
  const p = store.addSpace({ name: 'P', template: 'project' });
  let asked = 0;
  const counting = store.templateById;
  store.templateById = (id) => { asked += 1; return counting(id); };
  for (let i = 0; i < 50; i += 1) lists(store, p.id, 'maps');
  assert.equal(asked, 1, 'fifty asks, one lookup');
  // An edit through the host's templates (lensStamp): read on the very next ask.
  live.set('project', made({ ...PROJECT_RAW, modules: { travel: {}, chat: {} }, workspace: undefined }));
  assert.equal(lists(store, p.id, 'maps'), true, 'not yet told');
  host += 1;
  assert.equal(lists(store, p.id, 'maps'), false, 'told: read at once');
  // An edit saved in this environment (an owner's own template): every save is a new read.
  live.set('project', PROJECT);
  store.updateSettings({ allowReactions: true });
  assert.equal(lists(store, p.id, 'maps'), true, 'after a save');
  // A new lookup altogether.
  store.templateById = () => LEAN;
  assert.equal(lists(store, p.id, 'maps'), false, 'a new lookup is read at once');
});

await test("the environment's own template is read live from the catalog too, not only from the last useLive", () => {
  const live = new Map([['project', PROJECT]]);
  const store = fresh('env-live', { env: null });
  store.templateById = (id) => live.get(id) || null;
  let host = 0;
  store.lensStamp = () => `h${host}`;
  store.recordTemplate({ id: 'project', appliedAt: null, skipped: [] });
  templates.useLive(store, PROJECT);
  assert.equal(lists(store, null, 'maps'), true);
  live.set('project', made({ ...PROJECT_RAW, modules: { travel: {}, chat: {} }, workspace: undefined }));
  host += 1; // the host's templates changed; nothing called useLive
  assert.equal(lists(store, null, 'maps'), false, 'the edit is read at once');
  assert.equal(lists(store, 'lobby', 'maps'), false);
  live.delete('project');
  host += 1;
  assert.equal(lists(store, null, 'maps'), true, 'gone from the catalog: the last live template (here the project as it was)');
  templates.useLive(store, null);
  assert.equal(lists(store, null, 'calendar'), false, 'a missing one reads no template, as useTemplate sets it');
});

await test('ModuleManager#onInSpace: enabled (with what it requires) and the Lobby\'s rule; no template; the one check', () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'mm-'));
  const put = (id, lobby, requires = []) => {
    const d = path.join(dir, 'modules', id, 'versions', '1.0.0');
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'module.json'), JSON.stringify({ id, name: id, version: '1.0.0', scope: ['space'], ...(requires.length ? { requires } : {}), surfaces: { canvas: { entry: 'canvas.html', ...(lobby ? { lobby: true } : {}) } } }));
  };
  put('travel', false);
  put('maps', false);
  put('calendar', true);
  put('polls', true);
  put('needy', false, ['calendar']);
  const entry = (id, enabled = true) => ({ id, versions: ['1.0.0'], version: '1.0.0', enabled, approved: { permissions: [], hooks: [], refs: [], events: [], actions: [] }, source: 'upload' });
  fs.writeFileSync(path.join(dir, 'modules', 'registry.json'), JSON.stringify({ modules: { travel: entry('travel'), maps: entry('maps'), calendar: entry('calendar', false), polls: entry('polls'), needy: entry('needy') }, autoInstalled: [] }));
  const mm = new ModuleManager(dir);
  assert.equal('offeredIn' in mm, false, 'no template hook on the module manager');
  const store = fresh('mm', { env: 'lean' });
  const p = store.addSpace({ name: 'P', template: 'project' });
  const q = store.addSpace({ name: 'Q' }); // reads lean: travel and chat only
  const ALL = ['travel', 'maps', 'calendar', 'polls', 'needy'];
  const on = (spaceId) => ALL.filter((id) => mm.isOnIn(id, spaceId));
  assert.deepEqual(on(p.id), ['travel', 'maps', 'polls'], 'every enabled module, whatever the project template lists');
  assert.deepEqual(on(q.id), ['travel', 'maps', 'polls'], 'lean leaves Maps out of its list: on all the same');
  assert.deepEqual(on('lobby'), ['polls'], "the Lobby: enabled and the Lobby's rule");
  assert.deepEqual(on(null), ['travel', 'maps', 'polls'], 'no space: the same');
  assert.equal(mm.isOnIn('needy', p.id), false, 'enabled, but what it requires is off: off everywhere');
  assert.equal(mm.isOnIn('__proto__', p.id), false);
  assert.equal(mm.isOnIn('constructor', p.id), false);
  assert.equal(mm.onInSpace(mm.registry.modules.maps, mm.manifestOf('maps', '1.0.0'), q.id), true, 'the same answer asked by entry');
  assert.equal(mm.onInSpace(mm.registry.modules.calendar, mm.manifestOf('calendar', '1.0.0'), 'lobby'), false, 'off for the environment: off in the Lobby too');
  assert.equal(typeof ModuleManager.onInSpace, 'undefined', 'no second check');
  // Turning a module off for the environment turns it off in every space; its data stays.
  mm.registry.modules.maps.enabled = false;
  assert.deepEqual([on(p.id), on(q.id)], [['travel', 'polls'], ['travel', 'polls']]);
  assert.ok(fs.existsSync(path.join(dir, 'modules', 'maps', 'versions', '1.0.0', 'module.json')));
  const before = mm.revision;
  mm.save();
  assert.equal(mm.revision, before + 1, 'a save of the registry is a new revision');
});

await test('every reason the AI policy gives has a plain phrase on the owner\'s usage list (public/ai-use.js reasonWord)', () => {
  const { sentences } = require('../server/ai-policy.js');
  const reasons = Object.keys(sentences((k) => k));
  assert.equal(reasons.includes('not-here'), false, "no reason for a space's template: the enabled list is the one gate (module-off)");
  assert.ok(reasons.includes('module-off'));
  const src = fs.readFileSync(path.join(ROOT, 'public', 'ai-use.js'), 'utf8');
  const body = /export function reasonWord\(reason\) \{\s*const map = \{([\s\S]*?)\n  \};/.exec(src);
  assert.ok(body, 'reasonWord and its map are found');
  const keys = [...body[1].matchAll(/^\s*'?([a-z][a-z-]*)'?:/gm)].map((m) => m[1]);
  assert.deepEqual(reasons.filter((r) => !keys.includes(r)), [], 'a reason with no phrase');
  assert.equal(keys.includes('not-here'), false, 'the page keeps no phrase for a reason the server no longer sends');
});

// --- part 2: the routes ----------------------------------------------------------------------------------------------------

const PRODUCT = 'Testname';
function startServer(dataDir, env = {}) {
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, TEMPLATE: 'project', PORT: '0', DATA_DIR: dataDir, TZ: 'UTC', PRODUCT_NAME: PRODUCT, ENABLE_GUEST_DOOR: 'true', LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${out}`)); }, 20000);
    const onData = () => { const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve({ port: Number(m[1]), output: () => out, stop: () => new Promise((r) => { if (child.exitCode !== null) return r(); child.once('exit', r); child.kill('SIGTERM'); }) }); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
}
function call(server, host, method, urlPath, { body, cookie } = {}) {
  const payload = body === undefined ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const headers = { host: host ? `${host}.localhost:${server.port}` : `127.0.0.1:${server.port}`, accept: 'application/json' };
  if (payload) { headers['content-type'] = 'application/json'; headers['content-length'] = payload.length; }
  if (cookie) headers.cookie = cookie;
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: urlPath, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, json, text, headers: res.headers });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
const cookieOf = (res) => [].concat(res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
const ids = (r) => (r.json?.modules || []).map((m) => m.id).sort();

const servers = [];
try {
  const single = path.join(tmp, 'single');
  const server = await startServer(single, { ADMIN_PASSWORD: 'admin-password-1' });
  servers.push(server);
  // The environment's template (Project) installs and turns on its modules in the background at the start: wait for it.
  await waitForOutput(server, 'Applied the "project" template');
  const api = (cookie) => (method, url, body) => call(server, '', method, url, { cookie, body });
  const admin = api(cookieOf(await call(server, '', 'POST', '/api/login', { body: { login: 'admin', password: 'admin-password-1' } })));
  const installed = [];
  for (const id of ['travel', 'schedule', 'maps', 'budget', 'calendar', 'polls', 'todo', 'documents', 'whiteboard', 'assistant', 'research', 'vault', 'goals', 'stream', 'weather']) { // research and vault: Project turned them on; goals, stream and weather too (step 5)
    const r = await admin('POST', `/api/modules/bundled/${id}/install`);
    assert.ok([200, 201].includes(r.status) || /already installed/.test(r.json?.error || ''), `install ${id}: ${r.text}`);
    if (r.json?.module?.needsApproval) await admin('POST', `/api/modules/${id}/approve`, {});
    const on = await admin('PATCH', `/api/modules/${id}`, { enabled: true });
    if (on.status === 200) installed.push(id);
  }
  for (const id of ['travel', 'maps', 'budget', 'calendar']) assert.ok(installed.includes(id), `${id} is on: ${installed}`);
  const makeUser = async (login, role = 'member') => {
    const r = await admin('POST', '/api/users', { login, displayName: login, role, password: `${login}-password-1` });
    assert.equal(r.status, 201, r.text);
    return { key: r.json.user.key, as: api(cookieOf(await call(server, '', 'POST', '/api/login', { body: { login, password: `${login}-password-1` } }))) };
  };
  const owner = await makeUser('olive', 'owner');
  const mia = await makeUser('mia');
  const mo = await makeUser('mo');
  const out = await makeUser('ola');
  // The owner's own templates: a project (from travel, with additions) and a lean one (no AI Assistant, no Maps).
  assert.equal((await owner.as('POST', '/api/environment/templates', { from: 'travel', id: 'harbor', name: 'Harbor' })).status, 201);
  const projectEdit = await owner.as('PATCH', '/api/environment/templates/harbor', { words: { space: { one: 'project', many: 'projects' } }, modules: { travel: { name: 'Project plan', icon: 'diagram-project' }, maps: {}, budget: { name: 'Effort' }, assistant: {}, documents: {}, chat: {}, conference: {} }, workspace: { shared: [{ name: 'Workspace', shape: 'wide-narrow', areas: ['travel', 'maps'] }], tabs: [{ shared: 'Workspace', show: true }, { id: 'maps', show: true }] }, reactions: [{ id: 'ship', glyph: '\u{1F680}', label: 'Ship it' }], iconSet: ['diagram-project'] });
  assert.equal(projectEdit.status, 200, projectEdit.text);
  assert.equal((await owner.as('POST', '/api/environment/templates', { from: 'project', id: 'lean', name: 'Lean' })).status, 201);
  assert.equal((await owner.as('PATCH', '/api/environment/templates/lean', { modules: { travel: { name: 'Plan' }, calendar: {}, chat: {}, conference: {} }, workspace: { shared: [{ name: 'Workspace', shape: 'one', areas: [null] }], tabs: [{ shared: 'Workspace', show: true }, { id: 'calendar', show: true }] } })).status, 200);
  const bridge = (await admin('POST', '/api/spaces', { name: 'Bridge', members: [mia.key, mo.key], template: 'harbor' })).json.space;
  const camp = (await admin('POST', '/api/spaces', { name: 'Dragon', members: [mia.key, mo.key], template: 'games' })).json.space;
  const plain = (await admin('POST', '/api/spaces', { name: 'Plain', members: [mia.key] })).json.space;
  const leanSpace = (await admin('POST', '/api/spaces', { name: 'Lean', members: [mia.key], template: 'lean' })).json.space;
  assert.equal((await admin('PATCH', `/api/users/${mo.key}/spaces/${bridge.id}`, { permissions: { moderator: true } })).status, 200);
  const forSpace = (who, id) => who('GET', `/api/modules/for-space?space=${id}`);

  await test('two spaces on two templates list the same modules (every one enabled, whatever each lists), with different names and icons', async () => {
    const b = await forSpace(mia.as, bridge.id);
    const c = await forSpace(mia.as, camp.id);
    const p = await forSpace(mia.as, plain.id);
    assert.equal(b.status, 200, b.text);
    const canvasOn = installed.filter((id) => manifests.get(id)?.surfaces?.canvas && manifests.get(id).scope.includes('space'));
    assert.deepEqual(ids(p), [...canvasOn].sort(), 'the environment\'s template (Project): every module that is on, not only those it lists');
    assert.deepEqual(ids(b), [...canvasOn].sort(), 'harbor: every module that is on, not only those it lists');
    assert.deepEqual(ids(c), [...canvasOn].sort(), 'games: the same');
    // The case plan-template-modules.md step 1 adds: enabled for the environment, not in the space's template, on there.
    assert.equal(Object.hasOwn(templates.get('games').modules, 'schedule'), false, 'games does not list Projects');
    assert.ok(ids(c).includes('schedule'), 'and Projects is on in a games space');
    assert.ok(ids(b).includes('calendar'), 'harbor does not list Calendar, and it is on there');
    const named = (r, id) => r.json.modules.find((m) => m.id === id);
    assert.deepEqual([named(b, 'travel').name, named(b, 'travel').icon], ['Project plan', 'diagram-project']);
    assert.equal(named(c, 'schedule').name, manifests.get('schedule').name, "games names none: the manifest's");
    assert.deepEqual([named(p, 'travel').name, named(p, 'travel').icon], [manifests.get('travel').name, manifests.get('travel').icon], "Project names none for it: the manifest's");
    assert.equal(named(b, 'budget').name, 'Effort');
    const ctx = (who, id, sp) => who('GET', `/api/modules/${id}/context?scope=space&space=${sp}`);
    assert.equal((await ctx(mia.as, 'travel', bridge.id)).json.module.name, 'Project plan');
    assert.equal((await ctx(mia.as, 'schedule', camp.id)).json.module.name, manifests.get('schedule').name);
    assert.equal((await ctx(mia.as, 'travel', bridge.id)).json.locale.words.space.one, 'project');
    assert.equal(/"template"/.test((await ctx(mia.as, 'travel', bridge.id)).text), false, 'no template id reaches a module');
  });

  await test('reactions and icons per space: the environment\'s lists (the built-in set while unedited), then the template\'s additions', async () => {
    const look = async (who, id) => (await who('GET', `/api/spaces/${id}/look`)).json.look;
    const b = await look(mia.as, bridge.id);
    const c = await look(mia.as, camp.id);
    assert.deepEqual(b.reactions.slice(0, DEFAULT_REACTION_LIST.length), DEFAULT_REACTION_LIST);
    assert.deepEqual(b.reactions.slice(DEFAULT_REACTION_LIST.length), [{ id: 'ship', glyph: '\u{1F680}', label: 'Ship it' }]);
    assert.deepEqual(c.reactions, DEFAULT_REACTION_LIST);
    // The template's additions: its iconSet, then its home icon and its modules' icons (Harbor is a copy of Travel, whose
    // home icon is suitcase-rolling; diagram-project is both in its iconSet and Project plan's icon), read live.
    assert.deepEqual(b.icons.map((i) => i.id), [...CORE_ICONS, 'diagram-project', 'suitcase-rolling']);
    assert.deepEqual(c.icons.map((i) => i.id), CORE_ICONS);
    assert.deepEqual([b.phaseMeasure, c.phaseMeasure], ['dates', 'progress']);
    assert.equal(/"(project|Project|games|Games)"|"template"/.test(JSON.stringify({ ...b, words: null })), false, 'no template id or name in the look');
  });

  await test('a module the template leaves out is on there; a change of template turns nothing off; one turned off for the environment is off in every space', async () => {
    for (const [method, url, body] of [
      ['GET', `/api/modules/schedule/context?scope=space&space=${camp.id}`],
      ['GET', `/api/modules/schedule/data?scope=space&space=${camp.id}`],
      ['PUT', `/api/modules/schedule/data/work:x?scope=space&space=${camp.id}`, { value: { name: 'x' } }],
      ['GET', `/api/modules/schedule/settings/values?scope=space&space=${camp.id}`],
    ]) {
      const r = await mia.as(method, url, body);
      assert.ok(r.status >= 200 && r.status < 300, `${method} ${url}: games does not list Projects, and it answers: ${r.status} ${r.text}`);
    }
    // Someone not in the space learns nothing of what is on there (the personal sentence, or the space's own refusal),
    // never "not on".
    const outside = await out.as('GET', `/api/modules/schedule/data?scope=space&space=${camp.id}`);
    const onOutside = await out.as('GET', `/api/modules/documents/data?scope=space&space=${camp.id}`);
    assert.deepEqual([outside.status, outside.json], [onOutside.status, onOutside.json], `an outsider: ${outside.text} / ${onOutside.text}`);
    assert.equal(/not on in/.test(outside.text), false);
    // Data written in a space stays on through a change of template to one that does not list the module, and back.
    const before = ids(await forSpace(mia.as, bridge.id));
    const put = await mia.as('PUT', `/api/modules/maps/data/place:kept?scope=space&space=${bridge.id}`, { value: { name: 'Kept' } });
    assert.ok([200, 201].includes(put.status), put.text);
    assert.equal((await admin('PATCH', `/api/spaces/${bridge.id}`, { template: 'lean' })).status, 200);
    assert.deepEqual(ids(await forSpace(mia.as, bridge.id)), before, 'a change to lean (no Maps, no Budget listed) turns nothing off');
    const still = await mia.as('GET', `/api/modules/maps/data?scope=space&space=${bridge.id}`);
    assert.equal(still.status, 200, `Maps still answers under lean: ${still.text}`);
    assert.ok(JSON.stringify(still.json).includes('Kept'), 'with its data');
    assert.equal((await admin('PATCH', `/api/spaces/${bridge.id}`, { template: 'harbor' })).status, 200);
    assert.deepEqual(ids(await forSpace(mia.as, bridge.id)), before, 'and back: the same');
    // Turned off for the environment: off in every space, whatever any template lists; its data stays for when it is back.
    assert.equal((await admin('PATCH', '/api/modules/maps', { enabled: false })).status, 200);
    for (const sp of [bridge, camp, plain, leanSpace]) {
      assert.equal(ids(await forSpace(mia.as, sp.id)).includes('maps'), false, `Maps is off in ${sp.name}`);
      const r = await mia.as('GET', `/api/modules/maps/data?scope=space&space=${sp.id}`);
      assert.ok([403, 404].includes(r.status), `Maps data in ${sp.name}: ${r.status} ${r.text}`);
    }
    assert.equal((await admin('PATCH', '/api/modules/maps', { enabled: true })).status, 200);
    const back = await mia.as('GET', `/api/modules/maps/data?scope=space&space=${bridge.id}`);
    assert.equal(back.status, 200, back.text);
    assert.ok(JSON.stringify(back.json).includes('Kept'), 'back with its data');
    // The Lobby's rule stays: a module not made for the Lobby is not on there.
    const lobby = await mia.as('GET', '/api/modules/maps/data?scope=space&space=lobby');
    assert.equal(lobby.status, 404, `Maps in the Lobby: ${lobby.text}`);
    assert.match(lobby.json?.error || '', /^Maps can't be turned on in [^,]+, which is kept for chat/);
  });

  await test('who sees what: the owner, a moderator and a member see one set; guests a part of it; an outsider an unknown id', async () => {
    const base = ids(await forSpace(mia.as, bridge.id));
    assert.deepEqual(ids(await forSpace(mo.as, bridge.id)), base, 'a moderator');
    assert.deepEqual(ids(await forSpace(owner.as, bridge.id)), base, 'the owner');
    assert.deepEqual(ids(await forSpace(admin, bridge.id)), base, 'the admin');
    const unknown = await out.as('GET', '/api/modules/for-space?space=zzzzzzzz');
    const outsider = await forSpace(out.as, bridge.id);
    assert.deepEqual([outsider.status, outsider.json], [unknown.status, unknown.json], 'an outsider reads what an unknown id reads');
    assert.equal(/Project plan|Effort/.test(outsider.text), false);
    const outLook = await out.as('GET', `/api/spaces/${bridge.id}/look`);
    assert.deepEqual([outLook.status, outLook.json], [404, (await out.as('GET', '/api/spaces/zzzzzzzz/look')).json], 'nor its look');
    // A link guest of the campaign: never a module games leaves out, and never another space's.
    const link = (await admin('POST', `/api/spaces/${camp.id}/guest-link`, {})).json.space.guestToken;
    const joined = await call(server, '', 'POST', '/api/guest-join', { body: { token: link, name: 'Gus' } });
    assert.equal(joined.status, 200, joined.text);
    // A link guest is named by the link on every request (?guest=).
    const gus = (method, url, body) => call(server, '', method, `${url}${url.includes('?') ? '&' : '?'}guest=${encodeURIComponent(link)}`, { body });
    const gusSet = ids(await forSpace(gus, camp.id));
    const campSet = ids(await forSpace(mia.as, camp.id));
    assert.ok(gusSet.every((id) => campSet.includes(id)), `a link guest sees a part of the member's set: ${gusSet} of ${campSet}`);
    assert.ok(gusSet.length > 0, 'a link guest sees some modules');
    // A module turned off for the environment is off for a link guest too.
    assert.equal((await admin('PATCH', '/api/modules/polls', { enabled: false })).status, 200);
    const gusPolls = await gus('GET', `/api/modules/polls/data?scope=space&space=${camp.id}`);
    assert.ok([403, 404].includes(gusPolls.status), `Polls is off there for a guest too: ${gusPolls.text}`);
    assert.equal(ids(await forSpace(gus, camp.id)).includes('polls'), false);
    assert.equal((await admin('PATCH', '/api/modules/polls', { enabled: true })).status, 200);
    const gusOther = await forSpace(gus, bridge.id);
    const gusUnknown = await gus('GET', '/api/modules/for-space?space=zzzzzzzz');
    assert.deepEqual([gusOther.status, gusOther.json], [gusUnknown.status, gusUnknown.json], 'a link guest on another space reads what an unknown id reads');
    assert.equal(gusOther.status, 404);
    assert.equal(/Project plan|Effort/.test(gusOther.text), false);
    // A door guest in a space open to guests: the same rule.
    assert.equal((await admin('PATCH', `/api/spaces/${bridge.id}`, { entry: 'guests' })).status, 200);
    const door = await call(server, '', 'POST', '/api/guest-door', { body: { name: 'Dora' } });
    assert.equal(door.status, 201, door.text);
    const dora = api(cookieOf(door));
    const doraSet = ids(await forSpace(dora, bridge.id));
    assert.ok(doraSet.every((id) => base.includes(id)), `a door guest sees a part of the member's set: ${doraSet}`);
    assert.ok(doraSet.length > 0, 'a door guest sees some modules');
    const doraCamp = await forSpace(dora, camp.id);
    assert.ok([401, 403, 404].includes(doraCamp.status), `a space not open to guests: ${doraCamp.status}`);
    assert.equal(/Project/.test(doraCamp.text), false);
    assert.equal((await admin('PATCH', `/api/spaces/${bridge.id}`, { entry: 'invited' })).status, 200);
  });

  await test('settings: a module takes settings in every space it is on in, whatever the template lists; none in the Lobby when not made for it; a disabled one is 404', async () => {
    assert.ok(installed.includes('polls') && installed.includes('calendar'), `polls and calendar are on: ${installed}`);
    const notInLobby = /^Polls can't be turned on in [^,]+, which is kept for chat, the call and a few modules made for it\.$/;
    const stored = () => JSON.stringify(fs.existsSync(path.join(single, 'modules', 'polls')) ? fs.readdirSync(path.join(single, 'modules', 'polls'), { recursive: true }) : []);
    // Harbor does not list Polls: its settings are taken there all the same.
    for (const [who, label] of [[admin, 'the admin'], [owner.as, 'an owner'], [mo.as, 'its moderator']]) {
      const r = await who('PUT', `/api/modules/polls/settings/space?space=${bridge.id}`, { values: { addableByDefault: true } });
      assert.equal(r.status, 200, `${label}: ${r.text}`);
    }
    // In the Lobby, where Polls is not made to be, the write is refused and nothing is saved.
    const before = stored();
    const lobbyWrite = await admin('PUT', '/api/modules/polls/settings/space?space=lobby', { values: { addableByDefault: true } });
    assert.equal(lobbyWrite.status, 404, lobbyWrite.text);
    assert.match(lobbyWrite.json?.error || '', notInLobby);
    assert.equal(stored(), before, 'nothing saved by a refusal');
    const read = await mia.as('GET', '/api/modules/polls/settings/values?scope=space&space=lobby');
    assert.equal(read.status, 404, `and every read agrees: ${read.text}`);
    assert.match(read.json?.error || '', notInLobby);
    assert.equal((await mia.as('GET', `/api/modules/polls/settings/values?scope=space&space=${bridge.id}`)).status, 200);
    // A person's own setting, asked through a space whose template does not list the module: theirs, as with no space.
    assert.equal((await mia.as('PUT', `/api/modules/calendar/settings/person?space=${bridge.id}`, { values: { defaultView: 'week' } })).status, 200);
    assert.equal((await mia.as('PUT', '/api/modules/calendar/settings/person', { values: { defaultView: 'week' } })).status, 200);
    assert.equal((await mia.as('PUT', `/api/modules/calendar/settings/person?space=${plain.id}`, { values: { defaultView: 'day' } })).status, 200);
    // Someone who may enter a space (open to every account) but is not in it is told so first, whatever the space's template
    // lists (Plain, project; Bridge, harbor), as the data route answers them; nothing is saved.
    for (const sp of [bridge, plain]) assert.equal((await admin('PATCH', `/api/spaces/${sp.id}`, { entry: 'accounts' })).status, 200);
    const personal = 'this module is not available in that project for you'; // the environment's word (Project), never the space's own
    for (const sp of [bridge, plain]) {
      const r = await out.as('PUT', `/api/modules/calendar/settings/person?space=${sp.id}`, { values: { defaultView: 'week' } });
      assert.deepEqual([r.status, r.json?.error], [403, personal], `an outsider through ${sp.name}: ${r.text}`);
      const data = await out.as('GET', `/api/modules/calendar/data?scope=space&space=${sp.id}`);
      assert.deepEqual([data.status, data.json?.error], [403, personal], `and the data route agrees in ${sp.name}`);
    }
    for (const sp of [bridge, plain]) assert.equal((await admin('PATCH', `/api/spaces/${sp.id}`, { entry: 'invited' })).status, 200);
    // A module that is not installed or not on is still no module at all.
    for (const id of ['nosuch', '__proto__']) {
      const r = await admin('PUT', `/api/modules/${id}/settings/space?space=${bridge.id}`, { values: {} });
      assert.equal(r.status, 404, `${id}: ${r.text}`);
    }
  });

  await test('a link guest asking about another space reads the same 404 as an unknown id whether or not that space\'s template lists the module (GitHub #685)', async () => {
    const link = (await admin('POST', `/api/spaces/${camp.id}/guest-link`, {})).json.space.guestToken;
    const gus = (url) => call(server, '', 'GET', `${url}&guest=${encodeURIComponent(link)}`);
    const answers = [];
    for (const [id, sp, label] of [['maps', bridge.id, 'listed there'], ['polls', bridge.id, 'not listed there'], ['maps', plain.id, 'project there']]) {
      for (const route of ['data', 'context', 'settings/values']) {
        const r = await gus(`/api/modules/${id}/${route}?scope=space&space=${sp}`);
        answers.push([route, r.status, r.json?.error]);
        assert.equal(r.status, 404, `${id} ${route}, ${label}: ${r.text}`);
      }
    }
    assert.equal(new Set(answers.map(([, st, e]) => `${st}|${e}`)).size, 1, `one answer for all: ${JSON.stringify(answers)}`);
    for (const route of ['data', 'context', 'settings/values']) {
      const none = await gus(`/api/modules/maps/${route}?scope=space&space=zzzz9999`);
      assert.deepEqual([none.status, none.json?.error], answers.find(([r]) => r === route).slice(1), `${route}: the same as an unknown id`);
    }
  });

  await test('Home and the Lobby list every enabled module whatever the environment\'s template: a switch turns nothing off', async () => {
    const nav = async () => (await mia.as('GET', '/api/modules/nav')).json.modules.map((m) => m.id).sort();
    const navAll = await nav();
    assert.ok(navAll.includes('maps') && navAll.includes('travel'), `the environment's template: every page (${navAll})`);
    const plainBefore = ids(await forSpace(mia.as, plain.id));
    const sw = await owner.as('PATCH', '/api/settings', { template: 'lean' });
    assert.equal(sw.status, 200, sw.text);
    // offeredAtHome is gone: lean does not list Maps, and Maps is on Home all the same.
    assert.deepEqual(await nav(), navAll, 'lean leaves Maps out of its list: Home lists it all the same');
    // A space that exists keeps the template it recorded, with the same modules on; one made now records lean and reads its names.
    assert.deepEqual(ids(await forSpace(mia.as, plain.id)), plainBefore, 'a switch of the environment\'s template turns nothing off');
    assert.notEqual((await forSpace(mia.as, plain.id)).json.modules.find((m) => m.id === 'travel').name, 'Plan', 'a space that exists keeps what it recorded');
    const fresh = (await admin('POST', '/api/spaces', { name: 'Fresh', members: [mia.key] })).json.space;
    assert.equal(fresh.template, 'lean', "a space made with none named records the environment's template");
    assert.equal((await forSpace(mia.as, fresh.id)).json.modules.find((m) => m.id === 'travel').name, 'Plan', "lean's name for it");
    const lobby = ids(await forSpace(mia.as, 'lobby'));
    assert.ok(lobby.length > 0 && lobby.every((id) => installed.includes(id) && manifests.get(id).surfaces.canvas.lobby === true), `the Lobby: every enabled module made for it (${lobby})`);
    assert.equal((await owner.as('PATCH', '/api/settings', { template: 'project' })).status, 200);
    assert.deepEqual(await nav(), navAll, 'back to Project: the same');
  });

  await test('the AI: never refused for a space\'s template; off for the environment, off everywhere (module-off)', async () => {
    // Lean does not list the AI Assistant: the AI is asked there as anywhere else (not set up here, so that is the reason).
    const lean = await mia.as('GET', `/api/spaces/${leanSpace.id}/ai`);
    assert.equal(lean.status, 200, lean.text);
    const bridgeAi = await mia.as('GET', `/api/spaces/${bridge.id}/ai`);
    assert.deepEqual([lean.json.available, lean.json.reason, lean.json.why], [bridgeAi.json.available, bridgeAi.json.reason, bridgeAi.json.why], 'a space whose template leaves it out reads as one that lists it');
    assert.notEqual(lean.json.reason, 'not-here');
    assert.equal(/not one of this/.test(lean.text), false);
    assert.equal((await admin('PATCH', '/api/modules/assistant', { enabled: false })).status, 200);
    for (const sp of [leanSpace, bridge]) {
      const r = await mia.as('GET', `/api/spaces/${sp.id}/ai`);
      assert.deepEqual([r.json.available, r.json.reason], [false, 'module-off'], `${sp.name}: ${r.text}`);
    }
    assert.equal((await admin('PATCH', '/api/modules/assistant', { enabled: true })).status, 200);
  });

  await test('an edit of a template is read at once (its names; never which modules are on); a template in use cannot be deleted; once it is moved off, it can', async () => {
    const before = await forSpace(mia.as, bridge.id);
    assert.ok(ids(before).includes('budget'));
    const edit = await owner.as('PATCH', '/api/environment/templates/harbor', { modules: { travel: { name: 'Roadmap' }, maps: {}, assistant: {}, documents: {}, chat: {}, conference: {} } });
    assert.equal(edit.status, 200, edit.text);
    const after = await forSpace(mia.as, bridge.id);
    assert.deepEqual(ids(after), ids(before), 'Budget left out of the list: still on');
    assert.equal(after.json.modules.find((m) => m.id === 'travel').name, 'Roadmap', 'the new name at once');
    assert.equal((await mia.as('GET', `/api/modules/budget/data?scope=space&space=${bridge.id}`)).status, 200);
    const refused = await owner.as('DELETE', '/api/environment/templates/harbor');
    assert.deepEqual([refused.status, refused.json], [409, { error: 'This template is in use by Bridge. Pick another template there first.' }]);
    assert.equal((await forSpace(mia.as, bridge.id)).json.modules.find((m) => m.id === 'travel').name, 'Roadmap', 'nothing moved');
    assert.equal((await admin('PATCH', `/api/spaces/${bridge.id}`, { template: 'games' })).status, 200);
    const gone = await owner.as('DELETE', '/api/environment/templates/harbor');
    assert.deepEqual([gone.status, gone.json], [200, { ok: true }]);
    assert.deepEqual(ids(await forSpace(mia.as, bridge.id)), ids(await forSpace(mia.as, plain.id)), 'the same enabled set');
    assert.equal((await forSpace(mia.as, bridge.id)).json.modules.find((m) => m.id === 'travel').name, manifests.get('travel').name, "games names no Travel: the module's own");
  });
  await server.stop();

  // --- part 3: hosted ------------------------------------------------------------------------------------------------------
  const hosted = path.join(tmp, 'hosted');
  const hs = await startServer(hosted, { BASE_DOMAIN: 'localhost', ADMIN_LOGIN: 'boss', ADMIN_PASSWORD: 'host-password-1' });
  servers.push(hs);
  const hostCookie = cookieOf(await call(hs, 'admin', 'POST', '/api/host/login', { body: { login: 'boss', password: 'host-password-1' } }));
  const console_ = (method, url, body) => call(hs, 'admin', method, url, { cookie: hostCookie, body });

  await test('hosted: one environment\'s own template is never read, offered or named by another', async () => {
    for (const slug of ['one', 'two']) {
      const r = await console_('POST', '/api/host/environments', { slug, name: slug.toUpperCase(), template: 'project', owner: { login: `owner-${slug}`, password: `owner-${slug}-password-1` } });
      assert.equal(r.status, 201, r.text);
    }
    const as = async (slug) => {
      const c = cookieOf(await call(hs, slug, 'POST', '/api/login', { body: { login: `owner-${slug}`, password: `owner-${slug}-password-1` } }));
      return (method, url, body) => call(hs, slug, method, url, { cookie: c, body });
    };
    const one = await as('one');
    const two = await as('two');
    for (const who of [one, two]) {
      const r = await who('POST', '/api/modules/bundled/travel/install');
      assert.ok([200, 201].includes(r.status), r.text);
      assert.equal((await who('PATCH', '/api/modules/travel', { enabled: true })).status, 200);
    }
    assert.equal((await one('POST', '/api/environment/templates', { from: 'project', id: 'secret-lens', name: 'Secret lens' })).status, 201);
    assert.equal((await one('PATCH', '/api/environment/templates/secret-lens', { modules: { travel: { name: 'Hidden name' }, chat: {} }, workspace: { shared: [{ name: 'Workspace', shape: 'one', areas: [null] }], tabs: [{ shared: 'Workspace', show: true }] } })).status, 200);
    const s1 = (await one('POST', '/api/spaces', { name: 'S1', template: 'secret-lens' })).json.space;
    assert.equal((await one('GET', `/api/modules/for-space?space=${s1.id}`)).json.modules.find((m) => m.id === 'travel').name, 'Hidden name');
    const refused = await two('POST', '/api/spaces', { name: 'S2', template: 'secret-lens' });
    assert.deepEqual([refused.status, refused.json.error], [400, 'There is no template called secret-lens.']);
    const s2 = (await two('POST', '/api/spaces', { name: 'S2' })).json.space;
    const r2 = await two('GET', `/api/modules/for-space?space=${s2.id}`);
    assert.equal(r2.text.includes('Hidden name'), false);
    assert.equal(r2.json.modules.find((m) => m.id === 'travel').name, manifests.get('travel').name);
    // The first environment's space id, asked in the second, is no space there.
    const cross = await two('GET', `/api/modules/for-space?space=${s1.id}`);
    assert.equal(cross.status, 404);
    assert.equal(cross.text.includes('Hidden name'), false);
    assert.equal((await two('GET', '/api/environment/templates')).json.templates.some((t) => t.id === 'secret-lens'), false);
  });
} finally {
  for (const s of servers) await s.stop().catch(() => {});
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(failed ? `check-template-lens: ${failed} failed` : `check-template-lens: ${n} checks passed`);
process.exit(failed ? 1 : 0);
