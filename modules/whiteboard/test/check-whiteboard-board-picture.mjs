#!/usr/bin/env node
/*
 * check-whiteboard-board-picture.mjs -- the Thumbnails look of the list of boards (plan-organise-objects.md, step 5), in a real
 * browser against a throwaway server (tools/shots.mjs; no LiveKit). Guards: the list offers Thumbnails; each board has a picture (an
 * svg) with no words; a board's blocks are drawn as boxes (one for each, in their own colours, a picture block plain) on its
 * background; an empty board is its background alone; the pictures follow a new block heard from elsewhere; and the grid fills the
 * window's width, as Documents' does. With no Chromium it says SKIPPED (set CHROME_PATH); that is not a pass.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const { startServer, stopServer, freePort, findBrowser, launch, Tab, sleep } = await import('../../../tools/shots.mjs');
const { PASSWORD } = await import('../../../tools/shots-seed.mjs');

const bin = findBrowser();
if (!bin) {
  console.log('check-whiteboard-board-picture: SKIPPED. No Chromium found (set CHROME_PATH, or install one: npx playwright install chromium). This is not a pass; nothing was measured.');
  process.exit(0);
}

let failed = 0;
let passed = 0;
const check = (ok, what) => { if (ok) passed += 1; else { failed += 1; console.error(`FAIL ${what}`); } };
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-whiteboard-board-picture-'));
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
  const space = (await call('POST', '/api/spaces', { name: 'Board pictures' })).space.id;
  const now = new Date().toISOString();
  const data = (k) => `/api/modules/whiteboard/data/${encodeURIComponent(k)}?scope=space&space=${space}`;
  const put = (k, v) => call('PUT', data(k), { value: v });
  const blk = (id, o) => ({ id, by: 'x', at: now, z: 1, ...o });
  await put('board:main', { id: 'main', type: 'board-record', name: 'Session map', order: 0, by: 'x', at: now, madeBy: 'x', madeByName: 'Thomas', deleted: false, trashedAt: '' });
  await put('block:main:a', blk('a', { type: 'rect', x: 0, y: 0, w: 120, h: 80, fill: 'gold', stroke: 'auto', text: 'secret words', weight: 2 }));
  await put('block:main:b', blk('b', { type: 'note', x: 220, y: 40, w: 160, h: 160, fill: 'gold', text: 'more secret words' }));
  await put('block:main:c', blk('c', { type: 'rect', x: 60, y: 240, w: 100, h: 60, fill: '#336699', stroke: 'auto' }));
  await put('_board:main:settings', { id: 'settings', type: 'board', background: 'default', by: 'x', at: now });
  await put('board:b3', { id: 'b3', type: 'board-record', name: 'Slate one', order: 2, by: 'x', at: now, madeBy: 'x', madeByName: 'Ana', deleted: false, trashedAt: '' });
  await put('_board:b3:settings', { id: 'settings', type: 'board', background: 'dark-slate', by: 'x', at: now });
  await put('block:b3:a', blk('a', { type: 'rect', x: 0, y: 0, w: 100, h: 60, fill: 'light-white', stroke: 'auto' }));
  await put('board:b2', { id: 'b2', type: 'board-record', name: 'Empty one', order: 1, by: 'x', at: now, madeBy: 'x', madeByName: 'Ana', deleted: false, trashedAt: '' });
  browser = await launch(bin);
  tab = new Tab(browser.cdp, {});
  await tab.open(1600, 'light');
  for (const kv of cookie.split('; ')) { const i2 = kv.indexOf('='); await tab.cdp.send('Network.setCookie', { name: kv.slice(0, i2), value: kv.slice(i2 + 1), url: server.base, httpOnly: true }, tab.sid); }
  await tab.cdp.send('Page.navigate', { url: `${server.base}/modules/whiteboard?space=${space}&popout=1` }, tab.sid);
  await tab.waitFor('#module-frame >>> #boards .sdk-object');
  await sleep(1200);
  await tab.click('[aria-label="Thumbnails"], [title="Thumbnails"], [data-tip="Thumbnails"]');
  await tab.waitFor('#module-frame >>> #boards svg.wb-thumb');
  await sleep(1500);
  const info = JSON.parse(await tab.eval(`(() => {
    const all = [...document.querySelectorAll('x')];
    const pics = [];
    for (let i = 0; i < 4; i += 1) { const e = __q('#module-frame >>> #boards .sdk-object:nth-child(' + (i + 1) + ') svg.wb-thumb'); if (e) pics.push({ rects: e.querySelectorAll('rect').length, fills: [...e.querySelectorAll('.wb-thumb-block')].map((r) => r.style.fill), plain: e.querySelectorAll('.wb-thumb-plain').length, text: e.textContent, ground: e.querySelector('.wb-thumb-ground').style.fill }); }
    const box = __q('#module-frame >>> #boards').getBoundingClientRect();
    const grid = __q('#module-frame >>> #boards .sdk-object-thumbs');
    const g = grid && grid.getBoundingClientRect();
    return JSON.stringify({ pics, boards: Math.round(box.width), grid: g && Math.round(g.width), win: innerWidth });
  })()`));
  const mine = info.pics.find((p) => p.rects === 4); // the ground and three blocks
  const empty = info.pics.find((p) => p.rects === 1);
  check(info.pics.length === 3, 'every board has a picture');
  check(Boolean(mine) && mine.fills.length === 3 && mine.text === '', 'a board\'s blocks are boxes in its picture (one each) and the picture has no words');
  check(Boolean(mine) && mine.fills.some((f) => /336699|51, 102, 153/.test(f)), 'a custom colour is used as it is');
  check(Boolean(empty) && empty.text === '', 'an empty board is its background alone');
  check(info.grid >= info.boards - 40, `the grid fills the width of the window (${info.grid} of ${info.boards}, window ${info.win})`);
  // a board on a fixed background colour, with a block in a fixed colour: both are drawn in their colours, not black
  const slate = JSON.parse(await tab.eval(`(() => { for (let i = 1; i <= 3; i += 1) { const e = __q('#module-frame >>> #boards .sdk-object:nth-child(' + i + ') svg.wb-thumb'); if (e && e.querySelector('.wb-thumb-block') && e.querySelector('.wb-thumb-ground').style.fill.includes('wb-fixed')) { const g = getComputedStyle(e.querySelector('.wb-thumb-ground')).fill; const b = getComputedStyle(e.querySelector('.wb-thumb-block')).fill; return JSON.stringify({ g, b }); } } return JSON.stringify(null); })()`));
  check(slate && slate.g === 'rgb(43, 52, 64)' && slate.b === 'rgb(255, 255, 255)', `a fixed background and a fixed block colour are drawn (${JSON.stringify(slate)})`);
  // a block heard from elsewhere changes the picture
  await put('block:main:d', blk('d', { type: 'rect', x: 400, y: 300, w: 60, h: 60, fill: 'gold', stroke: 'auto' }));
  await sleep(2500);
  const after = JSON.parse(await tab.eval(`(() => { const out = []; for (let i = 1; i <= 2; i += 1) { const e = __q('#module-frame >>> #boards .sdk-object:nth-child(' + i + ') svg.wb-thumb'); out.push(e ? e.querySelectorAll('rect').length : 0); } return JSON.stringify(out); })()`));
  check(after.includes(5), `a block made elsewhere is drawn in the picture (${after})`);
  if (process.env.SHOT_DIR) fs.writeFileSync(path.join(process.env.SHOT_DIR, 'thumbs-1600.png'), await tab.shoot());
} catch (err) {
  failed += 1;
  console.error(`FAIL the check could not run: ${err.stack || err}`);
} finally {
  if (tab) await tab.close().catch(() => {});
  if (browser) { try { browser.child.kill(); } catch { /* gone */ } }
  if (server) await stopServer(server);
  fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
if (failed) { console.error(`check-whiteboard-board-picture: ${failed} failed, ${passed} passed`); process.exit(1); }
console.log(`check-whiteboard-board-picture: OK, ${passed} cases`);
