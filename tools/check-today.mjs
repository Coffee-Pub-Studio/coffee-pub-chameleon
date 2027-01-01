#!/usr/bin/env node
/*
 * check-today.mjs -- Today, the read (documentation/plans/plan-today.md, phases 1a, 2 and 3).
 *   - The rules (server/today-rules.js) as pure cases: each of the nine in its place, the first match winning; Needs you
 *     overdue first (oldest first), then due today, then answers (closing soonest, else oldest); Today by time; 50 at most.
 *   - The manifest: a `today` block is an object of on, due, answer and people; each part refused when it names what the
 *     kind lacks (as check-feed does for "feed"); the bundled Calendar, To-do and Polls give `on`, `due` and `answer`.
 *   - A real server (TZ America/New_York, no LiveKit) with the Calendar, To-do and Polls on, two members and a space closed
 *     for set up: GET /api/today answers what needs the person and what is on today, only from spaces they may enter; a
 *     closed space and a space they are not in give no row and no name; a vote cast clears its row for that person only; a
 *     task done leaves; signed out and the access key 401, a guest 403, an agent's token 403, a bad tz 400.
 *   - Where things stand (phase 3): `spaces` is one row a space the person is in and may enter, never a closed one or one
 *     not theirs; its "N need you" and new counts match `needs` and `changed`; what is for me first, then by last visit;
 *     up to two fact chips in their order, none from a module the person may not read; the phases are the status strip's,
 *     from public/phases.js; an owner gets ask rows for requests to enter (rule 5), a member none, and an answer clears it.
 *   - The week and the doors (plan-home-vision.md, phases 5 and 7): `week` is seven days from today, grouped by day, edges in and
 *     out, all-day first, five a day with `more`, a poll closing a decision, none from a closed or foreign space or an unreadable
 *     module; each space row's `doors` are its readable modules in order with their needs.
 *   - Finished this week (plan-home-vision.md, decision 11, phase 12): a kind's `today.finished` refused when it is not a field name
 *     or has no summary.done; each space row's `finished` counts objects done today or in the six days before, in `tz`, from
 *     the field the module wrote (a time or a day), anyone's; none with no date, a date after now, or reopened; only spaces
 *     and modules the person may read. `finishedBefore` counts the seven days before those (8 to 14 days ago) by the same rule.
 *   - `counts.todo`: my open to-dos and how many are late, only while the To-do destination is shown to me; the environment's
 *     list too; nothing from a space I cannot enter or a module I may not read; a pair once; not in the agent read.
 *   - The next step's sentence drops a title's repeated area ("Research: Research from any AI" says "Research from any AI").
 *   - A person in 30 spaces, each with tasks, events and polls, the travel template's phases and three facts: one request
 *     answers, in a sensible time, with at most 50 rows a group and a row for every space.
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
import { startFakeModel } from './fake-model.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { cleanManifest } = require('../server/modules.js');
const { pickNext, orderNeeds, orderOn, changedText, leadTitle } = require('../server/today-rules.js');
const { Visits } = require('../server/visits.js');
const { occurrences } = require('../server/today.js');

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};

// --- the rules, pure -------------------------------------------------------------------------------------------------
const NOW = Date.parse('2026-12-16T15:00:00Z'); // 10:00 in New York
const HOUR = 3600000;
const sp = (name) => ({ id: name.toLowerCase(), name, icon: 'folder' });
const row = (why, title, more = {}) => ({ why, title, space: sp('Portugal'), module: { id: 'm', name: 'M', icon: 'x' }, kind: 'k', ref: { module: 'm', kind: 'k', scope: 'space', space: 'portugal', id: title.replace(/\W/g, '') }, ...more });
const all = {
  now: NOW,
  tz: 'America/New_York',
  calls: [],
  needs: [row('answer', 'Where do we eat', { closes: NOW + 2 * 86400000, made: 1, days: 2 }), row('due', 'Buy euros', { days: 0, at: NOW - HOUR }), row('overdue', 'Old one', { days: -5, at: NOW - 5 * 86400000 }), row('overdue', 'Newer one', { days: -2, at: NOW - 2 * 86400000 }), row('ask', 'Mia asks to enter')],
  on: [row('on', 'Check-in', { at: NOW + 30 * 60000, allDay: false })],
  upcoming: row('next', 'Flight to Lisbon', { days: 3, when: '2026-12-19', allDay: true, at: NOW + 3 * 86400000 }),
  changed: [{ space: sp('Portugal'), count: 15, text: '12 new messages and 3 changes in Portugal.' }],
  back: { space: sp('Bakery') },
};
await test('rules: each of the nine in order, the first match wins', () => {
  const steps = [];
  const input = { ...all, calls: [{ space: sp('Salt Crown'), people: 3 }] };
  const drop = [
    (i) => ({ ...i, calls: [] }),
    (i) => ({ ...i, on: [] }),
    (i) => ({ ...i, needs: i.needs.filter((r) => r.why !== 'overdue') }),
    (i) => ({ ...i, needs: i.needs.filter((r) => r.why !== 'due') }),
    (i) => ({ ...i, needs: i.needs.filter((r) => r.why !== 'answer') }),
    (i) => ({ ...i, needs: [] }),
    (i) => ({ ...i, changed: [] }),
    (i) => ({ ...i, upcoming: null }),
    (i) => ({ ...i, back: null }),
  ];
  let cur = input;
  for (let k = 0; k <= drop.length; k += 1) {
    const got = pickNext(cur);
    steps.push(got ? [got.why, got.text] : null);
    if (k < drop.length) cur = drop[k](cur);
  }
  assert.deepEqual(steps, [
    ['now', '3 people are in a call in Salt Crown now.'],
    ['now', 'Check-in starts at 10:30 AM in Portugal.'],
    ['overdue', 'Old one is overdue by 5 days in Portugal.'],
    ['due', 'Buy euros is due today in Portugal.'],
    ['answer', 'Answer "Where do we eat" in Portugal. It closes Friday.'],
    ['ask', 'Mia asks to enter Portugal.'],
    ['catch-up', '12 new messages and 3 changes in Portugal.'],
    ['next', 'Flight to Lisbon, Saturday in Portugal.'],
    ['back', 'Back to Bakery.'],
    null,
  ]);
});
await test('rules: "now" is something on within the hour or on right now, never later, never a whole day', () => {
  const later = pickNext({ ...all, needs: [], on: [row('on', 'Later', { at: NOW + 2 * HOUR })], upcoming: null, changed: [], back: null });
  assert.equal(later, null, 'two hours away is not now');
  const running = pickNext({ ...all, needs: [], on: [row('on', 'Running', { at: NOW - HOUR, endAt: NOW + HOUR })] });
  assert.deepEqual([running.why, running.text], ['now', 'Running is on now in Portugal.']);
  const whole = pickNext({ ...all, needs: [], on: [row('on', 'All day', { allDay: true, at: NOW - 10 * HOUR })], upcoming: null, changed: [], back: null });
  assert.equal(whole, null);
  assert.equal(pickNext({ ...all, calls: [{ space: sp('X'), people: 0 }] }).why, 'now', 'nobody in a call is no call, but the check-in still is now');
  assert.equal(pickNext({ ...all, calls: [{ space: sp('X'), people: 0 }], on: [] }).why, 'overdue');
});
await test('rules: Needs you is overdue (oldest first), due, answers (closing soonest, else oldest), asks; Today by time; 50 at most', () => {
  const answers = [row('answer', 'Open-ended old', { made: 1 }), row('answer', 'Open-ended new', { made: 5 }), row('answer', 'Closes later', { closes: NOW + 5 * HOUR }), row('answer', 'Closes soon', { closes: NOW + HOUR })];
  assert.deepEqual(orderNeeds([...answers, ...all.needs]).map((r) => r.title), ['Old one', 'Newer one', 'Buy euros', 'Closes soon', 'Closes later', 'Where do we eat', 'Open-ended old', 'Open-ended new', 'Mia asks to enter']);
  assert.deepEqual(orderOn([row('on', 'B', { at: NOW + HOUR }), row('on', 'Whole', { allDay: true, at: NOW - 15 * HOUR }), row('on', 'A', { at: NOW - HOUR }), row('due', 'not on')]).map((r) => r.title), ['Whole', 'A', 'B']);
  assert.equal(orderNeeds(Array.from({ length: 80 }, (_, i) => row('due', `T${i}`, { at: i }))).length, 50);
  assert.equal(orderOn(Array.from({ length: 80 }, (_, i) => row('on', `T${i}`, { at: i }))).length, 50);
});
await test('rules: the next step\'s sentence never says a title\'s area twice ("Research: Research from any AI"), and keeps a label that adds something', () => {
  assert.equal(leadTitle('Research: Research from any AI: a direct connection'), 'Research from any AI: a direct connection');
  assert.equal(leadTitle('research:  Research again'), 'Research again', 'case and spacing do not matter');
  assert.equal(leadTitle('Core: Core stability'), 'Core stability');
  assert.equal(leadTitle('Research: A saved link can\'t be opened'), 'Research: A saved link can\'t be opened', 'a label that adds meaning stays');
  assert.equal(leadTitle('Research: Researchers met'), 'Research: Researchers met', 'only a whole word matches');
  assert.equal(leadTitle('Plain title'), 'Plain title');
  assert.equal(leadTitle('Research:Research'), 'Research:Research', 'no space after the colon: not a label');
  const late = row('overdue', 'Research: Research from any AI: a direct connection', { days: -84, at: NOW - 84 * 86400000 });
  assert.equal(pickNext({ ...all, calls: [], on: [], needs: [late] }).text, 'Research from any AI: a direct connection is overdue by 84 days in Portugal.');
  assert.equal(pickNext({ ...all, calls: [], on: [], needs: [{ ...late, why: 'due', days: 0 }] }).text, 'Research from any AI: a direct connection is due today in Portugal.');
  assert.equal(pickNext({ ...all, calls: [], on: [], needs: [row('answer', 'Polls: Polls we keep')] }).text, 'Answer "Polls we keep" in Portugal.');
  assert.equal(pickNext({ ...all, calls: [], on: [], needs: [row('overdue', 'Core: Profile photo won\'t save', { days: -2 })] }).text, 'Core: Profile photo won\'t save is overdue by 2 days in Portugal.');
  assert.equal(pickNext({ ...all, calls: [], on: [], needs: [late] }).row.title, late.title, 'the row keeps its whole title');
});
await test('faces: hereOf marks who is on the call, puts them first, keeps five at most, and leaves out guests and the person', () => {
  const { makeWalk } = require('../server/today-walk.js');
  const place = (space, since, { onCall = false, callSpace = onCall ? space : null, guest = false } = {}) => ({ space, since, onCall, callSpace, guest });
  const places = new Map([
    ['me', place('s1', 1, { onCall: true })],
    ['a', place('s1', 10)], ['b', place('s1', 20)], ['c', place('s1', 30, { onCall: true })], ['d', place('s1', 40)],
    ['e', place('s1', 50, { onCall: true })], ['f', place('s1', 60)], ['g', place('s1', 5, { guest: true, onCall: true })],
    ['z', place('s2', 1)],
    ['w', place('s3', 2, { callSpace: 's4' })], ['h', place(null, 3, { callSpace: 's4' })], // Away on s4's call: from s3, and from Home
  ]);
  const walk = makeWalk({ livePlaces: () => places, nameOf: (k) => k.toUpperCase() });
  const s1 = walk.hereOf('me').get('s1');
  assert.deepEqual(s1.faces.map((f) => [f.key, f.onCall]), [['c', true], ['e', true], ['a', false], ['b', false], ['d', false]], 'call people first (the first come first within each), the rest after, five at most, no guest, not the person');
  assert.deepEqual([s1.here, s1.inCall], [7, 3], 'the counts still cover everyone but the person, a guest too');
  assert.deepEqual(walk.hereOf('me').get('s2').faces, [{ key: 'z', name: 'Z', onCall: false }], 'a face always says onCall, true or false');
  assert.deepEqual(walk.hereOf('me').get('s4'), { here: 2, inCall: 2, faces: [{ key: 'w', name: 'W', onCall: true }, { key: 'h', name: 'H', onCall: true }] }, 'the call they are Away on counts them, on the call');
  assert.deepEqual(walk.hereOf('me').get('s3'), { here: 1, inCall: 0, faces: [{ key: 'w', name: 'W', onCall: false }] }, 'the space they are in does not say they are on a call');
});
await test('rules: one rule for every title Home draws: the page and the server share public/lead-title.js, and a title is never changed in the read', async () => {
  const shared = (await import('node:module')).createRequire(import.meta.url)('../public/lead-title.js');
  assert.equal(shared.leadTitle, leadTitle, 'the server uses the page\'s own function, not a copy');
  const win = {};
  new Function('self', 'module', `${(await import('node:fs')).readFileSync(new URL('../public/lead-title.js', import.meta.url), 'utf8')}`)(win, undefined);
  assert.equal(win.LeadTitle.leadTitle('Research: Research from any AI'), 'Research from any AI', 'the browser global says it too');
  assert.equal(win.LeadTitle.leadTitle(undefined), '');
});
await test('rules: the catch-up sentence counts messages and changes, and says nothing for nothing', () => {
  const portugal = sp('Portugal');
  assert.equal(changedText({ space: portugal, messages: 12, lines: [{ added: 2, changed: 1 }] }), '12 new messages and 3 changes in Portugal.');
  assert.equal(changedText({ space: portugal, messages: 1, lines: [] }), '1 new message in Portugal.');
  assert.equal(changedText({ space: portugal, messages: 0, lines: [{ added: 1, changed: 0 }] }), '1 change in Portugal.');
  assert.equal(changedText({ space: portugal, messages: 0, lines: [] }), '');
});
await test('occurrences: a weekly repeat on its day, a skipped day, a whole-day span, a monthly whole day', () => {
  const tz = 'America/New_York';
  const from = Date.parse('2026-12-16T05:00:00Z');
  const to = Date.parse('2026-12-17T05:00:00Z');
  const weekly = { allDay: false, start: Date.parse('2026-12-02T14:30:00Z'), end: Date.parse('2026-12-02T15:00:00Z'), repeat: { every: 'week', until: null } };
  assert.deepEqual(occurrences(weekly, tz, from, to), [{ at: Date.parse('2026-12-16T14:30:00Z'), endAt: Date.parse('2026-12-16T15:00:00Z') }]);
  assert.deepEqual(occurrences({ ...weekly, repeat: { every: 'week', until: null, skips: ['2026-12-16'] } }, tz, from, to), []);
  assert.deepEqual(occurrences({ ...weekly, repeat: { every: 'week', until: '2026-12-10' } }, tz, from, to), []);
  const span = { allDay: true, start: '2026-12-15', end: '2026-12-17', repeat: null };
  assert.deepEqual(occurrences(span, tz, Date.parse('2026-12-16T00:00:00Z'), Date.parse('2026-12-17T00:00:00Z')), [{ day: '2026-12-15', last: '2026-12-17' }]);
  const monthly = { allDay: true, start: '2026-10-16', end: null, repeat: { every: 'month', until: null } };
  assert.deepEqual(occurrences(monthly, tz, Date.parse('2026-12-16T00:00:00Z'), Date.parse('2026-12-17T00:00:00Z')), [{ day: '2026-12-16', last: null }]);
});

await test('open to-dos: not done and mine, a pair counted once, late by the day in tz, only the module asked for', () => {
  const { makeWalk } = require('../server/today-walk.js');
  const produce = { kind: 'task', key: 'task:{id}', summary: { when: 'due' }, today: { due: true, people: 'who' } };
  const mod = (id, scope) => ({ entry: {}, manifest: { id, version: '1', scope, refs: { produces: [produce] } } });
  const rows = {
    'list space:s1': [['a', { who: ['me'], due: '2026-12-10' }], ['b', { who: 'me' }], ['c', { who: ['you'], due: '2026-12-01' }], ['d', { who: ['me'], done: true }], ['twin', { who: ['me'], due: '2026-12-10' }]],
    'list environment': [['e', { who: ['me'], due: '2026-12-16' }]],
    'list person': [['f', { who: ['me'], due: '2026-12-15' }]],
    'other space:s1': [['x', { who: ['me'] }]],
    'other environment': [['y', { who: ['me'] }]],
  };
  const deps = {
    modules: { enabledAll: () => [mod('list', ['space', 'environment', 'person']), mod('other', ['space', 'environment'])] },
    moduleData: { memo: (k, sig, ms, read) => read(), stampOf: () => 0 },
    readableSpacesOf: () => [{ id: 's1', name: 'S1' }],
    refScope: (who, { provider, kind, scope, space }) => {
      const m = deps.modules.enabledAll().find((x) => x.manifest.id === provider).manifest;
      const scopeKey = scope === 'space' ? `space:${space}` : scope;
      return { manifest: m, produce, scopeKey, ref: { module: provider, kind, scope, ...(space ? { space } : {}) } };
    },
    objectRows: (at) => (rows[`${at.manifest.id} ${at.scopeKey}`] || []).map(([id, value]) => ({ key: `task:${id}`, value })),
    isFileKind: () => false,
    objectSummary: (at, id, value) => ({ ref: { ...at.ref, id }, title: id, when: value.due, done: value.done === true }),
    markPair: (s) => (s.ref.id === 'twin' ? { ...s, copy: true, twinOf: { ...s.ref, id: 'a' } } : s),
    pairIndex: () => null,
    copySight: () => ({ hides: () => false }),
    moduleCan: () => true, modulePerms: () => ({}), spaceIcon: () => 'x', shownModule: (m) => ({ name: m.id, icon: 'x' }),
  };
  const walk = makeWalk(deps);
  assert.deepEqual(walk.openDue({ key: 'me' }, 'list', 'UTC', '2026-12-16'), { open: 4, late: 2 }, 'a, b, e, f; a and f late; due today is not');
  rows['list space:s1'] = rows['list space:s1'].filter(([id]) => id !== 'a');
  assert.deepEqual(walk.openDue({ key: 'me' }, 'list', 'UTC', '2026-12-16'), { open: 4, late: 2 }, 'the copy counts when its original is not counted');
});

// --- the manifest ------------------------------------------------------------------------------------------------------
await test('manifest: a bad "today" is refused, a good one kept, and the bundled three give on, due and answer', () => {
  const files = { has: () => true };
  const manifest = (extra) => ({
    id: 'today-test', name: 'Today test', version: '1.0.0', scope: ['space'], description: 'x',
    surfaces: { canvas: { entry: 'a.html' } },
    refs: { produces: [{ kind: 'task', key: 'task:{id}', summary: { title: 'title', when: 'due', done: 'done' }, ...extra }] },
  });
  const refused = (extra, message) => assert.throws(() => cleanManifest(manifest(extra), files), { message: `module.json: refs "task" ${message}` });
  refused({ today: true }, 'today must be an object');
  refused({ today: [] }, 'today must be an object');
  refused({ today: { soon: true } }, 'today.soon is not used');
  refused({ today: { on: 'yes' } }, 'today.on must be true or false');
  refused({ today: { on: true } }, 'today.on needs "dated"');
  refused({ today: { due: 1 } }, 'today.due must be true or false');
  refused({ summary: { title: 'title', when: 'due' }, today: { due: true } }, 'today.due needs a summary.done');
  refused({ summary: { title: 'title', done: 'done' }, today: { due: true } }, 'today.due needs a summary.when or summary.end');
  const ANSWER = 'today.answer must be a stored key like "vote:{id}:{person}", with {id} and {person} once each';
  for (const a of ['vote:{id}', 'vote:{person}', 'vote:{id}:{id}:{person}', 'Vote:{id}:{person}', 'vote:{poll}:{person}', '', 3, 'vote:{id}:{person}/x']) refused({ today: { answer: a } }, ANSWER);
  refused({ today: { due: true, people: 'a b' } }, 'today.people must name a stored field');
  refused({ today: { people: 'who' } }, 'today.people needs today.due');
  for (const f of ['a b', '', 3, true, 'done-at', '9lives']) refused({ today: { finished: f } }, 'today.finished must name a stored field');
  refused({ summary: { title: 'title', when: 'due' }, today: { finished: 'doneAt' } }, 'today.finished needs a summary.done');
  assert.deepEqual(cleanManifest(manifest({ today: { finished: 'doneAt' } }), files).refs.produces[0].today, { finished: 'doneAt' }, 'finished alone is kept');
  assert.deepEqual(cleanManifest(manifest({ today: { due: true, finished: 'doneOn' } }), files).refs.produces[0].today, { due: true, finished: 'doneOn' });
  const kept = cleanManifest(manifest({ dated: { title: 'title', day: 'due' }, today: { on: true, due: true, answer: 'vote:{id}:{person}', people: 'who' } }), files).refs.produces[0];
  assert.deepEqual(kept.today, { on: true, due: true, answer: 'vote:{id}:{person}', people: 'who' });
  assert.equal('today' in cleanManifest(manifest({ today: { due: false } }), files).refs.produces[0], false, 'nothing on gives nothing');
  assert.equal('today' in cleanManifest(manifest({}), files).refs.produces[0], false);
  const bundled = (id) => cleanManifest(JSON.parse(fs.readFileSync(path.join(ROOT, 'modules', id, 'module.json'), 'utf8')), files).refs.produces[0].today;
  assert.deepEqual([bundled('calendar'), bundled('todo'), bundled('polls')], [{ on: true }, { due: true, finished: 'doneAt' }, { answer: 'vote:{id}:{person}' }]);
  const planToday = (id) => cleanManifest(JSON.parse(fs.readFileSync(path.join(ROOT, 'modules', id, 'module.json'), 'utf8')), files).refs.produces.find((p) => p.kind === 'plan').today;
  assert.deepEqual([planToday('travel'), planToday('schedule'), planToday('goals')], [{ on: true }, { due: true, people: 'owners', finished: 'doneOn' }, { due: true, finished: 'doneAt' }], 'Itinerary gives on; Project gives due for its owners, Goals gives due for everyone who can edit it; Project\'s work its finished day, Goals\' goals and steps their finished time');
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
  srv.call = async (method, urlPath, { body, token, cookie } = {}) => {
    const headers = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers.authorization = `Bearer ${token}`;
    if (cookie) headers.cookie = cookie;
    const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, text, headers: res.headers };
  };
  servers.push(srv);
  return srv;
}
const stop = (s) => new Promise((resolve) => { if (s.child.exitCode !== null || s.child.signalCode !== null) return resolve(); s.child.once('exit', resolve); s.child.kill('SIGTERM'); });
const stopAll = () => Promise.all(servers.map(stop));

// The day in New York, as YYYY-MM-DD, `n` days from now.
const nyDay = (n = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: NY, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + n * 86400000));

async function seedBase(srv) {
  const admin = (await srv.call('POST', '/api/login', { body: { login: 'admin', password: 'testpass1234' } })).json.token;
  for (const m of ['calendar', 'todo', 'polls']) {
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
    await srv.call('PATCH', `/api/spaces/${r.json.space.id}`, { token: admin, body: { members } }); // the admin outside it
    return r.json.space.id;
  };
  const put = async (moduleId, key, value, spaceId, token = admin) => {
    const r = await srv.call('PUT', `/api/modules/${moduleId}/data/${encodeURIComponent(key)}?scope=space&space=${spaceId}`, { token, body: { value } });
    assert.equal(r.status, 200, `${moduleId} ${key}: ${r.text}`);
  };
  return { admin, mk, space, put };
}
const task = (id, title, due, done = false) => ['todo', `task:${id}`, { id, title, notes: '', due, done }];
const poll = (id, question, closesAt = null) => ['polls', `poll:${id}`, { id, question, options: [{ id: 'a', text: 'Yes' }, { id: 'b', text: 'No' }], multi: false, closed: false, closesAt }];
const event = (id, title, start, end, more = {}) => ['calendar', `event:${id}`, { id, title, desc: '', start, end, allDay: false, ...more }];
// Today at hh:mm in New York, as an ISO time (the offset read from Intl).
function nyAt(hh, mm, dayOffset = 0) {
  const day = nyDay(dayOffset);
  const guess = Date.parse(`${day}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00Z`);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: NY, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
  const shown = Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:00Z`);
  return new Date(guess + (guess - shown)).toISOString();
}

try {
  const srv = await startServer(fs.mkdtempSync(path.join(os.tmpdir(), 'check-today-')));
  const { admin, mk, space, put } = await seedBase(srv);
  const mia = await mk('mia');
  const otto = await mk('otto');
  const A = await space('Portugal', [mia.key, otto.key]);
  const B = await space('Hidden Bakery', [mia.key, otto.key]); // closed for set up below
  const C = await space('Otto Only', [otto.key]);
  for (const [m, key, value] of [
    task('t1', 'Renew passport', nyDay(-3)), task('t2', 'Buy euros', nyDay(0)), task('t3', 'Pack', nyDay(4)), task('t4', 'Done long ago', nyDay(-9), true), task('t5', 'No day', ''),
    poll('p1', 'Where do we eat?', Date.now() + 2 * 86400000), poll('p2', 'Closed by time', Date.now() - 60000),
    event('e1', 'Weekly check-in', nyAt(9, 30, -7), nyAt(10, 0, -7), { repeat: { every: 'week', until: null } }),
    event('e2', 'Level 4: update', nyDay(0), nyDay(0), { allDay: true }),
    event('e3', 'Flight to Lisbon', nyAt(8, 0, 3), nyAt(11, 0, 3)),
  ]) await put(m, key, value, A);
  for (const [m, key, value] of [task('b1', 'SECRET closed task', nyDay(-1)), poll('b2', 'SECRET closed poll'), event('b3', 'SECRET closed event', nyAt(12, 0, 0), nyAt(13, 0, 0))]) await put(m, key, value, B);
  for (const [m, key, value] of [task('c1', 'SECRET other task', nyDay(-1)), poll('c2', 'SECRET other poll'), event('c3', 'SECRET other event', nyAt(12, 0, 0), nyAt(13, 0, 0))]) await put(m, key, value, C);
  assert.equal((await srv.call('PATCH', `/api/spaces/${B}`, { token: admin, body: { closed: true } })).status, 200, 'B is closed for set up');
  const today = (who, q = `tz=${NY}`) => srv.call('GET', `/api/today?${q}`, { token: who.token });

  await test('server: needs and on for a member, from the spaces they may enter only', async () => {
    const r = await today(mia);
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.day, nyDay(0));
    assert.deepEqual(r.json.needs.map((x) => [x.why, x.title, x.days]), [['overdue', 'Renew passport', -3], ['due', 'Buy euros', 0], ['answer', 'Where do we eat?', 2]]);
    assert.deepEqual(r.json.on.map((x) => [x.title, x.allDay]), [['Level 4: update', true], ['Weekly check-in', false]]);
    assert.equal(r.json.on[1].when, nyAt(9, 30, 0), 'the weekly check-in on today, at its time');
    const row = r.json.needs[0];
    assert.deepEqual(Object.keys(row).sort(), ['allDay', 'days', 'end', 'kind', 'module', 'ref', 'space', 'title', 'when', 'why']);
    assert.deepEqual([row.space.id, row.space.name, row.module.id, row.kind, row.ref], [A, 'Portugal', 'todo', 'task', { module: 'todo', kind: 'task', scope: 'space', space: A, id: 't1' }]);
    assert.ok(r.json.next && ['now', 'overdue'].includes(r.json.next.why), 'the next step is the call-free first rule that holds');
    assert.equal(r.json.start, null);
    assert.doesNotMatch(r.text, /SECRET|Hidden Bakery|Otto Only/, 'nothing of a closed space or one they are not in, not even its name');
    assert.ok(!r.text.includes(B) && !r.text.includes(C), 'nor its id');
  });
  await test('server: a closed space gives nothing, and opening it gives its rows back', async () => {
    const o = await today(otto);
    assert.doesNotMatch(o.text, /SECRET closed|Hidden Bakery/);
    assert.match(o.text, /SECRET other task/, 'otto sees his own space');
    assert.equal((await srv.call('PATCH', `/api/spaces/${B}`, { token: admin, body: { closed: false } })).status, 200);
    assert.match((await today(mia)).text, /SECRET closed task/, 'open again, it counts');
    assert.equal((await srv.call('PATCH', `/api/spaces/${B}`, { token: admin, body: { closed: true } })).status, 200);
    assert.doesNotMatch((await today(mia)).text, /SECRET closed/, 'closed again, nothing (the kept rows are not read for it)');
  });
  await test('server: a vote cast clears its row for that person only; a task done leaves', async () => {
    const r = await srv.call('PUT', `/api/modules/polls/data/${encodeURIComponent(`vote:p1:${mia.key}`)}?scope=space&space=${A}`, { token: mia.token, body: { value: { options: ['a'] } } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual((await today(mia)).json.needs.map((x) => x.title), ['Renew passport', 'Buy euros']);
    assert.ok((await today(otto)).json.needs.some((x) => x.title === 'Where do we eat?'), 'otto has not voted');
    await put(...task('t2', 'Buy euros', nyDay(0), true).slice(0, 3), A);
    assert.deepEqual((await today(mia)).json.needs.map((x) => x.title), ['Renew passport']);
  });
  await test('server: who may not write gets no needs; who may not read gets nothing', async () => {
    const role = (body) => srv.call('PATCH', '/api/roles/member', { token: admin, body });
    assert.equal((await role({ 'module.todo.edit': false, 'module.polls.vote': false })).status, 200);
    const o = await today(otto);
    assert.deepEqual(o.json.needs, [], `nothing needs otto without To-do's edit and Polls' vote: ${JSON.stringify(o.json.needs.map((x) => x.title))}`);
    assert.ok(o.json.on.some((x) => x.space.id === A), 'he still sees what is on');
    assert.equal((await role({ 'module.calendar.view': false })).status, 200);
    assert.deepEqual((await today(otto)).json.on, [], 'without read, the Calendar gives nothing');
    assert.equal((await role({ 'module.todo.edit': true, 'module.polls.vote': true, 'module.calendar.view': true })).status, 200);
    assert.ok((await today(otto)).json.on.length > 0, 'back again');
  });
  await test('server: signed out, the access key, a guest, an agent, a bad tz', async () => {
    const out = await srv.call('GET', '/api/today');
    assert.deepEqual([out.status, out.json.error], [401, 'sign in first']);
    const me = (await srv.call('GET', '/api/me', { token: admin })).json;
    const key = await srv.call('GET', `/api/today?s=${encodeURIComponent(me.streamKey)}`);
    assert.deepEqual([key.status, key.json.error], [401, 'The access key has no Today. Sign in to see yours.']);
    const link = (await srv.call('POST', `/api/spaces/${A}/guest-link`, { token: admin, body: {} })).json.space.guestToken;
    const guest = await srv.call('GET', `/api/today?guest=${encodeURIComponent(link)}`);
    assert.deepEqual([guest.status, guest.json.error], [403, 'Guests have no Today.']);
    assert.equal((await srv.call('PATCH', '/api/settings', { token: admin, body: { agents: true } })).status, 200);
    const agent = (await srv.call('POST', '/api/users', { token: admin, body: { agent: true, displayName: 'Claude' } })).json.user;
    assert.equal((await srv.call('PATCH', `/api/spaces/${A}`, { token: admin, body: { members: [mia.key, otto.key, agent.key] } })).status, 200);
    const agentToken = (await srv.call('POST', `/api/users/${agent.key}/token`, { token: admin })).json.token;
    const asAgent = await srv.call('GET', '/api/today', { token: agentToken });
    assert.deepEqual([asAgent.status, asAgent.json.error], [403, "An agent can't do that."]);
    const bad = await today(mia, 'tz=Not/AZone');
    assert.deepEqual([bad.status, bad.json.error], [400, 'tz is a time zone, such as Europe/Lisbon.']);
    assert.equal((await today(mia, '')).status, 200, 'no tz reads the server\'s zone');
  });
  // --- the left column's count: counts.todo ------------------------------------------------------------------------------
  await test('server: counts.todo is my open to-dos while the To-do page is shown to me, from what I may read only', async () => {
    const counts = async (who) => (await today(who)).json.counts;
    const settings = async (body) => assert.equal((await srv.call('PATCH', '/api/settings', { token: admin, body })).status, 200);
    const role = async (body) => assert.equal((await srv.call('PATCH', '/api/roles/member', { token: admin, body })).status, 200);
    assert.deepEqual(await counts(mia), {}, 'the To-do destination is off: no count');
    await settings({ showTodo: true });
    // Portugal: t1 (late), t3 (dated ahead), t5 (no day) open; t2 and t4 done. The closed bakery and Otto's own are not hers.
    assert.deepEqual(await counts(mia), { todo: { open: 3, late: 1 } });
    assert.deepEqual(await counts(otto), { todo: { open: 4, late: 2 } }, 'his own space as well');
    const own = async (id, due, done = false) => {
      const [m, key, value] = task(id, `Environment ${id}`, due, done);
      const r = await srv.call('PUT', `/api/modules/${m}/data/${encodeURIComponent(key)}?scope=environment`, { token: admin, body: { value } });
      assert.equal(r.status, 200, r.text);
    };
    await own('v1', nyDay(-1));
    await own('v2', nyDay(0));
    await own('v3', nyDay(-1), true);
    assert.deepEqual(await counts(mia), { todo: { open: 5, late: 2 } }, 'the environment\'s own list too; due today is not late, done is not open');
    await role({ 'module.todo.edit': false });
    assert.deepEqual(await counts(mia), { todo: { open: 0, late: 0 } }, 'none are hers where she may not write');
    await role({ 'module.todo.edit': true, 'module.todo.view': false });
    assert.deepEqual(await counts(mia), {}, 'a role that may not read To-do gets no count');
    await role({ 'module.todo.view': true });
    assert.equal((await srv.call('PATCH', `/api/spaces/${B}`, { token: admin, body: { closed: false } })).status, 200);
    assert.deepEqual(await counts(mia), { todo: { open: 6, late: 3 } }, 'the opened space counts');
    assert.equal((await srv.call('PATCH', `/api/spaces/${B}`, { token: admin, body: { closed: true } })).status, 200);
    assert.deepEqual(await counts(mia), { todo: { open: 5, late: 2 } }, 'closed again, it does not');
    for (const id of ['v1', 'v2']) await own(id, '', true);
    await settings({ showTodo: false });
    assert.deepEqual(await counts(mia), {});
  });

  // --- what changed (phase 2) --------------------------------------------------------------------------------------------
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const seen = (who, body) => srv.call('POST', '/api/today/seen', { token: who.token, body });
  const chat = async (who, spaceId, text) => assert.equal((await srv.call('POST', `/api/spaces/${spaceId}/chat`, { token: who.token, body: { text } })).status, 200, `chat in ${spaceId}`);
  const entryFor = (r, spaceId) => r.json.changed.find((e) => e.space.id === spaceId);

  await test('server: before the first mark there is no since and nothing changed; the mark makes visits.json, read back as written', async () => {
    const r = await today(mia);
    assert.deepEqual([r.json.since, r.json.changed], [null, []]);
    assert.ok(Array.isArray(r.json.notices));
    const before = Date.now();
    const m = await seen(mia, {});
    assert.equal(m.status, 200, m.text);
    const at = Date.parse(m.json.seen);
    assert.ok(at >= before && at <= Date.now(), 'seen is the moment marked');
    const file = path.join(srv.dir, 'visits.json');
    assert.ok(fs.existsSync(file), 'visits.json is made');
    const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepEqual(stored.people[mia.key], { home: at, spaces: {} });
    assert.deepEqual(new Visits(srv.dir).of(mia.key), { home: at, spaces: {} }, 'a fresh read of the file gives the same mark');
    assert.equal((await today(mia)).json.since, new Date(at).toISOString(), 'since is the mark');
    assert.equal((await seen(mia)).status, 200, 'no body marks Home too');
  });

  await test('server: changed counts what others did, never my own, and nothing from a space I cannot enter', async () => {
    assert.equal((await seen(mia, {})).status, 200);
    await pause(5);
    // Otto: one new task, one changed (made before the mark), two messages. Mia: her own task and message. The admin and
    // Otto in the closed space and in Otto's own.
    await put(...task('o1', 'Otto new task', nyDay(5)), A, otto.token);
    await put(...task('t3', 'Pack (otto)', nyDay(4)), A, otto.token);
    await put(...task('m1', 'Mia own task', nyDay(5)), A, mia.token);
    await chat(otto, A, 'hello from otto');
    await chat(otto, A, 'and again');
    await chat(mia, A, 'mia says hi');
    await put(...task('c9', 'SECRET other new', nyDay(5)), C, otto.token);
    await chat(otto, C, 'SECRET chat in Otto Only');
    await put(...task('b9', 'SECRET closed new', nyDay(5)), B, admin);
    const r = await today(mia);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.changed.map((e) => e.space.id), [A], 'only Portugal');
    const e = entryFor(r, A);
    assert.deepEqual(Object.keys(e).sort(), ['lines', 'messages', 'since', 'space']);
    assert.equal(e.messages, 2, 'two messages by Otto, not Mia\'s own');
    assert.deepEqual(e.lines.map((l) => [l.module.id, l.kind, l.added, l.changed, l.by]), [['todo', 'task', 1, 1, ['otto']]]);
    assert.doesNotMatch(JSON.stringify(r.json.changed), /SECRET|Otto new task|Pack/, 'counts and names, never an object\'s words');
    assert.ok(!JSON.stringify(r.json.changed).includes(B) && !JSON.stringify(r.json.changed).includes(C), 'no closed space, no space not mine');
    const o = await today(otto);
    assert.deepEqual(o.json.changed, [], 'Otto has no mark yet');
  });

  await test('server: a closed space gives nothing to changed or notices; opened again, it counts', async () => {
    assert.equal((await srv.call('PATCH', `/api/spaces/${B}`, { token: admin, body: { closed: false } })).status, 200);
    const n = await srv.call('POST', `/api/modules/todo/notify?scope=space&space=${B}`, { token: otto.token, body: { title: 'SECRET notice in the bakery', to: 'space' } });
    assert.equal(n.status, 200, n.text);
    const open = await today(mia);
    assert.ok(entryFor(open, B), 'open, the bakery has news for Mia');
    assert.ok(open.json.notices.some((x) => x.title === 'SECRET notice in the bakery'), 'and its notice');
    assert.equal((await srv.call('PATCH', `/api/spaces/${B}`, { token: admin, body: { closed: true } })).status, 200);
    const shut = await today(mia);
    assert.equal(entryFor(shut, B), undefined);
    assert.doesNotMatch(shut.text, /SECRET|Hidden Bakery/, 'closed: no count, no name, no notice');
    const bell = await srv.call('GET', '/api/notifications', { token: mia.token });
    assert.ok(bell.json.notifications.some((x) => x.title === 'SECRET notice in the bakery'), 'the bell keeps its history; Today leaves it out');
  });

  await test('server: notices are the unread ones; read, they leave', async () => {
    const n = await srv.call('POST', `/api/modules/todo/notify?scope=space&space=${A}`, { token: otto.token, body: { title: 'Packing list is up', to: 'space' } });
    assert.equal(n.status, 200, n.text);
    const r = await today(mia);
    const notice = r.json.notices.find((x) => x.title === 'Packing list is up');
    assert.ok(notice, 'the unread notice is listed');
    assert.equal(notice.read, false);
    assert.equal(notice.spaceId, A);
    assert.equal(typeof notice.moduleName, 'string', 'as the bell lists it, with its module\'s name');
    assert.equal((await srv.call('POST', '/api/notifications/read', { token: mia.token, body: { id: notice.id } })).status, 200);
    assert.ok(!(await today(mia)).json.notices.some((x) => x.id === notice.id), 'read, it leaves');
  });

  await test('server: Home\'s mark clears the New rows; a space\'s own mark clears that space', async () => {
    assert.ok(entryFor(await today(mia), A), 'Portugal has news');
    assert.equal((await seen(mia, {})).status, 200);
    assert.deepEqual((await today(mia)).json.changed, [], 'seen: nothing new');
    await pause(5);
    await chat(otto, A, 'one more');
    const r = await today(mia);
    assert.deepEqual([entryFor(r, A)?.messages, entryFor(r, A)?.lines], [1, []], 'a new message after the mark');
    const m = await seen(mia, { space: A });
    assert.equal(m.status, 200, m.text);
    assert.equal(entryFor(await today(mia), A), undefined, 'entering Portugal clears Portugal');
    assert.notEqual((await today(mia)).json.since, m.json.seen, 'a space\'s mark is not Home\'s');
  });

  await test('server: rule 6 catch-up and rule 8 back come from the visits record', async () => {
    const cat = await mk('cat');
    const D = await space('Quiet Cove', [cat.key, otto.key]);
    const E = await space('Second Cove', [cat.key]);
    assert.equal((await today(cat)).json.next, null, 'nothing yet');
    assert.equal((await seen(cat, {})).status, 200);
    await pause(5);
    await chat(otto, D, 'are you there?');
    const r = await today(cat);
    assert.deepEqual([r.json.next?.why, r.json.next?.text, r.json.next?.row], ['catch-up', '1 new message in Quiet Cove.', { space: entryFor(r, D).space }]);
    assert.equal(r.json.start, null);
    assert.equal((await seen(cat, { space: E })).status, 200);
    await pause(5);
    assert.equal((await seen(cat, { space: D })).status, 200);
    const b = await today(cat);
    assert.deepEqual([b.json.next?.why, b.json.next?.text, b.json.next?.row?.space?.id], ['back', 'Back to Quiet Cove.', D], 'the space entered last');
    // Gone with the account.
    assert.equal((await srv.call('DELETE', `/api/users/${cat.key}`, { token: admin })).status, 200);
    assert.equal(JSON.parse(fs.readFileSync(path.join(srv.dir, 'visits.json'), 'utf8')).people[cat.key], undefined, 'the person\'s record goes with them');
  });

  await test('server: seen refuses a bad body, a space not mine, a closed one; and who GET refuses', async () => {
    const SHAPE = 'Send {} for Home, or { "space": "<id>" } for the space entered.';
    assert.equal((await seen(mia, 'home')).status, 400, 'not an object (the JSON reader refuses it first)');
    for (const body of [[], { space: 5 }, { space: '' }, { space: 'a b' }, { home: true }, { space: A, more: 1 }]) {
      const r = await seen(mia, body);
      assert.deepEqual([r.status, r.json?.error], [400, SHAPE], JSON.stringify(body));
    }
    const notMine = await seen(mia, { space: C });
    assert.deepEqual([notMine.status, notMine.json.error], [404, 'no such space']);
    const none = await seen(mia, { space: 'nosuchspace' });
    assert.deepEqual([none.status, none.json.error], [404, 'no such space']);
    const closed = await seen(mia, { space: B });
    assert.deepEqual([closed.status, closed.json.error], [403, 'This space is closed for set up.']);
    assert.equal(new Visits(srv.dir).of(mia.key).spaces[B], undefined, 'nothing marked for it');
    const out = await srv.call('POST', '/api/today/seen', { body: {} });
    assert.deepEqual([out.status, out.json.error], [401, 'sign in first']);
    const me = (await srv.call('GET', '/api/me', { token: admin })).json;
    const key = await srv.call('POST', `/api/today/seen?s=${encodeURIComponent(me.streamKey)}`, { body: {} });
    assert.deepEqual([key.status, key.json.error], [401, 'The access key has no Today. Sign in to see yours.']);
    const link = (await srv.call('POST', `/api/spaces/${A}/guest-link`, { token: admin, body: {} })).json.space.guestToken;
    const guest = await srv.call('POST', `/api/today/seen?guest=${encodeURIComponent(link)}`, { body: {} });
    assert.deepEqual([guest.status, guest.json.error], [403, 'Guests have no Today.']);
    const agent = (await srv.call('GET', '/api/users', { token: admin })).json.users.find((u) => u.agent);
    const agentToken = (await srv.call('POST', `/api/users/${agent.key}/token`, { token: admin })).json.token;
    const asAgent = await srv.call('POST', '/api/today/seen', { token: agentToken, body: {} });
    assert.equal(asAgent.status, 403, asAgent.text);
  });

  await test('server: nobody in a space has start no-spaces; spaces with nothing say nothing', async () => {
    const lone = await mk('lone');
    const r = await today(lone);
    assert.deepEqual([r.status, r.json.next, r.json.needs, r.json.on, r.json.start], [200, null, [], [], { reason: 'no-spaces' }]);
    await space('Empty', [lone.key]);
    assert.deepEqual((await today(lone)).json.start, { reason: 'nothing' });
  });

  await test('server: Itinerary, Project and Goals make real rows from stored objects (on; due for the owners in Project, for everyone on Goals)', async () => {
    for (const m of ['travel', 'schedule', 'goals']) {
      assert.equal((await srv.call('POST', `/api/modules/bundled/${m}/install`, { token: admin, body: {} })).status, 201, `${m} installs`);
      assert.equal((await srv.call('PATCH', `/api/modules/${m}`, { token: admin, body: { enabled: true, allSpaces: true } })).status, 200, `${m} turns on`);
    }
    const P = await space('Planners', [mia.key, otto.key]);
    await put('travel', 'plan:f1', { id: 'f1', title: 'Flight to Faro', date: nyDay(0), time: '09:00', category: 'journey', done: false }, P);
    await put('travel', 'plan:f2', { id: 'f2', title: 'Flight done', date: nyDay(0), time: '07:00', category: 'journey', done: true }, P);
    await put('schedule', 'plan:w1', { id: 'w1', kind: 'work', title: 'Draft the brief', start: nyDay(-5), end: nyDay(-2), owners: [mia.key], done: false }, P);
    await put('schedule', 'plan:w2', { id: 'w2', kind: 'work', title: 'Finished work', start: nyDay(-5), end: nyDay(-2), owners: [mia.key], done: true }, P);
    await put('goals', 'plan:g1', { id: 'g1', kind: 'goal', title: 'Save for the trip', shownDate: nyDay(-1), date: nyDay(-1), owners: [mia.key], done: false, progress: 0 }, P);
    const m = await today(mia);
    const inP = (rows) => rows.filter((x) => x.space.id === P).map((x) => [x.module.id, x.why, x.title]);
    assert.ok(inP(m.json.on).some((r) => r.join('|') === 'travel|on|Flight to Faro'), 'today\'s flight is on');
    assert.ok(!inP(m.json.on).some((r) => r[0] === 'travel' && r[2] === 'Flight done'), 'the done flight is not');
    assert.deepEqual(inP(m.json.needs).sort(), [['goals', 'overdue', 'Save for the trip'], ['schedule', 'overdue', 'Draft the brief']], 'work and the goal past their day, not done, for their owner');
    const o = await today(otto);
    assert.deepEqual(inP(o.json.needs), [['goals', 'overdue', 'Save for the trip']], 'otto owns neither: Project\'s work does not need him, but Goals has no owners rule, so the goal does (#1781)');
    assert.ok(inP(o.json.on).some((r) => r.join('|') === 'travel|on|Flight to Faro'), 'the flight is on for everyone in the space');
  });

  // --- where things stand (phase 3) --------------------------------------------------------------------------------------
  const SPACE_KEYS = ['changed', 'doors', 'faces', 'facts', 'factsAt', 'finished', 'finishedBefore', 'here', 'icon', 'id', 'inCall', 'name', 'needs', 'phases', 'tone', 'visited']; // tone: the space's colour (plan-left-nav-cards.md)
  const rowOf = (r, id) => r.json.spaces.find((x) => x.id === id);

  await test('server: spaces is one row a space I may enter, with its counts matching needs; nothing of a space not mine or closed', async () => {
    const r = await today(mia);
    assert.equal(r.status, 200, r.text);
    assert.ok(Array.isArray(r.json.spaces));
    const homes = (await srv.call('GET', '/api/spaces', { token: mia.token })).json.spaces.filter((x) => !x.closed && !x.request).map((x) => x.id).sort();
    assert.deepEqual(r.json.spaces.map((x) => x.id).sort(), homes, 'the spaces she is in and may enter');
    assert.ok(!r.json.spaces.some((x) => x.id === B || x.id === C), 'not the closed one, not one she is not in');
    for (const s of r.json.spaces) {
      assert.deepEqual(Object.keys(s).sort(), SPACE_KEYS);
      assert.match(s.tone, /^#[0-9a-f]{6}$/, `${s.name}: a colour`);
      assert.equal(s.needs, r.json.needs.filter((x) => x.space.id === s.id).length, `${s.name}: "N need you" counts its needs rows`);
      assert.equal(s.changed, entryFor(r, s.id) ? entryFor(r, s.id).messages + entryFor(r, s.id).lines.reduce((n, l) => n + l.added + l.changed, 0) : 0, `${s.name}: its new count is changed's`);
      assert.equal(s.phases, null, 'no template phases: none');
      assert.deepEqual([s.facts, s.factsAt, s.here, s.inCall, s.faces], [[], null, 0, 0, []]);
    }
    assert.equal(rowOf(r, A).visited, new Date(new Visits(srv.dir).of(mia.key).spaces[A]).toISOString(), 'the last visit is the visits record\'s');
    assert.doesNotMatch(JSON.stringify(r.json.spaces), /SECRET|Hidden Bakery|Otto Only/);
  });

  await test('server: the space rows put what is for me first, then the rest by last visit, never visited last', async () => {
    const dee = await mk('dee');
    const S1 = await space('Seen First', [dee.key]);
    const S2 = await space('Seen Last', [dee.key]);
    const S3 = await space('Never Seen', [dee.key]);
    const S4 = await space('Needs Dee', [dee.key]);
    await put(...task('d1', 'Late for Dee', nyDay(-2)), S4);
    assert.equal((await seen(dee, { space: S1 })).status, 200);
    await pause(5);
    assert.equal((await seen(dee, { space: S2 })).status, 200);
    await pause(5);
    assert.equal((await seen(dee, { space: S4 })).status, 200);
    const r = await today(dee);
    assert.deepEqual(r.json.spaces.map((x) => x.name), ['Needs Dee', 'Seen Last', 'Seen First', 'Never Seen']);
    assert.deepEqual(r.json.spaces.map((x) => x.needs), [1, 0, 0, 0]);
    assert.equal(rowOf(r, S3).visited, null);
  });

  await test('server: a space row carries up to two fact chips, in their order, a past day left out, only from a module I may read', async () => {
    const f = (id, text, more = {}) => ({ id, icon: 'coins', text, ...more });
    const r1 = await srv.call('PUT', `/api/spaces/${A}/facts/todo`, { token: mia.token, body: { facts: [f('third', 'Third', { order: 3 }), f('gone', 'Gone by', { when: nyDay(-1), order: 0 }), f('first', 'First', { order: 1, value: '4 of 9', progress: 0.5 }), f('second', 'Second', { order: 2 })] } });
    assert.equal(r1.status, 200, r1.text);
    const r = await today(mia);
    assert.deepEqual(rowOf(r, A).facts, [{ module: 'todo', icon: 'coins', text: 'First', value: '4 of 9', progress: 0.5 }, { module: 'todo', icon: 'coins', text: 'Second' }]);
    assert.ok(Date.parse(rowOf(r, A).factsAt) > Date.now() - 60000, 'factsAt is the report\'s time');
    const role = (body) => srv.call('PATCH', '/api/roles/member', { token: admin, body });
    assert.equal((await role({ 'module.todo.view': false })).status, 200);
    assert.deepEqual(rowOf(await today(mia), A).facts, [], 'without To-do\'s read, none of its facts');
    assert.equal((await role({ 'module.todo.view': true })).status, 200);
    assert.equal((await srv.call('PUT', `/api/spaces/${A}/facts/todo`, { token: mia.token, body: { facts: [] } })).status, 200);
  });

  await test('server: an owner sees ask rows for requests to enter; a member does not; answered, it leaves', async () => {
    assert.equal((await srv.call('PATCH', `/api/spaces/${C}`, { token: admin, body: { requestAccess: true } })).status, 200);
    const asked = await srv.call('POST', `/api/spaces/${C}/request`, { token: mia.token });
    assert.equal(asked.status, 201, asked.text);
    const a = await today({ token: admin });
    const ask = a.json.needs.find((x) => x.why === 'ask');
    assert.ok(ask, `the admin has the ask: ${JSON.stringify(a.json.needs)}`);
    assert.deepEqual([ask.title, ask.space.id, ask.space.name, ask.module, ask.ref, ask.kind, ask.ask.kind, ask.ask.href], ['mia asks to enter', C, 'Otto Only', null, null, 'access', 'access', `/?setup=${C}#members`]);
    assert.deepEqual([a.json.next?.why, a.json.next?.text, a.json.next?.row?.ask?.id], ['ask', 'mia asks to enter Otto Only.', ask.ask.id], 'rule 5 is the next step when nothing comes before it');
    for (const who of [mia, otto]) assert.ok(!(await today(who)).json.needs.some((x) => x.why === 'ask'), 'a member has no ask rows');
    const o = await today(otto);
    assert.equal(rowOf(o, C).needs, o.json.needs.filter((x) => x.space.id === C).length);
    const done = await srv.call('POST', `/api/spaces/${C}/access-requests/${ask.ask.id}`, { token: admin, body: { decision: 'deny' } });
    assert.equal(done.status, 200, done.text);
    assert.ok(!(await today({ token: admin })).json.needs.some((x) => x.why === 'ask'), 'answered, it leaves');
  });

  await test('server: the phases on a space row are the status strip\'s, from the same rule', async () => {
    const P = require('../public/phases.js');
    // Last of the tests on this server: the template stays games after it.
    const sw = await srv.call('PATCH', '/api/settings', { token: admin, body: { template: 'games' } });
    assert.equal(sw.status, 200, sw.text);
    {
      const G = await space('Game Night', [mia.key]); // made under the games template, so it reads its phases
      const before = await today(mia);
      assert.equal(rowOf(before, A).phases, null, 'a space made before reads no template: no phases');
      const r = await today(mia);
      const s = rowOf(r, G);
      assert.ok(s.phases, 'a template with phases gives them');
      const look = (await srv.call('GET', `/api/spaces/${G}/look`, { token: mia.token })).json;
      const list = P.cleanPhases(look.look.phases);
      assert.ok(list.length > 0);
      const rec = (await srv.call('GET', `/api/spaces/${G}`, { token: admin })).json.space;
      const measured = (await srv.call('GET', `/api/spaces/${G}/phases`, { token: mia.token })).json;
      const bands = P.timelineOf(list, rec.phases || {}, { today: r.json.day, created: rec.createdAt });
      const icons = Object.fromEntries(list.filter((p) => p.icon).map((p) => [p.id, p.icon]));
      const track = P.phaseTrack(bands, r.json.day, measured, icons, { owner: 'owner', moderator: 'moderator' });
      assert.equal(s.phases.measure, measured.measure);
      // The words as the server gives them (server/today-walk.js phasesOf, #2257): the measure's current phase, not the dates'.
      assert.equal(s.phases.words, P.chipWords(bands.filter((b) => !b.skipped), r.json.day, measured));
      assert.deepEqual([s.phases.label, s.phases.tally, s.phases.next], [track.label, track.close.tally, track.close.next]);
      if (measured.measure !== 'progress') assert.equal(s.phases.said, track.said, 'the same line for a screen reader (the rule line names no role but under progress)');
      assert.deepEqual(s.phases.segments, track.segments);
      assert.deepEqual(s.phases.countdown, P.countdown(bands, r.json.day));
      assert.deepEqual(s.phases.nextPhase, track.next ? { name: track.next.label, days: track.next.days } : null, 'the next phase as data: its name and the days until it starts');
      if (s.phases.nextPhase) assert.ok(Number.isInteger(s.phases.nextPhase.days) && s.phases.nextPhase.days >= 1 && s.phases.next.startsWith(s.phases.nextPhase.name));
      // The dates and the measure disagree whatever the hour: the first phase starts a month from now, so by the dates it is
      // "N days to go", and under a measure the strip names the phase the measure is on (#2280: at midnight UTC this came
      // about by itself, the space's created day being ahead of the person's today).
      assert.notEqual(measured.measure, 'dates');
      const moved = await srv.call('PATCH', `/api/spaces/${G}`, { token: admin, body: { phases: { [list[0].id]: { start: nyDay(30) } } } });
      assert.equal(moved.status, 200, moved.text);
      const later = rowOf(await today(mia), G).phases;
      assert.equal(later.words, list[0].label, 'a phase that has not started by its date, current by the measure, is named alone');
    }
  });

  // --- phase 5: Brief me and read_today, on a server of their own, against the fake model (tools/fake-model.mjs) -----------
  {
    const fake = await startFakeModel();
    const ai = await startServer(fs.mkdtempSync(path.join(os.tmpdir(), 'check-today-ai-')));
    const S = await seedBase(ai);
    const pia = await S.mk('pia');
    const ron = await S.mk('ron');
    const kit = await S.mk('kit');
    const P = await S.space('Lisbon Trip', [pia.key, ron.key, kit.key]);
    const Q = await S.space('Shut Cove', [pia.key, ron.key]); // closed for set up below
    const R = await S.space('Ron Alone', [ron.key]);
    await S.put('todo', 'task:a1', { id: 'a1', title: 'Renew passport', notes: 'SECRETBODY the passport number is 12345', due: nyDay(-2), done: false }, P);
    await S.put('todo', 'task:a2', { id: 'a2', title: 'Buy euros', notes: 'SECRETBODY two hundred', due: nyDay(0), done: false }, P);
    await S.put(...event('ae', 'Walking tour', nyAt(15, 0, 0), nyAt(16, 0, 0), { desc: 'SECRETBODY meet at the fountain' }), P);
    await S.put('todo', 'task:q1', { id: 'q1', title: 'SECRET shut task', notes: '', due: nyDay(-1), done: false }, Q);
    await S.put('todo', 'task:r1', { id: 'r1', title: 'SECRET ron task', notes: '', due: nyDay(-1), done: false }, R);
    assert.equal((await ai.call('PATCH', `/api/spaces/${Q}`, { token: S.admin, body: { closed: true } })).status, 200);
    const briefOf = (who, body = {}) => ai.call('POST', '/api/today/brief', { token: who.token, body });
    const todayAt = (who) => ai.call('GET', `/api/today?tz=${NY}`, { token: who.token });
    // The model's last data message: the JSON a brief was written from.
    const sentDoc = () => fake.last().body.messages.slice(1).map((m) => m.content).join('\n'); // after the system part: the data
    try {
      await test('brief: no AI service, no button and a plain refusal; signed out, the access key, a guest and an agent refused as GET is', async () => {
        assert.equal((await todayAt(pia)).json.brief, false, 'no AI Assistant: no button');
        const off = await briefOf(pia);
        assert.deepEqual([off.status, off.json.error], [503, 'AI Assistant is not turned on.']);
        assert.equal((await ai.call('POST', '/api/modules/bundled/assistant/install', { token: S.admin, body: {} })).status, 201);
        assert.equal((await ai.call('PATCH', '/api/modules/assistant', { token: S.admin, body: { enabled: true, allSpaces: true } })).status, 200);
        assert.equal((await todayAt(pia)).json.brief, false, 'the Assistant on but no service chosen: still no button');
        const none = await briefOf(pia);
        assert.deepEqual([none.status, none.json.error], [503, 'No AI service is chosen for this environment yet. Ask the owner.']);
        assert.equal(fake.seen.length, 0, 'nothing was sent anywhere');
        const out = await ai.call('POST', '/api/today/brief', { body: {} });
        assert.deepEqual([out.status, out.json.error], [401, 'sign in first']);
        const me = (await ai.call('GET', '/api/me', { token: S.admin })).json;
        const key = await ai.call('POST', `/api/today/brief?s=${encodeURIComponent(me.streamKey)}`, { body: {} });
        assert.deepEqual([key.status, key.json.error], [401, 'The access key has no Today. Sign in to see yours.']);
        const link = (await ai.call('POST', `/api/spaces/${P}/guest-link`, { token: S.admin, body: {} })).json.space.guestToken;
        const guest = await ai.call('POST', `/api/today/brief?guest=${encodeURIComponent(link)}`, { body: {} });
        assert.deepEqual([guest.status, guest.json.error], [403, 'Guests have no Today.']);
        assert.equal((await ai.call('PATCH', '/api/settings', { token: S.admin, body: { agents: true } })).status, 200);
        const agent = (await ai.call('POST', '/api/users', { token: S.admin, body: { agent: true, displayName: 'Claude' } })).json.user;
        const agentToken = (await ai.call('POST', `/api/users/${agent.key}/token`, { token: S.admin })).json.token;
        const asAgent = await ai.call('POST', '/api/today/brief', { token: agentToken, body: {} });
        assert.deepEqual([asAgent.status, asAgent.json.error], [403, "An agent can't do that."]);
        const bad = await briefOf(pia, { tz: 'Not/AZone' });
        assert.deepEqual([bad.status, bad.json.error], [400, 'tz is a time zone, such as Europe/Lisbon.']);
        const shape = await briefOf(pia, { tz: NY, more: 1 });
        assert.deepEqual([shape.status, shape.json.error], [400, 'Send {}, or { "tz": "<time zone>" }.']);
      });

      await test('brief: with a service, the button and one paragraph, from row facts only; one a person every 30 seconds; in the AI log', async () => {
        const set = await ai.call('PUT', '/api/ai', { token: S.admin, body: { source: 'custom', provider: 'compatible', address: `${fake.url}/v1`, model: 'fake-1' } });
        assert.equal(set.status, 200, set.text);
        assert.equal((await todayAt(pia)).json.brief, true, 'set up: the button');
        // Something new since Pia's mark: Ron's chat message (its words must never be sent) and his changed task.
        assert.equal((await ai.call('POST', '/api/today/seen', { token: pia.token, body: {} })).status, 200);
        await new Promise((resolve) => setTimeout(resolve, 5));
        assert.equal((await ai.call('POST', `/api/spaces/${P}/chat`, { token: ron.token, body: { text: 'SECRETCHAT the door code is 4321' } })).status, 200);
        fake.next({ text: '## Today\n\n- **Renew passport** is late.\n- Buy euros today.' });
        const r = await briefOf(pia, { tz: NY });
        assert.equal(r.status, 200, r.text);
        assert.deepEqual(Object.keys(r.json), ['text']);
        assert.equal(r.json.text, 'Today Renew passport is late. Buy euros today.', 'one paragraph of plain words: the Markdown taken out');
        const doc = sentDoc();
        assert.match(doc, /Renew passport/);
        assert.match(doc, /overdue by 2 days/);
        assert.match(doc, /Walking tour/);
        assert.match(doc, /"messages":1/, 'the new message is a count');
        assert.doesNotMatch(doc, /SECRETBODY|SECRETCHAT|door code|SECRET shut|SECRET ron|Shut Cove|Ron Alone/, 'never an object\'s body, a chat message or a space she may not enter');
        assert.doesNotMatch(doc, /"ron"|\bron\b/, 'nor who did it');
        assert.equal(fake.last().body.response_format, undefined, 'plain text: no schema');
        const again = await briefOf(pia, { tz: NY });
        assert.equal(again.status, 429);
        assert.match(again.json.error, /^One brief every 30 seconds\. Try again in \d+ seconds?\.$/);
        assert.ok(Number(again.headers.get('retry-after')) >= 1 && Number(again.headers.get('retry-after')) <= 30, 'Retry-After says how long');
        const log = fs.readFileSync(path.join(ai.dir, 'modules', 'assistant', 'ai-log.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
        const line = log.find((x) => x.purpose === 'today' && x.outcome === 'answered');
        assert.ok(line, `an answered record: ${JSON.stringify(log)}`);
        assert.deepEqual([line.template, line.person, line.sent.needs], ['brief@1', pia.key, 2]);
        assert.doesNotMatch(JSON.stringify(log), /Renew|passport|SECRET/, 'the record holds counts, never the words');
        const usage = (await ai.call('GET', '/api/ai', { token: S.admin })).json.usage;
        assert.ok(usage.byTask.brief > 0, 'its tokens count against the month');
      });

      await test('brief: a space with AI off, or where the role may not use AI, is left out; nothing to say needs no AI', async () => {
        assert.equal((await ai.call('PATCH', `/api/spaces/${R}`, { token: S.admin, body: { aiOff: true } })).status, 200);
        const r = await briefOf(ron, { tz: NY });
        assert.equal(r.status, 200, r.text);
        assert.doesNotMatch(sentDoc(), /SECRET ron|Ron Alone/, 'AI off in a space: none of its rows');
        assert.match(sentDoc(), /Renew passport/);
        // Kit's only rows are in Lisbon Trip; with What AI may see keeping To-do and the Calendar out, nothing is left to send.
        assert.equal((await ai.call('PATCH', `/api/spaces/${P}`, { token: S.admin, body: { aiSees: { modules: ['polls'] } } })).status, 200);
        const sent = fake.seen.length;
        const k = await briefOf(kit, { tz: NY });
        assert.deepEqual([k.status, k.json.text, fake.seen.length], [200, 'Nothing needs you today.', sent], 'said without the AI');
        assert.equal((await ai.call('PATCH', `/api/spaces/${P}`, { token: S.admin, body: { aiSees: null } })).status, 200);
        assert.equal((await ai.call('PATCH', '/api/roles/member', { token: S.admin, body: { useAi: false } })).status, 200);
        assert.equal((await todayAt(kit)).json.brief, false, 'a role without Use AI: no button');
        const no = await briefOf(kit, { tz: NY });
        assert.deepEqual([no.status, no.json.error], [403, "Your role can't use AI."]);
        assert.equal((await ai.call('PATCH', '/api/roles/member', { token: S.admin, body: { useAi: true } })).status, 200);
      });

      await test('brief: the service failing is an error sentence, and Today itself is untouched', async () => {
        fake.next({ status: 500 });
        const f = await briefOf(kit, { tz: NY });
        assert.ok(f.status >= 500 && typeof f.json.error === 'string' && f.json.error.length > 0, `${f.status} ${f.text}`);
        const page = await todayAt(kit);
        assert.equal(page.status, 200, 'Today itself is untouched');
      });

      // --- read_today ------------------------------------------------------------------------------------------------
      const agent = (await ai.call('POST', '/api/users', { token: S.admin, body: { agent: true, displayName: 'Helper' } })).json.user;
      assert.equal((await ai.call('PATCH', `/api/spaces/${P}`, { token: S.admin, body: { members: [pia.key, ron.key, kit.key, agent.onBehalfOf.key] } })).status, 200);
      assert.equal((await ai.call('PATCH', `/api/spaces/${Q}`, { token: S.admin, body: { members: [pia.key, ron.key, agent.onBehalfOf.key] } })).status, 200);
      for (const id of [P, Q]) assert.equal((await ai.call('PATCH', `/api/users/${agent.key}/spaces/${id}`, { token: S.admin, body: { member: true } })).status, 200);
      const agentToken = (await ai.call('POST', `/api/users/${agent.key}/token`, { token: S.admin })).json.token;
      const readToday = (q = `tz=${NY}`) => ai.call('GET', `/api/agent/today?${q}`, { token: agentToken });

      await test('read_today: the agent\'s own spaces only, never a closed one; no marks read or written; a read in the owner\'s log', async () => {
        const visitsFile = path.join(ai.dir, 'visits.json');
        const before = fs.readFileSync(visitsFile, 'utf8');
        const r = await readToday();
        assert.equal(r.status, 200, r.text);
        assert.deepEqual(Object.keys(r.json), ['day', 'since', 'next', 'needs', 'on', 'changed'], 'no counts, no space rows');
        assert.deepEqual(r.json.needs.map((x) => [x.why, x.title, x.space.id]), [['overdue', 'Renew passport', P], ['due', 'Buy euros', P]]);
        assert.deepEqual(r.json.on.map((x) => x.title), ['Walking tour']);
        assert.deepEqual([r.json.since, r.json.changed], [null, []], 'no since: nothing counted as new');
        assert.doesNotMatch(r.text, /SECRET|Shut Cove|Ron Alone/, 'nothing of a closed space or one it is not in');
        assert.ok(!r.text.includes(Q) && !r.text.includes(R));
        assert.equal(fs.readFileSync(visitsFile, 'utf8'), before, 'no visits mark moved, the owner\'s or its own');
        assert.equal(JSON.parse(before).people[agent.key], undefined);
        const lines = (await ai.call('GET', `/api/users/${agent.key}/agent-log`, { token: S.admin })).json;
        const entries = lines.entries || lines.lines || lines;
        assert.ok(JSON.stringify(entries).includes('/api/agent/today'), `the call is in the owner's log: ${JSON.stringify(lines).slice(0, 300)}`);
        // Opened again, the space counts; closed, nothing.
        assert.equal((await ai.call('PATCH', `/api/spaces/${Q}`, { token: S.admin, body: { closed: false } })).status, 200);
        assert.match((await readToday()).text, /SECRET shut task/);
        assert.equal((await ai.call('PATCH', `/api/spaces/${Q}`, { token: S.admin, body: { closed: true } })).status, 200);
        assert.doesNotMatch((await readToday()).text, /SECRET shut/);
      });

      await test('read_today: since counts what others did; the agent column narrows the modules; people and bad asks refused', async () => {
        const since = new Date(Date.now() - 3600000).toISOString();
        const r = await readToday(`tz=${NY}&since=${encodeURIComponent(since)}`);
        assert.equal(r.status, 200, r.text);
        assert.equal(r.json.since, since);
        const e = r.json.changed.find((x) => x.space.id === P);
        assert.ok(e && e.messages >= 1, `the chat message is counted: ${JSON.stringify(r.json.changed)}`);
        assert.doesNotMatch(JSON.stringify(r.json.changed), /SECRETCHAT|door code/);
        assert.equal((await ai.call('PATCH', '/api/roles/agent', { token: S.admin, body: { 'module.todo.view': false } })).status, 200);
        const narrowed = await readToday();
        assert.deepEqual(narrowed.json.needs, [], 'without To-do\'s read in the Agent column, none of its rows');
        assert.deepEqual(narrowed.json.on.map((x) => x.title), ['Walking tour']);
        assert.equal((await ai.call('PATCH', '/api/roles/agent', { token: S.admin, body: { 'module.todo.view': true } })).status, 200);
        const bad = await readToday('since=tomorrow-ish');
        assert.deepEqual([bad.status, bad.json.error], [400, 'since is a time that has passed, such as 2026-12-16T09:00:00Z.']);
        const person = await ai.call('GET', '/api/agent/today', { token: pia.token });
        assert.deepEqual([person.status, person.json.error], [403, "This is for an agent's token only."]);
        const out = await ai.call('GET', '/api/agent/today');
        assert.deepEqual([out.status, out.json.error], [401, 'sign in first']);
      });

      await test('read_today: the MCP tool is listed and answers what the route does', async () => {
        const rpc = (method, params) => fetch(`http://127.0.0.1:${ai.port}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${agentToken}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }).then((x) => x.json());
        const list = await rpc('tools/list', {});
        const tool = list.result.tools.find((t) => t.name === 'read_today');
        assert.ok(tool && tool.annotations.readOnlyHint === true, 'listed, read only');
        assert.deepEqual(Object.keys(tool.inputSchema.properties), ['tz', 'since']);
        const called = await rpc('tools/call', { name: 'read_today', arguments: { tz: NY } });
        const got = JSON.parse(called.result.content[0].text);
        assert.deepEqual(got.needs.map((x) => x.title), ['Renew passport', 'Buy euros']);
      });
    } finally {
      await fake.close();
    }
  }

  // 30 spaces, each with 20 tasks (some overdue), 10 events and 5 polls, written to the data files while the server is stopped
  // (a module takes 240 writes a minute from one person), so the first read after the start loads them all.
  await test('server: a person in 30 spaces is answered in one request, in a sensible time, 50 rows a group at most', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-today-big-'));
    let big2 = await startServer(dir);
    const seeded = await seedBase(big2);
    const big = await seeded.mk('big');
    const ids = [];
    for (let s = 0; s < 30; s += 1) ids.push(await seeded.space(`Space ${s}`, [big.key]));
    assert.equal((await big2.call('POST', '/api/today/seen', { token: big.token, body: {} })).status, 200, 'Home seen before everything below is written');
    await new Promise((resolve) => setTimeout(resolve, 5));
    await stop(big2);
    let count = 0;
    for (const id of ids) {
      const files = { todo: {}, calendar: {}, polls: {} };
      const at = new Date().toISOString();
      const add = ([m, key, value]) => { files[m][key] = { value, version: 1, updatedAt: at, by: 'admin' }; count += 1; };
      for (let i = 0; i < 20; i += 1) add(task(`t${i}`, `Task ${i}`, nyDay((i % 7) - 3)));
      for (let i = 0; i < 10; i += 1) add(event(`e${i}`, `Event ${i}`, nyAt(8 + i, 0, i % 3), nyAt(9 + i, 0, i % 3)));
      for (let i = 0; i < 5; i += 1) add(poll(`p${i}`, `Poll ${i}`, Date.now() + (i + 1) * 3600000));
      for (const [m, data] of Object.entries(files)) {
        fs.mkdirSync(path.join(dir, 'modules', m, 'data'), { recursive: true });
        fs.writeFileSync(path.join(dir, 'modules', m, 'data', `space-${id}.json`), JSON.stringify(data));
      }
    }
    // Where things stand as well: each space reads the travel template's five phases on its own dates, and To-do and the
    // Calendar have reported three facts there (two are shown).
    const appFile = path.join(dir, 'app.json');
    const app = JSON.parse(fs.readFileSync(appFile, 'utf8'));
    for (const r of app.spaces) {
      if (!ids.includes(r.id)) continue;
      r.template = 'travel';
      r.createdAt = typeof r.createdAt === 'number' ? r.createdAt - 30 * 86400000 : new Date(Date.parse(r.createdAt) - 30 * 86400000).toISOString();
      r.phases = { booking: { start: nyDay(-10) }, 'pre-trip': { start: nyDay(-2) }, trip: { start: nyDay(3), end: nyDay(12) } };
    }
    fs.writeFileSync(appFile, JSON.stringify(app));
    const reported = Date.now();
    const fact = (id, text, order) => ({ id, icon: 'coins', text, order });
    fs.writeFileSync(path.join(dir, 'facts.json'), JSON.stringify({ spaces: Object.fromEntries(ids.map((id) => [id, {
      todo: { facts: [fact('open', '12 open', 2), fact('late', '3 late', 1)], at: reported },
      calendar: { facts: [fact('next', 'Next: Fri', 3)], at: reported },
    }])) }));
    big2 = await startServer(dir);
    const token = (await big2.call('POST', '/api/login', { body: { login: 'big', password: 'memberpass1234' } })).json.token;
    const read = async () => { const t = performance.now(); const r = await big2.call('GET', `/api/today?tz=${NY}`, { token }); return [r, performance.now() - t]; };
    const [first, cold] = await read();
    const [again, warm] = await read();
    assert.equal(first.status, 200, first.text);
    assert.equal(first.json.needs.length, 50);
    assert.equal(first.json.on.length, 50);
    assert.deepEqual(again.json, first.json);
    assert.equal(first.json.changed.length, 30, 'what changed, in every space');
    assert.ok(first.json.changed.every((e) => e.lines.reduce((n, l) => n + l.added + l.changed, 0) === 35), 'all 35 objects a space were made by someone else since the mark');
    assert.equal(first.json.spaces.length, 30, 'a row for every space');
    assert.ok(first.json.spaces.every((x) => x.phases && x.phases.label.of === 'Phase 3 of 5' && x.phases.words.startsWith('Pre-Trip')), `each with its phase: ${JSON.stringify(first.json.spaces[0].phases?.label)} ${first.json.spaces[0].phases?.words}`);
    assert.ok(first.json.spaces.every((x) => x.facts.map((f) => f.text).join('|') === '3 late|12 open'), 'and its first two facts, in their order');
    const needsIn = (id) => first.json.spaces.find((x) => x.id === id).needs;
    assert.ok(first.json.spaces.every((x) => x.needs >= first.json.needs.filter((r) => r.space.id === x.id).length && x.changed === 35), 'counted before the cap of 50');
    assert.ok(needsIn(ids[0]) > 0);
    console.log(`check-today: 30 spaces, ${count} objects, all new since the mark, with phases and facts: ${Math.round(cold)} ms the first time (files loaded), ${Math.round(warm)} ms again (rows kept)`);
    assert.ok(cold < 3000, `the first read took ${Math.round(cold)} ms`);
    assert.ok(warm < 1000, `a kept read took ${Math.round(warm)} ms`);
  });

  // --- the week and the doors (documentation/plans/plan-home-vision.md, phases 5 and 7) --------------------------------------
  let wk = null;
  try {
    wk = await startServer(fs.mkdtempSync(path.join(os.tmpdir(), 'check-today-week-')));
    const w = await seedBase(wk);
    const ann = await w.mk('ann');
    const ben = await w.mk('ben');
    const W = await w.space('Week Space', [ann.key, ben.key]);
    const X = await w.space('Closed Week', [ann.key, ben.key]);
    const Y = await w.space('Ben Only', [ben.key]);
    const wToday = (who) => wk.call('GET', `/api/today?tz=${NY}`, { token: who.token });
    const dayOf = (r, d) => r.json.week.find((x) => x.day === nyDay(d));
    const titles = (r, d) => dayOf(r, d).entries.map((e) => e.title);
    for (const [m, key, value] of [
      event('y', 'Yesterday event', nyAt(9, 0, -1), nyAt(10, 0, -1)),
      event('d0', 'Today late talk', nyAt(18, 0, 0), nyAt(19, 0, 0)),
      event('d6', 'Day six event', nyAt(9, 0, 6), nyAt(10, 0, 6)),
      event('d7', 'Day seven event', nyAt(9, 0, 7), nyAt(10, 0, 7)),
      event('g1', 'Group morning', nyAt(8, 0, 1), nyAt(9, 0, 1)),
      event('g2', 'Group noon', nyAt(12, 0, 1), nyAt(13, 0, 1)),
      event('g3', 'Group all day', nyDay(1), nyDay(1), { allDay: true }),
      ...[1, 2, 3, 4, 5, 6, 7].map((i) => event(`c${i}`, `Crowd ${i}`, nyAt(8 + i, 0, 2), nyAt(9 + i, 0, 2))),
      task('late', 'Overdue task', nyDay(-2)), task('due3', 'Due in three', nyDay(3)), task('due6', 'Due on six', nyDay(6)), task('due7', 'Due on seven', nyDay(7)),
      task('donee', 'Done soon', nyDay(2), true),
      poll('pv', 'Vote soon?', Date.now() + 3 * 86400000), poll('pf', 'Vote far?', Date.now() + 9 * 86400000),
    ]) await w.put(m, key, value, W);
    for (const [m, key, value] of [event('xe', 'SECRET closed week event', nyAt(12, 0, 1), nyAt(13, 0, 1)), task('xt', 'SECRET closed week task', nyDay(2))]) await w.put(m, key, value, X);
    for (const [m, key, value] of [event('ye', 'SECRET ben only event', nyAt(12, 0, 1), nyAt(13, 0, 1))]) await w.put(m, key, value, Y);
    assert.equal((await wk.call('PATCH', `/api/spaces/${X}`, { token: w.admin, body: { closed: true } })).status, 200);

    await test('week: seven days from today, grouped by day, the edges in and out', async () => {
      const r = await wToday(ann);
      assert.equal(r.status, 200, r.text);
      assert.deepEqual(r.json.week.map((x) => x.day), [0, 1, 2, 3, 4, 5, 6].map(nyDay), 'seven days, today first, empty ones too');
      assert.deepEqual(titles(r, 0), ['Today late talk']);
      assert.deepEqual(titles(r, 6).sort(), ['Day six event', 'Due on six']);
      assert.ok(!JSON.stringify(r.json.week).includes('Day seven event') && !JSON.stringify(r.json.week).includes('Due on seven'), 'day seven is outside');
      assert.ok(!JSON.stringify(r.json.week).includes('Yesterday event'), 'yesterday is outside');
      assert.ok(!JSON.stringify(r.json.week).includes('Overdue task'), 'late rows stay in needs');
      assert.ok(r.json.needs.some((x) => x.title === 'Overdue task'), 'and are there');
      assert.ok(!JSON.stringify(r.json.week).includes('Done soon'), 'done is not on it');
      const e = dayOf(r, 6).entries.find((x) => x.title === 'Day six event');
      assert.deepEqual(e, { space: { id: W, name: 'Week Space', icon: e.space.icon }, module: e.module, title: 'Day six event', kind: 'event', time: nyAt(9, 0, 6), allDay: false, ref: { module: 'calendar', kind: 'event', scope: 'space', space: W, id: 'd6' } });
      assert.equal(e.module.id, 'calendar');
      const due = dayOf(r, 3).entries.find((x) => x.title === 'Due in three');
      assert.deepEqual([due.kind, due.time, due.allDay], ['due', null, true]);
    });
    await test('week: a day is all-day first, then by time; a poll closing is a decision', async () => {
      const r = await wToday(ann);
      assert.deepEqual(titles(r, 1), ['Group all day', 'Group morning', 'Group noon']);
      const poll3 = dayOf(r, 3).entries.find((x) => x.title === 'Vote soon?');
      assert.equal(poll3.kind, 'decision');
      assert.ok(!JSON.stringify(r.json.week).includes('Vote far?'), 'a poll closing after the week is not on it');
      assert.equal((await wk.call('PUT', `/api/modules/polls/data/${encodeURIComponent(`vote:pv:${ann.key}`)}?scope=space&space=${W}`, { token: ann.token, body: { value: { options: ['a'] } } })).status, 200);
      assert.ok(!JSON.stringify((await wToday(ann)).json.week).includes('Vote soon?'), 'voted, it leaves her week');
      assert.ok(JSON.stringify((await wToday(ben)).json.week).includes('Vote soon?'), 'but not his');
    });
    await test('week: at most five entries a day, the rest counted in more', async () => {
      const r = await wToday(ann);
      const d = dayOf(r, 2);
      assert.equal(d.entries.length, 5);
      assert.equal(d.more, 2);
      assert.deepEqual(d.entries.map((e) => e.title), ['Crowd 1', 'Crowd 2', 'Crowd 3', 'Crowd 4', 'Crowd 5']);
      assert.equal(dayOf(r, 1).more, 0);
    });
    await test('week: no closed space, no space not theirs, and only what their role may read or do', async () => {
      const a = await wToday(ann);
      assert.doesNotMatch(a.text, /SECRET|Closed Week|Ben Only/);
      assert.ok(!a.text.includes(X) && !a.text.includes(Y));
      const b = await wToday(ben);
      assert.match(b.text, /SECRET ben only event/, 'ben has his own space');
      assert.doesNotMatch(b.text, /SECRET closed week/, 'closed, even for a member of it');
      const role = (body) => wk.call('PATCH', '/api/roles/member', { token: w.admin, body });
      assert.equal((await role({ 'module.todo.edit': false })).status, 200);
      const noTodo = await wToday(ann);
      assert.ok(!JSON.stringify(noTodo.json.week).includes('Due in three'), 'without To-do edit, nothing is due for her');
      assert.ok(JSON.stringify(noTodo.json.week).includes('Day six event'));
      assert.equal((await role({ 'module.calendar.view': false })).status, 200);
      const noCal = await wToday(ann);
      assert.ok(!JSON.stringify(noCal.json.week).includes('Day six event'), 'without Calendar view, no events');
      assert.equal((await role({ 'module.todo.edit': true, 'module.calendar.view': true })).status, 200);
    });
    await test('doors: the modules on in a space that the person may read, in module order, with their needs', async () => {
      const r = await wToday(ann);
      const row = r.json.spaces.find((x) => x.id === W);
      assert.deepEqual(row.doors.map((d) => d.module), ['calendar', 'todo', 'polls']);
      assert.ok(row.doors.every((d) => typeof d.name === 'string' && d.name && Number.isInteger(d.needs)));
      const need = Object.fromEntries(row.doors.map((d) => [d.module, d.needs]));
      assert.deepEqual(need, { calendar: 0, todo: 1, polls: r.json.needs.filter((x) => x.module.id === 'polls').length });
      assert.equal(row.doors.reduce((n, d) => n + d.needs, 0), row.needs, 'the doors add up to the space\'s needs');
      assert.deepEqual(r.json.spaces.find((x) => x.id === W).doors.map((d) => d.name), row.doors.map((d) => d.name));
      assert.ok(!r.json.spaces.some((x) => x.id === X || x.id === Y), 'no door for a space not theirs or closed');
    });
    await test('doors: a module the role may not read gives no door, and a module turned off none', async () => {
      const role = (body) => wk.call('PATCH', '/api/roles/member', { token: w.admin, body });
      assert.equal((await role({ 'module.calendar.view': false })).status, 200);
      const hidden = (await wToday(ann)).json.spaces.find((x) => x.id === W);
      assert.deepEqual(hidden.doors.map((d) => d.module), ['todo', 'polls'], 'no Calendar door without Calendar view');
      assert.equal((await role({ 'module.calendar.view': true })).status, 200);
      const off = await wk.call('PATCH', '/api/modules/polls', { token: w.admin, body: { enabled: false } });
      assert.equal(off.status, 200, off.text);
      assert.deepEqual((await wToday(ann)).json.spaces.find((x) => x.id === W).doors.map((d) => d.module), ['calendar', 'todo'], 'Polls off, no door');
    });
  } catch (err) {
    failed += 1;
    console.error(`FAIL the week server could not be set up\n${err.stack || err}`);
  }

  // --- finished this week (documentation/plans/plan-home-vision.md, decision 11, phase 12) ------------------------------------
  try {
    const fin = await startServer(fs.mkdtempSync(path.join(os.tmpdir(), 'check-today-finished-')));
    const f = await seedBase(fin);
    assert.equal((await fin.call('POST', '/api/modules/bundled/schedule/install', { token: f.admin, body: {} })).status, 201, 'schedule installs');
    assert.equal((await fin.call('PATCH', '/api/modules/schedule', { token: f.admin, body: { enabled: true, allSpaces: true } })).status, 200, 'schedule turns on');
    const fay = await f.mk('fay');
    const gus = await f.mk('gus');
    const F = await f.space('Finishing', [fay.key, gus.key]);
    const Z = await f.space('Closed Finishing', [fay.key, gus.key]);
    const T = await f.space('Zone Edge', [fay.key]);
    const fToday = (who, tz = NY) => fin.call('GET', `/api/today?tz=${encodeURIComponent(tz)}`, { token: who.token });
    const finishedIn = (r, id) => r.json.spaces.find((x) => x.id === id)?.finished;
    const beforeIn = (r, id) => r.json.spaces.find((x) => x.id === id)?.finishedBefore;
    const doneTask = (id, title, doneAt, done = true) => ['todo', `task:${id}`, { id, title, notes: '', due: '', done, doneAt }];
    const now = Date.now();
    // Ticked a moment ago (by gus), six days ago at noon and seven days ago at noon (by fay); done with no time; done with a
    // time after now; reopened (not done, its old time left behind).
    await f.put(...doneTask('n0', 'Ticked now', now - 1000), F, gus.token);
    await f.put(...doneTask('n6', 'Ticked six days ago', Date.parse(nyAt(12, 0, -6))), F, fay.token);
    await f.put(...doneTask('n7', 'Ticked seven days ago', Date.parse(nyAt(12, 0, -7))), F, fay.token);
    await f.put(...doneTask('nn', 'Done with no time', null), F);
    await f.put(...doneTask('nf', 'Done in the future', now + 86400000), F);
    await f.put(...doneTask('nr', 'Ticked then unticked', now - 2000), F);
    await f.put(...doneTask('nr', 'Ticked then unticked', null, false), F);
    await f.put(...doneTask('nz', 'Reopened with a stale time', now - 3000, false), F);
    // The week before (8 to 14 days ago): its first minute counts, the minute before it does not.
    await f.put(...doneTask('b13', 'Ticked at the start of the week before', Date.parse(nyAt(0, 5, -13))), F, fay.token);
    await f.put(...doneTask('b14', 'Ticked fifteen days ago', Date.parse(nyAt(23, 55, -14))), F, fay.token);
    await f.put(...doneTask('bz', 'Reopened in the week before', Date.parse(nyAt(12, 0, -10)), false), F);
    // Project: work done today counts; a ticked milestone (no finished day) does not; work done eight days ago does not.
    await f.put('schedule', 'plan:w1', { id: 'w1', kind: 'work', title: 'Work done today', start: nyDay(-3), end: nyDay(-1), owners: [fay.key], done: true, doneOn: nyDay(0) }, F);
    await f.put('schedule', 'plan:w2', { id: 'w2', kind: 'work', title: 'Work done long ago', start: nyDay(-12), end: nyDay(-9), owners: [fay.key], done: true, doneOn: nyDay(-8) }, F);
    await f.put('schedule', 'plan:m1', { id: 'm1', kind: 'milestone', title: 'Milestone ticked', start: nyDay(-1), done: true, ticked: true }, F);
    for (const [m, key, value] of [doneTask('zc', 'SECRET closed finished', now - 1000)]) await f.put(m, key, value, Z);
    assert.equal((await fin.call('PATCH', `/api/spaces/${Z}`, { token: f.admin, body: { closed: true } })).status, 200);
    // The zone's edge: 23:55 in New York seven days ago is the next day in UTC.
    const edge = Date.parse(nyAt(23, 55, -7));
    await f.put(...doneTask('ze', 'Just before midnight', edge), T);

    await test('finished: the last seven days in tz, anyone\'s, from the field the module wrote; nothing without a date, in the future or reopened', async () => {
      const r = await fToday(fay);
      assert.equal(r.status, 200, r.text);
      assert.equal(finishedIn(r, F), 3, `ticked now (gus's) and six days ago (her own), and the work done today: ${JSON.stringify(r.json.spaces.map((x) => [x.name, x.finished]))}`);
      assert.equal(finishedIn(await fToday(gus), F), 3, 'the same count for gus: it is the space\'s');
      assert.ok(r.json.spaces.every((x) => Number.isInteger(x.finished) && x.finished >= 0));
      await f.put(...doneTask('n0', 'Ticked now', null, false), F, gus.token);
      assert.equal(finishedIn(await fToday(fay), F), 2, 'unticked, it leaves the count');
      await f.put(...doneTask('n0', 'Ticked now', Date.now() - 1000), F, gus.token);
      assert.equal(finishedIn(await fToday(fay), F), 3, 'ticked again, back');
    });
    await test('finishedBefore: the seven days before those (8 to 14 days ago), by the same rule; the space\'s, not the person\'s', async () => {
      const r = await fToday(fay);
      assert.equal(beforeIn(r, F), 3, `seven days ago at noon, the work done eight days ago and the first minute of the week before; not fifteen days ago, not reopened: ${JSON.stringify(r.json.spaces.map((x) => [x.name, x.finished, x.finishedBefore]))}`);
      assert.equal(beforeIn(await fToday(gus), F), 3, 'the same for gus');
      assert.ok(r.json.spaces.every((x) => Number.isInteger(x.finishedBefore) && x.finishedBefore >= 0));
      assert.equal(finishedIn(r, F), 3, 'this week\'s count is unchanged by the week before');
      await f.put(...doneTask('b13', 'Ticked at the start of the week before', null, false), F, fay.token);
      assert.equal(beforeIn(await fToday(fay), F), 2, 'unticked, it leaves the week before');
      await f.put(...doneTask('b13', 'Ticked at the start of the week before', Date.parse(nyAt(0, 5, -13))), F, fay.token);
      assert.equal(beforeIn(await fToday(fay), F), 3);
      assert.equal(beforeIn(await fToday(fay), T), 1, 'in New York the zone edge is seven days ago: the week before');
    });
    await test('finished: the seven days follow tz', async () => {
      assert.equal(finishedIn(await fToday(fay), T), 0, 'in New York it was seven days ago');
      const dayIn = (tz, ms) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
      const tokyoToday = dayIn('Asia/Tokyo', Date.now());
      const from = new Date(Date.parse(`${tokyoToday}T00:00:00Z`) - 6 * 86400000).toISOString().slice(0, 10);
      const expected = dayIn('Asia/Tokyo', edge) >= from ? 1 : 0;
      assert.equal(finishedIn(await fToday(fay, 'Asia/Tokyo'), T), expected, `in Tokyo it is ${dayIn('Asia/Tokyo', edge)}, the window from ${from}`);
    });
    await test('finished: a closed space gives no row; a module the role may not read adds nothing', async () => {
      const r = await fToday(fay);
      assert.ok(!r.json.spaces.some((x) => x.id === Z), 'no row for the closed space');
      assert.doesNotMatch(r.text, /SECRET|Closed Finishing/);
      const role = (body) => fin.call('PATCH', '/api/roles/member', { token: f.admin, body });
      assert.equal((await role({ 'module.todo.view': false })).status, 200);
      assert.equal(finishedIn(await fToday(fay), F), 1, 'without To-do\'s read, only Project\'s work');
      assert.equal(beforeIn(await fToday(fay), F), 1, 'and the week before: only Project\'s work done eight days ago');
      assert.equal(finishedIn(await fToday(fay), T), 0);
      assert.equal((await role({ 'module.todo.view': true })).status, 200);
      assert.equal(finishedIn(await fToday(fay), F), 3, 'read again, counted again');
      assert.equal(beforeIn(await fToday(fay), F), 3);
    });
  } catch (err) {
    failed += 1;
    console.error(`FAIL the finished server could not be set up\n${err.stack || err}`);
  }
} catch (err) {
  failed += 1;
  console.error(`FAIL the server could not be set up\n${err.stack || err}`);
} finally {
  await stopAll();
  for (const s of servers) fs.rmSync(s.dir, { recursive: true, force: true });
}

if (failed) {
  console.error(`check-today: ${failed} failed, ${n} passed`);
  process.exit(1);
}
console.log(`check-today: ok (${n} checks)`);
