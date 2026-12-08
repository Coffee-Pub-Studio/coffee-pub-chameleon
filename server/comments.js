// Comments (documentation/plans/plan-comments.md, steps 1 and 2a): threads on any part of a module's content, kept by core so
// the rights, the limits, the notices and the erase cannot be bypassed by a page. A module opts in with `"comments": true` in
// its manifest (or `{ "parts": { ... } }`, below); the host draws the thread column (a later step) and the module only answers
// about its anchors. One file per space, DATA_DIR/comments/space-<space id>.json, one writer (this file), a whole-file write to
// a temporary file and a rename:
//
//   { "threads": { "<thread id>": {
//       id: "t-<10>", module, object: "<storage key in the module's data in that space>", anchor: <the module's own, opaque>,
//       quote, where, by, who, at, resolved: null | { by, who, at },
//       comments: [ { id: "c-<10>", by, who, at, text, mentions: [<person key>], rev, edited: null | <ms>, deleted: null | <ms> } ],
//       rev, detachedAt: null | <ms> } } }
//
// `detachedAt` is when the daily sweep first found the thread's object gone from the module's data; it goes back to null when
// the object returns (a Clear's Undo), and a thread whose object has been gone for 7 days is removed. Whether a block inside a
// board still exists is the module's business (its adapter shows such a thread as detached); core only knows storage keys.
//
// When an object is alive: the module holds its key in that space; or, for a module whose manifest names `parts`, any key of
// the part kind under it does. The parts are the module's `refs.produces[].parts` (server/object-parts.js): with a kind `board`
// (key `board:{id}`, parts `["block"]`) the object `board:<id>` is alive while the module holds a key that starts `block:<id>:`,
// record or none (a Whiteboard space drawn before boards has blocks `block:main:<id>` and no `board:main`), and a part
// `block:<id>:<rest>` is alive while that key is held. `"comments": true` is all the manifest says. The create check and the
// sweep use the one rule, objectAlive below.
//
// Agents (plan-agent-documents-whiteboard.md, decision 3 and "The contract", 7): with the Agent column's `comment` row an agent
// reads every thread of a module it may read, replies, resolves or reopens a thread it started, and edits its own comment; it
// never deletes a comment, never re-anchors a thread and never resolves another's. It starts a thread only through its
// module's action (the `comment` effect, server/action-effects.js, which calls agentStart below), so the module checks the
// anchor. Its comments carry `agent: true`, taken from its account and never from what is sent, and at most LIMITS.agentPerDay
// of them are added in a space in 24 hours, every agent's together. Its words are untrusted: the same plain-text rules as a
// person's, and the agent is never told of anything (readers never counts it).
//
// Text is plain: HTML tags taken out (server/object-format.js `plain`, the product's cleaner), control and invisible characters
// taken out, line breaks kept, at most 2,000 characters; pages draw it with the safe Markdown subset (host.util.markdown). The
// maps are made without a prototype and a stored `__proto__` key is skipped. Nothing here logs comment text.
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { plain } = require('./object-format');
const { word } = require('./words');
const { partKeysOf } = require('./object-parts');

const DAY_MS = 24 * 60 * 60 * 1000;
const LIMITS = Object.freeze({
  text: 2000, quote: 200, where: 80, anchorBytes: 1024, anchorDepth: 4, mentions: 20,
  perThread: 100, perObject: 200, perSpace: 5000, perMinute: 30, listMax: 500, bodyBytes: 8 * 1024,
  goneDays: 7, snippet: 120, parts: 8, agentPerDay: 50,
});
const SPACE_RE = /^[a-z0-9]{4,16}$/;
const MODULE_RE = /^[a-z][a-z0-9-]{1,31}$/;
const OBJECT_RE = /^[A-Za-z0-9_.:/-]{1,128}$/; // a storage key, as server/module-data.js takes one
const PERSON_RE = /^[a-z0-9]{4,40}$/;
const THREAD_RE = /^t-[a-z0-9]{10}$/;
const COMMENT_RE = /^c-[a-z0-9]{10}$/;
const KIND_RE = /^[a-z][a-z0-9-]{0,31}$/;
const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

class CommentError extends Error {
  constructor(message, status = 400, extra = null) {
    super(message);
    this.status = status;
    if (extra) this.extra = extra;
  }
}

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const clip = (s, n) => (typeof s === 'string' ? s.slice(0, n) : '');
const copy = (v) => JSON.parse(JSON.stringify(v));

// --- the rules ------------------------------------------------------------------------------------------------------

// A comment's words: { text } or { error }. Bounded before it is worked on (the body is at most 8 KB anyway).
function cleanText(raw) {
  if (typeof raw !== 'string') return { error: 'A comment needs some words.' };
  if (raw.length > LIMITS.text * 4) return { error: 'A comment can be at most 2,000 characters.' };
  const text = plain(raw.replace(/\r\n?/g, '\n'), Infinity, true);
  if (!text) return { error: 'A comment needs some words.' };
  if ([...text].length > LIMITS.text) return { error: 'A comment can be at most 2,000 characters.' };
  return { text };
}

// A one-line text (the quote, the where): plain, on one line, cut at `max`. Never refused: it only describes.
const cleanLine = (raw, max) => (typeof raw === 'string' ? [...plain(raw.slice(0, max * 4), Infinity, false)].slice(0, max).join('') : '');

// The module's anchor: plain JSON (objects, lists, text, numbers, true, false, null), at most 4 levels deep and 1 KB written
// out, no key that could reach a prototype. { anchor } or { error }.
function cleanAnchor(raw) {
  if (raw === undefined || raw === null) return { anchor: null };
  const bad = { error: 'A comment\'s place must be plain data of at most 1 KB.' };
  const ok = (v, depth) => {
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return true;
    if (typeof v === 'number') return Number.isFinite(v);
    if (depth >= LIMITS.anchorDepth || typeof v !== 'object') return false;
    if (Array.isArray(v)) return v.every((x) => ok(x, depth + 1));
    if (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null) return false;
    return Object.keys(v).every((k) => !UNSAFE_KEYS.has(k) && ok(v[k], depth + 1));
  };
  if (!ok(raw, 0)) return bad;
  const text = JSON.stringify(raw);
  if (Buffer.byteLength(text) > LIMITS.anchorBytes) return bad;
  return { anchor: JSON.parse(text) };
}

// The people mentioned, as keys: each a person key, once, at most 20. Who may be told is the caller's question (readers).
function cleanMentions(raw) {
  if (raw === undefined || raw === null) return { mentions: [] };
  if (!Array.isArray(raw) || raw.length > LIMITS.mentions) return { error: `A comment can mention at most ${LIMITS.mentions} people.` };
  const out = [];
  for (const k of raw) if (typeof k === 'string' && PERSON_RE.test(k) && !out.includes(k)) out.push(k);
  return { mentions: out };
}

// A manifest's `comments`: false (absent or false), or { parts } (true is { parts: {} }). `{ parts }` is the old form, read only
// until Whiteboard's manifest says `true` (what can be commented on now comes from `refs.produces`; then this goes, and
// the `parts` of the value with it). { value } or { error } (a sentence for module.json's refusal). `scope` the manifest's scopes: comments are a space's, so the module needs the space scope.
function cleanComments(raw, scope) {
  if (raw === undefined || raw === false || raw === null) return { value: false };
  let parts = {};
  if (raw !== true) {
    const shape = 'module.json: comments must be true, or { "parts": { "<object kind>": "<part kind>" } }';
    if (!isObject(raw) || Object.keys(raw).some((k) => k !== 'parts')) return { error: shape };
    const given = raw.parts === undefined ? {} : raw.parts;
    if (!isObject(given)) return { error: shape };
    const entries = Object.entries(given);
    if (entries.length > LIMITS.parts) return { error: `module.json: comments.parts names at most ${LIMITS.parts} kinds` };
    parts = Object.create(null);
    for (const [kind, part] of entries) {
      if (!KIND_RE.test(kind) || typeof part !== 'string' || !KIND_RE.test(part)) return { error: 'module.json: comments.parts maps an object kind to a part kind, each lower-case letters, digits and dashes' };
      parts[kind] = part;
    }
    parts = { ...parts };
  }
  if (!Array.isArray(scope) || !scope.includes('space')) return { error: 'module.json: comments needs the "space" scope' };
  return { value: { parts } };
}

// Whether `object` is alive in the module's data in that space: its key is held (a record, or a part's own key), or it is the
// object of a kind with `parts` (server/object-parts.js) and a part key under its id is held. `moduleData` is
// server/module-data.js's; `manifest.comments` is cleanComments' value; `manifest.refs` is cleanRefs'.
function objectAlive(moduleData, manifest, spaceId, object) {
  if (!manifest || !manifest.comments || typeof object !== 'string' || !OBJECT_RE.test(object) || !SPACE_RE.test(spaceId)) return false;
  const scopeKey = `space:${spaceId}`;
  const held = moduleData.load(manifest.id, scopeKey);
  if (held.has(object)) return true;
  if (partKeysOf(manifest, object, [...held.keys()]).length) return true;
  const m = /^([a-z][a-z0-9-]{0,31}):(.+)$/.exec(object);
  const part = m && manifest.comments.parts && Object.prototype.hasOwnProperty.call(manifest.comments.parts, m[1]) ? manifest.comments.parts[m[1]] : null;
  if (!part) return false;
  const prefix = `${part}:${m[2]}:`;
  for (const key of held.keys()) if (key.startsWith(prefix)) return true;
  return false;
}

// --- the stored shape, read back --------------------------------------------------------------------------------------

function readComment(c) {
  if (!isObject(c) || typeof c.id !== 'string' || !COMMENT_RE.test(c.id)) return null;
  const deleted = Number.isFinite(c.deleted) ? c.deleted : null;
  const text = deleted ? '' : cleanText(c.text).text;
  if (!deleted && !text) return null;
  return {
    id: c.id, by: clip(c.by, 40), who: clip(c.who, 100), at: Number.isFinite(c.at) ? c.at : 0, text,
    mentions: deleted ? [] : cleanMentions(Array.isArray(c.mentions) ? c.mentions.slice(0, LIMITS.mentions) : []).mentions || [],
    rev: Number.isInteger(c.rev) && c.rev > 0 ? c.rev : 1, edited: Number.isFinite(c.edited) ? c.edited : null, deleted,
    ...(c.agent === true ? { agent: true } : {}),
  };
}
function readThread(t, id) {
  if (!isObject(t) || t.id !== id || !THREAD_RE.test(id) || typeof t.module !== 'string' || !MODULE_RE.test(t.module) || typeof t.object !== 'string' || !OBJECT_RE.test(t.object)) return null;
  const comments = (Array.isArray(t.comments) ? t.comments : []).slice(0, LIMITS.perThread).map(readComment).filter(Boolean);
  if (!comments.length) return null;
  const anchor = cleanAnchor(t.anchor).anchor ?? null;
  const resolved = isObject(t.resolved) ? { by: clip(t.resolved.by, 40), who: clip(t.resolved.who, 100), at: Number.isFinite(t.resolved.at) ? t.resolved.at : 0, ...(t.resolved.agent === true ? { agent: true } : {}) } : null;
  return {
    id, module: t.module, object: t.object, anchor, quote: cleanLine(t.quote, LIMITS.quote), where: cleanLine(t.where, LIMITS.where),
    by: clip(t.by, 40), who: clip(t.who, 100), at: Number.isFinite(t.at) ? t.at : 0, resolved, comments,
    rev: Number.isInteger(t.rev) && t.rev > 0 ? t.rev : 1, detachedAt: Number.isFinite(t.detachedAt) ? t.detachedAt : null,
  };
}

// --- the store ------------------------------------------------------------------------------------------------------

class Comments extends EventEmitter {
  // `dir` DATA_DIR/comments. `now` the clock (a check moves it). `alive(spaceId, moduleId, object)`: true, false, or null when
  // it can't be told (the module is not on this server now): set by server/environment.js, used by the sweep.
  constructor(dir, { now = () => Date.now(), alive = () => null } = {}) {
    super();
    this.setMaxListeners(0);
    this.dir = dir;
    this.now = now;
    this.alive = alive;
    this.cache = new Map(); // space id -> Object.create(null) of thread id -> thread
    this.recent = new Map(); // "space|person" -> write times in the last minute
    this.timer = null;
    this.runIn = (fn) => fn();
    this.onSwept = null; // ({ removed, detached }) after a sweep that changed something: server/index.js logs counts only
  }

  file(spaceId) {
    return path.join(this.dir, `space-${spaceId}.json`);
  }

  load(spaceId) {
    if (!SPACE_RE.test(spaceId)) throw new CommentError('There is no such comment.', 404);
    let threads = this.cache.get(spaceId);
    if (threads) return threads;
    threads = Object.create(null);
    let raw = null;
    try {
      raw = JSON.parse(fs.readFileSync(this.file(spaceId), 'utf8'));
    } catch {
      // nothing yet, or a damaged file: no threads
    }
    let n = 0;
    for (const [id, t] of Object.entries(isObject(raw?.threads) ? raw.threads : {})) {
      if (UNSAFE_KEYS.has(id) || n >= LIMITS.perSpace) continue;
      const kept = readThread(t, id);
      if (kept) { threads[id] = kept; n += 1; }
    }
    this.cache.set(spaceId, threads);
    return threads;
  }

  // Replace a space's threads and write them; the old ones come back when the write fails.
  commit(spaceId, next) {
    const before = this.cache.get(spaceId);
    this.cache.set(spaceId, next);
    try {
      const file = this.file(spaceId);
      if (!Object.keys(next).length) {
        fs.rmSync(file, { force: true });
      } else {
        fs.mkdirSync(this.dir, { recursive: true });
        const tmp = `${file}.tmp`;
        fs.writeFileSync(tmp, `${JSON.stringify({ threads: next })}\n`);
        fs.renameSync(tmp, file);
      }
    } catch (err) {
      if (before) this.cache.set(spaceId, before);
      else this.cache.delete(spaceId);
      throw err;
    }
  }

  // One thread changed (or gone, `thread` null): written, then told.
  put(spaceId, id, thread, op) {
    const threads = this.load(spaceId);
    const next = Object.assign(Object.create(null), threads);
    const before = threads[id];
    if (thread) next[id] = thread;
    else delete next[id];
    this.commit(spaceId, next);
    const shown = thread ? copy(thread) : { id, module: before.module, object: before.object };
    this.emit('change', { spaceId, module: shown.module, op, thread: shown });
    return thread ? copy(thread) : null;
  }

  newId(prefix, taken) {
    for (let tries = 0; tries < 50; tries += 1) {
      let id = `${prefix}-`;
      for (const b of crypto.randomBytes(10)) id += ID_CHARS[b % ID_CHARS.length];
      if (!taken(id)) return id;
    }
    throw new CommentError('The comment could not be saved. Try again.', 500);
  }

  // A person's writes in a space: at most 30 a minute. null, or the seconds to wait.
  take(spaceId, userKey) {
    const k = `${spaceId}|${userKey}`;
    const now = this.now();
    const times = (this.recent.get(k) || []).filter((t) => now - t < 60000);
    if (times.length >= LIMITS.perMinute) {
      this.recent.set(k, times);
      return Math.max(1, Math.ceil((times[0] + 60000 - now) / 1000));
    }
    times.push(now);
    this.recent.set(k, times);
    if (this.recent.size > 5000) for (const [key, list] of this.recent) if (!list.some((t) => now - t < 60000)) this.recent.delete(key);
    return null;
  }

  // When agents added the comments still in a space in the last 24 hours, oldest first: the space's daily bound on agent
  // comments (LIMITS.agentPerDay) counts these, every agent's together. A comment taken out (an Undo, a delete) no longer counts.
  agentTimes(spaceId) {
    const since = this.now() - DAY_MS;
    const out = [];
    for (const t of Object.values(this.load(spaceId))) for (const c of t.comments) if (c.agent === true && !c.deleted && c.at > since) out.push(c.at);
    return out.sort((a, b) => a - b);
  }

  // --- reading

  get(spaceId, id) {
    if (typeof id !== 'string' || !THREAD_RE.test(id)) return null;
    const t = this.load(spaceId)[id];
    return t ? copy(t) : null;
  }

  // The threads on one object, oldest first.
  threadsOf(spaceId, moduleId, object) {
    return Object.values(this.load(spaceId)).filter((t) => t.module === moduleId && t.object === object).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).map(copy);
  }

  // Every thread of a module in the space, without the words: { threads: [{ id, object, resolved, count, at }], more }.
  summaries(spaceId, moduleId) {
    const all = Object.values(this.load(spaceId)).filter((t) => t.module === moduleId).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
    return {
      threads: all.slice(0, LIMITS.listMax).map((t) => ({ id: t.id, object: t.object, resolved: Boolean(t.resolved), count: t.comments.filter((c) => !c.deleted).length, at: t.at })),
      more: all.length > LIMITS.listMax,
    };
  }

  // --- writing (the caller has checked the rights, the object and the mentions)

  // `agent`: the writer is an agent account (the caller reads it from the account, never from a request).
  create(spaceId, { module, object, anchor, quote, where, text, mentions, by, who, agent = false }) {
    const threads = this.load(spaceId);
    const all = Object.values(threads);
    if (all.length >= LIMITS.perSpace) throw new CommentError(`This place already holds ${LIMITS.perSpace.toLocaleString('en')} threads. Delete some first.`, 413);
    if (all.filter((t) => t.module === module && t.object === object).length >= LIMITS.perObject) throw new CommentError(`This already has ${LIMITS.perObject} threads. Delete some first.`, 413);
    const at = this.now();
    const id = this.newId('t', (x) => Boolean(threads[x]));
    const comment = { id: this.newId('c', () => false), by, who: clip(who, 100), at, text, mentions, rev: 1, edited: null, deleted: null, ...(agent ? { agent: true } : {}) };
    const thread = { id, module, object, anchor, quote, where, by, who: clip(who, 100), at, resolved: null, comments: [comment], rev: 1, detachedAt: null };
    return { thread: this.put(spaceId, id, thread, 'added'), comment: copy(comment) };
  }

  reply(spaceId, id, { text, mentions, by, who, agent = false }) {
    const t = this.load(spaceId)[id];
    if (!t) throw new CommentError('There is no such comment.', 404);
    if (t.comments.length >= LIMITS.perThread) throw new CommentError('This thread is full. Start a new one.', 413);
    const at = this.now();
    const comment = { id: this.newId('c', (x) => t.comments.some((c) => c.id === x)), by, who: clip(who, 100), at, text, mentions, rev: 1, edited: null, deleted: null, ...(agent ? { agent: true } : {}) };
    const earlier = [...new Set(t.comments.map((c) => c.by))];
    const thread = { ...copy(t), comments: [...copy(t.comments), comment], rev: t.rev + 1 };
    return { thread: this.put(spaceId, id, thread, 'changed'), comment: copy(comment), earlier };
  }

  // Resolve (true) or reopen (false). { thread, changed, earlier }: a thread already so is answered unchanged and not told.
  setResolved(spaceId, id, resolved, { by, who, agent = false }) {
    const t = this.load(spaceId)[id];
    if (!t) throw new CommentError('There is no such comment.', 404);
    const earlier = [...new Set(t.comments.map((c) => c.by))];
    if (Boolean(t.resolved) === resolved) return { thread: copy(t), changed: false, earlier };
    const thread = { ...copy(t), resolved: resolved ? { by, who: clip(who, 100), at: this.now(), ...(agent ? { agent: true } : {}) } : null, rev: t.rev + 1 };
    return { thread: this.put(spaceId, id, thread, 'changed'), changed: true, earlier };
  }

  // The module found its words again: a fresher anchor and quote.
  reanchor(spaceId, id, { anchor, quote }) {
    const t = this.load(spaceId)[id];
    if (!t) throw new CommentError('There is no such comment.', 404);
    if (JSON.stringify(t.anchor) === JSON.stringify(anchor) && t.quote === quote) return copy(t);
    return this.put(spaceId, id, { ...copy(t), anchor, quote, rev: t.rev + 1 }, 'changed');
  }

  // Its author's edit, compare-and-set on the comment's rev. { thread, comment, added } (added: mentions new in this edit).
  edit(spaceId, id, commentId, { text, mentions, rev, by }) {
    const t = this.load(spaceId)[id];
    const at = t && typeof commentId === 'string' && COMMENT_RE.test(commentId) ? t.comments.findIndex((c) => c.id === commentId && !c.deleted) : -1;
    if (at < 0) throw new CommentError('There is no such comment.', 404);
    const c = t.comments[at];
    if (c.by !== by) throw new CommentError('Only its writer can edit a comment.', 403);
    if (rev !== c.rev) throw new CommentError('Someone changed this comment. Here is the newer text.', 409, { current: copy(c) });
    if (c.text === text && JSON.stringify(c.mentions) === JSON.stringify(mentions)) return { thread: copy(t), comment: copy(c), added: [] };
    const next = { ...copy(c), text, mentions, rev: c.rev + 1, edited: this.now() };
    const comments = copy(t.comments);
    comments[at] = next;
    const thread = this.put(spaceId, id, { ...copy(t), comments, rev: t.rev + 1 }, 'changed');
    return { thread, comment: copy(next), added: mentions.filter((k) => !c.mentions.includes(k)) };
  }

  // The comment, for the caller to decide who may delete it; null when it is not there (or already a "Comment deleted.").
  comment(spaceId, id, commentId) {
    const t = typeof id === 'string' && THREAD_RE.test(id) ? this.load(spaceId)[id] : null;
    const c = t && typeof commentId === 'string' && COMMENT_RE.test(commentId) ? t.comments.find((x) => x.id === commentId && !x.deleted) : null;
    return c ? copy(c) : null;
  }

  // Delete one comment: the first of a thread with replies leaves "Comment deleted." in its place (`deleted` set, no words);
  // a reply goes; the last words of a thread take the thread. Answers the thread, or null when it went.
  removeComment(spaceId, id, commentId) {
    const t = this.load(spaceId)[id];
    const at = t ? t.comments.findIndex((c) => c.id === commentId && !c.deleted) : -1;
    if (at < 0) throw new CommentError('There is no such comment.', 404);
    let comments = copy(t.comments);
    if (at === 0 && comments.length > 1) comments[0] = { ...comments[0], text: '', mentions: [], deleted: this.now() };
    else comments.splice(at, 1);
    if (!comments.some((c) => !c.deleted)) comments = [];
    if (!comments.length) return this.put(spaceId, id, null, 'removed');
    return this.put(spaceId, id, { ...copy(t), comments, rev: t.rev + 1 }, 'changed');
  }

  removeThread(spaceId, id) {
    if (!this.load(spaceId)[id]) throw new CommentError('There is no such comment.', 404);
    this.put(spaceId, id, null, 'removed');
  }

  // --- going with their space, their module, their object

  // A deleted space (server/space-erase.js): its file goes. Answers how many threads went.
  forgetSpace(spaceId) {
    if (!SPACE_RE.test(spaceId)) return 0;
    const n = Object.keys(this.load(spaceId)).length;
    fs.rmSync(this.file(spaceId), { force: true });
    fs.rmSync(`${this.file(spaceId)}.tmp`, { force: true });
    this.cache.delete(spaceId);
    return n;
  }

  spaceIds() {
    let names = [];
    try { names = fs.readdirSync(this.dir); } catch { /* none yet */ }
    const ids = new Set(names.map((f) => /^space-([a-z0-9]{4,16})\.json$/.exec(f)?.[1]).filter(Boolean));
    for (const id of this.cache.keys()) ids.add(id);
    return [...ids];
  }

  // A module uninstalled without its data: its threads go in every space. Answers how many went (not told: the module is gone).
  dropModule(moduleId) {
    let n = 0;
    for (const spaceId of this.spaceIds()) {
      const threads = this.load(spaceId);
      const gone = Object.values(threads).filter((t) => t.module === moduleId);
      if (!gone.length) continue;
      const next = Object.create(null);
      for (const t of Object.values(threads)) if (t.module !== moduleId) next[t.id] = t;
      this.commit(spaceId, next);
      n += gone.length;
    }
    return n;
  }

  // The daily look (plan-comments.md, "When the object goes"): a thread whose object is gone is marked with when that was first
  // seen; marked 7 days ago and still gone, it is removed; back again, the mark goes. A module this server can't ask now
  // (`alive` answers null) is left as it is. Answers { removed, detached, back }.
  sweep() {
    const now = this.now();
    const out = { removed: 0, detached: 0, back: 0 };
    for (const spaceId of this.spaceIds()) {
      const threads = this.load(spaceId);
      let changed = false;
      const next = Object.assign(Object.create(null), threads);
      const told = [];
      for (const t of Object.values(threads)) {
        const alive = this.alive(spaceId, t.module, t.object);
        if (alive === null || alive === undefined) continue;
        if (alive && t.detachedAt !== null) {
          next[t.id] = { ...t, detachedAt: null, rev: t.rev + 1 };
          told.push(['changed', next[t.id]]);
          out.back += 1;
          changed = true;
        } else if (!alive && t.detachedAt === null) {
          next[t.id] = { ...t, detachedAt: now, rev: t.rev + 1 };
          told.push(['changed', next[t.id]]);
          out.detached += 1;
          changed = true;
        } else if (!alive && now - t.detachedAt >= LIMITS.goneDays * DAY_MS) {
          delete next[t.id];
          told.push(['removed', { id: t.id, module: t.module, object: t.object }]);
          out.removed += 1;
          changed = true;
        }
      }
      if (!changed) continue;
      this.commit(spaceId, next);
      for (const [op, thread] of told) this.emit('change', { spaceId, module: thread.module, op, thread: copy(thread) });
    }
    return out;
  }

  safeSweep() {
    try {
      this.runIn(() => {
        const r = this.sweep();
        if ((r.removed || r.detached || r.back) && typeof this.onSwept === 'function') this.onSwept(r);
      });
    } catch (err) {
      console.error(`The comments sweep could not run: ${err.message}`);
    }
  }

  // Once now, then once a day.
  start(intervalMs = DAY_MS) {
    if (this.timer) return;
    this.timer = setInterval(() => this.safeSweep(), intervalMs);
    this.timer.unref?.();
    this.safeSweep();
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }
}

// --- the routes -----------------------------------------------------------------------------------------------------
//
// Signed in only, never a guest, never the access key. `:id` is the space; `module` names the module (in the body to start a
// thread, as ?module= everywhere else), so a person who may not read that module is refused before anything is said of a
// thread. Each needs the module to say `"comments"`, to be on in the space for this person, and its `read` right; writes need
// the Roles permission `comment` too. Deleting someone else's comment, or a whole thread, or moving the pin of a thread someone
// else started, takes `manageComments`.
//
// An agent's token reaches only the read, the reply, the resolve and the edit (server/agent-routes.js, each needing the Agent
// column's `comment` row), with the agent's own checks here: it starts no thread by a route, re-anchors nothing, resolves or
// reopens only a thread it started, edits only its own comment and deletes nothing (403 with the sentence, whatever the gate
// lets on). What it writes is stored with `agent: true` from its account; whatever a body says of a writer is never read.
//
// deps (server/index.js):
//   comments                the store (this environment's)
//   access(req, res, moduleId, need)   -> { user, space, manifest, perms } or null after sending the refusal; need 'read' | 'write'
//   alive(manifest, spaceId, object)   -> whether the object is in the module's data there (objectAlive)
//   readers(manifest, spaceId, keys)   -> the keys of those who may read the module there (never a guest or an agent)
//   notify(manifest, spaceId, keys, note, by)   -> stores and tells a notice (moduleHooks.put)
//   shownName(manifest)     the module's name as this environment shows it
//   noteActivity(moduleId, what, by, scope)
//   tooLarge(req)           the server log's line for a body over its limit
//   nameOf(user)            how a writer is named in a notice ("Claude (agent)" for an agent); the display name when not given
//   canRead(manifest, perms)   whether those permissions hold the module's read right (an agent's start, agentStart)
//   agentWrote({ user, space, manifest, thread, comment, request? })   an agent added a comment: the review list's record
//
// Answers the agents' helpers: agentStart (the runner's `comment` effect), agentCommentThere and agentTakeBack (the review
// list's line and its Undo).
const AGENT_SAY = Object.freeze({
  anchor: 'An agent can only resolve or reopen a thread.',
  resolve: 'An agent can resolve or reopen only a thread it started.',
  remove: 'An agent never deletes a comment.',
  gone: 'That comment was deleted already.',
});
const agentStartSay = () => `An agent starts a thread through its ${word('module')}'s comment action.`;
const agentCapSay = () => `Agents have added as many comments as they may in this ${word('space')} today.`;

function mountComments(app, deps) {
  const { comments, access, alive, readers, notify, shownName, noteActivity } = deps;
  const tooLarge = typeof deps.tooLarge === 'function' ? deps.tooLarge : () => {};
  const nameOf = typeof deps.nameOf === 'function' ? deps.nameOf : (user) => user.displayName;
  const canRead = typeof deps.canRead === 'function' ? deps.canRead : () => false;
  const agentWrote = typeof deps.agentWrote === 'function' ? deps.agentWrote : () => {};
  const isAgent = (ctx) => Boolean(ctx.user && ctx.user.agent === true);

  const send = (res, err) => {
    if (err instanceof CommentError) return res.status(err.status).json({ error: err.message, ...(err.extra || {}) });
    throw err;
  };
  const bodyOf = (req) => (isObject(req.body) ? req.body : {});
  const bodyOk = (req, res) => {
    if (req.rawBody && req.rawBody.length > LIMITS.bodyBytes) {
      tooLarge(req);
      res.status(413).json({ error: 'That is too big to be a comment.' });
      return false;
    }
    return true;
  };
  const limited = (ctx, res) => {
    const wait = comments.take(ctx.space.id, ctx.user.key);
    if (wait === null) return false;
    res.status(429).set('Retry-After', String(wait)).json({ error: `You are commenting too fast. Wait ${wait} ${wait === 1 ? 'second' : 'seconds'}.` });
    return true;
  };
  // The space's daily bound on agents' comments: null, or the seconds until the oldest of the day's leaves it.
  const agentWait = (spaceId) => {
    const times = comments.agentTimes(spaceId);
    if (times.length < LIMITS.agentPerDay) return null;
    return Math.max(1, Math.ceil((times[times.length - LIMITS.agentPerDay] + DAY_MS - comments.now()) / 1000));
  };
  const agentCapped = (ctx, res) => {
    if (!isAgent(ctx)) return false;
    const wait = agentWait(ctx.space.id);
    if (wait === null) return false;
    res.status(429).set('Retry-After', String(wait)).json({ error: agentCapSay() });
    return true;
  };
  const words = (req, res) => {
    const t = cleanText(bodyOf(req).text);
    if (t.error) return void res.status(400).json({ error: t.error });
    const m = cleanMentions(bodyOf(req).mentions);
    if (m.error) return void res.status(400).json({ error: m.error });
    return { text: t.text, mentions: m.mentions };
  };
  // Mentions kept only for people who may read the module there, dropped silently otherwise.
  const keptMentions = (ctx, mentions) => {
    const ok = new Set(readers(ctx.manifest, ctx.space.id, mentions));
    return mentions.filter((k) => ok.has(k));
  };
  const snippet = (text) => {
    const one = text.replace(/\s+/g, ' ').trim();
    return [...one].length > LIMITS.snippet ? `${[...one].slice(0, LIMITS.snippet - 1).join('')}…` : one;
  };
  const whereOf = (ctx, thread) => thread.where || shownName(ctx.manifest);
  const about = (thread) => ({ kind: 'comment', module: thread.module, object: thread.object, thread: thread.id });
  // Who is told (plan-comments.md, "Mentions and who is told"): the people mentioned, each their own notice; the earlier
  // writers of the thread on a reply or a resolve, one notice per thread while unread. Never the writer; only readers (so
  // never an agent). An agent's comment tells people as a person's does (plan-agent-documents-whiteboard.md, decision 5),
  // named as an agent ("Claude (agent) mentioned you").
  const tell = (ctx, thread, { mentioned = [], earlier = [], kind, text = '' }) => {
    const me = ctx.user.key;
    const name = nameOf(ctx.user);
    const place = whereOf(ctx, thread);
    const toMention = readers(ctx.manifest, ctx.space.id, mentioned.filter((k) => k !== me));
    if (toMention.length) notify(ctx.manifest, ctx.space.id, toMention, { title: `${name} mentioned you`, body: `In ${place}: ${snippet(text)}`, about: about(thread) }, me);
    const rest = readers(ctx.manifest, ctx.space.id, earlier.filter((k) => k !== me && !toMention.includes(k)));
    if (!rest.length || !kind) return;
    if (kind === 'reply') {
      notify(ctx.manifest, ctx.space.id, rest, { title: (count) => (count > 1 ? `${count} new replies` : `${name} replied`), body: `In ${place}: ${snippet(text)}`, about: about(thread), group: thread.id }, me);
    } else if (kind === 'resolve') {
      notify(ctx.manifest, ctx.space.id, rest, { title: () => `${name} resolved a thread`, body: `In ${place}${thread.quote ? `: ${snippet(thread.quote)}` : ''}`, about: about(thread), group: thread.id }, me);
    }
  };
  const threadId = (req, res) => {
    if (typeof req.params.thread === 'string' && THREAD_RE.test(req.params.thread)) return req.params.thread;
    res.status(404).json({ error: 'There is no such comment.' });
    return null;
  };
  // The thread, when it is this module's in this space; else the 404.
  const threadOf = (ctx, id, res) => {
    const t = comments.get(ctx.space.id, id);
    if (t && t.module === ctx.manifest.id) return t;
    res.status(404).json({ error: 'There is no such comment.' });
    return null;
  };
  // The comment just added: the last of the thread.
  const lastOf = (thread) => thread.comments[thread.comments.length - 1];

  app.get('/api/spaces/:id/comments', (req, res) => {
    const ctx = access(req, res, req.query.module, 'read');
    if (!ctx) return;
    const object = req.query.object;
    if (object === undefined) return res.json(comments.summaries(ctx.space.id, ctx.manifest.id));
    if (typeof object !== 'string' || !OBJECT_RE.test(object)) return res.status(400).json({ error: `Name the ${word('object')} the comments are on.` });
    res.json({ threads: comments.threadsOf(ctx.space.id, ctx.manifest.id, object) });
  });

  app.post('/api/spaces/:id/comments', (req, res) => {
    if (!bodyOk(req, res)) return;
    const b = bodyOf(req);
    const ctx = access(req, res, b.module, 'write');
    if (!ctx) return;
    if (isAgent(ctx)) return res.status(403).json({ error: agentStartSay() });
    if (typeof b.object !== 'string' || !OBJECT_RE.test(b.object)) return res.status(400).json({ error: `Name the ${word('object')} the comment is on.` });
    const w = words(req, res);
    if (!w) return;
    const a = cleanAnchor(b.anchor);
    if (a.error) return res.status(400).json({ error: a.error });
    if (!alive(ctx.manifest, ctx.space.id, b.object)) return res.status(404).json({ error: 'What this comment is on is not there.' });
    if (limited(ctx, res)) return;
    try {
      const mentions = keptMentions(ctx, w.mentions);
      const { thread } = comments.create(ctx.space.id, {
        module: ctx.manifest.id, object: b.object, anchor: a.anchor, quote: cleanLine(b.quote, LIMITS.quote), where: cleanLine(b.where, LIMITS.where),
        text: w.text, mentions, by: ctx.user.key, who: ctx.user.displayName,
      });
      tell(ctx, thread, { mentioned: mentions, text: w.text });
      res.status(201).json({ thread });
    } catch (err) {
      send(res, err);
    }
  });

  app.post('/api/spaces/:id/comments/:thread', (req, res) => {
    if (!bodyOk(req, res)) return;
    const ctx = access(req, res, req.query.module, 'write');
    if (!ctx) return;
    const id = threadId(req, res);
    if (!id || !threadOf(ctx, id, res)) return;
    const w = words(req, res);
    if (!w) return;
    if (agentCapped(ctx, res)) return;
    if (limited(ctx, res)) return;
    try {
      const mentions = keptMentions(ctx, w.mentions);
      const agent = isAgent(ctx);
      const { thread, earlier } = comments.reply(ctx.space.id, id, { text: w.text, mentions, by: ctx.user.key, who: ctx.user.displayName, agent });
      if (agent) agentWrote({ user: ctx.user, space: ctx.space, manifest: ctx.manifest, thread, comment: lastOf(thread) });
      tell(ctx, thread, { mentioned: mentions, earlier, kind: 'reply', text: w.text });
      res.status(201).json({ thread });
    } catch (err) {
      send(res, err);
    }
  });

  app.patch('/api/spaces/:id/comments/:thread', (req, res) => {
    if (!bodyOk(req, res)) return;
    const ctx = access(req, res, req.query.module, 'write');
    if (!ctx) return;
    const id = threadId(req, res);
    const t = id ? threadOf(ctx, id, res) : null;
    if (!t) return;
    const b = bodyOf(req);
    const resolving = b.resolved !== undefined;
    const moving = b.anchor !== undefined || b.quote !== undefined;
    const agent = isAgent(ctx);
    if (agent && moving) return res.status(403).json({ error: AGENT_SAY.anchor });
    if (agent && t.by !== ctx.user.key) return res.status(403).json({ error: AGENT_SAY.resolve });
    // A pin is what the thread is about: only its starter moves it, or someone with `manageComments` (#1570).
    if (moving && t.by !== ctx.user.key && !ctx.perms.manageComments) return res.status(403).json({ error: 'You can\'t move other people\'s comments.' });
    if (resolving === moving || (resolving && typeof b.resolved !== 'boolean')) return res.status(400).json({ error: 'Send resolved as true or false, or a new anchor and quote.' });
    let anchor = null;
    if (moving) {
      const a = cleanAnchor(b.anchor);
      if (a.error) return res.status(400).json({ error: a.error });
      anchor = a.anchor;
    }
    if (limited(ctx, res)) return;
    try {
      if (moving) return res.json({ thread: comments.reanchor(ctx.space.id, id, { anchor, quote: cleanLine(b.quote, LIMITS.quote) }) });
      const { thread, changed, earlier } = comments.setResolved(ctx.space.id, id, b.resolved, { by: ctx.user.key, who: ctx.user.displayName, agent });
      if (changed && b.resolved) tell(ctx, thread, { earlier, kind: 'resolve' });
      res.json({ thread });
    } catch (err) {
      send(res, err);
    }
  });

  app.patch('/api/spaces/:id/comments/:thread/:comment', (req, res) => {
    if (!bodyOk(req, res)) return;
    const ctx = access(req, res, req.query.module, 'write');
    if (!ctx) return;
    const id = threadId(req, res);
    if (!id || !threadOf(ctx, id, res)) return;
    const w = words(req, res);
    if (!w) return;
    const rev = bodyOf(req).rev;
    if (!Number.isInteger(rev)) return res.status(400).json({ error: 'Send the rev of the comment you changed.' });
    if (limited(ctx, res)) return;
    try {
      const mentions = keptMentions(ctx, w.mentions);
      // Only its writer edits a comment (the store's 403), an agent too: its own and nobody else's.
      const { thread, added } = comments.edit(ctx.space.id, id, req.params.comment, { text: w.text, mentions, rev, by: ctx.user.key });
      if (added.length) tell(ctx, thread, { mentioned: added, text: w.text });
      res.json({ thread });
    } catch (err) {
      send(res, err);
    }
  });

  app.delete('/api/spaces/:id/comments/:thread/:comment', (req, res) => {
    const ctx = access(req, res, req.query.module, 'read');
    if (!ctx) return;
    if (isAgent(ctx)) return res.status(403).json({ error: AGENT_SAY.remove });
    const id = threadId(req, res);
    if (!id || !threadOf(ctx, id, res)) return;
    const c = comments.comment(ctx.space.id, id, req.params.comment);
    if (!c) return res.status(404).json({ error: 'There is no such comment.' });
    const own = c.by === ctx.user.key;
    if (own ? !ctx.perms.comment : !ctx.perms.manageComments) return res.status(403).json({ error: own ? 'You can\'t comment here.' : 'You can\'t delete other people\'s comments.' });
    if (limited(ctx, res)) return;
    try {
      const thread = comments.removeComment(ctx.space.id, id, c.id);
      if (!own) noteActivity(ctx.manifest.id, 'deleted someone\'s comment', ctx.user.key, `space:${ctx.space.id}`);
      res.json({ thread });
    } catch (err) {
      send(res, err);
    }
  });

  app.delete('/api/spaces/:id/comments/:thread', (req, res) => {
    const ctx = access(req, res, req.query.module, 'read');
    if (!ctx) return;
    if (isAgent(ctx)) return res.status(403).json({ error: AGENT_SAY.remove });
    if (!ctx.perms.manageComments) return res.status(403).json({ error: 'You can\'t delete threads here.' });
    const id = threadId(req, res);
    if (!id || !threadOf(ctx, id, res)) return;
    if (limited(ctx, res)) return;
    try {
      comments.removeThread(ctx.space.id, id);
      noteActivity(ctx.manifest.id, 'deleted a comment thread', ctx.user.key, `space:${ctx.space.id}`);
      res.status(204).end();
    } catch (err) {
      send(res, err);
    }
  });

  // --- the agents' helpers ---------------------------------------------------------------------------------------------

  // A thread an agent's request starts (the runner's `comment` effect, server/action-effects.js), as the agent `user` (an agent
  // account; its key, name and the `agent` mark come from it), in `space`, for the module `manifest` (which says `"comments"`:
  // the runner checked), with `perms` the agent's permissions there. `spec` is the effect as effectsOf checked its shape:
  // { object, text, anchor?, quote?, where?, mentions? }. The same rules as a person's start, the agent's own on top: the
  // Agent column's `comment` row, the module's read right, the object alive (its key, or a part under it), the store's 30 a
  // minute and the space's 50 agent comments a day. Answers { refusal: { status, error } } with nothing stored, or
  // { thread, comment, undo(), tell() }: the thread is stored and nobody is told yet; `undo` takes it out again (a later part of
  // the request was refused), `tell` sends the mentions' notices once the whole request stood.
  function agentStart({ user, space, manifest, perms, spec }) {
    const refuse = (status, error) => ({ refusal: { status, error } });
    if (!user || user.agent !== true) return refuse(403, COMMENT_SEE_SAY);
    const ctx = { user, space, manifest, perms };
    if (!manifest.comments) return refuse(403, `That ${word('module')} does not use comments.`);
    if (!canRead(manifest, perms)) return refuse(403, COMMENT_SEE_SAY);
    if (!perms.comment) return refuse(403, COMMENT_WRITE_SAY);
    if (typeof spec.object !== 'string' || !OBJECT_RE.test(spec.object)) return refuse(400, `Name the ${word('object')} the comment is on.`);
    const t = cleanText(spec.text);
    if (t.error) return refuse(400, t.error);
    const m = cleanMentions(spec.mentions);
    if (m.error) return refuse(400, m.error);
    const a = cleanAnchor(spec.anchor);
    if (a.error) return refuse(400, a.error);
    if (!alive(manifest, space.id, spec.object)) return refuse(404, 'What this comment is on is not there.');
    if (agentWait(space.id) !== null) return refuse(429, agentCapSay());
    const wait = comments.take(space.id, user.key);
    if (wait !== null) return refuse(429, `You may comment again in ${wait} ${wait === 1 ? 'second' : 'seconds'}.`);
    let thread;
    const mentions = keptMentions(ctx, m.mentions);
    try {
      ({ thread } = comments.create(space.id, {
        module: manifest.id, object: spec.object, anchor: a.anchor, quote: cleanLine(spec.quote, LIMITS.quote), where: cleanLine(spec.where, LIMITS.where),
        text: t.text, mentions, by: user.key, who: user.displayName, agent: true,
      }));
    } catch (err) {
      if (err instanceof CommentError) return refuse(err.status, err.message);
      throw err;
    }
    return {
      thread,
      comment: thread.comments[0],
      undo: () => { if (comments.get(space.id, thread.id)) comments.removeThread(space.id, thread.id); },
      tell: () => tell(ctx, thread, { mentioned: mentions, text: t.text }),
    };
  }

  // Whether the agent's comment is still there (the review list's line): the comment in that thread, not deleted, written by
  // that agent.
  function agentCommentThere(spaceId, threadId, commentId, agentKey) {
    const c = comments.comment(spaceId, threadId, commentId);
    return Boolean(c && c.by === agentKey && c.agent === true);
  }

  // The review list's Undo of an agent's comment: it is taken out as its writer's delete takes it out (the first of a thread
  // with replies leaves "Comment deleted."). Answers null, or { status, error } when it is gone already.
  function agentTakeBack(spaceId, threadId, commentId, agentKey) {
    if (!agentCommentThere(spaceId, threadId, commentId, agentKey)) return { status: 409, error: AGENT_SAY.gone };
    comments.removeComment(spaceId, threadId, commentId);
    return null;
  }

  return { agentStart, agentCommentThere, agentTakeBack };
}
const COMMENT_SEE_SAY = "You can't see comments here.";
const COMMENT_WRITE_SAY = "You can't comment here.";

module.exports = { Comments, CommentError, mountComments, cleanText, cleanAnchor, cleanMentions, cleanComments, cleanLine, objectAlive, LIMITS, THREAD_RE, COMMENT_RE, DAY_MS, AGENT_SAY, agentCapSay };
