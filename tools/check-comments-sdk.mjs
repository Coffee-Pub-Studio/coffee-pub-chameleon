#!/usr/bin/env node
/*
 * check-comments-sdk.mjs -- host.ui.comments and the thread column (documentation/plans/plan-comments.md, step 3). The SDK runs the
 * module's adapter (public/sdk/host.js, createCommentsSession and host.ui.comments), public/module-comments.js draws the threads
 * in the frame's column (public/module-frame.js, frame.comments; the sheet and the column are system.css), public/module-host.js
 * carries the calls, the stream's `comments` event and the marks between them, and public/module-chrome.js holds the pure rules.
 * Part 1, Node only: the session (sliced out of host.js between its "comments:start" and "comments:end" markers) with a tiny adapter
 * over an array; the handle through the real SDK; the pure rules; and the page's source read as text. It fails when: an adapter
 * missing a function is not refused with a sentence; the module is handed a comment's words, a name or a mention; mark() is not
 * given { id, anchor, resolved, count, mayMove, alive } and nothing else; a thread whose place is gone is not alive: false; a fresher
 * anchor (refind) is offered twice; an adapter that throws breaks the column; Add comment is on with nothing selected; the handle
 * has no open, close, toggle, isOpen, onToggle, refresh, add or destroy; a person's words reach the page by anything but
 * textContent and the one markdown call; a guest, an agent or a module without `comments` could be offered the column.
 * Part 2, Chromium over the DevTools protocol against a throwaway server (no LiveKit): a fake module that says "comments": true
 * and keeps a text array, run in the real frame, bands and SDK on its own page, with real people. It fails when: the column draws
 * for a guest; a thread is not made from a selection (with its quote and where), or a reply, resolve and reopen, an edit of one's
 * own, a delete of one's own, a moderator's delete of another's, or a mention does not do as asked; a second page does not see it
 * live; the module is told a word of a comment; a thread whose line goes does not show as detached with "What this was about is
 * gone."; Escape does not close the column and give the keyboard back; a 409 does not show the newer text; a refusal's sentence is
 * not shown as sent; at 1280 and 390 px, light and dark, the page scrolls sideways, a control reaches past the column, a phone
 * button is under 44 px, or the phone's column is not a sheet over the content. Pictures of each width and mode are written with
 * --shots=<folder>. The browser part is skipped, and said so, when there is no Chromium (set CHROME_PATH). A skip is not a pass.
 *
 *   node tools/check-comments-sdk.mjs [--shots=<folder>]
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findBrowser, launch, Tab, sleep } from './shots.mjs';
import { stopBrowser } from './browser-launch.mjs';
import { waitForPage } from './lib/page-wait.mjs';
import { startServer, send, tempBase } from './lib/booking-live.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = (process.argv.find((a) => a.startsWith('--shots=')) || '').slice(8);
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const failures = [];
let passed = 0;
const ok = (c, m) => { if (c) passed += 1; else failures.push(m); };
async function test(name, fn) { try { await fn(); passed += 1; } catch (err) { failures.push(`${name}: ${err.message}`); } }

// ---- 1. Node: the session, the handle, the pure rules, the source ----
const sdk = rd('public/sdk/host.js');
const from = sdk.indexOf('// comments:start');
const to = sdk.indexOf('// comments:end');
ok(from > 0 && to > from, 'public/sdk/host.js has its comments:start and comments:end markers');
const quiet = { error() {} }; // an adapter that throws is logged; not here
const { createCommentsSession, commentsAdapterProblem } = new Function('console', 'setTimeout', `${sdk.slice(from, to)}\nreturn { createCommentsSession, commentsAdapterProblem };`)(quiet, setTimeout);

const copy = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'check-comments-sdk-')), 'module-chrome.mjs');
fs.copyFileSync(path.join(ROOT, 'public/module-chrome.js'), copy);
const R = await import(pathToFileURL(copy).href);
fs.rmSync(path.dirname(copy), { recursive: true, force: true });

// The stand-in module: lines of text; an anchor is { line: <id> }.
function fakeModule(extra = {}) {
  const m = {
    lines: [{ id: 'a', text: 'The cat sat.' }, { id: 'b', text: 'A dog barked.' }, { id: 'c', text: 'Birds sing.' }], selected: null,
    marked: [], current: null, cleared: 0, scrolled: [], looks: 0,
  };
  m.adapter = {
    anchorAt: () => (m.selected ? { line: m.selected } : null),
    describe: (a) => (m.lines.find((l) => l.id === a.line) || {}).text || '',
    where: () => 'Session notes',
    isAlive: (a) => m.lines.some((l) => l.id === a.line),
    mark: (threads, current) => { m.marked = threads; m.current = current; m.looks += 1; },
    clear: () => { m.cleared += 1; m.marked = []; m.current = null; },
    scrollTo: (a) => m.scrolled.push(a),
    ...extra,
  };
  return m;
}
const now = (fn) => { const calls = []; const s = createCommentsSession(fn.adapter, (msg) => calls.push(msg), (f) => f()); return { s, said: calls, last: () => calls[calls.length - 1] }; };
const THREADS = [{ id: 't-1', anchor: { line: 'a' }, resolved: null, count: 2 }, { id: 't-2', anchor: { line: 'b' }, resolved: { by: 'x' }, count: 1 }];

await test('an adapter missing a function is refused with a sentence that names it', () => {
  assert.equal(commentsAdapterProblem(fakeModule().adapter), '');
  for (const k of ['anchorAt', 'describe', 'where', 'isAlive', 'mark', 'clear', 'scrollTo']) {
    const a = fakeModule().adapter;
    delete a[k];
    const said = commentsAdapterProblem(a);
    assert.ok(said.startsWith('host.ui.comments needs an adapter with') && said.includes(`no ${k}`), `${k}: ${said}`);
  }
  assert.ok(commentsAdapterProblem(null) && commentsAdapterProblem('x') && commentsAdapterProblem({}), 'nothing at all');
  assert.equal(commentsAdapterProblem({ ...fakeModule().adapter, refind: undefined }), '', 'refind is optional');
});

await test('mark() is given { id, anchor, resolved, count, mayMove, alive } and nothing else; the module never hears a word', () => {
  const m = fakeModule();
  const { s } = now(m);
  s.on({ op: 'threads', object: 'doc:a1', threads: THREADS.map((t) => ({ ...t, text: 'SECRET', who: 'Ann', mentions: ['k'] })), current: 't-1' });
  assert.equal(m.marked.length, 2);
  assert.deepEqual(m.marked.map((t) => Object.keys(t).sort()), [['alive', 'anchor', 'count', 'id', 'mayMove', 'resolved'], ['alive', 'anchor', 'count', 'id', 'mayMove', 'resolved']]);
  assert.deepEqual(m.marked[0], { id: 't-1', anchor: { line: 'a' }, resolved: false, count: 2, mayMove: false, alive: true }, 'a mark with no mayMove from the host is not movable');
  assert.equal(m.marked[1].resolved, true);
  assert.equal(m.current, 't-1');
  assert.ok(!JSON.stringify(m.marked).includes('SECRET') && !JSON.stringify(m.marked).includes('Ann'), 'no text or name');
  const sent = JSON.stringify(R.commentMarks([{ id: 't-9', anchor: { line: 'a' }, resolved: null, quote: 'Q', who: 'Ann', comments: [{ id: 'c-1', text: 'SECRET', who: 'Ann', mentions: ['abcd1234'], deleted: null }, { id: 'c-2', text: '', deleted: 5 }] }]));
  assert.equal(sent, '[{"id":"t-9","anchor":{"line":"a"},"resolved":false,"count":1,"mayMove":false}]', 'the host hands the module marks only, a deleted comment not counted; no rights, no move');
  // mayMove (#1697): the host's rule for each thread, handed on to the module as a boolean and never as a name.
  const two = [{ id: 't-1', anchor: 1, by: 'k', comments: [] }, { id: 't-2', anchor: 2, by: 'z', comments: [] }];
  assert.deepEqual(R.commentMarks(two, { ok: true, comment: true, manage: false, key: 'k' }).map((t) => t.mayMove), [true, false], 'its starter only');
  assert.deepEqual(R.commentMarks(two, { ok: true, comment: true, manage: true, key: 'k' }).map((t) => t.mayMove), [true, true], 'manageComments');
  assert.deepEqual(R.commentMarks(two, { ok: true, comment: false, manage: true, key: 'k' }).map((t) => t.mayMove), [false, false], 'no comment right');
  assert.deepEqual(R.commentMarks(two, R.commentRights(null, 'sp')).map((t) => t.mayMove), [false, false], 'a guest or nobody');
  assert.ok(!JSON.stringify(R.commentMarks(two, { ok: true, comment: true, manage: true, key: 'k' })).includes('"by"'), 'no author in a mark');
  const m2 = fakeModule();
  const { s: s2 } = now(m2);
  s2.on({ op: 'threads', object: 'doc:a1', threads: [{ ...THREADS[0], mayMove: true }, { ...THREADS[1], mayMove: 'yes' }, { ...THREADS[1], id: 't-3', mayMove: false }] });
  assert.deepEqual(m2.marked.map((t) => t.mayMove), [true, false, false], 'the adapter keeps mayMove, and only a true counts');
  const m3 = fakeModule();
  const { s: s3 } = now(m3);
  s3.on({ op: 'threads', object: 'doc:a1', threads: [{ ...THREADS[0], mayMove: false }] });
  const before = m3.marked;
  s3.on({ op: 'threads', object: 'doc:a1', threads: [{ ...THREADS[0], mayMove: true }] });
  assert.notEqual(m3.marked, before, 'a change of mayMove alone draws the marks again');
  assert.equal(m3.marked[0].mayMove, true);
});

await test('a place that is gone is alive: false, and the host is told which', () => {
  const m = fakeModule();
  const { s, last } = now(m);
  s.on({ op: 'threads', object: 'doc:a1', threads: THREADS });
  assert.deepEqual(last(), { object: 'doc:a1', alive: {}, canAdd: false });
  m.lines = m.lines.filter((l) => l.id !== 'b');
  s.refresh();
  assert.equal(m.marked.find((t) => t.id === 't-2').alive, false);
  assert.deepEqual(last(), { object: 'doc:a1', alive: { 't-2': false }, canAdd: false });
});

await test('Add comment is on only while something is selected; target() is the anchor, a short quote and where', () => {
  const m = fakeModule();
  const { s, last } = now(m);
  s.on({ op: 'threads', object: 'doc:a1', threads: [] });
  assert.equal(last().canAdd, false);
  assert.equal(s.target(), null, 'nothing selected: no target');
  m.selected = 'a';
  s.refresh();
  assert.equal(last().canAdd, true);
  assert.deepEqual(s.target(), { anchor: { line: 'a' }, quote: 'The cat sat.', where: 'Session notes' });
  m.lines[0].text = `x${'y'.repeat(300)}\nz`;
  assert.equal(s.target().quote.length, 200, 'a quote is cut at 200 and on one line');
  assert.ok(!s.target().quote.includes('\n'));
  const long = fakeModule({ where: () => 'w'.repeat(200), anchorAt: () => ({ line: 'a' }) });
  assert.equal(now(long).s.target().where.length, 80);
});

await test('with no threads the marks are cleared; another object clears the old marks', () => {
  const m = fakeModule();
  const { s } = now(m);
  s.on({ op: 'threads', object: 'doc:a1', threads: THREADS });
  assert.equal(m.marked.length, 2);
  s.show('doc:a2');
  assert.equal(m.marked.length, 0, 'show() of another object takes the marks away');
  assert.equal(s.object(), 'doc:a2');
  s.on({ op: 'threads', object: 'doc:a2', threads: [] });
  assert.ok(m.cleared >= 2);
});

await test('scroll op calls scrollTo with that thread\'s anchor; an unknown thread does nothing', () => {
  const m = fakeModule();
  const { s } = now(m);
  s.on({ op: 'threads', object: 'doc:a1', threads: THREADS });
  s.on({ op: 'scroll', thread: 't-2' });
  s.on({ op: 'scroll', thread: 't-9' });
  assert.deepEqual(m.scrolled, [{ line: 'b' }]);
});

await test('current is told to mark() and changes only the marks', () => {
  const m = fakeModule();
  const { s } = now(m);
  s.on({ op: 'threads', object: 'doc:a1', threads: THREADS, current: null });
  assert.equal(m.current, null);
  s.on({ op: 'current', thread: 't-2' });
  assert.equal(m.current, 't-2');
  s.on({ op: 'current', thread: null });
  assert.equal(m.current, null);
});

await test('refind: a fresher anchor is offered once, with its quote; the same one is not offered again; none when it is unchanged', () => {
  const m = fakeModule({ refind: (a) => (a.line === 'a' ? { line: 'c' } : null) });
  const { s, said } = now(m);
  s.on({ op: 'threads', object: 'doc:a1', threads: THREADS });
  const ask = said.filter((x) => x.reanchor);
  assert.equal(ask.length, 1);
  assert.deepEqual(ask[0].reanchor, [{ id: 't-1', anchor: { line: 'c' }, quote: 'Birds sing.' }]);
  s.refresh();
  assert.equal(said.filter((x) => x.reanchor).length, 1, 'not again');
  const same = fakeModule({ refind: (a) => a });
  const b = now(same);
  b.s.on({ op: 'threads', object: 'doc:a1', threads: THREADS });
  assert.equal(b.said.filter((x) => x.reanchor).length, 0, 'the same anchor is no news');
  const gone = fakeModule({ refind: () => ({ line: 'c' }) });
  gone.lines = [];
  const c = now(gone);
  c.s.on({ op: 'threads', object: 'doc:a1', threads: THREADS });
  assert.equal(c.said.filter((x) => x.reanchor).length, 0, 'a place that is gone is not re-found');
});

await test('an adapter that throws breaks nothing', () => {
  const boom = () => { throw new Error('boom'); };
  const m = fakeModule({ anchorAt: boom, describe: boom, where: boom, isAlive: boom, mark: boom, clear: boom, scrollTo: boom, refind: boom });
  const { s, last } = now(m);
  s.on({ op: 'threads', object: 'doc:a1', threads: THREADS });
  s.on({ op: 'scroll', thread: 't-1' });
  s.refresh();
  assert.equal(s.target(), null);
  assert.deepEqual(last(), { object: 'doc:a1', alive: {}, canAdd: false }, 'a thrown isAlive reads as alive, a thrown anchorAt as nothing selected');
  s.destroy();
});

await test('a burst of events is one look (the adapter is called in a batch, not for each)', async () => {
  const m = fakeModule();
  const timers = [];
  const calls = [];
  const s = createCommentsSession(m.adapter, (msg) => calls.push(msg), (f) => timers.push(f));
  for (let i = 0; i < 20; i += 1) s.on({ op: 'threads', object: 'doc:a1', threads: THREADS });
  assert.equal(timers.length, 1, 'one look is waiting');
  assert.equal(m.looks, 0, 'nothing yet');
  timers.shift()();
  assert.equal(m.looks, 1, 'one look for twenty events');
  s.refresh(); s.refresh(); s.refresh();
  assert.equal(timers.length, 1, 'a refresh in a burst is one look');
  timers.shift()();
  assert.equal(m.looks, 2, 'refresh() marks again even when nothing changed (the module redrew)');
  s.on({ op: 'threads', object: 'doc:a1', threads: THREADS });
  timers.shift()();
  assert.equal(m.looks, 2, 'the same threads again are no news');
});

// The handle, through the real SDK.
const win = { addEventListener() {}, location: { search: '' } };
win.parent = win;
new Function('window', 'document', sdk)(win, { createElement: (tag) => ({ tag }) });
function buildHost(answer = () => true) {
  const sent = [];
  const built = win.createHost({ call: async (method, params) => { sent.push([method, params]); return answer(method, params); }, root: { appendChild() {} }, rootElement: {} });
  return { built, host: built.host, sent };
}
await test('host.ui.comments: the handle, its calls and its events', async () => {
  const { built, host, sent } = buildHost((m) => (m === 'comments.offer' ? true : true));
  assert.throws(() => host.ui.comments({ mark() {} }), /host\.ui\.comments needs an adapter with .*no anchorAt/);
  const m = fakeModule();
  const h = host.ui.comments(m.adapter);
  for (const k of ['ready', 'show', 'open', 'close', 'toggle', 'isOpen', 'onToggle', 'canAdd', 'add', 'refresh', 'destroy']) assert.ok(k in h, `the handle has ${k}`);
  assert.equal(await h.ready, true);
  assert.deepEqual(sent.find((x) => x[0] === 'comments.offer'), ['comments.offer', { on: true }]);
  assert.equal(h.isOpen(), false);
  const seen = [];
  const stop = h.onToggle((v) => seen.push(v));
  built.emit('comments', { op: 'open' });
  built.emit('comments', { op: 'open' });
  assert.equal(h.isOpen(), true);
  built.emit('comments', { op: 'close' });
  assert.deepEqual(seen, [true, false], 'once per change, by any cause');
  await h.open('doc:a1', 't-7');
  assert.deepEqual(sent.at(-1), ['comments.open', { object: 'doc:a1', thread: 't-7' }]);
  await h.open();
  assert.deepEqual(sent.at(-1), ['comments.open', {}], 'the object is optional');
  await h.show('doc:a2');
  assert.deepEqual(sent.at(-1), ['comments.show', { object: 'doc:a2' }]);
  built.emit('comments', { op: 'open' });
  await h.toggle();
  assert.equal(sent.at(-1)[0], 'comments.close', 'toggle on an open column closes it');
  assert.equal(h.isOpen(), false);
  await h.toggle('doc:a1');
  assert.deepEqual(sent.at(-1), ['comments.open', { object: 'doc:a1' }], 'toggle on a closed column opens it');
  assert.equal(await h.add(), false, 'nothing selected: add() resolves false and asks the host for nothing');
  assert.notEqual(sent.at(-1)[0], 'comments.compose');
  m.selected = 'b';
  await h.add();
  assert.deepEqual(sent.at(-1), ['comments.compose', { anchor: { line: 'b' }, quote: 'A dog barked.', where: 'Session notes' }]);
  assert.equal(h.canAdd(), false);
  built.emit('comments', { op: 'state', canAdd: true });
  assert.equal(h.canAdd(), true, 'the last look said so');
  const added = [];
  const m2 = fakeModule({ anchorAt: () => { added.push(1); return { line: 'a' }; } });
  const h2 = host.ui.comments(m2.adapter); // a second call replaces the first
  built.emit('comments', { op: 'add' });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(sent.at(-1)[0], 'comments.compose', "the column's own Add comment asks the module, which answers with its target");
  assert.equal(h.isOpen(), false);
  stop();
  h2.destroy();
  assert.equal(sent.at(-1)[0], 'comments.offer');
  assert.deepEqual(sent.at(-1)[1], { on: false });
  assert.equal(h.onToggle(null)(), undefined, 'a non-function is ignored');
});

await test('the pure rules: threads cleaned, sections, summary, time, rights, actions, refusals, the target', () => {
  const raw = { id: 't-1', module: 'm', object: 'doc:a1', anchor: { line: 'a' }, quote: ' <b>q</b> ', where: 'W', by: 'k1', who: 'Ann', at: 5, resolved: null, rev: 2, detachedAt: null, comments: [{ id: 'c-1', by: 'k1', who: 'Ann', at: 5, text: 'hi', mentions: ['abcd1234', 'BAD'], rev: 1, edited: null, deleted: null }, { id: 'c-2', by: 'k2', who: 'Bo', at: 6, text: 'gone', rev: 1, deleted: 9 }] };
  const t = R.cleanCommentThread(raw);
  assert.equal(t.comments[0].mentions.length, 1);
  assert.equal(t.comments[1].text, '', 'a deleted comment has no words');
  assert.equal(R.commentCount(t), 1);
  assert.equal(R.cleanCommentThread({ id: 't-1' }), null);
  assert.equal(R.cleanCommentThread({ ...raw, comments: [] }), null);
  const open = { ...t, id: 'o' }; const res = { ...t, id: 'r', resolved: { by: 'x', who: 'X', at: 1 } }; const det = { ...t, id: 'd', detachedAt: 5 }; const gone = { ...t, id: 'g' };
  const sec = R.commentSections([res, open, det, gone], { g: false });
  assert.deepEqual([sec.open.map((x) => x.id), sec.resolved.map((x) => x.id), sec.detached.map((x) => x.id)], [['o'], ['r'], ['d', 'g']], 'open first, resolved, then detached');
  assert.equal(R.commentSummary(sec), '1 open, 1 resolved, 2 detached');
  assert.equal(R.commentSummary(R.commentSections([], {})), 'No comments');
  assert.equal(R.commentNewer({ rev: 3 }, { rev: 2 }), false);
  assert.equal(R.commentNewer(undefined, { rev: 1 }), true);
  const at = 1_700_000_000_000;
  assert.deepEqual([10e3, 5 * 60e3, 3 * 3600e3, 2 * 86400e3].map((d) => R.commentAgo(at - d, at)), ['just now', '5 min ago', '3 h ago', '2 days ago']);
  assert.equal(R.commentAgo(at - 86400e3, at), '1 day ago');
  assert.deepEqual(R.commentRights(null, 'sp'), { ok: false, comment: false, manage: false, key: '' });
  assert.equal(R.commentRights({ key: 'k', role: 'guest' }, 'sp').ok, false, 'a guest has none');
  assert.equal(R.commentRights({ key: 'k', role: 'member', agent: true }, 'sp').ok, false, 'an agent has none');
  assert.deepEqual(R.commentRights({ key: 'k', role: 'admin' }, 'sp'), { ok: true, comment: true, manage: true, key: 'k' });
  assert.deepEqual(R.commentRights({ key: 'k', role: 'member', spaces: { sp: { effective: { comment: true, manageComments: false } } } }, 'sp'), { ok: true, comment: true, manage: false, key: 'k' });
  assert.equal(R.commentRights({ key: 'k', role: 'member', spaces: {} }, 'sp').ok, false, 'not in the space');
  const mine = { by: 'k', deleted: null }; const theirs = { by: 'z', deleted: null };
  assert.deepEqual(R.commentActions(mine, { ok: true, comment: true, manage: false, key: 'k' }), { edit: true, remove: true });
  assert.deepEqual(R.commentActions(theirs, { ok: true, comment: true, manage: false, key: 'k' }), { edit: false, remove: false });
  assert.deepEqual(R.commentActions(theirs, { ok: true, comment: true, manage: true, key: 'k' }), { edit: false, remove: true }, 'manageComments deletes another\'s, never edits it');
  assert.deepEqual(R.commentActions(mine, { ok: true, comment: false, manage: false, key: 'k' }), { edit: false, remove: false }, 'no comment right: no write');
  assert.deepEqual(R.commentActions({ by: 'k', deleted: 5 }, { ok: true, comment: true, manage: true, key: 'k' }), { edit: false, remove: false });
  // Moving a thread's pin (#1570): its starter, or manageComments; never another member, nor anyone without comment.
  assert.equal(R.commentMayMove(mine, { ok: true, comment: true, manage: false, key: 'k' }), true, 'its starter');
  assert.equal(R.commentMayMove(theirs, { ok: true, comment: true, manage: false, key: 'k' }), false, 'another member');
  assert.equal(R.commentMayMove(theirs, { ok: true, comment: true, manage: true, key: 'k' }), true, 'manageComments');
  assert.equal(R.commentMayMove(mine, { ok: true, comment: false, manage: true, key: 'k' }), false, 'no comment right');
  assert.equal(R.commentMayMove(theirs, R.commentRights(null, 'sp')), false, 'a guest or nobody');
  assert.equal(R.commentSay(Object.assign(new Error('You are commenting too fast. Wait 12 seconds.'), { status: 429 })), 'You are commenting too fast. Wait 12 seconds.');
  assert.equal(R.commentSay(Object.assign(new Error("You can't comment here."), { status: 403, serverSaid: true })), "You can't comment here.", 'the server\'s sentence as sent');
  assert.equal(R.commentSay(Object.assign(new Error('HTTP 500'), { status: 500, serverSaid: false })), 'That did not work. Try again.');
  assert.equal(R.commentSay(Object.assign(new Error('Failed to fetch'), { serverSaid: undefined })), 'Failed to fetch', 'a page error with no status reads as itself');
  assert.deepEqual(R.cleanCommentTarget({ anchor: { a: 1 }, quote: 'q\nq', where: 'w' }), { anchor: { a: 1 }, quote: 'q q', where: 'w' });
  for (const bad of [null, {}, { anchor: null }, { anchor: { a: { b: { c: { d: { e: 1 } } } } } }, { anchor: { s: 'x'.repeat(1100) } }, { anchor: () => 1 }, { anchor: { n: Infinity } }, { anchor: JSON.parse('{"__proto__":{"x":1}}') }]) assert.equal(R.cleanCommentTarget(bad), null, JSON.stringify(bad)?.slice(0, 30));
});

await test('mentions: the @ being typed, who is offered, the text set, the keys sent', () => {
  assert.deepEqual(R.mentionAt('hi @pa', 6), { start: 3, query: 'pa' });
  assert.deepEqual(R.mentionAt('@', 1), { start: 0, query: '' });
  assert.equal(R.mentionAt('mail me@x', 9), null, 'an @ inside a word is not a mention');
  assert.equal(R.mentionAt('hi @pat lee', 11), null, 'a space ends it');
  assert.equal(R.mentionAt('hi @pat', 3), null, 'the caret before the @');
  const people = [{ key: 'a1', name: 'Pat Lee' }, { key: 'b1', name: 'Morgan Ray' }, { key: 'c1', name: 'Lou Field' }, { key: 'me', name: 'Me Myself' }, { key: 'd1', name: 'Repat Ton' }];
  assert.deepEqual(R.mentionOptions(people, 'pa', 'me').map((p) => p.key), ['a1', 'd1'], 'a name or a word of it that starts with it first, then names that hold it');
  assert.deepEqual(R.mentionOptions(people, 'lee', 'me').map((p) => p.key), ['a1'], 'a second word');
  assert.deepEqual(R.mentionOptions(people, '', 'me').length, 4, 'never the person themselves');
  assert.equal(R.mentionOptions(Array.from({ length: 20 }, (_, i) => ({ key: `k${i}`, name: `Pat ${i}` })), 'pat', '').length, 6, 'six at most');
  const r = R.mentionInsert('hi @pa there', { start: 3, query: 'pa' }, 6, 'Pat Lee');
  assert.deepEqual(r, { text: 'hi @Pat Lee  there', caret: 12 });
  assert.deepEqual(R.mentionKeys('hi @Pat Lee, ok', new Map([['a1', 'Pat Lee'], ['b1', 'Morgan Ray']])), ['a1'], 'only a name still in the words');
  assert.deepEqual(R.mentionKeys('hi @Pat Leeson', new Map([['a1', 'Pat Lee']])), [], 'a longer word is not the name');
  assert.deepEqual(R.mentionKeys('', new Map([['a1', 'Pat Lee']])), []);
});

await test('the page: a person\'s words go in by textContent and the one markdown call; the module is sent marks only', () => {
  const col = rd('public/module-comments.js');
  const inner = col.split('\n').filter((l) => /innerHTML|insertAdjacentHTML|outerHTML|document\.write/.test(l) && !/^\s*\/\//.test(l));
  assert.equal(inner.length, 1, `one innerHTML: ${inner.join(' | ')}`);
  assert.match(inner[0], /box\.innerHTML = md\(c\.text\)/, 'hostText.markdown\'s output, into a div of its own');
  assert.match(col, /window\.hostText|win\.hostText/, 'the safe subset Chat uses');
  assert.match(col, /tell\(\{ op: 'threads', object, threads: commentMarks\(list\(\), rights\), current \}\)/, 'the module hears commentMarks, with this person\'s rights, and nothing else');
  assert.match(col, /shell\.offer\(\{ on: allowed \}\);\s*if \(allowed && object && threads\.size\) marks\(\);/, 'the marks are told again when the rights arrive');
  assert.ok(!/tell\(\{[^}]*(text|who|mentions|quote)\b/.test(col), 'no comment word in anything told to the module');
  assert.ok(!/console\.(log|error|warn)/.test(col), 'nothing is logged');
  const bridge = rd('public/module-host.js');
  assert.match(bridge, /module\.comments === true && scope === 'space' && spaceId && !keyed && !guestToken/, 'only a module that says comments, in a space, never keyed or a guest');
  assert.match(bridge, /chrome && chrome\.comments && !destination/, 'only in a frame of its own');
  assert.match(bridge, /if \(type === 'comments'\) \{\s*if \(commentsOut && d && d\.module === module\.id && d\.spaceId === spaceId\) commentsOut\.stream\(d\);\s*return;/, 'the stream event is the column\'s, never passed to the module as it came');
  assert.match(rd('public/module-stream.js'), /STREAM_TYPES = Object\.freeze\(\[[^\]]*'comments'[^\]]*\]\)/, 'the shared stream listens for it');
  for (const f of ['public/canvas.js', 'public/module.js']) assert.match(rd(f), /comments: m(od)?\.comments === true/, `${f} hands the flag over`);
  const css = rd('public/sdk/system.css');
  assert.match(css, /@media print \{ \.mf-comments \{ display: none !important; \} \}/, 'never in Print');
  assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(/i.test(css.slice(css.indexOf('/* ---- 2c. the comments column'), css.indexOf('/* ---- 3. the content ---- */'))), 'the column\'s styles hold no raw colour');
  for (const f of ['public/module-comments.js', 'public/module-frame.js']) assert.ok(!/(fetch\(|XMLHttpRequest)/.test(rd(f)), `${f} asks the server through api() only`);
});

// ---- 2. Chromium: the frame, the bands and the SDK together, on a throwaway server ----
const MODULE_ID = 'cmtfake';
const OBJECT = 'doc:a1';
const PAGE_JS = `(async () => {
  const host = (document.currentScript && document.currentScript.host) || window.host;
  const OBJECT = '${OBJECT}';
  let lines = [{ id: 'l1', text: 'The cat sat on the mat.' }, { id: 'l2', text: 'A dog barked twice.' }, { id: 'l3', text: 'Birds sing at dawn.' }];
  let selected = null; let marks = []; let current = null; let scrolls = 0; let seq = 0;
  const ul = document.getElementById('lines');
  const probe = (key, value) => { try { host.storage.set('probe:' + key, value); } catch (e) { /* a reader may not write */ } };
  function draw() {
    ul.textContent = '';
    for (const l of lines) {
      const li = document.createElement('li');
      li.className = 'line' + (selected === l.id ? ' sel' : '');
      li.dataset.line = l.id;
      li.textContent = l.text;
      for (const t of marks.filter((m) => m.anchor && m.anchor.line === l.id)) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'mk' + (t.resolved ? ' resolved' : '') + (t.id === current ? ' current' : '');
        b.textContent = String(t.count); b.dataset.thread = t.id;
        b.addEventListener('click', (e) => { e.stopPropagation(); cm.open(OBJECT, t.id); });
        li.append(b);
      }
      li.addEventListener('click', () => { selected = l.id; draw(); cm.refresh(); });
      ul.append(li);
    }
  }
  const cm = host.ui.comments({
    anchorAt: () => (selected && lines.some((l) => l.id === selected) ? { line: selected } : null),
    describe: (a) => (lines.find((l) => l.id === a.line) || {}).text || '',
    where: () => 'Session notes',
    isAlive: (a) => lines.some((l) => l.id === a.line),
    mark: (threads, cur) => { marks = threads; current = cur; draw(); probe('marks', { n: ++seq, keys: threads.map((t) => Object.keys(t).sort().join()), threads: threads.map((t) => ({ id: t.id, line: t.anchor && t.anchor.line, resolved: t.resolved, count: t.count, mayMove: t.mayMove, alive: t.alive })), current: cur, canAdd: cm.canAdd() }); },
    clear: () => { marks = []; current = null; draw(); probe('marks', { n: ++seq, keys: [], threads: [], current: null, canAdd: cm.canAdd() }); },
    scrollTo: (a) => { scrolls += 1; probe('scrolled', { line: a.line, n: scrolls }); },
  });
  cm.show(OBJECT); // at once, before the host has read who this is: the host keeps it for when it has
  const ready = await cm.ready;
  host.setTitle(ready ? 'Notes' : 'Notes (no comments)');
  if (ready) {
    const items = () => [{ id: 'comments', icon: 'comment', title: 'Comments', on: cm.isOpen() }];
    host.header.set(items());
    cm.onToggle(() => host.header.set(items()));
    host.on('header', (e) => { if (e.id === 'comments') cm.toggle(OBJECT); });
  }
  host.on('change', (e) => {
    if (e.key === 'ctl:remove' && e.value) { lines = lines.filter((l) => l.id !== e.value.line); selected = selected === e.value.line ? null : selected; draw(); cm.refresh(); }
    if (e.key === 'ctl:back' && e.value) { lines = [{ id: 'l1', text: 'The cat sat on the mat.' }, { id: 'l2', text: 'A dog barked twice.' }, { id: 'l3', text: 'Birds sing at dawn.' }]; draw(); cm.refresh(); }
  });
  draw();
})();`;
const PAGE_CSS = 'body{margin:0;font:14px system-ui,sans-serif}#lines{margin:0;padding:0;list-style:none}.line{position:relative;height:40px;line-height:40px;padding:0 12px;border-bottom:1px solid #8884;cursor:pointer}.line.sel{background:#8882}.mk{position:absolute;left:230px;top:8px;min-width:24px;height:24px}.mk.resolved{opacity:.5}.mk.current{outline:2px solid currentColor}';

function moduleZip(dir) {
  const { buildModule } = require('../server/module-build.js');
  const src = path.join(dir, MODULE_ID);
  fs.mkdirSync(path.join(src, 'src'), { recursive: true });
  const manifest = JSON.parse(rd('modules/documents/module.json'));
  Object.assign(manifest, { id: MODULE_ID, name: 'Comment notes', version: '1.0.0', tags: false, comments: true, content: 'padded' });
  delete manifest.starter;
  // The check uses only the routes: what Documents' own manifest carries for the server's modules alone (its actions name its own id, and
  // handedOver and openWhile are for a module that ships with the server) is left out, so this one installs as an uploaded module.
  delete manifest.actions;
  for (const kind of manifest.refs?.produces || []) { delete kind.handedOver; delete kind.openWhile; }
  fs.writeFileSync(path.join(src, 'module.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(src, 'src', `${MODULE_ID}.html`), `<!doctype html><html><head><meta charset="utf-8"><title>Notes</title><style>/*__CSS__*/</style></head><body><ul id="lines"></ul><script>/*__JS__*/</script></body></html>`);
  fs.writeFileSync(path.join(src, 'src', `${MODULE_ID}.css`), PAGE_CSS);
  fs.writeFileSync(path.join(src, 'src', `${MODULE_ID}.js`), PAGE_JS);
  return buildModule(src).zip;
}

const bin = findBrowser();
let note = '';
if (!bin) note = ' (browser part SKIPPED: no Chromium found; set CHROME_PATH. This is not a pass)';
else {
  const base = tempBase('check-comments-sdk');
  let server = null;
  let chrome = null;
  try {
    server = await startServer(base, 'srv', {});
    const call = (method, p, o = {}) => send(server, method, p, o);
    const login = async (who, password) => { const r = await call('POST', '/api/login', { body: { login: who, password } }); assert.equal(r.status, 200, `${who} signs in: ${r.text}`); return r.json.token; };
    const admin = await login('admin', 'testpass1234');
    const people = {};
    for (const [who, role, name] of [['ann', 'member', 'Ann Lee'], ['bob', 'member', 'Bob Ray'], ['mod', 'member', 'Mia Mod']]) {
      const r = await call('POST', '/api/users', { cookie: admin, body: { login: who, displayName: name, role, password: 'memberpass1234' } });
      assert.equal(r.status, 201, r.text);
      people[who] = { key: r.json.user.key, token: await login(who, 'memberpass1234') };
    }
    const zip = moduleZip(base);
    const up = await new Promise((resolve) => {
      import('node:http').then(({ default: http }) => {
        const req = http.request({ host: '127.0.0.1', port: server.port, method: 'POST', path: '/api/modules', headers: { 'content-type': 'application/zip', 'content-length': zip.length, cookie: `app_session=${admin}` } }, (res) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(c).toString() })); });
        req.end(zip);
      });
    });
    assert.equal(up.status, 201, `the module installs: ${up.text}`);
    assert.equal((await call('PATCH', `/api/modules/${MODULE_ID}`, { cookie: admin, body: { enabled: true } })).status, 200);
    const mkSpace = async (name) => {
      const sp = (await call('POST', '/api/spaces', { cookie: admin, body: { name, members: [people.ann.key, people.bob.key, people.mod.key], allowGuests: true } })).json.space;
      await call('PATCH', `/api/spaces/${sp.id}`, { cookie: admin, body: { allowGuests: true } });
      await call('PATCH', `/api/users/${people.mod.key}/spaces/${sp.id}`, { cookie: admin, body: { permissions: { moderator: true } } });
      const put = await call('PUT', `/api/modules/${MODULE_ID}/data/${encodeURIComponent(OBJECT)}?scope=space&space=${sp.id}`, { cookie: people.ann.token, body: { value: { title: 'Session notes' } } });
      assert.equal(put.status, 200, put.text);
      const guest = (await call('POST', `/api/spaces/${sp.id}/guest-link`, { cookie: admin, body: {} })).json.space.guestToken;
      return { id: sp.id, guest };
    };
    const comments = (sp, cookie, method, tail, body) => call(method, `/api/spaces/${sp.id}/comments${tail}`, { cookie, body });
    const threadsOf = async (sp) => (await comments(sp, people.ann.token, 'GET', `?module=${MODULE_ID}&object=${encodeURIComponent(OBJECT)}`)).json.threads;
    const probeOf = async (sp, key) => { const r = await call('GET', `/api/modules/${MODULE_ID}/data/${encodeURIComponent(`probe:${key}`)}?scope=space&space=${sp.id}`, { cookie: admin }); return r.status === 200 && r.json && r.json.item ? r.json.item.value : null; };
    const control = (sp, key, value) => call('PUT', `/api/modules/${MODULE_ID}/data/${encodeURIComponent(key)}?scope=space&space=${sp.id}`, { cookie: people.ann.token, body: { value } });

    chrome = await launch(bin);
    const { cdp } = chrome;
    const openTab = async (width, mode, token, url, { guest = false } = {}) => {
      const tab = new Tab(cdp, {});
      await tab.open(width, mode);
      if (token) await cdp.send('Network.setCookie', { name: 'app_session', value: token, url: `http://127.0.0.1:${server.port}`, httpOnly: true }, tab.sid);
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${server.port}${url}` }, tab.sid);
      await waitForPage(tab, `!!document.querySelector('.mf')`, { what: 'the module frame', timeoutMs: 40000 });
      await tab.forceMode();
      return tab;
    };
    const until = (tab, expr, what, ms = 15000) => waitForPage(tab, expr, { what, timeoutMs: ms });
    const frameBox = (tab) => tab.eval(`(() => { const f = document.querySelector('.mf-content iframe, .mf-content > iframe'); if (!f) return null; const r = f.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
    const clickLine = async (tab, n) => { const b = await frameBox(tab); await tab.mouse('mouseMoved', b.x + 40, b.y + 20 + 40 * n, { button: 'none', clickCount: 0 }); await tab.mouse('mousePressed', b.x + 40, b.y + 20 + 40 * n); await tab.mouse('mouseReleased', b.x + 40, b.y + 20 + 40 * n); };
    const col = (tab) => tab.eval(`(() => {
      const c = document.querySelector('.mf-comments');
      const shown = (e) => Boolean(e && e.getClientRects().length);
      const r = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, h: b.height }; };
      if (!c || c.hidden) return { open: false, wide: document.documentElement.scrollWidth - window.innerWidth };
      const frame = document.querySelector('.mf').getBoundingClientRect();
      const ctl = [...c.querySelectorAll('button, textarea, [role=option]')].filter(shown);
      const cb = c.getBoundingClientRect();
      const a = document.activeElement;
      return {
        open: true, title: c.querySelector('.mf-comments-title').textContent, sub: c.querySelector('.mf-comments-sub').textContent,
        threads: [...c.querySelectorAll('.cm-thread[data-thread]')].map((t) => ({ id: t.dataset.thread, quote: (t.querySelector('.cm-quote-text') || {}).textContent, current: t.classList.contains('is-current'), resolved: t.classList.contains('is-resolved'), detached: t.classList.contains('is-detached'), gone: Boolean(t.querySelector('.cm-gone')),
          comments: [...t.querySelectorAll('.cm-comment')].map((x) => ({ id: x.dataset.comment, who: x.querySelector('.cm-who').textContent, text: (x.querySelector('.cm-text') || {}).textContent || '', deleted: Boolean(x.querySelector('.cm-deleted')), edited: Boolean(x.querySelector('.cm-edited')), chips: [...x.querySelectorAll('.cm-mention')].map((m) => m.textContent), more: Boolean(x.querySelector('.cm-more')) })),
          resolveText: (t.querySelector('.cm-resolve') || {}).textContent || '', reply: Boolean(t.querySelector('.cm-input')), threadMenu: Boolean(t.querySelector('.cm-top .cm-more')) })),
        composer: Boolean(c.querySelector('.cm-new')), composerQuote: (c.querySelector('.cm-new .cm-quote-static') || {}).textContent || '',
        addOff: Boolean(c.querySelector('.cm-add') && c.querySelector('.cm-add').disabled), addShown: Boolean(c.querySelector('.cm-add')),
        errors: [...c.querySelectorAll('.cm-error')].map((e) => e.textContent), empty: (c.querySelector('.cm-empty') || {}).textContent || '',
        folds: [...c.querySelectorAll('.cm-fold')].map((f) => ({ text: f.textContent.trim(), open: f.getAttribute('aria-expanded') })),
        pick: [...c.querySelectorAll('.cm-pick:not([hidden]) .cm-pick-name')].map((e) => e.textContent),
        focus: a ? (a.dataset.key || a.getAttribute('aria-label') || a.className || a.tagName) : '',
        wide: document.documentElement.scrollWidth - window.innerWidth, bodyWide: c.querySelector('.mf-comments-body').scrollWidth - c.querySelector('.mf-comments-body').clientWidth,
        past: ctl.filter((e) => { const b = r(e); return b.r > cb.right + 0.5 || b.l < cb.left - 0.5; }).length,
        small: ctl.filter((e) => e.tagName === 'BUTTON').map(r).filter((b) => b.h < 43.5 || b.w < 43.5).length,
        box: r(c), frame: { l: frame.left, r: frame.right, t: frame.top, b: frame.bottom }, contentBox: r(document.querySelector('.mf-content')),
        sheet: getComputedStyle(c).position === 'absolute', phone: document.documentElement.hasAttribute('data-phone'),
        surface: getComputedStyle(c).backgroundColor, text: getComputedStyle(c.querySelector('.mf-comments-title')).color,
      };
    })()`);
    const colUntil = (tab, fn, what) => waitForPage(tab, () => col(tab), { what, test: fn, timeoutMs: 15000, onTimeout: async (err, last) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'comments-sdk-failed.png'), await tab.shoot(false).catch(() => Buffer.alloc(0))); } err.message += `\n  the column: ${JSON.stringify(last && { ...last, box: undefined, frame: undefined, contentBox: undefined }).slice(0, 1800)}`; throw err; } });
    const type = (tab, t) => cdp.send('Input.insertText', { text: t }, tab.sid);
    const keyPress = async (tab, key, code, vk, modifiers = 0) => { await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, modifiers }, tab.sid); await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, modifiers }, tab.sid); };
    // The confirm's action, pressed from the page once its dialog is up (a press by position can land while it is still settling).
    const confirmDelete = async (tab) => { await until(tab, `!!document.querySelector('dialog[open]')`, 'the confirm'); await tab.eval(`[...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent.trim() === 'Delete').click()`); };
    // A press on a box, until the keyboard is in it (the module's frame may still be settling and take the keyboard once more).
    const focusBox = async (tab, sel) => {
      for (let i = 0; i < 4; i += 1) {
        await tab.click(sel);
        const got = await waitForPage(tab, `document.activeElement && document.activeElement.matches(${JSON.stringify(sel)})`, { what: `the keyboard in ${sel}`, timeoutMs: 1500, soft: true });
        if (got) return;
      }
      throw new Error(`the keyboard did not go to ${sel}`);
    };
    const headerButton = (tab) => tab.click('[data-key="action:comments"]');
    const shot = async (tab, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `comments-sdk-${name}.png`), await tab.shoot(false)); };

    // ---- the person flows, at 1280 light ----
    {
      const sp = await mkSpace('Flows');
      const url = `/modules/${MODULE_ID}?space=${sp.id}`;
      const L = '1280 light';
      const ann = await openTab(1280, 'light', people.ann.token, url);
      await until(ann, `!!document.querySelector('[data-key="action:comments"]')`, `${L}: the comments icon in the title bar`);
      ok(!(await col(ann)).open, `${L}: the column is closed to start with`);
      ok(await ann.eval(`document.querySelector('.mf-titlebar-title').textContent === 'Notes'`), `${L}: ready() resolved true for a member`);
      ok(await ann.eval(`document.querySelector('.mf-main').style.display === '' && getComputedStyle(document.querySelector('.mf-main')).display === 'contents'`), `${L}: closed, the frame has the rows it always had (the box is display: contents)`);

      // open it on a space with no threads: the module is cleared and told it can't add yet
      await headerButton(ann);
      let c = await colUntil(ann, (x) => x.open, `${L}: the column to open`);
      ok(c.title === 'Comments' && c.sub === 'No comments' && /No comments yet\./.test(c.empty), `${L}: an empty column says so (${c.sub}, ${c.empty})`);
      ok(c.addShown && c.addOff, `${L}: Add comment is off with nothing selected`);
      await until(ann, `document.querySelector('[data-key="action:comments"]').getAttribute('aria-pressed') === 'true'`, `${L}: the title bar icon to show the column is open (onToggle)`);
      ok(c.box.r <= c.frame.r + 1 && c.contentBox.r <= c.box.l + 1, `${L}: a column beside the content at its right edge (column ${Math.round(c.box.l)}-${Math.round(c.box.r)}, content ends ${Math.round(c.contentBox.r)})`);
      ok(!c.sheet && c.wide <= 0 && c.bodyWide <= 0 && c.past === 0, `${L}: not a sheet at 1280, no sideways scroll (${c.wide}, ${c.bodyWide}, past ${c.past})`);

      // select a line, Add comment, write, send
      await clickLine(ann, 0);
      c = await colUntil(ann, (x) => x.open && !x.addOff, `${L}: Add comment to turn on once a line is selected`);
      await ann.click('.cm-add');
      c = await colUntil(ann, (x) => x.composer, `${L}: the new comment's box`);
      ok(/The cat sat on the mat\./.test(c.composerQuote), `${L}: the box shows what it is about (${c.composerQuote})`);
      ok(c.focus === 'new', `${L}: the keyboard is in the box (${c.focus})`);
      await type(ann, 'First thought');
      await keyPress(ann, 'Enter', 'Enter', 13);
      c = await colUntil(ann, (x) => x.threads.length === 1, `${L}: the thread to appear`);
      let t = c.threads[0];
      ok(t.quote === 'The cat sat on the mat.' && t.comments.length === 1 && t.comments[0].text === 'First thought' && t.comments[0].who === 'Ann Lee', `${L}: a thread with its quote, its first comment and who (${JSON.stringify(t)})`);
      ok(t.current && c.sub === '1 open', `${L}: it is the open one, and the summary says 1 open (${c.sub})`);
      const server1 = await threadsOf(sp);
      ok(server1.length === 1 && server1[0].anchor.line === 'l1' && server1[0].where === 'Session notes' && server1[0].quote === 'The cat sat on the mat.', `${L}: the server holds the anchor, the quote and where the module gave`);
      const pr = await waitForPage(ann, async () => probeOf(sp, 'marks'), { what: `${L}: the module's marks`, test: (p) => p && p.threads.some((x) => x.id === server1[0].id && x.count === 1), timeoutMs: 15000 });
      ok(pr.keys.every((k) => k === 'alive,anchor,count,id,mayMove,resolved'), `${L}: the module was given only { id, anchor, resolved, count, mayMove, alive } (${pr.keys})`);
      ok(pr.threads.find((x) => x.id === server1[0].id).mayMove === true, `${L}: the starter's own page is told she may move her pin`);
      ok(!JSON.stringify(pr).includes('First thought') && !JSON.stringify(pr).includes('Ann Lee'), `${L}: the module was told no word of the comment`);
      const sc = await waitForPage(ann, async () => probeOf(sp, 'scrolled'), { what: `${L}: scrollTo`, test: (p) => p && p.line === 'l1', timeoutMs: 15000 });
      ok(Boolean(sc), `${L}: scrollTo(anchor) ran for the new thread`);

      // a second page, another person: live
      const bob = await openTab(1280, 'light', people.bob.token, url);
      await until(bob, `!!document.querySelector('[data-key="action:comments"]')`, `${L}: bob's page`);
      await headerButton(bob);
      c = await colUntil(bob, (x) => x.open && x.threads.length === 1, `${L}: bob sees Ann's thread`);
      ok(c.threads[0].comments[0].text === 'First thought', `${L}: bob reads it`);
      // bob replies with a mention of ann
      await focusBox(bob, '.cm-thread .cm-input');
      await type(bob, 'Agreed @An');
      c = await colUntil(bob, (x) => x.pick.length > 0, `${L}: the @ list`);
      ok(c.pick.includes('Ann Lee') && !c.pick.includes('Bob Ray'), `${L}: @ offers the space's people, never oneself (${c.pick})`);
      await keyPress(bob, 'Enter', 'Enter', 13);
      const box = await bob.eval(`document.querySelector('.cm-thread .cm-input').value`);
      ok(/Agreed @Ann Lee $/.test(box), `${L}: choosing a name sets "@Ann Lee " in the words (${JSON.stringify(box)})`);
      await type(bob, 'see this');
      await keyPress(bob, 'Enter', 'Enter', 13);
      c = await colUntil(bob, (x) => x.threads[0] && x.threads[0].comments.length === 2, `${L}: the reply on bob's page`);
      ok(c.threads[0].comments[1].chips.includes('@Ann Lee'), `${L}: the mention is drawn as a chip (${JSON.stringify(c.threads[0].comments[1].chips)})`);
      const mention = (await threadsOf(sp))[0].comments[1];
      ok(JSON.stringify(mention.mentions) === JSON.stringify([people.ann.key]), `${L}: the mention is kept as Ann's key (${JSON.stringify(mention.mentions)})`);
      const notes = (await call('GET', '/api/notifications', { cookie: people.ann.token })).json.notifications.filter((n) => n.about && n.about.kind === 'comment');
      ok(notes.some((n) => /mentioned you/.test(n.title)), `${L}: Ann has a notice that she was mentioned`);
      // ann's page got it live
      c = await colUntil(ann, (x) => x.threads[0] && x.threads[0].comments.length === 2, `${L}: the reply on Ann's page, live`);
      ok(c.threads[0].comments[1].who === 'Bob Ray' && c.sub === '1 open', `${L}: Ann's column shows Bob's reply at once`);
      const pr2 = await waitForPage(ann, async () => probeOf(sp, 'marks'), { what: `${L}: the module's count`, test: (p) => p && p.threads.some((x) => x.count === 2), timeoutMs: 15000 });
      ok(Boolean(pr2), `${L}: the module's mark count followed (2)`);

      // resolve and reopen
      await ann.click('.cm-resolve');
      c = await colUntil(ann, (x) => x.sub === '1 resolved', `${L}: Resolve`);
      ok(c.folds.length === 1 && /^Resolved \(1\)$/.test(c.folds[0].text) && c.folds[0].open === 'false', `${L}: a resolved thread is collapsed under a count (${JSON.stringify(c.folds)})`);
      c = await colUntil(bob, (x) => x.sub === '1 resolved', `${L}: bob sees it resolved`);
      await ann.click('.cm-fold');
      c = await colUntil(ann, (x) => x.threads.length === 1 && x.threads[0].resolved, `${L}: the resolved thread opened`);
      ok(c.threads[0].resolveText.trim() === 'Reopen' && !c.threads[0].reply, `${L}: a resolved thread offers Reopen and no reply box (${c.threads[0].resolveText})`);
      await ann.click('.cm-resolve');
      c = await colUntil(ann, (x) => x.sub === '1 open', `${L}: Reopen`);
      ok(c.threads[0].resolveText.trim() === 'Resolve' && c.threads[0].reply, `${L}: reopened, with its reply box`);

      // edit own: ann edits her first comment; bob edits ann's? (he has no Edit)
      c = await col(bob);
      ok(!c.threads[0].comments[0].more, `${L}: bob has no actions on Ann's comment`);
      await ann.click('.cm-comment .cm-more');
      await ann.click('.host-menu [role="menuitem"], .sdk-menu [role="menuitem"], [role="menu"] [role="menuitem"]', 'Edit');
      c = await colUntil(ann, (x) => x.focus === `edit:${x.threads[0].comments[0].id}`, `${L}: the edit box`);
      await ann.eval(`(() => { const a = document.querySelector('.cm-input[data-key^="edit:"]'); a.select(); })()`);
      await type(ann, 'First thought, better');
      await keyPress(ann, 'Enter', 'Enter', 13);
      c = await colUntil(ann, (x) => x.threads[0].comments[0].edited && /better/.test(x.threads[0].comments[0].text), `${L}: the edit is saved and shows "edited"`);
      c = await colUntil(bob, (x) => x.threads[0].comments[0].edited && /better/.test(x.threads[0].comments[0].text), `${L}: bob sees the edit live`);

      // a 409: bob has the old text of a comment open in an edit box while it is changed under him? Bob edits his own reply; ann can't, so change it by the API.
      const myReply = (await threadsOf(sp))[0].comments[1];
      await bob.click('.cm-comment:nth-child(2) .cm-more');
      await bob.click('[role="menu"] [role="menuitem"]', 'Edit');
      await colUntil(bob, (x) => x.focus.startsWith('edit:'), `${L}: bob's edit box`);
      const chg = await comments(sp, people.bob.token, 'PATCH', `/${(await threadsOf(sp))[0].id}/${myReply.id}?module=${MODULE_ID}`, { text: 'changed elsewhere', mentions: [], rev: myReply.rev });
      ok(chg.status === 200, `${L}: the comment was changed from another place (${chg.status})`);
      await bob.eval(`document.querySelector('.cm-input[data-key^="edit:"]').value = ''`);
      await type(bob, 'my late edit');
      await keyPress(bob, 'Enter', 'Enter', 13);
      c = await colUntil(bob, (x) => x.errors.some((e) => /Someone changed this comment\. Here is the newer text\./.test(e)), `${L}: the 409 sentence`);
      const newer = await bob.eval(`document.querySelector('.cm-input[data-key^="edit:"]') ? document.querySelector('.cm-input[data-key^="edit:"]').value : null`);
      ok(newer === 'changed elsewhere', `${L}: a 409 shows the newer text in the box (${JSON.stringify(newer)})`);
      await bob.click('.cm-cancel');

      // delete own (bob's reply), and a moderator deleting another's
      c = await colUntil(bob, (x) => x.open && x.threads[0].comments.length === 2, `${L}: bob's column redrawn`);
      await bob.click('.cm-comment:nth-child(2) .cm-more');
      await bob.click('[role="menu"] [role="menuitem"]', 'Delete');
      await confirmDelete(bob);
      c = await colUntil(bob, (x) => x.threads[0].comments.length === 1, `${L}: bob's own reply deleted`);
      c = await colUntil(ann, (x) => x.threads[0].comments.length === 1, `${L}: and gone on Ann's page`);
      // bob replies again; ann cannot delete it, the moderator can
      await focusBox(bob, '.cm-thread .cm-input');
      await type(bob, 'one more');
      await keyPress(bob, 'Enter', 'Enter', 13);
      await colUntil(ann, (x) => x.threads[0].comments.length === 2, `${L}: bob's second reply`);
      ok(!(await col(ann)).threads[0].comments[1].more, `${L}: a member has no Delete on another's comment`);
      const mod = await openTab(1280, 'light', people.mod.token, url);
      await until(mod, `!!document.querySelector('[data-key="action:comments"]')`, `${L}: the moderator's page`);
      await headerButton(mod);
      c = await colUntil(mod, (x) => x.open && x.threads.length === 1 && x.threads[0].comments.length === 2, `${L}: the moderator's column`);
      ok(c.threads[0].comments[1].more && c.threads[0].threadMenu, `${L}: a moderator may delete another's comment, and the thread`);
      await mod.click('.cm-comment:nth-child(2) .cm-more');
      await mod.click('[role="menu"] [role="menuitem"]', 'Delete');
      await confirmDelete(mod);
      await colUntil(mod, (x) => x.threads[0].comments.length === 1, `${L}: the moderator deleted bob's comment`);
      c = await colUntil(bob, (x) => x.threads[0].comments.length === 1, `${L}: gone on bob's page`);

      // deleting the first comment of a thread with replies leaves "Comment deleted."
      await focusBox(bob, '.cm-thread .cm-input');
      await type(bob, 'a reply to stay');
      await keyPress(bob, 'Enter', 'Enter', 13);
      await colUntil(ann, (x) => x.threads[0].comments.length === 2, `${L}: a reply to stay`);
      await ann.click('.cm-comment:nth-child(1) .cm-more');
      await ann.click('[role="menu"] [role="menuitem"]', 'Delete');
      await confirmDelete(ann);
      c = await colUntil(ann, (x) => x.threads[0].comments[0].deleted, `${L}: "Comment deleted." in its place`);
      ok(c.threads[0].comments.length === 2 && c.threads[0].comments[1].text === 'a reply to stay', `${L}: the reply stays`);
      const pr3 = await waitForPage(ann, async () => probeOf(sp, 'marks'), { what: `${L}: the module's count`, test: (p) => p && p.threads.some((x) => x.count === 1), timeoutMs: 15000 });
      ok(Boolean(pr3), `${L}: a deleted comment is not counted in what the module is told`);

      // a line that goes: detached
      await control(sp, 'ctl:remove', { line: 'l1' });
      c = await colUntil(ann, (x) => x.threads.length === 1 && x.threads[0].detached && x.threads[0].gone, `${L}: the thread shows as detached`);
      ok(c.sub === '1 detached' && /^Detached \(1\)$/.test(c.folds.find((f) => /Detached/.test(f.text)).text), `${L}: detached threads sit under their own count (${c.sub})`);
      await control(sp, 'ctl:back', { n: 1 });
      c = await colUntil(ann, (x) => x.threads.length === 1 && !x.threads[0].detached, `${L}: the line is back, the thread is live again`);

      // opening from a mark in the module: a click on the badge opens the column at that thread
      await ann.eval(`document.querySelector('.cm-quote').focus()`);
      await ann.key('Escape');
      c = await colUntil(ann, (x) => !x.open, `${L}: Escape closes the column`);
      await until(ann, `document.querySelector('[data-key="action:comments"]').getAttribute('aria-pressed') !== 'true'`, `${L}: the icon to follow the close (onToggle)`);
      ok(await ann.eval(`document.activeElement && document.activeElement.closest && Boolean(document.activeElement.closest('.mf'))`), `${L}: the keyboard is back in the frame`);
      const b = await frameBox(ann);
      await ann.mouse('mouseMoved', b.x + 242, b.y + 20, { button: 'none', clickCount: 0 }); // the module's mark, in the first line
      await ann.mouse('mousePressed', b.x + 242, b.y + 20);
      await ann.mouse('mouseReleased', b.x + 242, b.y + 20);
      c = await colUntil(ann, (x) => x.open && x.threads.some((y) => y.current), `${L}: a press on the module's own mark opens the column at that thread`);
      await shot(ann, '1280-light');

      // a refusal's sentence shown as sent: a reader (no comment right) sees no writing; the rate limit says wait
      await call('PATCH', `/api/users/${people.bob.key}/spaces/${sp.id}`, { cookie: admin, body: { permissions: {} } });
      for (const t2 of [ann, bob, mod]) await t2.close();
    }

    // ---- no comment right: read only ----
    {
      const sp = await mkSpace('Readers');
      const made = await comments(sp, people.ann.token, 'POST', '', { module: MODULE_ID, object: OBJECT, anchor: { line: 'l2' }, quote: 'A dog barked twice.', where: 'Session notes', text: 'Seen' });
      assert.equal(made.status, 201, made.text);
      assert.equal((await call('PATCH', '/api/roles/member', { cookie: admin, body: { comment: false } })).status, 200);
      const bob = await openTab(1280, 'light', people.bob.token, `/modules/${MODULE_ID}?space=${sp.id}`);
      await until(bob, `!!document.querySelector('[data-key="action:comments"]')`, 'a reader\'s page');
      await headerButton(bob);
      const c = await colUntil(bob, (x) => x.open && x.threads.length === 1, 'a reader sees the thread');
      ok(!c.addShown && !c.threads[0].reply && c.threads[0].resolveText === '', `a person without the comment right reads and cannot write: no Add comment, no reply box, no Resolve (${c.addShown}, ${c.threads[0].reply}, ${c.threads[0].resolveText})`);
      await bob.close();
      await call('PATCH', '/api/roles/member', { cookie: admin, body: { comment: true } });
    }

    // ---- a guest sees nothing ----
    {
      const sp = await mkSpace('Guests');
      await comments(sp, people.ann.token, 'POST', '', { module: MODULE_ID, object: OBJECT, anchor: { line: 'l2' }, quote: 'x', text: 'Not for guests' });
      const tab = await openTab(1280, 'light', null, `/modules/${MODULE_ID}?space=${sp.id}&guest=${encodeURIComponent(sp.guest)}`);
      await until(tab, `document.querySelector('.mf-titlebar-title') && /^Notes/.test(document.querySelector('.mf-titlebar-title').textContent)`, 'the guest\'s page');
      await sleep(600); // proving nothing is drawn: a fixed short wait
      ok(await tab.eval(`document.querySelector('.mf-titlebar-title').textContent === 'Notes (no comments)'`), 'a guest: ready() is false');
      ok(await tab.eval(`!document.querySelector('[data-key="action:comments"]') && !document.querySelector('.mf-comments:not([hidden])')`), 'a guest: no icon and no column');
      ok(!(await tab.eval(`document.body.innerHTML.includes('Not for guests')`)), 'a guest: no comment word anywhere on the page');
      await tab.close();
    }

    // ---- the widths and modes: seeded threads, the column or the sheet ----
    for (const [width, mode] of [[1280, 'dark'], [390, 'light'], [390, 'dark']]) {
      const L = `${width} ${mode}`;
      const phone = width <= 640;
      const sp = await mkSpace(`Look ${width} ${mode}`);
      const one = await comments(sp, people.ann.token, 'POST', '', { module: MODULE_ID, object: OBJECT, anchor: { line: 'l1' }, quote: 'The cat sat on the mat.', where: 'Session notes', text: 'A long first comment with **bold**, a [link](https://example.com/) and some more words so that the line has to wrap inside the column at every width.' });
      await comments(sp, people.bob.token, 'POST', `/${one.json.thread.id}?module=${MODULE_ID}`, { text: 'A reply for @Ann Lee', mentions: [people.ann.key] });
      const two = await comments(sp, people.bob.token, 'POST', '', { module: MODULE_ID, object: OBJECT, anchor: { line: 'l3' }, quote: 'Birds sing at dawn.', where: 'Session notes', text: 'Another thread' });
      await comments(sp, people.ann.token, 'PATCH', `/${two.json.thread.id}?module=${MODULE_ID}`, { resolved: true });
      const tab = await openTab(width, mode, people.ann.token, `/modules/${MODULE_ID}?space=${sp.id}`);
      await until(tab, `!!document.querySelector('[data-key="action:comments"]')`, `${L}: the icon`);
      await headerButton(tab);
      let c = await colUntil(tab, (x) => x.open && x.threads.length === 2, `${L}: the column`);
      ok(c.phone === phone, `${L}: the page ${phone ? 'is' : 'is not'} marked as a phone`);
      ok(c.sheet === phone, `${L}: ${phone ? 'a sheet over the content' : 'a column beside the content'} (position ${c.sheet ? 'absolute' : 'static'})`);
      if (phone) ok(c.box.b >= c.frame.b - 40 && c.box.l <= c.frame.l + 1 && c.box.r >= c.frame.r - 1 && c.box.h >= 150, `${L}: the sheet sits at the bottom of the frame across its width (${JSON.stringify(c.box)})`);
      ok(c.wide <= 0 && c.bodyWide <= 0 && c.past === 0, `${L}: nothing scrolls sideways or reaches past the column (page ${c.wide}, column ${c.bodyWide}, past ${c.past})`);
      if (phone) ok(c.small === 0, `${L}: every button is at least 44 px (${c.small} smaller)`);
      ok(c.threads[0].comments.length === 2 && c.threads[0].comments[1].chips.length === 1, `${L}: the thread with its reply and a mention chip`);
      ok(c.folds.length === 1 && /Resolved \(1\)/.test(c.folds[0].text), `${L}: the resolved thread is under a count`);
      ok(c.sub === '1 open, 1 resolved', `${L}: the summary (${c.sub})`);
      ok(c.surface !== c.text, `${L}: the column's surface and its words are different colours`);
      await shot(tab, `${width}-${mode}`);
      if (phone) { // the phone's new comment box fits the sheet, its buttons 44 px
        await clickLine(tab, 1);
        await colUntil(tab, (x) => x.open && !x.addOff, `${L}: Add comment on once a line is selected`);
        await tab.click('.cm-add');
        c = await colUntil(tab, (x) => x.composer && x.focus === 'new', `${L}: the new comment's box`);
        ok(c.wide <= 0 && c.bodyWide <= 0 && c.past === 0 && c.small === 0, `${L}: the box fits the sheet and every button is 44 px (page ${c.wide}, sheet ${c.bodyWide}, past ${c.past}, small ${c.small})`);
        await type(tab, 'A comment typed on a phone');
        await shot(tab, `${width}-${mode}-box`);
      }
      await tab.eval(`document.querySelector('.mf-comments-body').focus()`);
      await tab.key('Escape');
      c = await colUntil(tab, (x) => !x.open, `${L}: Escape closes it`);
      ok(c.wide <= 0, `${L}: closed, no sideways scroll`);
      await tab.close();
    }

    // ---- a 429: the sentence as the server sent it ----
    {
      const sp = await mkSpace('Fast');
      const fast = await openTab(1280, 'light', people.bob.token, `/modules/${MODULE_ID}?space=${sp.id}`);
      await until(fast, `!!document.querySelector('[data-key="action:comments"]')`, 'the page');
      for (let i = 0; i < 30; i += 1) await comments(sp, people.bob.token, 'POST', '', { module: MODULE_ID, object: OBJECT, anchor: { line: 'l2' }, quote: 'x', text: `n${i}` });
      await headerButton(fast);
      await colUntil(fast, (x) => x.open, 'the column');
      await clickLine(fast, 1);
      await colUntil(fast, (x) => x.open && !x.addOff, 'Add comment on');
      await fast.click('.cm-add');
      await colUntil(fast, (x) => x.composer, 'the box');
      await type(fast, 'too fast');
      await keyPress(fast, 'Enter', 'Enter', 13);
      const c = await colUntil(fast, (x) => x.errors.length > 0, 'the refusal');
      ok(/^You are commenting too fast\. Wait \d+ seconds?\.$/.test(c.errors[0]), `a 429 shows the server's sentence as sent (${c.errors[0]})`);
      await fast.close();
    }
  } catch (err) {
    failures.push(`the browser part: ${err.stack || err.message}`);
  } finally {
    if (chrome) await stopBrowser(chrome.child, chrome.dir);
    if (server) await server.stop();
    fs.rmSync(base, { recursive: true, force: true });
  }
}

if (failures.length) {
  for (const f of failures) console.error(`check-comments-sdk: ${f}`);
  console.error(`check-comments-sdk: ${failures.length} failed, ${passed} passed${note}`);
  process.exit(1);
}
console.log(`check-comments-sdk: OK (${passed} checks)${note}`);
