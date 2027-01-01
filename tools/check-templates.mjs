#!/usr/bin/env node
/*
 * check-templates.mjs -- templates (documentation/plans/plan-templates-redesign.md, step 1, "The template format and
 * catalog"; plan-environment-templates.md for picking, switching and the host's edits): the shape as stored and every
 * refusal with its sentence, hostile input included (unknown keys, prototype keys, sizes, a module entry reaching for
 * permissions, settings a module does not mark, labels it does not declare, starter content it does not take); the fixed
 * there being no Default template and no "*" (a template lists its modules); locked words and verbs; the bundled templates valid against the real manifests and
 * recorded in tools/template-versions.json; applying one twice gives the same environment; and, over HTTP, the owner's
 * own templates (copy, edit, delete refused while in use, import, export), the host's console routes, a new environment needing
 * a template (TEMPLATE on a fresh single install, "Pick a template." on a hosted create), on a single install and a hosted one.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { waitForOutput } from './lib/wait.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
// A made-up product name for the server code this check loads and the servers it starts, so a sentence that hard-codes the default
// fails here (plan-kind-names.md, The guard).
const PRODUCT = 'Testname';
process.env.PRODUCT_NAME = PRODUCT;
const templates = require('../server/templates.js');
const layoutShapes = require('../server/layout-shapes.js');
const { workspaceFingerprint } = require('../server/fingerprint.js');
// The ids a template's tab list may name, in the order the shipped templates write them: the Workspace and each workspace the modules declare
// (server/module-workspaces.js; the declared ones, by id, are what the refusal's sentence lists).
// Travel's workspace as Thomas designed it (plan-template-modules.md, step 5): the Working view first, then every module's tab, all shown.
const TRAVEL_WORKSPACE = { shared: [{ name: 'Working view', icon: 'diagram-project', shape: 'wide-split', areas: ['travel', 'budget', 'todo'] }], tabs: [{ shared: 'Working view', show: true }, ...['travel', 'research', 'budget', 'calendar', 'todo', 'maps', 'vault', 'documents', 'whiteboard', 'polls', 'conference'].map((id) => ({ id, show: true }))] };
// Gaming's, in the same step: Conference first, then the Working view (Whiteboard wide on the left, Documents above Polls), then each module's tab.
const GAMES_WORKSPACE = { shared: [{ name: 'Working view', icon: 'diagram-project', shape: 'wide-split', areas: ['whiteboard', 'documents', 'polls'] }], tabs: [{ id: 'conference', show: true }, { shared: 'Working view', show: true }, ...['calendar', 'maps', 'whiteboard', 'documents', 'research', 'todo', 'goals', 'vault', 'budget', 'polls'].map((id) => ({ id, show: true }))] };
const layoutIds = ['calendar', 'maps', 'conference', 'whiteboard', 'documents', 'schedule', 'todo'];
const declaredTabIds = [...require('../server/module-workspaces.js').declaredWorkspaces({ builtins: require('../server/builtin-modules.js').BUILTIN_MODULES, enabled: [...require('../server/templates.js').bundledManifests().values()].map((manifest) => ({ manifest })) }).map((d) => d.id)];
const templateFile = require('../server/template-file.js');
const { buildEnvironment } = require('../server/environment.js');
const { bundledModules, buildModule, bundledBuild, bundledBuildCount, zipFiles } = require('../server/module-build.js');
const { ModuleManager, readZip } = require('../server/modules.js');
const { checkModule } = require('../server/module-check.js');
const { DEFAULT_REACTION_LIST, DEFAULT_ICON_LIST } = require('../server/default-lists.js');

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`check-templates: ${name}: ${err.stack || err.message}`); }
};
const manifests = new Map(bundledModules(path.join(ROOT, 'modules')).map((m) => [m.id, m]));
const travelRaw = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', 'travel.json'), 'utf8'));
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-templates-'));
const built = [];
let server = null;
const quiet = () => {};
const freshEnvironment = (name) => {
  const env = buildEnvironment(path.join(base, name), { log: quiet });
  built.push(env);
  return env;
};

function startServer(dataDir, env = {}) {
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, PRODUCT_NAME: PRODUCT, LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  const portPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${out}`)); }, 20000);
    const onData = () => { const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
  return portPromise.then((port) => ({ port, output: () => out, stop: () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); }) }));
}
// `raw`: the body's text as it is (`type` its content type, JSON by default), for what JSON.stringify can't write.
function call(server, host, method, urlPath, { body, cookie, raw, type } = {}) {
  const payload = raw !== undefined ? Buffer.from(raw) : body === undefined ? null : Buffer.from(JSON.stringify(body));
  const headers = { host: host ? `${host}.localhost:${server.port}` : `127.0.0.1:${server.port}`, accept: 'application/json' };
  if (payload) { headers['content-type'] = type || 'application/json'; headers['content-length'] = payload.length; }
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

try {
  const problems = (raw, opts = {}) => templates.problemsOf(raw, { manifests, ...opts });
  const minimal = (extra = {}) => ({ id: 'mini', name: 'Mini', description: 'A small one.', modules: { chat: {} }, ...extra });

  await test('every bundled template is valid against the real manifests, the server loads them all by id, and there is no Default', () => {
    const loaded = templates.loadTemplates();
    const files = fs.readdirSync(path.join(ROOT, 'templates')).filter((f) => f.endsWith('.json'));
    assert.equal(loaded.size, files.length);
    for (const f of files) assert.deepEqual(problems(JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', f), 'utf8')), { file: f }), [], f);
    assert.deepEqual(templates.list().map((t) => t.id), [...loaded.keys()]);
    assert.deepEqual([...loaded.keys()], [...loaded.keys()].sort(), 'by id');
    assert.equal(loaded.has('default'), false, 'there is no Default template');
    assert.equal(fs.existsSync(path.join(ROOT, 'templates', 'default.json')), false);
  });

  await test('a bundled template whose applied-once part changed has a new version', () => {
    const file = path.join(ROOT, 'tools', 'template-versions.json');
    const now = Object.fromEntries([...templates.all().values()].map((t) => [t.id, { version: t.version, fingerprint: templates.appliedOnceFingerprint(t) }]));
    if (process.argv.includes('--update') || !fs.existsSync(file)) fs.writeFileSync(file, `${JSON.stringify(now, null, 2)}\n`);
    const recorded = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const [id, cur] of Object.entries(now)) {
      const was = recorded[id];
      if (!was) throw new Error(`templates/${id}.json is not in tools/template-versions.json; run node tools/check-templates.mjs --update`);
      if (was.fingerprint !== cur.fingerprint && cur.version <= was.version) throw new Error(`templates/${id}.json changed what it applies or creates once (its modules, settings, space defaults, workspace, reactions, icon set or starter content) but kept version ${cur.version}; raise "version", then run node tools/check-templates.mjs --update`);
      if (was.fingerprint !== cur.fingerprint || was.version !== cur.version) throw new Error(`templates/${id}.json has a new version; record it with node tools/check-templates.mjs --update`);
    }
  });

  await test('the shipped layouts (plan-layout-picker.md, decisions 14, 21 and 22): each is the stored shape, passes cleanShape with its own modules, and no template keeps opensWith', () => {
    const want = {
      mentoring: { shape: 'wide-split', areas: ['documents', 'todo', 'goals'] },
      project: { shape: 'wide-split', areas: ['schedule', 'todo', 'budget'] },
      travel: { shape: 'wide-split', areas: ['travel', 'budget', 'todo'] },
    };
    // Each ships one shared workspace (plan-shared-workspaces.md, decision 13) with a name of Thomas's own and an icon (step 5; the group after this one holds the rule).
    want.games = { shape: 'wide-split', areas: ['whiteboard', 'documents', 'polls'] };
    // Education's (step 5): the shared workspace, the Whiteboard wide on the left, the Vault top right, the Documents below it.
    want.learning = { shape: 'wide-split', areas: ['whiteboard', 'vault', 'documents'] };
    // School's: the Study hall, the Whiteboard wide on the left, the Homework top right, the Documents below it.
    want.school = { shape: 'wide-split', areas: ['whiteboard', 'todo', 'documents'] };
    // Social's: the Hangout, the Whiteboard wide on the left, the Polls top right, the Documents below it.
    want.social = { shape: 'wide-split', areas: ['whiteboard', 'polls', 'documents'] };
    for (const t of templates.all().values()) {
      assert.equal(t.workspace.shared.length, 1, `${t.id}: one shared workspace`);
      const [shared] = t.workspace.shared;
      assert.deepEqual(t.workspace.tabs.filter((r) => r.shared === shared.name), [{ shared: shared.name, show: true }], `${t.id}: one tab row names the shared workspace, and it is shown`);
      assert.deepEqual({ shape: shared.shape, areas: shared.areas }, want[t.id], `${t.id}: its shape`);
      assert.equal('layout' in t.workspace || 'opensWith' in t.workspace, false, `${t.id}: no layout or opensWith`);
      const named = Object.keys(t.modules);
      assert.deepEqual(layoutShapes.cleanShape(want[t.id], { modules: named, on: named }), { shape: want[t.id] }, t.id);
    }
    assert.equal(Object.hasOwn(templates.get('learning').modules, 'whiteboard'), true, 'Education lists the Whiteboard (decision 21)');
    assert.equal(templates.get('games').workspace.tabs[0].id, 'conference', 'Gaming opens on the Conference: its first row');
    // Nothing sits before the shared workspace's row but the Conference, and only where the template opens on the Conference.
    for (const t of templates.all().values()) assert.deepEqual(t.workspace.tabs.map((r) => r.shared ?? r.id).indexOf(t.workspace.shared[0].name), t.workspace.tabs[0].id === 'conference' ? 1 : 0, `${t.id}: the shared workspace row's place`);
    for (const t of templates.all().values()) assert.equal(Object.keys(t.workspace).some((k) => k === 'show' || k === 'opensFirst'), false, `${t.id}: no show or opensFirst`);
  });

  await test('no shipped template names a shared workspace "Workspace", and every one has a Font Awesome solid icon (plan-template-modules.md, step 5: all five have names and icons of their own)', () => {
    const { FA_FREE_SOLID } = require('../server/fa-solid.js'); // the directory the template check draws its icons from
    let seen = 0;
    for (const t of templates.all().values()) {
      for (const entry of t.workspace.shared) {
        seen += 1;
        assert.notEqual(String(entry.name).trim().toLowerCase(), 'workspace', `${t.id}: the shared workspace "${entry.name}" has a name of its own`);
        assert.equal(typeof entry.icon === 'string' && /^[a-z0-9-]{1,40}$/.test(entry.icon) && fs.existsSync(path.join(FA_FREE_SOLID, `${entry.icon}.svg`)), true, `${t.id}: "${entry.name}" has an icon (${entry.icon}) that is a Font Awesome Free solid icon`);
      }
    }
    assert.equal(seen >= templates.all().size, true, 'every template was read, and each has at least one shared workspace');
  });

  await test('seeded result: a new space on each shipped template gets the tabs and first layout its template names (a field that does nothing fails)', () => {
    const env = freshEnvironment('seeded');
    env.store.templateById = (id) => templates.get(id) || null;
    for (const t of templates.all().values()) {
      const space = env.store.addSpace({ name: `On ${t.id}`, template: t.id });
      // The Projects tab (`schedule`, Thomas 2026-11-23): Projects shows it second. A tab row may name only a module the template lists
      // (plan-template-modules.md), so Gaming, Education, Mentoring and Travel, which do not list the Planner, have no row for it (and
      // Gaming none for the Whiteboard, Mentoring none for Maps and the Whiteboard): this store has no module that declares one, so
      // they are not in the order either. To-do (`todo`, plan-todo-list.md, decision 7): every shipped list names it hidden.
      // The order is stored whole (no host list says what the default order is, so a template's own is kept as it is written). The Workspace
      // is the space's shared workspace now (its id is made when the space is: wid), listed where the template puts it.
      const [shared] = env.store.layouts.sharedOf(space.id);
      const wid = shared.id;
      assert.equal(env.store.layouts.sharedOf(space.id).length, 1, `${t.id}: one shared workspace`);
      assert.deepEqual([shared.name, shared.by], [t.workspace.shared[0].name, null], `${t.id}: its name, and nobody made it (no creator)`);
      const standard = ['calendar', 'maps', 'conference', 'whiteboard', 'documents', 'schedule', 'todo'];
      const before = {
        // Gaming (step 5): every tab shown, Conference first, then the Working view.
        games: { order: ['conference', wid, 'calendar', 'maps', 'whiteboard', 'documents', 'research', 'todo', 'goals', 'vault', 'budget', 'polls'] },
        // Education (step 5): every tab shown, the shared workspace first.
        learning: { order: [wid, 'conference', 'whiteboard', 'vault', 'documents', 'goals', 'todo', 'studyguide', 'research', 'calendar', 'maps', 'budget', 'polls'] },
        // Mentoring (step 5): every tab shown, the Conference first (it opens first), then the shared workspace; Maps is off, so it has no row.
        mentoring: { order: ['conference', wid, 'whiteboard', 'documents', 'vault', 'research', 'todo', 'goals', 'calendar', 'polls', 'budget'] },
        // School: the Study hall first, then the Conference and the tabs it lists; the Chat, the Assistant and the Weather have no tab.
        school: { order: [wid, 'conference', 'todo', 'documents', 'calendar', 'whiteboard', 'polls', 'vault'] },
        // Social: the Conference first (it opens first), then the Hangout, then the tabs Thomas listed; Weather has no tab.
        social: { order: ['conference', wid, 'whiteboard', 'documents', 'polls', 'calendar'] },
        // Projects (step 5): the Working view first, every tab shown but Maps (listed last, hidden).
        project: { order: [wid, 'conference', 'schedule', 'budget', 'whiteboard', 'documents', 'vault', 'research', 'todo', 'calendar', 'goals', 'polls', 'maps'], hide: ['maps'] },
        // Travel (plan-template-modules.md, step 5): every tab shown, so nothing is hidden, in the order Thomas designed.
        travel: { order: [wid, 'travel', 'research', 'budget', 'calendar', 'todo', 'maps', 'vault', 'documents', 'whiteboard', 'polls', 'conference'] },
      };
      assert.deepEqual(space.tabs, before[t.id], `${t.id}: its tabs`);
      // What opens first is the first tab shown (plan-settings-cleanup.md, decision 12): the template's first row, shown; no default is stored.
      assert.ok(!('defaultLayout' in space), `${t.id}: no defaultLayout is stored`);
      assert.equal(t.workspace.tabs[0].show, true, `${t.id}: its first row is shown`);
      assert.equal(space.tabs.order.find((id) => !(space.tabs.hide || []).includes(id)), t.workspace.tabs[0].shared !== undefined ? wid : t.workspace.tabs[0].id, `${t.id}: what opens first is its first tab`);
      // The key of what it was set from (plan-template-tab-list.md, decision 6): the template's whole workspace, shared workspaces and tab list.
      assert.equal(space.tabsFrom, workspaceFingerprint(t.workspace), `${t.id}: tabsFrom is the fingerprint of the template's workspace`);
      assert.match(space.tabsFrom, /^[0-9a-f]{16}$/, `${t.id}: 16 hex characters`);
      // Every row names the shared workspace, a module the template lists, or the Conference (the tab-row rule).
      for (const r of t.workspace.tabs) assert.equal(r.shared !== undefined || r.id === 'conference' || Object.hasOwn(t.modules, r.id), true, `${t.id}: the row ${r.shared ?? r.id} names a module it lists`);
    }
    const gaming = env.store.spaces.find((x) => x.template === 'games');
    assert.deepEqual([gaming.tabs.order[0], gaming.tabs.hide], ['conference', undefined], 'Gaming opens on the Conference, its first tab, which is shown, and hides nothing');
    // What each shipped template opens first, as before the first tab decided it (Thomas, 2026-12-11).
    const firstTab = (tid) => { const sp = env.store.spaces.find((x) => x.template === tid); return sp.tabs.order.find((id) => !(sp.tabs.hide || []).includes(id)); };
    for (const tid of ['games', 'mentoring', 'social']) assert.equal(firstTab(tid), 'conference', `${tid}: the Conference opens first`);
    for (const tid of ['learning', 'project', 'travel', 'school']) assert.match(firstTab(tid), /^l[a-z0-9]{6}$/, `${tid}: its shared workspace opens first`);
  });

  await test('a tab list is a part of its own: a change of it alone moves the `tabs` fingerprint and no other, and the space key follows the whole workspace', () => {
    assert.ok(templates.PARTS.includes('tabs'), 'tabs is one of the parts');
    const t = templates.get('project');
    const prints = templates.partFingerprints(t);
    const reordered = { ...t, workspace: { ...t.workspace, tabs: [...t.workspace.tabs].reverse() } };
    const after = templates.partFingerprints(reordered);
    assert.notEqual(after.tabs, prints.tabs, 'the tab list changed');
    assert.deepEqual({ ...after, tabs: null }, { ...prints, tabs: null }, 'nothing else moved: the shared workspaces are the same');
    assert.equal(templates.appliedPartsChanged({ applied: prints }, reordered), true, 'a record from before sees a part changed');
    assert.equal(templates.appliedPartsChanged({ applied: prints }, t), false, 'and none changed in the template itself');
    assert.notEqual(workspaceFingerprint(reordered.workspace), workspaceFingerprint(t.workspace), 'the space key follows the tab list too');
    const hollowed = { ...t, workspace: { ...t.workspace, shared: [...t.workspace.shared, { name: 'Empty', shape: 'one', areas: [null] }] } };
    assert.equal(templates.partFingerprints(hollowed).workspace, prints.workspace, 'a hollow workspace is never offered, so it moves no part');
    assert.notEqual(workspaceFingerprint(hollowed.workspace), workspaceFingerprint(t.workspace), 'but the space key is of the whole workspace');
    assert.equal(workspaceFingerprint(undefined), workspaceFingerprint({}), 'a template with no workspace gives the empty one');
  });

  await test('there is no Default template: the server needs none, and no template has "*" or reads a fallback (plan-template-modules.md, decision 1)', () => {
    assert.equal(templates.DEFAULT_ID, undefined);
    assert.equal(templates.defaultTemplate, undefined);
    assert.equal(templates.get('default'), null);
    assert.equal(fs.existsSync(path.join(ROOT, 'templates', 'default.json')), false, 'the file is gone');
    // A folder of templates with no Default loads: the server starts without templates/default.json.
    const dir = fs.mkdtempSync(path.join(base, 'no-default-'));
    fs.copyFileSync(path.join(ROOT, 'templates', 'travel.json'), path.join(dir, 'travel.json'));
    assert.deepEqual([...templates.loadTemplates({ dir }).keys()], ['travel']);
    // Every shipped template lists its modules by id, never "*".
    for (const t of templates.all().values()) assert.equal(typeof t.modules === 'object' && t.modules !== null, true, `${t.id}: a list of modules`);
  });

  await test('the travel and games templates in the new shape: the same behaviour, their modules one entry each', () => {
    const t = templates.get('travel');
    assert.deepEqual(t.words, { space: { one: 'trip', many: 'trips' }, moderator: { one: 'trip leader', many: 'trip leaders' }, member: { one: 'planner', many: 'planners' }, visitor: { one: 'viewer', many: 'viewers' } });
    assert.deepEqual(t.account, { one: 'member', many: 'members' }, 'an account is no planner');
    assert.deepEqual(Object.keys(t.modules), ['travel', 'maps', 'research', 'vault', 'assistant', 'calendar', 'budget', 'polls', 'todo', 'documents', 'weather', 'whiteboard', 'chat', 'conference']);
    assert.deepEqual([t.modules.travel, t.modules.vault, t.modules.maps], [{ name: 'Itinerary' }, {}, {}]);
    assert.deepEqual([t.icons.home, 'lobby' in t, t.spaceDefaults, t.workspace], ['suitcase-rolling', false, { profile: 'participants' }, TRAVEL_WORKSPACE]);
    assert.deepEqual(t.settings, { showCalendar: true, showMap: true, calendarFeeds: true, otherCalendars: true });
    assert.deepEqual(t.phases.map((p) => [p.id, p.icon]), [['planning', 'clipboard-list'], ['booking', 'ticket'], ['pre-trip', 'suitcase-rolling'], ['trip', 'plane'], ['post-trip', 'camera']]);
    assert.deepEqual(t.phases.map((p) => p.label), ['Planning', 'Booking', 'Pre-Trip', 'Trip', 'Post-Trip']);
    assert.equal(t.phases.find((p) => p.main).id, 'trip');
    assert.equal(t.phaseMeasure, 'dates');
    const g = templates.get('games');
    assert.deepEqual(g.words, { space: { one: 'game', many: 'games' }, member: { one: 'player', many: 'players' } }, 'Games loses group, game master and whisper (decisions 5 and 32)');
    // Gaming (plan-template-modules.md, step 5): the Goals planner, no Itinerary and no Projects, and no themed module names.
    assert.deepEqual(Object.keys(g.modules), ['maps', 'research', 'documents', 'budget', 'todo', 'calendar', 'polls', 'vault', 'assistant', 'chat', 'conference', 'goals', 'stream', 'weather', 'whiteboard']);
    assert.equal(Object.hasOwn(g.modules, 'travel') || Object.hasOwn(g.modules, 'schedule'), false, 'Games has the Goals planner, neither the Itinerary nor Projects');
    assert.deepEqual([g.modules.calendar, g.modules.todo.name, g.modules.research.name, g.modules.budget.name, g.modules.vault], [{}, undefined, undefined, undefined, {}], 'no themed names');
    assert.deepEqual([g.icons.home, 'lobby' in g, g.spaceDefaults, g.workspace, g.call], ['dice-d20', false, { profile: 'roleplaying' }, GAMES_WORKSPACE, { joinOnEntry: true, position: 'top', layout: 'grid' }]);
    assert.equal(g.description, 'Run a game together: the chat, the calendar for sessions, a game planner, quests, polls, and every player as a potential stream source.');
    assert.deepEqual(g.phases, [{ id: 'ideation', label: 'Ideation', icon: 'lightbulb', color: '#f28c28' }, { id: 'planning', label: 'Planning', icon: 'clipboard-list', color: '#2e9e3e' }, { id: 'creation', label: 'Creation', icon: 'hammer', color: '#d62828' }]);
    assert.equal(g.phaseMeasure, 'progress');
    assert.deepEqual(g.iconSet, [], 'Gaming adds no icons of its own: dice, compass and map are in the default list');
    assert.deepEqual([g.name, templates.get('learning').name, templates.get('project').name], ['Gaming', 'Education', 'Projects'], 'the names a person reads; the ids stay');
  });

  await test('step 15: the shipped templates (Project, Learning, Mentoring, Games) hold what the plan lists; the Vault keeps its own name, Vault, in each; each lists its own planner (decisions 42 and 43)', () => {
    for (const id of ['travel', 'games', 'project', 'learning', 'mentoring']) {
      const t = templates.get(id);
      assert.deepEqual(t.modules.vault, {}, id);
      assert.deepEqual(t.call, { joinOnEntry: ['games', 'learning', 'mentoring'].includes(id), position: 'top', layout: 'grid' }, id);
      if (id !== 'games') assert.equal(Object.keys(t.modules).slice(-2).join(), 'chat,conference', id);
      const planners = Object.keys(t.modules).filter((m) => ['travel', 'schedule', 'goals'].includes(m));
      assert.deepEqual(planners, { travel: ['travel'], games: ['goals'], project: ['schedule', 'goals'], learning: ['goals'], mentoring: ['goals'] }[id], `${id} lists its own planner, and only that one`);
    }
    const p = templates.get('project');
    assert.deepEqual([p.modules.schedule, { shape: p.workspace.shared[0].shape, areas: p.workspace.shared[0].areas }], [{ name: 'Project plan', settings: { datesRequired: true, dependencies: true } }, { shape: 'wide-split', areas: ['schedule', 'todo', 'budget'] }]);
    // What Gaming keeps of its settings: the Budget categories, the Research tags, the To-do's In calendar and the starter documents.
    const gm = templates.get('games').modules;
    assert.deepEqual([gm.budget.settings.categories.map((c) => c.label), gm.research.settings.tags.map((c) => c.label), gm.todo.settings], [['Snacks', 'Books and miniatures', 'Venue', 'Other'], ['Character', 'Place', 'Faction'], { inCalendar: true }]);
    for (const [id, name] of [['learning', 'Learning Plan'], ['mentoring', 'Development plan']]) {
      const l = templates.get(id);
      assert.deepEqual([l.modules.goals.name, l.modules.goals.settings, { shape: l.workspace.shared[0].shape, areas: l.workspace.shared[0].areas }], [name, { dates: 'optional', progressBy: 'steps' }, { learning: { shape: 'wide-split', areas: ['whiteboard', 'vault', 'documents'] }, mentoring: { shape: 'wide-split', areas: ['documents', 'todo', 'goals'] } }[id]], id);
    }
    assert.deepEqual(templates.get('mentoring').modules.goals.labels, { owner: { one: 'mentee', many: 'mentees' } });
    assert.deepEqual([p.words.space.one, p.icons.home, p.modules.budget.name, p.modules.goals.name, p.home, p.modules.todo.settings, p.phases.map((x) => [x.id, x.icon, x.color, Boolean(x.main)]), p.phaseMeasure], ['project', 'diagram-project', undefined, undefined, null, { inCalendar: true }, [['plan', 'compass-drafting', '#1e5fd0', false], ['design', 'pen-ruler', '#2e9e3e', false], ['build', 'hammer', '#008080', true], ['test', 'vial', '#7b3fb5', false], ['release', 'rocket', '#f28c28', false]], 'dates']);
    assert.deepEqual(['lobby' in p, p.call.joinOnEntry, Object.hasOwn(p.modules, 'itinerary'), ['goals', 'stream', 'weather', 'maps'].map((m) => Object.hasOwn(p.modules, m))], [false, false, false, [true, true, true, true]], 'Projects: no Lobby words, no joining on entry, the Itinerary off, Goals, Stream and Weather on');
    assert.deepEqual(p.starterSpaces, [{ name: 'Your first project', description: 'A place to try things.' }]);
    assert.deepEqual([templates.get('learning').modules.calendar.labels.event.one, templates.get('learning').modules.maps.labels.place.one, templates.get('learning').phaseMeasure], ['session', 'visit', 'goals']);
    const mn = templates.get('mentoring');
    assert.deepEqual([mn.modules.calendar.labels.event.one, mn.modules.todo.name, mn.modules.calendar.name, mn.words.member, mn.home, 'lobby' in mn], ['check-in', undefined, undefined, undefined, null, false], 'Mentoring: To-do and Calendar show as the modules themselves; the member word and the Home word stay the defaults');
    assert.deepEqual(['maps', 'schedule', 'stream', 'travel'].filter((m) => Object.hasOwn(mn.modules, m)), [], 'Mentoring has Maps, the Project, the Stream and the Itinerary off');
    assert.deepEqual(mn.phases.map((x) => [x.id, x.icon, x.color, Boolean(x.main)]), [['developing', 'seedling', '#1e5fd0', true], ['proficient', 'chart-line', '#2e9e3e', false], ['accomplished', 'award', '#008080', false], ['mastered', 'trophy', '#7b3fb5', false]], 'Mentoring: four coloured phases, Developing the main one');
    for (const id of ['project', 'learning', 'mentoring', 'games']) assert.equal(Object.keys(templates.get(id).modules.documents.starter).length >= 2, true, `${id} starts with a document`);
    assert.equal(Object.keys(templates.get('games').modules.documents.starter).length, 4, 'session notes and a handout, a record and its text each');
    assert.equal(Object.hasOwn(templates.get('games').modules, 'maps'), true);
  });

  // Social (Thomas, 2026-12-06): plain communication, so no phases. The first shipped template with none.
  await test('Social: its words, modules, Hangout workspace and call are as Thomas built them, and it has no phases, so a space of it reads none', () => {
    const t = templates.get('social');
    assert.deepEqual([t.name, t.description, t.version], ['Social', 'Just a place to hang out, chat, and maybe doodle.', 3]);
    // The words are read from the file, not spelled here: check-names fences the old word for a space in this folder's code.
    const { one, many } = t.words.space;
    assert.deepEqual([typeof one, many === `${one}s`, t.words.member], ['string', true, { one: 'member', many: 'members' }], 'a space word and its plural, the members as members');
    const homeWord = `${many[0].toUpperCase()}${many.slice(1)}`;
    assert.deepEqual([t.home, t.icons.home, t.spaceDefaults, t.call], [{ one: homeWord, many: homeWord }, 'users', { profile: 'participants' }, { joinOnEntry: true, position: 'top', layout: 'grid' }]);
    assert.equal('lobby' in t, false);
    assert.deepEqual(Object.keys(t.modules), ['chat', 'conference', 'whiteboard', 'documents', 'polls', 'calendar', 'weather']);
    assert.deepEqual(t.workspace.shared, [{ name: 'Hangout', icon: 'users', shape: 'wide-split', areas: ['whiteboard', 'polls', 'documents'] }]);
    assert.deepEqual(t.workspace.tabs.map((r) => [r.shared ?? r.id, r.show]), [['conference', true], ['Hangout', true], ['whiteboard', true], ['documents', true], ['polls', true], ['calendar', true]]);
    assert.deepEqual(t.phases, [], 'no phases');
    const env = freshEnvironment('social-live');
    templates.useLive(env.store, t);
    env.store.templateById = (id) => templates.get(id);
    const space = env.store.addSpace({ name: 'Friday', template: 'social' });
    assert.deepEqual(env.store.lookOf(space.id).phases, [], 'a space of it has no phase strip');
    assert.deepEqual(env.store.lookOf(null).phases, [], 'nor does Home');
  });

  // School: the first shipped template whose phases read side by side (plan-progress-tracks.md, step 5).
  await test('School: its words, modules, Study hall workspace and call, and phases read side by side (parallel), each with an icon and a colour, so a space of it reads three bars', () => {
    const t = templates.get('school');
    assert.deepEqual([t.name, t.version, t.phaseMeasure], ['School', 3, 'parallel']);
    assert.deepEqual([t.words.space, t.words.member], [{ one: 'class', many: 'classes' }, { one: 'student', many: 'students' }]);
    assert.deepEqual([t.home, t.icons.home, t.spaceDefaults, t.call], [{ one: 'Classes', many: 'Classes' }, 'school', { profile: 'participants' }, { joinOnEntry: true, position: 'top', layout: 'grid' }]);
    assert.deepEqual(Object.keys(t.modules), ['todo', 'documents', 'calendar', 'chat', 'conference', 'polls', 'whiteboard', 'vault', 'assistant']);
    assert.equal(Object.hasOwn(t.modules, 'goals'), false, 'no Goals: the bars fill from tasks');
    assert.equal(t.modules.todo.name, 'Homework');
    assert.deepEqual(t.modules.todo.settings, { inCalendar: true });
    assert.deepEqual(Object.keys(t.modules.documents.starter), ['doc:classnotes', 'text:classnotes:notesc']);
    assert.deepEqual(t.workspace.shared, [{ name: 'Study hall', icon: 'chalkboard', shape: 'wide-split', areas: ['whiteboard', 'todo', 'documents'] }]);
    assert.deepEqual(t.phases, [
      { id: 'math', label: 'Math', icon: 'calculator', color: '#1e5fd0' },
      { id: 'english', label: 'English', icon: 'book-open', color: '#f28c28' },
      { id: 'chemistry', label: 'Chemistry', icon: 'flask', color: '#2e9e3e' },
    ]);
    assert.equal(t.phases.some((p) => p.main), false, 'no main phase side by side');
    const env = freshEnvironment('school-live');
    templates.useLive(env.store, t);
    env.store.templateById = (id) => templates.get(id);
    const space = env.store.addSpace({ name: 'Class 7B', template: 'school' });
    assert.deepEqual(env.store.lookOf(space.id).phases.map((p) => p.id), ['math', 'english', 'chemistry'], 'a space of it reads the three phases');
  });

  await test('opensOn (what a project opens with): "dashboard", a shown workspace row, the Conference or a shared name; anything else is refused; games, mentoring and social open on the Conference, the rest on the Dashboard', () => {
    const games = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', 'games.json'), 'utf8'));
    const refusal = ['"opensOn" must be "dashboard" or a workspace in this template.'];
    const withOpens = (opensOn, hideCalendar = false) => ({ ...games, opensOn, workspace: hideCalendar ? { ...games.workspace, tabs: games.workspace.tabs.map((r) => (r.id === 'calendar' ? { ...r, show: false } : r)) } : games.workspace });
    for (const ok of ['dashboard', 'conference', 'calendar', { shared: 'Working view' }]) assert.deepEqual(problems(withOpens(ok)), [], JSON.stringify(ok));
    for (const bad of ['nope', 'Conference', '', 7, null, ['conference'], { shared: 'Nope' }, { shared: 'Working view', x: 1 }, { id: 'conference' }]) assert.deepEqual(problems(withOpens(bad)), refusal, JSON.stringify(bad));
    assert.deepEqual(problems(withOpens('calendar', true)), refusal, 'a hidden row is not one to open on');
    assert.deepEqual(problems(minimal({ opensOn: 'conference' })), refusal, 'a template with no tab list names nothing but the Dashboard');
    assert.deepEqual(problems(minimal({ opensOn: 'dashboard' })), []);
    // Kept as given, and the template's fingerprint (what a project's tabs are compared with) does not move.
    assert.deepEqual(templates.cleanTemplate(withOpens({ shared: 'Working view' })).opensOn, { shared: 'Working view' });
    assert.equal(templates.cleanTemplate(minimal()).opensOn, undefined, 'absent stays absent: it reads as the Dashboard');
    assert.equal(workspaceFingerprint(templates.cleanTemplate(withOpens('dashboard')).workspace), workspaceFingerprint(templates.cleanTemplate(games).workspace));
    const bundled = Object.fromEntries([...templates.all().values()].map((t) => [t.id, t.opensOn ?? null]));
    assert.deepEqual(bundled, { games: 'conference', learning: null, mentoring: 'conference', project: null, school: null, social: 'conference', travel: null });
  });

  await test('scene (the picture Get started draws): one of the eight, a scene of its own for each bundled template, and the page draws every one', async () => {
    for (const wrong of ['castles', '', 3, null, ['castle']]) assert.deepEqual(problems(minimal({ scene: wrong })), [`"scene" must be one of ${templates.SCENES.join(', ')}.`], JSON.stringify(wrong));
    assert.equal(templates.cleanTemplate(minimal({ scene: 'castle' })).scene, 'castle');
    assert.ok(!('scene' in templates.cleanTemplate(minimal())), 'absent stays absent');
    const named = [...templates.all().values()].map((t) => t.scene);
    assert.ok(named.every((s) => templates.SCENES.includes(s)) && new Set(named).size === named.length, named.join());
    const { SCENE_NAMES, sceneHtml } = await import('../public/get-started-scenes.js');
    assert.deepEqual(SCENE_NAMES, [...templates.SCENES]);
    // Every step has a piece in every scene.
    for (const s of SCENE_NAMES) for (const id of ['look', 'welcome', 'space', 'people', 'email', 'terms', 'profile', 'ai', 'app']) assert.ok(sceneHtml(s, { rows: [{ id, state: 'open' }] }).includes(`data-piece="${id}" data-on="no"`), `${s} has no piece for ${id}`);
    assert.equal(sceneHtml('nowhere'), sceneHtml('shopfront'));
  });

  await test('the fields: an unknown one, and every old one (verbs, theme, moduleNames, moduleIcons), is refused with its sentence', () => {
    const fields = 'id, name, description, version, words, home, account, icons, modules, call, workspace, phases, phaseMeasure, reactions, iconSet, spaceDefaults, starterSpaces, settings, phone, opensOn, scene, flags';
    for (const key of ['verbs', 'theme', 'moduleNames', 'moduleIcons', 'access', 'permissions']) {
      assert.deepEqual(problems(minimal({ [key]: {} })), [`"${key}" is not a template field; the fields are ${fields}.`], key);
    }
    assert.deepEqual(problems('x'), ['A template must be a JSON object.']);
    assert.deepEqual(problems(minimal({ id: 'Bad Id' })), ['"id" must be lowercase letters, digits and dashes, starting with a letter.']);
    assert.deepEqual(problems(minimal(), { file: 'other.json' }), ['"id" must match the file\'s name (other.json).']);
    assert.deepEqual(problems(minimal({ name: '<b>x</b>' })), ['"name" must be plain text of 1 to 40 characters.']);
    assert.deepEqual(problems(minimal({ description: 'x'.repeat(201) })), ['"description" must be plain text of 1 to 200 characters.']);
    assert.deepEqual(problems(minimal({ version: 0 })), ['"version" must be a whole number from 1 to 1000000.']);
    for (const version of [9e15, 1000001, 1.5]) assert.deepEqual(problems(minimal({ version })), ['"version" must be a whole number from 1 to 1000000.'], String(version));
    assert.deepEqual(problems(minimal({ version: 1000000 })), [], 'the highest version is accepted');
    assert.deepEqual(problems(minimal({ settings: { activeThemeId: null } })), [`settings: "activeThemeId" is not a setting a template can give; those are ${Object.keys(templates.SETTINGS).join(', ')}.`], 'the theme left templates (decision 13)');
    assert.deepEqual(problems(minimal({ settings: { themeMode: 'dark' } }))[0].slice(0, 30), 'settings: "themeMode" is not a');
    assert.deepEqual(problems(minimal({ settings: { clock: '13' } })), ['settings: "13" is not a value "clock" takes.']);
  });

  await test('hostile shapes: prototype keys anywhere, too deep, too big; refused before anything else', () => {
    for (const key of ['__proto__', 'constructor', 'prototype']) {
      const deep = minimal();
      deep.home = JSON.parse(`{ "one": "x", "${key}": { "polluted": true } }`);
      assert.deepEqual(problems(deep), [`A template can't hold a key called "${key}".`], `home.${key}`);
      const top = JSON.parse(`{ "id": "mini", "name": "Mini", "description": "A small one.", "modules": { "chat": {} }, "${key}": {} }`);
      assert.deepEqual(problems(top), [`A template can't hold a key called "${key}".`], key);
      const inModules = JSON.parse(`{ "id": "mini", "name": "Mini", "description": "A small one.", "modules": { "chat": {}, "${key}": {} } }`);
      assert.deepEqual(problems(inModules), [`A template can't hold a key called "${key}".`], `modules.${key}`);
    }
    assert.equal({}.polluted, undefined, 'nothing reached Object.prototype');
    let nested = {};
    const root = nested;
    for (let i = 0; i < 20; i += 1) { nested.a = {}; nested = nested.a; }
    assert.deepEqual(problems(minimal({ home: root })), ['A template can nest at most 16 levels deep.']);
    assert.deepEqual(problems(minimal({ description: 'x'.repeat(130 * 1024) })), ['A template can be at most 128 KB.']);
  });

  await test('locked words (decisions 5, 6 and 32): only space, member, moderator and visitor; home and the account word in their own fields; every locked one refused', () => {
    for (const key of ['environment', 'aside', 'canvas', 'module', 'object', 'owner', 'guest', 'host', 'admin']) {
      assert.deepEqual(problems(minimal({ words: { [key]: { one: 'x', many: 'xs' } } })), [`words: "${key}" reads the same everywhere, so a template can't change it.`], key);
    }
    assert.deepEqual(problems(minimal({ words: { home: { one: 'Trips', many: 'Trips' } } })), ['words: the Home word goes in "home", not in "words".']);
    assert.deepEqual(problems(minimal({ words: { lobby: { one: 'x', many: 'xs' } } })), ['words: there is no word called "lobby"; a template may change space, moderator, member and visitor.']);
    assert.deepEqual(problems(minimal({ words: { space: { one: 'trip' } } })), ['words: The word for space needs both its singular and its plural.']);
    assert.deepEqual(problems(minimal({ words: { space: { one: 'trip', many: 'trips' }, member: { one: 'player', many: 'players' } }, home: { one: 'Trips', many: 'Trips' } })), []);
    assert.deepEqual(problems(minimal({ words: { moderator: { one: 'guide', many: 'guides' }, visitor: { one: 'viewer', many: 'viewers' } }, account: { one: 'person', many: 'people' } })), []);
    assert.deepEqual(problems(minimal({ account: { one: 'person' } })), ['account: The word for account needs both its singular and its plural.']);
    assert.deepEqual(problems(minimal({ home: { one: 'Trips' } })), ['home: The word for the home page needs both its singular and its plural.']);
    // What a store reads: a locked word a template (or an owner) holds reads the default anyway.
    const env = freshEnvironment('locked');
    templates.useLive(env.store, { ...templates.cleanTemplate(minimal({ words: { space: { one: 'trip', many: 'trips' } }, home: { one: 'Journeys', many: 'Journeys' } })), words: { space: { one: 'trip', many: 'trips' }, owner: { one: 'boss', many: 'bosses' } } });
    const w = env.store.resolvedWords();
    assert.deepEqual([w.space.one, w.home.one, w.owner.one], ['trip', 'Journeys', 'owner']);
    // The environment's member word is the account word where a template has one; a space on the template reads the level's.
    templates.useLive(env.store, templates.get('travel'));
    env.store.templateById = (id) => templates.get(id);
    const trip = env.store.addSpace({ name: 'Lisbon', template: 'travel' });
    const three = (x) => [x.moderator.one, x.member.one, x.visitor.one];
    assert.deepEqual([three(env.store.resolvedWords()), three(env.store.wordsOf(trip.id))], [['trip leader', 'member', 'viewer'], ['trip leader', 'planner', 'viewer']]);
    for (const key of ['moderator', 'visitor']) assert.throws(() => env.store.updateSettings({ words: { [key]: { one: 'x', many: 'xs' } } }), (err) => err.status === 400 && err.message === `Only a template changes the ${key} word.`);
    assert.deepEqual(env.store.resolvedVerbs(), { enter: 'Enter', layout: 'Layout' });
    assert.throws(() => env.store.updateSettings({ verbs: { enter: 'Board' } }), (err) => err.status === 400 && err.message === 'The enter and layout verbs read the same everywhere, so they can\'t be changed.');
    assert.throws(() => env.store.updateSettings({ words: { owner: { one: 'boss', many: 'bosses' } } }), (err) => err.status === 400 && err.message === 'The owner word reads the same everywhere, so it can\'t be changed.');
  });

  await test('modules: one entry per id, never "*" (it is refused with one sentence); only name, icon, settings, labels and starter (decision 15); chat listed; known ids only', () => {
    assert.deepEqual(problems(minimal({ modules: '*' })), ['List the modules this template sets up.'], '"*" is no longer allowed');
    assert.deepEqual(problems(minimal({ modules: ['chat'] })), ['List the modules this template sets up.']);
    assert.deepEqual(problems({ id: 'mini', name: 'Mini', description: 'A small one.' }), ['List the modules this template sets up.'], 'no modules at all');
    assert.deepEqual(problems(minimal({ modules: { polls: {} } })), ['modules: "chat" must be listed; Chat can\'t be switched off yet.']);
    assert.deepEqual(problems(minimal({ modules: { chat: {}, nope: {} } })), ['modules: "nope" is not a module this server has.']);
    for (const key of ['permissions', 'uploads', 'refs', 'access', 'guards', 'actions', 'hooks', 'events', 'destinations', 'secrets', 'files', 'enabled']) {
      assert.deepEqual(problems(minimal({ modules: { chat: {}, polls: { [key]: {} } } })), ['modules.polls: a template sets only name, icon, settings, labels and starter.'], key);
    }
    assert.deepEqual(problems(minimal({ modules: { chat: 'on' } })), ['modules.chat must be an object; a template sets only name, icon, settings, labels and starter.']);
    assert.deepEqual(problems(minimal({ modules: { chat: { name: '<i>' } } })), ['modules.chat.name: A display name is plain text, without < or >.']);
    assert.deepEqual(problems(minimal({ modules: { chat: { icon: 'no-such-icon-xyz' } } })), ['modules.chat.icon: "no-such-icon-xyz" is not a Font Awesome Free solid icon.']);
    assert.deepEqual(problems(minimal({ modules: Object.fromEntries([['chat', {}], ...Array.from({ length: 61 }, (_, i) => [`m${i}`, {}])]) }))[0], '"modules" can list at most 60 modules.');
    // The real manifests (step 12): a marked setting, a declared label and a starter module are accepted; the rest is refused.
    assert.deepEqual(problems(minimal({ modules: { chat: {}, todo: { settings: { inCalendar: true } }, calendar: { labels: { event: { one: 'session', many: 'sessions' } } }, documents: { starter: {} } } })), []);
    assert.deepEqual(problems(minimal({ modules: { chat: {}, documents: { settings: { coediting: true } } } })), ['modules.documents.settings: "coediting" is not a setting the Documents module lets a template set.'], 'a module is named by its manifest\'s name, not its id');
    assert.deepEqual(problems(minimal({ modules: { chat: {}, documents: { name: 'Notebook', settings: { coediting: true } } } })), ['modules.documents.settings: "coediting" is not a setting the Notebook module lets a template set.'], 'and by the template\'s own name for it when it gives a good one');
    assert.deepEqual(problems(minimal({ modules: { chat: {}, todo: { starter: { 'task:a': {} } } } })), ['modules.todo: the To-do module takes no starter content.']);
    assert.deepEqual(problems(minimal({ modules: { chat: {}, calendar: { labels: { widget: { one: 'session', many: 'sessions' } } } } })), ['modules.calendar.labels: "widget" is not a word the Calendar module lets a template rename.']);
    assert.deepEqual(problems(minimal({ modules: { chat: {}, polls: { starter: { 'poll:a': {} } } } })), ['modules.polls: the Polls module takes no starter content.']);
    const clean = templates.cleanTemplate(minimal({ modules: { chat: { name: '  Talk   here ' }, polls: {} } }));
    assert.deepEqual(clean.modules, { chat: { name: 'Talk here' }, polls: {} });
  });

  await test('module settings, labels and starter, against a manifest that marks them: driven and default only, by the module\'s own rules', () => {
    const fake = new Map(manifests);
    fake.set('fake', {
      id: 'fake',
      settings: [
        { key: 'unit', label: 'Counts', type: 'choice', scope: 'space', template: 'driven', options: [{ value: 'money', label: 'Money' }, { value: 'hours', label: 'Hours' }] },
        { key: 'split', label: 'Who owes whom', type: 'boolean', scope: 'space', template: 'default' },
        { key: 'view', label: 'View', type: 'choice', scope: 'person', template: 'driven', options: [{ value: 'a', label: 'A' }] },
        { key: 'own', label: 'Own', type: 'boolean', scope: 'space' },
        { key: 'key', label: 'Key', type: 'secret', scope: 'environment', template: 'default', maxLength: 10 },
        { key: 'site', label: 'Site', type: 'url', scope: 'environment', template: 'driven' },
        { key: 'count', type: 'number', scope: 'space', template: 'default', min: 1, max: 5 },
      ],
      labels: { milestone: { one: 'milestone', many: 'milestones' } },
      starter: true,
    });
    const p = (entry) => templates.problemsOf(minimal({ modules: { chat: {}, fake: entry } }), { manifests: fake });
    assert.deepEqual(p({ settings: { unit: 'hours', split: false } }), []);
    assert.deepEqual(p({ settings: { unit: 'gold' } }), ['modules.fake.settings: Counts must be one of its choices.']);
    assert.deepEqual(p({ settings: { split: 'yes' } }), ['modules.fake.settings: Who owes whom must be on or off.']);
    assert.deepEqual(p({ settings: { own: true } }), ['modules.fake.settings: "own" is not a setting the fake module lets a template set.']);
    assert.deepEqual(p({ settings: { nope: true } }), ['modules.fake.settings: "nope" is not a setting the fake module lets a template set.']);
    assert.deepEqual(p({ settings: { key: 'abc' } }), ['modules.fake.settings: "key" is a secret, so a template can\'t set it.']);
    assert.deepEqual(p({ settings: { site: 'https://example.com' } }), ['modules.fake.settings: "site" is a url, so a template can\'t set it.']);
    assert.deepEqual(p({ settings: { view: 'a' } }), ['modules.fake.settings: "view" is each person\'s own, so a template can only suggest it.']);
    assert.deepEqual(p({ settings: [] }), ['modules.fake.settings must be an object of settings by key.']);
    assert.deepEqual(p({ settings: { count: 9 } }), ['modules.fake.settings: count must be between 1 and 5.'], 'a setting with no label is named by its key');
    assert.deepEqual(p({ labels: { milestone: { one: 'session', many: 'sessions' } } }), []);
    assert.deepEqual(p({ labels: { goal: { one: 'x', many: 'xs' } } }), ['modules.fake.labels: "goal" is not a word the fake module lets a template rename.']);
    assert.deepEqual(p({ labels: { milestone: { one: '<b>', many: 'x' } } }), ['modules.fake.labels: The word for milestone can use only letters, spaces, hyphens and apostrophes.']);
    assert.deepEqual(p({ starter: { 'doc:brief': { title: 'Brief' } } }), []);
    assert.deepEqual(p({ starter: { 'bad key!': 1 } }), ['modules.fake.starter: "bad key!" is not a data key; a key is 1 to 128 letters, digits and . _ : / -.']);
    assert.deepEqual(p({ starter: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, 1])) }), ['modules.fake.starter can hold at most 20 keys.']);
    assert.deepEqual(p({ starter: { big: 'x'.repeat(65 * 1024) } }), ['A template\'s starter content can be at most 64 KB.']);
    const clean = templates.cleanTemplate(minimal({ modules: { chat: {}, fake: { name: 'Plan', settings: { unit: 'hours' }, labels: { milestone: { one: 'session', many: 'sessions' } }, starter: { 'doc:a': { t: 1 } } } } }), { manifests: fake });
    assert.deepEqual(clean.modules.fake, { name: 'Plan', settings: { unit: 'hours' }, labels: { milestone: { one: 'session', many: 'sessions' } }, starter: { 'doc:a': { t: 1 } } });
    // Read against the module as it is now: a mark or a label it dropped since is left out, never an error.
    const later = templates.cleanTemplate(minimal({ modules: { chat: {}, fake: { settings: { unit: 'hours' }, labels: { milestone: { one: 'session', many: 'sessions' } }, starter: { a: 1 } } } }), { manifests });
    assert.deepEqual(later.modules.fake, {});
  });

  await test('call, workspace, phases and their measure, spaceDefaults and starterSpaces: each refused with its sentence', () => {
    assert.deepEqual(problems(minimal({ call: { joinOnEntry: true, position: 'left', layout: 'strip' } })), []);
    assert.deepEqual(problems(minimal({ call: { volume: 1 } })), ['"call" takes only joinOnEntry, position and layout.']);
    assert.deepEqual(problems(minimal({ call: { joinOnEntry: 'yes' } })), ['call.joinOnEntry must be true or false.']);
    assert.deepEqual(problems(minimal({ call: { position: 'middle' } })), ['call.position must be one of top, bottom, left, right, float, workspace, window.']);
    assert.deepEqual(problems(minimal({ call: { layout: 'mosaic' } })), ['call.layout must be one of grid, strip, focus, spotlight.']);
    assert.deepEqual(problems(minimal({ modules: { chat: {}, polls: {}, calendar: {}, maps: {} }, workspace: { shared: [{ name: 'Main', shape: 'two-equal', areas: ['polls', null] }], tabs: [{ id: 'calendar', show: true }, { id: 'maps', show: false }] } })), []);
    assert.deepEqual(problems(minimal({ workspace: { shared: [{ name: 'Main', shape: 'one', areas: ['polls'] }] } })), ['The workspace "Main" uses Polls, which this template doesn\'t include.'], 'an area names only this template\'s modules');
    assert.deepEqual(problems(minimal({ modules: { chat: {}, polls: {} }, workspace: { shared: [{ name: 'Main', shape: 'two-equal', areas: ['polls', 'nope'] }] } })), ['The workspace "Main" uses nope, which this template doesn\'t include.']);
    assert.deepEqual(problems(minimal({ modules: { chat: {}, polls: {} }, workspace: { shared: [{ name: 'Main', shape: 'two-equal', areas: ['polls', 'polls'] }] } })), ['Polls is in two areas; a module can be in one area only.']);
    assert.deepEqual(problems(minimal({ workspace: { shared: [{ name: 'Main', shape: 'two-equal', areas: ['chat', null] }] } })), ["The chat and the call are in the column on the right; they can't go in an area."]);
    assert.deepEqual(problems(minimal({ workspace: { shared: [{ name: 'Main', shape: 'ring', areas: [] }] } })), ['Pick a shape from the list.']);
    assert.deepEqual(problems(minimal({ workspace: { shared: [{ name: 'Main', shape: 'three-equal', areas: [null] }] } })), ['This shape has 3 areas.']);
    assert.deepEqual(problems(minimal({ workspace: { shared: [{ name: 'Main', shape: 'one', areas: [null], widths: [100] }] } })), ['The workspace "Main" takes only a name, an icon, a shape and its areas.']);
    for (const id of ['assistant', 'stream']) {
      if (!templates.bundledManifests().has(id)) continue;
      assert.deepEqual(problems(minimal({ modules: { chat: {}, [id]: {} }, workspace: { shared: [{ name: 'Main', shape: 'one', areas: [id] }] } })).length, 1, `${id} has no place on the canvas, so no area takes it`);
    }
    assert.deepEqual(problems(minimal({ modules: { chat: {} }, workspace: { shared: [{ name: 'Main', shape: 'one', areas: ['todo'] }] } })), ['The workspace "Main" uses To-do, which this template doesn\'t include.'], 'the manifest\'s name when the template names none');
    assert.deepEqual(problems(minimal({ modules: { chat: {}, polls: { name: 'Votes' } }, workspace: { shared: [{ name: 'Main', shape: 'one', areas: ['todo'] }] } })), ['The workspace "Main" uses To-do, which this template doesn\'t include.']);
    assert.deepEqual(problems(minimal({ modules: { chat: {}, polls: { name: 'Votes' } }, workspace: { shared: [{ name: 'Main', shape: 'two-equal', areas: ['polls', 'polls'] }] } })), ['Votes is in two areas; a module can be in one area only.']);
    assert.deepEqual(problems(minimal({ modules: { chat: {}, todo: { name: 'Quests' } }, workspace: { shared: [{ name: 'Main', shape: 'one', areas: ['polls'] }] } })), ['The workspace "Main" uses Polls, which this template doesn\'t include.'], 'a module left out of the template');
    assert.deepEqual(problems(minimal({ modules: { chat: {}, maps: { name: 'Atlas' }, calendar: {} }, workspace: { shared: [{ name: 'Main', shape: 'tall-split', areas: [null, 'maps', null] }] } })), ['Atlas can\'t share a column; put it in area 1.'], 'the template\'s own name for a module');
    // Odd ids in an area: one plain line each, never the id raw and never JavaScript's own text.
    for (const id of ['__proto__', 'constructor', 'toString', '', 'a\nb', '\u202eevil', '<img src=x onerror=1>', 'x'.repeat(80)]) {
      const got = problems(minimal({ workspace: { shared: [{ name: 'Main', shape: 'one', areas: [id] }] } }));
      assert.equal(got.length, 1, JSON.stringify(id));
      assert.ok(!/\[object|native code|function|[\n\u202e\u0000-\u001f]/.test(got[0]) && got[0].length < 120, `${JSON.stringify(id)}: ${got[0]}`);
      assert.ok(got[0].startsWith('The workspace "Main" uses') || /^"[ -~]{0,40}" is not a module you can use here\.$/.test(got[0]), got[0]);
    }
    assert.deepEqual(problems(minimal({ workspace: { shared: [{ name: 'Main', shape: 'one', areas: ['a\nb'] }] } })), ['"ab" is not a module you can use here.']);
    // A template's own module name is used only when it is a good display name.
    assert.deepEqual(problems(minimal({ modules: { chat: {}, todo: { name: '<b>x</b>' }, calendar: {} }, workspace: { shared: [{ name: 'Main', shape: 'tall-split', areas: [null, 'todo', null] }] } })).filter((p) => p.includes('<b>')), [], 'a refused name never reaches a layout sentence');
    assert.deepEqual(problems(minimal({ modules: { chat: {}, polls: { name: 'Votes' } }, workspace: { shared: [{ name: 'Main', shape: 'two-equal', areas: ['polls', 'polls'] }] } })), ['Votes is in two areas; a module can be in one area only.'], 'the duplicate names the module as the template shows it');
    // The field a layout sentence is about rides on the answer, for the page to file it.
    const withParts = problems(minimal({ workspace: { shared: [{ name: 'Main', shape: 'ring', areas: [] }] } }));
    assert.deepEqual([withParts.parts, Object.keys(withParts)], [['workspace'], ['0']], 'parts is not part of the list');
    assert.deepEqual(problems(minimal({ workspace: { layout: { shape: 'one', areas: [null] } } })), ['workspace takes only shared and tabs.'], 'layout is gone: shared replaces it');
    assert.deepEqual(problems(minimal({ workspace: { opensWith: ['chat'] } })), ['workspace takes only shared and tabs.'], 'opensWith is gone: shared replaces the layout');
    // To-do in a stacked area: always allowed, the Calendar on or not (it has its own window).
    const stacked = (modules) => problems(minimal({ modules, workspace: { shared: [{ name: 'Main', shape: 'tall-split', areas: ['polls', 'todo', null] }] } }));
    assert.deepEqual(stacked({ chat: {}, polls: {}, todo: {} }), [], 'no Calendar: To-do stacks');
    assert.deepEqual(stacked({ chat: {}, polls: {}, todo: {}, calendar: {} }), [], 'with the Calendar: To-do stacks too');
    for (const old of [{ show: ['calendar'] }, { opensFirst: 'calendar' }]) assert.deepEqual(problems(minimal({ workspace: old })), ['workspace takes only shared and tabs.'], 'show and opensFirst are gone');
    const sentence = `workspace.tabs must be a list of rows { id, show } (each of ${declaredTabIds.join(', ')}) or { shared, show } (the name of one of workspace.shared), each at most once, with at least one shown.`;
    const row = (id, show = true) => ({ id, show });
    const main = [{ name: 'Main', shape: 'one', areas: [null] }];
    const tabbed = (workspace) => minimal({ modules: { chat: {}, calendar: {}, maps: {} }, workspace });
    assert.deepEqual(problems(tabbed({ shared: main, tabs: [row('conference'), { shared: 'Main', show: true }, row('maps', false)] })), [], 'a list in the owner\'s order, a shared workspace by its name, a row hidden, some layouts left out');
    assert.deepEqual(problems(tabbed({ tabs: [row('calendar'), row('maps', false)] })), [], 'a shared workspace\'s row may be left out');
    assert.deepEqual(problems(tabbed({ shared: main, tabs: [{ shared: 'Main', show: false }, row('maps')] })), [], 'a shared workspace may be listed hidden');
    // The tab-row rule (plan-template-modules.md): a row may name only a module the template lists, and the Conference.
    assert.deepEqual(problems(minimal({ workspace: { tabs: [row('calendar'), row('maps', false)] } })), ["Mini's tab list names Calendar, which this template doesn't include.", "Mini's tab list names Maps, which this template doesn't include."], 'a row outside the template\'s modules, each named once, by the name a person reads');
    assert.deepEqual(problems(minimal({ modules: { chat: {}, maps: { name: 'Atlas' } }, workspace: { tabs: [row('maps'), row('whiteboard', false)] } })), ["Mini's tab list names Whiteboard, which this template doesn't include."], 'the template\'s own name for a module it lists is not an excuse for one it does not');
    assert.deepEqual(problems(minimal({ workspace: { tabs: [row('conference'), { shared: 'Main', show: true }], shared: main } })), [], 'the Conference needs no entry');
    assert.deepEqual(problems(minimal({ workspace: { tabs: [row('calendar')] } })).parts, ['workspace'], 'the sentence goes under the workspace');
    for (const bad of [[], 'calendar', [row('nope')], [row('calendar'), row('calendar', false)], [row('calendar', false), row('maps', false)], [row('workspace')], [{ shared: 'Main', show: true }], [{ shared: 'Nope', show: true }], [{ id: 'calendar', shared: 'Main', show: true }], [{ id: 'calendar' }], [{ id: 'calendar', show: 'yes' }], [{ id: 'calendar', show: true, extra: 1 }], ['calendar'], [null], Array.from({ length: 7 }, () => row('calendar'))]) {
      assert.deepEqual(problems(minimal({ workspace: { tabs: bad } })), [sentence], JSON.stringify(bad));
    }
    assert.deepEqual(problems(minimal({ workspace: { tabs: [row('nope')] } })).parts, ['workspace'], 'the sentence goes under the Default Workspace');
    // The shared workspaces themselves (plan-shared-workspaces.md, question 7): at most 10, a name each, once, an icon name, a shape and its areas.
    const named = (name, extra = {}) => ({ name, shape: 'one', areas: [null], ...extra });
    assert.deepEqual(problems(minimal({ workspace: { shared: [named('One'), named('Two', { icon: 'star' })] } })), [], 'two shared workspaces, one with an icon');
    assert.deepEqual(problems(minimal({ workspace: { shared: Array.from({ length: 10 }, (_, i) => named(`W${i}`)) } })), [], 'ten is the most');
    assert.deepEqual(problems(minimal({ workspace: { shared: Array.from({ length: 11 }, (_, i) => named(`W${i}`)) } })), ['workspace.shared must be a list of at most 10 shared workspaces.']);
    assert.deepEqual(problems(minimal({ workspace: { shared: 'x' } })), ['workspace.shared must be a list of at most 10 shared workspaces.']);
    assert.deepEqual(problems(minimal({ workspace: { shared: [named('Same'), named('same')] } })), ['The workspace "same" is named twice.']);
    assert.deepEqual(problems(minimal({ workspace: { shared: [named('')] } })), ['workspace.shared[0] needs a name of 1 to 40 characters.']);
    assert.deepEqual(problems(minimal({ workspace: { shared: [named('x'.repeat(41))] } })).length, 1, 'a name past 40 characters');
    assert.deepEqual(problems(minimal({ workspace: { shared: [named('Odd', { icon: 'No Such!' })] } })), ['The workspace "Odd" has an icon that is not an icon name.']);
    assert.deepEqual(problems(minimal({ workspace: { shared: [named('Odd', { modules: ['chat'] })] } })), ['The workspace "Odd" takes only a name, an icon, a shape and its areas.']);
    assert.deepEqual(problems(minimal({ workspace: { shared: ['x'] } })), ['workspace.shared[0] takes only a name, an icon, a shape and its areas.']);
    const phase = (id, extra = {}) => ({ id, label: id[0].toUpperCase() + id.slice(1), ...extra });
    assert.deepEqual(problems(minimal({ phases: [phase('a'), phase('a')] })), ['phases: "a" is listed twice.']);
    assert.deepEqual(problems(minimal({ phases: [phase('a', { main: true }), phase('b', { main: true })] })), ['phases: only one phase can be the main one.']);
    assert.deepEqual(problems(minimal({ phases: Array.from({ length: 13 }, (_, i) => phase(`p${i}`)) })), ['"phases" must be a list of at most 12 phases.']);
    assert.deepEqual(problems(minimal({ phases: [phase('a', { icon: 'no-such-icon-xyz' })] })), ['phases[0]: icon "no-such-icon-xyz" is not a Font Awesome Free solid icon.']);
    assert.deepEqual(problems(minimal({ phases: [{ id: 'a', label: 'A', note: 1 }] })), ['phases[0]: "note" is not a phase field; a phase takes id, label, main, icon and color.']);
    // A phase's own colour (decision 32): '#rrggbb', kept lowercased; anything else is dropped, never refused.
    assert.deepEqual(problems(minimal({ phases: [phase('a', { color: '#AbCdEf' }), phase('b', { color: 'red' })] })), [], 'a colour is never refused');
    assert.deepEqual(templates.cleanTemplate(minimal({ phases: [phase('a', { color: '#AbCdEf' }), phase('b', { color: 'red' }), phase('c', { color: '#abc' }), phase('d')] })).phases.map((p) => p.color), ['#abcdef', undefined, undefined, undefined], 'kept lowercased, else dropped');
    for (const m of ['dates', 'goals', 'progress', 'parallel']) assert.deepEqual(problems(minimal({ phaseMeasure: m })), [], m);
    assert.deepEqual(problems(minimal({ phaseMeasure: 'weeks' })), ['"phaseMeasure" must be one of dates, goals, progress, parallel.']);
    // Side by side (plan-progress-tracks.md): no phases is valid, a saved main is kept and not refused, and the value is stored as given.
    assert.deepEqual(problems(minimal({ phaseMeasure: 'parallel', phases: [] })), [], 'parallel with no phases');
    assert.deepEqual(problems(minimal({ phaseMeasure: 'parallel', phases: [phase('design', { main: true }), phase('dev')] })), [], 'a main phase under parallel is not refused');
    const side = templates.cleanTemplate(minimal({ phaseMeasure: 'parallel', phases: [phase('design', { main: true }), phase('dev')] }));
    assert.deepEqual([side.phaseMeasure, side.phases.map((x) => [x.id, Boolean(x.main)])], ['parallel', [['design', true], ['dev', false]]], 'kept as saved');
    assert.equal(templates.cleanTemplate(minimal()).phaseMeasure, 'dates', 'dates when left out');
    assert.deepEqual(problems(minimal({ spaceDefaults: { opensWith: ['chat'] } })), ['"spaceDefaults" takes only "profile"; what a new space opens with is in "workspace".']);
    assert.deepEqual(problems(minimal({ spaceDefaults: { profile: 'x' } })), ['spaceDefaults.profile must be one of roleplaying, participants, characters.']);
    assert.deepEqual(problems(minimal({ starterSpaces: [{ name: 'First', description: 'Try things.' }] })), []);
    assert.deepEqual(problems(minimal({ starterSpaces: Array.from({ length: 6 }, () => ({ name: 'x' })) })), ['"starterSpaces" must be a list of at most 5 spaces.']);
    assert.deepEqual(problems(minimal({ starterSpaces: [{ name: 'x', members: [] }] })), ['starterSpaces[0] takes only name and description.']);
    assert.deepEqual(problems(minimal({ starterSpaces: [{ name: '' }] })), ['starterSpaces[0]: a name is plain text of 1 to 40 characters.']);
    assert.match(problems(minimal({ lobby: { name: 'x' } }))[0], /^"lobby" is not a template field; /, 'a template names no space');
    assert.deepEqual(problems(minimal({ icons: { home: 'plane', other: 'x' } })), ['"icons" takes only "home".']);
  });

  await test('reactions and icons (decision 12 as corrected 2026-11-16): additions only; a repeat of the built-in set is taken (dropped where the lists are joined)', () => {
    assert.deepEqual(problems(minimal({ reactions: [{ id: 'ship', glyph: '\u{1f680}', label: 'Ship it' }], iconSet: ['diagram-project'] })), []);
    assert.deepEqual(problems(minimal({ reactions: [{ id: 'love', glyph: '❤️' }] })), [], 'a built-in glyph: taken');
    assert.deepEqual(problems(minimal({ reactions: [{ id: 'heart', glyph: '\u{1f680}' }] })), [], 'a built-in id: taken');
    assert.deepEqual(problems(minimal({ reactions: [{ id: 'a1', glyph: '\u{1f680}' }, { id: 'a2', glyph: '\u{1f680}' }] })), ['reactions[1]: \u{1f680} is listed twice.']);
    assert.deepEqual(problems(minimal({ reactions: [{ id: 'a1', glyph: '\u{1f680}' }, { id: 'a1', glyph: '\u{1f6a2}' }] })), ['reactions[1]: the id "a1" is listed twice.'], 'a repeated id is named by its id');
    assert.deepEqual(problems(minimal({ reactions: [{ glyph: '\u{1f680}' }] })), ['reactions[0]: an id is 1 to 24 lowercase letters, digits and dashes.']);
    assert.deepEqual(problems(minimal({ reactions: [{ id: 'x', glyph: '<' }] })), ['reactions[0]: each reaction needs a glyph of 1 to 8 characters, with no hidden characters.']);
    // Hidden characters (zero-width, the soft hyphen, the word joiner, the byte order mark) are refused, so a glyph can't
    // pass for another one and show twice; an emoji's zero-width joiner is kept in a glyph, never in a label.
    for (const hidden of ['​', '‌', '­', '⁠', '﻿']) {
      assert.deepEqual(problems(minimal({ reactions: [{ id: 'up2', glyph: `\u{1F44D}${hidden}` }] })), ['reactions[0]: each reaction needs a glyph of 1 to 8 characters, with no hidden characters.'], `glyph U+${hidden.codePointAt(0).toString(16)}`);
      assert.deepEqual(problems(minimal({ reactions: [{ id: 'up2', glyph: '\u{1F680}', label: `Ro${hidden}cket` }] })), ['reactions[0]: a label is plain text of 1 to 40 characters.'], `label U+${hidden.codePointAt(0).toString(16)}`);
    }
    assert.deepEqual(problems(minimal({ reactions: [{ id: 'mage', glyph: '\u{1F9D9}‍♂️', label: 'Mage' }] })), [], 'a joiner inside an emoji glyph');
    assert.deepEqual(problems(minimal({ reactions: [{ id: 'mage', glyph: '\u{1F680}', label: 'Ma‍ge' }] })), ['reactions[0]: a label is plain text of 1 to 40 characters.'], 'never in a label');
    assert.deepEqual(problems(minimal({ name: 'Trav​el' })), ['"name" must be plain text of 1 to 40 characters.'], 'nor in any other template text');
    // Two reactions with no id: each is told its id is missing, and no "undefined" is listed twice.
    assert.deepEqual(problems(minimal({ reactions: [{ glyph: '\u{1F680}' }, { glyph: '\u{1F6A2}' }] })), ['reactions[0]: an id is 1 to 24 lowercase letters, digits and dashes.', 'reactions[1]: an id is 1 to 24 lowercase letters, digits and dashes.']);
    assert.deepEqual(problems(minimal({ reactions: [{ id: 'x', glyph: 'y', extra: 1 }] })), ['reactions[0]: a reaction takes only id, glyph and label.']);
    assert.deepEqual(problems(minimal({ reactions: Array.from({ length: 41 }, (_, i) => ({ id: `r${i}`, glyph: `${i}` })) })), ['"reactions" must be a list of at most 40 reactions to add.']);
    assert.deepEqual(problems(minimal({ iconSet: ['link'] })), [], 'a built-in icon: taken');
    assert.equal(templates.cleanTemplate(minimal({ iconSet: ['link'] })).iconSet.includes('link'), true, 'and kept as the template\'s');
    assert.deepEqual(problems(minimal({ iconSet: ['diagram-project', 'diagram-project'] })), ['iconSet: "diagram-project" is listed twice.']);
    assert.deepEqual(problems(minimal({ iconSet: ['no-such-icon-xyz'] })), ['iconSet: "no-such-icon-xyz" is not a Font Awesome Free solid icon.']);
    assert.deepEqual(templates.cleanTemplate(minimal({ reactions: [{ id: 'ship', glyph: ' \u{1f680} ' }] })).reactions, [{ id: 'ship', glyph: '\u{1f680}', label: '\u{1f680}' }], 'tidied; the label is the glyph when none is given');
  });

  // The once-only part, twice: the same environment either way (only the time it was applied differs).
  const snapshot = (env) => {
    const app = JSON.parse(fs.readFileSync(path.join(env.store.dir, 'app.json'), 'utf8'));
    const registryFile = path.join(env.modules.dir, 'registry.json');
    const registry = fs.existsSync(registryFile) ? JSON.parse(fs.readFileSync(registryFile, 'utf8')) : { modules: {} };
    return {
      settings: { conferenceEnabled: app.settings.conferenceEnabled, homeIcon: app.settings.homeIcon, spaceDefaults: app.settings.spaceDefaults, icons: app.settings.icons.map((i) => i.id), reactions: app.settings.reactions.map((r) => r.id) },
      spaces: app.spaces.map((s) => [s.name, s.description]),
      modules: Object.fromEntries(Object.entries(registry.modules).map(([id, e]) => [id, [e.version, e.enabled]])),
    };
  };
  const travel = templates.get('travel');
  await test('applying twice gives the same environment: settings, spaces, space defaults, icons, modules', async () => {
    const env = freshEnvironment('twice');
    const t = { ...travel, reactions: [{ id: 'ship', glyph: '\u{1f680}', label: 'Ship it' }], iconSet: ['diagram-project'] };
    const first = await templates.applyTemplate(env, t);
    const once = snapshot(env);
    const second = await templates.applyTemplate(env, t);
    assert.deepEqual(second, first);
    assert.deepEqual(snapshot(env), once);
    assert.deepEqual(first, []);
    assert.deepEqual(once.spaces, [], 'and makes or names no space');
    assert.deepEqual([once.settings.conferenceEnabled, once.settings.homeIcon, once.settings.spaceDefaults], [true, null, { profile: 'participants' }]);
    assert.deepEqual([once.settings.icons, once.settings.reactions], [DEFAULT_ICON_LIST.map((i) => i.id), DEFAULT_REACTION_LIST.map((r) => r.id)], 'nothing of the template (its home icon, module icons, added icons or reactions) is copied into the environment\'s lists (decision 12): they are read live');
    const look = env.store.lookOf(null);
    assert.deepEqual([look.reactions.some((r) => r.id === 'ship'), look.icons.some((i) => i.id === 'diagram-project')], [false, false], 'and an environment on another template does not read them');
    for (const id of ['travel', 'maps', 'research', 'calendar', 'vault']) assert.deepEqual(once.modules[id].slice(1), [true], id);
    assert.equal(env.store.addSpace({ name: 'Lisbon' }).profile, 'participants');
  });

  // GitHub #1343: applying a template took 8 to 10 s because every bundled install read each built page for advice it then
  // threw away, and built each zip again for every environment. Held here: what is built, checked and installed is the same.
  const ADVISING = ['colours', 'words', 'host reuse'];
  const bundledCheck = { via: 'bundled', ownCode: true };
  const ms = (from) => Number(process.hrtime.bigint() - from) / 1e6;
  await test('a bundled module is built once and kept until its source changes; the kept build is the same bytes as a new one', async () => {
    for (const id of manifests.keys()) {
      const dir = path.join(ROOT, 'modules', id);
      const kept = bundledBuild(dir);
      assert.equal(bundledBuild(dir), kept, `${id}: the second call answers the kept build`);
      const fresh = buildModule(dir);
      assert.ok(kept.zip.equals(fresh.zip), `${id}: the kept zip is byte for byte what buildModule gives`);
      assert.deepEqual([kept.manifest, kept.fileCount], [fresh.manifest, fresh.fileCount], id);
    }
    // A copy of a module, changed: a changed file, an added one and a removed one each build it again.
    const copy = path.join(base, 'build-copy', 'polls');
    fs.cpSync(path.join(ROOT, 'modules', 'polls'), copy, { recursive: true });
    const first = bundledBuild(copy);
    const before = bundledBuildCount();
    assert.equal(bundledBuild(copy), first);
    assert.deepEqual(bundledBuildCount(), { built: before.built, reused: before.reused + 1 }, 'reused, not built');
    fs.appendFileSync(path.join(copy, 'src', 'polls.js'), '\n// changed\n');
    const changed = bundledBuild(copy);
    assert.notEqual(changed, first, 'a changed file builds it again');
    assert.ok(changed.zip.equals(buildModule(copy).zip) && !changed.zip.equals(first.zip));
    fs.writeFileSync(path.join(copy, 'src', 'polls-lib-extra.css'), '.x { display: none; }\n');
    const added = bundledBuild(copy);
    assert.ok(added !== changed && added.zip.equals(buildModule(copy).zip), 'an added file builds it again');
    fs.rmSync(path.join(copy, 'src', 'polls-lib-extra.css'));
    const removed = bundledBuild(copy);
    assert.ok(removed !== added && removed.zip.equals(changed.zip), 'a removed file builds it again, to the same bytes as before it was added');
    assert.equal(bundledBuildCount().built, before.built + 3);
    assert.throws(() => bundledBuild(path.join(base, 'no-such-module')), 'a folder that is not a module throws, as buildModule does');
  });

  await test('a bundled install leaves out only the checks that advise: the same verdict, manifest, listing and library hash, and the same files on disk', async () => {
    const mm = new ModuleManager(path.join(base, 'bundled-install'));
    for (const id of templates.withRequirements([...manifests.keys()], manifests)) {
      const { zip } = bundledBuild(path.join(ROOT, 'modules', id));
      const files = await readZip(zip);
      const full = checkModule(files, bundledCheck);
      const lean = checkModule(files, { ...bundledCheck, advise: false });
      for (const key of ['id', 'version', 'refused', 'manifest', 'asks', 'library']) assert.deepEqual(lean[key], full[key], `${id}: ${key}`);
      assert.deepEqual(lean.findings, full.findings.filter((f) => !ADVISING.includes(f.check)), `${id}: every finding but the advising checks'`);
      assert.equal(full.refused, null, id);
      const view = await mm.install(zip, { source: 'bundled' });
      assert.deepEqual([view.id, view.version, view.source, view.findings, view.enabled], [id, manifests.get(id).version, 'bundled', [], false], id);
      const entry = structuredClone(mm.registry.modules[id]);
      assert.ok(entry.installedAt && entry.updatedAt === entry.installedAt, id);
      delete entry.installedAt; delete entry.updatedAt;
      assert.deepEqual(entry, { id, versions: [entry.version], enabled: false, allSpaces: false, spaces: [], approved: { permissions: [], hooks: [], refs: [], events: [], actions: [] }, version: manifests.get(id).version, source: 'bundled' }, `${id}: the registry entry, with no findings kept`);
      const dir = mm.versionDir(id, entry.version);
      const onDisk = fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, f)).isFile()).map((f) => f.split(path.sep).join('/')).sort();
      assert.deepEqual(onDisk, [...files.keys()].sort(), `${id}: the installed files`);
      for (const [name, data] of files) assert.ok(fs.readFileSync(path.join(dir, name)).equals(data), `${id}: ${name} is byte for byte the zip's`);
    }
    // A bundled install that is refused still carries every finding, the advising ones too, as before.
    const polls = await readZip(bundledBuild(path.join(ROOT, 'modules', 'polls')).zip);
    const bad = new Map(polls);
    bad.set('module.json', Buffer.from(JSON.stringify({ ...JSON.parse(polls.get('module.json').toString('utf8')), version: 'not a version' })));
    const page = [...bad.keys()].find((f) => f.endsWith('.html'));
    bad.set(page, Buffer.from(bad.get(page).toString('utf8').replace('</style>', '.check-fixed { color: #12ab34; }</style>')));
    const fullBad = checkModule(bad, bundledCheck);
    assert.ok(fullBad.refused && fullBad.findings.some((f) => f.check === 'colours' && f.grade === 'advise'), 'the fixture is refused and has a fixed colour');
    await assert.rejects(mm.install(zipFiles([...bad]), { source: 'bundled' }), (err) => {
      assert.equal(err.message, fullBad.refused);
      assert.deepEqual(err.findings, fullBad.findings);
      return true;
    });
  });

  await test('applying a template again builds nothing, and a whole apply takes less time than the advice on Maps alone used to', async () => {
    // The yardstick is measured here, on this machine, so the bound holds on a slow one: the full check of Maps' built zip
    // (what every apply with Maps used to run, about 4.5 s of the 8 to 10 s) against a whole template applied.
    const mapsFiles = await readZip(bundledBuild(path.join(ROOT, 'modules', 'maps')).zip);
    let from = process.hrtime.bigint();
    checkModule(mapsFiles, bundledCheck);
    const advice = ms(from);
    const times = [];
    for (const id of ['games', 'travel', 'project']) {
      const t = templates.get(id);
      const wanted = templates.withRequirements(templates.moduleIdsOf(t).filter((m) => !templates.BUILTIN_MODULE_IDS.includes(m)), manifests);
      const one = freshEnvironment(`fast-${id}-1`);
      from = process.hrtime.bigint();
      assert.deepEqual(await templates.applyTemplate(one, t), [], id);
      const firstMs = ms(from);
      const count = bundledBuildCount();
      const two = freshEnvironment(`fast-${id}-2`);
      from = process.hrtime.bigint();
      assert.deepEqual(await templates.applyTemplate(two, t), [], id);
      const secondMs = ms(from);
      assert.deepEqual(bundledBuildCount(), { built: count.built, reused: count.reused + wanted.length }, `${id}: the second environment's ${wanted.length} installs each reuse a kept build`);
      assert.deepEqual(snapshot(two), snapshot(one), `${id}: both environments end the same`);
      for (const m of wanted) assert.ok(one.modules.isInstalled(m) && one.modules.view(m).enabled, `${id}: ${m} installed and on`);
      assert.ok(firstMs < advice && secondMs < advice, `${id}: applied in ${firstMs.toFixed(0)} ms and ${secondMs.toFixed(0)} ms; the advice on Maps alone takes ${advice.toFixed(0)} ms here`);
      times.push(`${id} ${firstMs.toFixed(0)} ms then ${secondMs.toFixed(0)} ms`);
    }
    console.log(`check-templates: applied ${times.join(', ')} (the advising checks on Maps alone: ${advice.toFixed(0)} ms)`);
  });

  await test('an environment that reads no template applies nothing and offers nothing: no module turned on or off, the conference on, nothing added', async () => {
    const env = freshEnvironment('no-template');
    const before = snapshot(env);
    templates.useLive(env.store, null);
    const after = snapshot(env);
    assert.deepEqual(after.modules, before.modules);
    assert.deepEqual([after.settings.reactions, after.settings.icons, after.spaces], [before.settings.reactions, before.settings.icons, before.spaces]);
    assert.equal(after.settings.conferenceEnabled, true);
    assert.equal(env.store.environmentTemplate(), null, 'no template is read');
    assert.deepEqual([env.store.lookOf(null).phases, env.store.lookOf(null).template], [null, null]);
  });

  await test('a module the plan leaves out is skipped and recorded; a template that leaves the conference out switches it off', async () => {
    const noMaps = freshEnvironment('no-maps');
    assert.deepEqual(await templates.applyTemplate(noMaps, travel, { allowed: (id) => id !== 'maps' }), [{ id: 'maps', why: 'not in the plan' }]);
    assert.equal(noMaps.modules.isInstalled('maps'), false);
    const env = freshEnvironment('no-conference');
    await templates.applyTemplate(env, templates.cleanTemplate(minimal({ modules: { chat: {}, polls: {} }, settings: { clock: '24', allowAsides: false } })));
    assert.deepEqual([env.store.settings.conferenceEnabled, env.store.settings.clock, env.store.settings.allowAsides], [false, '24', false]);
    assert.equal(env.modules.enabled('polls') !== null, true);
  });

  await test('a switch offers only what the template adds; confirming applies only what is ticked', async () => {
    const env = freshEnvironment('offer');
    const t = templates.cleanTemplate(minimal({ modules: { chat: {}, polls: {} }, reactions: [{ id: 'ship', glyph: '\u{1f680}' }], iconSet: ['diagram-project'], spaceDefaults: { profile: 'participants' }, workspace: { layout: { shape: 'one', areas: ['polls'] } } }));
    const offer = templates.offerFor(env, t);
    assert.deepEqual(offer.modules.map((m) => m.id), ['polls']);
    assert.deepEqual([offer.reactions, offer.iconSet, 'lobby' in offer, offer.spaceDefaults], [undefined, undefined, false, { profile: 'participants' }], 'reactions and icons are never offered: a template\'s additions are live');
    await templates.applyOffer(env, t, { reactions: true, modules: ['polls'] });
    assert.deepEqual(env.store.settings.reactions, DEFAULT_REACTION_LIST, 'a reactions tick applies nothing: the environment\'s list is as it was');
    assert.equal(env.modules.enabled('polls') !== null, true);
    const again = templates.offerFor(env, t);
    assert.deepEqual(again.modules, []);
  });

  await test('the live part: words, the Home word, phases, the home icon and module names and icons, from the modules entries', () => {
    const env = freshEnvironment('live');
    const t = templates.get('games');
    templates.useLive(env.store, t);
    assert.deepEqual([env.store.resolvedWords().space.one, env.store.resolvedWords().member.one, env.store.resolvedWords().home.one], ['game', 'player', 'Games']);
    assert.equal(env.store.homeIcon, 'dice-d20');
    templates.useLive(env.store, templates.get('project'));
    assert.equal(env.store.moduleDisplay('schedule').name, 'Project plan', 'a module name that follows the template live');
    templates.useLive(env.store, t);
    templates.useLive(env.store, templates.cleanTemplate(minimal({ home: { one: 'Base camps', many: 'Base camps' } })));
    assert.equal(env.store.resolvedWords().home.one, 'Base camps', 'the template\'s Home word');
    templates.useLive(env.store, null);
    assert.equal(env.store.templatePhases, null);
  });

  await test('template files: a round trip gives the same template; unknown keys, theme and prototype keys refused, never dropped', () => {
    const file = templateFile.templateToFile({ ...travel, source: 'bundled', edited: true });
    assert.deepEqual(Object.keys(file).slice(0, 2), ['format', 'formatVersion']);
    assert.equal('edited' in file, false);
    assert.equal('source' in file, false);
    const read = templateFile.readTemplateFile(JSON.stringify(file));
    assert.deepEqual(templates.cleanTemplate(read.raw), travel);
    const refused = (extra) => { try { templateFile.readTemplateFile(JSON.stringify({ ...file, ...extra })); return null; } catch (err) { return [err.status, err.message]; } };
    assert.deepEqual(refused({ theme: { name: 'x' } })[1].slice(0, 36), '"theme" is not a template field; the');
    assert.deepEqual(refused({ junk: 1 })[1].slice(0, 35), '"junk" is not a template field; the');
    let proto = null;
    try { templateFile.readTemplateFile(`{"format":"template","formatVersion":1,"__proto__":{"modules":"*"},"id":"x","name":"X","description":"X."}`); } catch (err) { proto = err.message; }
    assert.equal(proto, 'A template can\'t hold a key called "__proto__".');
    let big = null;
    try { templateFile.readTemplateFile(JSON.stringify({ ...file, description: 'x'.repeat(130 * 1024) })); } catch (err) { big = err.message; }
    assert.equal(big, templateFile.NOT_A_TEMPLATE_FILE);
  });

  // --- over HTTP: a single install ------------------------------------------------------------------------------------
  {
    const single = path.join(base, 'single-own');
    server = await startServer(single, { TEMPLATE: 'project', ADMIN_PASSWORD: 'admin-password-1' });
    await waitForOutput(server, 'Applied the "project" template');
    let admin = cookieOf(await call(server, '', 'POST', '/api/login', { body: { login: 'admin', password: 'admin-password-1' } }));
    const api = (method, url, body) => call(server, '', method, url, { cookie: admin, body });

    await test('a single install reads the template it was made with (TEMPLATE), with its words, the usual owner word and verbs', async () => {
      const tab = await api('GET', '/api/environment/template');
      assert.deepEqual([tab.json.template.id, tab.json.template.source, tab.json.template.gone, tab.json.offer], ['project', 'bundled', false, null]);
      assert.deepEqual(tab.json.choices.map((c) => c.id), ['games', 'learning', 'mentoring', 'project', 'school', 'social', 'travel'], 'by id, no Default');
      const b = (await call(server, '', 'GET', '/api/branding')).json;
      assert.deepEqual([b.words.space.one, b.words.owner.one, b.verbs], ['project', 'owner', { enter: 'Enter', layout: 'Layout' }]);
      assert.equal(JSON.parse(fs.readFileSync(path.join(single, 'app.json'), 'utf8')).template.id, 'project', 'recorded');
      assert.equal('spaceTemplates' in b, false, 'the owner\'s Space templates switch is gone');
      const st = (await api('GET', '/api/settings')).json.settings;
      assert.deepEqual(['ownVerbs' in st, 'templateVerbs' in st], [false, false]);
    });

    await test('locked words and verbs over HTTP: refused with one sentence each, nothing changed', async () => {
      const verbs = await api('PATCH', '/api/settings', { verbs: { enter: 'Board' } });
      assert.deepEqual([verbs.status, verbs.json.error], [400, 'The enter and layout verbs read the same everywhere, so they can\'t be changed.']);
      const owner = await api('PATCH', '/api/settings', { words: { owner: { one: 'boss', many: 'bosses' } }, clock: '24' });
      assert.deepEqual([owner.status, owner.json.error], [400, 'The owner word reads the same everywhere, so it can\'t be changed.']);
      assert.notEqual((await api('GET', '/api/settings')).json.settings.clock, '24', 'the whole change refused');
      const none = await api('PATCH', '/api/settings', { template: 'none' });
      assert.deepEqual([none.status, none.json.error], [400, 'Every environment has a template; pick one.']);
    });

    await test('the template editor\'s answer carries cantOpen, from this environment\'s Roles (plan-layout-picker.md, decisions 17 and 19)', async () => {
      const got = await api('GET', '/api/environment/templates/travel');
      assert.equal(got.status, 200);
      const cant = got.json.cantOpen;
      const ids = Object.keys(got.json.template.modules);
      for (const [id, v] of Object.entries(cant)) {
        assert.ok(ids.includes(id) && !['chat', 'conference'].includes(id), `${id} is one of its modules an area may hold`);
        assert.ok((Array.isArray(v.roles) && v.roles.every((r) => ['moderator', 'member', 'guest'].includes(r)) && !('off' in v)) || v.off === true, JSON.stringify(v));
      }
      assert.equal(Object.values(cant).every((v) => v.off === true) && 'assistant' in cant, false, 'the Assistant has no place on the canvas, so it is left out');
      // Made from Project, so the modules Project lists are on here and the Itinerary, which it does not, is off until it is turned on.
      assert.deepEqual([cant.travel?.off, 'off' in (cant.vault || {})], [true, false], 'the Itinerary is off here; the Vault, which Project lists, is on');
      assert.equal((await api('POST', '/api/modules/bundled/travel/install')).status, 201);
      assert.equal((await api('PATCH', '/api/modules/travel', { enabled: true })).status, 200);
      const after = (await api('GET', '/api/environment/templates/travel')).json.cantOpen;
      assert.equal('off' in (after.travel || {}), false, 'turned on, the Itinerary is no longer off');
      const roles = (await api('GET', '/api/roles')).json;
      const lacking = ['moderator', 'member', 'guest'].filter((r) => !roles.roles[r]['module.vault.view']);
      assert.deepEqual([after.vault?.roles || [], 'off' in (after.vault || {})], [lacking, false], 'vault: the roles whose permissions lack its read permission, as the Roles grid holds them');
      assert.ok(lacking.includes('guest'), 'a library is never open to a guest');
    });

    await test('the shipped templates stay as they are: 403 with a sentence for an edit or a delete; there is no Default to ask for', async () => {
      assert.deepEqual(await api('PATCH', '/api/environment/templates/default', { name: 'Mine' }).then((r) => [r.status, r.json]), [404, { error: 'There is no template called default.' }]);
      assert.deepEqual(await api('DELETE', '/api/environment/templates/default').then((r) => [r.status, r.json]), [404, { error: 'There is no template called default.' }]);
      assert.deepEqual(await api('PATCH', '/api/environment/templates/travel', { name: 'Mine' }).then((r) => [r.status, r.json]), [403, { error: 'Shipped templates stay as they are; copy one to change it.' }]);
      assert.deepEqual(await api('DELETE', '/api/environment/templates/travel').then((r) => [r.status, r.json]), [403, { error: 'Shipped templates can\'t be deleted.' }]);
      assert.deepEqual(await api('PATCH', '/api/environment/templates/nope', { name: 'x' }).then((r) => [r.status, r.json]), [404, { error: 'There is no template called nope.' }]);
      const list = (await api('GET', '/api/environment/templates')).json.templates;
      assert.deepEqual(list.map((t) => [t.id, t.source, t.editable, t.environment]), [['games', 'bundled', false, false], ['learning', 'bundled', false, false], ['mentoring', 'bundled', false, false], ['project', 'bundled', false, true], ['school', 'bundled', false, false], ['social', 'bundled', false, false], ['travel', 'bundled', false, false]]);
    });

    await test('copy: a copy of project and of travel keeps its shape; refusals', async () => {
      const copy = await api('POST', '/api/environment/templates', { from: 'project', id: 'plain', name: 'Plain' });
      assert.equal(copy.status, 201, copy.text);
      const t = copy.json.template;
      assert.deepEqual([t.id, t.name, t.version, t.source, t.editable, t.copiedFrom], ['plain', 'Plain', 1, 'own', true, { id: 'project', version: templates.get('project').version }]);
      assert.deepEqual(Object.keys(t.modules), Object.keys(templates.get('project').modules), 'the modules it lists, by id, as the template had them');
      const trip = await api('POST', '/api/environment/templates', { from: 'travel', id: 'trips', name: 'Trips' });
      assert.equal(trip.status, 201, trip.text);
      assert.deepEqual([trip.json.template.modules.travel, trip.json.template.words, trip.json.template.account, trip.json.template.workspace], [{ name: 'Itinerary' }, { space: { one: 'trip', many: 'trips' }, moderator: { one: 'trip leader', many: 'trip leaders' }, member: { one: 'planner', many: 'planners' }, visitor: { one: 'viewer', many: 'viewers' } }, { one: 'member', many: 'members' }, TRAVEL_WORKSPACE]);
      for (const [body, status, error] of [
        [{ from: 'travel', id: 'trips', name: 'Again' }, 409, 'There is already a template called trips.'],
        [{ from: 'travel', id: 'project', name: 'Again' }, 409, 'There is already a template called project.'],
        [{ from: 'nope', id: 'x1', name: 'X' }, 400, 'There is no template called nope to copy.'],
        [{ from: 'travel', id: 'Bad Id', name: 'X' }, 400, '"id" must be lowercase letters, digits and dashes, starting with a letter.'],
        [{ from: 'travel', id: 'x2', name: 'X', words: {} }, 400, 'A copy takes only from, id and name; "words" is not one of them.'],
        [['travel'], 400, 'A copy is sent as { from, id, name }.'],
      ]) {
        const r = await api('POST', '/api/environment/templates', body);
        assert.deepEqual([r.status, r.json.error], [status, error], JSON.stringify(body));
      }
      const stored = JSON.parse(fs.readFileSync(path.join(single, 'app.json'), 'utf8')).templates;
      assert.deepEqual(stored.map((x) => [x.id, x.version, x.copiedFrom]), [['plain', 1, { id: 'project', version: templates.get('project').version }], ['trips', 1, { id: 'travel', version: templates.get('travel').version }]]);
      for (const x of stored) assert.ok(x.createdAt && x.updatedAt, 'dated');
    });

    await test('edit: the same checks as every template, hostile bodies refused, the version up, live at once', async () => {
      const ok = await api('PATCH', '/api/environment/templates/trips', { words: { space: { one: 'journey', many: 'journeys' } }, phaseMeasure: 'progress', call: { joinOnEntry: true } });
      assert.equal(ok.status, 200, ok.text);
      assert.deepEqual([ok.json.template.version, ok.json.template.words.space.one, ok.json.template.phaseMeasure, ok.json.template.call], [2, 'journey', 'progress', { joinOnEntry: true }]);
      for (const [body, error] of [
        [{ words: { owner: { one: 'boss', many: 'bosses' } } }, 'words: "owner" reads the same everywhere, so a template can\'t change it.'],
        [{ modules: { chat: {}, travel: { permissions: { view: ['guest'] } } } }, 'modules.travel: a template sets only name, icon, settings, labels and starter.'],
        [{ theme: { name: 'x' } }, '"theme" is not a template field; the fields are id, name, description, words, home, account, icons, modules, call, workspace, phases, phaseMeasure, reactions, iconSet, spaceDefaults, starterSpaces, settings, phone, opensOn, scene, flags.'],
        [{ version: 9 }, 'A template\'s version is the server\'s to set.'],
        [{ id: 'other' }, 'A template\'s id can\'t be changed; copy it to make one with another id.'],
        [{ home: { one: 'x', constructor: { prototype: 1 } } }, 'A template can\'t hold a key called "constructor".'],
        [{ name: null }, '"name" must be plain text of 1 to 40 characters.'],
      ]) {
        const r = await api('PATCH', '/api/environment/templates/trips', body);
        assert.deepEqual([r.status, r.json.error], [400, error], JSON.stringify(body));
      }
      const proto = await call(server, '', 'PATCH', '/api/environment/templates/trips', { cookie: admin, body: undefined, raw: '{"__proto__":{"name":"Polluted"}}' });
      assert.equal(proto.status, 400, proto.text);
      assert.equal((await api('GET', '/api/environment/templates/trips')).json.template.version, 2, 'nothing refused changed it');
      // Live: the environment on it reads the new words at once.
      assert.equal((await api('PATCH', '/api/settings', { template: 'trips' })).status, 200);
      assert.equal((await call(server, '', 'GET', '/api/branding')).json.words.space.one, 'journey');
      await api('PATCH', '/api/environment/templates/trips', { words: { space: { one: 'voyage', many: 'voyages' } } });
      assert.equal((await call(server, '', 'GET', '/api/branding')).json.words.space.one, 'voyage', 'an edit reaches the environment at once');
    });

    await test('delete while in use is refused 409, naming where it is used; once nothing uses it, it goes', async () => {
      const made = await api('POST', '/api/spaces', { name: 'Porto', template: 'plain' });
      assert.equal(made.status, 200, made.text);
      const used = await api('DELETE', '/api/environment/templates/plain');
      assert.deepEqual([used.status, used.json], [409, { error: 'This template is in use by Porto. Pick another template there first.' }]);
      const space2 = await api('POST', '/api/spaces', { name: 'Faro', template: 'trips' });
      const both = await api('DELETE', '/api/environment/templates/trips');
      assert.deepEqual([both.status, both.json], [409, { error: 'This template is in use by this environment, Faro. Pick another template there first.' }], 'the environment on it, and a space');
      assert.deepEqual((await api('GET', '/api/environment/templates')).json.templates.filter((t) => ['plain', 'trips'].includes(t.id)).map((t) => [t.id, t.spaces, t.environment]), [['plain', 1, false], ['trips', 1, true]], 'nothing was deleted');
      // Move everything off them: then the deletes go through, and nothing falls back to anything.
      assert.equal((await api('PATCH', `/api/spaces/${made.json.space.id}`, { template: 'project' })).status, 200);
      assert.equal((await api('PATCH', `/api/spaces/${space2.json.space.id}`, { template: 'project' })).status, 200);
      const cleared = await api('PATCH', `/api/spaces/${space2.json.space.id}`, { template: null });
      assert.deepEqual([cleared.status, cleared.json.error], [400, 'Pick a template for the project.'], 'a space always has a template');
      assert.equal((await api('PATCH', '/api/settings', { template: 'travel' })).status, 200);
      assert.deepEqual(await api('DELETE', '/api/environment/templates/plain').then((r) => [r.status, r.json]), [200, { ok: true }]);
      assert.deepEqual(await api('DELETE', '/api/environment/templates/trips').then((r) => [r.status, r.json]), [200, { ok: true }]);
      assert.equal((await api('GET', `/api/spaces/${made.json.space.id}`)).json.space.template, 'project');
      const tab = (await api('GET', '/api/environment/template')).json;
      assert.deepEqual([tab.template.id, tab.template.gone], ['travel', false]);
      assert.equal((await call(server, '', 'GET', '/api/branding')).json.words.space.one, 'trip');
      const app = JSON.parse(fs.readFileSync(path.join(single, 'app.json'), 'utf8'));
      assert.equal('templates' in app, false, 'none left');
      assert.deepEqual(await api('DELETE', '/api/environment/templates/trips').then((r) => r.status), 404);
    });

    await test('import and export: a file round trip; a hostile file refused; the cap on own templates', async () => {
      const file = (await api('GET', '/api/templates/travel/export'));
      assert.equal(file.status, 200, file.text);
      const imported = await api('POST', '/api/templates/import?id=from-file', file.json);
      assert.equal(imported.status, 201, imported.text);
      assert.deepEqual([imported.json.template.source, imported.json.template.version, imported.json.template.copiedFrom], ['own', templates.get('travel').version, null]);
      const theme = await api('POST', '/api/templates/import?id=themed', { ...file.json, theme: { name: 'x' } });
      assert.deepEqual([theme.status, theme.json.error.slice(0, 32)], [400, '"theme" is not a template field;']);
      const badLayout = { ...file.json, workspace: { shared: [{ name: 'Main', shape: 'one', areas: ['zzz'] }] } };
      for (const url of ['/api/templates/import', '/api/templates/import?id=layoutcopy']) {
        const refused = await api('POST', url, badLayout);
        assert.equal(refused.status, 400, `${url}: ${refused.text}`);
        assert.deepEqual([refused.json.problems.length, refused.json.parts.length, refused.json.parts.includes('workspace')], [refused.json.parts.length, refused.json.problems.length, true], `${url}: problems and parts line up, the layout one filed under workspace`);
      }
      const proto = await call(server, '', 'POST', '/api/templates/import', { cookie: admin, raw: `{"format":"template","formatVersion":1,"id":"p1","name":"P","description":"P.","modules":{"chat":{}},"__proto__":{"x":1}}`, type: 'text/plain' });
      assert.deepEqual([proto.status, proto.json.error], [400, 'A template can\'t hold a key called "__proto__".']);
      for (let i = 0; i < 19; i += 1) assert.equal((await api('POST', '/api/environment/templates', { from: 'project', id: `t${i}`, name: `T ${i}` })).status, 201);
      const over = await api('POST', '/api/environment/templates', { from: 'project', id: 'one-more', name: 'One more' });
      assert.deepEqual([over.status, over.json.error], [409, 'This environment has 20 templates of its own, the most it can keep; delete one first.']);
    });

    await test('a stored template is checked again on every read: one hand-edited or restored into app.json is left out, with a log line', async () => {
      await server.stop();
      const file = path.join(single, 'app.json');
      const app = JSON.parse(fs.readFileSync(file, 'utf8'));
      const good = { id: 'kept', name: 'Kept', description: 'Fine.', modules: { chat: {} }, version: 1 };
      app.templates = [good, { ...good, id: 'topped', name: 'Topped', version: 1000000 }, { ...good, id: 'huge', name: 'Huge', version: 9e15 }, { ...good, id: 'reach', name: 'Reach', modules: { chat: { permissions: { view: ['guest'] } } } }, { ...good, id: 'themed', name: 'Themed', theme: { name: 'x' } }, { ...good, id: 'travel', name: 'Fake travel' }];
      fs.writeFileSync(file, JSON.stringify(app));
      server = await startServer(single, { ADMIN_PASSWORD: 'admin-password-1' }); // no TEMPLATE: data made before keeps its template
      const again = cookieOf(await call(server, '', 'POST', '/api/login', { body: { login: 'admin', password: 'admin-password-1' } }));
      const list = (await call(server, '', 'GET', '/api/environment/templates', { cookie: again })).json.templates;
      assert.ok(list.some((t) => t.id === 'kept'));
      assert.deepEqual(list.filter((t) => ['reach', 'themed'].includes(t.id)), [], 'the bad ones are left out');
      assert.deepEqual(list.filter((t) => t.id === 'travel').map((t) => [t.source, t.name]), [['bundled', 'Travel']], 'nothing replaces a shipped template');
      assert.match(server.output(), /The template "reach" could not be read \(modules\.chat: a template sets only name, icon, settings, labels and starter\.\); it is left out\./);
      assert.match(server.output(), /The template "travel" is left out: another template already has that id\./);
      // Read again and again: each bad one is said once in the log, not on every read.
      for (let i = 0; i < 5; i += 1) await call(server, '', 'GET', '/api/environment/templates', { cookie: again });
      for (const id of ['reach', 'themed', 'huge']) assert.equal(server.output().split(`The template "${id}" could not be read`).length - 1, 1, `${id} logged once`);
      assert.match(server.output(), /The template "huge" could not be read \("version" must be a whole number from 1 to 1000000\.\)/);
      const topped = await call(server, '', 'PATCH', '/api/environment/templates/topped', { cookie: again, body: { name: 'Over' } });
      assert.deepEqual([topped.status, topped.json.error], [409, 'This template has reached its highest version; copy it to go on changing it.']);
      assert.equal((await call(server, '', 'DELETE', '/api/environment/templates/topped', { cookie: again })).status, 200);
      const tooNew = await call(server, '', 'POST', '/api/templates/import?id=too-new', { cookie: again, body: { ...(await call(server, '', 'GET', '/api/templates/travel/export', { cookie: again })).json, version: 9e15 } });
      assert.deepEqual([tooNew.status, tooNew.json.error], [400, '"version" must be a whole number from 1 to 1000000.']);
      await server.stop();
      server = await startServer(single, { ADMIN_PASSWORD: 'admin-password-1' });
      const fresh = cookieOf(await call(server, '', 'POST', '/api/login', { body: { login: 'admin', password: 'admin-password-1' } }));
      admin = fresh;
    });

    await test('who may: members and signed-out people are refused every template route', async () => {
      for (const [method, url] of [['GET', '/api/environment/templates'], ['POST', '/api/environment/templates'], ['PATCH', '/api/environment/templates/t1'], ['DELETE', '/api/environment/templates/t1'], ['POST', '/api/templates/import']]) {
        const r = await call(server, '', method, url, { body: method === 'GET' ? undefined : {} });
        assert.equal(r.status, 401, `${method} ${url}`);
      }
    });
    await server.stop();
    server = null;

    // plan-template-modules.md, decision 5: a fresh single install needs a template; made data keeps the one it has.
    await test('a single install on fresh data with no TEMPLATE does not start and lists the templates, as an unknown TEMPLATE does; data made before starts without it', async () => {
      const run = (dataDir, extra) => spawnSync(process.execPath, [path.join(ROOT, 'server', 'index.js')], { cwd: ROOT, encoding: 'utf8', timeout: 30000, env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret', ADMIN_PASSWORD: 'admin-password-1', ...extra } });
      const nothing = path.join(base, 'single-nothing');
      const none = run(nothing, {});
      assert.equal(none.status, 1, 'it stops, with a failing exit code');
      assert.match(none.stderr, /TEMPLATE is not set, and a new install needs a template; the templates are games, learning, mentoring, project, school, social, travel\. Set one of those\./);
      assert.equal(fs.existsSync(path.join(nothing, 'app.json')), false, 'nothing was made');
      const blank = run(nothing, { TEMPLATE: '  ' });
      assert.equal(blank.status, 1, 'blank is not set');
      const unknown = run(nothing, { TEMPLATE: 'nope' });
      assert.equal(unknown.status, 1);
      assert.match(unknown.stderr, /TEMPLATE=nope is not a template this server has; the templates are games, learning, mentoring, project, school, social, travel\./);
      const old = await startServer(single, { ADMIN_PASSWORD: 'admin-password-1' });
      assert.equal(old.port > 0, true, 'data made before starts with no TEMPLATE');
      await old.stop();
    });
  }

  const hosted = path.join(base, 'hosted');
  const hostedEnv = { BASE_DOMAIN: 'localhost', ADMIN_LOGIN: 'boss', ADMIN_PASSWORD: 'host-password-1' };
  let console_ = null;
  const readHost = () => JSON.parse(fs.readFileSync(path.join(hosted, 'host.json'), 'utf8'));
  const travelRow = () => (console_('GET', '/api/host/templates')).then((r) => r.json.templates.find((t) => t.id === 'travel'));
  async function boot(dir, env) {
    server = await startServer(dir, env);
  }
  async function restartHost(mutate) {
    await server.stop();
    if (mutate) mutate();
    await boot(hosted, hostedEnv);
    const host = cookieOf(await call(server, 'admin', 'POST', '/api/host/login', { body: { login: 'boss', password: 'host-password-1' } }));
    console_ = (method, url, body) => call(server, 'admin', method, url, { cookie: host, body });
  }
  await boot(hosted, hostedEnv);
  {
    const host = cookieOf(await call(server, 'admin', 'POST', '/api/host/login', { body: { login: 'boss', password: 'host-password-1' } }));
    console_ = (method, url, body) => call(server, 'admin', method, url, { cookie: host, body });
  }

  await test('the console\'s template answer carries cantOpen from the modules\' own defaults (plan-layout-picker.md, decision 17)', async () => {
    const got = await console_('GET', '/api/host/templates/travel');
    assert.equal(got.status, 200);
    const cant = got.json.cantOpen;
    assert.equal(typeof cant, 'object');
    const ids = Object.keys(got.json.template.modules);
    for (const [id, v] of Object.entries(cant)) {
      assert.ok(ids.includes(id) && !['chat', 'conference'].includes(id), id);
      assert.ok((Array.isArray(v.roles) && v.roles.length > 0 && !('owner' in v)) || v.off === true, JSON.stringify(v));
    }
    const vault = JSON.parse(fs.readFileSync(path.join(ROOT, 'modules', 'vault', 'module.json'), 'utf8'));
    const read = vault.permissions.find((p) => p.key === vault.access.read);
    assert.deepEqual(cant.vault?.roles || [], ['moderator', 'member', 'guest'].filter((r) => r === 'guest' || !read.default?.[r]), 'vault, from its manifest defaults; a library never opens for a guest');
  });

  await test('an edit that fails the checks is refused, and nothing is stored', async () => {
    const shipped = await console_('GET', '/api/host/templates/travel');
    const bad = await console_('PATCH', '/api/host/templates/travel', { modules: { travel: {} } });
    assert.deepEqual([bad.status, bad.json.error], [400, 'modules: "chat" must be listed; Chat can\'t be switched off yet.']);
    assert.ok(Array.isArray(bad.json.problems) && bad.json.problems.length >= 1);
    assert.equal(readHost().bundledEdits.some((r) => r.id === 'travel'), false);
    assert.equal((await console_('GET', '/api/host/templates/travel')).json.template.name, shipped.json.template.name);
  });

  await test('the first edit of a bundled template raises the version, keeps the id, and reaches environments at once', async () => {
    const shipped = (await console_('GET', '/api/host/templates/travel')).json.template;
    assert.equal((await console_('POST', '/api/host/environments', { slug: 'out', name: 'Out', template: 'travel', owner: { login: 'owner', password: 'owner-password-1' } })).status, 201);
    await waitForOutput(server, '[out] Applied the "travel" template');
    assert.equal((await call(server, 'out', 'GET', '/api/branding')).json.words.space.one, 'trip');
    assert.deepEqual((await call(server, 'out', 'GET', '/api/branding')).json.words.home, { one: 'Trips', many: 'Trips', a: 'a Trips' }, 'branding\'s home, from the template\'s space word');
    const edited = await console_('PATCH', '/api/host/templates/travel', { words: { space: { one: 'journey', many: 'journeys' } }, reactions: [{ id: 'ship', glyph: '\u{1F680}', label: 'Ship it' }] });
    assert.deepEqual([edited.status, edited.json.template.id, edited.json.template.version, edited.json.template.edited, edited.json.template.source], [200, 'travel', shipped.version + 1, true, 'bundled'], edited.text);
    assert.equal((await call(server, 'out', 'GET', '/api/branding')).json.words.space.one, 'journey', 'the new word, with no restart');
    const owner = cookieOf(await call(server, 'out', 'POST', '/api/login', { body: { login: 'owner', password: 'owner-password-1' } }));
    const tab = await call(server, 'out', 'GET', '/api/environment/template', { cookie: owner });
    assert.equal(tab.json.template.offerOpen, false, 'nothing the edit changed is applied once: the added reaction is live');
    assert.equal((await call(server, 'out', 'GET', '/api/branding')).json.reactions.some((r) => r.id === 'ship'), true, 'the template\'s added reaction is in the tray at once');
  });

  await test('an environment is made from a template: none, or one the server does not have, is 400 "Pick a template."; there is no Default to edit, hide or delete; a copy lists the template\'s modules; ids unique across every environment', async () => {
    for (const body of [{}, { template: null }, { template: '' }, { template: 'default' }, { template: 'nope' }, { template: 7 }, { template: ['travel'] }]) {
      const made = await console_('POST', '/api/host/environments', { slug: 'nothing', name: 'Nothing', ...body });
      const typed = typeof body.template === 'number' || Array.isArray(body.template); // not an id at all: told how a template is named
      assert.deepEqual([made.status, made.json.error], [400, typed ? 'A template is named by its id, such as games.' : 'Pick a template.'], JSON.stringify(body));
    }
    assert.equal((await console_('GET', '/api/host/environments')).json.environments.some((e) => e.slug === 'nothing'), false, 'nothing was made');
    for (const body of [{ name: 'Mine' }, { hidden: true }, {}]) {
      assert.deepEqual(await console_('PATCH', '/api/host/templates/default', body).then((r) => [r.status, r.json]), [404, { error: 'There is no template called default.' }], JSON.stringify(body));
    }
    assert.deepEqual(await console_('DELETE', '/api/host/templates/default').then((r) => [r.status, r.json]), [404, { error: 'There is no template called default.' }]);
    assert.equal(readHost().bundledEdits.some((r) => r.id === 'default'), false, 'nothing stored');
    const copy = await console_('POST', '/api/host/templates/travel/duplicate', { id: 'everything', name: 'Everything' });
    assert.equal(copy.status, 201, copy.text);
    assert.deepEqual(Object.keys(copy.json.template.modules), Object.keys((await console_('GET', '/api/host/templates/travel')).json.template.modules), 'the modules the template lists, by id');
    const extra = await console_('POST', '/api/host/templates/travel/duplicate', { id: 'x9', name: 'X', words: {} });
    assert.deepEqual([extra.status, extra.json.error], [400, 'A copy takes only an id and a name; "words" is not one of them.']);
    // An owner's own template in one environment: the host can't make another with its id, and another environment never sees it.
    const owner = cookieOf(await call(server, 'out', 'POST', '/api/login', { body: { login: 'owner', password: 'owner-password-1' } }));
    const own = await call(server, 'out', 'POST', '/api/environment/templates', { cookie: owner, body: { from: 'travel', id: 'outings', name: 'Outings' } });
    assert.equal(own.status, 201, own.text);
    assert.deepEqual(await console_('POST', '/api/host/templates/travel/duplicate', { id: 'outings', name: 'Outings' }).then((r) => [r.status, r.json.error]), [409, 'There is already a template called outings, in Out.']);
    assert.deepEqual(await console_('POST', '/api/host/templates', { id: 'outings', name: 'Outings', description: 'Taken.', modules: { chat: {} } }).then((r) => [r.status, r.json.error]), [409, 'There is already a template called outings, in Out.']);
    assert.equal((await console_('GET', '/api/host/templates')).json.templates.some((t) => t.id === 'outings'), false, 'the host\'s list is the host\'s');
    assert.equal((await call(server, 'out', 'POST', '/api/environment/templates', { cookie: owner, body: { from: 'travel', id: 'everything', name: 'Taken' } })).status, 409, 'an owner can\'t take a host template\'s id');
    // The owner sees the host's templates and may copy them, never edit them.
    assert.deepEqual(await call(server, 'out', 'PATCH', '/api/environment/templates/everything', { cookie: owner, body: { name: 'Mine' } }).then((r) => [r.status, r.json.error]), [403, 'Shipped templates stay as they are; copy one to change it.']);
    assert.equal((await call(server, 'out', 'POST', '/api/environment/templates', { cookie: owner, body: { from: 'everything', id: 'all-mine', name: 'All mine' } })).status, 201);
    assert.equal((await call(server, 'out', 'DELETE', '/api/environment/templates/all-mine', { cookie: owner })).status, 200);
    assert.equal((await call(server, 'out', 'DELETE', '/api/environment/templates/outings', { cookie: owner })).status, 200);
    assert.equal((await console_('DELETE', '/api/host/templates/everything')).status, 200);
    // A template the host hid is no template at all to an owner who does not use it: 404 on every route, delete included.
    assert.equal((await console_('POST', '/api/host/templates/travel/duplicate', { id: 'secret-plan', name: 'Secret plan' })).status, 201);
    assert.equal((await console_('PATCH', '/api/host/templates/secret-plan', { hidden: true })).status, 200);
    for (const [method, url, body] of [['GET', '/api/environment/templates/secret-plan'], ['PATCH', '/api/environment/templates/secret-plan', { name: 'x' }], ['DELETE', '/api/environment/templates/secret-plan'], ['GET', '/api/templates/secret-plan/export']]) {
      assert.deepEqual(await call(server, 'out', method, url, { cookie: owner, body }).then((r) => [r.status, r.json]), [404, { error: 'There is no template called secret-plan.' }], `${method} ${url}`);
    }
    assert.equal((await console_('DELETE', '/api/host/templates/secret-plan')).status, 200);
    // A host template body with an unknown or old field is refused, never dropped.
    const old = await console_('POST', '/api/host/templates', { id: 'old-shape', name: 'Old', description: 'Old.', modules: { chat: {} }, verbs: { enter: 'Board' } });
    assert.deepEqual([old.status, old.json.error.slice(0, 32)], [400, '"verbs" is not a template field;']);
  });

  await test('duplicate makes a host template at version 1 from the template in use; a taken id is refused', async () => {
    const before = (await travelRow()).version;
    const copy = await console_('POST', '/api/host/templates/travel/duplicate', { id: 'day-trips', name: 'Day trips' });
    assert.equal(copy.status, 201, copy.text);
    assert.deepEqual([copy.json.template.source, copy.json.template.version, copy.json.template.hidden, copy.json.template.id, copy.json.template.name], ['host', 1, false, 'day-trips', 'Day trips']);
    assert.deepEqual(copy.json.template.words, { space: { one: 'journey', many: 'journeys' } });
    assert.ok('whiteboard' in copy.json.template.modules);
    assert.equal((await travelRow()).version, before, 'the original is unchanged');
    const again = await console_('POST', '/api/host/templates/day-trips/duplicate', { id: 'day-trips-2', name: 'Day trips two' });
    assert.equal(again.status, 201, again.text);
    assert.deepEqual([again.json.template.version, again.json.template.words, again.json.template.modules], [1, copy.json.template.words, copy.json.template.modules]);
    assert.deepEqual(await console_('POST', '/api/host/templates/travel/duplicate', { id: 'day-trips', name: 'Taken' }).then((r) => [r.status, r.json.error]), [409, 'There is already a template called day-trips.']);
    const renamed = await console_('PATCH', '/api/host/templates/day-trips', { name: 'Day trips edited' });
    assert.deepEqual([renamed.status, renamed.json.template.version, renamed.json.template.name], [200, 2, 'Day trips edited']);
    assert.equal((await travelRow()).name, 'Travel');
  });

  await test('a space\'s own template (hosted): a host template a space names cannot be deleted, and usedBySpaces counts it', async () => {
    const owner = cookieOf(await call(server, 'out', 'POST', '/api/login', { body: { login: 'owner', password: 'owner-password-1' } }));
    const row = async () => (await console_('GET', '/api/host/templates')).json.templates.find((t) => t.id === 'day-trips-2');
    assert.equal((await row()).usedBySpaces, 0);
    const made = await call(server, 'out', 'POST', '/api/spaces', { cookie: owner, body: { name: 'Own words', template: 'day-trips-2' } });
    assert.equal(made.status, 200, made.text);
    assert.equal((await row()).usedBySpaces, 1);
    assert.deepEqual((await row()).usedBy, [], 'no environment is made from it');
    const refused = await console_('DELETE', '/api/host/templates/day-trips-2');
    assert.equal(refused.status, 409);
    assert.match(refused.json.error, /^Environments or spaces use this template: .+\. Hide it instead\.$/);
    const read = await call(server, 'out', 'GET', `/api/spaces/${made.json.space.id}`, { cookie: owner });
    assert.equal(read.json.space.template, 'day-trips-2');
    assert.equal(read.json.look.words.space.one, 'journey');
    // Another environment's own space is not counted against a template it did not choose, and moving it to another releases the template.
    assert.equal((await call(server, 'out', 'PATCH', `/api/spaces/${made.json.space.id}`, { cookie: owner, body: { template: 'travel' } })).status, 200);
    assert.equal((await row()).usedBySpaces, 0);
    assert.equal((await console_('DELETE', '/api/host/templates/day-trips-2')).status, 200);
    assert.equal((await console_('POST', '/api/host/templates/travel/duplicate', { id: 'day-trips-2', name: 'Day trips two' })).status, 201, 'put back for the checks after');
  });

  await test('an edited template exports as its fields alone, and imports under a new id as it was', async () => {
    const file = await console_('GET', '/api/host/templates/travel/export');
    assert.equal(file.status, 200, file.text);
    assert.equal('edited' in file.json, false);
    assert.deepEqual(file.json.words.space, { one: 'journey', many: 'journeys' });
    assert.ok('whiteboard' in file.json.modules);
    for (const url of ['/api/host/templates/import', '/api/host/templates/import?id=layoutcopy']) {
      const refused = await console_('POST', url, { ...file.json, workspace: { shared: [{ name: 'Main', shape: 'one', areas: ['zzz'] }] } });
      assert.equal(refused.status, 400, `${url}: ${refused.text}`);
      assert.deepEqual([refused.json.problems.length, refused.json.parts.length, refused.json.parts.includes('workspace')], [refused.json.parts.length, refused.json.problems.length, true], `${url}: parts line up`);
    }
    const imported = await console_('POST', '/api/host/templates/import?id=from-file', file.json);
    assert.equal(imported.status, 201, imported.text);
    assert.equal(imported.json.template.id, 'from-file');
    assert.deepEqual(imported.json.template.words.space, { one: 'journey', many: 'journeys' });
  });

  await test('hiding a bundled template takes it off the create list and does not raise the version', async () => {
    const version = (await travelRow()).version;
    assert.equal((await console_('PATCH', '/api/host/templates/travel', { hidden: true })).json.template.version, version);
    assert.equal((await call(server, 'admin', 'GET', '/api/product')).json.templates.some((t) => t.id === 'travel'), false);
    const choices = (await console_('GET', '/api/host/environments/out/template')).json.choices;
    assert.ok(choices.some((t) => t.id === 'travel'), 'the environment made from it still sees it');
    assert.equal((await call(server, 'out', 'GET', '/api/branding')).json.words.space.one, 'journey');
    assert.equal((await console_('PATCH', '/api/host/templates/travel', { hidden: false })).json.template.version, version);
  });

  await test('a bundled template cannot be deleted; reset is only for an edited bundled template', async () => {
    assert.deepEqual(await console_('DELETE', '/api/host/templates/travel').then((r) => [r.status, r.json]), [403, { error: "Bundled templates can't be deleted. Hide it instead." }]);
    assert.deepEqual(await console_('DELETE', '/api/host/templates/day-trips/edits').then((r) => [r.status, r.json]), [400, { error: 'Only a bundled template can be reset.' }]);
    assert.deepEqual(await console_('POST', '/api/host/templates/travel/update', { keep: 'later' }).then((r) => [r.status, r.json]), [400, { error: 'keep must be shipped or mine.' }]);
    assert.deepEqual(await console_('POST', '/api/host/templates/travel/update', { keep: 'mine' }).then((r) => [r.status, r.json.error]), [409, 'There is no update to review for Travel.']);
    assert.equal((await console_('POST', '/api/host/templates/no-such/duplicate', { id: 'n', name: 'N' })).status, 404);
  });

  await test('reset brings the shipped template back and the version still rises', async () => {
    const before = (await travelRow()).version;
    const reset = await console_('DELETE', '/api/host/templates/travel/edits');
    assert.equal(reset.status, 200, reset.text);
    assert.equal(reset.json.template.edited, false);
    assert.equal(reset.json.template.version, before + 1);
    assert.notEqual(reset.json.template.version, 1, 'never back to the shipped number');
    assert.equal(reset.json.template.name, 'Travel');
    assert.equal((await call(server, 'out', 'GET', '/api/branding')).json.words.space.one, 'trip');
    assert.deepEqual(await console_('DELETE', '/api/host/templates/travel/edits').then((r) => [r.status, r.json.error]), [409, 'Travel has no edits to reset.']);
  });

  await test('a shipped change with no edits raises the version at start and opens no notice', async () => {
    const before = (await travelRow()).version;
    await restartHost(() => {
      const data = readHost();
      const row = data.bundledEdits.find((r) => r.id === 'travel');
      row.base.fingerprint = 'stale-fingerprint';
      data.bundledEdits.push({ id: 'retired', template: { id: 'retired', name: 'Retired', description: 'Gone.', modules: { chat: {} } }, version: 2, base: { version: 1, fingerprint: 'x', whole: 'y' }, hidden: false, updatedAt: '2026-09-26T00:00:00.000Z' });
      fs.writeFileSync(path.join(hosted, 'host.json'), JSON.stringify(data, null, 2));
    });
    assert.ok(server.output().includes('The bundled template "retired" is no longer shipped; its edits are left unused.'));
    const row = await travelRow();
    assert.deepEqual([row.version, row.edited, row.update, row.name], [before + 1, false, null, 'Travel']);
    assert.equal((await console_('GET', '/api/host/templates')).json.templates.some((t) => t.id === 'retired'), false);
  });

  await test('a shipped change with edits keeps them and opens the notice; keep mine, then take the new version', async () => {
    const edited = await console_('PATCH', '/api/host/templates/travel', { name: 'Journeys', words: { space: { one: 'journey', many: 'journeys' } } });
    assert.equal(edited.json.template.edited, true);
    const version = edited.json.template.version;
    await restartHost(() => {
      const data = readHost();
      data.bundledEdits.find((r) => r.id === 'travel').base.whole = 'stale-whole';
      fs.writeFileSync(path.join(hosted, 'host.json'), JSON.stringify(data, null, 2));
    });
    let row = await travelRow();
    assert.deepEqual([row.name, row.edited, row.version, row.update], ['Journeys', true, version, { shippedVersion: travelRaw.version || 1 }]);
    const mine = await console_('POST', '/api/host/templates/travel/update', { keep: 'mine' });
    assert.deepEqual([mine.status, mine.json.template.version, mine.json.template.edited, mine.json.template.update, mine.json.template.name], [200, version, true, null, 'Journeys'], mine.text);
    await restartHost(() => {
      const data = readHost();
      data.bundledEdits.find((r) => r.id === 'travel').base.fingerprint = 'stale-fingerprint';
      fs.writeFileSync(path.join(hosted, 'host.json'), JSON.stringify(data, null, 2));
    });
    row = await travelRow();
    assert.deepEqual([row.update, row.name, row.version], [{ shippedVersion: travelRaw.version || 1 }, 'Journeys', version]);
    const shipped = await console_('POST', '/api/host/templates/travel/update', { keep: 'shipped' });
    assert.equal(shipped.status, 200, shipped.text);
    assert.equal(shipped.json.template.edited, false);
    assert.equal(shipped.json.template.version, version + 1);
    assert.equal(shipped.json.template.name, 'Travel');
    assert.equal(shipped.json.template.update, null);
    assert.equal((await call(server, 'out', 'GET', '/api/branding')).json.words.space.one, 'trip');
  });

  await test('a shipped change to a live part only (phase icons): never-edited copy updates silently, an edited one gets the notice once, and nothing is applied again', async () => {
    // The shipped file as an older version had it: no phase icons. Only the whole-template fingerprint can tell; what is
    // applied once (modules, settings, space defaults, workspace, reactions, icon set) must be the same.
    const shipped = templates.get('travel');
    const old = { ...shipped, version: 5, phases: shipped.phases.map(({ icon, ...rest }) => rest) };
    assert.equal(templates.appliedOnceFingerprint(old), templates.appliedOnceFingerprint(shipped), 'icons on phases are not an applied-once part');
    assert.deepEqual(templates.partFingerprints(old), templates.partFingerprints(shipped));
    assert.notEqual(templates.wholeFingerprint(old), templates.wholeFingerprint(shipped), 'but the whole template differs');
    const base5 = { version: 5, fingerprint: templates.appliedOnceFingerprint(old), whole: templates.wholeFingerprint(old) };
    const owner = cookieOf(await call(server, 'out', 'POST', '/api/login', { body: { login: 'owner', password: 'owner-password-1' } }));
    const offerOpen = async () => (await call(server, 'out', 'GET', '/api/environment/template', { cookie: owner })).json.template.offerOpen;
    assert.equal(await offerOpen(), false, 'before');
    // Never edited: the host recorded version 5 as its base.
    const was = (await travelRow());
    assert.equal(was.edited, false);
    await restartHost(() => {
      const data = readHost();
      data.bundledEdits.find((r) => r.id === 'travel').base = base5;
      fs.writeFileSync(path.join(hosted, 'host.json'), JSON.stringify(data, null, 2));
    });
    let row = await travelRow();
    assert.deepEqual([row.edited, row.update, row.version], [false, null, was.version + 1], 'silent: the version rises, no notice');
    assert.deepEqual((await call(server, 'out', 'GET', '/api/branding')).json.phases.map((p) => p.icon), ['clipboard-list', 'ticket', 'suitcase-rolling', 'plane', 'camera']);
    const ownerAgain = cookieOf(await call(server, 'out', 'POST', '/api/login', { body: { login: 'owner', password: 'owner-password-1' } }));
    const tab = await call(server, 'out', 'GET', '/api/environment/template', { cookie: ownerAgain });
    assert.equal(tab.json.template.offerOpen, false, 'nothing applied once changed, so no offer to apply again');
    // Edited: the owner of the template keeps their edit and sees the notice once.
    const edited = await console_('PATCH', '/api/host/templates/travel', { name: 'Journeys' });
    assert.equal(edited.json.template.edited, true);
    await restartHost(() => {
      const data = readHost();
      data.bundledEdits.find((r) => r.id === 'travel').base = base5;
      fs.writeFileSync(path.join(hosted, 'host.json'), JSON.stringify(data, null, 2));
    });
    row = await travelRow();
    assert.deepEqual([row.name, row.edited, row.version, row.update], ['Journeys', true, edited.json.template.version, { shippedVersion: travelRaw.version }], 'the notice opens');
    const mine = await console_('POST', '/api/host/templates/travel/update', { keep: 'mine' });
    assert.deepEqual([mine.status, mine.json.template.update, mine.json.template.name], [200, null, 'Journeys'], 'once: keeping the edit closes it');
    await restartHost();
    assert.equal((await travelRow()).update, null, 'and it stays closed');
    await console_('DELETE', '/api/host/templates/travel/edits');
  });

  await server.stop();
  server = null;
  await test('a single install has none of the bundled-edit routes', async () => {
    const single = path.join(base, 'single');
    await boot(single, { TEMPLATE: 'project', ADMIN_PASSWORD: 'admin-password-1' });
    for (const [method, url] of [['GET', '/api/host/templates'], ['PATCH', '/api/host/templates/travel'], ['DELETE', '/api/host/templates/travel/edits'], ['POST', '/api/host/templates/travel/update'], ['POST', '/api/host/templates/travel/duplicate']]) {
      const res = await call(server, '', method, url, { body: method === 'GET' ? undefined : {} });
      assert.equal(res.status, 404, `${method} ${url} -> ${res.status} ${res.text}`);
    }
    await server.stop();
    server = null;
  });
  await test('an empty or blank PRODUCT_NAME is the default everywhere: branding answers what productName() gives, and the environment takes it as its name', async () => {
    const { productName } = require('../server/product-name.js');
    for (const [i, blank] of ['', '   '].entries()) {
      await boot(path.join(base, `blank-name-${i}`), { TEMPLATE: 'project', ADMIN_PASSWORD: 'admin-password-1', PRODUCT_NAME: blank });
      const saved = process.env.PRODUCT_NAME;
      process.env.PRODUCT_NAME = blank;
      const expected = productName();
      if (saved === undefined) delete process.env.PRODUCT_NAME; else process.env.PRODUCT_NAME = saved;
      const branding = (await call(server, '', 'GET', '/api/branding')).json;
      assert.ok(expected.trim(), 'productName() falls back to the default');
      assert.deepEqual([branding.productName, branding.environmentName], [expected, expected], JSON.stringify(blank));
      await server.stop();
      server = null;
    }
  });
} finally {
  if (server) await server.stop();
  fs.rmSync(base, { recursive: true, force: true });
}
if (failed) {
  console.error(`check-templates: ${failed} group${failed === 1 ? '' : 's'} failed`);
  process.exit(1);
}
console.log(`check-templates: OK (${n} groups, ${templates.list().length} template${templates.list().length === 1 ? '' : 's'})`);
process.exit(0);
