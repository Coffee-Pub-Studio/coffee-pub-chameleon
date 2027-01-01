#!/usr/bin/env node
/*
 * check-whiteboard-strip-phone.mjs -- the Whiteboard on a phone, in a real browser at 390 pixels wide against a throwaway server (tools/shots.mjs; no
 * LiveKit). The manifest says surfaces.phone.mode "desktop" (plan-phone-app.md), so a phone is never given the board or its tool strip squeezed to its
 * width: it gets the host's "made for a bigger screen" card, which fits the screen. A wide window gets the strip (so the check does look in the right place).
 * With no Chromium it says SKIPPED (set CHROME_PATH); that is not a pass.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { startServer, stopServer, freePort, findBrowser, launch, Tab, sleep } = await import('../../../tools/shots.mjs');
const { PASSWORD } = await import('../../../tools/shots-seed.mjs');

const bin = findBrowser();
if (!bin) {
  console.log('check-whiteboard-strip-phone: SKIPPED. No Chromium found (set CHROME_PATH, or install one: npx playwright install chromium). This is not a pass; nothing was measured.');
  process.exit(0);
}

let failed = 0;
let passed = 0;
const check = (ok, what) => { if (ok) passed += 1; else { failed += 1; console.error(`FAIL ${what}`); } };
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-whiteboard-strip-phone-'));
let server;
let browser;
let tab;
try {
  server = await startServer(dataDir, await freePort(), 'first');
  let cookie = '';
  const call = async (method, url, body) => {
    const r = await fetch(server.base + url, { method, headers: { 'content-type': 'application/json', accept: 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = r.headers.getSetCookie();
    if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
    let json = null; try { json = await r.json(); } catch { /* none */ }
    if (r.status >= 300) throw new Error(`${method} ${url}: ${r.status} ${JSON.stringify(json)}`);
    return json;
  };
  await call('POST', '/api/login', { login: 'admin', password: PASSWORD });
  await call('POST', '/api/modules/bundled/whiteboard/install');
  await call('PATCH', '/api/modules/whiteboard', { enabled: true });
  const space = (await call('POST', '/api/spaces', { name: 'Shape remember' })).space.id;
  const now = new Date().toISOString();
  const put = (b) => call('PUT', `/api/modules/whiteboard/data/${encodeURIComponent(`block:main:${b.id}`)}?scope=space&space=${space}`, { value: { by: 'x', at: now, z: 5, ...b } });
  await put({ id: 's1', type: 'rect', x: 100, y: 120, w: 160, h: 100, fill: 'gold', stroke: 'auto', weight: 2, text: '' });
  browser = await launch(bin);
  const signIn = async (t) => { for (const kv of cookie.split('; ')) { const i2 = kv.indexOf('='); await t.cdp.send('Network.setCookie', { name: kv.slice(0, i2), value: kv.slice(i2 + 1), url: server.base, httpOnly: true }, t.sid); } };
  const board = `${server.base}/modules/whiteboard?space=${space}&popout=1`;
  tab = new Tab(browser.cdp, {});
  await tab.open(390, 'light');
  await signIn(tab);
  await tab.cdp.send('Page.navigate', { url: board }, tab.sid);
  await tab.waitFor('.sdk-bigger');
  await sleep(1000);
  const m = await tab.eval(`(() => { const c = __q('.sdk-bigger'); const r = c.getBoundingClientRect(); return { x: r.x, w: r.width, board: Boolean(__q('#module-frame >>> .wb-block')), strip: Boolean(__q('#module-frame >>> #paint')), sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth }; })()`);
  check(!m.board && !m.strip, 'on a phone neither the board nor its tool strip is drawn');
  check(m.w > 0 && m.x >= 0 && m.x + m.w <= 390 && m.sideways <= 1, `the bigger-screen card fits the screen (${m.w} px at ${m.x}, ${m.sideways} sideways)`);
  await tab.close();
  tab = new Tab(browser.cdp, {});
  await tab.open(1280, 'light');
  await signIn(tab);
  await tab.cdp.send('Page.navigate', { url: board }, tab.sid);
  await (await import('./lib/open-board.mjs')).openBoard(tab); // the page opens on the list of boards
  await tab.waitFor('#module-frame >>> .wb-block[data-id="s1"]');
  await tab.waitFor('#module-frame >>> #paint');
  check(true, 'on a wide window the board and the strip are there');
} catch (err) {
  failed += 1;
  console.error(`FAIL ${err.stack || err}`);
} finally {
  if (tab) await tab.close().catch(() => {});
  if (browser) { try { browser.child.kill(); } catch { /* gone */ } }
  if (server) await stopServer(server);
  fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
if (failed) {
  console.error(`check-whiteboard-strip-phone: ${failed} failed, ${passed} passed`);
  process.exit(1);
}
console.log(`check-whiteboard-strip-phone: OK, ${passed} cases`);
