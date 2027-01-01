#!/usr/bin/env node
/*
 * check-pinned-page.mjs -- pinning a project, the page half (documentation/plans/plan-left-nav-cards.md, "Pinning a project"), in a
 * real browser against a throwaway seeded server (tools/shots.mjs; no LiveKit, so a pinned project with a call live is check-left-column's
 * pure case). At 1280 (the column) and 390 (the phone drawer, by touch), as one member with six projects, one of which needs her (an overdue to-do):
 *   - every card and row has a "..." menu with Pin; the pinned project leaves its group for Pinned, over Needs you, in pin order;
 *   - a pinned project that needs her shows once, in Pinned, still a big card with its count, and Needs you says "1 pinned above needs you";
 *     a quiet one is a short row, shown in full under the pointer, nothing over it;
 *   - three pinned: Pin is off with "Unpin one first."; Unpin puts a project back; with none there is no Pinned group;
 *   - the pins are kept on the server (a reload, the other width, the Calendar page) and are hers alone; Today's own read is unchanged;
 *   - by keyboard alone (the menu button, Enter, the arrow keys), the keyboard following the card, and Shift+F10 folded;
 *   - a refused save leaves the card where it was and says why.
 * SHOT_DIR=<folder> also saves the pictures, light and dark. With no Chromium it says SKIPPED (set CHROME_PATH); that is not a pass.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { stopBrowser } from './browser-launch.mjs';

const { bootSeeded, stopServer, freePort, findBrowser, launch, Tab, sleep } = await import('./shots.mjs');
const bin = findBrowser();
if (!bin) {
  console.log('check-pinned-page: SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass.');
  process.exit(0);
}
let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};

const SHOTS = process.env.SHOT_DIR || '';
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-pinned-page-'));
let server;
let browser;
const tabs = [];
try {
  const boot = await bootSeeded('travel', dataDir, await freePort());
  server = boot.server;
  const { ctx, cookies } = boot;
  browser = await launch(bin);
  const cookieOf = (as) => cookies[as].map((c) => `${c.name}=${c.value}`).join('; ');
  const api = async (as, method, url, body) => {
    const r = await fetch(server.base + url, { method, headers: { cookie: cookieOf(as), 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    let json = null; try { json = await r.json(); } catch { /* none */ }
    return { status: r.status, json };
  };
  const make = async (name) => {
    const r = await api('admin', 'POST', '/api/spaces', { name, members: [ctx.mia, ctx.sam] });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    return r.json.space.id;
  };
  const names = ['Alder house', 'Birch walk', 'Cedar fair', 'Dune trip'];
  const id = {};
  for (const name of names) id[name] = await make(name);
  const pinsOf = async (as) => (await api(as, 'GET', '/api/me/pinned-spaces')).json.pinnedSpaces;
  const today = async () => (await api('mia', 'GET', '/api/today?tz=UTC')).json;
  const [ALDER, BIRCH, CEDAR, DUNE] = names;
  const { day } = await today();
  const late = new Date(Date.parse(`${day}T00:00:00Z`) - 2 * 86400000).toISOString().slice(0, 10);
  const task = await api('admin', 'PUT', `/api/modules/todo/data/${encodeURIComponent('task:t1')}?scope=space&space=${id[BIRCH]}`, { value: { id: 't1', title: 'Book the guide', notes: '', due: late, done: false } });
  assert.equal(task.status, 200, JSON.stringify(task.json));
  const todayBefore = await today();
  assert.deepEqual(todayBefore.spaces.filter((s) => s.needs > 0).map((s) => s.name), [BIRCH], 'one project needs mia');

  const open = async (url, as, width, { touch = false } = {}) => {
    const tab = new Tab(browser.cdp, ctx);
    await tab.open(width, 'light');
    tabs.push(tab);
    for (const c of cookies[as]) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
    if (touch) await tab.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, tab.sid);
    await tab.cdp.send('Page.navigate', { url: server.base + url }, tab.sid);
    await tab.waitFor('.sdk-space-deck-row');
    await sleep(1200);
    return tab;
  };
  // What the column draws: each group's label, count and cards as { name, big, shown, h }.
  const column = (tab) => tab.eval(`(() => {
    const nav = document.getElementById('space-nav'); const vis = (e) => Boolean(e && e.getClientRects().length);
    const cards = (sel) => [...nav.querySelectorAll('.space-nav-spaces ' + sel + ' > li')].filter(vis).map((c) => c.querySelector('.sdk-space-card-name').textContent + (c.matches('.sdk-space-deck-row') ? '' : ' (big)'));
    const label = (sel) => { const e = nav.querySelector(sel); return vis(e) ? [...e.children].map((c) => c.textContent).join(' ') : ''; };
    return { pin: label('.space-nav-pin-label'), pins: cards('.sdk-space-pins'), need: label('.space-nav-need-label'), needs: cards('.sdk-space-covers:not(.sdk-space-pins)'), nothing: vis(nav.querySelector('.space-nav-nothing')) ? nav.querySelector('.space-nav-nothing').textContent : '', rest: label('.space-nav-deck-label'), deck: cards('.sdk-space-deck') };
  })()`);
  const cardSel = (sid) => `.space-nav-spaces [data-space-id="${sid}"]`;
  const at = (tab, sel) => tab.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const tap = async (tab, sel, { dx = 0.5, dy = 0.5 } = {}) => {
    const r = await at(tab, sel);
    assert.ok(r, `${sel} is there`);
    await tab.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x + r.w * dx, y: r.y + r.h * dy }] }, tab.sid);
    await tab.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }, tab.sid);
    await sleep(300);
  };
  const menuRows = (tab) => tab.eval(`[...document.querySelectorAll('.host-menu .host-menu-item')].map((b) => [b.querySelector('.host-menu-label').textContent, b.disabled, b.querySelector('.host-menu-hint')?.textContent || ''])`);
  const said = (tab) => tab.eval(`document.querySelector('.space-nav-said').textContent`);
  const focused = (tab) => tab.eval(`(() => { const a = document.activeElement; return [a.className, a.closest('.sdk-space-card')?.dataset.spaceId || '']; })()`);
  const away = async (tab) => { await tab.eval(`document.activeElement.blur()`); await tab.mouse('mouseMoved', 700, 700, { button: 'none', clickCount: 0 }); await sleep(300); };
  const shot = async (tab, name) => {
    if (!SHOTS) return;
    for (const mode of ['light', 'dark']) {
      await tab.switchMode(mode);
      await sleep(500);
      const r = await tab.cdp.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: Math.min(tab.size, 640), height: 860, scale: 1 } }, tab.sid);
      fs.writeFileSync(path.join(SHOTS, `pinpage-built-${tab.size}-${mode}-${name}.png`), Buffer.from(r.data, 'base64'));
    }
    await tab.switchMode('light');
    await sleep(300);
  };
  const more = (sid) => `${cardSel(sid)} .sdk-space-card-menu`;
  const pick = async (tab, sid, label) => {
    await tab.hover(`${cardSel(sid)} .sdk-space-card-link`);
    await tab.click(more(sid));
    await tab.waitFor('.host-menu .host-menu-item');
    assert.deepEqual(await menuRows(tab), [[label, false, '']], `the menu of a project not open holds ${label} alone`);
    await tab.click('.host-menu .host-menu-item', label);
    await sleep(500);
  };
  const wide = await open('/', 'mia', 1280);

  await test('1280, nothing pinned: no Pinned group; every card and row has a "..." menu, shown under the pointer', async () => {
    const c = await column(wide);
    assert.deepEqual([c.pin, c.pins, c.need, c.needs, c.nothing], ['', [], 'Needs you 1', [`${BIRCH} (big)`], ''], JSON.stringify(c));
    assert.equal(c.deck.length, 5);
    assert.ok(await wide.eval(`[...document.querySelectorAll('.space-nav-spaces .sdk-space-card')].every((c) => c.querySelector(':scope > .sdk-space-card-menu')?.getAttribute('aria-label') === c.querySelector('.sdk-space-card-name').textContent + ': menu')`), 'each has one, named');
    await away(wide);
    const seen = (sid) => wide.eval(`getComputedStyle(document.querySelector(${JSON.stringify(more(sid))})).opacity`);
    assert.equal(await seen(id[CEDAR]), '0', 'not shown at rest');
    await wide.hover(`${cardSel(id[CEDAR])} .sdk-space-card-link`);
    await sleep(300);
    assert.equal(await seen(id[CEDAR]), '1', 'shown under the pointer');
    const inside = await wide.eval(`(() => { const c = document.querySelector(${JSON.stringify(cardSel(id[CEDAR]))}); const m = c.querySelector('.sdk-space-card-menu').getBoundingClientRect(); const v = c.querySelector('.sdk-space-card-cover').getBoundingClientRect(); return m.top >= v.top && m.bottom <= v.bottom && m.right <= v.right; })()`);
    assert.ok(inside, 'on its cover');
  });

  await test('1280: Pin moves the card at once, under the pointer, to Pinned over Needs you; a quiet one is a short row; said and saved', async () => {
    await pick(wide, id[CEDAR], 'Pin');
    let c = await column(wide);
    assert.deepEqual([c.pin, c.pins, c.need, c.needs], ['Pinned 1', [CEDAR], 'Needs you 1', [`${BIRCH} (big)`]], JSON.stringify(c));
    assert.ok(!c.deck.includes(CEDAR) && c.deck.length === 4, 'and is not in Everything else');
    assert.equal(await said(wide), `${CEDAR} pinned`);
    assert.deepEqual(await pinsOf('mia'), [id[CEDAR]]);
    assert.equal((await focused(wide))[1], id[CEDAR], 'the focus follows the card');
    await away(wide);
    const h = () => wide.eval(`Math.round(document.querySelector(${JSON.stringify(cardSel(id[CEDAR]))}).getBoundingClientRect().height)`);
    assert.equal(await h(), 44, 'short at rest, though it is the first');
    assert.ok(await wide.eval(`document.querySelector('.space-nav-pin-label').getBoundingClientRect().top < document.querySelector('.space-nav-need-label').getBoundingClientRect().top`));
    await shot(wide, '1-one-pinned');
    await wide.hover(`${cardSel(id[CEDAR])} .sdk-space-card-link`);
    await sleep(400);
    assert.equal(await h(), 56, 'medium under the pointer (no line: she has not been there)');
    await away(wide);
    assert.equal(await h(), 44, 'and short again');
  });

  await test('1280: a pinned project that needs her shows once, in Pinned, still big with its count; Needs you says so, with how many', async () => {
    await pick(wide, id[BIRCH], 'Pin');
    await away(wide);
    const c = await column(wide);
    assert.deepEqual([c.pin, c.pins, c.need, c.needs, c.nothing], ['Pinned 2', [CEDAR, `${BIRCH} (big)`], 'Needs you 0', [], '1 pinned above needs you'], JSON.stringify(c));
    assert.equal(await wide.eval(`document.querySelectorAll(${JSON.stringify(cardSel(id[BIRCH]))}).length`), 1, 'once');
    assert.equal(await wide.eval(`document.querySelector(${JSON.stringify(`${cardSel(id[BIRCH])} .sdk-space-card-count`)}).textContent`), '1', 'its count');
    assert.equal(await wide.eval(`document.querySelector('#space-nav-all .space-nav-mark').textContent`), '1 needs you', 'All projects still counts it');
    const gap = await wide.eval(`(() => { const [a, b] = [...document.querySelectorAll('.sdk-space-pins > li')].map((e) => e.getBoundingClientRect()); return Math.round(b.top - a.bottom); })()`);
    assert.equal(gap, 8, 'the two are 8px apart, neither over the other');
  });

  await test('1280, three pinned: Pin is off with "Unpin one first."; Unpin frees the place', async () => {
    await pick(wide, id[ALDER], 'Pin');
    assert.deepEqual((await column(wide)).pins, [CEDAR, `${BIRCH} (big)`, ALDER], 'in the order pinned');
    await wide.hover(`${cardSel(id[DUNE])} .sdk-space-card-link`);
    await wide.click(more(id[DUNE]));
    await wide.waitFor('.host-menu .host-menu-item');
    assert.deepEqual(await menuRows(wide), [['Pin', true, 'Unpin one first.']]);
    assert.equal(await said(wide), 'Pin: Unpin one first.', 'and it is said, as a row that is off takes no focus');
    await shot(wide, '3-limit');
    await wide.key('Escape');
    assert.equal(await wide.eval(`document.querySelectorAll('.host-menu').length`), 0);
    assert.equal((await focused(wide))[1], id[DUNE], 'Escape goes back to the button');
    await pick(wide, id[ALDER], 'Unpin');
    const c = await column(wide);
    assert.deepEqual(c.pins, [CEDAR, `${BIRCH} (big)`]);
    assert.ok(c.deck.includes(ALDER), 'back in Everything else');
    assert.equal(await said(wide), `${ALDER} unpinned`);
  });

  await test('kept on the server: a reload and the Calendar page show the same group; nobody else has it; Today is the same read', async () => {
    const cal = await open('/calendar', 'mia', 1280);
    const c = await column(cal);
    assert.deepEqual([c.pin, c.pins], ['Pinned 2', [CEDAR, `${BIRCH} (big)`]], JSON.stringify(c));
    await pick(cal, id[BIRCH], 'Unpin');
    assert.deepEqual([(await column(cal)).pins, (await column(cal)).needs], [[CEDAR], [`${BIRCH} (big)`]], 'and the menu works there');
    await cal.eval(`document.activeElement.blur()`);
    await wide.cdp.send('Page.reload', {}, wide.sid);
    await sleep(500);
    await wide.waitFor('.sdk-space-pins > li');
    await sleep(800);
    assert.deepEqual((await column(wide)).pins, [CEDAR], 'the other page follows on its next load');
    const sam = await open('/', 'sam', 1280);
    assert.equal((await column(sam)).pin, '', 'sam has no Pinned group');
    const after = await today();
    assert.deepEqual(after.spaces.map((s) => s.id), todayBefore.spaces.map((s) => s.id), 'Today does not follow pins');
  });

  await test('by keyboard alone: the row shows in full, Enter on its button opens the menu, Enter picks, the keyboard follows the card', async () => {
    await away(wide);
    await wide.eval(`document.querySelector(${JSON.stringify(`${cardSel(id[DUNE])} .sdk-space-card-link`)}).focus()`);
    await wide.key('Tab');
    await sleep(300);
    const [cls, on] = await focused(wide);
    assert.deepEqual([cls, on], ['sdk-space-card-menu', id[DUNE]], 'Tab goes from the card to its menu button');
    assert.equal(await wide.eval(`getComputedStyle(document.activeElement).opacity`), '1', 'which shows');
    const enter = async () => { for (const type of ['keyDown', 'keyUp']) await wide.cdp.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' ? { text: '\r' } : {}) }, wide.sid); await sleep(500); };
    await enter();
    assert.deepEqual(await menuRows(wide), [['Pin', false, '']]);
    await shot(wide, '2-menu-open');
    await enter();
    assert.deepEqual((await column(wide)).pins, [CEDAR, DUNE]);
    assert.deepEqual(await focused(wide), ['sdk-space-card-menu', id[DUNE]], 'on the same card\'s button, in Pinned');
    await enter();
    assert.deepEqual(await menuRows(wide), [['Unpin', false, '']]);
    await enter();
    assert.deepEqual((await column(wide)).pins, [CEDAR]);
  });

  await test('folded: the pinned marks first, no menu button; a right-click (Shift+F10) on a mark opens the menu beside it', async () => {
    await away(wide);
    await wide.click('#space-nav-fold');
    await away(wide);
    const f = await wide.eval(`(() => { const nav = document.getElementById('space-nav'); const vis = (e) => e.getClientRects().length > 0; return { first: [...nav.querySelectorAll('.space-nav-spaces .sdk-space-card')].filter(vis)[0].dataset.spaceId, buttons: [...nav.querySelectorAll('.sdk-space-card-menu')].filter(vis).length, sizes: [...new Set([...nav.querySelectorAll('.sdk-space-covers .sdk-space-mark')].filter(vis).map((m) => Math.round(m.getBoundingClientRect().width) + '/' + getComputedStyle(m).fontSize))] }; })()`);
    assert.deepEqual(f, { first: id[CEDAR], buttons: 0, sizes: ['34/14px'] }, JSON.stringify(f));
    await shot(wide, '4-folded');
    const r = await at(wide, `${cardSel(id[DUNE])} .sdk-space-card-link`);
    for (const type of ['mousePressed', 'mouseReleased']) await wide.mouse(type, r.x + r.w / 2, r.y + r.h - 4, { button: 'right' });
    await sleep(300);
    assert.deepEqual(await menuRows(wide), [['Pin', false, '']]);
    const m = await at(wide, '.host-menu');
    assert.ok(Math.abs(m.y - (r.y + r.h)) < 80 && m.x < 80, `by the mark (${JSON.stringify([m, r])})`);
    await wide.key('Escape');
    await away(wide);
    await wide.click('#space-nav-fold');
  });

  await test('a refused save leaves the card where it was and says why', async () => {
    for (const s of [ALDER, BIRCH]) assert.equal((await api('mia', 'PUT', `/api/me/spaces/${id[s]}/pin`)).status, 200); // from another device: this page does not know
    await away(wide);
    await pick(wide, id[DUNE], 'Pin');
    await wide.waitFor('.sdk-toast', 'Unpin one first.');
    assert.ok(!(await column(wide)).pins.includes(DUNE), 'not moved');
    await away(wide);
    await sleep(600);
    assert.deepEqual((await column(wide)).pins, [CEDAR, ALDER, `${BIRCH} (big)`], 'and the column has read the pins again');
    for (const s of [ALDER, BIRCH]) await api('mia', 'DELETE', `/api/me/spaces/${id[s]}/pin`);
  });

  await test('in a project: its own menu holds Pin, then Leave; pinning there keeps the card in place', async () => {
    const tab = await open('/', 'mia', 1280);
    await tab.click(`${cardSel(id[CEDAR])} .sdk-space-card-link`);
    await tab.waitFor('.space-nav-current:not([hidden]) .sdk-space-card');
    await sleep(1500);
    await tab.hover('.space-nav-current .sdk-space-card-link');
    await tab.click('#space-nav-card-menu');
    await tab.waitFor('.host-menu .host-menu-item');
    const rows = await menuRows(tab);
    assert.equal(rows.length, 2, JSON.stringify(rows));
    assert.deepEqual([rows[0][0], /^Leave /.test(rows[1][0])], ['Unpin', true], JSON.stringify(rows));
    await tab.click('.host-menu .host-menu-item', 'Unpin');
    await sleep(500);
    assert.deepEqual(await pinsOf('mia'), []);
    assert.equal(await said(tab), `${CEDAR} unpinned`);
    assert.equal(await tab.eval(`document.activeElement.id`), 'space-nav-card-menu');
    assert.equal(await tab.eval(`document.body.classList.contains('in-space')`), true, 'still in the project');
  });

  await test('390, the phone drawer by touch: the menu buttons are shown and 44px; Pin moves the card and the drawer stays open; a pinned row opens on the first tap', async () => {
    const phone = await open('/', 'mia', 390, { touch: true });
    await phone.click('#nav-toggle');
    await sleep(600);
    // The button keeps its small drawn square; an invisible ::after reaches out to a 44px target (the card does not clip it). Measure the
    // hit area: a point 21px off the centre (inside 44, outside the 24px box) lands on a menu button, never the card's link; a point 23px
    // off the centre of the 44 reach, sideways or up, lands on none. Below, the next stacked row's own button may take the overlap.
    const sizes = await phone.eval(`[...document.querySelectorAll('#space-nav .sdk-space-card-menu')].filter((b) => b.getClientRects().length).map((b) => { const r = b.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2; const own = (dx, dy) => { const e = document.elementFromPoint(cx + dx, cy + dy); return !!e && (e === b || b.contains(e)); }; const any = (dx, dy) => { const e = document.elementFromPoint(cx + dx, cy + dy); return !!e && !!e.closest('.sdk-space-card-menu'); }; return [own(21, 0), own(-21, 0), any(0, 21), own(0, -21), own(23, 0), own(0, 23), getComputedStyle(b).opacity].join(' '); })`);
    assert.deepEqual([...new Set(sizes)], ['true true true true false false 1'], JSON.stringify(sizes));
    assert.equal(sizes.length, 6);
    const drawer = () => phone.eval(`document.getElementById('topbar').classList.contains('menu-open')`);
    await tap(phone, more(id[CEDAR]));
    assert.deepEqual(await menuRows(phone), [['Pin', false, '']], 'one tap opens the menu, also on a short row');
    await shot(phone, '2-menu-open');
    await tap(phone, '.host-menu .host-menu-item');
    await sleep(500);
    assert.deepEqual([(await column(phone)).pins, await drawer()], [[CEDAR], true]);
    await phone.eval(`document.activeElement.blur()`);
    await shot(phone, '1-one-pinned');
    for (const s of [BIRCH, ALDER]) { await tap(phone, more(id[s])); await tap(phone, '.host-menu .host-menu-item'); await sleep(500); }
    assert.deepEqual((await column(phone)).pins, [CEDAR, `${BIRCH} (big)`, ALDER]);
    await tap(phone, more(id[DUNE]));
    assert.deepEqual(await menuRows(phone), [['Pin', true, 'Unpin one first.']]);
    await shot(phone, '3-limit');
    await phone.key('Escape');
    await sleep(200);
    assert.equal(await drawer(), true, 'Escape closes the menu alone');
    await tap(phone, `${cardSel(id[CEDAR])} .sdk-space-card-link`, { dx: 0.2 });
    await sleep(2500);
    assert.match(await phone.eval(`document.getElementById('nav-toggle').getAttribute('aria-label') || ''`), new RegExp(CEDAR), 'the first tap opened it');
  });
} catch (err) {
  failed += 1;
  console.error(err.stack || err);
} finally {
  for (const t of tabs) await t.close();
  if (browser) await stopBrowser(browser.child, browser.dir);
  await stopServer(server);
  fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
if (failed) {
  console.error(`check-pinned-page: ${failed} failed, ${n} passed`);
  process.exit(1);
}
console.log(`check-pinned-page: ${n} groups ok`);
process.exit(0);
