#!/usr/bin/env node
/*
 * check-restore-layout.mjs -- Workspaces, step 6 (documentation/plans/plan-workspaces.md, "First visit and restore"), in a
 * real browser against a throwaway seeded server (tools/shots.mjs; no LiveKit). Covers what a space opens on:
 *   - a first visit with no remembered layout opens the first tab in the bar, and writes nothing (plan-settings-cleanup.md, decision 12)
 *   - remembering is off by default (decision 13): a change writes nothing and a reload opens the first tab again; once the
 *     person turns it on (PUT .../remember-last), a change is written (PUT .../last-layout), a reload opens it, and the restore writes nothing
 *   - the person's own last layout wins over the first tab; someone with none still gets the first tab
 *   - a last layout the owner hid, or a saved layout that was deleted, falls back quietly to the first tab
 *   - a guest has no tabs and no remembered tab: the first shared workspace shown; nothing written
 *   - nothing chosen is nothing remembered (Thomas, 2026-11-19): a workspace of one's own with an empty area shows it with
 *     the chooser on every visit until the person puts a module in; then their own arrangement wins, even after they close it
 *     (a blank canvas, not the area again). A shared workspace (a template's Workspace) is locked
 *     (plan-shared-workspaces.md, step 4): no area and no chooser there
 *   - the left nav (plan-left-nav-layout.md, step 4): its rows are layoutTabs() in order, a row press shows that workspace
 *     and writes the last layout, the status strip and the work area start at its right edge; Home and a guest have none
 *     (an aside has none either: check-nav reads that from the source, since an aside needs a call and no LiveKit runs here)
 *   - the left nav folds (plan-left-nav-layout.md, step 5): with no choice kept it starts folded at 1000px and open at 1280px
 *     and follows the window across 1200px, writing nothing; a press (pointer or keyboard) writes app.spaceNav once, keeps
 *     the keyboard on the button, gives the canvas the width, and wins at both widths, after a reload and in another space
 *   - the phone drawer (plan-left-nav-layout.md, step 6): at 390px the menu button names the space and opens the same nav,
 *     your places first and focused, then the project's card (no switcher), Leave in it (not the tab bar), never folded and never writing the fold key; a workspace
 *     picked there is shown, written once as the last layout (a reload keeps it), the tab bar stays the space's own (phoneBarRows, GitHub #2362), and the
 *     drawer closes with the keyboard on the menu button; Escape closes it
 *   - no module rows in the left nav (Thomas, 2026-12-04), wide, folded and in the drawer, with the Workspace shown and with a
 *     one-module workspace (the Calendar) shown: the nav lists the project's card, the workspaces and the foot (fold, plus, Set up or Leave) only
 *   - the projects as cards (plan-left-nav-cards.md, step 3): in a project All projects (it opens the cards and the deck in place;
 *     Escape closes it), the project's cover card with aria-current, its workspaces and its menu (Leave) inside it, the same padding on
 *     both sides, no switcher; folded, its mark centred; on Home All projects selected, the cards and the deck, its first row shown at
 *     rest, the row under the pointer shown alone (the rows above it unmoved, the rows after it pushed down) and stacked again on leaving
 * The pure order (firstVisitLayout with `last`, firstVisitShape with what was placed) runs in-process first. With no Chromium it says SKIPPED (set CHROME_PATH);
 * that is not a pass.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// The top bar's row wider than a phone: the --topbar-h token in the shared stylesheet (its first rule, :root; a phone's is 44px).
const TOPBAR_H = Number((fs.readFileSync(path.join(ROOT, 'public/sdk/system.css'), 'utf8').match(/--topbar-h: (\d+)px;/) || [])[1]);
if (!TOPBAR_H) throw new Error('check-restore-layout: no --topbar-h in public/sdk/system.css');
let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};

let layoutTabs = null;
let moduleRows = null;
// --- the order, in-process ----------------------------------------------------------------------------------------
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-restore-layout-'));
  fs.copyFileSync(path.join(ROOT, 'public/opens-with.js'), path.join(dir, 'opens-with.mjs'));
  fs.copyFileSync(path.join(ROOT, 'public/layout-ids.js'), path.join(dir, 'layout-ids.js')); // the Workspace's id and the saved layout's form, imported from beside opens-with
  const { firstVisitLayout, firstVisitShape } = await import(pathToFileURL(path.join(dir, 'opens-with.mjs')).href);
  fs.copyFileSync(path.join(ROOT, 'public/space-people.js'), path.join(dir, 'space-people.js')); // primary-nav imports FACE_MAX from beside it
  fs.copyFileSync(path.join(ROOT, 'public/primary-nav.js'), path.join(dir, 'primary-nav.mjs'));
  ({ layoutTabs, moduleRows } = await import(pathToFileURL(path.join(dir, 'primary-nav.mjs')).href)); // the left nav's rows and the tab bar's, held against the page
  fs.rmSync(dir, { recursive: true, force: true });
  const fv = (layout) => ({ layout, shape: null });
  const cases = [
    ['no last: the owner\'s default', firstVisitLayout({ firstVisit: fv('calendar') }), 'calendar'],
    ['a last layout beats the owner\'s default', firstVisitLayout({ firstVisit: fv('conference'), last: 'calendar' }), 'calendar'],
    ['a last shared workspace keeps it over the owner\'s default', firstVisitLayout({ firstVisit: fv('calendar'), last: 'labc123' }), 'labc123'],
    ['a workspace of one\'s own as last', firstVisitLayout({ firstVisit: fv('calendar'), last: 'wabc123' }), 'wabc123'],
    ['a guest has no last, and no tab of a module\'s: none (the page opens the first shared one)', firstVisitLayout({ firstVisit: fv('calendar'), guest: true, last: 'maps' }), null],
    ['a guest follows a shared default', firstVisitLayout({ firstVisit: fv('labc123'), guest: true, last: 'maps' }), 'labc123'],
    ['nothing resolved: none (the page opens the first tab)', firstVisitLayout({}), null],
  ];
  for (const [label, got, want] of cases) await test(label, () => assert.equal(got, want));
  // The template's layout (plan-layout-picker.md, step 3; Thomas, 2026-11-19): it comes back until something is chosen.
  const empty = { shape: 'one', areas: [null] };
  const education = { shape: 'tall-split', areas: ['whiteboard', 'goals', 'documents'] };
  const shapes = [
    ['Default, a first visit: the empty area', firstVisitShape({ shape: empty }), empty],
    ['Default, back with nothing chosen (the chat alone remembered): the empty area again', firstVisitShape({ shape: empty, remembered: ['chat'] }), empty],
    ['Default, a module chosen: their own arrangement', firstVisitShape({ shape: empty, remembered: ['whiteboard'], placed: true }), null],
    ['Default, the chosen module closed again: their own (blank) arrangement, not the area', firstVisitShape({ shape: empty, remembered: ['chat'], placed: true }), null],
    ['a guest: the empty area every time', firstVisitShape({ shape: empty, remembered: ['whiteboard'], placed: true, guest: true }), empty],
    ['Education, a first visit: its shape', firstVisitShape({ shape: education }), education],
    ['Education, back after the first visit placed its modules: their own arrangement', firstVisitShape({ shape: education, remembered: ['whiteboard', 'goals', 'documents'], placed: true }), null],
  ];
  for (const [label, got, want] of shapes) await test(label, () => assert.deepEqual(got, want));
}

const { bootSeeded, stopServer, freePort, findBrowser, launch, Tab, sleep } = await import('./shots.mjs');
const bin = findBrowser();
if (!bin) {
  console.log(`check-restore-layout: SKIPPED the browser part. No Chromium found (set CHROME_PATH). This is not a pass; ${n} in-process checks ran.`);
  process.exit(failed ? 1 : 0);
}

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-restore-layout-data-'));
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
  const api = async (as, method, url, body) => {
    const r = await fetch(server.base + url, { method, headers: { cookie: cookieOf(as), 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    let json = null; try { json = await r.json(); } catch { /* none */ }
    return { status: r.status, json };
  };
  const layoutsAs = async (as) => (await api(as, 'GET', `/api/spaces/${ctx.trip}/layouts`)).json;
  // Every PUT .../last-layout the page makes is kept in window.__puts, from the first script on.
  const HOOK = `(() => { window.__puts = []; const f = window.fetch; window.fetch = function (u, o) { if (String(u).includes('/last-layout')) window.__puts.push({ url: String(u), method: (o && o.method) || 'GET', body: o && o.body }); return f.apply(this, arguments); }; })()`;
  const open = async (url, as, width = 1280) => {
    const tab = new Tab(browser.cdp, ctx);
    await tab.open(width, 'light');
    tabs.push(tab);
    if (as) for (const c of cookies[as]) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
    await tab.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK }, tab.sid);
    await tab.cdp.send('Page.navigate', { url: server.base + url }, tab.sid);
    return tab;
  };
  // Entering lands on the Dashboard (plan-project-dashboard.md, decision 2): its row is the one current, the canvas is not drawn, and the
  // workspace the visit opens on waits behind it (#canvas[data-workspace], what Continue and a row bring back). `on`: the workspace it lands on instead, the
  // person's own remembered one or what the space opens on ("What a project opens with"; check-opens-on-page holds which).
  const landed = async (tab, on = null) => {
    if (on) await tab.waitFor(`#canvas[data-workspace="${on}"]`); // a slow reload is still drawing
    const d = await tab.eval(`({ dash: !document.getElementById('space-dashboard').hidden, row: document.getElementById('space-dashboard-row')?.getAttribute('aria-current') || '', rows: document.querySelectorAll('#layout-tabs [data-layout-tab][aria-current]').length, canvas: getComputedStyle(document.getElementById('canvas')).display })`);
    // A phone's rows are drawn when its drawer opens, so there the canvas says it.
    if (on) assert.deepEqual([d.dash, d.row, d.rows <= 1, await shown(tab)], [false, '', true, on], `entering lands on ${on}`);
    else assert.deepEqual(d, { dash: true, row: 'page', rows: 0, canvas: 'none' }, 'entering lands on the Dashboard');
  };
  const enter = async (as, on = null) => {
    const tab = await open(`/#join=${ctx.trip}`, as, 1440); // the left nav's list holds every tab (it scrolls; nothing folds)
    await tab.waitFor('#layout-tabs [data-layout-tab]');
    await sleep(1500); // the restored tab is pressed once the layouts are read
    await landed(tab, on);
    return tab;
  };
  const reload = async (tab, on = null) => {
    await tab.cdp.send('Page.reload', {}, tab.sid);
    await tab.waitFor('#layout-tabs [data-layout-tab]');
    await sleep(1500);
    await landed(tab, on);
  };
  // The left nav holds no module rows (Thomas, 2026-12-04): no module row or group, and what is in the workspaces' list is only the
  // Dashboard's row first (plan-project-dashboard.md, step 5) and the workspaces (their rows, faces, chevrons and the note), and
  // nothing after them; shown or folded, the Workspace or the Calendar.
  const noModuleRows = async (tab, why) => {
    const got = await tab.eval(`(() => { const nav = document.getElementById('space-nav'); const own = [...document.querySelectorAll('#space-nav #layout-tabs > *')].filter((e) => !e.matches('[data-layout-tab], .layout-tab-side, .layout-tab-menu, #layout-favorites-note') && !(e.matches('#space-dashboard-row[data-dashboard]') && e === e.parentElement.firstElementChild)).map((e) => e.className || e.tagName);
      return { rows: nav.querySelectorAll('[data-nav-module], .space-nav-module, .space-nav-modules').length, own, list: [...nav.querySelector('.space-nav-list').children].map((e) => e.id || e.className) }; })()`);
    assert.deepEqual([got.rows, got.own], [0, []], `${why}: no module row in the nav (${JSON.stringify(got)})`);
    assert.deepEqual(got.list, ['layout-tabs'], `${why}: the list is the workspaces alone, no New workspace row (${got.list.join(', ')})`);
  };
  // The workspace on the canvas: the row current, else the one waiting behind the Dashboard.
  const shown = (tab) => tab.eval(`document.querySelector('#layout-tabs [data-layout-tab][aria-current=page]')?.dataset.layoutTab || document.getElementById('canvas').dataset.workspace || null`);
  const puts = (tab) => tab.eval(`window.__puts.length`);
  const asAdmin = (body) => api('admin', 'PATCH', `/api/spaces/${ctx.trip}`, body);
  // The owner's order with the Conference first (it opens first, decision 12) and `hide` as given (the Conference never hidden).
  const conferenceFirst = async (hide) => {
    const t = (await layoutsAs('admin')).tabs;
    return asAdmin({ tabs: { order: ['conference', ...t.order.filter((x) => x !== 'conference')], hide: (hide ?? t.hide ?? []).filter((x) => x !== 'conference') } });
  };

  await test('first visit: the first tab in the bar opens, and nothing is written', async () => {
    assert.equal((await conferenceFirst()).status, 200);
    assert.equal((await layoutsAs('mia')).rememberLast, false, 'remembering is off by default');
    assert.equal((await layoutsAs('mia')).last, undefined, 'mia has no last layout yet');
    const tab = await enter('mia');
    assert.equal(await shown(tab), 'conference');
    assert.equal(await puts(tab), 0, 'no write on a first visit');
    assert.equal((await layoutsAs('mia')).last, undefined, 'still none on the server');
  });

  await test('remembering off: a change writes nothing, and a reload opens the first tab again', async () => {
    const tab = await enter('mia');
    await tab.click('#layout-tab-calendar, [data-layout-tab=calendar]');
    await sleep(800);
    assert.equal(await shown(tab), 'calendar');
    assert.equal(await puts(tab), 0, 'no write while remembering is off');
    assert.equal((await layoutsAs('mia')).last, undefined, 'nothing on the server');
    await reload(tab);
    assert.equal(await shown(tab), 'conference', 'the first tab again');
  });

  await test('a change is written; a reload opens it and the restore writes nothing', async () => {
    assert.equal((await api('mia', 'PUT', `/api/spaces/${ctx.trip}/remember-last`, { remember: true })).status, 200, 'mia turns remembering on');
    const tab = await enter('mia');
    await tab.click('#layout-tab-calendar, [data-layout-tab=calendar]');
    await sleep(800);
    assert.equal(await shown(tab), 'calendar');
    assert.equal(await puts(tab), 1, 'one write for the press');
    assert.equal((await layoutsAs('mia')).last, 'calendar');
    await reload(tab, 'calendar');
    assert.equal(await shown(tab), 'calendar', 'the last layout, over the first tab (conference)');
    assert.equal(await puts(tab), 0, 'no write on restore');
    const ws = (await layoutsAs('mia')).shared.find((l) => l.name === 'Working view').id;
    await tab.click(`[data-layout-tab=${ws}]`);
    await sleep(600);
    assert.equal((await layoutsAs('mia')).last, ws, 'to the shared Workspace is a change too');
    await reload(tab, ws);
    assert.equal(await shown(tab), ws, 'a last shared workspace is not pushed to the first tab');
    assert.equal(await puts(tab), 0);
  });

  await test('the first tab: someone with no last layout still gets it; another person\'s last does not reach them', async () => {
    assert.equal((await layoutsAs('sam')).last, undefined);
    const tab = await enter('sam');
    assert.equal(await shown(tab), 'conference');
    assert.equal(await puts(tab), 0);
  });

  await test('a last layout the owner hid falls back quietly to the first tab', async () => {
    assert.equal((await api('mia', 'PUT', `/api/spaces/${ctx.trip}/last-layout`, { layout: 'calendar' })).status, 200);
    const hideBefore = (await layoutsAs('admin')).tabs.hide || [];
    assert.equal((await conferenceFirst([...hideBefore, 'calendar'])).status, 200);
    assert.equal((await layoutsAs('mia')).last, undefined, 'the server no longer answers it');
    const tab = await enter('mia');
    assert.equal(await shown(tab), 'conference', 'the first tab');
    assert.equal(await puts(tab), 0);
    const error = await tab.eval(`!document.getElementById('join-error')?.hidden`);
    assert.equal(error, false, 'no error said');
    assert.equal((await conferenceFirst(hideBefore)).status, 200);
  });

  await test('a workspace of her own (plan-workspaces.md, decisions 39 and 49) opens as last, with its own arrangement; deleted, the first tab comes back quietly', async () => {
    const made = await api('mia', 'POST', `/api/spaces/${ctx.trip}/workspaces`, { name: 'Mine' });
    assert.equal(made.status, 201, JSON.stringify(made.json));
    const id = made.json.workspace.id;
    assert.equal((await api('mia', 'PUT', `/api/spaces/${ctx.trip}/workspaces/${id}/arrangement`, { arrangement: { open: ['budget'], placed: true, mode: 'panel', modules: { budget: { mode: 'dock', dockW: 360 } } } })).status, 200, 'its own arrangement');
    assert.equal((await api('mia', 'PUT', `/api/spaces/${ctx.trip}/last-layout`, { layout: id })).status, 200);
    const tab = await enter('mia', id);
    assert.equal(await shown(tab), id, 'her workspace is opened as last');
    assert.deepEqual(await tab.eval(`[...document.querySelectorAll('.module-docked[data-module]')].map((s) => s.dataset.module)`), ['budget'], 'with its own arrangement');
    assert.equal(await puts(tab), 0);
    assert.equal((await api('mia', 'DELETE', `/api/spaces/${ctx.trip}/workspaces/${id}`)).status, 204, 'deleted');
    assert.equal((await layoutsAs('mia')).last, undefined, 'the server passes it over');
    const again = await enter('mia');
    assert.equal(await shown(again), 'conference', 'the first tab');
    assert.equal(await puts(again), 0);
  });

  await test('nothing chosen is nothing remembered: a workspace of one\'s own with an empty area shows it until a module is put in; after that, the person\'s own. A shared one is locked: no area, no chooser', async () => {
    const made = await api('admin', 'POST', '/api/spaces', { name: 'Plain', template: 'games' });
    assert.equal(made.status, 200, JSON.stringify(made.json));
    const plain = made.json.space.id;
    // A shared workspace with an empty area (the Games template's own is the Working view now, with its modules in it, so this one is made
    // here, as a person with the right does; plan-shared-workspaces.md, step 6). It is locked (step 4): nothing is added there, so its
    // empty area is not drawn and offers no chooser, for the admin too.
    const madeShared = await api('admin', 'POST', `/api/spaces/${plain}/layouts`, { name: 'Empty', shared: true, shape: 'one', areas: [null] });
    assert.equal(madeShared.status, 201, JSON.stringify(madeShared.json));
    const shared = madeShared.json.layout.id;
    const mine = await api('admin', 'POST', `/api/spaces/${plain}/workspaces`, { name: 'Mine', shape: { shape: 'one', areas: [null] } });
    assert.equal(mine.status, 201, JSON.stringify(mine.json));
    const ws = mine.json.workspace.id;
    const state = (tab) => tab.eval(`({ areas: document.querySelectorAll('.module-area').length, choices: document.querySelectorAll('.module-area .host-menu-item').length, modules: [...document.querySelectorAll('.module-docked[data-module]')].map((s) => s.dataset.module).filter((id) => id !== 'chat' && id !== 'conference'), placed: await new Promise((r) => setTimeout(r, 900)).then(() => fetch(${JSON.stringify(`/api/spaces/${plain}/workspaces`)})).then((r) => r.json()).then((a) => (a.workspaces || []).find((w) => w.id === ${JSON.stringify(ws)})?.arrangement?.placed === true) })`);
    const toTab = async (t, id) => {
      await t.waitFor('#layout-tabs [data-layout-tab]');
      await sleep(1500);
      if (await shown(t) !== id) { await t.click(`[data-layout-tab=${id}]`); await sleep(800); }
    };
    const tab = await open(`/#join=${plain}`, 'admin', 1440);
    await toTab(tab, shared);
    let s = await state(tab);
    assert.deepEqual([s.areas, s.choices, s.modules], [0, 0, []], 'the shared workspace is locked: no empty area, no chooser');
    await toTab(tab, ws);
    s = await state(tab);
    assert.equal(s.areas, 1, 'one\'s own, a first visit: one empty area');
    assert.ok(s.choices > 0, 'with the chooser');
    assert.deepEqual(s.modules, [], 'and nothing else on the canvas');
    await reload(tab, 'conference'); // a Gaming space opens on the Conference
    await toTab(tab, ws);
    s = await state(tab);
    assert.deepEqual([s.areas, s.modules, s.placed], [1, [], false], 'back with nothing chosen: the empty area and its chooser again');
    await tab.eval(`document.querySelector('.module-area .host-menu-item').click()`);
    await sleep(1200);
    s = await state(tab);
    assert.equal(s.areas, 0, 'the chosen module takes the area');
    assert.equal(s.modules.length, 1);
    assert.equal(s.placed, true, 'remembered as a choice');
    const chosen = s.modules[0];
    await reload(tab, 'conference'); // a Gaming space opens on the Conference
    await toTab(tab, ws);
    s = await state(tab);
    assert.deepEqual([s.areas, s.modules], [0, [chosen]], 'after a reload: the chosen module, no chooser');
    await tab.eval(`document.querySelector('.module-docked[data-module=${JSON.stringify(chosen)}] .mf-close-btn').click()`);
    await sleep(800);
    await reload(tab, 'conference'); // a Gaming space opens on the Conference
    await toTab(tab, ws);
    s = await state(tab);
    assert.deepEqual([s.areas, s.modules], [0, []], 'closed again: their own arrangement, a blank canvas, not the area');
  });

  await test('the left nav (plan-left-nav-layout.md, step 4): its rows are layoutTabs() in order, a row press shows that workspace and writes the last layout, the strip and the work area start at its right edge; in a project All projects and the project\'s card; on Home the same column holds your places and the cards (Model 6; plan-left-nav-cards.md)', async () => {
    const made = await api('mia', 'POST', `/api/spaces/${ctx.trip}/workspaces`, { name: 'Nav row' });
    assert.equal(made.status, 201, JSON.stringify(made.json));
    const own = made.json.workspace.id;
    try {
      const tab = await open(`/#join=${ctx.trip}`, 'mia', 1280);
      await tab.waitFor('#space-nav:not([hidden]) #layout-tabs [data-layout-tab]');
      await sleep(1500);
      const got = await layoutsAs('mia');
      const mine = (await api('mia', 'GET', `/api/spaces/${ctx.trip}/workspaces`)).json;
      const want = layoutTabs({ bar: got.bar, system: got.system, shared: got.shared, own: (mine.workspaces || []).map((w) => ({ id: w.id, name: w.name })), space: ctx.trip }).map((t) => t.layout);
      const rows = await tab.eval(`[...document.querySelectorAll('#space-nav #layout-tabs > [data-layout-tab]')].filter((b) => b.getClientRects().length).map((b) => b.dataset.layoutTab)`);
      assert.deepEqual(rows, want, 'the nav lists what layoutTabs() gives, in its order');
      assert.ok(rows.includes(own) && rows.length > 2, `her own workspace among them (${rows.join(', ')})`);
      assert.match(await tab.eval(`document.getElementById('space-nav').getAttribute('aria-label')`), /^Your places and \S/, 'one nav, named "Your places and <spaces>" (plan-left-nav-cards.md)');
      await noModuleRows(tab, `at 1280, ${await shown(tab)} shown`);
      await tab.click('#space-nav [data-layout-tab="calendar"]');
      await sleep(800);
      assert.equal(await shown(tab), 'calendar', 'the Calendar is shown');
      await noModuleRows(tab, 'at 1280, the Calendar (one module) shown');
      // A press on a row not shown: that workspace is shown, marked, and written as the last layout, once.
      const now = await shown(tab);
      // Not the Conference (the first tab here): it holds no canvas, and the fold check below measures the canvas of what opens.
      const target = rows.find((id) => id !== now && id !== 'conference');
      const before = await puts(tab);
      await tab.click(`#space-nav [data-layout-tab="${target}"]`);
      await sleep(800);
      assert.equal(await shown(tab), target, 'the row pressed is the workspace shown');
      assert.equal(await tab.eval(`document.querySelectorAll('#space-nav [aria-current=page]').length`), 1, 'one row is current');
      assert.equal((await puts(tab)) - before, 1, 'one write for the press');
      assert.equal((await layoutsAs('mia')).last, target, 'written as the last layout');
      // The top bar spans the window; the nav sits under it at the left; the strip and the work area start at its right edge.
      const g = await tab.eval(`(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const n = r('#space-nav'), s = r('#subnav'), w = r('#work'), t = r('#topbar'); return { navLeft: Math.round(n.left), navTop: Math.round(n.top), navRight: Math.round(n.right), navW: Math.round(n.width), stripLeft: Math.round(s.left), stripRight: Math.round(s.right), stripH: Math.round(s.height), workLeft: Math.round(w.left), topLeft: Math.round(t.left), topBottom: Math.round(t.bottom), topW: Math.round(t.width), inner: innerWidth }; })()`);
      assert.deepEqual([g.topLeft, g.topW, g.topBottom], [0, g.inner, TOPBAR_H], `the top bar is the window's width and --topbar-h (${TOPBAR_H}px) tall (${JSON.stringify(g)})`);
      assert.deepEqual([g.navLeft, g.navTop, g.navW], [0, TOPBAR_H, 248], `the nav is 248px wide under the top bar (${JSON.stringify(g)})`);
      assert.ok(g.stripH > 0, 'the status strip shows in this space');
      assert.deepEqual([g.stripLeft, g.stripRight, g.workLeft], [g.navRight, g.inner, g.navRight], `the strip runs from the nav's right edge to the window's, the work area under it (${JSON.stringify(g)})`);
      // In a project (plan-left-nav-cards.md, step 3): All projects, then the project's own cover card (aria-current), its menu
      // button and its workspaces inside it; no dropdown switcher, no deck, no other project's card. The card sits straight on the
      // projects' area: the same inset left and right, nothing clipped at the right edge.
      const inside = await tab.eval(`(() => { const n = document.getElementById('space-nav'); const vis = (e) => Boolean(e && e.getClientRects().length); const card = n.querySelector('.space-nav-current .sdk-space-card'); const body = n.querySelector('.space-nav-body'); const bb = body.getBoundingClientRect(), cb = card.getBoundingClientRect(); const cs = getComputedStyle(body); return { all: vis(n.querySelector('#space-nav-all')), expanded: n.querySelector('#space-nav-all').getAttribute('aria-expanded'), current: card.querySelector('.sdk-space-card-link').getAttribute('aria-current'), name: card.querySelector('.sdk-space-card-name').textContent, rowsInCard: card.querySelectorAll('[data-layout-tab]').length === n.querySelectorAll('[data-layout-tab]').length, menu: vis(card.querySelector('#space-nav-card-menu')), switcher: n.querySelectorAll('.space-switcher-button, #space-nav-pick').length, deck: vis(n.querySelector('.sdk-space-deck')), others: [...n.querySelectorAll('.sdk-space-card')].filter(vis).length, left: Math.round(cb.left - bb.left), right: Math.round(bb.right - cb.right), padL: cs.paddingLeft, padR: cs.paddingRight, gutter: cs.scrollbarGutter }; })()`);
      assert.deepEqual([inside.all, inside.expanded, inside.current, inside.rowsInCard, inside.menu, inside.switcher, inside.deck, inside.others], [true, 'false', 'true', true, true, 0, false, 1], `All projects, then the project's card holding its workspaces and its menu; no switcher, no deck (${JSON.stringify(inside)})`);
      assert.ok(inside.name.length > 0, 'the card names the project');
      assert.ok(inside.left === inside.right && inside.left > 0, `the same padding on both sides, nothing clipped (${JSON.stringify(inside)})`);
      // The card's menu holds Pin (plan-left-nav-cards.md, "Pinning a project"), then Leave <space>.
      await tab.click('#space-nav-card-menu');
      await sleep(400);
      const leave = await tab.eval(`[...document.querySelectorAll('body > .host-menu [role=menuitem]')].map((b) => b.textContent.trim())`);
      assert.ok(leave.length === 2 && leave[0] === 'Pin' && /^Leave /.test(leave[1]), `the card's menu is Pin, then Leave <space> (${JSON.stringify(leave)})`);
      await tab.key('Escape');
      await sleep(300);
      // All projects opens the cards and the deck in place; Escape closes it with the keyboard back on it.
      await tab.click('#space-nav-all');
      await sleep(400);
      const allOpen = await tab.eval(`(() => { const n = document.getElementById('space-nav'); const vis = (e) => Boolean(e && e.getClientRects().length); return { expanded: n.querySelector('#space-nav-all').getAttribute('aria-expanded'), card: vis(n.querySelector('.space-nav-current')), listed: [...n.querySelectorAll('.space-nav-spaces .sdk-space-card, .space-nav-spaces .sdk-space-deck-row')].filter(vis).length }; })()`);
      assert.deepEqual([allOpen.expanded, allOpen.card], ['true', false], `All projects open: the view out of a project in place of the card (${JSON.stringify(allOpen)})`);
      assert.ok(allOpen.listed >= 2, `her projects as cards and the deck (${JSON.stringify(allOpen)})`);
      await tab.key('Escape');
      await sleep(300);
      assert.deepEqual(await tab.eval(`[document.getElementById('space-nav-all').getAttribute('aria-expanded'), document.activeElement?.id]`), ['false', 'space-nav-all'], 'Escape closes it, the keyboard on All projects');
      // Folded: the project's mark, centred, its name and its menu not drawn; its workspaces' icons under it.
      await tab.click('#space-nav-fold');
      await sleep(600);
      const folded = await tab.eval(`(() => { const n = document.getElementById('space-nav'); const card = n.querySelector('.space-nav-current .sdk-space-card'); const m = card.querySelector('.sdk-space-mark').getBoundingClientRect(), nb = n.getBoundingClientRect(); return { w: Math.round(nb.width), cx: Math.round(m.left + m.width / 2), mid: Math.round((nb.left + nb.right) / 2), name: getComputedStyle(card.querySelector('.sdk-space-card-name')).display, menu: getComputedStyle(card.querySelector('#space-nav-card-menu')).display, rows: [...card.querySelectorAll('[data-layout-tab]')].filter((b) => b.getClientRects().length).length, tip: card.querySelector('.sdk-space-card-link').dataset.tip || '' }; })()`);
      assert.equal(folded.w, 56, 'the 56px strip');
      assert.ok(Math.abs(folded.cx - folded.mid) <= 1, `folded, the project's mark is centred (${JSON.stringify(folded)})`);
      assert.deepEqual([folded.name, folded.menu], ['none', 'none'], 'folded, no name and no menu button');
      assert.ok(folded.rows > 2 && folded.tip, `folded, its workspaces' icons under it, and the card names itself on hover (${JSON.stringify(folded)})`);
      await tab.click('#space-nav-fold'); // open again
      await sleep(400);
      // New workspace is a plus in the foot (Thomas, 2026-12-04: the row made one by accident): no row in the list, the foot reads
      // fold, plus, then Configuration (when shown), and a press opens the menu and makes nothing.
      const plus = await tab.eval(`(() => { const f = [...document.querySelectorAll('#space-nav > .space-nav-foot > *')].filter((e) => e.getClientRects().length).map((e) => e.id); const a = document.getElementById('space-nav-add'); return { rows: document.querySelectorAll('.space-nav-new, #space-nav-new').length, foot: f, popup: a.getAttribute('aria-haspopup'), tabs: document.querySelectorAll('#layout-tabs [data-layout-tab]').length }; })()`);
      assert.equal(plus.rows, 0, 'no New workspace row is drawn');
      assert.deepEqual(plus.foot.slice(0, 2), ['space-nav-fold', 'space-nav-add'], `the foot reads fold, then plus (${plus.foot.join(', ')})`);
      assert.equal(plus.popup, 'menu', 'the plus is a menu button');
      await tab.click('#space-nav-add');
      await sleep(400);
      const opened = await tab.eval(`(() => ({ menu: Boolean(document.querySelector('body > .host-menu:not(.host-menu-inline)')), expanded: document.getElementById('space-nav-add').getAttribute('aria-expanded'), sheet: Boolean(document.querySelector('dialog[open]')), tabs: document.querySelectorAll('#layout-tabs [data-layout-tab]').length }))()`);
      assert.deepEqual([opened.menu, opened.expanded, opened.sheet, opened.tabs], [true, 'true', false, plus.tabs], `a press on the plus opens the menu and makes no workspace (${JSON.stringify(opened)})`);
      await tab.key('Escape');
      await sleep(300);
      assert.equal(await tab.eval(`document.activeElement?.id`), 'space-nav-add', 'Escape closes the menu and the keyboard is back on the plus');
      // Home over the space (Model 6, Thomas 2026-12-20; plan-left-nav-cards.md): the same column, beside Home, with
      // All projects selected (not Today), the cards and the deck in place of the project's card and its workspaces.
      await tab.click('#brand-home-link');
      await sleep(1500);
      const home = await tab.eval(`(() => { const n = document.getElementById('space-nav'); const vis = (e) => Boolean(e && e.getClientRects().length); return { shown: vis(n), inHome: n?.parentElement?.id, today: n?.querySelector('a[data-place="today"]')?.getAttribute('aria-current'), projects: document.querySelectorAll('#space-nav-projects, #space-nav .space-nav-project').length, all: vis(document.getElementById('space-nav-all')), allCurrent: document.getElementById('space-nav-all')?.getAttribute('aria-current'), allExpanded: document.getElementById('space-nav-all')?.hasAttribute('aria-expanded'), allInCard: Boolean(document.querySelector('#space-nav .space-nav-today-card > #space-nav-all')), listed: [...n.querySelectorAll('.space-nav-spaces .sdk-space-card, .space-nav-spaces .sdk-space-deck-row')].filter(vis).length > 0, pick: document.querySelectorAll('#space-nav-pick, #space-nav .space-switcher-button').length, rows: [...n.querySelectorAll('[data-layout-tab]')].filter((b) => b.getClientRects().length).length }; })()`);
      assert.deepEqual(home, { shown: true, inHome: 'home-body', today: null, projects: 0, all: true, allCurrent: 'page', allExpanded: false, allInCard: true, listed: true, pick: 0, rows: 0 }, 'the column on Home: All projects selected in the Today card (Today not: the view out of a project is All projects), no Projects heading, the cards, no switcher, no workspace rows');
      // The deck (Thomas, 2026-12-21): the first row shown at rest; the pointer on a row shows only that row: the rows above it
      // and the row itself do not move, the rows after it move down together just far enough to uncover it, and no other row
      // opens. Moving down to the next row shows it instead (the pointer stays on it); leaving stacks the deck as it was.
      const rowsSel = '.space-nav-spaces .sdk-space-deck > li';
      const deckN = await tab.eval(`document.querySelectorAll('${rowsSel}').length`);
      if (deckN >= 2) {
        const tops = () => tab.eval(`[...document.querySelectorAll('${rowsSel}')].map((r) => Math.round(r.getBoundingClientRect().top))`);
        const shownRows = () => tab.eval(`[...document.querySelectorAll('${rowsSel}')].map((r, i) => (r.classList.contains('is-shown') ? i : -1)).filter((i) => i >= 0)`);
        const under = (x, y) => tab.eval(`(() => { const r = document.elementFromPoint(${x}, ${y})?.closest('.sdk-space-deck-row'); return r ? [...r.parentNode.children].indexOf(r) : -1; })()`);
        await tab.eval(`document.querySelector('${rowsSel}').scrollIntoView({ block: 'start' })`);
        await sleep(200);
        const rest = await tops();
        const firstOpen = await tab.eval(`(() => { const r = document.querySelectorAll('${rowsSel}'); return Math.round(r[1].getBoundingClientRect().top - r[0].getBoundingClientRect().bottom); })()`);
        assert.ok(firstOpen >= 0, `at rest the first row is shown in full: the second starts under it (${firstOpen}px)`);
        const pick = Math.min(2, deckN - 1);
        const r0 = await tab.rect(`${rowsSel}:nth-child(${pick + 1})`);
        const tall = (i) => tab.eval(`document.querySelectorAll('${rowsSel}')[${i}].getBoundingClientRect().height`);
        const short = await tall(pick);
        assert.equal(Math.round(short), 44, 'at rest a row after the first is short: 44px');
        await tab.mouse('mouseMoved', r0.x + 40, r0.y + 10, { button: 'none', clickCount: 0 });
        await sleep(600);
        const grown = Math.round((await tall(pick)) - short); // what the shown row grows by (its line may be empty)
        assert.ok(grown >= 12, `the row under the pointer is the medium card (${grown}px taller)`);
        const t1 = await tops();
        assert.deepEqual(await shownRows(), [pick], 'only the row under the pointer is shown');
        assert.equal(await tab.eval(`document.querySelectorAll('.sdk-space-deck.is-open').length`), 0, 'no whole-deck spread');
        assert.deepEqual(t1.slice(0, pick + 1), rest.slice(0, pick + 1), `the rows above it and the row itself do not move (${rest} to ${t1})`);
        const pushed = t1.slice(pick + 1).map((t, i) => t - rest[pick + 1 + i]);
        assert.ok(pushed.every((d) => d === grown + 16), `the rows after it move down together, by what it grew and from 8px over it to 8px under it (${pushed}, grew ${grown})`);
        assert.equal(await under(r0.x + 40, r0.y + 10), pick, 'the pointer is still on the row it chose');
        if (pick + 1 < deckN) {
          const r2 = await tab.rect(`${rowsSel}:nth-child(${pick + 2})`);
          await tab.mouse('mouseMoved', r2.x + 40, r2.y + 6, { button: 'none', clickCount: 0 });
          await sleep(600);
          const t2 = await tops();
          assert.deepEqual(await shownRows(), [pick + 1], 'moving to the next row shows it instead: one at a time');
          assert.deepEqual(t2.slice(0, pick + 1), rest.slice(0, pick + 1), 'the rows above still do not move');
          assert.deepEqual(t2.slice(pick + 2), t1.slice(pick + 2), 'the rows after it keep their place');
          assert.equal(await under(r2.x + 40, r2.y + 6), pick + 1, 'and the pointer stays on the row it moved to');
        }
        await tab.mouse('mouseMoved', 900, 400, { button: 'none', clickCount: 0 });
        await sleep(600);
        assert.deepEqual([await shownRows(), await tops()], [[], rest], 'leaving stacks the deck as it was');
      }
    } finally {
      await api('mia', 'DELETE', `/api/spaces/${ctx.trip}/workspaces/${own}`);
    }
  });

  await test('the left nav folds (plan-left-nav-layout.md, step 5; decisions 2 and 9): the width decides until a press; a press is kept for every space and wins at every width', async () => {
    // Every write of the key, from the first script on.
    const KEYHOOK = `(() => { window.__navWrites = []; const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'app.spaceNav') window.__navWrites.push(v); return o.apply(this, arguments); }; })()`;
    const tab = new Tab(browser.cdp, ctx);
    await tab.open(1000, 'light');
    tabs.push(tab);
    for (const c of cookies.mia) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
    await tab.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: KEYHOOK }, tab.sid);
    const width = async (w) => { await tab.cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: 800, deviceScaleFactor: 1, mobile: false }, tab.sid); await sleep(400); };
    // A fresh load every time (a change of the hash alone would not load the page again).
    // canvas: what is in the canvas's place, the canvas or the Dashboard a visit lands on (plan-project-dashboard.md, step 5).
    const go = async (space) => { await tab.cdp.send('Page.navigate', { url: 'about:blank' }, tab.sid); await sleep(200); await tab.cdp.send('Page.navigate', { url: `${server.base}/#join=${space}` }, tab.sid); await tab.waitFor('#space-nav:not([hidden]) #layout-tabs [data-layout-tab]'); await sleep(1500); };
    const st = () => tab.eval(`(() => { const n = document.getElementById('space-nav'); const w = (s) => Math.round(document.querySelector(s).getBoundingClientRect().width); const b = document.getElementById('space-nav-fold'); return { folded: n.classList.contains('space-nav-folded'), nav: w('#space-nav'), work: w('#work'), canvas: w(document.getElementById('space-dashboard').hidden ? '#canvas' : '#space-dashboard'), stripLeft: Math.round(document.getElementById('subnav').getBoundingClientRect().left), navRight: Math.round(n.getBoundingClientRect().right), expanded: b.getAttribute('aria-expanded'), label: b.getAttribute('aria-label'), key: localStorage.getItem('app.spaceNav'), writes: window.__navWrites.length }; })()`);
    await go(ctx.trip);
    let s = await st();
    assert.deepEqual([s.folded, s.nav, s.expanded, s.label, s.key, s.writes], [true, 56, 'false', 'Expand the left nav', null, 0], `no choice at 1000px: the 56px strip, nothing written (${JSON.stringify(s)})`);
    await noModuleRows(tab, 'folded at 1000');
    assert.equal(s.stripLeft, s.navRight, 'the status strip starts at the strip\'s right edge');
    // Folded, each control names itself with the shared tooltip, and the browser's own title is not drawn too.
    const tips = await tab.eval(`[...document.querySelectorAll('#space-nav button')].filter((b) => b.getClientRects().length).map((b) => ({ tip: b.dataset.tip || '', title: b.getAttribute('title') || '', name: b.getAttribute('aria-label') || '' }))`);
    assert.ok(tips.length >= 4 && tips.every((t) => t.tip && t.name && !t.title), `every icon has a tooltip and a name, no title (${JSON.stringify(tips)})`);
    await width(1280);
    s = await st();
    assert.deepEqual([s.folded, s.nav, s.expanded, s.label, s.writes], [false, 248, 'true', 'Collapse the left nav', 0], `no choice: it follows the window over 1200px (${JSON.stringify(s)})`);
    await noModuleRows(tab, 'open at 1280');
    await width(1000);
    assert.equal((await st()).folded, true, 'and back under it');
    await width(1280);
    // A press by pointer at 1280: written once, the canvas and the work area take the width, the keyboard on the button.
    const open = await st();
    await tab.click('#space-nav-fold');
    await sleep(400);
    s = await st();
    assert.deepEqual([s.folded, s.nav, s.key, s.writes], [true, 56, '{"folded":true}', 1], `a press folds and writes the key once (${JSON.stringify(s)})`);
    assert.equal(s.work - open.work, 192, 'the work area is 192px wider');
    assert.ok(s.canvas > open.canvas, `the canvas is wider (${open.canvas} to ${s.canvas})`);
    assert.equal(s.stripLeft, 56, 'the strip starts at 56px');
    assert.equal(await tab.eval(`document.activeElement?.id`), 'space-nav-fold', 'the keyboard stays on the button');
    // The key beats the width: still folded at 1280 after a reload, and in another space.
    await go(ctx.trip);
    s = await st();
    assert.deepEqual([s.folded, s.writes], [true, 0], 'a reload keeps it, and writes nothing');
    await go(ctx.second);
    assert.equal((await st()).folded, true, 'another space keeps it');
    await go(ctx.trip);
    // By keyboard at 1000: Enter opens it, against the width, and Escape does not undo the choice.
    await width(1000);
    assert.equal((await st()).folded, true);
    await tab.eval(`document.getElementById('space-nav-fold').focus()`);
    // Enter as a keyboard types it (the key and its character), so the button is pressed as a person presses it.
    await tab.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }, tab.sid);
    await tab.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }, tab.sid);
    await sleep(400);
    s = await st();
    assert.deepEqual([s.folded, s.nav, s.expanded, s.key, s.writes], [false, 248, 'true', '{"folded":false}', 1], `Enter opens it at 1000px and writes the choice (${JSON.stringify(s)})`);
    assert.equal(await tab.eval(`document.activeElement?.id`), 'space-nav-fold');
    await tab.key('Escape');
    await sleep(200);
    assert.equal((await st()).folded, false, 'Escape changes nothing');
    await go(ctx.trip);
    s = await st();
    assert.deepEqual([s.folded, s.writes], [false, 0], 'open at 1000px after a reload: the choice wins at a narrow width too');
    await width(1280);
    assert.equal((await st()).folded, false);
    // Folded, a workspace's icon still shows it.
    await tab.click('#space-nav-fold');
    await sleep(400);
    const now = await shown(tab);
    const other = await tab.eval(`[...document.querySelectorAll('#space-nav [data-layout-tab]')].map((b) => b.dataset.layoutTab).find((id) => id !== ${JSON.stringify(now)})`);
    await tab.click(`#space-nav [data-layout-tab="${other}"]`);
    await sleep(800);
    assert.equal(await shown(tab), other, 'a press on a folded workspace icon shows it');
    // Put back for the next run in this browser: nothing kept.
    await tab.eval(`localStorage.removeItem('app.spaceNav')`);
  });

  await test('the phone drawer (plan-left-nav-cards.md, "Phone"; plan-left-nav-layout.md, decision 8): the menu button opens the left column with the project\'s card, its menu holding Leave; All projects opens the cards in the drawer and Escape closes them; a workspace picked there sets the tab bar to its modules and writes the last layout; a fold kept wider never folds it', async () => {
    const KEYHOOK = `(() => { window.__navWrites = []; const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'app.spaceNav') window.__navWrites.push(v); return o.apply(this, arguments); }; try { localStorage.setItem('app.spaceNav', '{"folded":true}'); } catch (e) {} window.__navWrites = []; })()`;
    assert.equal((await api('mia', 'PUT', `/api/spaces/${ctx.trip}/last-layout`, { layout: 'conference' })).status, 200, 'she starts on the Conference');
    const tab = await open(`/#join=${ctx.trip}`, 'mia', 390);
    await tab.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: KEYHOOK }, tab.sid);
    await reload(tab, 'conference');
    const isOpen = () => tab.eval(`document.getElementById('topbar').classList.contains('menu-open')`);
    const tabBar = () => tab.eval(`[...document.querySelectorAll('#modules-menu .sdk-tabbar-tab')].map((b) => b.dataset.builtin || b.dataset.module)`);
    // Closed: the menu button names the space; no Leave in the tab bar (it is the project card's menu, in the drawer), the nav not drawn.
    assert.match(await tab.eval(`document.getElementById('nav-toggle').getAttribute('aria-label')`), /^\S.*\. Menu$/, 'the menu button carries the space\'s name');
    assert.equal(await tab.eval(`Boolean(document.getElementById('space-nav')?.getClientRects().length)`), false, 'closed: no nav drawn');
    assert.equal(await tab.eval(`Boolean(document.getElementById('leave-space')?.getClientRects().length)`), false, 'no Leave in the tab bar');
    await tab.click('#nav-toggle');
    await sleep(500);
    assert.equal(await isOpen(), true);
    const d = await tab.eval(`(() => { const n = document.getElementById('space-nav'); return { inMenu: Boolean(n.closest('#topbar .nav-right')), cls: n.className, focus: n.contains(document.activeElement), first: n.querySelector('.space-nav-current .sdk-space-card-link[aria-current="true"]') !== null && !n.querySelector('.space-switcher-button'), leave: Boolean(document.getElementById('space-nav-card-menu')?.getClientRects().length) && !document.getElementById('space-nav-leave'), fold: Boolean(document.getElementById('space-nav-fold')?.getClientRects().length), spaces: [...document.querySelectorAll('#topbar .nav-right [id^="menu-space-"]')].filter((e) => e.getClientRects().length).length }; })()`);
    assert.deepEqual(d, { inMenu: true, cls: 'space-nav space-nav-drawer', focus: true, first: true, leave: true, fold: false, spaces: 0 }, `the nav in the menu, never folded, your places first (focused, Model 6), then the project's card (no switcher) with its menu button and no Leave in the foot, no fold button, no space entries of the menu's own (${JSON.stringify(d)})`);
    // The card's menu: Pin and Leave <space>, as wide.
    await tab.click('#space-nav-card-menu');
    await sleep(400);
    assert.deepEqual(await tab.eval(`[...document.querySelectorAll('.host-menu [role="menuitem"]')].map((e) => e.textContent.trim())`), ['Pin', 'Leave trip'], 'the card\'s menu holds Pin, then Leave');
    assert.equal(await isOpen(), true, 'the drawer stays open under the card\'s menu');
    await tab.key('Escape');
    await sleep(300);
    // All projects: the cards and the deck in the drawer, which stays open; Escape closes them first, then the drawer.
    if (!(await isOpen())) { await tab.click('#nav-toggle'); await sleep(500); }
    await tab.click('#space-nav-all');
    await sleep(400);
    const all = await tab.eval(`(() => { const vis = (e) => Boolean(e && e.getClientRects().length); return { open: document.getElementById('topbar').classList.contains('menu-open'), expanded: document.getElementById('space-nav-all').getAttribute('aria-expanded'), rows: [...document.querySelectorAll('#space-nav .space-nav-spaces .sdk-space-deck-row, #space-nav .space-nav-spaces .sdk-space-card')].filter(vis).length, card: vis(document.querySelector('#space-nav .space-nav-current')) }; })()`);
    assert.deepEqual([all.open, all.expanded, all.rows > 0, all.card], [true, 'true', true, false], `All projects opens the cards and the deck in the drawer, which stays open (${JSON.stringify(all)})`);
    await tab.key('Escape');
    await sleep(300);
    assert.deepEqual([await isOpen(), await tab.eval(`document.getElementById('space-nav-all').getAttribute('aria-expanded')`)], [true, 'false'], 'Escape closes All projects first, the drawer stays');
    await tab.key('Escape');
    await sleep(300);
    assert.equal(await isOpen(), false, 'a second Escape closes the drawer');
    await tab.click('#nav-toggle');
    await sleep(500);
    // Pick a locked workspace (the Calendar's): the tab bar is its modules, written once as the last layout, the drawer closes.
    const rows = await tab.eval(`[...document.querySelectorAll('#space-nav [data-layout-tab]')].map((b) => b.dataset.layoutTab)`);
    assert.ok(rows.includes('calendar'), `the Calendar is a row (${rows.join(', ')})`);
    const before = await puts(tab);
    await tab.click('#space-nav [data-layout-tab="calendar"]');
    await sleep(1200);
    assert.equal(await isOpen(), false, 'a pick closes the drawer');
    assert.equal(await tab.eval(`document.activeElement?.id`), 'nav-toggle', 'the keyboard is back on the menu button');
    assert.equal((await puts(tab)) - before, 1, 'one write for the pick');
    assert.equal((await layoutsAs('mia')).last, 'calendar', 'written as the last layout');
    const was = await tabBar();
    assert.deepEqual(was, await tab.eval(`window.hostModules.phoneRows().map((r) => r.id)`), 'the tab bar is phoneRows(): the one module list, the space\'s own four first');
    assert.deepEqual(was.slice(0, 4), ['travel', 'dest:calendar', 'maps', 'budget'], 'Travel\'s four, the Calendar\'s workspace shown: the bar is the space\'s, not the workspace\'s');
    assert.deepEqual([...was].sort(), moduleRows(await tab.eval(`window.hostModules.navList()`)).map((r) => r.id).sort(), 'and every tool of the space is in it or in its More');
    // No module rows in the drawer, the Calendar (one module) shown, nor with the Workspace shown.
    await tab.click('#nav-toggle');
    await sleep(500);
    await noModuleRows(tab, 'in the drawer at 390, the Calendar shown');
    const other = rows.find((id) => id !== 'calendar');
    await tab.click(`#space-nav [data-layout-tab="${other}"]`);
    await sleep(1000);
    await tab.click('#nav-toggle');
    await sleep(500);
    await noModuleRows(tab, 'in the drawer at 390, another workspace shown');
    // Escape closes it, the keyboard back on the menu button.
    await tab.click('#nav-toggle');
    await sleep(400);
    await tab.key('Escape');
    await sleep(300);
    assert.deepEqual([await isOpen(), await tab.eval(`document.activeElement?.id`)], [false, 'nav-toggle'], 'Escape closes it, focus to the menu button');
    // A reload keeps the pick; the fold key was never written here.
    await reload(tab, other);
    assert.equal(await shown(tab), other, 'a reload opens the workspace picked last');
    assert.equal(await tab.eval(`window.__navWrites.length`), 0, 'the drawer never writes the fold key');
    await tab.eval(`localStorage.removeItem('app.spaceNav')`);
  });

  await test('the phone drawer out of a project (plan-left-nav-cards.md, "Phone", step 5): on Home at 390 the menu button opens the same column, your places, All projects (selected), the deck; the phone menu lists no spaces, home or New of its own; a first tap shows the tapped deck row alone with it kept in place, and a tap on the shown row opens that project', async () => {
    const tab = await open('/', 'mia', 390);
    await tab.waitFor('.space-choice');
    await tab.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, tab.sid);
    await sleep(1200);
    const isOpen = () => tab.eval(`document.getElementById('topbar').classList.contains('menu-open')`);
    assert.equal(await tab.eval(`document.getElementById('nav-toggle').getAttribute('aria-label')`), 'Menu', 'out of a project the menu button carries no name');
    await tab.click('#nav-toggle');
    await sleep(600);
    const d = await tab.eval(`(() => { const vis = (e) => Boolean(e && e.getClientRects().length); const n = document.getElementById('space-nav'); return { inMenu: Boolean(n.closest('#topbar .nav-right')), cls: n.className, today: vis(n.querySelector('a[data-place="today"]')), heading: document.querySelectorAll('#space-nav-projects').length, all: vis(document.getElementById('space-nav-all')), allCurrent: document.getElementById('space-nav-all')?.getAttribute('aria-current'), rows: [...n.querySelectorAll('.sdk-space-deck-row, .space-nav-spaces .sdk-space-card')].filter(vis).length, own: [...document.querySelectorAll('#topbar .nav-right > [id^="menu-space-"], #topbar .nav-right > #menu-home, #topbar .nav-right > #menu-new-space, #topbar .nav-right > [id^="menu-dest-"]')].filter(vis).length, foot: vis(n.querySelector('.space-nav-foot')), newInFoot: vis(n.querySelector('.space-nav-foot > #space-nav-add-space')), footOnly: [...n.querySelectorAll('.space-nav-foot > *')].filter(vis).map((e) => e.id) }; })()`);
    assert.deepEqual(d, { inMenu: true, cls: 'space-nav space-nav-drawer', today: true, heading: 0, all: true, allCurrent: 'page', rows: d.rows, own: 0, foot: true, newInFoot: true, footOnly: ['space-nav-add-space'] }, `the column in the menu out of a project, no menu entries of its own beside it; the foot holds only "+ New <space>" (the exploration's place for it), no fold (${JSON.stringify(d)})`);
    assert.ok(d.rows >= 2, `the projects are drawn (${d.rows})`);
    const tap = async (sel, i) => {
      const r = await tab.eval(`(() => { const e = document.querySelectorAll(${JSON.stringify(sel)})[${i}]; const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + Math.min(12, b.height / 2) }; })()`);
      await tab.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y }] }, tab.sid);
      await tab.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }, tab.sid);
    };
    const deckRow = '#space-nav .sdk-space-deck-row';
    const deckRows = await tab.eval(`document.querySelectorAll(${JSON.stringify(deckRow)}).length`);
    assert.ok(deckRows >= 2, `a deck of two or more (${deckRows})`);
    const top = () => tab.eval(`Math.round(document.querySelectorAll(${JSON.stringify(deckRow)})[1].getBoundingClientRect().top)`);
    const before = await top();
    await tap(deckRow, 1);
    await sleep(600);
    const shown = await tab.eval(`[...document.querySelectorAll(${JSON.stringify(deckRow)})].map((r, i) => (r.classList.contains('is-shown') ? i : -1)).filter((i) => i >= 0)`);
    assert.deepEqual(shown, [1], 'a first tap shows that row alone (it does not open the project)');
    assert.ok(Math.abs((await top()) - before) <= 1, `the tapped row keeps its place (${before} to ${await top()})`);
    assert.equal(await isOpen(), true, 'the drawer stays open');
    const want = await tab.eval(`document.querySelectorAll(${JSON.stringify(deckRow)})[1].querySelector('.sdk-space-card-name').textContent`);
    const heights = await tab.eval(`[...document.querySelectorAll('#space-nav .sdk-space-deck .sdk-space-card-link')].map((a) => Math.round(a.getBoundingClientRect().height))`);
    assert.ok(heights.every((h) => h >= 44), `every row is a 44px target (${heights.join(', ')})`);
    await tap(deckRow, 1);
    await sleep(2500);
    assert.equal(await tab.eval(`(document.getElementById('nav-toggle').getAttribute('aria-label') || '').replace(/\. Menu$/, '')`), want, 'a tap on the shown row opens that project');
  });

  await test('each workspace row\'s faces and caret sit over the row\'s right end, never under it: after the nav is expanded from folded, after folding and expanding again, and in the phone drawer', async () => {
    // The row's room for them was a measured width (space.js, fitTabSides' --side-w), unset while the nav was folded (the caret not drawn),
    // so an expanded nav put the caret on a line of its own. Every drawn faces button and caret must share its tab's line
    // (centre within 2px) and lie inside its right half.
    const sits = (tab, why, rowsAtLeast) => tab.eval(`(() => {
      const out = []; let rows = 0;
      for (const t of document.querySelectorAll('#space-nav #layout-tabs > [data-layout-tab]')) {
        if (!t.getClientRects().length) continue;
        rows += 1;
        const a = t.getBoundingClientRect();
        for (let e = t.nextElementSibling; e && e.matches('.layout-tab-side, .layout-tab-menu'); e = e.nextElementSibling) {
          if (!e.getClientRects().length) continue;
          const b = e.getBoundingClientRect();
          const dy = Math.round(Math.abs((b.top + b.bottom) / 2 - (a.top + a.bottom) / 2));
          if (dy > 2 || b.left < a.left + a.width / 2 - 1 || b.right > a.right + 1) out.push(t.dataset.layoutTab + ' ' + e.className.replace('layout-', '') + ' centre ' + dy + 'px off, x ' + Math.round(b.left) + '-' + Math.round(b.right) + ' in the tab ' + Math.round(a.left) + '-' + Math.round(a.right));
        }
      }
      return { rows, out, carets: [...document.querySelectorAll('#space-nav .layout-tab-menu')].filter((e) => e.getClientRects().length).length };
    })()`).then((got) => {
      assert.ok(got.rows >= 3 && got.carets >= 3, `${why}: rows and carets are drawn (${JSON.stringify(got)})`);
      assert.deepEqual(got.out, [], `${why}: every faces button and caret is over its row's right end`);
    });
    // 900px: the nav starts folded (no choice kept); the carets are not drawn until it is expanded.
    const tab = await open(`/#join=${ctx.trip}`, 'admin', 900);
    await tab.waitFor('#space-nav [data-layout-tab]');
    await sleep(2500);
    assert.equal(await tab.eval(`document.getElementById('space-nav').classList.contains('space-nav-folded')`), true, 'folded at 900px');
    await tab.click('#space-nav-fold');
    await sleep(800);
    await sits(tab, 'expanded from folded at 900');
    await tab.click('#space-nav-fold');
    await sleep(500);
    await tab.click('#space-nav-fold');
    await sleep(800);
    await sits(tab, 'folded and expanded again at 900');
    await tab.eval(`localStorage.removeItem('app.spaceNav')`);
    // The phone drawer, opened after the page was drawn at 900 and then narrowed to 390.
    await tab.cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: false }, tab.sid);
    await sleep(600);
    await tab.click('#nav-toggle');
    await sleep(800);
    await sits(tab, 'in the drawer at 390');
  });

  await test('a guest has no tabs: a module\'s workspace as the first tab gives the first shared workspace; nothing written', async () => {
    const link = await api('admin', 'POST', `/api/spaces/${ctx.trip}/guest-link`, {});
    assert.equal(link.status, 200);
    const url = new URL(link.json.guestUrl);
    const tab = await open(url.pathname, null);
    await tab.waitFor('#guest-join:not([hidden]) #guest-name');
    await sleep(500);
    await tab.eval(`(() => { document.getElementById('guest-name').value = 'Visitor'; document.getElementById('guest-join').requestSubmit(); return true; })()`);
    await sleep(3000);
    const dbg = await tab.eval(`({ inSpace: document.body.classList.contains('in-space'), err: document.getElementById('guest-join-error')?.textContent, form: !document.getElementById('guest-join').hidden, status: document.getElementById('status')?.textContent })`);
    assert.equal(dbg.inSpace, true, JSON.stringify(dbg));
    assert.deepEqual(await tab.eval(`[...document.querySelectorAll('#layout-tabs [data-layout-tab]')].map((b) => b.dataset.layoutTab)`), [], 'a guest has no tabs');
    assert.equal(await tab.eval(`Boolean(document.getElementById('space-nav')?.getClientRects().length)`), false, 'and no left nav (plan-left-nav-layout.md, step 4)');
    assert.equal(await tab.eval(`document.body.classList.contains('in-space')`), true, 'in the space');
    assert.equal(await tab.eval(`document.querySelector('body.view-conference') === null`), true, 'the first tab (Conference) is a module\'s workspace a guest cannot have: not the Conference layout');
    assert.equal(await tab.eval(`document.getElementById('canvas-empty-none')?.hidden !== false`), true, 'a shared workspace opens: not "Nothing is set up here yet."');
    assert.equal(await puts(tab), 0, 'nothing written for a guest');
    assert.equal((await api('mia', 'PUT', `/api/spaces/${ctx.trip}/remember-last`, { remember: false })).status, 200, 'mia turns remembering off again');
  });
} finally {
  for (const t of tabs) await t.close().catch(() => {});
  await browser?.close?.().catch?.(() => {});
  await stopServer(server);
  fs.rmSync(dataDir, { recursive: true, force: true });
}
if (failed) { console.error(`check-restore-layout: ${failed} failed`); process.exit(1); }
console.log(`check-restore-layout: ${n} checks ok`);
process.exit(0);
