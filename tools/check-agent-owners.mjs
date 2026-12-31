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
 *   - hosted: a second environment knows nothing of the first's agents, tokens or people.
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
const { endsWithAgentMark, endsWithPersonsAgentMark } = require(path.join(ROOT, 'server', 'guest-door.js'));
const { readAgentsPerPerson } = require(path.join(ROOT, 'server', 'agent-log.js'));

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
function call(server, method, urlPath, { body, form, cookie, token, host } = {}) {
  const payload = form ? Buffer.from(new URLSearchParams(form).toString()) : body === undefined ? null : Buffer.from(JSON.stringify(body));
  const headers = { host: host ? `${host}.localhost:${server.port}` : `127.0.0.1:${server.port}`, accept: 'application/json' };
  if (payload) { headers['content-type'] = form ? 'application/x-www-form-urlencoded' : 'application/json'; headers['content-length'] = payload.length; }
  if (cookie) headers.cookie = cookie;
  if (token) headers.authorization = `Bearer ${token}`;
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

await test('a name that ends in an agent\'s mark is told however it is written; a person\'s other brackets are not', () => {
  for (const name of ["Claude (Thomas's agent)", 'Claude (Thomas’s agent)', 'Claude (Thomasʼs agent)', 'Claude (Thomas`s agent)', 'Claude (Thomas´s agent)', 'Claude (Thomas＇s agent)', "Claude (James' agent)",
    "Claude (THOMAS'S AGENT)", "Claude（Thomas's agent）", "Claude (Thomas's  agent ) ", "Claude (Thomas's аgent)", "Claude (Thomas's aɡent)", "Claude (Thomas's ag\u00adent)", "Claude (Tho\u200bmas's\u2063 agent)", "Claude (Bob (x)'s agent)", "(Ana's agent)"]) {
    assert.equal(endsWithPersonsAgentMark(name), true, JSON.stringify(name));
    assert.equal(endsWithAgentMark(name), true, JSON.stringify(name));
  }
  for (const name of ['Ana (travel agent)', "Ana's agent", "Ana (Bob's friend)", 'Agent Ana', "Ana (Bob's agent) Lee", 'Ana (agency)']) assert.equal(endsWithAgentMark(name), false, name);
});
await test('AGENTS_PER_PERSON: 5 unless a whole number above 0, at most 100, with one line for what is wrong', () => {
  const read = (v) => { const said = []; return [readAgentsPerPerson(v === undefined ? {} : { AGENTS_PER_PERSON: v }, (l) => said.push(l)), said.length]; };
  assert.deepEqual([undefined, '', '3', '100', '101', '0', '-1', '2.5', 'many'].map(read), [[5, 0], [5, 0], [3, 0], [100, 0], [100, 1], [5, 1], [5, 1], [5, 1], [5, 1]]);
});

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-agent-owners-'));
try {
  const single = path.join(base, 'single');
  const start = () => startServer(single, { ADMIN_PASSWORD: 'admin-password-1', AGENT_SETUP: 'true', AGENTS_PER_PERSON: '3' });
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
  ok(await as('admin', 'PATCH', `/api/users/${K.max}/spaces/${camp}`, { permissions: { moderator: true } }), 'Max moderates Camp');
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
    for (const [m, u, b] of [['GET', '/asks'], ['GET', '/changes'], ['POST', '/asks/abc', { decision: 'approve' }], ['POST', '/changes/abc/undo', {}]]) refused(await as('mia', m, `${url}${u}`, b), 403, 'owners only', `${m} ${u} waits for step 2`);
    refused(await as('mia', 'POST', `${url}/link`), 403, 'owners only', 'a personal link');
    refused(await as('mia', 'PATCH', `${url}/spaces/${camp}`, { permissions: { moderator: true } }), 403, 'owners only', 'a moderator tick');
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
    for (const body of [{ member: false }, { member: 1 }, { member: true, permissions: { moderator: true } }]) refused(await at(camp, body), 400, 'This only adds an agent. Send nothing else with it.', JSON.stringify(body));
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

  await test('the approval page: a person\'s own agents and spaces, and nobody else\'s', async () => {
    const s = await ask();
    const v = await look('mia', s.id);
    assert.deepEqual([v.mayApprove, v.kinds, v.lifetimes], [true, ['agent'], ['30d', '60d', '90d']]);
    assert.deepEqual(v.agents.map((a) => [a.key, a.name, a.label]), [[mine.key, 'Claude', "Claude (Mia's agent)"]]);
    assert.deepEqual(v.spaces, [{ id: camp, name: 'Camp' }]);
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
      refused(await as('admin', 'PATCH', `/api/users/${K.tom}`, { displayName: [name] }), 400, PERSON_MARK, `sent as a list: ${name}`);
    }
    refused(await as('admin', 'POST', '/api/users', { login: "x(mia'sagent)", password: 'liar-password-1' }), 400, PERSON_MARK, 'by a login that would be shown');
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
    fs.writeFileSync(file, JSON.stringify(app));
    const tokens = JSON.parse(fs.readFileSync(path.join(single, 'tokens.json'), 'utf8'));
    const secret = `agt_${crypto.randomBytes(32).toString('base64url')}`;
    tokens.tokens.push({ ...tokens.tokens.find((t) => t.user === theirs.key), id: 'planted0001', user: 'orphan01', hash: crypto.createHash('sha256').update(secret).digest('hex') });
    fs.writeFileSync(path.join(single, 'tokens.json'), JSON.stringify(tokens));
    server = await start();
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

  await test('hosted: another environment knows nothing of the agent, its token or its person', async () => {
    const hosted = await startServer(path.join(base, 'hosted'), { BASE_DOMAIN: 'localhost', ADMIN_LOGIN: 'boss', ADMIN_PASSWORD: 'host-password-1' });
    const boss = await signIn(hosted, 'boss', 'host-password-1', 'admin');
    const H = {};
    for (const slug of ['acme', 'beta']) {
      ok(await call(hosted, 'POST', '/api/host/environments', { host: 'admin', cookie: boss, body: { slug, name: slug, template: 'project', owner: { login: 'owner', password: 'owner-password-1' } } }), slug, 201);
      const owner = await signIn(hosted, 'owner', 'owner-password-1', slug);
      ok(await call(hosted, 'PATCH', '/api/settings', { host: slug, cookie: owner, body: { agents: true } }), 'agents on');
      ok(await call(hosted, 'POST', '/api/users', { host: slug, cookie: owner, body: { login: 'mia', displayName: 'Mia', password: 'mia-password-1' } }), 'mia', 201);
      H[slug] = { owner, mia: await signIn(hosted, 'mia', 'mia-password-1', slug), boss: await signIn(hosted, 'boss', 'host-password-1', slug) };
    }
    const agent = ok(await call(hosted, 'POST', '/api/users', { host: 'acme', cookie: H.acme.mia, body: { agent: true } }), 'Mia\'s at acme', 201).user;
    const secret = ok(await call(hosted, 'POST', `/api/users/${agent.key}/token`, { host: 'acme', cookie: H.acme.mia, body: {} }), 'its token', 201).token;
    ok(await call(hosted, 'GET', '/api/agent/me', { host: 'acme', token: secret }), 'at acme');
    refused(await call(hosted, 'GET', '/api/agent/me', { host: 'beta', token: secret }), 401, INVALID, 'at beta');
    for (const who of ['mia', 'owner', 'boss']) for (const [m, u, b] of [['GET', ''], ['POST', '/token', {}], ['DELETE', '']]) refused(await call(hosted, m, `/api/users/${agent.key}${u}`, { host: 'beta', cookie: H.beta[who], body: b }), 404, NOT_THERE, `${who} of beta: ${m} ${u}`);
    refused(await call(hosted, 'GET', `/api/users/${agent.key}`, { host: 'acme', cookie: H.beta.mia }), 401, null, 'beta\'s session at acme');
    // The host admin's stand-in is a person: its own agent, never another's token.
    const own = ok(await call(hosted, 'POST', '/api/users', { host: 'acme', cookie: H.acme.boss, body: { agent: true } }), 'the stand-in\'s', 201).user;
    ok(await call(hosted, 'POST', `/api/users/${own.key}/token`, { host: 'acme', cookie: H.acme.boss, body: { expires: 'never' } }), 'its token', 201);
    refused(await call(hosted, 'POST', `/api/users/${agent.key}/token`, { host: 'acme', cookie: H.acme.boss, body: {} }), 403, NOT_YOUR_TOKEN, 'Mia\'s');
    // The default cap, 5.
    for (let i = 1; i < 5; i += 1) ok(await call(hosted, 'POST', '/api/users', { host: 'acme', cookie: H.acme.mia, body: { agent: true } }), `agent ${i + 1}`, 201);
    refused(await call(hosted, 'POST', '/api/users', { host: 'acme', cookie: H.acme.mia, body: { agent: true } }), 409, TOO_MANY, 'a sixth');
    ok(await call(hosted, 'POST', '/api/users', { host: 'beta', cookie: H.beta.mia, body: { agent: true } }), 'beta counts its own', 201);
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
