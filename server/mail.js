'use strict';

// The mail service (documentation/plans/plan-added-notices.md, step 5): one for the whole server, sending plain-text
// messages through the host's own mail server with the nodemailer library. It holds no state on disk.
//
// Configuration, from environment variables only, never in code:
//   SMTP_URL   the mail server, smtp://user:password@host:587 or smtps://user:password@host:465
//   MAIL_FROM  the address messages are sent from (no-reply@example.com)
// Both set and valid: email is on. Otherwise it is off and nothing is ever sent; every route that would send answers
// that email is not set up, and the bell works as before. nodemailer is loaded only when email is on.
//
// A message goes From "<Environment name> via <product name>" <MAIL_FROM>, Reply-To an owner's confirmed address when an
// owner has one (plan-environments.md, phase 1). Every header field is checked for line breaks before it is used: a
// value with one is refused, never cleaned into another header.
//
// The limits, kept in memory (a restart starts them again):
//   one person:       20 messages a day, of any kind
//   one environment:  500 messages a day
//   a confirm link:   3 an hour per person; and at most 5 a day to one address across the server, past which the
//                     message is quietly not sent (the answer never tells whether an address is known to anyone)
//   notices:          one message per person per 10 minutes (the gathering is step 6; the gap is kept here)
//
// The links in a message (confirm an address, turn email off) are signed tokens, not stored: an HMAC under a key made
// from the environment's own session secret, naming the purpose, the environment, the account and a hash of the address
// (never the address itself), and an end time. A token for one purpose, environment, account or address is no good for
// any other. Tests pass their own transport (createMail({ transport })), never a real mail server.

const crypto = require('crypto');
const { productName: configuredProductName } = require('./product-name');

// The shape of an email address: the booking pages' rule, the one copy (server/booking.js reads it from here).
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;
const EMAIL_MAX = 254;
// A line break, a NUL or any other control character: never in a header field.
const HEADER_BAD = /[\u0000-\u001f\u007f]/;

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const LIMITS = Object.freeze({
  personDay: 20,
  environmentDay: 500,
  confirmHour: 3,
  addressDay: 5,
  noticeGapMs: 10 * 60 * 1000,
});
const CONFIRM_DAYS = 1; // a confirm link lasts 24 hours
const OFF_DAYS = 60; // a turn-off link lasts 60 days
const TOKEN_MAX = 600;
const KINDS = Object.freeze(['confirm', 'notices']);

// The words a person reads, one copy.
const SAY = Object.freeze({
  giveAddress: 'Give your email address, such as ana@example.com.',
  mailOff: 'Email is not set up on this server.',
  confirmHour: 'You asked for 3 confirm messages in the last hour. Try again later.',
  personDay: 'You have had all the email this server sends one person in a day. Try again tomorrow.',
  environmentDay: 'This server has sent all the email it may today. Try again tomorrow.',
  sendFailed: 'The confirm message could not be sent. Try again later.',
  confirmed: 'Your email is confirmed.',
  ended: 'This link has ended. Send a new one from Profile.',
  offDone: 'Email notices are off. Turn them on again in Profile.',
  offAsk: 'Turn off email notices for this account?',
  offButton: 'Turn off email',
  agents: 'An agent has no email address.',
  standIn: 'This account is the host admin\'s and has no email address here.',
  demo: 'A demo account can\'t have an email address.',
  needConfirmed: 'Confirm your email address before turning email on.',
  noticesShape: 'Send the switches as JSON, such as {"added":{"email":false}}.',
});
// The server log's fixed sentences (never an address, a token or a password).
const LOG_SAY = Object.freeze({
  on: 'Email is on.',
  off: 'Email is off.',
  badUrl: 'SMTP_URL is not an smtp or smtps address, so email is off.',
  badFrom: 'MAIL_FROM is not an email address, so email is off.',
  half: 'SMTP_URL and MAIL_FROM are both needed, so email is off.',
  failed: 'An email could not be sent.',
  capped: 'An email was not sent: a sending limit was reached.',
});

// An address as typed, trimmed; null when it is not one.
function cleanAddress(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!s || s.length > EMAIL_MAX || HEADER_BAD.test(s) || !EMAIL_RE.test(s)) return null;
  return s;
}
// The same address however its letters were typed (for the limits and the tokens).
const addressKey = (address) => crypto.createHash('sha256').update(String(address).trim().toLowerCase()).digest('base64url');

// What SMTP_URL and MAIL_FROM say: { on, url, from, host, problem }. `problem` is one of LOG_SAY's sentences, or null.
function readMailConfig(env = process.env) {
  const rawUrl = String(env.SMTP_URL || '').trim();
  const rawFrom = String(env.MAIL_FROM || '').trim();
  const off = (problem) => ({ on: false, url: null, from: null, host: null, problem });
  if (!rawUrl && !rawFrom) return off(null);
  if (!rawUrl || !rawFrom) return off(LOG_SAY.half);
  let url;
  try { url = new URL(rawUrl); } catch { return off(LOG_SAY.badUrl); }
  if ((url.protocol !== 'smtp:' && url.protocol !== 'smtps:') || !url.hostname || HEADER_BAD.test(rawUrl)) return off(LOG_SAY.badUrl);
  const from = cleanAddress(rawFrom);
  if (!from) return off(LOG_SAY.badFrom);
  return { on: true, url: rawUrl, from, host: url.hostname, problem: null };
}

// "<Environment name> via <product name>", one line; the product's name alone when the environment has none.
function fromNameOf(environmentName, productName) {
  const one = (v) => String(v || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  const env = one(environmentName);
  const product = one(productName) || one(configuredProductName());
  return env && env !== product ? `${env} via ${product}` : product;
}

// The Reply-To for an environment's messages: the first owner (as the store lists them) with a confirmed address, else null.
// Never the host admin's stand-in or an agent.
function replyToOf(users) {
  for (const u of Array.isArray(users) ? users : []) {
    if (u && u.role === 'owner' && !u.hostAdmin && !u.agent && u.emailConfirmed && cleanAddress(u.email)) return cleanAddress(u.email);
  }
  return null;
}

// --- the signed links -------------------------------------------------------------------------------------------------------

const linkKey = (secret) => crypto.createHmac('sha256', String(secret)).update('mail-link').digest();
const signOf = (secret, payload) => crypto.createHmac('sha256', linkKey(secret)).update(payload).digest('base64url');

// A token for `purpose` ('confirm' or 'off'), for `person` of environment `env` ('' on a single install) and `address`.
function makeLinkToken(secret, { purpose, env, person, address, now = Date.now() }) {
  const days = purpose === 'confirm' ? CONFIRM_DAYS : OFF_DAYS;
  const payload = Buffer.from(JSON.stringify({ p: purpose, e: env || '', u: person, a: addressKey(address), x: now + days * DAY })).toString('base64url');
  return `${payload}.${signOf(secret, payload)}`;
}
// { person, addressKey } when `token` is a good one for this purpose and environment and has not ended; else null. It says
// nothing more about why.
function readLinkToken(secret, token, { purpose, env, now = Date.now() }) {
  if (typeof token !== 'string' || token.length > TOKEN_MAX || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const [payload, sig] = token.split('.');
  const expected = signOf(secret, payload);
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  let data;
  try { data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return null; }
  if (!data || typeof data !== 'object' || data.p !== purpose || data.e !== (env || '')) return null;
  if (typeof data.u !== 'string' || typeof data.a !== 'string' || typeof data.x !== 'number' || now > data.x) return null;
  return { person: data.u, addressKey: data.a };
}

// --- the messages -----------------------------------------------------------------------------------------------------------

// The confirm message for an address: { subject, text }.
function confirmMessage({ environmentName, link }) {
  const where = String(environmentName || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim() || 'this site';
  return {
    subject: `Confirm your email for ${where}`,
    text: [
      `Someone asked for notices from ${where} to come to this address.`,
      '',
      'If it was you, open this link within 24 hours to confirm it:',
      link,
      '',
      'If it was not you, ignore this message. Nothing more will be sent.',
      '',
    ].join('\n'),
  };
}

// --- the service ------------------------------------------------------------------------------------------------------------

class MailError extends Error {}

// A header value as given, or a MailError when it carries a line break or any other control character.
function headerValue(name, v) {
  const s = String(v ?? '');
  if (HEADER_BAD.test(s)) throw new MailError(`${name} has a line break or a control character.`);
  return s;
}

// The message nodemailer is given; throws MailError for anything that could make a header of its own.
function buildMessage({ from, fromName, to, replyTo, subject, text, unsubscribe }) {
  const sender = cleanAddress(from);
  const recipient = cleanAddress(to);
  if (!sender) throw new MailError('The sending address is not an email address.');
  if (!recipient) throw new MailError('The address is not an email address.');
  const reply = replyTo ? cleanAddress(replyTo) : null;
  if (replyTo && !reply) throw new MailError('The reply address is not an email address.');
  const message = {
    from: { name: headerValue('The sender\'s name', fromName), address: sender },
    to: recipient,
    subject: headerValue('The subject', subject).slice(0, 200),
    text: String(text ?? ''),
  };
  if (reply) message.replyTo = reply;
  if (unsubscribe) {
    const link = headerValue('The turn-off link', unsubscribe);
    if (!/^https?:\/\/[^\s<>]+$/.test(link)) throw new MailError('The turn-off link is not a web address.');
    message.headers = { 'List-Unsubscribe': `<${link}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' };
  }
  return message;
}

// The service. `config` is readMailConfig()'s answer; `transport` (tests) is anything with sendMail(message) -> Promise.
// `onLine({ level, reason, detail, env, person })` is told of a failure or a limit (never an address).
function createMail({ config = readMailConfig(), transport = null, now = Date.now, onLine = () => {} } = {}) {
  const on = Boolean(config && config.on);
  let sender = transport;
  const getSender = () => {
    if (!sender) {
      // Loaded only here, so a server with email off never needs the library.
      const nodemailer = require('nodemailer');
      sender = nodemailer.createTransport({ url: config.url, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000 });
    }
    return sender;
  };
  // Times (ms) by key, kept for at most a day.
  const times = new Map();
  const recent = (key, within) => {
    const t = now();
    const list = (times.get(key) || []).filter((at) => t - at < DAY);
    if (list.length) times.set(key, list); else times.delete(key);
    return list.filter((at) => t - at < within);
  };
  const mark = (key) => { const list = times.get(key) || []; list.push(now()); times.set(key, list); };
  const keys = (env, person, address) => ({
    env: `e|${env || ''}`,
    person: `p|${env || ''}|${person}`,
    confirm: `c|${env || ''}|${person}`,
    notices: `n|${env || ''}|${person}`,
    address: `a|${addressKey(address || '')}`,
  });

  // Why a message of `kind` to `person` of `env` would not be sent now, or null. 'off', 'confirmHour', 'personDay',
  // 'environmentDay', 'noticeGap'; never the address's own cap (that one is quiet: see send).
  function refusal({ env, person, kind }) {
    if (!on) return 'off';
    const k = keys(env, person);
    if (kind === 'confirm' && recent(k.confirm, HOUR).length >= LIMITS.confirmHour) return 'confirmHour';
    if (recent(k.person, DAY).length >= LIMITS.personDay) return 'personDay';
    if (recent(k.env, DAY).length >= LIMITS.environmentDay) return 'environmentDay';
    if (kind === 'notices' && recent(k.notices, LIMITS.noticeGapMs).length) return 'noticeGap';
    return null;
  }

  // Sends one message. Answers { sent: true } or { sent: false, why }, `why` one of refusal()'s words, 'address' (the
  // address's own cap: the caller answers as if it went), 'bad' (a header refused) or 'failed' (the mail server's). Never throws.
  async function send({ env = '', person, kind, to, fromName, replyTo = null, subject, text, unsubscribe = null }) {
    if (!KINDS.includes(kind)) return { sent: false, why: 'bad' };
    const why = refusal({ env, person, kind });
    if (why) {
      if (why !== 'off') onLine({ level: 'warn', reason: LOG_SAY.capped, detail: why, env, person });
      return { sent: false, why };
    }
    let message;
    try {
      message = buildMessage({ from: config.from, fromName, to, replyTo, subject, text, unsubscribe });
    } catch (err) {
      onLine({ level: 'error', reason: LOG_SAY.failed, detail: err instanceof MailError ? err.message : 'bad message', env, person });
      return { sent: false, why: 'bad' };
    }
    const k = keys(env, person, message.to);
    if (kind === 'confirm') {
      mark(k.confirm); // an ask counts against the hour whether or not it goes
      if (recent(k.address, DAY).length >= LIMITS.addressDay) {
        onLine({ level: 'warn', reason: LOG_SAY.capped, detail: 'address', env, person });
        return { sent: false, why: 'address' };
      }
      mark(k.address);
    }
    mark(k.person);
    mark(k.env);
    if (kind === 'notices') mark(k.notices);
    try {
      await getSender().sendMail(message);
      return { sent: true };
    } catch (err) {
      // The error's code only (EAUTH, ECONNECTION, a reply code): its message may quote an address.
      const code = err && (typeof err.code === 'string' && /^[A-Z0-9_]{1,40}$/.test(err.code) ? err.code : Number.isInteger(err.responseCode) ? String(err.responseCode) : '');
      onLine({ level: 'error', reason: LOG_SAY.failed, detail: code || 'no code', env, person });
      return { sent: false, why: 'failed' };
    }
  }

  return { on, host: on ? config.host : null, from: on ? config.from : null, refusal, send };
}

module.exports = {
  EMAIL_RE, EMAIL_MAX, LIMITS, SAY, LOG_SAY, CONFIRM_DAYS, OFF_DAYS, MailError,
  cleanAddress, addressKey, readMailConfig, fromNameOf, replyToOf, makeLinkToken, readLinkToken, confirmMessage, buildMessage, createMail,
};
