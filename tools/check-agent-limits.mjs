#!/usr/bin/env node
/*
 * check-agent-limits.mjs -- agent limits you can set (documentation/plans/plan-agent-limits.md, step 1), in process and
 * against real servers on throwaway DATA_DIRs:
 *   - the eight variables: unset is today's 60, 3,000, 20 and 300 with the ceiling equal to the default; a value that is not
 *     a whole number above 0 is ignored and said once, naming the variable and never the value; every number is held to the
 *     code's bound (300 and 15,000 reads, 100 and 1,500 writes); a default above its ceiling is held to it; per minute above
 *     per day is held to per day;
 *   - agentLimitsOf: its own number, else the default, held to the ceiling, per minute to per day; a stored number above a
 *     lowered ceiling is used as the ceiling and the record is not rewritten;
 *   - the stored `limits`: only on an agent's record, only whole numbers up to the bound, no key when nothing is set;
 *   - PATCH /api/users/:key { limits }: owners and the admin, with the Agents switch off too; the plan's refusal sentences,
 *     nothing stored after one; null for a number, a kind and the whole puts each back to the default; an agent's own token
 *     (for itself or another) is 403 and a member and a moderator are refused by requireOwner;
 *   - `me`, the gate (429 with the same sentence and Retry-After at the agent's own number), `agentLimits` in the owner's
 *     settings and `usedToday` on the agent log's first page;
 *   - one server-log line a change: the agent's key and who changed it, never a name, a number or a token;
 *   - a lowered ceiling holds a stored number to it, and the day's count survives the restart;
 *   - hosted (BASE_DOMAIN): one environment's agent's numbers do not change another's;
 *   - the longest lines the gate writes, times the code's bound, stay under the 8 MB a day's file is read back from.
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
const { AgentLog, AGENT_LIMIT_BOUND, readAgentLimits, cleanAgentLimits, agentLimitsOf, changeAgentLimits } = require(path.join(ROOT, 'server', 'agent-log.js'));
const { MAX_READ } = require(path.join(ROOT, 'server', 'server-log.js'));

const CANT = "An agent can't do that.";
const OVER = 'The agent has done as much as it may for now.';
const NOT_WHOLE = 'A limit is a whole number of 1 or more.';
const PERSON = 'Only an agent has limits.';
const CHANGED = "An agent's limits were changed.";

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
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, ...env },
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

function call(server, method, urlPath, { body, cookie, token, host } = {}) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
  const headers = { host: host ? `${host}.localhost:${server.port}` : `127.0.0.1:${server.port}`, accept: 'application/json' };
  if (payload) { headers['content-type'] = 'application/json'; headers['content-length'] = payload.length; }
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
const cookieOf = (res) => [].concat(res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
async function signIn(server, login, password, host) {
  const r = await call(server, 'POST', host === 'admin' ? '/api/host/login' : '/api/login', { body: { login, password }, host });
  assert.equal(r.status, 200, `${login} signs in: ${r.text}`);
  return cookieOf(r);
}
const ok = (r, what, status = 200) => assert.equal(r.status, status, `${what}: ${r.status} ${r.text.slice(0, 300)}`);
const refused = (r, status, error, what) => {
  assert.equal(r.status, status, `${what}: ${r.status} ${r.text.slice(0, 300)}`);
  if (error) assert.equal(r.json?.error, error, `${what}: the sentence`);
};
const numbers = (limits) => [limits.reads.perMinute, limits.reads.perDay, limits.writes.perMinute, limits.writes.perDay];
// An agent's limits as kept: with its person, for all their agents.
const storedLimits = (dir, key) => storedUser(dir, storedUser(dir, key).onBehalfOf).agentLimits;
const storedUser = (dir, key) => JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8')).users.find((u) => u.key === key);
const serverLogLines = (dir) => {
  const folder = path.join(dir, 'server-log');
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(folder, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
};

// --- in process ---------------------------------------------------------------------------------------------------------
const said = (env) => { const lines = []; const limits = readAgentLimits(env, (l) => lines.push(l)); return { limits, lines }; };
const flat = (l) => [l.read.perMinute, l.read.perDay, l.write.perMinute, l.write.perDay];

await test('unset: the default is today\'s numbers and the ceiling is the default, and nothing is said', () => {
  const { limits, lines } = said({});
  assert.deepEqual(flat(limits.default), [60, 3000, 20, 300]);
  assert.deepEqual(flat(limits.most), [60, 3000, 20, 300]);
  assert.deepEqual(lines, []);
  assert.deepEqual(flat(said({ AGENT_READS_PER_MINUTE: '', AGENT_MAX_WRITES_PER_DAY: '  ' }).limits.most), [60, 3000, 20, 300], 'an empty value is unset');
});
await test('a value that is not a whole number above 0 is ignored and said once, naming the variable, never the value', () => {
  for (const bad of ['abc', '0', '-1', '2.5']) {
    const { limits, lines } = said({ AGENT_WRITES_PER_MINUTE: bad, AGENT_MAX_READS_PER_DAY: bad });
    assert.deepEqual(flat(limits.default), [60, 3000, 20, 300], bad);
    assert.deepEqual(flat(limits.most), [60, 3000, 20, 300], bad);
    assert.equal(lines.length, 2, `${bad}: once each`);
    assert.ok(lines.some((l) => l.startsWith('AGENT_WRITES_PER_MINUTE ')) && lines.some((l) => l.startsWith('AGENT_MAX_READS_PER_DAY ')));
    assert.deepEqual(lines.sort(), ['AGENT_MAX_READS_PER_DAY is not a whole number above 0, so it is ignored.', 'AGENT_WRITES_PER_MINUTE is not a whole number above 0, so it is ignored.'], bad);
  }
});
await test('a set default and ceiling apply; the ceiling unset is the set default', () => {
  const { limits } = said({ AGENT_WRITES_PER_MINUTE: '5', AGENT_MAX_WRITES_PER_MINUTE: '40', AGENT_READS_PER_DAY: '2000' });
  assert.deepEqual(flat(limits.default), [60, 2000, 5, 300]);
  assert.deepEqual(flat(limits.most), [60, 2000, 40, 300]);
});
await test('every number is held to the code\'s bound, and that is said', () => {
  assert.deepEqual(AGENT_LIMIT_BOUND, { read: { perMinute: 300, perDay: 15000 }, write: { perMinute: 100, perDay: 1500 } });
  const { limits, lines } = said({ AGENT_MAX_READS_PER_MINUTE: '999', AGENT_MAX_READS_PER_DAY: '99999', AGENT_MAX_WRITES_PER_MINUTE: '101', AGENT_MAX_WRITES_PER_DAY: '1501', AGENT_READS_PER_MINUTE: '400' });
  assert.deepEqual(flat(limits.most), [300, 15000, 100, 1500]);
  assert.deepEqual(flat(limits.default), [300, 3000, 20, 300]);
  assert.equal(lines.length, 5);
  for (const v of ['999', '99999', '101', '1501', '400']) assert.ok(!lines.some((l) => l.includes(v)), `${v} is not said`);
});
await test('a default above its ceiling is held to it; per minute above per day is held to per day', () => {
  const a = said({ AGENT_WRITES_PER_DAY: '500', AGENT_MAX_WRITES_PER_DAY: '200' });
  assert.equal(a.limits.default.write.perDay, 200);
  assert.equal(a.limits.most.write.perDay, 200);
  assert.equal(a.lines.length, 1);
  const b = said({ AGENT_READS_PER_DAY: '30', AGENT_MAX_WRITES_PER_MINUTE: '90', AGENT_MAX_WRITES_PER_DAY: '50', AGENT_WRITES_PER_DAY: '50' });
  assert.deepEqual(flat(b.limits.default), [30, 30, 20, 50]);
  assert.deepEqual(flat(b.limits.most), [30, 30, 50, 50]);
  assert.equal(b.lines.length, 2, b.lines.join('\n'));
});
await test('agentLimitsOf: its own number, else the default, held to the ceiling and per minute to per day', () => {
  const server = said({ AGENT_MAX_WRITES_PER_MINUTE: '40', AGENT_MAX_READS_PER_DAY: '5000' }).limits;
  assert.deepEqual(flat(agentLimitsOf({}, server)), [60, 3000, 20, 300]);
  assert.deepEqual(flat(agentLimitsOf({ limits: { writes: { perMinute: 30 } } }, server)), [60, 3000, 30, 300]);
  assert.deepEqual(flat(agentLimitsOf({ limits: { writes: { perMinute: 90 }, reads: { perDay: 4000 } } }, server)), [60, 4000, 40, 300], 'held to the ceiling');
  assert.deepEqual(flat(agentLimitsOf({ limits: { reads: { perDay: 10 } } }, server)), [10, 10, 20, 300], 'per minute held to per day');
  assert.deepEqual(flat(agentLimitsOf({ limits: { reads: { perMinute: 'x', perDay: -1 } } }, server)), [60, 3000, 20, 300], 'a bad stored number is the default');
});
await test('the stored setting keeps only whole numbers up to the bound, and nothing when nothing is set', () => {
  assert.equal(cleanAgentLimits(null), null);
  assert.equal(cleanAgentLimits({}), null);
  assert.equal(cleanAgentLimits({ reads: {}, writes: { perMinute: 0 } }), null);
  assert.deepEqual(cleanAgentLimits({ reads: { perMinute: 300, perDay: 15001 }, writes: { perDay: 2.5, perMinute: 7 }, other: 1 }), { reads: { perMinute: 300 }, writes: { perMinute: 7 } });
});
await test('changeAgentLimits: the plan\'s sentences, and only the numbers named change', () => {
  const server = said({}).limits;
  assert.equal(changeAgentLimits(null, { reads: { perMinute: 61 } }, server).error, 'Reads a minute can be at most 60 on this server.');
  assert.equal(changeAgentLimits(null, { reads: { perDay: 3001 } }, server).error, 'Reads a day can be at most 3,000 on this server.');
  assert.equal(changeAgentLimits(null, { writes: { perDay: 301 } }, server).error, 'Writes a day can be at most 300 on this server.');
  assert.equal(changeAgentLimits(null, { writes: { perDay: 10 } }, server).error, "Writes a minute can't be more than writes a day.");
  for (const bad of [{ reads: { perMinute: 0 } }, { reads: { perMinute: 2.5 } }, { reads: { perMinute: '5' } }, { reads: { perHour: 5 } }, { other: {} }, { reads: 5 }, [], 5]) {
    assert.equal(changeAgentLimits(null, bad, server).error, NOT_WHOLE, JSON.stringify(bad));
  }
  const stored = { reads: { perMinute: 30, perDay: 100 }, writes: { perDay: 50 } };
  assert.deepEqual(changeAgentLimits(stored, { writes: { perMinute: 5 } }, server), { error: null, next: { reads: { perMinute: 30, perDay: 100 }, writes: { perMinute: 5, perDay: 50 } } });
  assert.deepEqual(changeAgentLimits(stored, { reads: { perDay: null } }, server).next, { reads: { perMinute: 30 }, writes: { perDay: 50 } });
  assert.deepEqual(changeAgentLimits(stored, { reads: null }, server).next, { writes: { perDay: 50 } });
  assert.equal(changeAgentLimits(stored, null, server).next, null);
  assert.equal(changeAgentLimits({ writes: { perDay: 50 } }, { writes: null }, server).next, null, 'nothing left is no key');
});
await test('the longest lines the gate writes, times the code\'s bound, stay under the 8 MB a day\'s file is read back from', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-agent-limits-lines-'));
  try {
    const log = new AgentLog(dir);
    const file = () => { const d = path.join(dir, 'agent-log', 'abcdefghijklmnop'); return path.join(d, fs.readdirSync(d)[0]); };
    let last = 0;
    const size = (entry) => {
      log.write({ agent: 'abcdefghijklmnop', token: 'x'.repeat(12), address: 'ffff:ffff:ffff:ffff:ffff:ffff:255.255.255.255', space: 's'.repeat(16), module: 'm'.repeat(40), route: `/${'a'.repeat(79)}`, ...entry });
      const now = fs.statSync(file()).size;
      const line = now - last;
      last = now;
      return line;
    };
    // A token's id is 12 characters (server/tokens.js); every other field at the most AgentLog.write keeps.
    const read = size({ method: 'OPTIONS', message: 1000, status: 403, kind: 'read' });
    const write = size({ method: 'PATCH', action: 'a'.repeat(140), request: Number.MAX_SAFE_INTEGER, status: 200, kind: 'write', change: 'renamed,described,icon' });
    const note = size({ method: 'OPTIONS', status: 429, kind: null });
    const day = AGENT_LIMIT_BOUND.read.perDay * read + AGENT_LIMIT_BOUND.write.perDay * write + 2 * 1440 * note;
    assert.ok(day < MAX_READ, `a day at the bound is ${day} bytes (reads ${read}, writes ${write}, notes ${note}), over ${MAX_READ}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// --- a real server ------------------------------------------------------------------------------------------------------
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-agent-limits-'));
const single = path.join(base, 'single');
const onEnv = { ADMIN_PASSWORD: 'admin-password-1', AGENT_TOKENS: 'true' };
// A write the gate counts: an action of no module (refused after it is counted, so nothing runs).
const write = (server, space, token) => call(server, 'POST', `/api/spaces/${space}/action`, { token, body: { action: 'nomodule:nothing', input: {} } });

try {
  let server = await startServer(single, onEnv);
  const admin = await signIn(server, 'admin', 'admin-password-1');
  ok(await call(server, 'PATCH', '/api/settings', { cookie: admin, body: { agents: true } }), 'Agents on');
  const person = async (login, role) => (await call(server, 'POST', '/api/users', { cookie: admin, body: { login, password: `${login}-password-1`, role } })).json.user;
  const mia = await person('mia', 'member');
  const max = await person('max', 'member');
  await person('olga', 'owner');
  // An agent and a person of its own (`of`).
  const agentOf = async (name) => {
    const login = name.toLowerCase().replace(' ', '');
    const boss = await signIn(server, 'admin', 'admin-password-1');
    const { key: of } = (await call(server, 'POST', '/api/users', { cookie: boss, body: { login, password: `${login}-password-1`, role: 'member' } })).json.user;
    const cookie = await signIn(server, login, `${login}-password-1`);
    const a = (await call(server, 'POST', '/api/users', { cookie, body: { agent: true, displayName: name } })).json.user;
    const t = (await call(server, 'POST', `/api/users/${a.key}/token`, { cookie })).json.token;
    return { key: a.key, token: t, of, cookie };
  };
  const one = await agentOf('Busy One');
  const two = await agentOf('Small Two');
  const camp = (await call(server, 'POST', '/api/spaces', { cookie: admin, body: { name: 'Camp', members: [one.of, one.key, two.of, two.key, mia.key, max.key] } })).json.space.id;
  // An agent is put in a space by its own person (a members list adds nobody's).
  for (const a of [one, two]) ok(await call(server, 'PATCH', `/api/users/${a.key}/spaces/${camp}`, { cookie: a.cookie, body: { member: true } }), 'its person adds it');
  ok(await call(server, 'PATCH', `/api/users/${max.key}/spaces/${camp}`, { cookie: admin, body: { permissions: { moderator: true } } }), 'Max moderates Camp');
  const miaCookie = await signIn(server, 'mia', 'mia-password-1');
  const maxCookie = await signIn(server, 'max', 'max-password-1');
  const olga = await signIn(server, 'olga', 'olga-password-1');
  const me = async (a) => (await call(server, 'GET', '/api/agent/me', { token: a.token })).json.limits;

  await test('unset: me answers 60, 3,000, 20 and 300, the settings carry the same default and ceiling, and nothing is said', async () => {
    assert.deepEqual(numbers(await me(one)), [60, 3000, 20, 300]);
    const s = (await call(server, 'GET', '/api/settings', { cookie: admin })).json.settings;
    assert.deepEqual(s.agentLimits, { default: { reads: { perMinute: 60, perDay: 3000 }, writes: { perMinute: 20, perDay: 300 } }, most: { reads: { perMinute: 60, perDay: 3000 }, writes: { perMinute: 20, perDay: 300 } } });
    assert.ok(!/AGENT_(MAX_)?(READS|WRITES)_PER/.test(server.out), 'no start-up line about the limits');
    assert.equal(storedLimits(single, one.key), undefined, 'no limits key');
    assert.equal((await call(server, 'GET', `/api/users/${one.key}`, { cookie: admin })).json.user.limits, undefined);
  });

  await test('an owner lowers one agent: the record, me and the gate follow at once, 429 with the same sentence and Retry-After', async () => {
    const r = await call(server, 'PATCH', `/api/users/${two.key}`, { cookie: olga, body: { limits: { writes: { perMinute: 5 } } } });
    ok(r, 'an owner sets it');
    assert.deepEqual(r.json.user.limits, { writes: { perMinute: 5 } }, 'the answer carries the stored numbers only');
    assert.deepEqual(storedLimits(single, two.key), { writes: { perMinute: 5 } });
    assert.deepEqual(numbers(await me(two)), [60, 3000, 5, 300]);
    assert.deepEqual(numbers(await me(one)), [60, 3000, 20, 300], 'the other agent keeps the default');
    for (let i = 0; i < 5; i += 1) assert.notEqual((await write(server, camp, two.token)).status, 429, `write ${i + 1}`);
    const over = await write(server, camp, two.token);
    refused(over, 429, OVER, 'the 6th write');
    const wait = Number(over.headers['retry-after']);
    assert.ok(wait >= 1 && wait <= 60, `Retry-After ${over.headers['retry-after']}`);
    assert.equal((await me(two)).writes.usedToday, 5);
  });

  await test('the agent log\'s first page says what it used today; a later page does not', async () => {
    const first = await call(server, 'GET', `/api/users/${two.key}/agent-log`, { cookie: admin });
    ok(first, 'the first page');
    assert.deepEqual(first.json.usedToday, { reads: (await me(two)).reads.usedToday - 1, writes: 5, files: { fileBytes: 25 * 1024 * 1024, perDay: 20, usedToday: 0, bytesPerDay: 200 * 1024 * 1024, bytesToday: 0 } }); // an ordinary agent's files too (plan-agent-vault.md, step 3)
    const later = await call(server, 'GET', `/api/users/${two.key}/agent-log?before=${encodeURIComponent(new Date().toISOString())}`, { cookie: admin });
    ok(later, 'a later page');
    assert.equal(later.json.usedToday, undefined);
  });

  await test('refusals: a person, not a whole number, above the ceiling, per minute above per day; nothing is stored', async () => {
    const kept = () => JSON.stringify([storedUser(single, two.key), storedUser(single, two.of)]);
    const before = kept();
    const patch = (key, limits) => call(server, 'PATCH', `/api/users/${key}`, { cookie: admin, body: { limits } });
    refused(await patch(mia.key, { reads: { perDay: 10 } }), 400, PERSON, 'a person');
    refused(await patch(mia.key, null), 400, PERSON, 'a person, null');
    assert.equal(storedUser(single, mia.key).limits ?? storedUser(single, mia.key).agentLimits, undefined, 'a person never carries it');
    refused(await patch(two.key, { writes: { perMinute: 0 } }), 400, NOT_WHOLE, '0');
    refused(await patch(two.key, { writes: { perMinute: 2.5 } }), 400, NOT_WHOLE, 'a fraction');
    refused(await patch(two.key, { writes: { perMinute: -1 } }), 400, NOT_WHOLE, 'negative');
    refused(await patch(two.key, { writes: { perMinute: '4' } }), 400, NOT_WHOLE, 'a string');
    refused(await patch(two.key, { writes: { perHour: 4 } }), 400, NOT_WHOLE, 'an unknown key');
    refused(await patch(two.key, { hours: {} }), 400, NOT_WHOLE, 'an unknown kind');
    refused(await patch(two.key, { reads: { perMinute: 61 } }), 400, 'Reads a minute can be at most 60 on this server.', 'above the ceiling');
    refused(await patch(two.key, { writes: { perDay: 301 } }), 400, 'Writes a day can be at most 300 on this server.', 'above the ceiling, a day');
    refused(await patch(two.key, { reads: { perDay: 30 } }), 400, "Reads a minute can't be more than reads a day.", 'per minute above per day');
    refused(await patch(two.key, { writes: { perDay: 4 } }), 400, "Writes a minute can't be more than writes a day.", 'per minute above per day, writes');
    refused(await call(server, 'PATCH', `/api/users/${two.key}`, { cookie: admin, body: { displayName: 'Renamed', limits: { reads: { perMinute: 0 } } } }), 400, NOT_WHOLE, 'with another field');
    assert.equal(kept(), before, 'nothing changed');
  });

  await test('an agent can\'t set its own or another\'s (403); a member and a moderator are refused', async () => {
    const kept = () => JSON.stringify([one.key, one.of, two.key, two.of].map((k) => storedUser(single, k)));
    const before = kept();
    refused(await call(server, 'PATCH', `/api/users/${two.key}`, { token: two.token, body: { limits: { writes: { perMinute: 20 } } } }), 403, CANT, 'its own');
    refused(await call(server, 'PATCH', `/api/users/${one.key}`, { token: two.token, body: { limits: { writes: { perMinute: 1 } } } }), 403, CANT, 'another agent\'s');
    refused(await call(server, 'PATCH', `/api/users/${two.key}`, { cookie: miaCookie, body: { limits: null } }), 404, 'no such user', 'a member, someone else\'s agent');
    refused(await call(server, 'PATCH', `/api/users/${two.key}`, { cookie: maxCookie, body: { limits: null } }), 404, 'no such user', 'a moderator, someone else\'s agent');
    assert.equal(kept(), before, 'nothing changed');
  });

  await test('null for a number, a kind and the whole puts each back to the default; no key is left', async () => {
    const patch = async (limits) => { const r = await call(server, 'PATCH', `/api/users/${one.key}`, { cookie: admin, body: { limits } }); ok(r, JSON.stringify(limits)); return r.json.user.limits; };
    assert.deepEqual(await patch({ reads: { perMinute: 40, perDay: 2000 }, writes: { perDay: 200 } }), { reads: { perMinute: 40, perDay: 2000 }, writes: { perDay: 200 } });
    assert.deepEqual(numbers(await me(one)), [40, 2000, 20, 200]);
    assert.deepEqual(await patch({ reads: { perMinute: null } }), { reads: { perDay: 2000 }, writes: { perDay: 200 } });
    assert.deepEqual(await patch({ writes: null }), { reads: { perDay: 2000 } });
    assert.equal(await patch(null), undefined);
    assert.equal(storedLimits(single, one.key), undefined, 'no limits key');
    assert.deepEqual(numbers(await me(one)), [60, 3000, 20, 300]);
  });

  await test('one person\'s agents share the limits and the day', async () => {
    const cookie = await signIn(server, 'busyone', 'busyone-password-1');
    const a = (await call(server, 'POST', '/api/users', { cookie, body: { agent: true, displayName: 'Second' } })).json.user;
    const second = { key: a.key, token: (await call(server, 'POST', `/api/users/${a.key}/token`, { cookie })).json.token };
    const used = (await me(one)).reads.usedToday;
    assert.equal((await me(second)).reads.usedToday, used + 1);
    ok(await call(server, 'DELETE', `/api/users/${a.key}`, { cookie }), 'deleted');
    assert.equal((await me(one)).reads.usedToday, used + 2, 'its calls stay counted');
  });

  await test('one server-log line a change: the agent\'s key and who, never a name, a number or a token', async () => {
    const lines = serverLogLines(single).filter((l) => l.reason === CHANGED);
    // two set by Olga; one set and three changes by the admin (a refusal and a no-op write none).
    assert.equal(lines.length, 5, JSON.stringify(lines));
    const olgaKey = (await call(server, 'GET', '/api/users', { cookie: admin })).json.users.find((u) => u.login === 'olga').key;
    assert.equal(lines.filter((l) => l.detail === `Agent ${two.key}.`).length, 1);
    assert.equal(lines.find((l) => l.detail === `Agent ${two.key}.`).who, olgaKey);
    for (const l of lines) {
      assert.equal(l.area, 'server');
      assert.equal(l.level, 'info');
      const text = JSON.stringify(l);
      for (const word of ['Busy One', 'Small Two', one.token, two.token, '2000', '"5"']) assert.ok(!text.includes(word), `${word} in ${text}`);
      assert.deepEqual([l.method, l.route, l.addr, l.status], [null, null, null, null]);
    }
    assert.ok(server.out.includes(`Agent ${two.key}.`), 'the container output has it too');
  });

  await test('setting limits works with the Agents switch off', async () => {
    ok(await call(server, 'PATCH', '/api/settings', { cookie: admin, body: { agents: false } }), 'Agents off');
    ok(await call(server, 'PATCH', `/api/users/${one.key}`, { cookie: admin, body: { limits: { reads: { perMinute: 10 } } } }), 'set with the switch off');
    assert.deepEqual(storedLimits(single, one.key), { reads: { perMinute: 10 } });
    ok(await call(server, 'PATCH', `/api/users/${one.key}`, { cookie: admin, body: { limits: null } }), 'back');
    ok(await call(server, 'PATCH', '/api/settings', { cookie: admin, body: { agents: true } }), 'Agents on');
  });
  await server.stop();

  // --- a set default and ceiling, and a ceiling lowered after a number was set ------------------------------------------
  server = await startServer(single, { ...onEnv, AGENT_WRITES_PER_MINUTE: '5', AGENT_MAX_WRITES_PER_MINUTE: '40', AGENT_READS_PER_DAY: 'abc', AGENT_MAX_READS_PER_MINUTE: '999' });
  let owner = await signIn(server, 'admin', 'admin-password-1');
  await test('set in the environment: the default and the ceiling apply; a bad value and one above the bound are said, without the value', async () => {
    assert.match(server.out, /AGENT_READS_PER_DAY is not a whole number above 0, so it is ignored\./);
    assert.match(server.out, /AGENT_MAX_READS_PER_MINUTE is above the most this server allows \(300\), so 300 is used\./);
    assert.ok(!server.out.includes('abc') && !server.out.includes('999'), 'never the value');
    const startLines = serverLogLines(single).filter((l) => l.area === 'startup' && /^AGENT_(MAX_)?(READS|WRITES)_PER/.test(l.reason || ''));
    assert.deepEqual(startLines.map((l) => l.reason).sort(), ['AGENT_MAX_READS_PER_MINUTE is above the most this server allows (300), so 300 is used.', 'AGENT_READS_PER_DAY is not a whole number above 0, so it is ignored.'], 'once each in the start-up log');
    const s = (await call(server, 'GET', '/api/settings', { cookie: owner })).json.settings.agentLimits;
    assert.deepEqual([numbers(s.default), numbers(s.most)], [[60, 3000, 5, 300], [300, 3000, 40, 300]]);
    assert.deepEqual(numbers(await me(one)), [60, 3000, 5, 300]);
    for (let i = 0; i < 5; i += 1) assert.notEqual((await write(server, camp, one.token)).status, 429, `write ${i + 1}`);
    refused(await write(server, camp, one.token), 429, OVER, 'the 6th write at the default');
  });
  const three = await agentOf('Three');
  ok(await call(server, 'PATCH', `/api/spaces/${camp}`, { cookie: owner, body: { members: [one.of, one.key, two.of, two.key, three.of, mia.key, max.key] } }), 'Three\'s person joins');
  ok(await call(server, 'PATCH', `/api/users/${three.key}/spaces/${camp}`, { cookie: three.cookie, body: { member: true } }), 'Three joins');
  await test('an agent set to 30 under a ceiling of 40 is refused on the 31st write', async () => {
    refused(await call(server, 'PATCH', `/api/users/${three.key}`, { cookie: owner, body: { limits: { writes: { perMinute: 41 } } } }), 400, 'Writes a minute can be at most 40 on this server.', '41');
    ok(await call(server, 'PATCH', `/api/users/${three.key}`, { cookie: owner, body: { limits: { writes: { perMinute: 30 } } } }), '30');
    assert.equal((await me(three)).writes.perMinute, 30);
    for (let i = 0; i < 30; i += 1) assert.notEqual((await write(server, camp, three.token)).status, 429, `write ${i + 1}`);
    refused(await write(server, camp, three.token), 429, OVER, 'the 31st write');
  });
  await server.stop();

  server = await startServer(single, { ...onEnv, AGENT_MAX_WRITES_PER_MINUTE: '10' });
  owner = await signIn(server, 'admin', 'admin-password-1');
  await test('a lowered ceiling holds a stored number to it, without rewriting the record; the day\'s count survives the restart', async () => {
    assert.deepEqual(storedLimits(single, three.key), { writes: { perMinute: 30 } }, 'kept as stored');
    const limits = await me(three);
    assert.equal(limits.writes.perMinute, 10, 'used as the ceiling');
    assert.equal(limits.writes.usedToday, 30, 'the day\'s writes were read back');
    assert.deepEqual((await call(server, 'GET', `/api/users/${three.key}`, { cookie: owner })).json.user.limits, { writes: { perMinute: 30 } }, 'the page sees what is stored');
    for (let i = 0; i < 10; i += 1) assert.notEqual((await write(server, camp, three.token)).status, 429, `write ${i + 1}`);
    refused(await write(server, camp, three.token), 429, OVER, 'the 11th write');
    assert.deepEqual(storedLimits(single, three.key), { writes: { perMinute: 30 } }, 'still not rewritten');
  });
  await test('lowering below what it used today refuses at once, until the next day', async () => {
    ok(await call(server, 'PATCH', `/api/users/${three.key}`, { cookie: owner, body: { limits: { writes: { perMinute: 5, perDay: 20 } } } }), 'lowered');
    const over = await write(server, camp, three.token);
    refused(over, 429, OVER, 'over the day');
    assert.ok(Number(over.headers['retry-after']) > 60 || new Date().getUTCHours() === 23, 'until the next day');
  });
  await server.stop();

  // --- hosted -------------------------------------------------------------------------------------------------------------
  const hosted = path.join(base, 'hosted');
  server = await startServer(hosted, { BASE_DOMAIN: 'localhost', ADMIN_LOGIN: 'boss', ADMIN_PASSWORD: 'host-password-1', AGENT_TOKENS: 'true' });
  const host = await signIn(server, 'boss', 'host-password-1', 'admin');
  for (const slug of ['acme', 'beta']) {
    ok(await call(server, 'POST', '/api/host/environments', { host: 'admin', cookie: host, body: { slug, name: slug, template: 'project', owner: { login: 'owner', password: 'owner-password-1' } } }), `${slug} made`, 201);
  }
  await test('hosted: one environment\'s agent\'s numbers do not change another\'s', async () => {
    const made = {};
    for (const slug of ['acme', 'beta']) {
      const cookie = await signIn(server, 'owner', 'owner-password-1', slug);
      ok(await call(server, 'PATCH', '/api/settings', { host: slug, cookie, body: { agents: true } }), `${slug} Agents on`);
      const a = (await call(server, 'POST', '/api/users', { host: slug, cookie, body: { agent: true } })).json.user;
      const token = (await call(server, 'POST', `/api/users/${a.key}/token`, { host: slug, cookie })).json.token;
      made[slug] = { key: a.key, token, cookie };
    }
    ok(await call(server, 'PATCH', `/api/users/${made.acme.key}`, { host: 'acme', cookie: made.acme.cookie, body: { limits: { reads: { perMinute: 7 } } } }), 'acme lowers its agent');
    const at = async (slug) => numbers((await call(server, 'GET', '/api/agent/me', { host: slug, token: made[slug].token })).json.limits);
    assert.deepEqual(await at('acme'), [7, 3000, 20, 300]);
    assert.deepEqual(await at('beta'), [60, 3000, 20, 300]);
  });
  await server.stop();
} catch (err) {
  failed += 1;
  console.error(`FAIL setting up\n${err.stack || err}`);
} finally {
  for (const s of servers) await s.stop();
  fs.rmSync(base, { recursive: true, force: true });
}

if (failed) {
  console.error(`check-agent-limits: ${failed} failed, ${n} passed`);
  process.exit(1);
}
console.log(`check-agent-limits: ${n} passed`);
