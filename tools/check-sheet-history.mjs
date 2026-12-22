#!/usr/bin/env node
// check-sheet-history.mjs: one history entry per sheet on a phone (plan-phone-experience.md, decision 6, step 4;
// public/sheet-history.js). In a real browser (headless Chromium over DevTools, tools/shots.mjs; a throwaway seeded server, no
// LiveKit) at 390 px with touch on, as a phone:
//   - entering a space from Home pushes one entry; switching workspaces pushes none;
//   - the phases sheet pushes one; its own Close takes it back, so opening and closing again never fills the history;
//     Back closes it and the space stays;
//   - Set up pushes one; Back closes it; with an edit, Back asks first and Set up stays, its entry pushed again;
//   - the page's menu: drilling into a category pushes one; Back leaves the category and the menu stays open;
//   - a module's sheets (through module-host.js's sheet.open): host.menu.show's drill-in, the editor window (host.ui.editor)
//     and the kind picker over it each push one; Back closes the top one;
//   - Back from the space's base view shows Home;
//   - at 1280 px nothing is pushed (the browser's Back is as before).
// The real back gesture of a phone is not here: Back is history.back(), which is what the gesture does.
// Usage: node tools/check-sheet-history.mjs. With no Chromium it says SKIPPED and exits 0 (a skip, never a pass).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findBrowser, launch, freePort, stopServer, bootSeeded, Tab, sleep } from './shots.mjs';

const say = (...a) => console.log('check-sheet-history:', ...a);
const failures = [];
let passed = 0;
const expect = (ok, what) => { if (ok) passed += 1; else failures.push(what); };

async function until(tab, expr, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await tab.eval(expr).catch(() => false)) return true;
    await sleep(80);
  }
  return false;
}

async function phone(browser, S, width) {
  const tab = new Tab(browser.cdp, S.ctx);
  await tab.open(width, 'light', true);
  const send = (m, p) => tab.cdp.send(m, p, tab.sid);
  if (width <= 640) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  }
  for (const c of S.cookies.admin) await send('Network.setCookie', { name: c.name, value: c.value, url: S.base, httpOnly: true });
  await send('Page.navigate', { url: `${S.base}/` });
  await tab.waitFor(`#spaces [data-space="${S.ctx.trip}"] a[data-go]`);
  await tab.settle();
  return tab;
}

const LEN = 'history.length';
const IDS = `((history.state && history.state.sheets && history.state.sheets.ids) || []).length`;
const IN_SPACE = `document.body.classList.contains('in-space')`;
const BACK = 'history.back()';

async function enter(tab, S) {
  await tab.eval(`document.querySelector('#spaces [data-space="${S.ctx.trip}"] a[data-go]').click()`);
  await tab.waitFor('[data-layout-tab][aria-label^="Working view,"]');
  await until(tab, IN_SPACE);
  await sleep(1200);
}

async function onPhone(browser, S) {
  const tab = await phone(browser, S, 390);
  try {
    const compact = await tab.eval(`window.hostScreen.read().width`);
    expect(compact === 'compact', `the page reads as a phone at 390 with touch (host.screen width: ${compact})`);
    const l0 = await tab.eval(LEN);
    await enter(tab, S);
    expect(await tab.eval(LEN) === l0 + 1, `entering a space pushes one entry (history.length ${l0} -> ${await tab.eval(LEN)})`);
    expect(await tab.eval(IDS) === 1, 'the entry is the space\'s');

    // Workspaces: a switch pushes nothing.
    const tabs = await tab.eval(`[...document.querySelectorAll('[data-layout-tab]')].map((b) => b.dataset.layoutTab)`);
    const before = await tab.eval(LEN);
    for (const id of tabs.slice(0, 3)) {
      await tab.eval(`document.querySelector('[data-layout-tab="${id}"]')?.click()`);
      await sleep(300);
    }
    expect(await tab.eval(LEN) === before && await tab.eval(IDS) === 1, `switching workspaces pushes nothing (${tabs.length} workspaces, history.length ${before} -> ${await tab.eval(LEN)})`);

    // The phases sheet: one entry; its Close takes it back; open and close again do not fill the history.
    await tab.eval(`document.getElementById('phase-chip').click()`);
    const sheetOpen = `Boolean(document.querySelector('dialog.phase-sheet[open]'))`;
    expect(await until(tab, sheetOpen), 'the phase chip opens the phases sheet');
    expect(await tab.eval(LEN) === before + 1 && await tab.eval(IDS) === 2, `the phases sheet pushes one entry (history.length ${before} -> ${await tab.eval(LEN)})`);
    await tab.eval(`document.querySelector('dialog.phase-sheet[open] .phase-sheet-close').click()`);
    expect(await until(tab, `!${sheetOpen}`), 'its Close closes it');
    expect(await until(tab, `${IDS} === 1`), 'its Close goes back one entry');
    for (let i = 0; i < 3; i += 1) {
      await tab.eval(`document.getElementById('phase-chip').click()`);
      await until(tab, sheetOpen);
      await tab.eval(`document.querySelector('dialog.phase-sheet[open] .phase-sheet-close').click()`);
      await until(tab, `!${sheetOpen} && ${IDS} === 1`);
    }
    expect(await tab.eval(LEN) === before + 1, `opening and closing it three times more leaves history.length at ${before + 1} (got ${await tab.eval(LEN)})`);
    await tab.eval(`document.getElementById('phase-chip').click()`);
    await until(tab, sheetOpen);
    await tab.eval(BACK);
    expect(await until(tab, `!${sheetOpen}`), 'Back closes the phases sheet');
    expect(await tab.eval(IN_SPACE) && await tab.eval(IDS) === 1, 'and the space stays');

    // Set up: one entry; Back closes it; with an edit Back asks and Set up stays.
    const settingUp = `document.body.classList.contains('setting-up')`;
    await tab.eval(`document.getElementById('setup').click()`);
    expect(await until(tab, settingUp), 'Set up opens');
    expect(await until(tab, `${IDS} === 2`), 'Set up pushes one entry');
    await sleep(600);
    await tab.eval(BACK);
    expect(await until(tab, `!${settingUp}`), 'Back closes Set up');
    expect(await tab.eval(IN_SPACE) && await until(tab, `${IDS} === 1`), 'and the space stays');
    await tab.eval(`document.getElementById('setup').click()`);
    await until(tab, settingUp);
    await sleep(600);
    await tab.eval(`(() => { const i = document.getElementById('setup-bar-name'); i.value = i.value + ' x'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await sleep(200);
    await tab.eval(BACK);
    const asking = `Boolean([...document.querySelectorAll('#space-setup .action-bar-ask:not(.action-bar-delete-ask)')].find((e) => !e.hidden))`;
    expect(await until(tab, asking), 'Back with an edit asks first');
    expect(await tab.eval(settingUp) && await until(tab, `${IDS} === 2`), 'and Set up stays, its entry pushed again');
    await tab.eval(`[...document.querySelectorAll('#space-setup .action-bar-discard')].find((b) => b.getClientRects().length).click()`);
    expect(await until(tab, `!${settingUp}`), 'Discard closes Set up');
    expect(await until(tab, `${IDS} === 1`), 'and goes back its entry');

    // The page's menu (host-menu.js): drilling into a category pushes one; Back leaves it, the menu still open.
    await tab.eval(`(async () => {
      const m = await import('/host-menu.js');
      const b = document.createElement('button'); b.id = 'sheet-check-trigger'; b.textContent = 'Menu'; document.body.appendChild(b);
      window.__picked = '';
      m.openHostMenu(b, [{ label: 'Kinds', items: [{ label: 'One', onPick: () => { window.__picked = 'one'; } }] }, { label: 'Plain', onPick: () => {} }]);
    })()`);
    await sleep(200);
    const menuRows = `[...document.querySelectorAll('.host-menu:not(.host-menu-inline) [role=menuitem]')].map((r) => r.textContent.trim())`;
    const top = await tab.eval(menuRows);
    expect(top.some((t) => t.includes('Kinds')), `the page's menu opens (${JSON.stringify(top)})`);
    const lenMenu = await tab.eval(LEN);
    await tab.eval(`[...document.querySelectorAll('.host-menu [role=menuitem]')].find((r) => r.textContent.includes('Kinds')).click()`);
    expect(await until(tab, `${menuRows}.some((t) => t.includes('Back'))`), 'a category drills in on a phone');
    expect(await tab.eval(IDS) === 2, 'the drill-in pushes one entry');
    await tab.eval(BACK);
    expect(await until(tab, `${menuRows}.some((t) => t.includes('Kinds')) && !${menuRows}.some((t) => t.includes('Back'))`), 'Back leaves the category, the menu still open');
    expect(await until(tab, `${IDS} === 1`), 'and its entry is gone');
    await tab.eval(`[...document.querySelectorAll('.host-menu [role=menuitem]')].find((r) => r.textContent.includes('Kinds')).click()`);
    await until(tab, `${menuRows}.some((t) => t.includes('One'))`);
    await tab.eval(`[...document.querySelectorAll('.host-menu [role=menuitem]')].find((r) => r.textContent.includes('One')).click()`);
    expect(await until(tab, `window.__picked === 'one' && !document.querySelector('.host-menu:not(.host-menu-inline)')`), 'a pick in the category closes the menu');
    expect(await until(tab, `${IDS} === 1`) && await tab.eval(LEN) <= lenMenu + 1, 'and takes its entry back');
    await tab.eval(`document.getElementById('sheet-check-trigger').remove()`);

    // Back from the space's base view: Home.
    await tab.eval(BACK);
    expect(await until(tab, `!${IN_SPACE} && !document.getElementById('join').hidden`), 'Back from the space shows Home');
    expect(await tab.eval(IDS) === 0, 'and the space\'s entry is gone');
    // Back into the space from its card: one entry again, not two.
    const lenHome = await tab.eval(LEN);
    await tab.eval(`document.querySelector('#spaces [data-space="${S.ctx.trip}"] a[data-go]').click()`);
    expect(await until(tab, IN_SPACE), 'the card takes the person back into the space');
    expect(await until(tab, `${IDS} === 1`) && await tab.eval(LEN) <= lenHome, `back in, the space has one entry again and the history is no longer (history.length ${lenHome} -> ${await tab.eval(LEN)})`);
  } finally { await tab.close(); }
}

// A module's sheets, through its host (module-host.js's sheet.open and sheet.close): the Planner's own page. Its "+" for a day
// is a host.menu.show with categories (a drill-in on a phone), "Add a stay" its editor window (host.ui.editor), and the
// editor's kind of stop a host.ui.kindPicker (a sheet on a phone).
async function moduleSheets(browser, S) {
  const tab = await phone(browser, S, 390);
  try {
    await tab.cdp.send('Page.navigate', { url: `${S.base}/modules/travel?space=${S.ctx.trip}` }, tab.sid);
    await tab.waitFor('#module-frame >>> .day-add');
    await tab.settle();
    await sleep(800);
    const l0 = await tab.eval(LEN);
    const rows = `__all('#module-frame >>> .sdk-menu [role=menuitem]').map((r) => r.textContent.trim())`;
    const row = (text) => `__all('#module-frame >>> .sdk-menu [role=menuitem]').find((r) => r.textContent.trim() === ${JSON.stringify(text)}).click()`;
    await tab.click('#module-frame >>> .day-add');
    expect(await until(tab, `${rows}.includes('Travel')`), 'the Planner\'s "+" opens its menu');
    expect(await tab.eval(IDS) === 0, 'a menu itself pushes nothing');
    await tab.eval(row('Travel'));
    expect(await until(tab, `${rows}.includes('Back')`), 'a category drills in on a phone');
    expect(await until(tab, `${IDS} === 1`), 'the module\'s drill-in pushes one entry');
    await tab.eval(BACK);
    expect(await until(tab, `${rows}.includes('Travel') && !${rows}.includes('Back')`), 'Back leaves the category, the menu still open');
    expect(await until(tab, `${IDS} === 0`), 'and its entry is gone');

    await tab.eval(row('Add a stay'));
    const open = `Boolean(__q('#module-frame >>> dialog.sdk-editor[open]'))`;
    expect(await until(tab, open), '"Add a stay" opens the editor window');
    expect(await until(tab, `${IDS} === 1`) && await tab.eval(LEN) <= l0 + 1, `the editor window pushes one entry (history.length ${l0} -> ${await tab.eval(LEN)})`);
    const kind = `__q('#module-frame >>> dialog.sdk-editor[open] .sdk-kind-field')`;
    if (await tab.eval(`Boolean(${kind})`)) {
      const listOpen = `Boolean(__q('#module-frame >>> dialog.sdk-editor[open] .sdk-kind.open'))`;
      await tab.eval(`${kind}.click()`);
      expect(await until(tab, listOpen), 'the kind picker opens its sheet');
      expect(await until(tab, `${IDS} === 2`), 'the kind picker pushes one entry over the editor\'s');
      await tab.eval(BACK);
      expect(await until(tab, `!${listOpen}`), 'Back closes the kind picker');
      expect(await tab.eval(open) && await until(tab, `${IDS} === 1`), 'and the editor window stays');
    } else failures.push('the stay\'s editor has no kind picker to try');
    await tab.eval(BACK);
    expect(await until(tab, `!${open}`), 'Back closes the editor window');
    expect(await until(tab, `${IDS} === 0`), 'and its entry is gone');
    expect(await tab.eval(`location.pathname`) === '/modules/travel', 'and the module\'s page stays');
  } finally { await tab.close(); }
}

// Wider than a phone: nothing is pushed.
async function onDesktop(browser, S) {
  const tab = await phone(browser, S, 1280);
  try {
    const l0 = await tab.eval(LEN);
    await enter(tab, S);
    await tab.eval(`document.getElementById('phase-chip')?.click()`);
    await sleep(500);
    expect(await tab.eval(LEN) === l0 && await tab.eval(IDS) === 0, `at 1280 px nothing is pushed (history.length ${l0} -> ${await tab.eval(LEN)})`);
  } finally { await tab.close(); }
}

async function main() {
  const bin = findBrowser();
  if (!bin) { say('SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was checked.'); return 0; }
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sheet-history-'));
  let server = null; let browser = null;
  try {
    const boot = await bootSeeded('travel', dataDir, await freePort());
    server = boot.server;
    const S = { base: server.base, ctx: boot.ctx, cookies: boot.cookies };
    browser = await launch(bin);
    for (const [name, run] of [['on a phone', onPhone], ['a module\'s sheets', moduleSheets], ['on a desktop', onDesktop]]) {
      try { await run(browser, S); } catch (e) { failures.push(`${name}: ${String(e.message || e).slice(0, 300)}`); }
    }
  } finally {
    try { if (browser) { browser.cdp.ws.close(); browser.child.kill(); fs.rmSync(browser.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } } catch { /* best effort */ }
    if (server) await stopServer(server);
    fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  if (failures.length) { for (const f of failures) say('FAIL', f); say(`${passed} passed, ${failures.length} failed`); return 1; }
  say(`ok (${passed} checks)`);
  return 0;
}
process.exit(await main());
