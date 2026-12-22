// check-drawer-settle.mjs: the phone drawer is laid out the moment it opens (GitHub #1577), measured in the running product
// (headless Chromium, the screenshot seed's space, a person on the space page at 390 px, a touch screen). The drawer's rows come from
// each workspace's faces and caret, which space.js measures (fitTabSides) only once they are drawn; before that each row wrapped onto two
// lines, so the drawer's foot and Sign out sat about 384 px lower in the first layout and jumped up a frame later, and a tap that
// landed in between (or a scroll made to bring the foot into view) hit whatever was there then, Sign out among them. Nothing a person
// can tap may move after the drawer opens. Measured here: the plus at the drawer's foot (New workspace; Leave was there until it went
// to the project card's menu, plan-left-nav-cards.md, "Phone") and Sign out are read in the press that opens the drawer, at every frame for
// the next 700 ms, and at 0, 50, 100, 300 and 600 ms; none may move more than 1 px from the first read, and the drawer's scroll height
// stays. Run twice: the drawer opened the first time, and again after it was closed (the measure is dropped while it is closed).
// Usage: node tools/check-drawer-settle.mjs. With no Chromium it says SKIPPED and exits 0 (a skip, never a pass).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findBrowser, launch, freePort, stopServer, bootSeeded, Tab, sleep, driveScreen } from './shots.mjs';

const say = (...a) => console.log('check-drawer-settle:', ...a);
const WIDTH = 390;
const TOLERANCE = 1;
const AT = [0, 50, 100, 300, 600];
const failures = [];

// In the page: press the menu button (or the closing press), then read the two buttons in the same task and on every frame.
const OPEN = (open) => `new Promise((resolve) => {
  const toggle = document.getElementById('nav-toggle');
  const read = () => {
    const top = (e) => (e && e.getClientRects().length ? Math.round(e.getBoundingClientRect().top * 10) / 10 : null);
    const nav = document.querySelector('nav.links');
    return { foot: top(document.getElementById('space-nav-add')), signOut: top(document.getElementById('account-sign-out')), scroll: nav ? nav.scrollHeight : null };
  };
  const t0 = performance.now();
  toggle.click();
  const rows = [{ t: 0, ...read() }];
  if (${open}) {
    const tick = () => {
      const t = performance.now() - t0;
      rows.push({ t, ...read() });
      if (t < 700) requestAnimationFrame(tick); else resolve(rows);
    };
    requestAnimationFrame(tick);
  } else resolve(rows);
})`;

function judge(label, rows) {
  const first = rows[0];
  if (first.foot === null || first.signOut === null) { failures.push(`${label}: the foot's plus or Sign out was not drawn when the drawer opened (${JSON.stringify(first)})`); return; }
  for (const at of AT) {
    const row = rows.find((r) => r.t >= at) || rows[rows.length - 1];
    for (const k of ['foot', 'signOut']) {
      if (row[k] === null || Math.abs(row[k] - first[k]) > TOLERANCE) failures.push(`${label}: ${k} was at ${first[k]} when the drawer opened and at ${row[k]} after ${Math.round(row.t)} ms`);
    }
    if (row.scroll !== first.scroll) failures.push(`${label}: the drawer was ${first.scroll} px tall when it opened and ${row.scroll} after ${Math.round(row.t)} ms`);
  }
  const moved = rows.filter((r) => Math.abs(r.foot - first.foot) > TOLERANCE || Math.abs(r.signOut - first.signOut) > TOLERANCE);
  if (moved.length) failures.push(`${label}: the foot's plus or Sign out moved on ${moved.length} of ${rows.length} reads (first at ${Math.round(moved[0].t)} ms: the plus ${moved[0].foot}, Sign out ${moved[0].signOut}; opened at ${first.foot} and ${first.signOut})`);
}

async function main() {
  const bin = findBrowser();
  if (!bin) { say('SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return 0; }
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'drawer-settle-'));
  let server = null; let browser = null; let tab = null;
  try {
    const boot = await bootSeeded('travel', dataDir, await freePort());
    server = boot.server;
    browser = await launch(bin);
    tab = new Tab(browser.cdp, boot.ctx);
    await tab.open(WIDTH, 'light', true);
    const settle = tab.settle.bind(tab); tab.settle = () => Promise.race([settle(), sleep(3000)]);
    const send = (m, p) => tab.cdp.send(m, p, tab.sid);
    await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: 844, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await driveScreen(tab, { as: 'mia', url: '/#join={trip}', wait: '[data-layout-tab][aria-label^="Working view,"]', space: true }, server.base, boot.cookies, boot.ctx);
    await sleep(800);
    for (const label of ['the first time it opens', 'opened again after it was closed']) {
      judge(label, await tab.eval(OPEN(true)));
      await sleep(200);
      await tab.eval(OPEN(false)); // the closing press
      await sleep(300);
    }
    say(`The foot's plus and Sign out read at ${AT.join(', ')} ms and on every frame for 700 ms, twice, at ${WIDTH} px wide`);
  } finally {
    try { if (tab) await tab.close(); } catch { /* best effort */ }
    try { if (browser) { browser.cdp.ws.close(); browser.child.kill(); fs.rmSync(browser.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } } catch { /* best effort */ }
    if (server) await stopServer(server);
    fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  if (failures.length) { for (const f of failures) say('FAIL', f); return 1; }
  say('ok');
  return 0;
}
process.exit(await main());
