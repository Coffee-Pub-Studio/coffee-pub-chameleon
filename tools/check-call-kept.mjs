#!/usr/bin/env node
// check-call-kept.mjs: opening another page while on a call never ends the call (plan-primary-nav.md, decision 2; GitHub #1929).
// Measured in the running product: headless Chromium, the screenshot seed, the call's client library replaced by
// tools/shots-livekit-stub.mjs (no call service, so sound and the microphone are not measured).
// On a call in a space, at 1280 and 390: Profile (from the account menu), Manage, Home and the Calendar mark me Away and keep the
// call; the browser's Back from each returns to the space with Away cleared, never out of the page; opening and closing a page
// leaves no step of Back behind; the logo in the bar works before the page over the call has loaded; a request in the bell for the
// space I am in, and an environment module's notice while Home shows, open without a page load.
// Usage: node tools/check-call-kept.mjs. With no Chromium it says SKIPPED and exits 0 (a skip, never a pass).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findBrowser, launch, freePort, stopServer, bootSeeded, Tab, sleep, driveScreen } from './shots.mjs';
import { waitForPage } from './lib/page-wait.mjs';

const say = (...a) => console.log('check-call-kept:', ...a);
const failures = [];
const FRAME = `document.getElementById('page-overlay-frame')`;
const LOADED = `!${FRAME}.hidden && ${FRAME}.contentDocument?.readyState === 'complete' && Boolean(${FRAME}.contentDocument.getElementById('page-bar-back') || ${FRAME}.contentDocument.querySelector('.page-bar button'))`;
// `same`: the page was never loaded again (a mark set once on the call); `call`: still on it (the phone reads Leave, a tile shows).
const STATE = `(() => ({
  same: window.__callKept === 1,
  call: Boolean(document.getElementById('hangup')?.classList.contains('danger')) && document.querySelectorAll('.tile').length > 0,
  away: Boolean(document.getElementById('away-toggle')?.classList.contains('off')),
  inSpace: document.body.classList.contains('in-space'),
  open: Boolean(${FRAME} && !${FRAME}.hidden),
  place: Boolean(document.getElementById('place-frame') && !document.getElementById('place-frame').hidden),
}))()`;
const IN_SPACE = { same: true, call: true, away: false, inSpace: true, open: false, place: false };
const PAGE_OVER = { ...IN_SPACE, away: true, open: true };
const HOME = { ...IN_SPACE, away: true, inSpace: false };
const PLACE = { ...HOME, place: true };

async function run(browser, S, size) {
  const tab = new Tab(browser.cdp, S.ctx);
  await tab.open(size, 'light', true);
  const settle = tab.settle.bind(tab); tab.settle = () => Promise.race([settle(), sleep(3000)]);
  const state = async () => JSON.stringify(await tab.eval(STATE).catch(() => 'the page was loading'));
  const step = async (what, want) => {
    const ok = await waitForPage(tab, state, { test: (v) => v === JSON.stringify(want), timeoutMs: 10000, soft: true }) === JSON.stringify(want);
    if (!ok) throw new Error(`${what}: ${await state()}, not ${JSON.stringify(want)}`);
  };
  // On the call and not Away yet, going there is asked (GitHub #1929; its words are check-call-move.mjs's): Go and be Away.
  const AWAY = `[...document.querySelectorAll('dialog.sdk-dialog-confirm[open] button')].find((b) => b.textContent === 'Go and be Away')`;
  const goAway = async (what) => { await waitForPage(tab, `Boolean(${AWAY})`, { what: `the question (${what})` }); await tab.eval(`(${AWAY}.click(), 0)`); };
  const ask = (type, detail) => tab.eval(`document.dispatchEvent(new CustomEvent(${JSON.stringify(type)}, { detail: ${JSON.stringify(detail || {})}, cancelable: true }))`);
  const history = () => tab.cdp.send('Page.getNavigationHistory', {}, tab.sid);
  const back = async () => { const h = await history(); await tab.cdp.send('Page.navigateToHistoryEntry', { entryId: h.entries[h.currentIndex - 1].id }, tab.sid); };
  const profile = async ({ asked = true } = {}) => {
    if (size > 640) { await tab.click('#whoami-img'); await tab.waitFor('.host-menu [role="menuitem"]', 'Profile'); await tab.click('.host-menu [role="menuitem"]', 'Profile'); }
    else await ask('app:open-profile'); // the phone menu's entry asks the same (brand.js, viewProfile)
    if (asked) await goAway('Profile');
    await waitForPage(tab, LOADED, { what: 'Profile over the call' });
  };
  try {
    await driveScreen(tab, { id: 'kept', as: 'admin', url: '/#join={trip}', wait: '[data-layout-tab][aria-label^="Working view,"]', call: true, steps: size > 640 ? [{ click: '#join-call' }] : [{ click: '#subnav-more' }, { sleep: 400 }, { click: '.sdk-bottom-sheet-tile', text: 'Call' }, { sleep: 400 }, { click: '#no-call-join' }] }, S.base, S.cookies, S.ctx);
    await waitForPage(tab, `document.querySelectorAll('.tile').length > 0`, { what: 'the call' });
    await tab.eval('window.__callKept = 1');
    await step('on the call', IN_SPACE);
    const depth = (await history()).currentIndex;

    await profile(); await step('Profile', PAGE_OVER);
    await back(); await step('the browser\'s Back from Profile', IN_SPACE);
    // An agent's ask pressed in the bell while Profile is open: the space page's bar is the one bar (GitHub #2191), pressed above the
    // page with the mouse; the space page opens the ask and the page over the call gives way (GitHub #2052).
    await profile(); await step('Profile for an ask', PAGE_OVER);
    const note = { id: 'n2', module: 'host', moduleName: 'Host', icon: 'bell', title: 'An ask waits', body: '', at: new Date().toISOString(), href: `/?agents=${S.ctx.trip}#ask-abc`, scope: 'environment', read: false };
    await tab.eval(`(() => { const w = window, f = w.fetch; w.__fetchWas = f; w.fetch = (u, o) => (String(u).endsWith('/api/notifications') ? Promise.resolve(new w.Response(${JSON.stringify(JSON.stringify({ notifications: [note], byModule: {}, unread: 1, asks: 0 }))}, { headers: { 'content-type': 'application/json' } })) : f(u, o)); return 0; })()`);
    if (await tab.eval(`${FRAME}.contentDocument.querySelector('.topbar').getClientRects().length`)) throw new Error('Profile over the call draws a top bar of its own');
    await tab.click('[aria-label^="Notifications"]');
    await tab.waitFor('.bell-notice[data-review]'); await tab.click('.bell-notice[data-review]');
    await tab.eval('(window.fetch = window.__fetchWas, 0)');
    await step('an ask pressed in Profile', IN_SPACE);
    await waitForPage(tab, `Boolean(document.querySelector('dialog[open] .sdk-dialog-close'))`, { what: 'the Agents view, opened by the ask' });
    await tab.eval(`(document.querySelector('dialog[open] .sdk-dialog-close').click(), 0)`);
    // Opened, and Back to the space in the top bar's Away entry (the page has no Back of its own beside it), twice: Back is where it was, not a step further each time.
    for (const n of [1, 2]) {
      await profile(); await step(`Profile again (${n})`, PAGE_OVER);
      if (await tab.eval(`[...${FRAME}.contentDocument.querySelectorAll('.page-bar button')].some((b) => /Back to/.test(b.textContent) && b.getClientRects().length > 0)`)) throw new Error('Profile has a Back link beside the Away entry');
      await tab.click('#call-away'); await tab.click('.host-menu [role="menuitem"]', 'Back to');
      await step(`Back in the Away entry (${n})`, IN_SPACE);
    }
    await waitForPage(tab, async () => (await history()).currentIndex, { test: (i) => i === depth, timeoutMs: 5000, what: `Back to be at step ${depth} again after closing Profile` });

    await ask('app:open-page', { href: '/admin', kind: 'manage' }); await goAway('Manage'); await waitForPage(tab, LOADED, { what: 'Manage over the call' }); await step('Manage', PAGE_OVER);
    await back(); await step('the browser\'s Back from Manage', IN_SPACE);
    await tab.eval(`(document.querySelector('.brand-home').click(), 0)`); await goAway('Home'); await step('Home', HOME);
    await profile({ asked: false }); await step('Profile over Home', { ...PAGE_OVER, inSpace: false });
    await back(); await step('Back from Profile over Home', HOME);
    if (await ask('app:notification', { module: 'calendar', scope: 'environment' })) throw new Error('an environment module\'s notice while Home shows is left to a page load');
    await step('an environment module\'s notice on Home', { ...PAGE_OVER, inSpace: false });
    await back(); await step('Back from that module', HOME);
    await back(); await step('the browser\'s Back from Home', IN_SPACE);
    // A project module's notice while Home shows: Home gives way and the module shows, the call kept (GitHub #2053).
    await tab.eval(`(document.querySelector('.brand-home').click(), 0)`); await goAway('Home again'); await step('Home again', HOME);
    if (await ask('app:notification', { module: 'calendar', scope: 'space', spaceId: S.ctx.trip })) throw new Error('a project module\'s notice is left to a page load');
    await step('a project module\'s notice on Home', IN_SPACE);
    await ask('app:open-page', { href: '/calendar', kind: 'destination' }); await goAway('the Calendar'); await step('the Calendar', PLACE);
    await back(); await step('the browser\'s Back from the Calendar', IN_SPACE);

    // The logo in the bar the moment a page opens over the space, before that page has loaded.
    await ask('app:open-profile'); await goAway('Profile, then the logo');
    await tab.click('.brand-home');
    await step('the logo in a page still loading', HOME);
    await back(); await step('and Back from there', IN_SPACE);

    // A request to enter this space, in the bell: its Set up opens here.
    if (size > 640) {
      const note = { id: 'n1', module: 'host', moduleName: 'Host', icon: 'bell', title: 'Request to enter', body: '', at: new Date().toISOString(), href: `/?setup=${S.ctx.trip}#members`, scope: 'environment', read: false };
      await tab.eval(`(() => { const f = window.fetch; window.fetch = (u, o) => (String(u).endsWith('/api/notifications') ? Promise.resolve(new Response(${JSON.stringify(JSON.stringify({ notifications: [note], byModule: {}, unread: 1, asks: 0 }))}, { headers: { 'content-type': 'application/json' } })) : f(u, o)); return 0; })()`);
      await tab.click('[aria-label^="Notifications"]');
      await tab.waitFor('.bell-notice', note.title); await tab.click('.bell-notice', note.title);
      await waitForPage(tab, `location.hash === '#members'`, { what: 'Set up on People' });
      await step('a request in the bell', IN_SPACE);
    }
  } catch (err) { failures.push(`${size}: ${err.message}`); } finally { await tab.close(); }
  say(size, 'done');
}

async function main() {
  const bin = findBrowser();
  if (!bin) { say('SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return 0; }
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'call-kept-data-'));
  let server = null; let browser = null;
  try {
    const boot = await bootSeeded('travel', dataDir, await freePort());
    server = boot.server;
    browser = await launch(bin);
    for (const size of [1280, 390]) await run(browser, { base: server.base, ctx: boot.ctx, cookies: boot.cookies }, size);
  } finally {
    try { if (browser) { browser.cdp.ws.close(); browser.child.kill(); fs.rmSync(browser.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } } catch { /* best effort */ }
    if (server) await stopServer(server);
    fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  if (failures.length) { for (const f of failures) say('FAIL', f); return 1; }
  say('ok');
  return 0;
}
process.exit(await main());
