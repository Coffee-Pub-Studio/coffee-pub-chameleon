#!/usr/bin/env node
/*
 * check-host-console-frames.mjs -- nothing frames the host console (GitHub #441). On a throwaway hosted server
 * (BASE_DOMAIN=localhost), every answer from admin.localhost carries X-Frame-Options: DENY and the same
 * Content-Security-Policy as the environment's own shell (frame-ancestors 'none', reported to /api/page-report): its page
 * (/ and /host.html), the files that page loads (scripts, styles, the tab icon, Font Awesome), its API signed out
 * (a 401), refused (a wrong password), signed in (a 200) and a route it has none of (a 404). An environment's own pages
 * on the same server keep their own framing (the shell DENY, the sign-in page framed by this site only). Then a
 * single-environment install (no BASE_DOMAIN): its pages answer as before, and asking it as admin.localhost changes
 * nothing (there is no console there). Plain HTTP; no browser.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { freePort } from './shots.mjs';
import { startServer, stopServer, hostCookie, HOST_LOGIN } from './host-console-seed.mjs';

const require = createRequire(import.meta.url);
const pageReport = require('../server/page-report.js');
const DENY_CSP = pageReport.NOT_FRAMED_CSP;
const HERE_CSP = pageReport.FRAMED_HERE_CSP;

function ask(port, method, host, urlPath, { body, cookie } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
    const hostHeader = `${host ? `${host}.` : ''}localhost:${port}`;
    const req = http.request({ host: '127.0.0.1', port, method, path: urlPath, headers: { host: hostHeader, ...(cookie ? { cookie } : {}), ...(payload ? { 'content-type': 'application/json', 'content-length': payload.length, origin: `http://${hostHeader}` } : {}) } }, (res) => {
      res.resume();
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers }));
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

let failed = 0;
const pass = (what) => console.log(`  ok  ${what}`);
const fail = (what, err) => { failed += 1; console.log(`  FAIL ${what}: ${err.message}`); };
async function expect(what, fn) {
  try { await fn(); pass(what); } catch (err) { fail(what, err); }
}
const denied = (r, what, status) => {
  if (status !== undefined) assert.equal(r.status, status, `${what}: status`);
  assert.equal(r.headers['x-frame-options'], 'DENY', `${what}: X-Frame-Options`);
  assert.equal(r.headers['content-security-policy'], DENY_CSP, `${what}: Content-Security-Policy`);
};

const dirs = [];
const tmp = (name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `check-host-console-frames-${name}-`)); dirs.push(d); return d; };
let srv = null;
try {
  // --- a hosted install ---------------------------------------------------------------------------------------------
  const port = await freePort();
  srv = await startServer(tmp('hosted'), port);
  console.log('A hosted install: the host console refuses frames');
  for (const p of ['/', '/host.html', '/host.js', '/host.css', '/host-templates.js', '/favicon.ico', '/img/site/icon', '/fa/css/all.min.css']) {
    await expect(`GET admin ${p}`, async () => denied(await ask(port, 'GET', 'admin', p), p, 200));
  }
  await expect('HEAD admin /', async () => denied(await ask(port, 'HEAD', 'admin', '/'), 'HEAD /', 200));
  await expect('GET admin /api/host/me signed out (401)', async () => denied(await ask(port, 'GET', 'admin', '/api/host/me'), '/api/host/me', 401));
  await expect('POST admin /api/host/login wrong password (401)', async () => denied(await ask(port, 'POST', 'admin', '/api/host/login', { body: { login: HOST_LOGIN, password: 'not-the-password' } }), 'login', 401));
  const cookie = await hostCookie(port);
  await expect('GET admin /api/host/me signed in (200)', async () => denied(await ask(port, 'GET', 'admin', '/api/host/me', { cookie }), '/api/host/me', 200));
  await expect('GET admin /api/host/environments signed in (200)', async () => denied(await ask(port, 'GET', 'admin', '/api/host/environments', { cookie }), '/api/host/environments', 200));
  await expect('GET admin /no-such-route (404)', async () => denied(await ask(port, 'GET', 'admin', '/no-such-route'), '/no-such-route', 404));
  console.log('A hosted install: the product host is left as it was');
  await expect('GET the product page (the bare base) sets no frame rule', async () => {
    const r = await ask(port, 'GET', '', '/');
    assert.equal(r.status, 200);
    assert.equal(r.headers['x-frame-options'], undefined);
  });
  await stopServer(srv);
  srv = null;

  // --- a single-environment install (no BASE_DOMAIN) ----------------------------------------------------------------
  const port1 = await freePort();
  srv = await startServer(tmp('single'), port1, { BASE_DOMAIN: '', TEMPLATE: 'project' });
  console.log('A single-environment install: as before');
  await expect('GET /login is framed by this site only', async () => {
    const r = await ask(port1, 'GET', '', '/login');
    assert.equal(r.status, 200);
    assert.equal(r.headers['x-frame-options'], 'SAMEORIGIN');
    assert.equal(r.headers['content-security-policy'], HERE_CSP);
  });
  await expect('GET /login asked as admin.localhost is the same page, not a console', async () => {
    const r = await ask(port1, 'GET', 'admin', '/login');
    assert.equal(r.status, 200);
    assert.equal(r.headers['x-frame-options'], 'SAMEORIGIN');
    assert.equal(r.headers['content-security-policy'], HERE_CSP);
  });
  await expect('GET /api/host/me is no route here (no console)', async () => {
    const r = await ask(port1, 'GET', 'admin', '/api/host/me');
    assert.notEqual(r.headers['x-frame-options'], 'DENY');
  });
  await expect('GET /style.css sets no frame rule', async () => {
    const r = await ask(port1, 'GET', '', '/style.css');
    assert.equal(r.status, 200);
    assert.equal(r.headers['x-frame-options'], undefined);
    assert.equal(r.headers['content-security-policy'], undefined);
  });
} catch (err) {
  failed += 1;
  console.log(`  FAIL ${err.message}`);
} finally {
  await stopServer(srv);
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
}
if (failed) {
  console.log(`check-host-console-frames: ${failed} failed`);
  process.exit(1);
}
console.log('check-host-console-frames: ok');
