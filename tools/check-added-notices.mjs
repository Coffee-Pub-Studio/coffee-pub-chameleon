#!/usr/bin/env node
/*
 * check-added-notices.mjs -- the bell's notices for being added to a space, taken off one, and a role change
 * (documentation/plans/plan-added-notices.md, step 1; server/added-notices.js).
 *   - The rule on its own: who is told (one notice per person, never the person who did it, an agent, a host admin's
 *     stand-in, a demo account, or an account that is gone), the words, and what a notice opens.
 *     A taken-off notice carries no space, so it is never hidden for being about a space the person may no longer enter.
 *   - The settled rule: added is settled when the person is no longer a member, taken off when they are one again, a role
 *     when the tick or the role is no longer what it said, and a space that is gone settles all of them.
 *   - A real server: POST /api/spaces, PATCH /api/spaces/:id (members), DELETE /api/spaces/:id/members/:key, PATCH
 *     /api/users/:key/spaces/:spaceId (moderator) and PATCH /api/users/:key (role) tell the right person once and never the
 *     doer or a demo account; a newer role notice replaces an unread older one; added then taken off leaves only the second;
 *     someone who is not in a space is never told its name.
 * No network beyond localhost, no LiveKit.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { membersChanged, roleChanged, settled } = require('../server/added-notices.js');

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};

// --- the rule on its own -------------------------------------------------------------------------------------------
const people = {
  doer: { key: 'doer' }, ana: { key: 'ana' }, bo: { key: 'bo' }, bot: { key: 'bot', agent: true }, stand: { key: 'stand', hostAdmin: true }, demo: { key: 'demo', demo: true },
};
const userByKey = (k) => people[k] || null;
const camp = { id: 'camp1', name: 'Camp' };

await test('rule: a bulk add is one notice per person, and never the doer, an agent, a stand-in or a demo account', () => {
  const out = membersChanged({ space: camp, before: ['doer'], after: ['doer', 'ana', 'bo', 'bot', 'stand', 'demo', 'gone'], by: 'doer', byName: 'Dee', userByKey });
  assert.deepEqual(out.map((x) => x.to), [['ana'], ['bo']]);
  const [a] = out;
  assert.equal(a.title, 'You were added to Camp');
  assert.equal(a.body, 'Dee added you.');
  assert.equal(a.href, '/#join=camp1');
  assert.equal(a.spaceId, 'camp1');
  assert.deepEqual(a.about, { kind: 'added', space: 'camp1', change: 'added' });
});
await test('rule: the person who did it is never told, even adding themselves', () => {
  assert.deepEqual(membersChanged({ space: camp, before: [], after: ['doer'], by: 'doer', userByKey }), []);
});
await test('rule: taken off says so, opens nothing and carries no space', () => {
  const [r, ...rest] = membersChanged({ space: camp, before: ['ana', 'bot'], after: [], by: 'doer', byName: 'Dee', userByKey });
  assert.deepEqual(rest, []);
  assert.equal(r.title, 'You were taken off Camp');
  assert.equal(r.body, 'Dee took you off it.');
  assert.equal(r.href, undefined);
  assert.equal(r.spaceId, null);
  assert.deepEqual(r.about, { kind: 'added', space: 'camp1', change: 'removed' });
});
await test('rule: an unchanged list tells nobody', () => {
  assert.equal(membersChanged({ space: { id: 'lobby', name: 'Lobby' }, before: [], after: ['ana'], by: 'doer', userByKey }).length, 1, 'the old Lobby is a space like any other');
  assert.deepEqual(membersChanged({ space: camp, before: ['ana'], after: ['ana'], by: 'doer', userByKey }), []);
});
await test('rule: the words come from the word function', () => {
  const word = (key, o = {}) => (key === 'space' ? 'Campaign' : key === 'moderator' ? (o.a ? 'a Keeper' : 'Keeper') : key === 'owner' ? (o.a ? 'a Founder' : 'Founder') : key === 'member' ? (o.a ? 'a Player' : 'Player') : key);
  const named = { id: 'c', name: '' };
  assert.equal(membersChanged({ space: named, before: [], after: ['ana'], by: 'doer', userByKey, word })[0].title, 'You were added to Campaign');
  assert.equal(roleChanged({ person: 'ana', space: camp, from: 'member', to: 'moderator', by: 'doer', userByKey, word })[0].title, 'You are now a Keeper in Camp');
  assert.equal(roleChanged({ person: 'ana', from: 'member', to: 'owner', by: 'doer', environmentName: 'Home Base', userByKey, word })[0].title, 'You are now a Founder of Home Base');
  assert.equal(roleChanged({ person: 'ana', from: 'owner', to: 'member', by: 'doer', environmentName: 'Home Base', userByKey, word })[0].title, 'You are now a Player of Home Base');
});
await test('rule: a moderator tick', () => {
  const [on] = roleChanged({ person: 'ana', space: camp, from: 'member', to: 'moderator', by: 'doer', byName: 'Dee', userByKey });
  assert.equal(on.title, 'You are now a moderator in Camp');
  assert.equal(on.body, 'Dee made you one.');
  assert.equal(on.href, '/#join=camp1');
  assert.equal(on.spaceId, 'camp1');
  assert.equal(on.group, 'role:camp1');
  assert.deepEqual(on.about, { kind: 'role', space: 'camp1', role: 'moderator', on: true });
  const [off] = roleChanged({ person: 'ana', space: camp, from: 'moderator', to: 'member', by: 'doer', byName: 'Dee', userByKey });
  assert.equal(off.title, 'You are no longer a moderator in Camp');
  assert.equal(off.body, 'Dee changed it.');
  assert.deepEqual(roleChanged({ person: 'ana', space: camp, from: 'visitor', to: 'visitor', by: 'doer', userByKey }), []);
});
await test('rule: to and from visitor', () => {
  const said = (from, to) => roleChanged({ person: 'ana', space: camp, from, to, by: 'doer', byName: 'Dee', userByKey })[0];
  for (const from of ['member', 'moderator']) {
    assert.deepEqual([said(from, 'visitor').title, said(from, 'visitor').body], ['You are now a visitor in Camp', 'Dee changed it.']);
    assert.deepEqual(said(from, 'visitor').about, { kind: 'role', space: 'camp1', role: 'visitor', on: true });
  }
  assert.equal(said('visitor', 'member').title, 'You are now a member in Camp');
  assert.deepEqual(said('visitor', 'member').about, { kind: 'role', space: 'camp1', role: 'member', on: true });
  assert.equal(said('visitor', 'moderator').title, 'You are now a moderator in Camp');
  assert.deepEqual(roleChanged({ person: 'ana', space: camp, from: true, to: false, by: 'doer', userByKey }), [], 'a level only');
});
await test('rule: an environment role, owner or member only; no one for the doer, an agent or a demo account', () => {
  const [o] = roleChanged({ person: 'ana', from: 'member', to: 'owner', by: 'doer', byName: 'Dee', environmentName: 'Home', userByKey });
  assert.equal(o.href, '/');
  assert.equal(o.spaceId, null);
  assert.equal(o.group, 'role:environment');
  assert.deepEqual(o.about, { kind: 'role', space: null, role: 'owner', on: true });
  assert.equal(o.body, 'Dee made you one.');
  assert.equal(roleChanged({ person: 'ana', from: 'owner', to: 'member', by: 'doer', byName: 'Dee', userByKey })[0].body, 'Dee changed your role.');
  assert.deepEqual(roleChanged({ person: 'ana', from: 'member', to: 'admin', by: 'doer', userByKey }), []);
  for (const who of ['doer', 'bot', 'stand', 'demo', 'gone']) assert.deepEqual(roleChanged({ person: who, from: 'member', to: 'owner', by: 'doer', userByKey }), [], who);
});
await test('rule: when a notice is settled', () => {
  const members = { camp1: ['ana', 'vic'] };
  const levels = { ana: 'moderator', vic: 'visitor' };
  const state = {
    space: (id) => (members[id] ? { id } : null),
    isMember: (id, k) => (members[id] || []).includes(k),
    level: (k) => levels[k] || 'member',
    role: (k) => (k === 'ana' ? 'owner' : null),
  };
  const note = (about) => ({ module: '$modules', about });
  const added = note({ kind: 'added', space: 'camp1', change: 'added' });
  const removed = note({ kind: 'added', space: 'camp1', change: 'removed' });
  assert.equal(settled(added, 'ana', state), false);
  assert.equal(settled(added, 'bo', state), true, 'no longer a member');
  assert.equal(settled(removed, 'ana', state), true, 'a member again');
  assert.equal(settled(removed, 'bo', state), false);
  assert.equal(settled(note({ kind: 'added', space: 'gone', change: 'added' }), 'ana', state), true, 'the space is gone');
  assert.equal(settled(note({ kind: 'role', space: 'camp1', role: 'moderator', on: true }), 'ana', state), false);
  assert.equal(settled(note({ kind: 'role', space: 'camp1', role: 'moderator', on: false }), 'ana', state), true, 'a moderator again');
  assert.equal(settled(note({ kind: 'role', space: 'camp1', role: 'moderator', on: true }), 'bo', state), true, 'no longer in it');
  assert.equal(settled(note({ kind: 'role', space: 'camp1', role: 'visitor', on: true }), 'vic', state), false);
  assert.equal(settled(note({ kind: 'role', space: 'camp1', role: 'member', on: true }), 'vic', state), true, 'a visitor again');
  assert.equal(settled(note({ kind: 'role', space: null, role: 'owner', on: true }), 'ana', state), false);
  assert.equal(settled(note({ kind: 'role', space: null, role: 'member', on: true }), 'ana', state), true, 'no longer a member');
  assert.equal(settled(note({ kind: 'new', id: 'polls' }), 'ana', state), false, 'other kinds are not this rule\'s');
});

// --- a real server ------------------------------------------------------------------------------------------------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'check-added-notices-'));
async function startServer(dataDir) {
  plainData(dataDir);
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, TZ: 'UTC', ADMIN_PASSWORD: 'testpass1234' },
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
  return { port, output: () => out, stop: () => new Promise((resolve) => { if (child.exitCode !== null || child.signalCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); }) };
}
function call(server, method, urlPath, { body, cookie } = {}) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
  const headers = { host: `localhost:${server.port}`, accept: 'application/json' };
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
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
const cookieOf = (res) => [].concat(res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
const login = async (server, who, password) => cookieOf(await call(server, 'POST', '/api/login', { body: { login: who, password } }));
const host = (res) => (res.json?.notifications || []).filter((x) => x.module === '$modules');
const titles = (res) => host(res).map((x) => x.title);

const dir = path.join(tmp, 'data');
let server;
try {
  server = await startServer(dir);
  const admin = await login(server, 'admin', 'testpass1234');
  const PW = 'member-password-1';
  const keys = {};
  const cookies = {};
  for (const [login_, extra] of [['maria', {}], ['bo', {}], ['dee', {}], ['demo', { demo: true }]]) {
    const made = await call(server, 'POST', '/api/users', { cookie: admin, body: { login: login_, displayName: login_[0].toUpperCase() + login_.slice(1), role: 'member', password: PW, ...extra } });
    assert.equal(made.status, 201, made.text);
    keys[login_] = made.json.user.key;
    cookies[login_] = await login(server, login_, PW);
  }
  const bell = (who) => call(server, 'GET', '/api/notifications', { cookie: cookies[who] });
  let space;
  let setting;

  await test('live: making a space with people in it tells each of them once, and not the maker or a demo account', async () => {
    const made = await call(server, 'POST', '/api/spaces', { cookie: admin, body: { name: 'Camp', members: [keys.maria, keys.bo, keys.demo] } });
    assert.equal(made.status, 200, made.text);
    space = made.json.space;
    for (const who of ['maria', 'bo']) {
      const res = await bell(who);
      assert.deepEqual(titles(res), ['You were added to Camp'], who);
      const [note] = host(res);
      assert.equal(note.spaceId, space.id);
      assert.equal(note.href, `/#join=${space.id}`);
      assert.equal(note.icon, 'user-plus');
      assert.match(note.body, /^.+ added you\.$/);
    }
    assert.deepEqual(titles(await bell('demo')), []);
    const mine = await call(server, 'GET', '/api/notifications', { cookie: admin });
    assert.deepEqual(titles(mine).filter((t) => /added to|taken off/.test(t)), []);
    assert.deepEqual(titles(await bell('dee')), [], 'not in it, not told');
  });

  await test('live: taking someone off tells them once; their earlier added notice leaves the bell', async () => {
    const res = await call(server, 'PATCH', `/api/spaces/${space.id}`, { cookie: admin, body: { members: [keys.maria] } });
    assert.equal(res.status, 200, res.text);
    const list = await bell('bo');
    assert.deepEqual(titles(list), ['You were taken off Camp']);
    const [note] = host(list);
    assert.equal(note.icon, 'user-minus');
    assert.equal(note.href, undefined);
    assert.equal(note.spaceId, null);
    assert.deepEqual(titles(await bell('maria')), ['You were added to Camp'], 'the one who stayed is told nothing new');
  });

  await test('live: put back, the taken-off notice leaves and an added one comes', async () => {
    const res = await call(server, 'PATCH', `/api/spaces/${space.id}`, { cookie: admin, body: { members: [keys.maria, keys.bo, keys.dee] } });
    assert.equal(res.status, 200, res.text);
    assert.deepEqual(titles(await bell('bo')), ['You were added to Camp']);
    assert.deepEqual(titles(await bell('dee')), ['You were added to Camp']);
    assert.deepEqual(titles(await bell('maria')), ['You were added to Camp']);
  });

  await test('live: a moderator tick tells the person, and the next one replaces it', async () => {
    let res = await call(server, 'PATCH', `/api/users/${keys.maria}/spaces/${space.id}`, { cookie: admin, body: { level: 'moderator' } });
    assert.equal(res.status, 200, res.text);
    let list = await bell('maria');
    assert.deepEqual(titles(list).filter((t) => /moderator/.test(t)), ['You are now a moderator in Camp']);
    assert.equal(host(list).find((x) => /moderator/.test(x.title)).icon, 'user-shield');
    // the same tick again changes nothing and tells nobody
    await call(server, 'PATCH', `/api/users/${keys.maria}/spaces/${space.id}`, { cookie: admin, body: { level: 'moderator' } });
    assert.equal(titles(await bell('maria')).filter((t) => /moderator/.test(t)).length, 1);
    res = await call(server, 'PATCH', `/api/users/${keys.maria}/spaces/${space.id}`, { cookie: admin, body: { level: 'member' } });
    assert.equal(res.status, 200, res.text);
    list = await bell('maria');
    assert.deepEqual(titles(list).filter((t) => /moderator/.test(t)), ['You are no longer a moderator in Camp'], 'replaced, not added');
  });

  await test('live: an environment role tells the person, replaced by the next, and the doer is never told', async () => {
    let res = await call(server, 'PATCH', `/api/users/${keys.dee}`, { cookie: admin, body: { role: 'owner' } });
    assert.equal(res.status, 200, res.text);
    let list = await bell('dee');
    const env = (await call(server, 'GET', '/api/me', { cookie: admin })).json;
    assert.ok(titles(list).some((t) => /^You are now an owner of .+/.test(t)), titles(list).join(' | '));
    assert.equal(host(list).find((x) => /owner of/.test(x.title)).href, '/');
    res = await call(server, 'PATCH', `/api/users/${keys.dee}`, { cookie: admin, body: { role: 'member' } });
    list = await bell('dee');
    assert.deepEqual(titles(list).filter((t) => /^You are now/.test(t)).map((t) => t.replace(/ of .*/, '')), ['You are now a member']);
    // a change that is not one (the same role, a new display name) tells nobody
    await call(server, 'PATCH', `/api/users/${keys.dee}`, { cookie: admin, body: { displayName: 'Dee D', role: 'member' } });
    assert.equal(titles(await bell('dee')).filter((t) => /^You are now/.test(t)).length, 1);
    assert.deepEqual(titles(await call(server, 'GET', '/api/notifications', { cookie: admin })).filter((t) => /^You are now/.test(t)), []);
    void env; void setting;
  });

  await test('live: DELETE a member tells them; a person outside a space never learns its name', async () => {
    const secret = (await call(server, 'POST', '/api/spaces', { cookie: admin, body: { name: 'Secret plans', members: [keys.maria] } })).json.space;
    const res = await call(server, 'DELETE', `/api/spaces/${secret.id}/members/${keys.maria}`, { cookie: admin });
    assert.equal(res.status, 200, res.text);
    assert.ok(titles(await bell('maria')).includes('You were taken off Secret plans'));
    for (const who of ['bo', 'dee', 'demo']) assert.ok(!JSON.stringify((await bell(who)).json).includes('Secret plans'), `${who} sees nothing of it`);
    assert.equal((await call(server, 'DELETE', `/api/spaces/${secret.id}/members/${keys.maria}`, { cookie: admin })).status, 404, 'not in it: no notice, the refusal as before');
    assert.equal(titles(await bell('maria')).filter((t) => /Secret plans/.test(t)).length, 1);
  });
} finally {
  if (server) await server.stop();
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(failed ? `${failed} failed, ${n} passed` : `check-added-notices: ${n} checks passed`);
process.exit(failed ? 1 : 0);
