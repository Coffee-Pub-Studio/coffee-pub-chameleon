'use strict';

// The server's log (documentation/plans/plan-server-log.md), and the day files it and the agents' log (server/agent-log.js)
// both keep: one way to keep a day log.
//
// Day files: a folder of <YYYY-MM-DD>.jsonl (UTC days), one JSON line each, appended and never rewritten; files 0600. A day's
// file older than 30 days is deleted whole. A read takes at most a file's last 8 MB, newest file first, and stops at the first
// file that fills the page.
//
// The server log: server-log/ in an environment's own folder (DATA_DIR/server-log/ on a single install,
// DATA_DIR/environments/<slug>/server-log/ for an environment), and the host's own in DATA_DIR/server-log/ on a host with
// environments. One line an event, never one a request:
//   { at, ref, area, level, env, who, role, method, route, status, reason, detail, space, module, addr, count }
//   at      ISO time, each line later than the last
//   ref     6 characters from REF_ALPHABET, made for the line; shown to the person on the refusal page it goes with
//   area    one of AREAS; level one of LEVELS
//   env     the environment's slug ('' on a single install, 'host' for the host's own lines)
//   who     an account key, never a name; role its role then (ROLES), or null
//   method, route  the request's method and route pattern (never the path asked for, never a query)
//   status  the status answered (or, for a pull, the one GitHub answered)
//   reason  a fixed sentence from code; detail the only free text: an error's message through scrub(), at most 200 characters
//   space, module  safe ids only
//   addr    a tag of the address: the same for one address all (UTC) day, made with a key the server keeps, never the address
//   count   on the first line after a run of repeats, how many like it were left out in the minute before
// Repeats (the same area, level, reason, route, space and person or address within a minute) are written once, except a line
// written with `fold: false` (the GitHub link's info steps), up to UNFOLDED_MAX of those a minute for one person or address.
// Never a token, a code, a state, a completion secret, a password, a GitHub login or id, a name, an e-mail address, a message's
// text or a body. A day's file stops at 2 MB: the first line refused writes one storage line saying so. Every line also goes to
// the container's output (console), built from the same cleaned fields.

const fs = require('fs');
const path = require('path');
const net = require('net');
const crypto = require('crypto');

const KEEP_DAYS = 30;
const PAGE = 100;
const DAY_MS = 86400000;
// The most of one day's file ever read: its last 8 MB.
const MAX_READ = 8 * 1024 * 1024;
const DAY_FILE_RE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

// --- day files ---------------------------------------------------------------------------------------------------------------

// One folder of day files.
class DayFolder {
  constructor(dir) {
    this.dir = dir;
  }

  file(day) {
    return path.join(this.dir, `${day}.jsonl`);
  }

  // The days with a file, newest first.
  days() {
    let names;
    try { names = fs.readdirSync(this.dir); } catch { return []; }
    return names.map((n) => DAY_FILE_RE.exec(n)?.[1]).filter(Boolean).sort().reverse();
  }

  // The lines of one day, oldest first: at most the file's last MAX_READ bytes; unreadable lines are passed over.
  read(day) {
    let fd;
    try {
      fd = fs.openSync(this.file(day), 'r');
    } catch {
      return [];
    }
    let text;
    try {
      const size = fs.fstatSync(fd).size;
      const length = Math.min(size, MAX_READ);
      const buf = Buffer.alloc(length);
      let got = 0;
      while (got < length) {
        const n = fs.readSync(fd, buf, got, length - got, size - length + got);
        if (!n) break;
        got += n;
      }
      text = buf.subarray(0, got).toString('utf8');
      if (size > length) text = text.slice(text.indexOf('\n') + 1); // the first, cut line
    } finally {
      fs.closeSync(fd);
    }
    const out = [];
    for (const raw of text.split('\n')) {
      if (!raw) continue;
      let line;
      try { line = JSON.parse(raw); } catch { continue; }
      if (!line || typeof line !== 'object' || Array.isArray(line) || typeof line.at !== 'string' || !Number.isFinite(Date.parse(line.at))) continue;
      out.push(line);
    }
    return out;
  }

  // The size of a day's file in bytes (0 when there is none).
  size(day) {
    try { return fs.statSync(this.file(day)).size; } catch { return 0; }
  }

  // Appends one line (an object) to a day's file, making the folder when needed. Throws when it cannot be written.
  append(day, line) {
    fs.mkdirSync(this.dir, { recursive: true });
    const text = `${JSON.stringify(line)}\n`;
    fs.appendFileSync(this.file(day), text, { mode: 0o600 });
    return Buffer.byteLength(text);
  }

  // Deletes every day's file older than `keepDays` before `now`; with `dropEmpty`, the folder too when nothing is left in it.
  prune(now, { keepDays = KEEP_DAYS, dropEmpty = false } = {}) {
    const oldest = dayOf(now - keepDays * DAY_MS);
    for (const day of this.days()) if (day < oldest) { try { fs.rmSync(this.file(day), { force: true }); } catch { /* left for the next day */ } }
    if (dropEmpty) { try { if (!fs.readdirSync(this.dir).length) fs.rmdirSync(this.dir); } catch { /* not empty, or gone */ } }
  }

  // The last `size` lines, newest first, before `before` (a time in ms) when given, of those `keep(line)` keeps:
  // { entries, more }. Reads the day files from the newest, and stops at the first that fills the page.
  page({ before = null, keep = () => true, size = PAGE } = {}) {
    const lastDay = before === null ? null : dayOf(before);
    const found = [];
    for (const day of this.days()) {
      if (lastDay !== null && day > lastDay) continue;
      const lines = this.read(day).filter((l) => (before === null || Date.parse(l.at) < before) && keep(l));
      for (let i = lines.length - 1; i >= 0 && found.length <= size; i -= 1) found.push(lines[i]);
      if (found.length > size) break;
    }
    return { entries: found.slice(0, size), more: found.length > size };
  }
}

// --- the scrubber ------------------------------------------------------------------------------------------------------------

const REMOVED = '[removed]';
const DETAIL_MAX = 200;
// What an error's message may not carry into a line, in the order they are taken out. A URL's userinfo first (so an address
// with a password in it is not read as an e-mail address), then e-mail addresses, then each kind of token, then the parts of
// an address or a form that carry secrets.
const SCRUBS = [
  [/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, `$1${REMOVED}@`], // a URL's userinfo (user:password@)
  [/[^\s@<>()"',;]+@[^\s@<>()"',;]+\.[a-z]{2,}/gi, REMOVED], // an e-mail address
  [/\b(?:Bearer|Basic)\s+[^\s,;]+/gi, REMOVED], // an Authorization value
  [/\bgithub_pat_[A-Za-z0-9_]+/g, REMOVED],
  [/\bgh[pousr]_[A-Za-z0-9_]+/g, REMOVED], // GitHub's tokens (personal, OAuth, user, server, refresh)
  [/\beyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g, REMOVED], // a JWT
  [/\?\S+/g, REMOVED], // a query: ? and after
  [/\b[a-z_]*(?:code|state|token|secret|verifier|done|password|passwd|pwd)\s*[=:]\s*[^\s&,;]*/gi, REMOVED], // code=, state=, password: ...
  [/password/gi, REMOVED],
  [/[A-Za-z0-9+/_=-]{32,}/g, REMOVED], // a run of 32 or more hex or base64 characters
];

// `text` with anything shaped like a secret, an address or a query taken out, cut to 200 characters. '' for anything not text.
function scrub(text) {
  if (typeof text !== 'string' || !text) return '';
  let out = text.replace(/[\u0000-\u001f\u007f]+/g, ' ');
  for (const [re, by] of SCRUBS) out = out.replace(re, by);
  return out.trim().slice(0, DETAIL_MAX);
}

// What a line keeps of an error that was thrown (a 500, a module's fault): its kind, its code, and its message with anything it
// quotes taken out first (a JSON parse error quotes the text it read, a file error the path, a property error the name), then
// through scrub() when the line is written. A message from code that quotes nothing reads as it is.
const QUOTED = /(^|[\s(,:=[{])(["'`])[^\n]*?\2(?=$|[\s),.:;\]}])/g;
function errorDetail(err) {
  if (!err || (typeof err !== 'object' && typeof err !== 'string')) return '';
  const message = typeof err === 'string' ? err : typeof err.message === 'string' ? err.message : '';
  const kind = typeof err === 'object' && typeof err.name === 'string' && /^[A-Za-z]{1,40}$/.test(err.name) && err.name !== 'Error' ? err.name : '';
  const code = typeof err === 'object' && typeof err.code === 'string' && /^[A-Z0-9_]{1,40}$/.test(err.code) ? err.code : '';
  const head = [kind, code && !message.startsWith(code) ? code : ''].filter(Boolean).join(' ');
  const said = message.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(QUOTED, `$1${REMOVED}`).trim();
  return head && said ? `${head}: ${said}` : head || said;
}

// --- the server log ----------------------------------------------------------------------------------------------------------

const AREAS = Object.freeze(['github', 'signin', 'refused', 'server', 'modules', 'storage', 'startup', 'page']);
const LEVELS = Object.freeze(['error', 'warn', 'info']);
const ROLES = Object.freeze(['admin', 'owner', 'moderator', 'member', 'guest', 'agent', 'setup']);
// 32 characters with no look-alikes (no 0, 1, I or O).
const REF_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const REF_RE = /^[23456789A-HJ-NP-Z]{6}$/;
const DAY_MAX_BYTES = 2 * 1024 * 1024;
const REPEAT_MS = 60 * 1000;
const MAX_REPEATS = 10000;
// The most `fold: false` lines (the GitHub link's steps) one person or address writes unfolded in a minute: four or more
// attempts of a link, start to finish. After that they fold.
const UNFOLDED_MAX = 20;
const KEY_RE = /^[a-z0-9]{4,16}$/;
const ROUTE_RE = /^\/[A-Za-z0-9/:._-]{0,79}$/;
const SPACE_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MODULE_RE = /^[a-z0-9-]{1,40}$/;
const ENV_RE = /^[a-z0-9-]{0,63}$/;
const REASON_MAX = 300;
const FULL = 'Today\'s log is full; later lines are dropped.';
const LOG_REFUSED = (code) => `The server log cannot be written (server-log in the data folder${code ? `, ${code}` : ''}), so its lines go to the console only.`;
const HELD_MAX = 500;

const makeRef = () => Array.from({ length: 6 }, () => REF_ALPHABET[crypto.randomInt(REF_ALPHABET.length)]).join('');

class ServerLog {
  // `env`: the slug its lines carry ('' on a single install, 'host' for the host's). `addrKey()`: the key the address tags are
  // made with (none: no line has an addr). `prune: false` for a reader only (the host reading an environment's log).
  // `out`: where each line is also said (the container's output).
  // `hold`: the log of a start that has not yet gone on (index.js's host log): its lines are said at once and held in memory
  // (at most HELD_MAX) until open() writes them, or close() writes them only into a log folder that is there already.
  constructor(dataDir, { now = Date.now, env = '', addrKey = null, prune = true, out = console, hold = false } = {}) {
    this.folder = new DayFolder(path.join(dataDir, 'server-log'));
    this.now = now;
    this.env = ENV_RE.test(env) ? env : '';
    this.addrKey = addrKey;
    this.out = out;
    this.lastAt = 0;
    this.repeats = new Map(); // what a repeat is told by -> { at, ref, left }
    this.unfoldedRuns = new Map(); // a person or address -> { at, n }: their `fold: false` lines this minute
    this.sizes = new Map(); // day -> the bytes written to its file so far (read from the file the first time)
    this.full = new Set(); // days whose file is full
    this.prunedOn = '';
    this.holding = Boolean(hold);
    this.held = []; // [{ day, line }] while holding
    this.failing = false; // a write failed and was said; said again only after one works
    if (prune && !this.holding) this.prune();
  }

  // The start goes on: the folder is made and checked, and the held lines are written. When the folder cannot be made or
  // written, the log's lines go to the console only, and that is said once. True when the log can be written.
  open() {
    const held = this.held;
    this.held = [];
    this.holding = false;
    const dir = this.folder.dir;
    try {
      fs.mkdirSync(dir, { recursive: true });
      if (!fs.statSync(dir).isDirectory()) throw Object.assign(new Error('not a folder'), { code: 'ENOTDIR' });
      fs.accessSync(dir, fs.constants.W_OK);
    } catch (err) {
      this.failing = true;
      this.say(null, LOG_REFUSED(err && typeof err.code === 'string' && /^[A-Z0-9_]{1,40}$/.test(err.code) ? err.code : ''));
      return false;
    }
    this.prune();
    for (const { day, line } of held) this.append(day, line);
    return !this.failing;
  }

  // The start stops before open(): the held lines are written only into a log folder that is there already (a server that ran
  // before), never into a new one, so a start that stops leaves the data folder as it was.
  close() {
    if (!this.holding) return;
    const held = this.held;
    this.held = [];
    this.holding = false;
    let there = false;
    try { there = fs.statSync(this.folder.dir).isDirectory(); } catch { there = false; }
    if (!there) return;
    for (const { day, line } of held) this.append(day, line);
  }

  prune() {
    const now = this.now();
    this.prunedOn = dayOf(now);
    this.folder.prune(now);
    for (const day of [...this.sizes.keys()]) if (day !== this.prunedOn) this.sizes.delete(day);
    for (const day of [...this.full]) if (day !== this.prunedOn) this.full.delete(day);
  }

  // The tag of an address for the day `day`: never the address, the same for it all day, not to be turned back without the key.
  tag(ip, day) {
    const key = typeof this.addrKey === 'function' ? this.addrKey() : null;
    if (!key || typeof ip !== 'string' || !net.isIP(ip)) return null;
    const mac = crypto.createHmac('sha256', key).update(`server-log-address|${day}|${ip}`).digest();
    return Array.from(mac.subarray(0, 8), (b) => REF_ALPHABET[b % 32]).join('');
  }

  // Builds one line from the named fields only and writes it (and says it on the console). Answers the line's ref, the ref of
  // the line a repeat within the minute is folded into, or null when nothing was written (an unknown area or level, a full
  // day, or a file that could not be written).
  write(entry = {}) {
    try {
      return this.writeLine(entry);
    } catch {
      return null; // a line is never worth stopping the server for
    }
  }

  writeLine(entry) {
    const area = AREAS.includes(entry.area) ? entry.area : null;
    const level = LEVELS.includes(entry.level) ? entry.level : null;
    if (!area || !level) return null;
    const clock = this.now();
    const day = dayOf(clock);
    if (!this.holding && this.prunedOn !== day) this.prune();
    const text = (v, max) => (typeof v === 'string' && v ? v.slice(0, max) : null);
    const fields = {
      area, level, env: this.env,
      who: typeof entry.who === 'string' && KEY_RE.test(entry.who) ? entry.who : null,
      role: ROLES.includes(entry.role) ? entry.role : null,
      method: typeof entry.method === 'string' && /^[A-Z]{3,7}$/.test(entry.method) ? entry.method : null,
      route: typeof entry.route === 'string' && ROUTE_RE.test(entry.route) ? entry.route : null,
      status: Number.isInteger(entry.status) && entry.status >= 0 && entry.status <= 599 ? entry.status : null,
      reason: text(entry.reason, REASON_MAX),
      detail: scrub(entry.detail) || null,
      space: typeof entry.space === 'string' && SPACE_RE.test(entry.space) ? entry.space : null,
      module: typeof entry.module === 'string' && MODULE_RE.test(entry.module) ? entry.module : null,
      addr: this.tag(entry.ip, day),
    };
    // Repeats: the same area, level, reason, route, space and person (or address) within a minute are written once.
    // A storage or start line is told apart by its detail too (which file, which part), so two files are two lines. A page line
    // (what a browser reported, server/page-report.js) is told apart by its detail (the directive) and not by the address: one
    // page blocked for everyone who opens it in a minute is one line, however many people reported it.
    const told = area === 'storage' || area === 'startup' || area === 'page' ? fields.detail || '' : '';
    const by = area === 'page' ? '' : fields.who || fields.addr || '';
    const repeatKey = [fields.area, fields.level, fields.reason, fields.route, fields.space, by, fields.module || '', told].join('|');
    const seen = this.repeats.get(repeatKey);
    const unfolded = this.unfolded(entry, by, clock);
    if (seen && clock - seen.at < REPEAT_MS && !unfolded) { seen.left += 1; return seen.ref; }
    const count = seen && seen.left ? seen.left : null;
    const at = Math.max(clock, this.lastAt + 1);
    this.lastAt = at;
    const ref = makeRef();
    const line = { at: new Date(at).toISOString(), ref, ...fields, count };
    this.repeats.delete(repeatKey);
    this.repeats.set(repeatKey, { at: clock, ref, left: 0 });
    if (this.repeats.size > MAX_REPEATS) {
      for (const [k, r] of this.repeats) if (clock - r.at >= REPEAT_MS) this.repeats.delete(k);
      while (this.repeats.size > MAX_REPEATS) this.repeats.delete(this.repeats.keys().next().value);
    }
    this.say(line);
    return this.append(day, line) ? ref : null;
  }

  // Whether `entry` is written even when it repeats a line of the last minute: only a line written with `fold: false` (the GitHub
  // link's steps, so a link tried again reads start to finish each time), and only the first UNFOLDED_MAX of those (folded or
  // not, every reason together) in a minute for one person or address (`by`); after that they fold as any other line, so a link
  // route pressed over and over cannot fill the log.
  unfolded(entry, by, clock) {
    if (entry.fold !== false) return false;
    const run = this.unfoldedRuns.get(by);
    if (run && clock - run.at < REPEAT_MS) {
      if (run.n >= UNFOLDED_MAX) return false;
      run.n += 1;
      return true;
    }
    this.unfoldedRuns.delete(by);
    this.unfoldedRuns.set(by, { at: clock, n: 1 });
    if (this.unfoldedRuns.size > MAX_REPEATS) {
      for (const [k, r] of this.unfoldedRuns) if (clock - r.at >= REPEAT_MS) this.unfoldedRuns.delete(k);
      while (this.unfoldedRuns.size > MAX_REPEATS) this.unfoldedRuns.delete(this.unfoldedRuns.keys().next().value);
    }
    return true;
  }

  // Writes the line to its day's file, under the day's 2 MB. True when it was written.
  append(day, line) {
    if (this.holding) {
      if (this.held.length < HELD_MAX) this.held.push({ day, line });
      return true;
    }
    if (this.full.has(day)) return false;
    if (!this.sizes.has(day)) this.sizes.set(day, this.folder.size(day));
    const bytes = Buffer.byteLength(`${JSON.stringify(line)}\n`);
    try {
      if (this.sizes.get(day) + bytes > DAY_MAX_BYTES) {
        this.full.add(day);
        const at = Math.max(this.now(), this.lastAt + 1);
        this.lastAt = at;
        const full = { at: new Date(at).toISOString(), ref: makeRef(), area: 'storage', level: 'warn', env: this.env, who: null, role: null, method: null, route: null, status: null, reason: FULL, detail: null, space: null, module: null, addr: null, count: null };
        this.say(full);
        this.sizes.set(day, this.sizes.get(day) + this.folder.append(day, full));
        return false;
      }
      this.sizes.set(day, this.sizes.get(day) + this.folder.append(day, line));
      this.failing = false;
      return true;
    } catch (err) {
      this.sizes.delete(day);
      // Said once, not on every line, until a write works again; never the path (errorDetail drops what it quotes).
      if (!this.failing) this.say(null, `The server log could not be written: ${scrub(errorDetail(err))}`);
      this.failing = true;
      return false;
    }
  }

  // Says the line on the container's output, from its cleaned fields only.
  say(line, plain) {
    try { this.sayLine(line, plain); } catch { /* the console is not worth stopping the server for either */ }
  }

  sayLine(line, plain) {
    const out = this.out;
    if (!out) return;
    if (plain) { (out.error || out.log).call(out, plain); return; }
    const parts = [`${line.env ? `[${line.env}] ` : ''}${line.area} ${line.level} ${line.ref}: ${line.reason || ''}`];
    if (line.detail) parts.push(line.detail);
    if (line.status !== null) parts.push(`(${line.status})`);
    if (line.route) parts.push(`${line.method || ''} ${line.route}`.trim());
    if (line.space) parts.push(`in ${line.space}`);
    if (line.who) parts.push(`by ${line.who}${line.role ? ` (${line.role})` : ''}`);
    if (line.addr) parts.push(`from ${line.addr}`);
    if (line.count) parts.push(`(${line.count} more like it before)`);
    const fn = line.level === 'error' ? out.error : line.level === 'warn' ? out.warn : out.log;
    (fn || out.log).call(out, parts.join(' '));
  }

  // The last 100 lines, newest first: before `before` (a time in ms), of one area, of the levels `levels` (an array), whose
  // ref, reason, route or account key holds `q` (any case). { entries, more }.
  entries({ before = null, area = null, levels = null, q = '' } = {}) {
    const needle = typeof q === 'string' ? q.trim().toLowerCase() : '';
    const keep = (l) => (!area || l.area === area)
      && (!levels || levels.includes(l.level))
      && (!needle || [l.ref, l.reason, l.route, l.who].some((v) => typeof v === 'string' && v.toLowerCase().includes(needle)));
    return this.folder.page({ before, keep });
  }
}

// --- storage lines from code that does not hold a log ---------------------------------------------------------------------------

// The fixed sentences of the `storage` lines (plan-server-log.md, section 1).
const STORAGE_SAY = Object.freeze({
  setAside: 'A data file could not be read, so it was moved out of the way and a new one begun.',
  tooBig: 'A data file is over its size cap, so it was not read and is left as it is.',
  notRead: 'A data file could not be read, so what it holds is not used.',
  readsEmpty: 'A data file could not be read, so it reads as empty and the next save replaces it.',
  notOpened: 'A data file could not be read, so this {environment} is not opened.', // a {word}: index.js fills it
  themesDropped: 'Saved themes in an older format could not be read and were removed.',
  agentLog: 'The agents\' log could not be written.',
  diskFull: 'The disk is full, so a data file could not be written.',
  locked: 'The data folder may not be written to, so a data file could not be written.',
  writeFailed: 'A data file could not be written.',
});
// The error codes of a write the disk refused: the disk is full, or the folder may not be written.
const DISK_FULL = new Set(['ENOSPC', 'EDQUOT']);
const LOCKED_CODES = new Set(['EACCES', 'EPERM', 'EROFS']);
// Whether `err` is the file system refusing a write or a read of a data file (not a bug in the code).
const diskError = (err) => Boolean(err && typeof err === 'object' && typeof err.syscall === 'string' && (DISK_FULL.has(err.code) || LOCKED_CODES.has(err.code) || err.code === 'EIO'));
// The sentence for a write that failed with `err`.
const writeReason = (err) => (err && DISK_FULL.has(err.code) ? STORAGE_SAY.diskFull : err && LOCKED_CODES.has(err.code) ? STORAGE_SAY.locked : STORAGE_SAY.writeFailed);

// Where storageLine sends its lines: set once by index.js, which picks the log from the file's place (an environment's folder,
// else the host's) and keeps only the file's path inside it. None set (a check, a tool): nothing is written.
let storageSink = null;
function setStorageSink(fn) { storageSink = typeof fn === 'function' ? fn : null; }
// One `storage` line about the data file `file` (an absolute path; `aside`, where it was set aside): `reason` one of
// STORAGE_SAY, `err` the error (only its code is kept), `level` warn unless said, and the safe ids module, space, who. Never
// throws, and never holds the file's contents or its absolute path.
function storageLine({ file, aside = null, reason, err = null, level = 'warn', module = null, space = null, who = null } = {}) {
  try {
    if (storageSink && typeof file === 'string' && file) storageSink({ file, aside, reason, code: err && typeof err.code === 'string' && /^[A-Z0-9_]{1,40}$/.test(err.code) ? err.code : '', level, module, space, who });
  } catch { /* a line is never worth stopping the server for */ }
}

// One page across several logs (the host's "all"): each log's page, merged newest first, cut to 100.
function mergePages(pages) {
  const all = pages.flatMap((p) => p.entries).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return { entries: all.slice(0, PAGE), more: all.length > PAGE || pages.some((p) => p.more) };
}

module.exports = { ServerLog, DayFolder, scrub, errorDetail, mergePages, STORAGE_SAY, storageLine, setStorageSink, diskError, writeReason, dayOf, AREAS, LEVELS, ROLES, REF_ALPHABET, REF_RE, KEEP_DAYS, DAY_MAX_BYTES, PAGE, MAX_READ, FULL, UNFOLDED_MAX };
