#!/usr/bin/env node
/*
 * check-pinned-workspaces.mjs -- Workspaces, the server half (documentation/plans/plan-templates-redesign.md, step 8;
 * decisions 8, 9 and 36):
 *   1. The Default Workspace is the template's. A space keeps no layout of its own, and what it starts with is read live from its template (store.layoutOf, `layout` on
 *      GET /api/modules/for-space and on a first visit); a template that is deleted or switched changes it at once.
 *   2. A new space's tab order and hide list are seeded from its template's `workspace.tabs` (an ordered
 *      list of { id, show }; the first shown row is the first tab, which opens first, plan-settings-cleanup.md decision 12; the environment's template when the space has none of
 *      its own), then the owner owns them.
 *   3. The pin rule. A Fixed Workspace the owner shows is pinned: `pinned` is true on the system layouts, and nobody
 *      hides it for themselves: there is no route for it (PATCH .../layouts/system/:id is gone, issue #1091; the favorite
 *      routes are gone, plan-workspaces.md decision 44), whoever asks; an old stored hide is dropped on read; the
 *      Workspace is always shown; the owner's own hide still wins; a pin survives a template switch and a deleted
 *      template; a guest has no layouts to hide.
 *   4. Last layout: a pinned-away (hidden by the owner) layout is passed over, the record stays, and it comes back.
 * Part 1 runs in-process; part 2 against throwaway servers.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { Store } = require('../server/store.js');
const templates = require('../server/templates.js');

let n = 0;
const same = (got, want, label) => { assert.deepEqual(got, want, label); n += 1; };
const ok = (cond, label) => { assert.ok(cond, label); n += 1; };
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `check-pinned-${name}-`));

// --- part 1: the store -----------------------------------------------------------------------------------------------
{
  const dir = tmp('store');
  const store = new Store(dir);
  // What server/index.js sets from the modules' declarations (a bare Store knows none): the workspaces a template that leaves one out hides.
  store.workspaceIds = () => ['calendar', 'maps', 'conference', 'whiteboard', 'documents', 'schedule', 'todo'];
  // A tab list: the ids in order, the `off` ones not shown. A row for a shared workspace of the template names it: { shared: <name> }.
  const rows = (ids, off = []) => ids.map((id) => (id.startsWith('@') ? { shared: id.slice(1), show: !off.includes(id) } : { id, show: !off.includes(id) }));
  const ALL = ['calendar', 'maps', 'conference', 'whiteboard', 'documents', 'schedule', 'todo'];
  const MAIN = { name: 'Main', shape: 'one', areas: [null] };
  // A list that leaves Projects (`schedule`) out: they follow last, hidden.
  const DOCS_FIRST = ['documents', '@Main', 'calendar', 'maps', 'conference', 'whiteboard'];
  const custom = {
    shows: templates.cleanTemplate({ id: 'shows', name: 'Shows', description: 'x', modules: { chat: {}, calendar: {} }, workspace: { shared: [{ name: 'Main', shape: 'two-equal', areas: ['calendar', null] }], tabs: rows(DOCS_FIRST, ['maps', 'conference', 'whiteboard']) } }),
    away: templates.cleanTemplate({ id: 'away', name: 'Away', description: 'x', modules: { chat: {} }, workspace: { shared: [MAIN], tabs: rows(['@Main', 'calendar']) } }),
    plain: templates.cleanTemplate({ id: 'plain', name: 'Plain', description: 'x', modules: { chat: {} } }),
    first: templates.cleanTemplate({ id: 'first', name: 'First', description: 'x', modules: { chat: {} }, workspace: { shared: [MAIN], tabs: rows(['conference', '@Main', 'calendar', 'maps', 'whiteboard', 'documents', 'schedule', 'todo']) } }),
    none: templates.cleanTemplate({ id: 'none', name: 'None', description: 'x', modules: { chat: {} }, workspace: { shared: [MAIN], tabs: rows(['@Main']) } }),
    two: templates.cleanTemplate({ id: 'two', name: 'Two', description: 'x', modules: { chat: {} }, workspace: { shared: [MAIN, { name: 'Second', shape: 'one', areas: [null], icon: 'star' }] } }),
  };
  store.templateById = (id) => custom[id] || templates.get(id) || null;
  const ids = (...names) => new Map(names.map((name, i) => [name, `lseed${i}00`]));
  const L1 = 'lseed000';
  const sharedOf = (spaceId) => store.layouts.sharedOf(spaceId).map((l) => [l.name, l.shape, l.areas, l.icon]);

  // The seed, pure: `shared` says the id each of the template's shared workspaces was given.
  same(store.workspaceSeed(undefined), { tabs: null }, 'nothing given: nothing seeded');
  same(store.workspaceSeed({}), { tabs: null }, 'an empty workspace: nothing seeded');
  same(store.workspaceSeed(custom.shows.workspace, ids('Main')), { tabs: { order: ['documents', L1, 'calendar', 'maps', 'conference', 'whiteboard', 'schedule', 'todo'], hide: ['maps', 'conference', 'whiteboard', 'schedule', 'todo'] } }, 'the list is the order, a shared workspace by its name, a row not shown is hidden, the first shown row opens first');
  same(store.workspaceSeed(custom.away.workspace, ids('Main')), { tabs: { order: [L1, 'calendar', 'maps', 'conference', 'whiteboard', 'documents', 'schedule', 'todo'], hide: ['maps', 'conference', 'whiteboard', 'documents', 'schedule', 'todo'] } }, 'a layout the list leaves out is hidden; the shared Workspace first opens first');
  same(store.workspaceSeed(custom.first.workspace, ids('Main')), { tabs: { order: ['conference', L1, 'calendar', 'maps', 'whiteboard', 'documents', 'schedule', 'todo'] } }, 'the Conference first: it opens first, every tab shown');
  same(store.workspaceSeed(custom.none.workspace, ids('Main')), { tabs: { order: [L1, 'calendar', 'maps', 'conference', 'whiteboard', 'documents', 'schedule', 'todo'], hide: ['calendar', 'maps', 'conference', 'whiteboard', 'documents', 'schedule', 'todo'] } }, 'only the shared Workspace: every other one hidden, and it opens first');
  same(store.workspaceSeed(custom.two.workspace, ids('Main', 'Second')), { tabs: { order: [L1, 'lseed100', ...ALL] } }, 'shared workspaces and no list: they come first, in the order given, every tab shown, the first opens first');
  same(store.workspaceSeed({ tabs: rows(ALL) }), { tabs: null }, 'every layout shown in the default order: no tabs stored, the first row opens first');
  same(store.workspaceSeed({ tabs: [{ id: 'calendar', show: false }, { id: 'nope', show: true }, { id: 'maps', show: true }, { id: 'maps', show: false }] }), { tabs: { hide: ['calendar', 'conference', 'whiteboard', 'documents', 'schedule', 'todo'] } }, 'a hidden first row is passed over, an unknown id and a repeat are dropped, the first shown row opens first');
  same(store.workspaceSeed({ tabs: [{ id: 'workspace', show: true }, { shared: 'Nope', show: true }, { id: 'calendar', show: true }] }, ids('Main')), { tabs: { hide: ['maps', 'conference', 'whiteboard', 'documents', 'schedule', 'todo', L1] } }, 'the old Workspace and a shared workspace the template does not have are no tabs');
  same(store.workspaceSeed({ show: ['calendar'], opensFirst: 'maps' }), { tabs: null }, 'show and opensFirst are no longer read');
  same(store.workspaceSeed('x'), { tabs: null }, 'not an object');

  // A new space: the template's shared workspaces are written for it, `by` whoever made it.
  const g = store.addSpace({ name: 'G', template: 'shows', creator: undefined });
  const gid = store.layouts.sharedOf(g.id)[0].id;
  same(sharedOf(g.id), [['Main', 'two-equal', ['calendar', null], undefined]], 'its shared workspace is written to the space');
  same([g.tabs, 'defaultLayout' in g], [{ order: ['documents', gid, 'calendar', 'maps', 'conference', 'whiteboard', 'schedule', 'todo'], hide: ['maps', 'conference', 'whiteboard', 'schedule', 'todo'] }, false], 'seeded from its own template, Documents first; no default is stored');
  ok(!('layout' in g) && !('opensWith' in g), 'no layout on the record');
  same(store.lookOf(g.id).workspace, custom.shows.workspace, 'lookOf carries the workspace');
  const two = store.addSpace({ name: 'Two', template: 'two' });
  same(sharedOf(two.id), [['Main', 'one', [null], undefined], ['Second', 'one', [null], 'star']], 'two shared workspaces, one with its icon');
  same(two.tabs.order.slice(0, 2), store.layouts.sharedOf(two.id).map((l) => l.id), 'they lead the order, so the first opens first');
  const plain = store.addSpace({ name: 'P', template: 'plain' });
  ok(!('tabs' in plain) && !('defaultLayout' in plain) && !store.layouts.sharedOf(plain.id).length, 'a template that gives none seeds nothing');

  // The owner owns them after: a template switch changes nothing of the tabs or the shared workspaces.
  const switched = store.updateSpace(g.id, { template: 'plain' });
  same([switched.tabs, sharedOf(g.id).length], [{ order: ['documents', gid, 'calendar', 'maps', 'conference', 'whiteboard', 'schedule', 'todo'], hide: ['maps', 'conference', 'whiteboard', 'schedule', 'todo'] }, 1], 'a template switch leaves the owner\'s tabs and shared workspaces');
  store.updateSpace(g.id, { template: 'shows' });
  custom.shows = { ...custom.shows, workspace: { ...custom.shows.workspace, shared: [{ name: 'Main', shape: 'one', areas: ['calendar'] }], tabs: rows(['calendar', 'maps', 'conference', 'whiteboard', 'documents', 'schedule', 'todo', '@Main'], ['calendar']) } };
  same([sharedOf(g.id)[0][1], store.spaceById(g.id).tabs.order[1]], ['two-equal', gid], 'an edited template is not re-seeded');
  delete custom.shows;
  store.templateById = (id) => custom[id] || templates.get(id) || null; // a new lookup, so the catalog is read again
  same([sharedOf(g.id).length, store.spaceById(g.id).tabs.order.includes(gid)], [1, true], 'a deleted template: the shared workspace and the tabs stay');

  // The environment's template seeds a space with none of its own.
  const env = new Store(tmp('env'));
  env.workspaceIds = store.workspaceIds;
  env.templateById = (id) => ({ shows: templates.cleanTemplate({ id: 'shows', name: 'Shows', description: 'x', modules: { chat: {} }, workspace: { tabs: rows(['calendar', '@Main', 'maps', 'conference', 'whiteboard', 'documents'], ['maps', 'conference', 'whiteboard', 'documents']), shared: [{ name: 'Main', shape: 'one', areas: [null] }] } }) }[id] || null);
  templates.useLive(env, env.templateById('shows'));
  const e = env.addSpace({ name: 'E' });
  const eid = env.layouts.sharedOf(e.id)[0].id;
  same([e.tabs, env.layouts.sharedOf(e.id).map((l) => l.name)], [{ order: ['calendar', eid, 'maps', 'conference', 'whiteboard', 'documents', 'schedule', 'todo'], hide: ['maps', 'conference', 'whiteboard', 'documents', 'schedule', 'todo'] }, ['Main']], 'the environment\'s template seeds a space with none of its own');
  // A space made by a person: `by` is their key.
  const made = store.addSpace({ name: 'By', template: 'two', creator: undefined });
  same(store.layouts.sharedOf(made.id).map((l) => l.by), [null, null], 'a space made by nobody: `by` is null');

  // A stray opensWith on a stored space is not read; the environment's settings take no layout or opensWith.
  ok(!('opensWith' in store.sanitizeSpace({ id: 'abcd', name: 'x', members: [], opensWith: ['chat'] })), 'a stray key on a stored space is not read');
  assert.throws(() => store.updateSettings({ spaceDefaults: { layout: { shape: 'one', areas: [null] } } }), (err) => /takes only profile/.test(err.message));
  n += 1;
}

// --- part 2: the routes ----------------------------------------------------------------------------------------------
const servers = [];
async function startServer(dir) {
  plainData(dir); // an environment with no template yet (a fresh install must name one), as these checks always started
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dir, ADMIN_PASSWORD: 'testpass1234', LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret' },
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
  srv.call = async (method, urlPath, { body, token } = {}) => {
    const headers = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers.authorization = `Bearer ${token}`;
    const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, text };
  };
  srv.expect = async (label, status, method, urlPath, options) => {
    const r = await srv.call(method, urlPath, options);
    assert.equal(r.status, status, `${label}: ${method} ${urlPath} answered ${r.status} ${r.text}`);
    n += 1;
    return r;
  };
  servers.push(srv);
  return srv;
}
const stop = (srv) => new Promise((resolve) => { if (srv.child.exitCode !== null) return resolve(); srv.child.once('exit', resolve); srv.child.kill('SIGTERM'); });

const dir = tmp('server');
try {
  let srv = await startServer(dir);
  let { call, expect } = srv;
  const admin = (await call('POST', '/api/login', { body: { login: 'admin', password: 'testpass1234' } })).json.token;
  for (const m of ['calendar', 'whiteboard', 'documents']) {
    await expect(`${m} installs`, 201, 'POST', `/api/modules/bundled/${m}/install`, { token: admin, body: {} });
    await expect(`${m} turns on`, 200, 'PATCH', `/api/modules/${m}`, { token: admin, body: { enabled: true } });
  }
  const mk = async (login) => (await expect(`make ${login}`, 201, 'POST', '/api/users', { token: admin, body: { login, displayName: login, role: 'member', password: 'memberpass1234' } })).json.user.key;
  const keys = { mod: await mk('mona'), member: await mk('mia'), other: await mk('otto') };
  // An owner's own template that shows two Fixed Workspaces and lists Documents first.
  await expect('copy a template', 201, 'POST', '/api/environment/templates', { token: admin, body: { from: 'project', id: 'mine', name: 'Mine' } });
  await expect('set its Default Workspace', 200, 'PATCH', '/api/environment/templates/mine', { token: admin, body: { workspace: { shared: [{ name: 'Main', shape: 'one', areas: ['calendar'] }], tabs: [{ id: 'documents', show: true }, { shared: 'Main', show: true }, { id: 'calendar', show: true }, { id: 'maps', show: false }, { id: 'conference', show: false }, { id: 'whiteboard', show: false }] } } });
  // The spaces without a template of their own start as the old Default did: its Workspace, then the modules' tabs (a copy of Project with the Default's workspace).
  await expect('copy a template for the others', 201, 'POST', '/api/environment/templates', { token: admin, body: { from: 'project', id: 'std', name: 'Standard' } });
  await expect('set its workspace', 200, 'PATCH', '/api/environment/templates/std', { token: admin, body: { workspace: { shared: [{ name: 'Workspace', shape: 'one', areas: [null] }], tabs: [{ shared: 'Workspace', show: true }, ...['calendar', 'maps', 'conference', 'whiteboard', 'documents', 'schedule'].map((id) => ({ id, show: true })), { id: 'todo', show: false }] } } });
  const A = (await expect('space A', 200, 'POST', '/api/spaces', { token: admin, body: { name: 'Alpha', members: [keys.mod, keys.member], template: 'mine' } })).json.space;
  const B = (await expect('space B', 200, 'POST', '/api/spaces', { token: admin, body: { name: 'Beta', members: [keys.mod, keys.member], template: 'std', starter: false } })).json.space;
  const C = (await expect('space C', 200, 'POST', '/api/spaces', { token: admin, body: { name: 'Gamma', members: [keys.member], template: 'std', starter: false } })).json.space;
  await expect('mona moderates Alpha', 200, 'PATCH', `/api/users/${keys.mod}/spaces/${A.id}`, { token: admin, body: { permissions: { moderator: true } } });
  await expect('mona moderates Beta', 200, 'PATCH', `/api/users/${keys.mod}/spaces/${B.id}`, { token: admin, body: { permissions: { moderator: true } } });
  const T = { admin };
  for (const [who, login] of [['mod', 'mona'], ['member', 'mia'], ['other', 'otto']]) T[who] = (await call('POST', '/api/login', { body: { login, password: 'memberpass1234' } })).json.token;
  const L = (id) => `/api/spaces/${id}/layouts`;
  const SYS = (id, layout) => `${L(id)}/system/${layout}`;
  const sysOf = async (id, token) => Object.fromEntries((await expect('read', 200, 'GET', L(id), { token })).json.system.map((l) => [l.id, l]));

  // -- 2. the seed, through the routes
  const sharedIdOf = async (id) => (await expect('read', 200, 'GET', L(id), { token: admin })).json.shared[0].id;
  const SA = await sharedIdOf(A.id);
  const SB = await sharedIdOf(B.id);
  // The template lists seven workspaces; the six modules that declare one since follow in id order, hidden.
  const NEW_SIX = ['budget', 'goals', 'invoices', 'polls', 'research', 'studyguide', 'timesheets', 'travel', 'vault'];
  // The template names six of the workspaces: the rest follow in id order, hidden.
  const LEFT_OUT = ['budget', 'goals', 'invoices', 'polls', 'research', 'schedule', 'studyguide', 'timesheets', 'todo', 'travel', 'vault'];
  same([A.tabs, 'defaultLayout' in A], [{ order: ['documents', SA, 'calendar', 'maps', 'conference', 'whiteboard', ...LEFT_OUT], hide: ['maps', 'conference', 'whiteboard', ...LEFT_OUT] }, false], 'the record the route answers carries the seed');
  same([B.tabs, 'defaultLayout' in B], [{ order: [SB, 'calendar', 'maps', 'conference', 'whiteboard', 'documents', 'schedule', 'todo', ...NEW_SIX], hide: ['todo', ...NEW_SIX] }, false], 'a space with no template and an environment on that template seeds its Workspace first (so it opens first) and the hidden To-do tab');
  let seen = await sysOf(A.id, T.member);
  same(Object.keys(seen), ['documents', 'calendar', 'conference', 'whiteboard'], 'the member lists what is on here, in the owner\'s order');
  same(Object.values(seen).map((l) => [l.id, l.shown, l.pinned, l.tab]), [['documents', true, true, true], ['calendar', true, true, true], ['conference', false, false, false], ['whiteboard', false, false, false]], 'shown ones are pinned and in the bar; hidden ones are neither');
  same((await expect('first visit', 200, 'GET', L(A.id), { token: T.member })).json.firstVisit, { layout: 'documents', opensOn: 'dashboard' }, 'opens first on the template\'s first tab');
  same((await expect('the bar', 200, 'GET', L(A.id), { token: T.member })).json.bar, ['documents', SA, 'calendar'], 'the bar: the shown ones in the template\'s order, its shared workspace among them');
  same((await expect('look', 200, 'GET', `/api/spaces/${A.id}/look`, { token: T.member })).json.look.workspace, { shared: [{ name: 'Main', shape: 'one', areas: ['calendar'] }], tabs: [{ id: 'documents', show: true }, { shared: 'Main', show: true }, { id: 'calendar', show: true }, { id: 'maps', show: false }, { id: 'conference', show: false }, { id: 'whiteboard', show: false }] }, 'look carries the Default Workspace');
  same((await expect('look of B', 200, 'GET', `/api/spaces/${B.id}/look`, { token: T.member })).json.look.workspace, { shared: [{ name: 'Workspace', shape: 'one', areas: [null] }], tabs: [{ shared: 'Workspace', show: true }, ...['calendar', 'maps', 'conference', 'whiteboard', 'documents', 'schedule', 'todo'].map((id) => ({ id, show: id !== 'todo' }))] }, 'the template\'s own shared workspace and tab list');
  // A layout is the template's, never the space's: the owner's request changes nothing, and no one else may send it.
  for (const [who, status] of [['admin', 200], ['mod', 403], ['member', 403], ['other', 404]]) {
    const r = await call('PATCH', `/api/spaces/${A.id}`, { token: T[who], body: { layout: { shape: 'one', areas: [null] } } });
    ok(r.status === status && !('layout' in (r.json.space || {})), `${who}: a layout sent to the space is not kept (${r.status} ${r.text})`);
  }

  // -- 3. the pin rule: every route a person has to hide a tab
  seen = await sysOf(B.id, T.member);
  same(Object.values(seen).map((l) => [l.id, l.pinned]), [['calendar', true], ['conference', true], ['whiteboard', true], ['documents', true]], 'with nothing hidden, every module workspace is pinned');
  // No route hides, renames or re-icons a tab for oneself (issue #1091), whoever asks.
  for (const [who, token] of [['member', T.member], ['mod', T.mod], ['admin', admin], ['nobody', undefined]]) {
    for (const id of ['calendar', 'documents']) {
      for (const body of [{ tab: false }, { name: 'Sneaky' }, { icon: 'couch' }]) {
        await expect(`${who} PATCHes ${id} ${JSON.stringify(body)}`, 404, 'PATCH', SYS(B.id, id), { token, body });
      }
    }
  }
  same((await sysOf(B.id, T.member)).calendar.name, 'Calendar', 'nothing changed');
  same((await sysOf(B.id, T.member)).calendar.pinned, true, 'and it is still pinned');
  const link = (await expect('guest link', 200, 'POST', `/api/spaces/${B.id}/guest-link`, { token: admin, body: {} })).json.space.guestToken;
  const asGuest = `?guest=${encodeURIComponent(link)}`;
  await expect('a guest hides one', 404, 'PATCH', `${SYS(B.id, 'calendar')}${asGuest}`, { body: { tab: false } });
  same((await expect('a guest reads', 200, 'GET', `${L(B.id)}${asGuest}`)).json.system, [], 'a guest has no layouts to hide');

  // The owner's own hide wins; showing it again pins it again.
  await expect('owner hides Documents', 200, 'PATCH', `/api/spaces/${B.id}`, { token: T.mod, body: { tabs: { hide: ['documents'] } } });
  same([(await sysOf(B.id, T.member)).documents.pinned, (await sysOf(B.id, T.member)).documents.tab], [false, false], 'hidden by the owner: not pinned, not in the bar');
  await expect('owner shows it again', 200, 'PATCH', `/api/spaces/${B.id}`, { token: T.mod, body: { tabs: null } });
  same((await sysOf(B.id, T.member)).documents.pinned, true, 'shown again, pinned again');

  // -- a first visit never opens a Fixed Workspace the owner hid: it opens the first tab in the bar
  await expect('owner puts Documents first', 200, 'PATCH', `/api/spaces/${B.id}`, { token: admin, body: { tabs: { order: ['documents'] } } });
  same((await expect('first visit', 200, 'GET', L(B.id), { token: T.member })).json.firstVisit.layout, 'documents', 'shown and first: it opens first');
  await expect('owner hides Documents', 200, 'PATCH', `/api/spaces/${B.id}`, { token: admin, body: { tabs: { order: ['documents'], hide: ['documents'] } } });
  const hiddenNow = (await expect('first visit', 200, 'GET', L(B.id), { token: T.member })).json;
  same([hiddenNow.firstVisit.layout === hiddenNow.bar[0], hiddenNow.bar.includes('documents')], [true, false], 'hidden: the first in the bar opens');
  same((await expect('for-space', 200, 'GET', `/api/modules/for-space?space=${B.id}`, { token: T.member })).json.firstVisit.layout, hiddenNow.bar[0], 'for-space says the same');
  await expect('owner clears them', 200, 'PATCH', `/api/spaces/${B.id}`, { token: admin, body: { tabs: null } });

  // -- the pin survives a template switch and a deleted template
  await expect('switch Alpha to another template', 200, 'PATCH', `/api/spaces/${A.id}`, { token: admin, body: { template: 'games' } });
  seen = await sysOf(A.id, T.member);
  same([seen.calendar.pinned, seen.documents.pinned, seen.conference.pinned], [true, true, false], 'a template switch keeps the owner\'s bar');
  await expect('switch back', 200, 'PATCH', `/api/spaces/${A.id}`, { token: admin, body: { template: 'mine' } });
  // A template a space reads can't be deleted (plan-template-modules.md, decision 6); once the space is on another, the owner's template goes and the bar stays.
  const refusedDelete = await expect('delete the template in use', 409, 'DELETE', '/api/environment/templates/mine', { token: admin });
  same(refusedDelete.json.error, 'This template is in use by Alpha. Pick another template there first.', 'the refusal names the space');
  await expect('switch Alpha away again', 200, 'PATCH', `/api/spaces/${A.id}`, { token: admin, body: { template: 'games' } });
  await expect('delete the template', 200, 'DELETE', '/api/environment/templates/mine', { token: admin });
  seen = await sysOf(A.id, T.member);
  same([seen.calendar.pinned, seen.documents.pinned, seen.conference.pinned, seen.conference.shown], [true, true, false, false], 'a deleted template keeps the owner\'s bar');
  same(await sharedIdOf(A.id), SA, 'and its shared workspace stays: a template is read only when a space is made');

  // -- 4. last layout (while the member remembers it, plan-settings-cleanup.md decision 13): a layout the owner hides is passed
  // over, kept, and comes back
  await expect('member remembers their last tab', 200, 'PUT', `/api/spaces/${B.id}/remember-last`, { token: T.member, body: { remember: true } });
  await expect('member sets last', 200, 'PUT', `/api/spaces/${B.id}/last-layout`, { token: T.member, body: { layout: 'whiteboard' } });
  same((await expect('read', 200, 'GET', L(B.id), { token: T.member })).json.last, 'whiteboard', 'restored while shown');
  await expect('owner hides it', 200, 'PATCH', `/api/spaces/${B.id}`, { token: admin, body: { tabs: { hide: ['whiteboard'] } } });
  ok(!('last' in (await expect('read', 200, 'GET', L(B.id), { token: T.member })).json), 'passed over while the owner hides it');
  await expect('owner shows it', 200, 'PATCH', `/api/spaces/${B.id}`, { token: admin, body: { tabs: null } });
  same((await expect('read', 200, 'GET', L(B.id), { token: T.member })).json.last, 'whiteboard', 'and back, the record never rewritten');

  // -- an old stored hide (the retired per-person `system` key) is dropped on read
  const layoutsFile = path.join(dir, 'layouts.json');
  await stop(srv);
  const file = JSON.parse(fs.readFileSync(layoutsFile, 'utf8'));
  file.spaces[B.id].system = { ...(file.spaces[B.id].system || {}), [keys.member]: { ...((file.spaces[B.id].system || {})[keys.member] || {}), documents: { tab: false } } };
  fs.writeFileSync(layoutsFile, JSON.stringify(file));
  srv = await startServer(dir);
  ({ call, expect } = srv);
  const T2 = {};
  for (const [who, login] of [['member', 'mia'], ['admin', 'admin']]) T2[who] = (await call('POST', '/api/login', { body: { login, password: login === 'admin' ? 'testpass1234' : 'memberpass1234' } })).json.token;
  seen = await sysOf(B.id, T2.member);
  same([seen.documents.tab, seen.documents.pinned, seen.documents.shown], [true, true, true], 'a stored hide of a pinned tab is ignored');
  await expect('another write', 200, 'PUT', `/api/spaces/${B.id}/last-layout`, { token: T2.member, body: { layout: 'calendar' } });
  ok(!('system' in JSON.parse(fs.readFileSync(layoutsFile, 'utf8')).spaces[B.id]), 'and the next save leaves it out');
  await expect('owner hides it', 200, 'PATCH', `/api/spaces/${B.id}`, { token: T2.admin, body: { tabs: { hide: ['documents'] } } });
  same((await sysOf(B.id, T2.member)).documents.tab, false, 'hidden by the owner: out of the bar');
  await expect('owner shows it', 200, 'PATCH', `/api/spaces/${B.id}`, { token: T2.admin, body: { tabs: null } });
  same((await sysOf(B.id, T2.member)).documents.tab, true, 'shown again: in the bar whatever was stored');
} finally {
  await Promise.all(servers.map(stop));
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(`check-pinned-workspaces: OK (${n} checks)`);
