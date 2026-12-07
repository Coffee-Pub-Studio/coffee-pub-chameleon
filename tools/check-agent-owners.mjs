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
 * Step 1b, on a second server (and a third with TERMS_FILE set):
 *   - the label: "Mia's Claude (agent)" in the members list, `who` stored as "Mia's Claude" on a chat message, `me` names
 *     `onBehalfOf`, and the MCP text says "You act for Mia";
 *   - the rights, worked out each time: a member's agent is refused the chat write a member without the chat row is refused;
 *     a moderator's agent has the moderator's ticks only in the space they moderate; an owner's agent has the Agent column and
 *     no more; `me` lists only what holds; Ask to delete follows the module's write row of the person;
 *   - the person's own approval: Mia sees only her own agents' asks and changes, gets the bell line, approves and Undoes
 *     her agent's ask for a poll she could delete herself, is refused for one she could not, and for another person's
 *     agent's; a member with no agent there sees no review list;
 *   - `agentsOff`: refused on the Lobby and when not true or false, a moderator's to set, a member's not; it stops every
 *     ordinary agent there (an owner's too) and keeps their memberships, and turning it back restores them;
 *   - a person who leaves a space: their agent's next call there is refused, and the housekeeping takes its membership; with
 *     the person gone from the stored members and the agent left on them (no sweep run), the call is refused all the same;
 *   - the agreement gate: an ordinary agent is refused 403, counted and logged, while its person has not agreed to the
 *     current texts; the MCP door's own messages still answer; after the person agrees, the same call is 200.
 * Step 1c: `agentsHere` on the reads the pages already make (GET /api/spaces, GET /api/presence, Set up's read and a PATCH's
 * answer; no route): a member of the space reads each ordinary agent working there with its person and label; a member of
 * another space and the Lobby read none; `agentsOff`, an agent turned off and Agents switched off for the environment make `working` false (memberships kept); a set-up
 * agent is never listed; an agent whose person left the space is listed with `working: false`; the field is absent when
 * there are none, carries nothing of the token, limits or log, and is in neither the stored record nor an export.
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
import { plainData } from './lib/plain-data.mjs';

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
  if (!env.BASE_DOMAIN) plainData(dataDir); // an environment with no template yet (a fresh install must name one), as these checks always started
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
  // Olga is in Camp: an agent is put only where its person is a member (step 1b, "Reach and rights").
  const camp = (await call(server, 'POST', '/api/spaces', { cookie: admin, body: { name: 'Camp', members: [miaU.key, maxU.key, samU.key, olgaU.key] } })).json.space.id;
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

  // --- step 1b: reach and rights, the person's approval, the label, the agreement gate -------------------------------
  await server.stop();
  const reachDir = path.join(base, 'reach');
  let srv = await startServer(reachDir, { ADMIN_PASSWORD: 'admin-password-1', AGENT_TOKENS: 'true' });
  const c = (method, p, opts) => call(srv, method, p, opts);
  const adm = await signIn(srv, 'admin', 'admin-password-1');
  ok(await c('PATCH', '/api/settings', { cookie: adm, body: { agents: true, memberAgents: true } }), 'Agents on, members may connect');
  const who = async (login, role = 'member') => (await c('POST', '/api/users', { cookie: adm, body: { login, displayName: login[0].toUpperCase() + login.slice(1), password: `${login}-password-1`, role } })).json.user;
  const olgaR = await who('olga', 'owner');
  const miaR = await who('mia');
  const maxR = await who('max');
  const samR = await who('sam');
  const campR = (await c('POST', '/api/spaces', { cookie: adm, body: { name: 'Camp', members: [miaR.key, maxR.key, olgaR.key, samR.key] } })).json.space.id;
  const otherR = (await c('POST', '/api/spaces', { cookie: adm, body: { name: 'Other', members: [miaR.key, maxR.key] } })).json.space.id;
  ok(await c('PATCH', `/api/users/${maxR.key}/spaces/${campR}`, { cookie: adm, body: { permissions: { moderator: true } } }), 'Max moderates Camp');
  ok(await c('POST', '/api/modules/bundled/polls/install', { cookie: adm, body: {} }), 'Polls installs', 201);
  ok(await c('PATCH', '/api/modules/polls', { cookie: adm, body: { enabled: true, allSpaces: true } }), 'Polls on');
  ok(await c('PATCH', '/api/roles/agent', { cookie: adm, body: { chat: true, agentDelete: true } }), 'the Agent column: Send chat messages, Ask to delete');
  const olgaC = await signIn(srv, 'olga', 'olga-password-1');
  const miaC = await signIn(srv, 'mia', 'mia-password-1');
  const maxC = await signIn(srv, 'max', 'max-password-1');
  const samC = await signIn(srv, 'sam', 'sam-password-1');
  // Each person's own agent, ticked into their spaces, with a token of the person's.
  const agentFor = async (cookie, spaces) => {
    const a = (await c('POST', '/api/users', { cookie, body: { agent: true, displayName: 'Claude' } })).json.user;
    for (const id of spaces) ok(await c('PATCH', `/api/users/${a.key}/spaces/${id}`, { cookie, body: { member: true } }), 'ticked in');
    const t = (await c('POST', `/api/users/${a.key}/token`, { cookie, body: { expires: '30d' } })).json.token;
    return { key: a.key, token: t };
  };
  const miaA = await agentFor(miaC, [campR, otherR]);
  const maxA = await agentFor(maxC, [campR, otherR]);
  const olgaA = await agentFor(olgaC, [campR]);
  const chatOf = (space) => `/api/spaces/${space}/chat`;
  const post = (agent, space, text = 'Hello') => c('POST', chatOf(space), { token: agent.token, body: { text } });
  const readChat = (agent, space) => c('GET', chatOf(space), { token: agent.token });
  const me = async (agent) => (await c('GET', '/api/agent/me', { token: agent.token })).json;
  const CANT = "An agent can't do that.";
  const NO_SPACE = 'no such space';

  await test("the label: the person's name in front; me names onBehalfOf; the MCP text says whose behalf", async () => {
    const mine = await me(miaA);
    assert.deepEqual(mine.onBehalfOf, { key: miaR.key, name: 'Mia' });
    const members = (await c('GET', `/api/spaces/${campR}/members`, { token: miaA.token })).json.members;
    assert.ok(members.some((m) => m.key === miaA.key && m.name === "Mia's Claude (agent)"), JSON.stringify(members));
    assert.ok(members.some((m) => m.key === olgaA.key && m.name === "Olga's Claude (agent)"));
    const r = await post(miaA, campR, 'Packed the tent');
    ok(r, 'a post');
    assert.deepEqual([r.json.message.who, r.json.message.agent], ["Mia's Claude", true], 'who is stored with the person in front; the page adds the mark');
    const init = await c('POST', '/mcp', { token: miaA.token, headers: { accept: 'application/json, text/event-stream' }, body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } } });
    ok(init, 'initialize');
    assert.match(init.json.result.instructions, /^You are an agent\. You act for Mia,/);
    assert.doesNotMatch(init.json.result.instructions, /a person made for you/);
  });

  await test('the rights: never more than the person, a moderator only where they moderate, an owner the Agent column and no more', async () => {
    ok(await post(miaA, campR), "Mia's agent posts while members may");
    ok(await c('PATCH', '/api/roles/member', { cookie: adm, body: { chat: false } }), 'members may not post');
    ok(await c('PATCH', '/api/roles/moderator', { cookie: adm, body: { chat: true } }), 'moderators may');
    assert.equal((await c('POST', chatOf(campR), { cookie: miaC, body: { text: 'Me' } })).status, 403, 'Mia herself is refused');
    refused(await post(miaA, campR), "Mia's agent: no more than Mia", CANT);
    assert.ok(!(await me(miaA)).permissions.includes('chat'), "me lists only what holds for Mia's agent");
    ok(await post(maxA, campR), "Max's agent where Max moderates");
    refused(await post(maxA, otherR), "Max's agent where Max is a member only", CANT);
    ok(await post(olgaA, campR), "an owner's agent");
    ok(await c('PATCH', '/api/roles/agent', { cookie: adm, body: { chat: false } }), 'the Agent column without Send chat messages');
    ok(await c('POST', chatOf(campR), { cookie: olgaC, body: { text: 'Me' } }), 'Olga herself posts');
    refused(await post(olgaA, campR), "an owner's agent: the Agent column and no more", CANT);
    refused(await post(maxA, campR), "a moderator's agent: the Agent column too", CANT);
    ok(await c('PATCH', '/api/roles/agent', { cookie: adm, body: { chat: true } }), 'back on');
    ok(await c('PATCH', '/api/roles/member', { cookie: adm, body: { chat: true } }), 'members may post again');
    ok(await post(miaA, campR), "the person's right back: so is the agent's, worked out at once");
  });

  // Polls: a member deletes her own poll and never another person's (its guards: others' polls need manage_any).
  const putPoll = (id, question, cookie, byKey, by) => c('PUT', `/api/modules/polls/data/${encodeURIComponent(`poll:${id}`)}?scope=space&space=${campR}`, { cookie, body: { value: { id, question, options: [{ id: 'a', label: 'Yes' }, { id: 'b', label: 'No' }], byKey, by, multi: false, addable: false, closed: false, closesAt: null } } });
  const polls = async () => Object.fromEntries((await c('GET', `/api/modules/polls/data?scope=space&space=${campR}`, { cookie: adm })).json.items.map((i) => [i.key, i]));
  const pollRef = (id) => ({ module: 'polls', kind: 'poll', id, scope: 'space', space: campR });
  const askDelete = (agent, id) => c('POST', `/api/spaces/${campR}/delete-asks`, { token: agent.token, body: { object: pollRef(id), reason: 'Done with it.' } });
  const answerAsk = (cookie, id, body) => c('POST', `/api/spaces/${campR}/asks/${id}`, { cookie, body });
  const reviewOf = (cookie) => c('GET', `/api/spaces/${campR}/agent-review`, { cookie });

  await test("the person's own approval: their own agent's asks only, for an object they could delete; Undo the same", async () => {
    ok(await putPoll('p1', 'Lunch by the sea', miaC, miaR.key, 'Mia'), "Mia's poll");
    ok(await putPoll('p2', 'Dinner', olgaC, olgaR.key, 'Olga'), "Olga's poll");
    const own = await askDelete(miaA, 'p1');
    ok(own, "Mia's agent asks about Mia's poll", 202);
    const notHers = await askDelete(miaA, 'p2');
    ok(notHers, "Mia's agent asks about Olga's poll", 202);
    ok(await putPoll('p3', 'Breakfast', miaC, miaR.key, 'Mia'), "Mia's other poll");
    const olgas = await askDelete(olgaA, 'p3');
    ok(olgas, "Olga's agent asks about Mia's other poll", 202);
    // The bell: one line for Mia, as for each approver; her count is her own agent's asks.
    const bell = (await c('GET', '/api/notifications', { cookie: miaC })).json;
    assert.ok(bell.notifications.some((x) => x.title === `Mia's Claude (agent) asks to delete the poll "Lunch by the sea" in Polls, in Camp.`), JSON.stringify(bell.notifications.map((x) => x.title)));
    assert.ok(!bell.notifications.some((x) => /^Olga's Claude/.test(x.title)), "never a line for another person's agent");
    assert.equal(bell.asks, 2, "her own agent's two asks");
    // The review list: Mia sees only her own agent's; the admin sees all; a member with no agent sees none.
    const hers = await reviewOf(miaC);
    ok(hers, "Mia's review list");
    assert.deepEqual(hers.json.waiting.map((a) => a.id).sort(), [own.json.ask.id, notHers.json.ask.id].sort());
    assert.equal((await reviewOf(adm)).json.waiting.length, 3, 'the admin sees every ask');
    // Step 1d: the ask's `agent` names the person (the page draws "<person>'s Claude (agent)"), `name` stays the agent's own plain name.
    const askAgent = (list, id) => list.find((a) => a.id === id).agent;
    assert.deepEqual(askAgent(hers.json.waiting, own.json.ask.id), { key: miaA.key, name: 'Claude', person: { key: miaR.key, name: 'Mia' } }, "Mia's own list: her own name");
    assert.deepEqual(askAgent((await reviewOf(adm)).json.waiting, olgas.json.ask.id), { key: olgaA.key, name: 'Claude', person: { key: olgaR.key, name: 'Olga' } }, "the admin's list: Olga's agent names Olga");
    const asksOfAgent = await c('GET', `/api/users/${miaA.key}/asks`, { cookie: adm });
    ok(asksOfAgent, "the agent's own asks read");
    assert.deepEqual(askAgent(asksOfAgent.json.asks, own.json.ask.id), { key: miaA.key, name: 'Claude', person: { key: miaR.key, name: 'Mia' } }, "GET /api/users/:key/asks carries the person too");
    refused(await reviewOf(samC), 'a member with no agent here', "Only owners, the admin, this space's moderators and the person an agent acts for see what it changed here.");
    // Another person's agent's ask: not Mia's to answer.
    const version = (await polls())['poll:p1'].version;
    refused(await answerAsk(miaC, olgas.json.ask.id, { decision: 'approve', version: (await polls())['poll:p3'].version }), "Olga's agent's ask, about Mia's own poll", "Only owners, the admin, this space's moderators and the person an agent acts for answer what it asks here.");
    refused(await answerAsk(samC, own.json.ask.id, { decision: 'approve', version }), 'another member', "Only owners, the admin, this space's moderators and the person an agent acts for answer what it asks here.");
    // Olga's poll: Mia could not delete it herself, so she can't approve; it still waits.
    const v2 = (await polls())['poll:p2'].version;
    const no = await answerAsk(miaC, notHers.json.ask.id, { decision: 'approve', version: v2 });
    assert.equal(no.status, 403, `an object she could not delete: ${no.text}`);
    assert.ok((await polls())['poll:p2'], 'still there');
    assert.ok((await reviewOf(miaC)).json.waiting.some((a) => a.id === notHers.json.ask.id), 'and the ask still waits');
    // Her own poll: she approves, and the first decision settles it.
    const yes = await answerAsk(miaC, own.json.ask.id, { decision: 'approve', version });
    ok(yes, 'Mia approves');
    assert.equal(yes.json.ask.state, 'approved');
    assert.ok(!(await polls())['poll:p1'], 'deleted');
    assert.equal((await answerAsk(adm, own.json.ask.id, { decision: 'decline' })).status, 409, 'settled already');
    // Undo: Mia's own agent's change; never Sam's to undo.
    const changeId = yes.json.change.id;
    refused(await c('POST', `/api/spaces/${campR}/changes/${changeId}/undo`, { cookie: samC, body: {} }), 'Sam undoes', "Only owners, the admin, this space's moderators and the person an agent acts for see what it changed here.");
    assert.ok((await reviewOf(miaC)).json.done.some((x) => x.id === changeId && x.undoable), 'her list offers the Undo');
    // Step 1d: a change names the person the same way, on the review read and on the agent's own list.
    const person = { key: miaR.key, name: 'Mia' };
    assert.deepEqual((await reviewOf(miaC)).json.done.find((x) => x.id === changeId).agent, { key: miaA.key, name: 'Claude', person }, 'the review list');
    assert.deepEqual((await c('GET', `/api/users/${miaA.key}/changes`, { cookie: adm })).json.changes.find((x) => x.id === changeId).agent, { key: miaA.key, name: 'Claude', person }, "GET /api/users/:key/changes");
    ok(await c('POST', `/api/spaces/${campR}/changes/${changeId}/undo`, { cookie: miaC, body: {} }), 'Mia undoes it');
    assert.ok((await polls())['poll:p1'], 'back');
    ok(await answerAsk(adm, notHers.json.ask.id, { decision: 'decline' }), 'the admin declines the other');
    ok(await answerAsk(adm, olgas.json.ask.id, { decision: 'decline' }), "and Olga's agent's");
  });

  await test("Ask to delete follows the person's write row of the module", async () => {
    ok(await c('PATCH', '/api/roles/member', { cookie: adm, body: { 'module.polls.vote': false } }), 'members may not vote (the write row)');
    const r = await askDelete(miaA, 'p2');
    assert.equal(r.status, 403, `Mia's agent can't ask: ${r.text}`);
    ok(await c('PATCH', '/api/roles/member', { cookie: adm, body: { 'module.polls.vote': true } }), 'back');
  });

  await test('agentsOff: never on the Lobby; a moderator sets it; it stops every ordinary agent there and keeps them', async () => {
    refused(await c('PATCH', '/api/spaces/lobby', { cookie: adm, body: { agentsOff: true } }), 'the Lobby', "The Lobby is never an agent's space, so it takes no switch for agents.", 400);
    refused(await c('PATCH', `/api/spaces/${campR}`, { cookie: adm, body: { agentsOff: 'yes' } }), 'not true or false', 'agentsOff is true or false.', 400);
    refused(await c('PATCH', `/api/spaces/${campR}`, { cookie: miaC, body: { agentsOff: true } }), 'a member', 'owners only');
    const off = await c('PATCH', `/api/spaces/${campR}`, { cookie: maxC, body: { agentsOff: true } });
    ok(off, "Camp's moderator turns agents away");
    assert.equal(off.json.space.agentsOff, true, 'on the record the page reads');
    for (const [a, name] of [[miaA, "Mia's"], [maxA, "Max's"], [olgaA, "an owner's"]]) {
      refused(await readChat(a, campR), `${name} agent in Camp`, NO_SPACE, 404);
      assert.ok(!(await me(a)).spaces.some((x) => x.id === campR), `${name} agent's me has no Camp`);
    }
    ok(await readChat(maxA, otherR), 'elsewhere it works');
    const members = (await c('GET', `/api/spaces/${campR}`, { cookie: adm })).json.space.members;
    assert.ok([miaA.key, maxA.key, olgaA.key].every((k) => members.includes(k)), 'the memberships stay');
    const on = await c('PATCH', `/api/spaces/${campR}`, { cookie: adm, body: { agentsOff: false } });
    ok(on, 'let in again');
    assert.equal('agentsOff' in on.json.space, false, 'stored only while on');
    for (const a of [miaA, maxA, olgaA]) ok(await readChat(a, campR), 'restored');
  });

  await test("a person leaves a space: the agent's next call there is refused, no sweep waited for", async () => {
    ok(await readChat(miaA, otherR), 'before');
    ok(await c('DELETE', `/api/spaces/${otherR}/members/${miaR.key}`, { cookie: adm }), 'Mia is taken off Other');
    refused(await readChat(miaA, otherR), 'her agent there', NO_SPACE, 404);
    assert.ok(!(await c('GET', `/api/spaces/${otherR}`, { cookie: adm })).json.space.members.includes(miaA.key), 'the housekeeping took its membership');
    // The rule does not rest on that: with Mia gone from Camp's stored members and her agent left on them, as no sweep ran,
    // the next call is refused all the same.
    await srv.stop();
    const file = path.join(reachDir, 'app.json');
    const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
    const campStored = stored.spaces.find((x) => x.id === campR);
    campStored.members = campStored.members.filter((k) => k !== miaR.key);
    assert.ok(campStored.members.includes(miaA.key), 'her agent is still on the members');
    // A set-up agent on Camp's members, for agentsHere's case below (a set-up agent is a member only of spaces it made; no route puts
    // one on a space it did not make, so it is written here).
    stored.users.push({ key: 'setupag1', login: 'agent-setupag1', displayName: 'Claude', role: 'member', agent: true, kind: 'setup', createdAt: new Date().toISOString() });
    campStored.members.push('setupag1');
    fs.writeFileSync(file, JSON.stringify(stored));
    // And an edit of that set-up agent's, in the records (no route lets a set-up agent make one), for step 1d's case. A set-up agent never has a
    // delete ask that stays waiting (tidySetupAsks ends it), so its ask is not reachable; the ask view builds `agent` through the same agentRefOf.
    const recordsFile = path.join(reachDir, 'agent-records.json');
    const records = JSON.parse(fs.readFileSync(recordsFile, 'utf8'));
    const pointer = { module: 'polls', kind: 'poll', id: 'p9', scope: 'space', key: 'poll:p9' };
    records.changes.push({ id: 'b2b2b2b2b2b2b2b2', agent: 'setupag1', space: campR, change: 'edited', at: Date.now(), object: pointer, versionAfter: 2, held: false });
    fs.writeFileSync(recordsFile, JSON.stringify(records));
    srv = await startServer(reachDir, { ADMIN_PASSWORD: 'admin-password-1', AGENT_TOKENS: 'true', AGENT_SETUP: 'true' });
    refused(await readChat(miaA, campR), 'her agent in Camp', NO_SPACE, 404);
    assert.ok(!(await me(miaA)).spaces.some((x) => x.id === campR), 'nor in its me');
    ok(await readChat(maxA, campR), "Max's agent still works there");
  });

  // Step 1c: `agentsHere`, the agents that work in a space, derived on the reads the pages already make (GET /api/spaces,
  // GET /api/presence, GET /api/spaces/:id and a PATCH's answer); no route is added. Camp now has Mia's agent (Mia is no longer
  // a member of Camp: no sweep ran), Max's and Olga's; Other has Max's.
  await test('agentsHere: members read the agents working in their space, with the person and the label, and nothing of the agent', async () => {
    const adm2 = await signIn(srv, 'admin', 'admin-password-1');
    const setupAg = { key: 'setupag1' }; // on Camp's members (written above)
    assert.ok((await c('GET', `/api/spaces/${campR}`, { cookie: adm2 })).json.space.members.includes(setupAg.key), 'a set-up agent is a member of Camp');
    const zed = (await c('POST', '/api/users', { cookie: adm2, body: { login: 'zed', displayName: 'Zed', password: 'zed-password-1', role: 'member' } })).json.user;
    const elsewhere = (await c('POST', '/api/spaces', { cookie: adm2, body: { name: 'Elsewhere', members: [zed.key] } })).json.space.id; // Zed is in Elsewhere only
    const quiet = (await c('POST', '/api/spaces', { cookie: adm2, body: { name: 'Quiet', members: [samR.key] } })).json.space.id;
    const sam = await signIn(srv, 'sam', 'sam-password-1');
    const maxS = await signIn(srv, 'max', 'max-password-1');
    const zedC = await signIn(srv, 'zed', 'zed-password-1');
    const listed = async (cookie, id) => (await c('GET', '/api/spaces', { cookie })).json.spaces.find((x) => x.id === id);
    const present = async (cookie, id) => (await c('GET', '/api/presence', { cookie })).json.spaces.find((x) => x.id === id);
    const byKey = (here) => Object.fromEntries((here || []).map((a) => [a.key, a]));

    // A member of Camp (Sam, no agent of their own), on the list and on the presence read.
    for (const [how, read] of [['GET /api/spaces', listed], ['GET /api/presence', present]]) {
      const camp = await read(sam, campR);
      assert.ok(Array.isArray(camp.agentsHere), `${how}: Camp carries agentsHere`);
      assert.equal(camp.agentsHere.length, 3, `${how}: three ordinary agents, never the set-up agent`);
      assert.ok(!(setupAg.key in byKey(camp.agentsHere)), `${how}: the set-up agent is not listed`);
      const here = byKey(camp.agentsHere);
      assert.deepEqual(here[maxA.key], { key: maxA.key, name: 'Claude', label: "Max's Claude (agent)", person: { key: maxR.key, name: 'Max' }, working: true }, `${how}: Max's agent`);
      assert.deepEqual(here[olgaA.key], { key: olgaA.key, name: 'Claude', label: "Olga's Claude (agent)", person: { key: olgaR.key, name: 'Olga' }, working: true }, `${how}: an owner's agent`);
      for (const a of camp.agentsHere) assert.deepEqual(Object.keys(a).sort(), ['key', 'label', 'name', 'person', 'working'], `${how}: no token, limit or log fields`);
    }
    // A person whose agent was left on the members after they left: still listed, working false (it stays a member until
    // someone takes it off, which Set up must show; the rule rests on agentWorksIn, asked each time).
    assert.deepEqual(byKey((await listed(sam, campR)).agentsHere)[miaA.key], { key: miaA.key, name: 'Claude', label: "Mia's Claude (agent)", person: { key: miaR.key, name: 'Mia' }, working: false }, "Mia left Camp: her agent is listed as not working");

    // Not a member of that space: none, on every read.
    assert.ok(!('agentsHere' in ((await listed(zedC, campR)) || {})), "a member of another space doesn't read Camp's agents (list)");
    assert.ok(!('agentsHere' in ((await present(zedC, campR)) || {})), "nor on the presence read");
    assert.ok(!('agentsHere' in (await listed(zedC, elsewhere))), 'Elsewhere has none');
    assert.deepEqual((await listed(maxS, otherR)).agentsHere.map((a) => a.key), [maxA.key], "Other's own agents are its members' to read");
    ok(await c('GET', `/api/spaces/${campR}`, { cookie: zedC }), "Set up's read of a space they are not in", 404);
    // The Lobby has none, for anyone.
    for (const cookie of [sam, adm2]) assert.ok(!('agentsHere' in (await listed(cookie, 'lobby'))), 'the Lobby has none');
    // None working there: the field is absent, not an empty list.
    assert.ok(!('agentsHere' in (await listed(sam, quiet))), 'absent when there are none');
    assert.ok(!('agentsHere' in (await c('GET', `/api/spaces/${quiet}`, { cookie: adm2 })).json.space), "and on Set up's read");

    // Set up's read: an owner or the admin, and the space's moderator (Max).
    for (const [who2, cookie] of [['the admin', adm2], ['a moderator', maxS]]) {
      const read = await c('GET', `/api/spaces/${campR}`, { cookie });
      ok(read, `${who2} reads Camp`);
      assert.equal(read.json.space.agentsHere.length, 3, `${who2}: Set up reads the agents`);
    }
    const patched = await c('PATCH', `/api/spaces/${campR}`, { cookie: adm2, body: { defaultLayout: null } });
    ok(patched, 'a PATCH answers');
    assert.equal(patched.json.space.agentsHere.length, 3, "and its answer carries them");

    // `agentsOff`: every agent listed still, none working; back on, restored.
    ok(await c('PATCH', `/api/spaces/${campR}`, { cookie: maxS, body: { agentsOff: true } }), 'Camp turns agents away');
    const off = (await listed(sam, campR)).agentsHere;
    assert.equal(off.length, 3, 'the memberships are kept, so all are listed');
    assert.ok(off.every((a) => a.working === false), 'none works');
    assert.ok((await c('GET', `/api/spaces/${campR}`, { cookie: maxS })).json.space.agentsHere.every((a) => a.working === false), "Set up's read too");
    ok(await c('PATCH', `/api/spaces/${campR}`, { cookie: adm2, body: { agentsOff: false } }), 'let in again');
    assert.deepEqual((await listed(sam, campR)).agentsHere.filter((a) => a.working).map((a) => a.key).sort(), [maxA.key, olgaA.key].sort(), 'restored (not Mia, who is out of the space)');
    // Agents switched off for the environment: every entry reads working false (still listed); back on, restored.
    ok(await c('PATCH', '/api/settings', { cookie: adm2, body: { agents: false } }), 'Agents off');
    const none = (await listed(sam, campR)).agentsHere;
    assert.equal(none.length, 3, 'still listed');
    assert.ok(none.every((a) => a.working === false), 'none works while Agents are off');
    ok(await c('PATCH', '/api/settings', { cookie: adm2, body: { agents: true } }), 'Agents on again');
    assert.deepEqual((await listed(sam, campR)).agentsHere.filter((a) => a.working).map((a) => a.key).sort(), [maxA.key, olgaA.key].sort(), 'restored');
    // An agent turned off is not working either.
    ok(await c('PATCH', `/api/users/${maxA.key}`, { cookie: maxS, body: { off: true } }), "Max turns his agent off");
    assert.equal(byKey((await listed(sam, campR)).agentsHere)[maxA.key].working, false, 'turned off: not working');
    ok(await c('PATCH', `/api/users/${maxA.key}`, { cookie: maxS, body: { off: false } }), 'and on');
    assert.equal(byKey((await listed(sam, campR)).agentsHere)[maxA.key].working, true, 'on again');
  });

  await test("the review views: a set-up agent's change carries no person; an ordinary agent's do; name stays the plain name", async () => {
    const adm3 = await signIn(srv, 'admin', 'admin-password-1');
    const review = (await c('GET', `/api/spaces/${campR}/agent-review`, { cookie: adm3 })).json;
    const change = review.done.find((x) => x.id === 'b2b2b2b2b2b2b2b2');
    assert.ok(change, JSON.stringify(review).slice(0, 1500));
    assert.deepEqual(change.agent, { key: 'setupag1', name: 'Claude' }, "a set-up agent's change: no person");
    assert.deepEqual((await c('GET', '/api/users/setupag1/changes', { cookie: adm3 })).json.changes.find((x) => x.id === 'b2b2b2b2b2b2b2b2').agent, { key: 'setupag1', name: 'Claude' }, 'and on its own list');
    assert.ok(review.done.some((x) => x.agent.key === miaA.key && x.agent.person?.name === 'Mia'), "an ordinary agent's change, in the same list, carries Mia");
    assert.ok(review.done.every((x) => !/'s |\(/.test(x.agent.name)), 'name is never the label');
  });

  await test('agentsHere is derived: not in the stored record nor in an environment export', async () => {
    await srv.stop(); // every write on disk
    const { exportEntries } = require(path.join(ROOT, 'server', 'environment-export.js'));
    const text = fs.readFileSync(path.join(reachDir, 'app.json'), 'utf8');
    assert.ok(!text.includes('agentsHere'), 'not in the stored record');
    const entries = exportEntries([], JSON.parse(text));
    assert.ok(entries.length > 0 && entries.every(([, data]) => !String(data).includes('agentsHere')), 'not in the export');
    assert.ok(!fs.readFileSync(path.join(ROOT, 'server', 'environment-export.js'), 'utf8').includes('agentsHere'), 'and the export code never names it');
  });
  await srv.stop();

  // The agreement gate follows the person (decision 13).
  const terms = path.join(base, 'terms.md');
  fs.writeFileSync(terms, '# Terms of service\n\nBe kind.\n');
  const agreeDir = path.join(base, 'agree');
  srv = await startServer(agreeDir, { ADMIN_PASSWORD: 'admin-password-1', AGENT_TOKENS: 'true', TERMS_FILE: terms });
  await test('the agreement gate: an ordinary agent is refused while its person has not agreed, then allowed', async () => {
    const versions = async () => Object.fromEntries((await c('GET', '/api/agreements')).json.docs.map((d) => [d.id, d.version]));
    const a0 = await signIn(srv, 'admin', 'admin-password-1');
    ok(await c('POST', '/api/agreements/accept', { cookie: a0, body: { versions: await versions() } }), 'the admin agrees');
    ok(await c('PATCH', '/api/settings', { cookie: a0, body: { agents: true } }), 'Agents on');
    const mia2 = (await c('POST', '/api/users', { cookie: a0, body: { login: 'mia', displayName: 'Mia', password: 'mia-password-1', role: 'member' } })).json.user;
    const space = (await c('POST', '/api/spaces', { cookie: a0, body: { name: 'Camp', members: [mia2.key] } })).json.space.id;
    const made = await c('POST', '/api/users', { cookie: a0, body: { agent: true, onBehalfOf: mia2.key } });
    ok(made, "the admin makes Mia's agent", 201);
    const key = made.json.user.key;
    ok(await c('PATCH', `/api/users/${key}/spaces/${space}`, { cookie: a0, body: { member: true } }), 'in Camp');
    const token = (await c('POST', `/api/users/${key}/token`, { cookie: a0, body: {} })).json.token;
    const sentence = "The person this agent acts for hasn't agreed to the current terms. They need to sign in and agree first.";
    refused(await c('GET', '/api/agent/me', { token }), 'Mia has not agreed', sentence);
    refused(await c('GET', `/api/spaces/${space}/chat`, { token }), 'nor a read in her space', sentence);
    const init = await c('POST', '/mcp', { token, headers: { accept: 'application/json, text/event-stream' }, body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } } });
    ok(init, "the MCP door's own message still answers");
    const tool = await c('POST', '/mcp', { token, headers: { accept: 'application/json, text/event-stream' }, body: { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'me', arguments: {} } } });
    assert.equal(tool.json?.result?.isError, true, tool.text);
    assert.match(tool.json.result.content[0].text, /hasn't agreed to the current terms/);
    const log = (await c('GET', `/api/users/${key}/agent-log`, { cookie: a0 })).json.entries;
    assert.ok(log.some((e) => e.status === 403 && e.route === '/api/agent/me'), 'counted and logged like any call');
    const m = await signIn(srv, 'mia', 'mia-password-1');
    ok(await c('POST', '/api/agreements/accept', { cookie: m, body: { versions: await versions() } }), 'Mia agrees');
    ok(await c('GET', '/api/agent/me', { token }), 'the same call now');
    ok(await c('GET', `/api/spaces/${space}/chat`, { token }), 'and in her space');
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
