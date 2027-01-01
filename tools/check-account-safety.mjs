#!/usr/bin/env node
/*
 * check-account-safety.mjs -- what an account's sign-in, sessions and second step hold to (server/auth.js, server/store.js,
 * server/host-registry.js and the routes in server/index.js):
 *   the counts of wrong passwords and codes: only a finished sign-in clears them, and only that account's own; the host
 *     admin's login has one count across every environment and the console; an account tried from many addresses is slowed
 *     and never refused;
 *   a session that ended stays ended whatever is changed afterwards, and so does a remembered browser; an account nothing
 *     was changed on keeps its sessions;
 *   a remembered browser's cookie is no session, and signing out keeps it: the next sign-in there skips the code;
 *   the host admin's password and second step end its sessions inside environments;
 *   replacing a second step asks for the password or a code, a half-finished set-up is no second step, and a demo account
 *     can't turn one on.
 * The servers are live, on throwaway data; nothing here needs a call service.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const require = createRequire(import.meta.url);
const auth = require('../server/auth.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PASSWORD = 'right-password-1';
const only = process.argv[2] || ''; // a part of a case's name: runs that one alone
let n = 0;
let failed = 0;
async function test(name, fn) {
  if (only && !name.includes(only)) return;
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n  ${err.message}`); }
}

// --- the pieces on their own -----------------------------------------------------------------------------------------------
await test('a count: one account\'s sign-in takes back its own failures and no others', () => {
  const lim = new auth.LoginLimiter(3, 60000);
  lim.fail('ip', 'boss'); lim.fail('ip', 'boss'); lim.fail('ip', 'me');
  assert.equal(lim.blocked('ip'), true);
  lim.clear('ip', 'me');
  assert.equal(lim.blocked('ip'), false);
  lim.fail('ip', 'boss');
  assert.equal(lim.blocked('ip'), true, 'the two at boss were kept');
  lim.clear('ip', 'boss');
  assert.equal(lim.hits.size, 0, 'nothing is kept once nothing is counted');
});
await test('a slowdown: nothing at first, then doubling to a bound, over after a quiet while, and bounded in memory', () => {
  const real = Date.now;
  let now = real();
  Date.now = () => now;
  try {
    const slow = new auth.SlowDown(3, 8000, 60000);
    const waits = [];
    for (let i = 0; i < 9; i += 1) { waits.push(slow.wait('a')); slow.fail('a'); }
    assert.deepEqual(waits, [0, 0, 0, 1000, 2000, 4000, 8000, 8000, 8000]);
    assert.equal(slow.wait('b'), 0);
    now += 50000; slow.fail('a'); now += 50000;
    assert.equal(slow.wait('a'), 8000, 'the quiet is counted from the last one');
    now += 20000;
    assert.equal(slow.wait('a'), 0);
    for (let i = 0; i < 12000; i += 1) slow.fail(`k${i}`);
    assert.ok(slow.hits.size <= 10000, `${slow.hits.size}`);
  } finally { Date.now = real; }
});

// --- the servers -----------------------------------------------------------------------------------------------------------
const servers = [];
async function start(dataDir, extra = {}) {
  let out = '';
  if (!extra.BASE_DOMAIN) plainData(dataDir);
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, ADMIN_LOGIN: 'boss', ADMIN_PASSWORD: PASSWORD, LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret', ...extra },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`the server did not start in time:\n${out}`)), 25000);
    const look = (d) => { out += d; const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', look);
    child.stderr.on('data', look);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
  const server = {
    base: `http://127.0.0.1:${port}`,
    output: () => out,
    stop: () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); }),
  };
  servers.push(server);
  return server;
}
let address = 0;
const fresh = () => { address += 1; return `192.0.${2 + Math.floor(address / 250)}.${1 + (address % 250)}`; };
// One request; from an address of its own unless `from` names one. `cookies`: name to value.
async function call(server, method, url, { body, cookies, bearer, from = fresh(), host } = {}) {
  const began = Date.now();
  const res = await fetch(server.base + url, {
    method,
    redirect: 'manual',
    headers: {
      accept: 'application/json', 'x-forwarded-for': from,
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(host ? { 'x-forwarded-host': `${host}.example.test` } : {}),
      ...(cookies ? { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
      ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* a page or a redirect */ }
  const set = {};
  for (const line of res.headers.getSetCookie()) { const [pair] = line.split(';'); const eq = pair.indexOf('='); set[pair.slice(0, eq)] = pair.slice(eq + 1); }
  return { status: res.status, json, text, set, took: Date.now() - began };
}
const temp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `${name}-`));
const dirs = [];
const S = auth.COOKIE;
const T = auth.TRUST_COOKIE;
const H = auth.HOST_COOKIE;

const single = temp('account-safety');
dirs.push(single);
let server = await start(single);
const login = (who, opts = {}) => call(server, 'POST', '/api/login', { body: { login: who, password: opts.password || PASSWORD }, ...opts });
const me = async (session, by = 'cookie') => (await call(server, 'GET', '/api/me', by === 'cookie' ? { cookies: { [S]: session } } : { bearer: session })).status;
const boss = (await login('boss')).set[S];
const asBoss = (method, url, body) => call(server, method, url, { body, cookies: { [S]: boss } });
async function person(name) {
  const made = await asBoss('POST', '/api/users', { login: name, displayName: name, password: PASSWORD });
  assert.equal(made.status, 201, made.text);
  const session = (await login(name)).set[S];
  return { name, key: made.json.user.key, session };
}
// Turns two-step on; answers the new session, the secret and the recovery codes.
async function twoStep(session, proof, paths = '/api/me', cookie = S, opts = {}) {
  const started = await call(server, 'POST', `${paths}/mfa/start`, { cookies: { [cookie]: session }, body: proof || {}, ...opts });
  assert.equal(started.status, 200, started.text);
  const done = await call(server, 'POST', `${paths}/mfa/enable`, { cookies: { [cookie]: session }, body: { code: auth.totpCode(started.json.secret) }, ...opts });
  assert.equal(done.status, 200, done.text);
  return { session: done.set[cookie], secret: started.json.secret, recovery: done.json.recoveryCodes };
}
// The next code: the one just used to confirm is spent.
const nextCode = (secret) => auth.totpCode(secret, Date.now() + 30000);

await test('counts: wrong passwords at one account are not cleared by signing in as another', async () => {
  await person('ann');
  const from = fresh();
  const seen = [];
  for (let i = 0; i < 9; i += 1) seen.push((await login('boss', { password: 'wrong-password-1', from })).status);
  assert.equal((await login('ann', { from })).status, 200);
  for (let i = 0; i < 2; i += 1) seen.push((await login('boss', { password: 'wrong-password-1', from })).status);
  assert.deepEqual(seen, [...Array(10).fill(401), 429]);
  assert.equal((await login('ann', { from: fresh() })).status, 200, 'another address signs in');
  // The same when the guesses are spread over several logins.
  const spread = fresh();
  for (let i = 0; i < 9; i += 1) assert.equal((await login(`someone${i}`, { from: spread })).status, 401);
  assert.equal((await login('ann', { from: spread })).status, 200);
  assert.deepEqual([(await login('someone10', { from: spread })).status, (await login('someone11', { from: spread })).status], [401, 429]);
});
await test('counts: a right password that still owes a code clears nothing, and a finished sign-in clears its own', async () => {
  const p = await person('bea');
  const two = await twoStep(p.session);
  const from = fresh();
  const step = async (code) => call(server, 'POST', '/api/login/verify', { body: { pending: (await login('bea', { from })).json.pending, code }, from });
  for (let i = 0; i < 2; i += 1) assert.equal((await step('000000')).status, 401);
  assert.equal((await step(nextCode(two.secret))).status, 200, 'the right code');
  const seen = [];
  const pending = (await login('bea', { from })).json.pending;
  for (let i = 0; i < 9; i += 1) { seen.push((await call(server, 'POST', '/api/login/verify', { body: { pending, code: '000000' }, from })).status); }
  assert.deepEqual(seen, Array(9).fill(401), 'its own count began again');
  assert.equal((await login('bea', { from })).status, 200);
  assert.equal((await call(server, 'POST', '/api/login/verify', { body: { pending, code: '000000' }, from })).status, 401, 'the tenth');
  assert.equal((await login('bea', { from })).status, 429, 'the right password did not clear the nine before it');
});
await test('counts: an account tried from many addresses is slowed and still signs in; another is not slowed', async () => {
  await person('cal');
  await person('dot');
  const took = [];
  for (let i = 0; i < 11; i += 1) { const r = await login('cal', { password: 'wrong-password-1' }); assert.equal(r.status, 401); took.push(r.took); }
  assert.ok(took.slice(0, 10).every((ms) => ms < 900), `the first ten are not slowed: ${took}`);
  assert.ok(took[10] >= 950, `the eleventh waited: ${took}`);
  const right = await login('cal');
  assert.equal(right.status, 200, 'the right password is never refused');
  assert.ok(right.took >= 1900, `and waited its turn: ${right.took}`);
  assert.ok((await login('dot')).took < 900, 'another account is not slowed');
});
await test('counts: tries sent together from one address are counted one by one, also while they wait', async () => {
  await person('eve');
  for (let i = 0; i < 10; i += 1) await login('eve', { password: 'wrong-password-1' });
  const from = fresh();
  const all = await Promise.all(Array.from({ length: 15 }, () => login('eve', { password: 'wrong-password-1', from })));
  assert.deepEqual(all.map((r) => r.status).sort(), [...Array(10).fill(401), ...Array(5).fill(429)]);
});

await test('sessions: every one that ended stays ended through two-step on, reset, on again, the link made and off, and a new password', async () => {
  const p = await person('fay');
  const ended = [];
  const end = (...values) => ended.push(...values.filter(Boolean));
  const dead = async (when) => { for (const [i, v] of ended.entries()) { assert.equal(await me(v), 401, `${when}: session ${i + 1}`); } };
  end(p.session);
  let two = await twoStep(p.session);
  await dead('two-step on');
  const passed = await call(server, 'POST', '/api/login/verify', { body: { pending: (await login('fay')).json.pending, code: nextCode(two.secret), remember: true } });
  const trust = passed.set[T];
  assert.ok(trust);
  assert.equal(await me(passed.set[S]), 200);
  assert.ok((await login('fay', { cookies: { [T]: trust } })).json.user, 'the remembered browser skips the code');
  assert.equal((await asBoss('DELETE', `/api/users/${p.key}/mfa`)).status, 200);
  end(two.session, passed.set[S]);
  await dead('reset');
  const again = (await login('fay')).set[S];
  assert.equal(await me(again), 200);
  two = await twoStep(again);
  end(again);
  await dead('on again');
  assert.equal((await login('fay', { cookies: { [T]: trust } })).json.mfaRequired, true, 'the browser remembered before the reset is asked for a code');
  assert.equal((await call(server, 'POST', '/api/me/mfa/disable', { cookies: { [S]: two.session }, body: { code: two.recovery[0] } })).status, 200);
  end(two.session);
  await dead('turned off');
  const plain = (await login('fay')).set[S];
  assert.equal((await asBoss('POST', `/api/users/${p.key}/link`)).status, 200);
  end(plain);
  await dead('a personal link');
  const linked = (await login('fay')).set[S];
  assert.equal((await asBoss('DELETE', `/api/users/${p.key}/link`)).status, 200);
  end(linked);
  await dead('the link off');
  const last = (await login('fay')).set[S];
  assert.equal((await asBoss('PATCH', `/api/users/${p.key}`, { password: 'another-password-1' })).status, 200);
  end(last);
  await dead('a new password');
});
await test('remembered browser: its cookie is no session, by cookie or by bearer, and signing out keeps it', async () => {
  const p = await person('gus');
  const two = await twoStep(p.session);
  const passed = await call(server, 'POST', '/api/login/verify', { body: { pending: (await login('gus')).json.pending, code: nextCode(two.secret), remember: true } });
  const [session, trust] = [passed.set[S], passed.set[T]];
  assert.deepEqual([await me(session), await me(session, 'bearer')], [200, 200]);
  assert.deepEqual([await me(trust), await me(trust, 'bearer')], [401, 401]);
  assert.equal((await login('gus', { cookies: { [T]: session } })).json.mfaRequired, true, 'and a session is no remembered browser');
  for (const [method, url] of [['POST', '/api/logout'], ['GET', '/logout']]) {
    const out = await call(server, method, url, { cookies: { [S]: session, [T]: trust } });
    assert.deepEqual([out.set[S], out.set[T]], ['', undefined], `${method} ${url} clears the session alone`);
  }
  assert.ok((await login('gus', { cookies: { [T]: trust } })).json.user, 'the next sign-in there skips the code');
});

await test('replacing a second step asks for the password or a code, and counts the wrong ones', async () => {
  const p = await person('hal');
  const two = await twoStep(p.session);
  const start = (body, opts = {}) => call(server, 'POST', '/api/me/mfa/start', { cookies: { [S]: two.session }, body, ...opts });
  const bare = await start({});
  assert.deepEqual([bare.status, bare.json], [403, { error: 'Enter your password, or a code from your authenticator app, to replace two-step sign-in.' }]);
  assert.equal((await start({ password: 'wrong-password-1' })).status, 401);
  assert.equal((await start({ code: '000000' })).status, 401);
  assert.equal((await call(server, 'POST', '/api/me/mfa/enable', { cookies: { [S]: two.session }, body: { code: '000000' } })).status, 400, 'nothing was started');
  assert.equal((await start({ code: nextCode(two.secret) })).status, 200, 'a code from the app');
  const replaced = await twoStep(two.session, { password: PASSWORD });
  assert.notEqual(replaced.secret, two.secret);
  assert.equal(await me(two.session), 401, 'replacing it ends the earlier sessions');
  assert.equal(await me(replaced.session), 200);
  const other = await twoStep((await person('hob')).session);
  for (const [session, url] of [[replaced.session, '/api/me/mfa/start'], [other.session, '/api/me/mfa/disable']]) {
    const from = fresh();
    const seen = [];
    for (let i = 0; i < 11; i += 1) seen.push((await call(server, 'POST', url, { cookies: { [S]: session }, body: { code: '000000' }, from })).status);
    assert.deepEqual(seen, [...Array(10).fill(401), 429], url);
  }
});
await test('a set-up that was begun and not finished is no second step', async () => {
  const p = await person('ivy');
  assert.equal((await call(server, 'POST', '/api/me/mfa/start', { cookies: { [S]: p.session }, body: {} })).status, 200);
  const again = await login('ivy');
  assert.ok(again.json.user, `no code is asked: ${again.text}`);
  assert.equal(again.json.user.mfaEnrolled, false);
  const seen = await call(server, 'GET', '/api/me', { cookies: { [S]: again.set[S] } });
  assert.equal(seen.json.mfaEnrolled, false);
  assert.equal(await me(p.session), 200, 'and it signed nobody out');
  assert.equal((await call(server, 'POST', '/api/me/mfa/disable', { cookies: { [S]: p.session }, body: { code: '000000' } })).status, 400, 'there is none to turn off');
  await twoStep(again.set[S]); // begun afresh, with nothing asked first
});
await test('where a second step is required: an unfinished set-up starts again, and an old set-up step never replaces a factor', async () => {
  await person('jon');
  assert.equal((await asBoss('PATCH', '/api/settings', { mfaRequired: true })).status, 200);
  try {
    const first = (await login('jon')).json;
    assert.deepEqual([first.mfaRequired, first.enrol], [true, true]);
    assert.equal((await call(server, 'POST', '/api/me/mfa/start', { body: { pending: first.pending } })).status, 200);
    const second = (await login('jon')).json;
    assert.deepEqual([second.mfaRequired, second.enrol], [true, true], 'still asked to set one up, not for a code');
    const started = await call(server, 'POST', '/api/me/mfa/start', { body: { pending: second.pending } });
    assert.equal((await call(server, 'POST', '/api/me/mfa/enable', { body: { pending: second.pending, code: auth.totpCode(started.json.secret) } })).status, 200);
    for (const url of ['/api/me/mfa/start', '/api/me/mfa/enable']) assert.equal((await call(server, 'POST', url, { body: { pending: first.pending, code: '000000', password: PASSWORD } })).status, 401, url);
  } finally { await asBoss('PATCH', '/api/settings', { mfaRequired: false }); }
});
await test('a demo account can\'t turn a second step on, signed in or from a set-up step', async () => {
  const made = await asBoss('POST', '/api/users', { login: 'lou', displayName: 'Lou', password: PASSWORD, demo: true });
  assert.equal(made.status, 201, made.text);
  const session = (await login('lou')).set[S];
  const refused = [403, { error: 'Two-step sign-in can\'t be turned on for a demo account.' }];
  const both = async (opts) => { for (const url of ['/api/me/mfa/start', '/api/me/mfa/enable']) { const r = await call(server, 'POST', url, opts); assert.deepEqual([r.status, r.json], refused, url); } };
  await both({ cookies: { [S]: session }, body: { code: '000000' } });
  assert.equal((await asBoss('PATCH', '/api/settings', { mfaRequired: true })).status, 200);
  try { await both({ body: { pending: (await login('lou')).json.pending, code: '000000' } }); } finally { await asBoss('PATCH', '/api/settings', { mfaRequired: false }); }
  assert.ok((await login('lou')).json.user, 'it still signs in on the password');
});
await test('an account nothing was changed on keeps the sessions it had', async () => {
  const p = await person('kim');
  await server.stop();
  const app = JSON.parse(fs.readFileSync(path.join(single, 'app.json'), 'utf8'));
  const stored = app.users.find((u) => u.key === p.key);
  assert.equal(stored.signOut, undefined, 'no mark until something changes');
  // The value as it was made before there was a mark, written out here on its own.
  const stamp = crypto.createHash('sha256').update(`${stored.passwordHash}||0`).digest('hex').slice(0, 16);
  const payload = Buffer.from(JSON.stringify({ u: p.key, s: stamp, t: Date.now() - 86400000 })).toString('base64url');
  const before = `${payload}.${crypto.createHmac('sha256', app.secrets.session).update(payload).digest('base64url')}`;
  server = await start(single);
  assert.equal(await me(before), 200);
  assert.equal(await me(p.session), 200);
});
await server.stop();

// --- hosted: the host admin -----------------------------------------------------------------------------------------------
const hosted = temp('account-safety-host');
dirs.push(hosted);
const hostedEnv = { BASE_DOMAIN: 'example.test', TRUST_PROXY_HOPS: '1' }; // the host name arrives as a proxy's
server = await start(hosted, hostedEnv);
const consoleIn = (opts = {}) => call(server, 'POST', '/api/host/login', { host: 'admin', body: { login: opts.who || 'boss', password: opts.password || PASSWORD }, from: opts.from, cookies: opts.cookies });
const envIn = (slug, opts = {}) => call(server, 'POST', '/api/login', { host: slug, body: { login: opts.who || 'boss', password: opts.password || PASSWORD }, from: opts.from, cookies: opts.cookies });
const meAt = async (slug, session) => (await call(server, 'GET', '/api/me', { host: slug, cookies: { [S]: session } })).status;
const console1 = (await consoleIn()).set[H];
const asHost = (method, url, body, session = console1) => call(server, method, url, { host: 'admin', body, cookies: { [H]: session } });
for (const slug of ['one', 'two']) {
  const made = await asHost('POST', '/api/host/environments', { slug, name: slug, template: 'project', owner: { login: 'owner', password: PASSWORD } });
  assert.equal(made.status, 201, made.text);
}

await test('hosted: wrong passwords at the host admin\'s login are one count across the environments and the console', async () => {
  const from = fresh();
  const wrong = { password: 'wrong-password-1', from };
  const seen = [];
  for (let i = 0; i < 4; i += 1) seen.push((await envIn('one', wrong)).status);
  assert.equal((await envIn('one', { who: 'owner', from })).status, 200, 'an account of one\'s own, in between');
  for (let i = 0; i < 3; i += 1) seen.push((await envIn('two', wrong)).status);
  for (let i = 0; i < 3; i += 1) seen.push((await consoleIn(wrong)).status);
  assert.deepEqual(seen, Array(10).fill(401));
  assert.deepEqual([(await envIn('one', wrong)).status, (await envIn('two', wrong)).status, (await consoleIn(wrong)).status], [429, 429, 429]);
  assert.equal((await envIn('two', { who: 'owner', from })).status, 200, 'other accounts there are not held up');
});
await test('hosted: an account of the same name in an environment never clears the host admin\'s count', async () => {
  // "twin" is a second host admin, and an ordinary account in one environment.
  assert.equal((await asHost('POST', '/api/host/admins', { login: 'twin', password: PASSWORD })).status, 201);
  const owner = (await envIn('one', { who: 'owner' })).set[S];
  const made = await call(server, 'POST', '/api/users', { host: 'one', cookies: { [S]: owner }, body: { login: 'twin', displayName: 'Tess', password: 'other-password-1' } });
  assert.equal(made.status, 201, made.text);
  const from = fresh();
  const wrong = { who: 'twin', password: 'wrong-password-1', from };
  for (let i = 0; i < 9; i += 1) assert.equal((await consoleIn(wrong)).status, 401);
  assert.equal((await envIn('one', { who: 'twin', password: 'other-password-1', from })).status, 200);
  assert.deepEqual([(await envIn('two', wrong)).status, (await envIn('two', wrong)).status], [401, 429]);
});
await test('console: a right password that still owes a code clears nothing, and its codes are counted', async () => {
  assert.equal((await asHost('POST', '/api/host/admins', { login: 'second', password: PASSWORD })).status, 201);
  const session = (await consoleIn({ who: 'second' })).set[H];
  assert.equal((await asHost('POST', '/api/host/me/mfa/start', {}, session)).status, 200);
  assert.ok((await consoleIn({ who: 'second' })).json.admin, 'an unfinished set-up asks for no code');
  assert.ok((await envIn('one', { who: 'second' })).json.user, 'nor at an environment');
  const two = await twoStep(session, null, '/api/host/me', H, { host: 'admin' });
  const from = fresh();
  const seen = [];
  for (let i = 0; i < 10; i += 1) {
    const owed = await consoleIn({ who: 'second', from });
    seen.push((await call(server, 'POST', '/api/host/login/verify', { host: 'admin', body: { pending: owed.json.pending, code: '000000' }, from })).status);
  }
  assert.deepEqual(seen, Array(10).fill(401));
  assert.equal((await consoleIn({ who: 'second', from })).status, 429);
  // Replacing it asks who is asking, as it does for anyone else.
  assert.equal((await asHost('POST', '/api/host/me/mfa/start', {}, two.session)).status, 403);
  assert.equal((await asHost('POST', '/api/host/me/mfa/start', { password: 'wrong-password-1' }, two.session)).status, 401);
  await twoStep(two.session, { password: PASSWORD }, '/api/host/me', H, { host: 'admin' });
});
await test('console: a remembered browser is no session there, and signing out keeps it', async () => {
  assert.equal((await asHost('POST', '/api/host/admins', { login: 'third', password: PASSWORD })).status, 201);
  const two = await twoStep((await consoleIn({ who: 'third' })).set[H], null, '/api/host/me', H, { host: 'admin' });
  const passed = await call(server, 'POST', '/api/host/login/verify', { host: 'admin', body: { pending: (await consoleIn({ who: 'third' })).json.pending, code: nextCode(two.secret), remember: true } });
  const trust = passed.set[T];
  assert.ok(trust, passed.text);
  assert.ok((await consoleIn({ who: 'third', cookies: { [T]: trust } })).json.admin, 'it skips the code');
  assert.equal((await asHost('GET', '/api/host/me', undefined, trust)).status, 401);
  const out = await call(server, 'POST', '/api/host/logout', { host: 'admin', cookies: { [H]: passed.set[H], [T]: trust } });
  assert.deepEqual([out.set[H], out.set[T]], ['', undefined]);
});
await test('hosted: the host admin\'s second step and password end its sessions inside environments, for good', async () => {
  const before = (await envIn('one')).set[S];
  assert.equal(await meAt('one', before), 200);
  const two = await twoStep(console1, null, '/api/host/me', H, { host: 'admin' });
  assert.equal(await meAt('one', before), 401, 'two-step on');
  const passed = await call(server, 'POST', '/api/login/verify', { host: 'one', body: { pending: (await envIn('one')).json.pending, code: nextCode(two.secret), remember: true } });
  assert.equal(passed.status, 200, passed.text);
  const during = passed.set[S];
  assert.equal(await meAt('one', during), 200);
  assert.ok((await envIn('one', { cookies: { [T]: passed.set[T] } })).json.user, 'a remembered browser works for it');
  assert.equal(await meAt('one', passed.set[T]), 401, 'and is no session');
  const off = await asHost('POST', '/api/host/me/mfa/disable', { code: two.recovery[0] }, two.session);
  assert.equal(off.status, 200, off.text);
  assert.deepEqual([await meAt('one', before), await meAt('one', during)], [401, 401], 'two-step off');
  const plain = (await envIn('one')).set[S];
  assert.equal(await meAt('one', plain), 200);
  await server.stop();
  server = await start(hosted, { ...hostedEnv });
  assert.equal(await meAt('one', plain), 200, 'a restart with the same password ends nothing');
  await server.stop();
  server = await start(hosted, { ...hostedEnv, ADMIN_PASSWORD: 'changed-password-1' });
  assert.deepEqual([await meAt('one', plain), await meAt('one', before)], [401, 401], 'a new password');
});
await test('hosted: a host admin removed and added again under the same login does not get the old sessions back', async () => {
  const boss2 = (await consoleIn({ password: 'changed-password-1' })).set[H];
  const made = await asHost('POST', '/api/host/admins', { login: 'later', password: PASSWORD }, boss2);
  assert.equal(made.status, 201, made.text);
  const old = (await envIn('one', { who: 'later' })).set[S];
  assert.equal(await meAt('one', old), 200);
  const key = (await asHost('GET', '/api/host/settings', undefined, boss2)).json.hostAdmins.find((a) => a.login === 'later').key;
  assert.equal((await asHost('DELETE', `/api/host/admins/${key}`, undefined, boss2)).status, 200);
  assert.equal(await meAt('one', old), 401);
  assert.equal((await asHost('POST', '/api/host/admins', { login: 'later', password: PASSWORD }, boss2)).status, 201);
  assert.equal(await meAt('one', old), 401);
});

for (const s of servers) { await s.stop(); if (/TypeError|ReferenceError/.test(s.output())) { failed += 1; console.error(`FAIL the server's output has an error:\n${s.output()}`); } }
for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
if (failed) { console.error(`check-account-safety: ${failed} failed, ${n} passed`); process.exit(1); }
console.log(`check-account-safety: ${n} cases passed`);
