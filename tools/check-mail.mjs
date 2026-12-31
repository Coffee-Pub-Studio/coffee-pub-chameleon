#!/usr/bin/env node
/**
 * The mail service and a person's address (documentation/plans/plan-added-notices.md, step 5; server/mail.js).
 *
 *   node tools/check-mail.mjs
 *
 * Part 1, the service with a fake transport (no network): SMTP_URL and MAIL_FROM read; an address's shape; no line break in
 * any header field; the From name and Reply-To; the limits (3 confirm messages an hour, 20 a person a day, 500 an
 * environment a day, one notices message per 10 minutes, the quiet cap per address); a failed send logs its code and never
 * an address; email off sends nothing. The signed links: purpose, environment, account and address bound, and they end.
 * The store's fields and the owner's copy's lists.
 *
 * Part 2, the routes on a real server: with email off (no SMTP_URL) the server says so and nothing changes for anyone;
 * with email on, the server sends to a fake mail sink on 127.0.0.1 inside this check (never a real mail server), and the
 * check reads the confirm link from what the sink was given. Addresses are on example.com and example.org only.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const mailLib = require(path.join(ROOT, 'server', 'mail.js'));
const { Store, cleanNotices } = require(path.join(ROOT, 'server', 'store.js'));
const { unclassifiedFields } = require(path.join(ROOT, 'server', 'environment-export.js'));

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try {
    await fn();
    n += 1;
  } catch (err) {
    failed += 1;
    console.error(`FAIL ${name}\n${err.stack || err}`);
  }
};

// --- part 1: the service --------------------------------------------------------------------------------------------------

const ON = { SMTP_URL: 'smtps://user:secret-pw@mail.example.com:465', MAIL_FROM: 'no-reply@example.com' };

await test('SMTP_URL and MAIL_FROM are read, and anything else is off', () => {
  assert.deepEqual(mailLib.readMailConfig({}), { on: false, url: null, from: null, host: null, problem: null });
  assert.equal(mailLib.readMailConfig({ SMTP_URL: ON.SMTP_URL }).problem, mailLib.LOG_SAY.half);
  assert.equal(mailLib.readMailConfig({ MAIL_FROM: ON.MAIL_FROM }).problem, mailLib.LOG_SAY.half);
  assert.equal(mailLib.readMailConfig({ ...ON, SMTP_URL: 'https://mail.example.com' }).problem, mailLib.LOG_SAY.badUrl);
  assert.equal(mailLib.readMailConfig({ ...ON, SMTP_URL: 'not a url' }).problem, mailLib.LOG_SAY.badUrl);
  assert.equal(mailLib.readMailConfig({ ...ON, MAIL_FROM: 'no-reply' }).problem, mailLib.LOG_SAY.badFrom);
  assert.equal(mailLib.readMailConfig({ ...ON, MAIL_FROM: 'a@example.com\r\nBcc: b@example.com' }).problem, mailLib.LOG_SAY.badFrom);
  const on = mailLib.readMailConfig(ON);
  assert.equal(on.on, true);
  assert.equal(on.host, 'mail.example.com');
  assert.equal(on.from, 'no-reply@example.com');
  for (const say of Object.values(mailLib.LOG_SAY)) assert.ok(!say.includes('secret-pw') && !say.includes('mail.example.com'), 'a log sentence holds no value');
});

await test('an address is checked for its shape and for line breaks', () => {
  assert.equal(mailLib.cleanAddress('  ana@example.com '), 'ana@example.com');
  for (const bad of ['', 'ana', 'ana@', '@example.com', 'ana@example', 'ana@example.com\r\nBcc: x@example.org', 'ana@exa mple.com', 'a\u0000@example.com', `${'a'.repeat(250)}@example.com`, 42, null, ['ana@example.com']]) {
    assert.equal(mailLib.cleanAddress(bad), null, `refused: ${JSON.stringify(bad)}`);
  }
});

await test('no header field may carry a line break', () => {
  const good = { from: 'no-reply@example.com', fromName: 'Pub via Product', to: 'ana@example.com', subject: 'Hello', text: 'line one\r\nline two' };
  assert.equal(mailLib.buildMessage(good).text, 'line one\r\nline two', 'the body may have lines');
  for (const [field, value] of [['fromName', 'Pub\r\nBcc: x@example.org'], ['subject', 'Hi\nBcc: x@example.org'], ['to', 'ana@example.com\nBcc: x@example.org'], ['replyTo', 'o@example.com\r\nX: y'], ['subject', 'nul\u0000']]) {
    assert.throws(() => mailLib.buildMessage({ ...good, [field]: value }), mailLib.MailError, `${field} with a line break is refused`);
  }
  assert.throws(() => mailLib.buildMessage({ ...good, unsubscribe: 'https://example.com/x\r\nBcc: y' }), mailLib.MailError);
  assert.throws(() => mailLib.buildMessage({ ...good, unsubscribe: 'javascript:alert(1)' }), mailLib.MailError);
  const withOff = mailLib.buildMessage({ ...good, replyTo: 'owner@example.org', unsubscribe: 'https://pub.example.com/email/off/abc' });
  assert.equal(withOff.replyTo, 'owner@example.org');
  assert.equal(withOff.headers['List-Unsubscribe'], '<https://pub.example.com/email/off/abc>');
  assert.equal(withOff.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
});

await test('the From name is the environment via the product, on one line', () => {
  assert.equal(mailLib.fromNameOf('Friday Pub', 'Chameleon'), 'Friday Pub via Chameleon');
  assert.equal(mailLib.fromNameOf('Friday\r\nPub', 'Chameleon'), 'Friday Pub via Chameleon');
  assert.equal(mailLib.fromNameOf('', 'Chameleon'), 'Chameleon');
  assert.equal(mailLib.fromNameOf('Chameleon', 'Chameleon'), 'Chameleon');
});

await test('Reply-To is the first owner with a confirmed address, never anyone else', () => {
  const users = [
    { key: 'aaaa', role: 'member', email: 'm@example.com', emailConfirmed: '2026-01-01T00:00:00.000Z' },
    { key: 'bbbb', role: 'owner', email: 'o1@example.com' },
    { key: 'cccc', role: 'owner', hostAdmin: true, email: 'h@example.com', emailConfirmed: '2026-01-01T00:00:00.000Z' },
    { key: 'dddd', role: 'owner', email: 'o2@example.com', emailConfirmed: '2026-01-01T00:00:00.000Z' },
  ];
  assert.equal(mailLib.replyToOf(users), 'o2@example.com');
  assert.equal(mailLib.replyToOf(users.slice(0, 3)), null);
});

await test('nodemailer writes the message as built: From, Reply-To, the one-click header, nothing injected', async () => {
  const nodemailer = require('nodemailer');
  const transport = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' });
  const mail = mailLib.createMail({ config: mailLib.readMailConfig(ON), transport });
  const sent = [];
  const real = transport.sendMail.bind(transport);
  transport.sendMail = async (m) => { const info = await real(m); sent.push(info.message.toString()); return info; };
  const r = await mail.send({ env: '', person: 'abcd', kind: 'notices', to: 'ana@example.com', fromName: 'Friday Pub via Chameleon', replyTo: 'owner@example.org', subject: 'You were added to Dungeon', text: 'body', unsubscribe: 'https://pub.example.com/email/off/t' });
  assert.deepEqual(r, { sent: true });
  const head = sent[0].split('\n\n')[0];
  assert.match(head, /^From: Friday Pub via Chameleon <no-reply@example\.com>$/m);
  assert.match(head, /^Reply-To: owner@example\.org$/m);
  assert.match(head, /^To: ana@example\.com$/m);
  assert.match(head, /^List-Unsubscribe: <https:\/\/pub\.example\.com\/email\/off\/t>$/m);
  assert.match(head, /^Content-Type: text\/plain/m);
  assert.doesNotMatch(head, /^Bcc:/mi);
});

// A transport that keeps what it is given, and can be told to fail.
function fakeTransport() {
  const t = { sent: [], fail: null };
  t.sendMail = async (m) => { if (t.fail) { const e = new Error(`550 mailbox ${m.to} not found`); e.responseCode = 550; throw e; } t.sent.push(m); return { messageId: 'x' }; };
  return t;
}
function clock(start = Date.parse('2026-12-20T10:00:00Z')) { const c = { t: start }; c.now = () => c.t; return c; }
const base = { env: 'pub', person: 'abcd', fromName: 'Pub via P', to: 'ana@example.com', subject: 'Hi', text: 'x' };

await test('email off: nothing is sent, nothing is loaded', async () => {
  const t = fakeTransport();
  const mail = mailLib.createMail({ config: mailLib.readMailConfig({}), transport: t });
  assert.equal(mail.on, false);
  assert.deepEqual(await mail.send({ ...base, kind: 'confirm' }), { sent: false, why: 'off' });
  assert.equal(t.sent.length, 0);
});

await test('confirm messages: 3 an hour per person, then the hour passes', async () => {
  const t = fakeTransport();
  const c = clock();
  const mail = mailLib.createMail({ config: mailLib.readMailConfig(ON), transport: t, now: c.now });
  for (let i = 0; i < 3; i += 1) assert.equal((await mail.send({ ...base, kind: 'confirm', to: `a${i}@example.com` })).sent, true);
  assert.equal(mail.refusal({ env: 'pub', person: 'abcd', kind: 'confirm' }), 'confirmHour');
  assert.deepEqual(await mail.send({ ...base, kind: 'confirm', to: 'a9@example.com' }), { sent: false, why: 'confirmHour' });
  assert.equal(mail.refusal({ env: 'pub', person: 'efgh', kind: 'confirm' }), null, 'another person is not held up');
  assert.equal(mail.refusal({ env: 'other', person: 'abcd', kind: 'confirm' }), null, 'the same key in another environment is another person');
  c.t += 61 * 60 * 1000;
  assert.equal(mail.refusal({ env: 'pub', person: 'abcd', kind: 'confirm' }), null);
  assert.equal(t.sent.length, 3);
});

await test('one address gets at most 5 confirm messages a day, quietly', async () => {
  const t = fakeTransport();
  const c = clock();
  const lines = [];
  const mail = mailLib.createMail({ config: mailLib.readMailConfig(ON), transport: t, now: c.now, onLine: (l) => lines.push(l) });
  const people = ['p001', 'p002', 'p003', 'p004', 'p005', 'p006'];
  const answers = [];
  for (const person of people) answers.push(await mail.send({ ...base, person, kind: 'confirm', to: 'Same@Example.com' }));
  assert.deepEqual(answers.map((a) => a.sent), [true, true, true, true, true, false]);
  assert.equal(answers[5].why, 'address');
  assert.equal(t.sent.length, 5);
  assert.ok(lines.every((l) => !JSON.stringify(l).toLowerCase().includes('example.com')), 'no address in a line');
});

await test('20 messages a person a day, 500 an environment a day, one notices message per 10 minutes', async () => {
  const t = fakeTransport();
  const c = clock();
  const mail = mailLib.createMail({ config: mailLib.readMailConfig(ON), transport: t, now: c.now });
  for (let i = 0; i < 20; i += 1) {
    assert.equal((await mail.send({ ...base, kind: 'notices' })).sent, true, `message ${i + 1}`);
    if (i < 19) assert.deepEqual(await mail.send({ ...base, kind: 'notices' }), { sent: false, why: 'noticeGap' });
    c.t += 10 * 60 * 1000;
  }
  assert.equal(mail.refusal({ env: 'pub', person: 'abcd', kind: 'notices' }), 'personDay');
  c.t += 24 * 60 * 60 * 1000;
  assert.equal(mail.refusal({ env: 'pub', person: 'abcd', kind: 'notices' }), null, 'a day later');
  const mail2 = mailLib.createMail({ config: mailLib.readMailConfig(ON), transport: fakeTransport(), now: c.now });
  for (let i = 0; i < 500; i += 1) assert.equal((await mail2.send({ ...base, person: `q${String(i).padStart(4, '0')}`, kind: 'notices' })).sent, true);
  assert.equal(mail2.refusal({ env: 'pub', person: 'zzzz', kind: 'notices' }), 'environmentDay');
  assert.equal(mail2.refusal({ env: 'other', person: 'zzzz', kind: 'notices' }), null, 'another environment has its own');
});

await test('a failed send logs its code and the person, never the address or the error\'s words', async () => {
  const t = fakeTransport();
  t.fail = true;
  const lines = [];
  const mail = mailLib.createMail({ config: mailLib.readMailConfig(ON), transport: t, onLine: (l) => lines.push(l) });
  assert.deepEqual(await mail.send({ ...base, kind: 'confirm' }), { sent: false, why: 'failed' });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].reason, mailLib.LOG_SAY.failed);
  assert.equal(lines[0].detail, '550');
  assert.equal(lines[0].person, 'abcd');
  assert.ok(!JSON.stringify(lines).includes('ana@example.com'));
  assert.deepEqual(await mail.send({ ...base, kind: 'confirm', subject: 'x\r\nBcc: y@example.org' }), { sent: false, why: 'bad' });
  assert.equal(await mail.send({ ...base, kind: 'other' }).then((r) => r.why), 'bad');
});

await test('the links: bound to purpose, environment, account and address, and they end', () => {
  const secret = 'a-secret-of-the-environment';
  const now = Date.parse('2026-12-20T10:00:00Z');
  const token = mailLib.makeLinkToken(secret, { purpose: 'confirm', env: 'pub', person: 'abcd', address: 'Ana@Example.com', now });
  assert.ok(!token.toLowerCase().includes('example'), 'the address is not in the link');
  const read = mailLib.readLinkToken(secret, token, { purpose: 'confirm', env: 'pub', now });
  assert.deepEqual(read, { person: 'abcd', addressKey: mailLib.addressKey('ana@example.com') });
  assert.equal(mailLib.readLinkToken(secret, token, { purpose: 'off', env: 'pub', now }), null, 'another purpose');
  assert.equal(mailLib.readLinkToken(secret, token, { purpose: 'confirm', env: '', now }), null, 'another environment');
  assert.equal(mailLib.readLinkToken('another-secret', token, { purpose: 'confirm', env: 'pub', now }), null, 'another secret');
  assert.equal(mailLib.readLinkToken(secret, token, { purpose: 'confirm', env: 'pub', now: now + 24 * 3600 * 1000 + 1 }), null, 'a day later');
  const [payload, sig] = token.split('.');
  const changed = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url').toString()), u: 'efgh' })).toString('base64url');
  assert.equal(mailLib.readLinkToken(secret, `${changed}.${sig}`, { purpose: 'confirm', env: 'pub', now }), null, 'another account');
  for (const bad of ['', 'x', `${payload}.`, `${payload}.${sig}x`, 'a'.repeat(700), null]) assert.equal(mailLib.readLinkToken(secret, bad, { purpose: 'confirm', env: 'pub', now }), null);
  const off = mailLib.makeLinkToken(secret, { purpose: 'off', env: '', person: 'abcd', address: 'ana@example.com', now });
  assert.ok(mailLib.readLinkToken(secret, off, { purpose: 'off', env: '', now: now + 59 * 86400000 }));
  assert.equal(mailLib.readLinkToken(secret, off, { purpose: 'off', env: '', now: now + 61 * 86400000 }), null);
});

await test('the store keeps the address, its confirmation and the switches, and never on an agent or a stand-in', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-mail-store-'));
  try {
    const store = new Store(dir);
    const ana = store.addUser({ login: 'ana', role: 'member' });
    store.setEmail(ana.key, ' ana@example.com ');
    assert.equal(store.userByKey(ana.key).email, 'ana@example.com');
    assert.equal(store.userByKey(ana.key).emailConfirmed, undefined);
    store.confirmEmail(ana.key, '2026-12-20T10:00:00.000Z');
    store.setEmail(ana.key, 'ANA@example.com');
    assert.equal(store.userByKey(ana.key).emailConfirmed, '2026-12-20T10:00:00.000Z', 'the same address keeps its confirmation');
    store.setEmail(ana.key, 'ana@example.org');
    assert.equal(store.userByKey(ana.key).emailConfirmed, undefined, 'a new address is not confirmed');
    assert.deepEqual(store.noticeSwitches(store.userByKey(ana.key)), { added: { bell: true, email: true }, role: { bell: true, email: true }, named: { bell: true, email: true } });
    store.setNoticeSwitches(ana.key, { role: { email: false } });
    assert.deepEqual(store.userByKey(ana.key).notices.role, { bell: true, email: false });
    store.setNoticeSwitches(ana.key, { role: { email: true } });
    assert.equal(store.userByKey(ana.key).notices, undefined, 'all on is not stored');
    assert.equal(cleanNotices({ added: { bell: false } }).added.bell, false);
    assert.equal(cleanNotices('x'), null);
    store.removeEmail(ana.key);
    assert.equal(store.userByKey(ana.key).email, undefined);
    const agent = store.addAgent({ onBehalfOf: ana.key });
    assert.throws(() => store.setEmail(agent.key, 'bot@example.com'));
    assert.equal(store.sanitizeUser({ key: 'abcd1', agent: true, onBehalfOf: 'abcd2', email: 'bot@example.com', emailConfirmed: '2026-12-20T10:00:00.000Z' }).email, undefined);
    assert.equal(store.sanitizeUser({ key: 'abcd2', hostAdmin: true, email: 'h@example.com' }).email, undefined);
    assert.equal(store.sanitizeUser({ key: 'abcd3', email: 'bad\r\n@example.com' }).email, undefined);
    assert.equal(store.sanitizeUser({ key: 'abcd4', emailConfirmed: '2026-12-20T10:00:00.000Z' }).emailConfirmed, undefined, 'no confirmation without an address');
    const users = [{ key: 'abcd5', email: 'a@example.com', emailConfirmed: '2026-12-20T10:00:00.000Z', notices: { added: { bell: true, email: false } }, createdAt: 'x' }];
    assert.deepEqual(unclassifiedFields({ users }), [], 'the three fields are on the owner\'s copy\'s lists');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// --- part 2: the routes ---------------------------------------------------------------------------------------------------

// A message's text as a reader sees it: quoted-printable's soft line breaks and escapes undone (a long link is wrapped).
const unQuote = (text) => text.replace(/=\n/g, '').replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
// A fake mail sink for this check only: speaks just enough SMTP for one client on 127.0.0.1 and keeps each message's text.
function startSink() {
  const sink = { messages: [] };
  const server = net.createServer((socket) => {
    let buf = '';
    let inData = false;
    let data = '';
    socket.write('220 sink ESMTP\r\n');
    socket.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      let at;
      while ((at = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, at);
        buf = buf.slice(at + 2);
        if (inData) {
          if (line === '.') { inData = false; sink.messages.push(unQuote(data)); data = ''; socket.write('250 kept\r\n'); } else data += `${line.startsWith('..') ? line.slice(1) : line}\n`;
          continue;
        }
        const verb = line.slice(0, 4).toUpperCase();
        if (verb === 'EHLO' || verb === 'HELO') socket.write('250 sink\r\n');
        else if (verb === 'MAIL' || verb === 'RCPT' || verb === 'RSET' || verb === 'NOOP') socket.write('250 ok\r\n');
        else if (verb === 'DATA') { inData = true; socket.write('354 go on\r\n'); } else if (verb === 'QUIT') { socket.write('221 bye\r\n'); socket.end(); } else socket.write('502 no\r\n');
      }
    });
    socket.on('error', () => {});
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => { sink.port = server.address().port; sink.close = () => new Promise((r) => server.close(r)); resolve(sink); }));
}

const servers = [];
async function startServer(dataDir, env = {}) {
  plainData(dataDir);
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, ...(process.env.NODE_PATH ? { NODE_PATH: process.env.NODE_PATH } : {}), ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const server = { child, out: '', port: 0 };
  child.stdout.on('data', (d) => { server.out += d; });
  child.stderr.on('data', (d) => { server.out += d; });
  server.port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill(); reject(new Error(`the server did not start in time:\n${server.out}`)); }, 25000);
    const onData = () => { const m = /listening on :(\d+)/.exec(server.out); if (m) { clearTimeout(timer); resolve(Number(m[1])); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`the server stopped (${code}):\n${server.out}`)); });
  });
  server.stop = () => new Promise((resolve) => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.kill('SIGTERM'); });
  servers.push(server);
  return server;
}
function call(server, method, urlPath, { body, cookie, token, accept = 'application/json', headers: extra } = {}) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
  const headers = { host: `127.0.0.1:${server.port}`, accept, ...(extra || {}) };
  if (payload) { headers['content-type'] = 'application/json'; headers['content-length'] = payload.length; }
  if (cookie) headers.cookie = cookie;
  if (token) headers.authorization = `Bearer ${token}`;
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.port, method, path: urlPath, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, json, text, headers: res.headers });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
const cookieOf = (res) => [].concat(res.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
async function signIn(server, login, password) {
  const r = await call(server, 'POST', '/api/login', { body: { login, password } });
  assert.equal(r.status, 200, `${login} signs in: ${r.text}`);
  return cookieOf(r);
}
const is = (r, status, what, error) => {
  assert.equal(r.status, status, `${what}: ${r.status} ${r.text.slice(0, 300)}`);
  if (error) assert.equal(r.json?.error, error, `${what}: the sentence`);
};
const allFiles = (dir) => {
  const out = [];
  const walk = (d) => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out.push(fs.readFileSync(p, 'utf8')); } };
  walk(dir);
  return out.join('\n');
};

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'check-mail-'));
const sink = await startSink();
const people = async (server) => {
  const admin = await signIn(server, 'admin', 'admin-password-1');
  for (const [login, role] of [['ana', 'member'], ['olga', 'owner'], ['demi', 'member']]) {
    is(await call(server, 'POST', '/api/users', { cookie: admin, body: { login, password: `${login}-password-1`, role, ...(login === 'demi' ? { demo: true } : {}) } }), 201, `${login} is made`);
  }
  return { admin, ana: await signIn(server, 'ana', 'ana-password-1'), olga: await signIn(server, 'olga', 'olga-password-1'), demi: await signIn(server, 'demi', 'demi-password-1') };
};

try {
  await test('email off: the server says so, the routes refuse, the switches still work', async () => {
    const dir = path.join(work, 'off');
    const server = await startServer(dir, { ADMIN_PASSWORD: 'admin-password-1' });
    assert.match(server.out, /Email is off\./);
    const { ana } = await people(server);
    const me = await call(server, 'GET', '/api/me', { cookie: ana });
    is(me, 200, 'GET /api/me');
    assert.equal(me.json.mailOn, false);
    assert.equal(me.json.email, null);
    assert.deepEqual(me.json.notices.added, { bell: true, email: true });
    is(await call(server, 'PUT', '/api/me/email', { cookie: ana, body: { address: 'ana@example.com' } }), 409, 'no address with email off', mailLib.SAY.mailOff);
    is(await call(server, 'PATCH', '/api/me/notices', { cookie: ana, body: { added: { email: true } } }), 409, 'email on with email off', mailLib.SAY.mailOff);
    const r = await call(server, 'PATCH', '/api/me/notices', { cookie: ana, body: { added: { bell: false, email: false } } });
    is(r, 200, 'the bell switch');
    assert.deepEqual(r.json.notices.added, { bell: false, email: false });
    is(await call(server, 'DELETE', '/api/me/email', { cookie: ana }), 200, 'removing nothing');
    await server.stop();
  });

  await test('email on: set, confirm, the limits, who may, and nobody else sees the address', async () => {
    const dir = path.join(work, 'on');
    const server = await startServer(dir, { ADMIN_PASSWORD: 'admin-password-1', AGENT_TOKENS: 'true', SMTP_URL: `smtp://127.0.0.1:${sink.port}`, MAIL_FROM: 'no-reply@example.com' });
    assert.match(server.out, /Email is on \(127\.0\.0\.1\)\./);
    const { admin, ana, olga, demi } = await people(server);
    is(await call(server, 'PATCH', '/api/settings', { cookie: admin, body: { environmentName: 'Friday Pub' } }), 200, 'the environment is named');
    // Not signed in, a demo account, the agent.
    is(await call(server, 'PUT', '/api/me/email', { body: { address: 'x@example.com' } }), 401, 'signed out');
    is(await call(server, 'PUT', '/api/me/email', { cookie: demi, body: { address: 'x@example.com' } }), 403, 'a demo account', mailLib.SAY.demo);
    is(await call(server, 'PATCH', '/api/settings', { cookie: admin, body: { agents: true } }), 200, 'agents on');
    const agent = await call(server, 'POST', '/api/users', { cookie: admin, body: { agent: true } });
    is(agent, 201, 'an agent is made');
    const agentToken = (await call(server, 'POST', `/api/users/${agent.json.user.key}/token`, { cookie: admin })).json.token;
    for (const [method, url, body] of [['PUT', '/api/me/email', { address: 'bot@example.com' }], ['DELETE', '/api/me/email'], ['PATCH', '/api/me/notices', { added: { bell: false } }]]) {
      is(await call(server, method, url, { token: agentToken, body }), 403, `an agent: ${method} ${url}`);
    }
    // Bad shapes.
    for (const body of [{}, { address: 'nope' }, { address: 'a@example.com\r\nBcc: b@example.org' }, { address: 'a@example.com', more: 1 }, ['a@example.com']]) {
      is(await call(server, 'PUT', '/api/me/email', { cookie: ana, body }), 400, `refused: ${JSON.stringify(body)}`, mailLib.SAY.giveAddress);
    }
    // The owner confirms theirs first, so it is the Reply-To.
    is(await call(server, 'PUT', '/api/me/email', { cookie: olga, body: { address: 'olga@example.org' } }), 200, 'the owner sets theirs');
    const olgaLink = /\/email\/confirm\/[A-Za-z0-9_.-]+/.exec(sink.messages.at(-1))[0];
    is(await call(server, 'GET', olgaLink, { accept: 'text/html' }), 200, 'the owner confirms');
    // Ana sets hers: unconfirmed, and one message to it with the link.
    const before = sink.messages.length;
    const set = await call(server, 'PUT', '/api/me/email', { cookie: ana, body: { address: 'ana@example.com' } });
    is(set, 200, 'Ana sets her address');
    assert.deepEqual(set.json.email, { address: 'ana@example.com', confirmed: false });
    assert.equal(sink.messages.length, before + 1);
    const msg = sink.messages.at(-1);
    assert.match(msg, /^From: Friday Pub via .+ <no-reply@example\.com>$/m);
    assert.match(msg, /^Subject: Confirm your email for Friday Pub$/m);
    assert.match(msg, /^Reply-To: olga@example\.org$/m);
    assert.match(msg, /^To: ana@example\.com$/m);
    const link = /\/email\/confirm\/[A-Za-z0-9_.-]+/.exec(msg)[0];
    // Email can't be turned on before it is confirmed; off can.
    is(await call(server, 'PATCH', '/api/me/notices', { cookie: ana, body: { named: { email: false } } }), 200, 'email off');
    is(await call(server, 'PATCH', '/api/me/notices', { cookie: ana, body: { named: { email: true } } }), 400, 'email on unconfirmed', mailLib.SAY.needConfirmed);
    for (const body of [{}, { other: { bell: true } }, { added: { bell: 'yes' } }, { added: { phone: true } }, { added: {} }, { added: true }]) {
      is(await call(server, 'PATCH', '/api/me/notices', { cookie: ana, body }), 400, `refused: ${JSON.stringify(body)}`, mailLib.SAY.noticesShape);
    }
    // A wrong link, then the right one; then it has done its work.
    const wrong = await call(server, 'GET', `${link.slice(0, -2)}AA`, { accept: 'text/html' });
    is(wrong, 410, 'a changed link');
    assert.ok(wrong.text.includes(mailLib.SAY.ended));
    assert.equal(wrong.headers['cache-control'], 'no-store');
    assert.equal(wrong.headers['referrer-policy'], 'no-referrer');
    const ok = await call(server, 'GET', link, { accept: 'text/html' });
    is(ok, 200, 'the link confirms');
    assert.ok(ok.text.includes(mailLib.SAY.confirmed));
    let me = await call(server, 'GET', '/api/me', { cookie: ana });
    assert.equal(me.json.mailOn, true);
    assert.deepEqual(me.json.email, { address: 'ana@example.com', confirmed: true });
    is(await call(server, 'PATCH', '/api/me/notices', { cookie: ana, body: { named: { email: true } } }), 200, 'email on once confirmed');
    // The same address again: nothing sent. A new one: unconfirmed again, and the old link is no good.
    const count = sink.messages.length;
    is(await call(server, 'PUT', '/api/me/email', { cookie: ana, body: { address: 'ANA@example.com' } }), 200, 'the same address');
    assert.equal(sink.messages.length, count, 'nothing sent for the confirmed address');
    const changed = await call(server, 'PUT', '/api/me/email', { cookie: ana, body: { address: 'ana2@example.com' } });
    assert.deepEqual(changed.json.email, { address: 'ana2@example.com', confirmed: false });
    is(await call(server, 'GET', link, { accept: 'text/html' }), 410, 'the old address\'s link');
    // The hour's limit: two sent for Ana in this hour; the third goes, the fourth is refused and changes nothing.
    is(await call(server, 'PUT', '/api/me/email', { cookie: ana, body: { address: 'ana3@example.com' } }), 200, 'a third');
    is(await call(server, 'PUT', '/api/me/email', { cookie: ana, body: { address: 'ana4@example.com' } }), 429, 'a fourth in the hour', mailLib.SAY.confirmHour);
    me = await call(server, 'GET', '/api/me', { cookie: ana });
    assert.equal(me.json.email.address, 'ana3@example.com', 'a refused ask changes nothing');
    // Nobody else sees it: an owner's view of Ana, the people list, the admin.
    const anaKey = me.json.user.key;
    for (const [what, r] of [['an owner reads Ana', await call(server, 'GET', `/api/users/${anaKey}`, { cookie: olga })], ['the people', await call(server, 'GET', '/api/users', { cookie: admin })], ['the admin\'s me', await call(server, 'GET', '/api/me', { cookie: admin })]]) {
      is(r, 200, what);
      assert.ok(!r.text.includes('ana3@example.com') && !r.text.includes('ana@example.com'), `${what}: no address`);
    }
    // The turn-off link: a page with one button (GET changes nothing), then the one click.
    const user = JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8')).users.find((u) => u.key === anaKey);
    assert.equal(user.email, 'ana3@example.com');
    is(await call(server, 'DELETE', '/api/me/email', { cookie: ana }), 200, 'Ana removes hers');
    me = await call(server, 'GET', '/api/me', { cookie: ana });
    assert.equal(me.json.email, null);
    // No address, token, password or SMTP_URL in any log on disk.
    const logs = allFiles(path.join(dir, 'server-log'));
    for (const secret of ['example.com', 'example.org', link.split('/').pop()]) assert.ok(!logs.includes(secret), `no ${secret} in the server log`);
    assert.ok(!server.out.includes('ana@example.com') && !server.out.includes(link.split('/').pop()), 'nothing of it on the console');
    await server.stop();
  });

  await test('the turn-off link: GET shows a button and changes nothing, POST turns every email switch off', async () => {
    const dir = path.join(work, 'off-link');
    const server = await startServer(dir, { ADMIN_PASSWORD: 'admin-password-1', SMTP_URL: `smtp://127.0.0.1:${sink.port}`, MAIL_FROM: 'no-reply@example.com' });
    const { ana } = await people(server);
    is(await call(server, 'PUT', '/api/me/email', { cookie: ana, body: { address: 'ana@example.com' } }), 200, 'set');
    is(await call(server, 'GET', /\/email\/confirm\/[A-Za-z0-9_.-]+/.exec(sink.messages.at(-1))[0], { accept: 'text/html' }), 200, 'confirmed');
    const me = await call(server, 'GET', '/api/me', { cookie: ana });
    const app = JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8'));
    const sessionSecret = app.secrets?.session;
    assert.ok(typeof sessionSecret === 'string' && sessionSecret, 'the environment\'s secret is in app.json');
    const token = mailLib.makeLinkToken(sessionSecret, { purpose: 'off', env: '', person: me.json.user.key, address: 'ana@example.com' });
    const page = await call(server, 'GET', `/email/off/${token}`, { accept: 'text/html' });
    is(page, 200, 'the page');
    assert.ok(page.text.includes('<form method="post"'));
    assert.deepEqual((await call(server, 'GET', '/api/me', { cookie: ana })).json.notices.added, { bell: true, email: true }, 'GET changed nothing');
    const confirmToken = mailLib.makeLinkToken(sessionSecret, { purpose: 'confirm', env: '', person: me.json.user.key, address: 'ana@example.com' });
    is(await call(server, 'POST', `/email/off/${confirmToken}`, { accept: 'text/html' }), 410, 'a confirm link is no turn-off link');
    const done = await call(server, 'POST', `/email/off/${token}`, { accept: 'text/html', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    is(done, 200, 'one click');
    assert.ok(done.text.includes(mailLib.SAY.offDone));
    const after = (await call(server, 'GET', '/api/me', { cookie: ana })).json.notices;
    assert.deepEqual(after, { added: { bell: true, email: false }, role: { bell: true, email: false }, named: { bell: true, email: false } });
    await server.stop();
  });
} finally {
  for (const s of servers) await s.stop();
  await sink.close();
  fs.rmSync(work, { recursive: true, force: true });
}

if (failed) {
  console.error(`check-mail: ${failed} failed, ${n} passed.`);
  process.exit(1);
}
console.log(`check-mail: all ${n} passed.`);
