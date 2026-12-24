#!/usr/bin/env node
/*
 * check-search.mjs -- Search, the read (documentation/plans/plan-global-search.md, step 1; server/search.js).
 *   - The matching as pure cases: every word, any case, accents aside; the tiers (phrase in the title, title, subtitle, the
 *     kind's name and place, the object's own words last); the snippet around the first word found, cut between words, its
 *     offsets on the original text whatever folding does to it.
 *   - The route with stand-in helpers (for what no bundled module can show a signed-in person): a word only in a field kept
 *     from the person finds nothing and is in no title, subtitle or snippet; a kind they may not read gives nothing; a copy and
 *     its original are one row, and a copy of something out of sight is none; `cut` past the scan limit; at most 12 groups.
 *   - A real server (no LiveKit) with To-do, Goals, Research, Documents and Itinerary, two members and an owner: the gate; a
 *     title, a subtitle and a text match; Documents by title only; a word past the 8,000th character; a role that may not read a
 *     module, a module off, a closed space, a space they are not in or left, an owner outside the member list; Yours; the
 *     order of rows and groups; `more` and `space=`; Today's rows without the text; a module's data deleted is not found again.
 *   - Filters (kind, state, when, person: alone, with words, OR in a list, AND across; a date or a person's field kept from them
 *     decides nothing), facets, and Keep searching (`next`, `after`, `read`, `homesTotal`; an `after` the person may not search is
 *     one refusal; the limit lowered through `scanMax`, so a real 50,000-object walk is not run).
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
const { mountSearch, fold, wordsOf, matchOf, snippetOf } = require('../server/search.js');
const { ModuleData } = require('../server/module-data.js');
const moduleGuards = require('../server/module-guards.js');

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};
const marked = (m) => m.at.map(([a, b]) => m.snippet.slice(a, b));

// --- matching, pure --------------------------------------------------------------------------------------------------
const tierOf = (summary, q, kindName = 'Task') => { const m = matchOf(summary, kindName, wordsOf(q), fold(q)); return m && m.tier; };
await test('match: every word must be there, any case, accents aside, best tier first', () => {
  const s = { title: 'Book the Café tour', subtitle: 'Lisbon, Alfama', category: 'Eat', place: { name: 'Rua Nova' }, text: 'Ask Inês about the tram.' };
  assert.equal(tierOf(s, 'CAFE TOUR'), 0);
  assert.equal(tierOf(s, 'tour book'), 1);
  assert.equal(tierOf(s, 'alfama tour'), 2);
  assert.equal(tierOf(s, 'lisbon'), 2);
  assert.equal(tierOf(s, 'nova'), 3);
  assert.equal(tierOf(s, 'task tour'), 3, 'the kind\'s name counts');
  assert.equal(tierOf(s, 'ines tram'), 4);
  assert.equal(tierOf(s, 'tour tram'), 4, 'the words may be in different places of one object');
  assert.equal(tierOf(s, 'tour porto'), null, 'every word must be found');
  assert.equal(tierOf({ title: 'x' }, 'undefined'), null);
});
await test('match: the object\'s own number, whole, with or without #, before any title match', () => {
  const s = { title: 'Fix the login', number: '1929', text: 'about 1929 things' };
  for (const q of ['1929', '#1929']) assert.equal(tierOf(s, q), -1, q);
  assert.equal(tierOf({ title: 'Fix the login', number: '1929' }, '19'), null, 'not a part of a number');
  assert.equal(tierOf(s, '19'), 4, 'only the words in its text, as before');
  assert.equal(tierOf(s, '#192'), null);
  assert.equal(tierOf(s, '9291'), null);
  assert.equal(tierOf(s, '#1929 login'), -1, 'the number and another word found as usual');
  assert.equal(tierOf(s, 'login #1929'), -1);
  assert.equal(tierOf(s, '#1929 porto'), null, 'every other word must still be found');
  assert.equal(tierOf({ title: 'Release 1929 notes', number: '7' }, '1929'), 0, 'a number in a title is as before');
  assert.equal(tierOf({ title: 'Release 1929 notes', number: '1929' }, '1929'), -1, 'the number first');
  assert.equal(tierOf({ title: 'Fix the login' }, '#1929'), null, 'an object with no number');
  assert.equal(tierOf({ title: 'x', number: 'INV-0042' }, 'inv-0042'), -1, 'a text number, any case');
});
await test('snippet: around the first word, cut between words, offsets on the text as it is', () => {
  const long = `${'before '.repeat(30)}the Ünïcode Señor waits${' after'.repeat(30)}`;
  const m = snippetOf(long, wordsOf('senor unicode'));
  assert.deepEqual(marked(m), ['Ünïcode', 'Señor']);
  assert.match(m.snippet, /^…before .* after…$/, 'whole words at both ends');
  assert.ok(m.snippet.length <= 2 * 60 + 'Ünïcode'.length + 4, `not longer than asked: ${m.snippet.length}`);
  const short = snippetOf('One line\nand  another', ['another']);
  assert.deepEqual([short.snippet, short.at], ['One line and another', [[13, 20]]], 'one line, no ellipsis when nothing is cut');
  assert.deepEqual(marked(snippetOf('Cafe\u0301 noir', ['cafe'])), ['Cafe\u0301'], 'a separate accent stays with its letter');
  assert.deepEqual(marked(snippetOf('ΟΔΟΣ ok', wordsOf('οδος'))), ['ΟΔΟΣ']);
  assert.deepEqual(marked(snippetOf('😀 İzmir 😀', wordsOf('izmir'))), ['İzmir']);
  assert.deepEqual(snippetOf('banana', ['ana', 'nan']).at, [[1, 5]], 'overlapping words are one mark');
  const url = snippetOf(`${'x'.repeat(200)}needle${'y'.repeat(200)}`, ['needle']);
  assert.deepEqual(marked(url), ['needle'], 'a word with no space to cut at is still shown');
  assert.equal(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(snippetOf(`${'😀'.repeat(100)}a needle${'😀'.repeat(100)}`, ['needle']).snippet), false, 'no half of a pair');
  assert.equal(snippetOf('nothing here', ['needle']), null);
});

// --- the route with stand-in helpers -----------------------------------------------------------------------------------
// One module of kinds in spaces s1..., its data in memory; `more` changes a helper.
function standIn(rowsBySpace, more = {}) {
  const moduleData = new ModuleData(path.join(os.tmpdir(), 'check-search-none')); // memory only: nothing is written
  for (const [space, rows] of Object.entries(rowsBySpace)) moduleData.cache.set(`m|space:${space}`, new Map(rows.map((v) => [`thing:${v.id}`, { value: v, version: 1, updatedAt: '', by: '' }])));
  const spaces = Object.keys(rowsBySpace).map((id) => ({ id, name: id.toUpperCase(), members: ['me'] }));
  const manifest = { id: 'm', version: '1', scope: ['space'], refs: { produces: [{ kind: 'thing', name: 'Thing', key: 'thing:{id}', open: true, summary: { title: 'title', subtitle: 'sub', text: 'body' }, today: { people: 'who' }, mirror: 'in' }] } };
  let handler;
  const refScope = (who, { kind, space }) => ({ manifest, produce: manifest.refs.produces[0], scopeKey: `space:${space}`, hide: more.hide || [], ref: { module: 'm', kind, scope: 'space', space } });
  mountSearch({ get: (_p, h) => { handler = h; } }, {
    word: () => 'space', modules: { enabledAll: () => [{ manifest, entry: { id: 'm' } }] }, moduleData, currentUser: () => ({ key: 'me' }), guestOf: () => null, hasStreamKey: () => false,
    readableSpacesOf: () => spaces, homeSpacesOf: () => spaces, refScope, isFileKind: () => false,
    objectRows: (at, prefix) => moduleData.list('m', at.scopeKey, prefix),
    // As server/index.js makes a summary: the fields kept from the person taken out first, then the words.
    objectSummary: (at, id, value, withText) => { const v = moduleGuards.hide(value, at.hide); return { ref: { ...at.ref, id }, kind: v.kind || 'thing', title: v.title || 'Untitled', subtitle: v.sub, ...(v.when ? { when: v.when } : {}), ...(v.end ? { end: v.end } : {}), ...(v.done !== undefined ? { done: v.done } : {}), ...(v.num ? { number: v.num } : {}), ...(withText && v.body ? { text: v.body } : {}) }; },
    markPair: (s) => (more.twin && more.twin[s.ref.id] ? { ...s, copy: true, twinOf: { ...s.ref, id: more.twin[s.ref.id] } } : s),
    pairIndex: () => ({}), copySight: () => ({ hides: (ref) => Boolean(more.unseen && more.unseen.includes(ref.id)) }),
    moduleCan: () => true, modulePerms: () => ({}), spaceTone: () => '#00796b', spaceIcon: () => 'folder', shownModule: () => ({ name: 'M', icon: 'x' }), kindNameOf: () => 'Thing',
    serverZone: () => 'UTC', visits: { of: () => ({ home: null, spaces: more.visited || {} }) }, ...more.deps,
  });
  return (query) => {
    const out = { status: 200 };
    const res = { set() {}, status(c) { out.status = c; return res; }, json(b) { out.json = b; return res; } };
    handler({ query }, res);
    return out;
  };
}
const flat = (r) => r.json.groups.flatMap((g) => g.rows.map((x) => x.title));
await test('stand-in: a word only in a field kept from the person finds nothing, and no snippet carries it', () => {
  const rows = { s1: [{ id: 'a', title: 'Hotel', sub: 'zebra', body: 'open zebra words', who: ['me'] }] };
  const open = standIn(rows);
  assert.equal(open({ q: 'zebra' }).json.groups[0].rows[0].on, true);
  const kept = standIn(rows, { hide: ['sub', 'body', 'who'] });
  assert.deepEqual(kept({ q: 'zebra' }).json.groups, []);
  const row = kept({ q: 'hotel' });
  assert.doesNotMatch(JSON.stringify(row.json), /zebra/);
  assert.equal(row.json.groups[0].rows[0].on, undefined, 'nor who it is on');
  const title = standIn(rows, { hide: ['title'] });
  assert.deepEqual(flat(title({ q: 'hotel' })), []);
  assert.doesNotMatch(JSON.stringify(title({ q: 'zebra' }).json), /Hotel/);
  const snip = standIn({ s1: [{ id: 'a', title: 'Hotel', sub: 'secretsub', body: 'plain zebra' }] }, { hide: ['sub'] })({ q: 'zebra' });
  assert.equal(snip.json.groups[0].rows[0].match.snippet, 'plain zebra');
  assert.doesNotMatch(JSON.stringify(snip.json), /secretsub/);
});
await test('stand-in: a number finds its object first, the row carries it, and a number in a field kept from the person finds nothing', () => {
  const rows = { s1: [{ id: 'a', title: 'Fix the login', num: '1929' }, { id: 'b', title: 'Notes on 1929 and 19', num: '7' }, { id: 'c', title: 'Plain' }] };
  const open = standIn(rows);
  const both = open({ q: '1929' }).json.groups[0].rows;
  assert.deepEqual(both.map((r) => [r.title, r.number]), [['Fix the login', '1929'], ['Notes on 1929 and 19', '7']]);
  assert.equal(both[0].match, undefined);
  assert.deepEqual(open({ q: '#1929' }).json.groups[0].rows.map((r) => [r.title, r.number]), [['Fix the login', '1929']]);
  assert.deepEqual(open({ q: '19' }).json.groups[0].rows.map((r) => r.title), ['Notes on 1929 and 19']);
  assert.deepEqual(open({ q: 'login #1929' }).json.groups[0].rows.map((r) => r.title), ['Fix the login']);
  const kept = standIn(rows, { hide: ['num'] });
  assert.deepEqual(kept({ q: '1929' }).json.groups[0].rows.map((r) => r.title), ['Notes on 1929 and 19'], 'only the title that has it');
  assert.deepEqual(kept({ q: '#1929' }).json.groups, []);
  assert.doesNotMatch(JSON.stringify(kept({ q: 'login' }).json), /1929/, 'nor is it in the row');
});
await test('stand-in: a kind the person may not read gives nothing, not its text kinds either', () => {
  const search = standIn({ s1: [{ id: 'a', title: 'Hotel' }] }, { deps: { refScope: () => { throw Object.assign(new Error('no'), { status: 403 }); } } });
  assert.deepEqual(search({ q: 'hotel' }).json, { q: 'hotel', groups: [], moreGroups: 0, cut: false, homesTotal: 1, read: 1, facets: { kinds: [], states: { open: 0, done: 0 } }, textKinds: [] });
});
await test('stand-in: a copy and its original are one row; a copy of something out of sight is none', () => {
  const rows = { s1: [{ id: 'orig', title: 'Flight' }, { id: 'copy', title: 'Flight' }] };
  const one = standIn(rows, { twin: { copy: 'orig' } })({ q: 'flight' });
  assert.deepEqual([one.json.groups[0].rows.map((r) => r.ref.id), one.json.groups[0].more], [['orig'], 0]);
  const none = standIn({ s1: [{ id: 'copy', title: 'Flight' }] }, { twin: { copy: 'orig' }, unseen: ['copy'] })({ q: 'flight' });
  assert.deepEqual(none.json.groups, []);
});
await test('stand-in: cut past the scan limit; at most 12 groups, ties by the last visit, then the name', () => {
  const rows = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`s${String(i + 10)}`, [{ id: 'a', title: 'Hotel' }]]));
  const all = standIn(rows, { visited: { s23: 9, s20: 5 } })({ q: 'hotel' });
  assert.equal(all.json.cut, false);
  assert.deepEqual(all.json.groups.map((g) => g.space.id), ['s23', 's20', 's10', 's11', 's12', 's13', 's14', 's15', 's16', 's17', 's18', 's19']);
  assert.equal(all.json.moreGroups, 2, 'how many more spaces match is said');
  assert.equal(standIn(rows)({ q: 'hotel', space: 's10' }).json.moreGroups, 0, 'one space alone leaves none out');
  const cut = standIn(rows, { deps: { scanMax: 3 } })({ q: 'hotel' });
  assert.deepEqual([cut.json.cut, cut.json.groups.length], [true, 3]);
  assert.equal(standIn(rows, { deps: { scanMax: 14 } })({ q: 'hotel' }).json.cut, false, 'exactly the limit is not cut');
});

// --- filters and Keep searching, stand-in helpers ------------------------------------------------------------------------
const nowDay = (k = 0) => new Date(Date.now() + k * 86400000).toISOString().slice(0, 10);
const fRows = { s1: [
  { id: 'a', title: 'Ferry ticket', when: nowDay(0), done: false, who: ['me'] },
  { id: 'b', title: 'Ferry booked', when: nowDay(3), done: true, who: ['you'] },
  { id: 'c', title: 'Ferry later', when: nowDay(20), done: false },
  { id: 'd', title: 'Ferry note', kind: 'note', when: nowDay(1) },
  { id: 'e', title: 'Ferry undated', done: false },
] };
const idsOf = (r) => r.json.groups.flatMap((g) => g.rows.map((x) => x.ref.id));
await test('filters: alone they list, newest first, undated last; the words are optional only with a filter', () => {
  const search = standIn(fRows);
  assert.equal(search({}).status, 400, 'no words, no filter');
  assert.equal(search({ q: 'x' }).status, 400);
  assert.equal(search({ kind: 'note', q: 'x' }).status, 400, 'typed words are still checked');
  const r = search({ state: 'open' });
  assert.deepEqual([r.status, r.json.q, idsOf(r)], [200, '', ['c', 'a', 'e']], 'newest `when` first, undated last');
  assert.deepEqual(idsOf(search({ kind: 'note' })), ['d']);
});
await test('filters: kind, state, when and person each; OR inside a list, AND across, and with words', () => {
  const search = standIn(fRows);
  assert.deepEqual(idsOf(search({ kind: 'thing,note' })).sort(), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(idsOf(search({ kind: ['note', 'nope'] })), ['d'], 'a repeated param is a list too');
  assert.deepEqual(idsOf(search({ state: 'done' })), ['b']);
  assert.deepEqual(idsOf(search({ state: 'open' })), ['c', 'a', 'e'], 'a kind that cannot be done (note) is left out');
  assert.deepEqual(idsOf(search({ state: 'open,done' })).sort(), ['a', 'b', 'c', 'e']);
  assert.deepEqual(idsOf(search({ when: 'today' })), ['a']);
  assert.deepEqual(idsOf(search({ when: 'week' })), ['b', 'd', 'a'], 'today and the six days after');
  assert.equal(search({ when: 'any' }).status, 400, 'any is no filter');
  assert.equal(idsOf(search({ q: 'ferry', when: 'any' })).length, 5, 'any narrows nothing');
  assert.deepEqual(idsOf(search({ person: 'me' })), ['a']);
  assert.deepEqual(idsOf(search({ when: 'week', state: 'open' })), ['a'], 'AND across');
  assert.deepEqual(idsOf(search({ when: 'week', state: 'open,done' })), ['b', 'a']);
  assert.deepEqual(idsOf(search({ q: 'booked', when: 'week' })), ['b'], 'words and a filter');
  assert.deepEqual(idsOf(search({ q: 'booked', state: 'open' })), [], 'words and a filter that leaves none');
  for (const bad of [{ state: 'x' }, { when: 'soon' }, { person: 'you' }, { kind: 'a b' }, { kind: ['ok', 'a/b'] }]) assert.equal(search({ q: 'ferry', ...bad }).status, 400, JSON.stringify(bad));
  assert.equal(search({ q: 'ferry', kind: { a: 1 } }).status, 400);
});
await test('filters: a span touching the week counts; a time counts on its day; a date kept from the person never decides', () => {
  const search = standIn({ s1: [
    { id: 'span', title: 'Trip', when: nowDay(-2), end: nowDay(1) },
    { id: 'time', title: 'Call', when: `${nowDay(0)}T23:59:00Z` },
    { id: 'past', title: 'Old', when: nowDay(-3) },
  ] });
  assert.deepEqual(idsOf(search({ when: 'today' })).sort(), ['span', 'time']);
  const kept = standIn({ s1: [{ id: 'x', title: 'Trip', when: nowDay(0) }] }, { hide: ['when'] });
  assert.deepEqual(idsOf(kept({ when: 'today' })), [], 'a hidden date is not in the summary, so it finds nothing');
  assert.deepEqual(idsOf(kept({ q: 'trip' })), ['x']);
});
await test('filters: a field kept from the person never shows who it is on, with person=me', () => {
  const rows = { s1: [{ id: 'a', title: 'Hotel', who: ['me'] }] };
  assert.deepEqual(idsOf(standIn(rows, { hide: ['who'] })({ person: 'me' })), []);
  assert.deepEqual(idsOf(standIn(rows)({ person: 'me' })), ['a']);
});
await test('facets: counts per kind and state over the words, before kind and state are applied', () => {
  const search = standIn(fRows);
  const f = search({ q: 'ferry', state: 'done', kind: 'note' }).json.facets;
  assert.deepEqual(f.kinds.map((k) => [k.kind, k.kindName, k.count]), [['thing', 'Thing', 4], ['note', 'Thing', 1]]);
  assert.deepEqual(f.states, { open: 3, done: 1 });
  assert.deepEqual(Object.keys(f.kinds[0]).sort(), ['count', 'kind', 'kindName', 'module']);
  const w = search({ q: 'ferry', when: 'week' }).json.facets;
  assert.deepEqual([w.kinds.map((k) => k.count), w.states], [[2, 1], { open: 1, done: 1 }], 'when narrows the counts');
});
await test('keep searching: next, after, read and homesTotal; no next when all fit; blocks are not re-sorted', () => {
  const rows = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`s${i}`, [{ id: 'a', title: 'Hotel' }, { id: 'b', title: 'Hotel two' }]]));
  const first = standIn(rows, { deps: { scanMax: 5 } })({ q: 'hotel' });
  // 5 rows: s0, s1 whole (4); s2 would pass the limit, so it starts the next block.
  assert.deepEqual([first.json.cut, first.json.read, first.json.homesTotal, first.json.next, first.json.groups.map((g) => g.space.id).sort()], [true, 2, 6, 's2', ['s0', 's1']]);
  const second = standIn(rows, { deps: { scanMax: 5 } })({ q: 'hotel', after: 's2' });
  assert.deepEqual([second.json.next, second.json.read, second.json.homesTotal, second.json.groups.map((g) => g.space.id).sort()], ['s4', 2, 6, ['s2', 's3']]);
  const last = standIn(rows, { deps: { scanMax: 5 } })({ q: 'hotel', after: 's4' });
  assert.deepEqual([last.json.next, last.json.cut, last.json.read, last.json.groups.map((g) => g.space.id).sort()], [undefined, false, 2, ['s4', 's5']]);
  const all = standIn(rows)({ q: 'hotel' });
  assert.deepEqual([all.json.next, all.json.cut, all.json.read], [undefined, false, 6]);
  assert.equal('next' in all.json, false);
  // A space bigger than the limit is read as far as it goes when it starts a block, so the search always moves on.
  const big = standIn({ s0: [{ id: 'a', title: 'Hotel' }, { id: 'b', title: 'Hotel' }, { id: 'c', title: 'Hotel' }], s1: [{ id: 'a', title: 'Hotel' }] }, { deps: { scanMax: 2 } });
  const b1 = big({ q: 'hotel', after: 's0' });
  assert.deepEqual([b1.json.cut, b1.json.next, b1.json.groups[0].rows.length + b1.json.groups[0].more], [true, 's1', 2]);
  assert.deepEqual(big({ q: 'hotel', after: 's1' }).json.next, undefined);
  // `yours` is the first block's only (the stand-in has none, so the first block carries it as nothing: after leaves it out).
  assert.equal(standIn(rows)({ q: 'hotel', after: 's1' }).json.read, 5);
});
await test('keep searching: after a space that is not there or not readable is one refusal; filters and after go together', () => {
  const search = standIn({ s1: [{ id: 'a', title: 'Hotel' }], s2: [{ id: 'a', title: 'Hotel' }] }, { deps: { homeSpacesOf: () => [{ id: 's1', name: 'S1', members: ['me'] }] } });
  const said = (q) => { const r = search({ q: 'hotel', ...q }); return [r.status, r.json.error]; };
  const refused = [400, 'That is not the id of space to continue from.']; // the stand-in's word() has no article
  assert.deepEqual(said({ after: 's2' }), refused, 'a space they cannot search');
  assert.deepEqual(said({ after: 'nosuch' }), refused, 'one that is not there: the same');
  assert.deepEqual(said({ after: 'a/b' }), refused);
  assert.deepEqual(said({ after: ['s1', 's1'] }), refused);
  assert.deepEqual(said({ space: 'yours', after: 's1' }), refused);
  assert.equal(search({ q: 'hotel', after: 's1' }).status, 200);
  const two = standIn(fRows);
  assert.deepEqual(idsOf(two({ state: 'open', after: 's1' })), ['c', 'a', 'e']);
});

// --- a real server -----------------------------------------------------------------------------------------------------
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-search-'));
let child = null;
async function startServer() {
  plainData(dir);
  child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dir, TZ: 'UTC', ADMIN_PASSWORD: 'testpass1234', AGENT_TOKENS: 'true', LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret' },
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
  return async (method, urlPath, { body, token } = {}) => {
    const headers = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers.authorization = `Bearer ${token}`;
    const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, text, headers: res.headers };
  };
}
const day = (k) => new Date(Date.now() + k * 86400000).toISOString().slice(0, 10);

try {
  const call = await startServer();
  const admin = { token: (await call('POST', '/api/login', { body: { login: 'admin', password: 'testpass1234' } })).json.token };
  const ok = async (method, url, body, who = admin) => {
    const r = await call(method, url, { token: who.token, body });
    assert.ok(r.status < 300, `${method} ${url}: ${r.status} ${r.text}`);
    return r.json;
  };
  const install = async (m) => {
    await ok('POST', `/api/modules/bundled/${m}/install`, {});
    await ok('PATCH', `/api/modules/${m}`, { enabled: true, allSpaces: true });
  };
  for (const m of ['todo', 'goals', 'research', 'documents', 'travel', 'schedule']) await install(m);
  const mk = async (login, role = 'member') => {
    const { user } = await ok('POST', '/api/users', { login, displayName: login, role, password: 'memberpass1234' });
    return { key: user.key, token: (await call('POST', '/api/login', { body: { login, password: 'memberpass1234' } })).json.token };
  };
  const mia = await mk('mia');
  const otto = await mk('otto');
  const olga = await mk('olga', 'owner');
  const space = async (name, members) => {
    const { space: s } = await ok('POST', '/api/spaces', { name, members });
    await ok('PATCH', `/api/spaces/${s.id}`, { members }); // the admin outside it
    return s.id;
  };
  const put = (moduleId, key, value, where, who = admin) => ok('PUT', `/api/modules/${moduleId}/data/${encodeURIComponent(key)}?${/^(person|environment)$/.test(where) ? `scope=${where}` : `scope=space&space=${where}`}`, { value }, who);
  const task = (id, title, more = {}) => ['todo', `task:${id}`, { id, title, notes: '', due: '', done: false, ...more }];
  const note = (id, title, text) => ['research', `note:${id}`, { id, title, sub: '', kind: 'note', text }];
  const search = (who, q, more = '') => call('GET', `/api/search?q=${encodeURIComponent(q)}${more}`, { token: who.token });
  const titles = (r) => r.json.groups.map((g) => [g.space.name, g.rows.map((x) => x.title)]);

  const A = await space('Portugal', [mia.key, otto.key]);
  const B = await space('Bakery', [mia.key, otto.key]);
  const C = await space('Otto Only', [otto.key]);
  await put(...task('t1', 'Renew passport', { notes: 'at the consulate' }), A);
  await put(...task('t2', 'SECRET passport of otto'), C);
  await put(...note('n1', 'Packing', `Bring the old ${'very '.repeat(20)}zanzibar umbrella, and sun cream.`), A);
  await put(...note('n2', 'Long one', `${'word '.repeat(1700)}platypus`), A);

  await test('server: the gate', async () => {
    const said = (r) => [r.status, r.json.error];
    assert.deepEqual(said(await call('GET', '/api/search?q=passport')), [401, 'sign in first']);
    const me = await ok('GET', '/api/me');
    assert.deepEqual(said(await call('GET', `/api/search?q=passport&s=${encodeURIComponent(me.streamKey)}`)), [401, 'The access key has no search. Sign in to search.']);
    const link = (await ok('POST', `/api/spaces/${B}/guest-link`, {})).space.guestToken;
    assert.deepEqual(said(await call('GET', `/api/search?q=passport&guest=${encodeURIComponent(link)}`)), [403, 'Search is for people with an account.']);
    await ok('PATCH', '/api/settings', { agents: true });
    const agent = (await ok('POST', '/api/users', { agent: true, displayName: 'Claude' })).user;
    await ok('PATCH', `/api/spaces/${B}`, { members: [mia.key, otto.key, agent.key] });
    const { token } = await ok('POST', `/api/users/${agent.key}/token`);
    assert.equal((await search({ token }, 'passport')).status, 403, 'an agent');
    for (const q of ['', 'a', ' a ', '\u0301\u0301']) assert.deepEqual(said(await search(mia, q)), [400, 'Type at least 2 characters to search for.'], JSON.stringify(q));
    assert.equal((await call('GET', '/api/search', { token: mia.token })).status, 400);
    assert.equal((await call('GET', '/api/search?q=aa&q=bb', { token: mia.token })).status, 400);
    assert.deepEqual(said(await search(mia, 'x'.repeat(101))), [400, 'That is too long to search for. Use up to 100 characters.']);
    assert.equal((await search(mia, 'x'.repeat(100))).status, 200);
    assert.deepEqual(said(await search(mia, 'passport', '&space=a%2Fb')), [400, 'That is not the id of a space.']);
    assert.equal((await search(mia, 'passport')).headers.get('cache-control'), 'no-store');
  });
  await test('server: a title and a subtitle match, only from the person\'s spaces', async () => {
    const r = await search(mia, 'PASSPORT renew');
    assert.deepEqual(Object.keys(r.json).sort(), ['cut', 'facets', 'groups', 'homesTotal', 'moreGroups', 'q', 'read', 'textKinds']);
    assert.deepEqual(titles(r), [['Portugal', ['Renew passport']]]);
    const [g] = r.json.groups;
    assert.deepEqual([Object.keys(g.space).sort(), g.space.id, g.more, r.json.cut], [['icon', 'id', 'name', 'tone'], A, 0, false]);
    assert.deepEqual(g.rows[0], { ref: { module: 'todo', kind: 'task', scope: 'space', space: A, id: 't1' }, title: 'Renew passport', subtitle: 'at the consulate', kind: 'task', kindName: g.rows[0].kindName, module: g.rows[0].module, done: false, open: true });
    assert.equal(g.rows[0].module.id, 'todo');
    assert.deepEqual(titles(await search(mia, 'consulate')), [['Portugal', ['Renew passport']]]);
    assert.deepEqual(titles(await search(mia, 'renew porto')), []);
  });
  await test('server: a text match has a snippet with offsets; nothing past the 8,000th character; the text kinds are said', async () => {
    const r = await search(mia, 'zanzibar CREAM');
    const [row] = r.json.groups[0].rows;
    assert.deepEqual([row.title, row.match.where, marked(row.match)], ['Packing', 'text', ['zanzibar', 'cream']]);
    assert.match(row.match.snippet, /^…/);
    assert.equal((await search(mia, 'packing')).json.groups[0].rows[0].match, undefined, 'a title match has none');
    assert.equal((await search(mia, 'packing zanzibar')).json.groups[0].rows[0].match, undefined, 'nor one with a word in the title');
    assert.deepEqual(titles(await search(mia, 'platypus')), []);
    assert.deepEqual(r.json.textKinds.map((k) => `${k.module.id}:${k.kind}`).sort(), ['goals:plan', 'research:answer', 'research:link', 'research:note', 'research:photo']);
    assert.deepEqual(Object.keys(r.json.textKinds[0]).sort(), ['kind', 'kindName', 'module']);
  });
  await test('server: Documents is found by its title and never by its body; a stored field no summary carries finds nothing', async () => {
    await put('documents', 'doc:d1', { id: 'd1', title: 'Harbour plan', excerpt: '', text: 'quokka in the body' }, A);
    assert.deepEqual(titles(await search(mia, 'harbour')), [['Portugal', ['Harbour plan']]]);
    assert.deepEqual(titles(await search(mia, 'quokka')), []);
    await put('travel', 'trip:x1', { id: 'x1', title: 'Night train', destination: '', confirm: 'QX77Z' }, A);
    assert.deepEqual(titles(await search(mia, 'night train')), [['Portugal', ['Night train']]]);
    assert.deepEqual(titles(await search(mia, 'QX77Z')), [], 'a confirmation number is in no summary');
  });
  await test('server: the Project\'s issue number finds the entry, whole, with or without #; the row carries it', async () => {
    const work = (id, title, number) => ['schedule', `plan:${id}`, { id, kind: 'work', title, done: false, order: id, by: mia.key, ...(number ? { source: { from: 'github', repo: 'a/b', number } } : {}) }];
    await put(...work('w1', 'Fix the login page', 1929), A);
    await put(...work('w2', 'Other 19 things', 19), A);
    await put(...work('w3', 'Mention 1929 here'), A);
    const rowsOf = async (q) => (await search(mia, q)).json.groups.flatMap((g) => g.rows).filter((x) => x.module.id === 'schedule').map((x) => [x.title, x.number]);
    assert.deepEqual(await rowsOf('#1929'), [['Fix the login page', '1929']]);
    assert.deepEqual(await rowsOf('1929'), [['Fix the login page', '1929'], ['Mention 1929 here', undefined]], 'the number first, then the title that has the digits');
    assert.deepEqual(await rowsOf('19'), [['Other 19 things', '19'], ['Mention 1929 here', undefined]], '19 is the other issue, then the title with the digits; never #1929');
    assert.deepEqual(await rowsOf('login #1929'), [['Fix the login page', '1929']]);
    assert.deepEqual(await rowsOf('#1930'), []);
    await ok('PATCH', '/api/roles/member', { 'module.schedule.view': false });
    assert.deepEqual(await rowsOf('#1929'), [], 'a role that may not read the Project');
    await ok('PATCH', '/api/roles/member', { 'module.schedule.view': true });
  });
  await test('server: a role that may not read a module gets nothing of it, in a title or a snippet; a module off gives nothing', async () => {
    await ok('PATCH', '/api/roles/member', { 'module.research.view': false });
    const r = await search(mia, 'zanzibar');
    assert.deepEqual([titles(r), r.json.textKinds.map((k) => k.module.id)], [[], ['goals']]);
    assert.deepEqual(titles(await search(mia, 'packing')), []);
    await ok('PATCH', '/api/roles/member', { 'module.research.view': true });
    assert.equal(titles(await search(mia, 'zanzibar')).length, 1);
    await ok('PATCH', '/api/modules/research', { enabled: false });
    assert.deepEqual(titles(await search(mia, 'zanzibar')), []);
    await ok('PATCH', '/api/modules/research', { enabled: true });
  });
  await test('server: a closed space, one they are not in and one that is not there give the same 404 and no row', async () => {
    const other = await search(mia, 'passport', `&space=${C}`);
    const none = await search(mia, 'passport', '&space=nosuchspace');
    assert.deepEqual([other.status, other.text], [404, none.text]);
    assert.doesNotMatch((await search(mia, 'secret')).text, /SECRET|Otto Only/);
    await ok('PATCH', `/api/spaces/${A}`, { closed: true });
    assert.deepEqual(titles(await search(mia, 'passport')), []);
    assert.deepEqual([(await search(mia, 'passport', `&space=${A}`)).status, (await search(mia, 'passport', `&space=${A}`)).text], [404, none.text]);
    await ok('PATCH', `/api/spaces/${A}`, { closed: false });
    assert.equal(titles(await search(mia, 'passport')).length, 1);
  });
  await test('server: an owner and the admin find only what is in the spaces they are in; a space left gives nothing', async () => {
    for (const who of [olga, admin]) {
      assert.deepEqual(titles(await search(who, 'passport')), []);
      assert.equal((await search(who, 'passport', `&space=${A}`)).status, 404);
    }
    await ok('PATCH', `/api/spaces/${C}`, { members: [otto.key, olga.key, mia.key] });
    assert.deepEqual(titles(await search(olga, 'passport')), [['Otto Only', ['SECRET passport of otto']]]);
    assert.equal(titles(await search(mia, 'secret')).length, 1);
    await ok('PATCH', `/api/spaces/${C}`, { members: [otto.key] });
    assert.deepEqual(titles(await search(olga, 'passport')), []);
    assert.deepEqual(titles(await search(mia, 'secret')), [], 'left: the kept rows are not read for her');
  });
  await test('server: Yours is the environment\'s objects and the person\'s own, never another person\'s', async () => {
    await put(...task('e1', 'Order giraffe stickers'), 'environment');
    await put(...note('p1', 'Mine alone', 'a private giraffe'), 'person', mia);
    const r = await search(mia, 'giraffe');
    assert.deepEqual(r.json.yours.rows.map((x) => [x.title, x.ref.scope, x.match ? marked(x.match) : null]), [['Order giraffe stickers', 'environment', null], ['Mine alone', 'person', ['giraffe']]]);
    assert.deepEqual([r.json.yours.more, r.json.groups], [0, []]);
    for (const who of [otto, olga, admin]) {
      const o = await search(who, 'giraffe');
      assert.deepEqual(o.json.yours.rows.map((x) => x.title), ['Order giraffe stickers']);
      assert.doesNotMatch(o.text, /private|Mine alone/);
    }
    const only = await search(mia, 'giraffe', '&space=yours');
    assert.equal(only.json.yours.rows.length, 2);
    await put(...task('g1', 'Giraffe in Portugal'), A);
    assert.deepEqual((await search(mia, 'giraffe', '&space=yours')).json.groups, []);
    const one = await search(mia, 'giraffe', `&space=${A}`);
    assert.deepEqual([one.json.yours, titles(one)], [undefined, [['Portugal', ['Giraffe in Portugal']]]]);
  });
  await test('server: the order of rows and groups, more, and one space in full', async () => {
    await put(...task('o1', 'Ferry', { notes: 'boat ticket' }), B); // subtitle
    await put(...task('o2', 'Ticket for the boat'), B); // both words, no phrase
    await put(...task('o3', 'Boat ticket late', { due: day(40) }), B);
    await put(...task('o4', 'Boat ticket soon', { due: day(-2) }), B);
    await put(...task('o5', 'Boat ticket done', { due: day(0), done: true }), B);
    await put(...task('o6', 'Boat ticket undated'), B);
    await put(...note('o7', 'Harbour', 'one boat ticket each'), B);
    const all = ['Boat ticket soon', 'Boat ticket late', 'Boat ticket undated', 'Boat ticket done', 'Ticket for the boat', 'Ferry', 'Harbour'];
    const r = await search(mia, 'boat ticket');
    assert.deepEqual([titles(r), r.json.groups[0].more], [[['Bakery', all.slice(0, 5)]], 2]);
    assert.equal(r.json.groups[0].rows[3].done, true);
    assert.equal(r.json.groups[0].rows[0].when, day(-2));
    const one = await search(mia, 'boat ticket', `&space=${B}`);
    assert.deepEqual([titles(one), one.json.groups[0].more], [[['Bakery', all]], 0]);
    await put(...note('q1', 'Tickets', 'a boat ticket'), A);
    assert.deepEqual(titles(await search(mia, 'boat ticket')).map((g) => g[0]), ['Bakery', 'Portugal'], 'the best first row leads');
    await put(...task('v1', 'Lantern'), A);
    await put(...task('v2', 'Lantern'), B);
    assert.deepEqual(titles(await search(mia, 'lantern')).map((g) => g[0]), ['Bakery', 'Portugal'], 'a tie by name');
    await ok('POST', '/api/today/seen', { space: A }, mia);
    assert.deepEqual(titles(await search(mia, 'lantern')).map((g) => g[0]), ['Portugal', 'Bakery'], 'then the one visited last');
    for (let i = 0; i < 55; i += 1) await put(...task(`m${i}`, `Marble ${i}`), A);
    assert.deepEqual([(await search(mia, 'marble')).json.groups[0]].map((g) => [g.rows.length, g.more]), [[5, 50]]);
    assert.deepEqual([(await search(mia, 'marble', `&space=${A}`)).json.groups[0]].map((g) => [g.rows.length, g.more]), [[50, 5]]);
  });
  await test('server: filters alone and with words, facets, and Keep searching on a real walk', async () => {
    const f = await search(mia, '', `&state=open&kind=task&when=week`);
    assert.equal(f.status, 200, f.text);
    assert.ok(f.json.groups.every((g) => g.rows.every((x) => x.kind === 'task' && x.done === false)));
    assert.deepEqual([f.json.homesTotal, f.json.read, 'next' in f.json], [2, 2, false]);
    const dated = f.json.groups.flatMap((g) => g.rows).filter((x) => x.when);
    assert.ok(dated.every((x) => x.when >= day(0) && x.when <= day(6)), 'only the week');
    const none = await search(mia, 'boat', '&state=done');
    assert.deepEqual(titles(none), [['Bakery', ['Boat ticket done']]]);
    assert.ok(none.json.facets.kinds.some((k) => k.kind === 'task' && k.count >= 5), 'counted before the state');
    const two = await search(mia, 'boat', '&state=done,open&kind=task');
    assert.equal(two.json.groups[0].rows.length, 5);
    assert.equal((await search(mia, '', '&state=nope')).status, 400);
    assert.equal((await search(mia, '')).status, 400, 'no words and no filter');
    // Keep searching: after names a space the person may search; one they may not read is the same refusal as one not there.
    const home = (await search(mia, 'boat')).json;
    const refused = await search(mia, 'boat', `&after=${C}`);
    const unknown = await search(mia, 'boat', '&after=nosuchspace');
    assert.deepEqual([refused.status, refused.text], [400, unknown.text]);
    assert.doesNotMatch(refused.text, /Otto/);
    const cont = await search(mia, 'boat', `&after=${B}`);
    assert.deepEqual([cont.status, cont.json.read, cont.json.homesTotal, home.homesTotal], [200, 1, 2, 2]);
    assert.equal((await search(mia, 'boat', `&after=${B}`)).json.groups.every((g) => g.space.id === B), true);
    assert.equal(await (async () => (await search(mia, 'passport')).json.yours)(), undefined);
  });
  await test('server: a changed object is found by its new words and not its old ones; Today never carries the text', async () => {
    await put(...note('n1', 'Packing', 'only a cormorant now'), A);
    assert.deepEqual(titles(await search(mia, 'zanzibar')), []);
    assert.equal(titles(await search(mia, 'cormorant')).length, 1);
    assert.doesNotMatch((await call('GET', '/api/today', { token: mia.token })).text, /cormorant/);
  });
  await test('server: a module\'s data deleted with it is not found when it is installed again', async () => {
    assert.equal(titles(await search(mia, 'cormorant')).length, 1);
    await ok('DELETE', '/api/modules/research?keepData=0');
    await install('research');
    assert.deepEqual(titles(await search(mia, 'cormorant')), []);
  });
} finally {
  if (child && child.exitCode === null) await new Promise((resolve) => { child.once('exit', resolve); child.kill('SIGTERM'); });
  fs.rmSync(dir, { recursive: true, force: true });
}

if (failed) { console.error(`check-search: ${failed} failed, ${n} passed`); process.exit(1); }
console.log(`check-search: ${n} tests passed`);
