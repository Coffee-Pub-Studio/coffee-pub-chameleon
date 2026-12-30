#!/usr/bin/env node
/*
 * check-whiteboard-paste-once.mjs -- the toolbar's Cut, Copy, Delete and Paste buttons answer one press once (whiteboard.js: toolbarTail,
 * pasteButtonPress), in a real browser against a throwaway server (tools/shots.mjs; no LiveKit). The page may not write the clipboard here, so
 * the board's own copy is pasted inside the click itself, and the toolbar's buttons are made again by that same click. Guards: the host
 * delivers a click only to the handlers there when it began (public/sdk/host.js: emit), so the new Paste button does not hear the click that made
 * it: Cut then Paste once puts back one shape (twice in a row), and Copy, Delete, then Paste once puts back one shape (not two).
 * With no Chromium it says SKIPPED (set CHROME_PATH); that is not a pass.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { startServer, stopServer, freePort, findBrowser, launch, Tab, sleep } = await import('../../../tools/shots.mjs');
const { PASSWORD } = await import('../../../tools/shots-seed.mjs');

const bin = findBrowser();
if (!bin) {
  console.log('check-whiteboard-paste-once: SKIPPED. No Chromium found (set CHROME_PATH, or install one: npx playwright install chromium). This is not a pass; nothing was measured.');
  process.exit(0);
}

let failed = 0;
let passed = 0;
const check = (ok, what) => { if (ok) passed += 1; else { failed += 1; console.error(`FAIL ${what}`); } };
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-whiteboard-paste-once-'));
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
  const space = (await call('POST', '/api/spaces', { name: 'Paste once' })).space.id;
  const now = new Date().toISOString();
  const put = (b) => call('PUT', `/api/modules/whiteboard/data/${encodeURIComponent(`block:main:${b.id}`)}?scope=space&space=${space}`, { value: { by: 'x', at: now, z: 5, ...b } });
  await put({ id: 's1', type: 'rect', x: 100, y: 120, w: 160, h: 100, fill: 'gold', stroke: 'auto', weight: 2, text: '' });
  browser = await launch(bin);
  tab = new Tab(browser.cdp, {});
  await tab.open(1200, 'light');
  for (const kv of cookie.split('; ')) { const i2 = kv.indexOf('='); await tab.cdp.send('Network.setCookie', { name: kv.slice(0, i2), value: kv.slice(i2 + 1), url: server.base, httpOnly: true }, tab.sid); }
  // The page may not read or write the clipboard: the board's own copy is pasted at once, inside the click.
  for (const name of ['clipboard-read', 'clipboard-write']) {
    await tab.cdp.send('Browser.setPermission', { permission: { name }, setting: 'denied', origin: server.base, browserContextId: tab.contextId });
  }
  await tab.cdp.send('Page.navigate', { url: `${server.base}/modules/whiteboard?space=${space}&popout=1` }, tab.sid);
  await tab.waitFor('#module-frame >>> .wb-block[data-id="s1"]');
  await (await import('./lib/open-board.mjs')).openBoard(tab); // the page opens on the list of boards
  await sleep(1500);
  const Q = (sel) => `__q('#module-frame >>> ${sel}')`;
  const rects = async () => { const r = await call('GET', `/api/modules/whiteboard/data?scope=space&space=${space}`); return (r.items || []).map((it) => it.value).filter((v) => v && v.type === 'rect'); };
  const has = (label) => tab.eval(`Boolean(document.querySelector('[aria-label="${label}"], [title="${label}"]')) || Boolean(${Q('#world')}.getRootNode().querySelector('[aria-label="${label}"], [title="${label}"]'))`);
  const pickShape = async () => {
    const r = await tab.eval(`(() => { const r = ${Q('.wb-block[data-type="rect"]')}.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
    const x = r.x + r.w / 2; const y = r.y + r.h / 2;
    await tab.mouse('mouseMoved', x, y, { button: 'none', clickCount: 0 });
    await tab.mouse('mousePressed', x, y);
    await tab.mouse('mouseReleased', x, y);
    await sleep(700);
  };
  const press = async (label, wait = 1200) => { await tab.click('.mf-toolbar button, button', label); await sleep(wait); };

  const denied = await tab.eval(`navigator.clipboard.writeText('x').then(() => 'allowed', (e) => 'denied: ' + e.name)`);
  check(String(denied).startsWith('denied'), `the page's clipboard write is refused, so the board's own copy pastes inside the click (${denied})`);

  for (const round of [1, 2]) {
    await pickShape();
    check(await has('Cut'), `round ${round}: a picked shape gives a Cut button`);
    await press('Cut');
    const cut = (await rects()).length;
    check(cut === 0, `round ${round}: Cut pressed once removes the shape (${cut} shapes)`);
    await press('Paste', 1500);
    const pasted = (await rects()).length;
    check(pasted === 1, `round ${round}: Paste pressed once puts back one shape, not two (${pasted} shapes)`);
  }

  await pickShape();
  await press('Copy', 500);
  await press('Delete');
  const deleted = (await rects()).length;
  check(deleted === 0, `Copy, then Delete pressed once removes the shape (${deleted} shapes)`);
  await press('Paste', 1500);
  const back = (await rects()).length;
  check(back === 1, `Paste pressed once after a Delete puts back one shape, not two (${back} shapes)`);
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
  console.error(`check-whiteboard-paste-once: ${failed} failed, ${passed} passed`);
  process.exit(1);
}
console.log(`check-whiteboard-paste-once: OK, ${passed} cases`);
