#!/usr/bin/env node
/*
 * check-host-console-requests.mjs -- the host console asks only for what it uses (GitHub #27). Loads it on a throwaway hosted
 * server in headless Chromium, signed out, then signed in, then reloaded signed in, and fails on any response of 400 or
 * more, except the one 401 of GET /api/host/me before sign-in (how the page learns to show the login form). It also fails
 * on a request to a route the console has none of (/theme.css, /api/me, /api/branding, /api/notifications, /api/presence).
 * With no Chromium it says SKIPPED (not a pass).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { findBrowser, launch, freePort, sleep } from './shots.mjs';
import { seed, stopServer, HOST_LOGIN, HOST_PASSWORD } from './host-console-seed.mjs';

const bin = findBrowser();
if (!bin) {
  console.log('check-host-console-requests: SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.');
  process.exit(0);
}

const NOT_ON_CONSOLE = /^\/(theme\.css|api\/me|api\/branding|api\/notifications|api\/presence)(\?|\/|$)/;
const port = await freePort();
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-host-console-requests-'));
let srv = null;
let browser = null;
let failed = 0;
try {
  srv = (await seed({ count: 0, port, dataDir })).child;
  browser = await launch(bin);
  const { browserContextId } = await browser.cdp.send('Target.createBrowserContext');
  const { targetId } = await browser.cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await browser.cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => browser.cdp.send(m, p, sessionId);
  const seen = []; // { method, path, status }
  const methods = new Map();
  browser.cdp.listeners.push((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Network.requestWillBeSent') methods.set(m.params.requestId, m.params.request.method);
    if (m.method === 'Network.responseReceived') {
      const u = new URL(m.params.response.url);
      seen.push({ method: methods.get(m.params.requestId) || 'GET', path: u.pathname, status: m.params.response.status });
    }
  });
  await s('Page.enable');
  await s('Runtime.enable');
  await s('Network.enable');
  const evaluate = async (expr) => (await s('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true })).result.value;
  const waitFor = async (expr, what) => {
    const end = Date.now() + 20000;
    while (!(await evaluate(expr).catch(() => false))) {
      if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
      await sleep(80);
    }
  };
  const shown = (sel) => `(() => { const el = document.querySelector('${sel}'); return Boolean(el) && !el.closest('[hidden]') && el.getClientRects().length > 0; })()`;
  const load = async (what, ready) => {
    await s('Page.navigate', { url: `http://admin.localhost:${port}/` });
    await waitFor(`document.readyState === 'complete' && ${ready}`, what);
    await sleep(1500); // the bar's own requests (presence, notices) start just after the page is ready
  };
  const verdict = (what, expect401) => {
    const bad = seen.filter((r) => r.status >= 400 && !(expect401 && r.method === 'GET' && r.path === '/api/host/me' && r.status === 401));
    const wrong = seen.filter((r) => NOT_ON_CONSOLE.test(r.path));
    if (expect401) assert.ok(seen.some((r) => r.path === '/api/host/me' && r.status === 401), `${what}: GET /api/host/me answered 401 (the sign-in form's cue)`);
    assert.deepEqual(bad.map((r) => `${r.method} ${r.path} ${r.status}`), [], `${what}: responses of 400 or more`);
    assert.deepEqual(wrong.map((r) => `${r.method} ${r.path} ${r.status}`), [], `${what}: requests the console has no route for`);
    assert.ok(seen.length > 5, `${what}: the page loaded (${seen.length} responses)`);
    seen.length = 0;
  };

  await load('signed out', shown('#host-login'));
  verdict('signed out', true);

  await evaluate(`(() => { const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }; set('login-name', ${JSON.stringify(HOST_LOGIN)}); set('login-password', ${JSON.stringify(HOST_PASSWORD)}); document.querySelector('#login-form button[type=submit]').click(); })()`);
  await waitFor(shown('#host-main'), 'the console after signing in');
  await sleep(1500);
  verdict('signed in', false);

  await load('signed-in reload', shown('#host-main'));
  verdict('signed-in reload', false);
  console.log('check-host-console-requests: 3 OK');
} catch (err) {
  failed = 1;
  console.error(`check-host-console-requests: ${err.stack || err.message}`);
} finally {
  if (browser) {
    const done = new Promise((r) => browser.child.once('exit', r));
    browser.child.kill('SIGTERM');
    await Promise.race([done, sleep(5000)]);
    try { fs.rmSync(browser.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* a browser still closing */ }
  }
  await stopServer(srv);
  fs.rmSync(dataDir, { recursive: true, force: true });
}
process.exit(failed);
