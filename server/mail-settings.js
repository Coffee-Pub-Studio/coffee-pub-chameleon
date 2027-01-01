'use strict';

// An environment's own mail account, which its owner enters in Manage (plan-added-notices.md; Thomas, 2026-12-31: email
// settings belong to each environment). DATA_DIR/mail.json holds { server, port, security, user, from }; the password is
// kept apart, sealed with the server's secrets key in modules/secrets.json as every write-only secret is
// (server/module-secrets.js, under `$mail`, which no module id can be). It is never answered to any page, never logged and
// never in an owner's copy. Changing the server, port, security or user name asks for the password again, so a kept one
// only ever goes to the account it was typed for.

const fs = require('fs');
const net = require('net');
const path = require('path');
const { writePrivate } = require('./private-files');
const { SAY, PORTS, SECURITY, cleanAddress } = require('./mail');
const linkPreview = require('./link-preview'); // the outbound guard
const { StoreError } = require('./store');

const OWNER = '$mail';
const KEY = 'password';
const FIELDS = ['server', 'port', 'security', 'user', 'password', 'from'];
const CONTROL = /[\u0000-\u001f\u007f]/;
const HOST_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?)+$/;
const bad = (sentence) => { throw new StoreError(sentence, 400); };

// What may be kept, from a parsed object; null when it is not a whole account.
function cleanAccount(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { server, port, security, user, from } = raw;
  if (typeof server !== 'string' || server.length > 253 || !(HOST_NAME.test(server) || net.isIP(server) === 4)) return null;
  if (!PORTS.includes(port) || !SECURITY.includes(security) || !cleanAddress(from)) return null;
  if (typeof user !== 'string' || user.length > 254 || CONTROL.test(user)) return null;
  return { server: server.toLowerCase(), port, security, user, from: cleanAddress(from) };
}

class MailSettings {
  constructor(dataDir, secrets) {
    this.file = path.join(dataDir, 'mail.json');
    this.secrets = secrets;
    let raw = null;
    try { raw = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { /* none yet */ }
    this.account = cleanAccount(raw);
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
    if (!a) return { configured: false, server: '', port: 587, security: 'starttls', user: '', from: '', passwordSet: false };
    const state = this.secrets.state(OWNER, KEY);
    return { configured: Boolean(this.config()), ...a, passwordSet: state.set, ...(state.unreadable ? { passwordUnreadable: true } : {}) };
  }

  // Keeps a whole account. An absent or empty `password` keeps the one there, only for the same server, port, security and
  // user name.
  async set(body) {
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
    // One sentence for a name that is not found and one that leads inside: neither tells what is on this network.
    try { await linkPreview.publicAddresses(server, { deadline: Date.now() + 8000 }); } catch { bad(SAY.server); }
    const was = this.account;
    const same = was && was.server === server && was.port === body.port && was.security === body.security && was.user === user;
    if (user && !password && !(same && this.secrets.get(OWNER, KEY))) bad(SAY.password);
    if (user && password && !this.secrets.canKeep()) bad(SAY.noKey);
    if (!user) this.secrets.put(OWNER, KEY, '');
    else if (password) this.secrets.put(OWNER, KEY, password);
    this.account = { server, port: body.port, security: body.security, user, from };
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
