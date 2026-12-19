#!/usr/bin/env node
// check-phone-desktop-card.mjs: a module made for a bigger screen, on a phone (plan-phone-app.md, step 4, "What the host does with a
// desktop module on a phone"; hostPhone in public/sdk/host.js). In a real browser (headless Chromium over DevTools, tools/shots.mjs;
// a throwaway seeded server, no LiveKit) with Whiteboard (surfaces.phone.mode "desktop") installed and on:
//   at 390 px with touch, as a phone:
//   - host.screen reads compact; Whiteboard is not a tab on the space's bar and not in the canvas's list (navList), To-do is;
//   - showing it from inside the space (a link, an object, a notice: canvas.show) opens its page over the space, not the module;
//   - its page reached by a link (/modules/whiteboard?space=<id>#ref=...) shows the card in its place, with no module frame: its
//     name, the plain words, Copy link (which copies the module's address with its space and pointer and nothing of the page's own
//     handoff), Share only where the browser has navigator.share, and no Send to my computer (no server route for it yet);
//   - with a share sheet (stood in for), Share is drawn and hands over the same address;
//   - the card in light and dark is saved as a picture for a person to look at (CHECK_SHOTS=<folder>);
//   at 1280 px with a mouse nothing changes: Whiteboard is in the list, and its page shows the module, no card.
// First, the server's answers: GET /api/modules/for-space (what the canvas and a module's page in a space read) and GET
// /api/modules/nav (a module's own page) carry each module's phoneMode, the same as the owner's GET /api/modules.
// Usage: node tools/check-phone-desktop-card.mjs. With no Chromium it says SKIPPED and exits 0 (a skip, never a pass).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findBrowser, launch, freePort, stopServer, bootSeeded, Tab, sleep } from './shots.mjs';

const say = (...a) => console.log('check-phone-desktop-card:', ...a);
const failures = [];
let passed = 0;
const expect = (ok, what) => { if (ok) passed += 1; else failures.push(what); };

async function until(tab, expr, ms = 6000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await tab.eval(expr).catch(() => false)) return true;
    await sleep(80);
  }
  return false;
}

const adminCall = async (S, method, url, body, as = 'admin') => {
  const r = await fetch(S.base + url, { method, headers: { 'content-type': 'application/json', accept: 'application/json', cookie: S.cookies[as].map((c) => `${c.name}=${c.value}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null; try { json = await r.json(); } catch { /* none */ }
  return { status: r.status, json };
};

// A tab as a phone (touch, 390 wide) or a desktop (1280, a mouse), signed in as the admin, with the call's library stubbed (shots.mjs).
async function openTab(browser, S, width, mode = 'light') {
  const tab = new Tab(browser.cdp, S.ctx);
  await tab.open(width, mode, true);
  const send = (m, p) => tab.cdp.send(m, p, tab.sid);
  if (width <= 640) {
    await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  }
  await browser.cdp.send('Browser.grantPermissions', { origin: S.base, permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'], browserContextId: tab.contextId }).catch(() => {});
  for (const c of S.cookies.admin) await send('Network.setCookie', { name: c.name, value: c.value, url: S.base, httpOnly: true });
  return tab;
}

const go = (tab, url) => tab.cdp.send('Page.navigate', { url }, tab.sid);

async function enterTrip(tab, S) {
  await go(tab, `${S.base}/`);
  await tab.waitFor(`#spaces [data-space="${S.ctx.trip}"] a[data-go]`);
  await tab.settle();
  await tab.eval(`document.querySelector('#spaces [data-space="${S.ctx.trip}"] a[data-go]').click()`);
  await until(tab, `document.body.classList.contains('in-space')`, 10000);
  await until(tab, `Boolean(window.hostModules) && window.hostModules.navList().modules.length > 0`, 10000);
  await sleep(800);
}

const REF = { module: 'whiteboard', kind: 'board', id: 'b1', scope: 'space' };

async function onPhone(browser, S, shots) {
  const tab = await openTab(browser, S, 390);
  try {
    await enterTrip(tab, S);
    const width = await tab.eval(`window.hostScreen.read().width`);
    expect(width === 'compact', `the page reads as a phone at 390 with touch (host.screen width: ${width})`);
    const listed = await tab.eval(`window.hostModules.navList().modules.map((m) => m.id)`);
    expect(!listed.includes('whiteboard'), `Whiteboard is not in the space's list on a phone (${listed.join(', ')})`);
    expect(listed.includes('todo'), `To-do (a phone module) is in the list on a phone (${listed.join(', ')})`);
    const tabs = await tab.eval(`[...document.querySelectorAll('#modules-menu [data-module]')].map((b) => b.dataset.module)`);
    expect(tabs.length > 0 && !tabs.includes('whiteboard'), `no Whiteboard tab on the bar (${tabs.join(', ')})`);
    const frameBefore = await tab.eval(`document.getElementById('page-overlay-frame')?.hidden !== false`);
    expect(frameBefore, 'no page is over the space before Whiteboard is asked for');
    // Reached from inside the space: its page over the space (where the card is), not the module on the canvas.
    const shownOk = await tab.eval(`window.hostModules.show('whiteboard')`);
    await sleep(300);
    const src = await tab.eval(`(() => { const f = document.getElementById('page-overlay-frame'); return f && !f.hidden ? f.getAttribute('src') : ''; })()`);
    expect(shownOk === true && /^\/modules\/whiteboard\?space=/.test(src), `showing Whiteboard on a phone opens its page over the space (${src || 'nothing'})`);
    const view = await tab.eval(`window.hostModules.shownView()`);
    expect(view !== 'whiteboard', `Whiteboard is never the view shown on a phone (${view})`);

    // Its page by a link: the card.
    const hash = `#ref=${encodeURIComponent(JSON.stringify({ ...REF, space: S.ctx.trip }))}`;
    await go(tab, `${S.base}/modules/whiteboard?space=${S.ctx.trip}&from=space&spaceName=Lisbon${hash}`);
    const has = await until(tab, `Boolean(document.querySelector('#module-main .sdk-bigger'))`, 10000);
    expect(has, 'a link to Whiteboard on a phone shows the card');
    if (has) {
      const card = await tab.eval(`(() => { const c = document.querySelector('#module-main .sdk-bigger'); return { title: c.querySelector('.sdk-empty-title').textContent, text: c.querySelector('.sdk-empty-text').textContent, actions: [...c.querySelectorAll('[data-action]')].map((b) => b.dataset.action + ':' + b.textContent.trim()), frame: !document.getElementById('module-frame') || document.getElementById('module-frame').hidden, share: typeof navigator.share === 'function', h: [...c.querySelectorAll('button')].map((b) => Math.round(b.getBoundingClientRect().height)), inside: c.getBoundingClientRect().right <= innerWidth + 0.5 }; })()`);
      expect(/whiteboard/i.test(card.title), `the card names the module (${card.title})`);
      expect(card.text === 'This opens best on a bigger screen. Open it on your computer.', `the card's words (${card.text})`);
      expect(card.frame, 'no module frame is shown under the card');
      expect(card.actions.includes('copy:Copy link'), `Copy link is offered (${card.actions.join(', ')})`);
      expect(card.actions.some((a) => a.startsWith('share:')) === card.share, `Share shows only where navigator.share exists (share: ${card.share}; ${card.actions.join(', ')})`);
      expect(!card.actions.some((a) => a.startsWith('send:')), 'Send to my computer is not offered while the server has no route for it');
      expect(card.h.every((h) => h >= 44), `each action is at least 44 px tall on a phone (${card.h.join(', ')})`);
      expect(card.inside, 'the card fits the phone\'s width');
      // Copy link: the module's address with its space and pointer, nothing of the page's handoff.
      await tab.click('#module-main .sdk-bigger [data-action="copy"]');
      await until(tab, `document.querySelector('.sdk-bigger-status').textContent !== ''`, 3000);
      const copied = await tab.eval(`(async () => { const s = document.querySelector('.sdk-bigger-status').textContent; const f = document.querySelector('.sdk-bigger-link'); let clip = ''; try { clip = await navigator.clipboard.readText(); } catch { clip = ''; } return { s, link: f ? f.value : clip }; })()`);
      const want = `${S.base}/modules/whiteboard?space=${S.ctx.trip}${hash}`;
      expect(copied.link === want, `Copy link gives the module's own address (${copied.link} vs ${want}; ${copied.s})`);
      if (shots) await shoot(tab, shots, 'light');
    }
  } finally { await tab.close(); }
}

// The card as a person sees it, for looking at (not compared): light in the tab already there, dark in a tab of its own, where
// navigator.share is stood in for so Share is drawn and pressed.
async function shoot(tab, shots, mode) {
  const shot = await tab.cdp.send('Page.captureScreenshot', { format: 'png' }, tab.sid);
  fs.writeFileSync(path.join(shots, `phone-desktop-card-390-${mode}.png`), Buffer.from(shot.data, 'base64'));
}
async function darkShot(browser, S, shots) {
  const tab = await openTab(browser, S, 390, 'dark');
  try {
    // A browser with the share sheet (headless Chromium has none): Share shows, and hands the link to it.
    await tab.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: 'navigator.share = async (d) => { window.__shared = d; };' }, tab.sid);
    await go(tab, `${S.base}/modules/whiteboard?space=${S.ctx.trip}`);
    await until(tab, `Boolean(document.querySelector('#module-main .sdk-bigger'))`, 10000);
    await sleep(300);
    if (shots) await shoot(tab, shots, 'dark');
    await tab.click('#module-main .sdk-bigger [data-action="share"]');
    const shared = await tab.eval(`window.__shared || null`);
    expect(shared && shared.url === `${S.base}/modules/whiteboard?space=${S.ctx.trip}`, `Share hands the module's address to the share sheet (${JSON.stringify(shared)})`);
  } finally { await tab.close(); }
}

async function onDesktop(browser, S) {
  const tab = await openTab(browser, S, 1280);
  try {
    await enterTrip(tab, S);
    const width = await tab.eval(`window.hostScreen.read().width`);
    expect(width === 'wide', `the page reads as wide at 1280 (${width})`);
    const listed = await tab.eval(`window.hostModules.navList().modules.map((m) => m.id)`);
    expect(listed.includes('whiteboard'), `at 1280 Whiteboard is in the list as before (${listed.join(', ')})`);
    await go(tab, `${S.base}/modules/whiteboard?space=${S.ctx.trip}`);
    const shown = await until(tab, `Boolean(document.getElementById('module-frame')) && !document.getElementById('module-frame').hidden`, 10000);
    expect(shown, 'at 1280 its page shows the module');
    expect(!(await tab.eval(`Boolean(document.querySelector('.sdk-bigger'))`)), 'at 1280 there is no card');
  } finally { await tab.close(); }
}

async function main() {
  const bin = findBrowser();
  if (!bin) { say('SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was checked.'); return 0; }
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-desktop-card-'));
  const shots = process.env.CHECK_SHOTS || '';
  let server = null; let browser = null;
  try {
    const boot = await bootSeeded('travel', dataDir, await freePort());
    server = boot.server;
    const S = { base: server.base, ctx: boot.ctx, cookies: boot.cookies, phoneModes: new Map() };
    const had = await adminCall(S, 'POST', '/api/modules/bundled/whiteboard/install');
    if (had.status >= 300 && !/already installed/.test(JSON.stringify(had.json))) throw new Error(`installing Whiteboard answered ${had.status}`);
    const on = await adminCall(S, 'PATCH', '/api/modules/whiteboard', { enabled: true });
    if (on.status >= 300) throw new Error(`turning Whiteboard on answered ${on.status}`);
    const all = await adminCall(S, 'GET', '/api/modules');
    for (const m of all.json.modules) S.phoneModes.set(m.id, m.phoneMode);
    expect(S.phoneModes.get('whiteboard') === 'desktop' && S.phoneModes.get('todo') === 'full', 'GET /api/modules says Whiteboard is desktop and To-do full');
    const here = await adminCall(S, 'GET', `/api/modules/for-space?space=${S.ctx.trip}`);
    expect(here.json.modules.some((m) => m.id === 'whiteboard'), 'Whiteboard is on in the trip');
    // The answers the pages read carry the same phoneMode, for a member as for the admin.
    const same = (list) => Array.isArray(list) && list.length > 0 && list.every((m) => typeof m.phoneMode === 'string' && m.phoneMode === S.phoneModes.get(m.id));
    for (const as of ['admin', 'mia']) {
      const forSpace = await adminCall(S, 'GET', `/api/modules/for-space?space=${S.ctx.trip}`, undefined, as);
      expect(same(forSpace.json && forSpace.json.modules), `GET /api/modules/for-space gives each module its phoneMode, as ${as} (${JSON.stringify((forSpace.json?.modules || []).map((m) => [m.id, m.phoneMode]))})`);
      expect(forSpace.json?.modules?.find((m) => m.id === 'whiteboard')?.phoneMode === 'desktop', `for-space says Whiteboard is desktop, as ${as}`);
      const nav = await adminCall(S, 'GET', '/api/modules/nav', undefined, as);
      expect(same(nav.json && nav.json.modules), `GET /api/modules/nav gives each module its phoneMode, as ${as} (${JSON.stringify((nav.json?.modules || []).map((m) => [m.id, m.phoneMode]))})`);
    }
    browser = await launch(bin);
    for (const [name, run] of [['on a phone', (b) => onPhone(b, S, shots)], ['on a desktop', (b) => onDesktop(b, S)], ['the dark card with Share', (b) => darkShot(b, S, shots)]]) {
      try { await run(browser); } catch (e) { failures.push(`${name}: ${String(e.message || e).slice(0, 300)}`); }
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
