#!/usr/bin/env node
/*
 * check-pinned-pages.mjs -- Workspaces, the page half (documentation/plans/plan-templates-redesign.md, step 8; decisions 9,
 * 35 and 36), in a real browser against a throwaway seeded server (tools/shots.mjs; no LiveKit):
 *   - Set up's Layout tab has no First visit and no Opens first (plan-settings-cleanup.md, decision 12): the first tab in the bar
 *     opens first, for an owner (the admin) and a moderator, at 1280 and 390
 *   - Set up's Tabs in the bar rows: one pin each, pinned (shown in the bar for everyone) or not (decision 11), a shared one too
 *   - a member's tab bar: a pinned tab wears the pin and has the owner's sentence in its title; the page offers no hide for
 *     it (there are no favorites, plan-workspaces.md decision 44), and the server has no route for one (issue #1091)
 *   - a first visit opens the first tab in the bar
 *   - a phone (390): the Layouts rows keep 44 px targets and the panel does not scroll sideways
 * Run it under the shared browser lock. With no Chromium it says SKIPPED (set CHROME_PATH); that is not a pass.
 *   - (the Layout menu is gone, plan-workspaces.md decision 44: its pinned row with it)
 * PINNED_PAGES_SHOTS=<dir> writes the screenshots it takes.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { stopBrowser } from './browser-launch.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { bootSeeded, stopServer, freePort, findBrowser, launch, Tab, sleep } = await import('./shots.mjs');

const bin = findBrowser();
if (!bin) {
  console.log('check-pinned-pages: SKIPPED. No Chromium found (set CHROME_PATH, or install one: npx playwright install chromium). This is not a pass; nothing was measured.');
  process.exit(0);
}

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};
const SHOTS = process.env.PINNED_PAGES_SHOTS || '';

// What the page says, read as code: the pin and the line are drawn from the server's `pinned` and the template's list.
{
  const space = fs.readFileSync(path.join(ROOT, 'public/space.js'), 'utf8');
  const setup = fs.readFileSync(path.join(ROOT, 'public/space-setup.js'), 'utf8');
  const nav = fs.readFileSync(path.join(ROOT, 'public/primary-nav.js'), 'utf8');
  assert.match(nav, /kind: 'system'[^\n]*pinned: true/, 'a module\'s workspace in the bar is pinned');
  assert.match(nav, /kind: 'shared'[^\n]*pinned: true/, 'a shared workspace in the bar is pinned');
  assert.ok(!/layout-tab-pinned/.test(space), 'the tab draws no pin mark');
  assert.match(space, /Kept in the bar by the/, 'a pinned tab still says so in its title');
  assert.ok(!/setFavorite|function systemRowItems/.test(space), 'nothing on the page hides a tab for oneself (no favorites, plan-workspaces.md decision 44)');
  assert.ok(!/opensWith/.test(setup.slice(setup.indexOf('export function setupPatch'), setup.indexOf('// The tabs with unsaved changes'))), 'Save never sends Opens with');
  assert.ok(!/'opensWith'/.test(setup.match(/export const MODERATOR_FIELDS = [^\n]*/)[0]), 'a moderator\'s fields do not list Opens with');
  assert.match(space, /catch \(err\) \{\n\s*sheet\.error\(err\.message\);/, 'a refused attempt shows the server\'s sentence as it is');
  n += 7;
}

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-pinned-pages-'));
let server;
let browser;
const tabs = [];
try {
  const port = await freePort();
  const boot = await bootSeeded('travel', dataDir, port);
  server = boot.server;
  const { ctx, cookies } = boot;
  const cookieOf = (as) => cookies[as].map((c) => `${c.name}=${c.value}`).join('; ');
  const call = async (as, method, url, body) => {
    const r = await fetch(server.base + url, { method, headers: { cookie: cookieOf(as), 'content-type': 'application/json', accept: 'application/json', origin: server.base }, body: body === undefined ? undefined : JSON.stringify(body) });
    let json = null; try { json = await r.json(); } catch { /* none */ }
    return { status: r.status, json };
  };
  // The trip's template: the owner's own copy whose shared Workspace is Calendar and an empty area, shows Calendar and Documents (Documents first in its tab list).
  for (const m of ['calendar', 'documents']) {
    await call('admin', 'POST', `/api/modules/bundled/${m}/install`, {});
    await call('admin', 'PATCH', `/api/modules/${m}`, { enabled: true });
  }
  assert.equal((await call('admin', 'POST', '/api/environment/templates', { from: 'project', id: 'mine', name: 'Mine' })).status, 201, 'a template of its own');
  assert.equal((await call('admin', 'PATCH', '/api/environment/templates/mine', { workspace: { shared: [{ name: 'Workspace', shape: 'two-equal', areas: ['calendar', null] }], tabs: [{ id: 'documents', show: true }, { shared: 'Workspace', show: true }, { id: 'calendar', show: true }, { id: 'maps', show: false }, { id: 'conference', show: false }, { id: 'whiteboard', show: false }] } })).status, 200, 'its Default Workspace');
  const tpl = await call('admin', 'PATCH', `/api/spaces/${ctx.trip}`, { template: 'mine' });
  assert.equal(tpl.status, 200, `the trip takes it (${JSON.stringify(tpl.json)})`);
  // The seeded trip already has tabs and its shared Workspace: the template's list is its seed for a new space only, so the
  // owner sets the bar here.
  const WS = (await call('admin', 'GET', `/api/spaces/${ctx.trip}/layouts`)).json.shared.find((l) => l.name === 'Working view')?.id;
  assert.ok(WS, 'the trip\'s shared Workspace');
  const set = await call('admin', 'PATCH', `/api/spaces/${ctx.trip}`, { tabs: { order: [WS, 'calendar', 'documents', 'maps', 'conference', 'whiteboard', 'todo', 'budget', 'polls', 'research', 'travel'], hide: ['maps', 'conference', 'whiteboard', 'todo', 'budget', 'polls', 'research', 'travel'] } });
  assert.equal(set.status, 200, `the owner sets the bar (${JSON.stringify(set.json)})`);

  browser = await launch(bin);
  const open = async (url, as, width) => {
    const tab = new Tab(browser.cdp, ctx);
    await tab.open(width, 'light');
    tabs.push(tab);
    for (const c of cookies[as]) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
    await tab.cdp.send('Page.navigate', { url: server.base + url }, tab.sid);
    return tab;
  };
  const inSpace = async (as, width) => {
    const tab = await open(`/#join=${ctx.trip}`, as, width);
    await tab.waitFor('#setup, #module-chooser, .layout-tabs');
    await sleep(1200);
    return tab;
  };
  const shot = async (tab, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, name), await tab.shoot(false)); } };
  // Set up's Layout section, by its address (at 390 the list is a selector).
  const settingsTab = async (tab) => {
    await tab.cdp.send('Page.navigate', { url: `${server.base}/?setup=${ctx.trip}#layout` }, tab.sid);
    await tab.waitFor('#setup-content-layout:not([hidden]) #setup-layout-rows');
    await sleep(1500);
  };
  const readLayout = (tab) => tab.eval(`({ heads: [...document.querySelectorAll('#setup-content-layout .sdk-section-title')].filter((h) => !h.closest('[hidden]')).map((h) => h.textContent), radios: document.querySelectorAll('#setup-content-layout input[type=radio]').length, words: /Opens first|First visit/.test(document.getElementById('setup-content-layout').innerText), more: document.querySelector('#setup-layouts-hint ~ .sdk-more .sdk-more-body')?.textContent || '', oldLine: Boolean(document.getElementById('setup-opens-with')), noSideways: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1 })`);

  for (const [who, label] of [['admin', 'the owner'], ['mia', 'a moderator']]) {
    for (const width of [1280, 390]) {
      await test(`Set up's Layout for ${label} at ${width}: no First visit, no Opens first`, async () => {
        const tab = await inSpace(who, width);
        await settingsTab(tab);
        const l = await readLayout(tab);
        assert.ok(!l.heads.includes('First visit'), `no First visit: ${JSON.stringify(l.heads)}`);
        assert.equal(l.radios, 0, 'no Opens first radios, no None');
        assert.equal(l.words, false, 'none of their words');
        assert.match(l.more, /Guests open on the first shared one\./, 'the More says what the order still decides');
        assert.match(l.more, /Nobody can hide a pinned tab for themselves\./, 'and that a pinned tab stays for everyone');
        assert.equal(l.oldLine, false, 'no read-only line from the template');
        assert.equal(l.noSideways, true, 'the page does not scroll sideways');
        if (width === 1280) await shot(tab, `set-up-layout-${who}-1280.png`);
        if (who === 'admin' && width === 390) await shot(tab, 'set-up-layout-390.png');
      });
    }
  }

  await test('the Layouts section: one pin a row, pinned for a shown workspace and not pinned for a hidden one, 1280', async () => {
    const tab = await inSpace('admin', 1280);
    await settingsTab(tab);
    const rows = await tab.eval(`[...document.querySelectorAll('#setup-layout-rows .setup-layout-row')].map((r) => ({ id: r.dataset.layout, pins: r.querySelectorAll('[data-layout-show]').length, pressed: r.querySelector('[data-layout-show]').getAttribute('aria-pressed'), tip: r.querySelector('[data-layout-show]').dataset.tip, switches: r.querySelectorAll('input').length, text: r.innerText.trim() }))`);
    const hidden = ['maps', 'conference', 'whiteboard', 'todo', 'budget', 'polls', 'research', 'travel'];
    for (const r of rows) {
      assert.equal(r.pins, 1, `${r.id}: one pin`);
      assert.equal(r.switches, 0, `${r.id}: no switch beside it`);
      const pinned = !hidden.includes(r.id);
      assert.equal(r.pressed, pinned ? 'true' : 'false', `${r.id}: ${pinned ? 'pinned' : 'not pinned'}`);
      assert.equal(r.tip, pinned ? 'Pinned: shown in the bar for everyone' : 'Not pinned', `${r.id}: the tooltip says it`);
      assert.ok(!/Pinned|Show in the bar|Move up|Move down/.test(r.text), `${r.id}: no words beside the name: "${r.text}"`);
    }
    assert.ok(rows.some((r) => r.pressed === 'false'), 'at least one row not pinned');
    assert.equal(rows.find((r) => r.id === WS)?.pressed, 'true', 'the shared Workspace, shown, is pinned too');
    // Pressing one unpins it at once, in the draft.
    const id = rows.find((r) => r.pressed === 'true').id;
    await tab.eval(`document.querySelector('#setup-layout-rows [data-layout="${id}"] [data-layout-show]').click()`);
    await sleep(200);
    assert.equal(await tab.eval(`document.querySelector('#setup-layout-rows [data-layout="${id}"] [data-layout-show]').getAttribute('aria-pressed')`), 'false', 'pressed: not pinned');
    await shot(tab, 'set-up-layouts-1280.png');
  });
  await test('the Layouts section at 390: the pin shows, rows keep 44 px targets, nothing scrolls sideways', async () => {
    const tab = await inSpace('admin', 390);
    await settingsTab(tab);
    const m = await tab.eval(`(() => {
      const rows = [...document.querySelectorAll('#setup-layout-rows .setup-layout-row')];
      const small = [...document.querySelectorAll('#setup-layout-rows button')].filter((e) => e.getClientRects().length && (e.getBoundingClientRect().height < 43 || e.getBoundingClientRect().width < 43)).map((e) => e.className + ':' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height));
      return { pins: rows.filter((r) => r.querySelector('[data-layout-show][aria-pressed="true"]')).length, small, sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 };
    })()`);
    assert.ok(m.pins > 0, 'pinned rows are marked');
    assert.deepEqual(m.small, [], 'every pin and arrow is a 44 px target');
    assert.equal(m.sideways, false);
    await tab.eval(`document.getElementById('setup-layout-rows').scrollIntoView()`);
    await sleep(300);
    await shot(tab, 'set-up-layouts-390.png');
  });

  await test('a member: the first visit opens the first tab in the bar, the pinned tabs wear the pin, and no route hides one', async () => {
    const tab = await inSpace('sam', 1280);
    const bar = await tab.eval(`(() => ({
      tabs: [...document.querySelectorAll('.layout-tabs > [data-layout-tab]')].map((b) => ({ id: b.dataset.layoutTab, pin: /Kept in the bar/.test(b.title), title: b.title, current: b.getAttribute('aria-current') === 'page' })),
      pinButtons: document.querySelectorAll('.layout-tabs [data-hide], .layout-tabs .layout-tab-hide').length,
      dash: document.getElementById('space-dashboard-row')?.getAttribute('aria-current') || '',
      waiting: document.getElementById('canvas')?.dataset.workspace || '',
    }))()`);
    assert.deepEqual(bar.tabs.map((t) => t.id), [WS, 'calendar', 'documents'], 'the owner\'s bar, in the owner\'s order');
    assert.deepEqual(bar.tabs.map((t) => t.pin), [true, true, true], 'every tab in the bar is kept there by the owner (by title; no pin is drawn)');
    assert.equal(bar.tabs[1].title, 'Calendar. Kept in the bar by the owner.', 'the tab says why it stays');
    assert.equal(bar.pinButtons, 0, 'no hide control on a tab');
    // Entering lands on the Dashboard (plan-project-dashboard.md, decision 2): no tab is current, and the first tab in the bar (decision 12) is
    // the workspace the visit opens on behind it (what Continue and a row bring).
    assert.equal(bar.dash, 'page', 'a first visit lands on the Dashboard');
    assert.equal(bar.tabs.find((t) => t.current), undefined, 'no workspace row is current while the Dashboard shows');
    assert.equal(bar.waiting, WS, 'the first tab in the bar waits behind the Dashboard (decision 12)');
    // The server side of the same rule: there is no route that hides a tab for oneself (issue #1091).
    for (const who of ['sam', 'mia']) assert.equal((await call(who, 'PATCH', `/api/spaces/${ctx.trip}/layouts/system/calendar`, { tab: false })).status, 404, `${who}: no per-person tab route`);
    const fav = await call('sam', 'DELETE', `/api/spaces/${ctx.trip}/layouts/calendar/favorite`);
    assert.equal(fav.status, 404, 'the favorite routes are gone');
    const seen = (await call('sam', 'GET', `/api/spaces/${ctx.trip}/layouts`)).json;
    assert.deepEqual(seen.system.filter((l) => l.pinned).map((l) => l.id).sort(), ['calendar', 'documents']);
    assert.deepEqual(seen.shared.filter((l) => l.pinned).map((l) => l.id), [WS], 'the shared Workspace is pinned too');
    assert.deepEqual(seen.firstVisit, { layout: WS, opensOn: 'dashboard' }, 'the first visit is the first tab in the bar');
    await shot(tab, 'tab-bar-1280.png');
  });
  await test('a member on a phone: the page does not scroll sideways', async () => {
    const tab = await inSpace('sam', 390);
    assert.equal(await tab.eval(`document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1`), true);
    await shot(tab, 'member-390.png');
  });
} finally {
  try { for (const t of tabs) await t.close(); } catch { /* best effort */ }
  try { if (browser) { browser.cdp.ws.close(); await stopBrowser(browser.child, browser.dir); } } catch { /* best effort */ }
  if (server) await stopServer(server);
  fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
if (failed) { console.error(`check-pinned-pages: ${failed} failed`); process.exit(1); }
console.log(`check-pinned-pages: OK (${n} checks)`);
