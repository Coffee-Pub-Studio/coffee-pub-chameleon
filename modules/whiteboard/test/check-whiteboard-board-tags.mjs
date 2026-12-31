#!/usr/bin/env node
/*
 * check-whiteboard-board-tags.mjs -- tags on boards, in a real browser against a throwaway server (tools/shots.mjs; no LiveKit).
 * Guards: a board's row menu has Tags…; picking a tag in the picker stores it in `tags:<id>` (and not in the board's record), the row
 * shows the tag's chip and a tags record written elsewhere (as an agent's setTags does) is heard at once.
 * With no Chromium it says SKIPPED (set CHROME_PATH); that is not a pass.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const { startServer, stopServer, freePort, findBrowser, launch, Tab, sleep } = await import('../../../tools/shots.mjs');
const { PASSWORD } = await import('../../../tools/shots-seed.mjs');

const bin = findBrowser();
if (!bin) {
  console.log('check-whiteboard-board-tags: SKIPPED. No Chromium found (set CHROME_PATH, or install one: npx playwright install chromium). This is not a pass; nothing was measured.');
  process.exit(0);
}

let failed = 0;
let passed = 0;
const check = (ok, what) => { if (ok) passed += 1; else { failed += 1; console.error(`FAIL ${what}`); } };
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-whiteboard-board-tags-'));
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
  const space = (await call('POST', '/api/spaces', { name: 'Board tags' })).space.id;
  const tag = (await call('POST', `/api/spaces/${space}/tags`, { name: 'food', from: 'whiteboard' })).tag;
  const now = new Date().toISOString();
  const data = (k) => `/api/modules/whiteboard/data/${encodeURIComponent(k)}?scope=space&space=${space}`;
  await call('PUT', data('board:b2'), { value: { id: 'b2', type: 'board-record', name: 'Harbour', order: 1, by: 'x', at: now, madeBy: 'x', madeByName: 'Ana', deleted: false, trashedAt: '' } });
  browser = await launch(bin);
  tab = new Tab(browser.cdp, {});
  await tab.open(1200, 'light');
  for (const kv of cookie.split('; ')) { const i2 = kv.indexOf('='); await tab.cdp.send('Network.setCookie', { name: kv.slice(0, i2), value: kv.slice(i2 + 1), url: server.base, httpOnly: true }, tab.sid); }
  await tab.cdp.send('Page.navigate', { url: `${server.base}/modules/whiteboard?space=${space}&popout=1` }, tab.sid);
  await tab.waitFor('#module-frame >>> #boards .sdk-object');
  await sleep(1200);
  const Q = (sel) => `__q('#module-frame >>> ${sel}')`;
  const rowText = () => tab.eval(`(() => { const e = ${Q('#boards')}; return e ? e.textContent.replace(/\\s+/g, ' ') : ''; })()`);
  // the row of Harbour: its "..." then Tags…
  const more = '#module-frame >>> [aria-label="More for Harbour"]';
  await tab.click(more);
  await tab.waitFor('#module-frame >>> [role=menuitem]', 'Tags');
  check(true, 'a board\'s row menu has Tags…');
  await tab.click('#module-frame >>> [role=menuitem]', 'Tags');
  await tab.waitFor('#module-frame >>> .sdk-tag-picker .sdk-menu-item', 'food');
  await tab.click('#module-frame >>> .sdk-tag-picker .sdk-menu-item', 'food');
  await sleep(1500);
  const stored = (await call('GET', `/api/modules/whiteboard/data?scope=space&space=${space}`)).items.map((it) => ({ key: it.key, value: it.value }));
  const rec = stored.find((x) => x.key === 'tags:b2');
  check(rec && rec.value.type === 'tags' && rec.value.id === 'b2' && rec.value.tags.join() === tag.id, 'picking a tag stores tags:b2 with the tag\'s id');
  const board = stored.find((x) => x.key === 'board:b2');
  check(board && !('tags' in board.value), 'and the board\'s own record has no tags in it');
  check(/food/.test(await rowText()), 'the row shows the tag\'s chip');
  // taken off from outside (what an agent\'s setTags writes): the chip goes
  await call('PUT', data('tags:b2'), { value: { id: 'b2', type: 'tags', tags: [], by: 'x', at: now } });
  await sleep(1500);
  check(!/food/.test(await rowText()), 'a tags record written elsewhere is heard: the chip goes');
} catch (err) {
  failed += 1;
  console.error(`FAIL the check could not run: ${err.stack || err}`);
} finally {
  if (tab) await tab.close().catch(() => {});
  if (browser) { try { browser.child.kill(); } catch { /* gone */ } }
  if (server) await stopServer(server);
  fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
if (failed) { console.error(`check-whiteboard-board-tags: ${failed} failed, ${passed} passed`); process.exit(1); }
console.log(`check-whiteboard-board-tags: OK, ${passed} cases`);
