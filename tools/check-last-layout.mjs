#!/usr/bin/env node
/*
 * check-last-layout.mjs -- Workspaces, step 11 (documentation/plans/plan-workspaces.md, decision 20, GitHub #744): the
 * layout each person last used in a space, kept on the server in DATA_DIR/layouts.json:
 *   "last": { "<user key>": { "layout": "<layout id>", "at": <ms> } }   one entry per person per space
 *   PUT /api/spaces/:id/last-layout { layout }   200 { layout }; the person comes from the session; the server writes `at`
 *   GET /api/spaces/:id/layouts                  carries the person's own `last`, only while they remember it and it can
 *                                                still be opened, and `rememberLast` (left out for a guest)
 * Remembering is the person's own choice per space, off by default (plan-settings-cleanup.md, decision 13):
 *   "remember": { "<user key>": true }            beside last, written only while true
 *   PUT /api/spaces/:id/remember-last { remember } 200 { remember }; off deletes the person's last there; while off,
 *                                                PUT .../last-layout is 409 and writes nothing
 * In-process: the Layouts class (round trip, bounds, hand-edited files, clean-up when a layout, a person or a space goes,
 * an unreadable file) and the environment copy (it leaves `last` out). Over HTTP, against a throwaway server: every kind
 * of viewer (admin, owner, moderator, member, someone outside, another space's moderator, a guest link, a door guest,
 * nobody), every bad shape, that nobody reads or writes another person's, that a hidden or gone layout is passed over
 * and comes back, the closed-space rules, and the file staying small.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { Layouts, LayoutError } = require('../server/layouts.js');
const { exportEntries, exportLayouts } = require('../server/environment-export.js');

let n = 0;
const ok = (cond, label) => { assert.ok(cond, label); n += 1; };
const same = (got, want, label) => { assert.deepEqual(got, want, label); n += 1; };
const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `check-last-layout-${name}-`));
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const blank = (name) => ({ name, modules: [] });
const shape = (name) => ({ name, shape: 'one', areas: [null] }); // a shared layout is a shape (plan-layout-picker.md, decision 5)

// --- the Layouts class ---------------------------------------------------------------------------------------------------
{
  const dir = tmp('class');
  const file = path.join(dir, 'layouts.json');
  const layouts = new Layouts(dir);
  const shared = layouts.add('s1', 'pat', { ...shape('Shared'), shared: true });
  // A workspace a person added (server/workspaces.js) may be their last too: its id, among the ids the route passes in.
  const own = { id: 'wpat234' };
  const sams = { id: 'wsam234' };
  same(layouts.lastOf('s1', 'pat'), null, 'none to begin with');
  same(layouts.lastOf('s1', null), null, 'a guest has none');
  ok(!fs.readFileSync(file, 'utf8').includes('"last"'), 'nothing stored while nobody has one');
  // knows(): a fixed id, a shared layout, one of the person's own workspaces; never another person's, never a long or odd id.
  ok(layouts.knows('s1', 'conference', [], ['conference']) && !layouts.knows('s1', 'workspace'), 'a module\'s id (the caller says which), and no id for the old Workspace');
  ok(!layouts.knows('s1', 'conference'), 'and a module\'s only when the caller names it');
  ok(layouts.knows('s1', own.id, [own.id]) && layouts.knows('s1', shared.id), 'their own workspace, a shared layout');
  ok(!layouts.knows('s1', own.id, [sams.id]), "not another person's own workspace");
  ok(!layouts.knows('s1', 'lnotone', ['lnotone']), 'only a workspace id counts as one of theirs');
  for (const bad of ['', 'nosuch', 'x'.repeat(65), 7, null, undefined, ['maps'], {}, '__proto__', 'constructor']) ok(!layouts.knows('s1', bad, [own.id]), `not ${JSON.stringify(bad)}`);
  // Round trip.
  const before = Date.now();
  same(layouts.setLast('s1', 'pat', 'conference'), 'conference', 'set');
  const rec = readJson(file).spaces.s1.last.pat;
  same(Object.keys(rec).sort(), ['at', 'layout'], 'the record is { layout, at }');
  ok(rec.layout === 'conference' && Number.isInteger(rec.at) && rec.at >= before && rec.at <= Date.now(), 'the server wrote `at`, in milliseconds');
  same(new Layouts(dir).lastOf('s1', 'pat'), 'conference', 'read back by a new instance');
  same(layouts.lastOf('s1', 'sam'), null, "another person's is not set by it");
  // The same layout again: no write, `at` stays.
  const stat = fs.statSync(file).mtimeMs;
  layouts.setLast('s1', 'pat', 'conference');
  same([readJson(file).spaces.s1.last.pat.at, fs.statSync(file).mtimeMs], [rec.at, stat], 'the same layout again writes nothing');
  layouts.setLast('s1', 'pat', own.id);
  same(layouts.lastOf('s1', 'pat'), own.id, 'a workspace of their own');
  // Bounds: many writes leave one entry per person.
  for (let i = 0; i < 200; i++) { layouts.setLast('s1', 'pat', i % 2 ? 'maps' : 'calendar'); layouts.setLast('s1', 'sam', i % 3 ? 'documents' : shared.id); }
  same(Object.keys(readJson(file).spaces.s1.last).sort(), ['pat', 'sam'], 'one entry per person');
  ok(JSON.stringify(readJson(file).spaces.s1.last).length < 200, 'about 100 bytes each');
  // Clean-up: deleting a layout clears the `last` that names it, for everyone; the rest stay.
  layouts.setLast('s1', 'pat', shared.id);
  layouts.setLast('s1', 'sam', shared.id);
  layouts.setLast('s1', 'bob', 'conference');
  layouts.remove('s1', shared.id);
  same(Object.keys(readJson(file).spaces.s1.last), ['bob'], 'deleting a shared layout clears every last that names it');
  layouts.setLast('s1', 'pat', 'maps');
  layouts.setLast('s2', 'pat', 'maps');
  layouts.forgetPerson('pat');
  same([layouts.lastOf('s1', 'pat'), layouts.lastOf('s2', 'pat'), layouts.lastOf('s1', 'bob')], [null, null, 'conference'], 'a removed person takes theirs in every space, nobody else\'s');
  layouts.forgetSpace('s1');
  ok(!readJson(file).spaces.s1, 'a removed space takes its entry');
  layouts.forgetPerson('bob');
  same(readJson(file), { spaces: {} }, 'nothing is left behind');
  // A space whose only record is a last layout is kept, and goes when it is the last one.
  layouts.setLast('s3', 'pat', 'documents');
  same(Object.keys(readJson(file).spaces), ['s3'], 'a space with only a last layout has an entry');
  layouts.forgetPerson('pat');
  same(readJson(file), { spaces: {} }, 'and none after');

  // The Dashboard as the last place (plan-project-dashboard.md, "What a project opens with"): `dashboard: true` beside the last workspace.
  {
    const keepD = layouts.add('s7', 'pat', { ...shape('Keep'), shared: true });
    same([layouts.lastIsDashboard('s7', 'pat'), layouts.lastIsDashboard('s7', null)], [false, false], 'the Dashboard is nobody\'s last place to begin with, and a guest has none');
    layouts.setLast('s7', 'pat', 'maps');
    layouts.setLastDashboard('s7', 'pat');
    same([layouts.lastOf('s7', 'pat'), layouts.lastIsDashboard('s7', 'pat')], ['maps', true], 'the Dashboard is the last place and the last workspace stays beside it');
    same(Object.keys(readJson(file).spaces.s7.last.pat).sort(), ['at', 'dashboard', 'layout'], 'the record is { layout, dashboard, at }');
    const dAt = readJson(file).spaces.s7.last.pat.at;
    const dStat = fs.statSync(file).mtimeMs;
    layouts.setLastDashboard('s7', 'pat');
    same([readJson(file).spaces.s7.last.pat.at, fs.statSync(file).mtimeMs], [dAt, dStat], 'the Dashboard again writes nothing');
    same(new Layouts(dir).lastIsDashboard('s7', 'pat'), true, 'read back by a new instance');
    layouts.setLast('s7', 'pat', 'maps');
    same([layouts.lastOf('s7', 'pat'), layouts.lastIsDashboard('s7', 'pat')], ['maps', false], 'the same workspace again is a pick of it: the Dashboard is no longer the last place');
    same(Object.keys(readJson(file).spaces.s7.last.pat).sort(), ['at', 'layout'], 'and the record has no dashboard');
    layouts.setLast('s7', 'pat', keepD.id);
    layouts.setLastDashboard('s7', 'pat');
    layouts.remove('s7', keepD.id);
    same([layouts.lastOf('s7', 'pat'), layouts.lastIsDashboard('s7', 'pat')], [null, true], 'deleting the workspace it kept takes the workspace, and leaves the Dashboard');
    layouts.setLast('s7', 'sam', 'maps');
    layouts.setLastDashboard('s7', 'sam');
    layouts.forgetPerson('sam');
    same([layouts.lastIsDashboard('s7', 'sam'), layouts.lastIsDashboard('s7', 'pat')], [false, true], 'a removed person takes theirs, nobody else\'s');
    same(layouts.setRemember('s7', 'pat', true), true);
    same(layouts.setRemember('s7', 'pat', false), false);
    same(layouts.lastIsDashboard('s7', 'pat'), false, 'turning remembering off takes the Dashboard too');
    layouts.setLastDashboard('s7', 'pat');
    layouts.forgetSpace('s7');
    same(layouts.lastIsDashboard('s7', 'pat'), false, 'a removed space takes its entry');
    // A hand-edited record: dashboard only as true, a layout that is gone dropped but the Dashboard kept, no `at` dropped whole.
    const rawD = readJson(file);
    rawD.spaces.s8 = { shared: [], last: { a: { dashboard: true, at: 1 }, b: { layout: 'maps', dashboard: true, at: 2 }, c: { layout: 'maps', dashboard: 'yes', at: 3 }, d: { dashboard: true }, e: { layout: 'lzzzzzz', dashboard: true, at: 4 }, f: { dashboard: false, at: 5 } } };
    fs.writeFileSync(file, JSON.stringify(rawD));
    same(JSON.parse(JSON.stringify(new Layouts(dir).spaces.s8.last)), { a: { dashboard: true, at: 1 }, b: { layout: 'maps', dashboard: true, at: 2 }, c: { layout: 'maps', at: 3 }, e: { dashboard: true, at: 4 } }, 'a hand-edited file keeps only a true dashboard, and a gone layout leaves the Dashboard');
    fs.writeFileSync(file, JSON.stringify({ spaces: {} }));
    new Layouts(dir).forgetSpace('s8');
  }
  // A hand-edited file is cleaned on read.
  const keep = layouts.add('s4', 'pat', { ...shape('Keep'), shared: true });
  const raw = readJson(file);
  raw.spaces.s4.last = {
    pat: { layout: keep.id, at: 5 }, sam: { layout: keep.id, at: 5 }, gone: { layout: 'lzzzzzz', at: 5 }, long: { layout: 'x'.repeat(65), at: 5 },
    noat: { layout: 'maps' }, strat: { layout: 'maps', at: '5' }, junk: 'maps', list: ['maps'], nolayout: { at: 1 }, num: { layout: 7, at: 1 }, fixed: { layout: 'documents', at: 9, extra: 1 }, old: { layout: 'workspace', at: 9 },
  };
  fs.writeFileSync(file, JSON.stringify(raw));
  same(JSON.parse(JSON.stringify(new Layouts(dir).spaces.s4.last)), { pat: { layout: keep.id, at: 5 }, sam: { layout: keep.id, at: 5 }, fixed: { layout: 'documents', at: 9 } }, 'a gone, long or malformed record, and the old Workspace\'s, is dropped, extra keys too');
  raw.spaces.s4.last = 'junk';
  fs.writeFileSync(file, JSON.stringify(raw));
  ok(!('last' in new Layouts(dir).spaces.s4), 'junk reads as none');
  fs.writeFileSync(file, '{"spaces": {"s5": {"shared": [], "people": {}, "last": {"pat": {"layout": "maps", "at": 1}}}}}');
  same(new Layouts(dir).lastOf('s5', 'pat'), 'maps', 'a file with only last is read');
  // A hand-edited or restored file whose keys are named like Object properties must boot (it crashed once: people["constructor"]
  // is a function): such a key in favorites or in last reads as a person with no saved layouts, and a fixed id still counts.
  fs.writeFileSync(file, '{"spaces": {"s6": {"shared": [], "people": {}, "favorites": {"constructor": ["map"], "toString": ["x"]}, "last": {"constructor": {"layout": "maps", "at": 1}, "toString": {"layout": "No Such", "at": 2}, "hasOwnProperty": {"layout": "calendar", "at": 3}}}}}');
  const odd = new Layouts(dir);
  same(odd.lastOf('s6', 'hasOwnProperty'), 'calendar', 'a key named hasOwnProperty is just a person: its fixed layout is kept');
  same(odd.lastOf('s6', 'toString'), null, 'and an unknown layout under such a key is dropped, not a crash');
  // An unreadable file is never written over.
  fs.writeFileSync(file, '{not json');
  const broken = new Layouts(dir);
  assert.throws(() => broken.setLast('s1', 'pat', 'maps'), (e) => e instanceof LayoutError && e.status === 500);
  same(fs.readFileSync(file, 'utf8'), '{not json', 'and the file is as it was');
  fs.rmSync(dir, { recursive: true, force: true });
}

// --- the environment copy leaves it out -------------------------------------------------------------------------------------
{
  const file = Buffer.from(JSON.stringify({ spaces: { s1: { shared: [{ id: 'labc', name: 'A', shape: 'one', areas: [null] }], people: {}, favorites: { pat: ['labc'] }, last: { pat: { layout: 'labc', at: 1 } }, remember: { pat: true } }, s2: { shared: [], people: {}, last: { pat: { layout: 'maps', at: 1 } }, remember: { pat: true } } } }));
  const out = JSON.parse(exportLayouts(file).toString('utf8'));
  same(out.spaces.s1, { shared: [{ id: 'labc', name: 'A', shape: 'one', areas: [null] }], people: {}, favorites: { pat: ['labc'] } }, 'the copy keeps the layouts and favorites and drops last and remember');
  ok(!JSON.stringify(out).includes('"last"') && !JSON.stringify(out).includes('"remember"'), 'no last or remember anywhere in it');
  const entries = exportEntries([['layouts.json', file]], { settings: {}, users: [], spaces: [] });
  ok(!entries.find(([name]) => name === 'layouts.json')[1].toString().includes('"last"'), 'through exportEntries too');
  same(exportLayouts(Buffer.from('not json')).toString(), 'not json', 'a file that is not JSON is passed on as it is');
  // The restored copy reads back with nobody's last layout.
  const dir = tmp('restore');
  fs.writeFileSync(path.join(dir, 'layouts.json'), entries.find(([name]) => name === 'layouts.json')[1]);
  const back = new Layouts(dir);
  same([back.lastOf('s1', 'pat'), back.lastOf('s2', 'pat'), back.remembers('s1', 'pat'), back.list('s1', 'pat').shared.length], [null, null, false, 1], 'a restored copy has the layouts and no last or remember');
  fs.rmSync(dir, { recursive: true, force: true });
}

// --- the routes, against a throwaway server ------------------------------------------------------------------------------
const dir = tmp('server');
plainData(dir); // an environment with no template yet (a fresh install must name one), as these checks always started
const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
  cwd: ROOT,
  env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dir, ADMIN_PASSWORD: 'testpass1234', LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret', ENABLE_GUEST_DOOR: 'true' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let out = '';
const stop = () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
try {
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${out}`)); }, 25000);
    const onData = (d) => { out += d; const m = /listening on :(\d+)/.exec(out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
  const call = async (method, urlPath, { body, token, cookie, raw, type } = {}) => {
    const headers = { accept: 'application/json' };
    let payload;
    if (raw !== undefined) { payload = raw; headers['content-type'] = type || 'application/json'; } else if (body !== undefined) { payload = JSON.stringify(body); headers['content-type'] = 'application/json'; }
    if (token) headers.authorization = `Bearer ${token}`;
    if (cookie) headers.cookie = cookie;
    const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, { method, headers, body: payload });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, text, cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
  };
  const expect = async (label, status, method, urlPath, options) => {
    const r = await call(method, urlPath, options);
    assert.equal(r.status, status, `${label}: ${method} ${urlPath} answered ${r.status} ${r.text}`);
    if (status >= 400) assert.match(r.json?.error || '', /^[A-Z"][^\n]*\.$/, `${label}: one plain sentence (${r.text})`);
    n += 1;
    return r;
  };
  const admin = (await call('POST', '/api/login', { body: { login: 'admin', password: 'testpass1234' } })).json.token;
  for (const m of ['calendar', 'documents']) {
    await expect(`${m} installs`, 201, 'POST', `/api/modules/bundled/${m}/install`, { token: admin, body: {} });
    await expect(`${m} turns on`, 200, 'PATCH', `/api/modules/${m}`, { token: admin, body: { enabled: true } });
  }
  const mk = async (login, role = 'member') => (await expect(`make ${login}`, 201, 'POST', '/api/users', { token: admin, body: { login, displayName: login, role, password: 'memberpass1234' } })).json.user.key;
  const keys = { owner: await mk('olive', 'owner'), mod: await mk('mona'), member: await mk('mia'), other: await mk('otto'), modB: await mk('mox') };
  const space = async (name, members, entry) => {
    const id = (await expect(`space ${name}`, 200, 'POST', '/api/spaces', { token: admin, body: { name, members } })).json.space.id;
    await expect('members', 200, 'PATCH', `/api/spaces/${id}`, { token: admin, body: { members } });
    if (entry) await expect('entry', 200, 'PATCH', `/api/spaces/${id}`, { token: admin, body: { entry } });
    return id;
  };
  const A = await space('Alpha', [keys.mod, keys.member], 'guests');
  const B = await space('Beta', [keys.modB, keys.member]);
  await expect('mona moderates Alpha', 200, 'PATCH', `/api/users/${keys.mod}/spaces/${A}`, { token: admin, body: { permissions: { moderator: true } } });
  await expect('mox moderates Beta', 200, 'PATCH', `/api/users/${keys.modB}/spaces/${B}`, { token: admin, body: { permissions: { moderator: true } } });
  const T = { admin };
  for (const [who, login] of [['owner', 'olive'], ['mod', 'mona'], ['member', 'mia'], ['other', 'otto'], ['modB', 'mox']]) T[who] = (await call('POST', '/api/login', { body: { login, password: 'memberpass1234' } })).json.token;
  const link = (await expect('guest link', 200, 'POST', `/api/spaces/${A}/guest-link`, { token: admin, body: {} })).json.space.guestToken;
  const asGuest = `?guest=${encodeURIComponent(link)}`;
  const doorCookie = (await expect('door guest', 201, 'POST', '/api/guest-door', { body: { name: 'Sam' } })).cookie;
  const L = (id) => `/api/spaces/${id}/layouts`;
  const LAST = (id) => `/api/spaces/${id}/last-layout`;
  const P = (id) => `/api/spaces/${id}`;
  const file = path.join(dir, 'layouts.json');
  const stored = () => (fs.existsSync(file) ? readJson(file) : { spaces: {} });
  const lastOf = (token, id = A) => call('GET', L(id), { token }).then((r) => r.json.last);
  // A shared workspace: the one a person's last may be. This server has no template to seed one, so the admin makes it.
  const SHA = (await expect('the admin makes a shared workspace', 201, 'POST', L(A), { token: admin, body: { shared: true, name: 'Working view', shape: 'one', areas: [null] } })).json.layout.id;
  const NONE = 'There is no such layout here.';
  let r0;

  // -- remembering is off by default: last-layout is 409 and writes nothing ---------------------------------------------------
  const REM = (id) => `/api/spaces/${id}/remember-last`;
  same(await lastOf(T.member), undefined, 'nobody has one to begin with: the key is left out');
  for (const [who, token, want] of [['admin', T.admin, 'conference'], ['owner', T.owner, 'calendar'], ['moderator', T.mod, 'documents'], ['member', T.member, SHA]]) {
    same((await call('GET', L(A), { token })).json.rememberLast, false, `${who}: rememberLast is false by default`);
    r0 = await expect(`${who} sets theirs while off`, 409, 'PUT', LAST(A), { token, body: { layout: want } });
    same(r0.json.error, 'Remembering the last tab is off.', `${who}: the sentence`);
  }
  ok(!stored().spaces[A]?.last, 'nothing was written while off');
  for (const [who, token] of [['admin', T.admin], ['owner', T.owner], ['moderator', T.mod], ['member', T.member]]) {
    same((await expect(`${who} turns remembering on`, 200, 'PUT', REM(A), { token, body: { remember: true } })).json, { remember: true }, `${who}: 200 { remember: true }`);
  }

  // -- every kind of viewer ------------------------------------------------------------------------------------------------
  for (const [who, token, want] of [['admin', T.admin, 'conference'], ['owner', T.owner, 'calendar'], ['moderator', T.mod, 'documents'], ['member', T.member, SHA]]) {
    const r = await expect(`${who} sets theirs`, 200, 'PUT', LAST(A), { token, body: { layout: want } });
    same(r.json, { layout: want }, `${who}: 200 { layout }`);
  }
  for (const [who, token, want] of [['admin', T.admin, 'conference'], ['owner', T.owner, 'calendar'], ['moderator', T.mod, 'documents'], ['member', T.member, SHA]]) {
    same(await lastOf(token), want, `${who}: reads back their own`);
  }
  const at = stored().spaces[A].last;
  same(Object.keys(at).sort(), [keys.member, keys.mod, keys.owner].sort().concat([(await call('GET', '/api/users', { token: admin })).json.users.find((u) => u.login === 'admin')?.key].filter(Boolean)).sort(), 'one entry per person who set one');
  for (const rec of Object.values(at)) same(Object.keys(rec).sort(), ['at', 'layout'], 'each is { layout, at } and nothing else');
  // Nobody reads another's: the answer never names another person or their layout choice by key.
  for (const [who, token] of [['member', T.member], ['moderator', T.mod], ['owner', T.owner]]) {
    const text = (await call('GET', L(A), { token })).text;
    for (const k of Object.values(keys)) if (k !== keys[who === 'moderator' ? 'mod' : who]) ok(!text.includes(k), `${who}: another person's key is not in the answer`);
    ok(!/"at"\s*:\s*\d{12,}/.test(text), `${who}: no stored timestamps in the answer`);
  }
  // The person comes from the session: fields naming someone else are ignored.
  await expect('a member names the moderator', 200, 'PUT', LAST(A), { token: T.member, body: { layout: 'conference', key: keys.mod, user: keys.mod, userKey: keys.mod, at: 1 } });
  same([await lastOf(T.member), await lastOf(T.mod)], ['conference', 'documents'], "only the member's own changed");
  ok(stored().spaces[A].last[keys.member].at > 1e12, 'and `at` is the server\'s, not the request\'s');
  await expect('a member sets it back', 200, 'PUT', LAST(A), { token: T.member, body: { layout: SHA } });
  // Not in, not a person.
  await expect('someone outside the space', 403, 'PUT', LAST(A), { token: T.other, body: { layout: SHA } });
  await expect('the moderator of another space', 403, 'PUT', LAST(A), { token: T.modB, body: { layout: SHA } });
  await expect('nobody signed in', 401, 'PUT', LAST(A), { body: { layout: SHA } });
  let r = await expect('a guest link', 403, 'PUT', `${LAST(A)}${asGuest}`, { body: { layout: SHA } });
  same(r.json.error, 'Guests always open the first tab, so nothing is remembered for them.', 'the sentence for a guest');
  same((await expect('a guest link turns remembering on', 403, 'PUT', `${REM(A)}${asGuest}`, { body: { remember: true } })).json.error, 'Guests always open the first tab, so nothing is remembered for them.', 'the same sentence');
  await expect('a door guest turns remembering on', 403, 'PUT', `${REM(A)}?space=${A}`, { cookie: doorCookie, body: { remember: true } });
  await expect('someone outside turns remembering on', 403, 'PUT', REM(A), { token: T.other, body: { remember: true } });
  await expect('nobody signed in turns remembering on', 401, 'PUT', REM(A), { body: { remember: true } });
  await expect('an Aside id, remembering', 404, 'PUT', REM('zzzz9999'), { token: T.owner, body: { remember: true } });
  for (const bad of [{}, { remember: 'true' }, { remember: 1 }, { remember: null }, ['true']]) {
    same((await expect(`remember ${JSON.stringify(bad)}`, 400, 'PUT', REM(A), { token: T.member, body: bad })).json.error, 'Send remember as true or false.', `${JSON.stringify(bad)}: the sentence`);
  }
  await expect('a door guest', 403, 'PUT', `${LAST(A)}?space=${A}`, { cookie: doorCookie, body: { layout: SHA } });
  await expect('a door guest with no space named', 403, 'PUT', LAST(A), { cookie: doorCookie, body: { layout: SHA } });
  // The guest's link is for A: they may not enter B, so B reads as an unknown id (404), as for one that does not exist (#685, #1734).
  r = await expect('a guest link of this space on another', 404, 'PUT', `${LAST(B)}${asGuest}`, { body: { layout: SHA } });
  same(r.json.error, 'There is no such space.', 'the unknown-id sentence');
  for (const [who, query, extra] of [['guest link', asGuest, {}], ['door guest', `?space=${A}`, { cookie: doorCookie }]]) {
    const g = await call('GET', `${L(A)}${query}`, extra);
    same([g.status, 'last' in (g.json || {}), 'rememberLast' in (g.json || {})], [200, false, false], `${who}: reads the layouts and has no last or rememberLast`);
  }
  await expect('an Aside id', 404, 'PUT', LAST('zzzz9999'), { token: T.owner, body: { layout: SHA } });
  await expect('a space that is not there', 404, 'PUT', LAST('nosuchsp'), { token: T.admin, body: { layout: SHA } });
  ok(!stored().spaces.zzzz9999 && !stored().spaces.nosuchsp, 'and nothing is stored for either');
  for (const method of ['DELETE', 'GET', 'POST']) ok((await call(method, LAST(A), { token: T.member })).status === 404, `no ${method} on it (the layouts answer carries it)`);
  const before = JSON.stringify(stored());

  // -- every bad shape: 400, one sentence, nothing changed ---------------------------------------------------------------
  const refused = async (label, opts) => {
    const res = await expect(label, 400, 'PUT', LAST(A), { token: T.member, ...opts });
    same(res.json.error, NONE, `${label}: the sentence`);
    same(JSON.stringify(stored()), before, `${label}: nothing changed`);
  };
  await refused('no body', {});
  await refused('an empty object', { body: {} });
  await refused('a list', { body: ['conference'] });
  // Text, null and broken JSON never reach the route: the server's JSON reader answers 400 for them (as for every route).
  for (const [label, raw] of [['text', '"conference"'], ['null', 'null'], ['broken JSON', '{"layout": ']]) {
    r = await call('PUT', LAST(A), { token: T.member, raw });
    ok(r.status === 400 && JSON.stringify(stored()) === before, `${label}: 400, nothing changed (${r.status})`);
  }
  await refused('a layout of null', { body: { layout: null } });
  await refused('a number', { body: { layout: 7 } });
  await refused('a list as the layout', { body: { layout: ['conference'] } });
  await refused('an object as the layout', { body: { layout: { id: 'conference' } } });
  await refused('an empty id', { body: { layout: '' } });
  await refused('an unknown id', { body: { layout: 'nosuch' } });
  await refused('a different case', { body: { layout: 'Conference' } });
  await refused('a space-padded id', { body: { layout: ' conference' } });
  await refused('__proto__', { body: { layout: '__proto__' } });
  await refused('constructor', { body: { layout: 'constructor' } });
  await refused('a fixed layout that is not on (Map, no Maps)', { body: { layout: 'maps' } });
  await refused('64 characters that do not exist', { body: { layout: 'a'.repeat(64) } });
  await refused('65 characters', { body: { layout: 'a'.repeat(65) } });
  await refused('a long id', { body: { layout: 'a'.repeat(5000) } });
  ok((await call('PUT', LAST(A), { token: T.member, body: { layout: 'a'.repeat(100000) } })).status === 413, 'a body over 64 KB is the server\'s 413');
  r = await call('PUT', LAST(A), { token: T.member, raw: 'layout=conference', type: 'application/x-www-form-urlencoded' });
  ok(r.status === 400 && JSON.stringify(stored()) === before, `a form body is a 400 (${r.status})`);

  // -- a layout for everyone, or a workspace of the person's own (plan-workspaces.md, decision 39) ------------------------------
  await expect('a layout of one\'s own is a workspace now', 400, 'POST', L(A), { token: T.member, body: blank('Mine') });
  const W = (space) => `/api/spaces/${encodeURIComponent(space)}/workspaces`;
  const mine = (await expect('a member adds a workspace', 201, 'POST', W(A), { token: T.member, body: { name: 'Mine' } })).json.workspace;
  const modsOwn = (await expect('a moderator adds one', 201, 'POST', W(A), { token: T.mod, body: { name: 'Mona' } })).json.workspace;
  const shared = (await expect('the owner shares one', 201, 'POST', L(A), { token: T.owner, body: { ...shape('Everyone'), shared: true } })).json.layout;
  await expect('a member sets their own workspace', 200, 'PUT', LAST(A), { token: T.member, body: { layout: mine.id } });
  same(await lastOf(T.member), mine.id, 'read back');
  r = await expect("another person's own workspace", 400, 'PUT', LAST(A), { token: T.member, body: { layout: modsOwn.id } });
  same(r.json.error, NONE, "it does not say the layout exists");
  await expect('the same id is unknown to a guest-side viewer', 403, 'PUT', `${LAST(A)}${asGuest}`, { body: { layout: shared.id } });
  await expect("an id from another space", 400, 'PUT', LAST(B), { token: T.member, body: { layout: shared.id } });
  await expect('a member sets a shared one', 200, 'PUT', LAST(A), { token: T.member, body: { layout: shared.id } });
  await expect('so does the moderator', 200, 'PUT', LAST(A), { token: T.mod, body: { layout: shared.id } });
  // Deleting the layout clears every last that names it; nothing else.
  await expect('the owner deletes the shared layout', 204, 'DELETE', `${L(A)}/${shared.id}`, { token: T.owner });
  same([await lastOf(T.member), await lastOf(T.mod), await lastOf(T.owner)], [undefined, undefined, 'calendar'], 'the ones that named it are gone, the owner\'s stays');
  ok(!JSON.stringify(stored()).includes(shared.id), 'and nothing in the file names it');
  await expect('a member sets their own again', 200, 'PUT', LAST(A), { token: T.member, body: { layout: mine.id } });
  await expect('and deletes it', 204, 'DELETE', `${W(A)}/${mine.id}`, { token: T.member });
  same(await lastOf(T.member), undefined, "a person's own workspace deleted is passed over");
  await expect('member back on conference', 200, 'PUT', LAST(A), { token: T.member, body: { layout: 'conference' } });

  // -- passed over, not rewritten: hidden by the owner, off, gone ------------------------------------------------------------
  await expect('the owner hides Conference', 200, 'PATCH', P(A), { token: T.owner, body: { tabs: { hide: ['conference'] } } });
  same([await lastOf(T.member), await lastOf(T.admin)], [undefined, undefined], "the owner's hide wins: it is passed over");
  same(stored().spaces[A].last[keys.member].layout, 'conference', 'the record is not rewritten');
  await expect('and a hidden one cannot be chosen: only what the bar lists (plan-shared-workspaces.md, step 2)', 400, 'PUT', LAST(A), { token: T.member, body: { layout: 'conference' } });
  await expect('the owner shows it again', 200, 'PATCH', P(A), { token: T.owner, body: { tabs: null } });
  same([await lastOf(T.member), await lastOf(T.admin)], ['conference', 'conference'], 'and it comes back by itself');
  await expect('members lose the conference', 200, 'PATCH', '/api/roles/member', { token: admin, body: { conference: false } });
  same([await lastOf(T.member), await lastOf(T.admin)], [undefined, 'conference'], 'a person who lost the permission passes it over, the admin does not');
  await expect('and cannot set it', 400, 'PUT', LAST(A), { token: T.member, body: { layout: 'conference' } });
  await expect('members get it back', 200, 'PATCH', '/api/roles/member', { token: admin, body: { conference: true } });
  same(await lastOf(T.member), 'conference', 'it is back');
  await expect('Documents on for the moderator', 200, 'PUT', LAST(A), { token: T.mod, body: { layout: 'documents' } });
  await expect('Documents off', 200, 'PATCH', '/api/modules/documents', { token: admin, body: { enabled: false } });
  same(await lastOf(T.mod), undefined, 'a module that is off is passed over');
  await expect('and cannot be set', 400, 'PUT', LAST(A), { token: T.owner, body: { layout: 'documents' } });
  await expect('Documents on again', 200, 'PATCH', '/api/modules/documents', { token: admin, body: { enabled: true } });
  same(await lastOf(T.mod), 'documents', 'and returns');

  // -- the spaces are separate -------------------------------------------------------------------------------------------------
  same(await lastOf(T.member, B), undefined, 'Beta has none for the member');
  same((await call('GET', L(B), { token: T.member })).json.rememberLast, false, 'and remembering is off there: it is per space');
  await expect('member sets Beta while off there', 409, 'PUT', LAST(B), { token: T.member, body: { layout: 'calendar' } });
  await expect('member remembers in Beta', 200, 'PUT', REM(B), { token: T.member, body: { remember: true } });
  await expect('member sets Beta', 200, 'PUT', LAST(B), { token: T.member, body: { layout: 'calendar' } });
  same([await lastOf(T.member, B), await lastOf(T.member, A)], ['calendar', 'conference'], 'one per space');
  r = await call('PUT', LAST(B), { token: T.mod, body: { layout: SHA } });
  ok(r.status === 404 && same(await lastOf(T.member, B), 'calendar', 'untouched') === undefined, `a moderator of Alpha is not in Beta: it is not there for them (${r.status})`);

  // -- a closed space (#762): the rules are not weakened ---------------------------------------------------------------------------
  await expect('close Alpha', 200, 'PATCH', P(A), { token: T.mod, body: { closed: true } });
  const closedBefore = JSON.stringify(stored());
  for (const [who, token] of [['a member', T.member], ['someone outside', T.other]]) {
    r = await call('PUT', LAST(A), { token, body: { layout: SHA } });
    ok(r.status === 403 || r.status === 404, `${who}: a closed space's last layout is not written (${r.status})`);
  }
  r = await call('PUT', `${LAST(A)}${asGuest}`, { body: { layout: SHA } });
  ok(r.status === 401 || r.status === 403, `a guest link: refused (${r.status})`);
  r = await call('PUT', LAST(A), { cookie: doorCookie, body: { layout: SHA } });
  ok(r.status !== 200, `a door guest: refused (${r.status})`);
  same(JSON.stringify(stored()), closedBefore, 'nothing changed');
  await expect('the space\'s moderator still may', 200, 'PUT', LAST(A), { token: T.mod, body: { layout: SHA } });
  await expect('the owner still may', 200, 'PUT', LAST(A), { token: T.owner, body: { layout: SHA } });
  await expect('reopen', 200, 'PATCH', P(A), { token: T.mod, body: { closed: false } });

  // -- the file stays small after many writes ------------------------------------------------------------------------------------
  for (let i = 0; i < 40; i++) await call('PUT', LAST(A), { token: T.member, body: { layout: [SHA, 'calendar', 'conference'][i % 3] } });
  same(Object.keys(stored().spaces[A].last).length, 4, 'one entry per person after 40 writes');
  ok(JSON.stringify(stored().spaces[A].last).length < 4 * 130, 'and about 100 bytes each');

  // -- turning it off deletes the person's last in that space, and hides it ------------------------------------------------------
  await expect('the moderator turns remembering off', 200, 'PUT', REM(A), { token: T.mod, body: { remember: false } });
  const offNow = (await call('GET', L(A), { token: T.mod })).json;
  same([offNow.rememberLast, 'last' in offNow], [false, false], 'off: rememberLast false and no last');
  ok(!stored().spaces[A].last[keys.mod] && !stored().spaces[A].remember?.[keys.mod], "the moderator's last and flag are deleted");
  ok(Boolean(stored().spaces[A].last[keys.owner]) && stored().spaces[A].remember[keys.owner] === true, "the owner's stay");
  const offBefore = JSON.stringify(stored());
  await expect('the moderator sets one while off', 409, 'PUT', LAST(A), { token: T.mod, body: { layout: SHA } });
  same(JSON.stringify(stored()), offBefore, 'nothing written');
  await expect('the moderator turns it on again', 200, 'PUT', REM(A), { token: T.mod, body: { remember: true } });
  same(await lastOf(T.mod), undefined, 'nothing comes back');

  // -- the person, the space ---------------------------------------------------------------------------------------------------------
  await expect('remove the member from the environment', 200, 'DELETE', `/api/users/${keys.member}`, { token: admin });
  ok(!JSON.stringify(stored()).includes(keys.member), 'a removed person leaves nothing behind');
  await expect('remove Alpha', 200, 'DELETE', P(A), { token: admin });
  ok(!stored().spaces[A], 'a removed space takes its entry');
  await expect('its route is gone', 404, 'PUT', LAST(A), { token: T.admin, body: { layout: SHA } });
  console.log(`check-last-layout: OK (${n} checks)`);
} finally {
  await stop();
  fs.rmSync(dir, { recursive: true, force: true });
}
