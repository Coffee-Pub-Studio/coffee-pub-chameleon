'use strict';

// Passwords, sessions and request authentication.
//
// Sessions are signed cookies (no server-side session table): the cookie
// carries the user key and the issue time, plus an HMAC over both. Logging
// out just clears the cookie. Deleting a user or changing their password
// invalidates their sessions because the signature covers a per-user stamp, and
// every such change also gives the account a new random sign-out mark
// (newSignOut), so a stamp that has ended never comes back.

const crypto = require('crypto');
const { sameBytes } = require('./same-bytes');

const COOKIE = 'app_session';
// The cookie's old name, from before the rename: read as a fallback so an existing session survives it, never
// written again -- setSessionCookie always sets the new name, and clearSessionCookie clears both.
const LEGACY_COOKIE = 'tavern_session';
// The host admin's own session -- a separate cookie, never an environment's, so the two can never be confused even on
// the same browser (the host console and an environment are different subdomains anyway; this is belt and braces).
const HOST_COOKIE = 'host_session';
const SESSION_DAYS = 30;
// Two-step sign-in (documentation/plans/plan-mfa.md): the short-lived cookie carrying which person is mid-way
// through the second step (PENDING_MINUTES), and the "remember this browser" cookie (TRUST_COOKIE) that skips
// it next time -- same lifetime as a real session and made by the same functions (issueSession/readSession
// below), under its own name and with its own purpose signed into it (TRUST), so neither is ever read as the other.
const PENDING_COOKIE = 'mfa_pending';
const TRUST_COOKIE = 'mfa_trust';
const TRUST = 'trust'; // the purpose signed into a remembered browser's value; a session's has none
const PENDING_MINUTES = 10;

// Every scrypt run in this file goes through here, so scryptRuns() can count them: the seam tools/check-signin-timing.mjs
// reads to see that every sign-in path, success or refusal, costs the same one run (documentation/plans/
// plan-signin-timing.md, decision 1). A plain counter, read-only from outside.
let scryptCount = 0;
function scrypt(password, salt) {
  scryptCount += 1;
  return crypto.scryptSync(password, salt, 32);
}
function scryptRuns() {
  return scryptCount;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = scrypt(String(password), salt).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

// What a password is checked against when there is no real hash to check it against (an unknown login, an agent, an
// account with no password yet, a malformed stored value), so a refusal costs one scrypt run like any other. Made here,
// once, at load (not at first use, so the first refusal costs no more than the rest), by hashPassword itself, so its
// cost always matches a real hash's; of random bytes thrown away at once, so it is nobody's hash and no password is
// known to match it. Never exported, stored, logged or answered, and its result is always discarded.
const DUMMY_HASH = hashPassword(crypto.randomBytes(32).toString('hex'));

// Whether `password` matches `stored`, a hashPassword() value. Runs scrypt exactly once whatever `stored` is: against
// `stored` when it is a well-formed scrypt$<salt>$<hash>, else against DUMMY_HASH. True only for a well-formed `stored`
// that matches; the dummy's comparison is made the same way and its result thrown away.
function checkPassword(password, stored) {
  const parts = typeof stored === 'string' && stored.startsWith('scrypt$') ? stored.split('$') : [];
  const real = Boolean(parts[1] && parts[2]);
  const [, salt, hash] = real ? parts : DUMMY_HASH.split('$');
  const computed = scrypt(String(password), salt);
  const expected = Buffer.from(hash, 'hex');
  const same = sameBytes(computed, expected);
  return real && same;
}

// Per-user stamp folded into the session signature, so a password change, a link made or turned off, or a second
// factor being enrolled, reset or recovered from (documentation/plans/plan-mfa.md) logs the user out everywhere,
// trusted browsers included (mfa_trust is issued and read with this same function). The first three parts can return
// to an earlier value (no link, no factor); `signOut`, a random mark each of those changes replaces (newSignOut), never
// does. An account with no such change yet has none, and its stamp is the first three alone.
function userStamp(user) {
  return crypto.createHash('sha256').update(`${user.passwordHash || ''}|${user.linkToken || ''}|${user.mfa?.version || 0}${user.signOut ? `|${user.signOut}` : ''}`).digest('hex').slice(0, 16);
}

// A new sign-out mark for an account record: whoever changes how the account signs in puts it on `signOut`.
function newSignOut() {
  return crypto.randomBytes(12).toString('hex');
}

// Whether this account (or host admin) has a second factor: one whose secret was confirmed with a code. A set-up begun and
// not finished (only `mfa.pending`) is none: no code could pass it.
function hasFactor(account) {
  return Boolean(account?.mfa?.secret);
}

function sign(secret, payload) {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

// A session, or with `purpose` (TRUST) a value good for that alone; readSession takes only the purpose it is asked for.
function issueSession(secret, user, purpose) {
  const payload = Buffer.from(JSON.stringify({ u: user.key, s: userStamp(user), t: Date.now(), ...(purpose ? { p: purpose } : {}) })).toString('base64url');
  return `${payload}.${sign(secret, payload)}`;
}

function readSession(secret, token, lookup, purpose) {
  if (typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  if (dot < 0) return null;
  const payload = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  const expected = sign(secret, payload);
  if (!sameBytes(signature, expected)) return null;
  let data;
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch (err) {
    return null;
  }
  if ((data.p || '') !== (purpose || '')) return null;
  if (typeof data.t !== 'number' || Date.now() - data.t > SESSION_DAYS * 86400000) return null;
  const user = lookup(data.u, data.t); // `t`, when it was issued: for a lookup that ends sessions older than something
  if (!user || userStamp(user) !== data.s) return null;
  return user;
}

// The pending token (documentation/plans/plan-mfa.md, "The pending step"): issued once the first factor
// succeeds but a second is still owed, naming who, at which environment (so a token from one can never be
// replayed at another, even if it somehow reached the wrong cookie jar) and what for (`verify`, an existing
// factor, or `enrol`, none yet but the policy requires one). Ten minutes, not thirty days -- a much shorter
// version of issueSession/readSession's own signed-payload shape, not the same function, since the payload
// and the lifetime both differ. `claim` (optional, kept as `c`): the one claim of a first-password link this step
// belongs to (documentation/plans/plan-first-password.md), so a step from an older claim of the same account is dead
// once a newer link is made or claimed.
function issuePending(secret, { userKey, env, purpose, claim }) {
  const payload = Buffer.from(JSON.stringify({ u: userKey, e: env || '', p: purpose, t: Date.now(), ...(claim ? { c: String(claim) } : {}) })).toString('base64url');
  return `${payload}.${sign(secret, payload)}`;
}

// A one-time sign-in token (the first-password link): 32 random bytes, base64url (43 characters). Only its SHA-256
// (tokenHash, hex) is ever kept; the token itself is given out once and never stored or logged.
function oneTimeToken() {
  return crypto.randomBytes(32).toString('base64url');
}
function tokenHash(token) {
  return crypto.createHash('sha256').update(typeof token === 'string' ? token : '').digest('hex');
}
function readPending(secret, token, { env, purpose } = {}) {
  if (typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  if (dot < 0) return null;
  const payload = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  const expected = sign(secret, payload);
  if (!sameBytes(signature, expected)) return null;
  let data;
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof data.t !== 'number' || Date.now() - data.t > PENDING_MINUTES * 60000) return null;
  if (env !== undefined && data.e !== (env || '')) return null;
  if (purpose !== undefined && data.p !== purpose) return null;
  return data; // { u, e, p, t }
}

// Where a sign-in or the agreement step goes next: a path on this site, or "/". Never another site, however it is
// written. It must start with one "/" and then neither a second one nor a "\", written out or percent-encoded (a
// browser reads "//x" and "/\x" as another site, and drops tabs and line ends first, so "/<tab>/x" is "//x"). It is
// answered as a browser resolves it and checked again in that form: "/.//other.site" starts with one "/" as written and
// resolves to "//other.site". Anything that is not text is "/". The pages' twin is sameSiteNext in
// public/next-address.js; tools/check-auth.mjs runs one table of hostile addresses through both.
const ONE_SLASH = /^\/(?![/\\]|%2f|%5c)/i;
function safeNext(raw) {
  if (typeof raw !== 'string' || raw.length > 2000 || /[\u0000-\u001f\u007f]/.test(raw) || !ONE_SLASH.test(raw)) return '/';
  try {
    const url = new URL(raw, 'http://here.invalid');
    const to = `${url.pathname}${url.search}`;
    return url.origin === 'http://here.invalid' && ONE_SLASH.test(to) ? to : '/';
  } catch {
    return '/';
  }
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const name = part.slice(0, eq).trim();
    if (!name) continue;
    try {
      out[name] = decodeURIComponent(part.slice(eq + 1).trim());
    } catch (err) {
      out[name] = part.slice(eq + 1).trim();
    }
  }
  return out;
}

function isSecure(req) {
  return req.secure || req.get('x-forwarded-proto') === 'https';
}

function setSessionCookie(req, res, token, cookieName = COOKIE) {
  res.cookie(cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure(req),
    maxAge: SESSION_DAYS * 86400000,
    path: '/',
  });
}

function clearSessionCookie(req, res, cookieName = COOKIE) {
  res.clearCookie(cookieName, { httpOnly: true, sameSite: 'lax', secure: isSecure(req), path: '/' });
  if (cookieName === COOKIE) res.clearCookie(LEGACY_COOKIE, { httpOnly: true, sameSite: 'lax', secure: isSecure(req), path: '/' });
}

// A pending token's own cookie, ten minutes rather than thirty days -- setSessionCookie's maxAge is fixed to
// SESSION_DAYS regardless of cookieName, so this is its own function rather than a call to it. Cleared the
// same way any cookie is, with clearSessionCookie(req, res, PENDING_COOKIE).
function setPendingCookie(req, res, token) {
  res.cookie(PENDING_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: isSecure(req), maxAge: PENDING_MINUTES * 60000, path: '/' });
}

// The browser that began connecting Gmail (server/gmail.js): a secret for 15 minutes, which only that browser can show when it
// comes back. Over https its name has the __Host- prefix, so no other host of the same domain can set one here.
const gmailCookie = (req) => (isSecure(req) ? '__Host-gmail_sign_in' : 'gmail_sign_in');
function setGmailCookie(req, res, secret, maxAge) {
  res.cookie(gmailCookie(req), secret, { httpOnly: true, sameSite: 'lax', secure: isSecure(req), maxAge, path: '/' });
}
// Its secret, '' when there is none; taken out of the browser as it is read.
function takeGmailCookie(req, res) {
  res.clearCookie(gmailCookie(req), { httpOnly: true, sameSite: 'lax', secure: isSecure(req), path: '/' });
  return parseCookies(req.get('cookie'))[gmailCookie(req)] || '';
}

// The guest door's cookie (plan-access-bundle.md, step 4; server/guest-door.js): its own name, its own signing key and its
// own reader, so it can never be read as an account's session, and the bearer header never carries it. HttpOnly, SameSite
// and, over https, Secure; no Domain, so it belongs to the one environment's address; as long as the guest's session.
const GUEST_COOKIE = 'guest_session';
function setGuestCookie(req, res, token, hours, name = GUEST_COOKIE) {
  res.cookie(name, token, { httpOnly: true, sameSite: 'lax', secure: isSecure(req), maxAge: hours * 3600000, path: '/' });
}
function clearGuestCookie(req, res) {
  res.clearCookie(GUEST_COOKIE, { httpOnly: true, sameSite: 'lax', secure: isSecure(req), path: '/' });
}
function guestToken(req) {
  return parseCookies(req.get('cookie'))[GUEST_COOKIE] || null;
}
// A guest link's pass, kept the same way where a birth date is asked (setGuestCookie with this name): the link alone says nothing
// of who holds it (plan-minors.md, step 1).
const GUEST_PASS_COOKIE = 'guest_pass';
// Someone under 13 was refused an account from this browser: it makes none for a day. It holds nothing about them.
const NO_ACCOUNT_COOKIE = 'no_account';
function setNoAccountCookie(req, res) {
  res.cookie(NO_ACCOUNT_COOKIE, '1', { httpOnly: true, sameSite: 'lax', secure: isSecure(req), maxAge: 86400000, path: '/' });
}
const noAccount = (req) => parseCookies(req.get('cookie'))[NO_ACCOUNT_COOKIE] === '1';

// Session token from the cookie or, for the Studio app, a bearer header. `cookieName` picks an environment's own
// (the default) or the host admin's (auth.HOST_COOKIE) -- never both read from the same request's bearer header,
// since only an environment's session is ever handed out as a bearer token. An environment's own cookie falls back to its
// old name (LEGACY_COOKIE) when the new one is not there, so a session issued before the rename still works.
function sessionToken(req, cookieName = COOKIE) {
  const bearer = req.get('authorization') || '';
  if (cookieName === COOKIE && bearer.toLowerCase().startsWith('bearer ')) return bearer.slice(7).trim();
  const cookies = parseCookies(req.get('cookie'));
  if (cookies[cookieName]) return cookies[cookieName];
  return cookieName === COOKIE ? cookies[LEGACY_COOKIE] || null : null;
}

// --- two-step sign-in: TOTP (RFC 6238) ---------------------------------------------------------------------
// Six digits, thirty seconds, SHA-1, one step of drift either side -- the small, standard shape every
// authenticator app already speaks, needing nothing outside the server (documentation/plans/plan-mfa.md).

const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;
const TOTP_DRIFT_STEPS = 1;
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buf) {
  let bits = '';
  for (const byte of buf) bits += byte.toString(2).padStart(8, '0');
  let out = '';
  for (let i = 0; i + 5 <= bits.length; i += 5) out += BASE32_ALPHABET[parseInt(bits.slice(i, i + 5), 2)];
  const rest = bits.length % 5;
  if (rest) out += BASE32_ALPHABET[parseInt(bits.slice(-rest).padEnd(5, '0'), 2)];
  return out;
}

function base32Decode(str) {
  let bits = '';
  for (const char of String(str || '').toUpperCase().replace(/[^A-Z2-7]/g, '')) bits += BASE32_ALPHABET.indexOf(char).toString(2).padStart(5, '0');
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

// A random TOTP secret: 20 bytes (160 bits, RFC 4226's own recommendation), base32 for the authenticator app
// to type in by hand if it cannot scan the QR.
function totpSecret() {
  return base32Encode(crypto.randomBytes(20));
}

function hotpCode(secretBuf, counter) {
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', secretBuf).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  const code = ((hmac[offset] & 0x7f) << 24) | ((hmac[offset + 1] & 0xff) << 16) | ((hmac[offset + 2] & 0xff) << 8) | (hmac[offset + 3] & 0xff);
  return String(code % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0');
}

function totpCode(secret, time = Date.now()) {
  return hotpCode(base32Decode(secret), Math.floor(time / 1000 / TOTP_STEP_SECONDS));
}

// The current step and one either side; a step at or before `lastStep` is refused even when the code is
// otherwise correct, so a captured code cannot be replayed a second time within its own window (the caller
// records whatever step this returns as the account's new mfa.lastStep). Returns the step used, or null when
// the code matches nothing in range.
function totpVerify(secret, code, lastStep = null) {
  const clean = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(clean)) return null;
  const secretBuf = base32Decode(secret);
  const nowStep = Math.floor(Date.now() / 1000 / TOTP_STEP_SECONDS);
  for (let d = -TOTP_DRIFT_STEPS; d <= TOTP_DRIFT_STEPS; d += 1) {
    const candidate = nowStep + d;
    if (lastStep !== null && candidate <= lastStep) continue;
    if (sameBytes(hotpCode(secretBuf, candidate), clean)) return candidate;
  }
  return null;
}

// otpauth://totp/<issuer>:<login>?secret=...&issuer=...&algorithm=SHA1&digits=6&period=30 -- what an
// authenticator app's QR scan or manual entry both read; the issuer is the environment's own name, so
// someone with several accounts can tell them apart in their app.
function otpauthUrl(issuer, login, secret) {
  const label = encodeURIComponent(`${issuer}:${login}`);
  const params = new URLSearchParams({ secret, issuer, algorithm: 'SHA1', digits: String(TOTP_DIGITS), period: String(TOTP_STEP_SECONDS) });
  return `otpauth://totp/${label}?${params.toString()}`;
}

// --- two-step sign-in: the secret's own encryption at rest, and recovery codes ------------------------------
// AES-256-GCM with a random nonce per secret (never reused), the nonce and tag stored alongside the
// ciphertext so decryption needs nothing but the key -- server/index.js resolves that key (DATA_DIR/
// secrets.key on a single server, host.json's secretsKey on a host with environments) and never lets it
// anywhere near a module.
function encryptSecret(plain, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `aesgcm$${iv.toString('hex')}$${tag.toString('hex')}$${ciphertext.toString('hex')}`;
}

function decryptSecret(stored, key) {
  if (typeof stored !== 'string' || !stored.startsWith('aesgcm$')) return null;
  const [, ivHex, tagHex, cipherHex] = stored.split('$');
  if (!ivHex || !tagHex || !cipherHex) return null;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(cipherHex, 'hex')), decipher.final()]).toString('utf8');
  } catch {
    return null; // a wrong key, or corrupt data -- either way, no secret to use
  }
}

// Ten codes, shown once, each good for one sign-in -- letters and digits only, no 0/O/1/I/l, so a person
// copying one down by hand cannot mistake the character.
const RECOVERY_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
function randomRecoveryCode() {
  let code = '';
  for (let i = 0; i < 10; i += 1) {
    if (i === 5) code += '-';
    code += RECOVERY_ALPHABET[crypto.randomInt(RECOVERY_ALPHABET.length)];
  }
  return code;
}
function recoveryCodes(count = 10) {
  return Array.from({ length: count }, randomRecoveryCode);
}

// Memory stays bounded however many distinct keys ask: past 1000 entries the ended ones go, and past 10000 the oldest go
// whatever their age. Map keeps insertion order, so the first keys are the oldest.
function pruneTries(entries, ended) {
  if (entries.size <= 1000) return;
  for (const [key, entry] of entries) if (ended(entry)) entries.delete(key);
  for (const key of entries.keys()) {
    if (entries.size <= 10000) break;
    entries.delete(key);
  }
}

// A handful of failed logins per address, then a cool-down. `who` (optional) is the account a failure was aimed at: clear
// takes back only that account's failures, so one account's sign-in never wipes the count of guesses at another.
class LoginLimiter {
  constructor(max = 10, windowMs = 15 * 60000) {
    this.max = max;
    this.windowMs = windowMs;
    this.hits = new Map();
  }

  blocked(ip) {
    const entry = this.hits.get(ip);
    if (!entry) return false;
    if (Date.now() - entry.first > this.windowMs) {
      this.hits.delete(ip);
      return false;
    }
    return entry.count >= this.max;
  }

  fail(ip, who = '') {
    let entry = this.hits.get(ip);
    if (!entry || Date.now() - entry.first > this.windowMs) {
      this.hits.delete(ip);
      entry = { first: Date.now(), count: 0, by: new Map() };
      this.hits.set(ip, entry);
      pruneTries(this.hits, (e) => Date.now() - e.first > this.windowMs);
    }
    entry.count += 1;
    entry.by.set(who, (entry.by.get(who) || 0) + 1);
  }

  clear(ip, who = '') {
    const entry = this.hits.get(ip);
    if (!entry) return;
    entry.count -= entry.by.get(who) || 0;
    entry.by.delete(who);
    if (entry.count <= 0) this.hits.delete(ip);
  }
}

// How long a try at one account waits, whichever address it comes from: nothing for the first `free` wrong ones, then 1
// second, doubling to `maxMs`, until `windowMs` has passed with no wrong one. It only ever slows: a try is never refused here,
// so nobody can lock someone else out by guessing at their account. Nothing clears it early, a right sign-in included.
class SlowDown {
  constructor(free = 10, maxMs = 8000, windowMs = 15 * 60000) {
    this.free = free;
    this.maxMs = maxMs;
    this.windowMs = windowMs;
    this.hits = new Map();
  }

  wait(key) {
    const entry = this.hits.get(key);
    if (!entry || Date.now() - entry.last > this.windowMs || entry.count < this.free) return 0;
    return Math.min(this.maxMs, 1000 * 2 ** Math.min(20, entry.count - this.free));
  }

  fail(key) {
    const entry = this.hits.get(key);
    const count = entry && Date.now() - entry.last <= this.windowMs ? entry.count : 0;
    this.hits.delete(key); // set again below, so the longest quiet is first
    this.hits.set(key, { last: Date.now(), count: count + 1 });
    pruneTries(this.hits, (e) => Date.now() - e.last > this.windowMs);
  }
}

module.exports = {
  COOKIE,
  HOST_COOKIE,
  PENDING_COOKIE,
  TRUST_COOKIE,
  TRUST,
  newSignOut,
  hasFactor,
  hashPassword,
  checkPassword,
  scryptRuns,
  issueSession,
  readSession,
  issuePending,
  readPending,
  oneTimeToken,
  tokenHash,
  parseCookies,
  setGmailCookie,
  takeGmailCookie,
  safeNext,
  setSessionCookie,
  setPendingCookie,
  clearSessionCookie,
  sessionToken,
  isSecure,
  GUEST_COOKIE,
  setGuestCookie,
  clearGuestCookie,
  guestToken,
  GUEST_PASS_COOKIE,
  setNoAccountCookie,
  noAccount,
  totpSecret,
  totpCode,
  totpVerify,
  otpauthUrl,
  encryptSecret,
  decryptSecret,
  recoveryCodes,
  LoginLimiter,
  SlowDown,
};
