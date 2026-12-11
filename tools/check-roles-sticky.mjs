#!/usr/bin/env node
/*
 * check-roles-sticky.mjs -- the Roles grid (Manage > Roles) on a phone, live in headless Chromium against a throwaway server.
 * The grid scrolls sideways at 390 and 360 wide; while it does, the first column stays where a person can read it:
 *   - once scrolled to the far end, the corner cell and every row's name sit at the grid's own left edge, sticky, on an opaque
 *     background (the cells that pass under it are hidden), with a hairline on its right edge;
 *   - a group's name (the full-width group row) stays in view too, instead of scrolling off with its cell;
 *   - the first column is a share of the width (words wrap), so at least two role columns show beside it;
 *   - nothing is drawn differently at 1280, where the grid does not scroll: the first column's cells hold their place.
 * Why: the first column used to take most of a phone's width and a group's name scrolled out of view, so a person could not
 * tell which row they were on. With no Chromium it says SKIPPED (set CHROME_PATH); that is not a pass.
 *
 *   node tools/check-roles-sticky.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stopBrowser } from './browser-launch.mjs';
import { findBrowser, launch, freePort, startServer, stopServer, Tab, sleep } from './shots.mjs';

const say = (...a) => console.log('check-roles-sticky:', ...a);
const failures = [];
const expect = (ok, text) => { if (!ok) failures.push(text); };

const bin = findBrowser();
if (!bin) { say('SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); process.exit(0); }

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roles-sticky-'));
let server = null;
let browser = null;
try {
  server = await startServer(dir, await freePort(), 'first', { AGENT_TOKENS: 'true' }); // the Agent column makes the grid wider
  const login = await fetch(server.base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', origin: server.base }, body: JSON.stringify({ login: 'admin', password: 'testpass1234' }) });
  if (login.status !== 200) throw new Error(`cannot sign in as admin: ${login.status}`);
  const cookies = login.headers.getSetCookie().map((c) => { const [nv] = c.split(';'); const i = nv.indexOf('='); return { name: nv.slice(0, i), value: nv.slice(i + 1) }; });
  browser = await launch(bin);
  for (const [width, mode] of [[390, 'dark'], [390, 'light'], [360, 'dark'], [1280, 'dark']]) {
    const tab = new Tab(browser.cdp, {});
    try {
      await tab.open(width, mode, false);
      for (const c of cookies) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
      await tab.cdp.send('Page.navigate', { url: server.base + '/admin#roles' }, tab.sid);
      await tab.waitFor('#roles-table tbody tr');
      await sleep(500);
      const m = await tab.eval(`(() => {
        const w = document.querySelector('#manage-content-roles .sdk-table-wrap');
        const wr = () => w.getBoundingClientRect();
        w.scrollLeft = w.scrollWidth;
        const corner = w.querySelector('thead th:first-child');
        const row = w.querySelector('tbody tr:not(.sdk-table-group) > th');
        const group = w.querySelector('.sdk-group-name');
        const rowBox = row.getBoundingClientRect();
        const roles = new Set([...w.querySelectorAll('tbody tr:not(.sdk-table-group) > td input')].filter((b) => { const r = b.getBoundingClientRect(); return r.left >= rowBox.right - 1 && r.right <= wr().right + 1; }).map((b) => b.dataset.role));
        const edge = (el) => getComputedStyle(el).boxShadow;
        return {
          scrolls: w.scrollWidth > w.clientWidth, scrolled: w.scrollLeft,
          corner: Math.round(corner.getBoundingClientRect().left - wr().left), row: Math.round(rowBox.left - wr().left),
          rowRight: Math.round(rowBox.right - wr().left), wrap: Math.round(w.clientWidth),
          pos: getComputedStyle(row).position, bg: getComputedStyle(row).backgroundColor, edge: edge(row), cornerPos: getComputedStyle(corner).position,
          group: group ? Math.round(group.getBoundingClientRect().left - wr().left) : null,
          groupShown: group ? group.getBoundingClientRect().right <= wr().right + 1 : false,
          roles: roles.size,
        };
      })()`);
      const at = `at ${width} (${mode})`;
      expect(m.pos === 'sticky' && m.cornerPos === 'sticky', `${at}: the first column is ${m.pos} (corner ${m.cornerPos}), not sticky`);
      expect(m.bg !== 'rgba(0, 0, 0, 0)' && m.bg !== 'transparent', `${at}: the first column has no background, so cells show through`);
      expect(m.group !== null && m.groupShown, `${at}: there is no group name to read`);
      if (width <= 640) {
        expect(m.scrolls && m.scrolled > 0, `${at}: the grid does not scroll sideways, so the test measured nothing`);
        expect(m.corner === 0 && m.row === 0, `${at}: scrolled ${m.scrolled}px, the corner is at ${m.corner} and a row's name at ${m.row}, not at the grid's left edge`);
        expect(m.group >= 0 && m.group < 40, `${at}: a group's name is ${m.group}px from the grid's left edge (scrolled out of view)`);
        expect(m.edge !== 'none', `${at}: the first column has no edge`);
        expect(m.rowRight <= m.wrap * 0.6, `${at}: the first column is ${m.rowRight}px of ${m.wrap}px, too wide to show the other columns`);
        expect(m.roles >= 2, `${at}: only ${m.roles} role column(s) show beside the first column`);
      } else {
        expect(!m.scrolls && m.edge === 'none', `${at}: the grid scrolls (${m.scrolls}) or the first column has an edge (${m.edge})`);
      }
    } finally { await tab.close(); }
  }
} catch (e) {
  failures.push(`could not run: ${e.stack || e}`);
} finally {
  if (browser) { browser.cdp.ws.close(); await stopBrowser(browser.child, browser.dir); }
  await stopServer(server);
  fs.rmSync(dir, { recursive: true, force: true });
}
if (failures.length) { for (const f of failures) console.error('FAIL', f); process.exit(1); }
say('ok: the Roles grid keeps its first column and the group names while it scrolls sideways');
