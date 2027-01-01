#!/usr/bin/env node
/**
 * An environment's email through a Gmail account connected by signing in with Google (#2288; server/gmail.js,
 * server/mail-settings.js, server/notice-mail.js and the routes in server/index.js), against a fake Google
 * (tools/lib/google-fake.mjs): no request leaves this machine.
 *
 *   node tools/check-gmail.mjs
 *
 * Part 1, the pieces: the sign-in's address, state, ticket and code; what a token answer must hold; sending, a renewed access
 * token, and each way Google says no; the sealed token, and the queue that waits while the connection is ended.
 * Part 2, a real server, alone and with two environments: who may, the whole way round, no open redirect, an ended connection
 * and its waiting notices, disconnecting, and that no secret is in an answer, a log, or an owner's copy.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { googleFake } from './lib/google-fake.mjs';
import { plainData } from './lib/plain-data.mjs';
import { ROOT, startServer, send, allText, tempBase } from './lib/booking-live.mjs';
import { waitFor } from './lib/wait.mjs';

const require = createRequire(import.meta.url);
const mailLib = require(path.join(ROOT, 'server', 'mail.js'));
const { createGmail, readConfig, TRIP_MS, MAX_TRIPS } = require(path.join(ROOT, 'server', 'gmail.js'));
const { MailSettings } = require(path.join(ROOT, 'server', 'mail-settings.js'));
const { ModuleSecrets } = require(path.join(ROOT, 'server', 'module-secrets.js'));
const { createNoticeQueue, WAIT_MS } = require(path.join(ROOT, 'server', 'notice-mail.js'));
const { exportEntries, restoreEntries } = require(path.join(ROOT, 'server', 'environment-export.js'));
const { SAY, LOG_SAY } = mailLib;

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};
const work = tempBase('check-gmail');
const servers = [];
const ID = { clientId: 'client-1.apps.googleusercontent.com', clientSecret: 'client-secret-1' };
const BACK = 'https://play.example.com/api/google/callback';
const HOUR = 3600 * 1000;

// --- part 1: the pieces -----------------------------------------------------------------------------------------------------

function pieces() {
  const c = { t: Date.parse('2027-01-01T10:00:00Z') };
  c.now = () => c.t;
  const g = googleFake({ ...ID, redirectUris: [BACK], now: c.now });
  return { c, g, gmail: createGmail({ ...ID, fetchImpl: g.fetchImpl, now: c.now }) };
}
const WHO = { slug: 'acme', person: 'olga' };
// Each piece's browser: the secret of the latest sign-in begun in it.
let browserSecret = '';
const begin = (gmail, who = WHO) => { const b = gmail.begin({ ...who, site: 'https://acme.example.com', redirectUri: BACK }); browserSecret = b.browser; return b.url; };
const redeem = (gmail, ticket, who = WHO, secret = browserSecret) => gmail.redeem(ticket, { ...who, browser: secret });
const comeBack = (gmail, back) => gmail.claim(back.searchParams.get('state'), back.searchParams.get('code') || '');
async function connected(w) { return w.gmail.complete(redeem(w.gmail, comeBack(w.gmail, w.g.press(begin(w.gmail))).ticket)); }

await test('the Google app: both variables or neither, and a fault names them, never their values', () => {
  assert.deepEqual(readConfig({}), { clientId: '', clientSecret: '', problem: '' });
  assert.deepEqual(readConfig({ GOOGLE_CLIENT_ID: ' a ', GOOGLE_CLIENT_SECRET: 'b' }), { clientId: 'a', clientSecret: 'b', problem: '' });
  const half = readConfig({ GOOGLE_CLIENT_SECRET: 'very-secret' });
  assert.ok(half.problem.includes('GOOGLE_CLIENT_ID') && !half.problem.includes('very-secret') && !half.clientSecret);
  assert.equal(createGmail(half).offered, false);
  assert.equal(createGmail(ID).offered, true);
});

await test('the address sent to Google asks to send only, with PKCE, for a refresh token', () => {
  const { gmail } = pieces();
  const q = Object.fromEntries(new URL(begin(gmail)).searchParams);
  assert.equal(q.scope, 'openid email https://www.googleapis.com/auth/gmail.send');
  assert.equal(q.code_challenge_method, 'S256');
  assert.match(q.code_challenge, /^[A-Za-z0-9_-]{43}$/);
  assert.match(q.state, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual([q.access_type, q.prompt, q.redirect_uri], ['offline', 'select_account consent', BACK]);
  assert.ok(!begin(gmail).includes(ID.clientSecret));
  assert.notEqual(new URL(begin(gmail)).searchParams.get('state'), q.state);
});

await test('a state works once, for 15 minutes, and a newer sign-in ends the older one', () => {
  const { gmail, g, c } = pieces();
  const back = g.press(begin(gmail));
  assert.equal(comeBack(gmail, back).slug, 'acme');
  assert.equal(comeBack(gmail, back), null, 'a second time');
  assert.equal(gmail.claim('made-up', 'x'), null);
  assert.equal(gmail.claim('', 'x'), null);
  const late = g.press(begin(gmail));
  c.t += TRIP_MS;
  assert.equal(comeBack(gmail, late), null, 'after 15 minutes');
  const first = g.press(begin(gmail));
  const other = g.press(begin(gmail, { slug: 'bree', person: 'olga' }));
  begin(gmail);
  assert.equal(comeBack(gmail, first), null, 'replaced');
  assert.equal(comeBack(gmail, other).slug, 'bree', 'another environment\'s is not');
  assert.equal(comeBack(gmail, g.press(begin(gmail), { deny: true })).ticket, '', 'said no: nothing to finish');
});

await test('a ticket works once, in its environment, for its person, in the browser that began it', () => {
  const { gmail, g, c } = pieces();
  const ticket = () => comeBack(gmail, g.press(begin(gmail))).ticket;
  for (const who of [{ slug: 'bree', person: 'olga' }, { slug: 'acme', person: 'mia' }, { slug: '', person: 'olga' }]) {
    const t = ticket();
    assert.equal(redeem(gmail, t, who), null, JSON.stringify(who));
    assert.equal(redeem(gmail, t), null, 'and it is used up');
  }
  for (const secret of ['', undefined, null, 'x', browserSecret]) { // the last: an earlier sign-in's
    const t = ticket();
    assert.equal(gmail.redeem(t, { ...WHO, browser: secret }), null, `another browser: ${secret}`);
    assert.equal(redeem(gmail, t), null, 'and it is used up');
  }
  const t = ticket();
  assert.equal(redeem(gmail, t).person, 'olga');
  assert.equal(redeem(gmail, t), null);
  const late = ticket();
  c.t += TRIP_MS;
  assert.equal(redeem(gmail, late), null);
});

await test('an environment holds only so many sign-ins under way, and never another\'s back', () => {
  const { gmail, g, c } = pieces();
  const calm = g.press(begin(gmail, { slug: 'bree', person: 'bea' }));
  const backs = [];
  for (let i = 0; i < MAX_TRIPS + 300; i += 1) { c.t += 1; backs.push(g.press(begin(gmail, { slug: 'acme', person: `p${i}` }))); }
  assert.equal(backs.filter((b) => comeBack(gmail, b)).length, MAX_TRIPS);
  assert.equal(comeBack(gmail, calm).slug, 'bree', 'the other environment\'s is still good');
  // Those come back from Google count too.
  for (let i = 0; i < MAX_TRIPS; i += 1) begin(gmail, { slug: 'acme', person: `q${i}` });
  const tickets = [];
  for (let i = 0; i < MAX_TRIPS * 2; i += 1) { c.t += 1; const who = { slug: 'acme', person: `r${i}` }; const t = comeBack(gmail, g.press(begin(gmail, who))).ticket; tickets.push([t, who, browserSecret]); }
  assert.equal(tickets.filter(([t, who, secret]) => redeem(gmail, t, who, secret)).length, MAX_TRIPS);
});

await test('the code gives the address and a refresh token; an answer that will not do gives neither', async () => {
  const w = pieces();
  const got = await connected(w);
  assert.equal(got.address, 'pub@gmail.com');
  assert.match(got.refreshToken, /^refresh\./);
  for (const [what, set, why] of [
    ['sending not ticked', { scopes: 'openid email' }, 'scope'],
    ['a wider permission is not this one', { scopes: 'openid email https://www.googleapis.com/auth/gmail.sendx' }, 'scope'],
    ['an address not verified', { verified: false }, 'failed'],
    ['another app\'s token', { claims: { aud: 'other' } }, 'failed'],
    ['another issuer', { claims: { iss: 'https://evil.example.com' } }, 'failed'],
    ['a token that ended', { claims: { exp: 1 } }, 'failed'],
    ['Google says no', { tokenAnswer: { status: 400, body: { error: 'invalid_grant' } } }, 'failed'],
    ['Google does not answer', { down: true }, 'failed'],
  ]) {
    const x = pieces();
    Object.assign(x.g, set);
    assert.deepEqual(await connected(x), { why }, what);
    assert.deepEqual(x.g.revoked, [], `${what}: nothing is revoked, which would end another environment's connection`);
  }
});

const MESSAGE = mailLib.buildMessage({ from: 'pub@gmail.com', fromName: 'Café Pub via Product', to: 'ana@example.com', replyTo: 'o@example.org', subject: 'Héllo', text: 'one\ntwo', unsubscribe: 'https://acme.example.com/email/off/t' });
const codeOf = (p) => p.then(() => 'sent', (e) => e.code);

await test('a message goes through the Gmail API whole, with an access token that is kept and renewed', async () => {
  const w = pieces();
  const { refreshToken } = await connected(w);
  const t = w.gmail.transport(refreshToken);
  await t.sendMail(MESSAGE);
  const [head] = w.g.sent[0].message.split('\r\n\r\n');
  for (const line of [/^From: .*<pub@gmail\.com>$/m, /^To: ana@example\.com$/m, /^Reply-To: o@example\.org$/m, /^Subject: =\?UTF-8\?/m, /^List-Unsubscribe: <https:\/\/acme\.example\.com\/email\/off\/t>$/m, /^Content-Type: text\/plain/m]) assert.match(head.replace(/\r/g, ''), line);
  const mints = () => w.g.asked.filter((a) => a.text.includes('grant_type=refresh_token')).length;
  await t.sendMail(MESSAGE);
  assert.equal(mints(), 1, 'the access token is used again');
  w.c.t += HOUR;
  await t.sendMail(MESSAGE);
  assert.equal(mints(), 2, 'and renewed when it ends');
  w.g.access.clear();
  await t.sendMail(MESSAGE);
  assert.equal(mints(), 3, 'refused early, it is renewed once');
  assert.equal(w.g.sent.length, 4);
});

await test('each way Google says no: ended, the app refused, or try later', async () => {
  const said = (status, reason) => ({ status, body: { error: { code: status, errors: [{ reason }] } } });
  for (const [set, code] of [
    [{ tokenAnswer: { status: 400, body: { error: 'invalid_grant' } } }, 'EGMAILENDED'],
    [{ tokenAnswer: { status: 401, body: { error: 'unauthorized_client' } } }, 'EGMAILENDED'],
    [{ tokenAnswer: { status: 401, body: { error: 'invalid_client' } } }, 'EGOOGLEAPP'],
    [{ tokenAnswer: { status: 500, body: null } }, 'EGOOGLE'],
    [{ tokenAnswer: { status: 200, body: {} } }, 'EGOOGLE'],
    [{ sendAnswer: said(403, 'accessNotConfigured') }, 'EGOOGLEAPP'],
    [{ sendAnswer: said(403, 'insufficientPermissions') }, 'EGMAILENDED'],
    [{ sendAnswer: said(403, 'userRateLimitExceeded') }, 'EGOOGLE'],
    [{ sendAnswer: said(429, 'rateLimitExceeded') }, 'EGOOGLE'],
    [{ sendAnswer: said(401, 'authError') }, 'EGOOGLE'],
    [{ sendAnswer: said(503, 'backendError') }, 'EGOOGLE'],
    [{ down: true }, 'EGOOGLE'],
  ]) {
    const w = pieces();
    const { refreshToken } = await connected(w);
    Object.assign(w.g, set);
    assert.equal(await codeOf(w.gmail.transport(refreshToken).sendMail(MESSAGE)), code, JSON.stringify(set));
  }
});

await test('revoking: true once Google says so or no longer knows the token, and the kept access token goes', async () => {
  const w = pieces();
  const { refreshToken } = await connected(w);
  await w.gmail.transport(refreshToken).sendMail(MESSAGE);
  w.g.down = true;
  assert.equal(await w.gmail.revoke(refreshToken), false);
  w.g.down = false;
  assert.equal(await w.gmail.revoke(refreshToken), true);
  assert.deepEqual(w.g.revoked, [refreshToken]);
  assert.equal(await w.gmail.revoke(refreshToken), true, 'already ended');
  assert.equal(await codeOf(w.gmail.transport(refreshToken).sendMail(MESSAGE)), 'EGMAILENDED');
});

const settingsIn = (dir, { key = 7, gmailOffered = true, host = '', now } = {}) => new MailSettings(dir, new ModuleSecrets(path.join(dir, 'modules'), () => Buffer.alloc(32, key)), host, { gmailOffered, ...(now ? { now } : {}) });
const SITE = 'https://play.example.com';

await test('the connected account: sealed, never told, and one account at a time', async () => {
  const dir = path.join(work, 'settings');
  let s = settingsIn(dir);
  assert.equal(s.connectGmail({ address: 'pub@gmail.com', refreshToken: 'refresh-one', site: SITE }), '');
  const view = { configured: true, server: '', port: 587, security: 'starttls', user: '', from: 'pub@gmail.com', sender: '', site: SITE, passwordSet: false, gmail: { address: 'pub@gmail.com', stopped: '' } };
  assert.deepEqual(s.view(), view);
  assert.ok(!allText(dir).includes('refresh-one'), 'sealed on disk');
  s = settingsIn(dir);
  assert.equal(s.config().gmail.refreshToken, 'refresh-one', 'a restart keeps it');
  assert.equal(s.config().stopped, '');
  await assert.rejects(() => s.set({ server: 'smtp.example.com', port: 587, security: 'starttls', user: 'u', password: 'p', from: 'a@example.com' }), { status: 409, message: SAY.gmailFirst });
  await assert.rejects(() => s.set({ site: 'nope' }), { status: 400, message: SAY.site });
  assert.equal((await s.set({ site: 'https://new.example.com' })).site, 'https://new.example.com');
  assert.equal(settingsIn(dir, { host: 'acme.example.org' }).site(), 'https://acme.example.org', 'a hosted environment\'s host name is its own');
  // The same account again: the old token is not handed back to be revoked, which would end the new one. Another: it is.
  assert.equal(s.connectGmail({ address: 'Pub@gmail.com', refreshToken: 'refresh-two', site: SITE }), '');
  assert.equal(s.connectGmail({ address: 'other@gmail.com', refreshToken: 'refresh-three', site: SITE }), 'refresh-two');
  // Ended: only for the token it was said of, and kept over a restart.
  s.gmailEnded('refresh-two');
  assert.equal(s.view().gmail.stopped, '');
  s.gmailEnded('refresh-three');
  assert.deepEqual([settingsIn(dir).view().gmail.stopped, settingsIn(dir).view().configured, settingsIn(dir).config().stopped], ['ended', false, 'ended']);
  assert.equal(settingsIn(dir, { gmailOffered: false }).view().gmail.stopped, 'off');
  s.connectGmail({ address: 'other@gmail.com', refreshToken: 'refresh-four', site: SITE });
  assert.equal(s.view().gmail.stopped, '', 'connected again');
  assert.equal(settingsIn(dir, { key: 9 }).view().gmail.stopped, 'unreadable');
  s.gmailEnded('refresh-four');
  // Google refused this server's app: nothing is sent for ten minutes, then it is tried again; nothing of it is on disk.
  s.connectGmail({ address: 'other@gmail.com', refreshToken: 'refresh-five', site: SITE });
  s.config().gmail.refused(true);
  assert.deepEqual([s.view().gmail.stopped, s.view().configured, settingsIn(dir).view().gmail.stopped], ['app', false, '']);
  s.config().gmail.refused(false);
  assert.equal(s.view().gmail.stopped, '');
  s.clear();
  assert.deepEqual([s.config(), s.gmailToken(), fs.existsSync(path.join(dir, 'mail.json')), allText(dir).includes('gmail')], [null, '', false, false]);
});

await test('while it is ended nothing is sent or lost, for however long, and it all goes once connected again', async () => {
  const w = pieces();
  const dir = path.join(work, 'queue');
  const s = settingsIn(dir);
  const connect = async () => { const got = await connected(w); s.connectGmail({ ...got, site: SITE }); };
  await connect();
  const lines = [];
  const logged = [];
  const mail = mailLib.createMail({ configFor: () => s.config(), connect: (a) => w.gmail.transport(a.gmail.refreshToken), now: w.c.now, onLine: (l) => lines.push(l) });
  const notes = new Map();
  const queue = () => createNoticeQueue({ file: path.join(dir, 'mail-queue.json'), env: 'acme', mail, now: w.c.now, state: {
    person: (k) => ({ key: k, email: `${k}@example.com`, emailConfirmed: 'x' }), wants: () => true, note: (k, id) => notes.get(id) || null, settled: () => false, member: () => true,
    environmentName: () => 'Acme', fromName: () => 'Acme', replyTo: () => null, base: () => SITE, offLink: () => `${SITE}/email/off/t`, log: (l) => logged.push(l),
  } });
  let q = queue();
  const add = (person, id) => { notes.set(id, { id, title: `Title ${id}`, read: false }); assert.equal(q.add({ person, id, kind: 'added' }), true, `${id} is queued`); };
  add('ana', 'n1');
  add('ben', 'n2');
  w.g.end('pub@gmail.com');
  w.c.t += WAIT_MS;
  await q.sweep();
  assert.equal(s.view().gmail.stopped, 'ended');
  assert.deepEqual(lines.map((l) => l.reason), [LOG_SAY.ended], 'one line, not one for each person');
  assert.ok(!JSON.stringify(lines).includes('@'));
  const asked = w.g.asked.length;
  for (let day = 0; day < 9; day += 1) {
    w.c.t += 24 * HOUR;
    if (day === 4) { add('ana', 'n3'); q = queue(); } // a new one joins; a restart
    await q.sweep();
  }
  assert.deepEqual(await mail.send({ env: 'acme', person: 'ana', kind: 'confirm', to: 'ana@example.com', fromName: 'A', subject: 's', text: 't' }), { sent: false, why: 'stopped' });
  assert.equal(w.g.asked.length, asked, 'Google is not asked again and again');
  assert.equal(q.entries().length, 3, 'nothing lost in nine days');
  await connect();
  for (let i = 0; i < 3; i += 1) { await q.sweep(); w.c.t += WAIT_MS; }
  assert.deepEqual(q.entries(), []);
  const all = w.g.sent.map((m) => m.message).join('\n');
  for (const id of ['n1', 'n2', 'n3']) assert.ok(all.includes(`Title ${id}`), `${id} went`);
  assert.deepEqual(logged, [], 'none was given up on');
});

await test('while Google refuses this server\'s app, notices wait too, and a test may ask again at once', async () => {
  const w = pieces();
  const dir = path.join(work, 'app');
  const s = settingsIn(dir, { now: w.c.now });
  s.connectGmail({ ...await connected(w), site: SITE });
  const logged = [];
  const mail = mailLib.createMail({ configFor: () => s.config(), connect: (a) => w.gmail.transport(a.gmail.refreshToken), now: w.c.now });
  const q = createNoticeQueue({ file: path.join(dir, 'mail-queue.json'), mail, now: w.c.now, state: {
    person: (k) => ({ key: k, email: `${k}@example.com`, emailConfirmed: 'x' }), wants: () => true, note: (k, id) => ({ id, title: `Title ${id}`, read: false }), settled: () => false, member: () => true,
    environmentName: () => 'Acme', fromName: () => 'Acme', replyTo: () => null, base: () => SITE, offLink: () => `${SITE}/email/off/t`, log: (l) => logged.push(l),
  } });
  q.add({ person: 'ana', id: 'n1', kind: 'added' });
  const sendTest = () => mail.send({ person: 'olga', kind: 'test', to: 'x@example.com', fromName: 'A', subject: 's', text: 't' });
  w.g.tokenAnswer = { status: 401, body: { error: 'invalid_client' } };
  for (let i = 0; i < 6 * 24 * 4; i += 1) { w.c.t += WAIT_MS; await q.sweep(); w.c.t += 1000; await q.sweep(); } // four days
  assert.deepEqual([q.entries().length, logged], [1, []], 'nothing lost or given up on');
  assert.equal(s.view().gmail.stopped, 'app');
  const asks = () => w.g.asked.filter((x) => x.text.includes('grant_type=refresh_token')).length;
  assert.ok(asks() > 400 && asks() < 600, `Google is asked about every ten minutes, not at each look: ${asks()}`);
  assert.deepEqual(await sendTest(), { sent: false, why: 'app' }, 'a test asks Google');
  assert.equal((await mail.send({ person: 'ana', kind: 'confirm', to: 'ana@example.com', fromName: 'A', subject: 's', text: 't' })).why, 'stopped', 'nothing else does');
  w.g.tokenAnswer = null;
  assert.deepEqual(await sendTest(), { sent: true });
  assert.equal(s.view().gmail.stopped, '', 'mended');
  for (let i = 0; i < 3; i += 1) { w.c.t += WAIT_MS; await q.sweep(); }
  assert.ok(w.g.sent.at(-1).message.includes('Title n1') && !q.entries().length);
});

await test('Gmail connected while an SMTP account is being saved: Gmail stays, and nothing is left behind', async () => {
  const dir = path.join(work, 'race');
  const dns = require('dns').promises;
  const real = dns.lookup;
  let found;
  dns.lookup = () => new Promise((done) => { found = () => done([{ address: '93.184.216.34', family: 4 }]); });
  try {
    const s = settingsIn(dir);
    const saving = s.set({ server: 'smtp.example.com', port: 587, security: 'starttls', user: 'u', password: 'smtp-pass-2', from: 'a@example.com', site: SITE });
    saving.catch(() => {});
    await waitFor(() => found, { what: 'the name to be looked up' });
    s.connectGmail({ address: 'pub@gmail.com', refreshToken: 'refresh-race', site: SITE });
    found();
    await assert.rejects(saving, { status: 409, message: SAY.gmailFirst });
    assert.deepEqual([s.view().server, s.view().gmail, s.gmailToken()], ['', { address: 'pub@gmail.com', stopped: '' }, 'refresh-race']);
    assert.equal(s.secrets.state('$mail', 'password').set, false, 'the password is not kept');
    s.clear();
    assert.deepEqual([s.secrets.state('$mail', 'gmail').set, s.secrets.state('$mail', 'password').set], [false, false]);
  } finally { dns.lookup = real; }
});

await test('an owner\'s copy carries none of it, out or in; the host\'s backup does', () => {
  const dir = path.join(work, 'copy');
  settingsIn(dir).connectGmail({ address: 'pub@gmail.com', refreshToken: 'refresh-copy', site: SITE });
  const files = [['app.json', Buffer.from('{}')], ...['mail.json', 'modules/secrets.json'].map((f) => [f, fs.readFileSync(path.join(dir, f))])];
  assert.deepEqual(exportEntries(files, {}).map(([name]) => name), ['app.json']);
  assert.deepEqual(restoreEntries(files).map(([name]) => name), ['app.json']);
  assert.equal(restoreEntries(files, { backup: true }).length, 3);
});

// --- part 2: the routes -----------------------------------------------------------------------------------------------------

const clock = path.join(work, 'clock');
let ahead = 0;
const google = await googleFake({ ...ID, now: () => Date.now() + ahead }).listen();
const moveOn = (ms) => { ahead += ms; fs.writeFileSync(clock, String(ahead)); };
const start = async (name, env = {}) => {
  const dataDir = path.join(work, `${name}-data`);
  if (!env.BASE_DOMAIN) plainData(dataDir);
  const lib = (f) => `--require ${path.join(ROOT, 'tools', 'lib', f)}`;
  const S = await startServer(work, name, { NODE_OPTIONS: `${lib('mail-fixture.cjs')} ${lib('google-fixture.cjs')}`, MAIL_FIXTURE_ASKED: path.join(work, 'asked'), MAIL_FIXTURE_CLOCK: clock, MAIL_FIXTURE_SINK: '1', GOOGLE_FIXTURE_PORT: String(google.port), GOOGLE_CLIENT_ID: ID.clientId, GOOGLE_CLIENT_SECRET: ID.clientSecret, ...env }, { dataDir });
  servers.push(S);
  return S;
};
const is = (r, status, what, error) => {
  assert.equal(r.status, status, `${what}: ${r.status} ${r.text}`);
  if (error) assert.ok(r.json ? r.json.error === error : r.text.includes(error), `${what}: the sentence, not ${r.text}`);
  return r;
};
// Keeps what an answer sets, and drops what it clears, in a browser's headers.
function keepCookies(headers, r) {
  const jar = new Map((headers.cookie || '').split('; ').filter(Boolean).map((c) => [c.slice(0, c.indexOf('=')), c]));
  for (const c of [].concat(r.headers['set-cookie'] || [])) {
    const pair = c.split(';')[0];
    const name = pair.slice(0, pair.indexOf('='));
    if (pair.endsWith('=') || /Expires=Thu, 01 Jan 1970/.test(c)) jar.delete(name); else jar.set(name, pair);
  }
  headers.cookie = [...jar.values()].join('; ');
  return r;
}
// A browser signed in as `login` on `host` ('' for the server's own address).
async function browser(S, login, password, host = `127.0.0.1:${S.port}`, url = '/api/login') {
  const headers = { host };
  keepCookies(headers, is(await send(S, 'POST', url, { headers: { host }, body: { login, password } }), 200, `${login} signs in`));
  const go = async (method, p, body, more = {}) => keepCookies(headers, await send(S, method, p, { headers: { ...headers, ...more }, body }));
  go.headers = headers;
  return go;
}
// Follows an address a redirect or Google named, in `go`'s browser: only ever to this server.
const open = async (S, go, address) => { const u = new URL(address); return keepCookies(go.headers, await send(S, 'GET', u.pathname + u.search, { headers: { ...go.headers, host: u.host } })); };
// A browser nobody is signed in on, which then opens Olga's personal link and so is signed in as her. Making the link signed
// her own browser (`olga`) out, so she signs in again there.
async function byPersonalLink(S, maker, olga) {
  const { host } = olga.headers;
  const { key } = (await olga('GET', '/api/me')).json.user;
  const made = is(await maker('POST', `/api/users/${key}/link`, {}), 200, 'a personal link');
  const link = /\/j\/[A-Za-z0-9_-]+/.exec(JSON.stringify(made.json))?.[0];
  assert.ok(link, 'the link');
  is(await olga('POST', '/api/login', { login: 'olga', password: 'olga-password-1' }), 200, 'Olga signs in again');
  const go = { headers: { host } };
  is(await open(S, go, `http://${host}${link}`), 302, 'it signs the browser in');
  assert.ok(go.headers.cookie, 'with a session');
  return go;
}
const pathOf = (u) => u.pathname + u.search;
// Nothing of Google's, nor the client secret, is in `text`.
const clean = (text, what) => { for (const s of [...google.secrets, ID.clientSecret]) assert.ok(!text.includes(s), `${what} holds ${s.split('.')[0]}`); };

try {
  await test('no Google app, or half of one: no button, no sign-in, and SMTP is as it was', async () => {
    const S = await start('none', { GOOGLE_CLIENT_SECRET: '' });
    const admin = await browser(S, 'admin', 'testpass1234');
    const r = is(await admin('GET', '/api/mail'), 200, 'GET');
    assert.equal(r.json.gmailOffered, false);
    assert.equal(r.json.mail.gmail, undefined);
    is(await admin('POST', '/api/mail/gmail', {}), 409, 'begin', SAY.gmailOff);
    assert.ok(S.out().includes('GOOGLE_CLIENT_SECRET') && !S.out().includes(ID.clientId));
    is(await admin('PUT', '/api/mail', { server: 'smtp.example.com', port: 587, security: 'starttls', user: 'u', password: 'p', from: 'a@example.com' }), 200, 'SMTP');
    await S.stop();
  });

  await test('a single install: who may, the whole way round, an ended connection, and disconnecting', async () => {
    const S = await start('single', { AGENT_TOKENS: 'true' });
    const here = `http://127.0.0.1:${S.port}`;
    google.redirectUris = [`${here}/api/google/callback`];
    const admin = await browser(S, 'admin', 'testpass1234');
    for (const [login, role, more] of [['olga', 'owner'], ['otto', 'owner'], ['ana', 'member'], ['demi', 'member', { demo: true }]]) is(await admin('POST', '/api/users', { login, password: `${login}-password-1`, role, ...more }), 201, login);
    const [olga, otto, ana, demi] = await Promise.all(['olga', 'otto', 'ana', 'demi'].map((l) => browser(S, l, `${l}-password-1`)));
    const answers = [];
    const begun = async (go = olga, body = {}) => { const r = is(await go('POST', '/api/mail/gmail', body), 200, 'begin'); assert.equal(r.headers['cache-control'], 'no-store'); return r.json.url; };

    is(await send(S, 'POST', '/api/mail/gmail', { body: {} }), 401, 'signed out');
    is(await ana('POST', '/api/mail/gmail', {}), 403, 'a member');
    is(await demi('POST', '/api/mail/gmail', {}), 403, 'a demo account');
    is(await admin('PATCH', '/api/settings', { agents: true }), 200, 'agents on');
    const agent = is(await admin('POST', '/api/users', { agent: true }), 201, 'an agent').json.user.key;
    const bearer = (await admin('POST', `/api/users/${agent}/token`)).json.token;
    is(await send(S, 'POST', '/api/mail/gmail', { bearer, body: {} }), 403, 'an agent');
    is(await send(S, 'GET', '/api/mail/gmail/finish?ticket=x', { bearer }), 403, 'an agent finishing');
    is(await olga('POST', '/api/mail/gmail', { next: 'https://evil.example.org' }), 400, 'anything else in the body', SAY.gmailShape);
    is(await olga('POST', '/api/mail/gmail', { site: 'javascript:x' }), 400, 'a bad site', SAY.site);
    is(await olga('POST', '/api/mail/gmail', { sender: 'a\nBcc: x@example.org' }), 400, 'a bad sender name', SAY.sender);
    is(await olga('POST', '/api/mail/gmail', {}, { origin: 'https://evil.example.org' }), 403, 'from another site\'s page');

    // Saying no, an unknown state, and someone else finishing.
    let r = await open(S, olga, google.press(await begun(), { deny: true }));
    is(r, 400, 'said no', SAY.gmailDenied);
    assert.ok(r.text.includes('href="/admin#email"') && r.headers['referrer-policy'] === 'no-referrer');
    is(await olga('GET', '/api/google/callback?state=x&code=y'), 400, 'an unknown state', SAY.gmailSignIn);
    is(await olga('GET', '/api/google/callback?state[]=x&code=y'), 400, 'a list for a state', SAY.gmailSignIn);
    const exchanges = () => google.asked.filter((a) => a.text.includes('authorization_code')).length;
    for (const [what, go] of [['another owner', otto], ['a member', ana], ['signed out', { headers: {} }]]) {
      const ticket = (await open(S, olga, google.press(await begun()))).headers.location;
      assert.match(ticket, /^\/api\/mail\/gmail\/finish\?ticket=[A-Za-z0-9_-]{43}$/, 'only ever this path');
      is(await open(S, go, here + ticket), 403, what, SAY.gmailSignIn);
    }
    // Signed out, the ticket is used up all the same.
    const replay = (await open(S, olga, google.press(await begun()))).headers.location;
    is(await open(S, { headers: {} }, here + replay), 403, 'signed out', SAY.gmailSignIn);
    is(await open(S, olga, here + replay), 403, 'then the owner who began it', SAY.gmailSignIn);
    // Another browser signed in as the same owner, by their personal link: the sign-in is not its own.
    const stranger = await byPersonalLink(S, admin, olga);
    is(await send(S, 'GET', '/api/mail', { headers: stranger.headers }), 200, 'it is signed in as the owner');
    const led = await open(S, stranger, google.press(await begun()));
    is(led, 302, 'it allows on Google\'s page');
    is(await open(S, stranger, here + led.headers.location), 403, 'and is not connected', SAY.gmailSignIn);
    is(await open(S, olga, here + led.headers.location), 403, 'nor can the owner take it up', SAY.gmailSignIn);
    // The cookie: this host's only, out of scripts' reach, for 15 minutes; over https under a name no other host can set.
    const set = async (more) => [].concat((await olga('POST', '/api/mail/gmail', {}, more)).headers['set-cookie']).find((c) => c.includes('gmail_sign_in='));
    const plain = await set();
    assert.match(plain, /^gmail_sign_in=[A-Za-z0-9_-]{43}; Max-Age=900; Path=\/; Expires=[^;]+; HttpOnly; SameSite=Lax$/);
    assert.match(await set({ 'x-forwarded-proto': 'https' }), /^__Host-gmail_sign_in=[A-Za-z0-9_-]{43}; Max-Age=900; Path=\/; Expires=[^;]+; HttpOnly; Secure; SameSite=Lax$/);
    assert.equal(exchanges(), 0, 'no code was traded for any of them');
    // Made a member on the way: no longer may.
    const ottoKey = (await otto('GET', '/api/me')).json.user.key;
    const late = (await open(S, otto, google.press(await begun(otto)))).headers.location;
    is(await admin('PATCH', `/api/users/${ottoKey}`, { role: 'member' }), 200, 'Otto is a member now');
    is(await open(S, otto, here + late), 403, 'no longer an owner', SAY.gmailSignIn);
    assert.equal((await olga('GET', '/api/mail')).json.mail.configured, false);
    google.scopes = 'openid email';
    is(await open(S, olga, here + (await open(S, olga, google.press(await begun()))).headers.location), 400, 'sending not ticked', SAY.gmailScope);
    google.scopes = null;

    // An SMTP account first; connecting takes its place.
    is(await olga('PUT', '/api/mail', { server: 'smtp.example.com', port: 587, security: 'starttls', user: 'u', password: 'smtp-pass-1', from: 'a@example.com', site: 'https://play.example.com' }), 200, 'SMTP');
    const connect = async (body) => {
      const back = google.press(await begun(olga, body));
      const on = await open(S, olga, back);
      is(on, 302, 'back from Google');
      answers.push(on.headers.location);
      const done = await open(S, olga, here + on.headers.location);
      is(done, 302, 'finished');
      assert.equal(done.headers.location, '/admin#email');
      is(await open(S, olga, here + on.headers.location), 403, 'the ticket again', SAY.gmailSignIn);
      is(await open(S, olga, back), 400, 'the state again', SAY.gmailSignIn);
    };
    await connect({ sender: 'The Barkeep' });
    r = is(await olga('GET', '/api/mail'), 200, 'GET');
    answers.push(r.text);
    assert.equal(r.headers['cache-control'], 'no-store');
    assert.deepEqual([r.json.gmailOffered, r.json.mail.configured, r.json.mail.server, r.json.mail.site, r.json.mail.gmail], [true, true, '', 'https://play.example.com', { address: 'pub@gmail.com', stopped: '' }]);
    answers.push(is(await olga('PUT', '/api/mail', { site: here }), 200, 'the site address').text);
    is(await olga('PUT', '/api/mail', { server: 'smtp.example.com' }), 409, 'SMTP over it', SAY.gmailFirst);
    is(await olga('POST', '/api/mail/test', { to: 'x@example.com' }), 200, 'a test');
    assert.match(google.sent.at(-1).message, /^From: The Barkeep <pub@gmail\.com>/m);

    // A notice waits while the connection is ended, and goes when it is connected again.
    const confirm = async () => { const link = /\/email\/confirm\/[A-Za-z0-9_.-]+/.exec(google.sent.at(-1).message.replace(/=\r\n/g, ''))[0]; return send(S, 'POST', link, { headers: { host: ana.headers.host, accept: 'text/html' } }); };
    is(await ana('PUT', '/api/me/email', { address: 'ana@example.com' }), 200, 'Ana\'s address');
    is(await confirm(), 200, 'confirmed');
    const anaKey = (await ana('GET', '/api/me')).json.user.key;
    google.end('pub@gmail.com');
    moveOn(2 * HOUR);
    is(await olga('POST', '/api/mail/test', { to: 'x@example.com' }), 502, 'a test', SAY.gmailEnded);
    r = await olga('GET', '/api/mail');
    assert.deepEqual([r.json.mail.configured, r.json.mail.gmail.stopped], [false, 'ended']);
    is(await olga('POST', '/api/mail/test', { to: 'x@example.com' }), 409, 'another', SAY.gmailAgain);
    is(await ana('PUT', '/api/me/email', { address: 'ana9@example.com' }), 409, 'a person\'s ask', SAY.stopped);
    assert.equal((await ana('GET', '/api/me')).json.email.address, 'ana@example.com', 'and it changed nothing');
    is(await olga('POST', '/api/spaces', { name: 'Cellar', members: [anaKey] }), 200, 'Ana is added to a space');
    const queued = () => JSON.parse(fs.readFileSync(path.join(S.dataDir, 'mail-queue.json'), 'utf8')).entries.length;
    assert.equal(queued(), 1);
    const stopSeen = () => fs.readFileSync(path.join(S.dataDir, 'mail-queue.json'), 'utf8').includes('stoppedAt');
    await waitFor(stopSeen, { what: 'the queue to see the stop' });
    moveOn(72 * HOUR);
    await new Promise((done) => setTimeout(done, 700)); // several looks at the queue
    assert.equal(queued(), 1, 'three days on it still waits');
    const sent = google.sent.length;
    await connect({ site: here });
    await waitFor(() => !stopSeen(), { what: 'the queue to start again' });
    moveOn(11 * 60 * 1000);
    await waitFor(() => google.sent.length === sent + 1, { what: 'the waiting notice' });
    assert.ok(google.sent.at(-1).message.includes('You were added to Cellar'));
    assert.deepEqual(google.revoked, [], 'the same account again: nothing revoked');

    // Another account in its place: the first one's access is ended at Google.
    google.account = 'second@gmail.com';
    const first = [...google.refresh].find(([, a]) => a === 'pub@gmail.com')[0];
    await connect();
    assert.deepEqual(google.revoked, [first]);

    // No secret in an answer, a log or anywhere on disk.
    answers.push((await olga('GET', '/api/settings')).bytes.toString());
    clean(answers.join('\n'), 'an answer');
    clean(S.out(), 'the console');
    clean(allText(S.dataDir), 'the data folder');
    const logs = allText(path.join(S.dataDir, 'server-log'));
    for (const say of ['gmailBegun', 'gmailConnected', 'gmailNot', 'ended']) assert.ok(logs.includes(LOG_SAY[say]), `the log says: ${say}`);
    assert.ok(!logs.includes('gmail.com') && !logs.includes('ticket='), 'no address or ticket in the log');

    // Disconnecting, heard by Google and not.
    const second = [...google.refresh.keys()].at(-1);
    r = is(await olga('DELETE', '/api/mail'), 200, 'disconnect');
    assert.deepEqual([r.json.revoked, r.json.mail.configured, r.json.mail.gmail], [true, false, undefined]);
    assert.equal(google.revoked.at(-1), second);
    await connect();
    google.down = true;
    r = is(await olga('DELETE', '/api/mail'), 200, 'disconnect, Google away');
    google.down = false;
    assert.deepEqual([r.json.revoked, r.json.mail.gmail], [false, undefined]);
    assert.ok(!fs.existsSync(path.join(S.dataDir, 'mail.json')) && !fs.readFileSync(path.join(S.dataDir, 'modules', 'secrets.json'), 'utf8').includes('gmail'), 'gone from here all the same');
    await S.stop();
  });

  await test('environments: one address at Google, each connection its own, and back only to where it began', async () => {
    const S = await start('hosted', { BASE_DOMAIN: 'localhost', PRODUCT_DOMAIN: 'www.localhost', ADMIN_LOGIN: 'boss', ADMIN_PASSWORD: 'host-password-1' });
    const on = (name) => `${name}.localhost:${S.port}`;
    google.redirectUris = [`http://${on('www')}/api/google/callback`];
    google.account = 'acme@gmail.com';
    const boss = await browser(S, 'boss', 'host-password-1', on('admin'), '/api/host/login');
    for (const slug of ['acme', 'bree']) { const r = await boss('POST', '/api/host/environments', { slug, name: slug, template: 'project', owner: { login: 'olga', password: 'olga-password-1' } }); assert.ok(r.status < 300, r.text); }
    const acme = await browser(S, 'olga', 'olga-password-1', on('acme'));
    const bree = await browser(S, 'olga', 'olga-password-1', on('bree'));
    is(await acme('POST', '/api/mail/gmail', { site: 'https://evil.example.org' }), 400, 'another host name', SAY.siteHost);
    const round = async () => {
      const { url } = is(await acme('POST', '/api/mail/gmail', {}), 200, 'begin').json;
      const back = google.press(url);
      assert.equal(back.host, on('www'));
      return send(S, 'GET', pathOf(back), { headers: { host: back.host } }); // the product host has no session
    };
    const finish = new RegExp(`^http://acme\\.localhost:${S.port}/api/mail/gmail/finish\\?ticket=[A-Za-z0-9_-]{43}$`);
    is(await acme('POST', '/api/mail/gmail', {}, { host: 'evil.example.org' }), 404, 'a made-up host is no environment');
    const spoofed = is(await acme('POST', '/api/mail/gmail', {}, { 'x-forwarded-host': 'evil.example.org' }), 200, 'a made-up forwarded host is not read');
    assert.ok(!spoofed.text.includes('evil'), 'and is in no address');
    let r = is(await round(), 302, 'back from Google');
    assert.match(r.headers.location, finish);
    const ticket = pathOf(new URL(r.headers.location));
    const stranger = await byPersonalLink(S, acme, acme);
    const led = await round();
    is(await send(S, 'GET', pathOf(new URL(led.headers.location)), { headers: stranger.headers }), 403, 'another browser signed in by a personal link', SAY.gmailSignIn);
    is(await bree('GET', ticket), 403, 'the same login in another environment', SAY.gmailSignIn);
    is(await acme('GET', ticket), 403, 'and then it is used up', SAY.gmailSignIn);
    r = await round();
    assert.match(r.headers.location, finish);
    is(await acme('GET', pathOf(new URL(r.headers.location))), 302, 'finished');
    assert.deepEqual([(await acme('GET', '/api/mail')).json.mail.gmail.address, (await acme('GET', '/api/mail')).json.mail.site], ['acme@gmail.com', `http://${on('acme')}`]);
    assert.equal((await bree('GET', '/api/mail')).json.mail.gmail, undefined);
    const denied = google.press((await acme('POST', '/api/mail/gmail', {})).json.url, { deny: true });
    r = is(await send(S, 'GET', pathOf(denied), { headers: { host: denied.host } }), 400, 'said no', SAY.gmailDenied);
    assert.ok(r.text.includes(`href="http://${on('acme')}/admin#email"`), 'the way back is the environment\'s own');
    is(await send(S, 'GET', '/api/mail/gmail/finish?ticket=x', { headers: { host: on('www') } }), 404, 'the product host has only the one route');
    const copy = await acme('GET', '/api/environment/export');
    is(copy, 200, 'the copy');
    for (const name of ['mail.json', 'secrets.json']) assert.ok(!copy.bytes.includes(name), `no ${name} in the copy`);
    clean(S.out(), 'the console');
    clean(allText(S.dataDir), 'the data folder');
    await S.stop();
  });
} finally {
  for (const s of servers) await s.stop();
  await google.close();
  fs.rmSync(work, { recursive: true, force: true });
}

if (failed) {
  console.error(`check-gmail: ${failed} failed, ${n} passed.`);
  process.exit(1);
}
console.log(`check-gmail: all ${n} passed.`);
