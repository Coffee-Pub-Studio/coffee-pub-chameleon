#!/usr/bin/env node
/*
 * check-dashboard-presence.mjs -- who is on a project's Dashboard (documentation/api/api-modules.md, "Who is on which tab"), with two
 * people in a real browser against a throwaway seeded server (tools/shots.mjs; no LiveKit). The Dashboard is a place of its own
 * (`layout: 'dashboard'`), so:
 *   - someone on the Dashboard wears their face on the Dashboard's row in the left nav and on no workspace's row, in their own page and
 *     in the other person's; someone on a workspace is on that row only
 *   - moving either way moves the face in both pages, with no reload; the page's own face moves at once
 *   - the Dashboard's head shows the other person wherever they are in the project
 *   - a second page of one person's, left on a workspace, does not pull them off the Dashboard: the place said last counts
 *   - the row's faces open who is where, with the Dashboard as a heading, and no Bring everyone here (it is not a workspace)
 *   - the folded nav shows the count on the Dashboard's icon; in the phone's drawer the faces show and keep a thumb's target
 *   - Bring everyone here moves a person who is on the Dashboard with that workspace waiting behind it, and the mover too
 * PICTURES=<folder> also saves the card, light and dark. With no Chromium it says SKIPPED (set CHROME_PATH); that is not a pass.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bootSeeded, stopServer, freePort, findBrowser, launch, Tab, sleep } from './shots.mjs';
import { stopBrowser } from './browser-launch.mjs';

const bin = findBrowser();
if (!bin) {
  console.log('check-dashboard-presence: SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass.');
  process.exit(0);
}
let n = 0;
const same = (got, want, label) => { assert.deepEqual(got, want, label); n += 1; };

// tools/shots.mjs holds the clock, the timers and the streams still for pictures; this check needs them live (as check-bring-everyone).
const LIVE_AGAIN = `(() => {
  if (Object.getPrototypeOf(window.Date) !== Function.prototype) window.Date = Object.getPrototypeOf(window.Date);
  const si = window.setInterval; window.setTimeout = function (fn, d, ...a) { if (typeof fn !== 'function') return 0; const id = si(() => { clearInterval(id); fn(...a); }, d || 0); return id; };
  if (window.EventSource && Object.getPrototypeOf(window.EventSource) !== EventTarget) window.EventSource = Object.getPrototypeOf(window.EventSource);
})()`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-dashboard-presence-'));
let seeded;
let browser;
try {
  seeded = await bootSeeded('travel', dataDir, await freePort());
  const { server, ctx, cookies } = seeded;
  browser = await launch(bin);
  const open = async (as, { width = 1280, mode = 'light' } = {}) => {
    const tab = new Tab(browser.cdp, ctx);
    await tab.open(width, mode);
    for (const c of cookies[as]) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
    await tab.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: LIVE_AGAIN }, tab.sid);
    await tab.cdp.send('Page.navigate', { url: `${server.base}/#join=${ctx.trip}&dashboard` }, tab.sid);
    if (width > 600) await tab.waitFor('#space-dashboard-row[aria-current=page]');
    return tab;
  };
  // The rows that wear faces, each as "<place>: <who>", from the button's own words ("On Dashboard: you, Mia").
  const ROWS = `[...document.querySelectorAll('#layout-tabs > .layout-tab-side:not([hidden])')].map((s) => s.getAttribute('aria-label') + ' #' + s.querySelectorAll('.sdk-avatar').length)`;
  const rows = async (tab, want, label) => {
    let got = null;
    for (let i = 0; i < 80; i += 1) {
      got = await tab.eval(ROWS);
      if (JSON.stringify(got) === JSON.stringify(want)) break;
      await sleep(100);
    }
    same(got, want, label);
  };
  const WORK = '#layout-tabs > [data-layout-tab][aria-label^="Working view"]';
  const DASH = '#space-dashboard-row';

  const admin = await open('admin');
  const me = await admin.eval('fetch("/api/me").then((r) => r.json()).then((d) => (d.user || d).displayName)');
  await rows(admin, ['On Dashboard: you #1'], 'entering onto the Dashboard: my face is on its row, on no workspace');
  const mia = await open('mia');
  const her = await mia.eval('fetch("/api/me").then((r) => r.json()).then((d) => (d.user || d).displayName)');
  assert.ok(me && her && me !== her, `two people (${me}, ${her})`);
  await rows(mia, [`On Dashboard: you, ${me} #2`], 'the second person sees both on the Dashboard');
  await rows(admin, [`On Dashboard: you, ${her} #2`], 'and so does the first, with no reload');

  // One goes to a workspace: on that row only, in both pages.
  await mia.click(WORK);
  same(await mia.eval(ROWS), [`On Dashboard: ${me} #1`, 'On Working view: you #1'], 'my own face moves at once');
  await rows(admin, ['On Dashboard: you #1', `On Working view: ${her} #1`], 'the other page follows, live: each on their own row only');
  // The Dashboard's head shows her too, on a workspace or not.
  const headed = () => admin.eval(`/\\b1 here\\b/.test(document.querySelector('#space-dashboard .sdk-dash')?.innerText || '') && document.querySelectorAll('#space-dashboard .sdk-dash .sdk-avatar').length > 0`);
  for (let i = 0; i < 50 && !(await headed()); i += 1) await sleep(100);
  same(await headed(), true, 'the Dashboard\'s head shows who else is in the project');

  if (process.env.PICTURES) {
    for (const mode of ['light', 'dark']) {
      await admin.switchMode(mode);
      await sleep(600);
      const { x, y, w, h } = await admin.rect('#space-nav');
      for (const [name, clip] of [['page', undefined], ['card', { x, y, width: w + 420, height: Math.min(h, 460), scale: 1 }]]) {
        const { data } = await admin.cdp.send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) }, admin.sid);
        fs.writeFileSync(path.join(process.env.PICTURES, `dashpresence-built-${name}-1280-${mode}.png`), Buffer.from(data, 'base64'));
      }
    }
    await admin.switchMode('light');
  }

  // Back to the Dashboard, by its row; and the first person to the workspace.
  await mia.click(DASH);
  same(await mia.eval(ROWS), [`On Dashboard: you, ${me} #2`], 'back on the Dashboard: my face leaves the workspace at once');
  await rows(admin, [`On Dashboard: you, ${her} #2`], 'and in the other page');
  await admin.click(WORK);
  await rows(mia, [`On Dashboard: you #1`, `On Working view: ${me} #1`], 'the first person moves the other way');

  // Who is where, from the row's faces: the Dashboard is named, and there is nothing to bring anyone to.
  await admin.click('#layout-tabs > [data-tab-side="dashboard"]');
  await admin.waitFor('.host-menu:not(.host-menu-inline) .host-menu-item');
  const menu = await admin.eval(`document.querySelector('.host-menu:not(.host-menu-inline)').innerText`);
  assert.match(menu, /Dashboard/i); n += 1;
  assert.match(menu, new RegExp(her)); n += 1;
  assert.doesNotMatch(menu, /Bring everyone here|Elsewhere/i); n += 1;
  await admin.key('Escape');

  // A second page of hers, on a workspace, then the first page said last: she is where she went last, and there alone.
  const mia2 = await open('mia');
  await mia2.click(WORK);
  await rows(admin, [`On Working view: you, ${her} #2`], 'her second page\'s workspace is the place said last');
  await mia.click(WORK);
  await sleep(500);
  await mia.click(DASH);
  await rows(admin, [`On Dashboard: ${her} #1`, 'On Working view: you #1'], 'her first page goes to the Dashboard: there alone, though the second page still shows the workspace');
  await mia2.close();
  await rows(admin, [`On Dashboard: ${her} #1`, 'On Working view: you #1'], 'and still when that page closes');

  // The two rows' faces end in one line down the card, though only the workspace's row has a menu button after them.
  const ENDS = `[...document.querySelectorAll('#layout-tabs > .layout-tab-side:not([hidden])')].map((s) => Math.round(s.getBoundingClientRect().right))`;
  const ends = await admin.eval(ENDS);
  same([ends.length, Math.abs(ends[0] - ends[1]) <= 1], [2, true], `the faces line up (${ends})`);

  // Folded: the count sits on the Dashboard's icon.
  await admin.click('.space-nav-fold');
  await admin.waitFor('.space-nav.space-nav-folded');
  // The badge sits on the Dashboard's icon exactly where a workspace's sits on its own.
  const badges = await admin.eval(`[...document.querySelectorAll('#layout-tabs > .layout-tab-side:not([hidden])')].map((s) => { const r = s.getBoundingClientRect(); const b = s.previousElementSibling.getBoundingClientRect(); return [getComputedStyle(s, '::after').content, r.width, Math.round(r.left - b.left), Math.round(r.top - b.top)]; })`);
  same([badges.length, badges[0][0], badges[0][1]], [2, '"1"', 16], 'folded: the count 1 on the Dashboard\'s icon');
  same(badges[0], badges[1], `folded: placed as a workspace's count (${JSON.stringify(badges)})`);
  await admin.click('.space-nav-fold');
  await admin.waitFor('.space-nav:not(.space-nav-folded)');

  // Bring everyone here: she is on the Dashboard with that workspace behind it, so she is asked and moved, not passed over.
  await admin.click(DASH);
  await rows(mia, [`On Dashboard: you, ${me} #2`], 'both on the Dashboard');
  await admin.hover(WORK);
  await admin.click(`${WORK} ~ .layout-tab-menu`);
  await admin.click('.host-menu [role=menuitem]', 'Bring everyone here');
  await rows(admin, [`On Dashboard: ${her} #1`, 'On Working view: you #1'], 'the mover goes at once, off the Dashboard');
  let toast = '';
  for (let i = 0; i < 40 && !/is bringing everyone/.test(toast); i += 1) { toast = await mia.eval(`(document.getElementById('toast-layer')?.innerText || '').replace(/\\s+/g, ' ')`); await sleep(100); }
  assert.match(toast, /is bringing everyone to Working view/, 'the person on the Dashboard is warned, though that workspace waits behind it'); n += 1;
  await rows(mia, [`On Working view: you, ${me} #2`], 'the other is moved from the Dashboard too');

  // A phone's drawer: the same row, the same faces, 44px for a thumb.
  await mia.click(DASH);
  const phone = await open('sam', { width: 390 });
  const NAV = '#nav-toggle';
  await phone.click(NAV);
  await phone.waitFor('#space-nav.space-nav-drawer #space-dashboard-row');
  const third = await phone.eval('fetch("/api/me").then((r) => r.json()).then((d) => (d.user || d).displayName)');
  assert.ok(third); n += 1;
  await rows(phone, [`On Dashboard: you, ${her} #2`, `On Working view: ${me} #1`], 'the phone\'s drawer: each on their own row');
  same(await phone.eval(`(() => { const r = document.querySelector('#layout-tabs > [data-tab-side="dashboard"]').getBoundingClientRect(); return [r.width >= 44, r.height >= 44, r.right <= innerWidth]; })()`), [true, true, true], 'a thumb\'s target, inside the screen');
  const phoneEnds = await phone.eval(ENDS);
  same([phoneEnds.length, Math.abs(phoneEnds[0] - phoneEnds[1]) <= 1], [2, true], `and in the drawer (${phoneEnds})`);
  console.log(`check-dashboard-presence: OK (${n} checks)`);
} finally {
  if (browser) await stopBrowser(browser.child, browser.dir);
  if (seeded) await stopServer(seeded.server);
  fs.rmSync(dataDir, { recursive: true, force: true });
}
process.exit(0);
