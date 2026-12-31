#!/usr/bin/env node
/*
 * check-old-lobby.mjs -- the space every environment was once made with, id `lobby` (documentation/plans/plan-lobby-retire.md,
 * steps 2 and 3). A throwaway server makes a new environment (it has no such space and never gets one), then an old one is put in its
 * data as an older server left it (an empty member list; chat, a Calendar event, a reminder, a guest link) and it is started again:
 *   - the chat, the event, the reminder and the guest link are still there; every account is a member and no agent is; nobody is
 *     told they were added; only the Calendar's tab shows;
 *   - its reminder reaches every person; its chat reads as before and takes a picture;
 *   - no answer has `isLobby`; an account made afterwards is not in it and is refused it as an id that does not exist;
 *   - an owner sets it up as any space: a tab shown again stays shown after a restart, the guest link can be turned off;
 *   - a person taken out is refused its chat, events and call as for an unknown id, before and after a restart;
 *   - an owner deletes it: its event is gone from Today, its reminder does not fire and it does not come back after a restart;
 *   - an owner's stored tabs, and an environment without the Calendar, are left alone by the one-time write.
 *
 *   node tools/check-old-lobby.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { waitFor, waitForOutput } from './lib/wait.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { buildEnvironment, flushEnvironment, setAsideEnvironment } = require('../server/environment.js');
const { Store } = require('../server/store.js');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const ID = 'lobby';
const dirs = [];
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'check-old-lobby-')); dirs.push(d); return d; };

let failed = 0;
async function test(name, run) {
  try { await run(); console.log(`ok   ${name}`); } catch (err) { failed += 1; console.error(`FAIL ${name}\n     ${String(err.stack || err.message).split("\n").slice(0, 14).join('\n     ')}`); }
}

async function start(dataDir) {
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    // A call service that answers nothing: tokens are signed here, so who gets one is asked without it.
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, ADMIN_PASSWORD: 'testpass1234', TEMPLATE: 'project', LIVEKIT_URL: 'ws://127.0.0.1:9', LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecretdevsecretdevsecret' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  const server = { output: () => out };
  await waitForOutput(server, 'listening on :');
  const port = Number(/listening on :(\d+)/.exec(out)[1]);
  const call = async (method, url, { token, body, raw, type } = {}) => {
    const headers = { accept: 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(raw ? { 'content-type': type } : body !== undefined ? { 'content-type': 'application/json' } : {}) };
    const res = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers, body: raw || (body === undefined ? undefined : JSON.stringify(body)) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, text };
  };
  const signIn = async (login) => {
    const r = await call('POST', '/api/login', { body: { login, password: login === 'admin' ? 'testpass1234' : 'memberpass1234' } });
    assert.equal(r.status, 200, r.text);
    return r.json.token;
  };
  const stop = () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
  return { ...server, call, signIn, stop };
}

const appOf = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8'));
const OLD = (more = {}) => ({ id: ID, name: 'Little Hall', description: 'Where everyone meets.', members: [], createdAt: '2026-08-01T10:00:00.000Z', profile: 'roleplaying', link: null, linkIcon: 'dice-d20', guestToken: null, allowGuests: true, ...more });

const dataDir = temp();
let s = await start(dataDir);
const keys = {};
let other = null;
try {
  // --- a new environment ---------------------------------------------------------------------------------------------
  await waitForOutput(s, 'Applied the "project" template');
  let admin = await s.signIn('admin');
  await waitFor(async () => ((await s.call('GET', '/api/modules', { token: admin })).json?.modules || []).some((m) => m.id === 'calendar' && m.enabled), { what: 'the Calendar to be on' });
  await test('a new environment has no Lobby, and starts, lists and answers without one', async () => {
    assert.ok(!appOf(dataDir).spaces.some((x) => x.id === ID), 'none in the data');
    assert.ok(!(await s.call('GET', '/api/spaces', { token: admin })).json.spaces.some((x) => x.id === ID));
    for (const url of ['/api/presence', '/api/today', '/api/search?q=hall']) assert.equal((await s.call('GET', url, { token: admin })).status, 200, url);
    assert.equal((await s.call('GET', `/api/spaces/${ID}`, { token: admin })).status, 404);
  });
  for (const [login, role] of [['olive', 'owner'], ['mia', 'member'], ['theo', 'member']]) {
    const r = await s.call('POST', '/api/users', { token: admin, body: { login, displayName: login, role, password: 'memberpass1234' } });
    assert.equal(r.status, 201, r.text);
    keys[login] = r.json.user.key;
  }
  other = (await s.call('POST', '/api/spaces', { token: admin, body: { name: 'Trip', members: [keys.mia] } })).json.space.id;
  await s.stop();

  // --- an old Lobby, as an older server left it ----------------------------------------------------------------------
  const GUEST = 'g'.repeat(27);
  let agentKey = null;
  {
    const app = appOf(dataDir);
    app.spaces.unshift(OLD({ guestToken: GUEST }));
    fs.writeFileSync(path.join(dataDir, 'app.json'), JSON.stringify(app));
    const env = buildEnvironment(dataDir, { log: () => {} });
    agentKey = env.store.addAgent({ displayName: 'Claude', onBehalfOf: keys.mia }).key;
    env.chatHistory.add(ID, { by: keys.mia, who: 'mia', text: 'an old hello', visibility: 'public' });
    const at = new Date(Date.now() + 2 * 86400000);
    env.moduleData.put('calendar', `space:${ID}`, 'event:e1', { title: 'Hall night', allDay: false, start: at.toISOString(), end: null, desc: '', remind: 30, repeat: null }, { by: keys.mia });
    // Far off, so the first start keeps it; a later start finds it due.
    env.moduleHooks.schedules.push({ id: `calendar|space:${ID}|remind:e1`, module: 'calendar', scopeKey: `space:${ID}`, spaceId: ID, key: 'remind:e1', at: at.getTime(), payload: null, notify: { to: 'space', title: 'Hall night', body: 'Soon' }, repeat: null, by: keys.mia });
    env.moduleHooks.write(env.moduleHooks.schedulesFile, env.moduleHooks.schedules);
    flushEnvironment(env);
    setAsideEnvironment(env);
    env.moduleHooks.stop?.();
    assert.deepEqual(appOf(dataDir).spaces.find((x) => x.id === ID).members, [], 'nobody is stored in it yet');
  }
  const schedules = () => JSON.parse(fs.readFileSync(path.join(dataDir, 'modules', 'schedules.json'), 'utf8'));

  s = await start(dataDir);
  admin = await s.signIn('admin');
  const T = { admin, olive: await s.signIn('olive'), mia: await s.signIn('mia'), theo: await s.signIn('theo') };
  const everyone = appOf(dataDir).users.filter((u) => !u.agent).map((u) => u.key).sort();
  const stored = () => appOf(dataDir).spaces.find((x) => x.id === ID);

  await test('after a start its chat, event, reminder and guest link are still there', async () => {
    const chat = await s.call('GET', `/api/spaces/${ID}/chat`, { token: T.theo });
    assert.ok(chat.status === 200 && chat.json.messages.some((m) => m.text === 'an old hello'), chat.text);
    const events = await s.call('GET', `/api/modules/calendar/data?scope=space&space=${ID}`, { token: T.theo });
    assert.ok(events.status === 200 && events.text.includes('Hall night'), events.text);
    assert.ok(schedules().some((x) => x.spaceId === ID), 'the reminder waits');
    assert.equal(stored().guestToken, GUEST);
    assert.equal((await s.call('GET', `/api/spaces/${ID}/chat?guest=${GUEST}`)).status, 200, 'the guest link still opens it');
  });
  await test('every person is a member and no agent is; nobody is told; the write is marked', async () => {
    assert.deepEqual([...stored().members].sort(), everyone);
    assert.ok(!stored().members.includes(agentKey), 'the agent is left out');
    assert.equal(appOf(dataDir).lobbyShown, true);
    for (const who of ['olive', 'mia', 'theo']) assert.ok(!(await s.call('GET', '/api/notifications', { token: T[who] })).text.includes('Little Hall'), `${who} is not told`);
    const card = (await s.call('GET', '/api/presence', { token: T.theo })).json.spaces.find((x) => x.id === ID);
    assert.ok(card && card.mine === true && /^#[0-9a-f]{6}$/.test(card.tone), JSON.stringify(card));
  });
  await test("only the Calendar's tab shows, for an owner and a member", async () => {
    for (const who of ['olive', 'theo']) {
      const r = await s.call('GET', `/api/spaces/${ID}/layouts`, { token: T[who] });
      assert.equal(r.status, 200, r.text);
      assert.ok(stored().tabs.hide.length > 2 && !stored().tabs.hide.includes('calendar'), JSON.stringify(stored().tabs));
      const shown = (r.json.system || r.json.layouts || []).filter((l) => !stored().tabs.hide.includes(l.id)).map((l) => l.id);
      assert.deepEqual(shown, ['calendar'], `${who}: ${JSON.stringify(shown)}`);
    }
    const mods = (await s.call('GET', `/api/modules/for-space?space=${ID}`, { token: T.theo })).json.modules.map((m) => m.id);
    assert.ok(mods.includes('todo') && mods.includes('calendar'), `the others are on, only without a tab: ${mods}`);
  });
  await test('its chat takes a picture', async () => {
    const r = await s.call('POST', `/api/spaces/${ID}/chat/pictures?file=a.png`, { token: T.theo, raw: PNG, type: 'image/png' });
    assert.equal(r.status, 200, r.text);
  });
  await test('no answer has isLobby', async () => {
    const urls = ['/api/spaces', `/api/spaces/${ID}`, '/api/presence', '/api/today', '/api/me', '/api/users', '/api/me/calendars', '/api/modules', `/api/modules/for-space?space=${ID}`, `/api/spaces/${ID}/dashboard`, `/api/spaces/${ID}/layouts`, '/api/environment/templates'];
    for (const token of [T.olive, T.theo]) for (const url of urls) assert.ok(!(await s.call('GET', url, { token })).text.includes('isLobby'), url);
    const key = appOf(dataDir).secrets.stream;
    for (const url of ['/api/spaces', '/api/status', '/api/presence']) { const r = await s.call('GET', `${url}?s=${encodeURIComponent(key)}`); assert.ok(r.status === 200 && !r.text.includes('isLobby'), `${url} for the access key`); }
  });

  const refusedAsUnknown = async (who) => {
    const token = T[who];
    const asks = (id) => [['GET', `/api/spaces/${id}/chat`], ['POST', `/api/spaces/${id}/chat`, { text: 'hi' }], ['GET', `/api/modules/calendar/data?scope=space&space=${id}`], ['POST', '/api/token', { space: id }], ['POST', '/api/call/join', { space: id }], ['POST', `/api/spaces/${id}/join`, {}], ['GET', `/api/spaces/${id}/look`], ['GET', `/api/spaces/${id}/layouts`], ['GET', `/api/spaces/${id}/dashboard`], ['GET', `/api/live?space=${id}`], ['GET', `/api/spaces/${id}/tags`]];
    const [here, unknown] = [asks(ID), asks('nosuch11')];
    for (let i = 0; i < here.length; i += 1) {
      const [a, b] = [await s.call(here[i][0], here[i][1], { token, body: here[i][2] }), await s.call(unknown[i][0], unknown[i][1], { token, body: unknown[i][2] })];
      assert.ok(a.status >= 400 && a.status < 500, `${here[i].slice(0, 2).join(' ')} is refused to ${who}: ${a.status}`);
      assert.deepEqual([a.status, a.text], [b.status, b.text], `${here[i].slice(0, 2).join(' ')} for ${who} reads as an unknown id`);
    }
    // The bell keeps what was already told to them (that they were taken out), as for any space; every other answer is without it.
    for (const url of ['/api/spaces', '/api/presence', '/api/today', '/api/search?q=hall']) {
      const { notices, ...rest } = (await s.call('GET', url, { token })).json;
      assert.ok(!JSON.stringify(rest).includes('Little Hall') && !JSON.stringify(rest).includes('Hall night'), `${url} says nothing of it to ${who}: ${JSON.stringify(rest).slice(0, 400)}`);
      assert.ok((notices || []).every((n) => n.spaceId !== ID || n.about?.kind === 'added'), `${url}: ${JSON.stringify(notices)}`);
    }
  };
  await test('an account made afterwards is not in it, and is refused it as an unknown id', async () => {
    const r = await s.call('POST', '/api/users', { token: T.admin, body: { login: 'newt', displayName: 'newt', role: 'member', password: 'memberpass1234' } });
    assert.equal(r.status, 201, r.text);
    T.newt = await s.signIn('newt');
    assert.ok(!stored().members.includes(r.json.user.key));
    await refusedAsUnknown('newt');
  });
  await test('an owner takes a person out: refused its chat, events and call, as an unknown id', async () => {
    const before = stored().members;
    const r = await s.call('PATCH', `/api/spaces/${ID}`, { token: T.olive, body: { members: before.filter((k) => k !== keys.theo) } });
    assert.equal(r.status, 200, r.text);
    await refusedAsUnknown('theo');
  });
  await test('an owner shows another tab, gives it a template, moves it, turns the guest link off', async () => {
    const hide = stored().tabs.hide.filter((x) => x !== 'todo');
    let r = await s.call('PATCH', `/api/spaces/${ID}`, { token: T.olive, body: { tabs: { hide } } });
    assert.equal(r.status, 200, r.text);
    r = await s.call('POST', '/api/spaces/order', { token: T.olive, body: { order: [other, ID] } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(appOf(dataDir).spaces.map((x) => x.id).slice(0, 2), [other, ID], 'it moves like any space');
    r = await s.call('DELETE', `/api/spaces/${ID}/guest-link`, { token: T.olive });
    assert.equal(r.status, 200, r.text);
    assert.equal((await s.call('GET', `/api/spaces/${ID}/chat?guest=${GUEST}`)).status, 401, 'the link is off');
    r = await s.call('PATCH', `/api/spaces/${ID}`, { token: T.olive, body: { tone: '#336699', welcomeNote: 'Hello', closed: false, entry: 'invited' } });
    assert.equal(r.status, 200, r.text);
  });
  await s.stop();

  // --- its reminder comes due over a restart ---------------------------------------------------------------------------
  const due = schedules().map((x) => (x.spaceId === ID ? { ...x, at: Date.now() - 1000 } : x));
  fs.writeFileSync(path.join(dataDir, 'modules', 'schedules.json'), JSON.stringify(due));
  s = await start(dataDir);
  for (const who of Object.keys(T)) T[who] = await s.signIn(who);
  await test('a restart puts nobody back and hides no tab again', async () => {
    assert.ok(!stored().members.includes(keys.theo));
    assert.ok(!stored().tabs.hide.includes('todo'), 'To-do stays shown');
    await refusedAsUnknown('theo');
    await refusedAsUnknown('newt');
  });
  await test('its reminder reaches every member, and not the person taken out', async () => {
    const bell = async (who) => (await s.call('GET', '/api/notifications', { token: T[who] })).text.includes('Hall night');
    await waitFor(() => bell('mia'), { what: 'the reminder', timeoutMs: 40000 });
    for (const who of ['admin', 'olive']) assert.ok(await bell(who), who);
    assert.ok(!(await bell('theo')) && !(await bell('newt')));
  });
  await test('an owner empties the list: it stays empty after a restart', async () => {
    assert.equal((await s.call('PATCH', `/api/spaces/${ID}`, { token: T.olive, body: { members: [] } })).status, 200);
    await s.stop();
    s = await start(dataDir);
    assert.deepEqual(stored().members, []);
    assert.equal((await s.call('PATCH', `/api/spaces/${ID}`, { token: T.olive, body: { members: [keys.mia, keys.olive] } })).status, 200);
  });

  // --- deleting it (step 3) --------------------------------------------------------------------------------------------
  // An event today and a reminder in it, and the same in the other space, which must still come: both fall due while the server is stopped.
  await s.stop();
  {
    const env = buildEnvironment(dataDir, { log: () => {} });
    const at = new Date(); at.setHours(23, 58, 0, 0);
    for (const [space, title] of [[ID, 'Hall supper'], [other, 'Trip supper']]) {
      env.moduleData.put('calendar', `space:${space}`, 'event:e9', { title, allDay: false, start: at.toISOString(), end: null, desc: '', remind: 30, repeat: null }, { by: keys.mia });
      env.moduleHooks.schedules.push({ id: `calendar|space:${space}|remind:e9`, module: 'calendar', scopeKey: `space:${space}`, spaceId: space, key: 'remind:e9', at: Date.now() + 86400000, payload: null, notify: { to: 'space', title, body: 'Soon' }, repeat: null, by: keys.mia });
    }
    env.moduleHooks.write(env.moduleHooks.schedulesFile, env.moduleHooks.schedules);
    flushEnvironment(env);
    setAsideEnvironment(env);
    env.moduleHooks.stop?.();
  }
  s = await start(dataDir);
  const today = async () => { const { notices, ...rest } = (await s.call('GET', '/api/today', { token: T.mia })).json; return JSON.stringify(rest); };
  await test('an owner deletes it, a member may not: gone from Home, Today and the calls, as an unknown id', async () => {
    assert.ok((await today()).includes('Hall supper') && (await today()).includes('Trip supper'), 'both events are in Today first');
    assert.ok(schedules().some((x) => x.spaceId === ID), 'and its reminder waits');
    assert.equal((await s.call('DELETE', `/api/spaces/${ID}`, { token: T.mia })).status, 403, 'a member may not');
    const r = await s.call('DELETE', `/api/spaces/${ID}`, { token: T.olive });
    assert.equal(r.status, 200, r.text);
    assert.ok(!(await today()).includes('Hall supper') && (await today()).includes('Trip supper'), 'only its event is gone');
    await refusedAsUnknown('mia');
    await refusedAsUnknown('olive');
    assert.equal((await s.call('DELETE', `/api/spaces/${ID}`, { token: T.olive })).status, 404, 'again is a 404');
  });
  await s.stop();
  assert.ok(!schedules().some((x) => x.spaceId === ID), 'no reminder of it is left');
  fs.writeFileSync(path.join(dataDir, 'modules', 'schedules.json'), JSON.stringify(schedules().map((x) => (x.key === 'remind:e9' ? { ...x, at: Date.now() - 1000 } : x))));
  s = await start(dataDir);
  await test('after a restart it does not come back and its reminder does not fire', async () => {
    assert.equal(stored(), undefined, 'not stored');
    assert.ok(!(await s.call('GET', '/api/spaces', { token: T.admin })).json.spaces.some((x) => x.id === ID));
    const bell = async () => (await s.call('GET', '/api/notifications', { token: T.mia })).text;
    await waitFor(async () => (await bell()).includes('Trip supper'), { what: "the other space's reminder", timeoutMs: 40000 });
    assert.ok(!(await bell()).includes('Hall supper') && !(await bell()).includes('Hall night'), 'nothing from it, the old notice included');
    assert.ok(!(await today()).includes('Hall supper'));
    await refusedAsUnknown('mia');
  });
} finally {
  await s.stop();
}

// --- the one-time write on its own ---------------------------------------------------------------------------------------
await test('the write: an owner\'s stored tabs stay, no Calendar means no tabs, and an environment with none is left as it is', () => {
  const made = (space, ids) => {
    const dir = temp();
    fs.writeFileSync(path.join(dir, 'app.json'), JSON.stringify({ spaces: space ? [space] : [], users: [{ key: 'ann1', login: 'ann', role: 'member' }] }));
    const store = new Store(dir);
    store.workspaceIds = () => ids;
    return store;
  };
  const own = made(OLD({ tabs: { hide: ['calendar'] } }), ['calendar', 'todo', 'conference']);
  assert.equal(own.showOldLobby(), true);
  assert.deepEqual([own.data.spaces[0].members, own.data.spaces[0].tabs], [['ann1'], { hide: ['calendar'] }]);
  const plain = made(OLD(), ['calendar', 'conference', 'todo']);
  plain.showOldLobby();
  assert.deepEqual(plain.data.spaces[0].tabs, { hide: ['conference', 'todo'] });
  assert.equal(plain.showOldLobby(), false, 'once');
  const bare = made(OLD(), ['conference', 'todo']);
  bare.showOldLobby();
  assert.equal('tabs' in bare.data.spaces[0], false);
  const none = made(null, ['calendar']);
  assert.deepEqual([none.showOldLobby(), none.data.spaces, 'lobbyShown' in none.data], [false, [], false]);
});

for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
console.log(failed ? `check-old-lobby: ${failed} failed` : 'check-old-lobby: ok');
process.exit(failed ? 1 : 0);
