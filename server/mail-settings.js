'use strict';

// An environment's own mail account, which its owner enters in Manage (plan-added-notices.md; Thomas, 2026-12-31: email
// settings belong to each environment). DATA_DIR/mail.json holds { server, port, security, user, from, sender?, site }; the password is
// kept apart, sealed with the server's secrets key in modules/secrets.json as every write-only secret is
// (server/module-secrets.js, under `$mail`, which no module id can be). It is never answered to any page, never logged and
// never in an owner's copy. Changing the server, port, security or user name asks for the password again, so a kept one
// only ever goes to the account it was typed for.
//
// Or a Gmail account the owner connected by signing in with Google (server/gmail.js): mail.json then holds { gmail: true, from,
// sender?, site, ended? }, `ended` once Google no longer takes the connection, and Google's refresh token is sealed beside where the
// password would be, under the same rules. An environment has one account: connecting Gmail takes the place of an SMTP one.
//
// `sender` is the name every email comes from. It is kept only while it is not the environment's own name: with none kept, the
// environment's name is used, whatever it is renamed to.
//
// `site` is the address every link in an email opens: kept when an owner saves the account (what they gave, else the address
// they reached the site by), and never taken from a request that makes an email go. A hosted environment's host name is
// always its own (`host`); only the scheme and the port are kept for it.

const fs = require('fs');
const net = require('net');
const path = require('path');
const { writePrivate } = require('./private-files');
const { SAY, PORTS, SECURITY, senderText, cleanAddress } = require('./mail');
const linkPreview = require('./link-preview'); // the outbound guard
const { StoreError } = require('./store');

const OWNER = '$mail';
const KEY = 'password';
const GMAIL_KEY = 'gmail';
const FIELDS = ['server', 'port', 'security', 'user', 'password', 'from', 'sender', 'site'];
const SENDER_MAX = 60; // as long as an environment's name may be
const REFUSED_MS = 10 * 60 * 1000; // how long nothing is sent after Google refused this server's app
const CONTROL = /[\u0000-\u001f\u007f]/;
const HOST_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?)+$/;
const SITE = /^https?:\/\/[a-z0-9._\-[\]:]{1,260}$/;
const bad = (sentence) => { throw new StoreError(sentence, 400); };

// A site's address as scheme, host and port ("https://play.example.com"); null for anything more or else.
function cleanSite(v) {
  if (typeof v !== 'string' || v.length > 300 || CONTROL.test(v)) return null;
  let u;
  try { u = new URL(v.trim()); } catch { return null; }
  if (u.username || u.password || u.pathname !== '/' || u.search || u.hash || !SITE.test(u.origin)) return null;
  return u.origin;
}

// A sender name, trimmed, '' for none; null when it may not be one: a line break, a hidden character, an @, too long.
function cleanSender(v) {
  return typeof v === 'string' && senderText(v) === v && v.trim().length <= SENDER_MAX ? v.trim() : null;
}

// What may be kept, from a parsed object; null when it is not a whole account.
function cleanAccount(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { server, port, security, user, from } = raw;
  const site = cleanSite(raw.site);
  const sender = cleanSender(raw.sender) ? { sender: cleanSender(raw.sender) } : {};
  if (raw.gmail === true) return cleanAddress(from) && site ? { gmail: true, from: cleanAddress(from), ...sender, site, ...(raw.ended === true ? { ended: true } : {}) } : null;
  if (typeof server !== 'string' || server.length > 253 || !(HOST_NAME.test(server) || net.isIP(server) === 4)) return null;
  if (!PORTS.includes(port) || !SECURITY.includes(security) || !cleanAddress(from) || !site) return null;
  if (typeof user !== 'string' || user.length > 254 || CONTROL.test(user)) return null;
  return { server: server.toLowerCase(), port, security, user, from: cleanAddress(from), ...sender, site };
}

class MailSettings {
  // `host`: a hosted environment's own host name, '' on a single install. `gmailOffered`: whether this server has a Google app.
  // `environmentName()`: the environment's name now.
  constructor(dataDir, secrets, host = '', { gmailOffered = false, environmentName = () => '', now = () => Date.now() } = {}) {
    this.now = now;
    this.refusedUntil = 0; // Google refused this server's app: in memory only, since the host's fix is a restart or at Google
    this.environmentName = environmentName;
    this.host = host;
    this.gmailOffered = gmailOffered;
    this.file = path.join(dataDir, 'mail.json');
    this.secrets = secrets;
    let raw = null;
    try { raw = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { /* none yet */ }
    this.account = cleanAccount(raw);
  }

  // The address links open; '' with no account.
  site() {
    if (!this.account) return '';
    return this.host ? this.ownSite(this.account.site) : this.account.site;
  }

  // The name emails come from.
  sender() {
    return this.account?.sender || this.environmentName();
  }

  // { sender } to keep with an account, or {}: what an owner gave, or the one kept when they gave none. '' and the
  // environment's own name are not kept.
  senderFrom(given) {
    if (typeof given === 'string' && given.trim() === this.environmentName()) return {};
    const sender = given === undefined ? this.account?.sender || '' : cleanSender(given);
    if (sender === null) bad(SAY.sender);
    return sender && sender !== this.environmentName() ? { sender } : {};
  }

  // `site` with this environment's own host name.
  ownSite(site) {
    const u = new URL(site);
    return `${u.protocol}//${this.host}${u.port ? `:${u.port}` : ''}`;
  }

  // Why a connected Gmail account can't send: 'ended' (Google no longer takes it), 'off' (this server has no Google app now),
  // 'unreadable' (its token can't be read on this server), 'app' (Google refused this server's app; tried again every 10
  // minutes); '' when it can.
  gmailStopped() {
    if (!this.gmailOffered) return 'off';
    if (this.account.ended) return 'ended';
    if (!this.secrets.get(OWNER, GMAIL_KEY)) return 'unreadable';
    return this.now() < this.refusedUntil ? 'app' : '';
  }

  // The account to send with, or null: none kept, or its password can't be read on this server. A Gmail account that can't
  // send is `stopped`, not null: what waits to be sent is kept for it.
  config() {
    if (!this.account) return null;
    if (this.account.gmail) {
      const refreshToken = this.secrets.get(OWNER, GMAIL_KEY);
      return { from: this.account.from, site: this.account.site, stopped: this.gmailStopped(), gmail: { refreshToken, ended: () => this.gmailEnded(refreshToken), refused: (on) => { this.refusedUntil = on ? this.now() + REFUSED_MS : 0; } } };
    }
    const password = this.account.user ? this.secrets.get(OWNER, KEY) : '';
    return this.account.user && !password ? null : { ...this.account, password };
  }

  // What the owner's page is told. Never the password or Google's token.
  view() {
    const a = this.account;
    if (!a) return { configured: false, server: '', port: 587, security: 'starttls', user: '', from: '', sender: this.sender(), site: '', passwordSet: false };
    if (a.gmail) {
      const stopped = this.gmailStopped();
      return { configured: !stopped, server: '', port: 587, security: 'starttls', user: '', from: a.from, sender: this.sender(), site: this.site(), passwordSet: false, gmail: { address: a.from, stopped } };
    }
    const state = this.secrets.state(OWNER, KEY);
    return { configured: Boolean(this.config()), ...a, sender: this.sender(), site: this.site(), passwordSet: state.set, ...(state.unreadable ? { passwordUnreadable: true } : {}) };
  }

  // Keeps a whole account. An absent or empty `password` keeps the one there, only for the same server, port, security and
  // user name. An absent `site` keeps the one there, else takes `reachedAt`, the address this owner reached the site by.
  async set(body, { reachedAt = '' } = {}) {
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((k) => !FIELDS.includes(k))) bad(SAY.accountShape);
    if (this.account?.gmail) {
      // A connected Gmail account has two things to change; anything more is another account.
      if (Object.keys(body).some((k) => !['sender', 'site'].includes(k))) throw new StoreError(SAY.gmailFirst, 409);
      const { sender: was, ...rest } = this.account;
      this.keep({ ...rest, ...this.senderFrom(body.sender), site: this.siteFrom(body.site) });
      return this.view();
    }
    const server = typeof body.server === 'string' ? body.server.trim().toLowerCase() : '';
    if (!(HOST_NAME.test(server) || net.isIP(server) === 4) || server.length > 253) bad(SAY.server);
    if (!PORTS.includes(body.port)) bad(SAY.port);
    if (!SECURITY.includes(body.security)) bad(SAY.security);
    const user = typeof body.user === 'string' ? body.user.trim() : '';
    if ((body.user !== undefined && typeof body.user !== 'string') || user.length > 254 || CONTROL.test(user)) bad(SAY.user);
    const password = body.password === undefined ? '' : body.password;
    if (typeof password !== 'string' || password.length > 500 || CONTROL.test(password)) bad(SAY.password);
    const from = cleanAddress(body.from);
    if (!from) bad(SAY.from);
    const sender = this.senderFrom(body.sender);
    const site = this.siteFrom(body.site, reachedAt);
    // One sentence for a name that is not found and one that leads inside: neither tells what is on this network.
    try { await linkPreview.publicAddresses(server, { deadline: Date.now() + 8000 }); } catch { bad(SAY.server); }
    // Gmail connected while the name was looked up: it stays, as it would have before.
    if (this.account?.gmail) throw new StoreError(SAY.gmailFirst, 409);
    const was = this.account;
    const same = was && was.server === server && was.port === body.port && was.security === body.security && was.user === user;
    if (user && !password && !(same && this.secrets.get(OWNER, KEY))) bad(SAY.password);
    if (user && password && !this.secrets.canKeep()) bad(SAY.noKey);
    if (!user) this.secrets.put(OWNER, KEY, '');
    else if (password) this.secrets.put(OWNER, KEY, password);
    this.keep({ server, port: body.port, security: body.security, user, from, ...sender, site });
    return this.view();
  }

  keep(account) {
    writePrivate(this.file, JSON.stringify(account));
    this.account = account;
  }

  // The address links open, from what an owner gave (`site`) or, left out, the one kept, else `reachedAt`.
  siteFrom(given, reachedAt = '') {
    const site = cleanSite(given === undefined ? this.site() || reachedAt : given);
    if (!site) bad(SAY.site);
    if (!this.host) return site;
    if (given !== undefined && new URL(site).hostname !== this.host) bad(SAY.siteHost);
    return this.ownSite(site);
  }

  // Keeps a Gmail account just connected, in place of any account there. Answers the token of another Gmail account it took the
  // place of, to be ended at Google; '' for none, or for the same account (ending its old token would end the new one too).
  connectGmail({ address, refreshToken, sender, site }) {
    const from = cleanAddress(address);
    if (!from) bad(SAY.gmailFailed);
    const name = this.senderFrom(sender);
    const was = this.account;
    const old = was?.gmail && was.from.toLowerCase() !== from.toLowerCase() ? this.gmailToken() : '';
    this.secrets.put(OWNER, GMAIL_KEY, refreshToken);
    this.keep({ gmail: true, from, ...name, site });
    this.refusedUntil = 0;
    this.secrets.put(OWNER, KEY, '');
    return old;
  }

  gmailToken() {
    return (this.account?.gmail && this.secrets.get(OWNER, GMAIL_KEY)) || '';
  }

  // Google no longer takes `refreshToken`: nothing more is sent until an owner connects again. One connected since is not it.
  gmailEnded(refreshToken) {
    if (this.account?.gmail && !this.account.ended && this.gmailToken() === refreshToken) this.keep({ ...this.account, ended: true });
  }

  clear() {
    this.secrets.put(OWNER, KEY, '');
    this.secrets.put(OWNER, GMAIL_KEY, '');
    this.account = null;
    fs.rmSync(this.file, { force: true });
    return this.view();
  }
}

module.exports = { MailSettings };
