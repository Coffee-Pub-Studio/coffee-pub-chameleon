#!/usr/bin/env node
/*
 * check-get-started.mjs -- Get started on Today, the server's half (GitHub #2270, server/get-started.js), on throwaway servers:
 *   - an owner reads both groups, a member only their own; each row's done mark follows what is really there (an icon or a saved look, a
 *     welcome note, a space, another person who is not whoever runs the server, a picture, a connected agent, the app);
 *   - the email row is the owners' and may be skipped, is done once a mail account can send (an SMTP one saved; a stopped Gmail is
 *     not), and says Google only where the server offers it;
 *   - a row whose feature is off is not there: the terms with no text, Connect your AI with Agents off or the server's switch off;
 *   - with a text set, the terms row is done once agreed, and an account that has not agreed reaches neither Today nor the list;
 *   - Skip only for the optional rows, doing one after skipping counts as done, Hide is each person's own, both survive a restart;
 *   - the picture's scene is the one the environment's template names, the shopfront without one; the sign's icon is the owner's home icon,
 *     else the template's, else none;
 *   - a guest, the access key and an agent are refused; a demo account has no list; GET /api/me says how many are left.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { getStarted, cleanGetStarted } = createRequire(import.meta.url)('../server/get-started.js');
let n = 0;
let failed = 0;
const test = async (name, fn) => { try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); } };
const PASSWORD = 'member-password-1';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

async function boot(dir, env = {}) {
  plainData(dir);
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: dir, PORT: '0', DATA_DIR: dir, LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret', ADMIN_PASSWORD: 'admin-password-1', ...env } });
  let out = '';
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error(`the server did not start:\n${out}`)); }, 30000);
    const on = (d) => { out += d; const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', on);
    child.stderr.on('data', on);
    child.once('exit', (c) => { clearTimeout(timer); reject(new Error(`the server stopped (${c}):\n${out}`)); });
  });
  const call = async (method, url, { token, body, raw } = {}) => {
    const res = await fetch(`http://localhost:${port}${url}`, { method, headers: { 'content-type': raw ? 'image/png' : 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: raw || (body === undefined ? undefined : JSON.stringify(body)) });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  const signIn = async (login, password = PASSWORD) => (await call('POST', '/api/login', { body: { login, password } })).json.token;
  return { call, signIn, stop: () => new Promise((resolve) => { child.once('exit', resolve); child.kill('SIGTERM'); }) };
}
const state = (view) => Object.fromEntries(view.rows.map((r) => [r.id, r.state]));
const URL_ = '/api/me/get-started';
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-get-started-'));
const servers = [];
try {
  await test('what is stored is cleaned, and nothing is stored while there is nothing', () => {
    assert.equal(cleanGetStarted({ hidden: false, skipped: ['profile', 'x'], app: 'yes' }), null);
    assert.deepEqual(cleanGetStarted({ hidden: true, skipped: ['app', 'ai', 'ai'], app: true, more: 1 }), { hidden: true, skipped: ['ai', 'app'], app: true });
  });
  await test('no list for an agent, the host admin\'s stand-in, a demo account or nobody', () => {
    const store = { settings: {}, iconPath: () => null, welcomeNote: null, spaces: [], users: [] };
    const { view } = getStarted({ store: () => store, hasOwnerRights: () => true, terms: () => null, agents: () => null, mayPicture: () => true });
    for (const u of [null, { key: 'a', agent: true }, { key: 'a', hostAdmin: true }, { key: 'a', demo: true }]) assert.equal(view(u), null, JSON.stringify(u));
    assert.ok(view({ key: 'a' }));
  });
  await test('the app row offers Notices only while mail is set up', () => {
    const store = { settings: {}, iconPath: () => null, welcomeNote: null, spaces: [], users: [] };
    const app = (on) => getStarted({ store: () => store, hasOwnerRights: () => false, terms: () => null, agents: () => null, mayPicture: () => true, mailOn: () => on }).view({ key: 'a' }).rows.find((r) => r.id === 'app');
    assert.equal(app(true).notices, true);
    assert.ok(!('notices' in app(false)));
  });

  await test('the email row: an owner\'s, optional, not there where mail can\'t be set, Google only where offered', () => {
    const store = { settings: {}, iconPath: () => null, welcomeNote: null, spaces: [], users: [] };
    const email = (mailAccount, owner = true) => getStarted({ store: () => store, hasOwnerRights: () => owner, terms: () => null, agents: () => null, mayPicture: () => true, mailAccount }).view({ key: 'a' }).rows.find((r) => r.id === 'email');
    assert.deepEqual(email(() => ({ ready: false, google: false })), { id: 'email', group: 'everyone', state: 'open', optional: true });
    assert.deepEqual(email(() => ({ ready: true, google: true })), { id: 'email', group: 'everyone', state: 'done', optional: true, google: true });
    assert.equal(email(() => null), undefined);
    assert.equal(email(() => ({ ready: false, google: true }), false), undefined, 'a member has none');
  });

  const dir = path.join(base, 'one');
  fs.mkdirSync(dir);
  let srv = await boot(dir, { AGENT_TOKENS: 'true' });
  servers.push(srv);
  const admin = await srv.signIn('admin', 'admin-password-1');
  const make = async (login, role) => (await srv.call('POST', '/api/users', { token: admin, body: { login, displayName: login, role, password: PASSWORD } })).json.user.key;
  await make('olive', 'owner');
  let olive = await srv.signIn('olive');
  const today = async (token) => (await srv.call('GET', '/api/today', { token })).json.getStarted;
  const patch = (token, body) => srv.call('PATCH', URL_, { token, body });

  await test('a new owner: everything open, both groups, no terms and no AI while they are off', async () => {
    const v = await today(olive);
    assert.deepEqual(v.rows.map((r) => [r.id, r.group, r.state, r.optional === true]), [
      ['look', 'everyone', 'open', false], ['welcome', 'everyone', 'open', true], ['space', 'everyone', 'open', false], ['people', 'everyone', 'open', false], ['email', 'everyone', 'open', true],
      ['profile', 'you', 'open', false], ['app', 'you', 'open', true],
    ]);
    assert.deepEqual([v.hidden, v.left], [false, 7]);
    assert.ok(!('google' in v.rows.find((r) => r.id === 'email')), 'no Google app here');
    assert.equal((await srv.call('GET', '/api/me', { token: olive })).json.getStartedLeft, 7);
  });
  await test('each row is ticked by what is really there', async () => {
    assert.equal((await srv.call('PATCH', '/api/settings', { token: olive, body: { allowRegistration: false } })).status, 200);
    assert.equal(state(await today(olive)).look, 'open', 'another setting is not the look');
    await srv.call('PATCH', '/api/settings', { token: olive, body: { environmentName: 'Friday Pub' } });
    assert.equal(state(await today(olive)).look, 'done');
    await srv.call('PUT', '/api/environment/welcome', { token: olive, body: { text: 'Hello' } });
    assert.equal(state(await today(olive)).welcome, 'done');
    await srv.call('PUT', '/api/environment/welcome', { token: olive, body: { text: '' } });
    assert.equal(state(await today(olive)).welcome, 'open', 'the note taken away opens it again');
    assert.equal((await srv.call('POST', '/api/spaces', { token: olive, body: { name: 'Portugal' } })).status, 200);
    assert.equal(state(await today(olive)).space, 'done');
    assert.equal(state(await today(olive)).people, 'open');
    await make('lee', 'member');
    assert.equal(state(await today(olive)).people, 'done');
  });
  await test('the scene and the sign follow the template, live; the owner\'s own icon wins', async () => {
    const seen = async () => { const v = await today(olive); return [v.scene, v.icon]; };
    assert.deepEqual(await seen(), ['shopfront', null]);
    for (const [template, want] of [['games', ['castle', 'dice-d20']], ['travel', ['camper-van', 'suitcase-rolling']]]) {
      assert.equal((await srv.call('PATCH', '/api/settings', { token: admin, body: { template } })).status, 200);
      assert.deepEqual(await seen(), want);
    }
    assert.equal((await srv.call('PATCH', '/api/settings', { token: olive, body: { homeIcon: 'couch' } })).status, 200);
    assert.deepEqual(await seen(), ['camper-van', 'couch']);
    assert.equal((await srv.call('PATCH', '/api/settings', { token: olive, body: { homeIcon: null } })).status, 200);
    assert.deepEqual(await seen(), ['camper-van', 'suitcase-rolling']);
  });
  const lee = await srv.signIn('lee');
  await test('a member reads only their own rows', async () => assert.deepEqual(state(await today(lee)), { profile: 'open', app: 'open' }));
  await test('Connect your AI is there while Agents is on, and done once one of theirs is connected', async () => {
    assert.equal((await srv.call('PATCH', '/api/settings', { token: admin, body: { agents: true } })).status, 200);
    assert.equal(state(await today(lee)).ai, 'open');
    const made = await srv.call('POST', '/api/users', { token: lee, body: { displayName: 'Claude', agent: true } });
    assert.equal(made.status, 201, JSON.stringify(made.json));
    assert.equal(state(await today(lee)).ai, 'open', 'an agent with no way in is not connected');
    const wayIn = (await srv.call('POST', `/api/users/${made.json.user.key}/token`, { token: lee, body: {} })).json.token;
    assert.ok(wayIn, 'no token was made');
    assert.equal(state(await today(lee)).ai, 'done');
    assert.equal(state(await today(olive)).ai, 'open', 'someone else\'s agent is not hers');
    const asAgent = await patch(wayIn, { hidden: true });
    assert.equal(asAgent.status, 403, 'an agent has no list');
  });
  await test('Skip is for the optional rows only, and doing one later counts as done', async () => {
    const r = await patch(olive, { skip: 'welcome' });
    assert.equal(r.status, 200);
    assert.equal(state(r.json.getStarted).welcome, 'skipped');
    assert.equal(r.json.getStarted.left, 4, 'email, profile, ai and app');
    assert.equal(state((await patch(olive, { skip: 'ai' })).json.getStarted).welcome, 'skipped', 'a second skip keeps the first');
    for (const body of [{ skip: 'profile' }, { skip: 'look' }, { skip: 'nope' }, { app: false }, { hidden: 'yes' }, { hidden: true, app: true }, {}, [], { rows: [] }]) assert.equal((await patch(olive, body)).status, 400, JSON.stringify(body));
    await srv.call('PUT', '/api/environment/welcome', { token: olive, body: { text: 'Hello' } });
    assert.equal(state(await today(olive)).welcome, 'done');
  });
  await test('the picture and the app are the person\'s own', async () => {
    assert.equal((await srv.call('PUT', '/api/me/images/profile', { token: lee, raw: PNG })).status, 200);
    const v = (await patch(lee, { app: true })).json.getStarted;
    assert.deepEqual([v.left, state(v).profile, state(v).app], [0, 'done', 'done']);
    assert.equal(state(await today(olive)).app, 'open');
  });
  await test('a role that may not change its picture has no profile row', async () => {
    assert.equal((await srv.call('PATCH', '/api/roles/member', { token: admin, body: { image_profile: false } })).status, 200);
    assert.ok(!('profile' in state(await today(lee))));
    assert.equal((await srv.call('PATCH', '/api/roles/member', { token: admin, body: { image_profile: true } })).status, 200);
    assert.equal(state(await today(lee)).profile, 'done');
  });
  await test('Hide is each person\'s own and survives a restart, with what was skipped', async () => {
    assert.equal((await patch(olive, { hidden: true })).json.getStarted.hidden, true);
    assert.equal((await today(lee)).hidden, false);
    await srv.stop();
    servers.length = 0;
    srv = await boot(dir, { AGENT_TOKENS: 'true' });
    servers.push(srv);
    olive = await srv.signIn('olive');
    const v = await today(olive);
    assert.deepEqual([v.hidden, state(v).ai], [true, 'skipped']);
    assert.equal((await patch(olive, { hidden: false })).json.getStarted.hidden, false);
  });
  await test('signed out and the access key: refused', async () => {
    assert.equal((await srv.call('PATCH', URL_, { body: { hidden: true } })).status, 401);
    const { streamKey } = (await srv.call('GET', '/api/me', { token: olive })).json;
    assert.equal((await srv.call('PATCH', `${URL_}?s=${encodeURIComponent(streamKey)}`, { body: { hidden: true } })).status, 401);
  });
  await test('a guest by link: refused', async () => {
    const { spaces } = (await srv.call('GET', '/api/spaces', { token: olive })).json;
    const id = spaces[0].id;
    await srv.call('PATCH', `/api/spaces/${id}`, { token: olive, body: { allowGuests: true } });
    const link = await srv.call('POST', `/api/spaces/${id}/guest-link`, { token: olive, body: {} });
    const token = link.json.space?.guestToken || link.json.guestToken;
    assert.ok(token, `no guest link: ${JSON.stringify(link.json).slice(0, 200)}`);
    assert.equal((await srv.call('PATCH', `${URL_}?guest=${encodeURIComponent(token)}`, { body: { hidden: true } })).status, 403);
  });

  // Email: the mail check's stand-in for the outside world, so a mail account can be saved; nothing is sent.
  const three = path.join(base, 'three');
  fs.mkdirSync(three);
  const mailEnv = { NODE_OPTIONS: `--require ${path.join(ROOT, 'tools', 'lib', 'mail-fixture.cjs')}`, MAIL_FIXTURE_ASKED: path.join(three, 'asked'), MAIL_FIXTURE_CLOCK: path.join(three, 'clock'), MAIL_FIXTURE_SINK: '9', GOOGLE_CLIENT_ID: 'client-id', GOOGLE_CLIENT_SECRET: 'client-secret' };
  let m = await boot(three, mailEnv);
  servers.push(m);
  await test('the email row is done once a mail account can send: not with a stopped Gmail; Google is said where offered', async () => {
    let boss = await m.signIn('admin', 'admin-password-1');
    assert.equal((await m.call('POST', '/api/users', { token: boss, body: { login: 'mo', displayName: 'Mo', role: 'owner', password: PASSWORD } })).status, 201);
    let mo = await m.signIn('mo');
    const row = async () => (await m.call('GET', '/api/today', { token: mo })).json.getStarted.rows.find((r) => r.id === 'email');
    assert.deepEqual(await row(), { id: 'email', group: 'everyone', state: 'open', optional: true, google: true });
    assert.equal((await m.call('PATCH', URL_, { token: mo, body: { skip: 'email' } })).status, 200);
    assert.equal((await row()).state, 'skipped');
    const saved = await m.call('PUT', '/api/mail', { token: mo, body: { server: 'smtp.example.com', port: 587, security: 'starttls', user: 'mailer', password: 'mail-account-pw', from: 'no-reply@example.com' } });
    assert.equal(saved.status, 200, JSON.stringify(saved.json));
    assert.equal((await row()).state, 'done', 'set up after Skip counts as done');
    await m.stop();
    servers.splice(servers.indexOf(m), 1);
    fs.writeFileSync(path.join(three, 'mail.json'), JSON.stringify({ gmail: true, from: 'pub@gmail.com', site: 'https://pub.example.com', ended: true }));
    m = await boot(three, mailEnv);
    servers.push(m);
    mo = await m.signIn('mo');
    assert.equal((await row()).state, 'skipped', 'a stopped Gmail is not set up');
  });

  const two = path.join(base, 'two');
  fs.mkdirSync(two);
  fs.writeFileSync(path.join(base, 'terms.txt'), 'Be kind.\n');
  const t = await boot(two, { TERMS_FILE: path.join(base, 'terms.txt') });
  servers.push(t);
  await test('the terms: a row only with a text, done once agreed; before that neither Today nor the list answers', async () => {
    const boss = await t.signIn('admin', 'admin-password-1');
    assert.equal((await t.call('GET', '/api/today', { token: boss })).status, 403);
    assert.equal((await t.call('PATCH', URL_, { token: boss, body: { hidden: true } })).status, 403);
    const { docs } = (await t.call('GET', '/api/agreements', { token: boss })).json;
    assert.equal((await t.call('POST', '/api/agreements/accept', { token: boss, body: { versions: Object.fromEntries(docs.map((d) => [d.id, d.version])) } })).status, 200);
    assert.equal(state((await t.call('GET', '/api/today', { token: boss })).json.getStarted).terms, 'done');
  });
} catch (err) {
  failed += 1;
  console.error(`FAIL the servers could not be set up\n${err.stack || err}`);
} finally {
  for (const s of servers) await s.stop();
  fs.rmSync(base, { recursive: true, force: true });
}
if (failed) { console.error(`check-get-started: ${failed} failed, ${n} passed`); process.exit(1); }
console.log(`check-get-started: ok (${n} checks)`);
