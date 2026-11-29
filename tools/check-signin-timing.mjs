#!/usr/bin/env node
/*
 * check-signin-timing.mjs -- a sign-in costs the same work whether or not its login names an account
 * (documentation/plans/plan-signin-timing.md). In-process, with a real store from buildEnvironment and a real host
 * registry in a throwaway DATA_DIR: every path of signInWithPassword and hostSignIn (server/signin.js), success or
 * refusal, adds exactly one to auth.scryptRuns() (decision 1: the work is counted, not the wall clock). Then the same
 * DATA_DIRs served by a real server: the answers to an unknown login and to a known one with a wrong password are the
 * same (status, body, whether a cookie is set, every header but Date), and a right password still signs in.
 * Not checked here: that the wall-clock times match over a network (done once by hand on a real host).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const auth = require('../server/auth.js');
const { signInWithPassword, hostSignIn } = require('../server/signin.js');
const { buildEnvironment, flushEnvironment } = require('../server/environment.js');
const { HostRegistry } = require('../server/host-registry.js');

let n = 0;
const ADMIN_PASSWORD = 'admin-password-1';
const SAM_PASSWORD = 'sam-password-1';
const quiet = () => {};

// One sign-in, and how many scrypt runs it cost.
function runs(fn) {
  const before = auth.scryptRuns();
  const result = fn();
  return { result, runs: auth.scryptRuns() - before };
}
function once(name, fn, check) {
  const { result, runs: count } = runs(fn);
  assert.equal(count, 1, `${name}: exactly one scrypt run, not ${count}`);
  check(result);
  n += 1;
}

// An environment with every kind of account a sign-in can meet: a member with a password, an owner with none yet, an
// agent, and two with a stored hash that is not a well-formed one.
function seed(store) {
  store.addUser({ login: 'sam', displayName: 'Sam', role: 'member', passwordHash: auth.hashPassword(SAM_PASSWORD) });
  store.addUser({ login: 'olive', displayName: 'Olive', role: 'owner', passwordHash: null });
  store.addUser({ login: 'broken', displayName: 'Broken', role: 'member', passwordHash: 'not-a-hash' });
  store.addUser({ login: 'halfway', displayName: 'Halfway', role: 'member', passwordHash: 'scrypt$abcd' });
  return store.addAgent({ displayName: 'Claude' });
}

// The paths every environment shares, with or without a host registry.
function environmentPaths(label, store, hostRegistry) {
  const signIn = (login, password) => signInWithPassword({ store, hostRegistry, login, password });
  const agentLogin = store.data.users.find((u) => u.agent).login;
  once(`${label}: an unknown login`, () => signIn('nobody-here', 'whatever-1'), (r) => assert.equal(r, null));
  once(`${label}: an empty login`, () => signIn('', 'whatever-1'), (r) => assert.equal(r, null));
  once(`${label}: no login at all`, () => signIn(undefined, ''), (r) => assert.equal(r, null));
  once(`${label}: a login that is not text`, () => signIn({ login: 'sam' }, SAM_PASSWORD), (r) => assert.equal(r, null));
  once(`${label}: an agent's account`, () => signIn(agentLogin, 'whatever-1'), (r) => assert.equal(r, null));
  once(`${label}: an account with no password yet`, () => signIn('olive', 'whatever-1'), (r) => assert.equal(r, null));
  once(`${label}: an account with no password yet, an empty password`, () => signIn('olive', ''), (r) => assert.equal(r, null));
  once(`${label}: a wrong password`, () => signIn('sam', 'wrong-password-1'), (r) => assert.equal(r, null));
  once(`${label}: a malformed stored hash`, () => signIn('broken', 'not-a-hash'), (r) => assert.equal(r, null));
  once(`${label}: a scrypt$ stored value with no hash`, () => signIn('halfway', 'abcd'), (r) => assert.equal(r, null));
  once(`${label}: the right password`, () => signIn('sam', SAM_PASSWORD), (r) => assert.equal(r?.login, 'sam'));
}

const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `check-signin-timing-${name}-`));
const single = tmp('single');
const hosted = tmp('hosted');
try {
  // --- in-process: a single-environment install (no host registry) -------------------------------------------------------
  const one = buildEnvironment(single, { admin: { login: 'admin', password: ADMIN_PASSWORD }, log: quiet });
  one.moduleHooks.stop();
  seed(one.store);
  environmentPaths('single', one.store, null);
  once('single: the admin\'s own password', () => signInWithPassword({ store: one.store, hostRegistry: null, login: 'admin', password: ADMIN_PASSWORD }), (r) => assert.equal(r?.role, 'admin'));
  flushEnvironment(one);

  // --- in-process: a hosted environment, with the host registry ----------------------------------------------------------
  const registry = new HostRegistry(hosted);
  registry.addAdmin({ login: 'admin', passwordHash: auth.hashPassword(ADMIN_PASSWORD) });
  registry.addAdmin({ login: 'sam', passwordHash: auth.hashPassword('host-sam-password-1') }); // a host admin whose login a member here owns
  registry.addAdmin({ login: 'oddadmin', passwordHash: 'not-a-hash' });
  registry.addEnvironment({ slug: 'alpha', name: 'Alpha' });
  const alpha = buildEnvironment(path.join(hosted, 'environments', 'alpha'), { slug: 'alpha', log: quiet, secretsKey: () => Buffer.from(registry.secretsKey, 'hex') });
  alpha.moduleHooks.stop();
  seed(alpha.store);
  environmentPaths('hosted', alpha.store, registry);
  const at = (login, password) => signInWithPassword({ store: alpha.store, hostRegistry: registry, login, password });
  once('hosted: the host admin\'s login, a wrong password, no stand-in yet', () => at('admin', 'wrong-password-1'), (r) => assert.equal(r, null));
  assert.equal(alpha.store.userByLogin('admin'), null, 'a refused host admin sign-in makes no stand-in');
  once('hosted: a host admin whose stored hash is malformed', () => at('oddadmin', 'not-a-hash'), (r) => assert.equal(r, null));
  once('hosted: the host admin\'s login, the right password, makes the stand-in', () => at('admin', ADMIN_PASSWORD), (r) => assert.deepEqual([r?.login, r?.role, r?.hostAdmin, r?.passwordHash], ['admin', 'admin', true, null]));
  once('hosted: the host admin\'s login, a wrong password, with the stand-in', () => at('admin', 'wrong-password-1'), (r) => assert.equal(r, null));
  once('hosted: the host admin\'s login, the right password, with the stand-in', () => at('admin', ADMIN_PASSWORD), (r) => assert.equal(r?.hostAdmin, true));
  once('hosted: a host admin\'s password for a login a member here owns', () => at('sam', 'host-sam-password-1'), (r) => assert.equal(r, null));

  const host = (login, password) => hostSignIn({ hostRegistry: registry, login, password });
  once('host console: an unknown login', () => host('nobody-here', 'whatever-1'), (r) => assert.equal(r, null));
  once('host console: an empty login', () => host('', ''), (r) => assert.equal(r, null));
  once('host console: no login at all', () => host(undefined, ''), (r) => assert.equal(r, null));
  once('host console: a known login, a wrong password', () => host('admin', 'wrong-password-1'), (r) => assert.equal(r, null));
  once('host console: a malformed stored hash', () => host('oddadmin', 'not-a-hash'), (r) => assert.equal(r, null));
  once('host console: the right password', () => host('admin', ADMIN_PASSWORD), (r) => assert.equal(r?.login, 'admin'));
  flushEnvironment(alpha);
} catch (err) {
  fs.rmSync(single, { recursive: true, force: true });
  fs.rmSync(hosted, { recursive: true, force: true });
  throw err;
}

// --- live: the same data served, the answers compared ----------------------------------------------------------------------
async function withServer(dataDir, extraEnv, fn) {
  let out = '';
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, ADMIN_PASSWORD, LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret', ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  try {
    const port = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`the server did not start in time:\n${out}`)), 25000);
      const look = () => { const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
      child.stdout.on('data', look);
      child.stderr.on('data', look);
      child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
    });
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}
// Each sign-in from its own address (the rightmost X-Forwarded-For, the default one trusted proxy), so no limiter is near.
let address = 0;
async function post(base, url, body, headers = {}) {
  address += 1;
  const res = await fetch(base + url, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', accept: 'application/json', 'x-forwarded-for': `192.0.2.${address}`, ...headers }, body: JSON.stringify(body) });
  const text = await res.text();
  const shown = Object.fromEntries([...res.headers].filter(([k]) => k !== 'date' && k !== 'set-cookie'));
  return { status: res.status, text, headers: shown, cookie: res.headers.getSetCookie().length > 0 };
}
// What a refusal answers, every part a caller can see but the date.
function sameAnswer(name, a, b) {
  assert.deepEqual([b.status, b.text, b.cookie, b.headers], [a.status, a.text, a.cookie, a.headers], `${name}: answered the same as an unknown login`);
  n += 1;
}
const REFUSED = { status: 401, text: JSON.stringify({ error: 'wrong username or password' }), cookie: false };
function refused(name, r) {
  assert.deepEqual([r.status, r.text, r.cookie], [REFUSED.status, REFUSED.text, REFUSED.cookie], `${name}: ${r.status} ${r.text}`);
  n += 1;
}

const agentLoginOf = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8')).users.find((u) => u.agent).login;

const singleAgent = agentLoginOf(single);
await withServer(single, {}, async (base) => {
  const login = (body) => post(base, '/api/login', body);
  const unknown = await login({ login: 'nobody-here', password: 'whatever-1' });
  refused('single: an unknown login', unknown);
  for (const [name, body] of [
    ['a known login, a wrong password', { login: 'sam', password: 'wrong-password-1' }],
    ['an account with no password yet', { login: 'olive', password: 'whatever-1' }],
    ['an agent\'s account', { login: singleAgent, password: 'whatever-1' }],
    ['a malformed stored hash', { login: 'broken', password: 'not-a-hash' }],
    ['the admin, a wrong password', { login: 'admin', password: 'wrong-password-1' }],
    ['no login at all', { password: 'whatever-1' }],
  ]) sameAnswer(`single: ${name}`, unknown, await login(body));
  const right = await login({ login: 'sam', password: SAM_PASSWORD });
  assert.deepEqual([right.status, right.cookie, JSON.parse(right.text).user?.login], [200, true, 'sam'], `single: the right password signs in: ${right.text}`);
  n += 1;
});

const hostedAgent = agentLoginOf(path.join(hosted, 'environments', 'alpha'));
await withServer(hosted, { BASE_DOMAIN: 'example.test' }, async (base) => {
  const at = { 'x-forwarded-host': 'alpha.example.test' };
  const consoleHost = { 'x-forwarded-host': 'admin.example.test' };
  const login = (body) => post(base, '/api/login', body, at);
  const unknown = await login({ login: 'nobody-here', password: 'whatever-1' });
  refused('hosted: an unknown login', unknown);
  for (const [name, body] of [
    ['a known login, a wrong password', { login: 'sam', password: 'wrong-password-1' }],
    ['an account with no password yet', { login: 'olive', password: 'whatever-1' }],
    ['an agent\'s account', { login: hostedAgent, password: 'whatever-1' }],
    ['a malformed stored hash', { login: 'broken', password: 'not-a-hash' }],
    ['the host admin\'s login, a wrong password', { login: 'admin', password: 'wrong-password-1' }],
    ['a host admin\'s password for a login a member owns', { login: 'sam', password: 'host-sam-password-1' }],
  ]) sameAnswer(`hosted: ${name}`, unknown, await login(body));
  const right = await login({ login: 'sam', password: SAM_PASSWORD });
  assert.deepEqual([right.status, right.cookie, JSON.parse(right.text).user?.login], [200, true, 'sam'], `hosted: the right password signs in: ${right.text}`);
  n += 1;
  const hostIn = await login({ login: 'admin', password: ADMIN_PASSWORD });
  assert.deepEqual([hostIn.status, hostIn.cookie, JSON.parse(hostIn.text).user?.hostAdmin], [200, true, true], `hosted: the host admin signs in at the environment: ${hostIn.text}`);
  n += 1;

  const hostLogin = (body) => post(base, '/api/host/login', body, consoleHost);
  const hostUnknown = await hostLogin({ login: 'nobody-here', password: 'whatever-1' });
  refused('host console: an unknown login', hostUnknown);
  sameAnswer('host console: a known login, a wrong password', hostUnknown, await hostLogin({ login: 'admin', password: 'wrong-password-1' }));
  sameAnswer('host console: a malformed stored hash', hostUnknown, await hostLogin({ login: 'oddadmin', password: 'not-a-hash' }));
  const hostRight = await hostLogin({ login: 'admin', password: ADMIN_PASSWORD });
  assert.deepEqual([hostRight.status, hostRight.cookie, JSON.parse(hostRight.text).admin?.login], [200, true, 'admin'], `host console: the right password signs in: ${hostRight.text}`);
  n += 1;
});

console.log(`check-signin-timing: ${n} checks passed`);
