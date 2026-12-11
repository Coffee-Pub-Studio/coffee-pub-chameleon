#!/usr/bin/env node
/*
 * check-comments.mjs -- comments on a module's content (documentation/plans/plan-comments.md, steps 1 and 2a; server/comments.js,
 * its routes in server/index.js, the grouped notices in server/module-hooks.js).
 * Part 1, the pieces on their own: the text, anchor, mention and manifest rules; when an object is alive (its key, or a part
 * under it: a Whiteboard space with blocks and no board record); the store (start, reply, resolve, re-anchor, edit with rev,
 * delete, the per-thread, per-object and per-minute limits, a hostile file); the daily sweep on a moved clock (marked when the
 * object goes, kept at 6 days, removed at 7, unmarked when it comes back); grouped notices; the Roles entries; the export rule;
 * and that no public route (a shared page, a booking page, the embed, the shared door) reads the store.
 * Part 2, a throwaway server: the permission matrix (admin, owner, moderator, member, a member without `comment`, a member
 * without the module's read, a guest, the access key, an agent's token, someone outside the space, nobody); start, reply,
 * resolve, reopen, re-anchor, edit and delete rules; lengths, body size and the rate limit; mentions filtered to readers and
 * the notices (mention, reply grouped while unread, resolve; never the writer, a guest or an agent); the stream event; the space
 * erased; no comment text in the server's output; then the sweep across restarts with the clock moved (tools/fixtures/clock-shift.cjs)
 * and the module uninstalled without its data.
 * Part 3, a hosted server (BASE_DOMAIN): one environment's threads are not found from another.
 * No network beyond localhost, no LiveKit.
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
const C = require('../server/comments.js');
const { ModuleHooks } = require('../server/module-hooks.js');
const { buildModule } = require('../server/module-build.js');
const { cleanManifest } = require('../server/modules.js');
const { plain } = require('../server/object-format.js');
const { cleanDocument } = require('../server/page-share.js');
const { fileAllowed, fileLeftOut } = require('../server/environment-export.js');

let n = 0;
let failed = 0;
const tmp = (label) => fs.mkdtempSync(path.join(os.tmpdir(), `check-comments-${label}-`));
const test = async (name, fn) => {
  try {
    await fn();
    n += 1;
  } catch (err) {
    failed += 1;
    console.error(`check-comments: ${name}: ${err.stack || err.message}`);
  }
};
const DAY = 24 * 60 * 60 * 1000;
const S1 = 'abcd1234';
const S2 = 'efgh5678';

// --- Part 1: the pieces ---------------------------------------------------------------------------------------------

await test('the text: plain, no HTML, line breaks kept, 1 to 2,000 characters, one sentence when refused', () => {
  assert.deepEqual(C.cleanText('Hello there'), { text: 'Hello there' });
  const html = '<b>Bold</b> and <script>alert(1)</script> <img src=x onerror=alert(1)>end';
  const t = C.cleanText(html).text;
  assert.ok(!/[<>]/.test(t), `no tag survives: ${t}`);
  assert.equal(t, plain(html, Infinity, true), 'the product\'s own cleaner');
  assert.equal(C.cleanText('one\r\ntwo\n\n\n\nthree').text, 'one\ntwo\n\nthree', 'lines kept, runs of blank lines folded');
  assert.equal(C.cleanText('a\u0000b\u0007c').text, 'a b c', 'control characters go');
  assert.equal(C.cleanText('a‮b').text, 'ab', 'a direction override goes');
  assert.equal(C.cleanText('x'.repeat(2000)).text.length, 2000);
  assert.equal(C.cleanText('日'.repeat(2000)).text.length, 2000, '2,000 as a person counts them');
  for (const [raw, msg] of [['x'.repeat(2001), /at most 2,000/], ['x'.repeat(100000), /at most 2,000/], ['', /needs some words/], ['   \n ', /needs some words/], ['<b></b>', /needs some words/], [5, /needs some words/], [null, /needs some words/], [['x'], /needs some words/]]) {
    const r = C.cleanText(raw);
    assert.ok(r.error && msg.test(r.error) && /^A comment .+\.$/.test(r.error), `${JSON.stringify(raw)?.slice(0, 20)}: ${r.error}`);
  }
});

await test('the anchor: plain JSON, at most 4 levels and 1 KB, no prototype keys; the quote and where are one plain line', () => {
  assert.deepEqual(C.cleanAnchor({ block: 'b1' }), { anchor: { block: 'b1' } });
  assert.deepEqual(C.cleanAnchor(undefined), { anchor: null });
  assert.deepEqual(C.cleanAnchor({ a: { b: { c: [1] } } }).anchor, { a: { b: { c: [1] } } }, 'four levels');
  for (const bad of [{ a: { b: { c: { d: { e: 1 } } } } }, { s: 'x'.repeat(1100) }, JSON.parse('{"__proto__":{"x":1}}'), { constructor: 1 }, { n: Infinity }, { f: () => 1 }, new Date()]) {
    assert.ok(C.cleanAnchor(bad).error, `${JSON.stringify(bad)} is refused`);
  }
  assert.equal(C.cleanLine('<i>Sess</i>ion\nnotes', 80), 'Sess ion notes');
  assert.equal(C.cleanLine('x'.repeat(500), 200).length, 200);
  assert.equal(C.cleanLine(5, 80), '');
});

await test('mentions: person keys, each once, at most 20', () => {
  assert.deepEqual(C.cleanMentions(['abcd1234', 'abcd1234', 'BAD KEY', 5, 'efgh5678']).mentions, ['abcd1234', 'efgh5678']);
  assert.deepEqual(C.cleanMentions(undefined).mentions, []);
  assert.match(C.cleanMentions(Array.from({ length: 21 }, (_, i) => `abcd${1000 + i}`)).error, /at most 20/);
  assert.ok(C.cleanMentions('abcd1234').error, 'a list, not a key');
});

await test('the manifest: true, or { parts }; needs the space scope; refused at install otherwise', () => {
  assert.deepEqual(C.cleanComments(true, ['space']).value, { parts: {} });
  assert.deepEqual(C.cleanComments(undefined, ['space']).value, false);
  assert.deepEqual(C.cleanComments(false, ['environment']).value, false);
  assert.deepEqual(C.cleanComments({ parts: { board: 'block' } }, ['space']).value, { parts: { board: 'block' } });
  assert.equal(C.cleanComments(true, ['environment']).error, 'module.json: comments needs the "space" scope');
  for (const bad of ['yes', 1, [], { parts: [] }, { parts: { Board: 'block' } }, { parts: { board: 'Block!' } }, { other: 1 }, { parts: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`k${i}`, 'p'])) }]) {
    assert.ok(C.cleanComments(bad, ['space']).error, `${JSON.stringify(bad)} is refused`);
  }
  const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'modules', 'documents', 'module.json'), 'utf8'));
  const files = new Set(['module.json', 'canvas.html']);
  assert.deepEqual(cleanManifest({ ...base, comments: true }, files).comments, { parts: {} });
  const bare = { ...base };
  delete bare.comments; // Documents' own manifest has comments on
  assert.equal(cleanManifest(bare, files).comments, false, 'absent is false');
  const pageOnly = { ...bare, scope: ['environment'], surfaces: { page: { entry: 'canvas.html' } } };
  for (const k of ['live', 'tags', 'starter']) delete pageOnly[k];
  assert.equal(cleanManifest(pageOnly, files).comments, false, 'the same manifest without comments installs');
  assert.throws(() => cleanManifest({ ...pageOnly, comments: true }, files), /comments needs the "space" scope/);
  assert.throws(() => cleanManifest({ ...base, comments: 'yes' }, files), /comments must be true/);
});

// A stand-in for server/module-data.js: what objectAlive reads (load(id, scopeKey) -> Map of key -> entry).
const fakeData = (held) => ({ load: (id, scopeKey) => new Map((held[`${id}|${scopeKey}`] || []).map((k) => [k, { value: {} }])) });

await test('an object is alive while its key is held, or (with parts) a part under it is: a board with blocks and no record', () => {
  const produces = [{ kind: 'board', key: 'board:{id}', parts: ['block'] }];
  const wb = { id: 'wb', comments: { parts: {} }, refs: { produces, consumes: [] } }; // `"comments": true` and a kind with parts
  const wbOld = { id: 'wb', comments: { parts: { board: 'block' } } }; // the old form, until Whiteboard's manifest says true
  const docs = { id: 'docs', comments: { parts: {} } };
  const data = fakeData({ [`wb|space:${S1}`]: ['block:main:b1', 'board:two', 'block:twoo:x'], [`docs|space:${S1}`]: ['doc:a1'] });
  assert.equal(C.objectAlive(data, wb, S1, 'board:main'), true, 'blocks and no board record: alive');
  assert.equal(C.objectAlive(data, wb, S1, 'board:two'), true, 'a board record: alive');
  assert.equal(C.objectAlive(data, wb, S1, 'board:tw'), false, 'a prefix of another board\'s id is not it');
  assert.equal(C.objectAlive(data, wb, S1, 'board:none'), false, 'no record and no block: gone');
  assert.equal(C.objectAlive(data, wb, S2, 'board:main'), false, 'another space holds nothing');
  assert.equal(C.objectAlive(data, wb, S1, 'block:main:b1'), true, 'a part is alive while its key is held');
  assert.equal(C.objectAlive(data, wb, S1, 'block:main:b2'), false, 'a part key that is not held');
  assert.equal(C.objectAlive(data, wb, S1, 'block:main'), false, 'a block prefix with no part id is no part');
  assert.equal(C.objectAlive(data, wb, S1, 'block:nobody:x'), false, 'a part of an object with nothing held');
  assert.equal(C.objectAlive(data, wbOld, S1, 'board:main'), true, 'the old form still reads');
  assert.equal(C.objectAlive(data, docs, S1, 'doc:a1'), true);
  assert.equal(C.objectAlive(data, docs, S1, 'doc:a2'), false);
  assert.equal(C.objectAlive(data, { id: 'docs', comments: false }, S1, 'doc:a1'), false, 'a module that does not use comments');
  assert.equal(C.objectAlive(data, docs, S1, '../x'), false, 'not a key');
});

const person = { by: 'annkey01', who: 'Ann' };
const newStore = (clock, alive) => new C.Comments(tmp('store'), { now: () => clock.t, alive });

await test('the store: start, reply, resolve and reopen, re-anchor, edit with rev, delete; written by rename; told', () => {
  const clock = { t: 1790000000000 };
  const s = newStore(clock);
  const told = [];
  s.on('change', (e) => told.push([e.op, e.thread.id]));
  const { thread } = s.create(S1, { module: 'docs', object: 'doc:a1', anchor: { start: 1 }, quote: 'the words', where: 'Notes', text: 'First', mentions: ['bobkey01'], ...person });
  assert.match(thread.id, C.THREAD_RE);
  assert.match(thread.comments[0].id, C.COMMENT_RE);
  assert.deepEqual(Object.keys(thread).sort(), ['anchor', 'at', 'by', 'comments', 'detachedAt', 'id', 'module', 'object', 'quote', 'resolved', 'rev', 'where', 'who']);
  assert.deepEqual(Object.keys(thread.comments[0]).sort(), ['at', 'by', 'deleted', 'edited', 'id', 'mentions', 'rev', 'text', 'who']);
  const file = path.join(s.dir, `space-${S1}.json`);
  assert.ok(fs.existsSync(file) && !fs.existsSync(`${file}.tmp`), 'one file per space, written by rename');
  const r = s.reply(S1, thread.id, { text: 'Second', mentions: [], by: 'bobkey01', who: 'Bob' });
  assert.deepEqual(r.earlier, ['annkey01'], 'the earlier writers');
  assert.equal(r.thread.comments.length, 2);
  assert.equal(s.setResolved(S1, thread.id, true, person).changed, true);
  assert.equal(s.setResolved(S1, thread.id, true, person).changed, false, 'already resolved: nothing told');
  assert.deepEqual(s.get(S1, thread.id).resolved, { by: 'annkey01', who: 'Ann', at: clock.t });
  assert.equal(s.setResolved(S1, thread.id, false, person).thread.resolved, null, 'reopened');
  assert.deepEqual(s.reanchor(S1, thread.id, { anchor: { start: 5 }, quote: 'moved words' }).anchor, { start: 5 });
  const cid = thread.comments[0].id;
  clock.t += 1000;
  const e = s.edit(S1, thread.id, cid, { text: 'First, fixed', mentions: ['bobkey01', 'carkey01'], rev: 1, by: 'annkey01' });
  assert.deepEqual([e.comment.rev, e.comment.edited, e.added], [2, clock.t, ['carkey01']], 'edited, its rev up, the new mention said');
  assert.throws(() => s.edit(S1, thread.id, cid, { text: 'x', mentions: [], rev: 1, by: 'annkey01' }), (err) => err.status === 409 && err.extra.current.text === 'First, fixed' && err.message === 'Someone changed this comment. Here is the newer text.');
  assert.throws(() => s.edit(S1, thread.id, cid, { text: 'x', mentions: [], rev: 2, by: 'bobkey01' }), (err) => err.status === 403);
  assert.throws(() => s.edit(S1, thread.id, 'c-nosuchone0', { text: 'x', mentions: [], rev: 1, by: 'annkey01' }), (err) => err.status === 404);
  // delete: the first with replies leaves "Comment deleted."; the last words take the thread
  const after = s.removeComment(S1, thread.id, cid);
  assert.deepEqual([after.comments.length, after.comments[0].deleted !== null, after.comments[0].text, after.comments[0].mentions], [2, true, '', []]);
  assert.equal(s.comment(S1, thread.id, cid), null, 'a deleted comment can\'t be deleted or edited again');
  assert.equal(s.removeComment(S1, thread.id, after.comments[1].id), null, 'the last words gone: the thread goes');
  assert.equal(s.get(S1, thread.id), null);
  assert.ok(!fs.existsSync(file), 'an empty space leaves no file');
  const only = s.create(S1, { module: 'docs', object: 'doc:a1', anchor: null, quote: '', where: '', text: 'Only', mentions: [], ...person }).thread;
  assert.equal(s.removeComment(S1, only.id, only.comments[0].id), null, 'the only comment deleted: the thread goes');
  const whole = s.create(S1, { module: 'docs', object: 'doc:a1', anchor: null, quote: '', where: '', text: 'Whole', mentions: [], ...person }).thread;
  s.removeThread(S1, whole.id);
  assert.throws(() => s.removeThread(S1, whole.id), (err) => err.status === 404);
  assert.ok(told.some(([op]) => op === 'added') && told.some(([op]) => op === 'changed') && told.some(([op]) => op === 'removed'));
});

await test('the limits: 100 comments a thread, 200 threads an object, 30 writes a minute per person and space', () => {
  const clock = { t: 1790000000000 };
  const s = newStore(clock);
  const t = s.create(S1, { module: 'docs', object: 'doc:a1', anchor: null, quote: '', where: '', text: 'x', mentions: [], ...person }).thread;
  for (let i = 1; i < 100; i += 1) s.reply(S1, t.id, { text: `r${i}`, mentions: [], ...person });
  assert.throws(() => s.reply(S1, t.id, { text: 'one more', mentions: [], ...person }), (err) => err.status === 413 && err.message === 'This thread is full. Start a new one.');
  for (let i = 1; i < 200; i += 1) s.create(S1, { module: 'docs', object: 'doc:a1', anchor: null, quote: '', where: '', text: 'x', mentions: [], ...person });
  assert.throws(() => s.create(S1, { module: 'docs', object: 'doc:a1', anchor: null, quote: '', where: '', text: 'x', mentions: [], ...person }), (err) => err.status === 413 && /200 threads/.test(err.message));
  s.create(S1, { module: 'docs', object: 'doc:a2', anchor: null, quote: '', where: '', text: 'x', mentions: [], ...person });
  const sum = s.summaries(S1, 'docs');
  assert.equal(sum.threads.length, 201);
  assert.deepEqual(Object.keys(sum.threads[0]).sort(), ['at', 'count', 'id', 'object', 'resolved'], 'a summary carries no words');
  assert.equal(sum.threads.find((x) => x.id === t.id).count, 100);
  for (let i = 0; i < 30; i += 1) assert.equal(s.take(S1, 'annkey01'), null);
  const wait = s.take(S1, 'annkey01');
  assert.ok(wait >= 1 && wait <= 60, 'the 31st waits');
  assert.equal(s.take(S2, 'annkey01'), null, 'another space is counted apart');
  assert.equal(s.take(S1, 'bobkey01'), null, 'and another person');
  clock.t += 60001;
  assert.equal(s.take(S1, 'annkey01'), null, 'a minute later it goes again');
});

await test('a damaged or hostile file reads as what is sound in it', () => {
  const dir = tmp('hostile');
  const good = { id: 't-abcdefghij', module: 'docs', object: 'doc:a1', anchor: { x: 1 }, quote: '<b>q</b>', where: 'w', by: 'k', who: 'K', at: 1, resolved: null, rev: 1, detachedAt: null, comments: [{ id: 'c-abcdefghij', by: 'k', who: 'K', at: 1, text: '<img src=x onerror=alert(1)>hi', mentions: ['BAD', 'abcd1234'], rev: 1, edited: null, deleted: null }] };
  fs.writeFileSync(path.join(dir, `space-${S1}.json`), `{"threads":{"__proto__":{"polluted":true},"t-abcdefghij":${JSON.stringify(good)},"t-0000000000":{"id":"t-0000000000","module":"docs","object":"../x","comments":[]},"bad":1}}`);
  fs.writeFileSync(path.join(dir, `space-${S2}.json`), '{ not json');
  const s = new C.Comments(dir);
  assert.equal(({}).polluted, undefined, 'nothing reaches Object.prototype');
  const list = s.threadsOf(S1, 'docs', 'doc:a1');
  assert.equal(list.length, 1);
  assert.equal(list[0].comments[0].text, 'hi', 'stored HTML is read as plain');
  assert.equal(list[0].quote, 'q');
  assert.deepEqual(list[0].comments[0].mentions, ['abcd1234']);
  assert.deepEqual(s.threadsOf(S2, 'docs', 'doc:a1'), [], 'a file that is not JSON: no threads');
  assert.throws(() => s.load('../etc'), (err) => err.status === 404);
});

await test('the sweep: marked when the object goes, kept at 6 days, removed at 7; back again, the mark goes; a module it can\'t ask waits', () => {
  const clock = { t: 1790000000000 };
  const alive = new Map([['doc:keep', true], ['doc:gone', true], ['doc:back', true], ['doc:off', null]]);
  const s = newStore(clock, (spaceId, moduleId, object) => alive.get(object));
  const mk = (object) => s.create(S1, { module: 'docs', object, anchor: null, quote: '', where: '', text: 'x', mentions: [], ...person }).thread.id;
  const ids = Object.fromEntries(['doc:keep', 'doc:gone', 'doc:back', 'doc:off'].map((o) => [o, mk(o)]));
  assert.deepEqual(s.sweep(), { removed: 0, detached: 0, back: 0 }, 'everything there: nothing done');
  alive.set('doc:gone', false);
  alive.set('doc:back', false);
  assert.deepEqual(s.sweep(), { removed: 0, detached: 2, back: 0 });
  assert.equal(s.get(S1, ids['doc:gone']).detachedAt, clock.t, 'marked with when it was first seen gone');
  const marked = clock.t;
  clock.t += 6 * DAY;
  assert.deepEqual(s.sweep(), { removed: 0, detached: 0, back: 0 }, 'six days: kept');
  alive.set('doc:back', true); // a Clear's Undo, a board out of the trash
  assert.deepEqual(s.sweep(), { removed: 0, detached: 0, back: 1 });
  assert.equal(s.get(S1, ids['doc:back']).detachedAt, null, 'back: unmarked');
  clock.t = marked + 7 * DAY;
  const told = [];
  s.on('change', (e) => told.push([e.op, e.thread.id]));
  assert.deepEqual(s.sweep(), { removed: 1, detached: 0, back: 0 }, 'seven days: removed');
  assert.equal(s.get(S1, ids['doc:gone']), null);
  assert.deepEqual(told, [['removed', ids['doc:gone']]], 'and told');
  for (const o of ['doc:keep', 'doc:back', 'doc:off']) assert.ok(s.get(S1, ids[o]), `${o} stays`);
  assert.equal(s.get(S1, ids['doc:off']).detachedAt, null, 'a module that can\'t be asked is left as it is');
  assert.equal(s.dropModule('docs'), 3, 'a module uninstalled without its data takes its threads');
  assert.equal(s.forgetSpace(S1), 0);
});

await test('grouped notices: an unread one of the same thread is replaced and counted; a read one is not; others add', () => {
  const dir = tmp('hooks');
  const hooks = new ModuleHooks(dir, { resolveRecipients: () => [] });
  const ctx = { module: 'docs', scopeKey: `space:${S1}`, spaceId: S1 };
  const note = (group, name) => ({ title: (count) => (count > 1 ? `${count} new replies` : `${name} replied`), body: 'In Notes: hi', about: { kind: 'comment', module: 'docs', object: 'doc:a1', thread: group }, group });
  const told = [];
  hooks.on('notification', (m) => told.push(m.notification.title));
  hooks.put(ctx, ['pat'], note('t-aaaaaaaaaa', 'Sam'), 'sam');
  hooks.put(ctx, ['pat'], note('t-aaaaaaaaaa', 'Mo'), 'mo');
  hooks.put(ctx, ['pat'], note('t-aaaaaaaaaa', 'Mo'), 'mo');
  let list = hooks.list('pat');
  assert.deepEqual(list.map((x) => [x.title, x.count, x.group]), [['3 new replies', 3, 't-aaaaaaaaaa']], 'one notice per thread while unread');
  assert.deepEqual(list[0].about, { kind: 'comment', module: 'docs', object: 'doc:a1', thread: 't-aaaaaaaaaa' });
  assert.deepEqual(told, ['Sam replied', '2 new replies', '3 new replies'], 'each told as it comes');
  hooks.put(ctx, ['pat'], note('t-bbbbbbbbbb', 'Sam'), 'sam');
  hooks.put(ctx, ['pat'], { title: 'Sam mentioned you', body: 'x', about: { kind: 'comment' } }, 'sam');
  hooks.put(ctx, ['pat'], { title: 'Sam mentioned you', body: 'y', about: { kind: 'comment' } }, 'sam');
  assert.equal(hooks.list('pat').length, 4, 'another thread and every mention add their own');
  hooks.markRead('pat', {});
  hooks.put(ctx, ['pat'], note('t-aaaaaaaaaa', 'Sam'), 'sam');
  list = hooks.list('pat');
  assert.deepEqual([list.length, list[0].title, list[0].count], [5, 'Sam replied', 1], 'a read one is not replaced');
  hooks.put({ module: 'other', scopeKey: `space:${S1}`, spaceId: S1 }, ['pat'], note('t-aaaaaaaaaa', 'X'), 'x');
  assert.equal(hooks.list('pat').length, 6, 'another module\'s group is its own');
  assert.equal(hooks.list('pat').filter((x) => x.group === undefined).every((x) => !('count' in x)), true, 'an ungrouped notice has no count');
});

await test('Roles: comment on for members and moderators, manageComments for moderators; neither ever a guest\'s', () => {
  const { buildEnvironment } = require('../server/environment.js');
  const dir = tmp('roles');
  const env = buildEnvironment(dir, { log: () => {} });
  try {
    const keys = env.store.allPermissions().map((p) => p.key);
    assert.ok(keys.includes('comment') && keys.includes('manageComments'));
    const p = (k) => env.store.allPermissions().find((x) => x.key === k);
    assert.equal(p('comment').label, 'Comment on what they can see');
    assert.match(p('comment').group, /^In the /);
    assert.equal(p('manageComments').label, 'Delete other people\'s comments');
    assert.equal(p('manageComments').group, 'Moderation');
    const roles = env.store.roles();
    assert.deepEqual(['owner', 'moderator', 'member', 'guest'].map((r) => [roles[r].comment, roles[r].manageComments]), [[true, true], [true, true], [true, false], [false, false]]);
    assert.ok(env.store.neverRows().guest.includes('comment') && env.store.neverRows().guest.includes('manageComments'));
    assert.throws(() => env.store.setRolePermissions('guest', { comment: true }), /can never have/);
  } finally {
    env.comments.stop();
    env.moduleHooks.stop();
    env.moduleHolds.stop?.();
  }
});

await test('the owner\'s copy carries the threads; erase is on the one list', () => {
  assert.ok(fileAllowed(`comments/space-${S1}.json`) && !fileLeftOut(`comments/space-${S1}.json`), 'in the copy');
  for (const name of [`comments/space-${S1}.json.tmp`, 'comments/other.json', `comments/space-${S1}.json/x`]) assert.ok(!fileAllowed(name), `${name} is not`);
  const erase = fs.readFileSync(path.join(ROOT, 'server', 'space-erase.js'), 'utf8');
  assert.ok(erase.includes("['comments', () => env.comments.forgetSpace(id)]"));
});

await test('no public route reads the store: shared pages, the shared door, booking, the embed, the library\'s links', () => {
  for (const f of ['page-share.js', 'share-links.js', 'booking.js', 'vault-share.js', 'guest-door.js']) {
    const src = fs.readFileSync(path.join(ROOT, 'server', f), 'utf8');
    assert.ok(!/require\(['"]\.\/comments['"]\)|\bcomments\.(threadsOf|summaries|get|load)\b|env\.comments/.test(src), `${f} does not read the comments`);
  }
  // In server/index.js the store is reached only by the comment routes (mountComments), the module stream's listener, a
  // module's uninstall and the environment's sweep: nothing else asks it for a thread.
  const index = fs.readFileSync(path.join(ROOT, 'server', 'index.js'), 'utf8');
  const uses = [...index.matchAll(/(?<![.\w/-])comments\.(\w+)\(/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(uses)].sort(), ['dropModule', 'off', 'on'], `the comments service in index.js: ${[...new Set(uses)]}`);
  assert.deepEqual([...new Set([...index.matchAll(/env\.comments\.(\w+)/g)].map((m) => m[1]))].sort(), ['onSwept', 'runIn', 'start']);
  assert.equal([...index.matchAll(/mountComments\(app/g)].length, 1);
  // A shared page is a document of one shape: a comment field in it is refused, not carried.
  const doc = { title: 'T', sections: [{ heading: 'H', rows: [{ id: 'a', title: 'x', blocks: [] }] }] };
  assert.throws(() => cleanDocument({ ...doc, comments: [{ text: 'secret' }] }, [], []), (err) => err.status === 400);
  assert.throws(() => cleanDocument({ ...doc, sections: [{ heading: 'H', rows: [{ id: 'a', title: 'x', blocks: [], comments: [] }] }] }, [], []), (err) => err.status === 400);
  // Agents reach only the read, the reply, the resolve and the edit, each needing the Agent column's `comment` row
  // (plan-agent-documents-whiteboard.md, contract 7; tools/check-agent-comments.mjs covers what they may do there).
  const { AGENT_ROUTES } = require('../server/agent-routes.js');
  assert.deepEqual(AGENT_ROUTES.filter((r) => r.path.includes('/comments')).map((r) => `${r.method} ${r.path} ${r.needs}`).sort(), [
    'get /api/spaces/:id/comments comment',
    'patch /api/spaces/:id/comments/:thread comment',
    'patch /api/spaces/:id/comments/:thread/:comment comment',
    'post /api/spaces/:id/comments/:thread comment',
  ], 'no agent route starts a thread or deletes one');
});

// --- Part 2: a server ---------------------------------------------------------------------------------------------------

function startServer(dataDir, env = {}, shiftMs = 0) {
  const args = shiftMs ? ['--require', path.join(ROOT, 'tools', 'fixtures', 'clock-shift.cjs')] : [];
  if (!env.BASE_DOMAIN) plainData(dataDir); // an environment with no template yet (a fresh install must name one), as these checks always started
  const child = spawn(process.execPath, [...args, path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret', ADMIN_PASSWORD: 'testpass1234', ...(shiftMs ? { CHECK_CLOCK_SHIFT_MS: String(shiftMs) } : {}), ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${out}`)); }, 25000);
    const onData = () => {
      const m = /listening on :(\d+)/.exec(out);
      if (m) { clearTimeout(timer); resolve({ port: Number(m[1]), output: () => out, stop: () => new Promise((r) => { if (child.exitCode !== null) return r(); child.once('exit', r); child.kill('SIGTERM'); }) }); }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${out}`)); });
  });
}

function request(server, host, method, urlPath, { body, cookie, raw, headers: more } = {}) {
  const payload = raw !== undefined ? Buffer.from(raw) : body === undefined ? null : Buffer.from(JSON.stringify(body));
  const headers = { accept: 'application/json', ...(host ? { host: `${host}.localhost:${server.port}` } : {}), ...more };
  if (payload) { headers['content-type'] = 'application/json'; headers['content-length'] = payload.length; }
  if (cookie) headers.cookie = cookie;
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: urlPath, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { json = null; }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

// A throwaway module that opts in to comments (`"comments": true`) and produces boards whose parts are blocks, as the Whiteboard's will: a manifest like
// Documents' (view and edit; the page is not used).
function commentModuleZip(dir) {
  const src = path.join(dir, 'cmtnotes');
  fs.mkdirSync(path.join(src, 'src'), { recursive: true });
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'modules', 'documents', 'module.json'), 'utf8'));
  Object.assign(manifest, { id: 'cmtnotes', name: 'Comment notes', version: '1.0.0', tags: false, comments: true, refs: { produces: [{ kind: 'board', key: 'board:{id}', summary: { title: 'title' }, parts: ['block'] }], consumes: [] } });
  delete manifest.starter;
  // Documents' actions are not copied: they name Documents' own server library and its own kind (a delete action must point at one of
  // the module's own kinds, server/modules.js cleanBus), and this check drives only the comment routes.
  delete manifest.actions;
  fs.writeFileSync(path.join(src, 'module.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(src, 'src', 'cmtnotes.html'), '<!doctype html><html><head><meta charset="utf-8"><title>Comment notes</title><style>/*__CSS__*/</style></head><body><script>/*__JS__*/</script></body></html>');
  fs.writeFileSync(path.join(src, 'src', 'cmtnotes.css'), 'body { margin: 0; }');
  fs.writeFileSync(path.join(src, 'src', 'cmtnotes.js'), '// nothing: the check uses only the routes');
  return buildModule(src).zip;
}
async function installCommentModule(server, host, cookie, dir) {
  const zip = commentModuleZip(dir);
  const r = await new Promise((resolve, reject) => {
    const headers = { 'content-type': 'application/zip', 'content-length': zip.length, cookie, ...(host ? { host: `${host}.localhost:${server.port}` } : {}) };
    const req = http.request({ host: '127.0.0.1', port: server.port, method: 'POST', path: '/api/modules', headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end(zip);
  });
  assert.equal(r.status, 201, `the comment module installs: ${r.text}`);
  const on = await request(server, host, 'PATCH', '/api/modules/cmtnotes', { cookie, body: { enabled: true } });
  assert.equal(on.status, 200, `and turns on: ${on.text}`);
}

const SECRET = 'zebra-marker-7781'; // a word only comments carry: it must never reach the server's output or log
const dataDir = tmp('server');
const work = tmp('work');
let server = null;
let S = null;
try {
  server = await startServer(dataDir, { AGENT_TOKENS: 'true' });
  const call = (method, urlPath, opts) => request(server, '', method, urlPath, opts);
  const sessionOf = async (login, password) => {
    const r = await call('POST', '/api/login', { body: { login, password } });
    assert.equal(r.status, 200, `${login} signs in: ${r.text}`);
    return `app_session=${r.json.token}`;
  };
  const expect = async (label, status, method, urlPath, opts) => {
    const r = await call(method, urlPath, opts);
    assert.equal(r.status, status, `${label}: ${method} ${urlPath} answered ${r.status} ${r.text}`);
    if (status >= 400) assert.match(r.json?.error || '', /^[A-Z].*\.$/, `${label}: one plain sentence (${r.text})`);
    return r;
  };
  const admin = await sessionOf('admin', 'testpass1234');
  await expect('agents on', 200, 'PATCH', '/api/settings', { cookie: admin, body: { agents: true } });
  const mk = async (login, role = 'member') => (await call('POST', '/api/users', { cookie: admin, body: { login, displayName: login, role, password: 'memberpass1234' } })).json.user;
  const ownerUser = await mk('olive', 'owner');
  const pat = await mk('pat');
  const sam = await mk('sam');
  const moUser = await mk('mo');
  const outUser = await mk('out');
  const rate = await mk('rate');
  const agent = (await call('POST', '/api/users', { cookie: admin, body: { agent: true } })).json.user;
  const agentToken = (await call('POST', `/api/users/${agent.key}/token`, { cookie: admin, body: {} })).json.token;
  assert.ok(agentToken, 'an agent token');
  await installCommentModule(server, '', admin, work);
  const todo = await call('POST', '/api/modules/bundled/todo/install', { cookie: admin });
  assert.ok([200, 201].includes(todo.status), todo.text);
  if (!todo.json.module?.enabled) await expect('todo on', 200, 'PATCH', '/api/modules/todo', { cookie: admin, body: { enabled: true } });
  S = (await call('POST', '/api/spaces', { cookie: admin, body: { name: 'Trip', members: [pat.key, sam.key, moUser.key, rate.key, agent.key] } })).json.space.id;
  const T = (await call('POST', '/api/spaces', { cookie: admin, body: { name: 'Other trip', members: [outUser.key, rate.key] } })).json.space.id;
  await expect('mo moderates', 200, 'PATCH', `/api/users/${moUser.key}/spaces/${S}`, { cookie: admin, body: { permissions: { moderator: true } } });
  const sessions = { owner: await sessionOf('olive', 'memberpass1234'), pat: await sessionOf('pat', 'memberpass1234'), sam: await sessionOf('sam', 'memberpass1234'), mo: await sessionOf('mo', 'memberpass1234'), out: await sessionOf('out', 'memberpass1234'), rate: await sessionOf('rate', 'memberpass1234') };
  for (const id of [S, T]) await expect('guests allowed', 200, 'PATCH', `/api/spaces/${id}`, { cookie: admin, body: { allowGuests: true } });
  const guestS = `guest=${encodeURIComponent((await expect('guest link', 200, 'POST', `/api/spaces/${S}/guest-link`, { cookie: admin, body: {} })).json.space.guestToken)}`;
  const streamKey = (await call('GET', '/api/me', { cookie: admin })).json.streamKey;
  const data = (key, space = S) => `/api/modules/cmtnotes/data/${encodeURIComponent(key)}?scope=space&space=${space}`;
  for (const key of ['doc:a1', 'doc:a2', 'block:main:b1', 'doc:gone', 'doc:back', 'block:two:x']) await expect(`put ${key}`, 200, 'PUT', data(key), { cookie: sessions.pat, body: { value: { title: key } } });
  await expect('put in T', 200, 'PUT', data('doc:t1', T), { cookie: sessions.out, body: { value: { title: 't' } } });
  const L = `/api/spaces/${S}/comments`;
  const Q = '?module=cmtnotes';
  const start = (cookie, body = {}) => call('POST', L, { cookie, body: { module: 'cmtnotes', object: 'doc:a1', anchor: { start: 3, end: 9 }, quote: 'the words', where: 'Session notes', text: 'Hello', ...body } });
  const threads = async (object = 'doc:a1', cookie = sessions.pat) => (await call('GET', `${L}${Q}&object=${encodeURIComponent(object)}`, { cookie })).json.threads;
  const notices = async (cookie) => (await call('GET', '/api/notifications', { cookie })).json.notifications.filter((x) => x.about?.kind === 'comment');

  let first = null;
  await test('who may: the admin, an owner, a moderator and a member start and read; the module says comments; the object is there', async () => {
    first = (await expect('member starts', 201, 'POST', L, { cookie: sessions.pat, body: { module: 'cmtnotes', object: 'doc:a1', anchor: { start: 3, end: 9 }, quote: '<b>the</b> words', where: 'Session notes', text: `Hello ${SECRET}` } })).json.thread;
    assert.deepEqual([first.module, first.object, first.quote, first.where, first.by, first.who, first.resolved, first.rev, first.detachedAt], ['cmtnotes', 'doc:a1', 'the words', 'Session notes', pat.key, 'pat', null, 1, null]);
    assert.deepEqual(first.anchor, { start: 3, end: 9 });
    for (const [who, cookie] of [['the admin', admin], ['an owner', sessions.owner], ['a moderator', sessions.mo], ['a member', sessions.sam]]) {
      assert.equal((await start(cookie, { object: 'doc:a2' })).status, 201, `${who} starts`);
      assert.ok((await threads('doc:a1', cookie)).some((t) => t.id === first.id), `${who} reads`);
    }
    assert.equal((await threads('doc:a2')).length, 4, 'oldest first, per object');
    const sum = (await expect('every thread of the module, no words', 200, 'GET', `${L}${Q}`, { cookie: sessions.sam })).json;
    assert.equal(sum.threads.length, 5);
    assert.equal(sum.more, false);
    assert.ok(!JSON.stringify(sum).includes(SECRET), 'the summary carries no words');
    const board = await expect('a board with blocks and no board record', 201, 'POST', L, { cookie: sessions.pat, body: { module: 'cmtnotes', object: 'board:main', anchor: { block: 'b1' }, text: 'On a block' } });
    assert.equal(board.json.thread.object, 'board:main');
    await expect('a board with neither', 404, 'POST', L, { cookie: sessions.pat, body: { module: 'cmtnotes', object: 'board:none', text: 'x' } });
    await expect('an object that is not there', 404, 'POST', L, { cookie: sessions.pat, body: { module: 'cmtnotes', object: 'doc:nope', text: 'x' } });
    // `"comments": true` and refs.produces with parts (the one rule, server/object-parts.js): an object, a part, a missing part, a deleted object.
    const NOT_THERE = 'What this comment is on is not there.';
    const onKey = (object) => call('POST', L, { cookie: sessions.pat, body: { module: 'cmtnotes', object, text: 'On it' } });
    await expect('the board record', 200, 'PUT', data('board:solo'), { cookie: sessions.pat, body: { value: { title: 'Solo' } } });
    await expect('and a block of it', 200, 'PUT', data('block:solo:s1'), { cookie: sessions.pat, body: { value: { title: 's1' } } });
    assert.equal((await onKey('board:solo')).status, 201, 'a thread on the object');
    assert.equal((await onKey('block:solo:s1')).status, 201, 'a thread on a part');
    for (const missing of ['block:solo:nope', 'block:nobody:s1', 'block:solo']) {
      const r = await onKey(missing);
      assert.deepEqual([r.status, r.json?.error], [404, NOT_THERE], `a part that is not there (${missing}): the same sentence`);
    }
    await expect('the block deleted', 200, 'DELETE', data('block:solo:s1'), { cookie: sessions.pat });
    assert.equal((await onKey('block:solo:s1')).status, 404, 'a deleted part');
    assert.equal((await onKey('board:solo')).status, 201, 'the object is alive by its record, with no part');
    await expect('the board deleted', 200, 'DELETE', data('board:solo'), { cookie: sessions.pat });
    for (const gone of ['board:solo', 'block:solo:s1']) {
      const r = await onKey(gone);
      assert.deepEqual([r.status, r.json?.error], [404, NOT_THERE], `a deleted object (${gone}): the same sentence`);
    }
    await expect('no object named', 400, 'POST', L, { cookie: sessions.pat, body: { module: 'cmtnotes', text: 'x' } });
    await expect('an object that is not a key', 400, 'POST', L, { cookie: sessions.pat, body: { module: 'cmtnotes', object: 'bad key!', text: 'x' } });
    await expect('a module that does not use comments', 403, 'POST', L, { cookie: sessions.pat, body: { module: 'todo', object: 'doc:a1', text: 'x' } });
    const noUse = await expect('reading through it', 403, 'GET', `${L}?module=todo`, { cookie: sessions.pat });
    assert.equal(noUse.json.error, 'That module does not use comments.');
    await expect('a module that is not there', 404, 'GET', `${L}?module=nothing`, { cookie: sessions.pat });
    await expect('no module named', 404, 'GET', L, { cookie: sessions.pat });
    await expect('a module id that is not text', 404, 'GET', `${L}?module=cmtnotes&module=todo`, { cookie: sessions.pat });
    const forSpace = (await call('GET', `/api/modules/for-space?space=${S}`, { cookie: sessions.pat })).json.modules;
    assert.deepEqual([forSpace.find((m) => m.id === 'cmtnotes')?.comments, forSpace.find((m) => m.id === 'todo')?.comments], [true, false], 'a page learns which modules use comments');
  });

  await test('who may not: a guest gets nothing; the access key, an agent, nobody, someone outside the space', async () => {
    const g = await expect('a guest reading', 403, 'GET', `${L}${Q}&object=doc:a1&${guestS}`);
    assert.equal(g.json.error, 'You can\'t see comments here.');
    await expect('a guest\'s summary', 403, 'GET', `${L}${Q}&${guestS}`);
    const gw = await expect('a guest writing', 403, 'POST', `${L}?${guestS}`, { body: { module: 'cmtnotes', object: 'doc:a1', text: 'x' } });
    assert.equal(gw.json.error, 'You can\'t comment here.');
    await expect('a guest replying', 403, 'POST', `${L}/${first.id}${Q}&${guestS}`, { body: { text: 'x' } });
    await expect('a guest deleting', 403, 'DELETE', `${L}/${first.id}${Q}&${guestS}`);
    await expect('give guests the module\'s edit', 200, 'PATCH', '/api/roles/guest', { cookie: admin, body: { 'module.cmtnotes.edit': true } });
    await expect('a guest even with edit', 403, 'POST', `${L}?${guestS}`, { body: { module: 'cmtnotes', object: 'doc:a1', text: 'x' } });
    await expect('take it back', 200, 'PATCH', '/api/roles/guest', { cookie: admin, body: { 'module.cmtnotes.edit': false } });
    const never = await expect('Roles can\'t give guests comment', 400, 'PATCH', '/api/roles/guest', { cookie: admin, body: { comment: true } });
    assert.match(never.json.error, /^Guests can never have/);
    await expect('nor manageComments', 400, 'PATCH', '/api/roles/guest', { cookie: admin, body: { manageComments: true } });
    await expect('the access key', 401, 'GET', `${L}${Q}&object=doc:a1&s=${streamKey}`);
    await expect('the access key writing', 401, 'POST', `${L}?s=${streamKey}`, { body: { module: 'cmtnotes', object: 'doc:a1', text: 'x' } });
    await expect('nobody', 401, 'GET', `${L}${Q}&object=doc:a1`);
    await expect('nobody writing', 401, 'POST', L, { body: { module: 'cmtnotes', object: 'doc:a1', text: 'x' } });
    for (const [method, url, body] of [['GET', `${L}${Q}&object=doc:a1`], ['POST', L, { module: 'cmtnotes', object: 'doc:a1', text: 'agent' }], ['POST', `${L}/${first.id}${Q}`, { text: 'agent' }], ['PATCH', `${L}/${first.id}${Q}`, { resolved: true }]]) {
      const r = await call(method, url, { headers: { authorization: `Bearer ${agentToken}` }, ...(body ? { body } : {}) });
      assert.ok(r.status >= 400 && r.status < 500 && !r.text.includes(SECRET) && !r.json?.thread, `an agent's token ${method}: ${r.status} ${r.text}`);
    }
    const outsider = await call('GET', `${L}${Q}&object=doc:a1`, { cookie: sessions.out });
    assert.ok([403, 404].includes(outsider.status) && !outsider.text.includes(SECRET), `someone outside the space: ${outsider.status}`);
    assert.ok([403, 404].includes((await call('POST', L, { cookie: sessions.out, body: { module: 'cmtnotes', object: 'doc:a1', text: 'x' } })).status));
    await expect('another space\'s object through this space', 404, 'POST', L, { cookie: sessions.pat, body: { module: 'cmtnotes', object: 'doc:t1', text: 'x' } });
    await expect('a thread of one space through another', 404, 'POST', `/api/spaces/${T}/comments/${first.id}${Q}`, { cookie: sessions.out, body: { text: 'x' } });
    assert.equal((await threads()).filter((t) => t.id === first.id)[0].comments.length, 1, 'nothing was added by the refused ones');
  });

  await test('the permissions: without comment a member reads but can\'t write; without the module\'s read, 403 before a thread is named', async () => {
    await expect('comment off for members', 200, 'PATCH', '/api/roles/member', { cookie: admin, body: { comment: false } });
    const r = await expect('a member without comment', 403, 'POST', `${L}/${first.id}${Q}`, { cookie: sessions.sam, body: { text: 'x' } });
    assert.equal(r.json.error, 'You can\'t comment here.');
    await expect('nor resolve', 403, 'PATCH', `${L}/${first.id}${Q}`, { cookie: sessions.sam, body: { resolved: true } });
    await expect('still reads', 200, 'GET', `${L}${Q}&object=doc:a1`, { cookie: sessions.sam });
    await expect('a moderator still writes', 201, 'POST', `${L}/${first.id}${Q}`, { cookie: sessions.mo, body: { text: 'From the moderator' } });
    await expect('comment back on', 200, 'PATCH', '/api/roles/member', { cookie: admin, body: { comment: true } });
    await expect('view off for members', 200, 'PATCH', '/api/roles/member', { cookie: admin, body: { 'module.cmtnotes.view': false } });
    const no = await expect('a member without read', 403, 'GET', `${L}${Q}&object=doc:a1`, { cookie: sessions.sam });
    assert.equal(no.json.error, 'You can\'t see comments here.');
    await expect('a thread that is there', 403, 'POST', `${L}/${first.id}${Q}`, { cookie: sessions.sam, body: { text: 'x' } });
    await expect('a thread that is not: the same 403', 403, 'POST', `${L}/t-nosuchone0${Q}`, { cookie: sessions.sam, body: { text: 'x' } });
    await expect('deleting one that is not: the same 403', 403, 'DELETE', `${L}/t-nosuchone0/c-nosuchone0${Q}`, { cookie: sessions.sam });
    await expect('view back', 200, 'PATCH', '/api/roles/member', { cookie: admin, body: { 'module.cmtnotes.view': true } });
    await expect('the module off', 200, 'PATCH', '/api/modules/cmtnotes', { cookie: admin, body: { enabled: false } });
    await expect('a module that is off', 404, 'GET', `${L}${Q}&object=doc:a1`, { cookie: sessions.pat });
    await expect('and on again', 200, 'PATCH', '/api/modules/cmtnotes', { cookie: admin, body: { enabled: true } });
  });

  await test('reply, resolve, reopen, re-anchor, edit and delete: the rules and their sentences', async () => {
    const t = (await start(sessions.pat, { text: 'Rules thread' })).json.thread;
    const T1 = `${L}/${t.id}${Q}`;
    const reply = await expect('a reply', 201, 'POST', T1, { cookie: sessions.sam, body: { text: 'A reply' } });
    assert.equal(reply.json.thread.comments.length, 2);
    const resolved = await expect('resolve', 200, 'PATCH', T1, { cookie: sessions.sam, body: { resolved: true } });
    assert.deepEqual([resolved.json.thread.resolved.by, resolved.json.thread.resolved.who], [sam.key, 'sam']);
    await expect('reopen by anyone who may comment', 200, 'PATCH', T1, { cookie: sessions.pat, body: { resolved: false } });
    await expect('resolved must be true or false', 400, 'PATCH', T1, { cookie: sessions.pat, body: { resolved: 'yes' } });
    await expect('not both', 400, 'PATCH', T1, { cookie: sessions.pat, body: { resolved: true, quote: 'x' } });
    await expect('nothing', 400, 'PATCH', T1, { cookie: sessions.pat, body: {} });
    // Moving the pin (#1570): its starter, or manageComments (a moderator, an owner, the admin); never another member, a guest or from
    // another space, and a refusal leaves the pin where it was.
    const moved = await expect('its starter moves the pin', 200, 'PATCH', T1, { cookie: sessions.pat, body: { anchor: { start: 40, end: 49 }, quote: 'new words' } });
    assert.deepEqual([moved.json.thread.anchor, moved.json.thread.quote], [{ start: 40, end: 49 }, 'new words']);
    const pinOf = async () => (await threads()).find((x) => x.id === t.id);
    const notMine = await expect('another member who may comment', 403, 'PATCH', T1, { cookie: sessions.sam, body: { anchor: { start: 1, end: 2 }, quote: 'hijacked' } });
    assert.equal(notMine.json.error, 'You can\'t move other people\'s comments.');
    await expect('nor the quote alone', 403, 'PATCH', T1, { cookie: sessions.sam, body: { quote: 'hijacked' } });
    assert.deepEqual([(await pinOf()).anchor, (await pinOf()).quote], [{ start: 40, end: 49 }, 'new words'], 'the refused move left the pin');
    await expect('a guest', 403, 'PATCH', `${T1}&${guestS}`, { body: { anchor: { start: 1, end: 2 }, quote: 'guest' } });
    const away = await call('PATCH', `/api/spaces/${T}/comments/${t.id}${Q}`, { cookie: sessions.out, body: { anchor: { start: 1, end: 2 }, quote: 'away' } });
    assert.ok([403, 404].includes(away.status), `from another space: ${away.status} ${away.text}`);
    const awayIn = await call('PATCH', `/api/spaces/${T}/comments/${t.id}${Q}`, { cookie: sessions.rate, body: { anchor: { start: 1, end: 2 }, quote: 'away' } });
    assert.equal(awayIn.status, 404, `through a space the thread is not in, by someone in both: ${awayIn.status} ${awayIn.text}`);
    assert.deepEqual((await pinOf()).anchor, { start: 40, end: 49 }, 'nobody refused moved it');
    for (const [who, cookie, at] of [['a moderator', sessions.mo, 50], ['an owner', sessions.owner, 60], ['the admin', admin, 70]]) {
      const r = await expect(`${who} moves another's pin`, 200, 'PATCH', T1, { cookie, body: { anchor: { start: at, end: at + 1 }, quote: who } });
      assert.deepEqual(r.json.thread.anchor, { start: at, end: at + 1 });
    }
    await expect('a bad anchor', 400, 'PATCH', T1, { cookie: sessions.pat, body: { anchor: { a: { b: { c: { d: { e: 1 } } } } }, quote: 'x' } });
    // edit
    const cid = t.comments[0].id;
    const edited = await expect('its author edits', 200, 'PATCH', `${L}/${t.id}/${cid}${Q}`, { cookie: sessions.pat, body: { text: 'Rules thread, fixed', rev: 1 } });
    const mine = edited.json.thread.comments[0];
    assert.deepEqual([mine.text, mine.rev, typeof mine.edited], ['Rules thread, fixed', 2, 'number']);
    const stale = await expect('an old rev', 409, 'PATCH', `${L}/${t.id}/${cid}${Q}`, { cookie: sessions.pat, body: { text: 'again', rev: 1 } });
    assert.deepEqual([stale.json.error, stale.json.current.text], ['Someone changed this comment. Here is the newer text.', 'Rules thread, fixed']);
    await expect('no rev', 400, 'PATCH', `${L}/${t.id}/${cid}${Q}`, { cookie: sessions.pat, body: { text: 'again' } });
    await expect('someone else', 403, 'PATCH', `${L}/${t.id}/${cid}${Q}`, { cookie: sessions.sam, body: { text: 'mine now', rev: 2 } });
    await expect('a moderator neither', 403, 'PATCH', `${L}/${t.id}/${cid}${Q}`, { cookie: sessions.mo, body: { text: 'mine now', rev: 2 } });
    await expect('no such comment', 404, 'PATCH', `${L}/${t.id}/c-nosuchone0${Q}`, { cookie: sessions.pat, body: { text: 'x', rev: 1 } });
    // delete
    const replyId = reply.json.thread.comments[1].id;
    const notYours = await expect('a member deleting another\'s', 403, 'DELETE', `${L}/${t.id}/${replyId}${Q}`, { cookie: sessions.pat });
    assert.equal(notYours.json.error, 'You can\'t delete other people\'s comments.');
    const placeholder = await expect('the author deletes the first, with a reply under it', 200, 'DELETE', `${L}/${t.id}/${cid}${Q}`, { cookie: sessions.pat });
    assert.deepEqual([placeholder.json.thread.comments.length, placeholder.json.thread.comments[0].text, typeof placeholder.json.thread.comments[0].deleted], [2, '', 'number'], '"Comment deleted." in its place');
    await expect('again is a 404', 404, 'DELETE', `${L}/${t.id}/${cid}${Q}`, { cookie: sessions.pat });
    const gone = await expect('a moderator deletes the last words', 200, 'DELETE', `${L}/${t.id}/${replyId}${Q}`, { cookie: sessions.mo });
    assert.equal(gone.json.thread, null, 'the thread went with them');
    assert.ok(!(await threads()).some((x) => x.id === t.id));
    // a whole thread: manageComments only, the permission before the thread
    const w = (await start(sessions.pat, { text: 'Whole thread' })).json.thread;
    const m = await expect('a member deleting a thread', 403, 'DELETE', `${L}/${w.id}${Q}`, { cookie: sessions.pat });
    assert.equal(m.json.error, 'You can\'t delete threads here.');
    await expect('a member, no such thread: still 403', 403, 'DELETE', `${L}/t-nosuchone0${Q}`, { cookie: sessions.pat });
    await expect('an owner may', 204, 'DELETE', `${L}/${w.id}${Q}`, { cookie: sessions.owner });
    await expect('gone', 404, 'DELETE', `${L}/${w.id}${Q}`, { cookie: sessions.owner });
    for (const id of ['nosuch', '__proto__', '..', 't-ABCDEFGHIJ', 't-abc']) await expect(`no such thread ${id}`, 404, 'POST', `${L}/${id}${Q}`, { cookie: sessions.pat, body: { text: 'x' } });
    // the owner may take manageComments from moderators
    const x = (await start(sessions.pat, { text: 'Moderated' })).json.thread;
    await expect('take it from moderators', 200, 'PATCH', '/api/roles/moderator', { cookie: admin, body: { manageComments: false } });
    await expect('a moderator without it', 403, 'DELETE', `${L}/${x.id}/${x.comments[0].id}${Q}`, { cookie: sessions.mo });
    await expect('give it back', 200, 'PATCH', '/api/roles/moderator', { cookie: admin, body: { manageComments: true } });
    await expect('a moderator with it', 200, 'DELETE', `${L}/${x.id}/${x.comments[0].id}${Q}`, { cookie: sessions.mo });
  });

  await test('lengths and size: one sentence each; HTML comes back as plain text', async () => {
    const t = (await start(sessions.pat, { text: '<b>Bold</b> <img src=x onerror=alert(1)>words' })).json.thread;
    assert.equal(t.comments[0].text, plain('<b>Bold</b> <img src=x onerror=alert(1)>words', Infinity, true));
    assert.ok(!/[<>]/.test(t.comments[0].text));
    assert.equal((await start(sessions.pat, { text: 'x'.repeat(2000) })).status, 201, '2,000 characters');
    const long = await start(sessions.pat, { text: 'x'.repeat(2001) });
    assert.deepEqual([long.status, long.json.error], [400, 'A comment can be at most 2,000 characters.']);
    for (const text of ['', '   ', '<b></b>', 5, null, undefined]) {
      const r = await start(sessions.pat, { text });
      assert.deepEqual([r.status, r.json.error], [400, 'A comment needs some words.'], JSON.stringify(text));
    }
    assert.equal((await start(sessions.pat, { anchor: { s: 'x'.repeat(1100) } })).status, 400, 'an anchor over 1 KB');
    assert.equal((await start(sessions.pat, { mentions: Array.from({ length: 21 }, (_, i) => `abcd${1000 + i}`) })).status, 400, '21 mentions');
    const big = await call('POST', L, { cookie: sessions.pat, raw: JSON.stringify({ module: 'cmtnotes', object: 'doc:a1', text: 'x', pad: 'p'.repeat(9000) }) });
    assert.deepEqual([big.status, big.json.error], [413, 'That is too big to be a comment.']);
    const long1 = (await start(sessions.pat, { quote: 'q'.repeat(500), where: 'w'.repeat(300) })).json.thread;
    assert.deepEqual([long1.quote.length, long1.where.length], [200, 80], 'the quote and the where are cut, not refused');
    const cross = await call('POST', L, { cookie: sessions.pat, body: { module: 'cmtnotes', object: 'doc:a1', text: 'x' }, headers: { origin: 'http://evil.example', 'sec-fetch-site': 'cross-site' } });
    assert.equal(cross.status, 403, 'a request from another site is refused, as for every write');
  });

  await test('the rate: 30 writes a minute for one person in one space, 429 with Retry-After; others and other spaces go on', async () => {
    let last = null;
    const codes = [];
    for (let i = 0; i < 31; i += 1) {
      last = await start(sessions.rate, { text: `r${i}` });
      codes.push(last.status);
    }
    assert.deepEqual([codes.slice(0, 30).every((c) => c === 201), codes[30]], [true, 429], codes.join(','));
    assert.match(last.headers['retry-after'] || '', /^\d+$/);
    assert.match(last.json.error, /^You are commenting too fast\. Wait \d+ seconds?\.$/);
    assert.equal((await start(sessions.pat, { text: 'still fine' })).status, 201, 'another person');
    assert.equal((await call('POST', `/api/spaces/${T}/comments`, { cookie: sessions.rate, body: { module: 'cmtnotes', object: 'doc:t1', text: 'elsewhere' } })).status, 201, 'another space');
  });

  await test('mentions: kept only for readers, dropped silently; notices to the mentioned and the earlier writers, grouped; never the writer, a guest or an agent', async () => {
    for (const c of [sessions.pat, sessions.sam, sessions.mo, sessions.out, sessions.owner]) await call('POST', '/api/notifications/read', { cookie: c, body: {} });
    const before = { pat: (await notices(sessions.pat)).length, sam: (await notices(sessions.sam)).length, mo: (await notices(sessions.mo)).length, out: (await notices(sessions.out)).length };
    const t = (await start(sessions.pat, { text: `Look @sam ${SECRET}`, mentions: [sam.key, outUser.key, agent.key, pat.key, 'zzzz9999'] })).json.thread;
    assert.deepEqual(t.comments[0].mentions, [sam.key, pat.key], 'someone outside the space, an agent and a made-up key are dropped; the writer may name themselves');
    let samN = await notices(sessions.sam);
    assert.equal(samN.length, before.sam + 1);
    assert.deepEqual([samN[0].title, samN[0].body.startsWith('In Session notes: Look @sam'), samN[0].about, samN[0].module, samN[0].spaceId, samN[0].group], ['pat mentioned you', true, { kind: 'comment', module: 'cmtnotes', object: 'doc:a1', thread: t.id }, 'cmtnotes', S, undefined]);
    assert.equal((await notices(sessions.pat)).length, before.pat, 'never the writer');
    assert.equal((await notices(sessions.out)).length, before.out, 'never someone outside');
    const T1 = `${L}/${t.id}${Q}`;
    await call('POST', '/api/notifications/read', { cookie: sessions.sam, body: {} });
    await expect('sam replies', 201, 'POST', T1, { cookie: sessions.sam, body: { text: 'Seen' } });
    let patN = await notices(sessions.pat);
    assert.deepEqual([patN[0].title, patN[0].group, patN[0].count], ['sam replied', t.id, 1], 'the earlier writer is told');
    await expect('mo replies', 201, 'POST', T1, { cookie: sessions.mo, body: { text: 'Me too' } });
    patN = await notices(sessions.pat);
    assert.deepEqual([patN.filter((x) => x.group === t.id && !x.read).length, patN[0].title, patN[0].count], [1, '2 new replies', 2], 'one notice per thread while unread');
    samN = await notices(sessions.sam);
    assert.deepEqual([samN[0].title, samN[0].read], ['mo replied', false], 'sam wrote earlier too');
    assert.equal((await notices(sessions.mo)).length, before.mo, 'never the writer');
    await expect('mo resolves', 200, 'PATCH', T1, { cookie: sessions.mo, body: { resolved: true } });
    patN = await notices(sessions.pat);
    assert.deepEqual([patN[0].title, patN.filter((x) => x.group === t.id && !x.read).length], ['mo resolved a thread', 1]);
    // A mention in a reply is a mention, not also a reply notice.
    await call('POST', '/api/notifications/read', { cookie: sessions.pat, body: {} });
    await expect('a reply naming pat', 201, 'POST', T1, { cookie: sessions.sam, body: { text: 'For you', mentions: [pat.key] } });
    patN = (await notices(sessions.pat)).filter((x) => !x.read);
    assert.deepEqual(patN.map((x) => x.title), ['sam mentioned you']);
    // Without the module's read, a member is not mentioned and not told as an earlier writer.
    await call('POST', '/api/notifications/read', { cookie: sessions.sam, body: {} });
    await expect('view off for members', 200, 'PATCH', '/api/roles/member', { cookie: admin, body: { 'module.cmtnotes.view': false } });
    const m = await expect('mo names sam', 201, 'POST', T1, { cookie: sessions.mo, body: { text: 'Hidden from sam', mentions: [sam.key] } });
    assert.deepEqual(m.json.thread.comments.at(-1).mentions, [], 'a mention of someone who can\'t read it is dropped');
    await expect('view back', 200, 'PATCH', '/api/roles/member', { cookie: admin, body: { 'module.cmtnotes.view': true } });
    assert.equal((await notices(sessions.sam)).filter((x) => !x.read).length, 0, 'and nothing reached them');
    // An edit that adds a mention tells only the newly named.
    const own = m.json.thread.comments.at(-1);
    await expect('mo edits to name olive', 200, 'PATCH', `${L}/${t.id}/${own.id}${Q}`, { cookie: sessions.mo, body: { text: 'Now for olive', mentions: [ownerUser.key], rev: own.rev } });
    assert.equal((await notices(sessions.owner))[0].title, 'mo mentioned you');
    // A guest has no bell: the notices route is for accounts.
    assert.ok([401, 403].includes((await call('GET', `/api/notifications?${guestS}`)).status));
  });

  await test('the module stream: a member hears the thread; a guest, someone outside and another space hear nothing', async () => {
    const listen = async (query, headers) => {
      const ac = new AbortController();
      let text = '';
      const res = await fetch(`http://127.0.0.1:${server.port}/api/modules/stream${query}`, { headers: { accept: 'text/event-stream', ...headers }, signal: ac.signal });
      if (res.status !== 200) return { status: res.status, text: () => '', stop: () => ac.abort() };
      (async () => { try { for await (const c of res.body) text += Buffer.from(c).toString('utf8'); } catch { /* closed */ } })();
      return { status: 200, text: () => text, stop: () => ac.abort() };
    };
    const member = await listen(`?space=${S}`, { cookie: sessions.sam });
    const guest = await listen(`?space=${S}&${guestS}`, {});
    const outsider = await listen(`?space=${S}`, { cookie: sessions.out });
    const elsewhere = await listen(`?space=${T}`, { cookie: sessions.out });
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    await wait(300);
    const t = (await start(sessions.pat, { text: `Streamed ${SECRET}` })).json.thread;
    await call('PATCH', `${L}/${t.id}${Q}`, { cookie: sessions.mo, body: { resolved: true } });
    await call('DELETE', `${L}/${t.id}${Q}`, { cookie: sessions.mo });
    await wait(600);
    const events = (text) => [...text.matchAll(/event: comments\ndata: (.+)\n/g)].map((m) => JSON.parse(m[1]));
    const got = events(member.text()).filter((e) => e.thread.id === t.id);
    assert.deepEqual(got.map((e) => [e.op, e.module, e.spaceId, e.scope]), [['added', 'cmtnotes', S, 'space'], ['changed', 'cmtnotes', S, 'space'], ['removed', 'cmtnotes', S, 'space']]);
    assert.equal(got[0].thread.comments[0].text, `Streamed ${SECRET}`, 'the whole thread');
    assert.deepEqual(Object.keys(got[2].thread).sort(), ['id', 'module', 'object'], 'a removed thread is named, no more');
    assert.equal(guest.status, 200);
    for (const [who, l] of [['a guest', guest], ['someone outside', outsider], ['another space', elsewhere]]) {
      assert.deepEqual(events(l.text()), [], `${who} hears nothing`);
      assert.ok(!l.text().includes(SECRET), `${who} reads no comment text`);
    }
    for (const l of [member, guest, outsider, elsewhere]) l.stop();
  });

  await test('the space erased: its file goes; the other space keeps its own', async () => {
    const U = (await call('POST', '/api/spaces', { cookie: admin, body: { name: 'Doomed', members: [pat.key] } })).json.space.id;
    await expect('put', 200, 'PUT', data('doc:u1', U), { cookie: sessions.pat, body: { value: { t: 1 } } });
    await expect('a thread', 201, 'POST', `/api/spaces/${U}/comments`, { cookie: sessions.pat, body: { module: 'cmtnotes', object: 'doc:u1', text: 'Doomed' } });
    const file = path.join(dataDir, 'comments', `space-${U}.json`);
    assert.ok(fs.existsSync(file));
    await expect('delete the space', 200, 'DELETE', `/api/spaces/${U}`, { cookie: admin });
    assert.ok(!fs.existsSync(file), 'its threads went with it');
    assert.ok(fs.existsSync(path.join(dataDir, 'comments', `space-${S}.json`)), 'the other space keeps its own');
  });

  await test('no comment text in the server\'s output or its log', async () => {
    assert.ok(!server.output().includes(SECRET), 'the console');
    const logDir = path.join(dataDir, 'server-log');
    const files = fs.existsSync(logDir) ? fs.readdirSync(logDir) : [];
    for (const f of files) assert.ok(!fs.readFileSync(path.join(logDir, f), 'utf8').includes(SECRET), `the server log ${f}`);
    for (const f of ['modules/activity.json']) {
      const p = path.join(dataDir, f);
      if (fs.existsSync(p)) assert.ok(!fs.readFileSync(p, 'utf8').includes(SECRET), f);
    }
  });

  // --- the sweep across restarts, with the clock moved (tools/fixtures/clock-shift.cjs) ---
  let ids = null;
  await test('the sweep, live: an object gone is marked at the next start, kept at 6 days, removed at 7; a board with blocks and no record is kept', async () => {
    const mkOn = async (object, text) => (await expect(`a thread on ${object}`, 201, 'POST', L, { cookie: sessions.pat, body: { module: 'cmtnotes', object, text } })).json.thread.id;
    ids = { keep: first.id, board: (await threads('board:main'))[0].id, gone: await mkOn('doc:gone', 'gone'), back: await mkOn('doc:back', 'back'), two: await mkOn('board:two', 'two') };
    for (const key of ['doc:gone', 'doc:back', 'block:two:x']) await expect(`delete ${key}`, 200, 'DELETE', data(key), { cookie: sessions.pat });
    await server.stop();
    server = await startServer(dataDir, { AGENT_TOKENS: 'true' });
    const pat2 = await sessionOf('pat', 'memberpass1234');
    const read = async (object) => (await call('GET', `${L}${Q}&object=${encodeURIComponent(object)}`, { cookie: pat2 })).json.threads;
    assert.equal((await read('doc:gone'))[0].detachedAt !== null, true, 'marked');
    assert.equal((await read('board:two'))[0].detachedAt !== null, true, 'a board with neither record nor block: marked');
    assert.equal((await read('board:main'))[0].detachedAt, null, 'a board with blocks and no record: alive');
    assert.equal((await read('doc:a1')).find((t) => t.id === ids.keep).detachedAt, null);
    await expect('doc:back comes back (an Undo)', 200, 'PUT', data('doc:back'), { cookie: pat2, body: { value: { title: 'back' } } });
    await server.stop();
    server = await startServer(dataDir, { AGENT_TOKENS: 'true' }, 6 * DAY);
    const pat3 = await sessionOf('pat', 'memberpass1234');
    const read3 = async (object) => (await call('GET', `${L}${Q}&object=${encodeURIComponent(object)}`, { cookie: pat3 })).json.threads;
    assert.equal((await read3('doc:gone')).length, 1, 'six days: kept');
    assert.equal((await read3('doc:back'))[0].detachedAt, null, 'back: unmarked');
    await server.stop();
    server = await startServer(dataDir, { AGENT_TOKENS: 'true' }, 8 * DAY);
    const pat4 = await sessionOf('pat', 'memberpass1234');
    const read4 = async (object) => (await call('GET', `${L}${Q}&object=${encodeURIComponent(object)}`, { cookie: pat4 })).json.threads;
    assert.deepEqual([(await read4('doc:gone')).length, (await read4('board:two')).length], [0, 0], 'seven days gone: removed');
    assert.deepEqual([(await read4('doc:back')).length, (await read4('board:main')).length], [1, 1], 'the others stay');
    assert.ok((await read4('doc:a1')).some((t) => t.id === ids.keep));
    assert.ok(/Comments sweep: 5 removed/.test(server.output()), 'one line with counts (doc:gone, board:two, and the three threads on the deleted board:solo and its block)');
    assert.ok(!server.output().includes(SECRET));
  });

  await test('the module uninstalled without its data takes its threads', async () => {
    const admin2 = await sessionOf('admin', 'testpass1234');
    await expect('uninstall', 200, 'DELETE', '/api/modules/cmtnotes?keepData=0', { cookie: admin2 });
    const file = path.join(dataDir, 'comments', `space-${S}.json`);
    assert.ok(!fs.existsSync(file) || !fs.readFileSync(file, 'utf8').includes('cmtnotes'), 'no thread of it is left');
  });
} catch (err) {
  failed += 1;
  console.error(`check-comments: the server part: ${err.stack || err.message}`);
  if (server) console.error(server.output());
} finally {
  if (server) await server.stop();
}

// --- Part 3: two environments ------------------------------------------------------------------------------------------

const HOST_LOGIN = 'boss';
const HOST_PASSWORD = 'host-password-1234';
const hostDir = tmp('hosted');
let hosted = null;
try {
  hosted = await startServer(hostDir, { BASE_DOMAIN: 'localhost', ADMIN_LOGIN: HOST_LOGIN, ADMIN_PASSWORD: HOST_PASSWORD });
  const cookieOf = (res) => [].concat(res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
  const hostLogin = await request(hosted, 'admin', 'POST', '/api/host/login', { body: { login: HOST_LOGIN, password: HOST_PASSWORD } });
  assert.equal(hostLogin.status, 200, hostLogin.text);
  const hostCookie = cookieOf(hostLogin);
  for (const slug of ['alpha', 'beta']) {
    const made = await request(hosted, 'admin', 'POST', '/api/host/environments', { cookie: hostCookie, body: { slug, name: slug, template: 'project', owner: { login: 'owner', password: 'owner-password-1' } } });
    assert.equal(made.status, 201, made.text);
  }
  const into = async (slug) => {
    const r = await request(hosted, slug, 'POST', '/api/login', { body: { login: HOST_LOGIN, password: HOST_PASSWORD } });
    assert.equal(r.status, 200, `${slug}: the host admin signs in: ${r.text}`);
    return cookieOf(r);
  };
  const alpha = await into('alpha');
  const beta = await into('beta');
  await installCommentModule(hosted, 'alpha', alpha, work);
  await installCommentModule(hosted, 'beta', beta, work);
  const spaceIn = async (slug, cookie) => (await request(hosted, slug, 'POST', '/api/spaces', { cookie, body: { name: 'Trip' } })).json.space.id;
  const sa = await spaceIn('alpha', alpha);
  const sb = await spaceIn('beta', beta);
  await test('another environment cannot read or touch a thread, even with the space\'s id', async () => {
    assert.equal((await request(hosted, 'alpha', 'PUT', `/api/modules/cmtnotes/data/doc%3Aa1?scope=space&space=${sa}`, { cookie: alpha, body: { value: { t: 1 } } })).status, 200);
    const made = await request(hosted, 'alpha', 'POST', `/api/spaces/${sa}/comments`, { cookie: alpha, body: { module: 'cmtnotes', object: 'doc:a1', text: `alpha ${SECRET}` } });
    assert.equal(made.status, 201, made.text);
    const id = made.json.thread.id;
    const read = (slug, cookie, space) => request(hosted, slug, 'GET', `/api/spaces/${space}/comments?module=cmtnotes&object=doc:a1`, { cookie });
    assert.equal((await read('alpha', alpha, sa)).json.threads.length, 1);
    assert.equal((await read('beta', beta, sa)).status, 404, 'alpha\'s space is not there in beta');
    assert.deepEqual((await read('beta', beta, sb)).json, { threads: [] }, 'beta holds nothing of alpha\'s');
    assert.equal((await read('beta', alpha, sb)).status, 401, 'alpha\'s session is nothing in beta');
    assert.equal((await request(hosted, 'beta', 'POST', `/api/spaces/${sb}/comments/${id}?module=cmtnotes`, { cookie: beta, body: { text: 'x' } })).status, 404, 'alpha\'s thread id is not a thread in beta');
    const files = ['alpha', 'beta'].map((s) => path.join(hostDir, 'environments', s, 'comments', `space-${s === 'alpha' ? sa : sb}.json`));
    assert.ok(fs.existsSync(files[0]) && !fs.existsSync(files[1]), 'each environment keeps its own folder');
    assert.ok(!hosted.output().includes(SECRET), 'no comment text in the output');
  });
} catch (err) {
  failed += 1;
  console.error(`check-comments: the hosted part: ${err.stack || err.message}`);
  if (hosted) console.error(hosted.output());
} finally {
  if (hosted) await hosted.stop();
}

for (const d of [dataDir, hostDir, work]) fs.rmSync(d, { recursive: true, force: true });
if (failed) {
  console.error(`check-comments: ${failed} failed`);
  process.exit(1);
}
console.log(`check-comments: ${n} groups OK`);
