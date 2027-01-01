// The one share link piece (documentation/plans/plan-share-link.md, step 1): what every public, no-account link has in
// common, whatever it opens. Lifted out of the Vault's files links (server/vault-share.js, server/vault-store.js) so a
// second kind of link (a module's shared page, server/page-share.js) is not a second copy of security code.
//
// Here:
//   - the token (32 random bytes, base64url), kept as its SHA-256, and sealed beside it where its maker may copy it again;
//   - LinkRecords: a kind's links on disk, one file per module and holder (a space, or a person for the booking kinds,
//     server/booking.js), each { id, name, by, at, ends, passwordHash?, tokenHash, tokenSealed?, opened, ...the kind's own
//     fields }; the end (an ISO time, or null for a link that never ends where the kind allows it), Turn off, the opened
//     count, finding a link by its token with every hash compared in constant time; for a kind whose maker copies the
//     address again (every kind but a visitor's booking), the token also kept sealed with the secrets key beside its hash,
//     and New address;
//   - Copy link (answerAddress): a live link's address again, for its maker only (the Vault's files links and shared pages);
//   - the password: its length rule, kept only as scrypt (server/auth.js), checked off the main thread in a queue;
//   - the limits (Window), counted across every kind of link, so a stranger gets no more tries for there being two;
//   - the public door (mountSharedDoor): GET /shared/<token> (the same page for every token), GET /api/shared/<token>,
//     POST /api/shared/<token>/unlock and its signed cookie, the headers (no indexing, framing, caching or referrer), the
//     one answer for every link that does not open ("This link has ended."), and the catch-all after a kind's own routes;
//   - the embed (plan-booking-pages.md, step 8): GET /embed/<token>, a kind that may be put on a person's own website
//     (a booking page) framed only by the exact https origins its maker listed, and GET /embed.js, the small script that
//     sizes such a frame on that website.
// Each kind says how its links open (its maker's rule, its module on, its space there) and what its answer holds.
'use strict';

const crypto = require('crypto');
const { sameBytes } = require('./same-bytes');
const fs = require('fs');
const path = require('path');
const { hashPassword } = require('./auth');
const { writePrivate } = require('./private-files');

const ENDED = 'This link has ended.';
const LOCKED = 'This link needs its password.';
const WRONG_PASSWORD = 'That password isn\'t right.';
const TOO_MANY = 'Too many tries. Wait a few minutes.';
const COOKIE = 'share_unlock';
const UNLOCK_MS = 60 * 60 * 1000;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const HASH_RE = /^[a-f0-9]{64}$/;
const LINK_ID_RE = /^[a-f0-9]{18}$/;
const SPACE_RE = /^[a-z0-9]{4,16}$/;
const MODULE_RE = /^[a-z][a-z0-9-]{1,31}$/;
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 200;
const WINDOW_MS = 15 * 60 * 1000;
// Wrong passwords: five per link and address in fifteen minutes, thirty per link from anywhere, twenty per address across
// links (of every kind). Lookups of links that don't open: a hundred per address in fifteen minutes.
const TRIES = { linkAddress: 5, link: 30, address: 20, misses: 100 };
// Password checks on the public path run on libuv's threads, never blocking: at most this many at once across the
// server, this many waiting, and this many unlocks a minute for one environment.
const SCRYPT_AT_ONCE = 2;
const SCRYPT_WAITING = 50;
const UNLOCKS_PER_MINUTE = Math.max(1, Number(process.env.SHARE_UNLOCKS_PER_MINUTE) || 60);

// The page's own headers: no framing, no referrer, not indexed, not kept, and a CSP with this site's own files only (its
// scripts, styles, fonts and the share's pictures and media; /viewer/pdf framed for a PDF; nothing from anywhere else).
const PAGE_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; frame-src 'self'; worker-src 'none'; object-src 'none'; manifest-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const PAGE_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': PAGE_CSP,
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};
// The embed's page (/embed/<token>): the same headers but for framing. No X-Frame-Options (it can't name origins, and a DENY
// would win); the CSP's frame-ancestors names the origins its maker listed, else 'none'. It frames nothing itself.
// An origin is exactly https://host[:port], lowercase: letters, digits and hyphens in dot-separated labels, a port 1 to 65535
// with no leading zero; never a wildcard, a path, a scheme other than https, or anything a CSP would read as more. The header and the
// page's height message also take each listed host's www twin (embedTwin).
const EMBED_ORIGINS_MAX = 5;
const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const EMBED_ORIGIN_RE = new RegExp(`^https://${LABEL}(?:\\.${LABEL})*(?::([1-9][0-9]{0,4}))?$`);
// The origin as kept (trimmed, lowercase, no trailing slash), or null when it is not exactly https://host[:port].
function embedOrigin(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase().replace(/\/$/, '');
  const m = EMBED_ORIGIN_RE.exec(s);
  if (!m || s.length > 8 + 253 + 6 || (m[1] && Number(m[1]) > 65535)) return null;
  return s;
}
// The other form of an origin's host, same scheme and port: https://www.example.com for https://example.com and the other way round
// (Thomas, 2026-12-11; no other subdomain, no wildcard). A host that is an IP address (its last label is all digits), `localhost` or any
// single label has none. Null when there is none.
function embedTwin(origin) {
  const m = /^https:\/\/([^:]+)(:[0-9]+)?$/.exec(origin);
  if (!m) return null;
  const host = m[1];
  const bare = host.startsWith('www.') ? host.slice(4) : host;
  const labels = bare.split('.');
  if (labels.length < 2 || /^[0-9]+$/.test(labels[labels.length - 1])) return null;
  return embedOrigin(`https://${host.startsWith('www.') ? bare : `www.${host}`}${m[2] || ''}`);
}
// What an embed page may be framed by, and what it tells its height: the kept origins (each checked again, never trusted from disk,
// at most five) and then each one's www twin. The twins are not counted in the five and a twin already listed is not added twice.
function embedAllowed(origins) {
  const list = [...new Set((Array.isArray(origins) ? origins : []).map(embedOrigin).filter(Boolean))].slice(0, EMBED_ORIGINS_MAX);
  return [...new Set([...list, ...list.map(embedTwin).filter(Boolean)])];
}
// The frame-ancestors source list for a kept list of origins.
function frameAncestors(origins) {
  const list = embedAllowed(origins);
  return list.length ? list.join(' ') : "'none'";
}
const embedHeaders = (origins) => {
  const { 'X-Frame-Options': _deny, ...rest } = PAGE_HEADERS;
  const csp = PAGE_CSP.replace("frame-src 'self'", "frame-src 'none'").replace("frame-ancestors 'none'", `frame-ancestors ${frameAncestors(origins)}`);
  return { ...rest, 'Content-Security-Policy': csp };
};
// /embed.js: loaded by another site's page, so readable cross-origin; it holds nothing secret and changes rarely.
const EMBED_SCRIPT_HEADERS = {
  'Content-Type': 'text/javascript; charset=utf-8',
  'Cache-Control': 'public, max-age=604800',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'cross-origin',
  'Referrer-Policy': 'no-referrer',
};
// Every public answer's headers, the JSON ones and the files alike.
const API_HEADERS = {
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
};

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const newToken = () => crypto.randomBytes(32).toString('base64url');
const tokenHash = (token) => sha256(token);

class LinkError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// The password a person gave a link, checked: '' for none, else throws one plain sentence.
function checkPasswordText(password) {
  if (typeof password !== 'string' || password.length > PASSWORD_MAX) throw new LinkError('That password is too long.');
  if (password && password.length < PASSWORD_MIN) throw new LinkError(`A password needs at least ${PASSWORD_MIN} characters.`);
  return password;
}

// One kind's links on disk: <modulesDir>/<module id>/<folder>/<holder>-<holder id><suffix>, { <link id>: link }. `holder`:
// whose the links are, 'space' (a space's id) or 'person' (a person's key; both are 4 to 16 lowercase letters and digits).
// `never`: whether a link of this kind may have no end (ends: null); where it may not, a link without a good end is ended.
// `seal(token)` and `open(sealed)`: given for a kind whose maker may copy its address again, so the token is kept sealed
// beside its hash (tokenOf answers it); a link is still only ever found by its hash.
class LinkRecords {
  constructor({ modulesDir, folder, suffix = '.json', holder = 'space', never = false, seal = null, open = null, now = () => Date.now() }) {
    if (holder !== 'space' && holder !== 'person') throw new Error(`unknown link holder: ${holder}`);
    this.modulesDir = modulesDir;
    this.folder = folder;
    this.suffix = suffix;
    this.holder = holder;
    this.never = never;
    this.seal = typeof seal === 'function' ? seal : null;
    this.open = typeof open === 'function' ? open : null;
    this.now = now;
    this.cache = new Map(); // "<module>|<holder id>" -> Map(link id -> link)
    this.openedPending = new Set();
    const esc = suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    this.fileRe = new RegExp(`^${holder}-([a-z0-9]{4,16})${esc}$`);
    // What findByToken calls the holder: { spaceId } or { personKey }.
    this.holderField = holder === 'space' ? 'spaceId' : 'personKey';
  }

  file(moduleId, holderId) {
    if (!MODULE_RE.test(String(moduleId)) || !SPACE_RE.test(String(holderId))) throw new LinkError('not a valid id');
    return path.join(this.modulesDir, moduleId, this.folder, `${this.holder}-${holderId}${this.suffix}`);
  }

  map(moduleId, holderId) {
    const key = `${moduleId}|${holderId}`;
    let map = this.cache.get(key);
    if (map) return map;
    map = new Map();
    let raw = null;
    try { raw = JSON.parse(fs.readFileSync(this.file(moduleId, holderId), 'utf8')); } catch (err) { if (err instanceof LinkError) throw err; }
    if (raw && typeof raw === 'object') for (const [id, s] of Object.entries(raw)) if (LINK_ID_RE.test(id) && s && typeof s === 'object' && HASH_RE.test(String(s.tokenHash))) map.set(id, s);
    this.cache.set(key, map);
    return map;
  }

  save(moduleId, holderId) {
    const map = this.map(moduleId, holderId);
    const file = this.file(moduleId, holderId);
    if (!map.size) return void fs.rmSync(file, { force: true });
    writePrivate(file, JSON.stringify(Object.fromEntries(map)));
  }

  // Whether a link still opens by its end: before its end, or never ending where this kind allows it.
  live(link) {
    if (!link) return false;
    if (link.ends === null) return this.never;
    return Date.parse(link.ends) > this.now();
  }

  // A token's hash, and for a kind that keeps it, its sealed copy: the fields a link keeps of its token.
  tokenFields(token) {
    if (!this.seal) return { tokenHash: tokenHash(token) };
    const sealed = this.seal(token);
    if (typeof sealed !== 'string' || !sealed) throw new LinkError('The address could not be kept. Ask the admin to check the server\'s secrets key.', 500);
    return { tokenHash: tokenHash(token), tokenSealed: sealed };
  }

  // A new link: { link (the stored record), token } -- for a kind that does not seal it, the token only here, never again.
  // `days` a number of days, or null for no end (the caller has checked it is one its kind allows), or `ends` an exact end
  // (milliseconds) instead; `fields` the kind's own fields.
  add(moduleId, holderId, { name, by, days, ends, password = '', fields = {} }) {
    checkPasswordText(password);
    const at = this.now();
    const endsAt = ends !== undefined ? ends : days === null ? null : at + days * 86400000;
    if (endsAt === null && !this.never) throw new LinkError('A link needs an end.');
    if (endsAt !== null && !Number.isFinite(endsAt)) throw new LinkError('A link needs an end.');
    const map = this.map(moduleId, holderId);
    const token = newToken();
    const link = {
      id: crypto.randomBytes(9).toString('hex'), name, ...fields, by: String(by), at: new Date(at).toISOString(),
      ends: endsAt === null ? null : new Date(endsAt).toISOString(),
      ...(password ? { passwordHash: hashPassword(password) } : {}), ...this.tokenFields(token), opened: 0,
    };
    map.set(link.id, link);
    try {
      this.save(moduleId, holderId);
    } catch (err) {
      map.delete(link.id);
      throw err;
    }
    return { link, token };
  }

  // The token of a link whose kind keeps it sealed, for its maker to copy again; null when it can't be opened (no key,
  // or another key) or the kind does not keep it.
  tokenOf(moduleId, holderId, id) {
    const s = this.get(moduleId, holderId, id);
    if (!s || !this.live(s) || !this.open || typeof s.tokenSealed !== 'string') return null;
    const token = this.open(s.tokenSealed);
    // Only a token that is still this link's: a sealed copy that does not match its hash is no token.
    return typeof token === 'string' && TOKEN_RE.test(token) && tokenHash(token) === s.tokenHash ? token : null;
  }

  // Whether `by` may be offered Copy link for a stored link: its maker, and its token was kept sealed (a link made before
  // tokens were sealed has none).
  canCopy(link, by) {
    return Boolean(link) && link.by === by && typeof link.tokenSealed === 'string';
  }

  // New address: a new token for a live link, the old one ending at once. Answers { link, token }; put back as it was
  // if the save fails.
  rotate(moduleId, holderId, id, missing = 'There is no such share link.') {
    const s = this.get(moduleId, holderId, id);
    if (!s || !this.live(s)) throw new LinkError(missing, 404);
    const token = newToken();
    const link = this.change(moduleId, holderId, id, this.tokenFields(token), missing);
    return { link, token };
  }

  // The links of a holder that still open by their end, oldest first (the ended ones go first).
  list(moduleId, holderId) {
    this.dropEnded(moduleId, holderId);
    return [...this.map(moduleId, holderId).values()].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  }

  // A link past its end opens nothing and can't be made to again, so it goes: from the list, and from the cap. Answers how
  // many went.
  dropEnded(moduleId, holderId) {
    const map = this.map(moduleId, holderId);
    let gone = 0;
    for (const [id, s] of map) if (!this.live(s)) { map.delete(id); gone += 1; }
    if (gone) this.save(moduleId, holderId);
    return gone;
  }

  // The stored link by its id, or null.
  get(moduleId, holderId, id) {
    if (!LINK_ID_RE.test(String(id))) return null;
    return this.map(moduleId, holderId).get(String(id)) || null;
  }

  // Sets `changes` on a live link and saves; put back as it was if the save fails. Answers the stored link.
  change(moduleId, holderId, id, changes, missing = 'There is no such share link.') {
    const s = this.get(moduleId, holderId, id);
    if (!s || !this.live(s)) throw new LinkError(missing, 404);
    const before = {};
    for (const k of Object.keys(changes)) before[k] = s[k];
    Object.assign(s, changes);
    try {
      this.save(moduleId, holderId);
    } catch (err) {
      Object.assign(s, before);
      throw err;
    }
    return s;
  }

  // One more opening (its maker sees the count; no address or person is kept). Written a few seconds later, once for a
  // burst of openings; the count in memory is what the maker reads. A holder forgotten meanwhile writes nothing back.
  noteOpened(moduleId, holderId, id) {
    const s = this.get(moduleId, holderId, id);
    if (!s) return;
    s.opened = (Number(s.opened) || 0) + 1;
    const key = `${moduleId}|${holderId}`;
    if (this.openedPending.has(key)) return;
    this.openedPending.add(key);
    setTimeout(() => {
      this.openedPending.delete(key);
      if (!this.cache.has(key)) return;
      try { this.save(moduleId, holderId); } catch { /* a count is not worth an error */ }
    }, 5000).unref();
  }

  // Turn a link off: true when there was one.
  revoke(moduleId, holderId, id) {
    const map = this.map(moduleId, holderId);
    if (!map.delete(String(id))) return false;
    this.save(moduleId, holderId);
    return true;
  }

  // The link a token opens among a module's holders: { spaceId, link } (a space's) or { personKey, link } (a person's),
  // the stored record, or null for a wrong or ended one. Every link's hash is compared in constant time, so how long it
  // takes says nothing about the token.
  findByToken(moduleId, token) {
    if (typeof token !== 'string' || !TOKEN_RE.test(token)) return null;
    const want = Buffer.from(tokenHash(token), 'hex');
    let found = null;
    for (const holderId of this.holdersOf(moduleId)) {
      for (const s of this.map(moduleId, holderId).values()) {
        if (sameBytes(want, Buffer.from(s.tokenHash, 'hex')) && !found) found = { [this.holderField]: holderId, link: s };
      }
    }
    if (!found || !this.live(found.link)) return null;
    return found;
  }

  // The spaces (or people) a module has links of this kind for.
  holdersOf(moduleId) {
    let names = [];
    try { names = fs.readdirSync(path.join(this.modulesDir, moduleId, this.folder)); } catch { /* none */ }
    return names.map((n) => this.fileRe.exec(n)?.[1]).filter(Boolean);
  }

  // The modules with links of this kind (folders under modulesDir holding this kind's folder).
  modulesWith() {
    let names = [];
    try { names = fs.readdirSync(this.modulesDir, { withFileTypes: true }).filter((d) => d.isDirectory() && MODULE_RE.test(d.name)).map((d) => d.name); } catch { /* none */ }
    return names.filter((id) => this.holdersOf(id).length);
  }

  // One holder's links of a module go: its file and what is kept of it in memory. Answers how many went.
  forget(moduleId, holderId) {
    const key = `${moduleId}|${holderId}`;
    const file = this.file(moduleId, holderId);
    const gone = fs.existsSync(file) ? this.map(moduleId, holderId).size : 0;
    fs.rmSync(file, { force: true });
    this.cache.delete(key);
    return gone;
  }

  // What is kept in memory of a module's links goes (its files went with a folder removed by the caller).
  uncache(moduleId) {
    for (const key of [...this.cache.keys()]) if (key.startsWith(`${moduleId}|`)) this.cache.delete(key);
  }

  // Every link of a module ends for good (it was turned off or uninstalled): each holder's file goes. Answers how many.
  dropModule(moduleId) {
    if (!MODULE_RE.test(String(moduleId))) return 0;
    let gone = 0;
    for (const holderId of this.holdersOf(moduleId)) gone += this.forget(moduleId, holderId);
    this.uncache(moduleId);
    return gone;
  }

  // A deleted holder (a space for a space's links, a person for a person's) takes its links, in every module. Answers how
  // many went.
  forgetHolder(holderId) {
    if (!SPACE_RE.test(String(holderId))) return 0;
    let gone = 0;
    for (const moduleId of this.modulesWith()) gone += this.forget(moduleId, holderId);
    return gone;
  }

  // A deleted space takes its links, in every module (nothing for a kind held by people). Answers how many went.
  forgetSpace(spaceId) {
    return this.holder === 'space' ? this.forgetHolder(spaceId) : 0;
  }

  // A deleted person takes their links, in every module (nothing for a kind held by spaces). Answers how many went.
  forgetPerson(personKey) {
    return this.holder === 'person' ? this.forgetHolder(personKey) : 0;
  }

  // Once at start: half-written files and the links of holders that no longer exist go. Answers how many holders' links went.
  sweep(holderExists) {
    let gone = 0;
    let names = [];
    try { names = fs.readdirSync(this.modulesDir, { withFileTypes: true }).filter((d) => d.isDirectory() && MODULE_RE.test(d.name)).map((d) => d.name); } catch { /* none */ }
    for (const moduleId of names) {
      const dir = path.join(this.modulesDir, moduleId, this.folder);
      try { for (const n of fs.readdirSync(dir)) if (n.endsWith('.tmp')) fs.rmSync(path.join(dir, n), { force: true }); } catch { /* none */ }
      for (const holderId of this.holdersOf(moduleId)) if (holderExists && !holderExists(holderId)) { this.forget(moduleId, holderId); gone += 1; }
    }
    return gone;
  }

  // Every holder's links past their end go, in every module (a kind whose ended links must not stay on disk, such as a
  // visitor's details, runs this on a timer). Answers how many went.
  dropAllEnded() {
    let gone = 0;
    for (const moduleId of this.modulesWith()) for (const holderId of this.holdersOf(moduleId)) gone += this.dropEnded(moduleId, holderId);
    return gone;
  }
}

// Copy link: a link's address again, for the person who made it and nobody else (not an owner or a moderator, who may turn
// it off), and only while it opens. `records` the kind's LinkRecords; `opens(token)` the kind's own open (its maker's rule,
// its module on, its space there). The one signed-in answer, after the making one, that holds a token.
function answerAddress(res, { records, moduleId, holderId, id, by, opens, missing = 'There is no such share link.' }) {
  res.set('Cache-Control', 'private, no-store');
  const s = records.get(moduleId, holderId, id);
  if (!s || !records.live(s)) return res.status(404).json({ error: missing });
  if (s.by !== by) return res.status(403).json({ error: 'Only the person who made this link can copy it.' });
  const token = records.tokenOf(moduleId, holderId, s.id);
  if (!token) return res.status(409).json({ error: 'This link can\'t be copied again. Make a new link to get one you can copy.' });
  if (!opens(token)) return res.status(409).json({ error: 'This link doesn\'t open right now, so it can\'t be copied.' });
  return res.json({ url: `/shared/${token}` });
}

// Counts in a window, bounded however many keys come: past `max` the oldest go. A window whose keys can't be made up by
// a stranger (the links that exist) takes Infinity, so nobody can push its counts out.
class Window {
  constructor(ms, max = 10000) { this.ms = ms; this.max = max; this.hits = new Map(); }
  count(key) {
    const e = this.hits.get(key);
    if (!e || Date.now() - e.first > this.ms) return 0;
    return e.n;
  }
  add(key) {
    const now = Date.now();
    const e = this.hits.get(key);
    if (!e || now - e.first > this.ms) { this.hits.delete(key); this.hits.set(key, { first: now, n: 1 }); } else e.n += 1;
    if (this.hits.size > this.max) for (const k of this.hits.keys()) { if (this.hits.size <= this.max) break; this.hits.delete(k); }
    return this.hits.get(key).n;
  }
  clear(key) { this.hits.delete(key); }
  // One count taken back (a try that was right).
  sub(key) { const e = this.hits.get(key); if (e && e.n > 1) e.n -= 1; else this.hits.delete(key); }
  // Seconds until the window of `key` ends.
  left(key) {
    const e = this.hits.get(key);
    return e ? Math.max(1, Math.ceil((e.first + this.ms - Date.now()) / 1000)) : 1;
  }
}

// scrypt as server/auth.js makes it, off the main thread and queued: true or false, or null when too many wait.
const scryptQueue = [];
let scryptRunning = 0;
function checkPassword(password, stored) {
  return new Promise((resolve) => {
    const [kind, salt, hash] = String(stored).split('$');
    if (kind !== 'scrypt' || !salt || !hash) return resolve(false);
    if (scryptQueue.length >= SCRYPT_WAITING) return resolve(null);
    scryptQueue.push({ password, salt, hash, resolve });
    pump();
  });
}
function pump() {
  while (scryptRunning < SCRYPT_AT_ONCE && scryptQueue.length) {
    const job = scryptQueue.shift();
    scryptRunning += 1;
    crypto.scrypt(String(job.password), job.salt, 32, (err, key) => {
      scryptRunning -= 1;
      job.resolve(!err && sameBytes(key, Buffer.from(job.hash, 'hex')));
      pump();
    });
  }
}

// --- the public door ------------------------------------------------------------------------------------------------
// mountSharedDoor(app, { kinds, store, auth, slugOf, sharePage, embedPage?, embedScript? }) mounts the public routes every
// kind of link shares. A kind: { name, open(token) -> found | null, answer(req, res, found), routes?(app, access),
// embed?(found) -> [origin] }: a kind with `embed` may be put on its maker's own website at /embed/<token>, framed by the
// origins it answers (none: 'none'); every other link, and one that does not open, answers /embed/<token> as ended. `found` holds at least
// { moduleId, spaceId (or personKey, for a kind held by a person), link } (the stored record: id, tokenHash, passwordHash?, ends). `access(req, res)` answers a kind's
// own route the same way: the headers, the token (a link of that kind only), then the password; null after the refusal
// is sent. Of its maker a kind's answer names only a first name (one who left shows none). No route here reads a session:
// a cookie that comes along is never looked at but for the link's own unlock cookie.
function mountSharedDoor(app, deps) {
  const { kinds, store, auth, slugOf, sharePage, embedPage, embedScript } = deps;
  const tries = new Window(WINDOW_MS); // wrong passwords per address, and per link and address
  const linkTries = new Window(WINDOW_MS, Infinity); // per link: its keys are the links that exist, so it can't be pushed out
  const unlocks = new Window(60 * 1000); // unlocks a minute per environment
  const misses = new Window(WINDOW_MS);
  setInterval(() => {
    for (const w of [tries, linkTries, unlocks, misses]) for (const [k, e] of w.hits) if (Date.now() - e.first > w.ms) w.hits.delete(k);
  }, 60000).unref();

  const address = (req) => `${slugOf()}|${req.ip || 'unknown'}`;

  // The link a token opens here, of whichever kind: each kind is asked (each compares every hash it holds).
  function openLink(token) {
    if (typeof token !== 'string' || !TOKEN_RE.test(token)) return null;
    let found = null;
    for (const kind of kinds) {
      const f = kind.open(token);
      if (f && !found) found = { ...f, kind };
    }
    return found;
  }

  const endsAt = (link) => (link.ends === null ? Infinity : Date.parse(link.ends));
  const cookieMac = (found, exp) => crypto.createHmac('sha256', store.sessionSecret)
    .update(`${COOKIE}\n${slugOf()}\n${found.moduleId}\n${found.spaceId || `person-${found.personKey}`}\n${found.link.id}\n${found.link.tokenHash}\n${found.link.passwordHash || ''}\n${found.link.ends === null ? 'never' : found.link.ends}\n${exp}`)
    .digest('base64url');
  function unlocked(req, found) {
    if (!found.link.passwordHash) return true;
    const raw = auth.parseCookies(req.get('cookie') || '')[COOKIE];
    const m = /^(\d{10,16})\.([A-Za-z0-9_-]{43})$/.exec(String(raw || ''));
    if (!m) return false;
    const exp = Number(m[1]);
    if (!(exp > Date.now()) || exp > endsAt(found.link)) return false;
    return sameBytes(cookieMac(found, exp), m[2]);
  }

  // A link that doesn't open: counted against the address, answered as ended.
  function missed(res, addr) {
    if (misses.count(addr) >= TRIES.misses) return res.status(429).set('Retry-After', String(misses.left(addr))).json({ error: TOO_MANY });
    misses.add(addr);
    return res.status(404).json({ error: ENDED, ended: true });
  }

  // Each public route: the headers, then the token (its end, its maker, its module), then the password. Misses are
  // counted only for links that don't open; a link that does open is never held up by them.
  function access(req, res, { needUnlock = true, only = null } = {}) {
    res.set(API_HEADERS);
    const found = openLink(req.params.token);
    // A kind's own routes open only links of that kind: any other answers as one that has ended.
    if (!found || (only && found.kind !== only)) { missed(res, address(req)); return null; }
    if (needUnlock && !unlocked(req, found)) { res.status(401).json({ error: LOCKED, password: true }); return null; }
    return found;
  }

  const sendPage = (req, res) => {
    res.set(PAGE_HEADERS);
    res.sendFile(sharePage, { dotfiles: 'allow', headers: PAGE_HEADERS }, (err) => {
      if (!err || res.headersSent) return;
      res.status(404).type('text').send(ENDED);
    });
  };
  app.get('/shared/:token', sendPage);
  app.get('/shared.html', sendPage); // the same file by its name gets the same headers (express.static would not)

  // The embed: the page for a link of a kind that may be embedded, framed only by the origins it lists. Anything else -- no
  // such link, an ended or paused one, a link of another kind -- gets one answer, the same bytes and headers, and counts
  // as a miss, as the API's do. The page file is never served by its own name (the static files pass it over).
  if (embedPage) {
    app.get('/embed/:token', (req, res) => {
      const found = openLink(req.params.token);
      const origins = found && typeof found.kind.embed === 'function' ? found.kind.embed(found) : null;
      if (!Array.isArray(origins)) {
        const addr = address(req);
        res.set(embedHeaders([]));
        if (misses.count(addr) >= TRIES.misses) return res.status(429).set('Retry-After', String(misses.left(addr))).type('text').send(TOO_MANY);
        misses.add(addr);
        return res.status(404).type('text').send(ENDED);
      }
      const headers = embedHeaders(origins);
      res.set(headers);
      res.sendFile(embedPage, { dotfiles: 'allow', headers }, (err) => {
        if (!err || res.headersSent) return;
        res.status(404).type('text').send(ENDED);
      });
    });
  }
  if (embedScript) {
    app.get('/embed.js', (_req, res) => {
      res.sendFile(embedScript, { dotfiles: 'allow', headers: EMBED_SCRIPT_HEADERS }, (err) => {
        if (!err || res.headersSent) return;
        res.status(404).type('text').send('Not found.');
      });
    });
  }

  app.get('/api/shared/:token', (req, res) => {
    const found = access(req, res);
    if (!found) return;
    found.kind.answer(req, res, found);
  });

  app.post('/api/shared/:token/unlock', async (req, res) => {
    res.set(API_HEADERS);
    const addr = address(req);
    const found = openLink(req.params.token);
    if (!found) return missed(res, addr);
    // Nothing to check: no password, or the cookie already says it was right. No limit applies.
    if (!found.link.passwordHash || unlocked(req, found)) return res.json({ ok: true });
    const link = `${slugOf()}|${found.moduleId}|${found.link.id}`;
    const keys = [[tries, addr, TRIES.address], [tries, `${link}|${addr}`, TRIES.linkAddress], [linkTries, link, TRIES.link]];
    const over = keys.find(([w, k, most]) => w.count(k) >= most);
    if (over) return res.status(429).set('Retry-After', String(over[0].left(over[1]))).json({ error: TOO_MANY });
    const env = slugOf();
    if (unlocks.count(env) >= UNLOCKS_PER_MINUTE) return res.status(429).set('Retry-After', String(unlocks.left(env))).json({ error: TOO_MANY });
    const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, PASSWORD_MAX) : '';
    // Counted before the check, so tries sent at once can't all pass the limit; a right one is taken back below.
    unlocks.add(env);
    let most = 0; // the wait grows with this address's own tries, never with other people's
    for (const [w, k] of keys) { const n = w.add(k); if (w !== linkTries) most = Math.max(most, n); }
    // A growing wait after the first wrong tries: 0, 0, 0.5, 1, 2, 4 s ... at most 8.
    const wait = most > 2 ? Math.min(8000, 500 * 2 ** (most - 3)) : 0;
    if (wait) await new Promise((r) => setTimeout(r, wait));
    const right = await checkPassword(password, found.link.passwordHash);
    if (right === null) return res.status(429).set('Retry-After', '5').json({ error: TOO_MANY });
    // The link may have ended or been turned off while waiting.
    const still = openLink(req.params.token);
    if (!still || still.link.id !== found.link.id) return res.status(404).json({ error: ENDED, ended: true });
    if (!right) return res.status(401).json({ error: WRONG_PASSWORD });
    tries.clear(`${link}|${addr}`); // a right password clears its link and address, and takes its try back from the others
    linkTries.sub(link);
    tries.sub(addr);
    const exp = Math.min(Date.now() + UNLOCK_MS, endsAt(found.link));
    res.cookie(COOKIE, `${exp}.${cookieMac(found, exp)}`, { httpOnly: true, sameSite: 'strict', secure: auth.isSecure(req), path: `/api/shared/${req.params.token}`, maxAge: Math.max(0, exp - Date.now()) });
    res.json({ ok: true });
  });

  // A kind's own routes under /api/shared/<token>/..., each opened through `access`.
  // `address(req)` is the key a kind counts its own limits by (the environment and the address, as these windows do).
  for (const kind of kinds) if (typeof kind.routes === 'function') kind.routes(app, (req, res, o = {}) => access(req, res, { ...o, only: kind }), { address });
  // Anything else under /api/shared/ answers as a link that has ended, so no other route is reachable from a link.
  app.use('/api/shared', (req, res) => res.status(404).set(API_HEADERS).json({ error: ENDED, ended: true }));
}

module.exports = {
  LinkRecords, answerAddress, LinkError, Window, mountSharedDoor, checkPasswordText, newToken, tokenHash,
  ENDED, COOKIE, TOKEN_RE, PAGE_CSP, PAGE_HEADERS, API_HEADERS, TRIES, UNLOCKS_PER_MINUTE, PASSWORD_MIN,
  embedOrigin, embedAllowed, frameAncestors, embedHeaders, EMBED_ORIGINS_MAX, EMBED_SCRIPT_HEADERS,
};
