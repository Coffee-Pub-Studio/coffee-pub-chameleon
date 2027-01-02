#!/usr/bin/env node
/*
 * check-age.mjs -- a birth date and the one gate (documentation/plans/plan-minors.md, step 1; server/age.js). Real servers on
 * throwaway data folders.
 *   - the rule: the day before 13 and 18 and the day itself, 29 February, the time zone, what is no date;
 *   - nothing set on a single install (and a value that is neither true nor false): no new route, field, cookie or stored key, and a date sent is not kept;
 *   - the question alone (a hosted server, or ASK_BIRTH_DATE=true): sign-up, an invite and both guest forms refuse under 13 and keep no
 *     date of anyone's; 13 and over comes in as before, and an account an owner makes is asked at its first sign-in
 *     (under 13 closes it, and an owner can put a slip right), any older one is not;
 *   - a new environment at the product host: the same question for its owner, and nothing is made for anyone refused;
 *   - PARENT_CONSENT=true, every way in: sign-up, an invite, an account an owner makes, a personal link, the cookie and the bearer session, an agent's
 *     token, a guest link, the guest door, a calendar address, the access key's list, a restored copy and a demo mark. Under 13 makes no
 *     account and leaves nothing behind; 13 to 17 is held; no date is asked;
 *   - every route of tools/route-table.json refuses someone held, closed or not asked yet, but the named few;
 *   - an owner's correction: what it asks, what it ends, what is written; the date in nobody's answer but its person's, and in no log or copy.
 * A real call can't be checked here (no LiveKit): that the call service drops someone held is not.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const age = require(path.join(ROOT, 'server', 'age.js'));
const exporter = require(path.join(ROOT, 'server', 'environment-export.js'));
const PASSWORD = 'check-age-password-1';
const HTML = { accept: 'text/html' };

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`check-age: ${name}: ${err.stack || err.message}`); }
};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'check-age-'));
// Someone who turned `years` half a year ago or so; never near a birthday.
const bornAgo = (years) => new Date(Date.now() - (years * 365.25 + 180) * 86400000).toISOString().slice(0, 10);
const AGE = { child: bornAgo(11), teen: bornAgo(15), adult: bornAgo(30) };

// --- the rule -------------------------------------------------------------------------------------------------------
await test('the day before 13 and 18 and the day itself', () => {
  for (const [born, today, want] of [
    ['2010-06-15', '2023-06-14', 'closed'], ['2010-06-15', '2023-06-15', 'minor'], ['2010-06-15', '2028-06-14', 'minor'], ['2010-06-15', '2028-06-15', 'adult'],
    ['2010-01-01', '2022-12-31', 'closed'], ['2010-12-31', '2023-12-30', 'closed'],
    ['2012-02-29', '2025-02-28', 'closed'], ['2012-02-29', '2025-03-01', 'minor'], ['2012-02-29', '2030-02-28', 'minor'], ['2012-02-29', '2030-03-01', 'adult'],
    ['2011-02-28', '2024-02-28', 'minor'], ['2011-03-01', '2024-02-29', 'closed'],
  ]) assert.equal(age.standingOf(born, today), want, `${born} on ${today}`);
  assert.equal(age.dayIn('Pacific/Auckland', Date.parse('2026-06-14T13:00:00Z')), '2026-06-15', 'the day is the zone\'s');
  assert.equal(age.dayIn('America/Los_Angeles', Date.parse('2026-06-15T03:00:00Z')), '2026-06-14');
});
await test('what is no birth date, and who is never asked', () => {
  for (const bad of [undefined, null, '', 20100615, '2010-6-15', '2010-02-30', '2011-02-29', '2010-06-15T00:00', ' 2010-06-15', ['2010-06-15'], {}, '2026-01-02', '1906-01-01', '0000-01-01']) assert.equal(age.cleanBorn(bad, '2026-01-01'), null, JSON.stringify(bad));
  assert.equal(age.cleanBorn('2026-01-01', '2026-01-01'), '2026-01-01');
  for (const who of [{ hostAdmin: true }, { agent: true }, { demo: true }]) assert.equal(age.standing({ ...who, born: '2020-01-01' }, '2026-01-01'), 'adult');
  assert.equal(age.standing({}, '2026-01-01'), 'unknown');
  assert.equal(age.standing({ ageClosed: '2026-01-01T00:00:00.000Z', born: '1980-01-01' }, '2026-01-01'), 'closed');
});
await test('an owner\'s copy has no birth date, and a restored one brings none', () => {
  const user = { key: 'abcd1234', login: 'ana', role: 'member', born: '2010-06-15', ageClosed: '2026-01-01T00:00:00.000Z' };
  const copy = exporter.exportApp({ users: [user] }).users[0];
  assert.ok(!('born' in copy) && copy.ageClosed, 'the closing goes along, the date does not');
  const app = [['app.json', Buffer.from(JSON.stringify({ users: [user] }))]];
  const read = (opts) => JSON.parse(exporter.restoreEntries(app, opts)[0][1].toString()).users[0];
  assert.ok(!('born' in read({})) && read({}).ageClosed);
  assert.equal(read({ backup: true }).born, '2010-06-15', 'the host\'s own backup keeps it');
});

// --- the servers ----------------------------------------------------------------------------------------------------
async function startServer(dataDir, env) {
  if (!env.BASE_DOMAIN && !env.TEMPLATE) plainData(dataDir);
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT, env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: os.tmpdir(), PORT: '0', DATA_DIR: dataDir, ADMIN_PASSWORD: PASSWORD, ENABLE_GUEST_DOOR: 'true', GUEST_DOOR_PER_ADDRESS: '500', AGENT_TOKENS: 'true', AGENT_SETUP: 'true', ...env }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${out}`)); }, 25000);
    child.stdout.on('data', () => { const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } });
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
  return { port, output: () => out, stop: () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); }) };
}
let server = null;
let ip = 0;
const nextIp = () => { ip += 1; return `198.51.${100 + Math.floor(ip / 250)}.${1 + (ip % 250)}`; };
function call(method, urlPath, { body, cookie, bearer, headers = {}, host = null, raw = null, type = 'application/json' } = {}) {
  const payload = raw || (body === undefined ? null : Buffer.from(JSON.stringify(body)));
  const h = { host: host === null ? `127.0.0.1:${server.port}` : `${host ? `${host}.` : ''}localhost:${server.port}`, accept: 'application/json', 'x-forwarded-for': nextIp(), ...headers };
  if (payload) { h['content-type'] = type; h['content-length'] = payload.length; }
  if (cookie) h.cookie = cookie;
  if (bearer) h.authorization = `Bearer ${bearer}`;
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: urlPath, headers: h }, (res) => {
      const chunks = [];
      const streaming = /text\/event-stream/.test(res.headers['content-type'] || '');
      let over = false;
      const done = () => {
        if (over) return;
        over = true;
        const bytes = Buffer.concat(chunks);
        let json = null;
        try { json = JSON.parse(bytes.toString('utf8')); } catch { /* a page */ }
        const jar = {};
        for (const c of [].concat(res.headers['set-cookie'] || [])) { const [pair] = c.split(';'); jar[pair.slice(0, pair.indexOf('='))] = pair.slice(pair.indexOf('=') + 1); }
        resolve({ status: res.statusCode, headers: res.headers, text: bytes.toString('utf8'), bytes, json, jar, streaming });
      };
      res.on('data', (c) => chunks.push(c));
      res.on('end', done);
      if (streaming) setTimeout(() => { done(); req.destroy(); }, 200);
    });
    req.setTimeout(15000, () => req.destroy(new Error(`${method} ${urlPath} did not answer`)));
    req.on('error', (err) => { if (err.code !== 'ECONNRESET') reject(err); });
    if (payload) req.write(payload);
    req.end();
  });
}
// An open stream: { ended } resolves true when the server ends it, false after `ms`.
function openStream(urlPath, cookie, ms = 4000) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.port, path: urlPath, headers: { cookie, accept: 'text/event-stream' } }, (res) => {
      res.resume();
      const ended = new Promise((done) => { res.on('end', () => done(true)); setTimeout(() => { done(false); req.destroy(); }, ms); });
      resolve({ status: res.statusCode, ended });
    });
    req.on('error', () => {});
    req.setTimeout(10000, () => reject(new Error('no stream')));
    req.end();
  });
}
const sessionOf = (r) => `app_session=${r.jar.app_session}`;
async function signIn(login, opts = {}) {
  const r = await call('POST', '/api/login', { body: { login, password: PASSWORD }, ...opts });
  assert.equal(r.status, 200, `sign-in as ${login}: ${r.text}`);
  return { cookie: sessionOf(r), token: r.json.token, key: r.json.user.key, user: r.json.user };
}
const ok = (r, status = 200) => { assert.equal(r.status, status, r.text); return r.json; };
const sign = (login, born, extra = {}) => ({ login, displayName: login, password: PASSWORD, ...(born === undefined ? {} : { born }), ...extra });
const appOf = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8'));
// Every file there, as one text. A module being put in place has a folder that goes again while this reads: what is gone is not on disk.
const readHere = (f) => { try { return fs.statSync(f).isFile() ? fs.readFileSync(f, 'latin1') : ''; } catch (err) { if (err.code === 'ENOENT') return ''; throw err; } };
const filesIn = (dir) => { for (let i = 0; ; i += 1) { try { return fs.readdirSync(dir, { recursive: true }); } catch (err) { if (err.code !== 'ENOENT' || i > 20) throw err; } } };
const allText = (dir, skip = () => false) => filesIn(dir).map((f) => path.join(dir, f)).filter((f) => !skip(f)).map(readHere).join('\n');

const isAsk = (r) => r.status === 403 && r.json?.bornRequired === true && r.json.error === 'Say when you were born first.';
const isHeld = (r) => r.status === 403 && r.json?.held === true && r.json.error === 'You can come in once your parent or guardian agrees.';

// --- off: as before --------------------------------------------------------------------------------------------------
for (const value of ['', 'yes']) {
  const dir = fs.mkdtempSync(path.join(tmp, 'off-'));
  server = await startServer(dir, { ASK_BIRTH_DATE: value, PARENT_CONSENT: value });
  await test(`off (${value || 'not set'}): nobody is asked, a date sent is not kept, and no route, field or cookie is there`, async () => {
    const admin = await signIn('admin');
    ok(await call('PATCH', '/api/settings', { cookie: admin.cookie, body: { allowRegistration: true } }));
    const space = ok(await call('POST', '/api/spaces', { cookie: admin.cookie, body: { name: 'Algebra' } })).space;
    const kid = await call('POST', '/api/register', { body: sign('kid', AGE.child) });
    assert.equal(kid.status, 201, kid.text);
    assert.deepEqual(Object.keys(kid.jar), ['app_session']);
    assert.ok(!('born' in kid.json.user) && !('minor' in kid.json.user));
    assert.equal((await call('GET', '/api/me', { cookie: sessionOf(kid) })).status, 200);
    for (const [method, route, unknown] of [['GET', '/api/me/birth-date', '/api/me/no-such'], ['POST', '/api/me/birth-date', '/api/me/no-such'], ['PUT', `/api/users/${admin.key}/birth-date`, `/api/users/${admin.key}/no-such`]]) {
      for (const cookie of [undefined, admin.cookie]) {
        const [got, base] = [await call(method, route, { cookie, body: { born: AGE.teen } }), await call(method, unknown, { cookie, body: { born: AGE.teen } })];
        assert.equal(got.status, base.status, route);
        assert.equal(got.text.replaceAll(route, unknown), base.text, route);
      }
    }
    const plain = (await call('GET', '/api/branding')).json;
    assert.ok(!('birthDate' in plain) && !('noAccount' in plain));
    const url = ok(await call('POST', `/api/spaces/${space.id}/guest-link`, { cookie: admin.cookie, body: {} })).guestUrl.split('/').pop();
    assert.equal((await call('GET', `/api/presence?guest=${url}`)).status, 200, 'the link alone, as before');
    const guest = await call('POST', '/api/guest-join', { body: { token: url, name: 'Gus' } });
    assert.equal(guest.status, 200);
    assert.deepEqual(Object.keys(guest.jar), []);
    assert.deepEqual(Object.keys(JSON.parse(Buffer.from(guest.json.guest.pass.split('.')[0], 'base64url'))), ['id', 'name', 't', 'v', 'e']);
    const door = await call('POST', '/api/guest-door', { body: { name: 'Gia' } });
    assert.equal(door.status, 201, door.text);
    assert.deepEqual(Object.keys(JSON.parse(Buffer.from(door.jar.guest_session.split('.')[0], 'base64url'))), ['i', 'n', 's', 'v', 'e', 't']);
    ok(await call('POST', '/api/users', { cookie: admin.cookie, body: sign('demo1', undefined, { demo: true }) }), 201);
    assert.ok(!allText(dir).includes(AGE.child), 'the date is nowhere on disk');
    assert.ok(appOf(dir).users.every((u) => !('born' in u) && !('ageClosed' in u)));
    if (value) for (const name of ['ASK_BIRTH_DATE', 'PARENT_CONSENT']) assert.match(server.output(), new RegExp(`${name}=yes is not true or false`));
  });
  await server.stop();
}

// --- the question alone: sign-up, invites and guests ------------------------------------------------------------------
// On a hosted server with nothing set, and on a single install that turns it on. `env`, and how its owner signs in and is asked.
for (const [what, env] of [['hosted, nothing set', { BASE_DOMAIN: 'localhost', ADMIN_LOGIN: 'boss' }], ['single, ASK_BIRTH_DATE=true', { ASK_BIRTH_DATE: 'true' }]]) {
  const dir = fs.mkdtempSync(path.join(tmp, 'ask-'));
  server = await startServer(dir, env);
  const on = env.BASE_DOMAIN ? { host: 'aaa' } : {};
  await test(`${what}: under 13 gets in nowhere and leaves nothing, 13 and over as before, nobody else is asked`, async () => {
    if (env.BASE_DOMAIN) {
      const login = await call('POST', '/api/host/login', { host: 'admin', body: { login: 'boss', password: PASSWORD } });
      const cookie = Object.entries(login.jar).map(([k, v]) => `${k}=${v}`).join('; ');
      ok(await call('POST', '/api/host/environments', { host: 'admin', cookie, body: { slug: 'aaa', name: 'A', template: 'project', plan: { modules: 'all' }, owner: { login: 'olive', displayName: 'Olive', password: PASSWORD } } }), 201);
      ok(await call('PATCH', '/api/host/environments/aaa', { host: 'admin', cookie, body: { guestDoor: true } }));
    }
    const owner = await signIn(env.BASE_DOMAIN ? 'olive' : 'admin', on);
    const as = { ...on, cookie: owner.cookie };
    assert.equal((await call('GET', '/api/me', as)).status, 200, 'an account that is there is not asked');
    ok(await call('PATCH', '/api/settings', { ...as, body: { allowRegistration: true } }));
    const space = ok(await call('POST', '/api/spaces', { ...as, body: { name: 'Algebra' } })).space;
    ok(await call('PATCH', `/api/spaces/${space.id}`, { ...as, body: { entry: 'guests' } }));
    const link = ok(await call('POST', `/api/spaces/${space.id}/guest-link`, { ...as, body: {} })).guestUrl.split('/').pop();
    const brand = ok(await call('GET', '/api/branding', on));
    assert.deepEqual([brand.birthDate, 'noAccount' in brand], ['asked', false]);
    const invite = async () => { const r = await call('POST', '/api/invites', { ...as, body: { spaces: [space.id] } }); assert.ok(r.status < 300, r.text); return new URL(r.json.invite?.url || r.json.url).pathname.split('/').pop(); };
    const ways = [
      ['sign-up', 201, "You can't make an account here.", async (n, born) => call('POST', '/api/register', { ...on, ...n.jar, body: sign(n.name, born) })],
      ['an invite', 201, "You can't make an account here.", async (n, born) => call('POST', `/api/invites/${await invite()}/accept`, { ...on, ...n.jar, body: sign(n.name, born) })],
      ['a guest link', 200, "You can't come in as a guest here.", (n, born) => call('POST', '/api/guest-join', { ...on, ...n.jar, body: { token: link, name: n.name, born } })],
      ['the guest door', 201, "You can't come in as a guest here.", (n, born) => call('POST', '/api/guest-door', { ...on, ...n.jar, body: { name: n.name, born } })],
    ];
    const before = allText(dir);
    for (const [i, [way, yes, no, go]] of ways.entries()) {
      for (const [born, error] of [[undefined, 'Say when you were born.'], ['2011-02-30', 'That is not a date you could be born on.']]) {
        const r = await go({ name: `nodate${i}` }, born);
        assert.deepEqual([r.status, r.json, Object.keys(r.jar)], [400, { error, bornRequired: true }, []], way);
      }
      const kid = await go({ name: `smallone${i}` }, AGE.child);
      assert.deepEqual([kid.status, kid.json, Object.keys(kid.jar)], [403, { error: no, noAccount: true }, ['no_account']], way);
      // Another date from the same browser: the same answer, and every form says it at once.
      const jar = { cookie: `no_account=${kid.jar.no_account}` };
      for (const [other, , said, again] of ways) {
        const r = await again({ name: `smallone${i}`, jar }, AGE.adult);
        assert.deepEqual([r.status, r.json], [403, { error: said, noAccount: true }], `${way}, then ${other}`);
      }
      assert.equal(ok(await call('GET', '/api/branding', { ...on, ...jar })).noAccount, true);
      // Someone who has an account signs in on that browser as ever.
      assert.equal((await call('POST', '/api/login', { ...on, ...jar, body: { login: owner.user.login, password: PASSWORD } })).status, 200);
      for (const [name, born] of [['teen', AGE.teen], ['grown', AGE.adult]]) {
        const r = await go({ name: `${name}${i}` }, born);
        assert.equal(r.status, yes, `${way}, ${name}: ${r.text}`);
        assert.ok(!('no_account' in r.jar) && !r.text.includes('born') && !('minor' in (r.json.user || {})));
        if (i < 2) assert.equal((await call('GET', '/api/me', { ...on, cookie: sessionOf(r) })).status, 200, `${way}: ${name} does not wait`);
        if (i === 3) assert.equal((await call('GET', '/api/guest-door', { ...on, cookie: `guest_session=${r.jar.guest_session}` })).status, 200);
      }
    }
    const made = ok(await call('GET', '/api/users', as)).users;
    assert.ok(made.length >= 4 && made.every((u) => !('born' in u) && !('minor' in u) && !('held' in u)), 'nobody is marked');
    // An account an owner makes: asked at the first sign-in, and nothing else of theirs answers before it.
    const madeBy = async (login, extra = {}) => { const { user } = ok(await call('POST', '/api/users', { ...as, body: sign(login, undefined, extra) }), 201); return { ...(await signIn(login, on)), key: user.key }; };
    const sees = async (key) => ok(await call('GET', '/api/users', as)).users.find((u) => u.key === key);
    const inList = async (key) => (await call('GET', '/api/status', as)).text.includes(key);
    const say = (who, born) => call('POST', '/api/me/birth-date', { ...on, cookie: who.cookie, body: { born } });
    const teen = await madeBy('ownteen');
    const html = { ...on, cookie: teen.cookie, headers: HTML };
    for (const at of ['/api/me', '/api/presence', '/api/spaces']) assert.ok(isAsk(await call('GET', at, { ...on, cookie: teen.cookie })), at);
    const sent = await call('GET', '/profile', html);
    assert.deepEqual([sent.status, sent.headers.location], [302, '/birth-date?next=%2Fprofile']);
    assert.equal((await call('GET', '/birth-date', html)).status, 200);
    assert.equal(ok(await call('GET', '/api/me/birth-date', { ...on, cookie: teen.cookie })).state, 'ask');
    assert.equal((await say(teen, undefined)).status, 400);
    assert.deepEqual(ok(await say(teen, AGE.teen)), { state: 'ok' }, '13 and over comes in');
    assert.equal((await call('GET', '/api/me', { ...on, cookie: teen.cookie })).status, 200);
    assert.equal((await call('GET', '/birth-date?next=/profile', html)).headers.location, '/profile', 'asked once');
    assert.equal((await say(teen, AGE.child)).status, 409);
    // Under 13: closed, nothing deleted; the owner sees why and no date, and can put a slip right.
    const small = await madeBy('ownsmall');
    ok(await call('PATCH', `/api/spaces/${space.id}`, { ...as, body: { members: [...new Set([...ok(await call('GET', `/api/spaces/${space.id}`, as)).space.members, small.key])] } }));
    assert.ok(await inList(small.key));
    assert.deepEqual(ok(await say(small, AGE.child)), { state: 'closed' });
    const shut = await call('GET', '/api/me', { ...on, cookie: small.cookie });
    assert.deepEqual([shut.status, shut.json], [403, { error: 'This account is closed.', held: true }]);
    assert.equal((await call('GET', '/', { ...on, cookie: small.cookie, headers: HTML })).status, 403, 'a page says so, with no way round');
    assert.equal((await call('GET', '/api/me', { ...on, cookie: (await signIn('ownsmall', on)).cookie })).status, 403, 'signing in again too');
    const row = await sees(small.key);
    assert.deepEqual([row.held, 'born' in row, 'minor' in row], ['closed', false, false]);
    assert.ok(!(await inList(small.key)), 'off everyone\'s lists');
    assert.ok(ok(await call('GET', '/api/notifications', as)).notifications.some((x) => x.about?.kind === 'age' && x.title === "ownsmall's account is closed"), 'the owner is told');
    const fix = (who, key, body) => call('PUT', `/api/users/${key}/birth-date`, { ...on, cookie: who, body });
    assert.equal((await fix(teen.cookie, small.key, { born: AGE.adult })).status, 403, 'a member puts nobody right');
    assert.deepEqual([(await fix(owner.cookie, small.key, { born: AGE.child, confirm: true })).status, (await sees(small.key)).held], [200, 'closed']);
    const ask = await fix(owner.cookie, small.key, { born: AGE.teen });
    assert.deepEqual([ask.status, ask.json], [409, { error: 'This opens their account again. Confirm it to go on.', confirm: true }]);
    ok(await fix(owner.cookie, small.key, { born: AGE.teen, confirm: true }));
    assert.equal((await call('GET', '/api/me', { ...on, cookie: (await signIn('ownsmall', on)).cookie })).status, 200, 'and in again');
    assert.ok(ok(await call('GET', `/api/spaces/${space.id}`, as)).space.members.includes(small.key), 'with their place');
    // A demo person is never asked, until someone is given the account: a new login, password or link.
    const host = { ...on, cookie: env.BASE_DOMAIN ? (await signIn('boss', on)).cookie : owner.cookie };
    for (const [login, change] of [['demoa', (k, c) => call('PATCH', `/api/users/${k}`, { ...c, body: { password: PASSWORD } })], ['demob', (k, c) => call('PATCH', `/api/users/${k}`, { ...c, body: { login: 'demobb' } })], ['democ', (k, c) => call('POST', `/api/users/${k}/link`, { ...c, body: {} })]]) {
      const { key } = ok(await call('POST', '/api/users', { ...host, body: sign(login, undefined, { demo: true }) }), 201).user;
      const stored = () => appOf(env.BASE_DOMAIN ? path.join(dir, 'environments', 'aaa') : dir).users.find((u) => u.key === key);
      ok(await call('PATCH', `/api/users/${key}`, { ...as, body: { displayName: `${login} x`, login } }));
      ok(await call('PATCH', `/api/users/${key}`, { ...host, body: { password: PASSWORD, demo: true } })); // a demo load's own
      assert.deepEqual([stored().demo, 'askBorn' in stored()], [true, false], `${login}: still a demo person`);
      if (env.BASE_DOMAIN) assert.equal((await call('PATCH', `/api/users/${key}`, { ...as, body: { password: PASSWORD, demo: true } })).status, 400, 'an owner can\'t keep the mark');
      ok(await change(key, as));
      assert.deepEqual(['demo' in stored(), stored().askBorn], [false, true], login);
      if (login === 'democ') continue;
      const now = await signIn(stored().login, on);
      assert.ok(isAsk(await call('GET', '/api/me', { ...on, cookie: now.cookie })));
      ok(await say(now, AGE.adult));
    }
    // A second owner is closed as anyone is; the last one left is asked again instead, and nothing is kept.
    const second = await madeBy('ownsecond', { role: 'owner' });
    if (env.BASE_DOMAIN) {
      ok(await call('DELETE', `/api/users/${owner.key}`, { ...on, cookie: (await signIn('boss', on)).cookie }));
      const slip = await say(second, AGE.child);
      assert.deepEqual([slip.status, slip.json.error, slip.json.bornRequired, Object.keys(slip.jar)], [400, "Check the date. You are the only owner here, so you can't be kept out.", true, []]);
      assert.deepEqual(ok(await say(second, AGE.adult)), { state: 'ok' });
    } else assert.deepEqual(ok(await say(second, AGE.child)), { state: 'closed' });
    assert.equal((await call('POST', '/api/users', { ...on, cookie: second.cookie, body: sign('owndemo', undefined, { demo: true }) })).status, 403);
    const all = allText(dir) + server.output();
    assert.ok(before.length > 0 && !all.includes('smallone') && !all.includes('nodate'), 'nothing of who was refused is on disk or in the log');
    for (const born of Object.values(AGE)) assert.ok(!all.includes(born), 'and no date of anyone\'s');
    assert.ok(!all.includes('"born"'));
  });
  await server.stop();
}

// --- a new environment's owner, at the product host ------------------------------------------------------------------
for (const full of [false, true]) {
  const dir = fs.mkdtempSync(path.join(tmp, 'signup-'));
  server = await startServer(dir, { BASE_DOMAIN: 'localhost', ADMIN_LOGIN: 'boss', SIGNUP: 'on', ...(full ? { PARENT_CONSENT: 'true' } : {}) });
  await test(`a new environment${full ? ', PARENT_CONSENT=true' : ''}: no date or under 13 makes no environment and no owner${full ? ', nor does 13 to 17' : ', 13 and over as before'}`, async () => {
    const go = (slug, born, opts = {}) => call('POST', '/api/product/signup', { host: '', ...opts, body: { slug, name: 'Camp', template: 'project', owner: { login: `own${slug}`, displayName: `own${slug}` }, born } });
    const filesOf = () => filesIn(dir).filter((f) => f.includes('environments')).sort();
    const before = filesOf();
    for (const [born, error] of [[undefined, 'Say when you were born.'], ['2011-02-30', 'That is not a date you could be born on.']]) {
      const r = await go('nodate', born);
      assert.deepEqual([r.status, r.json, Object.keys(r.jar)], [400, { error, bornRequired: true }, []]);
    }
    const kid = await go('smallone', AGE.child);
    assert.deepEqual([kid.status, kid.json, Object.keys(kid.jar)], [403, { error: "You can't make an account here.", noAccount: true }, ['no_account']]);
    const again = await go('smallone', AGE.adult, { cookie: `no_account=${kid.jar.no_account}` });
    assert.deepEqual([again.status, again.json.noAccount], [403, true], 'another date from the same browser');
    const teen = await go('teen', AGE.teen);
    if (full) assert.deepEqual([teen.status, teen.json, Object.keys(teen.jar)], [403, { error: "You can't make an account here." }, []]);
    else assert.equal(teen.status, 201, teen.text);
    if (full) assert.deepEqual(filesOf(), before, 'no folder is left');
    const grown = await go('grown', AGE.adult);
    assert.equal(grown.status, 201, grown.text);
    const all = allText(dir) + server.output();
    assert.ok(!all.includes('smallone') && !all.includes('nodate') && !all.includes(AGE.child), 'nothing of who was refused');
    const owner = appOf(path.join(dir, 'environments', 'grown')).users.find((u) => u.login === 'owngrown');
    assert.equal(owner.born, full ? AGE.adult : undefined, full ? 'kept with the account' : 'asked and not kept');
  });
  await server.stop();
}

// --- on --------------------------------------------------------------------------------------------------------------
const dir = fs.mkdtempSync(path.join(tmp, 'on-'));
// A call service that is named and not there, so the private call routes answer.
const ON = { LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecretdevsecretdevsecret', LIVEKIT_URL: 'ws://127.0.0.1:9' };
server = await startServer(dir, ON);
// Accounts from before the switch went on: nobody is guessed.
const people = {};
let spaceId = null;
{
  const admin = await signIn('admin');
  ok(await call('PATCH', '/api/settings', { cookie: admin.cookie, body: { allowRegistration: true, agents: true, setupAgents: true, calendarFeeds: true } }));
  ok(await call('POST', '/api/modules/bundled/calendar/install', { cookie: admin.cookie, body: {} }), 201);
  ok(await call('PATCH', '/api/modules/calendar', { cookie: admin.cookie, body: { enabled: true, allSpaces: true } }));
  for (const login of ['olga', 'olin', 'tess', 'cody', 'mona']) people[login] = { key: ok(await call('POST', '/api/users', { cookie: admin.cookie, body: sign(login, undefined, { role: login.startsWith('ol') ? 'owner' : 'member' }) }), 201).user.key };
  const members = Object.values(people).map((p) => p.key);
  spaceId = ok(await call('POST', '/api/spaces', { cookie: admin.cookie, body: { name: 'Algebra', members } })).space.id;
  for (const login of Object.keys(people)) Object.assign(people[login], await signIn(login));
  people.admin = admin;
  // What someone could hold from before: a friend, an agent with a token, a personal link.
  people.tessLink = new URL(ok(await call('POST', `/api/users/${people.tess.key}/link`, { cookie: admin.cookie, body: {} })).user.link).pathname;
  people.tess = { ...people.tess, ...(await signIn('tess')) }; // a new link signs them out
  ok(await call('POST', `/api/members/${people.tess.key}/request`, { cookie: people.mona.cookie, body: {} }));
  ok(await call('POST', `/api/members/${people.mona.key}/friend`, { cookie: people.tess.cookie, body: {} }));
  people.monaFeed = new URL(ok(await call('POST', '/api/me/feed', { cookie: people.mona.cookie, body: {} }), 201).url).pathname;
  people.agent = ok(await call('POST', '/api/users', { cookie: people.tess.cookie, body: { agent: true, displayName: 'Claude' } }), 201).user.key;
  people.agentToken = ok(await call('POST', `/api/users/${people.agent}/token`, { cookie: people.tess.cookie, body: {} }), 201).token;
  // An owner's: an agent of his own, and a set-up agent he connected, which belongs to nobody.
  people.olinTokens = [];
  for (const body of [{ agent: true, displayName: 'Helper' }, { agent: true, kind: 'setup' }]) {
    const { user } = ok(await call('POST', '/api/users', { cookie: people.olin.cookie, body }), 201);
    people.olinTokens.push(ok(await call('POST', `/api/users/${user.key}/token`, { cookie: people.olin.cookie, body: {} }), 201).token);
  }
}
await server.stop();
server = await startServer(dir, { ...ON, PARENT_CONSENT: 'true' });

const isClosed = (r) => r.status === 403 && r.json?.held === true && r.json.error === 'This account is closed.';
const answer = (who, born) => call('POST', '/api/me/birth-date', { cookie: who.cookie, body: { born } });
const correct = (who, by, body) => call('PUT', `/api/users/${who.key}/birth-date`, { cookie: by.cookie, body });

// Every route of the server as one person, none of whose calls may be anything but the gate's refusal.
const OPEN = new Set(['GET /birth-date', 'GET /api/me/birth-date', 'POST /api/me/birth-date', 'GET /api/agreements', 'POST /api/login', 'POST /api/logout', 'GET /logout', 'GET /healthz', 'GET /api/branding', 'GET /login/first-password',
  'POST /api/guest-door', 'DELETE /api/guest-door', 'GET /theme.css', 'GET /img/site/icon', 'GET /img/site/icon-dark', 'GET /img/site/background', 'GET /favicon.ico', 'GET /manifest.webmanifest',
  // Mounted ahead of the gate, with nothing of anyone's: the Design System's sources and a browser's report of a blocked frame.
  'GET /design-system/module-sources.js', 'POST /api/page-report']);
async function walk(who, refused, label) {
  const rows = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'route-table.json'), 'utf8')).rows.filter((r) => r.kind === 'route');
  let asked = 0;
  for (const row of rows) {
    const method = row.method === '_all' ? 'POST' : row.method;
    if (OPEN.has(`${method} ${row.path}`)) continue;
    const at = row.path.replace(/\*\w+/g, 'x').replace(/:key\b/g, who.key).replace(/:id\b/g, spaceId).replace(/:\w+/g, 'abc');
    if (/^\/[a-z0-9._-]+\.(js|css|mjs)$/.test(at) || /^\/(fa|fonts|assets|sdk|lib)\//.test(at)) continue; // a page's own files
    const r = await call(method, at, { cookie: who.cookie, ...(['GET', 'HEAD', 'DELETE'].includes(method) ? {} : { body: {} }) });
    assert.ok(refused(r) && !r.streaming, `${label}: ${method} ${at} answered ${r.status} ${r.text.slice(0, 120)}`);
    asked += 1;
  }
  assert.ok(asked > 400, `only ${asked} routes were asked`);
}

await test('a session from before the switch is asked, everywhere but the named few, by cookie and by bearer', async () => {
  await walk(people.cody, isAsk, 'not asked yet');
  assert.ok(isAsk(await call('GET', '/api/me', { bearer: people.cody.token })));
  assert.ok(isAsk(await call('GET', '/api/me', { cookie: people.admin.cookie })), 'the admin of a single install too');
  assert.ok(isAsk(await call('GET', '/API/Me/', { cookie: people.cody.cookie })));
  const page = await call('GET', '/profile', { cookie: people.cody.cookie, headers: HTML });
  assert.deepEqual([page.status, page.headers.location], [302, '/birth-date?next=%2Fprofile']);
  assert.equal((await call('GET', '/birth-date', { cookie: people.cody.cookie, headers: HTML })).status, 200, 'never sent round in a circle');
  assert.match((await call('GET', '/agree', { cookie: people.cody.cookie, headers: HTML })).headers.location, /^\/birth-date/, 'agreeing comes after');
  assert.deepEqual(ok(await call('GET', '/api/me/birth-date', { cookie: people.cody.cookie })), { state: 'ask' });
  assert.equal(ok(await call('GET', '/api/branding')).birthDate, 'kept');
  assert.equal((await call('GET', '/api/me/birth-date')).status, 401);
});

await test('a date is given once: what is no date, 18 or over goes on, and it is not theirs to change', async () => {
  for (const [born, error] of [[undefined, 'Say when you were born.'], ['', 'Say when you were born.'], ['2999-01-01', 'That is not a date you could be born on.'], ['nope', 'That is not a date you could be born on.']]) {
    const r = await answer(people.mona, born);
    assert.deepEqual([r.status, r.json], [400, { error, bornRequired: true }]);
  }
  for (const [i, bearer] of people.olinTokens.entries()) { // his own agent and the set-up agent he connected wait for his answer
    const r = await call('GET', '/api/agent/me', { bearer });
    assert.deepEqual([r.status, r.json], [403, { error: `The person ${i ? 'who connected this agent' : 'this agent belongs to'} can't use their account now.`, bornRequired: true }]);
  }
  for (const who of ['admin', 'olga', 'olin', 'mona']) assert.deepEqual(ok(await answer(people[who], AGE.adult)), { state: 'ok', born: AGE.adult });
  const again = await answer(people.mona, AGE.teen);
  assert.equal(again.status, 409);
  assert.ok(!again.text.includes(AGE.adult) && !again.text.includes(AGE.teen));
  assert.equal(ok(await call('GET', '/api/me', { cookie: people.mona.cookie })).user.born, AGE.adult, 'their own answer has it');
});

await test('13 to 17: held at once, everywhere, and out of every list, with their work and places kept', async () => {
  assert.deepEqual(ok(await answer(people.tess, AGE.teen)), { state: 'held', why: 'email', born: AGE.teen }, 'no email is set up, so no parent can be asked');
  await walk(people.tess, isHeld, 'held');
  assert.ok(isHeld(await call('GET', '/api/me', { bearer: people.tess.token })));
  // The other ways to the same account: a password again, the personal link.
  const back = await signIn('tess');
  assert.ok(isHeld(await call('GET', '/api/spaces', { cookie: back.cookie })));
  const link = await call('GET', people.tessLink, { headers: HTML });
  assert.equal(link.status, 302);
  assert.ok(isHeld(await call('GET', '/api/me', { cookie: sessionOf(link) })));
  // Their agent, with its own token.
  assert.equal((await call('GET', '/api/agent/me', { bearer: people.agentToken })).status, 401, 'its token ended');
  // In no list a member, an owner's space or the access key reads.
  for (const who of ['mona', 'olga']) {
    for (const route of ['/api/members', '/api/presence', '/api/members/addable', '/api/spaces']) {
      const r = await call('GET', route, { cookie: people[who].cookie });
      assert.equal(r.status, 200, route);
      assert.ok(!r.text.includes(people.tess.key), `${who}: ${route}`);
    }
  }
  // Nobody can ask them to a private call, friend or owner.
  for (const who of ['mona', 'olga']) {
    const r = await call('POST', '/api/asides/invite', { cookie: people[who].cookie, body: { to: people.tess.key } });
    assert.deepEqual([r.status, r.json.error], [403, 'You can call friends and people in a space you share.'], who);
  }
  const key = ok(await call('GET', '/api/me', { cookie: people.olga.cookie })).streamKey;
  for (const route of ['/api/status', '/api/presence']) {
    const r = await call('GET', `${route}?s=${key}`);
    assert.equal(r.status, 200);
    assert.ok(!r.text.includes(people.tess.key), `the access key: ${route}`);
    assert.ok(!/"(born|minor|held)"/.test(r.text), route);
  }
  // A list a page sends back does not take them off; their place waits.
  const shown = ok(await call('GET', `/api/spaces/${spaceId}`, { cookie: people.olga.cookie })).space.members;
  ok(await call('PATCH', `/api/spaces/${spaceId}`, { cookie: people.olga.cookie, body: { members: shown } }));
  assert.ok(appOf(dir).spaces.find((s) => s.id === spaceId).members.includes(people.tess.key));
  // An owner's Accounts: waiting and why, and no date.
  const row = ok(await call('GET', '/api/users', { cookie: people.olga.cookie })).users.find((u) => u.key === people.tess.key);
  assert.deepEqual([row.minor, row.held, 'born' in row], [true, 'email', false]);
  const owner = await call('PATCH', `/api/users/${people.tess.key}`, { cookie: people.olga.cookie, body: { role: 'owner' } });
  assert.deepEqual([owner.status, owner.json.error], [403, "Someone under 18 can't be an owner."]);
});

await test('an account found to be under 13 is closed, its date is not kept, and the owners are told', async () => {
  const r = await answer(people.cody, AGE.child);
  assert.deepEqual(ok(r), { state: 'closed' });
  assert.equal(r.jar.no_account, '1');
  await walk(people.cody, isClosed, 'closed');
  const stored = appOf(dir).users.find((u) => u.login === 'cody');
  assert.ok(stored.ageClosed && !('born' in stored));
  const bell = ok(await call('GET', '/api/notifications', { cookie: people.olga.cookie })).notifications.find((x) => x.about?.kind === 'age');
  assert.deepEqual([bell.title, bell.moduleName], ["cody's account is closed", 'Accounts']);
  assert.ok(!(await call('GET', '/api/notifications', { cookie: people.mona.cookie })).text.includes('"age"'), 'nobody else is');
  assert.equal(ok(await call('GET', '/api/users', { cookie: people.olga.cookie })).users.find((u) => u.login === 'cody').held, 'closed');
});

await test('sign-up and an invite: under 13 makes no account and leaves nothing, 13 to 17 waits, 18 comes in', async () => {
  const invite = async () => `/api/invites/${ok(await call('POST', '/api/invites', { cookie: people.olga.cookie, body: { spaces: [spaceId] } }), 201).invite.token}/accept`;
  for (const [what, door] of [['sign-up', async () => '/api/register'], ['invite', invite]]) {
    const at = await door();
    const before = appOf(dir);
    assert.deepEqual((({ status, json }) => [status, json])(await call('POST', at, { body: sign(`x-${what}`) })), [400, { error: 'Say when you were born.', bornRequired: true }]);
    const child = await call('POST', at, { body: sign(`child-${what}`, AGE.child) });
    assert.deepEqual([child.status, child.json], [403, { error: "You can't make an account here.", noAccount: true }]);
    assert.deepEqual(Object.keys(child.jar), ['no_account'], 'no session');
    assert.deepEqual(appOf(dir), before, 'nothing is stored, and the invite is not used up');
    const again = await call('POST', at, { cookie: 'no_account=1', body: sign(`child-${what}`, AGE.adult) });
    assert.equal(again.status, 403, 'the same browser, another year');
    const teen = await call('POST', at, { body: sign(`teen-${what}`, AGE.teen) });
    assert.equal(teen.status, 201, teen.text);
    assert.ok(isHeld(await call('GET', '/api/me', { cookie: sessionOf(teen) })));
    const adult = await call('POST', what === 'invite' ? await invite() : at, { body: sign(`adult-${what}`, AGE.adult) });
    assert.equal(adult.status, 201, adult.text);
    assert.equal((await call('GET', '/api/me', { cookie: sessionOf(adult) })).status, 200);
  }
  assert.ok(appOf(dir).spaces.find((s) => s.id === spaceId).members.includes(appOf(dir).users.find((u) => u.login === 'teen-invite').key), 'the place an invite gave waits for them');
  assert.ok(!allText(dir).includes(AGE.child), 'a refused date is nowhere on disk');
});

await test('an account an owner makes is asked at its first sign-in, and only the admin makes one that never is', async () => {
  const made = ok(await call('POST', '/api/users', { cookie: people.olga.cookie, body: sign('newbie', AGE.adult) }), 201).user;
  assert.ok(!('born' in appOf(dir).users.find((u) => u.key === made.key)), 'a date an owner sends is not taken');
  assert.ok(isAsk(await call('GET', '/api/me', { cookie: (await signIn('newbie')).cookie })));
  const demo = await call('POST', '/api/users', { cookie: people.olga.cookie, body: sign('demo2', undefined, { demo: true }) });
  assert.deepEqual([demo.status, demo.json.error], [403, 'Only the admin can make a demo account here.']);
});

await test('guests are 18 or over, by a link and at the door, and only that answer is kept', async () => {
  const link = ok(await call('POST', `/api/spaces/${spaceId}/guest-link`, { cookie: people.olga.cookie, body: {} })).guestUrl.split('/').pop();
  assert.equal((await call('GET', `/api/presence?guest=${link}`)).status, 401, 'the link alone is nobody');
  const doors = [['/api/guest-join', { token: link, name: 'Gus' }, 200], ['/api/guest-door', { name: 'Gia' }, 201]];
  for (const [at, body, status] of doors) {
    assert.equal((await call('POST', at, { body })).status, 400, 'no date');
    for (const born of [AGE.child, AGE.teen]) {
      const r = await call('POST', at, { body: { ...body, born } });
      assert.deepEqual([r.status, r.json], [403, { error: 'Ask for an account to join.', ...(born === AGE.child ? { noAccount: true } : {}) }]);
      assert.deepEqual(Object.keys(r.jar), born === AGE.child ? ['no_account'] : []);
    }
    const r = await call('POST', at, { body: { ...body, born: AGE.adult } });
    assert.equal(r.status, status, r.text);
    const cookie = Object.entries(r.jar).map(([k, v]) => `${k}=${v}`).join('; ');
    assert.ok(!Buffer.from(Object.values(r.jar)[0].split('.')[0], 'base64url').toString().includes(AGE.adult), 'the date is not in what they hold');
    assert.equal((await call('GET', at === '/api/guest-join' ? `/api/presence?guest=${link}` : '/api/guest-door', { cookie })).status, 200);
  }
  // A guest from before the switch: the same secret signs them, without the answer.
  const doorLib = require(path.join(ROOT, 'server', 'guest-door.js'));
  const old = doorLib.issue(appOf(dir).secrets.session, { id: 'guest-abcd1234', name: 'Old (Guest)' });
  const r = await call('GET', '/api/guest-door', { cookie: `guest_session=${old}` });
  assert.equal((await call('GET', '/api/presence', { cookie: `guest_session=${old}` })).json?.bornRequired, true, r.text);
});

await test('an owner\'s correction: who, what it asks first, what it ends and what it writes', async () => {
  for (const [who, by, body, status] of [
    [people.mona, people.mona, { born: AGE.adult }, 403], [people.olga, people.olga, { born: AGE.adult }, 403], [people.admin, people.olga, { born: AGE.teen }, 403],
    [{ key: 'nobody00' }, people.olga, { born: AGE.adult }, 404], [people.mona, people.olga, {}, 400], [{ key: people.agent }, people.olga, { born: AGE.adult }, 400],
    [appOf(dir).users.find((u) => u.login === 'newbie'), people.olga, { born: AGE.adult }, 409],
  ]) assert.equal((await correct(who, by, body)).status, status, JSON.stringify(body));
  // Mona turns out to be 15: her open page ends and she is held, by every way she already had.
  assert.equal((await call('GET', people.monaFeed)).status, 200);
  const live = await openStream(`/api/live?space=${spaceId}`, people.mona.cookie);
  const bell = await openStream('/api/notifications/stream', people.mona.cookie);
  assert.deepEqual([live.status, bell.status], [200, 200]);
  const made = ok(await correct(people.mona, people.olga, { born: AGE.teen })).user;
  assert.deepEqual([made.minor, made.held, 'born' in made], [true, 'email', false]);
  assert.deepEqual([await live.ended, await bell.ended], [true, true], 'their streams end');
  assert.ok(isHeld(await call('GET', '/api/me', { cookie: people.mona.cookie })));
  assert.equal((await call('GET', people.monaFeed)).status, 404, 'their calendar address');
  // Back to an adult: asked first.
  const first = await correct(people.mona, people.olga, { born: AGE.adult });
  assert.deepEqual([first.status, first.json.confirm], [409, true]);
  assert.ok(isHeld(await call('GET', '/api/me', { cookie: people.mona.cookie })), 'nothing changed');
  ok(await correct(people.mona, people.olga, { born: AGE.adult, confirm: true }));
  assert.equal((await call('GET', '/api/me', { cookie: people.mona.cookie })).status, 200);
  assert.ok((await call('GET', '/api/presence', { cookie: people.olga.cookie })).text.includes(people.mona.key), 'back in the lists');
  const lines = ok(await call('GET', '/api/modules/activity', { cookie: people.olga.cookie })).activity.map((a) => JSON.stringify(a));
  assert.ok(lines.some((l) => l.includes('corrected the birth date of mona, who is now 18 or over')), lines.join('\n'));
  // A closed account can be put right too.
  assert.equal((await correct(people.cody, people.olga, { born: AGE.teen })).status, 200);
  assert.ok(isHeld(await call('GET', '/api/me', { cookie: people.cody.cookie })));
});

await test('an owner\'s agents, the set-up agent he connected too: their tokens end once he is held', async () => {
  const each = () => Promise.all(people.olinTokens.map((bearer) => call('GET', '/api/agent/me', { bearer })));
  assert.deepEqual((await each()).map((r) => r.status), [200, 200]);
  ok(await correct(people.olin, people.olga, { born: AGE.child }));
  assert.deepEqual((await each()).map((r) => r.status), [401, 401], 'both tokens are gone');
  ok(await correct(people.olin, people.olga, { born: AGE.adult, confirm: true }));
  assert.deepEqual((await each()).map((r) => r.status), [401, 401], 'and stay gone: he connects them again');
});

await test('a birthday opens the account by itself', async () => {
  const cody = appOf(dir);
  await server.stop();
  cody.users.find((u) => u.login === 'cody').born = bornAgo(18);
  fs.writeFileSync(path.join(dir, 'app.json'), JSON.stringify(cody));
  server = await startServer(dir, { ...ON, PARENT_CONSENT: 'true' });
  assert.equal((await call('GET', '/api/me', { cookie: people.cody.cookie })).status, 200);
});

await test('the date is in nobody else\'s answer, no log', async () => {
  for (const route of ['/api/users', `/api/users/${people.tess.key}`, '/api/members', '/api/presence', '/api/spaces', '/api/modules/activity', '/api/notifications']) {
    const r = await call('GET', route, { cookie: people.olga.cookie });
    assert.equal(r.status, 200, route);
    assert.ok(!r.text.includes('"born"') && !r.text.includes(AGE.teen), route);
  }
  const others = allText(dir, (f) => path.relative(dir, f) === 'app.json');
  for (const born of Object.values(AGE)) assert.ok(!others.includes(born) && !server.output().includes(born), 'only the account\'s own record has it');
});

await test('off again: everyone is let in as before', async () => {
  await server.stop();
  server = await startServer(dir, ON);
  for (const who of ['tess', 'mona']) {
    const me = await call('GET', '/api/me', { cookie: people[who].cookie });
    assert.equal(me.status, 200);
    assert.ok(!('born' in me.json.user));
  }
  assert.ok((await call('GET', '/api/presence', { cookie: people.olga.cookie })).text.includes(people.tess.key));
});
await server.stop();

// --- a hosted server: each environment, the stand-in, a restored copy -------------------------------------------------
const hosted = fs.mkdtempSync(path.join(tmp, 'hosted-'));
server = await startServer(hosted, { BASE_DOMAIN: 'localhost', ADMIN_LOGIN: 'boss', PARENT_CONSENT: 'true' });
await test('hosted: an environment\'s owner is asked, the host admin\'s stand-in never, and a restored copy asks everyone again', async () => {
  const login = await call('POST', '/api/host/login', { host: 'admin', body: { login: 'boss', password: PASSWORD } });
  const console_ = Object.entries(login.jar).map(([k, v]) => `${k}=${v}`).join('; ');
  ok(await call('POST', '/api/host/environments', { host: 'admin', cookie: console_, body: { slug: 'aaa', name: 'A', template: 'project', plan: { modules: 'all' }, owner: { login: 'olive', displayName: 'Olive', password: PASSWORD } } }), 201);
  assert.equal((await call('GET', '/api/host/environments', { host: 'admin', cookie: console_ })).status, 200, 'the console asks nobody');
  const on = { host: 'aaa' };
  const olive = await signIn('olive', on);
  assert.ok(isAsk(await call('GET', '/api/me', { ...on, cookie: olive.cookie })));
  ok(await call('POST', '/api/me/birth-date', { ...on, cookie: olive.cookie, body: { born: AGE.adult } }));
  const boss = await signIn('boss', on);
  assert.equal((await call('GET', '/api/me', { ...on, cookie: boss.cookie })).status, 200);
  const copy = await call('GET', '/api/environment/export', { ...on, cookie: olive.cookie });
  const backup = await call('POST', '/api/host/environments/aaa/backup', { host: 'admin', cookie: console_ });
  assert.ok(copy.status === 200 && backup.status === 200);
  const restore = (bytes, query = '') => call('POST', `/api/host/environments/aaa/restore${query}`, { host: 'admin', cookie: console_, raw: bytes, type: 'application/zip' });
  ok(await restore(backup.bytes, '?backup=1'));
  assert.equal((await call('GET', '/api/me', { ...on, cookie: (await signIn('olive', on)).cookie })).status, 200, 'the host\'s backup keeps the date');
  ok(await restore(backup.bytes));
  assert.ok(isAsk(await call('GET', '/api/me', { ...on, cookie: (await signIn('olive', on)).cookie })), 'taken as a copy, it brings no date');
  const stored = () => fs.readFileSync(path.join(hosted, 'environments', 'aaa', 'app.json'), 'utf8');
  ok(await restore(backup.bytes, '?backup=1'));
  assert.ok(stored().includes(AGE.adult));
  ok(await restore(copy.bytes));
  assert.ok(stored().includes('"olive"') && !stored().includes(AGE.adult) && !stored().includes('"born"'), 'an owner\'s copy has none');
});
await server.stop();

fs.rmSync(tmp, { recursive: true, force: true });
if (failed) { console.error(`check-age: ${failed} failed, ${n} passed`); process.exit(1); }
console.log(`check-age: ${n} checks passed (the call service dropping someone held needs LiveKit and is not checked)`);
