'use strict';

// The mail service (documentation/plans/plan-added-notices.md, steps 5 and 6): plain-text messages sent with the nodemailer
// library through the environment's own mail account, which its owner enters in Manage (server/mail-settings.js). With no
// account nothing is ever sent: every route that would send answers that email is not set up, and the bell works as before.
//
// The mail server's name is whatever an owner typed, so it is resolved before every send and a private, loopback,
// link-local or metadata address is refused (server/link-preview.js, the guard previews and calendars use); the connection
// is made to the address just checked, with the certificate still checked against the name. Only mail ports, and only TLS
// (from the start, or STARTTLS, required).
//
// An account may be a connected Gmail account instead: its messages go over HTTPS through the Gmail API (server/gmail.js), and
// `connect` (createMail) picks the way. One that Google ended, or that can't be used here now, is `stopped`: nothing is sent
// and the notices wait in their queue until it works again.
//
// A message goes From "<sender name>" <the account's from address>, the sender name being the environment's name unless an
// owner gave another (server/mail-settings.js), Reply-To an owner's confirmed
// address when an owner has one (plan-environments.md, phase 1). Every header field is checked for line breaks before it is
// used: a value with one is refused, never cleaned into another header.
//
// The limits, kept in memory (a restart starts them again):
//   one person:       20 messages a day, of any kind
//   one environment:  500 messages a day
//   a confirm link:   3 an hour per person; and at most 5 a day to one address from one environment, past which
//                     the message is quietly not sent (the answer never tells whether an address is known to anyone)
//   a test message:   5 an hour per environment
//   notices:          one message per person per 10 minutes (the gathering is server/notice-mail.js)
//
// The links in a message (confirm an address, turn email off) are signed tokens, not stored: an HMAC under a key made
// from the environment's own session secret, naming the purpose, the environment, the account and a hash of the address
// (never the address itself), and an end time. A token for one purpose, environment, account or address is no good for
// any other. Tests pass their own transport (createMail({ transport })), never a real mail server.

const crypto = require('crypto');
const { sameBytes } = require('./same-bytes');
const net = require('net');
const { productName: configuredProductName } = require('./product-name');
const linkPreview = require('./link-preview'); // publicAddresses: the outbound guard
const { keepJoiner } = require('./object-format');

// The shape of an email address: the booking pages' rule, the one copy (server/booking.js reads it from here).
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;
const EMAIL_MAX = 254;
// A line break, a NUL or any other control character: never in a header field.
const HEADER_BAD = /[\u0000-\u001f\u007f]/;

// What a sender name may not hold: an @ (it would read as an address), or a character that is hidden, reorders the text or
// breaks the line. U+FE0F is let through: it only makes an emoji colourful. So are U+200C and U+200D where a name needs them
// (inside a Persian or Indic word, between two emoji): the one rule for that is object-format's keepJoiner.
const SENDER_BAD = /[@\uFE6B\uFF20\u2800\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Zl}\p{Zp}]|(?!\uFE0F)\p{Default_Ignorable_Code_Point}/gu;
// A name with each character it may not hold turned into a space; a name that comes back unchanged is allowed.
const senderText = (v) => v.replace(SENDER_BAD, (c, at, s) => ((c === '\u200C' || c === '\u200D') && keepJoiner(c, s, at) ? c : ' '));

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const LIMITS = Object.freeze({
  personDay: 20,
  environmentDay: 500,
  confirmHour: 3,
  addressDay: 5,
  testHour: 5,
  saveHour: 20, // saves of an environment's mail account (each looks a server name up); kept by server/index.js
  noticeGapMs: 10 * 60 * 1000,
});
const CONFIRM_DAYS = 1; // a confirm link lasts 24 hours
const OFF_DAYS = 60; // a turn-off link lasts 60 days
const TOKEN_MAX = 600;
const KINDS = Object.freeze(['confirm', 'notices', 'test']);
// The only ports a mail account may name, and how the connection is secured: TLS from the start, or STARTTLS (required).
const PORTS = Object.freeze([25, 465, 587, 2525]);
const SECURITY = Object.freeze(['tls', 'starttls']);
const RESOLVE_MS = 8000;

// The words a person reads, one copy.
const SAY = Object.freeze({
  giveAddress: 'Give your email address, such as ana@example.com.',
  mailOff: 'Email is not set up here.',
  server: 'Give the name of a mail server on the internet, such as smtp.example.com.',
  port: 'The port is 25, 465, 587 or 2525.',
  security: 'Choose TLS or STARTTLS.',
  user: 'The user name is one line of at most 254 characters.',
  password: 'Enter the password for this mail account.',
  from: 'Give the address messages are sent from, such as no-reply@example.com.',
  sender: 'The sender name is one line of at most 60 characters, with no @ and no hidden characters.',
  site: 'Give this site\'s address, such as https://play.example.com.',
  siteHost: 'The site address must be this site\'s own.',
  saveHour: 'You saved the mail account 20 times in the last hour. Try again later.',
  noKey: 'This server has no key to keep a password with.',
  accountShape: 'Send the mail account as JSON: server, port, security, user, password, from, sender and site.',
  saveFirst: 'Save the mail account first.',
  stopped: 'Email is not working here right now. Try again later.',
  gmailOff: 'This server has no Google app, so Gmail can\'t be connected.',
  gmailShape: 'Send the sender name and the site address as JSON, such as {"sender":"Friday Pub","site":"https://play.example.com"}.',
  gmailFirst: 'Disconnect Gmail first.',
  gmailAgain: 'Connect Gmail again first.',
  gmailEnded: 'Google ended the connection to Gmail. Connect Gmail again.',
  gmailApp: 'Google refused this server\'s Google app. Ask the host to check its settings and that the Gmail API is on.',
  gmailTest: 'Gmail did not take the test message. Try again later.',
  gmailDenied: 'Gmail was not connected: Google did not give permission.',
  gmailScope: 'Gmail was not connected: allow sending email on Google\'s page.',
  gmailFailed: 'Gmail was not connected: the sign-in with Google could not be finished. Try again.',
  gmailSignIn: 'This sign-in has ended, or it was started by someone else. Press Sign in with Google in Manage again.',
  testHour: 'You sent 5 test messages in the last hour. Try again later.',
  testAuth: 'The mail server did not accept the user name and password.',
  testFailed: 'The test message could not be sent. Check the server, port, security, user name and password.',
  confirmHour: 'You asked for 3 confirm messages in the last hour. Try again later.',
  personDay: 'You have had all the email this server sends one person in a day. Try again tomorrow.',
  environmentDay: 'This server has sent all the email it may today. Try again tomorrow.',
  sendFailed: 'The confirm message could not be sent. Try again later.',
  confirmAsk: 'Use this address for email notices?',
  confirmButton: 'Confirm my email',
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
  failed: 'An email could not be sent.',
  capped: 'An email was not sent: a sending limit was reached.',
  dropped: 'A notice email was given up on.',
  ended: 'Google ended the connection to Gmail: email is stopped until it is connected again.',
  gmailBegun: 'Connecting Gmail began: the person was sent to Google to sign in.',
  gmailConnected: 'Gmail was connected for sending email.',
  gmailNot: 'Gmail was not connected.',
  gmailGone: 'Gmail was disconnected.',
  gmailNotRevoked: 'Google did not confirm that the connection to Gmail was ended.',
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

// The sender name, one line, what SENDER_BAD names taken out (an environment's own name may hold it); the product's name when
// there is none.
function fromNameOf(senderName, productName) {
  const one = (v) => senderText(String(v || '')).replace(/\s+/g, ' ').trim().slice(0, 100);
  return one(senderName) || one(productName) || one(configuredProductName());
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
  if (!sameBytes(sig, expected)) return null;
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
      'If it was you, open this link within 24 hours and press the button:',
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

// The message a "Send a test" sends: { subject, text }.
function testMessage({ environmentName }) {
  const where = String(environmentName || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim() || 'this site';
  return { subject: `Test message from ${where}`, text: `This is a test. Email from ${where} works.\n` };
}

// A nodemailer transport for one message through `account` ({ server, port, security, user, password }), to an address of
// the server just resolved and checked. Throws what publicAddresses throws.
async function connectTo(account) {
  const name = account.server;
  const addresses = await linkPreview.publicAddresses(name, { deadline: Date.now() + RESOLVE_MS });
  const host = addresses.find((a) => net.isIP(a) === 4) || addresses[0];
  const servername = net.isIP(name) ? undefined : name;
  // Loaded only here, so a server with no mail account never needs the library.
  const nodemailer = require('nodemailer');
  return nodemailer.createTransport({
    host,
    port: account.port,
    secure: account.security === 'tls',
    requireTLS: account.security === 'starttls',
    servername,
    tls: servername ? { servername } : {},
    ...(account.user ? { auth: { user: account.user, pass: account.password } } : {}),
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 30000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}

// The service, one for the whole server. `configFor(env)` answers that environment's mail account ({ server, port, security,
// user, password, from }, or { from, gmail, stopped } for a connected Gmail account) or null; `connect(account)` answers
// anything with sendMail(message) -> Promise, and `transport` (tests) stands in for it.
// `onLine({ level, reason, detail, env, person })` is told of a failure or a limit (never an address).
function createMail({ configFor = () => null, connect = connectTo, transport = null, now = Date.now, onLine = () => {} } = {}) {
  const onFor = (env) => Boolean(configFor(env || ''));
  // Is there an account that can't send now?
  const stopped = (env) => Boolean(configFor(env || '')?.stopped);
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
    test: `t|${env || ''}`,
    address: `a|${env || ''}|${addressKey(address || '')}`,
  });

  // Why a message of `kind` to `person` of `env` would not be sent now, or null. 'off', 'stopped', 'confirmHour', 'personDay',
  // 'environmentDay', 'noticeGap'; never the address's own cap (that one is quiet: see send).
  function refusal({ env, person, kind }) {
    if (!onFor(env)) return 'off';
    // A test may ask Google again at once whether the host has mended its app.
    if (stopped(env) && !(kind === 'test' && configFor(env || '').stopped === 'app')) return 'stopped';
    const k = keys(env, person);
    if (kind === 'test' && recent(k.test, HOUR).length >= LIMITS.testHour) return 'testHour';
    if (kind === 'confirm' && recent(k.confirm, HOUR).length >= LIMITS.confirmHour) return 'confirmHour';
    if (recent(k.person, DAY).length >= LIMITS.personDay) return 'personDay';
    if (recent(k.env, DAY).length >= LIMITS.environmentDay) return 'environmentDay';
    if (kind === 'notices' && recent(k.notices, LIMITS.noticeGapMs).length) return 'noticeGap';
    return null;
  }

  // Sends one message. Answers { sent: true } or { sent: false, why }, `why` one of refusal()'s words, 'address' (the
  // address's own cap: the caller answers as if it went), 'bad' (a header refused), 'auth' (the mail server refused the
  // account), 'ended' (Google ended a Gmail connection), 'app' (Google refused this server's app) or 'failed'. What the mail server said is never passed on. Never throws.
  async function send({ env = '', person, kind, to, fromName, replyTo = null, subject, text, unsubscribe = null }) {
    if (!KINDS.includes(kind)) return { sent: false, why: 'bad' };
    const why = refusal({ env, person, kind });
    if (why) {
      if (!['off', 'stopped'].includes(why)) onLine({ level: 'warn', reason: LOG_SAY.capped, detail: why, env, person });
      return { sent: false, why };
    }
    const account = configFor(env || '');
    let message;
    try {
      message = buildMessage({ from: account.from, fromName, to, replyTo, subject, text, unsubscribe });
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
    if (kind === 'test') mark(k.test);
    mark(k.person);
    mark(k.env);
    if (kind === 'notices') mark(k.notices);
    try {
      const sender = transport || await connect(account);
      await sender.sendMail(message);
      account.gmail?.refused(false);
      return { sent: true };
    } catch (err) {
      // A message that did not go does not count against the day's caps (the ask and the 10-minute gap still do).
      times.get(k.person)?.pop();
      times.get(k.env)?.pop();
      // The error's code only (EAUTH, ECONNECTION, a reply code): its message may quote an address.
      const code = err && (typeof err.code === 'string' && /^[A-Z0-9_]{1,40}$/.test(err.code) ? err.code : Number.isInteger(err.responseCode) ? String(err.responseCode) : '');
      if (code === 'EGMAILENDED') account.gmail?.ended();
      if (code === 'EGOOGLEAPP') account.gmail?.refused(true);
      onLine({ level: 'error', reason: code === 'EGMAILENDED' ? LOG_SAY.ended : LOG_SAY.failed, detail: code || 'no code', env, person });
      return { sent: false, why: { EAUTH: 'auth', EGMAILENDED: 'ended', EGOOGLEAPP: 'app' }[code] || 'failed' };
    }
  }

  return { onFor, stopped, refusal, send };
}

module.exports = {
  EMAIL_RE, EMAIL_MAX, senderText, LIMITS, PORTS, SECURITY, SAY, LOG_SAY, CONFIRM_DAYS, OFF_DAYS, MailError,
  cleanAddress, addressKey, fromNameOf, replyToOf, makeLinkToken, readLinkToken, confirmMessage, testMessage, buildMessage, connectTo, createMail,
};
