#!/usr/bin/env node
/*
 * check-whiteboard-comments.mjs -- comments on blocks (whiteboard.js: commentsStart, commentDraw; host.ui.comments), in a real browser against
 * a throwaway server (tools/shots.mjs; no LiveKit). Guards: a person who may comment gets the Comments button, and Add comment only while one
 * block is picked; a thread made on a block (through the host's comment routes, as the column does) puts a badge with its count at that
 * block, and a reply changes the count; a deleted block's thread is detached (no badge) and the block back under its id (as an undo puts it)
 * brings the badge back; pressing the badge opens the column on that thread; the badges are off while presenting.
 * The words of a comment never reach the page: only { id, anchor, resolved, count } do.
 * With no Chromium it says SKIPPED (set CHROME_PATH); that is not a pass.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { startServer, stopServer, freePort, findBrowser, launch, Tab, sleep } = await import('../../../tools/shots.mjs');
const { PASSWORD } = await import('../../../tools/shots-seed.mjs');

const bin = findBrowser();
if (!bin) {
  console.log('check-whiteboard-comments: SKIPPED. No Chromium found (set CHROME_PATH, or install one: npx playwright install chromium). This is not a pass; nothing was measured.');
  process.exit(0);
}

let failed = 0;
let passed = 0;
const check = (ok, what) => { if (ok) passed += 1; else { failed += 1; console.error(`FAIL ${what}`); } };
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-whiteboard-comments-'));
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
  const space = (await call('POST', '/api/spaces', { name: 'Comments' })).space.id;
  const now = new Date().toISOString();
  const keyOf = (id) => `block:main:${id}`;
  const data = (id) => `/api/modules/whiteboard/data/${encodeURIComponent(keyOf(id))}?scope=space&space=${space}`;
  const put = (b) => call('PUT', data(b.id), { value: { by: 'x', at: now, z: 5, ...b } });
  const frame = { id: 'f1', type: 'frame', x: 40, y: 360, w: 400, h: 200, title: 'Frame one', notes: '', fill: 'usual', stroke: 'usual', ink: 'usual', weight: 2 };
  const rect = { id: 's1', type: 'rect', x: 100, y: 120, w: 160, h: 100, fill: 'gold', stroke: 'auto', weight: 2, text: '' };
  await put(frame);
  await put(rect);
  await put({ ...rect, id: 's2', x: 600, y: 120, w: 240, h: 100, text: 'Lighthouse' });
  browser = await launch(bin);
  tab = new Tab(browser.cdp, {});
  await tab.open(1200, 'light');
  for (const kv of cookie.split('; ')) { const i2 = kv.indexOf('='); await tab.cdp.send('Network.setCookie', { name: kv.slice(0, i2), value: kv.slice(i2 + 1), url: server.base, httpOnly: true }, tab.sid); }
  await tab.cdp.send('Page.navigate', { url: `${server.base}/modules/whiteboard?space=${space}&popout=1` }, tab.sid);
  await tab.waitFor('#module-frame >>> .wb-block[data-id="s1"]');
  await (await import('./lib/open-board.mjs')).openBoard(tab); // the page opens on the list of boards
  await sleep(1500);
  const Q = (sel) => `__q('#module-frame >>> ${sel}')`;
  const has = (label) => tab.eval(`Boolean(document.querySelector('[aria-label="${label}"], [title="${label}"]')) || Boolean(${Q('#world')}.getRootNode().querySelector('[aria-label="${label}"], [title="${label}"]'))`);
  const until = async (fn, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(250); } return false; };
  const badge = () => tab.eval(`(() => { const e = ${Q('.wb-comment-mark')}; return e ? { text: e.textContent, resolved: e.classList.contains('wb-comment-resolved') } : null; })()`);
  const pick = async (id) => {
    const r = await tab.eval(`(() => { const r = ${Q(`.wb-block[data-id="${id}"]`)}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await tab.mouse('mouseMoved', r.x, r.y, { button: 'none', clickCount: 0 });
    await tab.mouse('mousePressed', r.x, r.y);
    await tab.mouse('mouseReleased', r.x, r.y);
    await sleep(700);
  };

  check(await until(() => has('Comments')), 'a person who may comment gets the Comments button');
  check(!(await has('Add comment')), 'with nothing picked there is no Add comment button');
  await pick('s1');
  check(await until(() => has('Add comment')), 'with one block picked there is an Add comment button');
  check((await badge()) === null, 'a block with no thread has no badge');

  const thread = await call('POST', `/api/spaces/${space}/comments`, { module: 'whiteboard', object: 'board:main', anchor: { block: 's1' }, quote: 'a rectangle', where: 'Board 1', text: 'Look at this', mentions: [] });
  const tid = thread.thread.id;
  check(await until(async () => { const b = await badge(); return b && b.text === '1'; }), 'a thread made on a block puts a badge with its count at that block');
  await call('POST', `/api/spaces/${space}/comments/${tid}?module=whiteboard`, { text: 'Agreed', mentions: [] });
  check(await until(async () => { const b = await badge(); return b && b.text === '2'; }), 'a reply changes the count on the badge');
  await call('PATCH', `/api/spaces/${space}/comments/${tid}?module=whiteboard`, { resolved: true });
  check(await until(async () => { const b = await badge(); return b && b.resolved; }), 'a resolved thread\'s badge is marked resolved');
  await call('PATCH', `/api/spaces/${space}/comments/${tid}?module=whiteboard`, { resolved: false });
  check(await until(async () => { const b = await badge(); return b && !b.resolved; }), 'reopened: the badge is no longer marked resolved');

  // The words never reach the page: nothing in the board's markup carries them.
  const leaked = await tab.eval(`(${Q('#world')}.getRootNode().host ? ${Q('#world')}.getRootNode().innerHTML : document.body.innerHTML).includes('Look at this')`);
  check(leaked === false, 'the words of a comment are not in the module\'s page');

  // The block deleted: its thread is detached, so no badge; put back under its id (an undo): the badge is back.
  const items = (await call('GET', `/api/modules/whiteboard/data?scope=space&space=${space}`)).items || [];
  const version = (items.find((i) => i.key === keyOf('s1')) || {}).version;
  await call('DELETE', `${data('s1')}${version === undefined ? '' : `&version=${version}`}`);
  check(await until(async () => (await badge()) === null), 'a deleted block\'s thread is detached: its badge goes');
  await put(rect);
  check(await until(async () => { const b = await badge(); return b && b.text === '2'; }), 'the block back under its id (as an undo puts it): the same thread, its badge is back');

  // Pressing the badge opens the column on that thread.
  await tab.click('#module-frame >>> .wb-comment-mark');
  check(await until(() => tab.eval(`Boolean(__q('[data-thread="${tid}"]'))`)), 'pressing the badge opens the column on that thread');

  // Pins (#1419): a thread on a spot of the board, or on a spot of a block.
  const column = () => tab.eval(`(() => { let n = 0; const walk = (root) => { for (const e of root.querySelectorAll('aside.mf-comments')) { const r = e.getBoundingClientRect(); if (r.width > 0 && r.height > 0) n += 1; } for (const e of root.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); }; walk(document); return n; })()`);
  const closeColumn = async () => { if ((await column()) > 0) await tab.click('.mf-titlebar-btn', 'Comments'); return until(async () => (await column()) === 0); };
  const pinsOf = () => tab.eval(`(() => { const out = []; const els = __all('#module-frame >>> .wb-comment-pin'); for (const e of els) { const r = e.getBoundingClientRect(); out.push({ id: e.dataset.thread, text: e.textContent, x: r.x + r.width / 2, y: r.y + r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2, resolved: e.classList.contains('wb-comment-resolved') }); } return out; })()`);
  const blockRect = () => tab.eval(`(() => { const r = ${Q('.wb-block[data-id="s1"]')}.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
  const free = await call('POST', `/api/spaces/${space}/comments`, { module: 'whiteboard', object: 'board:main', anchor: { at: { x: 700, y: 480 } }, quote: 'a spot on the board', where: 'Board 1', text: 'Look here', mentions: [] });
  const onBlock = await call('POST', `/api/spaces/${space}/comments`, { module: 'whiteboard', object: 'board:main', anchor: { at: { x: 180, y: 170 }, block: 's1', dx: 0.5, dy: 0.5 }, quote: 'a rectangle', where: 'Board 1', text: 'This corner', mentions: [] });
  check(await until(async () => (await pinsOf()).length === 2), 'a pin on a spot and a pin on a block each draw a pin with its count');
  check(await tab.eval(`__all('#module-frame >>> .wb-comment-pin').every((e) => e.classList.contains('wb-comment-movable'))`), 'a pin this person started (or may manage) is drawn movable: it has the grab cursor class');
  const r1 = await blockRect();
  const near = (a, b) => Math.abs(a - b) < 6;
  let both = await pinsOf();
  check(both.some((p) => near(p.x, r1.x + r1.w / 2) && near(p.y, r1.y + r1.h / 2)), 'the pin on the block sits at the middle of the block, as its share says');
  // The block moves: its pin goes with it. The block is deleted: its pin is detached and goes; the free pin stays. The block back: the pin is back.
  await put({ ...rect, x: rect.x + 300 });
  await sleep(1200);
  const r2 = await blockRect();
  check(r2.x > r1.x + 100, 'the block has moved on the board');
  check(await until(async () => (await pinsOf()).some((p) => near(p.x, r2.x + r2.w / 2) && near(p.y, r2.y + r2.h / 2))), 'the block moved: its pin went with it');
  const items2 = (await call('GET', `/api/modules/whiteboard/data?scope=space&space=${space}`)).items || [];
  const v2 = (items2.find((i) => i.key === keyOf('s1')) || {}).version;
  await call('DELETE', `${data('s1')}${v2 === undefined ? '' : `&version=${v2}`}`);
  check(await until(async () => (await pinsOf()).length === 1), 'the block deleted: its pin is detached and goes, the pin on a spot stays');
  await put({ ...rect, x: rect.x + 300 });
  check(await until(async () => (await pinsOf()).length === 2), 'the block back under its id: its pin is back');
  await call('PATCH', `/api/spaces/${space}/comments/${free.thread.id}?module=whiteboard`, { resolved: true });
  check(await until(async () => (await pinsOf()).some((p) => p.resolved)), 'a resolved pin is marked resolved');
  check(await closeColumn(), 'the column is closed, so it does not cover the board\'s right edge, and nothing waits for a pin yet');
  // Dragging a pin by its badge (#1419): the tip follows the pointer; the drop is saved as the thread's new anchor (on the block under it, if any).
  const anchorOf = async (id) => ((await call('GET', `/api/spaces/${space}/comments?module=whiteboard&object=board:main`)).threads || []).find((x) => x.id === id).anchor;
  const pinById = async (id) => (await pinsOf()).find((p) => p.id === id);
  const drag = async (from, to) => {
    await tab.mouse('mouseMoved', from.x, from.y, { button: 'none', clickCount: 0 });
    await tab.mouse('mousePressed', from.x, from.y);
    for (let k = 1; k <= 8; k += 1) await tab.mouse('mouseMoved', from.x + ((to.x - from.x) * k) / 8, from.y + ((to.y - from.y) * k) / 8, { button: 'left', clickCount: 0 });
    await tab.mouse('mouseReleased', to.x, to.y);
  };
  const fid = free.thread.id;
  const startAt = await anchorOf(fid);
  const p0 = await pinById(fid);
  await drag({ x: p0.cx, y: p0.cy }, { x: p0.cx + 120, y: p0.cy - 240 });
  check(await until(async () => { const a = await anchorOf(fid); return a.at && Math.abs(a.at.x - startAt.at.x) > 60; }), 'dragging a pin to an empty spot saves its new spot as the thread\'s anchor');
  const a1 = await anchorOf(fid);
  check(!a1.block && a1.at.y < startAt.at.y - 100, 'on empty board the new anchor is a free point, up where it was dropped');
  const p1 = await pinById(fid);
  check(Boolean(p1) && Math.abs(p1.cx - (p0.cx + 120)) < 8 && Math.abs(p1.cy - (p0.cy - 240)) < 8, 'and the pin is drawn at the drop, to the pixel of the grab');
  const rBlock = await blockRect();
  const tipBelow = p1.y + 5 - p1.cy; // the tip is 5 px under the badge's bottom edge: the pointer goes that much above where the tip should land
  await drag({ x: p1.cx, y: p1.cy }, { x: rBlock.x + rBlock.w * 0.25, y: rBlock.y + rBlock.h * 0.75 - tipBelow });
  check(await until(async () => { const a = await anchorOf(fid); return a.block === 's1'; }), 'dropping a pin on a block pins it to that block');
  const a2 = await anchorOf(fid);
  check(a2.dx > 0.1 && a2.dx < 0.45 && a2.dy > 0.5 && a2.dy < 0.95, 'with the drop as a share of the block\'s width and height');
  const p2 = await pinById(fid);
  await drag({ x: p2.cx, y: p2.cy }, { x: p2.cx + 100, y: 150 }); // above every block, and in view
  check(await until(async () => { const a = await anchorOf(fid); return !a.block && a.at; }), 'dragging it off the block makes it a free point again');
  // A plain press, without a move, still opens the thread and changes nothing.
  const before2 = JSON.stringify(await anchorOf(fid));
  const p3 = await pinById(fid);
  await tab.mouse('mouseMoved', p3.cx, p3.cy, { button: 'none', clickCount: 0 });
  await tab.mouse('mousePressed', p3.cx, p3.cy);
  await tab.mouse('mouseReleased', p3.cx, p3.cy);
  check(await until(async () => (await column()) > 0), 'a press on a pin that does not move opens its thread');
  await sleep(1800);
  check(JSON.stringify(await anchorOf(fid)) === before2, 'and the anchor is as it was');
  await closeColumn();
  // The button waits for the press that drops a pin: the crosshair, ended by Escape, and a press on the board ends it too.
  const pinning = () => tab.eval(`${Q('#board')}.classList.contains('wb-pinning')`);
  check(await has('Comment on a spot'), 'a person who may comment has a Comment on a spot button');
  await tab.click('.mf-toolbar button, button', 'Comment on a spot');
  check(await until(pinning), 'pressing Comment on a spot waits for the spot: the board shows the crosshair');
  await tab.key('Escape');
  check(await until(async () => !(await pinning())), 'Escape ends the wait');
  await tab.click('.mf-toolbar button, button', 'Comment on a spot');
  await until(pinning);
  const r3 = await blockRect();
  const before = ((await call('GET', `/api/spaces/${space}/comments?module=whiteboard&object=board:main`)).threads || []).length;
  await tab.mouse('mouseMoved', r3.x + r3.w + 120, r3.y + 10, { button: 'none', clickCount: 0 });
  await tab.mouse('mousePressed', r3.x + r3.w + 120, r3.y + 10);
  await tab.mouse('mouseReleased', r3.x + r3.w + 120, r3.y + 10);
  check(await until(async () => !(await pinning())), 'a press on the board ends the wait');
  check(await until(async () => (await column()) > 0), 'and the column opens with its box for the new comment');
  const after = ((await call('GET', `/api/spaces/${space}/comments?module=whiteboard&object=board:main`)).threads || []).length;
  check(after === before, 'no thread is made until words are sent');
  void onBlock;
  // A pin dropped on a word keeps that word as its quote; on a block with no words under the press, the block's name.
  await closeColumn();
  const quoteShown = () => tab.eval(`(() => { let out = ''; const walk = (root) => { const q = root.querySelector('aside.mf-comments .cm-quote-static'); if (q) out = q.textContent; for (const e of root.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); }; walk(document); return out; })()`);
  const wordRect = await tab.eval(`(() => { const e = ${Q('.wb-block[data-id="s2"]')}; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
  await tab.click('.mf-toolbar button, button', 'Comment on a spot');
  await until(pinning);
  await tab.mouse('mouseMoved', wordRect.x + wordRect.w / 2, wordRect.y + wordRect.h / 2, { button: 'none', clickCount: 0 });
  await tab.mouse('mousePressed', wordRect.x + wordRect.w / 2, wordRect.y + wordRect.h / 2);
  await tab.mouse('mouseReleased', wordRect.x + wordRect.w / 2, wordRect.y + wordRect.h / 2);
  check(await until(async () => (await quoteShown()) !== ''), 'dropping a pin opens the new comment with its quote');
  const wordQuote = await quoteShown();
  check(wordQuote === 'Lighthouse', `a pin dropped on a word quotes that word (quote: ${JSON.stringify(wordQuote)})`);
  // A pin dropped on the empty inside of a frame is on that frame (a frame is pressed by its edge only), so its quote is the frame's.
  await closeColumn();
  const fr = await tab.eval(`(() => { const e = ${Q('.wb-block[data-id="f1"]')}; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
  await tab.click('.mf-toolbar button, button', 'Comment on a spot');
  await until(pinning);
  await tab.mouse('mouseMoved', fr.x + fr.w / 2, fr.y + fr.h / 2, { button: 'none', clickCount: 0 });
  await tab.mouse('mousePressed', fr.x + fr.w / 2, fr.y + fr.h / 2);
  await tab.mouse('mouseReleased', fr.x + fr.w / 2, fr.y + fr.h / 2);
  check(await until(async () => (await quoteShown()) !== ''), 'dropping a pin inside a frame opens the new comment with its quote');
  const frameQuote = await quoteShown();
  check(/frame/i.test(frameQuote), `a pin dropped on a frame's empty inside is on the frame (quote: ${JSON.stringify(frameQuote)})`);

  // Present: the badges are off.
  await tab.click('.mf-toolbar button, button', 'Present the frames');
  await sleep(1500);
  const shown = await tab.eval(`getComputedStyle(${Q('.wb-comment-marks')}).display`);
  check(shown === 'none', `the badges are off while presenting (display: ${shown})`);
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
  console.error(`check-whiteboard-comments: ${failed} failed, ${passed} passed`);
  process.exit(1);
}
console.log(`check-whiteboard-comments: OK, ${passed} cases`);
