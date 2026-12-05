#!/usr/bin/env node
/*
 * check-agent-owners.mjs -- an ordinary agent belongs to the person it acts for (documentation/plans/plan-agent-owners.md,
 * step 1a), in-process on a Store and against a real server on a throwaway DATA_DIR, through real HTTP:
 *   - the record: sanitizeUser does not read an ordinary agent without an `onBehalfOf`, and keeps none on a set-up agent or a
 *     person; load() drops an agent whose person is gone or is an agent; addAgent refuses no person, an agent as the person, a
 *     set-up agent with one, and a person at the cap;
 *   - the switch: `memberAgents` is off by default, on GET /api/settings, owners' and the admin's to set, refused while Agents
 *     is off;
 *   - with it off, a member gets 403 making an agent, a token for their own agent, or an approval ("Members can't connect an
 *     app to <environment> yet. Ask an owner.");
 *   - POST /api/users { agent: true } sets `onBehalfOf` to the caller, or to the person an owner or the admin names; a member
 *     can't name another; a set-up agent takes none;
 *   - with it on, a member reaches every agent route for their own agent and gets 403 on another person's, on a person, and on
 *     limits; ticks their agent into a space they are a member of (`member: true` on PATCH /api/users/:key/spaces/:spaceId) and
 *     nowhere else, never the moderator tick; a space's moderator may take an ordinary agent off;
 *   - a person's record carries `agents` to owners, the admin and the person; an agent's `onBehalfOf` to the same readers;
 *   - the cap (AGENTS_PER_PERSON) on POST and on the approval route, owners and the admin included;
 *   - a member's lifetime at most 90 days, on a token and on a sign-in connection;
 *   - the approval route makes or picks only the signed-in person's own agent, with `onBehalfOf` the person, and ticks only
 *     their spaces;
 *   - deleting a person deletes their agents, their tokens and their sign-in connections: the old token and the old access
 *     token are 401.
 * Not checked here: a person "made a guest". No account can be one (a guest has no account: stored roles are admin, owner
 * and member, and a stored "guest" reads as a member), so there is no such change to follow.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { Store } = require(path.join(ROOT, 'server', 'store.js'));
const LIVEKIT = { LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret' };
const CAP = 3;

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

const servers = [];
async function startServer(dataDir, env = {}) {
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, ...LIVEKIT, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const server = { child, out: '', port: 0 };
  child.stdout.on('data', (d) => { server.out += d; });
  child.stderr.on('data', (d) => { server.out += d; });
  server.port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${server.out}`)); }, 25000);
    const onData = () => { const m = /listening on :(\d+)/.exec(server.out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${server.out}`)); });
  });
  server.stop = () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
  servers.push(server);
  return server;
}

function call(server, method, urlPath, { body, form, cookie, token, headers: extra, ip } = {}) {
  let payload = null;
  const headers = { host: `127.0.0.1:${server.port}`, accept: 'application/json', ...(extra || {}) };
  if (form !== undefined) { payload = Buffer.from(new URLSearchParams(form).toString()); headers['content-type'] = 'application/x-www-form-urlencoded'; }
  else if (body !== undefined) payload = Buffer.from(JSON.stringify(body));
  if (payload) { headers['content-type'] = headers['content-type'] || 'application/json'; headers['content-length'] = payload.length; }
  if (cookie) headers.cookie = cookie;
  if (token) headers.authorization = `Bearer ${token}`;
  if (ip) headers['x-forwarded-for'] = ip;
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
async function signIn(server, login, password) {
  const r = await call(server, 'POST', '/api/login', { body: { login, password } });
  assert.equal(r.status, 200, `${login} signs in: ${r.text}`);
  return cookieOf(r);
}
const ok = (r, what, status = 200) => assert.equal(r.status, status, `${what}: ${r.status} ${r.text.slice(0, 300)}`);
const refused = (r, what, error, status = 403) => { ok(r, what, status); if (error !== undefined) assert.equal(r.json?.error, error, what); };

// The sign-in flow, the script playing the app (as tools/check-oauth.mjs does).
let ipCount = 0;
const freshIp = () => { ipCount += 1; return `10.7.${Math.floor(ipCount / 250)}.${(ipCount % 250) + 1}`; };
async function newClient(server) {
  const r = await call(server, 'POST', '/oauth/register', { ip: freshIp(), body: { client_name: 'Test App', redirect_uris: ['https://app.example/callback'], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] } });
  ok(r, 'registers', 201);
  return r.json;
}
async function startSignIn(server, client) {
  const verifier = crypto.randomBytes(40).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const q = new URLSearchParams({ response_type: 'code', client_id: client.client_id, redirect_uri: client.redirect_uris[0], code_challenge: challenge, code_challenge_method: 'S256', state: 'st' }).toString();
  const a = await call(server, 'GET', `/oauth/authorize?${q}`, { ip: freshIp(), headers: { accept: 'text/html' } });
  assert.equal(a.status, 302, `authorize redirects: ${a.status}`);
  return { requestId: new URL(a.headers.location, 'http://x').searchParams.get('request'), verifier };
}
// Opens the request as `cookie` and sends Allow with `choice`: the answer.
async function tryAllow(server, cookie, requestId, choice) {
  const view = await call(server, 'GET', `/api/oauth/requests/${requestId}`, { cookie });
  ok(view, 'the request reads');
  return { view: view.json, answer: await call(server, 'POST', `/api/oauth/requests/${requestId}/allow`, { cookie, body: { form: view.json.form, ...choice } }) };
}
// A whole sign-in as `cookie`: the access token and the agent's key (from tokens.json, the connection's user).
async function connect(server, cookie, choice) {
  const client = await newClient(server);
  const { requestId, verifier } = await startSignIn(server, client);
  const { answer } = await tryAllow(server, cookie, requestId, choice);
  ok(answer, 'allowed');
  const code = new URL(answer.json.redirect).searchParams.get('code');
  const t = await call(server, 'POST', '/oauth/token', { ip: freshIp(), form: { grant_type: 'authorization_code', code, code_verifier: verifier, client_id: client.client_id, redirect_uri: client.redirect_uris[0] } });
  ok(t, 'the code is traded');
  return t.json.access_token;
}
const mcpPing = (server, token) => call(server, 'POST', '/mcp', { token, headers: { accept: 'application/json, text/event-stream' }, body: { jsonrpc: '2.0', id: 1, method: 'ping' } });

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-agent-owners-'));

try {
  // --- the record, in-process ----------------------------------------------------------------------------------------
  await test('sanitizeUser and load: an ordinary agent needs a person; nothing else keeps one', async () => {
    const dir = path.join(base, 'store');
    fs.mkdirSync(dir, { recursive: true });
    const at = '2026-01-01T00:00:00.000Z';
    fs.writeFileSync(path.join(dir, 'app.json'), JSON.stringify({
      users: [
        { key: 'person01', login: 'pat', displayName: 'Pat', role: 'member', onBehalfOf: 'owner001', createdAt: at },
        { key: 'owner001', login: 'olive', displayName: 'Olive', role: 'owner', createdAt: at },
        { key: 'agentok1', login: 'agent-agentok1', displayName: 'Claude', role: 'member', agent: true, onBehalfOf: 'person01', createdAt: at },
        { key: 'agentno1', login: 'agent-agentno1', displayName: 'Claude', role: 'member', agent: true, createdAt: at },
        { key: 'agentgon', login: 'agent-agentgon', displayName: 'Claude', role: 'member', agent: true, onBehalfOf: 'nobody01', createdAt: at },
        { key: 'agentagt', login: 'agent-agentagt', displayName: 'Claude', role: 'member', agent: true, onBehalfOf: 'agentok1', createdAt: at },
        { key: 'agentslf', login: 'agent-agentslf', displayName: 'Claude', role: 'member', agent: true, onBehalfOf: 'agentslf', createdAt: at },
        { key: 'setupag1', login: 'agent-setupag1', displayName: 'Claude', role: 'member', agent: true, kind: 'setup', onBehalfOf: 'owner001', createdAt: at },
        { key: 'guestrol', login: 'gus', displayName: 'Gus', role: 'guest', createdAt: at },
        { key: 'agentgus', login: 'agent-agentgus', displayName: 'Claude', role: 'member', agent: true, onBehalfOf: 'guestrol', createdAt: at },
      ],
    }));
    const store = new Store(dir);
    const keys = store.data.users.map((u) => u.key);
    assert.deepEqual(keys.sort(), ['agentgus', 'agentok1', 'guestrol', 'owner001', 'person01', 'setupag1'], 'agents without a person, or with a gone one or an agent, are not read');
    const by = (k) => store.data.users.find((u) => u.key === k);
    assert.equal(by('agentok1').onBehalfOf, 'person01');
    assert.equal('onBehalfOf' in by('person01'), false, 'a person keeps none');
    assert.equal('onBehalfOf' in by('setupag1'), false, 'a set-up agent keeps none');
    assert.equal(by('guestrol').role, 'member', 'no account is a guest: a stored "guest" reads as a member');
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8'));
    assert.ok(!saved.users.some((u) => u.key === 'agentgon'), 'the dropped agents are written back without');
    // addAgent
    assert.throws(() => store.addAgent({ displayName: 'Claude' }), /onBehalfOf is the key of a person/);
    assert.throws(() => store.addAgent({ onBehalfOf: 'nobody01' }), /onBehalfOf is the key of a person/);
    assert.throws(() => store.addAgent({ onBehalfOf: 'agentok1' }), /onBehalfOf is the key of a person/);
    assert.throws(() => store.addAgent({ kind: 'setup', onBehalfOf: 'owner001' }), /acts for nobody/);
    const made = store.addAgent({ onBehalfOf: 'owner001', most: 2 });
    assert.equal(made.onBehalfOf, 'owner001');
    store.addAgent({ onBehalfOf: 'owner001', most: 2 });
    assert.throws(() => store.addAgent({ onBehalfOf: 'owner001', most: 2 }), /has 2 agents already/);
    assert.deepEqual(store.agentsOf('owner001').length, 2);
    // removeUser takes the person's agents with them.
    store.removeUser('person01');
    assert.equal(store.userByKey('agentok1'), null, "a deleted person's agent is gone");
  });

  // --- a real server ---------------------------------------------------------------------------------------------------
  const dataDir = path.join(base, 'single');
  const server = await startServer(dataDir, { ADMIN_PASSWORD: 'admin-password-1', AGENT_TOKENS: 'true', AGENTS_PER_PERSON: String(CAP) });
  const admin = await signIn(server, 'admin', 'admin-password-1');
  const adminKey = (await call(server, 'GET', '/api/me', { cookie: admin })).json.user.key;
  const envName = (await call(server, 'GET', '/api/branding', { cookie: admin })).json?.environmentName;
  const person = async (login, role = 'member') => (await call(server, 'POST', '/api/users', { cookie: admin, body: { login, displayName: login[0].toUpperCase() + login.slice(1), password: `${login}-password-1`, role } })).json.user;
  const olgaU = await person('olga', 'owner');
  const miaU = await person('mia');
  const maxU = await person('max');
  const samU = await person('sam');
  const camp = (await call(server, 'POST', '/api/spaces', { cookie: admin, body: { name: 'Camp', members: [miaU.key, maxU.key, samU.key] } })).json.space.id;
  const other = (await call(server, 'POST', '/api/spaces', { cookie: admin, body: { name: 'Other', members: [maxU.key] } })).json.space.id;
  ok(await call(server, 'PATCH', `/api/users/${maxU.key}/spaces/${camp}`, { cookie: admin, body: { permissions: { moderator: true } } }), 'Max moderates Camp');
  const olga = await signIn(server, 'olga', 'olga-password-1');
  const mia = await signIn(server, 'mia', 'mia-password-1');
  const max = await signIn(server, 'max', 'max-password-1');
  const sam = await signIn(server, 'sam', 'sam-password-1');
  const MEMBERS_CANT = "Members can't connect their own tools here.";
  const NOT_YOURS = "That agent isn't yours.";
  const OWNERS_ONLY = 'owners only';
  const makeAgent = (cookie, body = {}) => call(server, 'POST', '/api/users', { cookie, body: { agent: true, ...body } });

  await test('the switch: off by default, owners only, refused while Agents is off', async () => {
    const s = await call(server, 'GET', '/api/settings', { cookie: admin });
    assert.equal(s.json.settings.memberAgents, false, 'off by default');
    assert.equal(s.json.settings.agentsPerPerson, CAP);
    refused(await call(server, 'PATCH', '/api/settings', { cookie: admin, body: { memberAgents: true } }), 'Agents off', 'Members can connect their own tools only while Agents is on. Turn on Agents first.');
    ok(await call(server, 'PATCH', '/api/settings', { cookie: admin, body: { agents: true } }), 'Agents on');
    refused(await call(server, 'PATCH', '/api/settings', { cookie: mia, body: { memberAgents: true } }), 'a member', OWNERS_ONLY);
    refused(await call(server, 'PATCH', '/api/settings', { cookie: admin, body: { memberAgents: 'yes' } }), 'not a boolean', 'memberAgents is true or false', 400);
    assert.equal((await call(server, 'GET', '/api/me', { cookie: mia })).json.mayConnectAgents, false, 'a member may not connect yet');
    assert.equal((await call(server, 'GET', '/api/me', { cookie: olga })).json.mayConnectAgents, true, 'an owner may');
  });

  let miaByAdmin;
  await test('POST /api/users { agent: true }: the caller, or the person an owner names; a member is refused while off', async () => {
    const mine = await makeAgent(admin, { displayName: 'Admin Claude' });
    ok(mine, 'the admin makes one', 201);
    assert.equal(mine.json.user.onBehalfOf, adminKey, "the admin's own");
    const forMia = await makeAgent(olga, { displayName: 'Mia Claude', onBehalfOf: miaU.key });
    ok(forMia, 'an owner makes one for Mia', 201);
    assert.equal(forMia.json.user.onBehalfOf, miaU.key);
    miaByAdmin = forMia.json.user.key;
    refused(await makeAgent(admin, { onBehalfOf: mine.json.user.key }), 'an agent as the person', 'onBehalfOf is the key of a person here, never an agent.', 400);
    refused(await makeAgent(admin, { onBehalfOf: 'nobody99' }), 'nobody', 'onBehalfOf is the key of a person here, never an agent.', 400);
    refused(await makeAgent(mia), 'a member, switch off', MEMBERS_CANT);
    refused(await call(server, 'POST', `/api/users/${miaByAdmin}/token`, { cookie: mia, body: { expires: '30d' } }), "a member's token for her own agent, switch off", MEMBERS_CANT);
    refused(await call(server, 'PATCH', `/api/users/${miaByAdmin}`, { cookie: mia, body: { displayName: 'Mine' } }), 'a rename, switch off', MEMBERS_CANT);
    // The person's record carries the agents, to owners, the admin and the person.
    const asAdmin = (await call(server, 'GET', `/api/users/${miaU.key}`, { cookie: admin })).json.user;
    assert.deepEqual(asAdmin.agents, [{ key: miaByAdmin, name: 'Mia Claude', off: false, connected: false }]);
    const me = (await call(server, 'GET', '/api/me', { cookie: mia })).json.user;
    assert.deepEqual(me.agents.map((a) => a.key), [miaByAdmin], 'Mia reads her own on /api/me');
    assert.equal((await call(server, 'GET', '/api/me', { cookie: max })).json.user.agents.length, 0, 'Max has none');
    const list = (await call(server, 'GET', '/api/users', { cookie: admin })).json.users;
    assert.equal(list.find((u) => u.key === miaByAdmin).onBehalfOf, miaU.key, "the agent's person, for the admin");
  });

  await test('the approval page while the switch is off: a member is told to ask an owner', async () => {
    const client = await newClient(server);
    const { requestId } = await startSignIn(server, client);
    const v = await call(server, 'GET', `/api/oauth/requests/${requestId}`, { cookie: mia });
    ok(v, 'reads');
    assert.equal(v.json.mayApprove, false);
    const sentence = `Members can't connect an app to ${envName} yet. Ask an owner.`;
    assert.equal(v.json.refusal, sentence);
    refused(await call(server, 'POST', `/api/oauth/requests/${requestId}/allow`, { cookie: mia, body: { form: 'x', agent: 'new' } }), 'allow', sentence);
  });

  let miaAgent;
  let maxAgent;
  await test('with the switch on, a member makes her own, never for another person, never a set-up agent', async () => {
    ok(await call(server, 'PATCH', '/api/settings', { cookie: olga, body: { memberAgents: true } }), 'an owner turns it on');
    assert.equal((await call(server, 'GET', '/api/settings', { cookie: admin })).json.settings.memberAgents, true);
    assert.equal((await call(server, 'GET', '/api/me', { cookie: mia })).json.mayConnectAgents, true);
    const r = await makeAgent(mia, { displayName: 'Claude' });
    ok(r, 'Mia makes one', 201);
    assert.equal(r.json.user.onBehalfOf, miaU.key);
    miaAgent = r.json.user.key;
    refused(await makeAgent(mia, { onBehalfOf: maxU.key }), 'for Max', 'Only an owner can make an agent for someone else.');
    refused(await makeAgent(mia, { kind: 'setup' }), 'a set-up agent', OWNERS_ONLY);
    const m = await makeAgent(max, { displayName: 'ChatGPT' });
    ok(m, 'Max makes one', 201);
    maxAgent = m.json.user.key;
  });

  await test("a member reaches every route for her own agent, and none for another person's", async () => {
    const own = (method, p, body) => call(server, method, p.replace(':key', miaAgent), { cookie: mia, body });
    const his = (method, p, body) => call(server, method, p.replace(':key', maxAgent), { cookie: mia, body });
    const got = await own('GET', '/api/users/:key');
    ok(got, 'GET her agent');
    assert.equal(got.json.user.onBehalfOf, miaU.key, 'she reads whose it is');
    ok(await own('PATCH', '/api/users/:key', { displayName: 'My Claude' }), 'rename');
    ok(await own('PATCH', '/api/users/:key', { off: true }), 'turn off');
    ok(await own('PATCH', '/api/users/:key', { off: false }), 'turn on');
    refused(await own('PATCH', '/api/users/:key', { limits: { reads: { perDay: 10 } } }), 'limits', "Only an owner can change an agent's limits.");
    refused(await own('PATCH', '/api/users/:key', { role: 'owner' }), 'a role', "You can change only your agent's name and whether it is off.");
    ok(await own('GET', '/api/users/:key/token'), 'GET token');
    ok(await own('POST', '/api/users/:key/token', { expires: '90d' }), 'a 90-day token', 201);
    for (const expires of ['1y', 'never']) refused(await own('POST', '/api/users/:key/token', { expires }), `a ${expires} token`, "Members' tools can be connected for 30, 60 or 90 days.");
    ok(await own('DELETE', '/api/users/:key/token'), 'revoke');
    ok(await own('GET', '/api/users/:key/agent-log'), 'its log');
    ok(await own('GET', '/api/users/:key/asks'), 'its asks');
    ok(await own('GET', '/api/users/:key/changes'), 'its changes');
    assert.notEqual((await own('POST', '/api/users/:key/asks/nosuch01', { decision: 'decline' })).status, 403, 'an ask is reachable');
    assert.notEqual((await own('POST', '/api/users/:key/changes/nosuch01/undo', {})).status, 403, 'an undo is reachable');
    // Spaces: only one she is a member of; nothing but `member`.
    const inCamp = await own('PATCH', `/api/users/:key/spaces/${camp}`, { member: true });
    ok(inCamp, 'into Camp');
    assert.ok(Object.keys(inCamp.json.user.spaces).includes(camp));
    refused(await own('PATCH', `/api/users/:key/spaces/${other}`, { member: true }), 'into a space she is not in', "You can put your agent only in spaces you are a member of.");
    refused(await own('PATCH', `/api/users/:key/spaces/${camp}`, { permissions: { moderator: true } }), 'the moderator tick', 'You can only put your agent in a space or take it off.');
    refused(await own('PATCH', `/api/users/:key/spaces/${camp}`, { useDefaultImages: false }), 'pictures', 'You can only put your agent in a space or take it off.');
    ok(await own('PATCH', `/api/users/:key/spaces/${camp}`, { member: false }), 'off Camp');
    ok(await own('PATCH', `/api/users/:key/spaces/${camp}`, { member: true }), 'into Camp again');
    ok(await own('DELETE', `/api/spaces/${camp}/members/:key`), 'Take off');
    // Another person's agent: every route 403.
    const routes = [
      ['GET', '/api/users/:key'], ['PATCH', '/api/users/:key', { displayName: 'Hers' }], ['DELETE', '/api/users/:key'],
      ['GET', '/api/users/:key/token'], ['POST', '/api/users/:key/token', { expires: '30d' }], ['DELETE', '/api/users/:key/token'],
      ['GET', '/api/users/:key/agent-log'], ['GET', '/api/users/:key/asks'], ['POST', '/api/users/:key/asks/nosuch01', { decision: 'decline' }],
      ['GET', '/api/users/:key/changes'], ['POST', '/api/users/:key/changes/nosuch01/undo', {}],
      ['PATCH', `/api/users/:key/spaces/${camp}`, { member: true }],
    ];
    for (const [method, p, body] of routes) refused(await his(method, p, body), `${method} ${p} on Max's agent`, NOT_YOURS);
    ok(await call(server, 'PATCH', `/api/users/${maxAgent}/spaces/${other}`, { cookie: max, body: { member: true } }), 'Max ticks his into Other');
    refused(await call(server, 'DELETE', `/api/spaces/${other}/members/${maxAgent}`, { cookie: mia }), "Mia can't take Max's off a space she isn't in", NOT_YOURS);
    // A person, and the set-up of a person: owners only, as before.
    for (const [method, p, body] of [['GET', `/api/users/${maxU.key}`], ['PATCH', `/api/users/${maxU.key}`, { displayName: 'X' }], ['DELETE', `/api/users/${maxU.key}`], ['PATCH', `/api/users/${maxU.key}/spaces/${camp}`, { useDefaultImages: true }], ['DELETE', `/api/spaces/${camp}/members/${maxU.key}`]]) {
      refused(await call(server, method, p, { cookie: mia, body }), `${method} ${p} on a person`, OWNERS_ONLY);
    }
    refused(await call(server, 'GET', '/api/users/nosuch99', { cookie: mia }), 'an unknown key tells her nothing', OWNERS_ONLY);
  });

  await test("a space's moderator takes an ordinary agent off; the owner may name any agent's limits", async () => {
    ok(await call(server, 'PATCH', `/api/users/${miaAgent}/spaces/${camp}`, { cookie: mia, body: { member: true } }), 'Mia ticks Camp');
    ok(await call(server, 'DELETE', `/api/spaces/${camp}/members/${miaAgent}`, { cookie: max }), "Max, Camp's moderator, takes it off");
    ok(await call(server, 'PATCH', `/api/users/${miaAgent}`, { cookie: olga, body: { limits: { reads: { perDay: 100 } } } }), 'an owner sets limits');
  });

  await test('the cap: AGENTS_PER_PERSON, on POST and on the approval route, owners and the admin included', async () => {
    // Mia has two (one an owner made for her, one her own).
    ok(await makeAgent(mia, { displayName: 'Third' }), 'her third', 201);
    const full = `You have ${CAP} agents already, the most one person may have. Delete one first.`;
    refused(await makeAgent(mia), 'her fourth', full, 400);
    refused(await makeAgent(admin, { onBehalfOf: miaU.key }), 'the admin for Mia', `Mia has ${CAP} agents already, the most one person may have. Delete one first.`, 400);
    const client = await newClient(server);
    const { requestId } = await startSignIn(server, client);
    refused((await tryAllow(server, mia, requestId, { agent: 'new' })).answer, 'a new one by sign-in', full, 400);
    ok(await makeAgent(admin), "the admin's second", 201);
    ok(await makeAgent(admin), "the admin's third", 201);
    refused(await makeAgent(admin), "the admin's fourth", full, 400);
    ok(await call(server, 'DELETE', `/api/users/${miaAgent}`, { cookie: mia }), 'Mia deletes one of hers');
    assert.equal((await call(server, 'GET', `/api/users/${miaAgent}`, { cookie: admin })).status, 404, 'gone');
  });

  await test("the approval route: the person's own agent only, with onBehalfOf the person; her spaces; at most 90 days", async () => {
    const client = await newClient(server);
    const { requestId } = await startSignIn(server, client);
    const { view } = await tryAllow(server, mia, requestId, { agent: maxAgent });
    assert.equal(view.mayApprove, true, 'a member may, with the switch on');
    assert.deepEqual(view.kinds, ['agent']);
    assert.deepEqual(view.lifetimes, ['30d', '60d', '90d'], 'a member chooses up to 90 days');
    assert.ok(!view.agents.some((a) => a.key === maxAgent) && view.agents.some((a) => a.key === miaByAdmin), "her own agents, never another person's");
    assert.ok(view.spaces.some((s) => s.id === camp) && !view.spaces.some((s) => s.id === other), 'only her spaces');
    const tries = [
      [{ agent: maxAgent }, "Max's agent", NOT_YOURS, 403],
      [{ agent: miaByAdmin, expires: '1y' }, 'a year', "Members' tools can be connected for 30, 60 or 90 days.", 403],
      [{ agent: miaByAdmin, spaces: [other] }, 'a space she is not in', 'You can put your agent only in spaces you are a member of.', 403],
      [{ agent: 'new', kind: 'setup' }, 'a set-up agent', 'Only an owner can connect a set-up agent.', 403],
    ];
    for (const [choice, what, error, status] of tries) {
      const c = await newClient(server);
      const s = await startSignIn(server, c);
      refused((await tryAllow(server, mia, s.requestId, choice)).answer, what, error, status);
    }
    // An owner picks only her own too.
    const c2 = await newClient(server);
    const s2 = await startSignIn(server, c2);
    const asOlga = await tryAllow(server, olga, s2.requestId, { agent: miaByAdmin });
    assert.ok(!asOlga.view.agents.some((a) => a.key === miaByAdmin), "an owner is not offered Mia's agent");
    refused(asOlga.answer, "an owner picks Mia's", NOT_YOURS);
    // A new one is the signed-in person's.
    const access = await connect(server, olga, { agent: 'new', name: 'Olga Claude', spaces: [camp] });
    assert.ok(access);
    const olgaAgents = (await call(server, 'GET', '/api/me', { cookie: olga })).json.user.agents;
    assert.equal(olgaAgents.length, 1);
    assert.equal(olgaAgents[0].connected, true, 'connected');
    assert.equal((await call(server, 'GET', `/api/users/${olgaAgents[0].key}`, { cookie: admin })).json.user.onBehalfOf, olgaU.key);
    // Mia picks her own, 90 days.
    await connect(server, mia, { agent: miaByAdmin, expires: '90d', spaces: [camp] });
  });

  await test('a deleted person takes their agents, tokens and sign-in connections with them', async () => {
    const a = await makeAgent(sam, { displayName: 'Sam Claude' });
    ok(a, 'Sam makes one', 201);
    const pasted = await call(server, 'POST', `/api/users/${a.json.user.key}/token`, { cookie: sam, body: { expires: '30d' } });
    ok(pasted, 'a token', 201);
    ok(await call(server, 'GET', '/api/agent/me', { token: pasted.json.token }), 'the token works');
    const access = await connect(server, sam, { agent: 'new', name: 'Sam GPT' });
    ok(await mcpPing(server, access), 'the connection works');
    const samAgents = (await call(server, 'GET', `/api/users/${samU.key}`, { cookie: admin })).json.user.agents.map((x) => x.key);
    assert.equal(samAgents.length, 2);
    ok(await call(server, 'DELETE', `/api/users/${samU.key}`, { cookie: admin }), 'Sam is deleted');
    for (const k of samAgents) assert.equal((await call(server, 'GET', `/api/users/${k}`, { cookie: admin })).status, 404, 'the agent is gone');
    assert.equal((await call(server, 'GET', '/api/agent/me', { token: pasted.json.token })).status, 401, 'the old token is 401');
    assert.equal((await mcpPing(server, access)).status, 401, 'the old access token is 401');
    const tokens = JSON.parse(fs.readFileSync(path.join(dataDir, 'tokens.json'), 'utf8')).tokens;
    assert.ok(!tokens.some((t) => samAgents.includes(t.user)), 'none of their tokens is kept');
  });

  await test('the switch off again: a member can no longer manage her own; an owner still can', async () => {
    ok(await call(server, 'PATCH', '/api/settings', { cookie: admin, body: { memberAgents: false } }), 'off');
    refused(await call(server, 'PATCH', `/api/users/${miaByAdmin}`, { cookie: mia, body: { off: true } }), 'Mia turns hers off', MEMBERS_CANT);
    refused(await call(server, 'DELETE', `/api/spaces/${camp}/members/${miaByAdmin}`, { cookie: mia }), 'Mia takes hers off', MEMBERS_CANT);
    ok(await call(server, 'PATCH', `/api/users/${miaByAdmin}`, { cookie: olga, body: { off: true } }), 'an owner turns it off');
    ok(await call(server, 'DELETE', `/api/spaces/${camp}/members/${miaByAdmin}`, { cookie: max }), 'the moderator still takes it off');
  });
} catch (err) {
  failed += 1;
  console.error(err.stack || err);
} finally {
  await Promise.all(servers.map((s) => s.stop()));
  fs.rmSync(base, { recursive: true, force: true });
}

if (failed) {
  console.error(`check-agent-owners: ${failed} failed, ${n} passed`);
  process.exit(1);
}
console.log(`check-agent-owners: ${n} passed`);
