#!/usr/bin/env node
/**
 * The mail service, an environment's mail account, a person's address and notices by email
 * (documentation/plans/plan-added-notices.md, steps 5 and 6; server/mail.js, mail-settings.js, notice-mail.js).
 *
 *   node tools/check-mail.mjs
 *
 * Part 1, the pieces with a fake transport (no network): an address's shape; no line break in any header field; the From
 * name and Reply-To; the limits; a failed send logs its code and never an address; the outbound guard and the pinned
 * connection; the mail account's rules and its sealed password; the notice queue (10 minutes, unread only, one message,
 * retries, a restart). The signed links, the store's fields and the owner's copy's lists.
 *
 * Part 2, the routes on a real server, preloaded with tools/lib/mail-fixture.cjs: made-up names resolve, the mail library
 * is turned to a fake mail sink on 127.0.0.1 inside this check (never a real mail server), and the clock can be moved on,
 * so a notice really is gathered and sent. Every link is on the address kept with the mail account, whatever headers the
 * person who makes the email go sends. Addresses are on example.com and example.org only.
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
const { MailSettings } = require(path.join(ROOT, 'server', 'mail-settings.js'));
const { ModuleSecrets } = require(path.join(ROOT, 'server', 'module-secrets.js'));
const { createNoticeQueue, noticeMessage, WAIT_MS } = require(path.join(ROOT, 'server', 'notice-mail.js'));
const dnsPromises = require('dns').promises;
const { unclassifiedFields, fileAllowed, fileLeftOut } = require(path.join(ROOT, 'server', 'environment-export.js'));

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

const ACCOUNT = { server: 'smtp.example.com', port: 587, security: 'starttls', user: 'mailer', password: 'secret-pw', from: 'no-reply@example.com' };
const mailWith = (transport, extra = {}) => mailLib.createMail({ configFor: () => ACCOUNT, transport, ...extra });
// Made-up names resolve here, never on the network.
const realLookup = dnsPromises.lookup;
dnsPromises.lookup = async (name) => [{ address: name === 'inside.example.com' ? '169.254.169.254' : '93.184.216.34', family: 4 }];

await test('the provider picker fills only what a mail account may hold, and is read back from the server name', async () => {
  const { MAIL_PROVIDERS, OTHER_PROVIDER, providerOf } = await import('../public/mail-providers.js');
  const ids = [...MAIL_PROVIDERS, OTHER_PROVIDER].map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.length <= 8, 'a short list: a select holds at most eight fixed choices');
  for (const p of MAIL_PROVIDERS) {
    assert.ok(mailLib.PORTS.includes(p.port), `${p.id}: port`);
    assert.ok(mailLib.SECURITY.includes(p.security), `${p.id}: security`);
    assert.equal(p.security === 'tls', p.port === 465, `${p.id}: 465 is TLS, and only 465`);
    assert.equal(providerOf(p.server), p, `${p.id}: read back from its server`);
    assert.equal(providerOf(` ${p.server.toUpperCase()} `), p, `${p.id}: however it was typed`);
    assert.ok(p.help.some((words) => words.includes('From address')), `${p.id}: says which From address to use`);
    assert.ok(p.help.some((words) => /password|key|token|credentials/i.test(words)), `${p.id}: says which password`);
  }
  assert.equal(providerOf('smtp.eu.mailgun.org').id, 'mailgun');
  assert.equal(providerOf('email-smtp.eu-west-1.amazonaws.com').id, 'ses');
  for (const name of ['', undefined, 'smtp.example.com', 'smtp.office365.com', 'smtp.gmail.com.example.com', 'email-smtp.x.amazonaws.com.example.com']) {
    assert.equal(providerOf(name), OTHER_PROVIDER, `${name}: Other`);
  }
  // Only the server's name is kept: the picker is no field of the account and is never sent.
  const html = fs.readFileSync(path.join(ROOT, 'public', 'admin.html'), 'utf8');
  assert.ok(html.indexOf('id="mail-provider"') > 0 && html.indexOf('id="mail-provider"') < html.indexOf('id="mail-server"'), 'the picker sits above Server');
  assert.match(html, /<details class="sdk-more" id="mail-help">/);
  assert.match(fs.readFileSync(path.join(ROOT, 'public', 'mail-form.js'), 'utf8'), /const FIELDS = \['server', 'security', 'port', 'user', 'from', 'site'\];/);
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

await test('the From name is the sender name, else the product, on one line', () => {
  assert.equal(mailLib.fromNameOf('Friday Pub', 'Chameleon'), 'Friday Pub');
  assert.equal(mailLib.fromNameOf('Friday\r\nPub', 'Chameleon'), 'Friday Pub');
  assert.equal(mailLib.fromNameOf('', 'Chameleon'), 'Chameleon');
  assert.equal(mailLib.fromNameOf('Chameleon', 'Chameleon'), 'Chameleon');
  // A joiner a name needs stays (a Persian word, joined emoji); anywhere else it is taken out (#2292).
  for (const name of ['\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645', '\u{1F468}\u200D\u{1F469}\u200D\u{1F467} Pub', '\u{1F3F3}\uFE0F\u200D\u{1F308}']) assert.equal(mailLib.fromNameOf(name, 'Chameleon'), name);
  assert.equal(mailLib.fromNameOf('Fri\u200Dday\u200C', 'Chameleon'), 'Fri day');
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
  const mail = mailWith(transport);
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
  const mail = mailLib.createMail({ transport: t });
  assert.equal(mail.onFor('pub'), false);
  assert.deepEqual(await mail.send({ ...base, kind: 'confirm' }), { sent: false, why: 'off' });
  assert.equal(t.sent.length, 0);
});

await test('confirm messages: 3 an hour per person, then the hour passes', async () => {
  const t = fakeTransport();
  const c = clock();
  const mail = mailWith(t, { now: c.now });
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
  const mail = mailWith(t, { now: c.now, onLine: (l) => lines.push(l) });
  const people = ['p001', 'p002', 'p003', 'p004', 'p005', 'p006'];
  const answers = [];
  for (const person of people) answers.push(await mail.send({ ...base, person, kind: 'confirm', to: 'Same@Example.com' }));
  assert.deepEqual(answers.map((a) => a.sent), [true, true, true, true, true, false]);
  assert.equal(answers[5].why, 'address');
  assert.equal(t.sent.length, 5);
  assert.ok(lines.every((l) => !JSON.stringify(l).toLowerCase().includes('example.com')), 'no address in a line');
});

await test('the limit on one address is each environment\'s own: one can\'t use up another\'s', async () => {
  const t = fakeTransport();
  const mail = mailWith(t);
  for (let i = 0; i < 6; i += 1) await mail.send({ ...base, env: 'one', person: `p00${i}`, kind: 'confirm' });
  assert.equal(t.sent.length, 5);
  assert.deepEqual(await mail.send({ ...base, env: 'two', person: 'p001', kind: 'confirm' }), { sent: true });
});

await test('20 messages a person a day, 500 an environment a day, one notices message per 10 minutes', async () => {
  const t = fakeTransport();
  const c = clock();
  const mail = mailWith(t, { now: c.now });
  for (let i = 0; i < 20; i += 1) {
    assert.equal((await mail.send({ ...base, kind: 'notices' })).sent, true, `message ${i + 1}`);
    if (i < 19) assert.deepEqual(await mail.send({ ...base, kind: 'notices' }), { sent: false, why: 'noticeGap' });
    c.t += 10 * 60 * 1000;
  }
  assert.equal(mail.refusal({ env: 'pub', person: 'abcd', kind: 'notices' }), 'personDay');
  c.t += 24 * 60 * 60 * 1000;
  assert.equal(mail.refusal({ env: 'pub', person: 'abcd', kind: 'notices' }), null, 'a day later');
  const mail2 = mailWith(fakeTransport(), { now: c.now });
  for (let i = 0; i < 500; i += 1) assert.equal((await mail2.send({ ...base, person: `q${String(i).padStart(4, '0')}`, kind: 'notices' })).sent, true);
  assert.equal(mail2.refusal({ env: 'pub', person: 'zzzz', kind: 'notices' }), 'environmentDay');
  assert.equal(mail2.refusal({ env: 'other', person: 'zzzz', kind: 'notices' }), null, 'another environment has its own');
});

await test('a failed send logs its code and the person, never the address or the error\'s words', async () => {
  const t = fakeTransport();
  t.fail = true;
  const lines = [];
  const mail = mailWith(t, { onLine: (l) => lines.push(l) });
  assert.deepEqual(await mail.send({ ...base, kind: 'confirm' }), { sent: false, why: 'failed' });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].reason, mailLib.LOG_SAY.failed);
  assert.equal(lines[0].detail, '550');
  assert.equal(lines[0].person, 'abcd');
  assert.ok(!JSON.stringify(lines).includes('ana@example.com'));
  assert.deepEqual(await mail.send({ ...base, kind: 'confirm', subject: 'x\r\nBcc: y@example.org' }), { sent: false, why: 'bad' });
  assert.equal(await mail.send({ ...base, kind: 'other' }).then((r) => r.why), 'bad');
});

await test('a failed message does not use up the day, and a test message has its own hourly limit', async () => {
  const t = fakeTransport();
  t.fail = true;
  const c = clock();
  const mail = mailWith(t, { now: c.now });
  for (let i = 0; i < 25; i += 1) { await mail.send({ ...base, kind: 'notices' }); c.t += WAIT_MS; }
  assert.equal(mail.refusal({ env: 'pub', person: 'abcd', kind: 'notices' }), null);
  t.fail = false;
  for (let i = 0; i < 5; i += 1) assert.equal((await mail.send({ ...base, kind: 'test' })).sent, true);
  assert.equal(mail.refusal({ env: 'pub', person: 'efgh', kind: 'test' }), 'testHour', 'the environment\'s, whoever asks');
  c.t += 61 * 60 * 1000;
  assert.equal(mail.refusal({ env: 'pub', person: 'efgh', kind: 'test' }), null);
});

await test('the connection goes to the address just checked, over TLS, and never inside', async () => {
  const one = await mailLib.connectTo(ACCOUNT);
  assert.equal(one.options.host, '93.184.216.34');
  assert.equal(one.options.servername, 'smtp.example.com');
  assert.equal(one.options.tls.servername, 'smtp.example.com');
  assert.equal(one.options.secure, false);
  assert.equal(one.options.requireTLS, true);
  assert.notEqual(one.options.tls.rejectUnauthorized, false);
  const two = await mailLib.connectTo({ ...ACCOUNT, port: 465, security: 'tls' });
  assert.equal(two.options.secure, true);
  for (const server of ['inside.example.com', 'localhost', '127.0.0.1', '10.1.2.3', '169.254.169.254', 'metadata.google.internal']) {
    await assert.rejects(() => mailLib.connectTo({ ...ACCOUNT, server }), `${server} is refused`);
  }
});

await test('a server name that is public when saved and private when sending: no connection is made', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-mail-rebind-'));
  const lookup = dnsPromises.lookup;
  const connect = net.Socket.prototype.connect;
  let leadsTo = '93.184.216.34';
  const asked = [];
  dnsPromises.lookup = async () => [{ address: leadsTo, family: net.isIP(leadsTo) }];
  net.Socket.prototype.connect = function (...args) {
    const o = Array.isArray(args[0]) ? args[0][0] : args[0];
    asked.push(o.host);
    process.nextTick(() => this.destroy(Object.assign(new Error('refused by the check'), { code: 'ECONNREFUSED' })));
    return this;
  };
  try {
    const settings = new MailSettings(dir, new ModuleSecrets(path.join(dir, 'modules'), () => Buffer.alloc(32, 7)));
    await settings.set({ ...ACCOUNT, site: 'https://play.example.com' });
    const mail = mailLib.createMail({ configFor: () => settings.config() });
    for (leadsTo of ['10.0.0.5', '127.0.0.1', '169.254.169.254', '::1', '::ffff:10.0.0.5']) {
      assert.deepEqual(await mail.send({ ...base, kind: 'notices', person: leadsTo }), { sent: false, why: 'failed' }, leadsTo);
      assert.deepEqual(asked, [], `${leadsTo}: nothing was connected to`);
    }
    // The same send while it is still public does connect, to that address: the count above means something.
    leadsTo = '93.184.216.34';
    await mail.send({ ...base, kind: 'notices', person: 'public' });
    assert.deepEqual([...new Set(asked)], ['93.184.216.34']);
  } finally {
    dnsPromises.lookup = lookup;
    net.Socket.prototype.connect = connect;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await test('the mail account: what it may name, and a password that is sealed and never answered', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-mail-account-'));
  try {
    const key = Buffer.alloc(32, 7);
    const settings = new MailSettings(dir, new ModuleSecrets(path.join(dir, 'modules'), () => key));
    assert.equal(settings.config(), null);
    const good = { server: 'smtp.example.com', port: 587, security: 'starttls', user: 'mailer', password: 'secret-pw', from: 'no-reply@example.com', site: 'https://Play.example.com/' };
    for (const [field, value, say] of [['server', 'localhost', 'server'], ['server', 'inside.example.com', 'server'], ['server', '127.0.0.1', 'server'], ['server', '192.168.1.2', 'server'], ['server', 'smtp://x@example.com', 'server'], ['server', 'a.example.com\r\nX', 'server'], ['port', 22, 'port'], ['port', '587', 'port'], ['security', 'none', 'security'], ['from', 'no-reply', 'from'], ['user', 'a\nb', 'user'], ['password', '', 'password'], ...['', 'play.example.com', 'ftp://play.example.com', 'javascript:alert(1)', 'https://a:b@play.example.com', 'https://play.example.com/login', 'https://play.example.com/?next=x', 'https://play.example.com\r\nX', 42, null].map((v) => ['site', v, 'site'])]) {
      await assert.rejects(() => settings.set({ ...good, [field]: value }), { message: mailLib.SAY[say], status: 400 }, `${field} ${JSON.stringify(value)}`);
    }
    await assert.rejects(() => settings.set({ ...good, more: 1 }), { message: mailLib.SAY.accountShape });
    const view = await settings.set(good);
    assert.deepEqual(view, { configured: true, server: 'smtp.example.com', port: 587, security: 'starttls', user: 'mailer', from: 'no-reply@example.com', sender: '', site: 'https://play.example.com', passwordSet: true });
    assert.ok(!allFiles(dir).includes('secret-pw'), 'the password is sealed on disk');
    const { password, ...without } = good;
    const { site, ...noSite } = without;
    assert.equal((await settings.set(noSite, { reachedAt: 'https://other.example.com' })).site, 'https://play.example.com', 'left out, the kept address stays');
    await assert.rejects(() => new MailSettings(path.join(dir, 'new'), new ModuleSecrets(path.join(dir, 'new', 'modules'), () => key)).set({ ...good, site: undefined }), { message: mailLib.SAY.site }, 'no address at all');
    assert.equal((await settings.set({ ...without, from: 'hello@example.com' })).configured, true, 'left empty, it is kept');
    for (const change of [{ server: 'other.example.com' }, { port: 465 }, { security: 'tls' }, { user: 'someone' }]) {
      await assert.rejects(() => settings.set({ ...without, ...change }), { message: mailLib.SAY.password }, `a kept password is not sent elsewhere: ${JSON.stringify(change)}`);
    }
    assert.equal(new MailSettings(dir, new ModuleSecrets(path.join(dir, 'modules'), () => key)).config().password, 'secret-pw', 'a restart keeps it');
    assert.equal(new MailSettings(dir, new ModuleSecrets(path.join(dir, 'modules'), () => key), 'pub.example.org').site(), 'https://pub.example.org', 'a hosted environment\'s host name is its own, whatever the file says');
    const elsewhere = new MailSettings(dir, new ModuleSecrets(path.join(dir, 'modules'), () => Buffer.alloc(32, 9)));
    assert.equal(elsewhere.config(), null);
    assert.equal(elsewhere.view().passwordUnreadable, true);
    settings.clear();
    assert.equal(settings.config(), null);
    assert.ok(!fs.existsSync(path.join(dir, 'mail.json')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await test('the sender name: the environment\'s, followed over a rename, until an owner gives another', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-mail-sender-'));
  try {
    let name = 'Friday Pub';
    const open = () => new MailSettings(dir, new ModuleSecrets(path.join(dir, 'modules'), () => Buffer.alloc(32, 7)), '', { gmailOffered: true, environmentName: () => name });
    const s = open();
    const kept = () => JSON.parse(fs.readFileSync(path.join(dir, 'mail.json'), 'utf8')).sender;
    const good = { ...ACCOUNT, site: 'https://play.example.com' };
    assert.equal(s.view().sender, 'Friday Pub', 'filled in before there is an account');
    for (const sender of ['Pub\r\nBcc: x@example.org', 'Pub\nX: y', 'nul\u0000', 'x'.repeat(61), 7, null, 'security@paypal.com', 'ceo\uFF20bank.com', 'a\u202Eb', 'a\u2066b', 'a\u200Bb', 'a\u200Db', 'a\u200Cb', '\u200Cab', 'ab\u200D', '\u0645\u200C\u200C\u062E', '\u{1F468}\u200D\u200D\u{1F469}', '\u0645\u200C\u202E\u062E', 'a\u2028b', 'a\u0085b', 'a\u00ADb', 'a\u3164b', 'a\u2800b', '\uD800']) await assert.rejects(() => s.set({ ...good, sender }), { message: mailLib.SAY.sender, status: 400 }, JSON.stringify(sender));
    assert.equal(s.account, null, 'a refused one keeps nothing');
    for (const name of ['Caf\u00e9 \u2764\ufe0f \u9152\u5834', '\u0645\u06CC\u200C\u062E\u0648\u0627\u0647\u0645', '\u{1F468}\u200D\u{1F469}\u200D\u{1F467} Pub']) assert.equal(s.senderFrom(name).sender, name, 'letters of any kind, an emoji and the joiners a name needs are fine');
    assert.equal(mailLib.fromNameOf('pay@bank.com\u202E x', 'P'), 'pay bank.com x', 'an environment\'s own name can\'t pass for an address either');
    for (const sender of [undefined, '', '   ', 'Friday Pub', ' Friday Pub ']) {
      await s.set({ ...good, ...(sender === undefined ? {} : { sender }) });
      assert.equal(kept(), undefined, `${JSON.stringify(sender)} is not kept`);
    }
    name = 'Saturday Pub';
    assert.equal(s.sender(), 'Saturday Pub', 'a rename is followed');
    await s.set({ ...good, sender: ' The Barkeep ' });
    assert.deepEqual([kept(), s.view().sender], ['The Barkeep', 'The Barkeep']);
    await s.set(good);
    name = 'Sunday Pub';
    assert.equal(open().sender(), 'The Barkeep', 'left out, it stays; a rename and a restart do not touch it');
    // Gmail: it comes along, changes alone, and clearing it goes back to the environment's.
    s.connectGmail({ address: 'pub@gmail.com', refreshToken: 't', site: good.site });
    assert.equal(s.view().sender, 'The Barkeep');
    await assert.rejects(() => s.set({ sender: 'a\nb' }), { message: mailLib.SAY.sender, status: 400 });
    assert.deepEqual([(await s.set({ sender: 'Bar' })).sender, s.site()], ['Bar', good.site]);
    assert.equal((await s.set({ sender: '' })).sender, 'Sunday Pub');
    assert.equal(kept(), undefined);
    s.connectGmail({ address: 'pub@gmail.com', refreshToken: 't', site: good.site, sender: 'New' });
    assert.equal(s.sender(), 'New', 'given while connecting');
    // A file changed by hand can't put a line break in a header.
    fs.writeFileSync(path.join(dir, 'mail.json'), JSON.stringify({ gmail: true, from: 'pub@gmail.com', site: good.site, sender: 'a\r\nBcc: x@example.org' }));
    assert.equal(open().sender(), 'Sunday Pub');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// A queue over a small made-up environment.
function queueWorld(dir) {
  const c = clock();
  const t = fakeTransport();
  const lines = [];
  const w = { c, t, lines, base: 'https://pub.example.com', file: path.join(dir, 'mail-queue.json'), notes: new Map(), wants: true, members: true, settled: new Set(), people: { abcd: { key: 'abcd', email: 'ana@example.com', emailConfirmed: 'x' } } };
  w.mail = mailWith(t, { now: c.now });
  w.queue = () => createNoticeQueue({ file: w.file, env: 'pub', mail: w.mail, now: c.now, state: {
    person: (k) => w.people[k] || null, wants: () => w.wants, note: (k, id) => w.notes.get(id) || null, settled: (n) => w.settled.has(n.id), member: () => w.members,
    environmentName: () => 'Friday Pub', fromName: () => 'Friday Pub via P', replyTo: () => null, base: () => w.base, offLink: () => `${w.base}/email/off/tok`, log: (l) => lines.push(l),
  } });
  w.note = (id, extra = {}) => { w.notes.set(id, { id, title: `Title ${id}`, body: `Body ${id}`, href: `/#join=${id}`, read: false, ...extra }); return id; };
  return w;
}
const at = 'https://pub.example.com';

await test('notices wait 10 minutes, gather into one message, and only what is still unread goes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-mail-queue-'));
  try {
    const w = queueWorld(dir);
    let q = w.queue();
    for (const id of ['n1', 'n2', 'n3', 'n4']) { q.add({ person: 'abcd', id: w.note(id), kind: 'added' }); w.c.t += 60 * 1000; }
    q.add({ person: 'abcd', id: w.note('n5'), kind: 'added', space: 's1' });
    assert.ok(!fs.readFileSync(w.file, 'utf8').includes('Title'), 'no message text in the queue');
    assert.ok(!fs.readFileSync(w.file, 'utf8').includes('ana@'), 'no address either');
    assert.ok(!fs.readFileSync(w.file, 'utf8').includes('http'), 'nor an address to link to');
    await q.sweep();
    assert.equal(w.t.sent.length, 0, 'not before 10 minutes');
    w.notes.get('n2').read = true;
    w.settled.add('n3');
    w.notes.delete('n4');
    w.members = false;
    q = w.queue(); // a restart keeps the queue
    w.c.t += 6 * 60 * 1000;
    await q.sweep();
    assert.equal(w.t.sent.length, 1);
    const m = w.t.sent[0];
    assert.equal(m.to, 'ana@example.com');
    assert.equal(m.subject, 'Title n1');
    assert.ok(m.text.includes(`${at}/#join=n1`) && m.text.includes('Turn it off: https://pub.example.com/email/off/tok'));
    for (const gone of ['n2', 'n3', 'n4', 'n5']) assert.ok(!m.text.includes(`Title ${gone}`), `${gone} is not sent`);
    assert.equal(m.headers['List-Unsubscribe'], '<https://pub.example.com/email/off/tok>');
    assert.deepEqual(q.entries(), []);
    w.members = true;
    for (const id of ['a', 'b', 'c', 'd']) q.add({ person: 'abcd', id: w.note(id), kind: 'added' });
    w.c.t += WAIT_MS;
    await q.sweep();
    assert.equal(w.t.sent.length, 2);
    assert.equal(w.t.sent[1].subject, '4 new notices in Friday Pub', 'four in one message');
    // All read: nothing.
    q.add({ person: 'abcd', id: w.note('r', { read: true }), kind: 'added' });
    w.c.t += WAIT_MS;
    await q.sweep();
    assert.equal(w.t.sent.length, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await test('the queue: who is never mailed, the 10-minute gap, retries for 24 hours, a removed person', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-mail-queue-'));
  try {
    const w = queueWorld(dir);
    const q = w.queue();
    for (const [what, person] of [['unconfirmed', { email: 'x@example.com' }], ['demo', { email: 'x@example.com', emailConfirmed: 'x', demo: true }], ['agent', { email: 'x@example.com', emailConfirmed: 'x', agent: true }]]) {
      w.people.zzzz = { key: 'zzzz', ...person };
      assert.equal(q.add({ person: 'zzzz', id: w.note('z'), kind: 'added' }), false, what);
    }
    w.wants = false;
    assert.equal(q.add({ person: 'abcd', id: w.note('n1'), kind: 'added' }), false, 'the switch is off');
    w.wants = true;
    w.t.fail = true;
    q.add({ person: 'abcd', id: 'n1', kind: 'added' });
    w.c.t += WAIT_MS;
    await q.sweep();
    assert.equal(q.entries().length, 1, 'a failed send stays');
    await q.sweep();
    w.t.fail = false;
    await q.sweep();
    assert.equal(w.t.sent.length, 0, 'not again within 10 minutes');
    w.c.t += WAIT_MS;
    await q.sweep();
    assert.equal(w.t.sent.length, 1, 'then it goes');
    w.t.fail = true;
    q.add({ person: 'abcd', id: 'n1', kind: 'added' });
    for (let i = 0; i < 2; i += 1) { w.c.t += WAIT_MS; await q.sweep(); }
    w.c.t += 24 * 60 * 60 * 1000;
    await q.sweep();
    assert.deepEqual(q.entries(), [], 'dropped after 24 hours');
    assert.equal(w.lines.length, 1);
    assert.equal(w.lines[0].reason, mailLib.LOG_SAY.dropped);
    assert.ok(!JSON.stringify(w.lines).includes('example.com'));
    q.add({ person: 'abcd', id: 'n1', kind: 'added' });
    q.drop('abcd');
    assert.deepEqual(q.entries(), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

await test('a notice email links only to this site and keeps each line one line', () => {
  const m = noticeMessage({ notes: [{ title: 'A\r\nBcc: x', body: 'b\nc', href: '//evil.example.org/x' }], environmentName: 'P', base: at, offLink: `${at}/o` });
  assert.ok(!m.text.includes('evil.example.org') && !m.subject.includes('\n') && m.text.includes('A Bcc: x'));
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
    for (const file of ['mail.json', 'mail-queue.json']) assert.ok(fileLeftOut(file) && !fileAllowed(file), `${file} is on the owner's copy's left-out list`);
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
let fixture = null; // { asked, clock, sink }: what tools/lib/mail-fixture.cjs is told
async function startServer(dataDir, env = {}) {
  if (!env.BASE_DOMAIN) plainData(dataDir); // a hosted server starts empty
  const child = spawn(process.execPath, ['--require', path.join(ROOT, 'tools', 'lib', 'mail-fixture.cjs'), path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: '0', DATA_DIR: dataDir, MAIL_FIXTURE_ASKED: fixture.asked, MAIL_FIXTURE_CLOCK: fixture.clock, MAIL_FIXTURE_SINK: String(fixture.sink), ...(process.env.NODE_PATH ? { NODE_PATH: process.env.NODE_PATH } : {}), ...env },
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
function allFiles(dir) {
  const out = [];
  const walk = (d) => { if (!fs.existsSync(d)) return; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out.push(fs.readFileSync(p, 'utf8')); } };
  walk(dir);
  return out.join('\n');
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'check-mail-'));
const sink = await startSink();
dnsPromises.lookup = realLookup;
fixture = { asked: path.join(work, 'asked'), clock: path.join(work, 'clock'), sink: sink.port };
const wait = async (ok, what) => { for (let i = 0; i < 60; i += 1) { if (ok()) return; await new Promise((r) => setTimeout(r, 100)); } assert.fail(`never: ${what}`); };
// Opens the confirm link in the last message and presses its button.
const confirmLink = () => /\/email\/confirm\/[A-Za-z0-9_.-]+/.exec(sink.messages.at(-1))[0];
const press = (server, link, extra = {}) => call(server, 'POST', link, { accept: 'text/html', headers: { 'content-type': 'application/x-www-form-urlencoded' }, ...extra });
const settle = () => new Promise((r) => setTimeout(r, 900)); // several looks at the queue
let ahead = 0;
const moveOn = (ms) => { ahead += ms; fs.writeFileSync(fixture.clock, String(ahead)); };
const MAIL = { server: 'smtp.example.com', port: 587, security: 'starttls', user: 'mailer', password: 'mail-account-pw', from: 'no-reply@example.com' };
const setUpMail = async (server, cookie) => is(await call(server, 'PUT', '/api/mail', { cookie, body: MAIL }), 200, 'the mail account is saved');
const people = async (server) => {
  const admin = await signIn(server, 'admin', 'admin-password-1');
  for (const [login, role] of [['ana', 'member'], ['olga', 'owner'], ['demi', 'member']]) {
    is(await call(server, 'POST', '/api/users', { cookie: admin, body: { login, password: `${login}-password-1`, role, ...(login === 'demi' ? { demo: true } : {}) } }), 201, `${login} is made`);
  }
  return { admin, ana: await signIn(server, 'ana', 'ana-password-1'), olga: await signIn(server, 'olga', 'olga-password-1'), demi: await signIn(server, 'demi', 'demi-password-1') };
};

try {
  await test('no mail account: the routes refuse, the switches still work', async () => {
    const dir = path.join(work, 'off');
    const server = await startServer(dir, { ADMIN_PASSWORD: 'admin-password-1' });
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
    const server = await startServer(dir, { ADMIN_PASSWORD: 'admin-password-1', AGENT_TOKENS: 'true' });
    const { admin, ana, olga, demi } = await people(server);
    await setUpMail(server, olga);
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
    is(await press(server, confirmLink()), 200, 'the owner confirms');
    // Ana sets hers: unconfirmed, and one message to it with the link.
    const before = sink.messages.length;
    const set = await call(server, 'PUT', '/api/me/email', { cookie: ana, body: { address: 'ana@example.com' } });
    is(set, 200, 'Ana sets her address');
    assert.deepEqual(set.json.email, { address: 'ana@example.com', confirmed: false });
    assert.equal(sink.messages.length, before + 1);
    const msg = sink.messages.at(-1);
    assert.match(msg, /^From: Friday Pub <no-reply@example\.com>$/m);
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
    const changedLink = `${link.slice(0, -2)}${link.at(-2) === 'A' ? 'B' : 'A'}${link.at(-1)}`;
    const wrong = await call(server, 'GET', changedLink, { accept: 'text/html' });
    is(wrong, 410, 'a changed link');
    assert.ok(wrong.text.includes(mailLib.SAY.ended));
    assert.equal(wrong.headers['cache-control'], 'no-store');
    // The origin alone: never the token, and not "no-referrer", with which a browser posts the button as Origin: null (refused
    // for a person who is signed in).
    assert.equal(wrong.headers['referrer-policy'], 'strict-origin');
    const shown = await call(server, 'GET', link, { accept: 'text/html' });
    is(shown, 200, 'the link opens');
    assert.ok(shown.text.includes('<form method="post"') && shown.text.includes(mailLib.SAY.confirmButton));
    assert.equal((await call(server, 'GET', '/api/me', { cookie: ana })).json.email.confirmed, false, 'opening it confirms nothing');
    is(await press(server, changedLink), 410, 'a changed link\'s button');
    const ok = await press(server, link);
    is(ok, 200, 'the button confirms');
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
    is(await press(server, link), 410, 'and its button');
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
    const server = await startServer(dir, { ADMIN_PASSWORD: 'admin-password-1', });
    const { ana, olga } = await people(server);
    await setUpMail(server, olga);
    is(await call(server, 'PUT', '/api/me/email', { cookie: ana, body: { address: 'ana@example.com' } }), 200, 'set');
    is(await press(server, confirmLink()), 200, 'confirmed');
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

  await test('the mail account\'s routes: owners and the admin only, no password anywhere, a test message', async () => {
    const dir = path.join(work, 'account');
    const server = await startServer(dir, { ADMIN_PASSWORD: 'admin-password-1', AGENT_TOKENS: 'true' });
    const { admin, ana, olga, demi } = await people(server);
    is(await call(server, 'PATCH', '/api/settings', { cookie: admin, body: { agents: true } }), 200, 'agents on');
    const agent = await call(server, 'POST', '/api/users', { cookie: admin, body: { agent: true } });
    const agentToken = (await call(server, 'POST', `/api/users/${agent.json.user.key}/token`, { cookie: admin })).json.token;
    for (const [method, url, body] of [['GET', '/api/mail'], ['PUT', '/api/mail', MAIL], ['DELETE', '/api/mail'], ['POST', '/api/mail/test', { to: 'x@example.com' }]]) {
      is(await call(server, method, url, { body }), 401, `signed out: ${method} ${url}`);
      is(await call(server, method, url, { cookie: ana, body }), 403, `a member: ${method} ${url}`);
      is(await call(server, method, url, { token: agentToken, body }), 403, `an agent: ${method} ${url}`);
    }
    is(await call(server, 'POST', '/api/mail/test', { cookie: olga, body: { to: 'x@example.com' } }), 409, 'no account yet', mailLib.SAY.saveFirst);
    is(await call(server, 'PUT', '/api/mail', { cookie: olga, body: { ...MAIL, server: 'inside.example.com' } }), 400, 'a name that leads inside', mailLib.SAY.server);
    is(await call(server, 'PUT', '/api/mail', { cookie: olga, body: { ...MAIL, server: '127.0.0.1' } }), 400, 'this machine', mailLib.SAY.server);
    await setUpMail(server, olga);
    const seen = [];
    for (const cookie of [olga, admin]) {
      const got = await call(server, 'GET', '/api/mail', { cookie });
      is(got, 200, 'an owner and the admin read it');
      assert.equal(got.json.mail.passwordSet, true);
      seen.push(got.text);
    }
    assert.ok(!seen.join('').includes(MAIL.password), 'no password in an answer');
    const count = sink.messages.length;
    is(await call(server, 'POST', '/api/mail/test', { cookie: olga, body: { to: 'nope' } }), 400, 'no address', mailLib.SAY.giveAddress);
    is(await call(server, 'POST', '/api/mail/test', { cookie: olga, body: { to: 'olga@example.org' } }), 200, 'a test');
    assert.equal(sink.messages.length, count + 1);
    assert.match(sink.messages.at(-1), /^Subject: Test message from /m);
    const asked = JSON.parse(fs.readFileSync(fixture.asked, 'utf8').trim().split('\n').at(-1));
    assert.equal(asked.host, '93.184.216.34');
    assert.equal(asked.requireTLS, true);
    assert.deepEqual(asked.auth, { user: 'mailer', pass: MAIL.password });
    for (let i = 0; i < 4; i += 1) is(await call(server, 'POST', '/api/mail/test', { cookie: olga, body: { to: 'olga@example.org' } }), 200, 'another');
    is(await call(server, 'POST', '/api/mail/test', { cookie: admin, body: { to: 'olga@example.org' } }), 429, 'the sixth in the hour', mailLib.SAY.testHour);
    const disk = allFiles(dir);
    assert.ok(!disk.includes(MAIL.password) && !server.out.includes(MAIL.password), 'the password is in no file or line');
    // Saves: 20 an hour for the environment, a refused one counted (it looks a name up too).
    let saves = 3; // two refused and one kept, above
    for (; saves < mailLib.LIMITS.saveHour; saves += 1) is(await call(server, 'PUT', '/api/mail', { cookie: olga, body: { ...MAIL, server: 'inside.example.com' } }), 400, `save ${saves + 1}`);
    is(await call(server, 'PUT', '/api/mail', { cookie: admin, body: MAIL }), 429, 'one more in the hour, whoever saves', mailLib.SAY.saveHour);
    moveOn(61 * 60 * 1000);
    await setUpMail(server, olga);
    is(await call(server, 'DELETE', '/api/mail', { cookie: olga }), 200, 'removed');
    assert.equal((await call(server, 'GET', '/api/me', { cookie: ana })).json.mailOn, false);
    await server.stop();
  });

  await test('notices: queued when someone is added, mailed after 10 minutes unread, per the switches', async () => {
    const dir = path.join(work, 'notices');
    const server = await startServer(dir, { ADMIN_PASSWORD: 'admin-password-1' });
    const { admin, ana, olga } = await people(server);
    await setUpMail(server, olga);
    is(await call(server, 'PUT', '/api/me/email', { cookie: ana, body: { address: 'ana@example.com' } }), 200, 'set');
    is(await press(server, confirmLink()), 200, 'confirmed');
    const anaKey = (await call(server, 'GET', '/api/me', { cookie: ana })).json.user.key;
    const queueFile = path.join(dir, 'mail-queue.json');
    const queued = () => (fs.existsSync(queueFile) ? JSON.parse(fs.readFileSync(queueFile, 'utf8')).entries : []);
    const make = async (name) => {
      const r = await call(server, 'POST', '/api/spaces', { cookie: olga, body: { name, members: [anaKey] } });
      is(r, 200, `${name} is made`);
      return r.json.space.id;
    };
    const bell = async () => (await call(server, 'GET', '/api/notifications', { cookie: ana })).json.notifications;
    let count = sink.messages.length;
    await make('Dungeon');
    await make('Library');
    assert.equal(queued().length, 2);
    await settle();
    assert.equal(sink.messages.length, count, 'nothing before 10 minutes');
    moveOn(11 * 60 * 1000);
    await wait(() => sink.messages.length === count + 1, 'one message');
    const msg = sink.messages.at(-1);
    assert.match(msg, /^Subject: 2 new notices in /m);
    assert.match(msg, /^To: ana@example\.com$/m);
    assert.ok(msg.includes('You were added to Dungeon') && msg.includes('You were added to Library') && msg.includes(`http://127.0.0.1:${server.port}/#join=`));
    const off = new RegExp(`List-Unsubscribe:\\s+<http://127\\.0\\.0\\.1:${server.port}(/email/off/[A-Za-z0-9_.-]+)>`).exec(msg);
    assert.ok(off, 'the one-click header');
    // Read in the bell: no mail.
    count = sink.messages.length;
    await make('Cellar');
    is(await call(server, 'POST', '/api/notifications/read', { cookie: ana, body: {} }), 200, 'read');
    moveOn(11 * 60 * 1000);
    await wait(() => queued().length === 0, 'the read one leaves the queue');
    assert.equal(sink.messages.length, count);
    // Bell off: not in the bell, still mailed; mark all read leaves it.
    is(await call(server, 'PATCH', '/api/me/notices', { cookie: ana, body: { added: { bell: false } } }), 200, 'bell off');
    await make('Attic');
    assert.ok(!(await bell()).some((x) => x.title.includes('Attic')), 'not in the bell');
    is(await call(server, 'POST', '/api/notifications/read', { cookie: ana, body: {} }), 200, 'read all');
    moveOn(11 * 60 * 1000);
    await wait(() => sink.messages.length === count + 1, 'mailed all the same');
    assert.ok(sink.messages.at(-1).includes('You were added to Attic'));
    // Email off: in the bell, not queued. Both off: nothing at all.
    is(await call(server, 'PATCH', '/api/me/notices', { cookie: ana, body: { added: { bell: true, email: false } } }), 200, 'email off');
    await make('Porch');
    assert.ok((await bell()).some((x) => x.title.includes('Porch')));
    assert.equal(queued().length, 0);
    is(await call(server, 'PATCH', '/api/me/notices', { cookie: ana, body: { added: { bell: false, email: false } } }), 200, 'both off');
    await make('Shed');
    assert.ok(!(await bell()).some((x) => x.title.includes('Shed')));
    assert.equal(queued().length, 0);
    // A request to enter, approved, goes by email too.
    is(await call(server, 'PATCH', '/api/me/notices', { cookie: ana, body: { added: { bell: true, email: true } } }), 200, 'both on');
    const made = await call(server, 'POST', '/api/spaces', { cookie: olga, body: { name: 'Vaulted' } });
    const spaceId = made.json.space.id;
    is(await call(server, 'PATCH', `/api/spaces/${spaceId}`, { cookie: olga, body: { requestAccess: true } }), 200, 'it may be asked for');
    const ask = await call(server, 'POST', `/api/spaces/${spaceId}/request`, { cookie: ana });
    assert.ok(ask.status < 300, `asked: ${ask.status} ${ask.text}`);
    const requests = await call(server, 'GET', `/api/spaces/${spaceId}/access-requests`, { cookie: olga });
    count = sink.messages.length;
    is(await call(server, 'POST', `/api/spaces/${spaceId}/access-requests/${requests.json.requests[0].id}`, { cookie: olga, body: { decision: 'approve' } }), 200, 'approved');
    assert.equal(queued().length, 1);
    moveOn(11 * 60 * 1000);
    await wait(() => sink.messages.length === count + 1, 'the approval is mailed');
    assert.ok(sink.messages.at(-1).includes('You can enter Vaulted'));
    // A removed person's waiting mail goes with them.
    await make('Loft');
    assert.equal(queued().length, 1);
    is(await call(server, 'DELETE', `/api/users/${anaKey}`, { cookie: admin }), 200, 'Ana is removed');
    assert.equal(queued().length, 0);
    await server.stop();
  });
  // Every web address in a message, and whether each is on `site`.
  const linksOf = (msg) => msg.match(/https?:\/\/[^\s<>]+/g) || [];
  const onlyOn = (msg, site, what) => {
    assert.ok(linksOf(msg).length, `${what}: it has a link`);
    for (const link of linksOf(msg)) assert.ok(link.startsWith(`${site}/`), `${what}: ${link} is on ${site}`);
  };
  const SPOOFS = [{ 'x-forwarded-host': 'evil.example.org', 'x-forwarded-proto': 'https' }, { host: 'evil.example.org' }, { host: 'evil.example.org:8443', 'x-forwarded-host': 'evil.example.org/login?next=' }];

  await test('a single install: no header of the person who makes an email go reaches its links', async () => {
    const dir = path.join(work, 'spoof');
    const server = await startServer(dir, { ADMIN_PASSWORD: 'admin-password-1' });
    const { admin, ana, olga } = await people(server);
    await setUpMail(server, olga);
    const here = `http://127.0.0.1:${server.port}`;
    assert.equal((await call(server, 'GET', '/api/mail', { cookie: olga })).json.mail.site, here, 'the address the owner saved it from');
    // The confirm message.
    for (const [i, headers] of SPOOFS.entries()) {
      is(await call(server, 'PUT', '/api/me/email', { cookie: ana, body: { address: `other${i}@example.com` }, headers }), 200, 'asked for with a made-up host');
      onlyOn(sink.messages.at(-1), here, `confirm ${JSON.stringify(headers)}`);
    }
    // A notice to someone else: the space made by a member allowed to, with each made-up host.
    is(await call(server, 'PUT', '/api/me/email', { cookie: olga, body: { address: 'olga@example.org' } }), 200, 'set');
    is(await press(server, confirmLink()), 200, 'confirmed');
    const olgaKey = (await call(server, 'GET', '/api/me', { cookie: olga })).json.user.key;
    const count = sink.messages.length;
    for (const headers of SPOOFS) is(await call(server, 'POST', '/api/spaces', { cookie: admin, body: { name: 'Cellar', members: [olgaKey] }, headers }), 200, 'a space is made');
    moveOn(11 * 60 * 1000);
    await wait(() => sink.messages.length === count + 1, 'the notice is mailed');
    onlyOn(sink.messages.at(-1), here, 'the notice, its turn-off link and the header');
    const offs = sink.messages.at(-1).match(/\/email\/off\/[A-Za-z0-9_.-]+/g);
    assert.equal(offs.length, 2, 'in the header and in the text');
    is(await press(server, offs[0], { cookie: olga, headers: { origin: here } }), 200, 'the mailed turn-off link works, signed in');
    assert.equal((await call(server, 'GET', '/api/me', { cookie: olga })).json.notices.added.email, false);
    // The sender name is on every message, and only an owner or the admin changes it.
    is(await call(server, 'PUT', '/api/mail', { cookie: ana, body: { ...MAIL, sender: 'Ana' } }), 403, 'a member names the sender');
    is(await call(server, 'PUT', '/api/mail', { cookie: olga, body: { ...MAIL, sender: 'The Barkeep' } }), 200, 'the owner does');
    is(await call(server, 'POST', '/api/mail/test', { cookie: olga, body: { to: 'x@example.com' } }), 200, 'a test');
    assert.match(sink.messages.at(-1), /^From: The Barkeep <no-reply@example\.com>$/m);
    is(await call(server, 'PUT', '/api/mail', { cookie: olga, body: { ...MAIL, sender: '' } }), 200, 'cleared');
    is(await call(server, 'PATCH', '/api/settings', { cookie: admin, body: { environmentName: 'Saturday Pub' } }), 200, 'renamed');
    is(await call(server, 'POST', '/api/mail/test', { cookie: olga, body: { to: 'x@example.com' } }), 200, 'another test');
    assert.match(sink.messages.at(-1), /^From: Saturday Pub <no-reply@example\.com>$/m);
    // Only an owner or the admin changes the site address, and then every link follows.
    is(await call(server, 'PUT', '/api/mail', { cookie: ana, body: { ...MAIL, site: 'https://evil.example.org' } }), 403, 'a member');
    is(await call(server, 'PUT', '/api/mail', { cookie: admin, body: { ...MAIL, site: 'https://play.example.com' } }), 200, 'the admin');
    is(await call(server, 'PUT', '/api/mail', { cookie: olga, body: MAIL, headers: { host: 'inner.example.com' } }), 200, 'saved again without it');
    moveOn(61 * 60 * 1000);
    is(await call(server, 'PUT', '/api/me/email', { cookie: ana, body: { address: 'ana@example.com' } }), 200, 'asked again');
    onlyOn(sink.messages.at(-1), 'https://play.example.com', 'the address as changed');
    await server.stop();
  });

  const ROUTES = [['GET', '/api/mail'], ['PUT', '/api/mail', { ...MAIL, from: 'taken@example.com' }], ['DELETE', '/api/mail'], ['POST', '/api/mail/test', { to: 'x@example.com' }]];

  await test('a moderator, a set-up agent and a guest are refused on all four routes, and nothing changes', async () => {
    const dir = path.join(work, 'who');
    const server = await startServer(dir, { ADMIN_PASSWORD: 'admin-password-1', AGENT_TOKENS: 'true', AGENT_SETUP: 'true', ENABLE_GUEST_DOOR: 'true' });
    const { admin, ana, olga } = await people(server);
    await setUpMail(server, olga);
    const was = (await call(server, 'GET', '/api/mail', { cookie: olga })).json.mail;
    // Ana moderates a space that is open to guests.
    const anaKey = (await call(server, 'GET', '/api/me', { cookie: ana })).json.user.key;
    const space = (await call(server, 'POST', '/api/spaces', { cookie: olga, body: { name: 'Cellar', members: [anaKey] } })).json.space.id;
    const ticked = await call(server, 'PATCH', `/api/users/${anaKey}/spaces/${space}`, { cookie: admin, body: { level: 'moderator' } });
    is(ticked, 200, 'Ana is a moderator');
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'app.json'), 'utf8')).users.find((u) => u.key === anaKey).spaces[space].level, 'moderator');
    is(await call(server, 'PATCH', `/api/spaces/${space}`, { cookie: olga, body: { entry: 'guests' } }), 200, 'open to guests');
    const door = await call(server, 'POST', '/api/guest-door', { body: { name: 'Sam', versions: {} } });
    assert.ok(door.status < 300 && cookieOf(door), `a guest comes in: ${door.status} ${door.text}`);
    const guest = cookieOf(door);
    is(await call(server, 'GET', '/api/guest-door', { cookie: guest }), 200, 'the guest\'s session works');
    is(await call(server, 'PATCH', '/api/settings', { cookie: admin, body: { agents: true, setupAgents: true } }), 200, 'set-up agents on');
    const agent = await call(server, 'POST', '/api/users', { cookie: admin, body: { agent: true, kind: 'setup' } });
    is(agent, 201, 'a set-up agent is made');
    const token = (await call(server, 'POST', `/api/users/${agent.json.user.key}/token`, { cookie: admin })).json.token;
    assert.equal((await call(server, 'GET', '/api/agent/me', { token })).json.kind, 'setup', 'its token works');
    const sent = sink.messages.length;
    for (const [method, url, body] of ROUTES) {
      is(await call(server, method, url, { cookie: ana, body }), 403, `a moderator: ${method} ${url}`);
      is(await call(server, method, url, { token, body }), 403, `a set-up agent: ${method} ${url}`);
      is(await call(server, method, url, { cookie: guest, body }), 401, `a guest: ${method} ${url}`);
    }
    assert.deepEqual((await call(server, 'GET', '/api/mail', { cookie: olga })).json.mail, was, 'the account is as it was');
    assert.equal(sink.messages.length, sent, 'and nothing was sent');
    await server.stop();
  });

  await test('a hosted environment: its own host name always, and no port or scheme from a member\'s request', async () => {
    const dir = path.join(work, 'hosted');
    const server = await startServer(dir, { BASE_DOMAIN: 'localhost', ADMIN_LOGIN: 'boss', ADMIN_PASSWORD: 'host-password-1' });
    const at = (name, method, url, opts = {}) => call(server, method, url, { ...opts, headers: { host: `${name}.localhost:${server.port}`, ...(opts.headers || {}) } });
    const signedIn = async (name, url, body) => { const r = await at(name, 'POST', url, { body }); assert.equal(r.status, 200, r.text); return cookieOf(r); };
    const boss = await signedIn('admin', '/api/host/login', { login: 'boss', password: 'host-password-1' });
    const made = await at('admin', 'POST', '/api/host/environments', { cookie: boss, body: { slug: 'acme', name: 'Acme', template: 'project', owner: { login: 'olga', password: 'olga-password-1' } } });
    assert.ok(made.status < 300, made.text);
    const olga = await signedIn('acme', '/api/login', { login: 'olga', password: 'olga-password-1' });
    is(await at('acme', 'POST', '/api/users', { cookie: olga, body: { login: 'ana', password: 'ana-password-1', role: 'member' } }), 201, 'Ana is made');
    const ana = await signedIn('acme', '/api/login', { login: 'ana', password: 'ana-password-1' });
    is(await at('acme', 'POST', '/api/me/birth-date', { cookie: ana, body: { born: '1990-05-01' } }), 200, 'her birth date, asked first');
    is(await at('acme', 'PUT', '/api/mail', { cookie: olga, body: { ...MAIL, site: 'https://evil.example.org' } }), 400, 'another host name', mailLib.SAY.siteHost);
    const kept = await at('acme', 'PUT', '/api/mail', { cookie: olga, body: MAIL });
    is(kept, 200, 'saved');
    const own = `http://acme.localhost:${server.port}`;
    assert.equal(kept.json.mail.site, own);
    for (const [i, headers] of [{ host: 'acme.localhost:6666' }, { 'x-forwarded-proto': 'https' }, { host: 'acme.localhost', 'x-forwarded-host': 'acme.localhost:7777' }].entries()) {
      is(await at('acme', 'PUT', '/api/me/email', { cookie: ana, body: { address: `other${i}@example.com` }, headers }), 200, 'asked for with a made-up port or scheme');
      onlyOn(sink.messages.at(-1), own, `confirm ${JSON.stringify(headers)}`);
    }
    is(await at('acme', 'PUT', '/api/mail', { cookie: olga, body: { ...MAIL, site: 'https://acme.localhost' } }), 200, 'the owner gives its address');
    is(await at('acme', 'PUT', '/api/me/email', { cookie: olga, body: { address: 'olga@example.org' } }), 200, 'asked');
    onlyOn(sink.messages.at(-1), 'https://acme.localhost', 'as the owner gave it');
    // One environment's saves don't use up another's.
    let last;
    for (let i = 0; i <= mailLib.LIMITS.saveHour; i += 1) last = await at('acme', 'PUT', '/api/mail', { cookie: olga, body: {} });
    is(last, 429, 'Acme is out of saves', mailLib.SAY.saveHour);
    const two = await at('admin', 'POST', '/api/host/environments', { cookie: boss, body: { slug: 'bree', name: 'Bree', template: 'project', owner: { login: 'bea', password: 'bea-password-1' } } });
    assert.ok(two.status < 300, two.text);
    const bea = await signedIn('bree', '/api/login', { login: 'bea', password: 'bea-password-1' });
    is(await at('bree', 'PUT', '/api/mail', { cookie: bea, body: MAIL }), 200, 'Bree still saves');
    // An owner of one environment is nobody in another.
    is(await at('acme', 'GET', '/api/mail', { cookie: olga }), 200, 'Olga owns Acme');
    const sent = sink.messages.length;
    for (const [method, url, body] of ROUTES) is(await at('bree', method, url, { cookie: olga, body }), 401, `another environment's owner: ${method} ${url}`);
    const bree = (await at('bree', 'GET', '/api/mail', { cookie: bea })).json.mail;
    assert.deepEqual([bree.configured, bree.from], [true, MAIL.from], 'Bree\'s account is as it was');
    assert.equal(sink.messages.length, sent, 'and nothing was sent');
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
