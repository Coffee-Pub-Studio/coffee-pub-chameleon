'use strict';

// What agents did, and how much more they may do (documentation/plans/plan-agent-access.md, "Limits" and "The log").
// One environment's own, in DATA_DIR/agent-log/: a folder per agent (its key) and a file per (UTC) day in it,
// agent-log/<agent key>/<YYYY-MM-DD>.jsonl, one line a call,
// { at, agent, token, method, route, space, module, action, request, message, status, address, kind }:
//   token   the token's id (server/tokens.js), never the token;
//   route   the gate's route pattern ("/api/spaces/:id/action"), never the path asked for, so no key or token in an
//           address lands here, whatever the method or how the call went (a 401 and a 429 too). A path that is none of the
//           gate's routes (a refused call) is written as its fixed shape (refusedRoute below): each segment kept only when a
//           registered route of the app has that word at that place, else ":x", never a query;
//   module  the id of the module the call is for (a data or context read: the route's :id; an action: the part before the
//           colon), only when it is a safe id (^[a-z0-9-]{1,40}$) that is an installed module's; else null;
//   kind    "read" or "write", what the call counted against; null for a line that counted against nothing;
//   message a Chat post's message id, or how many messages a Chat read carried (a number); else null. Never text.
//   change  a set-up agent's change (plan-admin-agent.md, "The log"): "made", or what a change to a space it made touched,
//           of "renamed", "described" and "icon", joined by commas ("renamed,icon"), or an ask about a person ("ask:add",
//           "ask:remove", "ask:moderator", alone); else null. Never a name, a description or who the ask is about.
//           An ordinary agent's delete ask is "ask:delete" (plan-agent-edit-delete.md, "The contract", 3), with
//   ask     the ask's id (16 hex characters), so its page can say how the ask went; on no other line. Never the object, its
//           title or the agent's reason.
//   file    a file the agent added to a space's Vault (plan-agent-vault.md, "The log"): the file's id (24 hex characters),
//   size    and its size in bytes, on that call's own line only. Never the file's name or its bytes.
//   event   a sign-in connection's start or end (server/oauth.js, plan-mcp-oauth.md): "connected" (an owner allowed an app),
//           "ended" (an owner revoked it, made a token, or connected the agent again) or "reused" (an old code or refresh
//           token was used again, so it ended); on no other line. With it, `app` (the name the app gave, plain text, at most 60
//           characters) and `by` (the key of the person who allowed or ended it; null for "reused"). Never a token or a code.
// Never a request's body, a chat message's text or an object's content. A day's file older than 30 days is deleted on
// start and once a day after; nothing is ever rewritten.
//
// What a call over a limit (429) or with a token that is the agent's but no longer good (401: turned off, past its end,
// Agents off) leaves: not a line each, but one line a minute per agent and status, the first such call of that minute
// (note). So every file is bounded by the code's bound on the limits (AGENT_LIMIT_BOUND: at most 15,000 reads and 1,500
// writes a day, whatever the environment or an owner says), and 1,440 lines a day for each of the two notes; at the
// longest lines the gate writes that is under the 8 MB a day's file is read back from (MAX_READ in server/server-log.js;
// tools/check-agent-limits.mjs measures it). Each read of the log is of one agent's files only.
//
// Beside an agent's days, whose.json says whose they are ({ person } or { kind: 'setup' }: keys only), written with its first line
// and gone with its last day. A person's agents share one day's count (plan-agent-owners.md), so after a restart it is read from
// every one of theirs that has a day here, the deleted ones too; and an owner can still read a deleted agent's log.
//
// The limits, per agent (plan-agent-limits.md): its own numbers if an owner set them (`limits` on its user record), else
// the server's defaults (AGENT_READS_PER_MINUTE, AGENT_READS_PER_DAY, AGENT_WRITES_PER_MINUTE, AGENT_WRITES_PER_DAY;
// unset, 60 reads and 20 writes a minute, 3,000 reads and 300 writes a day), each held to the server's ceiling
// (AGENT_MAX_*; unset, the default) and per minute to per day: agentLimitsOf. The minute's counts are in memory only (a
// restart clears them, which costs at most one more minute's worth). The day's counts are read back from the agent's file
// for the day the first time it calls that day, so a restart does not reset them: every line with a kind counts, except a
// 429.
//
// A set-up agent's daily caps (SETUP_LIMITS in server/agent-routes.js: spaces made, and changes to them) are counted the same
// way: from the lines of the day with a `change` and status 200, read back from the file the first time it is asked that
// day, so a restart does not reset them either.
//
// An ordinary agent's files added to the Vault (AGENT_FILE_LIMITS in server/agent-routes.js: files and bytes a day) are counted
// the same way, from the day's lines with a `file` and status 201; an upload still arriving holds its place and its declared
// bytes (takeFile) until it is kept or refused.

const fs = require('fs');
const path = require('path');
const net = require('net');
const { deepFreeze } = require('./deep-freeze');
const { writePrivate } = require('./private-files');
const { SETUP_CHANGES, SETUP_ASK_CHANGES, DELETE_ASK_CHANGE } = require('./agent-routes');
// The day files (reading a file's last 8 MB, the newest-first page, the 30 days' pruning) are the server log's own piece, so
// both logs keep a day log the same way.
const { DayFolder, dayOf, storageLine, writeReason } = require('./server-log');

const { whole } = require('./guest-door');

// The code's starting defaults, used when the environment sets none (plan-agent-access.md, decision 15).
const AGENT_LIMITS = deepFreeze({
  read: { perMinute: 60, perDay: 3000 },
  write: { perMinute: 20, perDay: 300 },
});
// The most any number may be, default, ceiling or an agent's own, whatever the environment says (plan-agent-limits.md,
// decision 3): five times the starting defaults, so a day's file stays under the 8 MB it is read back from.
const AGENT_LIMIT_BOUND = deepFreeze({
  read: { perMinute: 300, perDay: 15000 },
  write: { perMinute: 100, perDay: 1500 },
});
const KINDS = ['read', 'write'];
const PERIODS = ['perMinute', 'perDay'];
// The stored setting's and the answers' word for each kind (`limits.reads` on the record and in `me`).
const STORED_KIND = { read: 'reads', write: 'writes' };
// The eight variables, written out whole so each can be found by its name.
const LIMIT_VARIABLES = deepFreeze({
  read: { perMinute: ['AGENT_READS_PER_MINUTE', 'AGENT_MAX_READS_PER_MINUTE'], perDay: ['AGENT_READS_PER_DAY', 'AGENT_MAX_READS_PER_DAY'] },
  write: { perMinute: ['AGENT_WRITES_PER_MINUTE', 'AGENT_MAX_WRITES_PER_MINUTE'], perDay: ['AGENT_WRITES_PER_DAY', 'AGENT_MAX_WRITES_PER_DAY'] },
});
const isPlain = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

// The server's default and ceiling, read once at start from `env` (plan-agent-limits.md, "The environment variables"):
// { default: { read: { perMinute, perDay }, write }, most: { read, write } }. A value that is not a whole number above 0 is
// ignored; every number is held to AGENT_LIMIT_BOUND; a default above its ceiling is held to the ceiling; per minute above
// per day is held to per day. `warn(line)` is told each of these once, naming the variable and never the value.
function readAgentLimits(env = process.env, warn = () => {}) {
  const out = { default: { read: {}, write: {} }, most: { read: {}, write: {} } };
  const isSet = (name) => env[name] !== undefined && String(env[name]).trim() !== '';
  const given = (name) => {
    if (!isSet(name)) return null;
    const n = whole(String(env[name]).trim(), null);
    if (n === null) warn(`${name} is not a whole number above 0, so it is ignored.`);
    return n;
  };
  const bounded = (name, n, bound) => {
    if (n === null || n <= bound) return n;
    warn(`${name} is above the most this server allows (${bound}), so ${bound} is used.`);
    return bound;
  };
  for (const kind of KINDS) {
    for (const period of PERIODS) {
      const [defName, maxName] = LIMIT_VARIABLES[kind][period];
      const bound = AGENT_LIMIT_BOUND[kind][period];
      const def = bounded(defName, given(defName), bound) ?? AGENT_LIMITS[kind][period];
      const most = bounded(maxName, given(maxName), bound) ?? def;
      if (most < def) warn(`${defName} is above ${maxName}, so ${maxName} is used.`);
      out.default[kind][period] = Math.min(def, most);
      out.most[kind][period] = most;
    }
    // Said only about variables that were set: a ceiling left unset follows its default, which is said already.
    for (const which of ['default', 'most']) {
      const n = out[which][kind];
      if (n.perMinute > n.perDay) {
        const [m, d] = [LIMIT_VARIABLES[kind].perMinute[which === 'most' ? 1 : 0], LIMIT_VARIABLES[kind].perDay[which === 'most' ? 1 : 0]];
        if (which === 'default' || isSet(m) || isSet(d)) warn(`${m} is above ${d}, so ${d} is used for both.`);
        n.perMinute = n.perDay;
      }
    }
  }
  return deepFreeze(out);
}

// How many ordinary agents one person may have (AGENTS_PER_PERSON; plan-agent-owners.md, choice 11): 5 unless `env` says
// another whole number above 0, at most 100. `warn(line)` as readAgentLimits'.
const AGENTS_PER_PERSON_DEFAULT = 5;
const AGENTS_PER_PERSON_BOUND = 100;
const readAgentsPerPerson = (env = process.env, warn = () => {}) => readCount('AGENTS_PER_PERSON', AGENTS_PER_PERSON_DEFAULT, AGENTS_PER_PERSON_BOUND, env, warn);
// How many ordinary agents one person may make in an hour, the deleted ones too (AGENTS_MADE_PER_HOUR): 10 unless `env` says
// another whole number above 0, at most 100. So deleting one and making it again is bounded.
const readAgentsMadePerHour = (env = process.env, warn = () => {}) => readCount('AGENTS_MADE_PER_HOUR', 10, 100, env, warn);
function readCount(name, unset, most, env, warn) {
  const given = String(env[name] ?? '').trim();
  if (!given) return unset;
  const n = whole(given, null);
  if (n === null) { warn(`${name} is not a whole number above 0, so it is ignored.`); return unset; }
  if (n <= most) return n;
  warn(`${name} is above the most this server allows (${most}), so ${most} is used.`);
  return most;
}

// An agent's own numbers as stored (`limits` on its user record): { reads?: { perMinute?, perDay? }, writes?: {...} },
// keeping only whole numbers from 1 to the code's bound; null when none is left (the record then has no `limits` key).
function cleanAgentLimits(v) {
  if (!isPlain(v)) return null;
  const out = {};
  for (const kind of KINDS) {
    const given = v[STORED_KIND[kind]];
    if (!isPlain(given)) continue;
    const kept = {};
    for (const period of PERIODS) {
      const n = given[period];
      if (Number.isInteger(n) && n >= 1 && n <= AGENT_LIMIT_BOUND[kind][period]) kept[period] = n;
    }
    if (Object.keys(kept).length) out[STORED_KIND[kind]] = kept;
  }
  return Object.keys(out).length ? out : null;
}

// The numbers `agent` (its user record) is counted against, the one place they are worked out: its own number if set,
// else the server's default; then at most the server's ceiling; then per minute at most per day.
// { read: { perMinute, perDay }, write: { perMinute, perDay } }. `server` is readAgentLimits' answer.
function agentLimitsOf(agent, server) {
  const own = cleanAgentLimits(agent && agent.limits) || {};
  const out = {};
  for (const kind of KINDS) {
    const n = {};
    for (const period of PERIODS) n[period] = Math.min(own[STORED_KIND[kind]]?.[period] ?? server.default[kind][period], server.most[kind][period]);
    if (n.perMinute > n.perDay) n.perMinute = n.perDay;
    out[kind] = n;
  }
  return out;
}

// Why a change to an agent's numbers (PATCH /api/users/:key's `limits`) is refused: a sentence, or null. On null, `next`
// is what the record keeps afterwards (null: no `limits` key). `stored` is the record's `limits` now, `body` the asked
// change: null (all back to the default), or { reads?, writes? }, each null or { perMinute?, perDay? }, each a whole
// number or null (back to the default); only the numbers named change.
const LIMIT_WORDS = { read: 'Reads', write: 'Writes' };
const PERIOD_WORDS = { perMinute: 'a minute', perDay: 'a day' };
const LIMIT_NOT_WHOLE = 'A limit is a whole number of 1 or more.';
function changeAgentLimits(stored, body, server) {
  if (body === null) return { error: null, next: null };
  if (!isPlain(body) || Object.keys(body).some((k) => k !== 'reads' && k !== 'writes')) return { error: LIMIT_NOT_WHOLE };
  const next = structuredClone(cleanAgentLimits(stored) || {});
  for (const kind of KINDS) {
    const name = STORED_KIND[kind];
    if (body[name] === undefined) continue;
    if (body[name] === null) { delete next[name]; continue; }
    const asked = body[name];
    if (!isPlain(asked) || Object.keys(asked).some((k) => !PERIODS.includes(k))) return { error: LIMIT_NOT_WHOLE };
    for (const period of PERIODS) {
      const n = asked[period];
      if (n === undefined) continue;
      if (n === null) { if (next[name]) delete next[name][period]; continue; }
      if (!Number.isInteger(n) || n < 1) return { error: LIMIT_NOT_WHOLE };
      const most = server.most[kind][period];
      if (n > most) return { error: `${LIMIT_WORDS[kind]} ${PERIOD_WORDS[period]} can be at most ${most.toLocaleString('en-US')} on this server.` };
      next[name] = { ...(next[name] || {}), [period]: n };
    }
  }
  const kept = cleanAgentLimits(next);
  const result = agentLimitsOf({ limits: kept }, server);
  // Per minute above per day is refused rather than held, so an owner sees why (agentLimitsOf would hold it).
  for (const kind of KINDS) {
    const name = STORED_KIND[kind];
    const pm = Math.min(kept?.[name]?.perMinute ?? server.default[kind].perMinute, server.most[kind].perMinute);
    if (pm > result[kind].perDay) return { error: `${LIMIT_WORDS[kind]} a minute can't be more than ${LIMIT_WORDS[kind].toLowerCase()} a day.` };
  }
  return { error: null, next: kept };
}
const NOTE_MS = 60 * 1000;
const KEY_RE = /^[a-z0-9]{4,16}$/;
const MESSAGE_ID_RE = /^[a-f0-9]{12}$/;
const MODULE_RE = /^[a-z0-9-]{1,40}$/;
const FILE_ID_RE = /^[a-f0-9]{24}$/; // a library file's id (server/vault-store.js)
// A sign-in connection's lines (`event`).
const EVENTS = ['connected', 'ended', 'reused'];
// A `change` as it may be written: "made", or one or more of the other change words, each once, joined by commas.
const cleanChange = (v) => {
  if (typeof v !== 'string' || !v || v.length > 60) return null;
  if (SETUP_ASK_CHANGES.includes(v) || v === DELETE_ASK_CHANGE) return v; // an ask, alone on its line
  const parts = v.split(',');
  if (parts.some((p) => !SETUP_CHANGES.includes(p)) || new Set(parts).size !== parts.length) return null;
  if (parts.includes('made') && parts.length > 1) return null;
  return v;
};
// What a refused call's route may keep of a path: only the fixed words of the app's own registered routes (routeTrie), and
// each only where a registered route has it (its position). Any other segment (an id, a key, a token, anything a client
// chose) becomes ":x".
const ROUTE_MAX = 80;

// The words of the app's registered routes, by position: a tree of { words: Map(word -> node), any: node|null } built from
// route patterns ("/api/users/:key/agent-log"). A segment that starts with ":" is a parameter (any value); a route with a
// segment of any other shape (a wildcard, a regular expression) is left out, so only plain fixed words from code ever
// get in. Words are stored lower-case.
function routeTrie(patterns) {
  const root = { words: new Map(), any: null };
  for (const pattern of patterns) {
    if (typeof pattern !== 'string') continue;
    const segments = pattern.split('/').filter(Boolean);
    if (!segments.every((seg) => /^(:[A-Za-z0-9_]+|[A-Za-z0-9._-]+)$/.test(seg))) continue;
    let node = root;
    for (const seg of segments) {
      if (seg.startsWith(':')) node = node.any || (node.any = { words: new Map(), any: null });
      else {
        const w = seg.toLowerCase();
        if (!node.words.has(w)) node.words.set(w, { words: new Map(), any: null });
        node = node.words.get(w);
      }
    }
  }
  return root;
}

// The route written for a call that matched no gate route: the path (never the query) as a fixed shape. Split on "/",
// empty segments dropped, at most 8 kept; walking the trie from the start, a segment (lower-cased) that is a word the
// registered routes have at this place stays and the walk goes on from it; any other becomes ":x" (a parameter's place
// goes on in the parameter's branch; off every registered route, the rest is ":x" too). Joined behind a leading "/", cut to
// 80 characters. "/API/users/k3y/agent-log?token=x" reads "/api/users/:x/agent-log"; "/users/api" reads "/:x/:x".
function refusedRoute(rawPath, trie) {
  const segments = String(rawPath || '').split('?')[0].split('/', 10).filter(Boolean).slice(0, 8);
  let nodes = trie ? [trie] : [];
  const shape = segments.map((raw) => {
    const w = raw.toLowerCase();
    const hit = nodes.map((n) => n.words.get(w)).filter(Boolean);
    if (hit.length) { nodes = hit; return w; }
    nodes = nodes.map((n) => n.any).filter(Boolean);
    return ':x';
  });
  return `/${shape.join('/')}`.slice(0, ROUTE_MAX);
}

// The first of `patterns` (the gate's routes, "/api/modules/:id/data") that `rawPath` matches whatever its method, as the
// router reads a path: any case, one trailing slash allowed, and no empty segment ("/api//modules/todo/data" is none of
// them, as the router does not match it). { pattern, params } with each parameter's value decoded, else null.
function matchRoute(rawPath, patterns) {
  let path = String(rawPath || '').split('?')[0];
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  if (!path.startsWith('/')) return null;
  const segments = path.split('/', 10).slice(1);
  if (segments.some((seg) => seg === '')) return null;
  for (const pattern of patterns) {
    const want = pattern.split('/').filter(Boolean);
    if (want.length !== segments.length) continue;
    const params = {};
    let hit = true;
    for (let i = 0; i < want.length && hit; i += 1) {
      if (want[i].startsWith(':')) {
        try { params[want[i].slice(1)] = decodeURIComponent(segments[i]); } catch { hit = false; }
      } else hit = want[i] === segments[i].toLowerCase();
    }
    if (hit) return { pattern, params };
  }
  return null;
}

// `id` when it is a safe module id that `isInstalled(id)` says is installed, else null.
const safeModule = (id, isInstalled) => (typeof id === 'string' && MODULE_RE.test(id) && isInstalled(id) ? id : null);

const WHOSE_FILE = 'whose.json';
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const cleanFolderWhose = (w) => (w?.kind === 'setup' ? { kind: 'setup' } : typeof w?.person === 'string' && KEY_RE.test(w.person) ? { person: w.person } : null);

class AgentLog {
  // `whoseAgent(agent key)`: whose it is, or was when it was deleted (Store#whoseAgent). Left out: each agent has a day of its own.
  constructor(dataDir, { now = Date.now, whoseAgent = () => null } = {}) {
    this.dir = path.join(dataDir, 'agent-log');
    this.whoseAgent = whoseAgent;
    this.whose = new Map(); // agent key -> its whose.json, for every agent with a folder here
    this.now = now;
    this.minute = new Map(); // "<agent or its person>|<kind>" -> call times in the last minute
    this.today = dayOf(this.now());
    this.counts = new Map(); // an agent's key, or its person's -> { read, write } today, read from the files the first time it is asked
    this.noted = new Map(); // "<agent>|<status>" -> when its last note was written
    this.lastAt = 0;
    this.prune();
  }

  // The day files of one agent (its folder), or null for a key that is not an account's.
  folderOf(agent) {
    return KEY_RE.test(String(agent)) ? new DayFolder(path.join(this.dir, agent)) : null;
  }

  // Deletes every day's file older than 30 days, and an agent's folder left empty.
  prune() {
    const now = this.now();
    this.prunedOn = dayOf(now);
    let agents;
    try { agents = fs.readdirSync(this.dir); } catch { return; }
    for (const agent of agents) {
      const folder = this.folderOf(agent);
      if (!folder) continue;
      folder.prune(now, { dropEmpty: true });
      if (!folder.days().length) { this.whose.delete(agent); fs.rmSync(folder.dir, { recursive: true, force: true }); } else if (!this.whose.has(agent)) {
        const kept = cleanFolderWhose(readJson(path.join(folder.dir, WHOSE_FILE)));
        if (kept) this.whose.set(agent, kept);
      }
    }
  }

  // Whose day an agent's calls count in, and every agent with a log here whose day that is: its person's, or its own.
  group(agent) {
    const key = this.whoseAgent(agent)?.person || this.whose.get(agent)?.person || agent;
    return { key, agents: key === agent ? [agent] : [...new Set([agent, ...[...this.whose].filter(([, w]) => w.person === key).map(([k]) => k)])] };
  }

  // Says whose the agent's folder is, once.
  markWhose(agent) {
    if (this.whose.has(agent)) return;
    const kept = cleanFolderWhose(this.whoseAgent(agent));
    if (!kept) return;
    writePrivate(path.join(this.dir, agent, WHOSE_FILE), JSON.stringify(kept));
    this.whose.set(agent, kept);
  }

  // A deleted agent whose log is still kept: { key, agent: true, kind? }, or null.
  keptAgent(agent) {
    const whose = this.whose.get(agent);
    return whose ? { key: agent, agent: true, ...(whose.kind ? { kind: whose.kind } : {}) } : null;
  }

  roll(now) {
    const day = dayOf(now);
    if (day !== this.today) {
      this.today = day;
      this.counts = new Map();
    }
    if (this.prunedOn !== day) this.prune();
  }

  // What `agent` has used today, read from its file the first time it is asked for today.
  countsOf(agent) {
    const { key, agents } = this.group(agent);
    let c = this.counts.get(key);
    if (c) return c;
    c = { read: 0, write: 0, made: 0, changes: 0, files: 0, fileBytes: 0 };
    for (const folder of agents.map((a) => this.folderOf(a)).filter(Boolean)) {
      for (const l of folder.read(this.today)) {
        if (dayOf(Date.parse(l.at)) !== this.today) continue;
        if (KINDS.includes(l.kind) && l.status !== 429) c[l.kind] += 1;
        if (l.status === 201 && typeof l.file === 'string' && FILE_ID_RE.test(l.file) && Number.isSafeInteger(l.size) && l.size >= 0) { c.files += 1; c.fileBytes += l.size; }
        const change = cleanChange(l.change);
        // An ask is not a change: it changes nothing until an owner says yes, and its own cap is the asks waiting.
        if (change && l.status === 200 && !SETUP_ASK_CHANGES.includes(change) && change !== DELETE_ASK_CHANGE) c[change === 'made' ? 'made' : 'changes'] += 1;
      }
    }
    this.counts.set(key, c);
    return c;
  }

  // One more call of `kind` for `agent` (its key), counted against `limits` (agentLimitsOf's answer for it): { ok: true }
  // (and counted), or { ok: false, retrySeconds } when a limit is reached.
  take(agent, kind, limits) {
    const now = this.now();
    this.roll(now);
    const limit = limits[kind];
    const c = this.countsOf(agent);
    if (c[kind] >= limit.perDay) {
      const midnight = Date.parse(`${this.today}T00:00:00.000Z`) + 86400000;
      return { ok: false, retrySeconds: Math.max(1, Math.ceil((midnight - now) / 1000)) };
    }
    const key = `${this.group(agent).key}|${kind}`;
    const recent = (this.minute.get(key) || []).filter((t) => now - t < 60000);
    if (recent.length >= limit.perMinute) {
      this.minute.set(key, recent);
      return { ok: false, retrySeconds: Math.max(1, Math.ceil((recent[0] + 60000 - now) / 1000)) };
    }
    recent.push(now);
    this.minute.set(key, recent);
    c[kind] += 1;
    return { ok: true };
  }

  // What `agent` has used today: { read, write, made, changes, files, fileBytes }.
  usedToday(agent) {
    this.roll(this.now());
    const c = this.countsOf(agent);
    return { read: c.read, write: c.write, made: c.made, changes: c.changes, files: c.files, fileBytes: c.fileBytes };
  }

  // One more file of `bytes` for `agent` today, against `limits` ({ perDay, bytesPerDay }, AGENT_FILE_LIMITS): { ok: false,
  // retrySeconds } when it would pass either, else { ok: true, done(kept) }, the file and its bytes counted at once, so two
  // uploads at the same time can't both take the last place. `done(size)` once it is kept counts its kept size instead;
  // `done(null)` when it was not kept gives the place back. Either only once, and only on the same day.
  takeFile(agent, bytes, limits) {
    const now = this.now();
    this.roll(now);
    const c = this.countsOf(agent);
    if (c.files + 1 > limits.perDay || c.fileBytes + bytes > limits.bytesPerDay) {
      const midnight = Date.parse(`${this.today}T00:00:00.000Z`) + 86400000;
      return { ok: false, retrySeconds: Math.max(1, Math.ceil((midnight - now) / 1000)) };
    }
    c.files += 1;
    c.fileBytes += bytes;
    let settled = false;
    return {
      ok: true,
      done: (kept) => {
        if (settled) return;
        settled = true;
        if (this.countsOf(agent) !== c) return; // the day rolled over: today's counts are read afresh
        if (Number.isSafeInteger(kept) && kept >= 0) c.fileBytes += kept - bytes;
        else { c.files -= 1; c.fileBytes -= bytes; }
      },
    };
  }

  // A set-up agent's daily cap (`what`: made or changes, at most `cap` a day): { ok: true } while it has room, else
  // { ok: false, retrySeconds } until the next (UTC) day. Asked before the change; `spent` counts one once it is made.
  roomFor(agent, what, cap) {
    const now = this.now();
    this.roll(now);
    if (this.countsOf(agent)[what] < cap) return { ok: true };
    const midnight = Date.parse(`${this.today}T00:00:00.000Z`) + 86400000;
    return { ok: false, retrySeconds: Math.max(1, Math.ceil((midnight - now) / 1000)) };
  }

  spent(agent, what) {
    this.roll(this.now());
    this.countsOf(agent)[what] += 1;
  }

  // Writes one line. Only the fields named here, each a short plain value, ever reach the file.
  write(entry) {
    // Each line's time is later than the one before, so a page that ends at a time (entriesOf's `before`) never splits two
    // lines of the same millisecond.
    const now = Math.max(this.now(), this.lastAt + 1);
    this.lastAt = now;
    const text = (v, max) => (typeof v === 'string' && v ? v.slice(0, max) : null);
    const line = {
      at: new Date(now).toISOString(),
      agent: text(entry.agent, 16),
      token: text(entry.token, 32),
      method: text(entry.method, 8),
      route: text(entry.route, ROUTE_MAX),
      space: text(entry.space, 16),
      module: typeof entry.module === 'string' && MODULE_RE.test(entry.module) ? entry.module : null,
      action: text(entry.action, 140),
      request: Number.isInteger(entry.request) ? entry.request : null,
      // Chat (step 5): a post's message id (12 hex characters), or how many messages a read carried; never any text.
      message: typeof entry.message === 'string' && MESSAGE_ID_RE.test(entry.message) ? entry.message
        : Number.isInteger(entry.message) && entry.message >= 0 && entry.message <= 1000 ? entry.message : null,
      status: Number.isInteger(entry.status) ? entry.status : null,
      address: typeof entry.address === 'string' && net.isIP(entry.address) ? entry.address : null, // an IP address, never free text
      kind: KINDS.includes(entry.kind) ? entry.kind : null,
      change: cleanChange(entry.change),
      // A file added to the Vault: its id and size only, on its own line.
      ...(typeof entry.file === 'string' && FILE_ID_RE.test(entry.file) && Number.isSafeInteger(entry.size) && entry.size >= 0 ? { file: entry.file, size: entry.size } : {}),
      // A delete ask's id, on its own line only.
      ...(entry.change === DELETE_ASK_CHANGE && typeof entry.ask === 'string' && /^[a-f0-9]{16}$/.test(entry.ask) ? { ask: entry.ask } : {}),
      // Only on a connection's own line, so every other line keeps its fields.
      ...(EVENTS.includes(entry.event) ? { event: entry.event, app: text(entry.app, 60), by: typeof entry.by === 'string' && KEY_RE.test(entry.by) ? entry.by : null } : {}),
    };
    if (!line.agent || !KEY_RE.test(line.agent)) return;
    try {
      this.folderOf(line.agent).append(dayOf(now), line);
      this.markWhose(line.agent);
    } catch (err) {
      console.error(`The agents' log could not be written: ${err.message}`);
      storageLine({ file: this.folderOf(line.agent).dir, reason: writeReason(err), err, level: 'error', who: line.agent });
    }
  }

  // A line for a call that counts against nothing (a 429, or a 401 for one of this agent's tokens): written only when no
  // line of the same agent and status was written in the last minute. True when it was written.
  note(entry) {
    const now = this.now();
    const key = `${entry.agent}|${entry.status}`;
    const last = this.noted.get(key);
    if (last !== undefined && now - last < NOTE_MS) return false;
    this.noted.set(key, now);
    if (this.noted.size > 10000) for (const [k, t] of this.noted) if (now - t >= NOTE_MS) this.noted.delete(k);
    this.write({ ...entry, kind: null });
    return true;
  }

  // The last 100 lines of `agent`'s, newest first, before `before` (a time in ms) when given: { entries, more }. Reads
  // the agent's own day files from the newest, and stops at the first that fills the page.
  entriesOf(agent, { before = null } = {}) {
    const folder = this.folderOf(agent);
    const page = folder ? folder.page({ before }) : { entries: [], more: false };
    return { entries: page.entries.map(({ agent: _a, ...rest }) => rest), more: page.more };
  }
}

module.exports = { AgentLog, AGENT_LIMITS, AGENT_LIMIT_BOUND, readAgentLimits, readAgentsPerPerson, readAgentsMadePerHour, cleanAgentLimits, agentLimitsOf, changeAgentLimits, EVENTS, routeTrie, refusedRoute, matchRoute, safeModule };
