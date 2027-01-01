#!/usr/bin/env node
/*
 * check-members-page.mjs -- the Members page (/members, documentation/plans/plan-members.md; GitHub #2242) in a real browser against
 * a throwaway seeded server (tools/shots.mjs), as one member, at 1280 and at 390 with touch, light:
 *   - the place in the left column, on and under To-do, opens it; the cards, their words, dot, shared spaces and buttons;
 *   - All, Shared and Friends, Online, the search, the count, and the words of each empty view;
 *   - Add friend, Accept (the card and the toast), the menu's Remove friend and Cancel request, Block with its question, Unblock;
 *   - what someone else does shows without a reload; Call says offline as a toast; a notice in the bell opens the page;
 *   - the owner's Show everyone off: no All; nothing wider than the page; the keyboard stays on the card pressed.
 * SHOT_DIR=<folder> also saves the pictures, light and dark. Without LiveKit: joining the private call is only seen as the page
 * going to the space page. With no Chromium it says SKIPPED (set CHROME_PATH); that is not a pass.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { stopBrowser } from './browser-launch.mjs';
import { waitForPage } from './lib/page-wait.mjs';

const { bootSeeded, stopServer, freePort, findBrowser, launch, Tab, sleep } = await import('./shots.mjs');
const bin = findBrowser();
if (!bin) {
  console.log('check-members-page: SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass.');
  process.exit(0);
}
let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};
const SHOTS = process.env.SHOT_DIR || '';
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-members-page-'));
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
  const good = async (...a) => { const r = await api(...a); assert.ok(r.status < 300, `${a.slice(0, 3).join(' ')}: ${r.status} ${JSON.stringify(r.json)}`); return r.json; };
  // The people beside mia: Diego and Priya in a space with her, Nora, Nina and Tomas in none. Nora asks at 1280, Nina at 390 (one person three times a day at most).
  const key = {};
  for (const [login, displayName] of [['diego', 'Diego Ramos'], ['priya', 'Priya Shah'], ['nora', 'Nora Lind'], ['nina', 'Nina Holt'], ['tomas', 'Tomas Berg']]) {
    key[login] = (await good('admin', 'POST', '/api/users', { login, displayName, role: 'member', password: 'memberpass1234' })).user.key;
    const r = await fetch(`${server.base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login, password: 'memberpass1234' }) });
    cookies[login] = r.headers.getSetCookie().map((c) => { const [nv] = c.split(';'); const i = nv.indexOf('='); return { name: nv.slice(0, i), value: nv.slice(i + 1) }; });
  }
  await good('admin', 'POST', '/api/spaces', { name: 'Harbour walk', members: [ctx.mia, key.diego, key.priya] });
  const online = (as) => good(as, 'POST', '/api/presence', {});
  await online('priya');
  await online('nora');
  await online('nina');
  const friends = async (a, b) => { await good(a, 'POST', `/api/members/${b === 'mia' ? ctx.mia : key[b]}/request`, {}); await good(b, 'POST', `/api/members/${key[a]}/friend`, {}); };
  await friends('diego', 'mia');

  const open = async (url, as, width) => {
    const tab = new Tab(browser.cdp, ctx);
    await tab.open(width, 'light');
    tabs.push(tab);
    for (const c of cookies[as]) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
    if (width < 600) await tab.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, tab.sid);
    await tab.cdp.send('Page.navigate', { url: server.base + url }, tab.sid);
    return tab;
  };
  const until = (tab, expr, what) => waitForPage(tab, expr, { what, timeoutMs: 6000, soft: true }).then(async (v) => { if (!v) assert.fail(`${what}: ${JSON.stringify(await card(tab))}`); });
  const names = (tab) => tab.eval(`[...document.querySelectorAll('.sdk-card-member .sdk-card-title')].map((e) => e.textContent)`);
  const card = (tab, who) => tab.eval(`[...document.querySelectorAll('.sdk-card-member')].filter((c) => !${JSON.stringify(who || '')} || c.dataset.member === ${JSON.stringify(who || '')}).map((c) => ({ name: c.querySelector('.sdk-card-title').textContent, lines: [...c.querySelectorAll('.sdk-card-sub, .sdk-chip-label')].map((e) => e.textContent), dot: Boolean(c.querySelector('.sdk-avatar-dot')), acts: [...c.querySelectorAll('.sdk-card-foot button')].map((b) => b.textContent + (b.disabled ? ' (off)' : '')) }))`);
  const status = (tab) => tab.eval(`document.querySelector('#members-frame .mf-status')?.textContent.trim() || ''`);
  const empty = (tab) => tab.eval(`(() => { const e = document.querySelector('#members-frame .mf-content'); return document.querySelector('.sdk-card-member') ? '' : e.innerText.trim().split(/\\n+/); })()`);
  const press = async (tab, who, act) => { await tab.click(`[data-member="${who}"] [data-act="${act}"]`); await sleep(350); };
  const pickView = async (tab, label) => { await tab.click('#members-frame .mf-switch button, #members-frame .mf-switch [role="radio"]', label); await sleep(250); };
  const pickMenu = async (tab, who, label) => { await press(tab, who, 'menu'); await tab.waitFor('.host-menu .host-menu-item'); await tab.click('.host-menu .host-menu-item', label); await sleep(400); };
  const menuRows = (tab) => tab.eval(`[...document.querySelectorAll('.host-menu .host-menu-item')].map((b) => b.querySelector('.host-menu-label').textContent)`);
  const shot = async (tab, name) => {
    if (!SHOTS) return;
    for (const mode of ['light', 'dark']) {
      await tab.switchMode(mode);
      await sleep(400);
      const r = await tab.cdp.send('Page.captureScreenshot', { format: 'png' }, tab.sid);
      fs.writeFileSync(path.join(SHOTS, `members-built-${tab.size}-${mode}-${name}.png`), Buffer.from(r.data, 'base64'));
    }
    await tab.switchMode('light');
    await sleep(200);
  };
  const fits = async (tab) => assert.deepEqual(await tab.eval(`(() => { const w = document.documentElement.clientWidth; return [document.documentElement.scrollWidth <= w, [...document.querySelectorAll('.sdk-card-member, .sdk-card-member *')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > w + 0.5).length]; })()`), [true, 0], 'nothing wider than the page');

  for (const width of [1280, 390]) {
    const [asker, askerName] = width === 1280 ? ['nora', 'Nora Lind'] : ['nina', 'Nina Holt'];
    await good(asker, 'POST', `/api/members/${ctx.mia}/request`, {});
    const tab = await open('/members', 'mia', width);
    await tab.waitFor('.sdk-card-member');
    await sleep(900);

    await test(`${width}: everyone, by name, and what each card says`, async () => {
      const all = await names(tab);
      assert.ok(!all.includes('Mia') && all.includes('Tomas Berg'), 'everyone but me');
      assert.deepEqual(all, [...all].sort((a, b) => a.localeCompare(b)));
      assert.equal(await status(tab), `${all.length} members`);
      assert.deepEqual(await card(tab, key.diego), [{ name: 'Diego Ramos', lines: ['Offline', 'Friend', 'Harbour walk'], dot: false, acts: ['Call'] }]);
      assert.deepEqual(await card(tab, key.priya), [{ name: 'Priya Shah', lines: ['Online', 'Harbour walk'], dot: true, acts: ['Call', 'Add friend'] }]);
      assert.deepEqual(await card(tab, key[asker]), [{ name: askerName, lines: ['Asked you', 'No shared trips'], dot: false, acts: ['Accept', 'Decline'] }], 'online is not said of a stranger');
      assert.deepEqual(await card(tab, key.tomas), [{ name: 'Tomas Berg', lines: ['No shared trips'], dot: false, acts: ['Add friend'] }]);
      await fits(tab);
      const same = await tab.eval(`(() => { const b = document.querySelector('.sdk-card-member .btn-primary'); const p = document.createElement('button'); p.className = b.className; p.textContent = 'x'; document.body.append(p); const c = [getComputedStyle(b).color, getComputedStyle(p).color]; p.remove(); return c; })()`);
      assert.equal(same[0], same[1], 'a primary button in the frame has its own text colour');
      await shot(tab, 'all');
    });
    await test(`${width}: Shared, Friends, Online, the search and their empty words`, async () => {
      await pickView(tab, 'Shared');
      const shared = await names(tab);
      assert.ok(shared.includes('Diego Ramos') && shared.includes('Priya Shah') && !shared.includes(askerName) && !shared.includes('Tomas Berg'), shared.join());
      await pickView(tab, 'Friends');
      assert.deepEqual([await names(tab), await status(tab)], [['Diego Ramos'], '1 member']);
      await tab.click('#members-frame .mf-chip', 'Online');
      await sleep(250);
      assert.deepEqual(await empty(tab), ['No friends online', 'Turn off Online to see all your friends.']);
      await shot(tab, 'empty');
      await pickView(tab, 'All');
      assert.ok((await names(tab)).includes('Priya Shah') && !(await names(tab)).includes('Diego Ramos'));
      await tab.click('#members-frame .mf-chip', 'Online');
      await sleep(250);
    });
    await test(`${width}: call someone offline, and the menus`, async () => {
      await press(tab, key.diego, 'call');
      await tab.waitFor('body', 'They will see that you called.');
      assert.ok(await tab.eval(`document.body.innerText.includes('Diego Ramos is offline')`));
      await shot(tab, 'offline');
      await press(tab, key.diego, 'menu');
      assert.deepEqual(await menuRows(tab), ['Call', 'Remove friend', 'Block']);
      await shot(tab, 'menu');
      await tab.key('Escape');
      await sleep(200);
    });
    await test(`${width}: add, take back, accept and remove`, async () => {
      await press(tab, key.tomas, 'ask');
      await until(tab, `document.querySelector('[data-member="${key.tomas}"]').innerText.includes('Request sent')`, 'sent');
      assert.equal(await tab.eval(`document.activeElement.closest('[data-member]')?.dataset.member`), key.tomas, 'the keyboard stays on the card');
      await pickMenu(tab, key.tomas, 'Cancel request');
      await until(tab, `document.querySelector('[data-member="${key.tomas}"]').innerText.includes('Add friend')`, 'taken back');
      await press(tab, key[asker], 'accept');
      await until(tab, `Boolean(document.querySelector('[data-member="${key[asker]}"] .sdk-avatar-dot'))`, 'a friend, and now seen online');
      assert.deepEqual((await card(tab, key[asker]))[0].acts, ['Call']);
      await good(asker, 'DELETE', `/api/members/${ctx.mia}/friend`);
      await until(tab, `document.querySelector('[data-member="${key[asker]}"]').innerText.includes('Add friend')`, 'removed by her, shown without a reload');
      await good(asker, 'POST', `/api/members/${ctx.mia}/request`, {});
      await tab.waitFor('body', 'Friends can call each other from anywhere.');
      await shot(tab, 'asked');
      if (width === 1280) {
        await tab.click('.toast button, .action-toast button, [class*="toast"] button', 'Accept');
        await until(tab, `Boolean(document.querySelector('[data-member="${key[asker]}"] .sdk-avatar-dot'))`, 'accepted on the toast');
        await good('mia', 'DELETE', `/api/members/${key[asker]}/friend`);
        await good(asker, 'POST', `/api/members/${ctx.mia}/request`, {});
        await sleep(600);
      }
    });
    await test(`${width}: block asks first, and Unblock`, async () => {
      await pickMenu(tab, key.priya, 'Block');
      await tab.waitFor('dialog[open]', 'Block Priya Shah?');
      assert.ok(await tab.eval(`document.querySelector('dialog[open]').innerText.includes('Priya can no longer call you or ask to be friends. Priya is not told. You still see each other in trips you share.')`));
      await shot(tab, 'block');
      await tab.click('dialog[open] button', 'Block');
      await until(tab, `document.querySelector('[data-member="${key.priya}"]').innerText.includes('Unblock')`, 'blocked');
      assert.deepEqual((await card(tab, key.priya))[0].acts, ['Unblock']);
      await press(tab, key.priya, 'unblock');
      await until(tab, `document.querySelector('[data-member="${key.priya}"]').innerText.includes('Add friend')`, 'unblocked');
    });
    await test(`${width}: the owner shows only shared spaces and friends`, async () => {
      await good('admin', 'PATCH', '/api/settings', { showEveryone: false });
      await tab.cdp.send('Page.reload', {}, tab.sid);
      await sleep(800);
      await tab.waitFor('.sdk-card-member');
      await sleep(500);
      assert.deepEqual(await tab.eval(`[...document.querySelectorAll('#members-frame .mf-switch button, #members-frame .mf-switch [role="radio"]')].map((b) => b.textContent.trim() || b.getAttribute('aria-label'))`), ['Shared', 'Friends']);
      await pickView(tab, 'Friends');
      assert.deepEqual(await names(tab), ['Diego Ramos', askerName], 'who asked me is found with Friends');
      await shot(tab, 'no-all');
      await good('admin', 'PATCH', '/api/settings', { showEveryone: true });
    });
    await tab.close();
    tabs.splice(tabs.indexOf(tab), 1);
    if (width === 1280) await good(asker, 'DELETE', `/api/members/${ctx.mia}/request`);
  }

  await test('from Home: the place under To-do opens it in the page; the bell too; Call goes to the private call', async () => {
    const tab = await open('/', 'mia', 1280);
    await tab.waitFor('#space-nav a[href="/members"], #space-nav [data-place="members"]');
    await sleep(900);
    const places = await tab.eval(`[...document.querySelectorAll('#space-nav .space-nav-places > *')].filter((e) => e.getClientRects().length).map((e) => e.querySelector('.core-label').textContent)`);
    assert.equal(places[places.length - 1], 'Members', places.join()); // its count is beside its name, not part of it
    await tab.click('#space-nav a[href="/members"], #space-nav [data-place="members"]');
    await sleep(2500);
    await shot(tab, 'in-page');
    assert.equal(await tab.eval('location.pathname'), '/members');
    await tab.click('#notifications-bell');
    await tab.waitFor('.bell-notice', 'Nina Holt wants to be friends');
    await shot(tab, 'bell');
    await tab.key('Escape');
    // In a space it shows in the space page's frame, with no second column, and Call takes the whole page into the private call.
    await tab.cdp.send('Page.navigate', { url: `${server.base}/#join=${ctx.trip}` }, tab.sid);
    await until(tab, `document.body?.classList.contains('in-space')`, 'in a space');
    await sleep(1200);
    await tab.click('#space-nav a[href="/members"], #space-nav [data-place="members"]');
    await until(tab, `Boolean(document.querySelector('#place-frame')?.contentDocument?.querySelector('.sdk-card-member'))`, 'the place in the frame');
    assert.equal(await tab.eval(`document.querySelector('#place-frame').contentDocument.querySelectorAll('#space-nav').length`), 0, 'one left column');
    await online('priya');
    await tab.eval(`document.querySelector('#place-frame').contentDocument.querySelector('[data-member="${key.priya}"] [data-act="call"]').click()`);
    await until(tab, `document.body?.classList.contains('in-space') && !document.querySelector('#place-frame').getClientRects().length`, 'into the private call');
    await good('priya', 'GET', '/api/presence');
    const asides = (await good('mia', 'GET', '/api/presence')).asides;
    assert.deepEqual([asides.length, asides[0].private], [1, true]);
    await sleep(800);
    await good('mia', 'POST', `/api/asides/${asides[0].id}/leave`, {});
    await tab.close();
    tabs.splice(tabs.indexOf(tab), 1);
    const page = await open('/members', 'mia', 1280);
    await page.waitFor('.sdk-card-member');
    await sleep(600);
    await online('priya');
    await press(page, key.priya, 'call');
    await until(page, `location.pathname !== '/members'`, 'to the space page');
  });
} finally {
  for (const t of tabs) await t.close().catch(() => {});
  if (browser) await stopBrowser(browser.child, browser.dir);
  if (server) await stopServer(server).catch(() => {});
  fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
if (failed) { console.error(`check-members-page: ${failed} failed, ${n} passed`); process.exit(1); }
console.log(`check-members-page: OK (${n} tests)`);
