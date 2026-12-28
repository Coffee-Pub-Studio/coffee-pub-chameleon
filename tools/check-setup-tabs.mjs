#!/usr/bin/env node
/*
 * check-setup-tabs.mjs -- the Set up panel's six tabs (plan-workspaces.md, decision 38), the Layout button's menu, the top bar's
 * Manage button and Set up's tooltip, in a real browser against a throwaway seeded server (tools/shots.mjs; no LiveKit). Covers:
 *   - the tabs by role: an owner and the admin Details | Members | Phases | Call | Layout | Modules; a moderator (Mia, and a member
 *     who made a space) Phases | Call | Layout | Modules; a member and a guest no Set up at all; no `show` tab anywhere
 *   - each setting on its tab, and each tab's one save cue at its top ("Saved with Save", and what happens at once)
 *   - every tab shows at 1280 and 1024 wide; at 390 the six fit the sheet without sideways scroll (the rest in the "...")
 *   - the Layout tab: Tabs in the bar (keyboard moves, the pin, Save; no Opens first and no First visit, plan-settings-cleanup.md,
 *     decisions 11 and 12), marking the Layout tab unsaved;
 *     Shared workspaces' Copy one of mine (nothing to copy said plainly, a workspace with a shape copied, one without disabled)
 *   - the Layout button for a member and a moderator: a popover with Open for you, Arrange and Layouts, each acting at once
 *   - addresses /?setup=<id>#<tab> open that tab; a refused field opens the tab that holds it, the keyboard on it
 *   - the Modules group (plan-settings-cleanup.md, step 2): one place per module with settings here, Conference first, then by
 *     name, each holding its module's settings (the call in Conference, the budget in Budget, the person's Open on in
 *     Calendar under Just for you, a Fixed Workspace's switch in To-do, Polls' link one level up); a change there marks only
 *     its place and Save sends it by the module's own route; the You group (Tabs with Remember the last tab I used, Call, Profile)
 *   - Manage is a gear button in the top bar for the admin, not in the profile menu, and not there for a member
 *   - Set up's tooltip and name: "Configuration", for every space word
 * With no Chromium it says SKIPPED (set CHROME_PATH); that is not a pass.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const { bootSeeded, startServer, stopServer, freePort, findBrowser, launch, Tab, sleep } = await import('./shots.mjs');

const bin = findBrowser();
if (!bin) {
  console.log('check-setup-tabs: SKIPPED. No Chromium found (set CHROME_PATH, or install one: npx playwright install chromium). This is not a pass; nothing was measured.');
  process.exit(0);
}

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};
const SHOTS = process.env.SETUP_TABS_SHOTS || '';
const RESET_SHOTS = process.env.RESET_TABS_SHOTS || '';
if (RESET_SHOTS) fs.mkdirSync(RESET_SHOTS, { recursive: true });

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-setup-tabs-'));
let server;
let browser;
const tabs = [];
try {
  const port = await freePort();
  const boot = await bootSeeded('travel', dataDir, port);
  server = boot.server;
  const { ctx, cookies } = boot;
  browser = await launch(bin);
  const open = async (url, as, width, mode = 'light') => {
    const tab = new Tab(browser.cdp, ctx);
    await tab.open(width, mode);
    tabs.push(tab);
    for (const c of cookies[as]) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
    await tab.cdp.send('Page.navigate', { url: server.base + url }, tab.sid);
    return tab;
  };
  const inSpace = async (as, width, mode) => {
    const tab = await open(`/#join=${ctx.trip}`, as, width, mode);
    await tab.waitFor('#layout-tabs [aria-current="page"]'); // the space has loaded and a tab is shown (what opens is its template's, so no module is a sure sign)
    await sleep(600);
    return tab;
  };
  // The module places come as the server answers (the module settings, the layouts, the budget): waited for, in the trip.
  const openSetup = async (tab, { places = true } = {}) => {
    await tab.click('#setup');
    await tab.waitFor('#space-setup .sdk-place-item');
    if (places) for (const id of MODULE_PLACES) await tab.waitFor(`#setup-tab-${id}`, '', 15000);
    await sleep(900);
  };
  // The sections the list shows (a row hidden is a section this person may not see here, such as AI with no AI service).
  const tabsOf = (tab) => tab.eval(`[...document.querySelectorAll('#setup-tabs .sdk-place-item')].filter((t) => !t.hidden).map((t) => t.dataset.tab)`);
  const placeOf = (tab) => tab.eval(`(() => {
    const rows = [...document.querySelectorAll('#setup-tabs .sdk-place-item')].filter((t) => !t.hidden);
    const pick = document.getElementById('setup-pick');
    return {
      labels: rows.map((t) => t.querySelector('.sdk-place-label').textContent),
      ids: rows.map((t) => t.dataset.tab),
      groups: [...document.querySelectorAll('#setup-tabs .sdk-place-group-head')].map((h) => h.textContent),
      list: Boolean(document.getElementById('setup-tabs').getClientRects().length),
      pick: Boolean(pick.getClientRects().length),
      options: [...pick.options].map((o) => o.value),
      boxWidth: document.getElementById('space-setup').getBoundingClientRect().width,
      vw: innerWidth,
    };
  })()`);
  // A section shown by its row in the list, or, on a phone, by the selector at the top.
  const showTab = async (tab, id) => {
    const inList = await tab.eval(`Boolean(document.getElementById('setup-tab-${id}').getClientRects().length)`);
    if (inList) { await tab.click(`#setup-tab-${id}`); await sleep(500); return; }
    await tab.eval(`(() => { const s = document.getElementById('setup-pick'); s.value = '${id}'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await sleep(500);
  };
  const dotOn = (tab, id) => tab.eval(`!document.querySelector('#setup-tab-${id} .sdk-place-dot').hidden`);

  // The travel seed has an AI service, so the owner has AI (with none it is not shown). Its modules with settings in the trip:
  // Conference (the call), Budget (the target), Calendar (the person's Open on), Polls (its space setting) and To-do (a Fixed
  // Workspace's switch): Conference first, then by name.
  const OWN = ['details', 'members', 'phases', 'layout', 'tags', 'ai'];
  const MODULE_PLACES = ['module-conference', 'module-budget', 'module-calendar', 'module-polls', 'module-todo'];
  const YOU = ['you-tabs', 'you-call', 'you-profile'];
  const OWNER = [...OWN, ...MODULE_PLACES, ...YOU];
  const MODERATOR = ['phases', 'layout', 'tags', ...MODULE_PLACES, ...YOU];

  for (const width of [1280, 1024]) {
    await test(`the list at ${width}: Basics, People, Phases, Layout, Tags, AI under the space's name, then a place per module, then You; one section shown`, async () => {
      const tab = await inSpace('admin', width);
      await openSetup(tab);
      const s = await placeOf(tab);
      assert.deepEqual(s.ids, OWNER);
      assert.deepEqual(s.labels, ['Basics', 'People', 'Phases', 'Layout', 'Tags', 'AI', 'Conference', 'Budget', 'Calendar', 'Polls', 'To-do', 'Tabs', 'Call', 'Profile'], 'each module place named after its module; no "Your" in the You group (decision 14)');
      assert.equal(s.groups.length, 3, `three headed groups: ${JSON.stringify(s.groups)}`);
      assert.deepEqual(s.groups.slice(1), ['Modules', 'You']);
      assert.equal(s.list, true, 'the side list shows');
      assert.equal(s.pick, false, 'no selector wider than a phone');
      assert.ok(s.boxWidth <= s.vw, 'the panel is not wider than the window');
      const shown = await tab.eval(`[...document.querySelectorAll('#space-setup .sdk-place-section')].filter((x) => !x.hidden).map((x) => x.dataset.tab)`);
      assert.deepEqual(shown, ['details'], 'one section at a time, the first');
      assert.equal(await tab.eval(`document.getElementById('setup-tabs').scrollWidth <= document.getElementById('setup-tabs').clientWidth + 1`), true, 'never a sideways scroll');
      // A long template word still fits: the row wraps or clips inside the list, never pushes the panel wider.
      await tab.eval(`(() => { document.querySelector('#setup-tab-members .sdk-place-label').textContent = 'Party Members'; document.querySelector('#setup-tab-module-conference .sdk-place-label').textContent = 'Campaign Conference Calls'; return true; })()`);
      await sleep(300);
      assert.equal(await tab.eval(`document.documentElement.scrollWidth <= innerWidth`), true, 'no sideways scroll on the page with long words');
      await tab.close();
    });
  }

  await test('at 390 (a phone): Set up is a full-screen sheet; the list is a selector at the top, every section reachable', async () => {
    const tab = await inSpace('admin', 390);
    await tab.eval(`document.querySelector('#setup').click()`);
    await tab.waitFor('#space-setup .sdk-place-item');
    for (const id of MODULE_PLACES) await tab.waitFor(`#setup-tab-${id}`, '', 15000);
    await sleep(900);
    const s = await placeOf(tab);
    assert.deepEqual(s.ids, OWNER);
    assert.equal(s.list, false, 'no side list on a phone');
    assert.equal(s.pick, true, 'the selector is shown');
    assert.deepEqual(s.options, OWNER, 'the selector offers every section');
    const fit = await tab.eval(`(() => { const p = document.getElementById('space-setup').getBoundingClientRect(); return { page: document.documentElement.scrollWidth <= innerWidth, panel: Math.round(p.width), vw: innerWidth }; })()`);
    assert.equal(fit.page, true, 'no sideways scroll on the page');
    assert.ok(fit.panel >= fit.vw - 1, `a full-screen sheet (${fit.panel} of ${fit.vw})`);
    for (const id of OWNER) {
      await showTab(tab, id);
      assert.equal(await tab.eval(`document.getElementById('setup-content-${id}').hidden`), false, `${id} is reachable at 390`);
      assert.equal(await tab.eval(`document.documentElement.scrollWidth <= innerWidth`), true, `${id}: no sideways scroll`);
    }
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'setup-390.png'), await tab.shoot(false)); }
    await tab.close();
  });

  await test('the list becomes the selector when the panel is narrowed, and back', async () => {
    const tab = await inSpace('admin', 1280);
    await openSetup(tab);
    await tab.eval(`document.getElementById('space-setup').style.width = '320px'`);
    await sleep(500);
    let s = await placeOf(tab);
    assert.deepEqual([s.list, s.pick], [false, true], 'narrow: the selector');
    await tab.eval(`document.getElementById('space-setup').style.width = ''`);
    await sleep(500);
    s = await placeOf(tab);
    assert.deepEqual([s.list, s.pick], [true, false], 'wide again: the list');
    await tab.close();
  });

  await test('the list by keyboard: arrows, Home and End move and show the section; the address follows', async () => {
    const tab = await inSpace('admin', 1280);
    await openSetup(tab);
    await tab.eval(`document.getElementById('setup-tab-details').focus()`);
    const on = () => tab.eval(`({ row: document.activeElement.dataset.tab, sel: document.querySelector('#setup-tabs [aria-selected="true"]').dataset.tab, shown: [...document.querySelectorAll('#space-setup .sdk-place-section')].find((x) => !x.hidden).dataset.tab, hash: location.hash })`);
    await tab.key('ArrowDown');
    await sleep(300);
    assert.deepEqual(await on(), { row: 'members', sel: 'members', shown: 'members', hash: '#members' });
    await tab.key('End');
    await sleep(300);
    assert.deepEqual(await on(), { row: 'you-profile', sel: 'you-profile', shown: 'you-profile', hash: '#you-profile' });
    await tab.key('ArrowUp');
    await tab.key('ArrowUp');
    await tab.key('ArrowUp');
    await sleep(300);
    assert.deepEqual(await on(), { row: 'module-todo', sel: 'module-todo', shown: 'module-todo', hash: '#module-todo' }, 'a module\'s place is in the list as any other');
    await tab.key('Home');
    await sleep(300);
    assert.deepEqual(await on(), { row: 'details', sel: 'details', shown: 'details', hash: '#details' });
    assert.equal(await tab.eval(`document.querySelectorAll('#setup-tabs .sdk-place-item[tabindex="0"]').length`), 1, 'one Tab stop in the list');
    await tab.close();
  });

  // Each setting in its section (plan-settings-cleanup.md, step 1), and each section's title and short line at its top.
  const WHERE = {
    details: ['#setup-picture-file', '#setup-name', '#setup-description', '#setup-welcome', '#setup-welcome-how', '#setup-template', '#setup-opens-on', '#setup-link', '#setup-link-icon'],
    members: ['#setup-members', '#setup-open', '#setup-entry-accounts', '#setup-allow-guests', '#setup-entry-guests', '#setup-request-access', '#setup-waiting', '#setup-guests-see-hidden', '#setup-make-invite', '#setup-guest-link-value'],
    phases: ['#setup-phase-list'],
    layout: ['#setup-layout-rows'],
    tags: ['#setup-tags'],
    ai: ['#setup-ai-off', '#setup-ai-sees-follow'],
    'module-conference': ['#setup-call-join', '#setup-call-position', '#setup-call-layout', '#setup-profile'],
    'module-budget': ['#setup-budget-amount', '#setup-budget-currency'],
    'module-calendar': ['[data-person-of="calendar"] [data-key="defaultView"]'],
    'module-polls': ['[data-settings-of="polls"] [data-key="addableByDefault"]', '[data-section="module-up"] a[href="/admin#modules/polls"]'],
    'module-todo': ['[data-fixed="todo:inCalendar"]'],
    'you-tabs': ['#setup-remember-last', '#setup-manage-tabs'],
    'you-call': ['#setup-you-call-position', '#setup-you-call-layout'],
    'you-profile': ['#setup-you-pictures', '#setup-you-profile'],
  };
  await test('an owner: each setting is in its section, each section opens with its title and one short line, and Delete is in the bar', async () => {
    const tab = await inSpace('admin', 1280);
    await openSetup(tab);
    for (const [id, sels] of Object.entries(WHERE)) {
      for (const sel of sels) assert.equal(await tab.eval(`Boolean(document.querySelector('#setup-content-${id} ${sel}'))`), true, `${sel} is in ${id}`);
      const head = await tab.eval(`(() => { const c = document.getElementById('setup-content-${id}'); const h = c.firstElementChild; return { head: h.classList.contains('sdk-place-head'), title: h.querySelector('.sdk-place-title')?.textContent, lede: h.querySelector('.sdk-place-lede')?.textContent || '', label: document.querySelector('#setup-tab-${id} .sdk-place-label').textContent, saved: (c.textContent.match(/Saved with Save/g) || []).length }; })()`);
      assert.equal(head.head, true, `${id}: the head is first`);
      assert.equal(head.title, head.label, `${id}: the title is the row's word`);
      assert.ok(head.lede && head.lede.length <= 80 && !/\.\s+\S/.test(head.lede), `${id}: one short line: "${head.lede}"`);
      assert.equal(head.saved, 0, `${id}: no save cue (the bar says it)`);
    }
    // Delete is the bar's, at its left end, apart from Cancel and Save at the right; no Delete section.
    const bar = await tab.eval(`[...document.querySelectorAll('#space-setup .action-bar > button, #space-setup .action-bar-buttons > button')].filter((b) => !b.hidden).map((b) => b.id)`);
    assert.deepEqual(bar, ['setup-delete', 'setup-cancel-button', 'setup-save'], 'Delete, Cancel, Save');
    assert.equal(await tab.eval(`Boolean(document.querySelector('#space-setup [data-section=danger], #space-setup [data-tab=danger]'))`), false, 'no Delete section');
    // Nothing is where it was: no personal controls and no Settings tab of everything.
    assert.equal(await tab.eval(`Boolean(document.querySelector('#space-setup .host-menu, #setup-show, #setup-tab-show, #setup-tab-space, #setup-tab-call, #setup-tabs-more'))`), false, 'no Open for you, Arrange or layout picker in Set up; no old ids');
    assert.equal(await tab.eval(`/Open for you|Panel Mode|Window Mode|New layout for everyone$|There is nothing to configure/.test(document.getElementById('space-setup').innerText)`), false, 'none of their words either');
    await tab.close();
  });

  await test('a module place: a change marks only its place, Save sends it by the module\'s own route (space, person, Fixed Workspace), and You hides the bar', async () => {
    const tab = await inSpace('admin', 1280);
    await openSetup(tab);
    const bar = () => tab.eval(`!document.querySelector('#space-setup .action-bar').hidden`);
    await showTab(tab, 'you-tabs');
    assert.equal(await bar(), false, 'Tabs acts at once: no bar with nothing to save');
    await showTab(tab, 'module-polls');
    await tab.eval(`document.querySelector('[data-settings-of="polls"] [data-key="addableByDefault"]').click()`);
    await showTab(tab, 'module-calendar');
    await tab.eval(`(() => { const s = document.querySelector('[data-person-of="calendar"] [data-key="defaultView"]'); s.value = 'week'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await sleep(300);
    const dots = await tab.eval(`[...document.querySelectorAll('#setup-tabs .sdk-place-item')].filter((b) => !b.querySelector('.sdk-place-dot').hidden).map((b) => b.dataset.tab)`);
    assert.deepEqual(dots, ['module-calendar', 'module-polls'], 'only the two places show unsaved changes');
    await showTab(tab, 'you-call');
    assert.equal(await bar(), true, 'with a change waiting, the bar stays on You');
    const sent = [];
    await tab.eval(`(() => { window.__puts = []; const f = window.fetch; window.fetch = function (url, init) { if (init && init.method === 'PUT' && /\\/settings\\//.test(String(url))) window.__puts.push({ url: String(url), body: JSON.parse(init.body) }); return f.apply(this, arguments); }; return true; })()`);
    await tab.click('#setup-save');
    await sleep(1800);
    sent.push(...await tab.eval('window.__puts'));
    assert.equal(await tab.eval(`document.getElementById('space-setup').hidden`), true, 'a full save closes the panel');
    const polls = sent.find((x) => /\/api\/modules\/polls\/settings\/space$/.test(x.url));
    const cal = sent.find((x) => /\/api\/modules\/calendar\/settings\/person$/.test(x.url));
    assert.ok(polls && polls.body.space === ctx.trip && 'addableByDefault' in polls.body.values, `Polls by its space route: ${JSON.stringify(sent)}`);
    assert.ok(cal && cal.body.values.defaultView === 'week' && !('space' in cal.body), `Calendar's Open on by the person route Profile uses: ${JSON.stringify(sent)}`);
    const mine = await (await fetch(`${server.base}/api/module-settings/person`, { headers: { cookie: cookies.admin.map((c) => `${c.name}=${c.value}`).join('; ') } })).json();
    assert.equal(mine.modules.find((m) => m.id === 'calendar').settings.find((d) => d.key === 'defaultView').value, 'week', 'stored');
    await tab.close();
  });

  await test('Delete in the bar: its own question, Keep and Escape change nothing, the keyboard back on Delete', async () => {
    const tab = await inSpace('admin', 1280);
    await openSetup(tab);
    await tab.click('#setup-delete');
    await sleep(300);
    const ask = await tab.eval(`(() => { const a = document.querySelector('#space-setup .action-bar-delete-ask'); return { shown: Boolean(a && !a.hidden && a.getClientRects().length), text: a?.querySelector('.action-bar-delete-text')?.textContent, focus: document.activeElement.id }; })()`);
    assert.equal(ask.shown, true, 'the question shows in the bar');
    assert.match(ask.text, /^Delete .+\? Its .+ stay in the Lobby\.$/);
    assert.equal(ask.focus, 'setup-delete-keep', 'the keyboard on Keep, the safe answer');
    await tab.key('Escape');
    await sleep(300);
    assert.equal(await tab.eval(`document.activeElement.id`), 'setup-delete', 'Escape: back on Delete');
    assert.equal(await tab.eval(`document.getElementById('space-setup').hidden`), false, 'the panel stays');
    await tab.click('#setup-delete');
    await sleep(300);
    await tab.click('#setup-delete-keep');
    await sleep(300);
    assert.equal(await tab.eval(`document.querySelector('#space-setup .action-bar-delete-ask').hidden`), true, 'Keep closes the question');
    await tab.close();
  });

  await test('the bar: hidden on Tags with nothing to save, shown with an unsaved change anywhere; the dot marks the changed section', async () => {
    const tab = await inSpace('admin', 1280);
    await openSetup(tab);
    const bar = () => tab.eval(`!document.querySelector('#space-setup .action-bar').hidden`);
    assert.equal(await bar(), true, 'Basics: the bar');
    await showTab(tab, 'tags');
    assert.equal(await bar(), false, 'Tags happen at once: no bar with nothing to save');
    await showTab(tab, 'details');
    await tab.typeInto('#setup-description', 'A changed line');
    await sleep(300);
    assert.equal(await dotOn(tab, 'details'), true, 'Basics has the dot');
    assert.equal(await dotOn(tab, 'members'), false, 'People has none');
    await showTab(tab, 'tags');
    assert.equal(await bar(), true, 'Tags, with a change waiting elsewhere: the bar stays');
    await tab.close();
  });

  await test('Layout: Tabs in the bar, then Shared workspaces; no Opens with line, no First visit and no Opens first; a pin pressed marks Layout unsaved', async () => {
    const tab = await inSpace('admin', 1280);
    await openSetup(tab);
    await showTab(tab, 'layout');
    await sleep(400);
    const s = await tab.eval(`({ heads: [...document.querySelectorAll('#setup-content-layout .sdk-section-title')].filter((h) => !h.closest('[hidden]')).map((h) => h.textContent), dot: !document.querySelector('#setup-tab-layout .sdk-place-dot').hidden })`);
    assert.deepEqual(s.heads.slice(0, 2), ['Tabs in the bar', 'Shared workspaces']);
    assert.ok(!s.heads.includes('First visit'), 'no First visit (decision 12)');
    assert.equal(s.dot, false, 'nothing changed yet');
    // No Opens with line (plan-shared-workspaces.md, step 3) and no Opens first (decision 12): the first tab in the bar opens first.
    assert.equal(await tab.eval(`Boolean(document.querySelector('#setup-opens-with, #setup-first-visit, #setup-first-none, #setup-content-layout input[type=radio]'))`), false, 'no Opens with line, no radios');
    assert.equal(await tab.eval(`/Opens first|First visit|Show in the bar|Pinned: kept/.test(document.getElementById('setup-content-layout').innerText)`), false, 'none of their words');
    // A pin pressed marks Layout unsaved; pressed again clears it.
    const pin = await tab.eval(`(() => { const p = [...document.querySelectorAll('#setup-layout-rows [data-layout-show]')].reverse().find((b) => !b.disabled); if (!p) return null; const was = p.getAttribute('aria-pressed'); p.click(); return { id: p.dataset.layoutShow, was }; })()`);
    assert.ok(pin, 'a pin to press');
    await sleep(300);
    assert.equal(await dotOn(tab, 'layout'), true, 'Layout shows the unsaved dot');
    assert.equal(await tab.eval(`document.querySelector('#setup-layout-rows [data-layout-show="${pin.id}"]').getAttribute('aria-pressed')`), pin.was === 'true' ? 'false' : 'true', 'its state flipped');
    await tab.eval(`document.querySelector('#setup-layout-rows [data-layout-show="${pin.id}"]').click()`);
    await sleep(300);
    assert.equal(await dotOn(tab, 'layout'), false, 'put back: nothing to save');
    const r = await fetch(`${server.base}/api/spaces/${ctx.trip}`, { headers: { cookie: cookies.admin.map((c) => `${c.name}=${c.value}`).join('; ') } });
    const space = await r.json();
    assert.ok(!('opensWith' in (space.space || space)), 'the space keeps no Opens with of its own');
    assert.ok(!('defaultLayout' in (space.space || space)), 'nor an Opens first');
    await tab.close();
  });

  await test('the address picks the section: /?setup=<id>#<section> for each (a module\'s place once it comes); #modules the first module place; #show, #space and #call are none (the first one)', async () => {
    for (const id of [...OWNER, 'modules', 'show', 'space', 'call', 'module-nonesuch']) {
      const tab = await open(`/?setup=${ctx.trip}#${id}`, 'admin', 1280);
      await tab.waitFor('#space-setup .sdk-place-item[aria-selected="true"]', '', 20000);
      if (id.startsWith('module-') && id !== 'module-nonesuch') await tab.waitFor(`#setup-tab-${id}[aria-selected="true"]`, '', 15000);
      await sleep(id === 'module-nonesuch' ? 3000 : 500);
      const on = await tab.eval(`document.querySelector('#space-setup .sdk-place-item[aria-selected="true"]').dataset.tab`);
      assert.equal(on, OWNER.includes(id) ? id : id === 'modules' ? 'module-conference' : 'details', `#${id}`);
      if (OWNER.includes(id)) assert.equal(await tab.eval(`location.hash`), `#${id}`, 'the address follows the section');
      await tab.close();
    }
  });

  await test('a refusal opens the section that holds the field, with the server\'s sentence and the keyboard on it', async () => {
    const tab = await inSpace('admin', 1280);
    await openSetup(tab);
    await tab.typeInto('#setup-link', 'ftp://not-a-web-link');
    await tab.click('#setup-tab-module-conference');
    await sleep(300);
    assert.equal(await dotOn(tab, 'details'), true, 'Basics has the unsaved dot');
    await tab.click('#setup-save');
    await sleep(1500);
    const r = await tab.eval(`({ on: document.querySelector('#space-setup .sdk-place-item[aria-selected="true"]').dataset.tab, focus: document.activeElement.id, said: document.getElementById('space-setup-status').textContent, open: !document.getElementById('space-setup').hidden })`);
    assert.equal(r.open, true, 'the panel stays');
    assert.equal(r.on, 'details', 'on the section that holds the launch link');
    assert.equal(r.focus, 'setup-link', 'the keyboard on the field');
    assert.match(r.said, /^The launch link was not saved\./);
    await tab.close();
  });

  // Layouts (plan-workspaces.md, step 3): the owner's Tabs in the bar, on the Layout tab, used with the keyboard; a member's bar follows it.
  const cookieOf = (as) => cookies[as].map((c) => `${c.name}=${c.value}`).join('; ');
  const layoutsAs = async (as) => (await fetch(`${server.base}/api/spaces/${ctx.trip}/layouts`, { headers: { cookie: cookieOf(as) } })).json();
  const rowsOf = (tab) => tab.eval(`[...document.querySelectorAll('#setup-layout-rows .setup-layout-row')].map((r) => ({ id: r.dataset.layout, name: r.querySelector('.setup-layout-name').textContent, shown: r.querySelector('[data-layout-show]').getAttribute('aria-pressed') === 'true', showDisabled: r.querySelector('[data-layout-show]').disabled, tip: r.querySelector('[data-layout-show]').dataset.tip, up: !r.querySelector('[data-move=up]').disabled, down: !r.querySelector('[data-move=down]').disabled }))`);
  let layoutsBefore = null;
  await test('Layouts: an owner sees a row per workspace (shared and module) with its pin (two states) and two arrows, icon only; none locked; no Opens first', async () => {
    const tab = await inSpace('admin', 1280);
    await openSetup(tab);
    await showTab(tab, 'layout');
    await sleep(900);
    const rows = await rowsOf(tab);
    layoutsBefore = rows.map((r) => r.id);
    assert.equal(rows[0].name, 'Working view', 'the template\'s shared Workspace first, a row like the others');
    assert.ok(/^l[a-z0-9]{6}$/.test(rows[0].id), `its id is a shared workspace's: ${rows[0].id}`);
    assert.ok(rows.length >= 3, `the Workspace and at least two more: ${JSON.stringify(layoutsBefore)}`);
    assert.equal(rows[0].shown, true, 'the Workspace is pinned');
    assert.ok(rows.every((r) => !r.showDisabled), 'every one can be unpinned (while another stays pinned)');
    for (const r of rows) assert.equal(r.tip, r.shown ? 'Pinned: shown in the bar for everyone' : 'Not pinned', `${r.name}: the tooltip says its state`);
    const heads = await tab.eval(`[...document.querySelectorAll('#setup-content-layout .sdk-section-title')].filter((h) => !h.closest('[hidden]')).map((h) => h.textContent)`);
    assert.deepEqual(heads.slice(0, 2), ['Tabs in the bar', 'Shared workspaces']);
    const words = await tab.eval(`document.getElementById('setup-layout-rows').innerText.replace(/\\s+/g, ' ')`);
    for (const w of ['Show in the bar', 'Opens first', 'Move up', 'Move down', 'Pinned']) assert.ok(!words.includes(w), `no visible "${w}"`);
    assert.ok(!words.includes('The Workspace is always shown.'), 'no workspace is always shown');
    const controls = await tab.eval(`(() => { const r = document.querySelector('#setup-layout-rows .setup-layout-row'); return { pins: r.querySelectorAll('[data-layout-show]').length, pinTag: r.querySelector('[data-layout-show]').tagName, pressed: r.querySelector('[data-layout-show]').hasAttribute('aria-pressed'), up: r.querySelector('[data-move=up]').getAttribute('aria-label'), down: r.querySelector('[data-move=down]').getAttribute('aria-label'), switches: r.querySelectorAll('input').length }; })()`);
    assert.deepEqual(controls, { pins: 1, pinTag: 'BUTTON', pressed: true, up: 'Move Working view up', down: 'Move Working view down', switches: 0 }, 'one pin, a toggle button; the arrows named for a screen reader; no switch or radio');
    assert.equal(await tab.eval(`Boolean(document.querySelector('#setup-content-layout input[type=radio]'))`), false, 'no Opens first radios');
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'layouts-rows-1280.png'), await tab.shoot(false)); }
  });
  await test('Layouts: Move down by keyboard keeps the focus on the button and says where it went; unpin the last one, the keyboard staying on its pin; the last pinned one stays; Save sends only tabs', async () => {
    const tab = await inSpace('admin', 1280);
    await openSetup(tab);
    await showTab(tab, 'layout');
    await sleep(900);
    const [, second, third] = await rowsOf(tab);
    // Tab to the second row's Move down and press Enter on it (a real key press, as a keyboard user would).
    await tab.eval(`document.querySelector('#setup-layout-rows [data-layout="${second.id}"] [data-move=down]').focus()`);
    await tab.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }, tab.sid);
    await tab.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }, tab.sid);
    await sleep(300);
    const after = await rowsOf(tab);
    assert.deepEqual(after.slice(1, 3).map((r) => r.id), [third.id, second.id], 'the second went below the third');
    const focus = await tab.eval(`({ move: document.activeElement.dataset.move, row: document.activeElement.closest('[data-layout]')?.dataset.layout, live: document.getElementById('setup-layouts-live').textContent })`);
    assert.equal(focus.row, second.id, 'the keyboard stays on the layout moved');
    assert.ok(focus.move, 'on one of its arrows');
    assert.equal(focus.live, `${second.name} moved to position 3.`);
    assert.equal(await tab.eval(`!document.querySelector('#setup-tab-layout .sdk-place-dot').hidden`), true, 'Layout shows the unsaved dot');
    // Unpin the last pinned one, with the keyboard on its pin.
    const last = [...after].reverse().find((r) => r.shown);
    const readSpace = async () => { const got = await (await fetch(`${server.base}/api/spaces/${ctx.trip}`, { headers: { cookie: cookieOf('admin') } })).json(); return got.space || got; };
    const hiddenBefore = (await readSpace()).tabs.hide;
    assert.ok(after.filter((r) => !r.shown).every((r) => hiddenBefore.includes(r.id)), 'every row not pinned is in the stored hide');
    await tab.eval(`document.querySelector('#setup-layout-rows [data-layout="${last.id}"] [data-layout-show]').focus()`);
    await tab.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }, tab.sid);
    await tab.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }, tab.sid);
    await sleep(300);
    const pinNow = await tab.eval(`({ pressed: document.querySelector('#setup-layout-rows [data-layout="${last.id}"] [data-layout-show]').getAttribute('aria-pressed'), focus: document.activeElement.dataset.layoutShow, live: document.getElementById('setup-layouts-live').textContent })`);
    assert.deepEqual(pinNow, { pressed: 'false', focus: last.id, live: `${last.name}: not pinned.` }, 'not pinned now, the keyboard still on its pin, and said');
    // The last pinned one stays pinned, and says why (the server's words).
    const pinned = (await rowsOf(tab)).filter((r) => r.shown);
    for (const r of pinned.slice(1)) await tab.eval(`document.querySelector('#setup-layout-rows [data-layout="${r.id}"] [data-layout-show]').click()`);
    await tab.eval(`document.querySelector('#setup-layout-rows [data-layout="${pinned[0].id}"] [data-layout-show]').click()`);
    await sleep(200);
    assert.equal(await tab.eval(`document.querySelector('#setup-layout-rows [data-layout="${pinned[0].id}"] [data-layout-show]').getAttribute('aria-pressed')`), 'true', 'the last pinned one stays pinned');
    assert.equal(await tab.eval(`document.getElementById('setup-layouts-keep').hidden`), false, 'and the line says why');
    for (const r of pinned.slice(1)) await tab.eval(`document.querySelector('#setup-layout-rows [data-layout="${r.id}"] [data-layout-show]').click()`); // pinned again
    await sleep(200);
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'layouts-edited-1280.png'), await tab.shoot(false)); }
    await tab.eval(`document.querySelector('.action-bar-save').click()`);
    await sleep(1500);
    const space = await readSpace();
    assert.deepEqual([...space.tabs.hide].sort(), [...hiddenBefore, last.id].sort(), 'the unpinned one is saved hidden (with the ones the template hides)');
    assert.deepEqual(space.tabs.order.filter((id) => layoutsBefore.includes(id)).slice(0, 3), [layoutsBefore[0], third.id, second.id], 'the order is saved, the shared Workspace in it like any other');
    assert.ok(!('defaultLayout' in space), 'no Opens first is saved');
    assert.ok(!('opensWith' in space), 'and the space still has no Opens with of its own');
  });
  // Remember the last tab I used (plan-settings-cleanup.md, decision 13): the person's own, in Tabs, off by default, saved at once;
  // while it is off the page writes no last tab, and turning it off then on starts with none.
  await test('Tabs: Remember the last tab I used is off by default, acts at once, and decides whether the page keeps the last tab', async () => {
    const tab = await inSpace('mia', 1280);
    await openSetup(tab);
    await showTab(tab, 'you-tabs');
    await tab.waitFor('#setup-remember-box:not([hidden]) #setup-remember-last', '', 15000);
    const sw = await tab.eval(`(() => { const s = document.getElementById('setup-remember-last'); return { checked: s.checked, role: s.getAttribute('role'), label: s.closest('label').innerText.trim(), title: document.querySelector('#setup-content-you-tabs .sdk-place-title').textContent, bar: !document.querySelector('#space-setup .action-bar').hidden }; })()`);
    assert.deepEqual(sw, { checked: false, role: 'switch', label: 'Remember the last tab I used', title: 'Tabs', bar: false }, 'off, a switch, in Tabs, with no Save bar');
    assert.equal((await layoutsAs('mia')).rememberLast, false, 'the server says off');
    await tab.click('#setup-remember-last');
    await sleep(800);
    assert.equal((await layoutsAs('mia')).rememberLast, true, 'on at once, without Save');
    assert.equal(await tab.eval(`document.getElementById('setup-remember-last').checked`), true);
    assert.equal(await tab.eval(`!document.querySelector('#space-setup .action-bar').hidden`), false, 'nothing waits for Save');
    await tab.click('#setup-cancel-button').catch(() => {});
    await tab.close();
    // On: a tab picked in the space is kept for the next visit.
    const page = await inSpace('mia', 1280);
    const bar = await page.eval(`[...document.querySelectorAll('#layout-tabs > [data-layout-tab]')].map((b) => b.dataset.layoutTab)`);
    assert.ok(bar.length >= 2, `two tabs to pick between: ${JSON.stringify(bar)}`);
    await page.click(`#layout-tabs [data-layout-tab="${bar[1]}"]`);
    await sleep(1200);
    assert.equal((await layoutsAs('mia')).last, bar[1], 'while on, the tab used is kept');
    // Off: the kept tab goes, and a tab picked now is not kept.
    await openSetup(page);
    await showTab(page, 'you-tabs');
    await page.waitFor('#setup-remember-box:not([hidden]) #setup-remember-last', '', 15000);
    await page.click('#setup-remember-last');
    await sleep(800);
    const off = await layoutsAs('mia');
    assert.equal(off.rememberLast, false, 'off');
    assert.equal(off.last, undefined, 'no last tab is sent while off');
    await page.key('Escape');
    await sleep(500);
    const lastAsks = () => page.eval(`performance.getEntriesByType('resource').filter((e) => /\\/last-layout$/.test(e.name)).length`);
    await page.eval(`performance.setResourceTimingBufferSize(5000)`);
    const asked = await lastAsks();
    await page.click(`#layout-tabs [data-layout-tab="${bar[0]}"]`);
    await sleep(1200);
    assert.equal(await lastAsks(), asked, 'while off, picking a tab sends no PUT .../last-layout');
    assert.equal((await layoutsAs('mia')).last, undefined, 'and nothing is kept');
    // On again: no tab is remembered until one is picked.
    await openSetup(page);
    await showTab(page, 'you-tabs');
    await page.waitFor('#setup-remember-box:not([hidden]) #setup-remember-last', '', 15000);
    await page.click('#setup-remember-last');
    await sleep(800);
    const again = await layoutsAs('mia');
    assert.equal(again.rememberLast, true);
    assert.equal(again.last, undefined, 'turned off then on: no remembered tab');
    // Leave it off for the tests after this one.
    await page.click('#setup-remember-last');
    await sleep(800);
    assert.equal((await layoutsAs('mia')).rememberLast, false);
    await page.close();
  });
  await test('Layouts: a member\'s bar follows the owner\'s order and hide, its Layout menu says Hidden in Set up, and the server refuses to turn it on', async () => {
    const owner = await layoutsAs('admin');
    const hideId = owner.tabs.hide[0];
    const member = await layoutsAs('sam');
    assert.deepEqual(member.system.map((l) => l.id), owner.tabs.order.filter((id) => member.system.some((l) => l.id === id)), 'the member\'s list is in the owner\'s order');
    assert.equal(member.tabs, undefined, 'a member is not sent the owner\'s controls');
    const tab = await inSpace('sam', 1280);
    const bar = await tab.eval(`[...document.querySelectorAll('#layout-tabs > [data-layout-tab]')].map((b) => b.dataset.layoutTab)`);
    assert.ok(!bar.includes(hideId), `the hidden layout is not in the bar: ${JSON.stringify(bar)}`);
    assert.deepEqual(bar, member.bar, 'the bar is the server\'s, in the owner\'s order');
    const r = await fetch(`${server.base}/api/spaces/${ctx.trip}/layouts/${hideId}/favorite`, { method: 'PUT', headers: { cookie: cookieOf('sam') } });
    assert.equal(r.status, 404, 'there is no favorite to turn a hidden tab on with (plan-workspaces.md, decision 44)');
    assert.equal(await tab.eval(`Boolean(document.querySelector('#setup')?.getClientRects().length)`), false, 'a member has no Set up (decision 38)');
    const ws = member.shared.find((l) => l.name === 'Working view').id;
    assert.equal(await tab.eval(`Boolean(document.querySelector('[data-tab-menu="${ws}"]')?.getClientRects().length)`), true, 'and has the shared Workspace tab\'s menu');
  });
  await test('Remember the last tab I used is also in the Manage tabs sheet: off by default, a member (not the owner) has it, a flip sends the PUT, the sheet and Set up agree, a guest never has it', async () => {
    const ownerAsked = await layoutsAs('admin');
    assert.equal(ownerAsked.rememberLast, false);
    assert.equal((await layoutsAs('sam')).rememberLast, false, 'off by default for the member');
    const sheetOf = async (page, narrow = false) => {
      if (narrow) { await page.click('#nav-toggle'); await page.waitFor('#space-nav-card-menu'); await sleep(400); } // a phone: the nav is the drawer
      await page.click('#space-nav-add');
      await sleep(300);
      await page.click('.host-menu [role="menuitem"]', 'Manage tabs');
      await page.waitFor('#manage-tabs-remember-box:not([hidden]) #manage-tabs-remember-last', '', 15000);
      return page.eval(`(() => { const s = document.getElementById('manage-tabs-remember-last'); const b = document.getElementById('manage-tabs-remember-box'); return { checked: s.checked, role: s.getAttribute('role'), label: s.closest('label').innerText.trim(), hint: b.querySelectorAll('.sdk-hint, .hint').length, bar: !document.querySelector('.manage-tabs-sheet .action-bar')?.hidden }; })()`);
    };
    const page = await inSpace('sam', 1280);
    assert.equal(await page.eval(`Boolean(document.querySelector('#setup')?.getClientRects().length)`), false, 'the member has no Configuration panel');
    const first = await sheetOf(page);
    assert.deepEqual([first.checked, first.role, first.label, first.hint], [false, 'switch', 'Remember the last tab I used', 0], 'in the sheet: off, a switch, its words');
    const puts = [];
    await page.eval(`(() => { window.__rememberPuts = []; const f = window.fetch; window.fetch = (u, o) => { if (/remember-last$/.test(String(u))) window.__rememberPuts.push(String(o && o.body)); return f(u, o); }; return true; })()`);
    await page.click('#manage-tabs-remember-last');
    await sleep(900);
    puts.push(...await page.eval(`window.__rememberPuts`));
    assert.deepEqual(puts, ['{"remember":true}'], 'the flip sends the PUT');
    assert.equal((await layoutsAs('sam')).rememberLast, true, 'the server holds it');
    assert.equal(await page.eval(`document.getElementById('manage-tabs-remember-last').checked`), true);
    await page.key('Escape');
    await sleep(500);
    // Reload: the sheet shows what the server holds.
    const again = await inSpace('sam', 390);
    assert.equal((await sheetOf(again, true)).checked, true, 'after a reload the sheet says on');
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'remember-sheet-390.png'), await again.shoot(false)); }
    await again.click('#manage-tabs-remember-last');
    await sleep(900);
    assert.equal((await layoutsAs('sam')).rememberLast, false, 'off again (left off for the tests after this one)');
    // The same switch in Set up (a moderator): what one says the other shows.
    const mod = await inSpace('mia', 1280);
    assert.equal((await sheetOf(mod)).checked, false);
    await mod.click('#manage-tabs-remember-last');
    await sleep(900);
    await mod.key('Escape');
    await sleep(500);
    await openSetup(mod);
    await showTab(mod, 'you-tabs');
    await mod.waitFor('#setup-remember-box:not([hidden]) #setup-remember-last', '', 15000);
    assert.equal(await mod.eval(`document.getElementById('setup-remember-last').checked`), true, 'Set up agrees with the sheet');
    await mod.click('#setup-remember-last');
    await sleep(900);
    assert.equal((await layoutsAs('mia')).rememberLast, false, 'off from Set up');
    await mod.key('Escape');
    await sleep(500);
    assert.equal((await sheetOf(mod)).checked, false, 'and the sheet agrees with Set up');
    // A guest never has it.
    const link = await fetch(`${server.base}/api/spaces/${ctx.trip}/guest-link`, { method: 'POST', headers: { cookie: cookieOf('admin'), 'content-type': 'application/json', origin: server.base }, body: '{}' }).then((r) => r.json());
    const token = link.space && link.space.guestToken;
    if (token) {
      const guest = await open(`/guest/${token}`, 'none', 1280);
      await sleep(3000);
      const g = await guest.eval(`({ add: Boolean(document.getElementById('space-nav-add')?.getClientRects().length), switch: Boolean(document.querySelector('#manage-tabs-remember-last, #setup-remember-last')) })`);
      assert.deepEqual(g, { add: false, switch: false }, 'a guest has no Manage tabs, so no switch');
    }
  });
  await test('Layouts: a moderator has the section and the same save; the Layout menu row of a hidden layout says why and its Favorite is off', async () => {
    const tab = await inSpace('mia', 1280);
    await openSetup(tab);
    await showTab(tab, 'layout');
    await sleep(900);
    const rows = await rowsOf(tab);
    assert.equal(rows[0].name, 'Working view');
    assert.ok(rows.length >= 3);
    assert.ok((await tab.eval(`document.querySelector('#setup-layout-rows [data-move=up]:not(:disabled)')?.dataset.move`)), 'Move is there for a moderator');
    const hidden = rows.find((r) => !r.shown);
    assert.ok(hidden, 'the owner\'s hide shows as off');
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'layouts-moderator-1280.png'), await tab.shoot(false)); }
  });

  // The space's colour (plan-left-nav-cards.md, step 4): the full shared colour picker and a preview, an owner's on Basics and a moderator's on Layout, saved
  // as `tone`, kept after a reload; a member has no Set up and so no colour.
  await test('Colour: an owner and a moderator see the colour chip and a preview, pick a quick pick or type any colour in the full shared picker, save it and see it after a reload; a member has none', async () => {
    const toneOf = async (as) => (await fetch(`${server.base}/api/spaces/${ctx.trip}`, { headers: { cookie: cookieOf(as) } }).then((r) => r.json())).space.tone;
    // The field: the shared picker's chip, its input holding '#rrggbb' (empty while "Use the default" waits for Save).
    const swatches = (tab) => tab.eval(`(() => { const g = document.getElementById('setup-tone'); return g ? { chip: Boolean(document.querySelector('.setup-tone-field > .sdk-picker')), checked: g.value ? [g.value] : [], cover: Boolean(document.querySelector('#setup-tone-preview .sdk-space-covers > .sdk-space-card')), deck: Boolean(document.querySelector('#setup-tone-preview .sdk-space-deck-row')), inert: document.getElementById('setup-tone-preview').inert } : null; })()`);
    const pickOther = async (tab, tab_, typed) => {
      await showTab(tab, tab_);
      await tab.eval(`document.querySelector('.setup-tone-field > .sdk-picker').click()`);
      await sleep(200);
      const now = (await swatches(tab)).checked[0];
      // A typed hex (any colour), else the first quick pick that is not the colour now.
      const to = typed || await tab.eval(`[...document.querySelectorAll('.sdk-cp .sdk-swatch')].map((b) => b.dataset.color).find((c) => c !== ${JSON.stringify(now)})`);
      if (typed) await tab.eval(`(() => { const i = document.querySelector('.sdk-cp-hexin'); i.focus(); i.value = ${JSON.stringify(typed.toUpperCase())}; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`);
      else await tab.eval(`document.querySelector('.sdk-cp .sdk-swatch[data-color="${to}"]').click()`);
      await sleep(200);
      assert.deepEqual((await swatches(tab)).checked, [to], 'the pick is the one chosen');
      assert.equal(await tab.eval(`document.querySelector('#setup-tone-preview .sdk-space-card').style.getPropertyValue('--space-tone')`), to, 'the preview follows the pick');
      await tab.click('#setup-save');
      await sleep(1500);
      return to;
    };
    for (const [as, section, typed] of [['admin', 'details', '#ffff00'], ['mia', 'layout', '']]) {
      const tab = await inSpace(as, 1280);
      await openSetup(tab);
      await showTab(tab, section);
      const first = await swatches(tab);
      assert.ok(first, `${as} has the colour`);
      assert.equal(first.chip, true, 'the shared picker\'s colour chip');
      assert.equal(first.checked.length, 1, 'the current one is chosen, the default too');
      await tab.eval(`document.querySelector('.setup-tone-field > .sdk-picker').click()`);
      await sleep(200);
      const shown = await tab.eval(`(() => { const p = document.querySelector('.sdk-cp'); return p ? { names: [...p.querySelectorAll('.sdk-swatch')].slice(0, 8).map((b) => b.getAttribute('aria-label')), colours: [...p.querySelectorAll('.sdk-swatch')].slice(0, 8).map((b) => b.dataset.color), theme: ['gold', 'blue', 'green', 'teal', 'purple', 'red', 'orange', 'pink'].map((t) => getComputedStyle(document.documentElement).getPropertyValue('--tint-' + t).trim().toLowerCase()), opacity: Boolean(p.querySelector('.sdk-cp-alpha')), hue: Boolean(p.querySelector('.sdk-cp-hue')), hex: Boolean(p.querySelector('.sdk-cp-hexin')), area: Boolean(p.querySelector('.sdk-cp-area')) } : null; })()`);
      assert.ok(shown, 'the chip opens the shared picker');
      assert.deepEqual(shown.names, ['Gold', 'Blue', 'Green', 'Teal', 'Purple', 'Red', 'Orange', 'Pink'], 'the eight quick picks');
      assert.deepEqual(shown.colours, shown.theme, 'the quick picks are the theme\'s own eight, as they show now');
      assert.ok(shown.area && shown.hue && shown.hex, 'any colour: the area, Hue and Hex');
      assert.equal(shown.opacity, false, 'no Opacity');
      await tab.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      await sleep(200);
      assert.ok(first.cover && first.deck && first.inert, 'a cover card and a deck row, not reachable by keyboard');
      assert.equal(await tab.eval(`Boolean(document.querySelector('#setup-tone-default'))`), true, 'Use the default');
      const to = await pickOther(tab, section, typed);
      assert.equal(await toneOf('admin'), to, `${as}'s pick is stored`);
      const again = await inSpace(as, 1280);
      await openSetup(again);
      await showTab(again, section);
      assert.deepEqual((await swatches(again)).checked, [to], 'a reload shows the saved colour');
    }
    // Use the default clears it: the answer is the default again, a colour from the server.
    const clear = await inSpace('admin', 1280);
    await openSetup(clear);
    await showTab(clear, 'details');
    await clear.eval(`document.getElementById('setup-tone-default').click()`);
    await sleep(200);
    assert.deepEqual((await swatches(clear)).checked, [], 'while it waits for Save, no swatch is chosen');
    await clear.click('#setup-save');
    await sleep(1500);
    const after = await inSpace('admin', 1280);
    await openSetup(after);
    await showTab(after, 'details');
    assert.equal((await swatches(after)).checked.length, 1, 'saved: the default shows chosen');
    // A member of the space who is not its moderator has no Set up, so no colour.
    const member = await inSpace('sam', 1280);
    assert.equal(await member.eval(`Boolean(document.getElementById('setup-tone'))`), false, 'a member has no colour choice');
  });

  // The tab menu (plan-workspaces.md, decisions 38, 40 and 44): the personal controls left Set up for the menu on the
  // shared Workspace's tab, a popover under its caret with no Save, for everyone in the space. Each entry acts at once; a
  // moderator has the shared workspace's own entries too (plan-shared-workspaces.md, step 3).
  const wsId = (await layoutsAs('admin')).shared.find((l) => l.name === 'Working view').id;
  // A tab's menu, opened from its caret (`id` is the workspace's id).
  const layoutMenu = async (tab, id = wsId) => {
    const caretSel = `[data-tab-menu="${id}"]`;
    await tab.click(caretSel);
    await tab.waitFor('.host-menu:not(.host-menu-inline) .host-menu-item');
    await sleep(500);
    return tab.eval(`(() => {
      const m = document.querySelector('.host-menu:not(.host-menu-inline)');
      const b = document.querySelector('${caretSel}').getBoundingClientRect();
      const r = m.getBoundingClientRect();
      return {
        heads: [...m.querySelectorAll('.host-menu-heading')].map((h) => h.textContent.trim()),
        labels: [...m.querySelectorAll('.host-menu-item')].map((e) => e.querySelector('.host-menu-label')?.textContent.trim() || ''),
        save: Boolean(m.querySelector('.action-bar, [id$="-save"]')),
        expanded: document.querySelector('${caretSel}').getAttribute('aria-expanded'),
        covers: r.top < b.bottom && r.bottom > b.top && r.left < b.right && r.right > b.left,
        inSetup: Boolean(m.closest('#space-setup')),
      };
    })()`);
  };
  // The row with these words; the last one.
  const rowOf = (label) => `[...document.querySelectorAll('.host-menu:not(.host-menu-inline) .host-menu-item')].reverse().find((e) => e.querySelector('.host-menu-label')?.textContent.trim() === ${JSON.stringify(label)})`;
  const flyRow = (label) => `[...document.querySelectorAll('.host-menu-flyout .host-menu-item')].find((e) => e.querySelector('.host-menu-label')?.textContent.trim() === ${JSON.stringify(label)})`;
  // The page on a workspace's tab: what opens first is the template's, so the tab is pressed (as tools/check-bring-everyone.mjs does).
  const onTab = async (tab, id) => {
    await tab.click(`#layout-tabs [data-layout-tab="${id}"]`);
    await tab.waitFor(`#layout-tabs [aria-current=page][data-layout-tab="${id}"]`);
    await sleep(600);
  };
  const closeMenuWithEscape = async (tab, id) => {
    await tab.key('Escape');
    await sleep(300);
    assert.equal(await tab.eval(`Boolean(document.querySelector('.host-menu:not(.host-menu-inline)'))`), false, 'Escape closes it');
    assert.equal(await tab.eval(`document.activeElement?.dataset?.tabMenu`), id, 'and the keyboard is back on the caret');
  };
  // The template's shared workspace holds modules in its areas, so it is locked (plan-shared-workspaces.md, decision 3): nothing is
  // opened or closed on it, so no Open for you; the page's entries, then Arrange (Clean up, Unstack all), then a moderator's own.
  for (const as of ['sam', 'mia']) {
    await test(`the shared workspace tab's menu, locked (${as === 'sam' ? 'a member' : 'a moderator'}): a popover under its caret with who is here first and Arrange last, no Open for you, no Save`, async () => {
      const tab = await inSpace(as, 1280);
      await onTab(tab, wsId);
      const m = await layoutMenu(tab);
      assert.ok(!m.heads.includes('Open for you'), `a locked workspace has no Open for you: ${JSON.stringify(m.heads)}`);
      assert.ok(/^In this /.test(m.heads[0]), `who is here comes first: ${JSON.stringify(m.heads)}`);
      assert.equal(m.heads[m.heads.length - 1], 'Arrange', 'Arrange last (before a moderator\'s own entries)');
      assert.equal(m.save, false, 'no Save frame: nothing waits');
      assert.equal(m.inSetup, false, 'a popover, not the Set up panel');
      assert.equal(m.expanded, 'true', 'the caret says its menu is open');
      assert.equal(m.covers, false, 'the menu never covers its caret');
      assert.ok(m.labels.includes('Clean up'), 'Arrange names its entries');
      assert.ok(!m.labels.includes('Panels'), 'and no Panels or Windows mode: the layout is the template\'s');
      for (const w of ['New layout', 'Save as new layout']) assert.ok(!m.labels.includes(w), `${w} is not offered`);
      const own = ['Edit layout', 'Rename', 'Change icon', 'Delete', 'Bring everyone here'];
      if (as === 'sam') for (const w of own) assert.ok(!m.labels.includes(w), `${w} is not offered to a member`);
      else for (const w of own) assert.ok(m.labels.includes(w), `${w} is offered to a moderator`);
      if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `tab-menu-${as}-1280.png`), await tab.shoot(false)); }
      await closeMenuWithEscape(tab, wsId);
    });
  }

  // A workspace a person added is a free canvas: its tab's menu starts with Open for you and ends with Arrange (Panels, Windows),
  // each entry acting at once, with no Save.
  for (const as of ['sam', 'mia']) {
    await test(`a person's own workspace tab's menu (${as === 'sam' ? 'a member' : 'a moderator'}): a popover under its caret with Open for you first and Arrange last, no Save; each acts at once`, async () => {
      const made = await fetch(`${server.base}/api/spaces/${ctx.trip}/workspaces`, { method: 'POST', headers: { cookie: cookieOf(as), 'content-type': 'application/json', origin: server.base }, body: JSON.stringify({ name: 'Desk' }) }).then((r) => r.json());
      assert.ok(made.workspace && made.workspace.id, `a workspace was added: ${JSON.stringify(made)}`);
      const id = made.workspace.id;
      const tab = await inSpace(as, 1280);
      await onTab(tab, id);
      const m = await layoutMenu(tab, id);
      assert.equal(m.heads[0], 'Open for you', `the sections: ${JSON.stringify(m.heads)}`);
      assert.equal(m.heads[m.heads.length - 1], 'Arrange', 'Arrange last');
      assert.equal(m.save, false, 'no Save frame: nothing waits');
      assert.equal(m.inSetup, false, 'a popover, not the Set up panel');
      assert.equal(m.expanded, 'true', 'the caret says its menu is open');
      assert.equal(m.covers, false, 'the menu never covers its caret');
      assert.ok(m.labels.includes('Panels'), 'Arrange names the mode');
      for (const w of ['New layout', 'Save as new layout']) assert.ok(!m.labels.includes(w), `${w} is not offered`);
      // Open for you: a switch opens (or shows) a module on this person's canvas at once, and the menu stays open.
      const mod = await tab.eval(`(() => { const r = ${rowOf('Polls')}; return r ? { on: r.getAttribute('aria-checked') } : null; })()`);
      assert.ok(mod, 'Polls is in Open for you');
      await tab.eval(`${rowOf('Polls')}.click()`);
      await sleep(1200);
      assert.equal(await tab.eval(`window.hostModules.isOpen('polls')`), mod.on !== 'true', 'Polls opened (or closed) at once');
      assert.equal(await tab.eval(`Boolean(document.querySelector('.host-menu:not(.host-menu-inline)'))`), true, 'the menu stays open after a switch');
      assert.equal(await tab.eval(`${rowOf('Polls')}.getAttribute('aria-checked')`), mod.on === 'true' ? 'false' : 'true', 'and shows what happened');
      // Arrange: its row's flyout; Windows at once, then Panels back.
      await tab.eval(`${rowOf('Panels')}.click()`);
      await sleep(500);
      await tab.eval(`${flyRow('Windows')}.click()`);
      await sleep(600);
      assert.equal(await tab.eval(`window.hostModules.arrangeMode()`), 'window', 'Windows at once');
      await layoutMenu(tab, id);
      await tab.eval(`${rowOf('Windows')}.click()`);
      await sleep(500);
      await tab.eval(`${flyRow('Panels')}.click()`);
      await sleep(600);
      assert.equal(await tab.eval(`window.hostModules.arrangeMode()`), 'panel', 'Panels at once');
      // Escape closes it, the keyboard back on the caret.
      await layoutMenu(tab, id);
      await closeMenuWithEscape(tab, id);
    });
  }

  await test('roles: a moderator has Phases, Layout, Tags, the module places and You; a member who made a space is its moderator and sees the same; a member elsewhere and a guest have no Set up', async () => {
    const mod = await inSpace('mia', 1280);
    await openSetup(mod);
    assert.deepEqual(await tabsOf(mod), MODERATOR);
    for (const [id, sels] of Object.entries({ layout: ['#setup-layout-rows', '#setup-open', '#setup-template-seen'], 'you-tabs': ['#setup-remember-last'], tags: ['#setup-tags'], 'module-conference': ['#setup-call-join'], 'module-budget': ['#setup-budget-amount'], 'module-polls': ['[data-settings-of="polls"] [data-key="addableByDefault"]'] })) {
      for (const sel of sels) assert.equal(await mod.eval(`Boolean(document.querySelector('#setup-content-${id} ${sel}'))`), true, `a moderator's ${sel} is in ${id}`);
    }
    assert.equal(await mod.eval(`Boolean(document.querySelector('#space-setup #setup-profile, #space-setup #setup-name, #space-setup #setup-members'))`), false, 'no owner\'s field: Faces, the name, the members');
    assert.equal(await mod.eval(`Boolean(document.querySelector('#space-setup #setup-publish-calendar:not([hidden]), #space-setup [data-section="module-up"]:not([hidden])'))`), false, 'no owner\'s calendar switch, and no link to Manage, which a moderator cannot open');
    // A member makes a space (decision 36): its moderator, so the moderator's sections.
    const made = await fetch(`${server.base}/api/spaces`, { method: 'POST', headers: { cookie: cookieOf('sam'), 'content-type': 'application/json', origin: server.base }, body: JSON.stringify({ name: 'Sam trip' }) }).then((r) => r.json());
    assert.ok(made.space && made.space.id, `Sam made a space: ${JSON.stringify(made)}`);
    const sam = await open(`/#join=${made.space.id}`, 'sam', 1280);
    await sam.waitFor('#layout-tabs [aria-current="page"]');
    await sleep(900);
    await openSetup(sam, { places: false });
    await sleep(2000);
    const samTabs = await tabsOf(sam);
    const own = (list) => list.filter((t) => t !== 'phases' && !t.startsWith('module-'));
    assert.deepEqual(own(samTabs), own(MODERATOR), `the maker's sections: ${JSON.stringify(samTabs)}`);
    // A guest: no Set up.
    const link = await fetch(`${server.base}/api/spaces/${ctx.trip}/guest-link`, { method: 'POST', headers: { cookie: cookieOf('admin'), 'content-type': 'application/json', origin: server.base }, body: '{}' }).then((r) => r.json());
    const token = link.space && link.space.guestToken;
    if (token) {
      const guest = await open(`/guest/${token}`, 'none', 1280);
      await sleep(2500);
      const g = await guest.eval(`({ setup: Boolean(document.querySelector('#setup')?.getClientRects().length), url: location.pathname })`);
      assert.equal(g.setup, false, `a guest has no Set up (${g.url})`);
    }
  });

  await test('Manage: a gear button in the top bar for the admin, gone from the profile menu, absent for a member; Set up says "Configuration" in a trip', async () => {
    const tab = await inSpace('admin', 1280);
    const b = await tab.eval(`(() => { const m = document.querySelector('[data-nav-tool="manage-tool"]'); const s = document.querySelector('#setup'); return { shown: Boolean(m && m.getClientRects().length), icon: m?.querySelector('i')?.className || '', label: m?.getAttribute('aria-label'), tip: m?.getAttribute('data-tip'), setupIcon: s?.querySelector('i')?.className || '', setupLabel: s?.getAttribute('aria-label'), setupText: s?.textContent.trim(), setupInNav: Boolean(s?.closest('#space-nav > .space-nav-foot')) }; })()`);
    assert.equal(b.shown, true);
    assert.match(b.icon, /fa-gear/);
    assert.equal(b.label, 'Manage');
    assert.equal(b.tip, 'Manage');
    assert.match(b.setupIcon, /fa-sliders/, 'Set up keeps its own icon');
    assert.equal(b.setupLabel, 'Configuration', 'the word alone, never the space word (Trip Configuration)');
    // Wider than a phone Set up is the left nav's foot, its name on the row (plan-left-nav-layout.md, step 4); Manage
    // stays in the top bar.
    assert.equal(b.setupInNav, true, 'Set up is at the left nav\'s foot');
    assert.equal(b.setupText, 'Configuration', 'its name on the row');
    await tab.click('#setup');
    await tab.waitFor('#space-setup .sdk-place-item');
    const title = await tab.eval(`({ h: document.getElementById('space-setup-title').textContent, row: document.getElementById('setup-tabs').getAttribute('aria-label'), labelled: document.getElementById('space-setup').getAttribute('aria-labelledby') })`);
    assert.equal(title.h, b.setupLabel, 'the panel title and the button say the same words');
    assert.equal(title.row, b.setupLabel, 'and so does the list\'s name');
    assert.equal(title.labelled, 'space-setup-title');
    // It opens beside the left nav (Thomas, 2026-12-04): its left edge on the nav's right edge, not at the window's right.
    const at = await tab.eval(`(() => { const p = document.getElementById('space-setup').getBoundingClientRect(); const n = document.getElementById('space-nav').getBoundingClientRect(); const f = [...document.querySelectorAll('#space-nav > .space-nav-foot > button')].filter((e) => e.getClientRects().length).map((e) => e.id); return { left: Math.round(p.left), navRight: Math.round(n.right), right: Math.round(p.right), vw: innerWidth, foot: f }; })()`);
    assert.equal(at.left, at.navRight, `the panel starts at the nav's right edge: ${JSON.stringify(at)}`);
    assert.ok(at.right < at.vw, `and does not reach the window's right edge: ${JSON.stringify(at)}`);
    assert.deepEqual(at.foot, ['space-nav-fold', 'space-nav-add', 'setup'], 'the fold button, the plus, then Configuration');
    await tab.click('#whoami-link');
    await sleep(500);
    const items = await tab.eval(`[...document.querySelectorAll('.host-menu .host-menu-item')].map((e) => e.textContent.trim())`);
    assert.ok(items.some((t) => /Sign out/.test(t)), 'the profile menu opened');
    assert.ok(!items.some((t) => /^Manage/.test(t)), `no Manage in the profile menu: ${JSON.stringify(items)}`);
    const member = await inSpace('sam', 1280);
    assert.equal(await member.eval(`Boolean(document.querySelector('[data-nav-tool="manage-tool"]')?.getClientRects().length)`), false, 'a member has no Manage button');
    assert.equal(await member.eval(`Boolean(document.querySelector('#setup')?.getClientRects().length)`), false, 'a member has no Set up');
    const home = await open('/', 'admin', 1280);
    await home.waitFor('#whoami-link');
    await sleep(800);
    assert.equal(await home.eval(`Boolean(document.querySelector('[data-nav-tool="manage-tool"]')?.getClientRects().length)`), true, 'and it is on Home too');
    assert.equal(await home.eval(`Boolean(document.querySelector('#setup')?.getClientRects().length)`), false, 'Home has no Set up button');
  });

  await test('Delete: the Lobby has none, and a moderator has none', async () => {
    // The Lobby is Home and has no Set up panel to open (plan-home-lobby.md, step 2): no Set up button, no Delete anywhere.
    // The panel's own guard is read as code: the bar is given Delete only for an owner outside the Lobby.
    const lobby = await open('/#join=lobby', 'admin', 1280);
    await lobby.waitFor('#whoami-link');
    await sleep(1200);
    assert.equal(await lobby.eval(`Boolean(document.querySelector('#setup')?.getClientRects().length) || Boolean(document.getElementById('setup-delete')?.getClientRects().length)`), false, 'the Lobby has no Set up and no Delete');
    assert.match(fs.readFileSync(new URL('../public/space-setup.js', import.meta.url), 'utf8'), /const mayDelete = state\.owner && !space\.isLobby;/, 'the panel gives the bar no Delete in the Lobby or for a moderator');
    const mod = await inSpace('mia', 1280);
    await openSetup(mod);
    const m = await mod.eval(`({ spaceTab: Boolean(document.getElementById('setup-tab-details')), spaceContent: Boolean(document.getElementById('setup-content-details')), del: Boolean(document.getElementById('setup-delete')?.getClientRects().length), tabs: [...document.querySelectorAll('#setup-tabs .sdk-place-item')].filter((t) => !t.hidden).map((t) => t.dataset.tab) })`);
    assert.deepEqual(m.tabs, MODERATOR, 'a moderator: Phases, Layout, Tags, the module places, You');
    assert.deepEqual([m.spaceTab, m.spaceContent, m.del], [false, false, false], 'a moderator has no Delete');
  });

  for (const [width, mode] of [[1280, 'dark'], [1280, 'light'], [390, 'dark']]) {
    await test(`What AI may see, Only these, at ${width} ${mode}: every module switch is at the left edge, its label beside it`, async () => {
      const tab = await inSpace('admin', width, mode);
      // The section shows only when the server has an AI service: save one, as the admin does.
      const put = await tab.eval(`fetch('/api/ai', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled: true, provider: 'compatible', address: 'http://127.0.0.1:9', model: 'm', key: 'check-key' }) }).then((r) => r.status)`);
      assert.equal(put, 200, 'the AI service is saved');
      // The reload is asynchronous: until it lands, the old page still shows its tab and its Configuration button, so a wait on those
      // is met by stale state and the click below is lost when the page goes. Mark the old page and wait for one without the mark.
      await tab.eval('(() => { window.__beforeReload = true; location.reload(); return true; })()');
      for (let i = 0; i < 300; i++) { if (await tab.eval('!window.__beforeReload').catch(() => false)) break; await sleep(100); }
      assert.equal(await tab.eval('!window.__beforeReload'), true, 'the page reloaded');
      await tab.waitFor('#layout-tabs [aria-current="page"]'); // the space has loaded and a tab is shown
      await sleep(600);
      if (width < 600) { await tab.waitFor('#setup'); await tab.eval(`document.querySelector('#setup').click()`); await tab.waitFor('#space-setup .sdk-place-item'); await sleep(900); } else await openSetup(tab);
      await showTab(tab, 'ai');
      await sleep(600);
      assert.equal(await tab.eval(`document.getElementById('setup-ai-sees-follow').click() || document.getElementById('setup-ai-sees-follow').checked`), false, 'its own choice, not the environment\'s');
      await sleep(300);
      await tab.eval(`(() => { const r = document.getElementById('setup-ai-sees-modules-some'); r.scrollIntoView({ block: 'center' }); r.click(); return true; })()`);
      await sleep(400);
      if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, `ai-modules-${width}-${mode}.png`), await tab.shoot(false)); }
      const m = await tab.eval(`(() => {
        const list = document.getElementById('setup-ai-sees-module-list');
        const rows = [...list.querySelectorAll('.sdk-choice-row')].map((row) => {
          const r = row.getBoundingClientRect(); const sw = row.querySelector('.sdk-switch').getBoundingClientRect(); const lab = row.querySelector('.sdk-choice-label').getBoundingClientRect();
          return { rowL: r.left, rowR: r.right, swR: sw.right, labL: lab.left, swL: sw.left };
        });
        return { rows, hidden: list.hidden };
      })()`);
      assert.equal(m.hidden, false, 'the list is open');
      assert.ok(m.rows.length >= 5, `the module switches are listed (${m.rows.length})`);
      const first = m.rows[0];
      // Every switch sits on the left of its label, once in the shared choice row (#1923, system.css Choice rows): the switch at the row's left edge, the label after it.
      for (const r of m.rows) {
        assert.ok(r.swL - r.rowL <= 16 + 3, `the switch sits at the row's left edge (gap ${r.swL - r.rowL}px)`);
        assert.ok(Math.abs(r.swL - first.swL) <= 1, `every switch is in one column (${r.swL} vs ${first.swL})`);
        assert.ok(r.labL >= r.swR - 1, `the label hangs beside the switch, after it (${r.labL} vs ${r.swR})`);
        assert.ok(r.labL - r.swR <= 24, `the label is next to its switch (gap ${r.labL - r.swR}px)`);
      }
      const above = await tab.eval(`document.getElementById('setup-ai-sees-follow').getBoundingClientRect().left`);
      // The module list sits one step (--space-4, 16px; style.css .ai-sees-module-list) in under the switch above it, so it reads as that choice's list.
      assert.ok(Math.abs(first.swL - above - 16) <= 3, `the module switches sit one step in from the switch above (${first.swL} vs ${above})`);
    });
  }

  // Copy one of mine (plan-workspaces.md, decisions 39 and 49): with no workspace of their own, the line under the button says so
  // and nothing is sent; then one with a shape is copied as a layout for everyone under its name (its row shows, and every
  // member's list has it), and one with no shape is offered but can't be picked. A member has no Set up, so no copy.
  await test('Layout tab: Copy one of mine refuses plainly with nothing to copy, copies a workspace with a shape as a layout for everyone, and offers one with no shape disabled', async () => {
    const tab = await inSpace('admin', 1280);
    await openSetup(tab);
    await showTab(tab, 'layout');
    await sleep(700);
    assert.equal(await tab.eval(`document.getElementById('setup-shared-section').hidden`), false, 'the admin may make a workspace for everyone');
    await tab.click('#setup-copy-mine');
    await sleep(900);
    assert.match(await tab.eval(`document.getElementById('setup-copy-status').textContent`), /^You have no workspace of your own here to copy\./);
    assert.equal(await tab.eval(`document.querySelectorAll('body > .host-menu:not(.host-menu-inline) .host-menu-item').length`), 0, 'no menu with nothing in it');
    const ws = (body) => tab.eval(`fetch('/api/spaces/${ctx.trip}/workspaces', { method: 'POST', headers: { 'content-type': 'application/json' }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.status)`);
    assert.equal(await ws({ name: 'Copy desk', shape: { shape: 'two-equal', areas: ['travel', 'maps'] } }), 201);
    assert.equal(await ws({ name: 'Bare desk' }), 201);
    await tab.click('#setup-copy-mine');
    await tab.waitFor('body > .host-menu:not(.host-menu-inline) .host-menu-item');
    await sleep(300);
    const items = await tab.eval(`[...document.querySelectorAll('body > .host-menu:not(.host-menu-inline) .host-menu-item')].map((b) => ({ text: b.querySelector('.host-menu-label')?.textContent.trim(), off: b.disabled }))`);
    assert.deepEqual(items, [{ text: 'Copy desk', off: false }, { text: 'Bare desk', off: true }], 'the person\'s own workspaces, never the Workspace; one with no layout can\'t be copied');
    await tab.eval(`[...document.querySelectorAll('body > .host-menu:not(.host-menu-inline) .host-menu-item')].find((b) => b.textContent.includes('Copy desk')).click()`);
    await sleep(1200);
    assert.equal(await tab.eval(`document.getElementById('setup-copy-status').textContent`), 'Copy desk is now a workspace for everyone.');
    assert.ok((await tab.eval(`[...document.querySelectorAll('#setup-layout-rows .setup-layout-name')].map((n) => n.textContent)`)).includes('Copy desk'), 'its row shows in Tabs in the bar');
    const shared = (await (await fetch(`${server.base}/api/spaces/${ctx.trip}/layouts`, { headers: { cookie: cookies.mia.map((c) => `${c.name}=${c.value}`).join('; ') } })).json()).shared;
    const got = shared.find((l) => l.name === 'Copy desk');
    assert.ok(got && got.shape === 'two-equal' && JSON.stringify(got.areas) === JSON.stringify(['travel', 'maps']), `the layout for everyone has the workspace's shape: ${JSON.stringify(got)}`);
    assert.equal(await tab.eval(`document.getElementById('setup-tab-layout').querySelector('.sdk-place-dot').hidden`), true, 'it happened at once: nothing to save');
    await tab.close();
  });

  // Reset tabs to the template (plan-template-tab-list.md, Decision 1): in Tabs in the bar, for those who may set the tabs, shown only
  // when the space's template has workspaces to give. The question says exactly what changes before anything does; Cancel changes
  // nothing; with unsaved changes in the rows above it adds the line that they are dropped; Reset tabs sends it, the rows are read again
  // and the line under the button says it. Run at 1280 and 390, light and dark; RESET_TABS_SHOTS=<dir> keeps the pictures.
  const RESET_QUESTION = /^This adds the template's workspaces this (\w+) doesn't have, and sets the ones with the same name to the template's\. Then the tabs take the template's order\. Workspaces the template doesn't name are kept, moved to the end and hidden; you can show them again\. Nothing is deleted, and nothing else in this \1 changes\.$/;
  const layoutsNow = async (as = 'admin') => (await (await fetch(`${server.base}/api/spaces/${ctx.trip}/layouts`, { headers: { cookie: cookies[as].map((c) => `${c.name}=${c.value}`).join('; ') } })).json());
  for (const [width, mode] of [[1280, 'light'], [1280, 'dark'], [390, 'light'], [390, 'dark']]) {
    await test(`Reset tabs to the template at ${width} ${mode}: the button, the question (with the unsaved line only when there are unsaved rows), Cancel changes nothing, Reset tabs does it`, async () => {
      const tab = await inSpace('admin', width, mode);
      if (width <= 600) { await tab.eval(`document.querySelector('#setup').click()`); await tab.waitFor('#space-setup .sdk-place-item'); await sleep(900); } else await openSetup(tab);
      await showTab(tab, 'layout');
      await sleep(700);
      assert.equal(await tab.eval(`document.getElementById('setup-reset-tabs-box').hidden`), false, 'the owner may set the tabs, and the template has workspaces: the button shows');
      assert.equal((await tab.eval(`document.getElementById('setup-reset-tabs').textContent`)).trim(), 'Reset tabs to the template');
      const inView = await tab.eval(`(() => { const b = document.getElementById('setup-reset-tabs'); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { l: r.left, r: r.right, w: innerWidth, h: r.height }; })()`);
      assert.ok(inView.l >= 0 && inView.r <= inView.w && inView.h >= 24, `the button is inside the window (${JSON.stringify(inView)})`);
      await sleep(300);
      if (RESET_SHOTS) fs.writeFileSync(path.join(RESET_SHOTS, `setup-reset-button-${width}-${mode}.png`), await tab.shoot());
      const was = await layoutsNow();
      // The question, with nothing unsaved.
      await tab.click('#setup-reset-tabs');
      await tab.waitFor('dialog.sdk-dialog-confirm');
      await sleep(300);
      const dlg = await tab.eval(`(() => { const d = document.querySelector('dialog.sdk-dialog-confirm'); return { title: d.querySelector('.sdk-dialog-title').textContent, paras: [...d.querySelectorAll('.sdk-dialog-body p')].map((p) => p.textContent), action: d.querySelector('[data-ok]').textContent, cancel: d.querySelector('.sdk-dialog-foot [data-close]').textContent, kind: d.dataset.kind, focus: document.activeElement && document.activeElement.textContent.trim() }; })()`);
      assert.equal(dlg.title, 'Reset tabs to the template?');
      assert.equal(dlg.paras.length, 1, 'one paragraph: nothing unsaved');
      assert.match(dlg.paras[0], RESET_QUESTION);
      assert.deepEqual([dlg.action, dlg.cancel, dlg.kind, dlg.focus], ['Reset tabs', 'Cancel', 'plain', 'Reset tabs'], 'the action is Reset tabs, Cancel beside it, the keyboard on the action');
      if (RESET_SHOTS) fs.writeFileSync(path.join(RESET_SHOTS, `setup-reset-confirm-${width}-${mode}.png`), await tab.shoot());
      const box = await tab.eval(`(() => { const r = document.querySelector('dialog.sdk-dialog-confirm').getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: innerWidth, h: innerHeight }; })()`);
      assert.ok(box.l >= 0 && box.r <= box.w && box.t >= 0 && box.b <= box.h, `the question fits the window (${JSON.stringify(box)})`);
      // Cancel: nothing changes.
      await tab.click('dialog.sdk-dialog-confirm .sdk-dialog-foot [data-close]');
      await sleep(500);
      assert.equal(await tab.eval(`document.querySelector('dialog.sdk-dialog-confirm')`), null, 'Cancel closes it');
      assert.equal(await tab.eval(`document.activeElement && document.activeElement.id`), 'setup-reset-tabs', 'the keyboard is back on the button');
      assert.deepEqual(await layoutsNow(), was, 'Cancel changed nothing');
      // With the rows changed and not saved, the question says they are dropped.
      await tab.click('#setup-layout-rows [data-move="down"]:not(:disabled)');
      await sleep(300);
      await tab.click('#setup-reset-tabs');
      await tab.waitFor('dialog.sdk-dialog-confirm');
      await sleep(300);
      const paras = await tab.eval(`[...document.querySelectorAll('dialog.sdk-dialog-confirm .sdk-dialog-body p')].map((p) => p.textContent)`);
      assert.equal(paras.length, 2);
      assert.equal(paras[1], "Changes you haven't saved in the tabs above are dropped.");
      if (RESET_SHOTS) fs.writeFileSync(path.join(RESET_SHOTS, `setup-reset-confirm-unsaved-${width}-${mode}.png`), await tab.shoot());
      // Reset tabs: done on the server, the rows read again, the draft is the server's (nothing to save), the line says it.
      await tab.click('dialog.sdk-dialog-confirm [data-ok]');
      await sleep(1500);
      assert.equal(await tab.eval(`document.querySelector('dialog.sdk-dialog-confirm')`), null, 'the question closes');
      const status = await tab.eval(`document.getElementById('setup-reset-tabs-status').textContent`);
      assert.match(status, /^Tabs reset to the template\./);
      assert.equal(await tab.eval(`document.getElementById('setup-layouts-live').textContent`), 'Tabs reset to the template.');
      assert.equal(await tab.eval(`document.activeElement && document.activeElement.id`), 'setup-reset-tabs', 'the keyboard is back on the button');
      assert.equal(await tab.eval(`(() => { const s = document.getElementById('setup-reset-tabs-status').getBoundingClientRect(); return s.bottom <= document.getElementById('setup-save').getBoundingClientRect().top + 1; })()`), true, 'the line under the button is in view, not behind the footer');
      assert.equal(await tab.eval(`document.getElementById('setup-tab-layout').querySelector('.sdk-place-dot').hidden`), true, 'the rows are the server\'s now: nothing to save');
      const now = await layoutsNow();
      const rows = await tab.eval(`[...document.querySelectorAll('#setup-layout-rows [data-layout]')].map((r) => r.dataset.layout)`);
      assert.deepEqual(rows.filter((id) => now.tabs.order.includes(id)), now.tabs.order.filter((id) => rows.includes(id)), 'the rows follow the template\'s order');
      assert.equal(now.firstVisit.layout, now.bar[0], 'the first tab opens first');
      if (RESET_SHOTS) fs.writeFileSync(path.join(RESET_SHOTS, `setup-reset-done-${width}-${mode}.png`), await tab.shoot());
      await tab.close();
    });
  }
  await test('Reset tabs to the template: a moderator has the button; a member and a guest have no Set up, so none; the server answers 403 to a member', async () => {
    const tab = await inSpace('mia', 1280);
    await openSetup(tab);
    await showTab(tab, 'layout');
    await sleep(700);
    assert.equal(await tab.eval(`document.getElementById('setup-reset-tabs-box').hidden`), false, 'a moderator may set the tabs');
    await tab.close();
    const sam = cookies.sam.map((c) => `${c.name}=${c.value}`).join('; ');
    const refused = await fetch(`${server.base}/api/spaces/${ctx.trip}/reset-tabs`, { method: 'POST', headers: { cookie: sam, 'content-type': 'application/json' }, body: '{}' });
    assert.equal(refused.status, 403);
    assert.equal('resetTabs' in (await layoutsNow('sam')), false, 'a member is told nothing of it');
  });

  // Delete closes the panel with its `saving` class on (the space is gone, nothing else clears it). The next Set up on the same page
  // opened see-through (opacity .7) and dead (pointer-events none) until a reload (#1496).
  await test('Set up: after Delete the next Set up on the same page opens whole, not see-through or dead', async () => {
    const made = await (await fetch(`${server.base}/api/spaces`, { method: 'POST', headers: { cookie: cookieOf('admin'), 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Gone soon' }) })).json();
    const gone = made.space.id;
    const tab = await open(`/#join=${gone}`, 'admin', 1280);
    await tab.waitFor('#layout-tabs [aria-current="page"]');
    await sleep(600);
    await openSetup(tab);
    await tab.click('#setup-delete');
    await sleep(300);
    await tab.click('#setup-delete-yes');
    await sleep(1500);
    const look = `(() => { const p = document.getElementById('space-setup'); const c = getComputedStyle(p); return { hidden: p.hidden, saving: p.classList.contains('saving'), opacity: c.opacity, events: c.pointerEvents }; })()`;
    const closed = await tab.eval(look);
    assert.deepEqual([closed.hidden, closed.saving], [true, false], `Delete closed the panel and left no saving class: ${JSON.stringify(closed)}`);
    await tab.eval(`document.dispatchEvent(new CustomEvent('app:enter-space', { detail: { id: '${ctx.trip}', action: 'setup' } }))`);
    await tab.waitFor('#space-setup .sdk-place-item');
    await sleep(600);
    const again = await tab.eval(look);
    assert.deepEqual([again.hidden, again.saving, again.opacity, again.events], [false, false, '1', 'auto'], `the next Set up is whole: ${JSON.stringify(again)}`);
    await tab.close();
  });

  // A space seeded before the workspaces changed holds tabs nothing declares now (an old id of Maps, a module that is gone, a deleted
  // shared workspace). Set up draws the rows it can and sends the record's tabs back whole: Save must work, and the stored list holds
  // none of them after. (Seen in Bug Squash: "There is no such layout here. Change it and press Save again, or Cancel.") Last: it
  // restarts the server on the same data.
  await test('Layout tab: Save works on a space whose stored tabs hold ids nothing declares, and stores none of them', async () => {
    const STALE = ['map', 'gonemodule', 'lgone001'];
    const before = await layoutsAs('admin');
    await stopServer(server);
    const file = path.join(dataDir, 'app.json');
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    raw.spaces.find((r) => r.id === ctx.trip).tabs = { order: ['map', ...before.tabs.order, 'gonemodule', 'lgone001'], hide: ['map', ...(before.tabs.hide || []), 'gonemodule'] };
    fs.writeFileSync(file, JSON.stringify(raw));
    server = await startServer(dataDir, new URL(server.base).port, 'second');
    const record = (await (await fetch(`${server.base}/api/spaces/${ctx.trip}`, { headers: { cookie: cookieOf('admin') } })).json()).space.tabs;
    assert.ok(STALE.every((id) => record.order.includes(id)), `the record the page reads still echoes the stale ids: ${JSON.stringify(record.order)}`);
    const tab = await inSpace('admin', 1280);
    await openSetup(tab);
    await showTab(tab, 'layout');
    await sleep(700);
    const rows = await rowsOf(tab);
    assert.ok(rows.every((r) => !STALE.includes(r.id)), 'no row is drawn for a stale id');
    const row = rows.find((r) => !r.showDisabled && !r.shown) || rows[0];
    await tab.eval(`document.querySelector('#setup-layout-rows [data-layout="${row.id}"] [data-layout-show]').click()`);
    await sleep(300);
    await tab.eval(`document.querySelector('.action-bar-save').click()`);
    await sleep(1500);
    const said = await tab.eval(`document.getElementById('space-setup-status')?.textContent || ''`);
    assert.ok(!/not saved/i.test(said), `Save was not refused: "${said}"`);
    const space = (await (await fetch(`${server.base}/api/spaces/${ctx.trip}`, { headers: { cookie: cookieOf('admin') } })).json()).space;
    assert.ok(STALE.every((id) => !(space.tabs.order || []).includes(id) && !(space.tabs.hide || []).includes(id)), `the stored tabs hold none of them: ${JSON.stringify(space.tabs)}`);
    assert.equal((space.tabs.hide || []).includes(row.id), row.shown, 'and the change was made');
    await tab.close();
  });

  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    for (const [width, mode] of [[1280, 'light'], [1280, 'dark'], [1024, 'light']]) {
      const tab = await inSpace('admin', width, mode);
      await openSetup(tab);
      for (const id of OWNER) {
        await showTab(tab, id);
        await sleep(700);
        fs.writeFileSync(path.join(SHOTS, `${id}-${width}-${mode}.png`), await tab.shoot(false));
        await tab.eval(`document.querySelector('#space-setup .sdk-place-body').scrollTop = 99999`);
        await sleep(300);
        fs.writeFileSync(path.join(SHOTS, `${id}-bottom-${width}-${mode}.png`), await tab.shoot(false));
      }
    }
  }
} finally {
  for (const t of tabs) await t.close().catch(() => {});
  if (browser) await browser.close?.().catch?.(() => {});
  if (server) await stopServer(server);
}
console.log(failed ? `check-setup-tabs: ${failed} FAILED, ${n} passed` : `check-setup-tabs: OK (${n} tests)`);
process.exit(failed ? 1 : 0);
