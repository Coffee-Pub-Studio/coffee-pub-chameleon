'use strict';

// An environment's own mail account, which its owner enters in Manage (plan-added-notices.md; Thomas, 2026-12-31: email
// settings belong to each environment). DATA_DIR/mail.json holds { server, port, security, user, from, site }; the password is
// kept apart, sealed with the server's secrets key in modules/secrets.json as every write-only secret is
// (server/module-secrets.js, under `$mail`, which no module id can be). It is never answered to any page, never logged and
// never in an owner's copy. Changing the server, port, security or user name asks for the password again, so a kept one
// only ever goes to the account it was typed for.
//
// `site` is the address every link in an email opens: kept when an owner saves the account (what they gave, else the address
// they reached the site by), and never taken from a request that makes an email go. A hosted environment's host name is
// always its own (`host`); only the scheme and the port are kept for it.

const fs = require('fs');
const net = require('net');
const path = require('path');
const { writePrivate } = require('./private-files');
const { SAY, PORTS, SECURITY, cleanAddress } = require('./mail');
const linkPreview = require('./link-preview'); // the outbound guard
const { StoreError } = require('./store');

const OWNER = '$mail';
const KEY = 'password';
const FIELDS = ['server', 'port', 'security', 'user', 'password', 'from', 'site'];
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

// What may be kept, from a parsed object; null when it is not a whole account.
function cleanAccount(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { server, port, security, user, from } = raw;
  const site = cleanSite(raw.site);
  if (typeof server !== 'string' || server.length > 253 || !(HOST_NAME.test(server) || net.isIP(server) === 4)) return null;
  if (!PORTS.includes(port) || !SECURITY.includes(security) || !cleanAddress(from) || !site) return null;
  if (typeof user !== 'string' || user.length > 254 || CONTROL.test(user)) return null;
  return { server: server.toLowerCase(), port, security, user, from: cleanAddress(from), site };
}

class MailSettings {
  // `host`: a hosted environment's own host name, '' on a single install.
  constructor(dataDir, secrets, host = '') {
    this.host = host;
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

  // `site` with this environment's own host name.
  ownSite(site) {
    const u = new URL(site);
    return `${u.protocol}//${this.host}${u.port ? `:${u.port}` : ''}`;
  }

  // The account to send with, or null: none kept, or its password can't be read on this server.
  config() {
    if (!this.account) return null;
    const password = this.account.user ? this.secrets.get(OWNER, KEY) : '';
    return this.account.user && !password ? null : { ...this.account, password };
  }

  // What the owner's page is told. Never the password.
  view() {
    const a = this.account;
    if (!a) return { configured: false, server: '', port: 587, security: 'starttls', user: '', from: '', site: '', passwordSet: false };
    const state = this.secrets.state(OWNER, KEY);
    return { configured: Boolean(this.config()), ...a, site: this.site(), passwordSet: state.set, ...(state.unreadable ? { passwordUnreadable: true } : {}) };
  }

  // Keeps a whole account. An absent or empty `password` keeps the one there, only for the same server, port, security and
  // user name. An absent `site` keeps the one there, else takes `reachedAt`, the address this owner reached the site by.
  async set(body, { reachedAt = '' } = {}) {
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((k) => !FIELDS.includes(k))) bad(SAY.accountShape);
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
    let site = cleanSite(body.site === undefined ? this.site() || reachedAt : body.site);
    if (!site) bad(SAY.site);
    if (this.host) {
      if (body.site !== undefined && new URL(site).hostname !== this.host) bad(SAY.siteHost);
      site = this.ownSite(site);
    }
    // One sentence for a name that is not found and one that leads inside: neither tells what is on this network.
    try { await linkPreview.publicAddresses(server, { deadline: Date.now() + 8000 }); } catch { bad(SAY.server); }
    const was = this.account;
    const same = was && was.server === server && was.port === body.port && was.security === body.security && was.user === user;
    if (user && !password && !(same && this.secrets.get(OWNER, KEY))) bad(SAY.password);
    if (user && password && !this.secrets.canKeep()) bad(SAY.noKey);
    if (!user) this.secrets.put(OWNER, KEY, '');
    else if (password) this.secrets.put(OWNER, KEY, password);
    this.account = { server, port: body.port, security: body.security, user, from, site };
    writePrivate(this.file, JSON.stringify(this.account));
    return this.view();
  }

  clear() {
    this.secrets.put(OWNER, KEY, '');
    this.account = null;
    fs.rmSync(this.file, { force: true });
    return this.view();
  }
}

module.exports = { MailSettings };
