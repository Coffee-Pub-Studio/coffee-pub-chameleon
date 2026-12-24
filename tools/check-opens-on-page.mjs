#!/usr/bin/env node
/*
 * check-opens-on-page.mjs -- what a project opens with, the page half (documentation/plans/plan-project-dashboard.md, "Decided: what a
 * project opens with", steps 3 and 4), in a real browser against a throwaway seeded server (tools/shots.mjs; no LiveKit, so landing on
 * the Conference while a call joins is not covered). The server half is check-opens-on.
 *   1. the order, in-process: entryPlace() (public/opens-with.js), the field's choices and lines (public/space-setup.js)
 *   2. entering: a Gaming space lands on the Conference, a Project space on the Dashboard; a link that names the Dashboard gets it;
 *      a module's link still goes to the module; the person's own last place wins (a workspace, or the Dashboard) and landing writes
 *      nothing; a named workspace that is not in the bar falls back to the Dashboard; a phone shows the named workspace's module, and
 *      the call for the Conference (a guest, who is as before, is check-restore-layout's)
 *   3. the fields: Opens on in Configuration for an owner (its choices, "Now: ...", Save), not for a moderator, and no Configuration for
 *      a member; the template editor's in Manage (its choices follow the tabs, Save)
 * With no Chromium it says SKIPPED (set CHROME_PATH); that is not a pass. `--shots <dir>` keeps pictures.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};

// --- the order, in-process ----------------------------------------------------------------------------------------
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-opens-on-page-'));
  fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
  for (const f of ['opens-with.js', 'layout-ids.js']) fs.copyFileSync(path.join(ROOT, 'public', f), path.join(dir, f));
  const { entryPlace } = await import(pathToFileURL(path.join(dir, 'opens-with.js')).href);
  fs.rmSync(dir, { recursive: true, force: true });
  const tabs = ['conference', 'calendar', 'labc123'];
  for (const [label, asked, want] of [
    ['nothing set: the Dashboard', { tabs }, 'dashboard'],
    ['the layouts were not read: the Dashboard', {}, 'dashboard'],
    ['the project names the Dashboard', { opensOn: 'dashboard', tabs }, 'dashboard'],
    ['the project names a workspace', { opensOn: 'calendar', tabs }, 'calendar'],
    ['a shared one', { opensOn: 'labc123', tabs }, 'labc123'],
    ['the named workspace is not there: the Dashboard', { opensOn: 'maps', tabs }, 'dashboard'],
    ["the person's own last tab wins", { last: 'calendar', opensOn: 'conference', tabs }, 'calendar'],
    ["the person's last place was the Dashboard", { last: 'calendar', lastDashboard: true, opensOn: 'conference', tabs }, 'dashboard'],
    ['a link that names the Dashboard', { link: 'dashboard', last: 'calendar', opensOn: 'conference', tabs }, 'dashboard'],
    ['a link to a module: neither', { link: 'module', last: 'calendar', opensOn: 'conference', tabs }, null],
    ['a guest or an aside: neither', { dashboard: false, link: 'dashboard', opensOn: 'conference', tabs }, null],
  ]) await test(label, () => assert.equal(entryPlace(asked), want));
}

const { bootSeeded, stopServer, freePort, findBrowser, launch, Tab, sleep } = await import('./shots.mjs');
const { stopBrowser } = await import('./browser-launch.mjs');
const bin = findBrowser();
if (!bin) {
  console.log(`check-opens-on-page: SKIPPED the browser part. No Chromium found (set CHROME_PATH). This is not a pass; ${n} in-process checks ran.`);
  process.exit(failed ? 1 : 0);
}
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-opens-on-page-data-'));
let server;
let browser;
const tabs = [];
try {
  const boot = await bootSeeded('travel', dataDir, await freePort());
  server = boot.server;
  const { ctx, cookies } = boot;
  browser = await launch(bin);
  const api = async (as, method, url, body) => {
    const r = await fetch(server.base + url, { method, headers: { cookie: cookies[as].map((c) => `${c.name}=${c.value}`).join('; '), 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    let json = null; try { json = await r.json(); } catch { /* none */ }
    return { status: r.status, json };
  };
  const done = async (...asked) => { const r = await api(...asked); assert.ok(r.status < 300, `${asked.slice(0, 3).join(' ')}: ${r.status} ${JSON.stringify(r.json)}`); return r.json; };
  const HOOK = "(() => { window.__puts = []; const f = window.fetch; window.fetch = function (u, o) { if (String(u).includes('/last-layout')) window.__puts.push((o && o.body) || ''); return f.apply(this, arguments); }; })()";
  const open = async (url, as, width = 1280, mode = 'light') => {
    const tab = new Tab(browser.cdp, ctx);
    await tab.open(width, mode);
    tabs.push(tab);
    if (as) for (const c of cookies[as]) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
    await tab.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK }, tab.sid);
    await tab.cdp.send('Page.navigate', { url: server.base + url }, tab.sid);
    return tab;
  };
  const shot = async (tab, name) => {
    if (!SHOTS) return;
    await tab.settle();
    const { data } = await tab.cdp.send('Page.captureScreenshot', { format: 'png' }, tab.sid);
    fs.mkdirSync(SHOTS, { recursive: true });
    fs.writeFileSync(path.join(SHOTS, name), Buffer.from(data, 'base64'));
  };
  const inSpace = async (tab) => { await tab.waitFor('body.in-space'); await tab.waitFor('#canvas[data-workspace]:not([data-workspace=""])'); await sleep(1500); return tab; };
  const enter = async (id, as, width, mode, link = '') => inSpace(await open(`/#join=${id}${link}`, as, width, mode));
  const reload = async (tab) => { await tab.cdp.send('Page.reload', {}, tab.sid); await sleep(300); return inSpace(tab); };
  // Where the page is: 'dashboard', or the workspace on the canvas. The Dashboard's row and the workspaces' rows agree with it.
  const place = async (tab) => {
    const d = await tab.eval(`({ dash: !document.getElementById('space-dashboard').hidden, row: document.getElementById('space-dashboard-row')?.getAttribute('aria-current') === 'page', tab: document.querySelector('#layout-tabs [data-layout-tab][aria-current=page]')?.dataset.layoutTab || null, on: document.getElementById('canvas').dataset.workspace })`);
    assert.deepEqual([d.row, d.tab], d.dash ? [true, null] : [false, d.on], `the row marked is the place shown (${JSON.stringify(d)})`);
    return d.dash ? 'dashboard' : d.on;
  };
  const puts = (tab) => tab.eval('window.__puts');

  const G = (await done('admin', 'POST', '/api/spaces', { name: 'Tomb of Embers', template: 'games', members: [ctx.mia, ctx.sam] })).space.id;
  const P = (await done('admin', 'POST', '/api/spaces', { name: 'Website relaunch', template: 'project', members: [ctx.mia, ctx.sam] })).space.id;
  await done('admin', 'PATCH', `/api/users/${ctx.mia}/spaces/${G}`, { permissions: { moderator: true } });
  const patch = (id, body) => done('admin', 'PATCH', `/api/spaces/${id}`, body);
  const layouts = (as, id) => done(as, 'GET', `/api/spaces/${id}/layouts`);

  // --- entering ---------------------------------------------------------------------------------------------------
  await test('a Gaming space lands on the Conference, a Project space on the Dashboard; nothing is written', async () => {
    const g = await enter(G, 'sam');
    assert.equal(await place(g), 'conference');
    assert.equal(await g.eval("document.body.classList.contains('view-conference')"), true, 'the Conference fills the page');
    assert.deepEqual(await puts(g), []);
    await shot(g, 'games-1280-light.png');
    const p = await enter(P, 'sam');
    assert.equal(await place(p), 'dashboard');
    await shot(p, 'project-1280-light.png');
  });
  await test('from Home: the card opens where the space says, its Dashboard link and the address that names it open the Dashboard', async () => {
    const tab = await open('/', 'sam');
    await tab.waitFor(`#spaces [data-space="${G}"] a.sdk-open`);
    await sleep(600);
    assert.equal(await tab.eval(`document.querySelector('#spaces [data-space="${G}"] a[data-dashboard]').getAttribute('href')`), `/#join=${G}&dashboard`);
    await tab.eval(`document.querySelector('#spaces [data-space="${G}"] a[data-dashboard]').click()`);
    await inSpace(tab);
    assert.equal(await place(tab), 'dashboard', 'the link names the Dashboard');
    const card = await open('/', 'sam');
    await card.waitFor(`#spaces [data-space="${G}"] a.sdk-open`);
    await sleep(600);
    await card.eval(`document.querySelector('#spaces [data-space="${G}"] a.sdk-open').click()`);
    await inSpace(card);
    assert.equal(await place(card), 'conference', 'the card opens where the space says');
    assert.equal(await place(await enter(G, 'sam', 1280, 'light', '&dashboard')), 'dashboard', 'a new tab of the same link');
  });
  await test("a module's button on Home goes straight to the module, whatever the space opens on", async () => {
    const tab = await open('/', 'mia');
    const door = `#spaces [data-space="${ctx.trip}"] button[data-door]`;
    await tab.waitFor(door);
    const id = await tab.eval(`document.querySelector('${door}').dataset.door`);
    await tab.eval(`document.querySelector('${door}').click()`);
    await inSpace(tab);
    assert.notEqual(await place(tab), 'dashboard', `${id}: not the Dashboard`);
  });
  await test('an owner names a workspace: people land on it; hidden from the bar they land on the Dashboard, and on it again once it is back', async () => {
    await patch(P, { opensOn: 'calendar' });
    assert.equal(await place(await enter(P, 'sam')), 'calendar');
    const t = (await layouts('admin', P)).tabs;
    await patch(P, { tabs: { order: t.order, hide: [...t.hide, 'calendar'] } });
    assert.equal(await place(await enter(P, 'sam')), 'dashboard', 'the fallback');
    await patch(P, { tabs: { order: t.order, hide: t.hide } });
    assert.equal(await place(await enter(P, 'sam')), 'calendar');
    await patch(G, { opensOn: 'dashboard' });
    assert.equal(await place(await enter(G, 'sam')), 'dashboard', "an owner's Dashboard wins over the template");
    await patch(G, { opensOn: null });
  });
  await test("a person's own last place wins while they remember it: a workspace, then the Dashboard; landing writes nothing", async () => {
    await done('sam', 'PUT', `/api/spaces/${G}/remember-last`, { remember: true });
    const tab = await enter(G, 'sam');
    assert.equal(await place(tab), 'conference', 'nothing remembered yet: where the space says');
    assert.deepEqual(await puts(tab), [], 'landing is not a pick');
    await tab.click('[data-layout-tab=calendar]');
    await sleep(700);
    await reload(tab);
    assert.equal(await place(tab), 'calendar', 'their own workspace');
    assert.deepEqual(await puts(tab), []);
    await tab.click('#space-dashboard-row');
    await sleep(700);
    assert.deepEqual(await puts(tab), ['{"dashboard":true}'], 'the Dashboard row is a pick');
    await reload(tab);
    assert.equal(await place(tab), 'dashboard', 'their own last place, over the Conference');
    assert.equal(await tab.eval("document.getElementById('canvas').dataset.workspace"), 'calendar', 'their last workspace waits behind it, for Continue');
    await tab.click('[data-layout-tab=calendar]');
    await sleep(700);
    assert.deepEqual(await puts(tab), ['{"layout":"calendar"}'], 'the same workspace again is written: it takes the Dashboard off');
    await reload(tab);
    assert.equal(await place(tab), 'calendar');
    await done('sam', 'PUT', `/api/spaces/${G}/remember-last`, { remember: false });
    await reload(tab);
    assert.equal(await place(tab), 'conference', 'not remembering: where the space says');
  });
  await test('a phone lands on the named workspace\'s module, on the call for the Conference, and on the Dashboard', async () => {
    const view = (tab) => tab.eval("[...document.querySelectorAll('#modules-menu .sdk-tabbar-tab[aria-selected=true], #modules-menu .sdk-tabbar-tab[aria-pressed=true], #modules-menu .sdk-tabbar-tab[aria-current]')].map((b) => b.dataset.builtin || b.dataset.module).join()");
    const p = await enter(P, 'sam', 390);
    assert.equal(await p.eval("document.getElementById('space-dashboard').hidden && document.getElementById('canvas').dataset.workspace"), 'calendar');
    assert.match(await view(p), /calendar/, 'the Calendar is the view, not the chat');
    await shot(p, 'calendar-390-light.png');
    const g = await enter(G, 'sam', 390);
    assert.equal(await g.eval("document.getElementById('space-dashboard').hidden && document.getElementById('canvas').dataset.workspace"), 'conference');
    await shot(g, 'games-390-light.png');
    assert.equal(await g.eval("[...document.querySelectorAll('button')].some((b) => /^Join the call$/.test(b.textContent.trim()) && b.getClientRects().length > 0)"), true, `the call is the view, not the chat (${await view(g)})`);
    assert.equal(await g.eval('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1'), true, 'no sideways scroll');
    await patch(P, { opensOn: null });
    const d = await enter(P, 'sam', 390);
    assert.equal(await d.eval("!document.getElementById('space-dashboard').hidden"), true);
    await shot(d, 'project-390-light.png');
  });

  // --- the fields ---------------------------------------------------------------------------------------------------
  const setup = async (id, as, width = 1280, mode = 'light') => {
    const tab = await inSpace(await open(`/?setup=${id}#details`, as, width, mode));
    if (as === 'admin') await tab.waitFor('[data-section="opens-on"]:not([hidden])');
    await sleep(900);
    return tab;
  };
  const nowSaid = (tab) => tab.waitFor('#setup-opens-on-now:not([hidden])');
  const field = (tab) => tab.eval("(() => { const s = document.getElementById('setup-opens-on'); const now = document.getElementById('setup-opens-on-now'); return s && s.getClientRects().length ? { value: s.value, label: document.querySelector('label[for=setup-opens-on]').textContent, options: [...s.options].map((o) => o.textContent), now: now.hidden ? '' : now.textContent } : null; })()");
  const choose = (tab, sel, value) => tab.eval(`(() => { const s = document.querySelector('${sel}'); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await test("Configuration, an owner: the template's, the Dashboard and the workspaces in the bar; what the template says beside it; Save", async () => {
    const tab = await setup(G, 'admin');
    const l = await layouts('admin', G);
    await nowSaid(tab);
    const names = l.bar.map((id) => [...l.system, ...l.shared].find((x) => x.id === id).name);
    assert.deepEqual(await field(tab), { value: '', label: 'Opens on', options: ['Same as the template', 'Dashboard', ...names], now: 'Now: Conference.' });
    await tab.eval("document.getElementById('setup-opens-on').scrollIntoView({ block: 'center' })");
    await shot(tab, 'setup-1280-light.png');
    await choose(tab, '#setup-opens-on', 'calendar');
    assert.equal((await field(tab)).now, '', 'a choice of its own needs no line');
    assert.equal(await tab.eval("!document.querySelector('#setup-tab-details .sdk-place-dot').hidden"), true, 'Basics shows the unsaved dot');
    await tab.eval("[...document.querySelectorAll('#space-setup button')].find((b) => b.textContent.trim() === 'Save' && b.getClientRects().length).click()");
    await sleep(1500);
    assert.equal((await done('admin', 'GET', `/api/spaces/${G}`)).space.opensOn, 'calendar', 'saved');
    const again = await setup(G, 'admin');
    assert.equal((await field(again)).value, 'calendar');
    // Following the template again says what that is before Save.
    await choose(again, '#setup-opens-on', '');
    await nowSaid(again);
    assert.equal((await field(again)).now, 'Now: Conference.');
    // The chosen workspace taken off the bar: said, and still listed.
    await choose(again, '#setup-opens-on', 'calendar');
    await again.eval("document.querySelector('#setup-layout-rows [data-layout-show=calendar]').click()");
    await sleep(300);
    const off = await field(again);
    assert.deepEqual([off.value, off.now], ['calendar', "That workspace isn't in the bar, so it opens on the Dashboard."]);
    await patch(G, { opensOn: null });
    await patch(P, { opensOn: null });
    const p = await setup(P, 'admin', 390);
    await nowSaid(p);
    assert.equal((await field(p)).now, 'Now: Dashboard.');
    assert.equal(await p.eval('document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1'), true);
    await p.eval("document.getElementById('setup-opens-on').scrollIntoView({ block: 'center' })");
    await shot(p, 'setup-390-light.png');
  });
  await test('Configuration: a moderator has no Opens on, a member no Configuration', async () => {
    const mod = await setup(G, 'mia');
    assert.equal(await mod.eval("Boolean(document.querySelector('#space-setup:not([hidden])')) && !document.getElementById('setup-opens-on')"), true);
    const member = await setup(G, 'sam');
    assert.equal(await member.eval("document.body.classList.contains('setting-up') || Boolean(document.getElementById('setup-opens-on'))"), false);
  });
  await test("Manage, a template of the environment's own: Opens on lists its shown tabs, follows them, and is saved", async () => {
    await done('admin', 'POST', '/api/environment/templates', { from: 'games', id: 'mine', name: 'Mine' });
    const tab = await open('/admin#template/mine/workspace', 'admin');
    await tab.waitFor('#tpl-workspace-box [data-opens-on]');
    await sleep(900);
    const read = () => tab.eval("(() => { const s = document.querySelector('#tpl-workspace-box [data-opens-on]'); return { value: s.value, options: [...s.options].map((o) => o.textContent), shown: [...document.querySelectorAll('#tpl-workspace-box [data-tab-id]')].filter((li) => li.querySelector('[data-tab-show]').getAttribute('aria-pressed') === 'true').map((li) => li.querySelector('[data-tab-name]').textContent), note: document.querySelector('[data-opens-note]').textContent }; })()");
    const r = await read();
    assert.equal(r.value, 'conference', 'a copy of Gaming opens on the Conference');
    assert.deepEqual(r.options, ['Dashboard', ...r.shown]);
    await tab.eval("document.querySelector('#tpl-workspace-box [data-opens-on]').scrollIntoView({ block: 'center' })");
    await shot(tab, 'template-1280-light.png');
    // Its tab unpinned: the choice goes, and a line says so.
    await tab.eval("document.querySelector('#tpl-workspace-box [data-tab-id=conference] [data-tab-show]').click()");
    const off = await read();
    assert.deepEqual([off.value, off.options.includes('Conference'), off.note], ['dashboard', false, "Conference isn't in the tabs now, so it opens on the Dashboard."]);
    const save = async () => { await tab.eval("document.querySelector('#tpl-workspace-card [data-tpl-save-button]').click()"); await sleep(1500); return (await done('admin', 'GET', '/api/environment/templates/mine')).template; };
    await choose(tab, '#tpl-workspace-box [data-opens-on]', 'shared:k0');
    assert.equal((await read()).note, '');
    const t = await save();
    assert.deepEqual(t.opensOn, { shared: t.workspace.shared[0].name }, `a shared one by its name (${await tab.eval("document.querySelector('#tpl-workspace-card [data-tpl-status]').textContent")})`);
    await tab.waitFor('#tpl-workspace-box [data-opens-on]');
    await choose(tab, '#tpl-workspace-box [data-opens-on]', 'dashboard');
    assert.equal('opensOn' in (await save()), false, 'the Dashboard is no key');
    const shipped = await open('/admin#template/games/workspace', 'admin');
    await shipped.waitFor('#tpl-workspace-box .tf-read');
    assert.match(await shipped.eval("document.getElementById('tpl-workspace-box').textContent"), /Opens onConference/, 'a shipped template says it in plain words');
    assert.equal(await shipped.eval("Boolean(document.querySelector('[data-opens-on]'))"), false);
  });
  if (SHOTS) {
    const g = await enter(G, 'sam', 1280, 'dark'); await shot(g, 'games-1280-dark.png');
    const p = await enter(P, 'sam', 1280, 'dark'); await shot(p, 'project-1280-dark.png');
    const s = await setup(G, 'admin', 1280, 'dark'); await s.eval("document.getElementById('setup-opens-on').scrollIntoView({ block: 'center' })"); await shot(s, 'setup-1280-dark.png');
  }
  for (const t of tabs) if (t.problems && t.problems.length) await test('no page error', () => assert.fail(t.problems.join('; ')));
} finally {
  try { for (const t of tabs) await t.close(); } catch { /* best effort */ }
  try { if (browser) { browser.cdp.ws.close(); await stopBrowser(browser.child, browser.dir); } } catch { /* best effort */ }
  if (server) await stopServer(server);
  fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
if (failed) { console.error(`check-opens-on-page: ${failed} failed`); process.exit(1); }
console.log(`check-opens-on-page: OK (${n} checks)`);
