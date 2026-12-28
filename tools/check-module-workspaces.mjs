#!/usr/bin/env node
/*
 * check-module-workspaces.mjs -- a module declares its own workspace (documentation/plans/plan-shared-workspaces.md, step 1;
 * decision 2). It replaces the check that held the page's list of layout ids to the server's: there is no such list now.
 *   1. The declaration. `surfaces.workspace` in cleanManifest (server/modules.js): its shape, and each refusal with its one plain
 *      sentence (a missing "space" scope, no canvas or destination, a key it does not take, a bad name, icon or shape, an id that
 *      looks like a saved or added workspace's).
 *   2. The bundled modules. The twelve (Calendar, Maps, Whiteboard, Documents, Projects, To-do, Budget, Goals, Polls, Research, Travel, Vault) declare one,
 *      each cleans, and its workspace id is its module's own id (Maps' is `maps`: the old `map` is gone, not an alias). The
 *      Conference declares its in code, on its built-in entry.
 *   3. The replacing check: no host list names a module workspace. The server's host list (server/layouts.js), the page's
 *      (public/layout-ids.js) and the files that read them hold no workspace; the one list that still names modules by id is
 *      server/fixed-workspaces.js (the switches of decision 35, kept as it is), and it names only declared workspaces.
 *   4. declaredWorkspaces (server/module-workspaces.js): by id, one per id, built-in ones included, nothing the host reserves.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
process.env.PRODUCT_NAME = 'Testname';
const { cleanManifest } = require('../server/modules.js');
const { declaredWorkspaces, cleanWorkspaceId } = require('../server/module-workspaces.js');
const { BUILTIN_MODULES } = require('../server/builtin-modules.js');
const { bundledManifests } = require('../server/templates.js');
const layoutsLib = require('../server/layouts.js');
const { FIXED_WORKSPACE_SETTINGS } = require('../server/fixed-workspaces.js');

let n = 0;
const ok = (cond, label) => { assert.ok(cond, label); n += 1; };
const same = (got, want, label) => { assert.deepEqual(got, want, label); n += 1; };

// --- 1. the declaration -------------------------------------------------------------------------------------------------
const files = new Set(['page.html', 'canvas.html']);
const base = (surfaces = {}, over = {}) => ({ id: 'thing', name: 'Thing', version: '1.0.0', scope: ['environment', 'space'], surfaces: { page: { entry: 'page.html' }, canvas: { entry: 'canvas.html' }, ...surfaces }, ...over });
const refused = (raw, sentence, label) => {
  assert.throws(() => cleanManifest(raw, files), (e) => e.message === sentence, label);
  n += 1;
};
{
  same(cleanManifest(base({ workspace: {} }), files).surfaces.workspace, {}, 'an empty declaration: the module alone, in its own name and icon');
  same(cleanManifest(base({ workspace: { name: ' Our  board ', icon: 'chalkboard' } }), files).surfaces.workspace, { name: 'Our  board', icon: 'chalkboard' }, 'a name (trimmed) and an icon');
  same(cleanManifest(base({ workspace: { shape: 'two-equal', areas: ['thing', 'notes'] } }), files).surfaces.workspace, { shape: { shape: 'two-equal', areas: ['thing', 'notes'] } }, 'a shape and its areas, checked as a shape is');
  ok(!('workspace' in cleanManifest(base(), files).surfaces), 'a module with none has none');
  refused(base({ workspace: [] }), 'module.json: surfaces.workspace must be an object', 'a list');
  refused(base({ workspace: 'yes' }), 'module.json: surfaces.workspace must be an object', 'text');
  refused(base({ workspace: null }), 'module.json: surfaces.workspace must be an object', 'null');
  refused(base({ workspace: {} }, { scope: ['environment'], surfaces: { page: { entry: 'page.html' }, workspace: {} } }), 'module.json: surfaces.workspace needs the "space" scope', 'no space scope');
  refused({ ...base({ workspace: {} }), surfaces: { workspace: {} } }, 'module.json: surfaces.workspace needs a surfaces.canvas or a surfaces.destination', 'nowhere to be shown');
  refused(base({ workspace: { id: 'map' } }), 'module.json: surfaces.workspace does not take "id"', 'its id is the module\'s: not a key');
  refused(base({ workspace: { order: 1 } }), 'module.json: surfaces.workspace does not take "order"', 'an unknown key');
  refused(base({ workspace: { name: '' } }), 'module.json: surfaces.workspace: the name is words, 1 to 40 characters', 'an empty name');
  refused(base({ workspace: { name: 'x'.repeat(41) } }), 'module.json: surfaces.workspace: the name is words, 1 to 40 characters', 'a name over 40 characters');
  refused(base({ workspace: { name: 7 } }), 'module.json: surfaces.workspace: the name is words, 1 to 40 characters', 'a name that is not text');
  refused(base({ workspace: { icon: 'No Icon' } }), 'module.json: surfaces.workspace: the icon is a Font Awesome name, such as "calendar-days"', 'a bad icon');
  refused(base({ workspace: { shape: 'nine', areas: [null] } }), 'module.json: surfaces.workspace: Pick a shape from the list.', 'a shape the server does not know');
  refused(base({ workspace: { shape: 'two-equal', areas: ['thing'] } }), 'module.json: surfaces.workspace: This shape has 2 areas.', 'the wrong number of areas');
  refused(base({ workspace: { areas: ['thing'] } }), 'module.json: surfaces.workspace: Pick a shape from the list.', 'areas without a shape');
  refused(base({ workspace: {} }, { id: 'labcdef' }), 'module.json: surfaces.workspace: "labcdef" looks like the id of a saved or added workspace', 'an id shaped like a saved workspace\'s');
  same([cleanWorkspaceId('maps'), cleanWorkspaceId('workspace'), cleanWorkspaceId('x'), cleanWorkspaceId(7)].map((v) => v === null), [true, false, false, false], 'the id rule');
}

// --- 2. the bundled modules ---------------------------------------------------------------------------------------------
const TWELVE = ['calendar', 'maps', 'whiteboard', 'documents', 'schedule', 'todo', 'budget', 'goals', 'polls', 'research', 'travel', 'vault'];
const bundled = bundledManifests();
{
  for (const id of TWELVE) {
    const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'modules', id, 'module.json'), 'utf8'));
    ok(raw.surfaces && 'workspace' in raw.surfaces, `${id}: module.json declares surfaces.workspace`);
    ok(bundled.get(id)?.surfaces?.workspace, `${id}: the declaration cleans`);
    ok(!('id' in bundled.get(id).surfaces.workspace), `${id}: its workspace id is the module's own`);
  }
  const declared = declaredWorkspaces({ builtins: BUILTIN_MODULES, enabled: [...bundled.values()].map((manifest) => ({ manifest })) });
  same(declared.map((d) => d.id), ['budget', 'calendar', 'conference', 'documents', 'goals', 'invoices', 'maps', 'polls', 'research', 'schedule', 'studyguide', 'timesheets', 'todo', 'travel', 'vault', 'whiteboard'], 'the declared workspaces, by id: the twelve, the Conference, Invoices, Timesheets and Study Guide, and no other module');
  ok(!declared.some((d) => d.id === 'map'), 'the old id of Maps is not one');
  ok(declared.find((d) => d.id === 'conference').builtin === BUILTIN_MODULES.find((b) => b.id === 'conference'), 'the Conference declares its workspace in code, on its built-in entry');
  same(declared.filter((d) => d.destination).map((d) => [d.id, d.destination]), [['calendar', 'calendar'], ['maps', 'map'], ['todo', 'todo']], 'a module with a main part of a host destination is listed by that destination');
  // No other bundled module declares one by accident.
  same([...bundled.values()].filter((m) => m.surfaces?.workspace).map((m) => m.id).sort(), [...TWELVE, 'invoices', 'studyguide', 'timesheets'].sort(), 'only the twelve, Invoices, Study Guide and Timesheets declare one');
}

// --- 3. the replacing check: no host list names a module workspace -----------------------------------------------------------
{
  const moduleWorkspaces = [...TWELVE, 'conference', 'map'];
  same(['SYSTEM_IDS', 'SYSTEM_ICONS', 'SYSTEM_WORDS'].filter((k) => k in layoutsLib), [], 'server/layouts.js lists no workspace at all (plan-shared-workspaces.md, decision 13): the old Workspace is a shared workspace now');
  const code = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line) && !/BUILTIN_MODULE_IDS =/.test(line)).map((line) => line.replace(/\s\/\/.*$/, '')).join('\n');
  // The files that hold or read a list of layout ids: none of them quotes a module workspace's id as a list entry or a key 
  for (const file of ['server/layouts.js', 'server/store.js', 'server/module-workspaces.js', 'public/layout-ids.js', 'public/primary-nav.js', 'public/tab-list.js']) {
    const src = code(file);
    for (const id of moduleWorkspaces) {
      const named = new RegExp(`(\\[|,)\\s*['"\`]${id}['"\`]\\s*(,|\\])|['"\`]${id}['"\`]\\s*:|id:\\s*['"\`]${id}['"\`]`).test(src);
      ok(!named, `${file} keeps no list entry for ${id}`);
    }
  }
  ok(!/workspace\.tabs\.push\(\{ id: '/.test(fs.readFileSync(path.join(ROOT, 'server/templates.js'), 'utf8')), 'server/templates.js adds a built-in workspace to a tab list from its declaration, naming none');
  // The lists that were there are gone, wherever they were read.
  const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'design-system' || e.name === 'sdk' ? [] : walk(`${dir}/${e.name}`)) : e.name.endsWith('.js') ? [`${dir}/${e.name}`] : []));
  for (const file of [...walk('server'), ...walk('public')]) {
    ok(!/\b(MODULE_LAYOUT_IDS|SYSTEM_TABS|SYSTEM_TAB_DEFAULTS|SYSTEM_DEFAULTS)\b/.test(code(file)), `${file} reads none of the old host lists`);
  }
  const ids = fs.readFileSync(path.join(ROOT, 'public/layout-ids.js'), 'utf8');
  same([...ids.matchAll(/\{ id: '([^']+)'/g)].map((m) => m[1]), [], 'public/layout-ids.js lists no workspace (plan-shared-workspaces.md, step 3)');
  // The one host list that still names modules (decision 35's switches) names declared workspaces only.
  const declaredIds = new Set(['conference', ...TWELVE, 'invoices', 'studyguide', 'timesheets']);
  ok(Object.keys(FIXED_WORKSPACE_SETTINGS).every((id) => declaredIds.has(id)), 'server/fixed-workspaces.js keys are declared workspaces (the old `map` is not one)');
  // The shipped templates write their tab lists with declared ids only.
  for (const file of fs.readdirSync(path.join(ROOT, 'templates')).filter((f) => f.endsWith('.json'))) {
    const t = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', file), 'utf8'));
    ok((t.workspace?.tabs || []).every((r) => (typeof r.shared === 'string' ? (t.workspace.shared || []).some((w) => w.name === r.shared) : declaredIds.has(r.id))), `templates/${file} names declared workspaces, or its own shared ones, only`);
  }
}

// --- 4. declaredWorkspaces ---------------------------------------------------------------------------------------------
{
  const mod = (id, workspace, extra = {}) => ({ manifest: { id, name: id, surfaces: { canvas: { entry: 'c.html' }, ...(workspace ? { workspace } : {}), ...extra } }, entry: { id } });
  const got = declaredWorkspaces({ builtins: [{ id: 'conference', workspace: {} }, { id: 'chat' }], enabled: [mod('zeta', {}), mod('alpha', { name: 'A' }), mod('plain', null), mod('workspace', {}), mod('conference', {})] });
  same(got.map((d) => d.id), ['alpha', 'conference', 'zeta'], 'by id; a module with none is left out; the Workspace\'s id is the host\'s; the first declaration of an id wins (the built-in one)');
  ok(got.find((d) => d.id === 'conference').builtin, 'and it is the built-in one');
  same(declaredWorkspaces({}), [], 'nothing declared, nothing listed');
}

console.log(`check-module-workspaces: OK (${n} checks)`);
