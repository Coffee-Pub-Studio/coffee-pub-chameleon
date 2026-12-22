#!/usr/bin/env node
/*
 * check-layout-delete-anchor.mjs -- a shared workspace's tab menu (its own caret; plan-shared-workspaces.md, step 3):
 * Delete asks "Delete <name> for everyone?" in the shared confirm menu (openConfirmMenu) where the tab menu was, under the caret
 * it opened from (the menu closes as Delete is picked), never under Set up. In a real browser
 * against a throwaway seeded server (tools/shots.mjs; no LiveKit), at 1280 and 390 wide.
 * Keep it closes the confirm and keeps the layout; Delete deletes it. Run it under the browser lock:
 *   flock /tmp/browser-checks.lock node tools/check-layout-delete-anchor.mjs
 * LAYOUT_DELETE_SHOTS=<dir> also writes a picture of each step there. With no Chromium it says SKIPPED (not a pass).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const { bootSeeded, stopServer, freePort, findBrowser, launch, Tab, sleep } = await import('./shots.mjs');

const bin = findBrowser();
if (!bin) {
  console.log('check-layout-delete-anchor: SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.');
  process.exit(0);
}

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};
const SHOTS = process.env.LAYOUT_DELETE_SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-layout-delete-anchor-'));
let server;
let browser;
const tabs = [];
try {
  const port = await freePort();
  const boot = await bootSeeded('travel', dataDir, port);
  server = boot.server;
  const { ctx, cookies } = boot;
  browser = await launch(bin);
  const cookieOf = (as) => cookies[as].map((c) => `${c.name}=${c.value}`).join('; ');
  const saved = async () => {
    const r = await (await fetch(`${server.base}/api/spaces/${ctx.trip}/layouts`, { headers: { cookie: cookieOf('admin') } })).json();
    return r.shared || [];
  };
  for (const name of ['Whiteboard', 'Game night', 'Planning']) {
    const r = await fetch(`${server.base}/api/spaces/${ctx.trip}/layouts`, { method: 'POST', headers: { cookie: cookieOf('admin'), 'content-type': 'application/json' }, body: JSON.stringify({ name, shared: true, shape: 'one', areas: [null] }) });
    assert.equal(r.status, 201, `seed ${name}`);
  }
  const start = await saved();
  assert.ok(start.length >= 2, `the seeded space has saved layouts: ${JSON.stringify(start.map((l) => l.name))}`);

  const WORDS = process.env.LAYOUT_DELETE_LABEL || 'shot';
  // A phone has no Layouts list: no tab menu there (the tab bar is the list), and Set up holds no layout rows.
  await test('at 390: no tab menu and no Layouts list in Set up, so there is no layout row to confirm from', async () => {
    const tab = new Tab(browser.cdp, ctx);
    await tab.open(390, 'dark');
    tabs.push(tab);
    for (const c of cookies.admin) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
    await tab.cdp.send('Page.navigate', { url: `${server.base}/#join=${ctx.trip}` }, tab.sid);
    await tab.waitFor('#nav-toggle');
    await sleep(900);
    await tab.click('#nav-toggle');
    await sleep(300);
    await tab.click('#setup');
    await tab.waitFor('#space-setup .sdk-place-item');
    await sleep(900);
    assert.equal(await tab.eval(`document.querySelectorAll('#space-setup .host-menu-more').length`), 0, 'no layout rows in Set up');
    assert.equal(await tab.eval(`Boolean(document.querySelector('[data-tab-menu][aria-label="Working view menu"]')?.getClientRects().length)`), false, 'no tab menu on a phone');
    if (SHOTS) fs.writeFileSync(path.join(SHOTS, `${WORDS}-390-setup.png`), await tab.shoot(false));
  });
  for (const [width, mode] of [[1280, 'dark']]) {
    await test(`at ${width}: Delete's confirm opens where the tab menu was, under the shared Workspace tab's caret; Keep it closes it, Delete deletes`, async () => {
      const tab = new Tab(browser.cdp, ctx);
      await tab.open(width, mode);
      tabs.push(tab);
      for (const c of cookies.admin) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
      await tab.cdp.send('Page.navigate', { url: `${server.base}/#join=${ctx.trip}` }, tab.sid);
      await tab.waitFor('[data-tab-menu][aria-label="Working view menu"]');
      await sleep(900);
      // The trip's shared Workspace, the first tab: its caret is in sight at any width the bar shows a caret.
      const target = (await saved()).find((l) => l.name === 'Working view');
      assert.ok(target, 'the trip\'s shared Workspace');
      const openMenu = async () => { await tab.click('[data-tab-menu][aria-label="Working view menu"]'); await tab.waitFor('body > .host-menu .host-menu-item.danger'); await sleep(500); };
      await openMenu();
      if (SHOTS) fs.writeFileSync(path.join(SHOTS, `${WORDS}-${width}-1-tab-menu.png`), await tab.shoot(false));
      await tab.click('body > .host-menu .host-menu-item.danger', 'Delete');
      await sleep(500);
      const seen = await tab.eval(`(() => {
        const confirm = [...document.querySelectorAll('.host-menu')].find((m) => m.textContent.includes(${JSON.stringify('Delete ' + target.name + ' for everyone?')}));
        if (!confirm) return null;
        const c = confirm.getBoundingClientRect();
        const t = document.getElementById('setup').getBoundingClientRect();
        const b = document.querySelector('[data-tab-menu][aria-label="Working view menu"]').getBoundingClientRect();
        return { c: { top: c.top, bottom: c.bottom, left: c.left, right: c.right }, setup: { left: t.left, right: t.right }, button: { top: b.top, bottom: b.bottom, left: b.left, right: b.right }, keep: confirm.textContent.includes('Keep it'), lists: document.querySelectorAll('.host-menu:not(.host-menu-inline)').length };
      })()`);
      assert.ok(seen, 'the confirm menu "Delete <name> for everyone?" is open');
      assert.ok(seen.keep, 'it offers Keep it');
      if (SHOTS) fs.writeFileSync(path.join(SHOTS, `${WORDS}-${width}-2-confirm.png`), await tab.shoot(false));
      assert.equal(seen.lists, 1, 'one menu at a time: the confirm replaced the tab menu');
      assert.ok(seen.c.top >= seen.button.bottom - 1 && seen.c.top <= seen.button.bottom + 12, `the confirm (${Math.round(seen.c.top)}) opens under the caret (${Math.round(seen.button.bottom)}), where the menu was`);
      assert.ok(seen.c.left <= seen.button.right && seen.c.right >= seen.button.left, 'beside it, not across the bar');
      // Keep it: closes the confirm, the layout stays.
      await tab.click('.host-menu .host-menu-item', 'Keep it');
      await sleep(500);
      assert.equal(await tab.eval(`[...document.querySelectorAll('.host-menu')].some((m) => m.textContent.includes('Keep it'))`), false, 'Keep it closes the confirm');
      assert.ok((await saved()).some((l) => l.id === target.id), 'Keep it keeps the layout');
      // Delete: ask again, then confirm.
      await openMenu();
      await tab.click('body > .host-menu .host-menu-item.danger', 'Delete');
      await sleep(400);
      await tab.click('.host-menu .host-menu-item.danger', `Delete ${target.name} for everyone?`);
      await sleep(900);
      assert.ok(!(await saved()).some((l) => l.id === target.id), 'Delete deleted the layout');
      if (SHOTS) fs.writeFileSync(path.join(SHOTS, `${WORDS}-${width}-3-deleted.png`), await tab.shoot(false));
    });
  }
} finally {
  for (const t of tabs) await t.close().catch(() => {});
  if (browser) await browser.close?.().catch?.(() => {});
  if (server) await stopServer(server);
  fs.rmSync(dataDir, { recursive: true, force: true });
}
console.log(failed ? `check-layout-delete-anchor: ${failed} FAILED, ${n} passed` : `check-layout-delete-anchor: ok (${n} passed)`);
process.exit(failed ? 1 : 0);
