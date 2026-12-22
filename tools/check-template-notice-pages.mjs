#!/usr/bin/env node
/*
 * check-template-notice-pages.mjs -- the pages' half of "tell owners when a template changed" (documentation/plans/plan-template-tab-list.md,
 * decisions 2 to 5, 9 and 10, and "Tell owners when a template changed: the contract"): the banner on Home and Manage, the offer's panel (what
 * changed, the heads-up, the Workspaces rows with Replace mine and Show which, the reset tick, Adopt and the sentence after it), the space's
 * banner (Reset tabs, Keep mine) and the line in Set up.
 *
 * Part 1, in node: the files hold what the pages rely on (the body's `resetSpaces`, `workspaces` and `replace`, the shared banner piece, the
 * pure helpers of template-offer.js read as text, since they import the browser's brand.js).
 *
 * Part 2, a browser under a throwaway server (skipped, never passed, with no Chromium), at 1280 and 390 (NOTICE_SIZES=1280 for one): an own
 * template (Notice) the spaces read, whose workspaces and tab list the check changes by the API between steps. Covers:
 *   - Home: the banner for the admin, the plain line, Review opening Manage over the page; no banner for a member (and the server refuses them)
 *   - Manage: the banner too; the panel's title, the list from the offer's `changes`, the heads-up, the Workspaces rows (Add ticked, Already
 *     here, Replace mine ticking its row, its line and Show which), the full line, the reset tick ON by default with its names
 *   - Adopt with the tick off sends resetSpaces false and the ticked rows; the sentence names what was added, replaced and left; the banner goes
 *   - Adopt with the tick on (the default) sends resetSpaces true; the spaces are reset, the one over its cap is named with the server's reason,
 *     the sentence stays on the page
 *   - the space banner: only where `tabsBehind` (an owner, the admin and the space's moderator; not a member); Reset tabs asks, resets and the
 *     banner goes; Keep mine keeps the tabs as they are and the banner goes; the hint in Set up
 *   - no sideways scroll at 390 and 44 px buttons
 *   NOTICE_SHOTS=<dir> also writes pictures (the banner, the panel, the sentence, the space banner), dark and light, at each width.
 *
 *   node tools/check-template-notice-pages.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stopBrowser } from './browser-launch.mjs';
import { findBrowser, launch, freePort, stopServer, bootSeeded, Tab, sleep } from './shots.mjs';
import { pageWaiter } from './lib/page-wait.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let n = 0;
const failures = [];
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failures.push(`${name}: ${err.stack || err.message}`); }
};
const say = (...a) => console.log('check-template-notice-pages:', ...a);
const SHOT_DIR = process.env.NOTICE_SHOTS || '';
if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true });
const SIZES = (process.env.NOTICE_SIZES || '1280,390').split(',').map(Number);

// --- part 1: the files ---------------------------------------------------------------------------------------------------
await test('the confirm sends resetSpaces always, and the ticked workspaces and Replace mine rows; the banner pieces are shared', () => {
  const offer = read('public/template-offer.js');
  assert.match(offer, /body\.resetSpaces = Boolean\(box\.querySelector\('\[data-offer-reset-spaces\]'\)\?\.checked\)/);
  assert.match(offer, /body\.workspaces = \[\.\.\.new Set\(\[\.\.\.added, \.\.\.replace\]\)\]/);
  assert.match(offer, /body\.replace = replace\.sort/);
  assert.match(offer, /data-offer-reset-spaces checked/, 'the tick is on by default');
  assert.doesNotMatch(offer, /workspaceNote/, 'the plain hint is gone: the real group is drawn');
  for (const f of ['public/environment-banner.js', 'public/template-banner.js', 'public/space.js']) assert.match(read(f), /page-banner\.js/, `${f} uses the shared banner`);
  const banner = read('public/page-banner.js');
  assert.match(banner, /sdk-banner sdk-banner-wide/);
  for (const f of ['public/admin.js', 'public/host.js']) assert.match(read(f), /adoptedSentence\(/, `${f} says what happened`);
});

// --- part 2: a browser ---------------------------------------------------------------------------------------------------
const bin = findBrowser();
if (!bin) say('The browser part was SKIPPED: no Chromium found (set CHROME_PATH). That is not a pass; nothing of it was measured.');
else for (const size of SIZES) await scenario(size);

if (failures.length) {
  for (const f of failures) console.error(`check-template-notice-pages: FAIL ${f}`);
  console.error(`check-template-notice-pages: ${failures.length} failed, ${n} passed`);
  process.exit(1);
}
say(`${n} checks passed`);

async function scenario(size) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'notice-pages-'));
  let server = null; let browser = null;
  const at = (what) => `${size}: ${what}`;
  try {
    const boot = await bootSeeded('travel', dataDir, await freePort());
    server = boot.server;
    const S = { base: server.base, ctx: boot.ctx, cookies: boot.cookies };
    const cookieOf = (who) => S.cookies[who].map((c) => `${c.name}=${c.value}`).join('; ');
    const api = async (method, url, body, who = 'admin') => {
      const r = await fetch(S.base + url, { method, headers: { cookie: cookieOf(who), origin: S.base, accept: 'application/json', ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
      let json = null; try { json = await r.json(); } catch { /* none */ }
      return { status: r.status, json };
    };
    const ok = async (...args) => { const r = await api(...args); assert.ok(r.status < 300, `${args[0]} ${args[1]} answered ${r.status}: ${JSON.stringify(r.json)}`); return r.json; };

    // The template the spaces read: Working view (the spaces' own differs), Board, then Notes added by a later edit; a tab list.
    const OVERVIEW = { name: 'Working view', icon: 'diagram-project', shape: 'one', areas: ['calendar'] };
    const BOARD = { name: 'Board', shape: 'one', areas: ['todo'] };
    const NOTES = { name: 'Notes', shape: 'one', areas: ['calendar'] };
    const tabs = (...names) => [...names.map((x) => ({ shared: x, show: true })), { id: 'calendar', show: true }];
    const travelFile = (await api('GET', '/api/templates/travel/export')).json;
    assert.equal((await api('POST', '/api/templates/import?id=notice', { ...travelFile, name: 'Notice', workspace: { shared: [OVERVIEW, BOARD], tabs: tabs('Board', 'Working view') } })).status, 201);
    const { trip, second } = S.ctx;
    const algarve = (await ok('GET', '/api/spaces')).spaces.find((s) => s.name === 'Weekend in the Algarve').id;
    const full = (await ok('POST', '/api/spaces', { name: 'Full', starter: false })).space.id;
    for (let i = 0; (await ok('GET', `/api/spaces/${full}/layouts`)).shared.length < 10 && i < 12; i++) await ok('POST', `/api/spaces/${full}/layouts`, { shared: true, name: `Filler ${i}`, shape: 'one', areas: ['calendar'] });
    assert.equal((await ok('GET', `/api/spaces/${full}/layouts`)).shared.length, 10, 'Full holds the most shared workspaces');
    const reading = [trip, second, algarve, full];
    for (const id of reading) await ok('PATCH', `/api/spaces/${id}`, { template: 'notice' });
    // The switch's offer is confirmed through the API with nothing ticked, so what follows is a newer version of the template: an update.
    await ok('PATCH', '/api/settings', { template: 'notice' });
    const first = (await ok('GET', '/api/environment/template')).offer;
    await ok('POST', '/api/environment/template/apply', { offerId: first.offerId, version: first.version, resetSpaces: false });
    const edit = (shared, tabList) => ok('PATCH', '/api/environment/templates/notice', { workspace: { shared, tabs: tabList } });
    await edit([OVERVIEW, BOARD, NOTES], tabs('Board', 'Working view', 'Notes'));
    const offered = (await ok('GET', '/api/environment/template')).offer;
    assert.deepEqual(offered.workspace.rows.map((r) => [r.name, r.add, r.here, r.differs.length]), [['Working view', 0, 4, 4], ['Board', 4, 0, 0], ['Notes', 4, 0, 0]], 'the rows the panel will draw');
    const layoutsOf = async (id, who = 'admin') => (await ok('GET', `/api/spaces/${id}/layouts`, undefined, who));
    const sharedByName = async (id, name) => (await layoutsOf(id)).shared.find((l) => l.name === name);

    browser = await launch(bin);
    const posts = [];
    const seen = []; // every request a page made, as its path
    const problems = [];
    const open = async (who, url, wait, mode = 'dark') => {
      const tab = new Tab(browser.cdp, S.ctx);
      await tab.open(size, mode, false);
      const settle = tab.settle.bind(tab); tab.settle = () => Promise.race([settle(), sleep(3000)]);
      tab.cdp.listeners.push((m) => {
        if (m.sessionId !== tab.sid) return;
        if (m.method === 'Runtime.exceptionThrown') problems.push('uncaught: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
        if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
        if (m.method === 'Network.requestWillBeSent') seen.push(m.params.request.url.replace(S.base, ''));
        if (m.method === 'Network.requestWillBeSent' && m.params.request.method === 'POST') posts.push({ url: m.params.request.url.replace(S.base, ''), body: m.params.request.postData ? (() => { try { return JSON.parse(m.params.request.postData); } catch { return m.params.request.postData; } })() : undefined });
      });
      for (const c of S.cookies[who]) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: S.base, httpOnly: true }, tab.sid);
      await tab.cdp.send('Page.navigate', { url: S.base + url }, tab.sid);
      const waitFor = pageWaiter((expr) => tab.eval(expr));
      if (wait) await waitFor(wait, `${url}: ${wait}`);
      await tab.settle();
      return { tab, ev: (expr) => tab.eval(expr), waitFor };
    };
    const shot = async (tab, name, full = false) => {
      if (!SHOT_DIR) return;
      for (const mode of ['dark', 'light']) {
        if (tab.mode !== mode) { await tab.switchMode(mode); await tab.settle(); }
        fs.writeFileSync(path.join(SHOT_DIR, `${size}-${name}-${mode}.png`), await tab.shoot(full));
      }
    };
    const noSideways = async (ev) => assert.ok(await ev('document.documentElement.scrollWidth - document.documentElement.clientWidth') <= 1, 'no sideways scroll');

    // --- Home ---------------------------------------------------------------------------------------------------------------
    await test(at('Home: the admin sees the banner with the plain line and Review; a member sees none, and the server refuses them the offer'), async () => {
      const { tab, ev, waitFor } = await open('admin', '/', "Boolean(document.getElementById('template-banner'))");
      try {
        assert.equal(await ev("document.querySelector('#template-banner .sdk-banner-text').textContent"), 'The Notice template has been updated. Review what changed.');
        assert.equal(await ev("document.querySelector('#template-banner-review').textContent"), 'Review');
        assert.equal(await ev("document.getElementById('template-banner').getAttribute('role')"), 'status');
        assert.ok(await ev("document.getElementById('template-banner').getBoundingClientRect().top >= document.querySelector('.topbar').getBoundingClientRect().bottom - 1"), 'under the top bar');
        if (size < 640) assert.ok(await ev("document.getElementById('template-banner-review').getBoundingClientRect().height") >= 44, 'Review is a 44 px target');
        await noSideways(ev);
        await shot(tab, 'home-banner');
        // The keyboard: Review is a real button; Enter opens Manage over the page, on the Template tab.
        await ev("document.getElementById('template-banner-review').focus()");
        await ev("document.getElementById('template-banner-review').click()");
        await waitFor("!document.getElementById('page-overlay-frame').hidden", 'Manage over Home');
        assert.match(await ev("document.getElementById('page-overlay-frame').src"), /\/admin\?.*#template$/);
      } finally { await tab.close(); }
      seen.length = 0;
      const member = await open('sam', '/', "document.querySelectorAll('#spaces .space-choice').length > 0");
      try {
        await sleep(1200);
        assert.equal(await member.ev("document.querySelector('[data-page-banner=\"template\"]') === null"), true, 'no banner for a member');
        assert.equal(seen.some((u) => u.startsWith('/api/environment/template')), false, 'the page does not even ask a member about the template');
        assert.equal((await api('GET', '/api/environment/template', undefined, 'sam')).status, 403);
      } finally { await member.tab.close(); }
    });

    // --- Manage: the banner and the panel ------------------------------------------------------------------------------------
    const names = (await ok('GET', '/api/spaces')).spaces.filter((s) => reading.includes(s.id)).map((s) => s.name);
    await test(at('Manage: the banner shows too; the panel has the title, the list, the heads-up, the Workspaces rows and the reset tick on'), async () => {
      const { tab, ev, waitFor } = await open('admin', '/admin#template', "Boolean(document.querySelector('#template-offer [data-offer-apply]'))");
      try {
        assert.equal(await ev("document.querySelector('#template-banner .sdk-banner-text')?.textContent"), 'The Notice template has been updated. Review what changed.');
        assert.equal(await ev("document.querySelector('#template-offer h3').textContent"), 'The Notice template was updated. Adopt the new version? (Recommended)');
        const list = await ev("[...document.querySelectorAll('#template-offer [data-offer-changes] li')].map((li) => [li.dataset.offerChange, li.textContent])");
        assert.deepEqual(list, offered.changes.map((c) => [c.part, c.text]), 'the list is the offer\'s, in order');
        assert.ok(list.some(([part]) => part === 'workspace') && list.some(([part]) => part === 'tabs'), 'it says which part changed');
        assert.equal(list.at(-1)[0], 'live', 'the fixed line is last');
        const heads = await ev("document.querySelector('#template-offer [data-offer-headsup]').textContent");
        for (const part of ['Heads-up:', 'tab order and which tabs show are replaced', 'keeps its own title', "A person's own workspaces are not touched", "doesn't name are kept and hidden", 'Nothing is deleted.']) assert.ok(heads.includes(part), `the heads-up says "${part}"`);
        const rows = await ev("[...document.querySelectorAll('#template-offer [data-offer-ws-row]')].map((r) => ({ name: r.querySelector('strong').textContent, add: r.querySelector('[data-offer-ws]')?.checked ?? null, replace: r.querySelector('[data-offer-ws-replace]')?.checked ?? null, hint: r.querySelector('.hint').textContent, noteHidden: r.querySelector('[data-offer-replace-note]')?.hidden ?? null }))");
        assert.deepEqual(rows, [
          { name: 'Working view', add: null, replace: false, hint: 'Already here.', noteHidden: true },
          { name: 'Board', add: true, replace: null, hint: 'Adds to all 4 trips.', noteHidden: null },
          { name: 'Notes', add: true, replace: null, hint: 'Adds to all 4 trips.', noteHidden: null },
        ]);
        assert.equal(await ev("document.querySelector('#template-offer [data-offer-workspaces] .field-label').textContent"), 'Workspaces');
        assert.equal(await ev("document.querySelector('#template-offer [data-offer-ws-full]').hidden"), false, 'Full can take no more: the line is shown while a row that adds is ticked');
        assert.match(await ev("document.querySelector('#template-offer [data-offer-ws-full]').textContent"), /^Full can take 0 more workspaces\. If the template adds more than that, none are added there\.$/);
        // Replace mine: its line shows while ticked; Show which names the spaces that differ.
        await ev("document.querySelector('#template-offer [data-offer-ws-replace=\"0\"]').click()");
        assert.equal(await ev("document.querySelector('#template-offer [data-offer-replace-note=\"0\"]').hidden"), false);
        assert.match(await ev("document.querySelector('#template-offer [data-offer-replace-note=\"0\"]').firstChild.textContent"), /^Replaces the trip's own Working view in 4 trips\. All differ from the template's\. $/);
        assert.equal(await ev("document.querySelector('#template-offer [data-offer-which-list=\"0\"]').hidden"), true);
        await ev("document.querySelector('#template-offer [data-offer-which=\"0\"]').click()");
        assert.equal(await ev("document.querySelector('#template-offer [data-offer-which=\"0\"]').getAttribute('aria-expanded')"), 'true');
        assert.equal(await ev("document.querySelector('#template-offer [data-offer-which-list=\"0\"]').hidden"), false, 'the names are shown');
        const which = await ev("document.querySelector('#template-offer [data-offer-which-list=\"0\"]').textContent");
        for (const name of names) assert.ok(which.includes(name), `Show which names ${name}`);
        // The tick: on by default, with how many and which.
        assert.equal(await ev("document.querySelector('#template-offer [data-offer-reset-spaces]').checked"), true, 'the reset tick is on by default');
        assert.equal(await ev("document.querySelector('#template-offer [data-offer-reset] strong').textContent"), 'Also reset the tabs of these 4 trips (recommended)');
        const listed = await ev("document.querySelector('#template-offer [data-offer-reset-names]').textContent");
        for (const name of names) assert.ok(listed.includes(name), `the tick names ${name}`);
        if (size < 640) for (const sel of ['[data-offer-apply]', '[data-offer-which]', '[data-offer-reset-spaces]']) assert.ok(await ev(`document.querySelector('#template-offer ${sel}').closest('label, button').getBoundingClientRect().height`) >= 44, `${sel} is a 44 px target`);
        await noSideways(ev);
        await ev("document.querySelector('#template-offer').scrollIntoView()");
        await shot(tab, 'offer', true);
        await ev("document.querySelector('#template-offer [data-offer-ws-replace=\"0\"]').click()"); // untick it again: the next test starts from the defaults
        assert.equal(await ev("document.querySelector('#template-offer [data-offer-replace-note=\"0\"]').hidden"), true);
        // The keyboard: the tick and Adopt are reached in order and are real controls.
        await ev("document.querySelector('#template-offer [data-offer-reset-spaces]').focus()");
        assert.equal(await ev("document.activeElement.matches('input[type=checkbox]')"), true);
        void waitFor;
      } finally { await tab.close(); }
    });

    // --- Adopt with the tick off, then on ---------------------------------------------------------------------------------------
    await test(at('Adopt with the tick off sends resetSpaces false and the ticked rows; the sentence says what was added, replaced and left; the banner goes'), async () => {
      const { tab, ev, waitFor } = await open('admin', '/admin#template', "Boolean(document.querySelector('#template-offer [data-offer-apply]'))");
      try {
        await ev("document.querySelector('#template-offer [data-offer-reset-spaces]').click()");
        assert.equal(await ev("document.querySelector('#template-offer [data-offer-reset-spaces]').checked"), false);
        await ev("document.querySelector('#template-offer [data-offer-ws-replace=\"0\"]').click()");
        posts.length = 0;
        await ev("document.querySelector('#template-offer [data-offer-apply]').click()");
        await waitFor("/^Applied/.test(document.getElementById('template-status').textContent)", 'applied');
        const sent = posts.find((p) => /template\/apply$/.test(p.url));
        assert.equal(sent.body.resetSpaces, false, 'the tick is what is sent');
        assert.deepEqual([sent.body.workspaces, sent.body.replace], [[0, 1, 2], [0]], 'the ticked rows, and Replace mine with its row');
        const line = await ev("document.getElementById('template-status').textContent");
        assert.match(line, /Added 6 workspaces\./);
        assert.match(line, /Replaced 4 workspaces\./);
        assert.match(line, /Nothing was added to Full: it can't take them all\./);
        assert.doesNotMatch(line, /Reset the tabs/, 'nothing was reset');
        await waitFor("document.querySelector('[data-page-banner=\"template\"]') === null", 'the banner goes with the offer');
        assert.equal(await ev("document.getElementById('template-offer').hidden"), true);
        await shot(tab, 'sentence-added');
        // Replaced for real: Lisbon's Working view is the template's now; Full still has no Board.
        const lisbon = await sharedByName(trip, 'Working view');
        assert.deepEqual([lisbon.shape, lisbon.areas], ['one', ['calendar']]);
        assert.equal(await sharedByName(full, 'Board'), undefined);
        assert.ok(await sharedByName(trip, 'Board'));
      } finally { await tab.close(); }
    });

    await edit([OVERVIEW, BOARD, { ...NOTES, areas: ['todo'] }], tabs('Notes', 'Board', 'Working view')); // a newer version: Notes changed, the tab list too
    await test(at('Adopt with the tick left on (the default) sends resetSpaces true; the spaces are reset, the one over its cap is named with the server\'s reason, and the sentence stays'), async () => {
      const { tab, ev, waitFor } = await open('admin', '/admin#template', "Boolean(document.querySelector('#template-offer [data-offer-apply]'))");
      try {
        assert.equal(await ev("document.querySelector('[data-page-banner=\"template\"]') !== null"), true, 'the banner is back for a new version');
        assert.equal(await ev("document.querySelector('#template-offer [data-offer-reset-spaces]').checked"), true, 'on by default again');
        assert.equal(await ev("document.querySelector('#template-offer [data-offer-reset] strong').textContent"), 'Also reset the tabs of these 4 trips (recommended)');
        posts.length = 0;
        await ev("document.querySelector('#template-offer [data-offer-apply]').click()");
        await waitFor("/Reset the tabs/.test(document.getElementById('template-status').textContent)", 'the reset sentence');
        assert.equal(posts.find((p) => /template\/apply$/.test(p.url)).body.resetSpaces, true, 'the tick is what is sent');
        const line = await ev("document.getElementById('template-status').textContent");
        assert.match(line, /Reset the tabs of 3 trips\. 1 could not be reset\. Full: This trip can take 0 more shared workspaces, and the template adds \d+\. Delete one first\.$/);
        await sleep(3600);
        assert.equal(await ev("document.getElementById('template-status').textContent"), line, 'a result with a refused space stays to be read');
        await shot(tab, 'sentence-reset');
        // For real: Lisbon is set from the template (Notes first) and no longer behind; Full was left as it was, still behind.
        const lis = await layoutsOf(trip);
        assert.equal(lis.tabsBehind, false);
        const firstId = (await sharedByName(trip, 'Notes')).id;
        assert.equal(lis.tabs.order[0], firstId, 'the template\'s tab order');
        assert.equal((await layoutsOf(full)).tabsBehind, true, 'the refused space is still behind');
        assert.equal((await layoutsOf(second)).tabsBehind, false);
      } finally { await tab.close(); }
    });

    // --- the space ---------------------------------------------------------------------------------------------------------------
    await edit([OVERVIEW, BOARD, NOTES], tabs('Working view', 'Notes', 'Board')); // another version: every space is behind again
    const enter = (who, id, mode) => open(who, `/#join=${id}`, "Boolean(document.querySelector('#layout-tabs [aria-current=\"page\"]'))", mode);
    await test(at('the space banner shows for the admin and the space\'s moderator, not for a member; it has Reset tabs and Keep mine and no dismiss'), async () => {
      assert.equal((await layoutsOf(trip)).tabsBehind, true);
      assert.equal((await layoutsOf(trip, 'sam')).tabsBehind, undefined, 'a member is not told');
      const admin = await enter('admin', trip);
      try {
        await admin.waitFor("Boolean(document.getElementById('tabs-banner'))", 'the space banner');
        assert.equal(await admin.ev("document.querySelector('#tabs-banner .sdk-banner-text').textContent"), "This trip's tabs are from an older version of its template.");
        assert.deepEqual(await admin.ev("[...document.querySelectorAll('#tabs-banner button, #tabs-banner a')].map((b) => b.textContent)"), ['Reset tabs', 'Keep mine'], 'two buttons, no dismiss');
        assert.equal(await admin.ev("document.querySelector('#tabs-banner .sdk-banner-close') === null"), true);
        if (size < 640) for (const id of ['tabs-banner-reset', 'tabs-banner-keep']) assert.ok(await admin.ev(`document.getElementById('${id}').getBoundingClientRect().height`) >= 44, `${id} is a 44 px target`);
        await noSideways(admin.ev);
        await shot(admin.tab, 'space-banner');
        // Set up: the line beside the Reset button says the same.
        await admin.ev("document.getElementById('setup').click()");
        await admin.waitFor("Boolean(document.querySelector('#space-setup .sdk-place-item'))", 'Set up');
        await admin.ev("document.getElementById('setup-tab-layout').click()");
        await admin.waitFor("!document.getElementById('setup-reset-tabs-box').hidden", 'the reset box');
        assert.equal(await admin.ev("document.getElementById('setup-tabs-behind').hidden"), false, 'the hint shows while the tabs are behind');
        assert.equal(await admin.ev("document.getElementById('setup-tabs-behind').textContent"), 'These tabs are from an older version of the template.');
        await admin.ev("document.getElementById('setup-tabs-behind').scrollIntoView({ block: 'center' })");
        await shot(admin.tab, 'setup-hint');
      } finally { await admin.tab.close(); }
      const mod = await enter('mia', trip);
      try {
        await mod.waitFor("Boolean(document.getElementById('tabs-banner'))", 'the moderator\'s banner');
      } finally { await mod.tab.close(); }
      const member = await enter('sam', trip);
      try {
        await sleep(1500);
        assert.equal(await member.ev("document.getElementById('tabs-banner') === null"), true, 'a member has no banner');
      } finally { await member.tab.close(); }
    });

    await test(at('Reset tabs on the banner asks the question, resets the space and the banner goes; a refused reset stays in the question'), async () => {
      const kyoto = await enter('admin', second);
      try {
        await kyoto.waitFor("Boolean(document.getElementById('tabs-banner'))", 'the banner');
        const before = JSON.stringify((await layoutsOf(second)).tabs);
        await kyoto.ev("document.getElementById('tabs-banner-reset').click()");
        await kyoto.waitFor("Boolean(document.querySelector('dialog.sdk-dialog-confirm'))", 'the question');
        assert.equal(await kyoto.ev("document.querySelector('dialog.sdk-dialog-confirm .sdk-dialog-title').textContent"), 'Reset tabs to the template?');
        assert.match(await kyoto.ev("document.querySelector('dialog.sdk-dialog-confirm').textContent"), /Workspaces the template doesn't name are kept, moved to the end and hidden/);
        await kyoto.ev("document.querySelector('dialog.sdk-dialog-confirm [data-close]').click()");
        await kyoto.waitFor("document.querySelector('dialog.sdk-dialog-confirm') === null || !document.querySelector('dialog.sdk-dialog-confirm').open", 'closed');
        assert.equal(JSON.stringify((await layoutsOf(second)).tabs), before, 'Cancel changes nothing');
        assert.equal(await kyoto.ev("document.getElementById('tabs-banner') !== null"), true, 'and the banner stays');
        posts.length = 0;
        await kyoto.ev("document.getElementById('tabs-banner-reset').click()");
        await kyoto.waitFor("Boolean(document.querySelector('dialog.sdk-dialog-confirm [data-ok]'))", 'the question again');
        await kyoto.ev("document.querySelector('dialog.sdk-dialog-confirm [data-ok]').click()");
        await kyoto.waitFor("document.getElementById('tabs-banner') === null", 'the banner goes');
        assert.ok(posts.some((p) => p.url === `/api/spaces/${second}/reset-tabs`), 'the reset route was asked');
        assert.equal((await layoutsOf(second)).tabsBehind, false);
        const shared = async (name) => (await sharedByName(second, name)).id;
        assert.deepEqual((await layoutsOf(second)).tabs.order.slice(0, 3), [await shared('Working view'), await shared('Notes'), await shared('Board')], 'the tabs are the template\'s');
      } finally { await kyoto.tab.close(); }
      // Full cannot take the template's workspaces: Reset tabs is refused, in the question, and nothing changes.
      const fullTab = await enter('admin', full);
      try {
        await fullTab.waitFor("Boolean(document.getElementById('tabs-banner'))", 'the banner');
        await fullTab.ev("document.getElementById('tabs-banner-reset').click()");
        await fullTab.waitFor("Boolean(document.querySelector('dialog.sdk-dialog-confirm [data-ok]'))", 'the question');
        await fullTab.ev("document.querySelector('dialog.sdk-dialog-confirm [data-ok]').click()");
        await fullTab.waitFor("Boolean(document.querySelector('dialog.sdk-dialog-confirm [data-error]'))", 'the refusal');
        assert.match(await fullTab.ev("document.querySelector('dialog.sdk-dialog-confirm [data-error]').textContent"), /can take 0 more shared workspaces/);
        assert.equal(await fullTab.ev("document.getElementById('tabs-banner') !== null"), true, 'the banner stays');
        await fullTab.ev("document.querySelector('dialog.sdk-dialog-confirm [data-close]').click()");
      } finally { await fullTab.tab.close(); }
    });

    await test(at('Keep mine posts keep-tabs, leaves the tabs as they are and the banner goes'), async () => {
      const fullTab = await enter('admin', full);
      try {
        await fullTab.waitFor("Boolean(document.getElementById('tabs-banner'))", 'the banner');
        const before = JSON.stringify((await layoutsOf(full)).tabs);
        posts.length = 0;
        await fullTab.ev("document.getElementById('tabs-banner-keep').click()");
        await fullTab.waitFor("document.getElementById('tabs-banner') === null", 'the banner goes');
        assert.ok(posts.some((p) => p.url === `/api/spaces/${full}/keep-tabs`), 'Keep mine was asked');
        const after = await layoutsOf(full);
        assert.equal(after.tabsBehind, false);
        assert.equal(JSON.stringify(after.tabs), before, 'the tabs are as they were');
        assert.ok(await fullTab.ev("document.activeElement && document.activeElement !== document.body"), 'the keyboard is not left on nothing');
      } finally { await fullTab.tab.close(); }
      // And a space that is not behind has no banner.
      const ok1 = await enter('admin', second);
      try {
        await sleep(1200);
        assert.equal(await ok1.ev("document.getElementById('tabs-banner') === null"), true, 'no banner when the tabs are not behind');
      } finally { await ok1.tab.close(); }
    });
    await test(at('no page error'), () => assert.deepEqual(problems, []));
  } catch (err) {
    failures.push(`${size}: ${err.stack || err.message}`);
  } finally {
    if (browser) { browser.cdp.ws.close(); await stopBrowser(browser.child, browser.dir).catch(() => {}); }
    if (server) await stopServer(server);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}
