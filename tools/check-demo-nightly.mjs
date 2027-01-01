#!/usr/bin/env node
/*
 * check-demo-nightly.mjs -- the nightly demo reset (#1821, part 3; server/demo-nightly.js):
 *   PATCH /api/host/environments/:slug   { demoNightlyReset: true|false }   the host console's switch, off by default
 *   DEMO_RESET_HOUR                       the hour of the night, the server's local time (3 when unset)
 * Part 1, the schedule with its own clock (no server): off does nothing; in the hour it runs once a night however often it
 * looks, and again the next night; outside the hour nothing; a busy environment is tried again on the next look; the day kept
 * before a run means a restart (a new schedule over the same kept day) never runs it twice; a failure is one line and not tried
 * again that night; DEMO_RESET_HOUR's reading.
 * Part 2, a throwaway hosted server (BASE_DOMAIN=localhost) with DEMO_RESET_HOUR set to the hour it is now: the switch is off
 * on a new environment and refuses a value that is not true or false; a server started with the switch on resets that
 * environment's demo (a new space, the same name and marker) and leaves its real space, its chat and its real member alone,
 * and leaves an environment whose switch is off untouched; one line in the host's server log; started again the same night,
 * it does not run again. No LiveKit, no browser.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const N = require(path.join(ROOT, 'server', 'demo-nightly.js'));
let failed = 0;
const part = async (name, fn) => {
  try { await fn(); console.log(`ok   ${name}`); } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};

// --- part 1: the schedule, with its own clock ---
const at = (day, hour, minute = 0) => new Date(`${day}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`);
function harness({ hour = 3, switches = {}, days = {}, busy = new Set(), fail = new Set() } = {}) {
  const runs = [];
  const lines = [];
  let clock = at('2027-01-10', 0);
  const s = N.createNightlyDemoReset({
    hour,
    now: () => clock,
    due: () => Object.entries(switches).filter(([, on]) => on).map(([slug]) => ({ slug, lastDay: days[slug] || null })),
    busy: (slug) => busy.has(slug),
    mark: (slug, day) => { days[slug] = day; },
    run: async (slug, day) => { runs.push(`${slug}@${day}`); if (fail.has(slug)) throw new Error('It broke.'); return { reset: ['Travel demo'] }; },
    log: (slug, l) => lines.push({ slug, ...l }),
  });
  return { s, runs, lines, days, set: (d) => { clock = d; } };
}

await part('off by default does nothing, at any hour', async () => {
  const h = harness({ switches: { a: false } });
  for (let hr = 0; hr < 24; hr += 1) for (const m of [0, 30, 59]) { h.set(at('2027-01-10', hr, m)); await h.s.tick(); }
  assert.deepEqual(h.runs, []);
  assert.deepEqual(h.lines, []);
});
await part('once a night in the hour, again the next night, never outside it', async () => {
  const h = harness({ switches: { a: true, b: false } });
  for (const day of ['2027-01-10', '2027-01-11']) {
    for (let hr = 0; hr < 24; hr += 1) for (let m = 0; m < 60; m += 5) { h.set(at(day, hr, m)); await h.s.tick(); }
  }
  assert.deepEqual(h.runs, ['a@2027-01-10', 'a@2027-01-11'], 'one run a night, only for the switch that is on');
  assert.deepEqual(h.lines, [{ slug: 'a', ok: true, detail: 'Reset Travel demo.' }, { slug: 'a', ok: true, detail: 'Reset Travel demo.' }]);
});
await part('ticks at once run it once', async () => {
  const h = harness({ switches: { a: true } });
  h.set(at('2027-01-10', 3, 1));
  await Promise.all([h.s.tick(), h.s.tick(), h.s.tick()]);
  assert.deepEqual(h.runs, ['a@2027-01-10']);
});
await part('the hour from DEMO_RESET_HOUR', async () => {
  const h = harness({ hour: 23, switches: { a: true } });
  h.set(at('2027-01-10', 3, 0)); await h.s.tick();
  assert.deepEqual(h.runs, []);
  h.set(at('2027-01-10', 23, 10)); await h.s.tick();
  assert.deepEqual(h.runs, ['a@2027-01-10']);
  assert.deepEqual(N.readHour(undefined), { hour: 3, bad: false });
  assert.deepEqual(N.readHour(''), { hour: 3, bad: false });
  assert.deepEqual(N.readHour('0'), { hour: 0, bad: false });
  assert.deepEqual(N.readHour(' 23 '), { hour: 23, bad: false });
  for (const bad of ['24', '-1', '3.5', 'three', '003']) assert.deepEqual(N.readHour(bad), { hour: 3, bad: true }, bad);
  assert.throws(() => N.createNightlyDemoReset({ hour: 24, due: () => [], mark() {}, run() {} }));
});
await part('a busy environment is tried again on the next look in the hour', async () => {
  const busy = new Set(['a']);
  const h = harness({ switches: { a: true }, busy });
  h.set(at('2027-01-10', 3, 0)); await h.s.tick();
  assert.deepEqual(h.runs, []);
  assert.equal(h.days.a, undefined, 'nothing kept while it waits');
  busy.clear();
  h.set(at('2027-01-10', 3, 1)); await h.s.tick();
  assert.deepEqual(h.runs, ['a@2027-01-10']);
});
await part('a restart the same night does not run it again; a failure is one line and not tried again that night', async () => {
  const days = {};
  const first = harness({ switches: { a: true, b: true }, days, fail: new Set(['b']) });
  first.set(at('2027-01-10', 3, 0)); await first.s.tick();
  first.set(at('2027-01-10', 3, 1)); await first.s.tick();
  assert.deepEqual(first.runs, ['a@2027-01-10', 'b@2027-01-10']);
  assert.deepEqual(first.lines, [{ slug: 'a', ok: true, detail: 'Reset Travel demo.' }, { slug: 'b', ok: false, detail: 'It broke.' }]);
  const second = harness({ switches: { a: true, b: true }, days });
  second.set(at('2027-01-10', 3, 30)); await second.s.tick();
  assert.deepEqual(second.runs, [], 'the kept day holds across a restart');
});

// --- part 2: a throwaway hosted server ---
const HOST = { login: 'boss', password: 'check-demo-nightly-1' };
const OWNER_PASSWORD = 'owner-password-1234';
const travel = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates', 'demo', 'travel.json'), 'utf8'));
// Not in the last minutes of an hour: the run and the restart after it must fall in the same hour.
if (new Date().getMinutes() >= 56) {
  const wait = (60 - new Date().getMinutes()) * 60000 - new Date().getSeconds() * 1000 + 2000;
  console.log(`(waiting ${Math.round(wait / 1000)} s for the next hour)`);
  await new Promise((r) => setTimeout(r, wait));
}
const HOUR = String(new Date().getHours());
const port = await new Promise((res) => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-demo-nightly-'));
let child = null;
let log = '';
function boot(extra = {}) {
  log = '';
  child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH, HOME: process.env.HOME, ...(process.env.TZ ? { TZ: process.env.TZ } : {}), PORT: String(port), DATA_DIR: dataDir, BASE_DOMAIN: 'localhost', ADMIN_LOGIN: HOST.login, ADMIN_PASSWORD: HOST.password, LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret', DEMO_RESET_HOUR: HOUR, ...extra },
  });
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
}
async function up() {
  for (let i = 0; i < 150; i += 1) {
    if (/listening on/.test(log)) return;
    if (child.exitCode !== null) throw new Error(`the server stopped:\n${log}`);
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`the server did not start:\n${log}`);
}
const stop = () => new Promise((resolve) => { if (!child || child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
let ip = 0;
const call = (method, host, urlPath, body, headers = {}) => new Promise((resolve, reject) => {
  const payload = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
  ip += 1;
  const req = http.request({ host: '127.0.0.1', port, method, path: urlPath, headers: { host: `${host}.localhost:${port}`, accept: 'application/json', 'x-forwarded-for': `198.51.100.${ip}`, ...(payload ? { 'content-type': 'application/json', 'content-length': payload.length } : {}), ...headers } }, (res) => {
    let text = '';
    res.setEncoding('utf8');
    res.on('data', (d) => { text += d; });
    res.on('end', () => { let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ } resolve({ status: res.statusCode, json, text, cookie: (res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ') }); });
  });
  req.on('error', reject);
  if (payload) req.write(payload);
  req.end();
});
const hostLines = () => {
  const dir = path.join(dataDir, 'server-log');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)))
    .filter((l) => /nightly demo reset/.test(l.reason || ''));
};

await part('the switch, and a night\'s reset on a real hosted server', async () => {
  try {
    // The first server runs at another hour, so no look of its own can run alpha's reset before the restart below.
    boot({ DEMO_RESET_HOUR: String((Number(HOUR) + 1) % 24) });
    await up();
    const login = await call('POST', 'admin', '/api/host/login', HOST);
    assert.equal(login.status, 200, login.text);
    let admin = { cookie: login.cookie };
    for (const slug of ['alpha', 'beta']) {
      const made = await call('POST', 'admin', '/api/host/environments', { slug, name: slug, template: 'travel', owner: { login: `own${slug}`, displayName: slug, password: OWNER_PASSWORD } }, admin);
      assert.equal(made.status, 201, made.text);
      assert.equal(made.json.environment.demoNightlyReset, false, 'off by default');
    }
    const ownerOf = async (slug) => {
      const r = await call('POST', slug, '/api/login', { login: `own${slug}`, password: OWNER_PASSWORD });
      assert.equal(r.status, 200, r.text);
      return { cookie: r.cookie };
    };
    const spacesOf = async (slug) => (await call('GET', slug, '/api/spaces', undefined, await ownerOf(slug))).json.spaces;
    const demoSpace = async (slug) => (await spacesOf(slug)).find((s) => s.name === travel.name);
    const demos = await call('GET', 'admin', '/api/host/demos', undefined, admin);
    assert.equal(demos.json.nightlyResetHour, (Number(HOUR) + 1) % 24, 'the console is told the hour');

    // alpha: a real member, a real space with a message, and the travel demo. beta: the travel demo, switch left off.
    const alphaOwner = await ownerOf('alpha');
    const realfan = (await call('POST', 'alpha', '/api/users', { login: 'realfan', displayName: 'Real Fan', role: 'member', password: OWNER_PASSWORD }, alphaOwner)).json.user;
    const realSpace = (await call('POST', 'alpha', '/api/spaces', { name: 'Real trip', description: 'Ours.', members: [realfan.key] }, alphaOwner)).json.space;
    assert.ok(realSpace && realSpace.id, 'a real space');
    assert.ok((await call('POST', 'alpha', `/api/spaces/${realSpace.id}/chat`, { text: 'A real message.' }, alphaOwner)).status < 300);
    for (const slug of ['alpha', 'beta']) {
      const added = await call('POST', 'admin', `/api/host/environments/${slug}/demo`, { demo: 'travel' }, admin);
      assert.equal(added.status, 200, added.text);
    }
    const alphaDemo = await demoSpace('alpha');
    const betaDemo = await demoSpace('beta');
    assert.ok(alphaDemo && betaDemo, 'both demos are there');

    // Off: nothing has run.
    assert.deepEqual(hostLines(), [], 'no run while every switch is off');

    const bad = await call('PATCH', 'admin', '/api/host/environments/alpha', { demoNightlyReset: 'yes' }, admin);
    assert.equal(bad.status, 400);
    assert.equal(bad.json.error, 'demoNightlyReset must be true or false.');
    const on = await call('PATCH', 'admin', '/api/host/environments/alpha', { demoNightlyReset: true }, admin);
    assert.equal(on.status, 200, on.text);
    assert.equal(on.json.environment.demoNightlyReset, true);
    assert.equal(on.json.environment.demoNightlyResetDay, null, 'not run yet');

    // Started again in the hour with alpha's switch on: it looks at once and resets alpha's demo.
    await stop();
    // One demo person has two-step sign-in on from before demo accounts were refused it: the night's run clears it.
    const alphaFile = path.join(dataDir, 'environments', 'alpha', 'app.json');
    const readMia = () => JSON.parse(fs.readFileSync(alphaFile, 'utf8')).users.find((u) => u.login === 'mia');
    const app = JSON.parse(fs.readFileSync(alphaFile, 'utf8'));
    app.users.find((u) => u.login === 'mia').mfa = { secret: 'aesgcm$00$00$00', enrolledAt: '2026-01-01T00:00:00.000Z', recovery: [], version: 1, lastStep: null, pending: null };
    fs.writeFileSync(alphaFile, JSON.stringify(app));
    boot();
    await up();
    let lines = [];
    for (let i = 0; i < 300 && !lines.length; i += 1) { await new Promise((r) => setTimeout(r, 200)); lines = hostLines(); }
    assert.equal(lines.length, 1, `one line for the run: ${JSON.stringify(lines)}\n${log}`);
    assert.equal(lines[0].reason, 'The nightly demo reset ran.', JSON.stringify(lines[0]));
    assert.equal(lines[0].detail, 'alpha: Reset Travel demo.');
    assert.equal(lines[0].env, 'host');
    assert.equal(readMia().mfa, null, 'the two-step sign-in is cleared');
    const login2 = await call('POST', 'admin', '/api/host/login', HOST);
    admin = { cookie: login2.cookie };
    const envs = (await call('GET', 'admin', '/api/host/environments', undefined, admin)).json.environments;
    const today = new Date();
    const localToday = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    assert.equal(envs.find((e) => e.slug === 'alpha').demoNightlyResetDay, localToday, 'the night is kept');
    assert.equal(envs.find((e) => e.slug === 'beta').demoNightlyResetDay, null, 'beta never ran');

    const alphaAfter = await demoSpace('alpha');
    assert.ok(alphaAfter && alphaAfter.id !== alphaDemo.id, 'alpha\'s demo was built again');
    const alphaSpaces = await spacesOf('alpha');
    const real = alphaSpaces.find((s) => s.id === realSpace.id);
    assert.ok(real && real.name === 'Real trip', 'the real space is the same space');
    assert.ok((await call('GET', 'alpha', `/api/spaces/${realSpace.id}/chat`, undefined, await ownerOf('alpha'))).json.messages.some((m) => m.text === 'A real message.'), 'its chat is untouched');
    assert.equal((await call('POST', 'alpha', '/api/login', { login: 'realfan', password: OWNER_PASSWORD })).status, 200, 'the real member still signs in');
    assert.equal((await demoSpace('beta')).id, betaDemo.id, 'beta, switch off, is untouched');

    // Started again the same night: no second run.
    await stop();
    boot();
    await up();
    await new Promise((r) => setTimeout(r, 3000));
    assert.equal(hostLines().length, 1, 'still one line');
    assert.equal((await demoSpace('alpha')).id, alphaAfter.id, 'not reset twice in a night');
  } finally {
    await stop();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

if (failed) { console.error(`check-demo-nightly: ${failed} failed`); process.exit(1); }
console.log('check-demo-nightly: ok');
