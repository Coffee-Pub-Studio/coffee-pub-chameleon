// The one share link piece (documentation/plans/plan-share-link.md, step 1): what every public, no-account link has in
// common, whatever it opens. Lifted out of the Vault's files links (server/vault-share.js, server/vault-store.js) so a
// second kind of link (a module's shared page, server/page-share.js) is not a second copy of security code.
//
// Here:
//   - the token (32 random bytes, base64url, given to its maker once) and its SHA-256, the only thing kept;
//   - LinkRecords: a kind's links on disk, one file per module and space, each { id, name, by, at, ends, passwordHash?,
//     tokenHash, opened, ...the kind's own fields }; the end (an ISO time, or null for a link that never ends where the
//     kind allows it), Turn off, the opened count, finding a link by its token with every hash compared in constant time;
//   - the password: its length rule, kept only as scrypt (server/auth.js), checked off the main thread in a queue;
//   - the limits (Window), counted across every kind of link, so a stranger gets no more tries for there being two;
//   - the public door (mountSharedDoor): GET /shared/<token> (the same page for every token), GET /api/shared/<token>,
//     POST /api/shared/<token>/unlock and its signed cookie, the headers (no indexing, framing, caching or referrer), the
//     one answer for every link that does not open ("This link has ended."), and the catch-all after a kind's own routes.
// Each kind says how its links open (its maker's rule, its module on, its space there) and what its answer holds.
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { hashPassword } = require('./auth');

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

// Writes `data` to `file` by way of a temp file beside it and a rename, so a crash leaves the old file or the new one.
function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmp, data, { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}

// One kind's links on disk: <modulesDir>/<module id>/<folder>/space-<space id><suffix>, { <link id>: link }. `never`:
// whether a link of this kind may have no end (ends: null); where it may not, a link without a good end is ended.
class LinkRecords {
  constructor({ modulesDir, folder, suffix = '.json', never = false, now = () => Date.now() }) {
    this.modulesDir = modulesDir;
    this.folder = folder;
    this.suffix = suffix;
    this.never = never;
    this.now = now;
    this.cache = new Map(); // "<module>|<space>" -> Map(link id -> link)
    this.openedPending = new Set();
    const esc = suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    this.fileRe = new RegExp(`^space-([a-z0-9]{4,16})${esc}$`);
  }

  file(moduleId, spaceId) {
    if (!MODULE_RE.test(String(moduleId)) || !SPACE_RE.test(String(spaceId))) throw new LinkError('not a valid id');
    return path.join(this.modulesDir, moduleId, this.folder, `space-${spaceId}${this.suffix}`);
  }

  map(moduleId, spaceId) {
    const key = `${moduleId}|${spaceId}`;
    let map = this.cache.get(key);
    if (map) return map;
    map = new Map();
    let raw = null;
    try { raw = JSON.parse(fs.readFileSync(this.file(moduleId, spaceId), 'utf8')); } catch (err) { if (err instanceof LinkError) throw err; }
    if (raw && typeof raw === 'object') for (const [id, s] of Object.entries(raw)) if (LINK_ID_RE.test(id) && s && typeof s === 'object' && HASH_RE.test(String(s.tokenHash))) map.set(id, s);
    this.cache.set(key, map);
    return map;
  }

  save(moduleId, spaceId) {
    const map = this.map(moduleId, spaceId);
    const file = this.file(moduleId, spaceId);
    if (!map.size) return void fs.rmSync(file, { force: true });
    writeAtomic(file, JSON.stringify(Object.fromEntries(map)));
  }

  // Whether a link still opens by its end: before its end, or never ending where this kind allows it.
  live(link) {
    if (!link) return false;
    if (link.ends === null) return this.never;
    return Date.parse(link.ends) > this.now();
  }

  // A new link: { link (the stored record), token } -- the token only here, never again. `days` a number of days, or
  // null for no end (the caller has checked it is one its kind allows); `fields` the kind's own fields.
  add(moduleId, spaceId, { name, by, days, password = '', fields = {} }) {
    checkPasswordText(password);
    if (days === null && !this.never) throw new LinkError('A link needs an end.');
    const map = this.map(moduleId, spaceId);
    const token = newToken();
    const at = this.now();
    const link = {
      id: crypto.randomBytes(9).toString('hex'), name, ...fields, by: String(by), at: new Date(at).toISOString(),
      ends: days === null ? null : new Date(at + days * 86400000).toISOString(),
      ...(password ? { passwordHash: hashPassword(password) } : {}), tokenHash: tokenHash(token), opened: 0,
    };
    map.set(link.id, link);
    try {
      this.save(moduleId, spaceId);
    } catch (err) {
      map.delete(link.id);
      throw err;
    }
    return { link, token };
  }

  // The links of a space that still open by their end, oldest first (the ended ones go first).
  list(moduleId, spaceId) {
    this.dropEnded(moduleId, spaceId);
    return [...this.map(moduleId, spaceId).values()].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  }

  // A link past its end opens nothing and can't be made to again, so it goes: from the list, and from the cap.
  dropEnded(moduleId, spaceId) {
    const map = this.map(moduleId, spaceId);
    let changed = false;
    for (const [id, s] of map) if (!this.live(s)) { map.delete(id); changed = true; }
    if (changed) this.save(moduleId, spaceId);
  }

  // The stored link by its id, or null.
  get(moduleId, spaceId, id) {
    if (!LINK_ID_RE.test(String(id))) return null;
    return this.map(moduleId, spaceId).get(String(id)) || null;
  }

  // Sets `changes` on a live link and saves; put back as it was if the save fails. Answers the stored link.
  change(moduleId, spaceId, id, changes, missing = 'There is no such share link.') {
    const s = this.get(moduleId, spaceId, id);
    if (!s || !this.live(s)) throw new LinkError(missing, 404);
    const before = {};
    for (const k of Object.keys(changes)) before[k] = s[k];
    Object.assign(s, changes);
    try {
      this.save(moduleId, spaceId);
    } catch (err) {
      Object.assign(s, before);
      throw err;
    }
    return s;
  }

  // One more opening (its maker sees the count; no address or person is kept). Written a few seconds later, once for a
  // burst of openings; the count in memory is what the maker reads. A space forgotten meanwhile writes nothing back.
  noteOpened(moduleId, spaceId, id) {
    const s = this.get(moduleId, spaceId, id);
    if (!s) return;
    s.opened = (Number(s.opened) || 0) + 1;
    const key = `${moduleId}|${spaceId}`;
    if (this.openedPending.has(key)) return;
    this.openedPending.add(key);
    setTimeout(() => {
      this.openedPending.delete(key);
      if (!this.cache.has(key)) return;
      try { this.save(moduleId, spaceId); } catch { /* a count is not worth an error */ }
    }, 5000).unref();
  }

  // Turn a link off: true when there was one.
  revoke(moduleId, spaceId, id) {
    const map = this.map(moduleId, spaceId);
    if (!map.delete(String(id))) return false;
    this.save(moduleId, spaceId);
    return true;
  }

  // The link a token opens among a module's spaces: { spaceId, link } (the stored record), or null for a wrong or ended
  // one. Every link's hash is compared in constant time, so how long it takes says nothing about the token.
  findByToken(moduleId, token) {
    if (typeof token !== 'string' || !TOKEN_RE.test(token)) return null;
    const want = Buffer.from(tokenHash(token), 'hex');
    let found = null;
    for (const spaceId of this.spacesOf(moduleId)) {
      for (const s of this.map(moduleId, spaceId).values()) {
        if (crypto.timingSafeEqual(want, Buffer.from(s.tokenHash, 'hex')) && !found) found = { spaceId, link: s };
      }
    }
    if (!found || !this.live(found.link)) return null;
    return found;
  }

  // The spaces a module has links of this kind in.
  spacesOf(moduleId) {
    let names = [];
    try { names = fs.readdirSync(path.join(this.modulesDir, moduleId, this.folder)); } catch { /* none */ }
    return names.map((n) => this.fileRe.exec(n)?.[1]).filter(Boolean);
  }

  // The modules with links of this kind (folders under modulesDir holding this kind's folder).
  modulesWith() {
    let names = [];
    try { names = fs.readdirSync(this.modulesDir, { withFileTypes: true }).filter((d) => d.isDirectory() && MODULE_RE.test(d.name)).map((d) => d.name); } catch { /* none */ }
    return names.filter((id) => this.spacesOf(id).length);
  }

  // One space's links of a module go: its file and what is kept of it in memory. Answers how many went.
  forget(moduleId, spaceId) {
    const key = `${moduleId}|${spaceId}`;
    const file = this.file(moduleId, spaceId);
    const gone = fs.existsSync(file) ? this.map(moduleId, spaceId).size : 0;
    fs.rmSync(file, { force: true });
    this.cache.delete(key);
    return gone;
  }

  // What is kept in memory of a module's links goes (its files went with a folder removed by the caller).
  uncache(moduleId) {
    for (const key of [...this.cache.keys()]) if (key.startsWith(`${moduleId}|`)) this.cache.delete(key);
  }

  // Every link of a module ends for good (it was turned off or uninstalled): each space's file goes. Answers how many.
  dropModule(moduleId) {
    if (!MODULE_RE.test(String(moduleId))) return 0;
    let gone = 0;
    for (const spaceId of this.spacesOf(moduleId)) gone += this.forget(moduleId, spaceId);
    this.uncache(moduleId);
    return gone;
  }

  // A deleted space takes its links, in every module. Answers how many went.
  forgetSpace(spaceId) {
    if (!SPACE_RE.test(String(spaceId))) return 0;
    let gone = 0;
    for (const moduleId of this.modulesWith()) gone += this.forget(moduleId, spaceId);
    return gone;
  }

  // Once at start: half-written files and the links of spaces that no longer exist go. Answers how many spaces' links went.
  sweep(spaceExists) {
    let gone = 0;
    let names = [];
    try { names = fs.readdirSync(this.modulesDir, { withFileTypes: true }).filter((d) => d.isDirectory() && MODULE_RE.test(d.name)).map((d) => d.name); } catch { /* none */ }
    for (const moduleId of names) {
      const dir = path.join(this.modulesDir, moduleId, this.folder);
      try { for (const n of fs.readdirSync(dir)) if (n.endsWith('.tmp')) fs.rmSync(path.join(dir, n), { force: true }); } catch { /* none */ }
      for (const spaceId of this.spacesOf(moduleId)) if (spaceExists && !spaceExists(spaceId)) { this.forget(moduleId, spaceId); gone += 1; }
    }
    return gone;
  }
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
      const expected = Buffer.from(job.hash, 'hex');
      job.resolve(!err && key.length === expected.length && crypto.timingSafeEqual(key, expected));
      pump();
    });
  }
}

// --- the public door ------------------------------------------------------------------------------------------------
// mountSharedDoor(app, { kinds, store, auth, slugOf, sharePage }) mounts the public routes every kind of link shares.
// A kind: { name, open(token) -> found | null, answer(req, res, found), routes?(app, access) }. `found` holds at least
// { moduleId, spaceId, link } (the stored record: id, tokenHash, passwordHash?, ends). `access(req, res)` answers a kind's
// own route the same way: the headers, the token (a link of that kind only), then the password; null after the refusal
// is sent. Of its maker a kind's answer names only a first name (one who left shows none). No route here reads a session:
// a cookie that comes along is never looked at but for the link's own unlock cookie.
function mountSharedDoor(app, deps) {
  const { kinds, store, auth, slugOf, sharePage } = deps;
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
    .update(`${COOKIE}\n${slugOf()}\n${found.moduleId}\n${found.spaceId}\n${found.link.id}\n${found.link.tokenHash}\n${found.link.passwordHash || ''}\n${found.link.ends === null ? 'never' : found.link.ends}\n${exp}`)
    .digest('base64url');
  function unlocked(req, found) {
    if (!found.link.passwordHash) return true;
    const raw = auth.parseCookies(req.get('cookie') || '')[COOKIE];
    const m = /^(\d{10,16})\.([A-Za-z0-9_-]{43})$/.exec(String(raw || ''));
    if (!m) return false;
    const exp = Number(m[1]);
    if (!(exp > Date.now()) || exp > endsAt(found.link)) return false;
    const want = Buffer.from(cookieMac(found, exp));
    const got = Buffer.from(m[2]);
    return want.length === got.length && crypto.timingSafeEqual(want, got);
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
  for (const kind of kinds) if (typeof kind.routes === 'function') kind.routes(app, (req, res, o = {}) => access(req, res, { ...o, only: kind }));
  // Anything else under /api/shared/ answers as a link that has ended, so no other route is reachable from a link.
  app.use('/api/shared', (req, res) => res.status(404).set(API_HEADERS).json({ error: ENDED, ended: true }));
}

module.exports = {
  LinkRecords, LinkError, Window, mountSharedDoor, checkPasswordText, newToken, tokenHash, writeAtomic,
  ENDED, COOKIE, TOKEN_RE, PAGE_CSP, PAGE_HEADERS, API_HEADERS, TRIES, UNLOCKS_PER_MINUTE, PASSWORD_MIN,
};
