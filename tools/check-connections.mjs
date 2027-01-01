#!/usr/bin/env node
/*
 * check-connections.mjs -- Connections (#2293): what this server connects to and what its settings turn on, status only
 * (server/connections.js, GET /api/host/connections and GET /api/connections, public/connections.js).
 *
 *   node tools/check-connections.mjs
 *
 * Part 1, the pieces: each state (set up, partly, not working, not set up) from the settings; the whole answer is made of known
 * words, so a new field that could carry a value fails; every setting named is one the server reads; the page has words for every
 * connection and a sentence for every problem.
 * Part 2, real servers, every setting holding a made-up value of its own: none of them is in the answer, set up, half set or wrong;
 * who may read it, on a server of one environment and on one with several; and the addresses are the ones the server uses.
 * No browser: the two pages are opened by check-host-console.mjs and check-admin-load.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ROOT, startServer, send, tempBase } from './lib/booking-live.mjs';

const require = createRequire(import.meta.url);
const { connectionsView } = require(path.join(ROOT, 'server', 'connections.js'));
const serverText = fs.readdirSync(path.join(ROOT, 'server')).filter((f) => f.endsWith('.js') && f !== 'connections.js').map((f) => fs.readFileSync(path.join(ROOT, 'server', f), 'utf8')).join('\n');
const pageText = fs.readFileSync(path.join(ROOT, 'public', 'connections.js'), 'utf8');

let n = 0;
let failed = 0;
const test = async (name, fn) => { try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); } };
const work = tempBase('check-connections');
const servers = [];

// The whole answer, field by field: nothing in it may be anything but these. `own`: the addresses it may hold.
const FIELDS = ['address', 'id', 'missing', 'problem', 'settings', 'state'];
const NAME = /^[A-Z][A-Z0-9_]+( or [A-Z][A-Z0-9_]+)*$/;
const codes = (text) => [...text.matchAll(/^ {2}'([a-z-]+)': '/gm)].map((m) => m[1]);
const PROBLEMS = codes(pageText.slice(pageText.indexOf('const PROBLEMS'), pageText.indexOf('const RESTART')));
function plain(answer, own) {
  assert.deepEqual(Object.keys(answer), ['connections']);
  for (const c of answer.connections) {
    assert.deepEqual(Object.keys(c).sort(), FIELDS, `${c.id}: its fields`);
    assert.ok(pageText.includes(`case '${c.id}': return {`), `the page has words for ${c.id}`);
    assert.ok(['on', 'half', 'broken', 'off'].includes(c.state), `${c.id}: ${c.state}`);
    assert.ok(c.problem === '' || PROBLEMS.includes(c.problem), `the page has a sentence for ${c.problem}`);
    for (const s of c.settings) { assert.match(s, NAME); assert.match(serverText, new RegExp(`\\b${s}\\b`), `the server reads ${s}`); }
    for (const m of c.missing) { assert.match(m, NAME); for (const s of m.split(' or ')) assert.ok(c.settings.includes(s), `${c.id}: ${s} is one of its settings`); }
    assert.ok(c.address === '' || own.includes(c.address), `${c.id}: ${c.address} is not an address of this server`);
    if (c.state === 'half' || c.state === 'broken') assert.ok(c.missing.length || c.problem, `${c.id}: says why`);
    else assert.ok(!c.missing.length && !c.problem, `${c.id}: nothing to say`);
  }
}
const byId = (answer) => Object.fromEntries(answer.connections.map((c) => [c.id, c]));
const states = (answer) => Object.fromEntries(answer.connections.map((c) => [c.id, c.state]));

// --- part 1: the pieces -----------------------------------------------------------------------------------------------------
const ADDRESSES = { google: 'https://a.example/g', github: 'https://a.example/h', billing: 'https://a.example/b' };
const FACTS = { call: false, callAddressOk: true, google: false, github: { configured: false, state: 'off' }, agents: false, setupAgents: false, runner: { mode: 'auto', uploadedMayRun: false }, ai: 'off', guestDoor: false, agreements: [], mfa: false, billing: false };
const view = (env = {}, facts = {}, hosted = false) => {
  const answer = connectionsView({ env, hosted, facts: { ...FACTS, ...facts }, addresses: ADDRESSES });
  plain(answer, Object.values(ADDRESSES));
  return byId(answer);
};

await test('with nothing set, nothing is set up, and a server of one environment has the guest door where one with several has billing', () => {
  for (const hosted of [false, true]) {
    const all = view({}, {}, hosted);
    for (const c of Object.values(all)) assert.equal(c.state, 'off', c.id);
    assert.deepEqual([Boolean(all.guests), Boolean(all.billing)], [!hosted, hosted]);
  }
});

await test('half set names what is missing', () => {
  const all = view({ LIVEKIT_API_KEY: 'v', GOOGLE_CLIENT_SECRET: 'v', GOOGLE_CLIENT_ID: '  ', ISSUES_GITHUB_APP_CLIENT_ID: 'v' });
  assert.deepEqual([all.call.state, all.call.missing], ['half', ['LIVEKIT_HOST', 'LIVEKIT_API_SECRET']]);
  assert.deepEqual([all.google.state, all.google.missing], ['half', ['GOOGLE_CLIENT_ID']], 'a blank value is none');
  assert.deepEqual([all.github.state, all.github.missing], ['half', ['ISSUES_GITHUB_APP_CLIENT_SECRET', 'ISSUES_GITHUB_APP_KEY_FILE or ISSUES_GITHUB_APP_KEY']]);
});

await test('all set and not working says why, and a wrong value is pointed out', () => {
  const LK = { LIVEKIT_HOST: 'v', LIVEKIT_API_KEY: 'v', LIVEKIT_API_SECRET: 'v' };
  assert.equal(view(LK, { call: true }).call.state, 'on');
  assert.deepEqual([view(LK, { call: true, callAddressOk: false }).call.state, view(LK, { call: true, callAddressOk: false }).call.problem], ['half', 'call-address']);
  const GH = { ISSUES_GITHUB_APP_CLIENT_ID: 'v', ISSUES_GITHUB_APP_CLIENT_SECRET: 'v', ISSUES_GITHUB_APP_KEY: 'v' };
  const gh = (github, env = GH) => { const c = view(env, { github }).github; return [c.state, c.problem]; };
  assert.deepEqual(gh({ configured: true, state: 'unchecked' }), ['on', '']);
  assert.deepEqual(gh({ configured: true, state: 'working' }), ['on', '']);
  assert.deepEqual(gh({ configured: true, state: 'broken' }), ['broken', 'github-refused']);
  assert.deepEqual(gh({ configured: false, state: 'broken' }), ['broken', 'github-key']);
  assert.deepEqual(gh({ configured: false, state: 'broken' }, { ...GH, ISSUES_GITHUB_APP_KEY_FILE: 'v' }), ['half', 'github-two-keys']);
  const flags = view({ AGENT_TOKENS: 'yes', AGENT_SETUP: 'true', ENABLE_GUEST_DOOR: 'false' });
  assert.deepEqual([flags.agents.problem, flags['setup-agents'].problem, flags.guests.state], ['not-true', 'needs-agents', 'off']);
  assert.deepEqual(['on', 'module-off', 'key-unreadable', 'off'].map((ai) => view({}, { ai }).ai.state), ['on', 'half', 'broken', 'off']);
  assert.deepEqual([{ mode: 'namespace', uploadedMayRun: true }, { mode: 'namespace', uploadedMayRun: false }, { mode: 'auto', uploadedMayRun: false }].map((runner) => view({}, { runner })['uploaded-actions'].state), ['on', 'half', 'off']);
});

await test('the terms, privacy and the beta NDA each say for themselves whether they are set up', () => {
  const ids = ['agreement-terms', 'agreement-privacy', 'agreement-nda'];
  const all = view({}, { agreements: ['privacy'] });
  assert.deepEqual(ids.map((id) => [all[id].state, ...all[id].settings]), [['off', 'TERMS_FILE'], ['on', 'PRIVACY_FILE'], ['off', 'NDA_FILE']]);
  assert.deepEqual(Object.keys(all).filter((id) => id.startsWith('agreement')), ids, 'in the order people read them');
});

// --- part 2: real servers ---------------------------------------------------------------------------------------------------
// Each setting's made-up value, looked for in the answer as it is and as it could be written in JSON, an address or base64.
const canary = (name) => `canary-${name.toLowerCase().replace(/_/g, '-')}-${crypto.randomBytes(6).toString('hex')}`;
const keyFile = path.join(work, `${canary('key-file')}.pem`);
fs.writeFileSync(keyFile, crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } }).privateKey);
const terms = path.join(work, `${canary('terms')}.md`);
const TERMS = canary('terms-text');
fs.writeFileSync(terms, TERMS);
const SECRETS = Object.fromEntries(['LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'ISSUES_GITHUB_APP_CLIENT_ID', 'ISSUES_GITHUB_APP_CLIENT_SECRET', 'BILLING_SECRET'].map((k) => [k, canary(k)]));
const FULL = { ...SECRETS, LIVEKIT_HOST: `${canary('host')}.example.com`, LIVEKIT_API_URL: `https://${canary('api')}.example.com`, ISSUES_GITHUB_APP_KEY_FILE: keyFile, AGENT_TOKENS: 'true', AGENT_SETUP: 'true', ENABLE_GUEST_DOOR: 'true', NDA_FILE: terms, CONTACT_EMAIL: `${canary('mail')}@example.com`, ACTION_RUNNER_NETWORK: 'namespace' };
// Set, and each wrong in its own way.
const WRONG = { ...SECRETS, LIVEKIT_HOST: `https://${canary('host')}.example.com/`, GOOGLE_CLIENT_ID: '', ISSUES_GITHUB_APP_KEY: canary('not-a-key'), AGENT_TOKENS: canary('tokens'), AGENT_SETUP: canary('setup'), ENABLE_GUEST_DOOR: canary('door'), ACTION_RUNNER_NETWORK: canary('runner') };
function noValue(text, env, more = []) {
  const keyBody = fs.readFileSync(keyFile, 'utf8').split('\n')[1];
  const values = [...Object.entries(env).filter(([, v]) => !['', 'true', 'false', 'namespace'].includes(v)), ['the key', keyBody], ['the text', TERMS], ['a password', 'testpass1234'], ...more];
  for (const [name, v] of values) {
    for (const form of [v, JSON.stringify(v).slice(1, -1), encodeURIComponent(v), Buffer.from(v).toString('base64').replace(/=+$/, '')]) assert.ok(!text.includes(form), `the value of ${name} is in the answer`);
  }
}
const start = async (name, env) => { const S = await startServer(work, name, env); servers.push(S); return S; };
const login = async (S, who, password, { host, url = '/api/login' } = {}) => {
  const r = await send(S, 'POST', url, { headers: host ? { host } : {}, body: { login: who, password } });
  assert.equal(r.status, 200, `${who} signs in: ${r.text}`);
  return [].concat(r.headers['set-cookie']).map((c) => c.split(';')[0]).join('; ');
};

await test('a server of one environment: its owners and admin read it, nobody else, and no value is in it', async () => {
  const S = await start('single', FULL);
  const get = (cookie, headers = {}) => send(S, 'GET', '/api/connections', { headers: { ...(cookie ? { cookie } : {}), ...headers } });
  const admin = await login(S, 'admin', 'testpass1234');
  const agree = async (cookie) => {
    const docs = (await send(S, 'GET', '/api/agreements', { headers: { cookie } })).json.docs;
    const r = await send(S, 'POST', '/api/agreements/accept', { headers: { cookie }, body: { versions: Object.fromEntries(docs.map((d) => [d.id, d.version])) } });
    assert.ok(r.status < 300, r.text);
  };
  await agree(admin);
  const people = {};
  for (const [who, role] of [['ola', 'owner'], ['mo', 'member'], ['pat', 'member']]) {
    const made = await send(S, 'POST', '/api/users', { headers: { cookie: admin }, body: { login: who, displayName: who, role, password: 'memberpass1234' } });
    assert.equal(made.status, 201, made.text);
    people[who] = { key: made.json.user.key, cookie: await login(S, who, 'memberpass1234') };
    await agree(people[who].cookie);
  }
  const space = await send(S, 'POST', '/api/spaces', { headers: { cookie: admin }, body: { name: 'Studio', members: [people.mo.key, people.pat.key] } });
  assert.equal(space.status, 200, space.text);
  const mod = await send(S, 'PATCH', `/api/users/${people.mo.key}/spaces/${space.json.space.id}`, { headers: { cookie: admin }, body: { level: 'moderator' } });
  assert.equal(mod.status, 200, mod.text);

  // An agent's token, and the stream key, open nothing here.
  assert.equal((await send(S, 'PATCH', '/api/settings', { headers: { cookie: admin }, body: { agents: true } })).status, 200);
  const agent = await send(S, 'POST', '/api/users', { headers: { cookie: people.ola.cookie }, body: { agent: true, displayName: 'Helper' } });
  assert.equal(agent.status, 201, agent.text);
  const made = await send(S, 'POST', `/api/users/${agent.json.user.key}/token`, { headers: { cookie: people.ola.cookie }, body: {} });
  const token = /agt_[A-Za-z0-9_-]+/.exec(made.bytes.toString())?.[0];
  assert.ok(token, `a token: ${made.status} ${made.text}`);
  assert.equal((await send(S, 'GET', '/api/agent/me', { bearer: token })).status, 200, 'the token works');

  for (const [who, r] of [['nobody', await get('')], ['a member', await get(people.pat.cookie)], ['a moderator', await get(people.mo.cookie)], ['an agent', await send(S, 'GET', '/api/connections', { bearer: token })]]) {
    assert.ok([401, 403, 404].includes(r.status), `${who}: ${r.status}`);
    assert.ok(!r.bytes.toString().includes('connections"'), `${who} reads nothing of it`);
  }
  const own = [`http://127.0.0.1:${S.port}/api/google/callback`, `http://127.0.0.1:${S.port}/api/issues-link/back`];
  for (const [who, cookie] of [['the admin', admin], ['an owner', people.ola.cookie]]) {
    const r = await get(cookie, { host: `127.0.0.1:${S.port}` });
    assert.equal(r.status, 200, `${who}: ${r.text}`);
    assert.equal(r.headers['cache-control'], 'no-store');
    plain(r.json, own);
    noValue(r.bytes.toString(), FULL);
    const all = states(r.json);
    for (const id of ['call', 'google', 'github', 'agents', 'setup-agents', 'guests', 'agreement-nda', 'two-step']) assert.equal(all[id], 'on', `${who}: ${id}`);
    assert.deepEqual([all['agreement-terms'], all['agreement-privacy']], ['off', 'off'], 'only the NDA is set');
    assert.equal(all.billing, undefined);
    assert.deepEqual([byId(r.json).google.address, byId(r.json).github.address], own);
  }
  assert.equal((await send(S, 'GET', '/api/host/connections', { headers: { cookie: admin } })).status, 404, 'there is no host console');
});

await test('wrong and half-set values are pointed out, never quoted', async () => {
  const S = await start('wrong', WRONG);
  const r = await send(S, 'GET', '/api/connections', { headers: { cookie: await login(S, 'admin', 'testpass1234'), host: `127.0.0.1:${S.port}` } });
  assert.equal(r.status, 200, r.text);
  plain(r.json, [`http://127.0.0.1:${S.port}/api/google/callback`, `http://127.0.0.1:${S.port}/api/issues-link/back`]);
  noValue(r.bytes.toString(), WRONG);
  const c = byId(r.json);
  assert.deepEqual([c.call.problem, c.google.missing, c.github.problem, c.agents.problem, c['setup-agents'].problem, c.guests.problem], ['call-address', ['GOOGLE_CLIENT_ID'], 'github-key', 'not-true', 'not-true', 'not-true']);
  assert.equal(c['uploaded-actions'].state, 'off');
});

await test('a server with environments: the host admin alone, on the console, and the addresses are the product\'s and the console\'s', async () => {
  const env = { ...FULL, NDA_FILE: '', BASE_DOMAIN: 'localhost', PRODUCT_DOMAIN: 'www.localhost', ADMIN_LOGIN: 'boss', ADMIN_PASSWORD: canary('admin-password') };
  const S = await start('hosted', env);
  const on = (name) => `${name}.localhost:${S.port}`;
  const boss = await login(S, 'boss', env.ADMIN_PASSWORD, { host: on('admin'), url: '/api/host/login' });
  const AI_KEY = canary('ai-key');
  const post = (method, p, body) => send(S, method, p, { headers: { host: on('admin'), cookie: boss }, body });
  const made = await post('POST', '/api/host/environments', { slug: 'acme', name: 'acme', template: 'project', owner: { login: 'olga', password: 'olga-password-1' } });
  assert.equal(made.status, 201, made.text);
  const olga = await login(S, 'olga', 'olga-password-1', { host: on('acme') });
  const read = (host, cookie, p = '/api/host/connections') => send(S, 'GET', p, { headers: { host: on(host), ...(cookie ? { cookie } : {}) } });

  const before = await read('admin', boss);
  assert.equal(before.status, 200, before.text);
  assert.equal(states(before.json).ai, 'off');
  const ai = await post('PUT', '/api/host/ai', { provider: 'openai', key: AI_KEY, model: 'gpt-4.1-mini' });
  assert.equal(ai.status, 200, ai.text);
  const r = await read('admin', boss);
  assert.equal(r.headers['cache-control'], 'no-store');
  const own = [`http://${on('www')}/api/google/callback`, `http://${on('www')}/api/issues-link/back`, `http://${on('admin')}/api/host/billing`];
  plain(r.json, own);
  noValue(r.bytes.toString(), { ...env, BASE_DOMAIN: '', PRODUCT_DOMAIN: '', ADMIN_LOGIN: '' }, [['the AI key', AI_KEY]]);
  const c = byId(r.json);
  assert.deepEqual([c.google.address, c.github.address, c.billing.address], own);
  assert.deepEqual([c.ai.state, c.billing.state, c['agreement-nda'].state, c.guests], ['on', 'on', 'off', undefined]);

  assert.equal((await read('admin', '')).status, 401, 'nobody');
  assert.equal((await read('admin', olga)).status, 401, 'an owner at the console');
  for (const p of ['/api/host/connections', '/api/connections']) {
    for (const cookie of ['', olga, boss]) assert.equal((await read('acme', cookie, p)).status, 404, `${p} at an environment's address`);
    assert.notEqual((await read('www', boss, p)).status, 200, `${p} at the product's address`);
  }
  assert.equal((await read('admin', boss, '/api/connections')).status, 404, 'the console has its own route');
});

for (const S of servers) await S.stop();
fs.rmSync(work, { recursive: true, force: true });
if (failed) { console.error(`check-connections: ${failed} failed, ${n} passed`); process.exit(1); }
console.log(`check-connections: ${n} checks OK`);
