#!/usr/bin/env node
/*
 * check-layout-tabs.mjs -- Workspaces, steps 1 and 2 (documentation/plans/plan-workspaces.md, GitHub #744), and the module workspace
 * declaration (plan-shared-workspaces.md, step 1):
 *   1. The ids. The host lists only the Workspace; every other tab is a module's declared workspace (calendar, maps, conference,
 *      whiteboard, documents, schedule (Projects), todo), listed while its module is on, the call service, the environment's switch
 *      and the permission allow it. A space's defaultLayout accepts one while it is on, and is refused (400) after. That no host list
 *      names a module workspace is tools/check-module-workspaces.mjs's.
 *   2. The owner's tabs. A space's `tabs` { order?, hide? }: the shape check (cleanTabs, strict for a PATCH, lenient on
 *      read), the space record, who may write it (owners, the admin and a moderator of that space), what GET
 *      .../layouts answers for each kind of viewer (the order, `shown`, `tabs` only for who may set them, a guest none),
 *      that a person changes none of them (no rename, re-icon or hide of one's own: the route is gone, issue #1091), the
 *      closed-space rules, and the environment export and import round trip.
 * The shape checks and the lists run in-process; the routes run against throwaway servers.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const layoutsLib = require('../server/layouts.js');
const { cleanTabs, tabsOf, KEEP_ONE } = layoutsLib;
const { Store } = require('../server/store.js');
const { exportApp, SPACE_FIELDS } = require('../server/environment-export.js');

let n = 0;
const ok = (cond, label) => { assert.ok(cond, label); n += 1; };
const same = (got, want, label) => { assert.deepEqual(got, want, label); n += 1; };
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `check-layout-tabs-${name}-`));

// The ids the modules declare here, in their default order (server/module-workspaces.js, by id). The old Workspace is no tab (plan-shared-workspaces.md, decision 13).
const DECLARED = ['calendar', 'conference', 'documents', 'maps', 'schedule', 'todo', 'whiteboard'];
const IDS = DECLARED;
// Every module the server declares a workspace for (the unit cases above pass their own `known`; the server cases see these).
const ALL_IDS = [...DECLARED, ...['budget', 'goals', 'polls', 'research', 'travel', 'vault']].sort();
// The workspaces these spaces list: the modules this check turns on and the call. This environment has no template, so a space starts with no saved tabs: every workspace the server declares, in id order, none hidden.
const INSTALLED = DECLARED.filter((id) => ['calendar', 'whiteboard', 'documents', 'conference'].includes(id)); // the four this check turns on (Conference is the call's), in id order
const without = (...gone) => INSTALLED.filter((id) => !gone.includes(id));
// What a shipped template says about the module tabs (templates/<id>.json, `workspace.tabs`): its order, and which it shows. The shared ones ({ shared }) are not module tabs.
const SHIPPED = fs.readdirSync(path.join(ROOT, 'templates')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
const templateTabs = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', `${id}.json`), 'utf8')).workspace.tabs.filter((t) => t.id);
// The tabs a space made on that template shows, in its order, among the modules on here.
const shownOn = (id, here) => templateTabs(id).filter((t) => t.show && here.includes(t.id)).map((t) => t.id);
// The workspaces a written order does not name: appended to it in id order (and shown).
const LEFT_OUT = ['budget', 'goals', 'polls', 'research', 'travel', 'vault'];
// What a refused tab id is told: which one, and what to do (the list the person holds is out of date; saving it again cannot work).
const NOT_HERE = /^(A workspace in the list \(".*"\)|The old Workspace) is not here any more\. Cancel and open Set up again to see the current list\.$/;
const noHere = (id) => `A workspace in the list ("${id}") is not here any more. Cancel and open Set up again to see the current list.`;
const OLD_WORKSPACE = 'The old Workspace is not here any more. Cancel and open Set up again to see the current list.';
// A shared workspace's id, as the tabs read it (`l` and six characters).
const SH1 = 'lqa2b3c';
const SH2 = 'lzz9x8y';

// --- the host names no workspace ------------------------------------------------------------------------------------------
{
  same(['PAGE_BASE_ID' in layoutsLib, 'HOST_WORKSPACE_IDS' in require('../server/module-workspaces.js')], [false, false], 'the server keeps no id for the old Workspace (plan-shared-workspaces.md, decision 13)');
  const sharedDir = tmp('ids');
  fs.copyFileSync(path.join(ROOT, 'public/layout-ids.js'), path.join(sharedDir, 'layout-ids.mjs'));
  const shared = await import(pathToFileURL(path.join(sharedDir, 'layout-ids.mjs')).href);
  fs.rmSync(sharedDir, { recursive: true, force: true });
  same(['LAYOUT_IDS', 'LAYOUT_NAMES', 'LAYOUT_ICONS'].filter((k) => k in shared), [], 'public/layout-ids.js holds no workspace of the page\'s own (plan-shared-workspaces.md, step 3): every tab is the server\'s');
  same(shared.workspacesOf([
    { id: 'whiteboard', name: 'Whiteboard', icon: 'chalkboard', workspace: {} },
    { id: 'maps', name: 'Maps', icon: 'map-location-dot', surfaces: { workspace: { name: 'The map' } } },
    { id: 'polls', name: 'Polls', icon: 'square-poll-vertical' },
    { id: 'Bad id', name: 'Nope', workspace: {} },
  ]), [{ id: 'maps', name: 'The map', icon: 'map-location-dot' }, { id: 'whiteboard', name: 'Whiteboard', icon: 'chalkboard' }], 'the page reads a module\'s declaration: its own name and icon unless the declaration gives one; a module with none, and a malformed id, are left out');
  for (const [file, pattern] of [
    ['space-setup.js', /import \{ WORKSPACE_ID, isSavedLayoutId \} from '\.\/layout-ids\.js';/],
    ['tab-list.js', /import \{ WORKSPACE_ID \} from '\.\/layout-ids\.js';/],
    ['primary-nav.js', /import \{ WORKSPACE_ID, isSavedLayoutId \} from '\.\/layout-ids\.js';/],
    ['opens-with.js', /import \{ isSavedLayoutId \} from '\.\/layout-ids\.js';/]
  ]) {
    const src = fs.readFileSync(path.join(ROOT, 'public', file), 'utf8');
    ok(pattern.test(src), `public/${file} imports the one list`);
    ok(!/'whiteboard', 'documents'|whiteboard: \[?'/.test(src), `public/${file} keeps no hand-kept copy of the ids`);
  }
}

// --- cleanTabs: the shape ---------------------------------------------------------------------------------------------
{
  // `known`: the ids the modules declare here (the callers that can ask the modules pass it; a stored list read at start does not).
  const strict = (v) => cleanTabs(v, { strict: true, known: DECLARED });
  const refused = (v, pattern, label) => {
    const out = strict(v);
    ok(out.error && !out.tabs, `${label}: refused (${JSON.stringify(out)})`);
    assert.match(out.error, pattern, label);
    assert.match(out.error, /^[A-Z"][^\n]*\.$/, `${label}: one plain sentence`);
  };
  same(strict(null), { tabs: null }, 'null clears');
  same(strict({}), { tabs: null }, '{} clears');
  same(strict({ order: IDS }), { tabs: null }, 'the default order is nothing stored');
  same(strict({ order: [], hide: [] }), { tabs: null }, 'empty lists are nothing stored');
  same(strict({ order: ['conference', 'calendar'] }).tabs, { order: ['conference', 'calendar', 'documents', 'maps', 'schedule', 'todo', 'whiteboard'] }, 'a missing id is added at the end, in the default order');
  same(strict({ hide: ['documents', 'conference'] }).tabs, { hide: ['conference', 'documents'] }, 'hide is kept in the order');
  same(strict({ order: ['documents'], hide: ['maps'] }).tabs, { order: ['documents', 'calendar', 'conference', 'maps', 'schedule', 'todo', 'whiteboard'], hide: ['maps'] });
  same(strict({ order: null, hide: ['maps'] }).tabs, { hide: ['maps'] }, 'null for a list is none');
  refused('maps', /\{ order, hide \}/, 'text');
  refused([], /\{ order, hide \}/, 'a list');
  refused(7, /\{ order, hide \}/, 'a number');
  refused({ order: IDS, shown: [] }, /"shown"/, 'a key it does not take');
  refused({ order: 'calendar' }, /order must be a list/, 'order not a list');
  refused({ hide: { 0: 'maps' } }, /hide must be a list/, 'hide not a list');
  refused({ order: ['nosuch'] }, NOT_HERE, 'an unknown id');
  refused({ hide: ['nosuch'] }, NOT_HERE, 'an unknown id in hide');
  refused({ order: [7] }, NOT_HERE, 'a number as an id');
  refused({ order: [null] }, NOT_HERE, 'null as an id');
  refused({ order: [['maps']] }, NOT_HERE, 'a list as an id');
  refused({ order: [{ id: 'maps' }] }, NOT_HERE, 'an object as an id');
  refused({ order: ['__proto__'] }, NOT_HERE, '__proto__');
  refused({ order: ['constructor'] }, NOT_HERE, 'constructor');
  refused({ order: ['Maps'] }, NOT_HERE, 'a different case');
  refused({ order: ['map'] }, NOT_HERE, 'the old id of Maps is not an alias');
  refused({ hide: ['workspace'] }, NOT_HERE, 'the old Workspace is no tab: refused in hide, as any unknown id');
  refused({ order: ['workspace'] }, NOT_HERE, 'and in order');
  refused({ order: ['maps', 'maps'] }, /listed twice/, 'an id twice');
  refused({ hide: ['maps', 'maps'] }, /listed twice/, 'an id twice in hide');
  refused({ order: [...IDS, 'maps'] }, /at most 7/, 'more than there are layouts');
  refused({ order: Array.from({ length: 5000 }, () => 'x') }, /at most 7/, 'a long list is cut off before it is read');
  // Shared workspaces (`l` and six characters) are tabs beside the modules' (plan-shared-workspaces.md, step 2): known when the caller lists them.
  const withShared = (v, extra = {}) => cleanTabs(v, { strict: true, known: [...DECLARED, SH1, SH2], ...extra });
  same(withShared({ order: [SH2, 'calendar'], hide: [SH1] }).tabs, { order: [SH2, 'calendar', 'conference', 'documents', 'maps', 'schedule', 'todo', 'whiteboard', SH1], hide: [SH1] }, 'a shared id is a tab: in order and in hide, the rest at the end in the default order');
  same(withShared({ order: [...DECLARED, SH1, SH2] }), { tabs: null }, 'the default order puts the shared ones after the modules\' (in the order they were made): nothing stored');
  same(withShared({ order: ['lnoone1'] }), { error: noHere('lnoone1') }, 'a shared id that is not in this space');
  same(cleanTabs({ order: [SH1] }, { strict: true, known: DECLARED }), { error: noHere(SH1) }, 'a shared id the caller does not list is refused');
  // The "at least one" rule (decision 5): `keep` is what is on here; a hide that covers all of it is refused, a person's own never counts.
  const keepAll = [...DECLARED, SH1, SH2];
  same(withShared({ hide: keepAll }, { keep: keepAll }), { error: 'Keep at least one workspace on.' }, 'every workspace hidden: refused');
  same(withShared({ hide: [...keepAll].reverse() }, { keep: keepAll }), { error: 'Keep at least one workspace on.' }, 'in any order');
  ok(withShared({ hide: keepAll.slice(1) }, { keep: keepAll }).tabs, 'one left on: fine');
  ok(withShared({ hide: DECLARED }, { keep: keepAll }).tabs, 'a shared one left on: fine');
  ok(withShared({ hide: keepAll }, { keep: [] }).tabs, 'with nothing on here there is nothing to keep: not refused');
  ok(withShared({ hide: ['calendar', 'conference'] }, { keep: ['calendar', 'conference'] }).error === KEEP_ONE, 'only what is on here counts');
  ok(cleanTabs({ hide: keepAll }, { known: keepAll, keep: keepAll }).tabs, 'a stored list is never refused for it (read, not a request)');
  // Without the modules' ids (a stored list read at start, an import) any well-formed id passes, in the order given.
  const loose = (v) => cleanTabs(v, { strict: true }).tabs;
  same(loose({ order: ['calendar', 'zebra', SH1], hide: ['zebra'] }), { order: ['calendar', 'zebra', SH1], hide: ['zebra'] }, 'a well-formed id is kept while the modules are not known');
  same(cleanTabs({ order: ['Bad Id'] }, { strict: true }), { error: noHere('Bad Id') }, 'a badly formed one is not');
  // `held`: ids the space's own record holds that are not known any more are dropped, not refused; any other unknown id still is.
  const holding = (v, held) => cleanTabs(v, { strict: true, known: DECLARED, held });
  same(holding({ order: ['map', ...IDS, 'gonemodule'], hide: ['map', 'maps'] }, ['map', 'gonemodule', ...IDS]), { tabs: { hide: ['maps'] } }, 'an id the record holds and nothing declares is dropped, in order and in hide');
  same(holding({ order: ['map', 'nosuch'] }, ['map']), { error: noHere('nosuch') }, 'one the record does not hold is refused, held ids beside it or not');
  same(holding({ order: ['map'] }, []).error, noHere('map'), 'nothing held: refused');
  same(holding({ order: ['map'] }, null).error, noHere('map'), 'no record given: refused');
  same(cleanTabs({ order: ['map'] }, { strict: true, held: ['map'] }), { tabs: { order: ['map'] } }, 'with no modules known the id is well-formed and stays (held changes nothing)');
  same(holding({ order: ['documents', 'documents', 'map', 'map'] }, ['map']), { error: '"documents" is listed twice.' }, 'a repeated declared id is still refused beside a held one');
  same(holding({ order: [...IDS, ...Array.from({ length: 9 }, (_, i) => `gone${i}x`)] }, Array.from({ length: 9 }, (_, i) => `gone${i}x`)), { tabs: null }, 'the count is of the ids that stay, so a record with many stale ids can save');
  same(holding({ order: [...IDS, 'zzz'] }, ['zzz']).tabs, null, 'held is no extension of known: the saved list is the declared ids');
  // Read (lenient): the file or an import is cleaned, never refused.
  const lenient = (v) => cleanTabs(v).tabs;
  same(lenient({ order: ['nosuch', 'maps', 'maps', 7, 'workspace'], hide: ['workspace', 'nosuch', 'documents', 'documents'], extra: 1 }), { order: ['nosuch', 'maps'], hide: ['nosuch', 'documents'] }, 'a stored list is cleaned on read: repeats, numbers and the old Workspace go; a well-formed id stays');
  same(cleanTabs({ order: ['nosuch', 'maps'], hide: ['documents', 'x'] }, { known: DECLARED }).tabs, { order: ['maps', 'calendar', 'conference', 'documents', 'schedule', 'todo', 'whiteboard'], hide: ['documents'] }, 'and with the modules\' ids, an id no module declares is dropped');
  same(lenient('junk'), null, 'junk reads as nothing');
  same(lenient(['maps']), null, 'a list reads as nothing');
  same(lenient({ order: 'maps', hide: 5 }), null, 'lists that are not lists read as nothing');
  same(tabsOf(undefined, DECLARED), { order: IDS, hide: [] }, 'unset reads as the defaults');
  same(tabsOf(undefined), { order: [], hide: [] }, 'with no workspaces named, none');
  same(tabsOf({ order: ['conference'], hide: ['maps'] }, DECLARED), { order: ['conference', 'calendar', 'documents', 'maps', 'schedule', 'todo', 'whiteboard'], hide: ['maps'] }, 'tabsOf is whole');
  same(tabsOf({ order: [SH2, 'conference'], hide: [SH1] }, [...DECLARED, SH1, SH2]).order, [SH2, 'conference', 'calendar', 'documents', 'maps', 'schedule', 'todo', 'whiteboard', SH1], 'a shared workspace is whole in it too');
  same(tabsOf({ order: [SH1, 'conference'], hide: [SH1] }, DECLARED), { order: ['conference', 'calendar', 'documents', 'maps', 'schedule', 'todo', 'whiteboard'], hide: [] }, 'and a deleted one is left out');
  same(tabsOf({ order: ['gone', 'conference'], hide: ['gone'] }, DECLARED).order.includes('gone'), false, 'and leaves out an id no module declares (its module is not installed)');
  const t = tabsOf(undefined, DECLARED);
  t.order.push('x');
  same(tabsOf(undefined, DECLARED).order, IDS, 'and a copy, not the list itself');
  ok(JSON.stringify(strict({ order: [...IDS].reverse(), hide: IDS.slice(1) })).length < 400, 'the largest record is small');
}

// --- the store: the space record --------------------------------------------------------------------------------------
{
  const dir = tmp('store');
  const store = new Store(dir);
  // What server/index.js sets from the modules' declarations (a bare Store knows none).
  store.workspaceIds = () => DECLARED;
  store.workspaceWord = (id) => ({ whiteboard: 'Whiteboard', maps: 'Maps' }[id] || id);
  const a = store.addSpace({ name: 'Alpha', creator: null });
  ok(!('tabs' in a), 'a new space has no tabs');
  let space = store.updateSpace(a.id, { tabs: { order: ['conference'], hide: ['documents'] } });
  same(space.tabs, { order: ['conference', 'calendar', 'documents', 'maps', 'schedule', 'todo', 'whiteboard'], hide: ['documents'] }, 'kept whole');
  same(new Store(dir).spaceById(a.id).tabs, space.tabs, 'read back as written');
  space = store.updateSpace(a.id, { name: 'Alpha 2' });
  same(space.tabs, new Store(dir).spaceById(a.id).tabs, 'another field leaves it');
  assert.throws(() => store.updateSpace(a.id, { tabs: { hide: ['workspace'] } }), (e) => e.status === 400 && e.message === OLD_WORKSPACE, 'the old Workspace is no tab');
  assert.throws(() => store.updateSpace(a.id, { tabs: { hide: DECLARED } }), (e) => e.status === 400 && e.message === 'Keep at least one workspace on.', 'hiding every workspace that is on is refused');
  assert.throws(() => store.updateSpace(a.id, { tabs: { order: ['nosuch'] }, name: 'Changed' }), (e) => e.status === 400);
  same([store.spaceById(a.id).name, store.spaceById(a.id).tabs.hide], ['Alpha 2', ['documents']], 'a refused change changes nothing (the name in the same body too)');
  n += 1;
  space = store.updateSpace(a.id, { tabs: { hide: ['maps'] } });
  same(space.tabs, { hide: ['maps'] }, 'the whole set replaces what was there');
  space = store.updateSpace(a.id, { tabs: null });
  ok(!('tabs' in space) && !('tabs' in new Store(dir).spaceById(a.id)), 'null clears it, and nothing is stored');
  store.updateSpace(a.id, { tabs: { hide: ['maps'] } });
  store.updateSpace(a.id, { tabs: {} });
  ok(!('tabs' in store.spaceById(a.id)), '{} clears it');
  // A hand-edited file is cleaned on read.
  const file = path.join(dir, 'app.json');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  raw.spaces.find((s) => s.id === a.id).tabs = { order: ['Bad Id', 'documents', 'documents', 'workspace'], hide: ['workspace', 'maps', 'X'], extra: 1 };
  fs.writeFileSync(file, JSON.stringify(raw));
  same(new Store(dir).spaceById(a.id).tabs, { order: ['documents'], hide: ['maps'] }, 'a stored record is cleaned on read (a well-formed id stays: the modules are not known yet when it is read; the old Workspace goes)');
  // A space seeded before the workspaces changed holds ids nothing declares now (an old id of Maps, a module that was uninstalled, a
  // shared workspace's id that is gone). The record keeps them (the modules are not known when it is read), Set up sends the record's
  // tabs back whole, and that save must not be refused for ids the record itself handed out. Seen in Set up: "There is no such layout here."
  raw.spaces.find((s) => s.id === a.id).tabs = { order: ['map', 'documents', 'gonemodule', 'lold001'], hide: ['map', 'maps', 'gonemodule'] };
  fs.writeFileSync(file, JSON.stringify(raw));
  const old = new Store(dir);
  old.workspaceIds = () => DECLARED;
  const held = old.spaceById(a.id).tabs;
  same([held.order.includes('map'), held.order.includes('gonemodule'), held.order.includes('lold001')], [true, true, true], 'the record still holds the ids that nothing declares');
  const whole = { order: [...held.order, ...DECLARED.filter((x) => !held.order.includes(x))], hide: [...held.hide] };
  const saved = old.updateSpace(a.id, { tabs: whole }).tabs;
  same(saved, { order: ['documents', 'calendar', 'conference', 'maps', 'schedule', 'todo', 'whiteboard'], hide: ['maps'] }, 'the whole list as the page sends it saves, and the stored list holds no id that is not declared');
  same(new Store(dir).spaceById(a.id).tabs, saved, 'and that is what is read back');
  assert.throws(() => old.updateSpace(a.id, { tabs: { order: ['map'] } }), (e) => e.status === 400 && e.message === noHere('map'), 'once dropped the id is no tab: the record no longer holds it, so it is refused as any unknown id');
  assert.throws(() => old.updateSpace(a.id, { tabs: { order: ['nosuch'] } }), (e) => e.status === 400 && e.message === noHere('nosuch'), 'an id the record never held is refused, and the sentence names it');
  raw.spaces.find((s) => s.id === a.id).tabs = { order: ['map', ...Array.from({ length: 12 }, (_, i) => `gone${i}x`), 'documents'] };
  fs.writeFileSync(file, JSON.stringify(raw));
  const crowded = new Store(dir);
  crowded.workspaceIds = () => DECLARED;
  ok(crowded.updateSpace(a.id, { tabs: { order: crowded.spaceById(a.id).tabs.order, hide: ['maps'] } }).tabs, 'more ids than there are workspaces is no refusal when the extra ones are the record\'s own stale ones (was: "can name each layout once, at most 7")');
  raw.spaces.find((s) => s.id === a.id).tabs = 'junk';
  fs.writeFileSync(file, JSON.stringify(raw));
  ok(!('tabs' in new Store(dir).spaceById(a.id)), 'junk reads as none');
  // defaultLayout: a fixed layout's id is accepted while it is on, refused (400) after; the stand-in says what is on.
  store.systemLayoutOn = (spaceId, id) => id === 'conference' || id === 'documents';
  same(store.updateSpace(a.id, { defaultLayout: 'conference' }).defaultLayout, 'conference', 'conference accepted while on');
  same(store.updateSpace(a.id, { defaultLayout: 'documents' }).defaultLayout, 'documents');
  assert.throws(() => store.updateSpace(a.id, { defaultLayout: 'whiteboard' }), (e) => e.status === 400 && e.message === "Whiteboard is not on in this space, so it can't be the first visit.");
  assert.throws(() => store.updateSpace(a.id, { defaultLayout: 'maps' }), (e) => e.status === 400 && /^Maps is not on/.test(e.message));
  same(store.spaceById(a.id).defaultLayout, 'documents', 'a refusal leaves the default');
  same(store.defaultLayoutOf(a.id), null, 'a fixed layout is not a shared layout: defaultLayoutOf answers null');
  assert.throws(() => store.updateSpace(a.id, { defaultLayout: 'workspace' }), (e) => e.status === 404, 'the old Workspace is no workspace: refused, and the default stays');
  same(store.spaceById(a.id).defaultLayout, 'documents');
  store.updateSpace(a.id, { defaultLayout: null });
  ok(!('defaultLayout' in store.spaceById(a.id)), 'null means none');
  store.updateSpace(a.id, { defaultLayout: 'conference' });
  store.syncDefaultLayout(a.id);
  same(store.spaceById(a.id).defaultLayout, 'conference', 'a layout clean-up leaves a fixed id');
  // Removing the space takes its record (tabs live on it).
  store.removeSpace(a.id);
  ok(!store.spaceById(a.id), 'the space and its tabs go together');
  fs.rmSync(dir, { recursive: true, force: true });
}

// --- the environment copy -----------------------------------------------------------------------------------------------
{
  ok(SPACE_FIELDS.includes('tabs'), 'tabs is on the environment copy');
  const copy = exportApp({ spaces: [{ id: 'aaaa', name: 'A', members: [], tabs: { order: ['conference'], hide: ['maps'] } }, { id: 'bbbb', name: 'B', members: [] }] });
  same(copy.spaces[0].tabs, { order: ['conference'], hide: ['maps'] }, 'copied');
  ok(!('tabs' in copy.spaces[1]), 'and absent where unset');
  const dir = tmp('import');
  const source = new Store(dir);
  const sp = source.addSpace({ name: 'Trip', creator: null });
  source.updateSpace(sp.id, { tabs: { order: ['documents', 'conference'], hide: ['whiteboard'] } });
  const exported = exportApp(JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8')));
  const dir2 = tmp('import2');
  fs.writeFileSync(path.join(dir2, 'app.json'), JSON.stringify({ ...exported, spaces: exported.spaces.map((s) => (s.id === sp.id ? { ...s, tabs: { ...s.tabs, order: [...s.tabs.order, 'No Such'] } } : s)) }));
  same(new Store(dir2).spaceById(sp.id).tabs, source.spaceById(sp.id).tabs, 'an imported copy reads back the same (an ill-formed id in it dropped)');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(dir2, { recursive: true, force: true });
}

// --- Projects (`schedule`, Thomas 2026-11-23): an existing space's saved tabs without the new id get it at the end -----
{
  const dir = tmp('projects');
  const a = new Store(dir).addSpace({ name: 'Saved before', creator: null });
  const file = path.join(dir, 'app.json');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  raw.spaces.find((x) => x.id === a.id).tabs = { order: ['conference', 'workspace', 'calendar', 'maps', 'whiteboard', 'documents'], hide: ['documents'] };
  fs.writeFileSync(file, JSON.stringify(raw));
  const read = new Store(dir).spaceById(a.id).tabs;
  same(read, { order: ['conference', 'calendar', 'maps', 'whiteboard', 'documents'], hide: ['documents'] }, 'a saved order is read as saved (the old Workspace in it is dropped)');
  same(tabsOf(read, DECLARED).order, ['conference', 'calendar', 'maps', 'whiteboard', 'documents', 'schedule', 'todo'], 'and a workspace it leaves out follows it, last (its hide does not name it, so it is shown)');
  same(tabsOf({ hide: ['maps'] }, DECLARED).order.slice(-2), ['todo', 'whiteboard'], 'and a space with no saved order lists the modules\' own by id');
  fs.rmSync(dir, { recursive: true, force: true });
}

// --- the routes, against throwaway servers ----------------------------------------------------------------------------
const servers = [];
async function startServer(extra = {}, dir = tmp('server')) {
  plainData(dir); // an environment with no template yet (a fresh install must name one), as these checks always started
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dir, ADMIN_PASSWORD: 'testpass1234', ...extra },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${out}`)); }, 25000);
    const onData = (d) => { out += d; const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
  const srv = { child, dir, port };
  srv.call = async (method, urlPath, { body, token, cookie } = {}) => {
    const headers = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers.authorization = `Bearer ${token}`;
    if (cookie) headers.cookie = cookie;
    const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, text, cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
  };
  srv.expect = async (label, status, method, urlPath, options) => {
    const r = await srv.call(method, urlPath, options);
    assert.equal(r.status, status, `${label}: ${method} ${urlPath} answered ${r.status} ${r.text}`);
    if (status >= 400) assert.match(r.json?.error || '', /^[A-Z"].*\.$|^[a-z].*$/, `${label}: a sentence (${r.text})`);
    n += 1;
    return r;
  };
  servers.push(srv);
  return srv;
}
const stopAll = () => Promise.all(servers.map((s) => new Promise((resolve) => { if (s.child.exitCode !== null) return resolve(); s.child.once('exit', resolve); s.child.kill('SIGTERM'); })));

try {
  const srv = await startServer({ LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret', ENABLE_GUEST_DOOR: 'true' });
  const { call, expect } = srv;
  const admin = (await call('POST', '/api/login', { body: { login: 'admin', password: 'testpass1234' } })).json.token;
  for (const m of ['calendar', 'whiteboard', 'documents']) {
    await expect(`${m} installs`, 201, 'POST', `/api/modules/bundled/${m}/install`, { token: admin, body: {} });
    await expect(`${m} turns on`, 200, 'PATCH', `/api/modules/${m}`, { token: admin, body: { enabled: true } });
  }
  const mk = async (login, role = 'member') => (await expect(`make ${login}`, 201, 'POST', '/api/users', { token: admin, body: { login, displayName: login, role, password: 'memberpass1234' } })).json.user.key;
  const keys = { owner: await mk('olive', 'owner'), mod: await mk('mona'), member: await mk('mia'), other: await mk('otto'), modB: await mk('mox') };
  const space = async (name, members, entry) => {
    const id = (await expect(`space ${name}`, 200, 'POST', '/api/spaces', { token: admin, body: { name, members } })).json.space.id;
    // This environment has no template, so a new space starts with no shared workspace (tools/check-template-seed.mjs checks the seeding).
    same((await expect('layouts', 200, 'GET', `/api/spaces/${id}/layouts`, { token: admin })).json.shared, [], 'a space with no template starts with no shared workspace');
    await expect('members', 200, 'PATCH', `/api/spaces/${id}`, { token: admin, body: { members } });
    if (entry) await expect('entry', 200, 'PATCH', `/api/spaces/${id}`, { token: admin, body: { entry } });
    return id;
  };
  const A = await space('Alpha', [keys.mod, keys.member], 'guests');
  const B = await space('Beta', [keys.modB, keys.member]);
  await expect('mona moderates Alpha', 200, 'PATCH', `/api/users/${keys.mod}/spaces/${A}`, { token: admin, body: { permissions: { moderator: true } } });
  await expect('mox moderates Beta', 200, 'PATCH', `/api/users/${keys.modB}/spaces/${B}`, { token: admin, body: { permissions: { moderator: true } } });
  const T = { admin };
  for (const [who, login] of [['owner', 'olive'], ['mod', 'mona'], ['member', 'mia'], ['other', 'otto'], ['modB', 'mox']]) T[who] = (await call('POST', '/api/login', { body: { login, password: 'memberpass1234' } })).json.token;
  const link = (await expect('guest link', 200, 'POST', `/api/spaces/${A}/guest-link`, { token: admin, body: {} })).json.space.guestToken;
  const asGuest = `?guest=${encodeURIComponent(link)}`;
  const doorCookie = (await expect('door guest', 201, 'POST', '/api/guest-door', { body: { name: 'Sam' } })).cookie;
  const L = (id) => `/api/spaces/${id}/layouts`;
  const P = (id) => `/api/spaces/${id}`;
  const idsOf = async (id, token) => (await expect('ids', 200, 'GET', L(id), { token })).json.system.map((l) => l.id);

  // -- step 1: the ids come and go ---------------------------------------------------------------------------------
  same(await idsOf(A, T.member), INSTALLED, 'a member: the modules\' own order, by id, with Map left out (no Maps)');
  let got = (await call('GET', L(A), { token: T.member })).json;
  const byId = Object.fromEntries(got.system.map((l) => [l.id, l]));
  same([byId.conference.icon, byId.whiteboard.icon, byId.documents.icon], ['video', 'chalkboard', 'file-lines'], 'icons');
  same([byId.conference.modules, byId.whiteboard.modules, byId.documents.modules], [[], [{ id: 'whiteboard', mode: 'dock' }], [{ id: 'documents', mode: 'dock' }]], 'Conference loads an empty layout; the others dock their module');
  same(got.system.map((l) => [l.tab, l.shown]), got.system.map(() => [true, true]), 'all shown, all tabs, on day one');
  same([byId.conference.defaultName, byId.whiteboard.defaultName, byId.documents.defaultName], ['Conference', 'Whiteboard', 'Documents'], 'names: the module\'s own, as the environment shows it');
  ok(!('tabs' in got), 'a member is not given the tabs');
  ok(got.canSetDefault === false, 'and cannot set them');
  for (const [who, token] of [['admin', T.admin], ['owner', T.owner], ['moderator of the space', T.mod]]) {
    const r = (await call('GET', L(A), { token })).json;
    same([r.canSetDefault, r.tabs], [true, { order: ALL_IDS, hide: [] }], `${who}: canSetDefault and the tabs, whole (no template here: every workspace the server declares, in id order, none hidden)`);
  }
  // No existence leaks and no tabs for a guest: system is [] and nothing about tabs.
  for (const [who, query, extra] of [['guest link', asGuest, {}], ['door guest', `?space=${A}`, { cookie: doorCookie }]]) {
    const r = await call('GET', `${L(A)}${query}`, extra);
    same([r.status, r.json?.system, 'tabs' in (r.json || {}), r.json?.canSetDefault], [200, [], false, false], `${who}: no layouts, no tabs, cannot set them`);
  }
  await expect('someone not in the space', 403, 'GET', L(A), { token: T.other }); // open to guests, not to otto: he is not in it
  await expect('moderator of another space', 403, 'GET', L(A), { token: T.modB });
  await expect('nobody', 401, 'GET', L(A));
  // The module and the permission: Whiteboards and Documents follow their module and read permission; Conference the
  // permission and the environment's switch.
  await expect('members lose the whiteboard', 200, 'PATCH', '/api/roles/member', { token: admin, body: { 'module.whiteboard.view': false } });
  same(await idsOf(A, T.member), without('whiteboard'), 'Whiteboards is not listed without the read permission');
  same(await idsOf(A, T.mod), INSTALLED, 'a moderator also has the moderator role\'s grants, so keeps it');
  same(await idsOf(A, T.owner), INSTALLED, 'the owner still has it (Maps, Projects and To-do are not installed here)');
  await expect('members get it back', 200, 'PATCH', '/api/roles/member', { token: admin, body: { 'module.whiteboard.view': true } });
  await expect('members lose the conference', 200, 'PATCH', '/api/roles/member', { token: admin, body: { conference: false } });
  same(await idsOf(A, T.member), without('conference'), 'Conference is not listed without the permission');
  same((await idsOf(A, T.owner)).includes('conference'), true, 'the owner keeps it');
  await expect('members get the conference back', 200, 'PATCH', '/api/roles/member', { token: admin, body: { conference: true } });
  await expect('the module turns off', 200, 'PATCH', '/api/modules/documents', { token: admin, body: { enabled: false } });
  same(await idsOf(A, T.member), without('documents'), 'Documents goes with its module');
  same(await idsOf(A, T.owner), without('documents'), 'for the owner too');
  await expect('default Documents while off', 400, 'PATCH', P(A), { token: T.owner, body: { defaultLayout: 'documents' } });
  await expect('and back on', 200, 'PATCH', '/api/modules/documents', { token: admin, body: { enabled: true } });
  await expect('the switch', 200, 'PATCH', '/api/settings', { token: admin, body: { conferenceEnabled: false } });
  same(await idsOf(A, T.owner), without('conference'), 'the environment\'s switch takes Conference from everyone, the owner included');
  let r = await expect('default conference with the switch off', 400, 'PATCH', P(A), { token: T.owner, body: { defaultLayout: 'conference' } });
  same(r.json.error, "Conference is not on in this space, so it can't be the first visit.", 'the sentence');
  await expect('the switch back', 200, 'PATCH', '/api/settings', { token: admin, body: { conferenceEnabled: true } });

  // defaultLayout accepts the new ids while they are on, and the first visit says so (a guest follows to the Workspace).
  for (const id of ['conference', 'whiteboard', 'documents']) {
    r = await expect(`default ${id}`, 200, 'PATCH', P(A), { token: T.owner, body: { defaultLayout: id } });
    same(r.json.space.defaultLayout, id, `${id} accepted`);
    same((await call('GET', L(A), { token: T.member })).json.firstVisit.layout, id, `${id}: the first visit`);
    same((await call('GET', `${L(A)}${asGuest}`)).json.firstVisit.layout, null, `${id}: a guest has no tabs and this space has no shared workspace, so nothing`);
  }
  await expect('default Map, no Maps', 400, 'PATCH', P(A), { token: T.owner, body: { defaultLayout: 'maps' } });
  await expect('default nonsense', 404, 'PATCH', P(A), { token: T.owner, body: { defaultLayout: 'nosuch' } });
  await expect('default a number', 400, 'PATCH', P(A), { token: T.owner, body: { defaultLayout: 7 } });
  await expect('a member sets the default', 403, 'PATCH', P(A), { token: T.member, body: { defaultLayout: 'conference' } });
  await expect('null clears', 200, 'PATCH', P(A), { token: T.owner, body: { defaultLayout: null } });

  // -- step 2: who may write tabs -----------------------------------------------------------------------------------
  const tabs = { order: ['conference', 'calendar', 'maps', 'whiteboard', 'documents', 'schedule', 'todo'], hide: ['documents'] };
  // What the server keeps of it: whole, the ids it was not sent following in id order (and shown).
  const stored = { order: [...tabs.order, ...LEFT_OUT], hide: tabs.hide };
  for (const [who, token] of [['owner', T.owner], ['admin', T.admin], ['moderator of the space', T.mod]]) {
    r = await expect(`${who} writes tabs`, 200, 'PATCH', P(A), { token, body: { tabs: { order: ['documents'], hide: ['maps'] } } });
    same(r.json.space.tabs, { order: ['documents', 'budget', 'calendar', 'conference', 'goals', 'maps', 'polls', 'research', 'schedule', 'todo', 'travel', 'vault', 'whiteboard'], hide: ['maps'] }, `${who}: stored whole`);
  }
  for (const [who, token, status] of [['a member', T.member, 403], ['a moderator of another space', T.modB, 404], ['someone not in the space', T.other, 403], ['nobody', undefined, 401]]) {
    r = await call('PATCH', P(A), { token, body: { tabs } });
    ok(r.status === status || (who === 'a moderator of another space' && r.status === 403), `${who} is refused (${r.status})`);
    ok(!JSON.stringify(r.json).includes('conference'), `${who}: the answer says nothing of the tabs`);
  }
  same((await call('GET', P(A), { token: T.admin })).json.space.tabs, { order: ['documents', 'budget', 'calendar', 'conference', 'goals', 'maps', 'polls', 'research', 'schedule', 'todo', 'travel', 'vault', 'whiteboard'], hide: ['maps'] }, 'refusals changed nothing');
  await expect('a guest link writes tabs', 401, 'PATCH', `${P(A)}${asGuest}`, { body: { tabs } });
  await expect('a door guest writes tabs', 401, 'PATCH', P(A), { cookie: doorCookie, body: { tabs } });
  // A moderator may send tabs with the other moderator fields, and not with an owners-only field.
  await expect('a moderator: tabs with the first visit', 200, 'PATCH', P(A), { token: T.mod, body: { tabs, defaultLayout: null } });
  await expect('a moderator: a layout is the template\'s', 403, 'PATCH', P(A), { token: T.mod, body: { tabs, layout: { shape: 'one', areas: [null] } } });
  await expect('a moderator: tabs with a name', 403, 'PATCH', P(A), { token: T.mod, body: { tabs: null, name: 'Mine' } });
  same((await call('GET', P(A), { token: T.admin })).json.space.name, 'Alpha', 'and nothing of it applied');
  r = (await expect('the moderator\'s Set up read carries the tabs', 200, 'GET', P(A), { token: T.mod })).json.space;
  same(r.tabs, stored, 'tabs is a moderator\'s field (the ids it did not send follow, in id order)');
  ok(!('name' in r), 'and only the moderator\'s fields');
  await expect('the other space\'s moderator reads Set up', 403, 'GET', P(A), { token: T.modB });

  // -- bad shapes: 400, one sentence, nothing changed ---------------------------------------------------------------
  const bad = async (label, body, sentence) => {
    const res = await expect(label, 400, 'PATCH', P(A), { token: T.owner, body: { tabs: body } });
    if (sentence) assert.match(res.json.error, sentence, label);
    same((await call('GET', P(A), { token: T.admin })).json.space.tabs, stored, `${label}: nothing changed`);
  };
  await bad('text', 'maps', /\{ order, hide \}/);
  await bad('a list', ['maps'], /\{ order, hide \}/);
  await bad('a number', 5, /\{ order, hide \}/);
  await bad('an unknown key', { order: ALL_IDS, shown: [] }, /"shown"/);
  await bad('order not a list', { order: 'maps' }, /order must be a list/);
  await bad('an unknown id', { order: ['nosuch'] }, NOT_HERE);
  await bad('an id that is Object prototype', { hide: ['__proto__'] }, NOT_HERE);
  await bad('the old Workspace in hide', { hide: ['workspace'] }, NOT_HERE);
  await bad('hide every workspace that is on', { hide: ALL_IDS }, /^Keep at least one workspace on\.$/);
  await bad('an id twice', { order: ['maps', 'maps'] }, /listed twice/);
  await bad('too many', { order: [...ALL_IDS, ...ALL_IDS] }, /at most 13/);
  await bad('hide with objects', { hide: [{ id: 'maps' }] }, NOT_HERE);
  // Bounds: the largest body a person can make is small and stored whole.
  r = await expect('the largest', 200, 'PATCH', P(A), { token: T.owner, body: { tabs: { order: [...ALL_IDS].reverse(), hide: ALL_IDS.filter((id) => id !== 'calendar') } } });
  same(r.json.space.tabs, { order: [...ALL_IDS].reverse(), hide: [...ALL_IDS].reverse().filter((id) => id !== 'calendar') }, 'every workspace but one hidden is allowed');
  r = await expect('null', 200, 'PATCH', P(A), { token: T.owner, body: { tabs: null } });
  ok(!('tabs' in r.json.space) && !('tabs' in (await call('GET', P(A), { token: T.admin })).json.space), 'null clears it: nothing is stored');
  await expect('the default order is nothing', 200, 'PATCH', P(A), { token: T.owner, body: { tabs: { order: ALL_IDS } } });
  ok(!('tabs' in (await call('GET', P(A), { token: T.admin })).json.space), 'the default order stores nothing');
  await expect('an Aside id', 404, 'PATCH', '/api/spaces/zzzz9999', { token: T.owner, body: { tabs } });
  await expect('tabs on an Aside\'s layouts', 404, 'GET', L('zzzz9999'), { token: T.owner });

  // -- GET: the owner's order, `shown`, and the person's own tab ----------------------------------------------------
  await expect('the owner sets the tabs', 200, 'PATCH', P(A), { token: T.owner, body: { tabs } });
  got = (await expect('member reads', 200, 'GET', L(A), { token: T.member })).json;
  same(got.system.map((l) => [l.id, l.shown, l.tab]), [['conference', true, true], ['calendar', true, true], ['whiteboard', true, true], ['documents', false, false]], 'the owner\'s order, and Documents hidden: shown false and no tab');
  same(got.system[3].modules, [{ id: 'documents', mode: 'dock' }], 'the hidden layout itself is still listed with its modules');
  ok(!('tabs' in got), 'a member still gets no tabs');
  same((await call('GET', L(A), { token: T.mod })).json.tabs, stored, 'a moderator gets the owner\'s record');
  same((await call('GET', `${L(A)}${asGuest}`)).json.system, [], 'a guest still has none');
  // A person changes none of the owner's tabs (issue #1091): no route renames, re-icons or hides one for oneself.
  const SYS = `${L(A)}/system`;
  for (const [id, body] of [['documents', { name: 'Papers', icon: 'couch' }], ['conference', { name: 'Call page' }], ['whiteboard', { tab: false }], ['documents', { tab: true }]]) {
    same((await call('PATCH', `${SYS}/${id}`, { token: T.member, body })).status, 404, `no route for ${id} ${JSON.stringify(body)}`);
  }
  same((await call('GET', L(A), { token: T.member })).json.system.find((l) => l.id === 'whiteboard').pinned, true, 'a shown one is pinned');
  same((await call('GET', L(A), { token: T.member })).json.system.find((l) => l.id === 'documents').pinned, false, 'a hidden one is not');
  same((await call('GET', L(A), { token: T.member })).json.system.find((l) => l.id === 'documents').name, 'Documents', 'each keeps its own name');
  // Favorites are gone (plan-workspaces.md, decision 44): no route keeps them.
  same((await call('PUT', `${L(A)}/whiteboard/favorite`, { token: T.member })).status, 404, 'no favorite route');
  // The owner shows a tab again: it is pinned again; the order is the owner's.
  await expect('the owner shows Documents again', 200, 'PATCH', P(A), { token: T.owner, body: { tabs: { order: tabs.order } } });
  got = (await call('GET', L(A), { token: T.member })).json;
  same(got.system.map((l) => [l.id, l.tab]), [['conference', true], ['calendar', true], ['whiteboard', true], ['documents', true]], 'shown again, and so pinned again');
  await expect('the owner reorders', 200, 'PATCH', P(A), { token: T.owner, body: { tabs: { order: ['calendar', 'documents'] } } });
  same((await call('GET', L(A), { token: T.member })).json.system.map((l) => [l.id, l.tab]), [['calendar', true], ['documents', true], ['conference', true], ['whiteboard', true]], 'the order is the owner\'s; every shown tab is on for the member');
  // Workspace can be anywhere in the order, and is never hidden.
  same((await call('GET', L(A), { token: T.mod })).json.tabs.hide, [], 'nothing hidden');

  // -- closed spaces: the rules of #762 are not weakened ------------------------------------------------------------
  await expect('close Alpha', 200, 'PATCH', P(A), { token: T.mod, body: { closed: true } });
  for (const [who, token, status] of [['a member', T.member, 403], ['someone outside', T.other, 403]]) {
    r = await call('GET', L(A), { token });
    ok(r.status === status && !JSON.stringify(r.json).includes('"system"'), `${who}: a closed space's layouts are not read (${r.status} ${r.text})`);
    r = await call('PATCH', P(A), { token, body: { tabs } });
    ok(r.status === 403 || r.status === 404, `${who}: a closed space's tabs are not written (${r.status})`);
    ok(!JSON.stringify(r.json).includes('conference'), `${who}: and the refusal says nothing of them`);
  }
  r = await call('GET', `${L(A)}${asGuest}`);
  ok(r.status === 401 && !('system' in r.json), `a guest link: not signed in to a closed space, no layouts (${r.status} ${r.text})`);
  r = await call('GET', L(A), { cookie: doorCookie });
  ok(r.status !== 200 && !('system' in (r.json || {})), `a door guest: no layouts of a closed space (${r.status})`);
  r = await call('PATCH', P(A), { cookie: doorCookie, body: { tabs } });
  ok(r.status !== 200, `a door guest: no tabs written (${r.status})`);
  ok((await call('GET', L(A), { token: T.mod })).status === 200 && (await call('GET', L(A), { token: T.owner })).status === 200, 'the space\'s moderator and the owner still read it');
  await expect('a moderator writes tabs of a closed space', 200, 'PATCH', P(A), { token: T.mod, body: { tabs: { hide: ['maps'] } } });
  await expect('another space\'s moderator', 403, 'PATCH', P(A), { token: T.modB, body: { tabs: null } });
  await expect('reopen', 200, 'PATCH', P(A), { token: T.mod, body: { closed: false } });

  // -- the spaces are separate, and a removed space takes its tabs ---------------------------------------------------
  await expect('Beta tabs', 200, 'PATCH', P(B), { token: T.modB, body: { tabs: { hide: ['conference'] } } });
  const conferenceIn = async (id) => (await call('GET', L(id), { token: T.member })).json.system.find((l) => l.id === 'conference');
  same((await conferenceIn(B)).shown, false, 'Beta hides Conference (still listed, not shown)');
  same((await conferenceIn(A)).shown, true, 'Alpha does not');
  await expect('a moderator of Beta writes Alpha', 403, 'PATCH', P(A), { token: T.modB, body: { tabs: null } });
  await expect('remove Beta', 200, 'DELETE', P(B), { token: admin });
  await expect('and its layouts are gone', 404, 'GET', L(B), { token: T.admin });

  // -- the environment copy round trip over the server's own export -------------------------------------------------
  await expect('the owner sets Alpha\'s tabs', 200, 'PATCH', P(A), { token: T.owner, body: { tabs } });
  const spaceNow = (await call('GET', P(A), { token: T.admin })).json.space;
  same(spaceNow.tabs, stored, 'the record at rest');
  const saved = JSON.parse(fs.readFileSync(path.join(srv.dir, 'app.json'), 'utf8')).spaces.find((s) => s.id === A);
  same(saved.tabs, spaceNow.tabs, 'stored in app.json on the space');
  same(exportApp(JSON.parse(fs.readFileSync(path.join(srv.dir, 'app.json'), 'utf8'))).spaces.find((s) => s.id === A).tabs, spaceNow.tabs, 'and carried by the environment copy');

  // -- Projects (`schedule`): the Planner opened large, a Fixed Workspace like Whiteboards and Documents ---------------
  // Shown where the module is on in the space (on in the environment, offered by the space's template) and the owner has
  // not hidden it; a guest has none. A space made from the Projects template shows it, second.
  await expect('Planner - Projects installs', 201, 'POST', '/api/modules/bundled/schedule/install', { token: admin, body: {} });
  await expect('and turns on', 200, 'PATCH', '/api/modules/schedule', { token: admin, body: { enabled: true } });
  const made = async (name, template) => {
    const id = (await expect(`space ${name}`, 200, 'POST', '/api/spaces', { token: admin, body: { name, template, starter: false } })).json.space.id;
    await expect('members', 200, 'PATCH', P(id), { token: admin, body: { members: [keys.mod, keys.member], entry: 'guests' } });
    return id;
  };
  const G = await made('Gamma', 'project');
  got = (await expect('Projects space', 200, 'GET', L(G), { token: T.member })).json;
  same(got.system.filter((l) => l.shown).map((l) => l.id), shownOn('project', ['schedule', ...INSTALLED]), 'a Projects space: the tabs as its template lists them, those on here');
  const pj = got.system.find((l) => l.id === 'schedule');
  same([pj.kind, pj.icon, pj.defaultIcon, pj.tab, pj.pinned, pj.modules, pj.settings], ['system', 'diagram-project', 'diagram-project', true, true, [{ id: 'schedule', mode: 'dock' }], []], 'its own icon, docked large, nothing to configure');
  same([pj.name, pj.defaultName], ['Planner - Projects', 'Planner - Projects'], 'its name: the module\'s, as the environment shows it (as Whiteboards and Documents are named)');
  r = await expect('Projects can open first', 200, 'PATCH', P(G), { token: T.owner, body: { defaultLayout: 'schedule' } });
  same([r.json.space.defaultLayout, (await call('GET', L(G), { token: T.member })).json.firstVisit.layout], ['schedule', 'schedule'], 'Opens first may name it, and the first visit opens it');
  const gLink = (await expect('Gamma guest link', 200, 'POST', `/api/spaces/${G}/guest-link`, { token: admin, body: {} })).json.space.guestToken;
  r = await call('GET', `${L(G)}?guest=${encodeURIComponent(gLink)}`);
  same([r.status, r.json?.system, r.json?.firstVisit?.layout], [200, [], r.json?.shared?.[0]?.id], 'a guest: no tabs, and the first shared workspace shown (the template\'s Workspace) opens');
  await expect('the owner hides it', 200, 'PATCH', P(G), { token: T.owner, body: { tabs: { order: ['schedule'], hide: ['schedule'] }, defaultLayout: null } });
  const hid = (await call('GET', L(G), { token: T.member })).json.system.find((l) => l.id === 'schedule');
  same([hid.shown, hid.tab, hid.pinned], [false, false, false], 'the owner\'s hide wins: listed for the Layout menu, not in the bar');
  await expect('shown again', 200, 'PATCH', P(G), { token: T.owner, body: { tabs: { order: ['schedule'] } } });
  same((await call('GET', L(G), { token: T.member })).json.system.find((l) => l.id === 'schedule').shown, true, 'and back in the bar');
  // A space whose template does not list the Planner (Travel): the environment's enabled list decides what is on in a space, not the
  // template (plan-template-modules.md, decision 3), so it is listed there, hidden (its tab list leaves it out).
  const H = await made('Eta', 'travel');
  ok(!Object.hasOwn(JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', 'travel.json'), 'utf8')).modules, 'schedule'), 'the Travel template does not list the Planner');
  same((await call('GET', L(H), { token: T.member })).json.system.filter((l) => l.id === 'schedule').map((l) => [l.shown, l.tab]), [[false, false]], 'a Travel space: the Planner is on here, so listed, hidden (its template\'s tab list leaves it out)');
  // The module off in the environment: gone everywhere, the owner included.
  await expect('the Planner turns off', 200, 'PATCH', '/api/modules/schedule', { token: admin, body: { enabled: false } });
  ok(!(await idsOf(G, T.owner)).includes('schedule'), 'the module off: no Projects tab, the owner included');
  ok(!(await idsOf(H, T.owner)).includes('schedule'), 'a Travel space too');
  r = await expect('Projects first where it is off', 400, 'PATCH', P(H), { token: T.owner, body: { defaultLayout: 'schedule' } });
  same(r.json.error, "Planner - Projects is not on in this trip, so it can't be the first visit.", 'the sentence, in the Travel template\'s word');
  await expect('and back on', 200, 'PATCH', '/api/modules/schedule', { token: admin, body: { enabled: true } });
  ok((await idsOf(A, T.member)).includes('schedule'), 'a space on a template that does not list it still lists it (the enabled list decides)');

  // -- To-do (`todo`, plan-todo-list.md, decision 7): the To-do window opened large, a Fixed Workspace like Projects ------------
  // Listed while To-do is on in the space; shown or hidden as the space's template says (`workspace.tabs`), and an owner may change that.
  await expect('To-do installs', 201, 'POST', '/api/modules/bundled/todo/install', { token: admin, body: {} });
  await expect('and turns on', 200, 'PATCH', '/api/modules/todo', { token: admin, body: { enabled: true } });
  const todoOf = async (id) => (await expect('layouts', 200, 'GET', L(id), { token: T.member })).json.system.find((l) => l.id === 'todo');
  for (const template of SHIPPED) {
    const t = await todoOf(await made(`T${template}`, template));
    const says = templateTabs(template).find((tab) => tab.id === 'todo');
    ok(t && says && t.shown === says.show && t.tab === says.show, `a ${template} space lists To-do, ${says?.show ? 'shown' : 'hidden'}, as its template says`);
  }
  const Z = await made('Zeta', 'project');
  const entry = await todoOf(Z);
  same([entry.kind, entry.name, entry.icon, entry.defaultIcon, entry.modules, entry.settings], ['system', 'To-do', 'list-check', 'list-check', [{ id: 'todo', mode: 'dock' }], []], 'its own name and icon, docked large, nothing to configure');
  await expect('the owner hides it', 200, 'PATCH', P(Z), { token: T.owner, body: { tabs: { hide: ['todo'] } } });
  same([(await todoOf(Z)).shown, (await todoOf(Z)).tab], [false, false], 'hidden when the owner hides it, still listed');
  await expect('the owner shows it', 200, 'PATCH', P(Z), { token: T.owner, body: { tabs: { hide: [] } } });
  same((await todoOf(Z)).shown, true, 'shown once the owner shows it');
  r = await expect('To-do can open first', 200, 'PATCH', P(Z), { token: T.owner, body: { defaultLayout: 'todo' } });
  same([r.json.space.defaultLayout, (await call('GET', L(Z), { token: T.member })).json.firstVisit.layout], ['todo', 'todo'], 'Opens first may name it, and the first visit opens it');
  await expect('a guest link has no layouts', 200, 'GET', `${L(Z)}?guest=${encodeURIComponent((await expect('guest link', 200, 'POST', `/api/spaces/${Z}/guest-link`, { token: admin, body: {} })).json.space.guestToken)}`);
  await expect('the To-do turns off', 200, 'PATCH', '/api/modules/todo', { token: admin, body: { enabled: false } });
  ok(!(await idsOf(Z, T.owner)).includes('todo'), 'the module off: no To-do tab, the owner included');
  same((await call('GET', L(Z), { token: T.member })).json.firstVisit.layout, 'calendar', 'and a first visit that named it opens the first workspace in the bar');
  r = await expect('To-do first where it is off', 400, 'PATCH', P(A), { token: T.owner, body: { defaultLayout: 'todo' } });
  same(r.json.error.startsWith("To-do is not on in this"), true, 'refused in a plain sentence');
  await expect('and back on', 200, 'PATCH', '/api/modules/todo', { token: admin, body: { enabled: true } });
  same((await call('GET', L(Z), { token: T.member })).json.system.filter((l) => ['whiteboard', 'documents', 'schedule', 'calendar', 'conference'].includes(l.id)).map((l) => l.id), ['calendar', 'conference', 'documents', 'schedule', 'whiteboard'], 'the other fixed layouts are unchanged');
  console.log(`check-layout-tabs: OK (${n} checks)`);
} finally {
  await stopAll();
}
