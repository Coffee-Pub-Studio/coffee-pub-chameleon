#!/usr/bin/env node
/*
 * check-template-pages-b.mjs -- the rest of the template pages (documentation/plans/plan-templates-redesign.md, step 11b):
 * Manage > Template's Default Workspace, Phases, Additional Reactions and Icons and Modules pages, how a module setting's mark
 * (driven, default) and a template's words read in the module forms, the phases' measure where a space shows phases (Set up's
 * Done switch and the chip), and Profile's theme.
 *
 * Part 1, in node, no browser: the pages' markup builders (public/template-pages.js, run with a stand-in for its one import) draw
 * the fields of an editable template and plain lines for a read-only one, mark every driven and default setting, group the
 * planners under "Plans", and read nothing but plain words; the page files hold the parts, the strip, the 44 px rules for a
 * phone and the marks in the form code.
 *
 * Part 2, a browser under a throwaway seeded server (skipped, never passed, with no Chromium), at 1280 and 390: a test module
 * with driven and default settings and a renameable word is uploaded; an owner's template offers it, drives its unit, sets a
 * word and has phases measured by progress; each page opens by its address and its button with its data drawn, no sideways
 * scroll, no console error and no failed /api request; the editable pages save and the server holds what was saved; the
 * Modules page marks and the module form (Manage > Modules and Set up) read driven settings as read only with the template's
 * name; Set up's Done switch moves and the chip reads "<phase> · 1 of 3"; Profile's Theme saves and clears; 44 px targets at 390.
 *
 *   node tools/check-template-pages-b.mjs        (the browser part is run under the browser lock, one browser at a time)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stopBrowser } from './browser-launch.mjs';
import { findBrowser, launch, freePort, stopServer, bootSeeded, Tab, sleep, driveScreen } from './shots.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let n = 0;
const failures = [];
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failures.push(`${name}: ${err.stack || err.message}`); }
};
const say = (...a) => console.log('check-template-pages-b:', ...a);

// --- part 1: markup and files -----------------------------------------------------------------------------------------------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'check-template-pages-b-'));
const stand = path.join(tmp, 'template-pages.mjs');
const escapeStand = "const escapeHtml = (s) => String(s ?? '').replace(/[&<>\"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', \"'\": '&#39;' }[c]));";
fs.writeFileSync(path.join(tmp, 'list-rows.mjs'), read('public/list-rows.js').replace(/^import \{ escapeHtml \} from '\/brand\.js';/m, escapeStand).replace(/^import \{ colourFields, newRowColours \} from '\/colour-field\.js';/m, 'const colourFields = () => {}; const newRowColours = () => [];').replace(/^import \{ promptDialog \} from '\/prompt\.js';/m, 'const promptDialog = async () => null;').replace(/^import \{ confirmDialog \} from '\/confirm\.js';/m, 'const confirmDialog = async () => false;').replace(/^import '\/list-rule\.js';.*$/m, "globalThis.ListRule = (await import('node:module')).createRequire(import.meta.url)(%s);".replace('%s', JSON.stringify(path.join(ROOT, 'public/list-rule.js')))));
fs.writeFileSync(path.join(tmp, 'opens-with.mjs'), read('public/opens-with.js'));
fs.writeFileSync(path.join(tmp, 'layout-ids.js'), read('public/layout-ids.js')); // the one list of fixed layouts, imported by opens-with.js and tab-list.js
fs.writeFileSync(path.join(tmp, 'tab-row.js'), read('public/tab-row.js')); // the pin and the arrows, imported by tab-list.js (it imports nothing)
fs.writeFileSync(path.join(tmp, 'tab-list.mjs'), read('public/tab-list.js').replace(/^import \{ escapeHtml \} from '\/brand\.js';/m, escapeStand));
fs.writeFileSync(path.join(tmp, 'settings-place.mjs'), read('public/settings-place.js')); // moreHtml, the shared More (it imports nothing)
fs.writeFileSync(stand, read('public/template-pages.js').replace("from '/settings-place.js'", "from './settings-place.mjs'").replace("from '/opens-with.js'", "from './opens-with.mjs'").replace("from '/tab-list.js'", "from './tab-list.mjs'").replace(/^import \{ escapeHtml \} from '\/brand\.js';/m, escapeStand).replace(/^import \{ colourFields \} from '\/colour-field\.js';/m, 'const colourFields = () => {};').replace("from '/list-rows.js'", "from './list-rows.mjs'"));
const P = await import(pathToFileURL(stand).href);
const word = (key, o = {}) => { const w = ({ space: 'space', module: o.many ? 'modules' : 'module', environment: 'environment' }[key] || key); return o.a ? `${o.cap ? 'A' : 'a'} ${w}` : w; };
const catalog = [
  { id: 'chat', name: 'Chat', icon: 'message', settings: [], labels: {} },
  { id: 'marks', name: 'Marks', icon: 'star', settings: [{ key: 'unit', label: 'Counts', type: 'choice', scope: 'space', template: 'driven', default: 'money', options: [{ value: 'money', label: 'Money' }, { value: 'hours', label: 'Hours' }] }, { key: 'split', label: 'Who owes whom', type: 'boolean', scope: 'space', template: 'default', default: true }, { key: 'own', label: 'Own', type: 'boolean', scope: 'space', default: false }, { key: 'tags', label: 'Tags', type: 'list', scope: 'environment', template: 'default', fixed: ['other'], maxLength: 30, default: [{ id: 'other', label: 'Other', icon: 'flag', color: '#888888' }, { id: 'a', label: 'Alpha', icon: 'star', color: '#4f8fdd' }] }], labels: { event: { one: 'event', many: 'events' } }, starter: true },
  { id: 'travel', name: 'Itinerary', icon: 'route', settings: [], labels: {} },
  // The modules that declare a workspace (`workspace`, what the page's catalog carries from each manifest's surfaces.workspace): the tab list's rows.
  { id: 'calendar', name: 'Calendar', icon: 'calendar-days', settings: [], labels: {}, workspace: {} },
  { id: 'conference', name: 'Conference', icon: 'video', settings: [], labels: {}, workspace: {} },
  { id: 'documents', name: 'Documents', icon: 'file-lines', settings: [], labels: {}, workspace: {} },
  { id: 'maps', name: 'Maps', icon: 'map-location-dot', settings: [], labels: {}, workspace: {} },
  { id: 'schedule', name: 'Project', icon: 'diagram-project', settings: [], labels: {}, workspace: {} },
  { id: 'todo', name: 'To-do', icon: 'list-check', settings: [], labels: {}, workspace: {} },
  { id: 'whiteboard', name: 'Whiteboard', icon: 'chalkboard', settings: [], labels: {}, workspace: {} },
];
// The modules page lists what a module is for, not the workspaces it declares: the catalog without them.
const modulesCatalog = catalog.filter((m) => !m.workspace);
const tpl = { id: 't', name: 'T', modules: { chat: {}, marks: { name: 'Timesheet', settings: { unit: 'hours' }, labels: { event: { one: 'meeting', many: 'meetings' } }, starter: { 'k:a': { x: 1 } } } }, workspace: { shared: [{ name: 'Workspace', shape: 'one', areas: [null] }], tabs: [{ id: 'calendar', show: true }, { shared: 'Workspace', show: true }, { id: 'maps', show: false }, { id: 'conference', show: true }] }, phases: [{ id: 'a', label: 'Start', main: true }, { id: 'b', label: 'End' }], phaseMeasure: 'goals', reactions: [{ id: 'ship', glyph: '🚀', label: 'Ship' }], iconSet: ['rocket'] };

await test('An environment\'s switch says what is true: the words change, the spaces already made keep their template, the same modules stay on (plan-template-modules.md, decisions 3 and 4)', async () => {
  const C = await import(pathToFileURL(path.join(ROOT, 'public/template-choice.js')).href);
  const offerStand = path.join(tmp, 'template-offer.mjs');
  fs.writeFileSync(offerStand, read('public/template-offer.js').replace(/^import \{ escapeHtml, word \} from '\/brand\.js';/m, `${escapeStand} const word = (key, o = {}) => ({ space: o.many ? 'spaces' : 'space', module: o.many ? 'modules' : 'module', environment: 'environment' }[key] || key);`));
  const O = await import(pathToFileURL(offerStand).href);
  assert.equal(C.moduleShift, undefined, 'nothing works out which modules turn off: none does');
  assert.equal(C.shiftSentences, undefined);
  for (const f of ['public/admin.js', 'public/host.js', 'public/space-setup.js', 'public/template-offer.js', 'public/template-choice.js']) assert.doesNotMatch(read(f), /moduleShift|shiftSentences/, `${f} has no module shift`);
  const confirm = O.switchConfirm('Project');
  assert.equal(confirm.title, 'Switch to the Project template?');
  assert.match(confirm.message, /^Words, icons and module names change now in this environment and in new spaces\. The spaces you have keep their own template\. The same modules stay on\. Nothing is deleted\. Then you choose what else it turns on\.$/);
  assert.doesNotMatch(confirm.message, /turns? off/, 'no module turns off');
  for (const f of ['public/admin.js', 'public/host.js']) assert.match(read(f), /switchConfirm\(chosen \? chosen\.name \|\| chosen\.id : value\)/, `${f} asks the plain question`);
  // A space's change: the same modules stay on, whatever the two templates list; nothing is deleted.
  const asked = C.changeQuestion('Project', word);
  assert.equal(asked.title, 'Change this space to Project?');
  assert.match(asked.message, /^Its words, phases and module names change now\. The same modules stay on\. Nothing is deleted\.$/);
  assert.doesNotMatch(asked.message, /turns? (off|on)/);
  assert.match(C.changeQuestion('', word).title, /the environment's template\?$/);
  const setup = read('public/space-setup.js');
  assert.match(setup, /changeQuestion\([^)]*, word, \{ own: ownPhases\(\) \}\)\)/, 'Set up asks the plain question');
  // The picker has no "same as" choice: it starts on a template, or on "Pick a template" when the space has none to read.
  assert.deepEqual(C.optionList({ choices: [{ id: 'a', name: 'A' }] }, 'a').map((o) => o.value), ['a']);
  assert.deepEqual(C.optionList({ choices: [{ id: 'a', name: 'A' }] }, '').map((o) => o.label), ['Pick a template', 'A']);
});

await test('Modules: read only draws lines, no fields, and a template that lists a module offers it', () => {
  const html = P.modulesHtml(tpl, { editable: false, catalog: modulesCatalog, word });
  assert.doesNotMatch(html, /<input|<select|<textarea/);
  assert.doesNotMatch(html, /offers every module/, 'no template offers every module: a template lists the modules it sets up');
  const editable = P.modulesHtml(tpl, { editable: true, catalog: modulesCatalog, word });
  assert.match(editable, /<span class="sdk-hint">Tick the modules this template sets up\.<\/span><details class="sdk-more"><summary>More<\/summary><div class="sdk-more-body"><p>Which modules are on is set for the environment, not by the template\.<\/p>/, 'the hint says what is true: the enabled list decides (the rest behind More)');
  assert.doesNotMatch(editable, /cannot turn one off|picks another template/, 'no word of a template that decides a space\'s modules');
  assert.match(html, /Offered/);
  assert.match(html, /Not offered/);
  assert.match(html, /Its own/);
});
await test('where a template\'s problems show (the host console): the server\'s parts first, else the first word, else the top; each once', () => {
  const fields = ['id', 'name', 'modules', 'workspace', 'call', 'phases', 'phaseMeasure'];
  const layout = 'The layout uses Vault, which this template doesn\'t include.';
  assert.deepEqual(P.problemPlaces([layout, 'phases[0].id must be lowercase.', '"call" takes only joinOnEntry, position and layout.', 'Something else.'], fields, ['workspace', null]),
    [{ text: layout, part: 'workspace' }, { text: 'phases[0].id must be lowercase.', part: 'phases' }, { text: '"call" takes only joinOnEntry, position and layout.', part: 'call' }, { text: 'Something else.', part: null }]);
  assert.deepEqual(P.problemPlaces([layout], fields), [{ text: layout, part: null }], 'no parts from the server: the first word ("The") names no field, so the top');
  assert.deepEqual(P.problemPlaces([layout, layout], fields, ['workspace', 'workspace']), [{ text: layout, part: 'workspace' }], 'the same sentence once');
  assert.deepEqual(P.problemPlaces(['x'], fields, ['nowhere']), [{ text: 'x', part: null }], 'a part the page has no list for: the top');
});
await test('Workspace, Phases, Additions: fields when editable, lines when not, the pin rule said', () => {
  // A template's tab list draws a row for each module the template lists, and the Conference, and no other (tab-list.js).
  const listing = { ...tpl, modules: { ...tpl.modules, calendar: {}, maps: {}, documents: {}, schedule: {}, todo: {}, whiteboard: {} } };
  const ws = P.workspaceHtml(listing, { editable: true, catalog, word });
  // The tab list (plan-template-tab-list.md; plan-shared-workspaces.md, step 6): one row per workspace in the template's order
  // (the ones it leaves out follow, hidden), a shared one keyed by its card (`shared:k0`), Set up's own row classes, a Show
  // pin each (pinned or not), two icon-only arrows, a live region, and no Opens first mark (plan-settings-cleanup.md, decisions 11
  // and 12: the first pinned row opens first). Read back as workspace.tabs
  // in the order on the page, a shared row by its name.
  assert.equal((ws.match(/data-tab-id=/g) || []).length, 8);
  assert.deepEqual([...ws.matchAll(/data-tab-id="([a-z0-9:]+)"/g)].map((m) => m[1]), ['calendar', 'shared:k0', 'maps', 'conference', 'documents', 'schedule', 'todo', 'whiteboard'], 'the list\'s rows, then the workspaces it leaves out, hidden, in the default order');
  assert.equal((ws.match(/class="setup-layout-row"/g) || []).length, 8, 'Set up\'s rows');
  assert.equal((ws.match(/data-tab-move="up"/g) || []).length + (ws.match(/data-tab-move="down"/g) || []).length, 16);
  assert.doesNotMatch(ws, /Opens first|data-tab-first|Show in the bar/, 'no Opens first mark and no Show switch');
  assert.doesNotMatch(ws, /<\/i> Move (up|down)/, 'the arrows have no visible words');
  assert.match(ws, /data-tab-id="calendar">[^]*?data-tab-move="up" aria-label="Move Calendar up" data-tip="Move up" disabled/, 'the first row cannot move up');
  assert.match(ws, /data-tab-id="whiteboard">[^]*?data-tab-move="down" aria-label="Move Whiteboard down" data-tip="Move down" disabled/, 'the last row (Whiteboard) cannot move down');
  assert.match(ws, /data-tab-show aria-pressed="false" aria-label="Pin Project" data-tip="Not pinned"/, 'Projects, left out of the list, is not pinned');
  assert.match(ws, /data-tab-show aria-pressed="false" aria-label="Pin To-do"/, 'To-do, left out of the list, is not pinned');
  assert.match(ws, /data-tab-show aria-pressed="true" aria-label="Pin Workspace" data-tip="Pinned: shown in the bar for everyone">/, 'the shared Workspace is pinned, and may be unpinned');
  assert.match(ws, /data-tab-show aria-pressed="false" aria-label="Pin Maps"/, 'a row the list hides is not pinned');
  assert.match(ws, /data-tab-live role="status" aria-live="polite"/, 'a live region');
  assert.match(ws, /nobody can hide it/);
  assert.doesNotMatch(ws, /data-tw-show|data-tw-first|data-tw-open|Opens with/, 'no old checkboxes, Opens first list or Opens with list');
  // The shared workspaces (decision 13): a place for the cards, holding the list as JSON, and each in plain words until mounted.
  assert.match(ws, /<h4 class="sdk-section-title">Shared workspaces<\/h4>[^]*?<div class="tp-shared-box" data-tw-shared="\[\{&quot;name&quot;:&quot;Workspace&quot;,&quot;shape&quot;:&quot;one&quot;,&quot;areas&quot;:\[null\]\}\]"><p><strong>Workspace<\/strong>: One empty area opens\. Each person chooses what goes in it\.<\/p><\/div>/);
  // A page as the cards draw it: a card per shared workspace (its key, Name, and the record its picker holds), then the list.
  const rowsOf = (html) => html.split('<li class="setup-layout-row"').slice(1).map((li) => ({ dataset: { tabId: /data-tab-id="([a-z0-9:]+)"/.exec(li)[1] }, querySelector: (q) => (q === '[data-tab-show]' ? { getAttribute: (a) => (a === 'aria-pressed' ? (/data-tab-show aria-pressed="true"/.test(li) ? 'true' : 'false') : null) } : q === '[data-tab-name]' ? { textContent: /data-tab-name>([^<]*)</.exec(li)[1] } : null) }));
  const cardOf = (s, i) => ({ dataset: { twKey: `k${i}`, ...(s.icon ? { twIcon: s.icon } : {}) }, querySelector: (q) => (q === '[data-tw-layout]' ? { dataset: { twLayout: JSON.stringify({ shape: s.shape, areas: s.areas }) } } : q === '[data-tw-name]' ? { value: s.name } : null) });
  const held = (html, shared = [], { add = true } = {}) => ({
    querySelector: (q) => (q === '[data-tab-list]' ? { dataset: { tabDefault: (html.match(/data-tab-default="([^"]*)"/) || [])[1] } } : q === '[data-tw-key], [data-tw-add]' ? (shared.length || add ? {} : null) : null),
    querySelectorAll: (q) => (q === '[data-tab-id]' ? rowsOf(html) : q === '[data-tw-key]' ? shared.map(cardOf) : []),
  });
  const one = [{ name: 'Workspace', shape: 'one', areas: [null] }];
  const asRows = [['calendar', true], [null, true], ['maps', false], ['conference', true], ['documents', false], ['schedule', false], ['todo', false], ['whiteboard', false]].map(([id, show]) => (id ? { id, show } : { shared: 'Workspace', show }));
  assert.deepEqual(P.readWorkspace(held(ws, one)), { workspace: { shared: one, tabs: asRows } }, 'the shared workspaces and the list are sent back as they were');
  const plainList = P.workspaceHtml({ ...listing, workspace: { shared: one } }, { editable: true, catalog, word });
  assert.equal((plainList.match(/data-tab-show aria-pressed="true"/g) || []).length, 8, 'no list: every workspace pinned, the shared one first');
  assert.match(plainList, /data-tab-id="shared:k0">[^]*?data-tab-id="calendar"/, 'the shared Workspace first, so it opens first');
  assert.deepEqual(P.readWorkspace(held(plainList, one)), { workspace: { shared: one } }, 'the default list is left out, as a template with none says it');
  const noShared = P.workspaceHtml({ ...listing, workspace: { tabs: [{ id: 'maps', show: true }] } }, { editable: true, catalog, word });
  assert.match(noShared, /data-tw-shared="\[\]"><p>None: a new space has only the modules&#39; own workspaces\.<\/p>/);
  assert.deepEqual(P.readWorkspace(held(noShared, [])), { workspace: { shared: [], tabs: [{ id: 'maps', show: true }, ...['calendar', 'conference', 'documents', 'schedule', 'todo', 'whiteboard'].map((id) => ({ id, show: false }))] } }, 'no shared workspace: an empty list sent, the editor having its Add');
  const readOnly = P.workspaceHtml(listing, { editable: false, catalog, word });
  assert.match(readOnly, /<li>Calendar<\/li><li>Workspace<\/li><li>Maps <span class="hint">\(hidden\)<\/span><\/li>/, 'read only: the order and a hidden one said; no Opens first mark');
  const named = P.workspaceHtml({ ...tpl, workspace: { shared: [{ name: 'Plans', shape: 'wide-narrow', areas: ['marks', 'travel'] }] } }, { editable: false, catalog, word });
  assert.match(named, /<p><strong>Plans<\/strong>: Timesheet opens wide, with Itinerary narrow beside it\.<\/p>/, 'read only, in words with the template\'s own names');
  // The Modules page: a module the layout uses carries the line said when it is unticked (empty until then, read with its box).
  const usesTpl = { ...tpl, workspace: { shared: [{ name: 'Workspace', shape: 'one', areas: ['marks'] }] } };
  const mh = P.modulesHtml(usesTpl, { editable: true, catalog: modulesCatalog, word });
  assert.match(mh, /data-tm-offer checked aria-label="Offer Marks" aria-describedby="tm-uses-marks">/, 'the box is described by the line');
  assert.match(mh, /<span class="tp-layout-missing tp-uses" id="tm-uses-marks" data-tm-uses role="status"><\/span>/);
  assert.equal((mh.match(/data-tm-uses/g) || []).length, 1, 'only the module the layout uses');
  assert.doesNotMatch(P.modulesHtml(usesTpl, { editable: false, catalog: modulesCatalog, word }), /data-tm-uses/, 'nothing to untick when read only');
  assert.equal(P.LAYOUT_USES_NOTE, 'A shared workspace on the Default Workspace page uses this. Take it out of that workspace first, or this page won\'t save.');
  assert.doesNotMatch(P.workspaceHtml(tpl, { editable: false, catalog, word }), /<input|<select/);
  // The template lists Chat and Marks only: its tab list names Calendar and Maps, which it does not include, so those rows are not drawn
  // (the Conference's always is), and a row for a module is drawn once the template lists it.
  const narrow = P.workspaceHtml(tpl, { editable: true, catalog, word });
  assert.deepEqual([...narrow.matchAll(/data-tab-id="([a-z0-9:]+)"/g)].map((m) => m[1]), ['shared:k0', 'conference'], 'only the shared workspace and the Conference: no row for a module the template does not list');
  assert.equal(P.readWorkspace(held(narrow, one)).workspace.tabs, undefined, 'every row shown in the default order: no list sent');
  assert.deepEqual([...P.workspaceHtml({ ...tpl, modules: { ...tpl.modules, maps: {} } }, { editable: true, catalog, word }).matchAll(/data-tab-id="([a-z0-9:]+)"/g)].map((m) => m[1]), ['shared:k0', 'maps', 'conference'], 'listing Maps draws its row');
  assert.match(read('public/host-templates.js'), /syncModuleRows\(\$\('te-tabs'\), workspacesOf\(shipped\), selectedModules\(\)\)/, 'the host console\'s editor adds and takes away a row as a module is ticked');
  assert.doesNotMatch(read('public/tab-list.js') + read('public/template-pages.js') + read('public/host-templates.js') + read('public/admin.js'), /readTabList\([^)]*listed|readWorkspace\([^)]*listed/, 'no row is left to drop on save: the editors draw only listed rows');
  const ph = P.phasesHtml(tpl, { editable: true, word });
  assert.equal((ph.match(/data-tp-phase=/g) || []).length, 2);
  assert.equal((ph.match(/<input type="text" data-colour-field data-tp-color aria-label="Colour"/g) || []).length, 2, 'each phase row has its colour field (decision 32)');
  assert.match(ph, /<option value="goals" selected>/);
  assert.match(P.phasesHtml(tpl, { editable: false, word }), /Measured by[^]*Goals/);
  // No phases (Thomas, 2026-12-06; the host console's editor does the same): the editor draws the measure hidden and the plain line shown,
  // the read-only view says "No phases." and no "Measured by"; the saved measure still reads back from the hidden select.
  const none = { ...tpl, phases: [] };
  const drawn = P.phasesHtml(none, { editable: true, word });
  assert.match(drawn, /<section class="sdk-section" data-tp-measure-box hidden>[^]*data-tp-measure[^]*<\/section>/, 'no phases: the measure is drawn hidden');
  assert.match(drawn, /<span class="sdk-hint" data-tp-none>No phases, so an? \w+ of this template has no phase strip\.<\/span>/, 'no phases: the plain line is shown');
  assert.match(drawn, /<option value="goals" selected>/, 'the hidden select still holds the saved measure');
  assert.doesNotMatch(ph, /data-tp-measure-box hidden|data-tp-none>/, 'with phases: the measure is shown and the line is hidden');
  assert.match(ph, /data-tp-none hidden>/);
  // Side by side (plan-progress-tracks.md, step 4): the choice is offered; under it the Main choice and its sentence are drawn hidden
  // (a saved main stays checked) and the hint says what fills a bar; under any other measure Main is shown.
  assert.match(ph, /<option value="parallel">Side by side<\/option>/, 'the side by side choice is offered');
  assert.doesNotMatch(ph, /class="sdk-choice-row tp-main" hidden|data-tp-main-hint hidden/, 'goals: Main is shown');
  const sideBy = P.phasesHtml({ ...tpl, phaseMeasure: 'parallel', phases: [{ id: 'a', label: 'A', main: true }, { id: 'b', label: 'B' }] }, { editable: true, word });
  assert.match(sideBy, /<option value="parallel" selected>/);
  assert.equal((sideBy.match(/<label class="sdk-choice-row tp-main" hidden><input type="checkbox" data-tp-main/g) || []).length, 2, 'parallel: every Main choice drawn hidden');
  assert.match(sideBy, /data-tp-main checked/, 'the saved main is kept');
  assert.match(sideBy, /<span class="sdk-hint" data-tp-main-hint hidden>The main one/, 'and its sentence hidden');
  assert.match(sideBy, /<details class="sdk-more">[^]*?<p data-tp-measure-about>Each phase is its own bar\. Tasks and planner entries that name it fill it\.<\/p>/, 'the hint, behind More');
  assert.doesNotMatch(P.phasesHtml({ ...tpl, phaseMeasure: 'parallel', phases: [{ id: 'a', label: 'A', main: true }] }, { editable: false, word }), /Main/, 'read only: no Main tag under parallel');
  assert.match(P.phasesHtml({ ...tpl, phaseMeasure: 'parallel' }, { editable: false, word }), /Measured by[^]*Side by side/);
  const readNone = P.phasesHtml(none, { editable: false, word });
  assert.match(readNone, /No phases\./);
  assert.doesNotMatch(readNone, /Measured by|Goals/, 'no phases: the read-only view does not say how a phase is measured');
  const set = { reactions: [{ glyph: '❤️', label: 'Heart' }], icons: [{ id: 'star', classes: 'fa-solid fa-star', label: 'star' }] };
  const ad = P.additionsHtml(tpl, { editable: true, set, whose: 'the Trip group' });
  assert.equal((ad.match(/Added on top of the Trip group(?:'|&#39;)s set\./g) || []).length, 2); // both lists say it
  assert.match(ad, /The Trip group(?:'|&#39;)s set \(1\)/);
  assert.doesNotMatch(ad, /core set|Nobody removes/i);
  assert.match(P.additionsHtml(tpl, { editable: true, set, whose: 'an environment' }), /An environment(?:'|&#39;)s set\b/);
  assert.match(ad, /data-tr-id="ship"/);
  assert.match(ad, /value="rocket"/);
  assert.doesNotMatch(P.additionsHtml(tpl, { editable: false, set, whose: 'the Trip group' }), /<input/);
});
await test('the pages, the strip, the 44 px rules and the marks are in the files', () => {
  const html = read('public/admin.html');
  for (const part of ['workspace', 'phases', 'reactions', 'modules']) {
    assert.match(html, new RegExp(`data-tpl-part="${part}" hidden`), `${part} page`);
    assert.match(html, new RegExp(`<button class="subtab" type="button" data-tpl-part="${part}"`), `${part} in the strip`);
  }
  assert.doesNotMatch(html, /data-tpl-part="more"/, 'the stop-gap page is gone');
  assert.match(read('public/admin.js'), /TPL_PARTS = \['main', 'basics', 'labels', 'workspace', 'phases', 'reactions', 'modules', 'list'\]/);
  const css = read('public/style.css');
  const phone = css.slice(css.indexOf('.tp-phase { grid-template-columns: minmax(0, 1fr) auto; }') - 60);
  assert.match(phone, /\.tp-actions \.btn[^{]*\{ --btn-h: 44px; \}/);
  assert.match(phone, /\.tp-phase \.tp-main, \.tp-module-head \{ min-height: 44px; \}/);
  const form = read('public/module-settings.js');
  assert.match(form, /function markLine/);
  assert.match(form, /if \(def\.locked\) continue/, 'a driven setting is never sent');
  assert.match(form, /data-use-template/);
  assert.match(read('public/space-setup.js'), /\/phases\/\$\{encodeURIComponent\(box\.dataset\.phaseDone\)\}\/done/);
  assert.match(read('public/space.js'), /function drawStatusTrack/);
  assert.match(read('public/profile.js'), /'\/api\/me\/themes'/);
});

// --- part 2: the pages in a browser -----------------------------------------------------------------------------------------
const bin = findBrowser();
if (!bin) say('The browser part was SKIPPED: no Chromium found (set CHROME_PATH). That is not a pass; nothing of it was measured.');
else await live();

async function live() {
  const SHOT_DIR = process.env.TEMPLATE_PAGES_SHOTS || '';
  if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true });
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'template-pages-b-data-'));
  let server = null; let browser = null;
  try {
    const boot = await bootSeeded('travel', dataDir, await freePort());
    server = boot.server;
    const S = { base: server.base, ctx: boot.ctx, cookies: boot.cookies };
    const cookie = S.cookies.admin.map((c) => `${c.name}=${c.value}`).join('; ');
    const api = async (method, url, body, zip) => {
      const headers = { cookie, origin: S.base, accept: 'application/json' };
      if (zip) headers['content-type'] = 'application/zip'; else if (body !== undefined) headers['content-type'] = 'application/json';
      const r = await fetch(S.base + url, { method, headers, body: zip || (body === undefined ? undefined : JSON.stringify(body)) });
      let json = null; try { json = await r.json(); } catch { /* none */ }
      return { status: r.status, json };
    };
    await api('PUT', '/api/ai', { provider: 'none', model: '', clearKey: true, source: 'custom', monthlyTokens: 0 });

    // A module with a driven and a default setting in each scope that matters, one renameable word and starter content.
    const { zipFiles } = require('../server/module-build.js');
    const page = Buffer.from('<!doctype html><html><head><meta charset="utf-8"></head><body><script src="/sdk/host.js"></script></body></html>');
    const manifest = {
      id: 'marks', name: 'Marks', version: '1.0.0', scope: ['environment', 'space'],
      surfaces: { page: { entry: 'page.html' }, canvas: { entry: 'canvas.html' } },
      settings: [
        { key: 'unit', label: 'Counts', type: 'choice', scope: 'space', template: 'driven', default: 'money', options: [{ value: 'money', label: 'Money' }, { value: 'hours', label: 'Hours' }] },
        { key: 'split', label: 'Who owes whom', type: 'boolean', scope: 'space', template: 'default', default: true },
        { key: 'mode', label: 'Strict mode', type: 'boolean', scope: 'environment', template: 'driven', default: false },
        { key: 'title', label: 'Title', type: 'text', scope: 'environment', template: 'default', default: 'Plan' },
        { key: 'tags', label: 'Tags', type: 'list', scope: 'environment', template: 'default', maxLength: 30, fixed: ['other'], default: [{ id: 'other', label: 'Other', icon: 'flag', color: '#888888' }, { id: 'alpha', label: 'Alpha', icon: 'star', color: '#4f8fdd' }] },
        { key: 'palette', label: 'Palette', type: 'list', scope: 'environment', template: 'driven', maxLength: 30, default: [{ id: 'red', label: 'Red', icon: 'heart', color: '#d9534f' }] },
        { key: 'own', label: 'Own switch', type: 'boolean', scope: 'space', default: false },
      ],
      labels: { event: { one: 'event', many: 'events' } },
      starter: true,
    };
    const up = await api('POST', '/api/modules', undefined, zipFiles([['module.json', Buffer.from(JSON.stringify(manifest))], ['page.html', page], ['canvas.html', page]]));
    assert.equal(up.status, 201, JSON.stringify(up.json));
    if (up.json?.module?.needsApproval) await api('POST', '/api/modules/marks/approve', {});
    assert.equal((await api('PATCH', '/api/modules/marks', { enabled: true })).status, 200);

    // Two templates of the owner's own: "mine" (the environment's, with a driven environment setting) and "hours" (a space's).
    assert.equal((await api('POST', '/api/environment/templates', { from: 'games', id: 'mine', name: 'Mine' })).status, 201);
    assert.equal((await api('POST', '/api/environment/templates', { from: 'games', id: 'hours', name: 'Hours' })).status, 201);
    // The tab list names calendar and maps, so the template includes them (a tab row names a module its template lists); To-do is the one more workspace a module that is on declares.
    const mods = (extra) => ({ chat: {}, conference: {}, calendar: {}, maps: {}, todo: {}, marks: extra });
    const phases3 = [{ id: 'start', label: 'Start' }, { id: 'build', label: 'Build', main: true }, { id: 'wrap', label: 'Wrap up' }];
    // The same start for each size: both templates as first written, and no phase done.
    const reset = async () => {
      const mine = await api('PATCH', '/api/environment/templates/mine', {
        modules: mods({ name: 'Timesheet', settings: { mode: true, title: 'Our plan', palette: [{ id: 'red', label: 'Red', icon: 'heart', color: '#d9534f' }, { id: 'blue', label: 'Blue', icon: 'water', color: '#4f8fdd' }] }, labels: { event: { one: 'meeting', many: 'meetings' } }, starter: { 'k:one': { a: 1 } } }),
        workspace: { shared: [{ name: 'Workspace', shape: 'two-equal', areas: ['marks', null] }], tabs: [{ shared: 'Workspace', show: true }, { id: 'calendar', show: true }, { id: 'maps', show: false }, { id: 'conference', show: false }] },
        opensOn: null, // a copy of Gaming names the Conference, which this list does not show
        phases: phases3, phaseMeasure: 'dates',
        reactions: [{ id: 'ship', glyph: '\u{1F680}', label: 'Ship it' }], iconSet: ['rocket'],
      });
      assert.equal(mine.status, 200, JSON.stringify(mine.json));
      const own = (await api('GET', '/api/environment/templates/hours')).json.template.modules; // what its copy lists, so its tab list still names only listed modules
      const hours = await api('PATCH', '/api/environment/templates/hours', { modules: { ...own, ...mods({ settings: { unit: 'hours', split: false } }) }, phases: phases3, phaseMeasure: 'progress' });
      assert.equal(hours.status, 200, JSON.stringify(hours.json));
      assert.equal((await api('PUT', '/api/modules/marks/settings/environment', { values: { title: null, tags: null } })).status, 200);
      for (const p of phases3) await api('PUT', `/api/spaces/${spaceId}/phases/${p.id}/done`, { done: false });
    };
    const space = await api('POST', '/api/spaces', { name: 'Ledger', template: 'hours' });
    assert.equal(space.status, 200, JSON.stringify(space.json));
    const spaceId = space.json.space.id;
    // The environment reads "mine".
    const switched = await api('PATCH', '/api/settings', { template: 'mine' });
    assert.equal(switched.status, 200, JSON.stringify(switched.json));
    await reset();
    const themeList = await api('GET', '/api/me/themes');
    assert.equal(themeList.status, 200);

    browser = await launch(bin);
    const problemsOf = (tab) => {
      const problems = [];
      const listener = (m) => {
        if (m.sessionId !== tab.sid) return;
        if (m.method === 'Runtime.exceptionThrown') problems.push('uncaught: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
        if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
        // The canvas's ask for the Map destination in a space with no map file is refused 404 by design (canvas.js askDestinations,
        // server destinationInSpace): the composite stays off. Maps is on in every space since one gate (plan-template-modules.md),
        // so the space asks; any other failed request, or another status for it, is still a problem.
        const probe = m.method === 'Network.responseReceived' && m.params.response.status === 404 && new URL(m.params.response.url).pathname === '/api/destinations/map' && new URL(m.params.response.url).searchParams.has('space');
        if (!probe && m.method === 'Network.responseReceived' && m.params.response.status >= 400 && new URL(m.params.response.url).pathname.startsWith('/api/')) problems.push(`HTTP ${m.params.response.status} from ${new URL(m.params.response.url).pathname}`);
      };
      tab.cdp.listeners.push(listener);
      return problems;
    };
    const shot = async (tab, name) => {
      if (!SHOT_DIR) return;
      const r = await tab.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }, tab.sid);
      fs.writeFileSync(path.join(SHOT_DIR, `${name}.png`), Buffer.from(r.data, 'base64'));
    };

    for (const size of process.env.TEMPLATE_PAGES_SIZE ? [Number(process.env.TEMPLATE_PAGES_SIZE)] : [1280, 390]) {
      const tab = new Tab(browser.cdp, S.ctx);
      await tab.open(size, 'dark', false);
      const settle = tab.settle.bind(tab); tab.settle = () => Promise.race([settle(), sleep(3000)]);
      await reset();
      const problems = problemsOf(tab);
      const phone = size < 640;
      const sideways = () => tab.eval('document.documentElement.scrollWidth - document.documentElement.clientWidth');
      const at = (what) => `${size}: ${what}`;
      try {
        await driveScreen(tab, { as: 'admin', url: '/admin', wait: '#set-environment-name' }, S.base, S.cookies, S.ctx);
        await sleep(1500);
        const open = async (hash, ready, what) => {
          await tab.eval(`location.hash = ${JSON.stringify(hash)}`);
          await sleep(1300);
          assert.ok(await tab.eval(ready), at(`${what} is not drawn (${hash})`));
          assert.ok(await sideways() <= 1, at(`${what} scrolls sideways`));
        };
        const count = (sel) => `document.querySelectorAll(${JSON.stringify(sel)}).length`;

        await test(at('Default Workspace: fields for an own template, lines for the Default'), async () => {
          // The shared workspaces (plan-shared-workspaces.md, step 6) on the owner's own template: a card with its Name and the
          // layout picker (its areas, or one row per area at 390; no bar of its own, no Remove the layout: a shared workspace
          // always has a shape), Remove <name>, then Add a shared workspace.
          const areas = `[...document.querySelectorAll('#tpl-workspace-box :is(.layout-picker-area, .layout-picker-row-main)')].filter((a) => a.getClientRects().length).map((a) => a.getAttribute('aria-label')).join('|')`;
          // Five rows on the owner's template: the shared Workspace and the workspaces of the modules it lists (Calendar, Maps, To-do) and the Conference, and none for a module it leaves out.
          await open('template/mine/workspace', `${count('#tpl-workspace-box [data-tw-open]')} === 0 && ${count('#tpl-workspace-box [data-tw-key]')} === 1 && document.querySelector('#tpl-workspace-box [data-tw-name]')?.value === 'Workspace' && ${areas} === 'Area 1 of 2: Timesheet|Area 2 of 2: Empty' && ${count('#tpl-workspace-box .action-bar')} === 0 && ${count('#tpl-workspace-box [data-layout-remove]')} === 0 && ${count('#tpl-workspace-box [data-tw-remove]:not([hidden])')} === 1 && ${count('#tpl-workspace-box [data-tw-add]:not([hidden])')} === 1 && ${count('#tpl-workspace-box [data-tab-id]')} === 5 && document.querySelector('#tpl-workspace-box [data-tab-id]')?.dataset.tabId === 'shared:k0' && document.querySelector('#tpl-workspace-box [data-tab-id="calendar"] [data-tab-show]').getAttribute('aria-pressed') === 'true' && document.querySelector('#tpl-workspace-box [data-tab-id="maps"] [data-tab-show]').getAttribute('aria-pressed') === 'false'`, 'the Default Workspace page');
          if (phone) assert.ok(await tab.eval(`${count('#tpl-workspace-box .layout-picker-board .layout-picker-area')} > 0 && [...document.querySelectorAll('#tpl-workspace-box .layout-picker-board')].every((b) => !b.getClientRects().length) && [...document.querySelectorAll('#tpl-workspace-box .layout-picker-row-main')].every((r) => r.getBoundingClientRect().height >= 44) && [...document.querySelectorAll('#tpl-workspace-box .tp-layout-button')].filter((b) => b.getClientRects().length).every((b) => b.getBoundingClientRect().height >= 44)`), at('the layout at 390: a list, 44 px targets'));
          // A shipped template that opens the Conference first (Gaming): its shared Workspace read only, the Conference first.
          await open('template/games/workspace', `document.querySelector('#tpl-workspace-box .tp-shared-name')?.textContent === 'Working view' && document.querySelector('#tpl-workspace-box [data-tab-read] li')?.textContent.trim() === 'Conference' && ${count('#tpl-workspace-box [data-layout-add], #tpl-workspace-box [data-tw-add]:not([hidden])')} === 0 && !!document.querySelector('#tpl-workspace-card [data-tpl-copy]')`, 'the Default Workspace of Gaming');
        });
        await test(at('Default Workspace saves'), async () => {
          await open('template/mine/workspace', `${count('#tpl-workspace-box [data-tab-id]')} === 5`, 'the Default Workspace page');
          await shot(tab, `${size}-workspace`);
          // Another shape in the card's picker (Timesheet carried into area 1), the tab list changed (Maps shown and moved up, Calendar hidden), saved with the page's Save.
          await tab.eval(`(() => { document.querySelector('#tpl-workspace-box .layout-picker-step[data-step="1"]').click(); document.querySelector('#tpl-workspace-box .layout-picker-shape[data-shape="one"]').click(); document.querySelector('#tpl-workspace-box [data-tab-id="maps"] [data-tab-show]').click(); document.querySelector('#tpl-workspace-box [data-tab-id="maps"] [data-tab-move="up"]').click(); document.querySelector('#tpl-workspace-box [data-tab-id="calendar"] [data-tab-show]').click(); document.querySelector('#tpl-workspace-card [data-tpl-save-button]').click(); return true; })()`);
          await sleep(1200);
          const t = (await api('GET', '/api/environment/templates/mine')).json.template;
          assert.deepEqual(t.workspace.tabs, [{ shared: 'Workspace', show: true }, { id: 'maps', show: true }, { id: 'calendar', show: false }, { id: 'conference', show: false }, { id: 'todo', show: false }], 'the list as the page held it: Maps moved up and shown, Calendar hidden, To-do offered and hidden');
          assert.deepEqual(t.workspace.shared, [{ name: 'Workspace', shape: 'one', areas: ['marks'] }], 'the shared workspace as the card held it');
          await open('template/list', 'true', 'the list');
          await open('template/mine/workspace', `document.querySelector('#tpl-workspace-box [data-tab-id]:nth-child(2)')?.dataset.tabId === 'maps' && document.querySelector('#tpl-workspace-box [data-tab-id="maps"] [data-tab-show]').getAttribute('aria-pressed') === 'true' && document.querySelector('#tpl-workspace-box [data-tab-id="calendar"] [data-tab-show]').getAttribute('aria-pressed') === 'false' && document.querySelector('#tpl-workspace-box [data-tw-layout]')?.dataset.twLayout === '{"shape":"one","areas":["marks"]}' && [...document.querySelectorAll('#tpl-workspace-box :is(.layout-picker-area, .layout-picker-row-main)')].filter((a) => a.getClientRects().length).map((a) => a.getAttribute('aria-label')).join('|') === 'Area 1 of 1: Timesheet'`, 'the shared workspace read back');
          // Unticking a module a shared workspace uses says so in its row at once, before saving; ticked again, the line goes.
          await open('template/mine/modules', `${count('#tpl-modules-box [data-tm="marks"] [data-tm-uses]')} === 1`, 'the Modules page');
          await tab.eval(`document.querySelector('#tpl-modules-box [data-tm="marks"] [data-tm-offer]').click()`);
          assert.equal(await tab.eval(`document.querySelector('#tpl-modules-box [data-tm="marks"] [data-tm-uses]').textContent`), "A shared workspace on the Default Workspace page uses this. Take it out of that workspace first, or this page won't save.", at('the line before saving'));
          await tab.eval(`document.querySelector('#tpl-modules-box [data-tm="marks"] [data-tm-offer]').click()`);
          assert.equal(await tab.eval(`document.querySelector('#tpl-modules-box [data-tm="marks"] [data-tm-uses]').textContent`), '', at('ticked again, no line'));
          // Remove the shared workspace and save: the template has none, its row gone, Add a shared workspace left.
          await open('template/mine/workspace', `${count('#tpl-workspace-box [data-tw-remove]:not([hidden])')} === 1`, 'the Default Workspace page');
          await tab.eval(`(() => { document.querySelector('#tpl-workspace-box [data-tw-remove]').click(); document.querySelector('#tpl-workspace-card [data-tpl-save-button]').click(); return true; })()`);
          await sleep(1200);
          const after = (await api('GET', '/api/environment/templates/mine')).json.template.workspace || {};
          assert.equal((after.shared || []).length, 0, 'removed: no shared workspace');
          assert.ok(!(after.tabs || []).some((r) => r.shared), 'and no row for it');
          await open('template/list', 'true', 'the list');
          await open('template/mine/workspace', `${count('#tpl-workspace-box [data-tw-key]')} === 0 && ${count('#tpl-workspace-box [data-tw-add]:not([hidden])')} === 1 && ${count('#tpl-workspace-box [data-tab-id^="shared:"]')} === 0`, 'no shared workspace, with Add a shared workspace');
        });
        await test(at('Phases: the list and the measure; an edit saves'), async () => {
          await open('template/mine/phases', `${count('#tpl-phases-box [data-tp-phase]')} === 3 && document.querySelector('#tpl-phases-box [data-tp-measure]').value === 'dates' && document.querySelector('#tpl-phases-box [data-tp-main]:checked') !== null`, 'the Phases page');
          await shot(tab, `${size}-phases`);
          // Each phase's colour field is a colour chip on the row's line (not stretched across a column): a square button whose swatch
          // computes to exactly the phase's colour, with nothing on it or round it fading it (opacity, filter, blend).
          const chips = await tab.eval(`[...document.querySelectorAll('#tpl-phases-box [data-tp-phase]')].map((row) => { const t = row.querySelector('.sdk-picker'); const i = row.querySelector('[data-tp-color]'); if (!t) return { missing: true }; const sw = t.querySelector('.sdk-picker-sw'); const r = t.getBoundingClientRect(); const n = parseInt(i.value.slice(1), 16); const fade = []; for (let e = sw; e; e = e.parentElement) { const c = getComputedStyle(e); if (c.opacity !== '1' || c.filter !== 'none' || c.mixBlendMode !== 'normal') fade.push(e.tagName + '.' + e.className); } const name = row.querySelector('[data-tp-label]').getBoundingClientRect(); return { drawn: getComputedStyle(sw).backgroundColor, want: 'rgb(' + (n >> 16) + ', ' + ((n >> 8) & 255) + ', ' + (n & 255) + ')', square: Math.abs(r.width - r.height) < 0.5, words: t.textContent.trim(), title: t.title === i.value, fade, sameLine: r.top < name.bottom && r.bottom > name.top }; })`);
          assert.equal(chips.length, 3, 'three phase rows');
          for (const c of chips) {
            assert.ok(!c.missing, 'each phase row has its colour chip');
            assert.equal(c.drawn, c.want, `a phase's colour chip draws exactly its colour (${JSON.stringify(c)})`);
            assert.deepEqual([c.square, c.words, c.title, c.fade, c.sameLine], [true, '', true, [], true], `a phase's colour chip is a square with no words, the hex its tooltip, nothing fading it, on the name's line (${JSON.stringify(c)})`);
          }
          await tab.eval(`(() => { const m = document.querySelector('#tpl-phases-box [data-tp-measure]'); m.value = 'goals'; m.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('#tpl-phases-box [data-tp-add]').click(); const rows = document.querySelectorAll('#tpl-phases-box [data-tp-label]'); rows[rows.length - 1].value = 'Review'; document.querySelector('#tpl-phases-card [data-tpl-save-button]').click(); return true; })()`);
          await sleep(1300);
          const t = (await api('GET', '/api/environment/templates/mine')).json.template;
          assert.equal(t.phaseMeasure, 'goals');
          assert.deepEqual(t.phases.map((p) => p.label), ['Start', 'Build', 'Wrap up', 'Review']);
          assert.ok(t.phases.every((p) => /^#[0-9a-f]{6}$/.test(p.color || '')), 'a save stores each phase\'s colour, the default of its place while none was picked');
          assert.equal(t.phases[3].color, '#7b3fb5', 'the new fourth phase starts on the fourth default');
          assert.equal(t.phases.find((p) => p.main).id, 'build');
          await open('template/project/phases', `${count('#tpl-phases-box input')} === 0 && /Dates/.test(document.querySelector('#tpl-phases-box').textContent)`, 'the Phases of a shipped template');
        });
        await test(at('Phases side by side: the choice hides Main and shows its hint as it is picked, a new row too; another choice brings Main back; a save keeps the main'), async () => {
          await open('template/mine/phases', `${count('#tpl-phases-box [data-tp-phase]')} > 0`, 'the Phases page');
          const seen = () => tab.eval(`(() => { const box = document.querySelector('#tpl-phases-box'); const vis = (e) => Boolean(e && e.getBoundingClientRect().height > 0); return { main: [...box.querySelectorAll('.tp-main')].map(vis), hint: vis(box.querySelector('[data-tp-main-hint]')), about: box.querySelector('[data-tp-measure-about]').textContent, options: [...box.querySelectorAll('[data-tp-measure] option')].map((o) => o.textContent), sideways: document.documentElement.scrollWidth > innerWidth + 1 }; })()`);
          const pick = (v) => tab.eval(`(() => { const m = document.querySelector('#tpl-phases-box [data-tp-measure]'); m.value = '${v}'; m.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
          let s = await seen();
          assert.ok(s.options.includes('Side by side'), at(`the choice is offered (${s.options})`));
          assert.ok(s.main.every(Boolean) && s.hint, at('Main shows under the dates or goals'));
          await pick('parallel');
          s = await seen();
          assert.deepEqual([s.main.some(Boolean), s.hint, s.about], [false, false, 'Each phase is its own bar. Tasks and planner entries that name it fill it.'], at('side by side: Main and its sentence hidden at once, the hint shown'));
          assert.equal(s.sideways, false);
          // The picked choice's text fits inside the select, not cut off (its text measured against the width inside its padding).
          const fit = await tab.eval(`(() => { const s = document.querySelector('#tpl-phases-box [data-tp-measure]'); const c = getComputedStyle(s); const ctx = document.createElement('canvas').getContext('2d'); ctx.font = c.font; const text = s.options[s.selectedIndex].textContent; const inner = s.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight); const w = ctx.measureText(text).width; return w <= inner && s.scrollWidth <= s.clientWidth ? { text, fits: true } : { text, fits: false, w: Math.round(w), inner: Math.round(inner) }; })()`);
          assert.deepEqual(fit, { text: 'Side by side', fits: true }, at('the picked choice is not clipped in its select'));
          await tab.eval(`document.querySelector('#tpl-phases-box [data-tp-add]').click()`);
          assert.equal((await seen()).main.some(Boolean), false, at('a row added under side by side has no Main either'));
          await tab.eval(`(() => { const rows = document.querySelectorAll('#tpl-phases-box [data-tp-phase]'); rows[rows.length - 1].querySelector('[data-tp-remove]').click(); return true; })()`);
          await shot(tab, `${size}-phases-side`);
          await pick('dates');
          s = await seen();
          assert.ok(s.main.every(Boolean) && s.hint, at('another choice brings Main back'));
          assert.equal(s.about, 'Each phase has dates, set in Set up. Work that names a phase shows whether it is on pace for its dates.');
          await pick('parallel');
          await tab.eval(`document.querySelector('#tpl-phases-card [data-tpl-save-button]').click()`);
          await sleep(1300);
          const t = (await api('GET', '/api/environment/templates/mine')).json.template;
          assert.equal(t.phaseMeasure, 'parallel', at('saved side by side'));
          assert.ok(t.phases.some((p) => p.main), at('the saved main stays stored, hidden'));
          assert.equal((await api('PATCH', '/api/environment/templates/mine', { phaseMeasure: 'goals' })).status, 200);
        });
        await test(at('Phases with none: the measure is hidden and a plain line says so; the first phase brings it back; the last removed hides it; a save of none removes the phases and keeps the measure'), async () => {
          const rows = `${count('#tpl-phases-box [data-tp-phase]')}`;
          // What a person sees: the measure's box and the line are drawn (a height) or not, and the Add button always is.
          const state = () => tab.eval(`({ measure: document.querySelector('#tpl-phases-box [data-tp-measure-box]').getBoundingClientRect().height > 0, select: document.querySelector('#tpl-phases-box [data-tp-measure]').getBoundingClientRect().height > 0, about: document.querySelector('#tpl-phases-box [data-tp-measure-about]').closest('.sdk-more').querySelector('summary').getBoundingClientRect().height > 0, line: document.querySelector('#tpl-phases-box [data-tp-none]').getBoundingClientRect().height > 0, text: document.querySelector('#tpl-phases-box [data-tp-none]').textContent, rows: ${rows}, add: document.querySelector('#tpl-phases-box [data-tp-add]').getBoundingClientRect().height > 0 })`);
          const LINE = 'No phases, so a game of this template has no phase strip.'; // this environment's word for a space is "game"
          const shots = async (name) => { await shot(tab, `${size}-${name}-dark`); await tab.switchMode('light'); await shot(tab, `${size}-${name}-light`); await tab.switchMode('dark'); };
          await open('template/mine/phases', `${rows} > 0`, 'the Phases page with phases');
          assert.deepEqual(await state(), { measure: true, select: true, about: true, line: false, text: LINE, rows: 4, add: true }, at('with phases: the measure shows, the line does not'));
          await shots('phases-with');
          // Pick Progress, so the saved measure is one a default would not give, then take every phase away.
          await tab.eval(`(() => { const m = document.querySelector('#tpl-phases-box [data-tp-measure]'); m.value = 'progress'; m.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
          for (let left = 4; left > 0; left -= 1) {
            assert.equal((await state()).measure, true, at(`${left} left: the measure stays`));
            await tab.eval(`document.querySelector('#tpl-phases-box [data-tp-remove]').click()`);
          }
          assert.deepEqual(await state(), { measure: false, select: false, about: false, line: true, text: LINE, rows: 0, add: true }, at('removing the last phase hides the measure and shows the line'));
          assert.equal(await tab.eval(`document.querySelector('#tpl-phases-box [data-tp-measure]').value`), 'progress', at('the hidden select keeps the measure'));
          assert.ok(await sideways() <= 1, at('the empty Phases page scrolls sideways'));
          await shots('phases-none');
          // The first phase brings it back, with the measure as it was.
          await tab.eval(`document.querySelector('#tpl-phases-box [data-tp-add]').click()`);
          assert.deepEqual(await state(), { measure: true, select: true, about: true, line: false, text: LINE, rows: 1, add: true }, at('the first phase brings the measure back'));
          assert.equal(await tab.eval(`document.querySelector('#tpl-phases-box [data-tp-measure]').value`), 'progress');
          assert.equal(await tab.eval(`document.activeElement === document.querySelector('#tpl-phases-box [data-tp-label]')`), true, at('and the new row has the focus'));
          assert.ok(await sideways() <= 1, at('the Phases page with one phase scrolls sideways'));
          await shots('phases-one');
          // The owner edits an existing template and saves "no phases": the server removes the field (a field sent as null is removed), the
          // phases do not come back, and the measure is kept.
          await tab.eval(`(() => { document.querySelector('#tpl-phases-box [data-tp-remove]').click(); document.querySelector('#tpl-phases-card [data-tpl-save-button]').click(); return true; })()`);
          await sleep(1300);
          const saved = (await api('GET', '/api/environment/templates/mine')).json.template;
          assert.deepEqual(saved.phases || [], [], at('saving no phases removes them: they do not come back'));
          assert.equal(saved.phaseMeasure, 'progress', at('and the saved measure stays'));
          await open('template/list', 'true', 'the list');
          await open('template/mine/phases', `${rows} === 0 && !!document.querySelector('#tpl-phases-box [data-tp-none]:not([hidden])')`, 'the Phases page after the save');
          assert.equal((await state()).measure, false, at('the saved template opens with the measure hidden'));
          // A shipped template with no phases reads without the measure; one with phases reads with it.
          await open('template/social/phases', `/No phases\./.test(document.querySelector('#tpl-phases-box').textContent)`, 'the Phases of Social');
          assert.equal(await tab.eval(`document.querySelector('#tpl-phases-box').textContent.includes('Measured by')`), false, at('no phases, read only: no "Measured by"'));
          assert.equal(await tab.eval(`${count('#tpl-phases-box [data-tp-measure]')} + ${count('#tpl-phases-box input')}`), 0, at('read only: no field'));
          await shots('phases-social');
          await open('template/project/phases', `/Measured by/.test(document.querySelector('#tpl-phases-box').textContent)`, 'the Phases of a shipped template with phases');
          // Put the template back as the later tests read it.
          assert.equal((await api('PATCH', '/api/environment/templates/mine', { phases: phases3, phaseMeasure: 'dates' })).status, 200);
        });
        await test(at('Additional Reactions and Icons: the environment\'s set and the template\'s additions'), async () => {
          await open('template/mine/reactions', `${count('#tpl-reactions-box .tp-chip')} > 20 && ${count('#tpl-reactions-box .tp-reaction')} === 1 && ${count('#tpl-reactions-box [data-ti-name]')} === 1 && !document.getElementById('tpl-own-additions') && !document.querySelector('#tpl-part-reactions #reactions-list') && ${count('#env-reactions-card #reactions-list')} === 1 && ${count('#env-reactions-card #icons-list')} === 1`, 'the Additional Reactions and Icons page');
          await shot(tab, `${size}-reactions`);
          await open('look', `${count('#env-reactions-card #reactions-list')} === 1 && ${count('#reactions-list .reaction-row')} > 100 && ${count('#icons-list .icon-row')} > 100 && !!document.getElementById('lists-reset')`, 'Look\'s Reactions and icons');
          await shot(tab, `${size}-env-reactions`);
          await open('template/mine/reactions', `${count('#tpl-reactions-box .tp-chip')} > 20`, 'back to the template page');
          await tab.eval(`(() => { document.querySelector('#tpl-reactions-box [data-tr-add]').click(); const rows = document.querySelectorAll('#tpl-reactions-box .tp-reaction'); const last = rows[rows.length - 1]; last.querySelector('.reaction-glyph').value = '\\u{1F389}'; last.querySelector('.reaction-label').value = 'Party'; document.querySelector('#tpl-reactions-card [data-tpl-save-button]').click(); return true; })()`);
          await sleep(1300);
          const t = (await api('GET', '/api/environment/templates/mine')).json.template;
          assert.deepEqual(t.reactions.map((r) => r.label), ['Ship it', 'Party']);
          assert.deepEqual(t.iconSet, ['rocket']);
          await open('template/hours/reactions', `!document.getElementById('tpl-own-additions') && ${count('#tpl-reactions-box .tp-chip')} > 20`, 'another template\'s page has no own additions either');
          await open('template/project/reactions', `${count('#tpl-reactions-box .tp-chip')} > 20 && ${count('#tpl-reactions-box input')} === 0`, 'a shipped template\'s page');
        });
        await test(at('Environment Reactions and Icons: a new row keeps the others\' ids; the buttons keep focus and are 44 by 44'), async () => {
          await open('look', `${count('#reactions-list .reaction-row')} > 100 && ${count('#icons-list .icon-row')} > 100`, 'Look\'s Reactions and icons');
          // A new row whose label slugs to an id that is taken (heart) is sent with no id; the built-in Heart keeps `heart`.
          await tab.eval(`(() => { document.getElementById('reaction-add').click(); const rows = document.querySelectorAll('#reactions-list .reaction-row'); const row = rows[rows.length - 1]; row.querySelector('.reaction-glyph').value = '\\u{1FAC0}'; row.querySelector('.reaction-label').value = 'Heart'; row.querySelector('.reaction-label').dispatchEvent(new Event('input', { bubbles: true })); row.parentElement.insertBefore(row, row.parentElement.firstElementChild); document.getElementById('save-reactions').click(); return true; })()`);
          await sleep(1300);
          const mine = (await api('GET', '/api/settings')).json.settings.ownReactions;
          const hearts = mine.filter((r) => r.label === 'Heart');
          assert.equal(hearts.length, 2, 'both Hearts are kept');
          assert.equal(mine.find((r) => r.glyph === '\u2764\uFE0F').id, 'heart', 'the built-in Heart keeps its id');
          assert.ok(hearts.every((r) => r.id) && new Set(hearts.map((r) => r.id)).size === 2, 'the new one has an id of its own');
          const iconsFoldStart = await tab.eval(`document.getElementById('icons-fold').open`);
          await tab.eval(`document.getElementById('icons-fold').open = true`);
          // Focus stays on the button that was pressed, for a move and a remove, and each button names its row.
          const f = await tab.eval(`(() => { const rows = () => [...document.querySelectorAll('#reactions-list .reaction-row')]; const out = {}; let b = rows()[3].querySelector('[data-action="reaction-up"]'); out.name = b.getAttribute('aria-label'); b.focus(); b.click(); out.up = document.activeElement === b; b.click(); out.upAgain = document.activeElement === b; b = rows()[0].querySelector('[data-action="reaction-down"]'); b.focus(); b.click(); out.down = document.activeElement === b; const ib = document.querySelector('#icons-list .icon-row [data-action="icon-down"]'); ib.focus(); ib.click(); out.iconDown = document.activeElement === ib; out.iconName = ib.getAttribute('aria-label'); return out; })()`);
          assert.ok(f.up && f.upAgain && f.down && f.iconDown, JSON.stringify(f));
          assert.match(f.name, /^Move .+ earlier$/);
          assert.match(f.iconName, /^Move .+ later$/);
          if (size === 390) {
            const small = await tab.eval(`[...document.querySelectorAll('#reactions-list .reaction-row, #icons-list .icon-row')].slice(0, 6).flatMap((r) => [...r.querySelectorAll('button, input')].map((c) => c.getBoundingClientRect())).filter((b) => b.width < 43.5 || b.height < 43.5).length`);
            assert.equal(small, 0, `${small} row controls are under 44 by 44`);
          }
          // The lists are folded (Reactions open, Icons shut, each heading with its count) and Save stays on screen.
          const fold = await tab.eval(`(() => { const r = document.getElementById('reactions-fold'); const i = document.getElementById('icons-fold'); const bar = document.getElementById('lists-save-bar').getBoundingClientRect(); return { rOpen: r.open, iOpen: i.open, rText: document.getElementById('reactions-count').textContent, iText: document.getElementById('icons-count').textContent, rRows: document.querySelectorAll('#reactions-list .reaction-row').length, iRows: document.querySelectorAll('#icons-list .icon-row').length, barVisible: bar.top >= 0 && bar.bottom <= innerHeight + 1, resetVisible: document.getElementById('lists-reset').getBoundingClientRect().top < innerHeight }; })()`);
          assert.ok(fold.rOpen && iconsFoldStart === false, JSON.stringify(fold));
          assert.equal(fold.rText, `Reactions (${fold.rRows})`);
          assert.equal(fold.iText, `Icons (${fold.iRows})`);
          assert.ok(fold.barVisible && fold.resetVisible, `the Save bar and Start again are on screen: ${JSON.stringify(fold)}`);
          // At 390 a reaction is one line (under 60 px) and an icon two (under 110 px), every control 44 by 44.
          await tab.eval(`document.getElementById('icons-fold').open = true`);
          if (size === 390) {
            const h = await tab.eval(`(() => { const hh = (sel) => Math.max(...[...document.querySelectorAll(sel)].slice(0, 6).map((r) => r.getBoundingClientRect().height)); return { reaction: hh('#reactions-list .reaction-row'), icon: hh('#icons-list .icon-row') }; })()`);
            assert.ok(h.reaction < 60 && h.icon < 110, `rows are compact: ${JSON.stringify(h)}`);
          }
          // Save, then the lists are the same lists (ids, order, glyphs).
          const idsBefore = await tab.eval(`[...document.querySelectorAll('#reactions-list .reaction-row')].map((r) => r.dataset.id)`);
          const iconIdsBefore = await tab.eval(`[...document.querySelectorAll('#icons-list .icon-row')].map((r) => r.dataset.id)`);
          await tab.eval(`(() => { document.getElementById('save-reactions').click(); document.getElementById('save-icons').click(); return true; })()`);
          await sleep(1500);
          const after = (await api('GET', '/api/settings')).json.settings;
          assert.deepEqual(after.ownReactions.map((r) => r.id), idsBefore, 'Save leaves the reactions as they were on the page');
          assert.deepEqual(after.ownIcons.map((i) => i.id), iconIdsBefore, 'Save leaves the icons as they were on the page');
          // Tabbing through both lists never leaves the focused control under the sticky Save bar.
          const hidden = await tab.eval(`(async () => {
            const bar = document.getElementById('lists-save-bar');
            const bad = [];
            for (const sel of ['#reactions-list', '#icons-list']) {
              const els = [...document.querySelectorAll(sel + ' input, ' + sel + ' button')];
              for (const el of els.filter((_, i) => i % 7 === 0 || i >= els.length - 12)) {
                el.focus();
                await new Promise((r) => setTimeout(r, 30));
                const a = el.getBoundingClientRect(); const b = bar.getBoundingClientRect();
                if (a.bottom > b.top + 0.5 && a.top < b.bottom) bad.push(sel + ' ' + (el.getAttribute('aria-label') || el.className));
              }
            }
            return bad;
          })()`);
          assert.deepEqual(hidden, [], 'a focused control is under the Save bar');
          await shot(tab, `${size}-env-rows`);
        });
        await test(at('A template addition the environment\'s set already has says so'), async () => {
          const r = await api('PATCH', '/api/environment/templates/hours', { reactions: [{ id: 'heart', glyph: '\u2764\uFE0F', label: 'Heart' }, { id: 'mine-only', glyph: '\u{1F9FF}', label: 'Charm' }], iconSet: ['star'] });
          assert.equal(r.status, 200, JSON.stringify(r.json));
          await tab.eval('location.reload()'); // the page keeps the templates it read
          await sleep(3000);
          await tab.eval(`location.hash = 'template/hours/reactions'`);
          await sleep(2000);
          const seen = await tab.eval(`({ n: document.querySelectorAll('#tpl-reactions-box .tp-dropped:not([hidden])').length, t: document.querySelector('#tpl-reactions-box').textContent.slice(0, 400), first: (document.querySelector('#tpl-reactions-box .tp-dropped:not([hidden])') || {}).textContent })`);
          assert.equal(seen.n, 2, JSON.stringify(seen));
          assert.match(seen.first, /Already in the environment.s set, not added again\./);
          // The note is inside its row: it names the row, and Remove takes both away (no orphan note).
          const inRow = await tab.eval(`(() => { const n = document.querySelector('#tpl-reactions-box .tp-reaction .tp-dropped:not([hidden])'); return { inside: Boolean(n), named: n ? /^.+: Already in/.test(n.textContent) : false, siblings: document.querySelectorAll('#tpl-reactions-box [data-tr-list] > .tp-dropped').length }; })()`);
          assert.deepEqual(inRow, { inside: true, named: true, siblings: 0 }, JSON.stringify(inRow));
          const left = await tab.eval(`(() => { document.querySelector('#tpl-reactions-box .tp-reaction .tp-dropped:not([hidden])').closest('.tp-reaction').querySelector('[data-tr-remove]').click(); return document.querySelectorAll('#tpl-reactions-box [data-tr-list] .tp-dropped:not([hidden])').length; })()`);
          assert.equal(left, 0, 'removing a row with a note leaves no note');
          // A duplicate typed into a new row says so before saving, and stops saying so when it is changed.
          const typed = await tab.eval(`(() => { document.querySelector('#tpl-reactions-box [data-tr-add]').click(); const rows = document.querySelectorAll('#tpl-reactions-box .tp-reaction'); const row = rows[rows.length - 1]; const g = row.querySelector('.reaction-glyph'); g.value = '\\u2764\\uFE0F'; g.dispatchEvent(new Event('input', { bubbles: true })); const on = !row.querySelector('.tp-dropped').hidden; g.value = '\\u{1F9FF}'; g.dispatchEvent(new Event('input', { bubbles: true })); return [on, row.querySelector('.tp-dropped').hidden]; })()`);
          assert.deepEqual(typed, [true, true], 'the note follows what is typed');
          await api('PATCH', '/api/environment/templates/hours', { reactions: [], iconSet: [] });
        });
        await test(at('Modules: marks, words, the starter, Plans; an edit saves'), async () => {
          await open('template/mine/modules', `${count('#tpl-modules-box .tp-module')} >= 4 && !!document.querySelector('#tpl-modules-box [data-tm="marks"]') && !document.getElementById('module-names-section').hidden`, 'the Modules page');
          await tab.eval(`document.querySelector('#tpl-modules-box [data-tm="marks"]').open = true`);
          const row = await tab.eval(`(() => { const r = document.querySelector('#tpl-modules-box [data-tm="marks"]'); return { driven: r.querySelectorAll('[data-mark="driven"]').length, def: r.querySelectorAll('[data-mark="default"]').length, own: !!r.querySelector('[data-ts="own"]'), label: !!r.querySelector('[data-tm-label]'), lists: r.querySelectorAll('[data-list-setting]').length, starter: !!r.querySelector('[data-tm-starter]:checked'), plans: [...document.querySelectorAll('#tpl-modules-box .sdk-section-title')].map((h) => h.textContent) }; })()`);
          assert.deepEqual([row.driven, row.def, row.own, row.label, row.lists, row.starter], [3, 3, false, false, 2, true], JSON.stringify(row));
          assert.ok(row.plans.includes('Plans'), `the planners sit under Plans (${row.plans})`);
          await shot(tab, `${size}-modules`);
          // A list setting: rows, off until the template sets it; add, rename, move, remove; a driven list is editable here; a fixed row stays.
          const L = await tab.eval(`(() => { const r = document.querySelector('#tpl-modules-box [data-tm="marks"]'); const t = r.querySelector('[data-ts="tags"]'); const p = r.querySelector('[data-ts="palette"]'); return { tagsOff: t.querySelector('.tp-list').inert === true, tagsSet: t.querySelector('[data-ts-set]').checked, tagRows: t.querySelectorAll('.list-row').length, otherRemovable: !!t.querySelector('.list-row[data-id="other"] [data-list="remove"]'), paletteOn: p.querySelector('.tp-list').inert !== true && p.querySelector('[data-ts-set]').checked, paletteRows: [...p.querySelectorAll('[data-f="label"]')].map((i) => i.value), paletteDisabled: [...p.querySelectorAll('input, button')].filter((i) => i.disabled).length }; })()`);
          assert.deepEqual(L, { tagsOff: true, tagsSet: false, tagRows: 2, otherRemovable: false, paletteOn: true, paletteRows: ['Red', 'Blue'], paletteDisabled: 0 }, JSON.stringify(L));
          await tab.eval(`(() => { const t = document.querySelector('#tpl-modules-box [data-tm="marks"] [data-ts="tags"]'); t.querySelector('[data-ts-set]').click(); const add = () => t.querySelector('[data-list="add"]').click(); add(); let rows = t.querySelectorAll('.list-row'); rows[2].querySelector('[data-f="label"]').value = 'Gamma'; add(); rows = t.querySelectorAll('.list-row'); rows[3].querySelector('[data-f="label"]').value = 'Temp'; t.querySelector('.list-row[data-id="alpha"] [data-f="label"]').value = 'Alpha two'; return true; })()`);
          assert.ok(await tab.eval(`document.querySelector('#tpl-modules-box [data-tm="marks"] [data-ts="tags"] .tp-list').inert !== true`), at('ticking "This template sets" turns the list on'));
          if (phone) {
            const small = await tab.eval(`(() => [...document.querySelectorAll('#tpl-modules-box [data-tm="marks"] [data-ts="tags"] .list-row .btn, #tpl-modules-box [data-tm="marks"] [data-ts="tags"] .list-row input[type="text"]:not([data-colour-field]), #tpl-modules-box [data-tm="marks"] [data-ts="tags"] .list-row .sdk-picker, #tpl-modules-box [data-tm="marks"] [data-ts="tags"] .list-row .icon-pick summary, #tpl-modules-box [data-tm="marks"] [data-ts="tags"] > .tp-setting-value .list-setting > .btn')].map((el) => { const b = el.getBoundingClientRect(); return b.width < 43.5 || b.height < 43.5 ? el.className + ' ' + Math.round(b.width) + 'x' + Math.round(b.height) : ''; }).filter(Boolean))()`);
            assert.deepEqual(small, [], at('list targets are under 44 px: ' + small.join('; ')));
          }
          assert.ok(await sideways() <= 1, at('the open list scrolls sideways'));
          await shot(tab, `${size}-modules-lists`);
          await tab.eval(`(() => { const t = document.querySelector('#tpl-modules-box [data-tm="marks"] [data-ts="tags"]'); t.querySelector('.list-row:last-child [data-list="remove"]').click(); t.querySelector('.list-row:last-child [data-list="up"]').click(); return true; })()`);
          await tab.eval(`(() => { const r = document.querySelector('#tpl-modules-box [data-tm="marks"]'); const s = r.querySelector('[data-ts="split"] [data-ts-set]'); s.click(); document.querySelector('#tpl-modules-card [data-tpl-save-button]').click(); return true; })()`);
          await sleep(1300);
          const t = (await api('GET', '/api/environment/templates/mine')).json.template;
          assert.deepEqual(t.modules.marks.labels.event, { one: 'meeting', many: 'meetings' }, 'the words are kept by a save on this page');
          assert.equal(t.modules.marks.settings.split, true);
          assert.deepEqual(t.modules.marks.settings.tags.map((r) => r.label), ['Other', 'Gamma', 'Alpha two'], 'the list: renamed, added, moved up, one removed');
          assert.equal(t.modules.marks.settings.palette.length, 2, 'a list that was not touched stays');
          assert.equal(t.modules.marks.settings.mode, true, 'a setting not touched stays');
          assert.ok(t.modules.marks.starter && t.modules.marks.starter['k:one'], 'the starter content is kept');
          await open('template/project/modules', `${count('#tpl-modules-box .tp-module')} >= 4 && ${count('#tpl-modules-box input')} === 0`, 'the Modules of a shipped template');
        });
        await test(at('Experience Labels: the module words are here, under each module\'s name; the locked words stay read only; an edit saves'), async () => {
          await open('template/mine/labels', `${count('#tpl-labels-box [data-tml="marks"] [data-tm-label="event"]')} === 1 && ${count('#tpl-labels-box .tf-locked-list .tf-line')} === 8`, 'the Experience Labels page');
          const g = await tab.eval(`(() => { const g = document.querySelector('#tpl-labels-box [data-tml="marks"]'); return { head: g.querySelector('h4').textContent.trim(), one: g.querySelector('[data-tm-part="one"]').value, chat: !!document.querySelector('#tpl-labels-box [data-tml="chat"]'), lockedInputs: document.querySelectorAll('#tpl-labels-box .tf-locked input').length, after: !!(g.compareDocumentPosition(document.querySelector('#tpl-labels-box .tf-locked')) & Node.DOCUMENT_POSITION_FOLLOWING) }; })()`);
          assert.deepEqual(g, { head: 'Timesheet', one: 'meeting', chat: false, lockedInputs: 0, after: true }, JSON.stringify(g));
          if (phone) {
            const small = await tab.eval(`(() => [...document.querySelectorAll('#tpl-labels-box input[type="text"], #words-panel .btn')].map((el) => { const b = el.getBoundingClientRect(); return b.height > 0 && b.height < 43.5 ? el.name + ' ' + Math.round(b.height) : ''; }).filter(Boolean))()`);
            assert.deepEqual(small, [], at('label fields are under 44 px: ' + small.join('; ')));
          }
          await shot(tab, `${size}-labels`);
          await tab.eval(`(() => { const l = document.querySelector('#tpl-labels-box [data-tml="marks"] [data-tm-label="event"]'); l.querySelector('[data-tm-part="one"]').value = 'session'; l.querySelector('[data-tm-part="many"]').value = 'sessions'; document.querySelector('#words-panel [data-tpl-save-button]').click(); return true; })()`);
          await sleep(1300);
          const t = (await api('GET', '/api/environment/templates/mine')).json.template;
          assert.deepEqual(t.modules.marks.labels.event, { one: 'session', many: 'sessions' });
          assert.equal(t.modules.marks.name, 'Timesheet', 'the module\'s name stays');
          assert.equal(t.modules.marks.settings.mode, true, 'its settings stay');
          assert.ok(t.modules.marks.starter && t.modules.marks.starter['k:one'], 'its starter content stays');
          assert.deepEqual(t.modules.marks.settings.palette.map((r) => r.label), ['Red', 'Blue']);
          await open('template/project/labels', `${count('#tpl-labels-box [data-tml]')} >= 1 && ${count('#tpl-labels-box input')} === 0 && ${count('#tpl-labels-box .tf-locked-list .tf-line')} === 8`, 'the Experience Labels of a shipped template');
          await shot(tab, `${size}-labels-shipped`);
        });
        await test(at('every page opens from the strip and the strip scrolls to it'), async () => {
          for (const part of ['workspace', 'phases', 'reactions', 'modules']) {
            await tab.eval(`document.querySelector('#tpl-subtabs .subtab[data-tpl-part="${part}"]').click()`);
            await sleep(900);
            assert.ok(await tab.eval(`!document.getElementById('tpl-part-${part}').hidden && location.hash.endsWith('/${part}')`), at(`${part} did not open from the strip (${await tab.eval('location.hash')})`));
            assert.ok(await sideways() <= 1, at(`${part} scrolls sideways`));
          }
        });

        // Manage > Modules: the module's own tab reads the environment's template (mine): driven read only, default seeded.
        await test(at('Manage > Modules: a driven setting is read only and says whose; a default one is the template\'s until changed'), async () => {
          await tab.eval(`location.hash = 'modules/marks'`); await sleep(1500);
          const f = await tab.eval(`(() => { const card = document.querySelector('.module-settings-card[data-module="marks"]'); if (!card) return null; const rows = [...card.querySelectorAll('.module-setting')]; const by = (k) => rows.find((r) => r.querySelector('[data-key="' + k + '"]')); const mode = by('mode'); const title = by('title'); return { mode: mode && { locked: mode.hasAttribute('data-locked'), disabled: mode.querySelector('input').disabled, mark: mode.querySelector('.setting-mark')?.textContent.replace(/\\s+/g, ' ').trim() }, title: title && { disabled: title.querySelector('input').disabled, value: title.querySelector('input').value, mark: title.querySelector('.setting-mark')?.textContent.replace(/\\s+/g, ' ').trim() } }; })()`);
          assert.ok(f, 'the module has a settings card in Manage');
          assert.ok(f.mode.locked && f.mode.disabled && /Driven.*Set by the Mine template: On/.test(f.mode.mark), JSON.stringify(f.mode));
          assert.ok(!f.title.disabled && f.title.value === 'Our plan' && /Default.*From the Mine template/.test(f.title.mark), JSON.stringify(f.title));
          await shot(tab, `${size}-manage-module`);
          // Saving without changing the default leaves it the template's; changing it keeps the owner's own, and "Use the template's" drops it.
          await tab.eval(`document.querySelector('.module-settings-card[data-module="marks"] [data-save]').click()`); await sleep(900);
          let stored = (await api('GET', '/api/module-settings/environment')).json.modules.find((m) => m.id === 'marks').settings.find((d) => d.key === 'title');
          assert.equal(stored.stored, false, 'a save with the default as shown does not keep it');
          await tab.eval(`(() => { const i = document.querySelector('.module-settings-card[data-module="marks"] [data-key="title"]'); i.value = 'Mine alone'; document.querySelector('.module-settings-card[data-module="marks"] [data-save]').click(); return true; })()`); await sleep(900);
          stored = (await api('GET', '/api/module-settings/environment')).json.modules.find((m) => m.id === 'marks').settings.find((d) => d.key === 'title');
          assert.deepEqual([stored.stored, stored.value], [true, 'Mine alone']);
          assert.ok(await tab.eval(`!!document.querySelector('.module-settings-card[data-module="marks"] [data-use-template="title"]')`), 'Use the template\'s is offered');
          await tab.eval(`document.querySelector('.module-settings-card[data-module="marks"] [data-use-template="title"]').click()`); await sleep(1200);
          stored = (await api('GET', '/api/module-settings/environment')).json.modules.find((m) => m.id === 'marks').settings.find((d) => d.key === 'title');
          assert.deepEqual([stored.stored, stored.value], [false, 'Our plan']);
          // The lists on the same card: the default one is rows to edit (seeded by the template's own value or the module's), the driven one is read only.
          const lists = await tab.eval(`(() => { const card = document.querySelector('.module-settings-card[data-module="marks"]'); const by = (k) => card.querySelector('[data-list-setting][data-key="' + k + '"]'); const t = by('tags'); const p = by('palette'); return { tagRows: t.querySelectorAll('.list-row').length, tagsInert: t.inert === true, tagsEnabled: [...t.querySelectorAll('input, button')].every((i) => !i.disabled), paletteRows: [...p.querySelectorAll('[data-f="label"]')].map((i) => i.value), paletteInert: p.inert === true, paletteAllOff: [...p.querySelectorAll('input, button')].every((i) => i.disabled), driven: /Driven[^]*?Set by the Mine template: 2 in the list: Red, Blue/.test(p.closest('.module-setting').textContent) }; })()`);
          assert.deepEqual(lists, { tagRows: 3, tagsInert: false, tagsEnabled: true, paletteRows: ['Red', 'Blue'], paletteInert: true, paletteAllOff: true, driven: true }, JSON.stringify(lists));
          await shot(tab, `${size}-manage-module-lists`);
          await tab.eval(`(() => { const card = document.querySelector('.module-settings-card[data-module="marks"]'); const t = card.querySelector('[data-list-setting][data-key="tags"]'); t.querySelector('[data-list="add"]').click(); t.querySelector('.list-row:last-child [data-f="label"]').value = 'Delta'; card.querySelector('[data-save]').click(); return true; })()`); await sleep(1100);
          stored = (await api('GET', '/api/module-settings/environment')).json.modules.find((m) => m.id === 'marks').settings.find((d) => d.key === 'tags');
          assert.deepEqual([stored.stored, stored.value.map((r) => r.label)], [true, ['Other', 'Gamma', 'Alpha two', 'Delta']]);
          const sent = (await api('PUT', '/api/modules/marks/settings/environment', { values: { palette: [] } })).json;
          assert.ok(sent && sent.error, 'a driven list is refused by the server too');
        });
        await test(at('no page error, no failed request on the way'), () => assert.deepEqual(problems, []));
      } catch (err) {
        failures.push(`${size}: ${err.stack || err.message}`);
      } finally {
        await tab.close().catch(() => {});
      }
    }

    // Set up (the driven setting read only in a space) and the chip, Done and Profile's theme, at both sizes.
    for (const size of process.env.TEMPLATE_PAGES_SIZE ? [Number(process.env.TEMPLATE_PAGES_SIZE)] : [1280, 390]) {
      const tab = new Tab(browser.cdp, S.ctx);
      await tab.open(size, 'dark', false);
      const settle = tab.settle.bind(tab); tab.settle = () => Promise.race([settle(), sleep(3000)]);
      await reset();
      const problems = problemsOf(tab);
      const at = (what) => `${size}: ${what}`;
      try {
        await driveScreen(tab, { as: 'admin', url: `/#join=${spaceId}`, wait: '#setup' }, S.base, S.cookies, S.ctx);
        await sleep(1800);
        await test(at('the label under progress reads the phase and the closing block how far'), async () => {
          const chip = await tab.eval(`(document.querySelector('#phase-chip .sdk-strip-of')?.textContent || '') + ' | ' + (document.querySelector('#phase-chip .sdk-strip-sentence')?.textContent || '') + ' | ' + (document.querySelector('#status-strip .sdk-strip-tally')?.textContent || '')`);
          assert.match(chip, /^Phase 1 of 3 \| Start \| 0 of 3 phases done$/, `the chip says "${chip}"`);
          await shot(tab, `${size}-space-chip`);
        });
        await test(at('Set up: Done switches move the phase, the chip follows; a driven setting is read only'), async () => {
          await tab.eval(`document.getElementById('setup').click()`); await sleep(1200);
          await tab.eval(`document.getElementById('setup-tab-phases')?.click()`); await sleep(900);
          assert.ok(await tab.eval(`document.querySelectorAll('#setup-phase-list [data-phase-done]').length === 3 && !document.getElementById('setup-phases-measure').hidden`), 'three Done switches and the measure said');
          await shot(tab, `${size}-setup-phases`);
          await tab.eval(`document.querySelector('#setup-phase-list [data-phase-done="start"]').click()`); await sleep(1200);
          assert.equal((await api('GET', `/api/spaces/${spaceId}/phases`)).json.phases.find((p) => p.id === 'start').done, true);
          assert.match(await tab.eval(`document.querySelector('#phase-chip .sdk-strip-of').textContent + ' | ' + document.querySelector('#phase-chip .sdk-strip-sentence').textContent + ' | ' + document.querySelector('#status-strip .sdk-strip-tally').textContent`), /^Phase 2 of 3 \| Build \| 1 of 3 phases done$/);
          await tab.eval(`document.getElementById('setup-tab-module-marks')?.click()`); await sleep(1500); // the module's own place (plan-settings-cleanup.md, step 2)
          const f = await tab.eval(`(() => { const card = document.querySelector('#setup-content-module-marks [data-settings-of="marks"] .module-settings-card[data-module="marks"]'); if (!card) return null; const row = (k) => card.querySelector('[data-key="' + k + '"]').closest('.module-setting'); return { unit: { disabled: row('unit').querySelector('select').disabled, mark: row('unit').querySelector('.setting-mark')?.textContent.replace(/\\s+/g, ' ').trim() }, split: { disabled: row('split').querySelector('input').disabled, checked: row('split').querySelector('input').checked, mark: row('split').querySelector('.setting-mark')?.textContent.replace(/\\s+/g, ' ').trim() } }; })()`);
          assert.ok(f, 'the module has a card in Set up');
          assert.ok(f.unit.disabled && /Driven.*Set by the Hours template: Hours/.test(f.unit.mark), JSON.stringify(f.unit));
          assert.ok(!f.split.disabled && f.split.checked === false && /Default.*From the Hours template/.test(f.split.mark), JSON.stringify(f.split));
          await shot(tab, `${size}-setup-modules`);
        });
        await test(at('no page error on the space or in Set up'), () => assert.deepEqual(problems, []));
      } catch (err) {
        failures.push(`${size}: the space: ${err.stack || err.message}`);
      } finally {
        await tab.close().catch(() => {});
      }

      const prof = new Tab(browser.cdp, S.ctx);
      await prof.open(size, 'dark', false);
      const pp = problemsOf(prof);
      try {
        // The theme choice is in Profile's Look section (a settings place, plan-settings-cleanup.md, step 5).
        await driveScreen(prof, { as: 'admin', url: '/profile#look', wait: '#profile-content-look:not([hidden])' }, S.base, S.cookies, S.ctx);
        await sleep(1500);
        await test(at('Profile: the theme choice saves and clears'), async () => {
          const themes = (await api('GET', '/api/me/themes')).json.themes;
          assert.ok(themes.length >= 1, 'the environment has a theme to choose');
          assert.ok(await prof.eval(`!document.getElementById('section-theme').hidden && document.getElementById('theme-pick').options.length === ${themes.length + 1}`), 'the Theme panel lists the usual and every theme');
          await shot(prof, `${size}-profile-theme`);
          await prof.eval(`(() => { const p = document.getElementById('theme-pick'); p.value = ${JSON.stringify(themes[0].id)}; p.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`); await sleep(1200);
          assert.equal((await api('GET', '/api/me/themes')).json.theme, themes[0].id);
          await prof.eval(`(() => { const p = document.getElementById('theme-pick'); p.value = ''; p.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`); await sleep(1200);
          assert.equal((await api('GET', '/api/me/themes')).json.theme, null);
          if (size < 640) assert.ok(await prof.eval(`document.getElementById('theme-pick').getBoundingClientRect().height >= 44`), 'the picker is 44 px tall on a phone');
        });
        await test(at('no page error on Profile'), () => assert.deepEqual(pp, []));
      } catch (err) {
        failures.push(`${size}: profile: ${err.stack || err.message}`);
      } finally {
        await prof.close().catch(() => {});
      }
    }

    // 44 px targets on the phone, on the pages this adds.
    {
      const tab = new Tab(browser.cdp, S.ctx);
      await tab.open(390, 'dark', false);
      const settle = tab.settle.bind(tab); tab.settle = () => Promise.race([settle(), sleep(3000)]);
      try {
        await driveScreen(tab, { as: 'admin', url: '/admin', wait: '#set-environment-name' }, S.base, S.cookies, S.ctx);
        await sleep(1200);
        await test('390: every button, switch and field on the new pages is at least 44 px tall', async () => {
          const small = [];
          for (const part of ['workspace', 'phases', 'reactions', 'modules', 'labels']) {
            await tab.eval(`location.hash = 'template/mine/${part}'`); await sleep(1300);
            if (part === 'modules') await tab.eval(`document.querySelector('#tpl-modules-box [data-tm="marks"]').open = true`);
            const found = await tab.eval(`[...document.querySelectorAll('#tpl-part-${part} button, #tpl-part-${part} select, #tpl-part-${part} input:not([type=hidden]), #tpl-part-${part} summary')].filter((e) => e.getClientRects().length && !e.closest('[hidden]') && (e.tagName === 'SUMMARY' || !e.closest('details.icon-pick:not([open])'))).map((e) => { const el = e.type === 'checkbox' || e.type === 'radio' ? (e.closest('label') || e) : e; const r = el.getBoundingClientRect(); return { part: '${part}', what: (e.getAttribute('aria-label') || e.textContent || e.name || e.dataset.tpl || e.tagName).trim().slice(0, 30), h: Math.round(r.height) }; }).filter((x) => x.h < 44)`);
            small.push(...found);
          }
          assert.deepEqual(small, [], `smaller than 44 px: ${JSON.stringify(small)}`);
        });
      } catch (err) {
        failures.push(`390 targets: ${err.stack || err.message}`);
      } finally {
        await tab.close().catch(() => {});
      }
    }
  } catch (err) {
    failures.push(`the browser part: ${err.stack || err.message}`);
  } finally {
    if (browser) { browser.cdp.ws.close(); await stopBrowser(browser.child, browser.dir).catch(() => {}); }
    if (server) await stopServer(server).catch(() => {});
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

if (failures.length) {
  for (const f of failures) console.error(`check-template-pages-b: FAIL ${f}`);
  console.error(`check-template-pages-b: ${failures.length} failed, ${n} passed`);
  process.exit(1);
}
say(`${n} checks passed`);
