#!/usr/bin/env node
/*
 * check-space-dashboard.mjs -- the Dashboard's read and the leave mark (documentation/plans/plan-project-dashboard.md, step 2,
 * and its Verify "Step 2" list).
 *   - The visits record (server/visits.js): `left` is stored, read back, dropped with the space; entering settles a lost leave
 *     mark to the entry before; `sinceOf` is null on a first visit; `of` stays { home, spaces }.
 *   - The pure rules (server/space-dashboard.js): pace needs three dated objects, counts planned by due day and done by
 *     finished day, done only to today; the story's three rules (a phase started, a phase finished early, on time or late,
 *     the first and latest finish).
 *   - A real server (TZ America/New_York, no LiveKit) with To-do, Polls, the Calendar and Project on, three members, a space
 *     closed for set up and one the reader is not in:
 *       since comes from the leave mark; falls back to the earlier entry when the leave mark is lost; is null on a first
 *       visit; does not move on a second read; others' changes only (messages, made, changed, who);
 *       Today's New for a space counts from the same leave mark (open question 2);
 *       a module the role cannot read gives no row, count, area or door;
 *       an object's contents never leave (only title, state and who); a guest is 403; the access key and signed out 401; an
 *       agent 403; a bad tz 400; a space the person may not enter is 404 with one sentence and no name;
 *       the person's own rows are in `you` and not in `attention`, `working` or `coming`;
 *       pace, the work split and areas match the seeded objects;
 *       an owner and the admin outside the member list get the Dashboard (what their role reads, their own marks); a plain
 *       member outside it 404;
 *       POST /api/today/seen { space, left: true } marks the leave; a bad leave body is 400, a space not theirs 404.
 *   check-today runs unchanged beside it (Today's walk is the one this read uses).
 * No network beyond localhost.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { Visits } = require('../server/visits.js');
const { paceOf, storyOf } = require('../server/space-dashboard.js');
const { cleanManifest } = require('../server/modules.js');
const { zipFiles } = require('../server/module-build.js');

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};

// --- the visits record -------------------------------------------------------------------------------------------------
await test('the cards\' heads are one recipe (plan-left-nav-cards.md, "The one recipe"): the cover and the faint icon, the You card only sets its colour', () => {
  const css = fs.readFileSync(new URL('../public/sdk/system.css', import.meta.url), 'utf8');
  assert.equal(css.match(/--space-cover:/g).length, 1, '--space-cover is written once');
  assert.equal(css.match(/--space-ghost:/g).length, 1, '--space-ghost is written once');
  assert.match(css, /\n\.sdk-dash-card-head \{[^}]*background: var\(--space-cover\);/);
  assert.match(css, /\n\.sdk-dash-card-picture \{[^}]*color: var\(--space-ghost\);/);
  assert.deepEqual([...css.matchAll(/data-kind="you"\][^{]*\{[^}]*\}/g)].map((m) => m[0]), ['data-kind="you"] { --space-tone: var(--accent-fill); }']);
});

await test('visits: left is stored and read back; entering settles a lost leave mark; since is null on a first visit', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-dash-visits-'));
  let clock = 1000;
  const v = new Visits(dir, () => clock);
  assert.equal(v.sinceOf('mia', 'a'), null, 'nothing yet');
  v.mark('mia', 'a'); // entered at 1000
  assert.equal(v.sinceOf('mia', 'a'), null, 'a first visit has no since');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'visits.json'), 'utf8')).people.mia, { home: null, spaces: { a: 1000 } }, 'no left key while there is none');
  clock = 2000; v.markLeft('mia', 'a');
  clock = 3000; v.mark('mia', 'a');
  assert.equal(v.sinceOf('mia', 'a'), 2000, 'since is the leave mark');
  assert.equal(v.sinceOf('mia', 'a'), 2000, 'reading it again moves nothing');
  clock = 4000; v.mark('mia', 'a'); // the leave mark after 3000 was lost
  assert.equal(v.sinceOf('mia', 'a'), 3000, 'lost: the entry before this one');
  assert.deepEqual(v.of('mia'), { home: null, spaces: { a: 4000 } }, 'of() is { home, spaces } as Today reads it');
  assert.deepEqual(v.leftOf('mia'), { a: 3000 });
  const back = new Visits(dir);
  assert.equal(back.sinceOf('mia', 'a'), 3000, 'read back from the file');
  back.forgetSpace('a');
  assert.deepEqual([back.sinceOf('mia', 'a'), back.of('mia').spaces], [null, {}], 'dropped with the space');
  fs.rmSync(dir, { recursive: true, force: true });
});

// --- the pure rules ----------------------------------------------------------------------------------------------------
const obj = (title, { due = null, fin = null, done = Boolean(fin), phase, work = true } = {}) => ({ work, done, fin, due: due ? { day: due } : null, summary: { phase }, base: { title } });
await test('pace: null under three dated objects; planned by due day, done by finished day, done only to today', () => {
  assert.equal(paceOf([obj('a', { due: '2026-12-01' }), obj('b', { due: '2026-12-02' })], '2026-12-10', []), null);
  const p = paceOf([
    obj('a', { due: '2026-12-01', fin: '2026-11-30' }), obj('b', { due: '2026-12-08', fin: '2026-12-09' }), obj('c', { due: '2026-12-20' }),
  ], '2026-12-10', [{ label: 'Build', color: '#123456', start: '2026-12-01', end: '2026-12-31', dated: true, current: true }, { label: 'Skip', color: '#000000', start: null, end: null, dated: false }]);
  assert.deepEqual([p.from, p.to], ['2026-11-30', '2026-12-20']);
  assert.deepEqual(p.planned, [['2026-11-30', 0], ['2026-12-07', 1], ['2026-12-14', 2], ['2026-12-20', 3]]);
  assert.deepEqual(p.done, [['2026-11-30', 1], ['2026-12-07', 1], ['2026-12-10', 2]], 'weekly to today, today included, nothing after');
  assert.deepEqual(p.bands, [{ label: 'Build', color: '#123456', start: '2026-12-01', end: '2026-12-31', dated: true }], 'only dated phases');
});
await test('story: a phase started, a phase finished early, on time or late, the first and latest finish; newest first', () => {
  const bands = [
    { id: 'design', label: 'Design', start: '2026-11-01', end: '2026-11-20', dated: true },
    { id: 'build', label: 'Build', start: '2026-11-21', end: '2026-12-15', dated: true },
    { id: 'test', label: 'Test', start: '2026-12-16', end: '2026-12-31', dated: true },
  ];
  const story = storyOf([
    obj('Sketch', { fin: '2026-11-18', phase: 'design' }), obj('Logo', { fin: '2026-11-23', phase: 'design' }),
    obj('Oven', { fin: '2026-12-01', phase: 'build' }), obj('Walls', { phase: 'build' }),
  ], bands, '2026-12-10');
  assert.deepEqual(story, [
    { day: '2026-12-01', text: 'Latest finished: Oven' },
    { day: '2026-11-23', text: 'Design finished 3 days late' },
    { day: '2026-11-21', text: 'Build started 21 November' },
    { day: '2026-11-01', text: 'Design started 1 November' },
    { day: '2026-11-18', text: 'First finished: Sketch' },
  ].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0)), 'Test has not started; Build is not finished');
  const early = storyOf([obj('Sketch', { fin: '2026-11-17', phase: 'design' })], bands.slice(0, 1), '2026-12-10');
  assert.ok(early.some((s) => s.text === 'Design finished 3 days early'));
  const onTime = storyOf([obj('Sketch', { fin: '2026-11-20', phase: 'design' })], bands.slice(0, 1), '2026-12-10');
  assert.ok(onTime.some((s) => s.text === 'Design finished on time'));
  assert.equal(onTime.filter((s) => /finished:/.test(s.text)).length, 1, 'one finish is first, not also latest');
});

// --- the manifest's ready line ----------------------------------------------------------------------------------------------
const kindOf = (extra) => ({
  id: 'ready-test', name: 'Ready test', version: '1.0.0', scope: ['space'], description: 'x',
  surfaces: { canvas: { entry: 'canvas.html' } },
  refs: { produces: [{ kind: 'thing', name: 'Thing', key: 'thing:{id}', summary: { title: 'title', done: 'done' }, ...extra }] },
});
await test('manifest: a bad today.ready is refused with one sentence, a good one is kept', () => {
  const files = { has: () => true };
  const good = { field: 'state', is: ['review', 'test'], label: 'Ready to test' };
  const refused = (ready, message) => assert.throws(() => cleanManifest(kindOf({ today: { ready } }), files), { message: `module.json: refs "thing" today.${message}` });
  refused(true, 'ready must be an object with field, is and label');
  refused([], 'ready must be an object with field, is and label');
  refused({ ...good, extra: 1 }, 'ready.extra is not used; use field, is and label');
  for (const f of [undefined, '', 'a b', 3, 'done-at', '9lives']) refused({ ...good, field: f }, 'ready.field must name a stored field');
  const IS = 'ready.is must list 1 to 8 values: words of up to 40 characters, numbers, or true or false';
  for (const v of [undefined, 'review', [], [''], [null], [{}], [['a']], ['x'.repeat(41)], ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']]) refused({ ...good, is: v }, IS);
  const LABEL = 'ready.label must be the words for the group, 1 to 40 characters';
  for (const l of [undefined, '', '   ', 7, 'x'.repeat(41)]) refused({ ...good, label: l }, LABEL);
  assert.deepEqual(cleanManifest(kindOf({ today: { ready: { ...good, is: ['review', 'review', 2, true], label: ' Ready to test ' } } }), files).refs.produces[0].today, { ready: { field: 'state', is: ['review', 2, true], label: 'Ready to test' } }, 'kept, tidied');
  assert.deepEqual(cleanManifest(kindOf({ today: { due: false, ready: good } }), files).refs.produces[0].today, { ready: good }, 'ready alone is a today block');
  assert.equal('today' in cleanManifest(kindOf({}), files).refs.produces[0], false, 'a kind without ready gives nothing');
});

// --- a real server -----------------------------------------------------------------------------------------------------
const NY = 'America/New_York';
const servers = [];
async function startServer(dir) {
  plainData(dir);
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dir, TZ: NY, ADMIN_PASSWORD: 'testpass1234', AGENT_TOKENS: 'true', LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${out}`)); }, 20000);
    const onData = (d) => { out += d; const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
  const srv = { child, dir, port };
  srv.call = async (method, urlPath, { body, token } = {}) => {
    const headers = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers.authorization = `Bearer ${token}`;
    const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, text };
  };
  servers.push(srv);
  return srv;
}
const stop = (s) => new Promise((resolve) => { if (s.child.exitCode !== null || s.child.signalCode !== null) return resolve(); s.child.once('exit', resolve); s.child.kill('SIGTERM'); });
const nyDay = (k = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: NY, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + k * 86400000));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

try {
  const srv = await startServer(fs.mkdtempSync(path.join(os.tmpdir(), 'check-space-dashboard-')));
  const admin = (await srv.call('POST', '/api/login', { body: { login: 'admin', password: 'testpass1234' } })).json.token;
  for (const m of ['todo', 'polls', 'calendar', 'schedule']) {
    assert.equal((await srv.call('POST', `/api/modules/bundled/${m}/install`, { token: admin, body: {} })).status, 201, `${m} installs`);
    assert.equal((await srv.call('PATCH', `/api/modules/${m}`, { token: admin, body: { enabled: true, allSpaces: true } })).status, 200, `${m} turns on`);
  }
  const mk = async (login) => {
    const r = await srv.call('POST', '/api/users', { token: admin, body: { login, displayName: login, role: 'member', password: 'memberpass1234' } });
    assert.equal(r.status, 201, r.text);
    return { key: r.json.user.key, token: (await srv.call('POST', '/api/login', { body: { login, password: 'memberpass1234' } })).json.token };
  };
  const space = async (name, members) => {
    const r = await srv.call('POST', '/api/spaces', { token: admin, body: { name, members } });
    assert.equal(r.status, 200, r.text);
    await srv.call('PATCH', `/api/spaces/${r.json.space.id}`, { token: admin, body: { members } });
    return r.json.space.id;
  };
  const put = async (moduleId, key, value, spaceId, token = admin) => {
    const r = await srv.call('PUT', `/api/modules/${moduleId}/data/${encodeURIComponent(key)}?scope=space&space=${spaceId}`, { token, body: { value } });
    assert.equal(r.status, 200, `${moduleId} ${key}: ${r.text}`);
  };
  const mia = await mk('mia');
  const otto = await mk('otto');
  const ann = await mk('ann');
  const A = await space('Linden Bakery', [mia.key, otto.key, ann.key]);
  const B = await space('Hidden Bakery', [mia.key, otto.key]);
  const C = await space('Otto Only', [otto.key]);
  const work = (id, title, end, owners, more = {}) => ['schedule', `plan:${id}`, { id, kind: 'work', title, end, owners, done: false, ...more }];
  const task = (id, title, due, more = {}) => ['todo', `task:${id}`, { id, title, notes: 'SECRET NOTES', due, done: false, ...more }];
  for (const [m, key, value] of [
    work('s1', 'Kitchen plan', nyDay(-10), [otto.key], { start: nyDay(-20), done: true, doneOn: nyDay(-12) }),
    work('s2', 'Menu draft', nyDay(-5), [mia.key], { done: true, doneOn: nyDay(-3) }),
    work('s3', 'Proofread menu', nyDay(-2), [mia.key]),
    work('s4', 'Order ovens', nyDay(-1), [otto.key]),
    work('s5', 'Paint walls', nyDay(3), []),
    work('s6', 'Grand opening', nyDay(30), [ann.key], { progress: 40 }),
    task('t1', 'Buy flour', nyDay(-3)),
    task('t2', 'Sweep floor', nyDay(-4), { done: true, doneAt: Date.now() - 60000 }),
    ['polls', 'poll:p1', { id: 'p1', question: 'Opening date?', options: [{ id: 'a', text: 'Mon' }, { id: 'b', text: 'Tue' }], multi: false, closed: false, closesAt: null }],
    ['calendar', 'event:e1', { id: 'e1', title: 'Supplier call', desc: 'SECRET NOTES', start: nyDay(2), end: nyDay(2), allDay: true }],
  ]) await put(m, key, value, A);
  await put(...task('b1', 'SECRET closed task', nyDay(-1)), B);
  await put(...task('c1', 'SECRET other task', nyDay(-1)), C);
  assert.equal((await srv.call('PATCH', `/api/spaces/${B}`, { token: admin, body: { closed: true } })).status, 200, 'B is closed for set up');
  const dash = (who, id = A, q = `tz=${NY}`) => srv.call('GET', `/api/spaces/${id}/dashboard?${q}`, { token: who.token });
  const seen = (who, body) => srv.call('POST', '/api/today/seen', { token: who.token, body });
  const chat = async (who, text) => assert.equal((await srv.call('POST', `/api/spaces/${A}/chat`, { token: who.token, body: { text } })).status, 200);

  await test('server: the answer has the contract\'s parts; since is null before any mark and on a first visit', async () => {
    const r = await dash(mia);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(Object.keys(r.json), ['day', 'since', 'head', 'insights', 'you', 'project', 'wide', 'tail']);
    assert.deepEqual(Object.keys(r.json.insights), ['stands', 'changed', 'next']);
    assert.deepEqual(Object.keys(r.json.wide).sort(), ['attention', 'coming', 'facts', 'factsAt', 'story', 'working']);
    assert.equal(r.json.day, nyDay(0));
    assert.equal(r.json.since, null, 'no mark yet');
    assert.deepEqual(r.json.insights.changed, { total: 0, people: 0, messages: 0, lines: [] });
    assert.deepEqual(r.json.insights.next.ready, [], 'no kind gives a ready line, so a module without one gives nothing');
    assert.deepEqual(r.json.head, { here: 0, inCall: 0, faces: [], last: null });
    assert.equal(r.json.you.week.length, 7);
    assert.equal(r.json.you.week[6].day, nyDay(0), 'the week ends today');
    assert.equal((await seen(mia, {})).status, 200, 'Home seen (Today\'s mark, older than everything below)');
    await pause(5);
    assert.equal((await seen(mia, { space: A })).status, 200, 'entered');
    assert.equal((await dash(mia)).json.since, null, 'a first visit: null');
  });

  let left1 = null;
  let entry2 = null;
  await test('server: since is the leave mark, others\' changes only, the same on a second read; Today\'s New counts from it too', async () => {
    await pause(5);
    await chat(otto, 'before mia left: not counted');
    await pause(5);
    const l = await seen(mia, { space: A, left: true });
    assert.equal(l.status, 200, l.text);
    left1 = l.json.seen;
    await pause(5);
    await chat(otto, 'hello from otto');
    await chat(otto, 'and again');
    await chat(mia, 'mia says hi');
    await put(...task('o1', 'Otto new task', nyDay(5)), A, otto.token);
    await put(...work('s4', 'Order ovens', nyDay(-1), [otto.key], { title: 'Order ovens' }), A, otto.token); // changed, made before
    await put(...task('m1', 'Mia own task', nyDay(6)), A, mia.token);
    const t = await srv.call('GET', `/api/today?tz=${NY}`, { token: mia.token });
    const entry = t.json.changed.find((e) => e.space.id === A);
    assert.equal(entry.since, left1, 'Today counts the space from the leave mark');
    assert.equal(entry.messages, 2, 'Otto\'s message before she left is not new on Home either');
    await pause(5);
    const e = await seen(mia, { space: A });
    entry2 = Date.parse(e.json.seen);
    const r = await dash(mia);
    assert.equal(r.json.since, left1);
    const c = r.json.insights.changed;
    assert.deepEqual([c.messages, c.total, c.people], [2, 2, 1], 'two messages, one made and one changed, by one person: never Mia\'s own');
    assert.deepEqual(c.lines.map((x) => [x.module.id, x.kind, x.added, x.changed, x.finished, x.by]).sort(), [['schedule', 'plan', 0, 1, 0, ['otto']], ['todo', 'task', 1, 0, 0, ['otto']]]);
    assert.doesNotMatch(JSON.stringify(c), /Mia own task|mia says hi|hello from otto/, 'counts and names, never words');
    const again = await dash(mia);
    assert.equal(again.json.since, left1, 'a second read does not move it');
    assert.deepEqual(again.json.insights.changed, c);
  });

  await test('server: a lost leave mark falls back to the entry before this one', async () => {
    await pause(5);
    assert.equal((await seen(mia, { space: A })).status, 200, 'entered again with no leave mark between');
    const r = await dash(mia);
    assert.equal(r.json.since, new Date(entry2).toISOString());
    assert.equal(new Visits(srv.dir).sinceOf(mia.key, A), entry2, 'stored as the leave mark');
  });

  await test('server: the person\'s own rows are in you, never in attention, working or coming', async () => {
    const r = await dash(mia);
    const you = [r.json.you.next?.row?.title, ...r.json.you.needs.map((x) => x.title)];
    assert.ok(you.includes('Proofread menu') && you.includes('Buy flour'), `You holds her overdue work and the overdue task anyone writes: ${JSON.stringify(you)}`);
    assert.equal(r.json.you.next.why, 'overdue');
    const att = r.json.wide.attention;
    assert.deepEqual(att.map((x) => [x.title, x.why, x.who]), [['Order ovens', 'overdue', ['otto']], ['Paint walls', 'due', 'anyone'], ['Otto new task', 'due', 'anyone'], ['Mia own task', 'due', 'anyone']], 'everyone else\'s late and due this week (To-do names nobody: its tasks are on anyone)');
    assert.ok(att.every((x) => !('at' in x)), 'the rules\' fields are left out');
    const working = r.json.wide.working;
    assert.ok(!working.some((w) => w.person !== 'anyone' && w.person.key === mia.key), 'never the person');
    assert.deepEqual(working.map((w) => [w.person === 'anyone' ? 'anyone' : w.person.name, w.open]), [['ann', 1], ['otto', 1], ['anyone', 3]]);
    assert.deepEqual(working.find((w) => w.person === 'anyone').titles, ['Paint walls', 'Otto new task']);
    const text = JSON.stringify([att, working, r.json.wide.coming]);
    assert.doesNotMatch(text, /Proofread menu|Buy flour/, 'her own rows are not repeated');
    assert.ok(r.json.wide.coming.some((d) => d.entries.some((x) => x.title === 'Supplier call')), 'coming holds the event');
  });

  await test('server: the work split, pace, areas, the doors and the story match the seeded objects', async () => {
    const r = await dash(mia);
    // Work kinds (today.due): Project's six, To-do's four (t1, t2, o1, m1). Done: s1, s2, t2. In flight: s6 (progress).
    assert.deepEqual(r.json.project.work, { open: 6, inFlight: 1, done: 3 });
    assert.deepEqual(r.json.insights.stands.work, r.json.project.work);
    assert.equal(r.json.insights.stands.finished, 2, 'finished in the last seven days: Menu draft and Sweep floor');
    const p = r.json.project.pace;
    assert.equal(p.from, nyDay(-12), 'the first finished day');
    assert.equal(p.to, nyDay(30));
    assert.deepEqual(p.planned[0], [nyDay(-12), 0]);
    assert.deepEqual(p.planned[p.planned.length - 1], [nyDay(30), 10]);
    assert.deepEqual(p.done[0], [nyDay(-12), 1]);
    assert.deepEqual(p.done[p.done.length - 1], [nyDay(0), 3]);
    assert.deepEqual(p.bands, [], 'no phases here');
    assert.deepEqual(r.json.project.areas.map((a) => [a.module, a.kind, a.done, a.total]), [['schedule', 'plan', 2, 6], ['todo', 'task', 1, 4], ['polls', 'poll', 0, 1]]);
    assert.deepEqual(r.json.tail.doors.map((d) => d.module).sort(), ['calendar', 'polls', 'schedule', 'todo']);
    const door = (id) => r.json.tail.doors.find((d) => d.module === id);
    assert.deepEqual([door('schedule').needs, door('schedule').late, door('todo').needs, door('todo').late], [1, 2, 1, 1]);
    assert.ok(r.json.wide.story.some((s) => s.text === 'First finished: Kitchen plan' && s.day === nyDay(-12)));
    assert.ok(r.json.wide.story.some((s) => s.text === 'Latest finished: Sweep floor'));
    assert.equal(r.json.insights.next.dated?.title, 'Supplier call', 'the next dated object for anyone');
    assert.equal(r.json.insights.next.phase, null);
    assert.doesNotMatch(r.text, /SECRET/, 'no object\'s contents (notes, descriptions), and nothing of another space');
    assert.ok(!r.text.includes(B) && !r.text.includes(C));
  });

  await test('server: a module the role cannot read gives no row, count, area or door', async () => {
    const role = (body) => srv.call('PATCH', '/api/roles/member', { token: admin, body });
    assert.equal((await role({ 'module.todo.view': false })).status, 200);
    try {
      const r = await dash(mia);
      assert.equal(r.status, 200, r.text);
      assert.ok(!r.json.tail.doors.some((d) => d.module === 'todo'), 'no door');
      assert.ok(!r.json.project.areas.some((a) => a.module === 'todo'), 'no area');
      assert.deepEqual(r.json.project.work, { open: 3, inFlight: 1, done: 2 }, 'not counted');
      assert.doesNotMatch(r.text, /"todo"|Buy flour|Sweep floor|Otto new task|Mia own task/, 'no row, no line, no name');
    } finally {
      assert.equal((await role({ 'module.todo.view': true })).status, 200);
    }
    assert.ok((await dash(mia)).json.tail.doors.some((d) => d.module === 'todo'), 'back again');
  });

  await test('server: who is refused: signed out, the access key, a guest, an agent, a bad tz, a space not theirs', async () => {
    const out = await srv.call('GET', `/api/spaces/${A}/dashboard`);
    assert.deepEqual([out.status, out.json.error], [401, 'sign in first']);
    const me = (await srv.call('GET', '/api/me', { token: admin })).json;
    const key = await srv.call('GET', `/api/spaces/${A}/dashboard?s=${encodeURIComponent(me.streamKey)}`);
    assert.deepEqual([key.status, key.json.error], [401, 'The access key has no Dashboard. Sign in to see one.']);
    const link = (await srv.call('POST', `/api/spaces/${A}/guest-link`, { token: admin, body: {} })).json.space.guestToken;
    const guest = await srv.call('GET', `/api/spaces/${A}/dashboard?guest=${encodeURIComponent(link)}`);
    assert.deepEqual([guest.status, guest.json.error], [403, 'Guests have no Dashboard.']);
    assert.equal((await srv.call('PATCH', '/api/settings', { token: admin, body: { agents: true } })).status, 200);
    const agent = (await srv.call('POST', '/api/users', { token: admin, body: { agent: true, displayName: 'Claude' } })).json.user;
    assert.equal((await srv.call('PATCH', `/api/spaces/${A}`, { token: admin, body: { members: [mia.key, otto.key, ann.key, agent.key] } })).status, 200);
    const agentToken = (await srv.call('POST', `/api/users/${agent.key}/token`, { token: admin })).json.token;
    const asAgent = await srv.call('GET', `/api/spaces/${A}/dashboard`, { token: agentToken });
    assert.equal(asAgent.status, 403, asAgent.text);
    const bad = await dash(mia, A, 'tz=Not/AZone');
    assert.deepEqual([bad.status, bad.json.error], [400, 'tz is a time zone, such as Europe/Lisbon.']);
    assert.equal((await dash(mia, A, '')).status, 200, 'no tz reads the server\'s zone');
    for (const [id, why] of [[C, 'not hers'], [B, 'closed for set up'], ['nosuchspace', 'not there'], ['a b', 'not an id']]) {
      const r = await dash(mia, encodeURIComponent(id));
      assert.deepEqual([r.status, r.json?.error], [404, 'There is no such space.'], why);
      assert.doesNotMatch(r.text, /Otto Only|Hidden Bakery|SECRET/, `${why}: no name`);
    }
  });

  await test('server: an owner and the admin outside the member list get the Dashboard; a plain member outside it gets 404', async () => {
    const r = await srv.call('POST', '/api/users', { token: admin, body: { login: 'olga', displayName: 'olga', role: 'owner', password: 'memberpass1234' } });
    assert.equal(r.status, 201, r.text);
    const olga = { key: r.json.user.key, token: (await srv.call('POST', '/api/login', { body: { login: 'olga', password: 'memberpass1234' } })).json.token };
    const members = (await srv.call('GET', `/api/spaces/${A}`, { token: admin })).json.space?.members || [];
    assert.ok(members.includes(mia.key) && !members.includes(olga.key), `Olga is not in the member list: ${JSON.stringify(members)}`);
    const asOwner = await dash(olga);
    assert.equal(asOwner.status, 200, asOwner.text);
    assert.ok(asOwner.json.tail.doors.some((d) => d.module === 'schedule'), 'her role reads Project there');
    assert.deepEqual(asOwner.json.project.areas.map((a) => [a.module, a.total]), [['schedule', 6], ['todo', 4], ['polls', 1]], 'the same objects a member reads');
    assert.ok(asOwner.json.wide.attention.some((x) => x.title === 'Proofread menu'), 'everyone\'s work, with whom it is on');
    const me = (await srv.call('GET', '/api/me', { token: admin })).json;
    const adminKey = me.key || me.user?.key;
    assert.ok(typeof adminKey === 'string' && adminKey && !members.includes(adminKey), `the admin (${adminKey}) is not in the member list`);
    const asAdmin = await srv.call('GET', `/api/spaces/${A}/dashboard?tz=${NY}`, { token: admin });
    assert.equal(asAdmin.status, 200, asAdmin.text);
    assert.equal(asAdmin.json.since, null, 'no mark yet');
    // The admin's marks are taken too, so their since works as anyone's.
    assert.equal((await srv.call('POST', '/api/today/seen', { token: admin, body: { space: A } })).status, 200);
    const l = await srv.call('POST', '/api/today/seen', { token: admin, body: { space: A, left: true } });
    assert.equal(l.status, 200, l.text);
    await pause(5);
    assert.equal((await srv.call('POST', '/api/today/seen', { token: admin, body: { space: A } })).status, 200);
    assert.equal((await srv.call('GET', `/api/spaces/${A}/dashboard?tz=${NY}`, { token: admin })).json.since, l.json.seen);
    const plain = await dash(ann, C);
    assert.deepEqual([plain.status, plain.json?.error], [404, 'There is no such space.'], 'a plain member outside the list');
    assert.doesNotMatch(plain.text, /Otto Only|SECRET/);
    const link = (await srv.call('POST', `/api/spaces/${A}/guest-link`, { token: admin, body: {} })).json.space.guestToken;
    assert.equal((await srv.call('GET', `/api/spaces/${A}/dashboard?guest=${encodeURIComponent(link)}`)).status, 403, 'a guest still 403');
  });

  await test('server: the leave mark refuses a bad body and a space not theirs', async () => {
    const LEFT = 'Send { "space": "<id>", "left": true } for the space left.';
    for (const body of [{ left: true }, { space: A, left: false }, { space: A, left: 'yes' }]) {
      const r = await seen(mia, body);
      assert.deepEqual([r.status, r.json?.error], [400, LEFT], JSON.stringify(body));
    }
    const shape = await seen(mia, { space: A, left: true, more: 1 });
    assert.equal(shape.status, 400);
    const notMine = await seen(mia, { space: C, left: true });
    assert.deepEqual([notMine.status, notMine.json.error], [404, 'no such space']);
    assert.equal(new Visits(srv.dir).leftOf(mia.key)[C], undefined, 'nothing marked for it');
  });

  await test('server: ready rows group with their label, one group a kind, never a done object or a hidden field', async () => {
    const page = '<!doctype html><html><head><style>\n/*__CSS__*/\n</style></head><body><main id="m"></main><script>\n/*__JS__*/\n</script></body></html>';
    const manifest = kindOf({ summary: { title: 'title', done: 'done' }, today: { ready: { field: 'state', is: ['review'], label: '{name}: ready to test' } } });
    const zip = zipFiles([['module.json', Buffer.from(JSON.stringify(manifest))], ['canvas.html', Buffer.from(page)]]);
    const up = await fetch(`http://127.0.0.1:${srv.port}/api/modules`, { method: 'POST', headers: { authorization: `Bearer ${admin}`, 'content-type': 'application/zip' }, body: zip });
    assert.equal(up.status, 201, await up.text());
    assert.equal((await srv.call('PATCH', '/api/modules/ready-test', { token: admin, body: { enabled: true, allSpaces: true } })).status, 200);
    const thing = (id, title, state, done = false) => put('ready-test', `thing:${id}`, { id, title, state, done, notes: 'SECRET NOTES' }, A);
    for (const [id, title, state, done] of [['r1', 'Menu print', 'review'], ['r2', 'Oven test', 'review'], ['r3', 'Old test', 'review', true], ['r4', 'Sign off', 'draft'], ['r5', 'Zebra', 'review'], ['r6', 'Apple', 'review'], ['r7', 'Mango', 'review'], ['r8', 'Kiwi', 'review']]) await thing(id, title, state, done);
    await put('ready-test', 'thing:o1', { id: 'o1', title: 'Other space', state: 'review', done: false }, B);
    const r = await dash(mia);
    assert.equal(r.status, 200, r.text);
    const ready = r.json.insights.next.ready;
    assert.equal(ready.length, 1, 'one group, for the one kind that gives a ready line');
    const g = ready[0];
    assert.deepEqual([g.module.id, g.module.name, g.kind, g.label, g.count], ['ready-test', 'Ready test', 'thing', 'Ready test: ready to test', 6], 'label with {name} the module\'s shown name; not the done one, not the draft, not another space');
    assert.deepEqual(g.rows.map((x) => x.title), ['Apple', 'Kiwi', 'Mango', 'Menu print', 'Oven test'], 'at most five, by title');
    assert.deepEqual(g.rows[0], { title: 'Apple', why: 'ready', when: null, end: null, allDay: false, days: null, space: g.rows[0].space, module: g.module, kind: 'thing', ref: g.rows[0].ref });
    assert.equal(g.rows[0].space.id, A);
    assert.doesNotMatch(r.text, /SECRET NOTES|Other space/, 'titles only, and nothing of another space');
    assert.deepEqual(Object.keys(r.json.insights.next), ['ready', 'dated', 'phase']);
    const o = await dash(otto);
    assert.equal(o.json.insights.next.ready[0].count, 6, 'the same for anyone who reads the module');
  });
} catch (err) {
  failed += 1;
  console.error(err.stack || err);
} finally {
  await Promise.all(servers.map(stop));
  for (const s of servers) fs.rmSync(s.dir, { recursive: true, force: true });
}

if (failed) {
  console.error(`check-space-dashboard: ${failed} failed, ${n} passed`);
  process.exit(1);
}
console.log(`check-space-dashboard: ok (${n} checks)`);
