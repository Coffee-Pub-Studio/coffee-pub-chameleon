'use strict';
// Preloaded into the server by tools/check-mail.mjs and tools/check-get-started-page.mjs only (node --require), never by the product. It stands in for the
// outside world: names under example.com resolve to a public address (inside.example.com to a private one), the mail
// library's connection is turned to the check's own sink on 127.0.0.1 (what it was asked for is written down first), the
// notice queue is looked at every 200 ms, and the clock moves on by what the check writes to MAIL_FIXTURE_CLOCK.
const fs = require('fs');
const dns = require('dns').promises;
const nodemailer = require('nodemailer');

const realLookup = dns.lookup.bind(dns);
dns.lookup = async (name, opts) => {
  if (name === 'inside.example.com') return [{ address: '10.0.0.5', family: 4 }];
  if (String(name).endsWith('.example.com')) return [{ address: '93.184.216.34', family: 4 }];
  return realLookup(name, opts);
};

const realCreate = nodemailer.createTransport;
nodemailer.createTransport = (opts) => {
  fs.appendFileSync(process.env.MAIL_FIXTURE_ASKED, `${JSON.stringify(opts)}\n`);
  return realCreate({ host: '127.0.0.1', port: Number(process.env.MAIL_FIXTURE_SINK), secure: false, ignoreTLS: true });
};

const realNow = Date.now.bind(Date);
Date.now = () => {
  let ahead = 0;
  try { ahead = Number(fs.readFileSync(process.env.MAIL_FIXTURE_CLOCK, 'utf8')) || 0; } catch { /* not moved */ }
  return realNow() + ahead;
};
const realInterval = global.setInterval;
global.setInterval = (fn, ms, ...rest) => realInterval(fn, ms === 31000 ? 200 : ms, ...rest);
