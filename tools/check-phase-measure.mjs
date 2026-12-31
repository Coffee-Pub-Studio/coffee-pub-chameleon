#!/usr/bin/env node
/*
 * check-phase-measure.mjs -- the phases' measure (documentation/plans/plan-templates-redesign.md, step 6, decisions 37 and 38).
 * The pure rule in server/phase-measure.js (the Done switches cleaned, the work counted from refs summaries, each phase's
 * state under dates, progress, goals and parallel (plan-progress-tracks.md, step 1), the current phase), then a throwaway server
 * (its own copy of the app with a stand-in planner that produces the refs kind `plan` with a `phase` and a `done`, and a To-do-shaped
 * kind `task` the same): the template's phaseMeasure on /look and the
 * context, the Done switch's routes and every refusal (who, which measure, which phase, which value), a goal-measured phase
 * following its entries live, a phase no entry names using the switch, the stored key kept apart from the dates, and a
 * hostile body or id that changes nothing.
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

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const M = require('../server/phase-measure.js');

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`check-phase-measure: ${name}: ${err.stack || err.message}`); }
};

// A day after the space is made (the first phase starts the day the space is made, so a later phase needs a later day): a literal day goes stale.
const LATER = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
const PHASES = [{ id: 'start', label: 'Start' }, { id: 'build', label: 'Build', main: true }, { id: 'wrap', label: 'Wrap up', icon: 'flag' }];

// --- the pure rule ------------------------------------------------------------------------------------------------

await test('cleanDone keeps only true switches under a phase id, and no more than 50', () => {
  assert.deepEqual(M.cleanDone({ start: true, build: false, wrap: 1, 'Bad Id': true, '': true, x: 'yes' }), { start: true });
  assert.deepEqual(M.cleanDone(null), {});
  assert.deepEqual(M.cleanDone([true]), {});
  assert.deepEqual(M.cleanDone('start'), {});
  const many = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`p${i}`, true]));
  assert.equal(Object.keys(M.cleanDone(many)).length, 50);
});

await test('tallyOf counts only entries that name a known phase and say done or not done', () => {
  const t = M.tallyOf(PHASES, [
    { phase: 'build', done: true }, { phase: 'build', done: false }, { phase: 'build' }, // no done: not a goal to finish
    { phase: 'nope', done: true }, { done: true }, { phase: 5, done: true }, null, 'x', { phase: 'start', done: 'yes' },
    { phase: 'wrap', done: true },
  ]);
  assert.deepEqual({ ...t }, { build: { done: 1, total: 2 }, wrap: { done: 1, total: 1 } });
  // Work of a phase the space no longer has counts in no phase, and is reported apart (plan-space-phases.md).
  assert.deepEqual({ ...M.tallyAll([{ phase: 'build', done: true }, { phase: 'nope', done: true }, { phase: 'nope', done: false }, { phase: 'nope' }, { phase: 5, done: true }, null]) }, { build: { done: 1, total: 1 }, nope: { done: 1, total: 2 } });
  assert.deepEqual({ ...M.tallyAll(null) }, {});
  assert.deepEqual({ ...M.tallyOf(PHASES, null) }, {});
  assert.deepEqual({ ...M.tallyOf(null, [{ phase: 'build', done: true }]) }, {});
});

await test('phase ids that are Object members are counted from entries and touch nothing global', () => {
  const ids = ['constructor', 'toString', 'hasOwnProperty', '__proto__', 'valueOf'];
  const phases = ids.map((id) => ({ id, label: id }));
  const t = M.tallyOf(phases, ids.flatMap((id) => [{ phase: id, done: true }, { phase: id, done: false }]));
  for (const id of ids) {
    assert.equal(Object.hasOwn(t, id), true, id);
    assert.deepEqual({ ...t[id] }, { done: 1, total: 2 }, id);
  }
  assert.equal(Object.total, undefined);
  assert.equal(Object.done, undefined);
  assert.equal(Function.prototype.total, undefined);
  assert.equal(Object.prototype.total, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(t)).constructor, { done: 1, total: 2 });
  const states = M.statesOf(phases, 'goals', {}, t);
  assert.deepEqual(states.map((p) => p.work), ids.map(() => ({ done: 1, total: 2 })));
  assert.equal(states.every((p) => p.done === false), true);
  // no entries and no switch: not done, and a prototype member is never mistaken for a count or a switch
  const bare = M.statesOf(phases, 'goals', {}, M.tallyOf(phases, []));
  assert.equal(bare.every((p) => p.done === false && !p.work), true);
  const all = M.tallyOf([{ id: 'constructor' }], [{ phase: 'constructor', done: true }]);
  assert.deepEqual(M.statesOf([{ id: 'constructor', label: 'c' }], 'goals', {}, all)[0].done, true);
  assert.equal(Object.total, undefined);
});

await test('dates: the phases as they are, no state', () => {
  assert.deepEqual(M.statesOf(PHASES, 'dates', { start: true }, null), PHASES);
  assert.deepEqual(M.statesOf(PHASES, undefined, { start: true }, null), PHASES);
  assert.deepEqual(M.statesOf(null, 'progress', {}, null), []);
});

await test('progress: the switch decides, the first phase not done is current', () => {
  assert.deepEqual(M.statesOf(PHASES, 'progress', {}, null).map((p) => [p.id, p.done, p.current]), [['start', false, true], ['build', false, undefined], ['wrap', false, undefined]]);
  assert.deepEqual(M.statesOf(PHASES, 'progress', { start: true }, null).map((p) => [p.id, p.done, p.current]), [['start', true, undefined], ['build', false, true], ['wrap', false, undefined]]);
  assert.deepEqual(M.statesOf(PHASES, 'progress', { wrap: true }, null).map((p) => [p.id, p.done, p.current]), [['start', false, true], ['build', false, undefined], ['wrap', true, undefined]], 'a later one done does not move current');
  assert.deepEqual(M.statesOf(PHASES, 'progress', { start: true, build: true, wrap: true }, null).filter((p) => p.current), [], 'all done: none is current');
  const counted = M.statesOf(PHASES, 'progress', { start: true }, { start: { done: 0, total: 3 } });
  assert.deepEqual([counted[0].done, counted[0].work, Object.hasOwn(counted[0], 'goals')], [true, { done: 0, total: 3 }, false], 'progress: the work is counted (for the pace) but the switch decides done; no goals field');
  assert.equal(M.statesOf(PHASES, 'progress', {}, null)[2].icon, 'flag', 'the rest of a phase is kept');
});

await test('a skipped phase is never done or current, under progress and goals: the measure goes on to the next one', () => {
  const skipped = ['build'];
  assert.deepEqual(M.statesOf(PHASES, 'progress', { start: true }, null, skipped).map((p) => [p.id, p.done, p.current, p.skipped]), [['start', true, undefined, undefined], ['build', false, undefined, true], ['wrap', false, true, undefined]]);
  assert.deepEqual(M.statesOf(PHASES, 'goals', { start: true }, { build: { done: 0, total: 2 } }, skipped).map((p) => [p.id, p.done, p.current, p.work, p.skipped]), [['start', true, undefined, undefined, undefined], ['build', false, undefined, undefined, true], ['wrap', false, true, undefined, undefined]], 'goals naming a skipped phase count for nothing');
  assert.deepEqual(M.statesOf(PHASES, 'dates', {}, null, skipped).map((p) => p.skipped), [undefined, true, undefined], 'under the dates it is only named');
  assert.deepEqual(M.statesOf(PHASES, 'progress', {}, null, undefined).map((p) => p.skipped), [undefined, undefined, undefined]);
  assert.deepEqual(M.skippedOf(PHASES, { build: { skipped: true }, start: { skipped: true }, wrap: { skipped: false }, gone: { skipped: true } }), ['build'], 'the first phase is never skipped; only true counts; an id the template lacks is not listed');
  assert.deepEqual(M.skippedOf(PHASES, null), []);
  // How many objects name a skipped phase (issue 1634): every one, done or not; none for a phase that is not skipped.
  const tally = { build: { done: 1, total: 3 }, wrap: { done: 0, total: 2 } };
  assert.equal(M.skippedWorkOf(tally, ['build']), 3);
  assert.equal(M.skippedWorkOf(tally, ['build', 'wrap']), 5);
  assert.deepEqual([M.skippedWorkOf(tally, []), M.skippedWorkOf(tally, ['start']), M.skippedWorkOf(null, ['build']), M.skippedWorkOf(tally, undefined)], [0, 0, 0, 0]);
});

await test('goals: done when every entry that names it is done; with none, the switch', () => {
  const tally = { build: { done: 2, total: 3 }, wrap: { done: 1, total: 1 } };
  const s = M.statesOf(PHASES, 'goals', { start: true, build: true }, tally);
  assert.deepEqual(s.map((p) => [p.id, p.done, p.work, p.current]), [
    ['start', true, undefined, undefined], // no entry names it: the switch
    ['build', false, { done: 2, total: 3 }, true], // entries decide; the switch does not
    ['wrap', true, { done: 1, total: 1 }, undefined],
  ]);
  const all = M.statesOf(PHASES, 'goals', {}, { build: { done: 3, total: 3 } });
  assert.deepEqual(all.map((p) => [p.id, p.done]), [['start', false], ['build', true], ['wrap', false]]);
  assert.equal(M.statesOf(PHASES, 'goals', {}, { build: { done: 0, total: 0 } })[1].done, false, 'no entries counted: not "all done"');
});

await test('parallel: each phase gets its count, none is current, an empty phase is not done, the switches are not read', () => {
  const tally = { start: { done: 2, total: 2 }, build: { done: 1, total: 4 } };
  const s = M.statesOf(PHASES, 'parallel', { wrap: true }, tally);
  assert.deepEqual(s.map((p) => [p.id, p.done, p.work, p.current, Object.hasOwn(p, 'goals')]), [
    ['start', true, { done: 2, total: 2 }, undefined, false], // total > 0 and done === total
    ['build', false, { done: 1, total: 4 }, undefined, false],
    ['wrap', false, { done: 0, total: 0 }, undefined, false], // no work: an empty bar, not done, whatever the switch says
  ]);
  assert.equal(s.some((p) => p.current), false, 'none is current');
  assert.equal(s[2].icon, 'flag', 'the rest of a phase is kept');
  assert.deepEqual(M.statesOf(PHASES, 'parallel', {}, null).map((p) => [p.done, p.work]), [[false, { done: 0, total: 0 }], [false, { done: 0, total: 0 }], [false, { done: 0, total: 0 }]], 'no tally at all');
  assert.equal(M.statesOf(PHASES, 'parallel', {}, { build: { done: 0, total: 0 } })[1].done, false, 'a zero count is never done');
  assert.equal(M.statesOf(PHASES, 'parallel', {}, { build: { done: 3, total: 3 } }).some((p) => p.current), false, 'all done: still none current');
  assert.deepEqual(M.statesOf(null, 'parallel', {}, null), []);
  // a skipped phase: never done or current, and no bar count, under every measure that counts
  const skipped = M.statesOf(PHASES, 'parallel', {}, { build: { done: 2, total: 2 } }, ['build']);
  assert.deepEqual(skipped.map((p) => [p.id, p.done, p.work, p.skipped, p.current]), [['start', false, { done: 0, total: 0 }, undefined, undefined], ['build', false, undefined, true, undefined], ['wrap', false, { done: 0, total: 0 }, undefined, undefined]]);
  assert.equal(M.statesOf(PHASES, 'goals', {}, { build: { done: 2, total: 2 } }, ['build'])[1].work, undefined, 'goals: no count either');
  // a phase called like an Object member is counted as any other
  const odd = M.tallyOf([{ id: 'constructor' }], [{ phase: 'constructor', done: true }]);
  assert.deepEqual(M.statesOf([{ id: 'constructor', label: 'c' }], 'parallel', {}, odd)[0].work, { done: 1, total: 1 });
  assert.equal(M.statesOf([{ id: 'constructor', label: 'c' }], 'parallel', {}, null)[0].done, false);
});

await test('tallyOf counts a To-do-shaped summary with phase and done; one with no done, or an unknown phase, counts for nothing', () => {
  const task = (extra) => ({ kind: 'task', title: 'A task', ...extra });
  const t = M.tallyOf(PHASES, [
    task({ phase: 'build', done: true }), task({ phase: 'build', done: false }),
    task({ phase: 'build' }), // no done
    task({ phase: 'elsewhere', done: true }), // a phase the template does not have
    task({ done: true }), // names no phase
  ]);
  assert.deepEqual({ ...t }, { build: { done: 1, total: 2 } });
});

await test('a manifest may name the stored fields that fill a summary\'s phase and progress, and no others', () => {
  const { cleanManifest } = require('../server/modules.js');
  const files = new Set(['page.html']);
  const manifest = (summary) => ({ id: 'thing', name: 'Thing', version: '1.0.0', scope: ['environment'], surfaces: { page: { entry: 'page.html' } }, refs: { produces: [{ kind: 'plan', key: 'plan:{id}', summary }] } });
  assert.deepEqual(cleanManifest(manifest({ title: 'title', done: 'done', phase: 'inPhase', progress: 'pct' }), files).refs.produces[0].summary, { title: 'title', done: 'done', phase: 'inPhase', progress: 'pct' });
  assert.throws(() => cleanManifest(manifest({ title: 'title', phase: 'a b' }), files), { message: 'module.json: refs "plan" summary.phase must name a stored field' });
  assert.deepEqual(cleanManifest(manifest({ title: 'title', unknown: 'x' }), files).refs.produces[0].summary, { title: 'title' }, 'an unknown field is left out');
});

await test('the memo keeps an answer until a write, a different sig or its time; it is bounded', () => {
  const { ModuleData } = require('../server/module-data.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-phase-memo-'));
  try {
    const data = new ModuleData(dir);
    let runs = 0;
    const ask = (sig = 'a', ttl = 5000) => data.memo('x', sig, ttl, () => { runs += 1; return { runs }; });
    for (let i = 0; i < 50; i += 1) ask();
    assert.equal(runs, 1, 'fifty asks, one read');
    ask('b');
    assert.equal(runs, 2, 'another sig reads again');
    const before = data.stampOf('m', 'space:abcd1');
    data.put('m', 'space:abcd1', 'plan:a', { title: 't' });
    assert.equal(data.stampOf('m', 'space:abcd1'), before + 1, 'a write moves the stamp');
    assert.equal(data.stampOf('m', 'space:abcd2'), 0, 'another scope does not move');
    ask('b', 0);
    assert.equal(runs, 3, 'a ttl that has passed reads again');
    for (let i = 0; i < 5200; i += 1) data.memo(`n${i}`, 's', 5000, () => i);
    assert.ok(data.memos.size <= 5000, `bounded: ${data.memos.size}`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// --- the routes -----------------------------------------------------------------------------------------------------

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'check-phase-measure-'));
const root = path.join(base, 'app');
fs.mkdirSync(path.join(root, 'modules', 'pm-plans', 'src'), { recursive: true });
fs.cpSync(path.join(ROOT, 'server'), path.join(root, 'server'), { recursive: true });
for (const link of ['public', 'templates', 'node_modules', 'package.json']) fs.symlinkSync(path.join(ROOT, link), path.join(root, link));
for (const m of fs.readdirSync(path.join(ROOT, 'modules'))) fs.symlinkSync(path.join(ROOT, 'modules', m), path.join(root, 'modules', m));
fs.writeFileSync(path.join(root, 'modules', 'pm-plans', 'module.json'), JSON.stringify({
  id: 'pm-plans', name: 'Plans', version: '1.0.0', scope: ['space', 'environment'], icon: 'circle', description: 'A stand-in planner for check-phase-measure.',
  surfaces: { page: { entry: 'pm-plans.html' }, canvas: { entry: 'pm-plans.html' } },
  permissions: [
    { key: 'view', label: 'See it', default: { member: true, moderator: true, guest: true } },
    { key: 'edit', label: 'Change it', default: { member: true, moderator: true, guest: false } },
  ],
  access: { read: 'view', write: 'edit' },
  refs: { produces: [
    { kind: 'plan', name: 'Goal', key: 'plan:{id}', summary: { title: 'title', done: 'done', phase: 'phase', progress: 'progress' } },
    { kind: 'task', name: 'Task', key: 'task:{id}', summary: { title: 'title', done: 'done', phase: 'phase' } }, // To-do's shape (plan-progress-tracks.md, step 2): not a planner's kind, counted all the same
    { kind: 'note', name: 'Note', key: 'note:{id}', summary: { title: 'title', phase: 'phase' } }, // names a phase but has no done state: never counted
  ] },
}, null, 2));
fs.writeFileSync(path.join(root, 'modules', 'pm-plans', 'src', 'pm-plans.html'), '<!DOCTYPE html><html><head><style>/*__CSS__*/</style></head><body><script>/*__JS__*/</script></body></html>');
fs.writeFileSync(path.join(root, 'modules', 'pm-plans', 'src', 'pm-plans.css'), '');
fs.writeFileSync(path.join(root, 'modules', 'pm-plans', 'src', 'pm-plans.js'), '');

let child = null;
function startServer() {
  plainData(path.join(root, 'data')); // an environment with no template yet (a fresh install must name one), as these checks always started
  child = spawn(process.execPath, [path.join(root, 'server', 'index.js')], {
    cwd: root,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: path.join(root, 'data'), TZ: 'UTC', ADMIN_PASSWORD: 'admin-password-1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${out}`)); }, 20000);
    const onData = () => { const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve({ port: Number(m[1]) }); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
}
const stopServer = () => new Promise((resolve) => { if (!child || child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
function call(server, method, urlPath, { body, cookie } = {}) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
  const headers = { host: `127.0.0.1:${server.port}`, accept: 'application/json' };
  if (payload) { headers['content-type'] = 'application/json'; headers['content-length'] = payload.length; }
  if (cookie) headers.cookie = cookie;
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
const answer = (r) => [r.status, r.json];

try {
  const server = await startServer();
  const admin = cookieOf(await call(server, 'POST', '/api/login', { body: { login: 'admin', password: 'admin-password-1' } }));
  const asAdmin = (method, url, body) => call(server, method, url, { cookie: admin, body });
  const makeUser = async (login) => {
    const made = await asAdmin('POST', '/api/users', { login, displayName: login, role: 'member', password: `${login}-password-1` });
    assert.equal(made.status, 201, made.text);
    return { key: made.json.user.key, cookie: cookieOf(await call(server, 'POST', '/api/login', { body: { login, password: `${login}-password-1` } })) };
  };
  const mia = await makeUser('mia'); // a member
  const mo = await makeUser('mo'); // a member who moderates the space
  const ola = await makeUser('ola'); // not in the space
  const as = (who) => (method, url, body) => call(server, method, url, { cookie: who.cookie, body });
  const made = await asAdmin('POST', '/api/spaces', { name: 'Launch', members: [mia.key, mo.key] });
  assert.equal(made.status, 200, made.text);
  const space = made.json.space;
  assert.equal((await asAdmin('PATCH', `/api/users/${mo.key}/spaces/${space.id}`, { permissions: { moderator: true } })).status, 200);
  const other = (await asAdmin('POST', '/api/spaces', { name: 'Other', members: [mia.key] })).json.space;
  { const r = await asAdmin('POST', '/api/modules/bundled/pm-plans/install'); assert.equal(r.status, 201, r.text); }
  assert.equal((await asAdmin('PATCH', '/api/modules/pm-plans', { enabled: true, spaces: [space.id, other.id] })).status, 200);
  // The template: a copy of Games, its phases replaced by these three.
  assert.equal((await asAdmin('POST', '/api/environment/templates', { from: 'games', id: 'plain', name: 'Plain' })).status, 201);
  const setTemplate = async (patch) => {
    const r = await asAdmin('PATCH', '/api/environment/templates/plain', patch);
    assert.equal(r.status, 200, r.text);
  };
  await setTemplate({ phases: PHASES, phaseMeasure: 'progress' });
  assert.equal((await asAdmin('PATCH', '/api/settings', { template: 'plain' })).status, 200);
  // The two spaces were made before the environment had a template: they recorded none, so they are set to read this one.
  for (const id of [space.id, other.id]) assert.equal((await asAdmin('PATCH', `/api/spaces/${id}`, { template: 'plain' })).status, 200);
  const phasesUrl = `/api/spaces/${space.id}/phases`;
  const stored = () => JSON.parse(fs.readFileSync(path.join(root, 'data', 'app.json'), 'utf8')).spaces.find((s) => s.id === space.id);
  const states = async (who = asAdmin) => (await who('GET', phasesUrl)).json;
  const put = async (key, value, spaceId = space.id) => {
    const r = await asAdmin('PUT', `/api/modules/pm-plans/data/${encodeURIComponent(key)}?scope=space&space=${spaceId}`, { value });
    assert.equal(r.status, 200, r.text);
  };

  await test('progress: GET lists the phases with done and current; /look and the context carry the measure', async () => {
    const got = await states(as(mia));
    assert.equal(got.measure, 'progress');
    assert.deepEqual(got.phases.map((p) => [p.id, p.label, p.done, p.current, p.main, p.icon]), [['start', 'Start', false, true, undefined, undefined], ['build', 'Build', false, undefined, true, undefined], ['wrap', 'Wrap up', false, undefined, undefined, 'flag']]);
    assert.equal((await as(mia)('GET', `/api/spaces/${space.id}/look`)).json.look.phaseMeasure, 'progress');
    const ctx = (await as(mia)('GET', `/api/modules/pm-plans/context?scope=space&space=${space.id}`)).json;
    assert.equal(ctx.phaseMeasure, 'progress');
    assert.deepEqual(ctx.phases.map((p) => [p.id, p.done, p.current]), [['start', false, true], ['build', false, undefined], ['wrap', false, undefined]]);
  });

  await test('the switch: an owner and a moderator flip it, it is stored apart from the dates, the first phase not done moves on', async () => {
    assert.deepEqual(answer(await asAdmin('PUT', `${phasesUrl}/start/done`, { done: true })).map((x, i) => (i ? x.phases.map((p) => [p.id, p.done, p.current]) : x)), [200, [['start', true, undefined], ['build', false, true], ['wrap', false, undefined]]]);
    assert.deepEqual(stored().phaseDone, { start: true });
    assert.equal((await as(mo)('PUT', `${phasesUrl}/build/done`, { done: true })).status, 200, 'a moderator');
    assert.deepEqual(stored().phaseDone, { start: true, build: true });
    assert.deepEqual((await states(as(mia))).phases.map((p) => [p.id, p.done, p.current]), [['start', true, undefined], ['build', true, undefined], ['wrap', false, true]], 'a member reads it');
    // a save of the dates does not touch the switches, and a switch does not touch the dates
    assert.equal((await asAdmin('PATCH', `/api/spaces/${space.id}`, { phases: { build: { start: LATER } } })).status, 200);
    assert.deepEqual(stored().phaseDone, { start: true, build: true });
    assert.equal((await asAdmin('PUT', `${phasesUrl}/build/done`, { done: false })).status, 200);
    assert.deepEqual([stored().phaseDone, stored().phases], [{ start: true }, { build: { start: LATER } }]);
    assert.equal((await asAdmin('PUT', `${phasesUrl}/start/done`, { done: false })).status, 200);
    assert.equal('phaseDone' in stored(), false, 'the last one off stores nothing');
    assert.equal((await asAdmin('PATCH', `/api/spaces/${space.id}`, { phases: null })).status, 200);
    // a phase skipped on purpose is not done and not current: the measure goes on to the next one, and Unskip gives it back
    assert.equal((await asAdmin('PUT', `${phasesUrl}/start/done`, { done: true })).status, 200);
    assert.equal((await asAdmin('PATCH', `/api/spaces/${space.id}`, { phases: { build: { skipped: true } } })).status, 200);
    assert.deepEqual((await states()).phases.map((p) => [p.id, p.done, p.current, p.skipped]), [['start', true, undefined, undefined], ['build', false, undefined, true], ['wrap', false, true, undefined]], 'Build is skipped: Wrap is current');
    assert.equal((await asAdmin('PATCH', `/api/spaces/${space.id}`, { phases: null })).status, 200);
    assert.deepEqual((await states()).phases.map((p) => [p.id, p.done, p.current, p.skipped]), [['start', true, undefined, undefined], ['build', false, true, undefined], ['wrap', false, undefined, undefined]], 'unskipped: Build is current again');
    assert.equal((await asAdmin('PUT', `${phasesUrl}/start/done`, { done: false })).status, 200);
  });

  await test('refusals, each with its status and one sentence, and nothing changed', async () => {
    const before = JSON.stringify(stored());
    assert.deepEqual(answer(await as(mia)('PUT', `${phasesUrl}/start/done`, { done: true })), [403, { error: 'owners only' }], 'a member');
    assert.equal((await as(ola)('PUT', `${phasesUrl}/start/done`, { done: true })).status, 404, 'someone outside the space');
    assert.equal((await call(server, 'PUT', `${phasesUrl}/start/done`, { body: { done: true } })).status, 401, 'no sign-in');
    assert.deepEqual(answer(await asAdmin('PUT', `${phasesUrl}/nope/done`, { done: true })), [404, { error: 'There is no phase called "nope".' }]);
    assert.deepEqual(answer(await asAdmin('PUT', `${phasesUrl}/__proto__/done`, { done: true })), [404, { error: 'There is no phase called "__proto__".' }]);
    assert.deepEqual(answer(await asAdmin('PUT', `${phasesUrl}/constructor/done`, { done: true })), [404, { error: 'There is no phase called "constructor".' }]);
    for (const body of [{ done: 'true' }, { done: 1 }, { done: null }, {}, { done: [true] }]) {
      assert.deepEqual(answer(await asAdmin('PUT', `${phasesUrl}/start/done`, body)), [400, { error: 'Send done as true or false.' }], JSON.stringify(body));
    }
    assert.equal((await asAdmin('PUT', '/api/spaces/nope/phases/start/done', { done: true })).status, 404);
    assert.equal(JSON.stringify(stored()), before, 'nothing changed');
    // a moderator of another space may not
    assert.equal((await as(mo)('PUT', `/api/spaces/${other.id}/phases/start/done`, { done: true })).status, 404, 'a space they are not in');
    // the switch is not on PATCH: a hostile field there changes nothing
    assert.equal((await asAdmin('PATCH', `/api/spaces/${space.id}`, { phaseDone: { start: true } })).status, 200);
    assert.equal('phaseDone' in stored(), false, 'PATCH does not take it');
    assert.equal((await as(mo)('PATCH', `/api/spaces/${space.id}`, { phaseDone: { start: true } })).status, 403);
  });

  await test('dates: no state and no switch', async () => {
    await setTemplate({ phaseMeasure: 'dates' });
    const got = await states(as(mia));
    assert.deepEqual([got.measure, got.phases], ['dates', PHASES]);
    assert.deepEqual(answer(await asAdmin('PUT', `${phasesUrl}/start/done`, { done: true })), [409, { error: 'Phases here are measured by their dates, so Start has no Done switch.' }]);
    assert.equal('phaseDone' in stored(), false);
    assert.equal((await as(mia)('GET', `/api/modules/pm-plans/context?scope=space&space=${space.id}`)).json.phaseMeasure, 'dates');
  });

  await test('goals: entries decide, live; a phase no entry names uses the switch; only objects that name a known phase and have a done state count', async () => {
    await setTemplate({ phaseMeasure: 'goals' });
    assert.deepEqual((await states(as(mia))).phases.map((p) => [p.id, p.done, p.work, p.current]), [['start', false, undefined, true], ['build', false, undefined, undefined], ['wrap', false, undefined, undefined]], 'nothing names a phase yet: the switches');
    await put('plan:g1', { title: 'Ship it', phase: 'build', done: true, progress: 100 });
    await put('plan:g2', { title: 'Test it', phase: 'build', done: false, progress: 40 });
    await put('plan:g3', { title: 'Loose', done: false }); // names no phase
    await put('plan:g4', { title: 'Stale', phase: 'gone', done: false }); // a phase the template does not have
    await put('plan:g5', { title: 'Just a line', phase: 'build' }); // no done: not counted
    await put('note:n1', { title: 'A note', phase: 'build', done: false }); // a kind whose summary has no done: not counted
    await put('plan:o1', { title: 'Elsewhere', phase: 'build', done: false }, other.id); // another space
    let got = await states(as(mia));
    assert.deepEqual(got.phases.map((p) => [p.id, p.done, p.work, p.current]), [['start', false, undefined, true], ['build', false, { done: 1, total: 2 }, undefined], ['wrap', false, undefined, undefined]]);
    // Decision 38, as accepted: whoever may write an entry decides the goals. A raw entry naming Build with done: false keeps it not
    // done, and the owner's switch cannot say otherwise.
    assert.deepEqual(answer(await asAdmin('PUT', `${phasesUrl}/build/done`, { done: true })), [409, { error: 'Build is done when every goal and task that names it is done, so it has no Done switch.' }]);
    assert.equal(got.phases[1].done, false);
    assert.equal('phaseDone' in stored(), false, 'the refused switch stored nothing');
    // Anyone who may enter reads the counts, a link guest too; someone who may not gets the same 404 as an unknown id.
    const link = (await asAdmin('POST', `/api/spaces/${space.id}/guest-link`, {})).json.space.guestToken;
    assert.ok(link, 'a guest link');
    const viaLink = await call(server, 'GET', `${phasesUrl}?guest=${link}`);
    assert.deepEqual([viaLink.status, viaLink.json.measure, viaLink.json.phases[1].work], [200, 'goals', { done: 1, total: 2 }]);
    assert.equal((await call(server, 'GET', `/api/spaces/${other.id}/phases?guest=${link}`)).status, 404, 'that link, another space');
    assert.equal((await call(server, 'GET', phasesUrl)).status, 404, 'no sign-in and no link');
    await put('plan:g2', { title: 'Test it', phase: 'build', done: true });
    got = await states(as(mia));
    assert.deepEqual(got.phases[1], { id: 'build', label: 'Build', main: true, done: true, work: { done: 2, total: 2 } }, 'the entries all done');
    const ctx = (await as(mia)('GET', `/api/modules/pm-plans/context?scope=space&space=${space.id}`)).json;
    assert.deepEqual(ctx.phases[1], got.phases[1], 'the same in the context');
    // the switch of a phase with entries is refused; of a phase with none it works and is read
    assert.deepEqual(answer(await asAdmin('PUT', `${phasesUrl}/build/done`, { done: false })), [409, { error: 'Build is done when every goal and task that names it is done, so it has no Done switch.' }]);
    assert.equal((await asAdmin('PUT', `${phasesUrl}/start/done`, { done: true })).status, 200);
    got = await states(as(mia));
    assert.deepEqual(got.phases.map((p) => [p.id, p.done, p.current]), [['start', true, undefined], ['build', true, undefined], ['wrap', false, true]]);
    // a planner that is off is not read (the environment's enabled list decides what is on in a space, not the template: plan-template-modules.md, decision 3)
    assert.equal((await asAdmin('PATCH', '/api/modules/pm-plans', { enabled: false })).status, 200);
    assert.deepEqual((await states(as(mia))).phases[1].work, undefined, 'off: its entries name nothing');
    assert.equal((await asAdmin('PATCH', '/api/modules/pm-plans', { enabled: true })).status, 200);
    assert.deepEqual((await states(as(mia))).phases[1].work, { done: 2, total: 2 });
  });

  await test('a phase called constructor is measured by its goals and its Done switch answers 409', async () => {
    await setTemplate({ phases: [{ id: 'constructor', label: 'Build' }, { id: 'wrap', label: 'Wrap up' }], phaseMeasure: 'goals' });
    await put('plan:c1', { title: 'One', phase: 'constructor', done: true });
    await put('plan:c2', { title: 'Two', phase: 'constructor', done: false });
    let got = await states(as(mia));
    assert.deepEqual(got.phases.map((p) => [p.id, p.done, p.work, p.current]), [['constructor', false, { done: 1, total: 2 }, true], ['wrap', false, undefined, undefined]]);
    assert.deepEqual(answer(await asAdmin('PUT', `${phasesUrl}/constructor/done`, { done: true })), [409, { error: 'Build is done when every goal and task that names it is done, so it has no Done switch.' }]);
    assert.equal((await asAdmin('PUT', `${phasesUrl}/wrap/done`, { done: true })).status, 200, 'a phase no entry names still has the switch');
    await put('plan:c2', { title: 'Two', phase: 'constructor', done: true });
    got = await states(as(mia));
    assert.deepEqual(got.phases.map((p) => [p.id, p.done]), [['constructor', true], ['wrap', true]]);
    assert.equal((await asAdmin('PUT', `${phasesUrl}/wrap/done`, { done: false })).status, 200);
    await setTemplate({ phases: PHASES, phaseMeasure: 'goals' });
  });

  await test('a phase named in a way that is not a phase id counts for nothing', async () => {
    await put('plan:h1', { title: 'Odd', phase: 'Build Phase!', done: false, progress: 250 });
    await put('plan:h2', { title: 'Odd2', phase: 'wrap', done: false, progress: -5 });
    await put('plan:h3', { title: 'Odd3', phase: 'wrap', done: false, progress: 'lots' });
    // a stored phase that is not a phase id never counts, whatever it holds
    assert.equal((await states(as(mia))).phases[2].work.total, 2, 'wrap counts the two with a real id');
  });

  // Work that fills phases, in a template of its own phases so the entries above count for nothing here (plan-progress-tracks.md, step 1).
  const WORK = [{ id: 'design', label: 'Design', color: '#1e5fd0' }, { id: 'dev', label: 'Development', icon: 'code' }, { id: 'product', label: 'Product' }];
  const P_RULE = require('../public/phases.js');
  const putEnv = async (key, value) => {
    const r = await asAdmin('PUT', `/api/modules/pm-plans/data/${encodeURIComponent(key)}?scope=environment`, { value });
    assert.equal(r.status, 200, r.text);
  };

  await test('goals: a task counts like a goal, and the line reads "3 of 5 done"', async () => {
    await setTemplate({ phases: WORK, phaseMeasure: 'goals' });
    await put('plan:d1', { title: 'A goal', phase: 'design', done: true });
    await put('plan:d2', { title: 'Another goal', phase: 'design', done: false });
    await put('task:t1', { title: 'A task', phase: 'design', done: true });
    await put('task:t2', { title: 'Another task', phase: 'design', done: true });
    await put('task:t8', { title: 'Still to do', phase: 'design', done: false });
    await put('task:t3', { title: 'A task for dev', phase: 'dev', done: false });
    await put('task:t4', { title: 'No done state', phase: 'design' }); // no done: not counted
    await put('task:t5', { title: 'Unknown phase', phase: 'ops', done: true }); // not one of the template's phases
    await put('task:t6', { title: 'No phase', done: true });
    await putEnv('task:e1', { title: 'On the environment list', phase: 'design', done: false }); // only a space's own objects count
    const got = await states(as(mia));
    assert.equal(got.measure, 'goals');
    assert.deepEqual(got.phases.map((p) => [p.id, p.done, Object.hasOwn(p, 'goals'), p.work, p.current]), [['design', false, false, { done: 3, total: 5 }, true], ['dev', false, false, { done: 0, total: 1 }, undefined], ['product', false, false, undefined, undefined]]);
    assert.equal(P_RULE.tallyWords(got), '3 of 5 done', 'the strip and the sheet say "3 of 5 done", not "goals"');
    assert.equal(P_RULE.ruleWords('goals'), 'Set by work: a phase is done when every goal and task in it is done.');
    // a task counts toward the Done switch's refusal too
    assert.deepEqual(answer(await asAdmin('PUT', `${phasesUrl}/dev/done`, { done: true })), [409, { error: 'Development is done when every goal and task that names it is done, so it has no Done switch.' }]);
    await put('task:t3', { title: 'A task for dev', phase: 'dev', done: true });
    assert.equal((await states(as(mia))).phases[1].done, true, 'a task done finishes its phase');
    // a module that maps no phase counts for nothing: the note kind names one but has no done state
    await put('note:n2', { title: 'A note', phase: 'product', done: true });
    assert.equal((await states(as(mia))).phases[2].work, undefined);
  });

  await test('parallel: each phase is a bar with its work; no current phase, no Done switch, a skipped phase has no bar', async () => {
    await setTemplate({ phaseMeasure: 'parallel' });
    const before = JSON.stringify(stored());
    const got = await states(as(mia));
    assert.equal(got.measure, 'parallel');
    assert.deepEqual(got.phases.map((p) => [p.id, p.label, p.color, p.icon, p.done, p.work, p.current, Object.hasOwn(p, 'goals')]), [
      ['design', 'Design', '#1e5fd0', undefined, false, { done: 3, total: 5 }, undefined, false],
      ['dev', 'Development', undefined, 'code', true, { done: 1, total: 1 }, undefined, false],
      ['product', 'Product', undefined, undefined, false, { done: 0, total: 0 }, undefined, false], // no work: an empty bar, not done
    ], 'the shape of GET /phases');
    assert.equal(P_RULE.tallyWords(got), '4 of 6 done', 'the line across all the bars');
    assert.equal(P_RULE.ruleWords(got.measure), 'Fills as work is done.');
    assert.equal(P_RULE.phaseTrack(P_RULE.timelineOf(WORK, {}, { created: new Date().toISOString(), measure: got.measure }), LATER, got, null, null), null, 'no track under parallel');
    assert.equal((await as(mia)('GET', `/api/spaces/${space.id}/look`)).json.look.phaseMeasure, 'parallel');
    const ctx = (await as(mia)('GET', `/api/modules/pm-plans/context?scope=space&space=${space.id}`)).json;
    assert.equal(ctx.phaseMeasure, 'parallel');
    assert.deepEqual(ctx.phases.map((p) => [p.id, p.done, p.work]), got.phases.map((p) => [p.id, p.done, p.work]), 'the same in the context (host.phases())');
    // no Done switch, for anyone allowed to use one: 400 with the plan's sentence, and nothing stored
    for (const id of ['design', 'product']) {
      assert.deepEqual(answer(await asAdmin('PUT', `${phasesUrl}/${id}/done`, { done: true })), [400, { error: "Phases here fill from their work, so there is no Done switch." }], id);
    }
    assert.equal((await as(mo)('PUT', `${phasesUrl}/design/done`, { done: true })).status, 400, 'a moderator');
    assert.equal((await as(mia)('PUT', `${phasesUrl}/design/done`, { done: true })).status, 403, 'a member is still refused first');
    assert.equal(JSON.stringify(stored()), before, 'nothing stored');
    // the work moves the bar live
    await put('task:t7', { title: 'Last one', phase: 'product', done: true });
    assert.deepEqual((await states(as(mia))).phases[2], { id: 'product', label: 'Product', done: true, work: { done: 1, total: 1 } });
    // a phase skipped on purpose is not done and has no bar count, even with work naming it
    assert.equal((await asAdmin('PATCH', `/api/spaces/${space.id}`, { phases: { dev: { skipped: true } } })).status, 200);
    assert.deepEqual((await states()).phases.map((p) => [p.id, p.done, p.work, p.skipped, p.current]), [['design', false, { done: 3, total: 5 }, undefined, undefined], ['dev', false, undefined, true, undefined], ['product', true, { done: 1, total: 1 }, undefined, undefined]]);
    // and the answer says how many objects name it (dev has one), so that work is not lost silently; it says nothing when none do
    assert.equal((await states()).skippedWork, 1, 'one object names the skipped phase');
    assert.equal(Object.hasOwn((await states(as(mia))), 'skippedWork'), true, 'a member reads it as the owner does');
    assert.equal((await asAdmin('PATCH', `/api/spaces/${space.id}`, { phases: null })).status, 200);
    assert.equal(Object.hasOwn(await states(), 'skippedWork'), false, 'no skipped phase: no count in the answer');
    // a module that is off counts for nothing
    assert.equal((await asAdmin('PATCH', '/api/modules/pm-plans', { enabled: false })).status, 200);
    assert.deepEqual((await states(as(mia))).phases.map((p) => p.work), [{ done: 0, total: 0 }, { done: 0, total: 0 }, { done: 0, total: 0 }]);
    assert.equal((await asAdmin('PATCH', '/api/modules/pm-plans', { enabled: true })).status, 200);
    assert.deepEqual((await states(as(mia))).phases[0].work, { done: 3, total: 5 });
    // one phase is a single bar; an empty list answers no bars
    await setTemplate({ phases: [WORK[0]] });
    assert.deepEqual((await states(as(mia))).phases.map((p) => [p.id, p.work]), [['design', { done: 3, total: 5 }]]);
    await setTemplate({ phases: [] });
    assert.deepEqual(answer(await as(mia)('GET', phasesUrl)), [200, { measure: 'parallel', phases: [], gone: [] }]);
    // side by side bars may have their own start and end, overlapping allowed (plan-phase-pace.md, decision 4); the sequence's
    // rules do not apply, an end before its start is refused with the rule's sentence, and nothing of a refusal is stored
    await setTemplate({ phases: WORK, phaseMeasure: 'parallel' });
    const bars = { design: { start: '2026-01-05', end: '2026-03-30' }, dev: { start: '2026-01-05', end: '2026-02-10' }, product: { start: '2026-02-01', end: '2026-02-28' } };
    assert.equal((await asAdmin('PATCH', `/api/spaces/${space.id}`, { phases: bars })).status, 200, 'overlapping bars, each with an end');
    assert.deepEqual(stored().phases, bars, 'stored as sent');
    assert.deepEqual(P_RULE.barSpansOf(WORK, stored().phases), bars, 'each bar its own span');
    assert.deepEqual(answer(await asAdmin('PATCH', `/api/spaces/${space.id}`, { phases: { dev: { start: '2026-02-10', end: '2026-02-01' } } })), [400, { error: "Development can't end before it starts, 2026-02-10." }]);
    assert.deepEqual(answer(await asAdmin('PATCH', `/api/spaces/${space.id}`, { phases: { dev: { start: 'soon' } } })), [400, { error: "Development's start must be a day written as YYYY-MM-DD." }]);
    assert.deepEqual(stored().phases, bars, 'nothing of a refusal is stored');
    // the same dates under a measure in order are refused: only the main and the last phase have an end there
    await setTemplate({ phases: WORK, phaseMeasure: 'goals' });
    assert.equal((await asAdmin('PATCH', `/api/spaces/${space.id}`, { phases: bars })).status, 400, 'in order, the sequence\'s rules apply');
    assert.equal((await asAdmin('PATCH', `/api/spaces/${space.id}`, { phases: null })).status, 200);
    // under every other measure a phase that work names carries `work` too (for its pace); never a `goals` field
    for (const measure of ['dates', 'progress', 'goals']) {
      await setTemplate({ phases: WORK, phaseMeasure: measure });
      const got2 = await states(as(mia));
      assert.equal(got2.measure, measure);
      assert.deepEqual(got2.phases.map((p) => [p.id, p.work, Object.hasOwn(p, 'goals')]), [['design', { done: 3, total: 5 }, false], ['dev', { done: 1, total: 1 }, false], ['product', { done: 1, total: 1 }, false]], `${measure}: work on each phase work names`);
      const ctx2 = (await as(mia)('GET', `/api/modules/pm-plans/context?scope=space&space=${space.id}`)).json;
      assert.deepEqual(ctx2.phases.map((p) => p.work), got2.phases.map((p) => p.work), `${measure}: the same in the context (host.phases())`);
    }
    // under goals the work decides done (decision 38); under progress the switch does, whatever the work says
    await setTemplate({ phases: WORK, phaseMeasure: 'goals' });
    assert.deepEqual((await states(as(mia))).phases.map((p) => [p.id, p.done]), [['design', false], ['dev', true], ['product', true]]);
    await setTemplate({ phases: WORK, phaseMeasure: 'progress' });
    assert.deepEqual((await states(as(mia))).phases.map((p) => [p.id, p.done]), [['design', false], ['dev', false], ['product', false]]);
    await setTemplate({ phases: PHASES, phaseMeasure: 'goals' });
  });

  await test('the real To-do: its manifest\'s task summary carries phase, and a done task naming a phase moves a goals phase and a parallel bar', async () => {
    const { onRunner } = await import('./module-actions-harness.mjs');
    const WORK2 = [{ id: 'design', label: 'Design' }, { id: 'dev', label: 'Development' }];
    const url = `/api/spaces/${other.id}/phases`;
    { const r = await asAdmin('POST', '/api/modules/bundled/todo/install'); assert.ok(r.status === 201 || r.status === 200, r.text); }
    assert.equal((await asAdmin('PATCH', '/api/modules/todo', { enabled: true, spaces: [other.id] })).status, 200);
    // The stored tasks are what the real actions library writes (the runner agents' requests go through), so the field name is the library's.
    const world = { space: { id: other.id, name: 'Other' }, phases: WORK2, rows: {} };
    const ask = (action, input, rows) => onRunner('todo', action, input, { ...world, rows }, { kinds: ['task'], now: Date.now(), carrier: 'server' });
    const putTask = async (id, value) => {
      const r = await asAdmin('PUT', `/api/modules/todo/data/${encodeURIComponent(`task:${id}`)}?scope=space&space=${other.id}`, { value });
      assert.equal(r.status, 200, r.text);
    };
    const made = await ask('createTask', { title: 'Wireframes', phase: 'design' }, {});
    const open = made.writes[0].value;
    assert.equal(open.phase, 'design');
    await putTask('r1', open);
    await putTask('r2', (await ask('createTask', { title: 'Mockups', phase: 'Design' }, {})).writes[0].value);
    await putTask('r3', (await ask('createTask', { title: 'No phase' }, {})).writes[0].value);
    const rows = { 'task:r1': open };
    const done = (await ask('setTaskDone', { task: { module: 'todo', kind: 'task', id: 'r1', scope: 'space', space: other.id }, done: true }, rows)).writes[0].value;
    assert.equal(done.phase, 'design', 'ticking keeps the phase');
    await setTemplate({ phases: WORK2, phaseMeasure: 'goals' });
    const read = async () => (await as(mia)('GET', url)).json;
    assert.deepEqual((await read()).phases.map((p) => [p.id, p.work]), [['design', { done: 0, total: 2 }], ['dev', undefined]], 'two open tasks name Design; the third names none');
    await putTask('r1', done);
    assert.deepEqual((await read()).phases.map((p) => [p.id, p.work]), [['design', { done: 1, total: 2 }], ['dev', undefined]], 'a done task moves a goals phase');
    await setTemplate({ phaseMeasure: 'parallel' });
    assert.deepEqual((await read()).phases.map((p) => [p.id, p.work, p.done]), [['design', { done: 1, total: 2 }, false], ['dev', { done: 0, total: 0 }, false]], 'and a parallel bar');
    // Cleared ("" on updateTask) it names no phase, so it counts for nothing.
    const cleared = (await ask('updateTask', { task: { module: 'todo', kind: 'task', id: 'r1', scope: 'space', space: other.id }, phase: '' }, { 'task:r1': done })).writes[0].value;
    assert.equal('phase' in cleared, false);
    await putTask('r1', cleared);
    assert.deepEqual((await read()).phases.map((p) => p.work), [{ done: 0, total: 1 }, { done: 0, total: 0 }], 'a cleared task leaves the bar');
    assert.equal((await asAdmin('PATCH', '/api/modules/todo', { enabled: false })).status, 200);
    await setTemplate({ phases: PHASES, phaseMeasure: 'goals' });
  });

  await test('a stale switch stays when the template drops the phase; the owner still reads the rest', async () => {
    await setTemplate({ phaseMeasure: 'progress' });
    assert.equal((await asAdmin('PUT', `${phasesUrl}/wrap/done`, { done: true })).status, 200);
    await setTemplate({ phases: PHASES.filter((p) => p.id !== 'wrap') });
    assert.deepEqual(stored().phaseDone, { start: true, wrap: true }, 'kept as stored');
    assert.deepEqual((await states(as(mia))).phases.map((p) => [p.id, p.done]), [['start', true], ['build', false]]);
    assert.equal((await asAdmin('PUT', `${phasesUrl}/wrap/done`, { done: false })).status, 404, 'a phase the template lacks is refused');
    assert.deepEqual(stored().phaseDone, { start: true, wrap: true });
  });

  await test('a big planner: 5,000 entries answer warm inside the budget, and a write shows on the next ask', async () => {
    await setTemplate({ phaseMeasure: 'goals' });
    await stopServer();
    const file = path.join(root, 'data', 'modules', 'pm-plans', 'data', `space-${space.id}.json`);
    const rows = {};
    const at = new Date().toISOString();
    for (let i = 0; i < 5000; i += 1) rows[`plan:b${i}`] = { value: { title: `Goal ${i}`, phase: 'build', done: i % 2 === 0 }, version: 1, updatedAt: at, by: 'seed' };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(rows));
    const big = await startServer();
    const cookie = cookieOf(await call(big, 'POST', '/api/login', { body: { login: 'admin', password: 'admin-password-1' } }));
    const get = () => call(big, 'GET', phasesUrl, { cookie });
    const cold = await get();
    assert.deepEqual(cold.json.phases[1].work, { done: 2500, total: 5000 });
    const t0 = process.hrtime.bigint();
    const warm = await get();
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    assert.deepEqual(warm.json.phases[1].work, { done: 2500, total: 5000 });
    assert.ok(ms < 50, `a warm ask took ${ms.toFixed(1)} ms`);
    const t1 = process.hrtime.bigint();
    const many = await Promise.all(Array.from({ length: 50 }, () => get()));
    const total = Number(process.hrtime.bigint() - t1) / 1e6;
    assert.ok(many.every((r) => r.json.phases[1].work.total === 5000));
    assert.ok(total < 1000, `fifty asks took ${total.toFixed(0)} ms`);
    const w = await call(big, 'PUT', `/api/modules/pm-plans/data/plan%3Ab1?scope=space&space=${space.id}`, { cookie, body: { value: { title: 'Goal 1', phase: 'build', done: true } } });
    assert.equal(w.status, 200, w.text);
    assert.deepEqual((await get()).json.phases[1].work, { done: 2501, total: 5000 }, 'the next ask sees the write');
    const del = await call(big, 'DELETE', `/api/modules/pm-plans/data/plan%3Ab3?scope=space&space=${space.id}`, { cookie });
    assert.equal(del.status, 200, del.text);
    assert.deepEqual((await get()).json.phases[1].work, { done: 2501, total: 4999 }, 'and a delete');
    await stopServer();
    fs.rmSync(file);
    await startServer();
  });

  await test('the server keeps working after a restart: the switches are read from the file', async () => {
    await stopServer();
    const again = await startServer();
    const cookie = cookieOf(await call(again, 'POST', '/api/login', { body: { login: 'admin', password: 'admin-password-1' } }));
    const got = (await call(again, 'GET', phasesUrl, { cookie })).json;
    assert.deepEqual(got.phases.map((p) => [p.id, p.done, p.current]), [['start', true, undefined], ['build', false, true]]);
  });
} finally {
  await stopServer();
  fs.rmSync(base, { recursive: true, force: true });
}

if (failed) { console.error(`check-phase-measure: ${failed} failed, ${n} passed`); process.exit(1); }
console.log(`check-phase-measure: ${n} checks passed`);
