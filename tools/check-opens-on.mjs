#!/usr/bin/env node
/*
 * check-opens-on.mjs -- what a project opens with, the server half (documentation/plans/plan-project-dashboard.md, "Decided: what a
 * project opens with", steps 1 and 2). Against a throwaway server, through the routes:
 *   1. The value. `opensOn` on a space is a workspace's id, "dashboard" or null (the template's); on a template it is "dashboard", a
 *      module's workspace (the Conference) or { shared: <name> }. Games, mentoring and social name the Conference; project, travel,
 *      learning and school name nothing, which reads as the Dashboard.
 *   2. The rules. Owners and the admin set it (200); a moderator, a member and an outsider may not (403); an id that is not a workspace
 *      of that space, a person's own workspace and anything that is not text are refused 400 with one sentence; null clears it.
 *   3. The read. The look carries the value in force (the space's, else the template's, else "dashboard"; a template's shared name is
 *      looked up in the space); firstVisit.opensOn is that, or "dashboard" when the named workspace is gone, hidden, off or not the
 *      person's to open, and works again when it is back. A guest is told none.
 *   4. The template editor takes the field and refuses one that names nothing in the template.
 * The Dashboard as someone's last place (PUT .../last-layout { dashboard: true }, GET .../layouts `lastDashboard`) has its own cases
 * here too; the stored shape is check-last-layout's.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0;
const same = (got, want, label) => { assert.deepEqual(got, want, label); n += 1; };
const ok = (cond, label) => { assert.ok(cond, label); n += 1; };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-opens-on-'));
plainData(dir);
const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
  cwd: ROOT,
  env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dir, ADMIN_PASSWORD: 'testpass1234', LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let out = '';
const stop = () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
try {
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${out}`)); }, 25000);
    const onData = (d) => { out += d; const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
  const call = async (method, urlPath, { body, token } = {}) => {
    const headers = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers.authorization = `Bearer ${token}`;
    const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, text };
  };
  const expect = async (label, status, method, urlPath, options) => {
    const r = await call(method, urlPath, options);
    assert.equal(r.status, status, `${label}: ${method} ${urlPath} answered ${r.status} ${r.text}`);
    n += 1;
    return r;
  };
  const admin = (await call('POST', '/api/login', { body: { login: 'admin', password: 'testpass1234' } })).json.token;
  for (const m of ['calendar', 'whiteboard', 'documents', 'schedule', 'todo']) {
    await expect(`${m} installs`, 201, 'POST', `/api/modules/bundled/${m}/install`, { token: admin, body: {} });
    await expect(`${m} turns on`, 200, 'PATCH', `/api/modules/${m}`, { token: admin, body: { enabled: true } });
  }
  const mk = async (login, role = 'member') => (await expect(`make ${login}`, 201, 'POST', '/api/users', { token: admin, body: { login, displayName: login, role, password: 'memberpass1234' } })).json.user.key;
  const keys = { mod: await mk('mona'), member: await mk('mia'), other: await mk('otto'), owner: await mk('olga', 'owner') };
  const G = (await expect('a games space', 200, 'POST', '/api/spaces', { token: admin, body: { name: 'Quest', members: [keys.mod, keys.member], template: 'games', starter: false } })).json.space;
  const P = (await expect('a project space', 200, 'POST', '/api/spaces', { token: admin, body: { name: 'Launch', members: [keys.mod, keys.member], template: 'project', starter: false } })).json.space;
  await expect('mona moderates Quest', 200, 'PATCH', `/api/users/${keys.mod}/spaces/${G.id}`, { token: admin, body: { permissions: { moderator: true } } });
  const T = { admin };
  for (const [who, login] of [['mod', 'mona'], ['member', 'mia'], ['other', 'otto'], ['owner', 'olga']]) T[who] = (await call('POST', '/api/login', { body: { login, password: 'memberpass1234' } })).json.token;
  const L = (id) => `/api/spaces/${id}/layouts`;
  const look = async (id, token = T.member, query = '') => (await expect('look', 200, 'GET', `/api/spaces/${id}/look${query}`, { token })).json.look;
  const visit = async (id, token = T.member) => (await expect('layouts', 200, 'GET', L(id), { token })).json.firstVisit;
  const patch = (id, body, token = T.admin) => call('PATCH', `/api/spaces/${id}`, { token, body });
  const REFUSED = 'Pick a workspace in this project, or the Dashboard.'; // the word is the environment's for a space

  // -- 1. the template's value, and the bundled ones
  same((await look(G.id)).opensOn, 'conference', 'a games space opens on the Conference, from its template');
  same((await visit(G.id)).opensOn, 'conference', 'and its first visit says so');
  same([(await look(P.id)).opensOn, (await visit(P.id)).opensOn], ['dashboard', 'dashboard'], 'a project space: nothing named, so the Dashboard');
  ok(!('opensOn' in (await expect('the record', 200, 'GET', `/api/spaces/${G.id}`, { token: T.admin })).json.space), 'nothing is stored on the space: it follows its template');
  same(Object.keys(await visit(P.id)).sort(), ['layout', 'opensOn'], 'a first visit is the workspace that is first and where entering lands');
  ok((await expect('the bar', 200, 'GET', L(G.id), { token: T.member })).json.bar.includes('conference'), 'the Conference is in the bar of a games space, so the named workspace can open');

  // -- 2. the rules
  const refusal = async (label, id, body, token, status, error) => {
    const r = await patch(id, body, token);
    same([label, r.status, r.json?.error], [label, status, error], label);
  };
  const lay = (await expect('a shared workspace', 201, 'POST', L(P.id), { token: T.admin, body: { shared: true, name: 'Desk', shape: 'one', areas: [null] } })).json.layout;
  for (const bad of ['nosuch', 'Conference', '', 7, true, [], {}, 'wabc234', 'x'.repeat(80), 'lzzzzzz']) {
    await refusal(`bad ${JSON.stringify(bad)}`, P.id, { opensOn: bad }, T.admin, 400, REFUSED);
  }
  ok(!('opensOn' in (await expect('still nothing', 200, 'GET', `/api/spaces/${P.id}`, { token: T.admin })).json.space), 'a refused value changes nothing');
  for (const [who, token, status] of [['a moderator', T.mod, 403], ['a member', T.member, 403], ['someone outside', T.other, 403]]) {
    const r = await patch(G.id, { opensOn: 'dashboard' }, token);
    ok(r.status === status || (who === 'someone outside' && r.status === 404), `${who} may not set it (${r.status})`);
    ok(typeof r.json?.error === 'string' && r.json.error.length > 0, `${who}: one plain sentence`);
  }
  ok(/ only$/.test((await patch(G.id, { opensOn: 'dashboard' }, T.mod)).json.error), 'a moderator gets the usual "owners only" refusal');
  same((await look(G.id)).opensOn, 'conference', 'and nothing changed');
  // An owner and the admin: a workspace, the Dashboard, null.
  same((await patch(P.id, { opensOn: 'conference' }, T.owner)).json.space.opensOn, 'conference', 'an owner names the Conference');
  same((await patch(P.id, { opensOn: lay.id }, T.admin)).json.space.opensOn, lay.id, 'the admin names a shared workspace');
  same((await patch(P.id, { opensOn: 'calendar' }, T.owner)).json.space.opensOn, 'calendar', 'a module workspace');
  same((await patch(P.id, { opensOn: 'dashboard' }, T.owner)).json.space.opensOn, 'dashboard', 'the Dashboard');
  const cleared = await patch(P.id, { opensOn: null }, T.owner);
  ok(cleared.status === 200 && !('opensOn' in cleared.json.space), 'null goes back to the template: the key is gone');
  // The order: the space's choice, then the template's, then the Dashboard.
  same((await look(G.id)).opensOn, 'conference', 'the template names the Conference');
  await patch(G.id, { opensOn: 'dashboard' });
  same([(await look(G.id)).opensOn, (await visit(G.id)).opensOn], ['dashboard', 'dashboard'], 'an owner of a games space who wants the Dashboard has a way to say so: it wins over the template');
  await patch(G.id, { opensOn: 'calendar' });
  same([(await look(G.id)).opensOn, (await visit(G.id)).opensOn], ['calendar', 'calendar'], 'a workspace that is not first');
  await patch(G.id, { opensOn: null });
  same((await look(G.id)).opensOn, 'conference', 'null: the template again');
  await patch(P.id, { opensOn: lay.id });
  same([(await look(P.id)).opensOn, (await visit(P.id)).opensOn], [lay.id, lay.id], 'a project opens on a shared workspace');

  // -- 3. the fallback: the named workspace is gone, hidden, off, or not this person's
  await expect('delete the shared workspace', 204, 'DELETE', `${L(P.id)}/${lay.id}`, { token: T.admin });
  same([(await look(P.id)).opensOn, (await visit(P.id)).opensOn], [lay.id, 'dashboard'], 'a workspace deleted: the look keeps the stored id, the first visit is the Dashboard');
  await patch(P.id, { opensOn: null });
  await patch(G.id, { opensOn: 'calendar' });
  const tabsOf = async (id) => (await expect('tabs', 200, 'GET', L(id), { token: T.admin })).json.tabs;
  const gTabs = await tabsOf(G.id);
  await expect('hide the Calendar', 200, 'PATCH', `/api/spaces/${G.id}`, { token: T.admin, body: { tabs: { order: gTabs.order, hide: [...new Set([...gTabs.hide, 'calendar'])] } } });
  same([(await look(G.id)).opensOn, (await visit(G.id)).opensOn], ['calendar', 'dashboard'], 'a hidden workspace: the Dashboard, and the choice is kept');
  await expect('show the Calendar', 200, 'PATCH', `/api/spaces/${G.id}`, { token: T.admin, body: { tabs: { order: gTabs.order, hide: gTabs.hide.filter((x) => x !== 'calendar') } } });
  same((await visit(G.id)).opensOn, 'calendar', 'shown again: it opens there again');
  await expect('turn the Calendar off', 200, 'PATCH', '/api/modules/calendar', { token: T.admin, body: { enabled: false } });
  same((await visit(G.id)).opensOn, 'dashboard', 'a module that is off: the Dashboard');
  await expect('turn the Calendar on', 200, 'PATCH', '/api/modules/calendar', { token: T.admin, body: { enabled: true } });
  same((await visit(G.id)).opensOn, 'calendar', 'and back on, it opens there again');
  await patch(G.id, { opensOn: null });

  // -- a guest is told none
  const link = (await expect('guest link', 200, 'POST', `/api/spaces/${G.id}/guest-link`, { token: T.admin, body: {} })).json.space.guestToken;
  await expect('allow guests', 200, 'PATCH', `/api/spaces/${G.id}`, { token: T.admin, body: { allowGuests: true } });
  const asGuest = (await expect('as a guest', 200, 'GET', `${L(G.id)}?guest=${encodeURIComponent(link)}`)).json;
  ok(!('opensOn' in asGuest.firstVisit), "a guest's first visit has no opensOn");
  ok(!('opensOn' in (await look(G.id, null, `?guest=${encodeURIComponent(link)}`))), "a guest's look has none");

  // -- 4. the template editor, and the shared name looked up in the space
  await expect('copy a template', 201, 'POST', '/api/environment/templates', { token: T.admin, body: { from: 'games', id: 'mine', name: 'Mine' } });
  same((await expect('read', 200, 'GET', '/api/environment/templates/mine', { token: T.admin })).json.template.opensOn, 'conference', 'a copy of Gaming opens on the Conference');
  const bad = await call('PATCH', '/api/environment/templates/mine', { token: T.admin, body: { opensOn: 'nosuch' } });
  same([bad.status, bad.json.error], [400, '"opensOn" must be "dashboard" or a workspace in this template.'], 'a template cannot open on what it does not have');
  same((await call('PATCH', '/api/environment/templates/mine', { token: T.admin, body: { opensOn: { shared: 'Nope' } } })).status, 400, 'nor on a shared workspace it does not have');
  same((await expect('by name', 200, 'PATCH', '/api/environment/templates/mine', { token: T.admin, body: { opensOn: { shared: 'Working view' } } })).json.template.opensOn, { shared: 'Working view' }, 'a shared workspace by its name');
  const M = (await expect('a space on it', 200, 'POST', '/api/spaces', { token: T.admin, body: { name: 'Mine', members: [keys.member], template: 'mine', starter: false } })).json.space;
  const working = (await expect('layouts', 200, 'GET', L(M.id), { token: T.admin })).json.shared.find((l) => l.name === 'Working view');
  same([(await look(M.id)).opensOn, (await visit(M.id)).opensOn], [working.id, working.id], "the template's shared name is looked up in the space: its id");
  await expect('rename it', 200, 'PUT', `${L(M.id)}/${working.id}`, { token: T.admin, body: { name: 'Late view' } });
  same([(await look(M.id)).opensOn, (await visit(M.id)).opensOn], ['dashboard', 'dashboard'], 'a workspace renamed there is not found: the Dashboard');
  await expect('the Dashboard', 200, 'PATCH', '/api/environment/templates/mine', { token: T.admin, body: { opensOn: 'dashboard' } });
  same((await visit(M.id)).opensOn, 'dashboard', 'a template change is read live by a space with no choice of its own');
  await expect('none', 200, 'PATCH', '/api/environment/templates/mine', { token: T.admin, body: { opensOn: null } });
  ok(!('opensOn' in (await expect('read', 200, 'GET', '/api/environment/templates/mine', { token: T.admin })).json.template), 'null removes it: absent reads as the Dashboard');
  await expect('the Conference', 200, 'PATCH', '/api/environment/templates/mine', { token: T.admin, body: { opensOn: 'conference' } });
  await patch(M.id, { opensOn: 'dashboard' });
  same((await visit(M.id)).opensOn, 'dashboard', 'a space with its own choice keeps it when the template changes');

  // -- 5. the Dashboard as someone's last place (step 2)
  const last = (id, body, token = T.member) => call('PUT', `/api/spaces/${id}/last-layout`, { token, body });
  const remember = (id, on, token = T.member) => expect('remember', 200, 'PUT', `/api/spaces/${id}/remember-last`, { token, body: { remember: on } });
  same([(await last(G.id, { dashboard: true })).status, (await last(G.id, { dashboard: true })).json.error], [409, 'Remembering the last tab is off.'], 'refused while remembering is off');
  same((await call('GET', L(G.id), { token: T.member })).json.lastDashboard, undefined, 'and not answered');
  await remember(G.id, true);
  same((await last(G.id, { layout: 'conference' })).json, { layout: 'conference' }, 'a workspace first');
  const dash = await last(G.id, { dashboard: true });
  same([dash.status, dash.json], [200, { dashboard: true }], 'the Dashboard as the last place');
  const after = (await expect('layouts', 200, 'GET', L(G.id), { token: T.member })).json;
  same([after.lastDashboard, after.last], [true, 'conference'], 'lastDashboard is answered beside last: the workspace stays for Continue');
  same(after.firstVisit.opensOn, 'conference', 'what the project opens on is still its own answer: the page applies the person\'s last place first');
  const file = JSON.parse(fs.readFileSync(path.join(dir, 'layouts.json'), 'utf8'));
  same(Object.keys(file.spaces[G.id].last[keys.member]).sort(), ['at', 'dashboard', 'layout'], 'stored beside the workspace, in layouts.json');
  const picked = (await last(G.id, { layout: 'calendar' }));
  same(picked.status, 200, 'a workspace picked after');
  same((await call('GET', L(G.id), { token: T.member })).json.lastDashboard, undefined, 'clears the Dashboard');
  await last(G.id, { dashboard: true });
  for (const [label, body, status, error] of [
    ['false', { dashboard: false }, 400, 'Send dashboard as true.'],
    ['text', { dashboard: 'yes' }, 400, 'Send dashboard as true.'],
    ['both', { dashboard: true, layout: 'calendar' }, 400, 'Send a layout or the Dashboard, not both.'],
  ]) { const r = await last(G.id, body); same([label, r.status, r.json.error], [label, status, error], `dashboard ${label}`); }
  same((await last(G.id, { layout: 'nosuch' })).status, 400, 'a layout that is not one is still refused');
  same((await call('PUT', `/api/spaces/${G.id}/last-layout`, { body: { dashboard: true } })).status, 401, 'nobody signed in: 401');
  await remember(G.id, false);
  same((await call('GET', L(G.id), { token: T.member })).json.lastDashboard, undefined, 'turning remembering off takes it');
  await remember(G.id, true);
  same((await call('GET', L(G.id), { token: T.member })).json.lastDashboard, undefined, 'and it does not come back');
  const guestLast = await call('PUT', `/api/spaces/${G.id}/last-layout?guest=${encodeURIComponent(link)}`, { body: { dashboard: true } });
  same(guestLast.status, 403, 'a guest has none: 403');
  ok(/always open the first tab/.test(guestLast.json.error), 'with its sentence');
  console.log(`check-opens-on: OK (${n} checks)`);
} finally {
  await stop();
  fs.rmSync(dir, { recursive: true, force: true });
}
