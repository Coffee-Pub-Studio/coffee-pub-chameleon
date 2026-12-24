#!/usr/bin/env node
/*
 * check-template-switch.mjs -- switching a template (plan-environment-templates.md, "Addendum: switching a template",
 * GitHub #59) and the Lobby kept for being together (plan-modules.md, "Addendum: the Lobby is for being together",
 * GitHub #63), against real servers on throwaway DATA_DIRs:
 *   - a single install: the start-up sync (To-do switched off in the Lobby only, its data kept, logged), "every space"
 *     leaving the Lobby out, the Calendar allowed there, the refusals with the module's display name and the Lobby's
 *     own name; an owner switching to travel (the words at once, the owner's own word and home icon kept, the offer),
 *     confirming part of the offer, 409s, switching to none (refused), the history, and a switched template never applied on a
 *     restart (a space's "AI off" kept across it);
 *   - a hosted server: the host switching an environment made with no template, the plan's refusal in the offer and
 *     recorded as skipped when confirmed, the console's list showing it;
 *   - the template's workspaces for the spaces that exist (plan-template-workspaces.md): the offer's `workspace` part (rows, "Already
 *     here", who differs, the cap's `full`, an empty workspace never a row), the confirm's `workspaces` and `replace` (add at the end,
 *     replace by name, tabs and default never written, every space reading the template and no other), the refusals, the notice, on
 *     the owner's route (two single installs) and the host's (a hosted one);
 *   - the notice of a changed template's tab list and the reset of the spaces (plan-template-tab-list.md, decisions 3, 4, 6 and 10): a change of
 *     the tab list alone opens the offer (the `tabs` part) and Adopt with nothing ticked changes nothing else; the offer's plain list of
 *     what changed and the spaces it could reset (20 named, the rest counted); the confirm's `resetSpaces` resets every space that reads the
 *     template and is behind it, after the modules are on, names one that can't be reset and resets the rest, writes `tabsFrom`, tells the
 *     others with the space open, leaves a space on another template alone; refusals (not true or false, a stale offer); on the owner's route
 *     and the host's
 *   - the enter verb (addendum 4) on both: the owner's own kept over a switched-to template's, null back to the
 *     template's or the default, a host template's verb live at once and never in the offer.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { waitForOutput } from './lib/wait.mjs';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Every shipped template names its own shared workspace (plan-template-modules.md, step 5): read from the template file, never written here.
const SHARED_OF = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', `${id}.json`), 'utf8')).workspace.shared[0];
const TRAVEL_SHARED = SHARED_OF('travel').name;
// A made-up product name for the servers this check starts, so a sentence that hard-codes the default fails here
// (plan-kind-names.md, The guard).
const PRODUCT = 'Testname';
let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try {
    await fn();
    n += 1;
  } catch (err) {
    failed += 1;
    console.error(`FAIL ${name}\n${err.stack || err}`);
  }
};
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
// A file from before the formats were named by kind (tools/fixtures/format-old/), found by its kind.
const OLD_DIR = path.join(ROOT, 'tools', 'fixtures', 'format-old');
const oldFiles = (kind) => fs.readdirSync(OLD_DIR).filter((f) => f.endsWith(`-${kind}.json`)).sort().map((f) => fs.readFileSync(path.join(OLD_DIR, f), 'utf8'));

async function startServer(dataDir, env = {}) {
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, PRODUCT_NAME: PRODUCT, LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${out}`)); }, 20000);
    const onData = () => { const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
  return { port, output: () => out, stop: () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); }) };
}

// One request, as `host` (a subdomain of localhost, or '' for 127.0.0.1 on a single install).
// `raw`: a body sent as it is, with `type` (a file's own text), instead of `body` as JSON.
function call(server, host, method, urlPath, { body, cookie, raw, type } = {}) {
  const payload = raw !== undefined ? Buffer.from(raw) : body === undefined ? null : Buffer.from(JSON.stringify(body));
  const headers = { host: host ? `${host}.localhost:${server.port}` : `127.0.0.1:${server.port}`, accept: 'application/json' };
  if (payload) { headers['content-type'] = raw !== undefined ? (type || 'text/plain') : 'application/json'; headers['content-length'] = payload.length; }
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

// A live stream (GET /api/live?space=...) read as it arrives, as `host` and `cookie`: { events, until(pred), close }.
function openLive(server, host, urlPath, cookie) {
  const events = [];
  const waiters = [];
  let req = null;
  const opened = new Promise((resolve, reject) => {
    req = http.request({ host: '127.0.0.1', port: server.port, method: 'GET', path: urlPath, headers: { host: host ? `${host}.localhost:${server.port}` : `127.0.0.1:${server.port}`, cookie, accept: 'text/event-stream' } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`the stream answered ${res.statusCode}`)); }
      let buf = '';
      res.on('data', (chunk) => {
        buf += chunk;
        let at;
        while ((at = buf.indexOf('\n\n')) >= 0) {
          const line = buf.slice(0, at).split('\n').find((l) => l.startsWith('data: '));
          buf = buf.slice(at + 2);
          if (!line) continue;
          events.push(JSON.parse(line.slice(6)));
          for (const w of [...waiters]) w();
        }
      });
      const stream = {
        events,
        close: () => req.destroy(),
        until: (pred, ms = 5000) => new Promise((ok, no) => {
          const look = () => { const e = events.find(pred); if (e) { clearTimeout(timer); waiters.splice(waiters.indexOf(look), 1); ok(e); } };
          const timer = setTimeout(() => { waiters.splice(waiters.indexOf(look), 1); no(new Error(`no such event; got ${JSON.stringify(events).slice(0, 800)}`)); }, ms);
          waiters.push(look);
          look();
        }),
      };
      stream.until((e) => e.type === 'ready').then(() => resolve(stream), reject);
    });
    req.on('error', () => {});
    req.end();
  });
  return opened;
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const noticesOf = (stream) => stream.events.filter((e) => e.type === 'workspace-changed');

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-template-switch-'));
let server = null;
try {
  // --- a single install ------------------------------------------------------------------------------------------
  const single = path.join(base, 'single');
  const env = { ADMIN_PASSWORD: 'admin-password-1' };
  plainData(single); // an environment with no template yet: nothing installed, no starter space
  server = await startServer(single, env);
  let cookie = cookieOf(await call(server, '', 'POST', '/api/login', { body: { login: 'admin', password: 'admin-password-1' } }));
  let as = (method, url, body) => call(server, '', method, url, { cookie, body });
  const side = (await as('POST', '/api/spaces', { name: 'Side' })).json.space.id;
  for (const id of ['todo', 'polls', 'calendar']) assert.equal((await as('POST', `/api/modules/bundled/${id}/install`)).status, 201, id);
  assert.equal((await as('PATCH', '/api/modules/todo', { enabled: true, spaces: [side] })).status, 200);
  assert.equal((await as('PATCH', '/api/modules/polls', { enabled: true, allSpaces: true })).status, 200);
  assert.equal((await as('PATCH', '/api/modules/calendar', { enabled: true, allSpaces: true })).status, 200);
  await server.stop();
  // To-do on in the Lobby as an older build allowed, with data there.
  const registryFile = path.join(single, 'modules', 'registry.json');
  const registry = readJson(registryFile);
  registry.modules.todo.spaces = ['lobby', side];
  fs.writeFileSync(registryFile, JSON.stringify(registry));
  const lobbyData = path.join(single, 'modules', 'todo', 'data', 'space-lobby.json');
  fs.mkdirSync(path.dirname(lobbyData), { recursive: true });
  fs.writeFileSync(lobbyData, JSON.stringify({ 'task:a': { value: { title: 'kept' }, version: 1, updatedAt: '2026-09-01T00:00:00.000Z', by: 'x' } }));
  server = await startServer(single, env);
  cookie = cookieOf(await call(server, '', 'POST', '/api/login', { body: { login: 'admin', password: 'admin-password-1' } }));
  as = (method, url, body) => call(server, '', method, url, { cookie, body });
  const lobbySentence = (name) => `${name} can't be turned on in Lobby, which is kept for chat, the call and a few modules made for it.`;

  await test('on start, nothing rewrites the stored spaces; To-do is in every space but the Lobby, its data kept', async () => {
    assert.deepEqual(readJson(registryFile).modules.todo.spaces, ['lobby', side], 'stored spaces left as they were');
    assert.deepEqual(readJson(registryFile).modules.todo.allSpaces, false);
    const ids = async (space) => (await as('GET', `/api/modules/for-space?space=${space}`)).json.modules.map((m) => m.id);
    assert.ok((await ids(side)).includes('todo'), 'in the space it was set for');
    assert.ok(!(await ids('lobby')).includes('todo'), 'not in the Lobby: it is not made for it');
    assert.ok(fs.existsSync(lobbyData), 'its Lobby data is kept');
  });

  await test('the Lobby lists only the modules made for it; every other space lists them all', async () => {
    const ids = async (space) => (await as('GET', `/api/modules/for-space?space=${space}`)).json.modules.map((m) => m.id).sort();
    assert.deepEqual(await ids('lobby'), ['calendar'], 'Polls in every space leaves the Lobby out; the Calendar is allowed');
    assert.deepEqual(await ids(side), ['calendar', 'polls', 'todo']);
    const lobbyModules = (await as('GET', '/api/modules/for-space?space=lobby')).json;
    assert.deepEqual(lobbyModules.builtin.map((b) => b.id), ['conference', 'chat'], 'chat and the conference are the built-ins, as before');
    // #237: each module and built-in carries its one-line description, in the environment's words, never a made-up one.
    assert.ok(lobbyModules.builtin.every((b) => typeof b.description === 'string' && b.description && !/[{}]/.test(b.description)), 'built-ins describe themselves, placeholders filled');
    const sideModules = (await as('GET', `/api/modules/for-space?space=${side}`)).json.modules;
    assert.ok(sideModules.every((m) => m.description === undefined || (typeof m.description === 'string' && m.description && !/[{}]/.test(m.description))), 'a module\'s description is its manifest\'s, filled, or absent');
    assert.ok(sideModules.some((m) => m.description), 'at least one bundled module is described');
    assert.equal('layout' in lobbyModules, false, 'no layout is sent: the template\'s Workspace is a shared workspace of the space now (plan-shared-workspaces.md)');
    assert.equal('opensWith' in lobbyModules, false, 'opensWith is gone');
    assert.equal((await as('GET', '/api/modules')).json.modules.find((m) => m.id === 'polls').lobby, false);
    assert.equal((await as('GET', '/api/modules')).json.modules.find((m) => m.id === 'calendar').lobby, true);
  });

  // What a space starts with is its template's (plan-templates-redesign.md, decision 8; plan-layout-picker.md, decision 12):
  // nobody sets it on the space, and GET /api/modules/for-space answers the template's layout.
  await test('a space\'s layout is the template\'s: never stored on the space, read live; no opensWith in any answer', async () => {
    const forSpace = async (id) => (await as('GET', `/api/modules/for-space?space=${id}`)).json;
    const stored = () => readJson(path.join(single, 'app.json')).spaces.find((s) => s.id === side);
    assert.equal('layout' in stored(), false, 'nothing is stored');
    assert.equal('layout' in (await as('GET', '/api/spaces')).json.spaces.find((s) => s.id === side), false, 'absent');
    const answer = await forSpace(side);
    assert.equal('layout' in answer, false, 'no layout is sent');
    assert.deepEqual(Object.keys(answer.firstVisit), ['layout', 'opensOn'], 'a first visit is the workspace that opens and where entering lands, and nothing else');
    assert.equal(answer.firstVisit.layout, 'calendar', 'a space made with no template has no Workspace of its own: its first tab opens');
    assert.equal('opensWith' in answer || 'opensWith' in answer.firstVisit, false);
    assert.equal((await as('PATCH', `/api/spaces/${side}`, { name: 'Renamed', layout: { shape: 'two-equal', areas: [null, null] } })).status, 200);
    assert.equal('layout' in stored(), false, 'a layout sent to the space is not kept');
    assert.equal((await as('PATCH', `/api/spaces/${side}`, { name: 'Side' })).status, 200);
    // Owner only to change the space; a member is refused before anything else, a member who moderates the space
    // gets the same sentence as the owner.
    const made = await as('POST', '/api/users', { login: 'opener', displayName: 'Opener', role: 'member', password: 'opener-password-1' });
    assert.equal(made.status, 201, made.text);
    const key = made.json.user.key;
    assert.equal((await as('PATCH', `/api/spaces/${side}`, { members: [key] })).status, 200);
    const member = cookieOf(await call(server, '', 'POST', '/api/login', { body: { login: 'opener', password: 'opener-password-1' } }));
    const asMember = (method, url, body) => call(server, '', method, url, { cookie: member, body });
    assert.deepEqual(await asMember('PATCH', `/api/spaces/${side}`, { layout: { shape: 'one', areas: [null] } }).then((x) => [x.status, x.json]), [403, { error: 'owners only' }], 'a member');
    assert.equal((await as('PATCH', `/api/users/${key}/spaces/${side}`, { permissions: { moderator: true } })).status, 200);
    assert.equal((await asMember('PATCH', `/api/spaces/${side}`, { layout: { shape: 'one', areas: [null] } })).status, 403, 'a member who moderates the space may not send it either');
    assert.equal('layout' in stored(), false, 'still nothing stored');
    const editor = await asMember('GET', '/api/environment/templates/travel');
    assert.equal(editor.status, 403, 'a member who moderates may not read the template editor');
    assert.equal('cantOpen' in (editor.json || {}), false, 'and gets no cantOpen');
    assert.equal((await asMember('PATCH', `/api/spaces/${side}`, { opensWith: ['chat'] })).status, 403, 'a moderator sending opensWith');
    assert.equal((await as('PATCH', `/api/spaces/${side}`, { opensWith: ['chat'] })).status, 200, 'the owner sending opensWith: ignored');
    assert.equal('opensWith' in stored(), false, 'and nothing stored');
    assert.deepEqual(await asMember('PATCH', `/api/spaces/${side}`, { name: 'Side 2' }).then((x) => [x.status, x.json]), [403, { error: 'owners only' }], 'the name is still the owners\'');
    assert.equal('layout' in (await asMember('GET', '/api/modules/for-space?space=lobby')).json, false, 'a member is sent no layout either');
    assert.equal((await as('DELETE', `/api/users/${key}`)).status, 200);
  });

  await test('a module not made for the Lobby is refused there with its display name and the Lobby\'s own name', async () => {
    assert.equal((await as('PATCH', '/api/modules/todo', { spaces: ['lobby', side], allSpaces: false })).status, 200, 'accepted and ignored');
    assert.deepEqual(readJson(registryFile).modules.todo.spaces, ['lobby', side], 'nothing changed');
    assert.equal((await as('PATCH', '/api/modules/polls', { displayName: 'Votes' })).status, 200);
    assert.equal((await as('PATCH', '/api/modules/polls', { spaces: ['lobby'] })).status, 200, 'accepted and ignored');
    assert.deepEqual(await as('GET', '/api/modules/todo/data?scope=space&space=lobby').then((r) => [r.status, r.json]), [404, { error: lobbySentence('To-do') }], 'its data there is shown nowhere');
    const page = await as('GET', '/modules/todo?space=lobby');
    assert.deepEqual([page.status, page.text], [404, lobbySentence('To-do')]);
    assert.equal((await as('PATCH', '/api/modules/calendar', { spaces: ['lobby'] })).status, 200, 'the Calendar may be');
    assert.equal((await as('GET', `/api/modules/todo/data?scope=space&space=${side}`)).status, 200, 'another space is as before');
  });

  await test('the module context names the space it is in, and has no phases until a template does', async () => {
    const envScope = await as('GET', '/api/modules/calendar/context?scope=environment');
    assert.equal(envScope.status, 200, envScope.text);
    assert.equal(envScope.json.space, null);
    assert.deepEqual(envScope.json.phases, []);
    const sideSpace = (await as('GET', '/api/spaces')).json.spaces.find((s) => s.id === side);
    const inSpace = await as('GET', `/api/modules/calendar/context?scope=space&space=${side}`);
    assert.equal(inSpace.status, 200, inSpace.text);
    assert.deepEqual(inSpace.json.space, { id: side, name: 'Side', createdAt: sideSpace.createdAt, phases: {}, budget: null, guestsSeeHidden: false });
    assert.deepEqual(inSpace.json.phases, []);
  });

  const words = async () => (await call(server, '', 'GET', '/api/branding')).json;
  await test('an owner switches to travel: the words at once, the owner\'s own word and home icon kept, and the offer', async () => {
    const icon = (await as('GET', '/api/settings')).json.settings.icons.at(-1).id;
    assert.equal((await as('PATCH', '/api/settings', { words: { member: { one: 'player', many: 'players' } }, homeIcon: icon })).status, 200);
    // The verbs are locked (plan-templates-redesign.md, decisions 5 and 32): the defaults, whatever the template.
    assert.deepEqual((await words()).verbs, { enter: 'Enter', layout: 'Layout' });
    assert.deepEqual(await as('PATCH', '/api/settings', { template: 'nope' }).then((r) => [r.status, r.json]), [400, { error: 'There is no template called nope.' }]);
    assert.deepEqual(await as('PATCH', '/api/settings', { template: 5 }).then((r) => [r.status, r.json]), [400, { error: 'A template is named by its id.' }]);
    const r = await as('PATCH', '/api/settings', { template: 'travel' });
    assert.equal(r.status, 200, r.text);
    assert.ok(r.json.settings, 'the settings, as before');
    assert.deepEqual([r.json.template.id, r.json.template.name, r.json.template.offerOpen, r.json.template.appliedAt], ['travel', 'Travel', true, null]);
    assert.deepEqual(r.json.offer.modules.map((m) => [m.id, m.allowed]), [['travel', true], ['maps', true], ['research', true], ['vault', true], ['assistant', true], ['budget', true], ['documents', true], ['weather', true], ['whiteboard', true]], 'the Calendar is on in every space already; the conference is on');
    assert.deepEqual(r.json.offer.lobby, { name: 'Lobby', description: 'Talk about your past trips and guide the trips of those around you.' });
    assert.deepEqual(r.json.offer.spaceDefaults, { profile: 'participants' });
    // The template's version, sent back with a confirm; Travel has no starter spaces to offer (check-starter: those that do).
    assert.deepEqual([r.json.offer.version, r.json.offer.starterSpaces], [JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', 'travel.json'), 'utf8')).version, []]);
    const b = await words();
    assert.deepEqual([b.words.space.one, b.words.member.one, b.homeIcon], ['trip', 'player', icon], 'the template\'s words at once; the owner\'s own still win');
    assert.deepEqual(b.verbs, { enter: 'Enter', layout: 'Layout' }, 'the verbs stay the defaults');
    assert.equal('verbs' in r.json.offer, false, 'never in the offer');
    assert.equal((await as('GET', '/api/modules')).json.modules.some((m) => m.id === 'travel'), false, 'nothing turned on before it is confirmed');
    const again = await as('PATCH', '/api/settings', { template: 'travel' });
    assert.deepEqual([again.status, again.json.template.offerOpen], [200, true], 'the same template: nothing changes');
    const view = (await as('GET', '/api/environment/template')).json;
    assert.deepEqual([view.template.id, view.template.source, view.offer.modules.length, view.choices.map((c) => c.id)], ['travel', 'bundled', 9, ['games', 'learning', 'mentoring', 'project', 'school', 'social', 'travel']]);
  });

  await test('switching to a template puts its phases on the module context at once, for the environment and for a space made after; one made before reads none', async () => {
    const inSpace = await as('GET', `/api/modules/calendar/context?scope=space&space=${side}`);
    assert.equal(inSpace.status, 200, inSpace.text);
    assert.equal(inSpace.json.space.name, 'Side');
    assert.deepEqual(inSpace.json.phases, [], 'Side was made when the environment had no template: it recorded none, and reads none');
    const later = (await as('POST', '/api/spaces', { name: 'Later' })).json.space;
    assert.equal(later.template, 'travel', "a space made now records the environment's template");
    const laterContext = await as('GET', `/api/modules/calendar/context?scope=space&space=${later.id}`);
    assert.deepEqual(laterContext.json.phases.map((p) => [p.id, Boolean(p.main)]), [['planning', false], ['booking', false], ['pre-trip', false], ['trip', true], ['post-trip', false]]);
    assert.equal((await as('DELETE', `/api/spaces/${later.id}`)).status < 300, true);
    const envScope = await as('GET', '/api/modules/calendar/context?scope=environment');
    assert.equal(envScope.json.space, null);
    assert.equal(envScope.json.phases.find((p) => p.main).id, 'trip');
  });

  let travelOffer = null;
  await test('confirming part of the offer turns on only that, in every space but the Lobby; then 409', async () => {
    assert.deepEqual(await as('POST', '/api/environment/template/apply', { modules: 'travel' }).then((r) => [r.status, r.json]), [400, { error: 'Name the modules to turn on as a list of their ids.' }]);
    // Every confirm names its offer (offerId and version, as the offer gave them).
    assert.deepEqual(await as('POST', '/api/environment/template/apply', { modules: ['travel'] }).then((r) => [r.status, r.json]), [400, { error: "Send the offer's offerId and version." }]);
    assert.equal((await as('GET', '/api/environment/template')).json.template.offerOpen, true, 'and the offer stays open');
    const { offerId, version } = (await as('GET', '/api/environment/template')).json.offer;
    travelOffer = { offerId, version };
    const r = await as('POST', '/api/environment/template/apply', { modules: ['travel', 'maps'], lobby: false, spaceDefaults: true, offerId, version });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual([r.json.template.offerOpen, typeof r.json.template.appliedAt, r.json.offer, r.json.template.skipped, r.json.made], [false, 'string', null, [], []]);
    const mods = Object.fromEntries((await as('GET', '/api/modules')).json.modules.map((m) => [m.id, m]));
    for (const id of ['travel', 'maps']) assert.deepEqual([id, mods[id].enabled, mods[id].allSpaces], [id, true, true]);
    assert.equal(mods.research, undefined, 'Research, not ticked, not installed');
    const lobby = (await as('GET', '/api/modules/for-space?space=lobby')).json.modules.map((m) => m.id);
    assert.deepEqual(lobby.sort(), ['calendar'], 'the Lobby keeps its own');
    assert.ok((await as('GET', `/api/modules/for-space?space=${side}`)).json.modules.some((m) => m.id === 'travel'));
    assert.equal((await as('GET', '/api/spaces')).json.spaces.find((s) => s.id === 'lobby').name, 'Lobby', 'the Lobby\'s name, not ticked, kept');
    assert.equal((await as('POST', '/api/spaces', { name: 'Lisbon' })).json.space.profile, 'participants', 'the new-space profile, ticked, taken');
    assert.deepEqual(await as('POST', '/api/environment/template/apply', travelOffer).then((r2) => [r2.status, r2.json]), [409, { error: 'This template has already been applied.' }]);
  });

  await test('switching to another template: the words change, the modules stay on, the owner\'s own kept; an offer; the history', async () => {
    assert.deepEqual(await as('PATCH', '/api/settings', { template: 'none' }).then((r) => [r.status, r.json]), [400, { error: 'Every environment has a template; pick one.' }]);
    const r = await as('PATCH', '/api/settings', { template: 'learning' });
    assert.deepEqual([r.status, r.json.template.id, r.json.template.offerOpen], [200, 'learning', true]);
    const b = await words();
    assert.deepEqual([b.words.space.one, b.words.member.one], ['room', 'player']);
    assert.equal((await as('GET', '/api/modules')).json.modules.find((m) => m.id === 'travel').enabled, true, 'still on');
    assert.deepEqual(await as('POST', '/api/environment/template/apply', travelOffer).then((r2) => [r2.status, r2.json]), [409, { error: 'This template changed since it was offered; look at the offer again.' }], "the travel offer is not this template's");
    const app = readJson(path.join(single, 'app.json'));
    assert.deepEqual(app.templateHistory.map((h) => [h.from, h.to]), [[null, 'travel'], ['travel', 'learning']], 'the first switch is from no template');
    assert.ok(app.templateHistory.every((h) => typeof h.by === 'string' && h.by !== 'host' && h.at));
  });

  await test('a switched template is never applied on its own at a restart; switching back offers only what is missing', async () => {
    assert.equal((await as('PATCH', '/api/settings', { template: 'travel' })).status, 200);
    // A space's "AI off" is refused before the restart and must still be after it (it was dropped on load once).
    const aiOffSentence = { error: 'AI is turned off in this space.' }; // Side was made with no template: the core word for a space
    assert.equal((await as('PATCH', `/api/spaces/${side}`, { aiOff: true })).status, 200);
    assert.deepEqual(await as('POST', `/api/spaces/${side}/ai`, { question: 'hello there' }).then((x) => [x.status, x.json]), [403, aiOffSentence]);
    await server.stop();
    // A stray key on a stored space is not read back: the template decides what it starts with.
    const appFile = path.join(single, 'app.json');
    const onDisk = readJson(appFile);
    onDisk.spaces.find((s) => s.id === side).layout = { shape: 'one', areas: ['todo'] };
    fs.writeFileSync(appFile, JSON.stringify(onDisk));
    server = await startServer(single, env);
    cookie = cookieOf(await call(server, '', 'POST', '/api/login', { body: { login: 'admin', password: 'admin-password-1' } }));
    as = (method, url, body) => call(server, '', method, url, { cookie, body });
    const view = (await as('GET', '/api/environment/template')).json;
    assert.deepEqual([view.template.offerOpen, view.template.appliedAt], [true, null]);
    assert.deepEqual(view.offer.modules.map((m) => m.id), ['research', 'vault', 'assistant', 'budget', 'documents', 'weather', 'whiteboard'], 'only what is missing');
    assert.ok(!server.output().includes('Applied the "travel" template'), server.output());
    assert.equal((await as('GET', '/api/spaces')).json.spaces.find((s) => s.id === 'lobby').name, 'Lobby');
    const spaces = (await as('GET', '/api/spaces')).json.spaces;
    assert.equal('layout' in spaces.find((s) => s.id === side), false, 'a stored layout on a space is not read');
    assert.equal(spaces.find((s) => s.id === side).aiOff, true, 'AI off kept across a restart');
    assert.equal('aiOff' in readJson(appFile).spaces.find((s) => s.id === 'lobby'), false, 'nothing stored for a space that never set it');
    assert.deepEqual(await as('POST', `/api/spaces/${side}/ai`, { question: 'hello there' }).then((x) => [x.status, x.json]), [403, aiOffSentence], 'still refused after a restart');
    assert.equal((await as('PATCH', `/api/spaces/${side}`, { aiOff: false })).status, 200);
    assert.notDeepEqual(await as('POST', `/api/spaces/${side}/ai`, { question: 'hello there' }).then((x) => [x.status, x.json]), [403, aiOffSentence], 'turned back on');
  });
  await test('a single install imports, exports and deletes its own templates; one in use is refused, naming where, and goes once it is not', async () => {
    const travel = await as('GET', '/api/templates/travel/export');
    assert.deepEqual([travel.status, travel.headers['content-disposition']], [200, 'attachment; filename="travel.template.json"'], 'a bundled one exports');
    assert.deepEqual([travel.json.format, travel.json.formatVersion], ['template', 1]);
    for (const old of oldFiles('template')) assert.deepEqual(await call(server, '', 'POST', '/api/templates/import?id=old-trips', { cookie, raw: old }).then((r) => [r.status, r.json]), [400, { error: 'That template file is in an older format. Export the template again and import the new file.' }], 'an old template file, with its sentence');
    assert.deepEqual(await as('POST', '/api/templates/import', travel.json).then((r) => [r.status, r.json]), [409, { error: 'There is already a template called travel.' }]);
    const mine = await as('POST', '/api/templates/import?id=my-trips', { ...travel.json, name: 'My trips' });
    assert.deepEqual([mine.status, mine.json.template.source, mine.json.template.name], [201, 'own', 'My trips'], mine.text);
    assert.deepEqual((await as('GET', '/api/environment/template')).json.choices.map((c) => [c.id, c.source]), [['games', 'bundled'], ['learning', 'bundled'], ['mentoring', 'bundled'], ['project', 'bundled'], ['school', 'bundled'], ['social', 'bundled'], ['travel', 'bundled'], ['my-trips', 'own']]);
    assert.equal((await as('PATCH', '/api/settings', { template: 'my-trips' })).status, 200);
    assert.deepEqual(await as('DELETE', '/api/environment/templates/my-trips').then((r) => [r.status, r.json]), [409, { error: 'This template is in use by this environment. Pick another template there first.' }]);
    assert.equal((await as('GET', '/api/environment/template')).json.template.id, 'my-trips', 'nothing moved');
    assert.equal((await as('PATCH', '/api/settings', { template: 'travel' })).status, 200);
    assert.deepEqual(await as('DELETE', '/api/environment/templates/my-trips').then((r) => [r.status, r.json]), [200, { ok: true }]);
    assert.equal((await as('GET', '/api/environment/template')).json.template.id, 'travel');
    assert.deepEqual(await as('DELETE', '/api/environment/templates/travel').then((r) => [r.status, r.json]), [403, { error: "Shipped templates can't be deleted." }]);
    assert.deepEqual(await as('POST', '/api/templates/import', '{ not json').then((r) => [r.status, r.json]), [400, { error: `That isn't a ${PRODUCT} template file.` }]);
  });
  await server.stop();
  server = null;

  // --- the template's workspaces for the spaces that exist (plan-template-workspaces.md), on a single install -------------------
  // One server, one template to Travel and back and forth: an away-and-back switch is an offer every time.
  const tws1 = path.join(base, 'tws1');
  plainData(tws1);
  server = await startServer(tws1, env);
  cookie = cookieOf(await call(server, '', 'POST', '/api/login', { body: { login: 'admin', password: 'admin-password-1' } }));
  as = (method, url, body) => call(server, '', method, url, { cookie, body });
  const adminCookie = cookie;
  const makeSpace = async (name, extra = {}) => {
    const r = await as('POST', '/api/spaces', { name, ...extra });
    assert.equal(r.status, 200, r.text);
    return r.json.space.id;
  };
  const layoutsOf = async (id) => (await as('GET', `/api/spaces/${id}/layouts`)).json;
  const sharedOf = async (id) => (await layoutsOf(id)).shared;
  const storedSpace = (dir, id) => readJson(path.join(dir, 'app.json')).spaces.find((x) => x.id === id);
  // Each space's tabs as stored, whole: "byte for byte" (the first shown tab opens first; there is no defaultLayout).
  const barsOf = (dir, ids) => JSON.stringify(ids.map((id) => { const r = storedSpace(dir, id); return [r.tabs ?? null, 'defaultLayout' in r]; }));
  assert.equal((await as('POST', '/api/modules/bundled/calendar/install')).status, 201);
  assert.equal((await as('PATCH', '/api/modules/calendar', { enabled: true, allSpaces: true })).status, 200);
  // One and Two are made on Gaming, whose Workspace is one empty area, then set to read Travel: they read Travel and still hold the empty
  // Workspace, so Travel's differs from theirs. A space records its template when it is made, and a switch of the environment's reaches none of them.
  const s1 = await makeSpace('One', { template: 'games' });
  const s2 = await makeSpace('Two', { template: 'games' });
  for (const id of [s1, s2]) assert.equal((await as('PATCH', `/api/spaces/${id}`, { template: 'travel' })).status, 200);
  // A row is matched by name, so the two spaces' empty workspace (Gaming's, called Workspace) takes Travel's name (TRAVEL_SHARED) and the
  // rows below still compare an empty one with Travel's.
  for (const id of [s1, s2]) assert.equal((await as('PUT', `/api/spaces/${id}/layouts/${(await sharedOf(id))[0].id}`, { name: TRAVEL_SHARED })).status, 200);
  const own = await makeSpace('Own', { template: 'project' }); // its own template: Project's, whatever the environment reads
  // A person is in one space at a time (server/live.js), so each space has a member of its own to be told.
  const memberIn = async (space, login) => {
    const key = (await as('POST', '/api/users', { login, displayName: login, role: 'member', password: 'mem-password-1' })).json.user.key;
    assert.equal((await as('PATCH', `/api/spaces/${space}`, { members: [key] })).status, 200);
    return cookieOf(await call(server, '', 'POST', '/api/login', { body: { login, password: 'mem-password-1' } }));
  };
  const memberOne = await memberIn(s1, 'mem1');
  const memberTwo = await memberIn(s2, 'mem2');
  const switchTo = async (id) => { const r = await as('PATCH', '/api/settings', { template: id }); assert.equal(r.status, 200, r.text); return r.json; };
  const openOffer = async () => (await as('GET', '/api/environment/template')).json.offer;
  const confirmWith = async (body, offer = null) => { const o = offer || await openOffer(); return as('POST', '/api/environment/template/apply', { offerId: o.offerId, version: o.version, ...body }); };
  const appliedPrint = () => readJson(path.join(tws1, 'app.json')).template.applied;

  await test('workspaces: a switch to Travel with two spaces reading it offers one row, Already here in both, differing in both; the Lobby and a space on another template are left out', async () => {
    const r = await switchTo('travel');
    assert.deepEqual(r.offer.workspace, { spaces: 2, rows: [{ index: 0, name: TRAVEL_SHARED, icon: SHARED_OF('travel').icon, add: 0, here: 2, differs: [{ id: s1, name: 'One' }, { id: s2, name: 'Two' }], differsMore: 0 }], full: [] }, 'Gaming\'s Workspace is empty, so both differ');
  });

  await test('workspaces: confirming with nothing ticked records the part; the same version offers it no more', async () => {
    const r = await confirmWith({});
    assert.equal(r.status, 200, r.text);
    assert.deepEqual([r.json.workspaces, r.json.offer, r.json.template.offerOpen], [{ added: 0, replaced: 0, spaces: 0, full: [] }, null, false]);
    assert.match(appliedPrint().workspace, /^[0-9a-f]{16}$/, 'its fingerprint is recorded with the others');
    assert.equal((await as('GET', '/api/environment/template')).json.offer, null);
  });

  const beforeShared = async () => JSON.stringify([await sharedOf(s1), await sharedOf(s2), await sharedOf(own)]);
  await test('workspaces: ticking a row without Replace mine changes nothing in a space that has it (shared, tabs, first visit and `at` as they were)', async () => {
    await switchTo('project');
    await switchTo('travel');
    const shared = await beforeShared();
    const bars = barsOf(tws1, [s1, s2, own]);
    const r = await confirmWith({ workspaces: [0] });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.workspaces, { added: 0, replaced: 0, spaces: 0, full: [] });
    assert.equal(await beforeShared(), shared);
    assert.equal(barsOf(tws1, [s1, s2, own]), bars);
  });

  await test('workspaces: Replace mine overwrites by name in each space reading the template, keeping the id, the tabs and the first visit; the notice goes to the others once per space', async () => {
    await switchTo('project');
    await switchTo('travel');
    const [before1, before2, beforeOwn] = [await sharedOf(s1), await sharedOf(s2), await sharedOf(own)];
    const bars = barsOf(tws1, [s1, s2, own]);
    const sMember1 = await openLive(server, '', `/api/live?space=${s1}`, memberOne);
    const sMember2 = await openLive(server, '', `/api/live?space=${s2}`, memberTwo);
    const sAdmin1 = await openLive(server, '', `/api/live?space=${s1}`, adminCookie);
    const r = await confirmWith({ workspaces: [0], replace: [0] });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.workspaces, { added: 0, replaced: 2, spaces: 2, full: [] });
    const travel = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', 'travel.json'), 'utf8')).workspace.shared[0];
    for (const [id, before] of [[s1, before1], [s2, before2]]) {
      const after = await sharedOf(id);
      assert.equal(after.length, 1);
      assert.deepEqual([after[0].id, after[0].name, after[0].shape, after[0].areas], [before[0].id, TRAVEL_SHARED, travel.shape, travel.areas], 'the template\'s shape and areas on the same id');
      assert.notEqual(after[0].at, before[0].at, 'saved: `at` moves');
    }
    assert.equal(barsOf(tws1, [s1, s2, own]), bars, 'tabs and first visit byte for byte');
    assert.deepEqual(await sharedOf(own), beforeOwn, 'the space on its own other template is not touched');
    for (const [stream, id, space] of [[sMember1, (await sharedOf(s1))[0].id, s1], [sMember2, (await sharedOf(s2))[0].id, s2]]) {
      const e = await stream.until((x) => x.type === 'workspace-changed');
      assert.deepEqual([e.spaceId, e.layout, e.change, e.by], [space, id, 'saved', 'admin']);
    }
    await pause(300);
    assert.deepEqual([noticesOf(sMember1).length, noticesOf(sMember2).length, noticesOf(sAdmin1).length], [1, 1, 0], 'once each; the person who confirmed is not told');
    for (const x of [sMember1, sMember2, sAdmin1]) x.close();
  });

  await test('workspaces: differs lists the spaces whose workspace changed, not one identical to the template\'s; past 20 the rest are counted', async () => {
    const id1 = (await sharedOf(s1))[0].id;
    assert.equal((await as('PUT', `/api/spaces/${s1}/layouts/${id1}`, { shape: 'one', areas: ['calendar'] })).status, 200, 'a moderator changes it');
    const project = await switchTo('project');
    assert.deepEqual(project.offer.workspace.rows[0].differs, [], 'only the space on its own Project template reads it, and it has it already');
    assert.deepEqual([project.offer.workspace.spaces, project.offer.workspace.rows[0].here], [1, 1], 'a space whose own template is the offered one is counted; those reading Travel are not');
    const travel = await switchTo('travel');
    assert.deepEqual([travel.offer.workspace.spaces, travel.offer.workspace.rows[0].differs, travel.offer.workspace.rows[0].differsMore], [2, [{ id: s1, name: 'One' }], 0], 'only the one a moderator changed');
    const more = [];
    for (let i = 1; i <= 21; i += 1) {
      const id = await makeSpace(`X${i}`, { template: 'games' });
      assert.equal((await as('PATCH', `/api/spaces/${id}`, { template: 'travel' })).status, 200);
      assert.equal((await as('PUT', `/api/spaces/${id}/layouts/${(await sharedOf(id))[0].id}`, { name: TRAVEL_SHARED })).status, 200);
      more.push(id);
    }
    await switchTo('project');
    const wide = await switchTo('travel');
    const row = wide.offer.workspace.rows[0];
    assert.deepEqual([row.differs.length, row.differsMore, row.here, wide.offer.workspace.spaces], [20, 2, 23, 23], '22 differ (One and the 21 on Gaming\'s empty Workspace): 20 named, 2 more');
    for (const id of more) assert.equal((await as('DELETE', `/api/spaces/${id}`)).status < 300, true);
    await switchTo('project');
    await switchTo('travel');
  });

  await test('workspaces: Gaming (the Working view, no space reads it yet) offers its one row with nobody to change, and confirming it records every part, the workspace one too', async () => {
    const games = await switchTo('games');
    assert.ok(games.offer && games.offer.modules.length, 'Games has an offer');
    assert.deepEqual(games.offer.workspace, { spaces: 0, rows: [{ index: 0, name: SHARED_OF('games').name, icon: SHARED_OF('games').icon, add: 0, here: 0, differs: [], differsMore: 0 }], full: [] }, 'the Working view, with no space reading Gaming');
    const done = await confirmWith({});
    assert.equal(done.status, 200, done.text);
    assert.match(appliedPrint().workspace, /^[0-9a-f]{16}$/, 'Gaming records every part, the workspace one too');
  });
  await server.stop();
  server = null;

  // --- the owner's own template with three workspaces (one empty), spaces that read it and spaces that don't --------------------
  const tws2 = path.join(base, 'tws2');
  plainData(tws2);
  server = await startServer(tws2, env);
  const loginAdmin = async () => { cookie = cookieOf(await call(server, '', 'POST', '/api/login', { body: { login: 'admin', password: 'admin-password-1' } })); as = (method, url, body) => call(server, '', method, url, { cookie, body }); };
  await loginAdmin();
  assert.equal((await as('POST', '/api/modules/bundled/calendar/install')).status, 201);
  assert.equal((await as('PATCH', '/api/modules/calendar', { enabled: true, allSpaces: true })).status, 200);
  const travelVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', 'travel.json'), 'utf8')).version; // the imported copy keeps the file's version
  const sharedList = [
    { name: 'Plan', icon: 'star', shape: 'one', areas: ['calendar'] },
    { name: 'Empty', shape: 'one', areas: [null] },
    { name: 'Board', shape: 'one', areas: ['calendar'] },
  ];
  const travelFile = (await as('GET', '/api/templates/travel/export')).json;
  const imported = await as('POST', '/api/templates/import?id=my-ws', { ...travelFile, name: 'My workspaces', workspace: { shared: sharedList } });
  assert.equal(imported.status, 201, imported.text);
  // One, Two, Nine and Dark are made on Travel (one Workspace) and set to read my-ws: they read the offered template and lack its three.
  const readsMyWs = async (name) => { const id = await makeSpace(name, { template: 'travel' }); assert.equal((await as('PATCH', `/api/spaces/${id}`, { template: 'my-ws' })).status, 200); return id; };
  const t1 = await readsMyWs('One');
  const t2 = await readsMyWs('Two');
  const mine = await makeSpace('Mine', { template: 'my-ws' }); // reads the offered template through its own, and has all three already
  const other = await makeSpace('Other', { template: 'project' });
  const nine = await readsMyWs('Nine');
  for (let i = 1; i <= 8; i += 1) assert.equal((await as('POST', `/api/spaces/${nine}/layouts`, { name: `W${i}`, shared: true, shape: 'one', areas: [null] })).status, 201);
  const dark = await readsMyWs('Dark');
  const members2 = {};
  for (const [name, id] of [['t1', t1], ['t2', t2], ['nine', nine], ['dark', dark]]) {
    const key = (await as('POST', '/api/users', { login: `m-${name}`, displayName: name, role: 'member', password: 'mem-password-1' })).json.user.key;
    assert.equal((await as('PATCH', `/api/spaces/${id}`, { members: [key] })).status, 200);
    members2[name] = `m-${name}`;
  }
  const darkBar = (await layoutsOf(dark)).bar;
  await server.stop();
  // A space with nothing shown (a hand-edited or old record: Keep at least one workspace on refuses it through the API).
  const appFile2 = path.join(tws2, 'app.json');
  const app2 = readJson(appFile2);
  const darkRecord = app2.spaces.find((x) => x.id === dark);
  darkRecord.tabs = { ...(darkRecord.tabs || {}), hide: [...new Set([...(darkRecord.tabs?.hide || []), ...darkBar])] };
  fs.writeFileSync(appFile2, JSON.stringify(app2));
  server = await startServer(tws2, env);
  await loginAdmin();
  const adminCookie2 = cookie;
  const memberCookie2 = {};
  for (const [name, login] of Object.entries(members2)) memberCookie2[name] = cookieOf(await call(server, '', 'POST', '/api/login', { body: { login, password: 'mem-password-1' } }));
  const statsOf = async (ids) => JSON.stringify(await Promise.all(ids.map(sharedOf)));
  const everySpace = [t1, t2, mine, other, nine, dark];
  const confirmOwn = async (body, offer = null) => { const o = offer || (await as('GET', '/api/environment/template')).json.offer; return as('POST', '/api/environment/template/apply', { offerId: o.offerId, version: o.version, ...body }); };

  // The refusals of both routes. `a` and `b` are two rows of the offer, `none` a number that is not a row.
  const refusals = async (post, label, unchanged, { a, b, none }) => {
    const add = 'Name the workspaces to add as a list of their numbers from the offer.';
    const replace = 'Name the workspaces to replace as a list of their numbers from the offer.';
    const noRow = `This offer has no workspace ${none}.`;
    const ticked = 'Replace mine needs its workspace ticked too.';
    for (const [body, sentence] of [
      [{ workspaces: 'x' }, add], [{ workspaces: [1.5] }, add], [{ workspaces: [-1] }, add], [{ workspaces: ['0'] }, add], [{ workspaces: { 0: 0 } }, add],
      [{ replace: 'x' }, replace], [{ replace: [null] }, replace],
      [{ workspaces: [a, a] }, 'Each workspace is named once.'], [{ workspaces: [a, b], replace: [b, b] }, 'Each workspace is named once.'],
      [{ workspaces: [none] }, noRow], [{ workspaces: [a, none] }, noRow], [{ workspaces: [a], replace: [none] }, noRow],
      [{ replace: [a] }, ticked], [{ workspaces: [a], replace: [b] }, ticked],
    ]) assert.deepEqual(await post(body).then((r) => [r.status, r.json]), [400, { error: sentence }], `${label}: ${JSON.stringify(body)}`);
    assert.equal(await unchanged(), true, `${label}: a refusal changes nothing`);
  };

  const whole = async () => statsOf(everySpace);

  await test('workspaces: an empty workspace is never a row; a space on the offered template is counted and has it already; the cap\'s `full`; a space on another template is left out', async () => {
    const r = await switchTo('my-ws');
    const plan = { index: 0, name: 'Plan', icon: 'star', add: 4, here: 1, differs: [], differsMore: 0 };
    const board = { index: 2, name: 'Board', add: 4, here: 1, differs: [], differsMore: 0 };
    assert.deepEqual(r.offer.workspace, { spaces: 5, rows: [plan, board], full: [{ id: nine, name: 'Nine', free: 1 }] }, 'no row for index 1; Mine has all three; Other reads Project; the Lobby is no space here');
  });

  await test('workspaces: every refusal has its one sentence on the owner\'s route and changes nothing; a stale offer is refused whole', async () => {
    const stats = await whole();
    await refusals((body) => confirmOwn(body), 'owner', async () => (await whole()) === stats, { a: 0, b: 2, none: 1 });
    assert.deepEqual(await confirmOwn({ workspaces: [0], offerId: '0000000000000000' }).then((r) => [r.status, r.json]), [409, { error: 'This template changed since it was offered; look at the offer again.' }]);
    assert.deepEqual(await confirmOwn({ workspaces: [0], version: 99 }).then((r) => [r.status, r.json]), [409, { error: 'This template changed since it was offered; look at the offer again.' }]);
    assert.equal(await whole(), stats);
    assert.equal((await as('GET', '/api/environment/template')).json.template.offerOpen, true, 'the offer is still open');
  });

  await test('workspaces: ticked rows are added at the end and shown, to every space reading the template that has room and has none of the name; tabs and first visit are never written; the notice goes once per workspace to the others', async () => {
    assert.deepEqual((await layoutsOf(dark)).bar, [], 'a space with nothing shown');
    const before = await whole();
    const bars = barsOf(tws2, everySpace);
    const sT1 = await openLive(server, '', `/api/live?space=${t1}`, memberCookie2.t1);
    const sDark = await openLive(server, '', `/api/live?space=${dark}`, memberCookie2.dark);
    const sNine = await openLive(server, '', `/api/live?space=${nine}`, memberCookie2.nine);
    const sAdmin = await openLive(server, '', `/api/live?space=${t1}`, adminCookie2);
    const r = await confirmOwn({ workspaces: [0, 2] });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.workspaces, { added: 6, replaced: 0, spaces: 3, full: [{ id: nine, name: 'Nine' }] }, 'One, Two and Dark; Mine has both; Nine is full');
    for (const id of [t1, t2, dark]) {
      const shared = await sharedOf(id);
      assert.deepEqual(shared.map((l) => l.name), [TRAVEL_SHARED, 'Plan', 'Board'], 'at the end, in the template\'s order');
      assert.deepEqual([shared[1].shape, shared[1].areas, shared[1].icon, shared[1].by], ['one', ['calendar'], 'star', (await as('GET', '/api/me')).json.user.key], 'the template\'s, added by the person who confirmed');
      assert.deepEqual((await layoutsOf(id)).bar.slice(-2), [shared[1].id, shared[2].id], 'shown, last in the bar');
    }
    assert.deepEqual((await layoutsOf(dark)).bar, (await sharedOf(dark)).slice(1).map((l) => l.id), 'in a space with nothing shown, only the two added are');
    assert.equal(barsOf(tws2, everySpace), bars, 'tabs and first visit byte for byte, in every space');
    const after = JSON.parse(await whole());
    const was = JSON.parse(before);
    for (const [i, id] of everySpace.entries()) if (![t1, t2, dark].includes(id)) assert.deepEqual(after[i], was[i], `${id} is as it was (Mine has them, Other reads Project, Nine is full)`);
    assert.equal((await sharedOf(nine)).length, 9, 'Nine, at 9 with two to add, gets neither');
    for (const [stream, id] of [[sT1, t1], [sDark, dark]]) {
      const ids = (await sharedOf(id)).slice(1).map((l) => l.id);
      await stream.until(() => noticesOf(stream).length === 2);
      assert.deepEqual(noticesOf(stream).map((e) => [e.spaceId, e.layout, e.change, e.by]), ids.map((l) => [id, l, 'added', 'admin']), `${id}: one notice for each workspace`);
    }
    await pause(300);
    assert.deepEqual([noticesOf(sT1).length, noticesOf(sDark).length, noticesOf(sNine).length, noticesOf(sAdmin).length], [2, 2, 0, 0], 'none for the full space, none to the person who confirmed');
    for (const x of [sT1, sDark, sNine, sAdmin]) x.close();
  });

  await test('workspaces: a space with room for only some of the ticked rows gets none of them; with room for the one ticked, it gets it', async () => {
    await switchTo('travel');
    const open = (await switchTo('my-ws')).offer;
    assert.deepEqual([open.workspace.rows.map((x) => [x.name, x.add, x.here]), open.workspace.full], [[['Plan', 1, 4], ['Board', 1, 4]], [{ id: nine, name: 'Nine', free: 1 }]]);
    const one = await confirmOwn({ workspaces: [0] }, open);
    assert.deepEqual(one.json.workspaces, { added: 1, replaced: 0, spaces: 1, full: [] }, 'one row, one place');
    const list = await sharedOf(nine);
    assert.deepEqual([list.length, list.at(-1).name], [10, 'Plan']);
    await switchTo('travel');
    const next = (await switchTo('my-ws')).offer;
    assert.deepEqual(next.workspace.full, [{ id: nine, name: 'Nine', free: 0 }]);
    const none = await confirmOwn({ workspaces: [2] }, next);
    assert.deepEqual(none.json.workspaces, { added: 0, replaced: 0, spaces: 0, full: [{ id: nine, name: 'Nine' }] });
    assert.equal((await sharedOf(nine)).length, 10, 'never an eleventh');
  });

  await test('workspaces: Replace mine matches the name without regard to case and keeps the space\'s spelling, its id and its place; a workspace that is the template\'s already is left alone and not told', async () => {
    const t2Ids = (await sharedOf(t2)).map((l) => l.id);
    const t2Plan = t2Ids[1];
    assert.equal((await as('PUT', `/api/spaces/${t2}/layouts/${t2Plan}`, { name: 'PLAN', shape: 'two-equal', areas: ['calendar', null] })).status, 200);
    await switchTo('travel');
    const open = (await switchTo('my-ws')).offer;
    const planRow = open.workspace.rows.find((x) => x.name === 'Plan');
    assert.deepEqual([planRow.here, planRow.differs], [5, [{ id: t2, name: 'Two' }]], 'One\'s, Dark\'s, Mine\'s and Nine\'s are the template\'s');
    const t1Before = JSON.stringify(await sharedOf(t1));
    const bars = barsOf(tws2, everySpace);
    const sT2 = await openLive(server, '', `/api/live?space=${t2}`, memberCookie2.t2);
    const sT1 = await openLive(server, '', `/api/live?space=${t1}`, memberCookie2.t1);
    const r = await confirmOwn({ workspaces: [0], replace: [0] }, open);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.workspaces, { added: 0, replaced: 1, spaces: 1, full: [] });
    const replaced = (await sharedOf(t2)).find((l) => l.id === t2Plan);
    assert.deepEqual([replaced.name, replaced.shape, replaced.areas, replaced.icon], ['PLAN', 'one', ['calendar'], 'star']);
    assert.deepEqual((await sharedOf(t2)).map((l) => l.id), t2Ids, 'its place is the same');
    assert.equal(JSON.stringify(await sharedOf(t1)), t1Before, 'One\'s was the template\'s already: not written');
    assert.equal(barsOf(tws2, everySpace), bars);
    const e = await sT2.until((x) => x.type === 'workspace-changed');
    assert.deepEqual([e.spaceId, e.layout, e.change, e.by], [t2, t2Plan, 'saved', 'admin']);
    await pause(300);
    assert.deepEqual([noticesOf(sT2).length, noticesOf(sT1).length], [1, 0]);
    sT2.close();
    sT1.close();
  });

  await test('workspaces: an edit of the owner\'s own template raises its version; words alone offer nothing, a changed workspace is offered again, and the other template\'s space is never touched', async () => {
    const otherBefore = JSON.stringify(await sharedOf(other));
    assert.equal((await as('GET', '/api/environment/template')).json.offer, null, 'confirmed above');
    assert.equal((await as('PATCH', '/api/environment/templates/my-ws', { description: 'Words only.' })).status, 200);
    const words = (await as('GET', '/api/environment/template')).json;
    assert.deepEqual([words.template.version, words.template.appliedVersion, words.template.offerOpen, words.offer], [travelVersion + 1, travelVersion, false, null], 'the workspaces\' fingerprint is the same');
    const notes = { name: 'Notes', shape: 'one', areas: ['calendar'] };
    assert.equal((await as('PATCH', '/api/environment/templates/my-ws', { workspace: { shared: [...sharedList, notes] } })).status, 200);
    const again = (await as('GET', '/api/environment/template')).json;
    assert.equal(again.template.offerOpen, true);
    assert.deepEqual(again.offer.workspace.rows.map((x) => [x.index, x.name, x.add, x.here]), [[0, 'Plan', 0, 5], [2, 'Board', 1, 4], [3, 'Notes', 5, 0]], 'a row for each, Already here or not; the empty one still none');
    assert.deepEqual(again.offer.workspace.full, [{ id: nine, name: 'Nine', free: 0 }]);
    const r = await confirmOwn({ workspaces: [3] }, again.offer);
    assert.deepEqual(r.json.workspaces, { added: 4, replaced: 0, spaces: 4, full: [{ id: nine, name: 'Nine' }] }, 'One, Two, Mine and Dark; Nine is full');
    assert.deepEqual((await sharedOf(t1)).at(-1).name, 'Notes');
    assert.equal(JSON.stringify(await sharedOf(other)), otherBefore, 'Other reads Project: not touched');
    assert.equal((await as('GET', '/api/environment/template')).json.offer, null);
  });

  // --- a changed tab list, and the spaces it resets (plan-template-tab-list.md, decisions 3, 4, 6 and 10) --------------------------
  // my-ws has Plan, Empty, Board and Notes now. One, Two, Mine, Nine and Dark read it and were set from another version of it (they were made
  // on Travel, or on my-ws before Notes); Other reads Project, which is none of its business.
  const storedKey = (id) => storedSpace(tws2, id).tabsFrom;
  const behindIds = [t1, t2, mine, nine, dark];
  const tabsWith = (rows) => ({ shared: [...sharedList, { name: 'Notes', shape: 'one', areas: ['calendar'] }], tabs: rows });
  const editTabs = async (rows) => assert.equal((await as('PATCH', '/api/environment/templates/my-ws', { workspace: tabsWith(rows) })).status, 200);
  const stored = (ids) => JSON.stringify(ids.map((id) => storedSpace(tws2, id)));
  const thePlan = [{ shared: 'Plan', show: true }, { shared: 'Board', show: true }, { shared: 'Notes', show: false }];

  await test('tabs: a change of the tab list alone opens the offer, with a plain list of what changed and the spaces it could reset; Adopt with nothing ticked changes nothing else', async () => {
    assert.equal((await as('GET', '/api/environment/template')).json.offer, null, 'nothing open before');
    for (const id of behindIds) assert.match(storedKey(id), /^[0-9a-f]{16}$/, `${id} has a key`);
    await editTabs(thePlan);
    const got = (await as('GET', '/api/environment/template')).json;
    assert.equal(got.template.offerOpen, true, 'a tab list changed: the offer opens');
    const o = got.offer;
    assert.deepEqual([o.modules, o.lobby, o.spaceDefaults, o.workspace], [[], null, null, null], 'nothing else is in it');
    assert.equal(o.tabs.rows, 4, 'the tab list: the three rows and the Conference the template adds');
    assert.deepEqual(o.changes, [
      { part: 'tabs', text: 'The tab order and which tabs show changed.' },
      { part: 'live', text: 'Words and phases already follow the template, in every trip.' },
    ], 'the list, in the environment\'s words, and the fixed line');
    assert.deepEqual(o.resettable, { count: 5, spaces: [['One', t1], ['Two', t2], ['Mine', mine], ['Nine', nine], ['Dark', dark]].map(([name, id]) => ({ id, name })), more: 0 }, 'the spaces that read it and are behind; Other reads Project');
    const before = [stored(everySpace), barsOf(tws2, everySpace), await whole(), JSON.stringify(behindIds.map(storedKey))];
    const r = await confirmOwn({}, o);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual([r.json.reset, r.json.offer, r.json.template.offerOpen], [{ done: 0, refused: [] }, null, false], 'resetSpaces is off when it is left out');
    assert.deepEqual([stored(everySpace), barsOf(tws2, everySpace), await whole(), JSON.stringify(behindIds.map(storedKey))], before, 'every space, its tabs, its first visit and its key as they were');
    assert.equal(appliedPrint().tabs.length, 16, 'the new part is recorded with the others');
  });

  await test('tabs: resetSpaces is true or false, and a stale offer is refused whole with nothing written', async () => {
    await editTabs([thePlan[1], thePlan[0], thePlan[2]]);
    const o = (await as('GET', '/api/environment/template')).json.offer;
    const before = [stored(everySpace), await whole()];
    for (const v of ['yes', 1, null, [], 'true']) assert.deepEqual(await confirmOwn({ resetSpaces: v }, o).then((r) => [r.status, r.json]), [400, { error: 'resetSpaces must be true or false.' }], JSON.stringify(v));
    assert.deepEqual(await confirmOwn({ resetSpaces: true, offerId: '0000000000000000' }, o).then((r) => [r.status, r.json]), [409, { error: 'This template changed since it was offered; look at the offer again.' }]);
    assert.deepEqual(await confirmOwn({ resetSpaces: true, version: 99 }, o).then((r) => [r.status, r.json]), [409, { error: 'This template changed since it was offered; look at the offer again.' }]);
    assert.deepEqual([stored(everySpace), await whole()], before, 'nothing was written');
    assert.equal((await as('GET', '/api/environment/template')).json.template.offerOpen, true, 'the offer is still open');
  });

  await test('tabs: the offer names 20 of the spaces it could reset and counts the rest; resetSpaces resets every one, the full one is named and left, Other is not touched, the others with a space open are told', async () => {
    const extra = [];
    for (let i = 1; i <= 17; i += 1) extra.push(await readsMyWs(`Extra ${i}`));
    // A space made on the template as it is now is not behind: it is left as it is, though the owner changed its order of tabs.
    const current = await makeSpace('Current', { template: 'my-ws' });
    const currentTabs = (await layoutsOf(current)).tabs;
    assert.equal((await as('PATCH', `/api/spaces/${current}`, { tabs: { order: [...currentTabs.order].reverse(), hide: currentTabs.hide } })).status, 200);
    const currentBefore = stored([current]);
    const o = (await as('GET', '/api/environment/template')).json.offer;
    assert.deepEqual([o.resettable.count, o.resettable.spaces.length, o.resettable.more], [22, 20, 2], '22 behind: 20 named, 2 more');
    assert.deepEqual(o.resettable.spaces.map((x) => x.id), [t1, t2, mine, nine, dark, ...extra.slice(0, 15)], 'in the order of the spaces');
    assert.ok(!o.resettable.spaces.some((x) => x.id === other), 'a space on another template is not in it');
    const otherBefore = stored([other]);
    const ninePlace = [JSON.stringify(await layoutsOf(nine)), storedKey(nine)];
    const sT1 = await openLive(server, '', `/api/live?space=${t1}`, memberCookie2.t1);
    const sNine = await openLive(server, '', `/api/live?space=${nine}`, memberCookie2.nine);
    const sAdmin = await openLive(server, '', `/api/live?space=${t2}`, adminCookie2);
    const sT2 = await openLive(server, '', `/api/live?space=${t2}`, memberCookie2.t2);
    const r = await confirmOwn({ resetSpaces: true }, o);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual([r.json.reset.done, r.json.reset.refused.length], [21, 1], 'every space that could be reset is: not only the 20 named');
    assert.deepEqual(r.json.reset.refused, [{ id: nine, name: 'Nine', why: 'This trip can take 0 more shared workspaces, and the template adds 2. Delete one first.' }], 'Nine is named, with why');
    assert.deepEqual([JSON.stringify(await layoutsOf(nine)), storedKey(nine)], ninePlace, 'and left as it was, key too');
    assert.equal((await layoutsOf(nine)).tabsBehind, true, 'it still shows the notice');
    assert.equal(stored([other]), otherBefore, 'Other reads Project: not touched');
    assert.equal(stored([current]), currentBefore, 'a space that is not behind is not reset: its own order of tabs stays');
    const fresh = await makeSpace('Fresh', { template: 'my-ws' });
    for (const id of [t1, t2, mine, dark, ...extra]) {
      assert.equal(storedKey(id), storedKey(fresh), `${id}: the key of the template as it is now`);
      assert.equal((await layoutsOf(id)).tabsBehind, false, `${id}: not behind`);
    }
    const one = await layoutsOf(t1);
    const byName = Object.fromEntries(one.shared.map((l) => [l.name, l.id]));
    assert.deepEqual(one.tabs.order.slice(0, 3), [byName.Board, byName.Plan, byName.Notes], 'the template\'s order, as a new space has it');
    assert.deepEqual([one.tabs.hide.includes(byName.Notes), one.tabs.hide.includes(byName.Plan), one.firstVisit.layout, 'defaultLayout' in one], [true, false, byName.Board, false], 'Notes hidden, the first shown opens first');
    assert.equal((await layoutsOf(extra.at(-1))).tabs.order[0], (await sharedOf(extra.at(-1))).find((l) => l.name === 'Board').id, 'one past the 20 named was reset too');
    // Told: once for the tabs of each space, to the others with it open.
    await sT1.until((e) => e.type === 'workspace-changed' && e.change === 'tabs');
    await pause(300);
    assert.deepEqual(noticesOf(sT1).map((e) => [e.spaceId, e.layout, e.change, e.by]), [[t1, null, 'tabs', 'admin']], 'One\'s member is told once, by the admin who adopted');
    assert.deepEqual(noticesOf(sT2).map((e) => [e.spaceId, e.layout, e.change, e.by]), [[t2, null, 'tabs', 'admin']], 'and Two\'s');
    assert.deepEqual([noticesOf(sNine).length, noticesOf(sAdmin).length], [0, 0], 'nobody is told of Nine, which was left as it was; nor is the admin who adopted');
    for (const x of [sT1, sNine, sAdmin, sT2]) x.close();
    assert.equal((await as('GET', '/api/environment/template')).json.offer, null, 'the offer is closed');
    assert.equal((await as('GET', '/api/environment/template')).json.template.offerOpen, false);
  });

  await test('tabs: the modules are turned on first, so a space that shows only a module just turned on can be reset; every space it can\'t reset is named and the rest go on', async () => {
    assert.equal((await as('PATCH', '/api/settings', { conferenceEnabled: false })).status, 200);
    // Only the Conference shows (the others are hidden): with it off there is nothing on, and the reset says so.
    await editTabs([{ id: 'conference', show: true }, { shared: 'Plan', show: false }, { shared: 'Board', show: false }, { shared: 'Notes', show: false }]);
    await switchTo('travel');
    const first = (await switchTo('my-ws')).offer;
    assert.ok(first.modules.some((m) => m.id === 'conference'), 'the Conference is offered: it is off');
    assert.ok(first.resettable.count >= 6, 'all the spaces that read it are behind again');
    const none = await confirmOwn({ resetSpaces: true }, first);
    assert.equal(none.status, 200, none.text);
    assert.equal(none.json.reset.done, 0, 'with the Conference left off, nothing can be reset');
    assert.ok(none.json.reset.refused.length >= 6 && none.json.reset.refused.every((x) => x.id && x.name && typeof x.why === 'string'), 'each is named, with why');
    assert.deepEqual(none.json.reset.refused.find((x) => x.id === t1).why, 'Keep at least one workspace on.', 'with the sentence the tabs use');
    assert.deepEqual(none.json.reset.refused.find((x) => x.id === nine).why, 'This trip can take 0 more shared workspaces, and the template adds 2. Delete one first.');
    assert.equal(storedKey(t1) === storedKey(mine), true, 'a refused space keeps its key, so it is still behind');
    await switchTo('travel');
    const second = (await switchTo('my-ws')).offer;
    const before = storedKey(t1);
    assert.ok(second.modules.some((m) => m.id === 'conference'));
    const r = await confirmOwn({ modules: ['conference'], resetSpaces: true }, second);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.reset.refused.map((x) => x.id), [nine], 'only the full one is left');
    assert.equal(r.json.reset.done, second.resettable.count - 1, 'every other one is reset: the Conference is on first');
    assert.notEqual(storedKey(t1), before, 'its key is the new one');
    const bar = (await layoutsOf(t1)).bar;
    assert.ok(bar.includes('conference') && bar.length === 1, 'the Conference is its one tab');
    assert.equal((await as('GET', '/api/settings')).json.conferenceEnabled ?? true, true, 'the Conference is on');
  });
  await test('tabs: a template with no workspace has no spaces to reset: the offer lists none and resetSpaces resets none', async () => {
    const { workspace, ...bareFile } = travelFile;
    assert.equal((await as('POST', '/api/templates/import?id=my-bare', { ...bareFile, name: 'No workspaces' })).status, 201);
    assert.equal((await as('PATCH', `/api/spaces/${dark}`, { template: 'my-bare' })).status, 200, 'Dark reads it, and its key is of another workspace');
    const offer = (await switchTo('my-bare')).offer;
    assert.deepEqual([offer.resettable, offer.tabs, offer.workspace], [null, null, null], 'nothing to reset a space to');
    assert.equal((await layoutsOf(dark)).tabsBehind, false, 'and no notice');
    assert.ok(!offer.changes.some((c) => c.part === 'workspace' || c.part === 'tabs') && offer.changes.at(-1).part === 'live', 'no line for workspaces or tabs; the fixed line is last');
    const before = stored(everySpace);
    const r = await confirmOwn({ resetSpaces: true }, offer);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.reset, { done: 0, refused: [] });
    assert.equal(stored(everySpace), before, 'no space was written');
  });
  await server.stop();
  server = null;

  // --- a hosted server --------------------------------------------------------------------------------------------
  const hosted = path.join(base, 'hosted');
  server = await startServer(hosted, { BASE_DOMAIN: 'localhost', ADMIN_LOGIN: 'boss', ADMIN_PASSWORD: 'host-password-1' });
  const host = cookieOf(await call(server, 'admin', 'POST', '/api/host/login', { body: { login: 'boss', password: 'host-password-1' } }));
  const console_ = (method, url, body) => call(server, 'admin', method, url, { cookie: host, body });

  await test('hosted: the host switches an environment to another template; the plan\'s refusal is in the offer and recorded', async () => {
    const made = await console_('POST', '/api/host/environments', { slug: 'beta', name: 'Beta', template: 'games', plan: { modules: ['travel', 'research', 'vault', 'calendar', 'budget', 'polls', 'todo', 'stream'] }, owner: { login: 'owner', password: 'owner-password-1' } });
    assert.equal(made.status, 201, made.text);
    await waitForOutput(server, '[beta] Applied the "games" template'); // what the plan allows of it is turned on in the background
    assert.deepEqual(await console_('PATCH', '/api/host/environments/beta', { template: 'nope' }).then((r) => [r.status, r.json]), [400, { error: 'There is no template called nope.' }]);
    assert.deepEqual(await console_('PATCH', '/api/host/environments/nope', { template: 'travel' }).then((r) => [r.status, r.json]), [404, { error: 'no such environment' }]);
    const r = await console_('PATCH', '/api/host/environments/beta', { template: 'travel' });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual([r.json.environment.slug, r.json.environment.template.offerOpen], ['beta', true]);
    assert.deepEqual(r.json.environment.offer.modules.find((m) => m.id === 'maps'), { id: 'maps', name: 'Maps', allowed: false, why: 'not in the plan' });
    const review = await console_('GET', '/api/host/environments/beta/template');
    assert.equal(review.status, 200, review.text);
    assert.deepEqual([review.json.template.id, review.json.template.offerOpen, review.json.offer.modules.length, review.json.choices.map((c) => c.id)], ['travel', true, r.json.environment.offer.modules.length, ['games', 'learning', 'mentoring', 'project', 'school', 'social', 'travel']], 'the console reads the offer without switching again');
    assert.deepEqual(await console_('GET', '/api/host/environments/nope/template').then((x) => [x.status, x.json]), [404, { error: 'no such environment' }]);
    assert.equal(readJson(path.join(hosted, 'environments', 'beta', 'app.json')).templateHistory.length, 1, 'reading it switched nothing');
    const shownIcon = (await call(server, 'beta', 'GET', '/api/branding')).json.homeIcon;
    assert.equal(shownIcon, 'suitcase-rolling', 'an environment made with no template shows the template\'s home icon after a switch');
    const listed = (await console_('GET', '/api/host/environments')).json.environments.find((e) => e.slug === 'beta');
    assert.deepEqual([listed.template.id, listed.template.offerOpen], ['travel', true]);
    const ids = r.json.environment.offer.modules.map((m) => m.id);
    const applied = await console_('POST', '/api/host/environments/beta/template/apply', { modules: ids, lobby: true, spaceDefaults: true, offerId: r.json.environment.offer.offerId, version: r.json.environment.offer.version });
    assert.equal(applied.status, 200, applied.text);
    assert.deepEqual(applied.json.environment.template.skipped.map((x) => [x.id, x.why]), [['maps', 'not in the plan'], ['assistant', 'not in the plan'], ['documents', 'not in the plan'], ['weather', 'not in the plan'], ['whiteboard', 'not in the plan']], 'the plan\'s refusal; Research needs no AI service, so it is not skipped');
    assert.equal(applied.json.environment.template.offerOpen, false);
    const owner = cookieOf(await call(server, 'beta', 'POST', '/api/login', { body: { login: 'owner', password: 'owner-password-1' } }));
    const lobby = (await call(server, 'beta', 'GET', '/api/spaces', { cookie: owner })).json.spaces.find((s) => s.id === 'lobby');
    assert.equal(lobby.name, 'Lobby', 'the Lobby\'s name, ticked, taken');
    const home = (await call(server, 'beta', 'GET', '/api/modules/for-space?space=lobby', { cookie: owner })).json;
    assert.deepEqual(home.modules.map((m) => m.id), ['calendar'], 'the Planner is not in "Lobby"');
    assert.equal('layout' in home, false, 'no layout is sent: the template\'s Workspace is a shared workspace of each space it makes (plan-shared-workspaces.md)');
    // Nobody sets a layout on a space, on a hosted environment as on a single one.
    await call(server, 'beta', 'PATCH', '/api/spaces/lobby', { cookie: owner, body: { layout: { shape: 'one', areas: [null] } } });
    assert.equal('layout' in (await call(server, 'beta', 'GET', '/api/modules/for-space?space=lobby', { cookie: owner })).json, false, 'and nothing changed');
    assert.equal((await call(server, 'beta', 'GET', '/api/environment', { cookie: owner })).json.template.id, 'travel');
    const history = readJson(path.join(hosted, 'environments', 'beta', 'app.json')).templateHistory;
    assert.deepEqual(history.map((h) => [h.from, h.to, h.by]), [['games', 'travel', 'host']]);
    assert.equal((await console_('PATCH', '/api/host/environments/beta', { template: 'games' })).json.environment.template.id, 'games');
  });

  // plan-template-games.md: an environment made from the games template reads in its words and opens with the chat and the calendar.
  await test('hosted: an environment made from the games template has its words, names, Lobby and modules (Maps offered, off)', async () => {
    const made = await console_('POST', '/api/host/environments', { slug: 'dice', name: 'Dice', template: 'games', owner: { login: 'owner', password: 'owner-password-1' } });
    assert.equal(made.status, 201, made.text);
    const owner = cookieOf(await call(server, 'dice', 'POST', '/api/login', { body: { login: 'owner', password: 'owner-password-1' } }));
    const asOwner = (method, url, body) => call(server, 'dice', method, url, { cookie: owner, body });
    // Applying installs a dozen modules after the answer is sent (well under a second since GitHub #1343; tools/check-templates.mjs
    // holds the time): wait for the line, never a fixed time.
    await waitForOutput(server, '[dice] Applied the "games" template');
    const b = (await asOwner('GET', '/api/branding')).json;
    assert.deepEqual([b.words.environment.one, b.words.space.one, b.words.home.many, b.words.owner.one, b.words.aside.one, b.words.member.one, b.words.moderator.one, b.words.guest.one], ['environment', 'game', 'Games', 'owner', 'aside', 'player', 'moderator', 'guest'], 'environment, owner and aside are locked');
    assert.equal(b.homeIcon, 'dice-d20');
    assert.deepEqual((b.phases || []).map((p) => [p.id, p.label]), [['ideation', 'Ideation'], ['planning', 'Planning'], ['creation', 'Creation']], 'its three phases (plan-template-modules.md, step 5)');
    const lobby = (await asOwner('GET', '/api/spaces')).json.spaces.find((s) => s.id === 'lobby');
    assert.deepEqual([lobby.name, lobby.description], ['Lobby', 'A place for everyone to share their latest stories, brag on their stats, or guide others.']);
    const mods = (await asOwner('GET', '/api/modules')).json.modules;
    const on = (id) => mods.find((m) => m.id === id)?.enabled === true;
    for (const id of ['calendar', 'polls', 'todo', 'whiteboard', 'goals', 'stream', 'weather']) assert.equal(on(id), true, `${id} on`);
    assert.equal(on('schedule'), false, 'Project is not one of Gaming\'s modules');
    assert.equal(on('assistant'), true, 'assistant on');
    const campaign = await asOwner('POST', '/api/spaces', { name: 'The Ashen Crown' });
    assert.equal(campaign.status, 200, campaign.text);
    assert.equal(campaign.json.space.profile, 'roleplaying');
    const inside = (await asOwner('GET', `/api/modules/for-space?space=${campaign.json.space.id}`)).json.modules;
    const shown = Object.fromEntries(inside.filter((m) => ['calendar', 'todo'].includes(m.id)).map((m) => [m.id, [m.name, m.icon]]));
    assert.deepEqual([shown.calendar[0], shown.todo[0]], ['Calendar', 'To-do'], 'Gaming gives no module a name of its own (step 5)');
    const home = (await asOwner('GET', '/api/modules/for-space?space=lobby')).json;
    assert.equal('layout' in home, false, 'no layout is sent');
    assert.equal((await asOwner('GET', '/api/settings')).json.settings.showMap, true, 'Games has Maps now, so the map is shown');
    assert.equal((await console_('DELETE', '/api/host/environments/dice')).status < 500, true);
  });

  // --- addendum 2: the host's own templates and template files (#68) ------------------------------------------------
  await test('hosted: a host template is made, used, edited (live at once, a new module offered), hidden, refused deletion, exported and imported', async () => {
    const set = { 'surface-page': '#ffffff', 'surface-panel': '#f5f7f8', 'edge-hairline': '#dde3e6', 'text-primary': '#222222', 'text-muted': '#6b7479', 'accent-fill': '#1c7c8c', 'text-on-accent': '#ffffff' };
    const harbour = { id: 'harbour', name: 'Harbour', description: 'Sailing trips.', words: { space: { one: 'voyage', many: 'voyages' } }, modules: { travel: {}, maps: {}, chat: {}, conference: {} }, reactions: [{ id: 'sail', glyph: '\u26f5', label: 'Sail' }] };
    for (const [field, value] of [['verbs', { enter: 'Board' }], ['theme', { name: 'Harbour', light: set, dark: null }]]) {
      const old = await console_('POST', '/api/host/templates', { ...harbour, [field]: value });
      assert.deepEqual([old.status, old.json.error.slice(0, field.length + 30)], [400, `"${field}" is not a template field; the fie`.slice(0, field.length + 30)], field);
    }
    const made = await console_('POST', '/api/host/templates', harbour);
    assert.equal(made.status, 201, made.text);
    assert.deepEqual([made.json.template.source, made.json.template.version, made.json.template.hidden], ['host', 1, false]);
    assert.deepEqual(await console_('POST', '/api/host/templates', { ...harbour, id: 'travel' }).then((r) => [r.status, r.json]), [409, { error: 'There is already a template called travel.' }]);
    const bad = await console_('POST', '/api/host/templates', { ...harbour, id: 'bad', modules: { travel: {} } });
    assert.deepEqual([bad.status, bad.json.error], [400, 'modules: "chat" must be listed; Chat can\'t be switched off yet.']);
    assert.equal((await console_('POST', '/api/host/environments', { slug: 'sail', name: 'Sail', template: 'harbour', owner: { login: 'owner', password: 'owner-password-1' } })).status, 201);
    const owner = cookieOf(await call(server, 'sail', 'POST', '/api/login', { body: { login: 'owner', password: 'owner-password-1' } }));
    const asOwner = (method, url, body) => call(server, 'sail', method, url, { cookie: owner, body });
    await waitForOutput(server, '[sail] Applied the "harbour" template');
    const settings = (await asOwner('GET', '/api/settings')).json.settings;
    assert.deepEqual([settings.words.space.one, settings.reactions.at(-1).id, settings.reactions[0].id, settings.template.source, settings.template.appliedVersion], ['voyage', 'sail', 'heart', 'host', 1], 'its reaction added after the environment\'s list');
    assert.deepEqual(settings.reactions, [...settings.ownReactions, { id: 'sail', glyph: '\u26f5', label: 'Sail' }], 'the order read: the environment\'s whole list (the built-in set, for a new environment), then the template\'s addition');
    assert.equal(settings.ownReactions.length, 105, 'a new hosted environment starts from the built-in reactions');
    assert.deepEqual(settings.verbs, { enter: 'Enter', layout: 'Layout' });
    assert.deepEqual((await asOwner('GET', '/api/modules/travel/context?scope=environment')).json.phases, [], 'no phases until the template lists them');
    const list = (await console_('GET', '/api/host/templates')).json.templates;
    assert.deepEqual(list.find((t) => t.id === 'harbour').usedBy, ['sail']);
    assert.equal(list.find((t) => t.id === 'travel').source, 'bundled');
    // An edit: the words at once, the version up, the new module offered on the Template tab, nothing forced.
    const edited = await console_('PATCH', '/api/host/templates/harbour', { words: { space: { one: 'sail', many: 'sails' } }, modules: { ...harbour.modules, calendar: {} }, phases: [{ id: 'planning', label: 'Planning' }, { id: 'sailing', label: 'Sailing', main: true }] });
    assert.deepEqual([edited.status, edited.json.template.version], [200, 2], edited.text);
    assert.equal((await call(server, 'sail', 'GET', '/api/branding')).json.words.space.one, 'sail', 'live at once');
    const crossing = await asOwner('POST', '/api/spaces', { name: 'Crossing' });
    assert.equal(crossing.status, 200, crossing.text);
    const inSpace = await asOwner('GET', `/api/modules/travel/context?scope=space&space=${crossing.json.space.id}`);
    assert.equal(inSpace.status, 200, inSpace.text);
    assert.deepEqual(inSpace.json.space, { id: crossing.json.space.id, name: 'Crossing', createdAt: crossing.json.space.createdAt, phases: {}, budget: null, guestsSeeHidden: false });
    assert.deepEqual(inSpace.json.phases, [{ id: 'planning', label: 'Planning' }, { id: 'sailing', label: 'Sailing', main: true }], 'a phase edit is on the next read');
    const tab = (await asOwner('GET', '/api/environment/template')).json;
    assert.deepEqual([tab.template.version, tab.template.appliedVersion, tab.template.offerOpen, tab.offer.modules.map((m) => m.id)], [2, 1, true, ['calendar']]);
    assert.equal((await asOwner('GET', '/api/modules')).json.modules.some((m) => m.id === 'calendar'), false, 'nothing forced');
    const applied = await asOwner('POST', '/api/environment/template/apply', { modules: ['calendar'], offerId: tab.offer.offerId, version: tab.offer.version });
    assert.deepEqual([applied.status, applied.json.template.appliedVersion, applied.json.template.offerOpen], [200, 2, false]);
    const touch = await console_('PATCH', '/api/host/templates/travel', { name: 'Trips' });
    assert.equal(touch.status, 200, touch.text);
    assert.equal(touch.json.template.edited, true);
    assert.equal((await console_('DELETE', '/api/host/templates/travel/edits')).status, 200, 'the edit is reset, so the rest of this test still sees the shipped template');
    // Hidden: gone from new choices; the environment keeps it.
    assert.equal((await console_('PATCH', '/api/host/templates/harbour', { hidden: true })).json.template.version, 2, 'hiding is not a new version');
    assert.deepEqual(await console_('POST', '/api/host/environments', { slug: 'sail2', name: 'Sail 2', template: 'harbour' }).then((r) => [r.status, r.json]), [400, { error: 'Pick a template.' }]);
    assert.equal((await asOwner('GET', '/api/environment/template')).json.choices.some((c) => c.id === 'harbour'), true, 'the one it has is still listed for it');
    assert.deepEqual(await console_('DELETE', '/api/host/templates/harbour').then((r) => [r.status, r.json]), [409, { error: 'Environments or spaces use this template: Sail. Hide it instead.' }]);
    // Export, then import under a new id; an import with a taken id is refused.
    const file = await console_('GET', '/api/host/templates/harbour/export');
    assert.equal(file.headers['content-disposition'], 'attachment; filename="harbour.template.json"');
    assert.deepEqual([file.json.format, file.json.formatVersion, file.json.version, 'theme' in file.json], ['template', 1, 2, false]);
    assert.deepEqual(await console_('POST', '/api/host/templates/import', file.json).then((r) => [r.status, r.json]), [409, { error: 'There is already a template called harbour.' }]);
    const extra = await console_('POST', '/api/host/templates/import?id=harbour-copy', { ...file.json, extra: 1 });
    assert.deepEqual([extra.status, extra.json.error.slice(0, 31)], [400, '"extra" is not a template field'], 'an unknown key is refused, never dropped');
    const copy = await console_('POST', '/api/host/templates/import?id=harbour-copy', file.json);
    assert.deepEqual([copy.status, copy.json.template.id, copy.json.template.version], [201, 'harbour-copy', 2], 'the file\'s version kept');
    assert.deepEqual(await console_('POST', '/api/host/templates/import', { ...file.json, formatVersion: 2 }).then((r) => [r.status, r.json]), [400, { error: `This template was made by a newer version of ${PRODUCT}.` }]);
    for (const old of oldFiles('template')) assert.deepEqual(await call(server, 'admin', 'POST', '/api/host/templates/import?id=old-harbour', { cookie: host, raw: old }).then((r) => [r.status, r.json]), [400, { error: 'That template file is in an older format. Export the template again and import the new file.' }]);
    assert.equal((await console_('DELETE', '/api/host/templates/harbour-copy')).status, 200, 'an unused one can be deleted');
    // The theme left templates (decision 13): the console's theme check for the template editor is gone.
    const themeText = (await asOwner('GET', '/api/themes/default/export')).text;
    assert.equal((await call(server, 'admin', 'POST', '/api/host/themes/check', { cookie: host, raw: themeText })).status, 404);
    // Owners on a hosted server (plan-templates-redesign.md, "Owners' own templates"): export any template they may use,
    // and import one as their own; the host's stays the host's.
    const own = await asOwner('GET', '/api/templates/harbour/export');
    assert.deepEqual([own.status, own.json.id, own.json.version], [200, 'harbour', 2]);
    assert.equal((await asOwner('GET', '/api/templates/travel/export')).status, 200);
    assert.deepEqual(await asOwner('POST', '/api/templates/import', own.json).then((r) => [r.status, r.json]), [409, { error: 'There is already a template called harbour.' }]);
    const ownCopy = await asOwner('POST', '/api/templates/import?id=my-harbour', own.json);
    assert.deepEqual([ownCopy.status, ownCopy.json.template.source], [201, 'own'], ownCopy.text);
    assert.equal((await asOwner('DELETE', '/api/environment/templates/my-harbour')).status, 200);
    assert.deepEqual(await asOwner('DELETE', '/api/environment/templates/harbour').then((r) => [r.status, r.json]), [403, { error: "Shipped templates can't be deleted." }]);
    // A newer version that changed only the words: the Template tab offers nothing (every part fingerprinted when applied).
    assert.equal((await console_('PATCH', '/api/host/templates/harbour', { words: { space: { one: 'crossing', many: 'crossings' } } })).json.template.version, 3);
    assert.equal((await call(server, 'sail', 'GET', '/api/branding')).json.words.space.one, 'crossing', 'the edited word, at once');
    const after = (await asOwner('GET', '/api/environment/template')).json;
    assert.deepEqual([after.template.version, after.template.offerOpen, after.offer], [3, false, null], 'no offer: nothing it applies once changed');
    const card = () => console_('GET', '/api/host/environments').then((r) => r.json.environments.find((e) => e.slug === 'sail').template);
    assert.deepEqual(await card().then((t) => [t.version, t.appliedVersion, t.offerOpen]), [3, 2, false], 'the console\'s card agrees');
    assert.equal((await console_('PATCH', '/api/host/templates/harbour', { modules: { ...harbour.modules, calendar: {}, polls: {} } })).json.template.version, 4);
    assert.deepEqual(await card().then((t) => [t.version, t.appliedVersion, t.offerOpen]), [4, 2, true], 'a changed module list flags the card');
    const switched = await asOwner('PATCH', '/api/settings', { template: 'travel' });
    assert.deepEqual([switched.status, switched.json.settings.verbs], [200, { enter: 'Enter', layout: 'Layout' }], switched.text);
  });

  await test('hosted: the host settings list the modules the image ships, with names and icons, for the template editor', async () => {
    const mods = (await console_('GET', '/api/host/settings')).json.modules;
    // A module that declares a workspace (the built-in Conference in code, an installed one in its manifest's surfaces.workspace) is listed with it, so the template editor can offer its tab (plan-shared-workspaces.md, step 1).
    const travelManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'modules', 'travel', 'module.json'), 'utf8'));
    assert.deepEqual(mods.slice(0, 2), [{ id: 'conference', name: 'Conference', icon: 'video', canvas: false, workspace: {} }, { id: 'chat', name: 'Chat', icon: 'message', canvas: false }]);
    assert.deepEqual(mods.find((m) => m.id === 'travel'), { id: 'travel', name: 'Itinerary', icon: 'suitcase-rolling', canvas: true, workspace: travelManifest.surfaces.workspace });
    assert.deepEqual((await call(server, 'admin', 'GET', '/api/host/settings')).status, 401, 'host only');
  });
  await test('hosted: the host edits a bundled template; its workspaces are offered and confirmed on the host\'s route, told as the admin; words alone offer nothing, a changed workspace is offered again', async () => {
    const made = await console_('POST', '/api/host/environments', { slug: 'delta', name: 'Delta', template: 'learning', owner: { login: 'owner', password: 'owner-password-1' } });
    assert.equal(made.status, 201, made.text);
    await waitForOutput(server, '[delta] Applied the "learning" template');
    const owner = cookieOf(await call(server, 'delta', 'POST', '/api/login', { body: { login: 'owner', password: 'owner-password-1' } }));
    const asOwner = (method, url, body) => call(server, 'delta', method, url, { cookie: owner, body });
    const alpha = (await asOwner('POST', '/api/spaces', { name: 'Alpha' })).json.space.id;
    const lens = (await asOwner('POST', '/api/spaces', { name: 'Beta', template: 'project' })).json.space.id; // its own template: not Learning's
    const memberKey = (await asOwner('POST', '/api/users', { login: 'mem', displayName: 'Mem', role: 'member', password: 'mem-password-1' })).json.user.key;
    assert.equal((await asOwner('PATCH', `/api/spaces/${alpha}`, { members: [memberKey] })).status, 200);
    const member = cookieOf(await call(server, 'delta', 'POST', '/api/login', { body: { login: 'mem', password: 'mem-password-1' } }));
    const shared = async (id) => (await asOwner('GET', `/api/spaces/${id}/layouts`)).json.shared;
    const stream = await openLive(server, 'delta', `/api/live?space=${alpha}`, member);
    const lensBefore = JSON.stringify(await shared(lens));
    const learningWorkspace = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', 'learning.json'), 'utf8')).workspace;
    const withNotes = (areas) => ({ shared: [...learningWorkspace.shared, { name: 'Notes', shape: 'one', areas }], tabs: learningWorkspace.tabs });
    const edit = (body) => console_('PATCH', '/api/host/templates/learning', body);
    const sharedName = learningWorkspace.shared[0].name;
    const review = async () => (await console_('GET', '/api/host/environments/delta/template')).json;
    assert.equal((await edit({ workspace: withNotes(['documents']) })).status, 200);
    const open = await review();
    assert.equal(open.template.offerOpen, true, 'a changed workspace opens the offer');
    assert.deepEqual(open.offer.workspace, { spaces: 1, rows: [
      { index: 0, name: sharedName, icon: learningWorkspace.shared[0].icon, add: 0, here: 1, differs: [], differsMore: 0 },
      { index: 1, name: 'Notes', add: 1, here: 0, differs: [], differsMore: 0 },
    ], full: [] }, 'Beta reads Project through its own template: not counted');
    const confirm = (body, offer = open.offer) => console_('POST', '/api/host/environments/delta/template/apply', { offerId: offer.offerId, version: offer.version, ...body });
    const before = JSON.stringify(await shared(alpha));
    await refusals(confirm, 'host', async () => JSON.stringify(await shared(alpha)) === before, { a: 0, b: 1, none: 7 });
    assert.deepEqual(await confirm({ workspaces: [1], offerId: '0000000000000000' }).then((r) => [r.status, r.json]), [409, { error: 'This template changed since it was offered; look at the offer again.' }]);
    const applied = await confirm({ workspaces: [1] });
    assert.equal(applied.status, 200, applied.text);
    assert.deepEqual(applied.json.environment.workspaces, { added: 1, replaced: 0, spaces: 1, full: [] });
    const list = await shared(alpha);
    assert.deepEqual([list.map((l) => l.name), list[1].by, list[1].areas], [[sharedName, 'Notes'], null, ['documents']], 'no person on the host\'s route: no `by`');
    const told = await stream.until((e) => e.type === 'workspace-changed');
    assert.deepEqual([told.spaceId, told.layout, told.change, told.by], [alpha, list[1].id, 'added', 'Admin'], 'the member is told as the admin');
    assert.deepEqual((await review()).offer, null, 'confirmed');
    assert.equal(JSON.stringify(await shared(lens)), lensBefore, 'the space on its own template is not touched');
    // Words alone, then the workspace changed.
    assert.equal((await edit({ description: 'Words only.' })).status, 200);
    const words = await review();
    assert.deepEqual([words.template.offerOpen, words.offer], [false, null], 'a new version whose workspaces are the same offers nothing');
    assert.equal((await edit({ workspace: withNotes(['whiteboard']) })).status, 200);
    const changed = await review();
    assert.deepEqual(changed.offer.workspace.rows.map((x) => [x.index, x.name, x.add, x.here, x.differs]), [[0, sharedName, 0, 1, []], [1, 'Notes', 0, 1, [{ id: alpha, name: 'Alpha' }]]]);
    const replaced = await confirm({ workspaces: [1], replace: [1] }, changed.offer);
    assert.deepEqual(replaced.json.environment.workspaces, { added: 0, replaced: 1, spaces: 1, full: [] });
    assert.deepEqual((await shared(alpha)).map((l) => [l.name, l.areas]), [[sharedName, learningWorkspace.shared[0].areas], ['Notes', ['whiteboard']]]);
    const saved = await stream.until((e) => e.type === 'workspace-changed' && e.change === 'saved');
    assert.deepEqual([saved.layout, saved.by], [list[1].id, 'Admin']);
    await pause(300);
    assert.equal(noticesOf(stream).length, 2, 'one notice for each workspace added or replaced');
    // A change of the tab list alone opens the offer on the host's route too, and its resetSpaces resets the space that reads the template.
    const lensKey = JSON.stringify((await asOwner('GET', `/api/spaces/${lens}`)).json.space);
    const orderBefore = (await asOwner('GET', `/api/spaces/${alpha}/layouts`)).json.tabs.order;
    assert.equal((await edit({ workspace: { ...withNotes(['whiteboard']), tabs: [...learningWorkspace.tabs].reverse() } })).status, 200);
    const reordered = await review();
    assert.deepEqual([reordered.template.offerOpen, reordered.offer.workspace, reordered.offer.tabs.rows > 0], [true, null, true], 'only the tab list changed');
    assert.deepEqual(reordered.offer.resettable, { count: 1, spaces: [{ id: alpha, name: 'Alpha' }], more: 0 }, 'Beta reads Project: not in it');
    assert.equal((await asOwner('GET', `/api/spaces/${alpha}/layouts`)).json.tabsBehind, true, 'Alpha is behind');
    stream.events.length = 0;
    const done = await confirm({ resetSpaces: true }, reordered.offer);
    assert.equal(done.status, 200, done.text);
    assert.deepEqual(done.json.environment.reset, { done: 1, refused: [] });
    assert.equal((await asOwner('GET', `/api/spaces/${alpha}/layouts`)).json.tabsBehind, false, 'and is not any more');
    const reorderedTabs = (await asOwner('GET', `/api/spaces/${alpha}/layouts`)).json.tabs.order;
    assert.notDeepEqual(reorderedTabs, orderBefore, 'its tabs take the template\'s new order');
    const resetNotice = await stream.until((e) => e.type === 'workspace-changed' && e.change === 'tabs');
    assert.deepEqual([resetNotice.spaceId, resetNotice.by], [alpha, 'Admin'], 'the member is told of the bar, as the admin');
    assert.equal(JSON.stringify((await asOwner('GET', `/api/spaces/${lens}`)).json.space), lensKey, 'Beta, on its own template, is not touched');
    stream.close();
    assert.equal((await console_('DELETE', '/api/host/templates/learning/edits')).status, 200, 'the shipped template again');
    assert.equal((await console_('DELETE', '/api/host/environments/delta')).status < 500, true);
  });
} finally {
  if (server) await server.stop();
  fs.rmSync(base, { recursive: true, force: true });
}

if (failed) {
  console.error(`check-template-switch: ${failed} group${failed === 1 ? '' : 's'} failed`);
  process.exit(1);
}
console.log(`check-template-switch: ${n} groups OK`);
