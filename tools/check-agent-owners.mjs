#!/usr/bin/env node
/*
 * check-agent-owners.mjs -- an ordinary agent belongs to a person (documentation/plans/plan-agent-owners.md, step 1),
 * against real servers on throwaway DATA_DIRs:
 *   - any person (member, moderator, owner, admin) makes an agent, its token and a sign-in connection for themselves; a guest
 *     and an agent are refused; nobody makes one in another's name;
 *   - someone else's agent is the unknown account's 404 on every route, for a member and a moderator; owners and the admin see,
 *     rename, turn off, revoke, delete and read the log of anyone's, and get 403 making its token or adding it to a space;
 *   - a member's lifetime is at most 90 days, by token and by connection; a member can't change limits, role or person;
 *   - the approval page offers a person's own agents and spaces only, and refuses another's (404, 403);
 *   - the cap (AGENTS_PER_PERSON) by both ways in; set-up agents don't count and stay the owners';
 *   - the name: the label from the person's name now, the next free number, and a person's name that reads as an agent's refused;
 *   - who is told of the tie: `onBehalfOf` and `agents` to owners and the person, never to another member or the access key;
 *   - deleting a person deletes their agents, tokens and connections; no account can become a guest; a stored agent of nobody is
 *     left out at start;
 *   - reach and rights (step 2): an agent has the Agent column AND its person's own right in the space, a moderator's tick only
 *     where it is; it works only where its person is a member who may enter; `agentsOff` stops every ordinary agent in a space;
 *     its person answers its asks and undoes its changes, only what they could do themselves, and sees nobody else's agent's;
 *     Chat, `me` and the MCP text say whose agent it is; it waits for its person to agree to the terms;
 *   - what an owner turned off stays off, and its person makes no agent, token or connection until an owner or the admin lets them;
 *     a set-up agent's token or connection ends with the password, link or account of who made it, and the agent stays; an owner's limits and the day's count are the person's; a password reset ends the tokens;
 *   - what the pages need: `GET /api/me` says whether agents are on and the cap; Set up's read lists the agents placed in that
 *     space, to its moderator too, with nothing else of them; an agent deleted while its request waits still leaves its name;
 *   - a members list (Set up's, or a new space's) puts nobody else's agent in a space, and an older list saved again brings back
 *     none that was taken off; the ones there stay, and a set-up agent is listed as anyone is;
 *   - the independent read: deleting an agent hides nothing it did; presence, names, an ex-owner's tokens, a space left, the bell;
 *   - adding one (issue #2112): POST /api/users with `expires` makes the agent and its token together, by the caps, holds and
 *     lifetimes of the two routes, and leaves nothing behind when either is refused or the disk refuses; `used` is true from the
 *     first call on, whatever its way in is later and over a restart; the approval page says which agent this app was, where each is,
 *     and that a limit is reached; Allow for an agent that is there leaves it in exactly the spaces ticked;
 *   - hosted: a second environment knows nothing of the first's agents, tokens or people; the host's backup put back brings back no
 *     token or connection of a host admin's agents.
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
const { endsWithAgentMark, hasPersonsAgentMark } = require(path.join(ROOT, 'server', 'guest-door.js'));
const { dropFromMost } = require(path.join(ROOT, 'server', 'drop-most.js'));
const { readAgentsPerPerson, readAgentsMadePerHour } = require(path.join(ROOT, 'server', 'agent-log.js'));
const { AgentRecords } = require(path.join(ROOT, 'server', 'agent-records.js'));

const NOT_THERE = 'no such user';
const CANT = "An agent can't do that.";
const INVALID = 'That agent token is not valid.';
const NOT_YOUR_TOKEN = 'Only the person this agent belongs to can make a token for it.';
const TOO_MANY = 'You have connected as many agents as you can. Delete one first.';
const SHORTER = 'Choose 30, 60 or 90 days.';
const NOT_IN = 'You can only add your agent to spaces you are in.';
const PERSON_MARK = "A name can't end in (someone's agent).";

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};
const servers = [];
async function startServer(dataDir, env = {}) {
  if (!env.BASE_DOMAIN) plainData(dataDir);
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], { cwd: ROOT, env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, AGENT_TOKENS: 'true', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  const server = { child, out: '', port: 0 };
  server.port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${server.out}`)); }, 25000);
    const onData = (d) => { server.out += d; const m = /listening on :(\d+)/.exec(server.out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${server.out}`)); });
  });
  server.stop = () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
  servers.push(server);
  return server;
}
function call(server, method, urlPath, { body, form, raw, cookie, token, host } = {}) {
  const payload = raw ? raw : form ? Buffer.from(new URLSearchParams(form).toString()) : body === undefined ? null : Buffer.from(JSON.stringify(body));
  const headers = { host: host ? `${host}.localhost:${server.port}` : `127.0.0.1:${server.port}`, accept: 'application/json' };
  if (payload) { headers['content-type'] = raw ? 'application/zip' : form ? 'application/x-www-form-urlencoded' : 'application/json'; headers['content-length'] = payload.length; }
  if (cookie) headers.cookie = cookie;
  if (token) headers.authorization = `Bearer ${token}`;
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: urlPath, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const bytes = Buffer.concat(chunks);
        const text = bytes.toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, json, text, bytes, headers: res.headers });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
async function signIn(server, login, password, host) {
  const r = await call(server, 'POST', host === 'admin' ? '/api/host/login' : '/api/login', { body: { login, password }, host });
  assert.equal(r.status, 200, `${login} signs in: ${r.text}`);
  return [].concat(r.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
}
const ok = (r, what, status = 200) => { assert.equal(r.status, status, `${what}: ${r.status} ${r.text.slice(0, 300)}`); return r.json; };
const refused = (r, status, error, what) => {
  assert.equal(r.status, status, `${what}: ${r.status} ${r.text.slice(0, 300)}`);
  if (error) assert.equal(r.json?.error, error, `${what}: the sentence`);
};

await test('an agent\'s mark in a name is told however it is written; other names are not', () => {
  const people = () => ['Thomas', 'Bob', 'James Lee', 'bob'];
  for (const name of ["Claude (Thomas's agent)", 'Claude (Thomas’s agent)', 'Claude (Thomasʼs agent)', 'Claude (Thomas`s agent)', 'Claude (Thomas´s agent)', 'Claude (Thomas＇s agent)', "Claude (James' agent)",
    "Claude (THOMAS'S AGENT)", "Claude（Thomas's agent）", "Claude (Thomas's  agent ) ", "Claude (Thomas's аgent)", "Claude (Thomas's aɡent)", "Claude (Thomas's ag\u00adent)", "Claude (Tho\u200bmas's\u2063 agent)", "Claude (Bob (x)'s agent)", "(Ana's agent)",
    // Text after it, no closing bracket, no brackets or others.
    "X (Bob's agent) 2", "X (Bob's agent", "X - Bob's agent", "X |Bob's agent|", "X /Bob's agent/", "X: Bob's agent", "Bob's agent",
    // Letters that pass for Latin ones: Greek, Cyrillic, with a stroke, squared.
    // A lone accent as the apostrophe, and a dash inside "agent".
    'X Bob\u0301s agent', "X (Bob's ag-ent)", "X (Bob's a\u2010g-ent)",
    "X (Bob's ag\u0395nt)", "X (Bob's age\u043ft)", "X (Bob's \u2c65gent)", "X (Bob's agen\u0167)", "X (Bob's \u{1f170}gent)", "X (Bob'\u0455 \u0430g\u0435nt)"]) {
    assert.equal(hasPersonsAgentMark(name), true, JSON.stringify(name));
    assert.equal(endsWithAgentMark(name), true, JSON.stringify(name));
  }
  // A set-up agent's mark names its maker the same way.
  for (const name of ["Claude (Thomas's set-up agent)", "Claude (Thomas’s Set-Up  Agent)", "Claude (James' setup agent)", "X (Bob's set up agent) 2", "X Bob's set-up agent", "X (Bob's set-up agent", "X (Bob's sеt-up аgent)"]) assert.equal(hasPersonsAgentMark(name), true, JSON.stringify(name));
  for (const name of ['X (Bobs set-up agent)', 'X (Thomas set-up agent)', 'X (James Lees setup agent)']) assert.equal(hasPersonsAgentMark(name, people), true, `${name}: someone here`);
  for (const name of ['Ana (upset agent)', "Ana (Bob's set-up)", "Ana's setup"]) assert.equal(hasPersonsAgentMark(name, people), false, name);
  for (const name of ['X (Bobs agent)', 'X (Thomas agent)', 'X (Thomass agent)', 'X (James Lees agent)', 'X (the Bobs agent) 2']) assert.equal(hasPersonsAgentMark(name, people), true, `${name}: someone here`);
  for (const name of ['X (agent)', 'X (agent) 2', 'X (agent', 'X [agent]', 'X (set-up agent) 2']) assert.equal(endsWithAgentMark(name), true, name);
  for (const name of ['Ana (sales agent)', 'Ana (press agent)', 'Ana (Sports agent)', 'Ana (travel agent)', 'Ana (Zoes agent)', 'Bob (secret agent)', "Ana (Bob's friend)", "Ana (Bob's agency)", 'Agent Ana', 'Thomas Agent', 'Ana (agency)', "It's Agent Ana", "He's Agent 7", "Here's agent Lee", 'Νίκος', 'Пётр']) {
    assert.equal(hasPersonsAgentMark(name, people), false, name);
    assert.equal(endsWithAgentMark(name), false, name);
  }
});
await test('AGENTS_MADE_PER_HOUR: 10 unless a whole number above 0, at most 100', () => {
  assert.deepEqual([undefined, '3', '101', '0', 'many'].map((v) => { const said = []; return [readAgentsMadePerHour({ AGENTS_MADE_PER_HOUR: v }, (l) => said.push(l)), said.length]; }), [[10, 0], [3, 0], [100, 1], [10, 1], [10, 1]]);
});
await test('records: one person\'s never push out another\'s, and an ended ask is kept only so far', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-agent-owners-records-'));
  try {
    const hex = (i) => i.toString(16).padStart(16, '0');
    const now = Date.now();
    const object = (i) => ({ module: 'todo', kind: 'task', id: `t${i}`, scope: 'space', key: `task:t${i}` });
    const whose = { ana00001: { name: 'A', person: 'personana', personName: 'Ana' }, bob00001: { name: 'B', person: 'personbob', personName: 'Bob' } };
    const open = (file) => { fs.writeFileSync(path.join(dir, 'agent-records.json'), JSON.stringify(file)); return new AgentRecords(dir, { log: () => {}, whoseAgent: (k) => whose[k] || null }); };
    const ask = (i, agent, state, at) => ({ id: hex(i), ask: 'delete', agent, space: 'camp01', object: object(i), version: 1, at, state, ...(state === 'waiting' ? {} : { decidedAt: at }), whose: whose[agent] });
    const change = (i, agent, at) => ({ id: hex(i), agent, space: 'camp01', change: 'added', object: object(i), versionAfter: 1, at, whose: whose[agent] });
    // Bob's are the oldest of a full file; Ana, who has the rest, asks and changes once more.
    const bobs = [0, 1, 2];
    let r = open({ asks: [], changes: Array.from({ length: 5000 }, (_, i) => change(i, i < 3 ? 'bob00001' : 'ana00001', now - 86400000 + i)) });
    assert.equal(r.changes.length, 5000, 'a full file is read');
    r.noteObject({ agent: 'ana00001', space: 'camp01', change: 'added', object: object(9000), versionAfter: 1 }, now);
    assert.equal(r.changes.length, 5000);
    assert.deepEqual(bobs.filter((i) => r.changes.some((c) => c.id === hex(i))), bobs, 'Bob\'s changes stay');
    assert.ok(!r.changes.some((c) => c.id === hex(3)), 'Ana\'s oldest went');
    // A delete without asking from the last day outlasts Ana's other, newer changes: the day's count is read from it.
    r = open({ asks: [], changes: Array.from({ length: 5000 }, (_, i) => ({ ...change(i, 'ana00001', now - 3600000 + i), ...(i === 0 ? { change: 'deleted', held: true } : {}) })) });
    r.noteObject({ agent: 'ana00001', space: 'camp01', change: 'added', object: object(9000), versionAfter: 1 }, now);
    assert.deepEqual([0, 1].map((i) => r.changes.some((c) => c.id === hex(i))), [true, false], 'the delete stays, the oldest other change goes');
    const limits = { waiting: 10, perDay: 30, cooldownDays: 7 };
    r = open({ asks: Array.from({ length: 5000 }, (_, i) => ask(i, i < 3 ? 'bob00001' : 'ana00001', 'expired', now - 5 * 86400000 + i)), changes: [] });
    r.addDeleteAsk({ agent: 'bob00001', space: 'camp01', object: object(9001), version: 1 }, limits, now);
    assert.deepEqual([r.asks.length, bobs.every((i) => r.asks.some((a) => a.id === hex(i))), r.asks.some((a) => a.id === hex(3))], [5000, true, false], 'a full file still takes Bob\'s ask, at the cost of Ana\'s oldest ended one');
    r.addDeleteAsk({ agent: 'ana00001', space: 'camp01', object: object(9002), version: 1 }, limits, now);
    assert.equal(r.asks.filter((a) => a.agent === 'ana00001' && a.state !== 'waiting').length, 300, 'Ana keeps her newest 300 ended');
    assert.ok(r.asks.some((a) => a.id === hex(4999)) && bobs.every((i) => r.asks.some((a) => a.id === hex(i))));
    r = open({ asks: Array.from({ length: 5000 }, (_, i) => ask(i, 'ana00001', 'waiting', now - 1000)), changes: [] });
    assert.throws(() => r.addDeleteAsk({ agent: 'bob00001', space: 'camp01', object: object(9001), version: 1 }, limits, now), (e) => e.status === 503, 'a waiting ask is never dropped');
    // Every kind of record says whose it is, over a restart too.
    whose.setup001 = { name: 'S', kind: 'setup' };
    r = open({ asks: [], changes: [] });
    r.noteChange({ agent: 'setup001', space: 'camp01', change: 'made' }, now);
    r.addAsk({ agent: 'setup001', ask: 'add', space: 'camp01', person: 'personbob' }, 10, now);
    r = new AgentRecords(dir, { log: () => {} });
    assert.deepEqual([...r.changes, ...r.asks].map((x) => x.whose), [whose.setup001, whose.setup001]);
    // One person's agents share the caps; a set-up agent and another person don't.
    whose.ana00002 = { ...whose.ana00001 };
    r = open({ asks: [], changes: [] });
    for (let i = 0; i < 10; i += 1) r.addDeleteAsk({ agent: 'ana00001', space: 'camp01', object: object(i), version: 1 }, limits, now);
    delete whose.ana00001; // the agent is deleted; what it wrote still says whose it was
    assert.throws(() => r.addDeleteAsk({ agent: 'ana00002', space: 'camp01', object: object(50), version: 1 }, limits, now), (e) => e.status === 429, 'ten waiting, by any of hers');
    r.expire((a) => a.agent === 'ana00001');
    for (let i = 0; i < 20; i += 1) r.noteObject({ agent: 'ana00002', space: 'camp01', change: 'deleted', object: object(100 + i), versionAfter: 1, held: true }, now);
    assert.throws(() => r.directDeletesLeft('ana00002', limits, now), (e) => e.status === 429, 'thirty a day, by any of hers');
    assert.doesNotThrow(() => r.directDeletesLeft('bob00001', limits, now));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
await test('a full list gives up the oldest of whoever has the most, never a quiet one\'s', () => {
  const list = [{ by: 'bob', at: 1 }, { by: 'ana', at: 2 }, { by: 'ana', at: 3 }];
  assert.deepEqual(dropFromMost(list, (a) => a.by), { list: [list[0], list[2]], oldest: list[1] });
  assert.equal(dropFromMost(list, (a) => a.by, () => false), null);
});
await test('AGENTS_PER_PERSON: 5 unless a whole number above 0, at most 100, with one line for what is wrong', () => {
  const read = (v) => { const said = []; return [readAgentsPerPerson(v === undefined ? {} : { AGENTS_PER_PERSON: v }, (l) => said.push(l)), said.length]; };
  assert.deepEqual([undefined, '', '3', '100', '101', '0', '-1', '2.5', 'many'].map(read), [[5, 0], [5, 0], [3, 0], [100, 0], [100, 1], [5, 1], [5, 1], [5, 1], [5, 1]]);
});

// An app's sign-in at another server, up to the approval page as `cookie` sees it: { id, view }. `known`: an app registered before (only so many register in an hour).
async function approvalOf(server, cookie, whole = false, host = undefined, known = null) {
  const app = known || ok(await call(server, 'POST', '/oauth/register', { host, body: { client_name: 'Claude', redirect_uris: ['https://app.example/cb'], token_endpoint_auth_method: 'none' } }), 'registered', 201);
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const r = await call(server, 'GET', `/oauth/authorize?${new URLSearchParams({ response_type: 'code', client_id: app.client_id, code_challenge: challenge, code_challenge_method: 'S256' })}`, { host });
  const id = new URL(r.headers.location, 'http://x').searchParams.get('request');
  const view = ok(await call(server, 'GET', `/api/oauth/requests/${id}`, { host, cookie }), 'the request');
  return { id, view, ...(whole ? { app, verifier } : {}) };
}

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-agent-owners-'));
try {
  const single = path.join(base, 'single');
  const start = () => startServer(single, { ADMIN_PASSWORD: 'admin-password-1', AGENT_SETUP: 'true', AGENTS_PER_PERSON: '3', AGENTS_MADE_PER_HOUR: '100' });
  let server = await start();
  const C = { admin: await signIn(server, 'admin', 'admin-password-1') };
  const as = (who, method, url, body) => call(server, method, url, { cookie: C[who], body });
  ok(await as('admin', 'PATCH', '/api/settings', { agents: true, setupAgents: true }), 'agents on');
  const K = {};
  for (const [login, name, role] of [['olga', 'Olga', 'owner'], ['mia', 'Mia', 'member'], ['max', 'Max', 'member'], ['tom', 'Tom', 'member']]) {
    K[login] = ok(await as('admin', 'POST', '/api/users', { login, displayName: name, password: `${login}-password-1`, role }), login, 201).user.key;
    C[login] = await signIn(server, login, `${login}-password-1`);
  }
  const space = async (name, members) => ok(await as('admin', 'POST', '/api/spaces', { name, members }), name).space.id;
  const camp = await space('Camp', [K.mia, K.max, K.tom]);
  const cove = await space('Cove', [K.tom]);
  ok(await as('admin', 'PATCH', `/api/users/${K.max}/spaces/${camp}`, { level: 'moderator' }), 'Max moderates Camp');
  const add = (who, displayName, extra = {}) => as(who, 'POST', '/api/users', { agent: true, ...(displayName ? { displayName } : {}), ...extra });
  const tokenOf = async (who, key, body) => ok(await as(who, 'POST', `/api/users/${key}/token`, body), `${who}'s token`, 201).token;
  const members = async (id) => ok(await as('admin', 'GET', `/api/spaces/${id}`), 'the space').space.members;

  // An app's sign-in, up to the approval page.
  let client;
  const pkce = () => { const verifier = crypto.randomBytes(32).toString('base64url'); return { verifier, challenge: crypto.createHash('sha256').update(verifier).digest('base64url') }; };
  async function ask() {
    client ||= ok(await call(server, 'POST', '/oauth/register', { body: { client_name: 'Claude', redirect_uris: ['https://app.example/cb'], token_endpoint_auth_method: 'none' } }), 'registered', 201);
    const pk = pkce();
    const q = new URLSearchParams({ response_type: 'code', client_id: client.client_id, code_challenge: pk.challenge, code_challenge_method: 'S256' });
    const r = await call(server, 'GET', `/oauth/authorize?${q}`);
    assert.equal(r.status, 302, r.text);
    return { id: new URL(r.headers.location, 'http://x').searchParams.get('request'), pk };
  }
  const look = async (who, id) => ok(await as(who, 'GET', `/api/oauth/requests/${id}`), `${who} reads the request`);
  const allow = async (who, choice, given) => {
    const s = given || await ask();
    const { form } = await look(who, s.id);
    return { s, r: await as(who, 'POST', `/api/oauth/requests/${s.id}/allow`, { form, ...choice }) };
  };
  async function connected(who, choice) {
    const { s, r } = await allow(who, choice);
    const code = new URL(ok(r, `${who} allows`).redirect).searchParams.get('code');
    return ok(await call(server, 'POST', '/oauth/token', { form: { grant_type: 'authorization_code', code, code_verifier: s.pk.verifier, client_id: client.client_id } }), 'traded');
  }
  const tool = (token) => call(server, 'POST', '/mcp', { token, body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'me', arguments: {} } } });

  const mine = ok(await add('mia'), 'a member makes one', 201).user;
  const theirs = ok(await add('tom', 'Helper'), 'another member too', 201).user;
  const token = await tokenOf('mia', mine.key);
  const setup = ok(await add('olga', 'Builder', { kind: 'setup' }), 'a set-up agent', 201).user;

  await test('adding an agent: one call for it and its token, or nothing; used is remembered; the approval page knows the app and the limit', async () => {
    const dir = path.join(base, 'adding');
    const env = { ADMIN_PASSWORD: 'admin-password-1', AGENT_SETUP: 'true', AGENTS_PER_PERSON: '3', AGENTS_MADE_PER_HOUR: '9' };
    let srv = await startServer(dir, env);
    const J = { admin: await signIn(srv, 'admin', 'admin-password-1') };
    const by = (who, method, url, body) => call(srv, method, url, { cookie: J[who], body });
    ok(await by('admin', 'PATCH', '/api/settings', { agents: true }), 'agents on');
    const ana = ok(await by('admin', 'POST', '/api/users', { login: 'ana', displayName: 'Ana', password: 'ana-password-12', role: 'member' }), 'Ana', 201).user.key;
    J.ana = await signIn(srv, 'ana', 'ana-password-12');
    const make = (who, expires, extra = {}) => by(who, 'POST', '/api/users', { agent: true, displayName: 'Claude', expires, ...extra });
    const agents = async () => ok(await by('admin', 'GET', '/api/users'), 'the users').users.filter((u) => u.agent);
    const stored = () => JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8')).users.filter((u) => u.agent);
    const tokens = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'tokens.json'), 'utf8')).tokens; } catch { return []; } };
    const none = async (what) => assert.deepEqual([(await agents()).length, stored().length, tokens().length], [0, 0, 0], `${what}: nothing is left behind`);
    // Refused by any rule of the two routes: no agent and no token.
    refused(await make('ana', '1y'), 400, SHORTER, 'a member\'s year'); await none('a year');
    refused(await make('ana', 'soon'), 400, SHORTER, 'no lifetime'); await none('no lifetime');
    assert.equal((await make('admin', null)).status, 400, 'null is no lifetime'); await none('null');
    refused(await make('ana', '30d', { displayName: "X (Bob's agent)" }), 400, PERSON_MARK, 'a name that is refused'); await none('a refused name');
    assert.equal((await make('ana', '30d', { kind: 'setup' })).status, 403, 'a member makes no set-up agent'); await none('a member\'s set-up agent');
    assert.equal((await make('admin', '30d', { kind: 'setup' })).status, 403, 'set-up agents are off'); await none('set-up agents off');
    ok(await by('admin', 'PATCH', '/api/settings', { agents: false }), 'agents off');
    assert.equal((await make('ana', '30d')).status, 403, 'agents off part way'); await none('agents off');
    ok(await by('admin', 'PATCH', '/api/settings', { agents: true, setupAgents: true }), 'on again');
    // The token can't be written (a folder is in its file's place): the agent goes again, in memory and on disk.
    fs.mkdirSync(path.join(dir, 'tokens.json', 'x'), { recursive: true });
    assert.equal((await make('ana', '30d')).status, 500, 'the disk refuses');
    assert.deepEqual([(await agents()).length, stored().length], [0, 0], 'a disk that refuses: nothing is left behind');
    fs.rmSync(path.join(dir, 'tokens.json'), { recursive: true });
    // Made: the token works, is in this answer only, and lasts as asked.
    const made = await make('ana', '60d');
    ok(made, 'made', 201);
    assert.equal(made.headers['cache-control'], 'no-store');
    assert.deepEqual([made.json.lifetime, made.json.user.wayIn.kind, made.json.user.used, made.json.user.onBehalfOf.key], ['60d', 'token', false, ana]);
    const key = made.json.user.key;
    const one = async () => ok(await by('ana', 'GET', `/api/users/${key}`), 'read').user;
    // Used: false until the first call, then for good: a new token, a restart, an app's sign-in, and with no way in at all.
    ok(await call(srv, 'GET', '/api/agent/me', { token: made.json.token }), 'the token works');
    assert.equal((await one()).used, true, 'the first call marks it');
    ok(await by('ana', 'POST', `/api/users/${key}/token`, {}), 'connected again', 201);
    assert.equal((await one()).used, true, 'a new token keeps it');
    await srv.stop(); srv = await startServer(dir, env);
    assert.equal((await one()).used, true, 'a restart keeps it');
    // The approval page: whose agent this app was, and where it is.
    const [camp1, cove1] = [ok(await by('admin', 'POST', '/api/spaces', { name: 'Camp', members: [ana] }), 'Camp').space.id, ok(await by('admin', 'POST', '/api/spaces', { name: 'Cove', members: [ana] }), 'Cove').space.id];
    const where = async () => ok(await by('admin', 'GET', '/api/spaces'), 'spaces').spaces.filter((r) => r.members.includes(key)).map((r) => r.id);
    const first = await approvalOf(srv, J.ana, true);
    assert.deepEqual([first.view.again, first.view.full, first.view.kinds, first.view.agents.map((a) => a.spaces)], [null, null, ['agent'], [[]]], 'an app not seen before');
    const allowAs = async (r, body) => by('ana', 'POST', `/api/oauth/requests/${r.id}/allow`, { form: r.view.form, ...body });
    ok(await allowAs(first, { agent: key, spaces: [camp1, cove1] }), 'allowed');
    assert.deepEqual((await where()).sort(), [camp1, cove1].sort());
    ok(await by('admin', 'PATCH', `/api/spaces/${cove1}`, { agentsOff: true }), 'Cove refuses agents');
    let next = await approvalOf(srv, J.ana, false, undefined, first.app);
    assert.deepEqual([next.view.again, next.view.agents[0].spaces.sort()], [key, [camp1, cove1].sort()], 'the same app again');
    assert.equal((await approvalOf(srv, J.admin, false, undefined, first.app)).view.again, null, 'someone else is told nothing of it');
    ok(await allowAs(next, { agent: key, spaces: [cove1] }), 'one kept where agents are off, one unticked');
    assert.deepEqual(await where(), [cove1], 'exactly the spaces ticked');
    next = await approvalOf(srv, J.ana, false, undefined, first.app);
    ok(await allowAs(next, { agent: key }), 'spaces left out');
    assert.deepEqual(await where(), [cove1], 'as it is');
    assert.ok(!('client' in (await one())) && !JSON.stringify((await agents())).includes(first.app.client_id), 'the app\'s id is told to nobody');
    // A pasted token takes the app's place, so the page no longer offers it as this app's.
    ok(await by('ana', 'POST', `/api/users/${key}/token`, {}), 'a token', 201);
    assert.equal((await approvalOf(srv, J.ana, false, undefined, first.app)).view.again, null);
    // The limit, said before the form: their own can still be connected, a new one can't.
    for (let i = 0; i < 2; i += 1) ok(await make('ana', '30d'), 'to the cap', 201);
    refused(await make('ana', '30d'), 409, TOO_MANY, 'over the cap');
    assert.equal(tokens().filter((t) => t.kind === 'agent').length, 3, 'a refused one leaves no token');
    const full = await approvalOf(srv, J.ana, false, undefined, first.app);
    assert.deepEqual([full.view.full, full.view.kinds, full.view.agents.length], [TOO_MANY, [], 3]);
    refused(await allowAs(full, { agent: 'new' }), 409, TOO_MANY, 'Allow asks again');
    // The hour's limit too, and an owner's hold.
    let hour = null;
    for (let i = 0; i < 12 && !hour; i += 1) { const r = await make('admin', '30d'); if (r.status === 429) hour = r; else ok(await by('admin', 'DELETE', `/api/users/${r.json.user.key}`), 'gone'); }
    assert.ok(hour && Number(hour.headers['retry-after']) > 0, 'one call counts as one made');
    assert.equal((await approvalOf(srv, J.admin, false, undefined, first.app)).view.full, hour.json.error);
    assert.deepEqual((await approvalOf(srv, J.admin, false, undefined, first.app)).view.kinds, ['setup'], 'an owner may still make a set-up agent');
    const su = ok(await make('admin', 'never', { kind: 'setup' }), 'a set-up agent and its token', 201);
    assert.deepEqual([su.user.kind, su.expiresAt], ['setup', null]);
    assert.equal(tokens().find((t) => t.user === su.user.key).madeBy, ok(await by('admin', 'GET', '/api/me'), 'me').user.key, 'its token ends with its maker\'s sign-in');
    ok(await by('admin', 'PATCH', `/api/users/${key}`, { off: true }), 'an owner turns Ana\'s off');
    const before = (await agents()).length;
    assert.equal((await make('ana', '30d')).status, 409, 'a held person makes none');
    assert.equal((await agents()).length, before);
    await srv.stop();
  });

  await test('which app an agent signed in with: a member never changes an owner\'s set-up agent, and an Allow that fails changes nobody\'s', async () => {
    const dir = path.join(base, 'apps');
    const srv = await startServer(dir, { ADMIN_PASSWORD: 'admin-password-1', AGENT_SETUP: 'true', AGENTS_PER_PERSON: '5', AGENTS_MADE_PER_HOUR: '50' });
    const J = { admin: await signIn(srv, 'admin', 'admin-password-1') };
    const by = (who, method, url, body) => call(srv, method, url, { cookie: J[who], body });
    ok(await by('admin', 'PATCH', '/api/settings', { agents: true, setupAgents: true }), 'agents on');
    ok(await by('admin', 'POST', '/api/users', { login: 'ana', displayName: 'Ana', password: 'ana-password-12', role: 'member' }), 'Ana', 201);
    J.ana = await signIn(srv, 'ana', 'ana-password-12');
    const make = async (who, displayName, extra = {}) => ok(await by(who, 'POST', '/api/users', { agent: true, displayName, ...extra }), displayName, 201).user.key;
    const su = await make('admin', 'Builder', { kind: 'setup' });
    const [one, two] = [await make('ana', 'One'), await make('ana', 'Two')];
    const { app } = await approvalOf(srv, J.ana, true);
    const again = async (who) => (await approvalOf(srv, J[who], false, undefined, app)).view.again;
    const allowAs = async (who, agent) => { const r = await approvalOf(srv, J[who], false, undefined, app); return by(who, 'POST', `/api/oauth/requests/${r.id}/allow`, { form: r.view.form, agent }); };
    ok(await allowAs('admin', su), 'the set-up agent signs in');
    ok(await allowAs('ana', one), 'Ana signs in from the same app');
    assert.deepEqual([await again('admin'), await again('ana')], [su, one], 'each keeps their own');
    // The disk refuses the connection: the app is still One's, whether for another agent or a new one; so is it when a token can't be made.
    fs.renameSync(path.join(dir, 'tokens.json'), path.join(dir, 'kept.json'));
    fs.mkdirSync(path.join(dir, 'tokens.json', 'x'), { recursive: true });
    assert.equal((await allowAs('ana', two)).status, 500, 'Allow for Two fails');
    assert.equal(await again('ana'), one, 'after a failed Allow for another agent');
    assert.equal((await allowAs('ana', 'new')).status, 500, 'Allow for a new one fails');
    assert.equal(await again('ana'), one, 'after a failed Allow for a new agent');
    assert.equal((await by('ana', 'POST', `/api/users/${one}/token`, {})).status, 500, 'a token fails');
    assert.equal(await again('ana'), one, 'after a token that could not be made');
    fs.rmSync(path.join(dir, 'tokens.json'), { recursive: true });
    ok(await allowAs('ana', two), 'then it works');
    assert.equal(await again('ana'), two, 'one agent of hers at a time');
    // An owner moves it off the set-up agent, and off nobody else's.
    const own = await make('admin', 'Own');
    ok(await allowAs('admin', own), 'the owner chooses another');
    assert.deepEqual([await again('admin'), await again('ana')], [own, two], 'the owner\'s moved');
    await srv.stop();
  });

  await test('a member\'s own agent: made for them, with their name, and theirs to run', async () => {
    assert.deepEqual([mine.displayName, mine.onBehalfOf, mine.role], ['Claude', { key: K.mia, name: 'Mia' }, 'member']);
    ok(await as('mia', 'GET', `/api/users/${mine.key}`), 'read');
    ok(await as('mia', 'GET', `/api/users/${mine.key}/token`), 'its token\'s state');
    ok(await as('mia', 'GET', `/api/users/${mine.key}/agent-log`), 'its log');
    assert.equal(ok(await as('mia', 'PATCH', `/api/users/${mine.key}`, { off: true }), 'off').user.off, true);
    refused(await call(server, 'GET', '/api/agent/me', { token }), 401, INVALID, 'while off');
    ok(await as('mia', 'PATCH', `/api/users/${mine.key}`, { off: false }), 'on');
    const me = ok(await call(server, 'GET', '/api/agent/me', { token }), 'its own view');
    assert.equal(me.agent.name, "Claude (Mia's agent)");
    assert.deepEqual(me.onBehalfOf, { key: K.mia, name: 'Mia' });
    assert.equal(setup.onBehalfOf, undefined, 'a set-up agent belongs to nobody');
  });

  await test('nobody makes an agent in another\'s name, and a guest or an agent makes none', async () => {
    for (const who of ['mia', 'olga', 'admin']) refused(await add(who, 'X', { onBehalfOf: K.tom }), 400, "An agent can't be that.", `${who} naming a person`);
    refused(await as('admin', 'PATCH', `/api/users/${mine.key}`, { onBehalfOf: K.olga }), 400, "An agent belongs to the person who connected it, and that can't change.", 'given to someone else');
    refused(await add('mia', 'X', { kind: 'setup' }), 403, 'owners only', 'a member\'s set-up agent');
    refused(await as('mia', 'POST', '/api/users', { login: 'new', password: 'new-password-1' }), 403, 'owners only', 'a member making a person');
    refused(await call(server, 'POST', '/api/users', { body: { agent: true } }), 401, 'sign in first', 'signed out');
    refused(await call(server, 'POST', '/api/users', { token, body: { agent: true } }), 403, CANT, 'an agent');
    const { guestUrl } = ok(await as('admin', 'POST', `/api/spaces/${camp}/guest-link`, {}), 'a guest link');
    const guest = `guest=${guestUrl.split('/guest/')[1]}`;
    const name = ok(await as('admin', 'GET', '/api/branding'), 'branding').environmentName;
    const sentence = `Guests can't connect an app to ${name || 'this environment'}.`;
    refused(await call(server, 'POST', `/api/users?${guest}`, { body: { agent: true } }), 403, sentence, 'a guest');
    const s = await ask();
    refused(await call(server, 'GET', `/api/oauth/requests/${s.id}?${guest}`), 403, sentence, 'a guest at the approval page');
    refused(await call(server, 'POST', `/api/oauth/requests/${s.id}/allow?${guest}`, { body: { agent: 'new' } }), 403, sentence, 'a guest allowing');
    refused(await call(server, 'GET', `/api/oauth/requests/${s.id}`), 401, 'sign in first', 'signed out there');
    refused(await call(server, 'GET', `/api/oauth/requests/${s.id}`, { token }), 403, CANT, 'an agent there');
  });

  // Every route on one agent, for someone it is not.
  const routes = (key) => [
    ['GET', `/api/users/${key}`], ['PATCH', `/api/users/${key}`, { displayName: 'Mine now' }], ['PATCH', `/api/users/${key}`, { off: true }], ['PATCH', `/api/users/${key}`, { limits: null }],
    ['GET', `/api/users/${key}/token`], ['POST', `/api/users/${key}/token`, {}], ['DELETE', `/api/users/${key}/token`], ['GET', `/api/users/${key}/agent-log`],
    ['GET', `/api/users/${key}/asks`], ['POST', `/api/users/${key}/asks/abc`, { decision: 'approve' }], ['GET', `/api/users/${key}/changes`], ['POST', `/api/users/${key}/changes/abc/undo`, {}],
    ['PATCH', `/api/users/${key}/spaces/${camp}`, { member: true }], ['DELETE', `/api/users/${key}`],
  ];
  await test('someone else\'s agent, a set-up agent and no account at all are the same 404 on every route', async () => {
    const theirToken = await tokenOf('tom', theirs.key);
    for (const who of ['mia', 'max']) {
      for (const [what, key] of [['another\'s', theirs.key], ['a set-up agent', setup.key], ['nobody', 'zzzz9999'], ['__proto__', '__proto__']]) {
        for (const [method, url, body] of [...routes(key), ['DELETE', `/api/spaces/${cove}/members/${key}`]]) refused(await as(who, method, url, body), 404, NOT_THERE, `${who}, ${what}: ${method} ${url}`);
      }
    }
    for (const [method, url, body] of routes(mine.key)) refused(await call(server, method, url, { token: theirToken, body }), 403, CANT, `an agent: ${method} ${url}`);
    for (const [method, url, body] of routes(theirs.key)) refused(await call(server, method, url, { token: theirToken, body }), 403, CANT, `the agent itself: ${method} ${url}`);
    for (const [method, url, body] of routes(mine.key)) refused(await call(server, method, url, { body }), 401, 'sign in first', `signed out: ${method} ${url}`);
    ok(await call(server, 'GET', '/api/agent/me', { token: theirToken }), 'and it still works, untouched');
    assert.equal(ok(await as('tom', 'GET', `/api/users/${theirs.key}`), 'read').user.displayName, 'Helper');
    // A person's account is refused as before, their own too: these routes are the owners'.
    for (const key of [K.tom, K.mia, K.olga]) for (const [method, url, body] of [['GET', `/api/users/${key}`], ['PATCH', `/api/users/${key}`, { displayName: 'Z' }], ['DELETE', `/api/users/${key}`], ['POST', `/api/users/${key}/token`, {}]]) refused(await as('mia', method, url, body), 403, 'owners only', `${method} ${url}`);
  });

  await test('a member\'s own agent is no way to more: no limits, role, sign-in or review', async () => {
    const url = `/api/users/${mine.key}`;
    refused(await as('mia', 'PATCH', url, { limits: { reads: { perDay: 9000 } } }), 403, "Only owners and the admin set an agent's limits.", 'limits');
    for (const body of [{ role: 'owner' }, { role: 'member' }, { login: 'admin2' }, { password: 'abcdefgh1' }, { player: {} }, { displayName: 'Ok', role: 'owner' }]) refused(await as('mia', 'PATCH', url, body), 403, 'You can only rename your agent and turn it off or on.', JSON.stringify(body));
    refused(await as('mia', 'PATCH', url, { kind: 'setup' }), 403, null, 'its kind');
    for (const [m, u, b] of [['GET', '/asks'], ['GET', '/changes'], ['POST', '/asks/abc', { decision: 'approve' }], ['POST', '/changes/abc/undo', {}]]) refused(await as('mia', m, `${url}${u}`, b), m === 'GET' ? 200 : 404, null, `${m} ${u}: her own agent's, with nothing in it`);
    refused(await as('mia', 'POST', `${url}/link`), 403, 'owners only', 'a personal link');
    refused(await as('mia', 'PATCH', `${url}/spaces/${camp}`, { level: 'moderator' }), 403, 'owners only', 'a moderator tick');
    assert.equal(ok(await as('mia', 'GET', url), 'read').user.displayName, 'Claude', 'nothing changed');
  });

  await test('an owner and the admin run anyone\'s agent, and never hold its token or give it a space', async () => {
    for (const who of ['olga', 'admin']) {
      const url = `/api/users/${mine.key}`;
      assert.deepEqual(ok(await as(who, 'GET', url), who).user.onBehalfOf, { key: K.mia, name: 'Mia' });
      ok(await as(who, 'GET', `${url}/agent-log`), 'its log');
      for (const u of ['/asks', '/changes']) ok(await as(who, 'GET', url + u), u);
      refused(await as(who, 'POST', `${url}/token`, {}), 403, NOT_YOUR_TOKEN, `${who} making its token`);
      refused(await as(who, 'PATCH', `${url}/spaces/${camp}`, { member: true }), 403, 'Only the person this agent belongs to can add it to a space.', who);
      const s = await ask();
      const v = await look(who, s.id);
      assert.ok(!v.agents.some((a) => a.key === mine.key || a.key === theirs.key), 'not offered');
      refused((await allow(who, { agent: mine.key }, s)).r, 404, NOT_THERE, `${who} connecting it`);
      ok(await call(server, 'GET', '/api/agent/me', { token }), 'Mia\'s token still works');
      ok(await as(who, 'PATCH', url, { limits: { reads: { perDay: 500 } } }), 'limits');
      ok(await as(who, 'PATCH', url, { off: true }), 'off');
      ok(await as(who, 'PATCH', url, { off: false, limits: null }), 'on');
    }
    ok(await as('olga', 'DELETE', `/api/users/${theirs.key}/token`), 'revokes');
    ok(await as('olga', 'POST', `/api/users/${setup.key}/token`, {}), 'a set-up agent\'s token is an owner\'s', 201);
  });

  await test('a member\'s token or connection lasts 90 days at most; an owner\'s a year or for good', async () => {
    for (const expires of ['1y', 'never', '5y', '', null, 90, ['90d'], '__proto__']) {
      refused(await as('mia', 'POST', `/api/users/${mine.key}/token`, { expires }), 400, SHORTER, `token ${JSON.stringify(expires)}`);
      refused((await allow('mia', { agent: 'new', expires })).r, 400, SHORTER, `connection ${JSON.stringify(expires)}`);
    }
    ok(await call(server, 'GET', '/api/agent/me', { token }), 'a refused one ends nothing');
    for (const expires of ['30d', '60d', '90d']) ok(await as('mia', 'POST', `/api/users/${mine.key}/token`, { expires }), expires, 201);
    const own = ok(await add('olga', 'Long'), 'an owner\'s', 201).user;
    for (const expires of ['1y', 'never']) ok(await as('olga', 'POST', `/api/users/${own.key}/token`, { expires }), expires, 201);
    ok(await as('olga', 'DELETE', `/api/users/${own.key}`), 'gone');
  });

  await test('an agent goes only into a space its person is in; its person, a moderator there or an owner takes it off', async () => {
    const at = (id, body = { member: true }) => as('mia', 'PATCH', `/api/users/${mine.key}/spaces/${id}`, body);
    refused(await at(cove), 403, NOT_IN, 'a space she is not in');
    refused(await at('zzzz9999'), 403, NOT_IN, 'no such space: the same');
    for (const body of [{ member: false }, { member: 1 }, { member: true, level: 'moderator' }]) refused(await at(camp, body), 400, 'This only adds an agent. Send nothing else with it.', JSON.stringify(body));
    ok(await at(camp), 'Camp');
    ok(await at(camp), 'twice');
    assert.equal((await members(camp)).filter((k) => k === mine.key).length, 1, 'once');
    refused(await as('tom', 'DELETE', `/api/spaces/${camp}/members/${mine.key}`), 404, NOT_THERE, 'another member');
    assert.deepEqual(ok(await as('max', 'DELETE', `/api/spaces/${camp}/members/${mine.key}`), 'the moderator'), { ok: true }, 'told nothing of it');
    refused(await as('max', 'DELETE', `/api/spaces/${camp}/members/${K.tom}`), 403, 'owners only', 'a moderator takes no person off');
    refused(await as('max', 'DELETE', `/api/spaces/${cove}/members/${mine.key}`), 404, NOT_THERE, 'nor an agent off a space he does not moderate');
    ok(await at(camp), 'again');
    ok(await as('mia', 'DELETE', `/api/spaces/${camp}/members/${mine.key}`), 'its person');
    refused(await as('mia', 'DELETE', `/api/spaces/${camp}/members/${mine.key}`), 404, 'no such space', 'not in it now');
    assert.ok(!(await members(camp)).includes(mine.key));
    refused(await as('olga', 'PATCH', `/api/users/${setup.key}/spaces/${camp}`, { member: true }), 400, null, 'a set-up agent takes no space');
  });
  await test('a members list puts no agent in a space, and an older one brings none back; those there stay, a set-up agent is as anyone', async () => {
    const save = async (list, who = 'olga') => ok(await as(who, 'PATCH', `/api/spaces/${dock}`, { members: list }), `${who} saves`).space.members;
    const has = (list, a) => list.includes(a.key);
    const olgas = ok(await as('olga', 'POST', '/api/users', { agent: true, displayName: 'Olgas' }), 'Olga\'s agent', 201).user;
    // A new space: the maker's own agent, never someone else's, whoever the maker is.
    const made = ok(await as('olga', 'POST', '/api/spaces', { name: 'Dock', members: [K.mia, mine.key, olgas.key, setup.key] }), 'a new space').space;
    const dock = made.id;
    assert.deepEqual([has(made.members, mine), has(made.members, olgas), has(made.members, setup), made.members.includes(K.mia)], [false, true, true, true], 'as made');
    const byAdmin = ok(await as('admin', 'POST', '/api/spaces', { name: 'Pier', members: [K.mia, K.olga, mine.key, olgas.key] }), 'by the admin').space;
    assert.deepEqual([has(byAdmin.members, mine), has(byAdmin.members, olgas)], [false, false], 'nor by the admin');
    ok(await as('admin', 'DELETE', `/api/spaces/${byAdmin.id}`), 'gone');
    // A space that is there: an owner's list and the admin's.
    for (const who of ['olga', 'admin']) assert.ok(!has(await save([...made.members, mine.key], who), mine), `${who} does not put Mia's in`);
    refused(await as('olga', 'PATCH', `/api/users/${mine.key}/spaces/${dock}`, { member: true }), 403, null, 'as the agent\'s own route says');
    ok(await as('mia', 'PATCH', `/api/users/${mine.key}/spaces/${dock}`, { member: true }), 'Mia does');
    // The list as it was read, saved again: everyone stays.
    const old = await members(dock);
    assert.ok(has(old, mine) && has(old, olgas) && has(old, setup));
    assert.deepEqual(await save(old), old, 'saved unchanged');
    assert.deepEqual(await save([...old, K.max]), [...old, K.max], 'with a person more');
    // Taken off since, by its person or an owner: the older list brings it back for nobody, its own person included.
    ok(await as('mia', 'DELETE', `/api/spaces/${dock}/members/${mine.key}`), 'Mia takes hers off');
    assert.ok(!has(await save(old), mine), 'not back');
    ok(await as('admin', 'DELETE', `/api/spaces/${dock}/members/${olgas.key}`), 'the admin takes Olga\'s off');
    assert.deepEqual([has(await save(old), olgas), has(await members(dock), olgas)], [false, false], 'nor by Olga herself');
    ok(await as('olga', 'PATCH', `/api/users/${olgas.key}/spaces/${dock}`, { member: true }), 'which she does on the agent\'s page');
    // Taken off by the list, with its person or alone, and back by its person only.
    assert.ok(!has(await save(old.filter((k) => k !== olgas.key)), olgas), 'left out of the list');
    assert.ok(!has(await save(old), olgas), 'and stays out');
    // A set-up agent belongs to nobody: off and on by the list, as before.
    assert.ok(!has(await save(old.filter((k) => k !== setup.key)), setup), 'a set-up agent off');
    assert.ok(has(await save(old), setup), 'and on');
    ok(await as('olga', 'DELETE', `/api/users/${olgas.key}`), 'Olga\'s deleted');
    ok(await as('admin', 'DELETE', `/api/spaces/${dock}`), 'Dock deleted');
  });

  await test('GET /api/me says whether agents are on here and how many a person may have', async () => {
    const said = async (who) => { const me = ok(await as(who, 'GET', '/api/me'), 'me'); return [me.agentsOn, me.agentsPerPerson]; };
    for (const who of ['mia', 'max', 'olga', 'admin']) assert.deepEqual(await said(who), [true, 3], who);
    ok(await as('admin', 'PATCH', '/api/settings', { agents: false }), 'agents off');
    for (const who of ['mia', 'olga']) assert.deepEqual(await said(who), [false, 3], `${who}, the switch off`);
    ok(await as('admin', 'PATCH', '/api/settings', { agents: true }), 'and on');
    refused(await call(server, 'GET', '/api/me', { token: await tokenOf('mia', mine.key) }), 403, CANT, 'never an agent');
  });

  await test('Set up\'s read lists the agents placed in that space, to a moderator there too, and tells nothing else of them', async () => {
    const list = async (who, id) => ok(await as(who, 'GET', `/api/spaces/${id}`), `${who} reads ${id}`).agents;
    for (const who of ['max', 'olga', 'admin']) assert.deepEqual(await list(who, camp), [], who);
    // Mia's agent in Camp; Tom's in Camp and in Cove, which Max has nothing to do with; a second of Tom's in Cove alone.
    ok(await as('mia', 'PATCH', `/api/users/${mine.key}/spaces/${camp}`, { member: true }), 'in Camp');
    for (const id of [camp, cove]) ok(await as('tom', 'PATCH', `/api/users/${theirs.key}/spaces/${id}`, { member: true }), 'Tom\'s');
    const away = ok(await add('tom', 'Elsewhere'), 'another of Tom\'s', 201).user;
    ok(await as('tom', 'PATCH', `/api/users/${away.key}/spaces/${cove}`, { member: true }), 'in Cove');
    const row = (key, displayName, person, name, off = false) => ({ key, displayName, off, onBehalfOf: { key: person, name } });
    const both = [row(mine.key, 'Claude', K.mia, 'Mia'), row(theirs.key, 'Helper', K.tom, 'Tom')];
    for (const who of ['max', 'olga', 'admin']) assert.deepEqual(await list(who, camp), both, `${who}: exactly these fields`);
    assert.deepEqual((await list('olga', cove)).map((a) => a.key), [theirs.key, away.key]);
    // A moderator's whole answer: no word of Cove, of the agent that works only there, or of a token.
    const { text } = await as('max', 'GET', `/api/spaces/${camp}`);
    assert.ok(![cove, 'Cove', away.key, 'Elsewhere', 'wayIn', 'lastUsedAt', 'limits', 'agt_'].some((s) => text.includes(s)), text);
    refused(await as('max', 'GET', `/api/spaces/${cove}`), 404, 'no such space', 'a space he is not in');
    for (const who of ['mia', 'tom']) refused(await as(who, 'GET', `/api/spaces/${camp}`), 403, 'owners only', `${who}, a member with an agent there`);
    refused(await call(server, 'GET', `/api/spaces/${camp}`, { token: await tokenOf('mia', mine.key) }), 403, CANT, 'an agent');
    // Off here, or turned off: still placed, so still listed, and not by whom.
    ok(await as('max', 'PATCH', `/api/spaces/${camp}`, { agentsOff: true }), 'agents off in Camp');
    ok(await as('olga', 'PATCH', `/api/users/${mine.key}`, { off: true }), 'an owner turns Mia\'s off');
    assert.deepEqual(await list('max', camp), [row(mine.key, 'Claude', K.mia, 'Mia', true), both[1]]);
    ok(await as('olga', 'PATCH', `/api/users/${mine.key}`, { off: false }), 'on');
    ok(await as('max', 'PATCH', `/api/spaces/${camp}`, { agentsOff: false }), 'on in Camp');
    // A set-up agent is one of them, by its kind and who made it (Thomas, 2026-12-31), and so to the moderator.
    ok(await as('admin', 'PATCH', `/api/spaces/${camp}`, { members: [...(await members(camp)), setup.key] }), 'a set-up agent among the members');
    const setupRow = { key: setup.key, displayName: setup.displayName, off: false, kind: 'setup', madeBy: setup.madeBy };
    assert.ok(setup.madeBy.key && setup.madeBy.name, 'which names its maker');
    for (const who of ['max', 'olga']) assert.deepEqual(await list(who, camp), [...both, setupRow], `${who}: with the set-up agent`);
    for (const [key, id] of [[mine.key, camp], [theirs.key, camp], [setup.key, camp], [theirs.key, cove]]) ok(await as('olga', 'DELETE', `/api/spaces/${id}/members/${key}`), 'taken off');
    assert.deepEqual(await list('max', camp), []);
    ok(await as('tom', 'DELETE', `/api/users/${away.key}`), 'Tom\'s second goes');
  });

  await test('the approval page: a person\'s own agents and spaces, and nobody else\'s', async () => {
    const s = await ask();
    const v = await look('mia', s.id);
    assert.deepEqual([v.mayApprove, v.kinds, v.lifetimes], [true, ['agent'], ['30d', '60d', '90d']]);
    assert.deepEqual(v.agents.map((a) => [a.key, a.name, a.label]), [[mine.key, 'Claude', "Claude (Mia's agent)"]]);
    assert.deepEqual(v.spaces, [{ id: camp, name: 'Camp', agentsOff: false }]);
    for (const [choice, status, error] of [
      [{ agent: theirs.key }, 404, NOT_THERE], [{ agent: setup.key }, 404, NOT_THERE], [{ agent: 'zzzz9999' }, 404, NOT_THERE], [{ agent: K.tom }, 404, NOT_THERE], [{ agent: K.mia }, 404, NOT_THERE],
      [{ agent: 'new', spaces: [cove] }, 403, NOT_IN], [{ agent: 'new', spaces: [camp, 'zzzz9999'] }, 403, NOT_IN], [{ agent: 'new', kind: 'setup' }, 403, 'owners only'],
      [{ agent: 'new', onBehalfOf: K.tom }, 400, null],
    ]) refused((await allow('mia', choice, s)).r, status, error, JSON.stringify(choice));
    // Tom holds Mia's form value: it is hers alone.
    const { form } = await look('mia', s.id);
    refused(await as('tom', 'POST', `/api/oauth/requests/${s.id}/allow`, { form, agent: 'new' }), 403, null, 'another person\'s form value');
    assert.equal(ok(await as('admin', 'GET', '/api/users'), 'users').users.filter((u) => u.onBehalfOf?.key === K.mia).length, 1, 'none was made by a refusal');
    const t = await connected('mia', { agent: 'new', spaces: [camp], expires: '90d' });
    const me = JSON.parse((await tool(t.access_token)).json.result.content[0].text);
    assert.equal(me.agent.name, "Claude 2 (Mia's agent)", 'the app\'s own name, numbered');
    assert.deepEqual(me.spaces, [{ id: camp, name: 'Camp' }]);
    const user = ok(await as('mia', 'GET', '/api/me'), 'me').user;
    assert.deepEqual(user.agents.map((a) => [a.name, a.off, a.connected]), [['Claude', false, false], ['Claude 2', false, true]]);
    const held = ok(await as('mia', 'GET', `/api/users/${me.agent.key}/token`), 'its connection').connection;
    assert.deepEqual(held.allowedBy, { key: K.mia, name: 'Mia' });
    ok(await as('mia', 'DELETE', `/api/users/${me.agent.key}`), 'deleted by its person');
    refused(await tool(t.access_token), 401, INVALID, 'its access token ends');
    refused(await call(server, 'POST', '/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: client.client_id } }), 400, null, 'and its refresh token');
  });

  await test('the name: the next free number, the person\'s name now, and no name that reads as an agent\'s', async () => {
    const two = ok(await add('mia', '  cLAUDE '), 'the same name, spelled another way', 201).user;
    assert.equal(two.displayName, 'cLAUDE 2');
    const three = ok(await add('mia', 'Claude 2'), 'a number that is taken', 201).user;
    assert.equal(three.displayName, 'Claude 3');
    const rename = async (key, displayName) => ok(await as('mia', 'PATCH', `/api/users/${key}`, { displayName }), displayName).user.displayName;
    assert.equal(await rename(three.key, 'Claude 3'), 'Claude 3', 'its own name is not taken');
    assert.equal(await rename(three.key, 'Claude'), 'Claude 3');
    const long = 'L'.repeat(40);
    assert.equal(await rename(three.key, long), long);
    assert.equal(await rename(two.key, long), `${'L'.repeat(38)} 2`, 'the number fits in 40');
    ok(await add('tom', 'Claude'), 'two people\'s agents may share a name', 201);
    assert.equal(ok(await as('tom', 'GET', '/api/me'), 'me').user.agents.at(-1).name, 'Claude');
    for (const name of ["Claude (Mia's agent)", 'X (Tom’s agent)', "X (Tom's аgent)"]) {
      refused(await add('mia', name), 400, PERSON_MARK, `an agent named ${name}`);
      refused(await as('mia', 'PATCH', `/api/users/${mine.key}`, { displayName: name }), 400, PERSON_MARK, `renamed ${name}`);
      refused(await as('admin', 'POST', '/api/users', { login: 'liar', displayName: name, password: 'liar-password-1' }), 400, PERSON_MARK, `a person named ${name}`);
      refused(await as('admin', 'PATCH', `/api/users/${K.tom}`, { displayName: name }), 400, PERSON_MARK, `a person renamed ${name}`);
      refused(await as('admin', 'PATCH', `/api/users/${K.tom}`, { displayName: [name] }), 400, 'A name is text.', `sent as a list: ${name}`);
    }
    refused(await as('admin', 'POST', '/api/users', { login: "x(mia'sagent)", password: 'liar-password-1' }), 400, PERSON_MARK, 'by a login that would be shown');
    refused(await as('admin', 'POST', '/api/users', { login: "x(mia'sagent)", displayName: 'Liar', password: 'liar-password-1' }), 400, PERSON_MARK, 'by a login beside a name');
    refused(await as('admin', 'PATCH', `/api/users/${K.tom}`, { login: "claude(mia'sagent)" }), 400, PERSON_MARK, 'by a changed login');
    ok(await as('admin', 'PATCH', `/api/users/${K.mia}`, { displayName: 'James' }), 'the person renamed');
    const fresh = await tokenOf('mia', mine.key);
    assert.equal(ok(await call(server, 'GET', '/api/agent/me', { token: fresh }), 'me').agent.name, "Claude (James's agent)");
    ok(await as('admin', 'PATCH', `/api/users/${K.mia}`, { displayName: 'Mia' }), 'and back');
  });

  await test('the cap: the fourth agent is 409 by either way in; an owner has the same; set-up agents don\'t count', async () => {
    assert.equal(ok(await as('mia', 'GET', '/api/me'), 'me').user.agents.length, 3);
    refused(await add('mia', 'Four'), 409, TOO_MANY, 'added');
    refused((await allow('mia', { agent: 'new', name: 'Four' })).r, 409, TOO_MANY, 'connected');
    const mineNow = ok(await as('olga', 'GET', '/api/me'), 'me').user.agents;
    for (let i = mineNow.length; i < 3; i += 1) ok(await add('olga', `O${i}`), 'an owner\'s', 201);
    const both = await Promise.all([add('olga', 'P'), add('olga', 'Q')]);
    for (const r of both) refused(r, 409, TOO_MANY, 'an owner\'s fourth');
    ok(await add('olga', 'Second builder', { kind: 'setup' }), 'a set-up agent past it', 201);
  });

  await test('who is told whose agent it is: owners and the person, never another member or the access key', async () => {
    const list = ok(await as('olga', 'GET', '/api/users'), 'users').users;
    assert.equal(list.find((u) => u.key === K.mia).agents.length, 3);
    assert.deepEqual(list.find((u) => u.key === mine.key).onBehalfOf, { key: K.mia, name: 'Mia' });
    assert.equal(list.find((u) => u.key === setup.key).onBehalfOf, undefined);
    assert.equal(list.find((u) => u.key === mine.key).agents, undefined, 'an agent has none');
    const { streamKey } = ok(await as('admin', 'GET', '/api/me'), 'me');
    const status = await call(server, 'GET', `/api/status?s=${encodeURIComponent(streamKey)}`);
    ok(status, 'the access key');
    assert.ok(!/"onBehalfOf"|"agents":\[/.test(status.text), 'nothing of it to the access key');
    for (const url of ['/api/presence', `/api/spaces`, '/api/me']) {
      const r = await as('tom', 'GET', url);
      assert.ok(!r.text.includes(K.mia) || !r.text.includes('"onBehalfOf"'), `${url}: nothing of Mia's to Tom`);
    }
  });

  await test('no account becomes a guest, so a role change leaves the agents with their person', async () => {
    refused(await as('admin', 'PATCH', `/api/users/${K.mia}`, { role: 'guest' }), 400, null, 'made a guest');
    ok(await as('admin', 'PATCH', `/api/users/${K.mia}`, { role: 'owner' }), 'an owner now');
    ok(await as('admin', 'PATCH', `/api/users/${K.mia}`, { role: 'member' }), 'a member again');
    assert.equal(ok(await as('admin', 'GET', `/api/users/${K.mia}`), 'her').user.agents.length, 3);
  });

  await test('deleting a person deletes their agents, tokens and connections, and nobody else\'s', async () => {
    const [a, b] = ok(await as('mia', 'GET', '/api/me'), 'me').user.agents;
    const pasted = await tokenOf('mia', a.key);
    const t = await connected('mia', { agent: b.key, spaces: [camp] });
    const pending = await allow('mia', { agent: b.key }); // a code not traded yet
    const code = new URL(ok(pending.r, 'allowed').redirect).searchParams.get('code');
    const tomsToken = await tokenOf('tom', theirs.key);
    ok(await as('admin', 'DELETE', `/api/users/${K.mia}`), 'deleted');
    refused(await call(server, 'GET', '/api/agent/me', { token: pasted }), 401, INVALID, 'the pasted token');
    refused(await tool(t.access_token), 401, INVALID, 'the access token');
    refused(await call(server, 'POST', '/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: client.client_id } }), 400, null, 'the refresh token');
    refused(await call(server, 'POST', '/oauth/token', { form: { grant_type: 'authorization_code', code, code_verifier: pending.s.pk.verifier, client_id: client.client_id } }), 400, null, 'the waiting code');
    for (const x of [a, b]) refused(await as('admin', 'GET', `/api/users/${x.key}`), 404, NOT_THERE, x.name);
    const kept = fs.readFileSync(path.join(single, 'tokens.json'), 'utf8');
    for (const x of [a, b]) assert.ok(!kept.includes(`"${x.key}"`), 'nothing in tokens.json');
    assert.ok(!(await members(camp)).includes(b.key), 'off its space');
    ok(await call(server, 'GET', '/api/agent/me', { token: tomsToken }), 'Tom\'s goes on');
  });

  await test('a stored agent of nobody, of an agent or of itself is left out at start, its token with it; a stray tie on a person is dropped', async () => {
    const tomsToken = await tokenOf('tom', theirs.key);
    await server.stop();
    const file = path.join(single, 'app.json');
    const app = JSON.parse(fs.readFileSync(file, 'utf8'));
    const like = app.users.find((u) => u.key === theirs.key);
    const plant = (key, onBehalfOf) => app.users.push({ ...like, key, login: `agent-${key}`, onBehalfOf });
    plant('orphan01', 'gone1234'); plant('orphan02', theirs.key); plant('orphan03', 'orphan03'); plant('orphan04', undefined); plant('orphan05', { key: K.tom }); plant('orphan06', setup.key);
    app.users.find((u) => u.key === K.tom).onBehalfOf = K.olga;
    app.users.find((u) => u.key === setup.key).onBehalfOf = K.olga;
    app.spaces[0].members.push('orphan01');
    fs.writeFileSync(file, JSON.stringify(app));
    const tokens = JSON.parse(fs.readFileSync(path.join(single, 'tokens.json'), 'utf8'));
    const secret = `agt_${crypto.randomBytes(32).toString('base64url')}`;
    tokens.tokens.push({ ...tokens.tokens.find((t) => t.user === theirs.key), id: 'planted0001', user: 'orphan01', hash: crypto.createHash('sha256').update(secret).digest('hex') });
    fs.writeFileSync(path.join(single, 'tokens.json'), JSON.stringify(tokens));
    server = await start();
    const line = 'agents: 6 agents that belong to no person here were dropped; people connect their own again.';
    assert.equal(server.out.split(line).length, 2, `said once at the start: ${server.out.slice(0, 600)}`);
    assert.ok(!/orphan0/.test(server.out), 'a count, never a key');
    assert.ok(!/orphan0/.test(fs.readFileSync(file, 'utf8')), 'gone from the file at once, a space\'s list too');
    assert.ok(!fs.readFileSync(path.join(single, 'tokens.json'), 'utf8').includes('orphan01'), 'and its token from tokens.json');
    C.admin = await signIn(server, 'admin', 'admin-password-1');
    const { users } = ok(await as('admin', 'GET', '/api/users'), 'users');
    assert.deepEqual(users.filter((u) => u.key.startsWith('orphan')).map((u) => u.key), []);
    assert.equal(users.find((u) => u.key === K.tom).agent, undefined, 'Tom is still a person');
    assert.equal(users.find((u) => u.key === setup.key).onBehalfOf, undefined);
    assert.ok(!users.find((u) => u.key === K.olga).agents.some((a) => a.key === setup.key || a.key === K.tom), 'and nobody\'s agent');
    refused(await call(server, 'GET', '/api/agent/me', { token: secret }), 401, INVALID, 'the orphan\'s token');
    ok(await call(server, 'GET', '/api/agent/me', { token: tomsToken }), 'Tom\'s own survives the restart');
  });
  await server.stop();

  const reach = path.join(base, 'reach');
  const REACH = { ADMIN_PASSWORD: 'admin-password-1', AGENT_SETUP: 'true', AGENT_WRITES_PER_MINUTE: '500', AGENT_READS_PER_MINUTE: '1000' };
  await test('step 2: reach and rights', async () => {
    let srv = await startServer(reach, REACH);
    const J = { admin: await signIn(srv, 'admin', 'admin-password-1') };
    const P = {}; // people's keys
    const A = {}; // each person's agent: { key, token }
    const by = (who, method, url, body) => call(srv, method, url, { cookie: J[who], body });
    const ag = (who, method, url, body) => call(srv, method, url, { token: A[who].token, body });
    ok(await by('admin', 'PATCH', '/api/settings', { agents: true, setupAgents: true }), 'agents on');
    for (const id of ['todo', 'polls', 'vault']) {
      ok(await by('admin', 'POST', `/api/modules/bundled/${id}/install`, {}), `${id} installs`, 201);
      ok(await by('admin', 'PATCH', `/api/modules/${id}`, { enabled: true, allSpaces: true }), `${id} on`);
    }
    for (const [login, name, role] of [['olga', 'Olga', 'owner'], ['mia', 'Mia', 'member'], ['max', 'Max', 'member'], ['tom', 'Tom', 'member'], ['ned', 'Ned', 'member']]) {
      P[login] = ok(await by('admin', 'POST', '/api/users', { login, displayName: name, password: `${login}-password-1`, role }), login, 201).user.key;
      J[login] = await signIn(srv, login, `${login}-password-1`);
    }
    const everyone = [P.olga, P.mia, P.max, P.tom, P.ned];
    const make = async (name) => ok(await by('admin', 'POST', '/api/spaces', { name, members: everyone }), name).space.id;
    const camp = await make('Camp');
    const cove = await make('Cove');
    ok(await by('admin', 'PATCH', `/api/users/${P.max}/spaces/${camp}`, { level: 'moderator' }), 'Max moderates Camp');
    const column = async (role, body) => ok(await by('admin', 'PATCH', `/api/roles/${role}`, body), `${role}'s column`);
    const ALL = { chatRead: true, chat: true, agentMembers: true, agentDelete: true, comment: true, agentFiles: true, manageTags: true, 'module.todo.view': true, 'module.todo.edit': true, 'module.todo.agentDeleteDirect': true, 'module.polls.view': true, 'module.polls.vote': true, 'module.polls.create': true, 'module.vault.view': true, 'module.vault.add': true };
    await column('agent', ALL);
    for (const who of ['mia', 'max', 'olga', 'tom']) {
      const key = ok(await by(who, 'POST', '/api/users', { agent: true }), `${who}'s agent`, 201).user.key;
      A[who] = { key, token: ok(await by(who, 'POST', `/api/users/${key}/token`, {}), 'its token', 201).token };
      for (const id of [camp, cove]) ok(await by(who, 'PATCH', `/api/users/${key}/spaces/${id}`, { member: true }), 'its spaces');
    }
    const post = (who, id = camp, text = 'hello') => ag(who, 'POST', `/api/spaces/${id}/chat`, { text });
    const act = (who, action, input, id = camp) => ag(who, 'POST', `/api/spaces/${id}/action`, { action, input });
    const me = async (who) => ok(await ag(who, 'GET', '/api/agent/me'), `${who}'s agent`);
    const taskOf = async (who, title, id = camp) => { const r = ok(await act(who, 'todo:createTask', { title }, id), `${who}'s agent adds ${title}`); assert.equal(r.ok, true, JSON.stringify(r)); return r.ref; };
    const put = (who, id, key, value, space = camp) => by(who, 'PUT', `/api/modules/${id}/data/${encodeURIComponent(key)}?scope=space&space=${space}`, { value });
    const there = async (id, key, space = camp) => ok(await by('admin', 'GET', `/api/modules/${id}/data?scope=space&space=${space}`), 'data').items.find((i) => i.key === key);

    await test('an agent never has more than its person in that space, nor more than the Agent column', async () => {
      for (const who of ['mia', 'max', 'olga']) ok(await post(who), `${who}'s agent posts while members may`);
      await column('member', { chat: false, manageTags: false, 'module.todo.edit': false, 'module.vault.add': false });
      await column('moderator', { chat: true, manageTags: true, 'module.todo.edit': true, 'module.vault.add': true });
      refused(await post('mia'), 403, CANT, 'a member who may not post: nor may their agent');
      ok(await post('max'), 'a moderator\'s, where they moderate');
      refused(await post('max', cove), 403, CANT, 'and not where they are a member');
      ok(await post('olga', cove), 'an owner\'s');
      const tag = (who, name, id = camp) => ag(who, 'POST', `/api/spaces/${id}/tags`, { name, from: 'todo' });
      refused(await tag('mia', 'red'), 403, CANT, 'a tag');
      refused(await tag('max', 'red', cove), 403, CANT, 'a moderator\'s, elsewhere');
      refused(await act('mia', 'todo:createTask', { title: 'No' }), 403, null, 'a module\'s write');
      refused(await act('max', 'todo:createTask', { title: 'No' }, cove), 403, null, 'a moderator\'s, elsewhere');
      const t = await taskOf('max', 'Pitch the tent');
      const input = { task: t };
      refused(await ag('mia', 'POST', `/api/spaces/${camp}/delete-asks`, { object: t }), 403, null, 'an ask to delete where its person may not write');
      refused(await ag('mia', 'POST', `/api/modules/vault/library?space=${camp}`, {}), 403, CANT, 'a file');
      assert.notEqual((await ag('max', 'POST', `/api/modules/vault/library?space=${camp}`, {})).json?.error, CANT, 'a moderator\'s passes that check');
      const mine = (await me('mia')).permissions;
      assert.ok(!['chat', 'manageTags', 'agentFiles', 'module.todo.agentDeleteDirect'].some((k) => mine.includes(k)), `me says so: ${mine}`);
      const maxs = (await me('max')).permissions;
      assert.ok(['chat', 'manageTags', 'agentFiles', 'module.todo.agentDeleteDirect'].every((k) => maxs.includes(k)), `a moderator's has each in one of its spaces: ${maxs}`);
      // The moderator's tick taken away counts at the next call.
      ok(await by('admin', 'PATCH', `/api/users/${P.max}/spaces/${camp}`, { level: 'member' }), 'no longer a moderator');
      refused(await post('max'), 403, CANT, 'at once');
      refused(await act('max', 'todo:deleteTask', input), 403, null, 'nor a delete of what it made');
      ok(await by('admin', 'PATCH', `/api/users/${P.max}/spaces/${camp}`, { level: 'moderator' }), 'a moderator again');
      ok(await act('max', 'todo:deleteTask', input), 'deletes what it made');
      // Reading, too.
      await column('member', { chatRead: false });
      refused(await ag('mia', 'GET', `/api/spaces/${camp}/chat`), 403, null, 'reading Chat');
      await column('member', { chatRead: true, chat: true, 'module.todo.view': false, 'module.todo.edit': true });
      refused(await ag('mia', 'GET', `/api/modules/todo/data?scope=space&space=${camp}`), 403, null, 'reading a module');
      await column('member', { 'module.todo.view': true, 'module.vault.add': true });
      ok(await post('mia'), 'and back');
      // The column narrows an owner's agent.
      await column('agent', { chat: false });
      refused(await post('olga'), 403, CANT, 'an owner\'s agent has the column and no more');
      await column('agent', { chat: true });
      for (const [m, u] of [['GET', `/api/spaces/${camp}`], ['PATCH', '/api/settings'], ['GET', '/api/users'], ['DELETE', `/api/spaces/${camp}`], ['PATCH', `/api/spaces/${camp}`]]) refused(await ag('olga', m, u, m === 'GET' ? undefined : {}), 403, CANT, `an owner's agent: ${m} ${u}`);
      // A person's role changing is followed at once.
      ok(await by('admin', 'PATCH', `/api/users/${P.olga}`, { role: 'member' }), 'Olga is a member');
      refused(await ag('olga', 'POST', `/api/spaces/${camp}/tags`, { name: 'blue', from: 'todo' }), 403, CANT, 'her agent is a member\'s');
      ok(await by('admin', 'PATCH', `/api/users/${P.olga}`, { role: 'owner' }), 'an owner again');
    });

    await test('a space with agents off refuses every ordinary agent, says so, and gives them back', async () => {
      const set = (who, agentsOff, id = camp) => by(who, 'PATCH', `/api/spaces/${id}`, { agentsOff });
      refused(await set('mia', true), 403, 'owners only', 'a member');
      refused(await set('max', true, cove), 403, 'owners only', 'a moderator of another space');
      refused(await call(srv, 'PATCH', `/api/spaces/${camp}`, { token: A.max.token, body: { agentsOff: false } }), 403, CANT, 'an agent');
      for (const bad of ['true', 1, null]) refused(await set('admin', bad), 400, 'agentsOff must be true or false', JSON.stringify(bad));
      const builder = ok(await by('olga', 'POST', '/api/users', { agent: true, kind: 'setup' }), 'a set-up agent', 201).user.key;
      const t = await taskOf('tom', 'Wait for it');
      ok(await put('mia', 'todo', 'task:w1', { id: 'w1', title: 'Wash up', byKey: P.mia, by: 'Mia' }), 'a task');
      const ask = ok(await ag('mia', 'POST', `/api/spaces/${camp}/delete-asks`, { object: { module: 'todo', kind: 'task', id: 'w1', scope: 'space', space: camp } }), 'an ask', 202).ask;
      assert.equal(ok(await set('max', true), 'its moderator').space.agentsOff, true);
      assert.equal(ok(await by('max', 'GET', `/api/spaces/${camp}`), 'Set up').space.agentsOff, true);
      const OFF = 'Agents are off in this space.';
      for (const who of ['mia', 'max', 'olga', 'tom']) {
        for (const [m, u, b] of [['GET', `/api/spaces/${camp}/chat`], ['POST', `/api/spaces/${camp}/chat`, { text: 'x' }], ['GET', `/api/spaces/${camp}/members`], ['GET', `/api/spaces/${camp}/actions`], ['POST', `/api/spaces/${camp}/action`, { action: 'todo:createTask', input: { title: 'x' } }],
          ['GET', `/api/modules/todo/data?scope=space&space=${camp}`], ['POST', `/api/spaces/${camp}/delete-asks`, {}], ['POST', `/api/modules/vault/library?space=${camp}`, {}], ['GET', `/api/spaces/${camp}/tags`],
          ['GET', `/api/objects/links?ref=${encodeURIComponent(JSON.stringify(t))}`], ['POST', '/api/objects/resolve', { refs: [t] }]]) refused(await ag(who, m, u, b), 403, OFF, `${who}: ${m} ${u}`);
        assert.deepEqual((await me(who)).spaces.map((s) => s.name), ['Cove'], `${who}'s agent is told of the other alone`);
        ok(await post(who, cove), 'and works there');
      }
      refused(await act('mia', 'todo:linkTask', { task: t, to: t }, cove), 403, null, 'nor reached from another space');
      assert.ok(ok(await by('admin', 'GET', `/api/spaces/${camp}`), 'Camp').space.members.includes(A.mia.key), 'its place there stays');
      const s = await approvalOf(srv, J.mia);
      assert.deepEqual(s.view.spaces.map((x) => [x.name, x.agentsOff]), [['Camp', true], ['Cove', false]]);
      refused(await call(srv, 'POST', `/api/oauth/requests/${s.id}/allow`, { cookie: J.mia, body: { form: s.view.form, agent: 'new', spaces: [camp] } }), 403, 'Agents are off in Camp.', 'connecting into it');
      refused(await by('mia', 'PATCH', `/api/users/${A.mia.key}/spaces/${camp}`, { member: true }), 403, 'Agents are off in Camp.', 'adding to it');
      refused(await by('mia', 'POST', `/api/users/${A.mia.key}/asks/${ask.id}`, { decision: 'approve', version: 1 }), 409, `${OFF} Answer this when they are on again.`, 'a waiting ask waits');
      // Someone whose agent is not there learns nothing of it.
      ok(await by('admin', 'DELETE', `/api/spaces/${camp}/members/${P.ned}`), 'Ned is not in Camp');
      const neds = ok(await by('ned', 'POST', '/api/users', { agent: true }), 'Ned\'s agent', 201).user.key;
      A.ned = { key: neds, token: ok(await by('ned', 'POST', `/api/users/${neds}/token`, {}), 'its token', 201).token };
      refused(await ag('ned', 'GET', `/api/spaces/${camp}/chat`), 404, 'no such space', 'an agent that is not in it');
      ok(await by('admin', 'PATCH', `/api/spaces/${camp}`, { members: [...ok(await by('admin', 'GET', `/api/spaces/${camp}`), 'Camp').space.members, neds, builder] }), 'an owner adds it');
      refused(await ag('ned', 'GET', `/api/spaces/${camp}/chat`), 404, 'no such space', 'nor one whose person is not');
      ok(await set('olga', false), 'on again');
      assert.ok(!('agentsOff' in ok(await by('admin', 'GET', `/api/spaces/${camp}`), 'Camp').space), 'stored as nothing');
      ok(await post('mia'), 'and it works again, its place kept');
      ok(await by('mia', 'POST', `/api/users/${A.mia.key}/asks/${ask.id}`, { decision: 'decline' }), 'and the ask can be answered');
      refused(await ag('ned', 'GET', `/api/spaces/${camp}/chat`), 404, 'no such space', 'an owner adding it gives it nothing its person has not');
    });

    await test('a person who leaves a space takes their agent\'s reach, asks and titles with them', async () => {
      ok(await put('mia', 'todo', 'task:l1', { id: 'l1', title: 'Secret plan', byKey: P.mia, by: 'Mia' }), 'a task');
      const ref = await taskOf('mia', 'Pack the llama');
      const ask = ok(await ag('mia', 'POST', `/api/spaces/${camp}/delete-asks`, { object: { module: 'todo', kind: 'task', id: 'l1', scope: 'space', space: camp } }), 'an ask', 202).ask;
      const titles = async () => [...ok(await by('mia', 'GET', `/api/users/${A.mia.key}/changes`), 'changes').changes, ...ok(await by('mia', 'GET', `/api/users/${A.mia.key}/asks`), 'asks').asks].map((x) => x.title);
      assert.ok((await titles()).includes('Pack the llama') && (await titles()).includes('Secret plan'), 'she reads them while she is in it');
      ok(await by('admin', 'DELETE', `/api/spaces/${camp}/members/${P.mia}`), 'Mia is off Camp');
      for (const u of [`/api/spaces/${camp}/chat`, `/api/spaces/${camp}/members`, `/api/modules/todo/data?scope=space&space=${camp}`]) refused(await ag('mia', 'GET', u), 404, 'no such space', u);
      assert.deepEqual((await me('mia')).spaces.map((s) => s.name), ['Cove']);
      assert.ok((await titles()).every((t) => !t), 'nothing of what is there now');
      assert.equal(ok(await ag('mia', 'GET', `/api/agent/asks/${ask.id}`), 'the ask').ask.state, 'expired');
      const c = ok(await by('mia', 'GET', `/api/users/${A.mia.key}/changes`), 'changes').changes.find((x) => x.object.id === ref.id);
      refused(await by('mia', 'POST', `/api/users/${A.mia.key}/changes/${c.id}/undo`, {}), 403, null, 'she undoes nothing there');
      refused(await by('mia', 'GET', `/api/spaces/${camp}/agent-review`), 403, null, 'nor reads the space\'s list');
      // Open to every account: she may enter, and is still not in it.
      ok(await by('admin', 'PATCH', `/api/spaces/${camp}`, { entry: 'accounts' }), 'open to accounts');
      refused(await ag('mia', 'GET', `/api/spaces/${camp}/chat`), 404, 'no such space', 'a space she could walk into');
      ok(await by('admin', 'PATCH', `/api/spaces/${camp}`, { entry: 'invited', members: [...ok(await by('admin', 'GET', `/api/spaces/${camp}`), 'Camp').space.members, P.mia] }), 'Mia is back');
      refused(await post('mia'), 404, 'no such space', 'and her agent waits for her to add it again (choice 12)');
      ok(await by('mia', 'PATCH', `/api/users/${A.mia.key}/spaces/${camp}`, { member: true }), 'she adds it');
      ok(await post('mia'), 'and it works again');
      ok(await by('admin', 'DELETE', `/api/spaces/${camp}/members/${P.olga}`), 'an owner taken off');
      refused(await post('olga'), 404, 'no such space', 'an owner\'s agent goes with them too');
      ok(await by('admin', 'PATCH', `/api/spaces/${camp}`, { members: [...ok(await by('admin', 'GET', `/api/spaces/${camp}`), 'Camp').space.members, P.olga] }), 'back');
      refused(await post('olga'), 404, 'no such space', 'hers too waits to be added');
      ok(await by('olga', 'PATCH', `/api/users/${A.olga.key}/spaces/${camp}`, { member: true }), 'added');
      ok(await by('admin', 'PATCH', `/api/spaces/${camp}`, { closed: true }), 'closed for set up');
      for (const who of ['mia', 'max', 'olga']) refused(await post(who), 404, 'no such space', `${who}'s agent while it is closed`);
      ok(await by('admin', 'PATCH', `/api/spaces/${camp}`, { closed: false }), 'open');
    });

    await test('a person answers their own agent\'s asks and undoes its changes, only what they could do themselves', async () => {
      const ref = (module, kind, id) => ({ module, kind, id, scope: 'space', space: camp });
      const ask = async (who, object) => ok(await ag(who, 'POST', `/api/spaces/${camp}/delete-asks`, { object }), `${who}'s agent asks`, 202).ask.id;
      for (const id of ['a1', 'a2', 'a3']) ok(await put('mia', 'todo', `task:${id}`, { id, title: `Task ${id}`, byKey: P.mia, by: 'Mia' }), id);
      ok(await put('max', 'polls', 'poll:p1', { id: 'p1', question: 'Lunch?', options: [{ id: 'a', label: 'Yes' }, { id: 'b', label: 'No' }], byKey: P.max, by: 'Max', multi: false, addable: false, closed: false, closesAt: null }), 'Max\'s poll');
      const hers = await ask('mia', ref('todo', 'task', 'a1'));
      const his = await ask('max', ref('todo', 'task', 'a2'));
      const notices = async (who) => ok(await by(who, 'GET', '/api/notifications'), 'the bell');
      assert.equal((await notices('mia')).asks, 1, 'her bell counts her own agent\'s alone');
      assert.equal((await notices('mia')).notifications.filter((n) => /asks to delete/.test(n.title)).map((n) => n.href).filter((h) => h.endsWith(`#ask-${hers}`)).length, 1, 'one line');
      assert.ok(!(await notices('mia')).notifications.some((n) => String(n.href).includes(his)), 'none of Max\'s');
      assert.ok(!(await notices('tom')).notifications.some((n) => String(n.href).includes(hers)) && (await notices('tom')).asks === 0, 'nor Tom any');
      const list = async (who) => ok(await by(who, 'GET', `/api/spaces/${camp}/agent-review`), `${who}'s list`);
      assert.deepEqual((await list('mia')).waiting.map((a) => a.id), [hers]);
      assert.ok((await list('mia')).done.every((c) => c.agent.key === A.mia.key) && (await list('mia')).done.length > 0);
      assert.deepEqual((await list('tom')).waiting, []);
      assert.deepEqual((await list('max')).waiting.map((a) => a.id).sort(), [hers, his].sort(), 'the moderator sees both');
      ok(await by('admin', 'PATCH', `/api/spaces/${camp}`, { members: [...ok(await by('admin', 'GET', `/api/spaces/${camp}`), 'Camp').space.members, P.ned] }), 'Ned is in Camp');
      ok(await by('ned', 'DELETE', `/api/users/${A.ned.key}`), 'with no agent');
      refused(await by('ned', 'GET', `/api/spaces/${camp}/agent-review`), 403, null, 'someone with no agent');
      const version = (await list('mia')).waiting[0].version;
      const yes = { decision: 'approve', version };
      for (const who of ['mia', 'tom']) refused(await by(who, 'POST', `/api/spaces/${camp}/asks/${who === 'mia' ? his : hers}`, yes), 404, 'No such ask.', `${who}, someone else's`);
      refused(await by('mia', 'POST', `/api/users/${A.max.key}/asks/${his}`, yes), 404, NOT_THERE, 'by his agent');
      refused(await by('mia', 'POST', `/api/users/${A.mia.key}/asks/${his}`, yes), 404, null, 'his ask by her agent');
      refused(await ag('mia', 'POST', `/api/spaces/${camp}/asks/${hers}`, yes), 403, CANT, 'the agent answering itself');
      const done = ok(await by('mia', 'POST', `/api/spaces/${camp}/asks/${hers}`, yes), 'she approves');
      assert.equal(await there('todo', 'task:a1'), undefined, 'deleted');
      refused(await by('max', 'POST', `/api/spaces/${camp}/asks/${hers}`, { decision: 'decline' }), 409, null, 'the first answer settles it');
      refused(await by('tom', 'POST', `/api/spaces/${camp}/changes/${done.change.id}/undo`, {}), 404, null, 'Tom undoes nothing of hers');
      ok(await by('mia', 'POST', `/api/spaces/${camp}/changes/${done.change.id}/undo`, {}), 'she undoes it');
      assert.ok(await there('todo', 'task:a1'), 'it is back');
      const again = await ask('mia', ref('todo', 'task', 'a3'));
      ok(await by('mia', 'POST', `/api/users/${A.mia.key}/asks/${again}`, { decision: 'approve', version: (await there('todo', 'task:a3')).version }), 'and by the agent\'s own address');
      // An object she could not delete herself.
      const poll = await ask('mia', ref('polls', 'poll', 'p1'));
      const shown = (await list('mia')).waiting.find((a) => a.id === poll);
      assert.equal(shown.decidable, false, 'she is told she can\'t');
      refused(await by('mia', 'POST', `/api/spaces/${camp}/asks/${poll}`, { decision: 'approve', version: shown.version }), 403, null, 'someone else\'s poll');
      assert.ok(await there('polls', 'poll:p1'), 'still there');
      assert.ok((await list('max')).waiting.some((a) => a.id === poll), 'and still waiting for who may');
      // Undo of a change: hers, and not Max's.
      const t = await taskOf('mia', 'Undo me');
      const m = await taskOf('max', 'Not hers');
      const change = async (id) => ok(await by('admin', 'GET', `/api/spaces/${camp}/agent-review`), 'all').done.find((c) => c.object.id === id).id;
      const theirsId = await change(m.id);
      refused(await by('mia', 'POST', `/api/spaces/${camp}/changes/${theirsId}/undo`, {}), 404, null, 'Max\'s agent\'s');
      refused(await by('mia', 'POST', `/api/users/${A.mia.key}/changes/${theirsId}/undo`, {}), 404, null, 'the same by her own agent');
      ok(await by('mia', 'POST', `/api/users/${A.mia.key}/changes/${await change(t.id)}/undo`, {}), 'her own');
      assert.equal(await there('todo', `task:${t.id}`), undefined);
      const made = await act('mia', 'polls:createPoll', { question: 'Tea?', options: 'Yes\nNo' });
      if (made.json?.ok) {
        refused(await by('mia', 'POST', `/api/users/${A.mia.key}/changes/${await change(made.json.ref.id)}/undo`, {}), 403, null, 'a poll she could not delete');
        assert.ok(await there('polls', `poll:${made.json.ref.id}`), 'still there');
      } else assert.fail(`the poll was not made: ${made.text}`);
    });

    await test('a file shown to an agent and not to its person is hidden from both', async () => {
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
      const add = async (people) => {
        const r = await fetch(`http://127.0.0.1:${srv.port}/api/modules/vault/library?space=${camp}&name=pic.png&visibility=people&people=${people.join(',')}`, { method: 'POST', headers: { cookie: J.max, 'content-type': 'image/png' }, body: png });
        const text = await r.text();
        assert.equal(r.status, 201, text);
        return { module: 'vault', kind: 'file', id: JSON.parse(text).file.id, scope: 'space', space: camp };
      };
      const secret = await add([A.mia.key]);
      const both = await add([A.mia.key, P.mia]);
      const r = ok(await ag('mia', 'POST', '/api/objects/resolve', { from: 'todo', refs: [secret, both] }), 'resolved');
      assert.deepEqual(r.summaries.map((x) => /pic\.png/.test(JSON.stringify(x))), [false, true], JSON.stringify(r));
    });

    await test('an agent deleted while its request waits: what the request leaves still says whose it was', async () => {
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
      const { key } = ok(await by('tom', 'POST', '/api/users', { agent: true, displayName: 'Brief' }), 'an agent', 201).user;
      const { token } = ok(await by('tom', 'POST', `/api/users/${key}/token`, {}), 'its token', 201);
      ok(await by('tom', 'PATCH', `/api/users/${key}/spaces/${camp}`, { member: true }), 'in Camp');
      const folder = path.join(reach, 'agent-log', key);
      assert.ok(!fs.existsSync(folder), 'it has no log yet: this is its first call');
      // Half a file, then the agent goes, then the other half.
      let req;
      const answer = new Promise((resolve, reject) => {
        req = http.request({ host: '127.0.0.1', port: srv.port, method: 'POST', path: `/api/modules/vault/library?space=${camp}&name=late.png`, headers: { authorization: `Bearer ${token}`, 'content-type': 'image/png', 'content-length': png.length } }, (res) => { let text = ''; res.on('data', (c) => { text += c; }); res.on('end', () => resolve({ status: res.statusCode, text })); });
        req.on('error', reject);
      });
      req.write(png.subarray(0, 40));
      const parts = () => fs.readdirSync(reach, { recursive: true }).some((f) => path.basename(String(f)).startsWith('.part-'));
      for (let i = 0; i < 100 && !parts(); i += 1) await new Promise((r) => { setTimeout(r, 50); });
      assert.ok(parts(), 'the file is arriving');
      ok(await by('tom', 'DELETE', `/api/users/${key}`), 'deleted meanwhile');
      req.end(png.subarray(40));
      const r = await answer;
      assert.equal(r.status, 201, r.text);
      const LABEL = "Brief (Tom's agent)";
      const line = ok(await by('max', 'GET', `/api/spaces/${camp}/agent-review`), 'the list').done.find((c) => c.agent.key === key);
      assert.ok(line && line.text.startsWith(LABEL), `the review list: ${JSON.stringify(line)}`);
      const kept = JSON.parse(fs.readFileSync(path.join(reach, 'agent-records.json'), 'utf8')).changes.find((c) => c.agent === key);
      assert.deepEqual(kept.whose, { name: 'Brief', person: P.tom, personName: 'Tom' }, 'its record');
      const { activity } = ok(await by('admin', 'GET', '/api/modules/activity'), 'activity');
      assert.ok(activity.some((a) => a.by === key && a.byName === LABEL), `the activity list: ${JSON.stringify(activity.filter((a) => a.by === key))}`);
      assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder, 'whose.json'), 'utf8')), { person: P.tom }, 'its log folder');
      assert.equal(ok(await by('admin', 'GET', `/api/users/${key}/agent-log`), 'its log, for an owner').entries[0].status, 201);
      refused(await by('tom', 'GET', `/api/users/${key}`), 404, NOT_THERE, 'and it is still gone');
      refused(await call(srv, 'GET', '/api/agent/me', { token }), 401, INVALID, 'its token too');
    });

    await test('Chat, me and the MCP text say whose agent it is, by the name they have now', async () => {
      const said = ok(await post('mia', camp, 'signed'), 'a post').message;
      assert.deepEqual([said.who, said.agent, said.onBehalfOf], ['Claude', true, { key: P.mia, name: 'Mia' }]);
      ok(await by('mia', 'POST', `/api/spaces/${camp}/chat`, { text: 'mine', onBehalfOf: { key: P.tom, name: 'Tom' }, agent: true }), 'a person\'s');
      ok(await by('admin', 'PATCH', `/api/users/${P.mia}`, { displayName: 'Mimi' }), 'renamed');
      ok(await by('mia', 'PATCH', `/api/users/${A.mia.key}`, { displayName: 'Helper' }), 'the agent too');
      for (const [who, r] of [['Tom', await by('tom', 'GET', `/api/spaces/${camp}/chat`)], ['an agent', await ag('max', 'GET', `/api/spaces/${camp}/chat`)]]) {
        const { messages } = ok(r, `${who} reads`);
        const one = messages.find((m) => m.text === 'signed');
        assert.deepEqual([one.who, one.onBehalfOf], ['Claude', { key: P.mia, name: 'Mimi' }], `${who}: as posted, and the person's name now`);
        const own = messages.find((m) => m.text === 'mine');
        assert.ok(!('onBehalfOf' in own) && !('agent' in own), 'never on a person\'s');
      }
      assert.deepEqual((await me('mia')).onBehalfOf, { key: P.mia, name: 'Mimi' });
      const rpc = async (who, method, params = {}) => ok(await ag(who, 'POST', '/mcp', { jsonrpc: '2.0', id: 1, method, params }), method).result;
      const init = { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'check', version: '1' } };
      assert.match((await rpc('mia', 'initialize', init)).instructions, /^You act for Mimi\. /);
      assert.match((await rpc('max', 'initialize', init)).instructions, /^You act for Max\. /);
      assert.match((await rpc('mia', 'tools/list')).tools.find((x) => x.name === 'me').description, /^You act for Mimi \(onBehalfOf\)\./);
      assert.ok(!JSON.stringify(await rpc('mia', 'tools/list')).includes('{person}'));
    });

    await test('an agent waits until its person has agreed to the terms; a set-up agent is as before', async () => {
      const builder = ok(await by('admin', 'GET', '/api/users'), 'users').users.find((u) => u.kind === 'setup').key;
      A.builder = { key: builder, token: ok(await by('olga', 'POST', `/api/users/${builder}/token`, {}), 'its token', 201).token };
      await srv.stop();
      assert.ok(!fs.readFileSync(path.join(reach, 'chat.json'), 'utf8').includes('onBehalfOf'), 'Chat never stores whose it is with the message');
      const terms = path.join(base, 'terms.md');
      fs.writeFileSync(terms, '# Terms\n\nBe kind.\n');
      srv = await startServer(reach, { ...REACH, TERMS_FILE: terms });
      const FIRST = 'The person this agent belongs to has to agree to the terms first.';
      for (const who of ['mia', 'max', 'olga']) for (const [m, u, b] of [['GET', '/api/agent/me'], ['GET', `/api/spaces/${camp}/chat`], ['POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }], ['POST', '/api/agreements/accept', {}]]) refused(await ag(who, m, u, b), 403, m === 'POST' && u.endsWith('accept') ? CANT : FIRST, `${who}: ${m} ${u}`);
      ok(await ag('builder', 'GET', '/api/agent/me'), 'the set-up agent');
      const { docs } = ok(await by('mia', 'GET', '/api/agreements'), 'the texts');
      ok(await by('mia', 'POST', '/api/agreements/accept', { versions: Object.fromEntries(docs.map((d) => [d.id, d.version])) }), 'Mia agrees');
      ok(await ag('mia', 'GET', '/api/agent/me'), 'her agent works');
      refused(await ag('max', 'GET', '/api/agent/me'), 403, FIRST, 'Max\'s still waits');
    });
    await srv.stop();
  });

  await test('the independent read: what an agent leaves, who sees it, its name and how long it lasts', async () => {
    const dir = path.join(base, 'review');
    const env = { ADMIN_PASSWORD: 'admin-password-1', AGENT_SETUP: 'true', AGENT_WRITES_PER_MINUTE: '500', AGENTS_PER_PERSON: '20', AGENTS_MADE_PER_HOUR: '100' };
    let srv = await startServer(dir, env);
    const J = { admin: await signIn(srv, 'admin', 'admin-password-1') };
    const P = {};
    const by = (who, method, url, body) => call(srv, method, url, { cookie: J[who], body });
    ok(await by('admin', 'PATCH', '/api/settings', { agents: true, setupAgents: true }), 'agents on');
    ok(await by('admin', 'POST', '/api/modules/bundled/todo/install', {}), 'To-do', 201);
    ok(await by('admin', 'PATCH', '/api/modules/todo', { enabled: true, allSpaces: true }), 'on');
    ok(await by('admin', 'PATCH', '/api/roles/agent', { chatRead: true, chat: true, agentDelete: true, 'module.todo.view': true, 'module.todo.edit': true }), 'the column');
    for (const [login, name, role] of [['olga', 'Olga', 'owner'], ['ana', 'Ana', 'member'], ['bob', 'Bob', 'member'], ['mod', 'Mod', 'member']]) {
      P[login] = ok(await by('admin', 'POST', '/api/users', { login, displayName: name, password: `${login}-password-1`, role }), login, 201).user.key;
      J[login] = await signIn(srv, login, `${login}-password-1`);
    }
    const make = async (name, members) => ok(await by('admin', 'POST', '/api/spaces', { name, members }), name).space.id;
    const camp = await make('Camp', [P.ana, P.mod]);
    const den = await make('Den', [P.bob]);
    ok(await by('admin', 'PATCH', `/api/users/${P.mod}/spaces/${camp}`, { level: 'moderator' }), 'Mod moderates');
    const agentOf = async (who, id, displayName) => {
      const { key } = ok(await by(who, 'POST', '/api/users', { agent: true, ...(displayName ? { displayName } : {}) }), 'an agent', 201).user;
      const { token } = ok(await by(who, 'POST', `/api/users/${key}/token`, {}), 'its token', 201);
      if (id) ok(await by(who, 'PATCH', `/api/users/${key}/spaces/${id}`, { member: true }), 'added');
      return { key, token };
    };
    const ag = (a, method, url, body) => call(srv, method, url, { token: a.token, body });
    const task = async (a, title) => { const r = ok(await ag(a, 'POST', `/api/spaces/${camp}/action`, { action: 'todo:createTask', input: { title } }), title); assert.equal(r.ok, true, JSON.stringify(r)); return r.ref; };
    const review = async (who) => ok(await by(who, 'GET', `/api/spaces/${camp}/agent-review`), `${who}'s list`);
    const isThere = async (id) => ok(await by('admin', 'GET', `/api/modules/todo/data?scope=space&space=${camp}`), 'data').items.some((i) => i.key === `task:${id}`);

    await test('deleting an agent hides nothing it did: the list, Undo, its log and its messages stay, and its asks end', async () => {
      const a = await agentOf('ana', camp);
      const one = await task(a, 'Evidence one');
      const two = await task(a, 'Evidence two');
      const three = await task(a, 'Evidence three');
      ok(await ag(a, 'POST', `/api/spaces/${camp}/chat`, { text: 'from the agent' }), 'a message');
      ok(await ag(a, 'POST', `/api/spaces/${camp}/delete-asks`, { object: { module: 'todo', kind: 'task', id: three.id, scope: 'space', space: camp } }), 'an ask', 202);
      ok(await by('ana', 'DELETE', `/api/users/${a.key}`), 'Ana deletes it');
      assert.ok(!JSON.parse(fs.readFileSync(path.join(dir, 'agent-records.json'), 'utf8')).asks.some((x) => x.agent === a.key && x.state === 'waiting'), 'its ask is not kept waiting');
      refused(await ag(a, 'GET', '/api/agent/me'), 401, INVALID, 'its token is gone');
      const LABEL = "Claude (Ana's agent)";
      for (const who of ['mod', 'olga', 'ana']) {
        const l = await review(who);
        assert.deepEqual(l.waiting, [], 'the ask ended');
        assert.deepEqual(l.done.filter((c) => c.agent.key === a.key).map((c) => c.title).sort(), ['Evidence one', 'Evidence three', 'Evidence two'], who);
        assert.ok(l.done.every((c) => c.agent.name === 'Claude' && c.text.startsWith(LABEL) && c.undoable), JSON.stringify(l.done[0]));
      }
      const idOf = async (id) => (await review('mod')).done.find((c) => c.object.id === id).id;
      ok(await by('mod', 'POST', `/api/spaces/${camp}/changes/${await idOf(one.id)}/undo`, {}), 'the moderator undoes one');
      ok(await by('ana', 'POST', `/api/spaces/${camp}/changes/${await idOf(two.id)}/undo`, {}), 'Ana one');
      assert.deepEqual([await isThere(one.id), await isThere(two.id), await isThere(three.id)], [false, false, true]);
      const log = ok(await by('olga', 'GET', `/api/users/${a.key}/agent-log`), 'its log, for an owner');
      assert.ok(log.entries.some((e) => e.action === 'todo:createTask'));
      for (const who of ['ana', 'mod']) refused(await by(who, 'GET', `/api/users/${a.key}/agent-log`), 404, NOT_THERE, who);
      for (const [m, u, b] of [['GET', ''], ['PATCH', '', { off: false }], ['POST', '/token', {}], ['GET', '/changes'], ['GET', '/asks']]) refused(await by('olga', m, `/api/users/${a.key}${u}`, b), 404, NOT_THERE, `${m} ${u}: nothing else comes back`);
      const said = async () => ok(await by('mod', 'GET', `/api/spaces/${camp}/chat`), 'Chat').messages.find((m) => m.text === 'from the agent');
      assert.deepEqual([(await said()).agent, (await said()).onBehalfOf], [true, { key: P.ana, name: 'Ana' }]);
      ok(await by('admin', 'PATCH', `/api/users/${P.ana}`, { displayName: 'Anna' }), 'Ana renamed');
      assert.equal((await said()).onBehalfOf.name, 'Anna', 'by the name she has now');
      ok(await by('admin', 'PATCH', `/api/users/${P.ana}`, { displayName: 'Ana' }), 'and back');
      // Over a restart, and once the person is gone too.
      await srv.stop();
      srv = await startServer(dir, env);
      assert.equal((await said()).onBehalfOf.name, 'Ana', 'after a restart');
      const zed = ok(await by('admin', 'POST', '/api/users', { login: 'zed', displayName: 'Zed', password: 'zed-password-1' }), 'Zed', 201).user.key;
      J.zed = await signIn(srv, 'zed', 'zed-password-1');
      ok(await by('admin', 'PATCH', `/api/spaces/${camp}`, { members: [P.ana, P.mod, zed] }), 'in Camp');
      const z = await agentOf('zed', camp);
      const t = await task(z, 'From Zed');
      ok(await by('admin', 'DELETE', `/api/users/${zed}`), 'Zed deleted, his agent with him');
      const line = (await review('mod')).done.find((c) => c.object.id === t.id);
      assert.ok(line && line.text.startsWith("Claude (Zed's agent)"), JSON.stringify(line));
      ok(await by('mod', 'POST', `/api/spaces/${camp}/changes/${line.id}/undo`, {}), 'undone');
    });

    await test('who is here: an ordinary agent only to someone who shares a space with it', async () => {
      const b = await agentOf('bob', den, 'Sidekick');
      const nowhere = await agentOf('bob', null, 'Idle');
      const sees = async (who) => ok(await by(who, 'GET', '/api/presence'), 'presence').users.map((u) => u.key);
      for (const who of ['ana', 'mod']) assert.ok(!(await sees(who)).some((k) => k === b.key || k === nowhere.key), who);
      assert.ok((await sees('ana')).includes(P.bob), 'people as before');
      assert.ok((await sees('bob')).includes(b.key), 'Bob shares Den with it');
      assert.ok((await sees('olga')).includes(b.key), 'an owner');
      ok(await by('admin', 'PATCH', `/api/spaces/${den}`, { members: [P.bob, b.key, P.ana] }), 'Ana joins Den');
      assert.ok((await sees('ana')).includes(b.key), 'and sees it');
    });

    await test('names: hidden characters go, an agent mark is refused however it is written, and a name is text', async () => {
      const rename = (displayName) => by('admin', 'PATCH', `/api/users/${P.ana}`, { displayName });
      const bobs = (x) => `Claude ${x}`;
      for (const name of ["(Bob's agent)\u0000", "(Bob's agent)\u2800", "(Bob's agent)\u3164", "(Bob's\u0007 agent)", "[Bob's agent]", "{Bob's agent}", "\u2768Bob's agent\u2769", "\u27eeBob's agent\u27ef", "<Bob's agent>", '(Bob\u05f3s agent)', '(Bob\u02ccs agent)', '(Bob\u055as agent)', '(Bob\u1fbds agent)', '(Bob\u201fs agent)', '(Bobs agent)', "(Bob's agent).", "(Bob's agent) \u00b7", "(Bob's agent\u0301)", "(Bob's \u00e1ge\u0301nt)", "(Bob's a\u0581ent)"].map(bobs)) {
        refused(await rename(name), 400, PERSON_MARK, JSON.stringify(name));
        refused(await by('ana', 'POST', '/api/users', { agent: true, displayName: name }), 400, PERSON_MARK, `an agent: ${JSON.stringify(name)}`);
      }
      const kept = async (name) => ok(await rename(name), JSON.stringify(name)).user.displayName;
      assert.equal(await kept('A\u0000n\u2800a\u00ad\u{e0041} \u0007Lee'), 'Ana Lee');
      assert.equal(await kept('Ana\nLee'), 'Ana Lee', 'a line break is a space');
      assert.equal(await kept('Ana \u2764\ufe0f'), 'Ana \u2764\ufe0f', 'an emoji is whole');
      assert.equal(await kept(`${'a'.repeat(39)}\u{1f600}`), 'a'.repeat(39), 'no half of a character');
      assert.equal(await kept('\u2800\u3164'), 'ana', 'nothing to see is no name');
      for (const bad of [{ a: 1 }, ['Ana'], 5, true]) {
        refused(await rename(bad), 400, 'A name is text.', JSON.stringify(bad));
        refused(await by('admin', 'PATCH', `/api/users/${P.bob}`, { displayName: bad }), 400, 'A name is text.', `by an owner: ${JSON.stringify(bad)}`);
        refused(await by('admin', 'POST', '/api/users', { login: 'odd', displayName: bad, password: 'odd-password-1' }), 400, 'A name is text.', `a new person: ${JSON.stringify(bad)}`);
      }
      assert.equal(await kept('Ana'), 'Ana');
    });

    await test('an owner who becomes a member: their agents\' tokens and sign-ins last at most 90 days from then', async () => {
      const long = await agentOf('olga', null, 'Long');
      const year = await agentOf('olga', null, 'Year');
      const short = await agentOf('olga', null, 'Short');
      const life = async (who, a, expires) => { a.token = ok(await by(who, 'POST', `/api/users/${a.key}/token`, { expires }), expires, 201).token; };
      await life('olga', long, 'never'); await life('olga', year, '1y'); await life('olga', short, '30d');
      const s = await approvalOf(srv, J.olga, true);
      const yes = ok(await call(srv, 'POST', `/api/oauth/requests/${s.id}/allow`, { cookie: J.olga, body: { form: s.view.form, agent: 'new', name: 'App', spaces: [], expires: 'never' } }), 'an app, for good');
      const code = new URL(Object.values(yes).find((v) => typeof v === 'string' && v.includes('code='))).searchParams.get('code');
      const trade = (fields) => call(srv, 'POST', '/oauth/token', { form: { client_id: s.app.client_id, ...fields } });
      const pair = ok(await trade({ grant_type: 'authorization_code', code, redirect_uri: 'https://app.example/cb', code_verifier: s.verifier }), 'its tokens');
      const adm = await agentOf('admin', null, 'Adm');
      await life('admin', adm, 'never');
      const ends = () => Object.fromEntries(JSON.parse(fs.readFileSync(path.join(dir, 'tokens.json'), 'utf8')).tokens.filter((t) => t.kind !== 'access' && !t.endedAt).map((t) => [`${t.kind === 'refresh' ? 'refresh ' : ''}${t.user}`, t.expiresAt]));
      const before = ends();
      ok(await by('admin', 'PATCH', `/api/users/${P.olga}`, { displayName: 'Olga' }), 'a change that is not the role');
      assert.deepEqual(ends(), before, 'cuts nothing');
      ok(await by('admin', 'PATCH', `/api/users/${P.olga}`, { role: 'member' }), 'Olga is a member');
      const cut = (e) => Math.abs(Date.parse(e) - Date.now() - 90 * 86400000) < 120000;
      const app = ok(await by('olga', 'GET', '/api/me'), 'me').user.agents.find((a) => a.name === 'App').key;
      const check = () => {
        const now = ends();
        for (const k of [long.key, year.key, app, `refresh ${app}`]) assert.ok(cut(now[k]), `${k}: ${now[k]}`);
        assert.equal(now[short.key], before[short.key], 'a shorter one is as it was');
        assert.equal(now[adm.key], null, 'nobody else\'s');
      };
      check();
      await srv.stop();
      // Made long ago and cut now: still read at the next start.
      const file = path.join(dir, 'tokens.json');
      const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
      kept.tokens.find((t) => t.user === year.key).createdAt = new Date(Date.now() - 300 * 86400000).toISOString();
      fs.writeFileSync(file, JSON.stringify(kept));
      srv = await startServer(dir, env);
      for (const a of [long, year, short]) ok(await ag(a, 'GET', '/api/agent/me'), 'works still, over a restart');
      const next = ok(await trade({ grant_type: 'refresh_token', refresh_token: pair.refresh_token }), 'the app renews');
      check();
      assert.ok(next.access_token);
      ok(await by('admin', 'PATCH', `/api/users/${P.olga}`, { role: 'owner' }), 'an owner again');
      check();
    });

    await test('someone who left a space is told its old changes, never its name now', async () => {
      const a = await agentOf('ana', camp, 'Packer');
      const t = await task(a, 'Left behind');
      ok(await ag(a, 'POST', `/api/spaces/${camp}/delete-asks`, { object: { module: 'todo', kind: 'task', id: t.id, scope: 'space', space: camp } }), 'an ask', 202);
      const text = async (who) => { const all = [ok(await by(who, 'GET', `/api/users/${a.key}/changes`), 'changes').changes, ok(await by(who, 'GET', `/api/users/${a.key}/asks`), 'asks').asks]; assert.ok(all[0].length && all[1].length); return JSON.stringify(all); };
      assert.match(await text('ana'), /in Camp/);
      ok(await by('admin', 'DELETE', `/api/spaces/${camp}/members/${P.ana}`), 'Ana is off Camp');
      assert.ok(!ok(await by('admin', 'GET', `/api/spaces/${camp}`), 'Camp').space.members.includes(a.key), 'and her agent with her');
      const left = ok(await by('admin', 'PATCH', `/api/spaces/${camp}`, { members: [P.mod, a.key] }), 'a list with the agent and not Ana').space.members;
      assert.deepEqual(left, [P.mod], 'the agent is not on it');
      ok(await by('admin', 'PATCH', `/api/spaces/${camp}`, { name: 'Hideout' }), 'renamed');
      const hers = await text('ana');
      assert.ok(!/Hideout|Camp|Left behind/.test(hers) && /in a space you left/.test(hers) && /"name":"a space you left"/.test(hers), hers);
      assert.match(await text('admin'), /in Hideout/, 'an owner reads it');
    });

    await test('the bell says a token ends soon to the agent\'s person and to owners, once each', async () => {
      const a = await agentOf('bob', null, 'Expiring');
      const own = await agentOf('olga', null, 'Hers');
      await srv.stop();
      const file = path.join(dir, 'tokens.json');
      const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
      for (const x of [a, own]) kept.tokens.find((t) => t.user === x.key).expiresAt = new Date(Date.now() + 3 * 86400000 - 3600000).toISOString();
      fs.writeFileSync(file, JSON.stringify(kept));
      srv = await startServer(dir, env);
      const told = async (who, key = a.key) => ok(await by(who, 'GET', '/api/notifications'), 'the bell').notifications.filter((x) => x.about?.kind === 'token' && x.about.agent === key);
      for (const who of ['bob', 'olga', 'admin']) assert.deepEqual((await told(who)).map((x) => x.title), ["Expiring (Bob's agent): its token ends in 3 days"], who);
      assert.deepEqual((await told('bob')).map((x) => [x.href, x.body]), [['/profile#connections', 'Press Reconnect on its page and put the new token in the app before then.']]);
      assert.match((await told('olga'))[0].href, /^\/admin#agent\//);
      for (const who of ['ana', 'mod']) assert.deepEqual(await told(who), [], who);
      assert.deepEqual((await told('olga', own.key)).map((x) => x.href), [`/admin#agent/${own.key}`], 'an owner\'s own agent: the owners\' line, once');
      ok(await by('bob', 'POST', `/api/users/${a.key}/token`, {}), 'a new token', 201);
      assert.deepEqual(await told('bob'), [], 'settles it');
    });
    await test('what an owner turned off, only an owner turns on: its person can\'t, nor delete it to make it again', async () => {
      const a = await agentOf('bob', den, 'Stopped');
      const url = `/api/users/${a.key}`;
      const off = async (who, value) => ok(await by(who, 'PATCH', url, { off: value }), `${who}: off ${value}`).user;
      const NOT_ON = 'An owner turned this agent off. Only owners and the admin can turn it on again.';
      const NOT_GONE = 'An owner turned this agent off. Only owners and the admin can delete it.';
      assert.equal((await off('bob', true)).offByOwner, undefined, 'his own off');
      await off('bob', false);
      for (const who of ['olga', 'admin']) {
        assert.equal((await off(who, true)).offByOwner, true);
        assert.equal((await off('bob', true)).offByOwner, true, 'his own off on top changes nothing');
        refused(await by('bob', 'PATCH', url, { off: false }), 403, NOT_ON, 'on');
        refused(await by('bob', 'PATCH', url, { off: false, displayName: 'Free' }), 403, NOT_ON, 'with another change');
        refused(await by('bob', 'DELETE', url), 403, NOT_GONE, 'deleted');
        refused(await by('bob', 'POST', `${url}/token`, {}), 409, NOT_ON, 'a new token');
        refused(await by('admin', 'POST', `${url}/token`, {}), 403, NOT_YOUR_TOKEN, 'nor for anyone else');
        refused(await ag(a, 'GET', '/api/agent/me'), 401, INVALID, 'its token');
        await srv.stop(); srv = await startServer(dir, env);
        refused(await by('bob', 'PATCH', url, { off: false }), 403, NOT_ON, 'after a restart');
        assert.ok(ok(await by('bob', 'GET', '/api/me'), 'me').user.agents.find((x) => x.key === a.key).offByOwner, 'his page can say so');
        assert.equal((await off(who, false)).offByOwner, undefined, 'an owner turns it on');
        ok(await ag(a, 'GET', '/api/agent/me'), 'and it works');
      }
      await off('bob', true);
      await off('bob', false);
      const own = await agentOf('olga', null, 'Own');
      assert.equal(ok(await by('olga', 'PATCH', `/api/users/${own.key}`, { off: true }), 'an owner\'s own').user.offByOwner, undefined);
      await off('olga', true);
      ok(await by('olga', 'DELETE', url), 'an owner deletes it');
      ok(await by('olga', 'PATCH', `/api/users/${P.bob}`, { agentsOff: false }), 'and lets him connect again');
    });
    await test('an owner\'s Off is the person\'s: no new agent, token or connection of theirs until an owner or the admin lets them', async () => {
      const HELD = 'An owner turned off an agent of yours. Only owners and the admin can let you connect one again.';
      const rob = ok(await by('admin', 'POST', '/api/users', { login: 'rob', displayName: 'Rob', password: 'rob-password-1' }), 'Rob', 201).user.key;
      J.rob = await signIn(srv, 'rob', 'rob-password-1');
      const stopped = await agentOf('rob', null, 'Stopped');
      const second = await agentOf('rob', null, 'Second');
      const idle = ok(await by('rob', 'POST', '/api/users', { agent: true, displayName: 'Idle' }), 'one not connected', 201).user;
      const off = async (who, key, value) => ok(await by(who, 'PATCH', `/api/users/${key}`, { off: value }), `${who}: off ${value}`).user;
      const count = async () => ok(await by('admin', 'GET', `/api/users/${rob}`), 'Rob').user.agents.length;
      const approve = async (choice) => { const s = await approvalOf(srv, J.rob, false, undefined, app); return by('rob', 'POST', `/api/oauth/requests/${s.id}/allow`, { form: s.view.form, spaces: [], ...choice }); };
      const { app } = await approvalOf(srv, J.rob, true);
      const held = async (what) => {
        const before = await count();
        refused(await by('rob', 'POST', '/api/users', { agent: true }), 409, HELD, `${what}: a new agent`);
        refused(await approve({ agent: 'new', name: 'App' }), 409, HELD, `${what}: a new agent by the approval page`);
        refused(await approve({ agent: idle.key }), 409, HELD, `${what}: an app for one he has`);
        refused(await by('rob', 'POST', `/api/users/${idle.key}/token`, {}), 409, HELD, `${what}: a token for one he has`);
        assert.equal(await count(), before, `${what}: none made`);
        assert.equal(ok(await by('rob', 'GET', '/api/me'), 'me').user.agentsOff, true, `${what}: his pages can say so`);
      };
      const free = async (what) => {
        const { key } = ok(await by('rob', 'POST', '/api/users', { agent: true }), `${what}: a new agent`, 201).user;
        ok(await by('rob', 'POST', `/api/users/${key}/token`, {}), `${what}: its token`, 201);
        ok(await by('rob', 'DELETE', `/api/users/${key}`), 'deleted');
        assert.ok(!('agentsOff' in ok(await by('rob', 'GET', '/api/me'), 'me').user), `${what}: nothing said`);
      };
      await off('rob', stopped.key, true);
      await free('his own off');
      for (const who of ['olga', 'admin']) {
        await off(who, stopped.key, true);
        await held(`off by ${who}`);
        ok(await ag(second, 'GET', '/api/agent/me'), 'one that is on goes on');
        await off('rob', second.key, true);
        await off('rob', second.key, false);
        await held('his own off and on of another');
        await off(who, stopped.key, false);
        await free(`on by ${who}`);
      }
      // Two turned off: until the last of them is on. It is kept over a restart.
      await off('olga', stopped.key, true);
      await off('olga', second.key, true);
      await off('olga', stopped.key, false);
      await srv.stop(); srv = await startServer(dir, env);
      await held('one of two still off');
      // Gone with the agent: no; only an owner or the admin lifts it, and what is off stays off.
      ok(await by('olga', 'DELETE', `/api/users/${second.key}`), 'an owner deletes it');
      await held('the agent deleted');
      await off('rob', stopped.key, true);
      await off('rob', stopped.key, false);
      await held('his own off and on once it is gone');
      const me = `/api/users/${rob}`;
      refused(await by('rob', 'PATCH', me, { agentsOff: false }), 403, null, 'not himself');
      refused(await by('rob', 'PATCH', `/api/users/${stopped.key}`, { agentsOff: false }), 403, null, 'nor on his agent');
      refused(await by('mod', 'PATCH', me, { agentsOff: false }), 403, null, 'nor a moderator');
      refused(await ag(stopped, 'PATCH', me, { agentsOff: false }), 403, CANT, 'nor his agent');
      for (const bad of [true, 'no', null, 0]) refused(await by('olga', 'PATCH', me, { agentsOff: bad }), 400, "agentsOff can only be false. Turn an agent off to stop its person's agents.", String(bad));
      refused(await by('olga', 'PATCH', `/api/users/${stopped.key}`, { agentsOff: false }), 400, 'agentsOff is for a person. Send off for an agent.', 'on an agent');
      await held('still');
      // Told to him and to owners; nobody else, and nobody else is held or learns it from a refusal.
      assert.equal(ok(await by('olga', 'GET', me), 'an owner').user.agentsOff, true);
      refused(await by('ana', 'POST', `/api/users/${idle.key}/token`, {}), 404, NOT_THERE, 'someone else');
      refused(await by('olga', 'POST', `/api/users/${idle.key}/token`, {}), 403, NOT_YOUR_TOKEN, 'an owner');
      const theirs = await agentOf('ana', null, 'Unheld');
      ok(await by('ana', 'DELETE', `/api/users/${theirs.key}`), 'Ana makes hers');
      // An owner is held by nobody's Off, and is again as a member.
      ok(await by('admin', 'PATCH', me, { role: 'owner' }), 'an owner now');
      await free('as an owner');
      ok(await by('admin', 'PATCH', me, { role: 'member' }), 'a member again');
      await held('a member again');
      await off('olga', stopped.key, true);
      assert.ok(!('agentsOff' in ok(await by('olga', 'PATCH', me, { agentsOff: false }), 'an owner lets him').user));
      await free('let');
      refused(await by('rob', 'PATCH', `/api/users/${stopped.key}`, { off: false }), 403, null, 'what is off stays off');
      ok(await by('admin', 'DELETE', me), 'Rob goes');
    });
    await test('a set-up agent\'s token or connection ends with its maker\'s password, link or account; the agent stays, and nobody else\'s ends', async () => {
      const oz = ok(await by('admin', 'POST', '/api/users', { login: 'oz', displayName: 'Oz', password: 'oz-password-1', role: 'owner' }), 'Oz', 201).user.key;
      J.oz = await signIn(srv, 'oz', 'oz-password-1');
      const mint = async (who, key) => ({ token: ok(await by(who, 'POST', `/api/users/${key}/token`, {}), `${who}'s token`, 201).token });
      const setup = async (who, name) => ok(await by(who, 'POST', '/api/users', { agent: true, kind: 'setup', displayName: name }), name, 201).user.key;
      const connectAs = async (who, key) => {
        const s = await approvalOf(srv, J[who], true);
        const yes = ok(await by(who, 'POST', `/api/oauth/requests/${s.id}/allow`, { form: s.view.form, agent: key }), 'an app');
        const code = new URL(yes.redirect).searchParams.get('code');
        const pair = ok(await call(srv, 'POST', '/oauth/token', { form: { client_id: s.app.client_id, grant_type: 'authorization_code', code, redirect_uri: 'https://app.example/cb', code_verifier: s.verifier } }), 'its tokens');
        return { token: pair.access_token, renew: () => call(srv, 'POST', '/oauth/token', { form: { client_id: s.app.client_id, grant_type: 'refresh_token', refresh_token: pair.refresh_token } }) };
      };
      const uses = (x) => (x.renew ? ag(x, 'POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'ping' }) : ag(x, 'GET', '/api/agent/me'));
      const [byToken, byApp, others, taken] = [await setup('oz', 'ByToken'), await setup('olga', 'ByApp'), await setup('oz', 'Others'), await setup('oz', 'Taken')];
      const fresh = async () => [await mint('oz', byToken), await connectAs('oz', byApp)];
      const rest = [await mint('olga', others)];
      await mint('oz', taken);
      rest.push(await mint('olga', taken)); // connected again by another owner: that one is hers
      const records = () => JSON.parse(fs.readFileSync(path.join(dir, 'tokens.json'), 'utf8')).tokens;
      const goOn = async (what) => { for (const x of rest) ok(await uses(x), `${what}: another owner's goes on`); };
      const ended = async (own, what) => {
        for (const x of own) assert.equal((await uses(x)).status, 401, `${what}: ended`);
        assert.equal((await own[1].renew()).status, 400, `${what}: nor does the app renew`);
        assert.ok(!records().some((t) => t.user === byToken || t.user === byApp), `${what}: nothing kept`);
        for (const key of [byToken, byApp]) assert.deepEqual([ok(await by('olga', 'GET', `/api/users/${key}`), 'the agent stays').user].map((u) => [u.kind, u.off, u.wayIn]), [['setup', false, null]], what);
        await goOn(what);
      };
      let own = await fresh();
      assert.deepEqual(records().filter((t) => t.user === byToken || t.user === byApp).filter((t) => t.kind === 'agent' || t.kind === 'connection').map((t) => t.madeBy), [oz, oz], 'who made it is kept on it');
      assert.ok(records().filter((t) => t.kind === 'agent' && ![byToken, others, taken].includes(t.user)).every((t) => !('madeBy' in t)), 'and on no ordinary agent\'s');
      ok(await by('olga', 'PATCH', `/api/users/${oz}`, { displayName: 'Ozzy' }), 'a change that is not the password');
      for (const x of own) ok(await uses(x), 'ends nothing');
      await srv.stop(); srv = await startServer(dir, env);
      ok(await uses(own[0]), 'nor does a restart');
      assert.deepEqual(records().filter((t) => t.madeBy === oz).length, 2, 'who made it is read back');
      own = await fresh(); // the app again: its sign-in names the address, whose port a restart here changes
      for (const x of own) ok(await uses(x), 'both work');
      ok(await by('olga', 'PATCH', `/api/users/${oz}`, { password: 'oz-password-2' }), 'a new password');
      await ended(own, 'a new password');
      const log = ok(await by('olga', 'GET', `/api/users/${byApp}/agent-log`), 'its log');
      assert.ok(JSON.stringify(log).includes('"ended"'), 'its log says the app ended');
      J.oz = await signIn(srv, 'oz', 'oz-password-2');
      own = await fresh();
      const { link } = ok(await by('olga', 'POST', `/api/users/${oz}/link`, {}), 'a link').user;
      await ended(own, 'a new link');
      const r = await call(srv, 'GET', new URL(link).pathname);
      J.oz = [r.headers['set-cookie'] || []].flat().map((c) => c.split(';')[0]).join('; ');
      own = await fresh();
      ok(await by('olga', 'DELETE', `/api/users/${oz}/link`), 'no link');
      await ended(own, 'the link taken away');
      J.oz = await signIn(srv, 'oz', 'oz-password-2');
      own = await fresh();
      // No longer an owner (Thomas, 2026-12-31): what they made ends the same way; a change that leaves them an owner does not.
      ok(await by('olga', 'PATCH', `/api/users/${oz}`, { role: 'owner' }), 'still an owner');
      for (const x of own) ok(await uses(x), 'owner to owner ends nothing');
      ok(await by('olga', 'PATCH', `/api/users/${oz}`, { role: 'member' }), 'a member now');
      await ended(own, 'changed to a member');
      ok(await by('olga', 'PATCH', `/api/users/${oz}`, { role: 'owner' }), 'an owner again');
      J.oz = await signIn(srv, 'oz', 'oz-password-2');
      own = await fresh();
      for (const x of own) ok(await uses(x), 'connected again by an owner');
      ok(await by('olga', 'DELETE', `/api/users/${oz}`), 'Oz goes');
      await ended(own, 'the account gone');
      // Any owner connects it again. A record from before this has no maker, and is left; one with a made-up maker is not read.
      rest.push(await mint('olga', byToken));
      await goOn('connected again');
      await srv.stop();
      const file = path.join(dir, 'tokens.json');
      const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
      for (const t of kept.tokens) { if (t.user === others) delete t.madeBy; if (t.user === taken) t.madeBy = '../x'; }
      fs.writeFileSync(file, JSON.stringify(kept));
      srv = await startServer(dir, env);
      refused(await uses(rest[1]), 401, INVALID, 'a made-up maker');
      ok(await by('admin', 'PATCH', `/api/users/${P.olga}`, { password: 'olga-password-2' }), 'Olga\'s new password');
      J.olga = await signIn(srv, 'olga', 'olga-password-2');
      refused(await uses(rest[2]), 401, INVALID, 'hers ends');
      ok(await uses(rest[0]), 'one with no maker is left');
      for (const key of [byToken, byApp, others, taken]) ok(await by('olga', 'DELETE', `/api/users/${key}`), 'deleted');
    });

    await test('an owner\'s limits and the day\'s count are the person\'s: a second agent shares them, a remade one starts under them', async () => {
      const zoe = ok(await by('admin', 'POST', '/api/users', { login: 'zoe', displayName: 'Zoe', password: 'zoe-password-1' }), 'Zoe', 201).user.key;
      J.zoe = await signIn(srv, 'zoe', 'zoe-password-1');
      const one = await agentOf('zoe', null);
      const me = (a) => ag(a, 'GET', '/api/agent/me');
      const reads = async (a) => ok(await me(a), 'me').limits.reads;
      for (let i = 0; i < 4; i += 1) ok(await me(one), 'a read');
      const limits = { reads: { perMinute: 9, perDay: 9 }, writes: { perMinute: 7, perDay: 7 } };
      assert.deepEqual(ok(await by('olga', 'PATCH', `/api/users/${one.key}`, { limits }), 'an owner\'s limits').user.limits, limits);
      const two = await agentOf('zoe', null);
      assert.deepEqual(ok(await by('olga', 'GET', `/api/users/${two.key}`), 'the second').user.limits, limits, 'the same limits');
      assert.deepEqual(await reads(two).then((r) => [r.perDay, r.usedToday]), [9, 5], 'and the same day');
      await srv.stop(); srv = await startServer(dir, env);
      assert.deepEqual(await reads(two).then((r) => [r.perDay, r.usedToday]), [9, 6], 'read back from both agents\' logs');
      for (const a of [one, two]) ok(await by('zoe', 'DELETE', `/api/users/${a.key}`), 'both deleted');
      const three = await agentOf('zoe', null);
      assert.deepEqual(await reads(three).then((r) => [r.perDay, r.usedToday]), [9, 7], 'made again: nothing starts over');
      await srv.stop(); srv = await startServer(dir, env);
      assert.deepEqual(await reads(three).then((r) => [r.perDay, r.usedToday]), [9, 8], 'nor over a restart');
      ok(await me(three), 'the last');
      const over = 'The agent has done as much as it may for now.';
      refused(await me(three), 429, over, 'the day is used up');
      ok(await by('zoe', 'DELETE', `/api/users/${three.key}`), 'deleted');
      const four = await agentOf('zoe', null);
      refused(await me(four), 429, over, 'and still, by one more agent');
      assert.equal(ok(await by('olga', 'GET', `/api/users/${four.key}/agent-log`), 'its page').usedToday.reads, 9);
      assert.equal(ok(await by('olga', 'PATCH', `/api/users/${four.key}`, { limits: null }), 'an owner clears them').user.limits, undefined);
      assert.equal((await reads(four)).usedToday, 10);
      const other = await agentOf('bob', null, 'Other');
      assert.equal((await reads(other)).perDay, 3000, 'nobody else\'s limits');
      ok(await by('admin', 'DELETE', `/api/users/${zoe}`), 'Zoe goes');
    });

    await test('a password an owner sets for someone ends their agents\' tokens and connections, and nobody else\'s', async () => {
      const pat = ok(await by('admin', 'POST', '/api/users', { login: 'pat', displayName: 'Pat', password: 'pat-password-1' }), 'Pat', 201).user.key;
      J.pat = await signIn(srv, 'pat', 'pat-password-1');
      const a = await agentOf('pat', null);
      const other = await agentOf('bob', null, 'Bystander');
      const s = await approvalOf(srv, J.pat, true);
      const yes = ok(await call(srv, 'POST', `/api/oauth/requests/${s.id}/allow`, { cookie: J.pat, body: { form: s.view.form, agent: 'new', name: 'App', spaces: [] } }), 'an app');
      const code = new URL(Object.values(yes).find((v) => typeof v === 'string' && v.includes('code='))).searchParams.get('code');
      const trade = (fields) => call(srv, 'POST', '/oauth/token', { form: { client_id: s.app.client_id, ...fields } });
      const pair = ok(await trade({ grant_type: 'authorization_code', code, redirect_uri: 'https://app.example/cb', code_verifier: s.verifier }), 'its tokens');
      const app = { token: pair.access_token };
      const uses = (x) => (x === app ? ag(x, 'POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'ping' }) : ag(x, 'GET', '/api/agent/me'));
      ok(await by('olga', 'PATCH', `/api/users/${pat}`, { displayName: 'Patty' }), 'a change that is not the password');
      for (const x of [a, app]) ok(await uses(x), 'ends nothing');
      ok(await by('olga', 'PATCH', `/api/users/${pat}`, { password: 'pat-password-2' }), 'a new password');
      for (const x of [a, app]) assert.equal((await uses(x)).status, 401, 'ended');
      assert.equal((await trade({ grant_type: 'refresh_token', refresh_token: pair.refresh_token })).status, 400, 'nor does the app renew');
      ok(await ag(other, 'GET', '/api/agent/me'), 'someone else\'s goes on');
      J.pat = await signIn(srv, 'pat', 'pat-password-2');
      const mine = ok(await by('pat', 'GET', '/api/me'), 'me').user.agents;
      assert.deepEqual(mine.map((x) => [x.name, x.off, x.connected]), [['Claude', false, false], ['App', false, false]], 'the agents are there, not connected');
      const { token } = ok(await by('pat', 'POST', `/api/users/${a.key}/token`, {}), 'a new token', 201);
      ok(await ag({ token }, 'GET', '/api/agent/me'), 'works');
    });
    await test('a personal link an owner makes new or takes away ends the agents\' ways in too; for someone with no password it is their own', async () => {
      const made = ok(await by('admin', 'POST', '/api/users', { login: 'lin', displayName: 'Lin', passwordless: true }), 'Lin', 201).user;
      const enter = async (link) => { const r = await call(srv, 'GET', new URL(link).pathname); J.lin = [r.headers['set-cookie'] || []].flat().map((c) => c.split(';')[0]).join('; '); };
      await enter(made.link);
      const other = await agentOf('bob', null, 'Bystander2');
      const a = await agentOf('lin', null);
      ok(await ag(a, 'GET', '/api/agent/me'), 'works');
      const next = ok(await by('olga', 'POST', `/api/users/${made.key}/link`, {}), 'a new link').user;
      refused(await ag(a, 'GET', '/api/agent/me'), 401, INVALID, 'after a new link');
      await enter(next.link);
      const { token } = ok(await by('lin', 'POST', `/api/users/${a.key}/token`, {}), 'a new token', 201);
      ok(await ag({ token }, 'GET', '/api/agent/me'), 'works again');
      ok(await by('olga', 'DELETE', `/api/users/${made.key}/link`), 'no link');
      refused(await ag({ token }, 'GET', '/api/agent/me'), 401, INVALID, 'after none');
      ok(await ag(other, 'GET', '/api/agent/me'), 'someone else\'s goes on');
    });

    await test('making and deleting agents over and over changes nothing of anyone else\'s, nor the maker\'s own day; deletes and asks are the person\'s', async () => {
      const MANY = 'You have made as many agents as you may this hour. Try again later.';
      ok(await by('admin', 'PATCH', '/api/roles/agent', { 'module.todo.agentDeleteDirect': true }), 'deletes without asking');
      ok(await by('admin', 'PATCH', `/api/spaces/${camp}`, { members: [P.ana, P.mod, P.bob] }), 'Bob in Camp');
      const v = await agentOf('bob', camp, 'Victim');
      await task(v, 'BobEvidence');
      assert.ok(!('whose' in ok(await ag(v, 'POST', `/api/spaces/${camp}/chat`, { text: 'from the victim' }), 'a message').message), 'what is kept is not sent');
      ok(await by('bob', 'DELETE', `/api/users/${v.key}`), 'deleted');
      const eve = ok(await by('admin', 'POST', '/api/users', { login: 'eve', displayName: 'Eve', password: 'eve-password-1' }), 'Eve', 201).user.key;
      J.eve = await signIn(srv, 'eve', 'eve-password-1');
      ok(await by('admin', 'PATCH', `/api/spaces/${camp}`, { members: [P.ana, P.mod, P.bob, eve] }), 'Eve in Camp');
      // Thirty deletes a day, whichever of hers makes them.
      const wipe = async (a) => { let done = 0; for (let i = 0; i < 31; i += 1) { const t = await task(a, `t${i}`); const r = await ag(a, 'POST', `/api/spaces/${camp}/action`, { action: 'todo:deleteTask', input: { task: t } }); if (r.status !== 200 || r.json.ok !== true) break; done += 1; } return done; };
      const first = await agentOf('eve', camp, 'Culprit');
      assert.equal(await wipe(first), 30);
      ok(await by('eve', 'DELETE', `/api/users/${first.key}`), 'deleted');
      const second = await agentOf('eve', camp, 'Again');
      assert.equal(await wipe(second), 0, 'made again: none left');
      const usedBy = async (a) => ok(await ag(a, 'GET', '/api/agent/me'), 'me').limits.writes.usedToday;
      await srv.stop(); srv = await startServer(dir, env); // a restart reads the day from the log, which leaves out what was over a cap
      const used = await usedBy(second);
      assert.ok(used >= 60, String(used));
      const same = async (what) => {
        const line = (await review('mod')).done.find((c) => c.title === 'BobEvidence');
        assert.ok(line && line.text.startsWith("Victim (Bob's agent)") && line.agent.name === 'Victim', `${what}: ${JSON.stringify(line)}`);
        assert.ok((await review('bob')).done.some((c) => c.title === 'BobEvidence'), `${what}: Bob still sees it`);
        const said = ok(await by('mod', 'GET', `/api/spaces/${camp}/chat`), 'Chat').messages.find((m) => m.text === 'from the victim');
        assert.deepEqual([said.agent, said.onBehalfOf, 'whose' in said], [true, { key: P.bob, name: 'Bob' }, false], what);
        assert.ok(ok(await by('admin', 'GET', `/api/users/${v.key}/agent-log`), `${what}: its log`).entries.length > 0);
        assert.equal(await usedBy(second), used, `${what}: Eve's day`);
      };
      await same('before');
      let made = 0;
      for (let turn = 0; made < 501; turn += 1) {
        assert.ok(turn < 7, `only ${made} made`);
        await srv.stop(); srv = await startServer(dir, env); // the hour's count starts over with the server, so this is quicker than any hour
        for (let i = 0; ; i += 1) {
          assert.ok(i <= 100, 'no more than AGENTS_MADE_PER_HOUR');
          const r = await by('eve', 'POST', '/api/users', { agent: true, displayName: 'f' });
          if (r.status === 429) { refused(r, 429, MANY, 'the hour is full'); assert.ok(Number(r.headers['retry-after']) > 0, 'says when'); break; }
          ok(r, 'made', 201); made += 1;
          ok(await by('eve', 'DELETE', `/api/users/${r.json.user.key}`), 'deleted');
        }
      }
      const s = await approvalOf(srv, J.eve);
      const paged = await by('eve', 'POST', `/api/oauth/requests/${s.id}/allow`, { form: s.view.form, agent: 'new', spaces: [] });
      refused(paged, 429, MANY, 'by the approval page too');
      const wait = Number(paged.headers['retry-after']);
      assert.ok(Number.isInteger(wait) && wait > 0 && wait <= 3600, `and it says when too: ${paged.headers['retry-after']}`);
      ok(await by('bob', 'POST', '/api/users', { agent: true, displayName: 'Mine' }), 'Bob makes his', 201);
      await same('after 501');
      ok(await by('admin', 'PATCH', `/api/users/${P.bob}`, { displayName: 'Bobby' }), 'Bob renamed');
      assert.ok((await review('mod')).done.find((c) => c.title === 'BobEvidence').text.startsWith("Victim (Bobby's agent)"), 'by the name he has now');
      ok(await by('admin', 'PATCH', `/api/users/${P.bob}`, { displayName: 'Bob' }), 'and back');
      ok(await by('admin', 'DELETE', `/api/users/${P.bob}`), 'Bob deleted');
      assert.ok((await review('mod')).done.find((c) => c.title === 'BobEvidence').text.startsWith("Victim (Bob's agent)"), 'and once he is gone');
    });

    await test('a new ADMIN_PASSWORD ends the admin\'s agents\' tokens, the same one doesn\'t', async () => {
      const a = await agentOf('admin', null, 'Admins');
      const other = await agentOf('mod', null, 'Mods');
      const maker = ok(await by('admin', 'POST', '/api/users', { agent: true, kind: 'setup' }), 'a set-up agent', 201).user.key;
      const builder = { token: ok(await by('admin', 'POST', `/api/users/${maker}/token`, {}), 'its token', 201).token };
      await srv.stop(); srv = await startServer(dir, env);
      ok(await ag(builder, 'GET', '/api/agent/me'), 'the set-up agent goes on too');
      ok(await ag(a, 'GET', '/api/agent/me'), 'the same password');
      await srv.stop(); srv = await startServer(dir, { ...env, ADMIN_PASSWORD: 'admin-password-2' });
      refused(await ag(a, 'GET', '/api/agent/me'), 401, INVALID, 'a new one');
      refused(await ag(builder, 'GET', '/api/agent/me'), 401, INVALID, 'the set-up agent\'s, which the admin made');
      ok(await ag(other, 'GET', '/api/agent/me'), 'someone else\'s goes on');
      await srv.stop(); srv = await startServer(dir, { ...env, ADMIN_LOGIN: 'mod', ADMIN_PASSWORD: 'mod-password-1' });
      ok(await ag(other, 'GET', '/api/agent/me'), 'made the admin with the password they had');
      // ADMIN_LOGIN moved, so the old admin is a member: what it keeps is what a member may have.
      const old = await signIn(srv, 'admin', 'admin-password-2');
      assert.equal(ok(await call(srv, 'GET', '/api/me', { cookie: old }), 'it still signs in').user.role, 'member');
      refused(await call(srv, 'GET', '/api/users', { cookie: old }), 403, null, 'and runs nothing');
      // Back, to make what moving it again has to cut: a token that never ends, and a set-up agent's.
      await srv.stop(); srv = await startServer(dir, { ...env, ADMIN_PASSWORD: 'admin-password-2' });
      const back = await signIn(srv, 'admin', 'admin-password-2');
      const as = (method, url, body) => call(srv, method, url, { cookie: back, body });
      const mine = ok(await as('POST', '/api/users', { agent: true, displayName: 'Longer' }), 'its agent', 201).user.key;
      const long = { token: ok(await as('POST', `/api/users/${mine}/token`, { expires: 'never' }), 'for good', 201).token };
      const built = { token: ok(await as('POST', `/api/users/${maker}/token`, {}), 'the set-up agent\'s again', 201).token };
      ok(await ag(built, 'GET', '/api/agent/me'), 'works');
      await srv.stop(); srv = await startServer(dir, { ...env, ADMIN_LOGIN: 'mod', ADMIN_PASSWORD: 'mod-password-1' });
      refused(await ag(built, 'GET', '/api/agent/me'), 401, INVALID, 'the set-up agent\'s token the old admin made ends');
      ok(await ag(long, 'GET', '/api/agent/me'), 'its own agent goes on, as a member\'s');
      const kept = JSON.parse(fs.readFileSync(path.join(dir, 'tokens.json'), 'utf8'));
      const record = (kept.tokens || kept).find((t) => t.user === mine);
      assert.equal(record.lifetime === 'never' && record.expiresAt === null, false, 'no longer for good');
      assert.ok(Date.parse(record.expiresAt) <= Date.now() + 90 * 86400000, `at most 90 days: ${record.expiresAt}`);
    });
    await srv.stop();
  });

  await test('hosted: another environment knows nothing of the agent, its token or its person', async () => {
    const hostEnv = { BASE_DOMAIN: 'localhost', ADMIN_LOGIN: 'boss', ADMIN_PASSWORD: 'host-password-1', AGENT_SETUP: 'true' };
    let hosted = await startServer(path.join(base, 'hosted'), hostEnv);
    const boss = await signIn(hosted, 'boss', 'host-password-1', 'admin');
    const H = {};
    for (const slug of ['acme', 'beta']) {
      ok(await call(hosted, 'POST', '/api/host/environments', { host: 'admin', cookie: boss, body: { slug, name: slug, template: 'project', owner: { login: 'owner', password: 'owner-password-1' } } }), slug, 201);
      const owner = await signIn(hosted, 'owner', 'owner-password-1', slug);
      ok(await call(hosted, 'PATCH', '/api/settings', { host: slug, cookie: owner, body: { agents: true } }), 'agents on');
      ok(await call(hosted, 'POST', '/api/users', { host: slug, cookie: owner, body: { login: 'mia', displayName: 'Mia', password: 'mia-password-1' } }), 'mia', 201);
      H[slug] = { owner, mia: await signIn(hosted, 'mia', 'mia-password-1', slug), boss: await signIn(hosted, 'boss', 'host-password-1', slug) };
    }
    for (const slug of ['acme', 'beta']) ok(await call(hosted, 'POST', '/api/me/birth-date', { host: slug, cookie: H[slug].mia, body: { born: '1990-05-01' } }), 'a birth date'); // a hosted server asks it first
    const agent = ok(await call(hosted, 'POST', '/api/users', { host: 'acme', cookie: H.acme.mia, body: { agent: true } }), 'Mia\'s at acme', 201).user;
    const secret = ok(await call(hosted, 'POST', `/api/users/${agent.key}/token`, { host: 'acme', cookie: H.acme.mia, body: {} }), 'its token', 201).token;
    ok(await call(hosted, 'GET', '/api/agent/me', { host: 'acme', token: secret }), 'at acme');
    refused(await call(hosted, 'GET', '/api/agent/me', { host: 'beta', token: secret }), 401, INVALID, 'at beta');
    for (const who of ['mia', 'owner', 'boss']) for (const [m, u, b] of [['GET', ''], ['POST', '/token', {}], ['DELETE', '']]) refused(await call(hosted, m, `/api/users/${agent.key}${u}`, { host: 'beta', cookie: H.beta[who], body: b }), 404, NOT_THERE, `${who} of beta: ${m} ${u}`);
    refused(await call(hosted, 'GET', `/api/users/${agent.key}`, { host: 'acme', cookie: H.beta.mia }), 401, null, 'beta\'s session at acme');
    // The host admin's stand-in is a person: its own agent, never another's token.
    const own = ok(await call(hosted, 'POST', '/api/users', { host: 'acme', cookie: H.acme.boss, body: { agent: true } }), 'the stand-in\'s', 201).user;
    const bossToken = ok(await call(hosted, 'POST', `/api/users/${own.key}/token`, { host: 'acme', cookie: H.acme.boss, body: { expires: 'never' } }), 'its token', 201).token;
    refused(await call(hosted, 'POST', `/api/users/${agent.key}/token`, { host: 'acme', cookie: H.acme.boss, body: {} }), 403, NOT_YOUR_TOKEN, 'Mia\'s');
    // The default cap, 5.
    for (let i = 1; i < 5; i += 1) ok(await call(hosted, 'POST', '/api/users', { host: 'acme', cookie: H.acme.mia, body: { agent: true } }), `agent ${i + 1}`, 201);
    refused(await call(hosted, 'POST', '/api/users', { host: 'acme', cookie: H.acme.mia, body: { agent: true } }), 409, TOO_MANY, 'a sixth');
    ok(await call(hosted, 'POST', '/api/users', { host: 'beta', cookie: H.beta.mia, body: { agent: true } }), 'beta counts its own', 201);
    // The plan's limit on members: an ordinary agent takes no seat, a set-up agent does.
    const plan = async (seats) => ok(await call(hosted, 'PATCH', '/api/host/environments/beta', { host: 'admin', cookie: boss, body: { plan: { members: seats } } }), 'the plan');
    const used = async () => ok(await call(hosted, 'GET', '/api/environment', { host: 'beta', cookie: H.beta.owner }), 'usage').usage.members;
    const seats = await used();
    await plan(seats);
    const beta = (who, method, url, body) => call(hosted, method, url, { host: 'beta', cookie: H.beta[who], body });
    ok(await beta('mia', 'POST', '/api/users', { agent: true }), 'an agent at the limit', 201);
    const s = await approvalOf(hosted, H.beta.mia, true, 'beta');
    ok(await beta('mia', 'POST', `/api/oauth/requests/${s.id}/allow`, { form: s.view.form, agent: 'new', spaces: [] }), 'and by the approval page');
    assert.equal(await used(), seats, 'not counted');
    const full = `This environment is at its limit of ${seats} members.`;
    refused(await beta('owner', 'POST', '/api/users', { login: 'late', password: 'late-password-1' }), 403, full, 'one more person');
    ok(await call(hosted, 'PATCH', '/api/settings', { host: 'beta', cookie: H.beta.owner, body: { setupAgents: true } }), 'set-up agents');
    refused(await beta('owner', 'POST', '/api/users', { agent: true, kind: 'setup' }), 403, full, 'a set-up agent');
    await plan(seats + 1);
    ok(await beta('owner', 'POST', '/api/users', { login: 'late', password: 'late-password-1' }), 'a seat for a person', 201);
    await plan(seats + 2);
    ok(await beta('owner', 'POST', '/api/users', { agent: true, kind: 'setup' }), 'a seat for a set-up agent', 201);
    assert.equal(await used(), seats + 2, 'which counts');
    // The host's own backup, made now, for the end of this test.
    ok(await call(hosted, 'PATCH', '/api/settings', { host: 'acme', cookie: H.acme.owner, body: { setupAgents: true } }), 'set-up agents at acme');
    const setupOf = async (cookie) => { const { key } = ok(await call(hosted, 'POST', '/api/users', { host: 'acme', cookie, body: { agent: true, kind: 'setup' } }), 'a set-up agent', 201).user; return ok(await call(hosted, 'POST', `/api/users/${key}/token`, { host: 'acme', cookie, body: {} }), 'its token', 201).token; };
    const [bossSetup, keptSetup] = [await setupOf(H.acme.boss), await setupOf(H.acme.owner)];
    const backup = await call(hosted, 'POST', '/api/host/environments/acme/backup', { host: 'admin', cookie: boss });
    assert.equal(backup.status, 200, 'the backup');
    // The host admin's password is ADMIN_PASSWORD: a new one ends the stand-in's agents' tokens, nobody else's.
    for (const [password, status] of [['host-password-1', 200], ['host-password-2', 401]]) {
      await hosted.stop();
      hosted = await startServer(path.join(base, 'hosted'), { ...hostEnv, ADMIN_PASSWORD: password });
      assert.equal((await call(hosted, 'GET', '/api/agent/me', { host: 'acme', token: bossToken })).status, status, password);
      ok(await call(hosted, 'GET', '/api/agent/me', { host: 'acme', token: secret }), 'Mia\'s goes on');
    }
    // So does taking a host admin away.
    const chief = await signIn(hosted, 'boss', 'host-password-2', 'admin');
    const vice = ok(await call(hosted, 'POST', '/api/host/admins', { host: 'admin', cookie: chief, body: { login: 'vice', password: 'vice-password-1' } }), 'a second host admin', 201).admin;
    const viceAt = await signIn(hosted, 'vice', 'vice-password-1', 'acme');
    const vices = ok(await call(hosted, 'POST', '/api/users', { host: 'acme', cookie: viceAt, body: { agent: true } }), 'theirs', 201).user;
    const viceToken = ok(await call(hosted, 'POST', `/api/users/${vices.key}/token`, { host: 'acme', cookie: viceAt, body: {} }), 'its token', 201).token;
    ok(await call(hosted, 'GET', '/api/agent/me', { host: 'acme', token: viceToken }), 'works');
    const [viceSetup, ownerSetup] = [await setupOf(viceAt), await setupOf(H.acme.owner)];
    ok(await call(hosted, 'DELETE', `/api/host/admins/${vice.key}`, { host: 'admin', cookie: chief }), 'taken away');
    refused(await call(hosted, 'GET', '/api/me', { host: 'acme', cookie: viceAt }), 401, null, 'their session in an environment ends');
    refused(await call(hosted, 'GET', '/api/agent/me', { host: 'acme', token: viceToken }), 401, INVALID, 'ended');
    refused(await call(hosted, 'GET', '/api/agent/me', { host: 'acme', token: viceSetup }), 401, INVALID, 'the set-up agent\'s they made too');
    ok(await call(hosted, 'GET', '/api/agent/me', { host: 'acme', token: ownerSetup }), 'the owner\'s goes on');
    ok(await call(hosted, 'GET', '/api/agent/me', { host: 'acme', token: secret }), 'Mia\'s still goes on');
    // The backup from before the new password, put back: it brings back nothing the host admin's agents had, and everyone else's.
    const works = async (token) => (await call(hosted, 'GET', '/api/agent/me', { host: 'acme', token })).status;
    assert.deepEqual([await works(bossToken), await works(bossSetup)], [401, 401], 'ended by the password');
    ok(await call(hosted, 'POST', '/api/host/environments/acme/restore?backup=1', { host: 'admin', cookie: chief, raw: backup.bytes }), 'the restore');
    assert.deepEqual([await works(bossToken), await works(bossSetup), await works(secret), await works(keptSetup)], [401, 401, 200, 200], 'and still ended');
    await hosted.stop();
    hosted = await startServer(path.join(base, 'hosted'), { ...hostEnv, ADMIN_PASSWORD: 'host-password-2' });
    assert.deepEqual([await works(bossToken), await works(bossSetup), await works(secret), await works(keptSetup)], [401, 401, 200, 200], 'after a restart too');
    // ADMIN_LOGIN moved (Thomas, 2026-12-31): the host admin it named before is none, anywhere.
    const oldAt = await signIn(hosted, 'boss', 'host-password-2', 'acme');
    const its = ok(await call(hosted, 'POST', '/api/users', { host: 'acme', cookie: oldAt, body: { agent: true } }), 'the old one\'s agent', 201).user.key;
    const itsToken = ok(await call(hosted, 'POST', `/api/users/${its}/token`, { host: 'acme', cookie: oldAt, body: {} }), 'its token', 201).token;
    const itsSetup = await setupOf(oldAt);
    assert.deepEqual([await works(itsToken), await works(itsSetup)], [200, 200], 'both work');
    await hosted.stop();
    hosted = await startServer(path.join(base, 'hosted'), { ...hostEnv, ADMIN_LOGIN: 'head', ADMIN_PASSWORD: 'host-password-3' });
    refused(await call(hosted, 'GET', '/api/me', { host: 'acme', cookie: oldAt }), 401, null, 'its session ends');
    refused(await call(hosted, 'POST', '/api/login', { host: 'acme', body: { login: 'boss', password: 'host-password-2' } }), 401, null, 'it signs in no more');
    assert.deepEqual([await works(itsToken), await works(itsSetup), await works(secret), await works(keptSetup)], [401, 401, 200, 200], 'its agents\' tokens end, nobody else\'s');
    // Named again, it is back; what was ended stays ended.
    await hosted.stop();
    hosted = await startServer(path.join(base, 'hosted'), { ...hostEnv, ADMIN_PASSWORD: 'host-password-2' });
    refused(await call(hosted, 'GET', '/api/me', { host: 'acme', cookie: oldAt }), 401, null, 'the old session');
    await signIn(hosted, 'boss', 'host-password-2', 'acme');
    assert.deepEqual([await works(itsToken), await works(itsSetup), await works(secret)], [401, 401, 200], 'the old tokens');
    await hosted.stop();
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
