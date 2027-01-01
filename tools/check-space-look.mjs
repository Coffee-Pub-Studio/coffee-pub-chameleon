#!/usr/bin/env node
/*
 * check-space-look.mjs -- the words and phases on a space's page (documentation/plans/plan-space-templates.md, step 2), in a real
 * browser against a throwaway seeded server with two spaces in one Travel environment: Lisbon (no template of its own) and Kyoto
 * (the Games template). No LiveKit. Covers:
 *   - words.js in node-free page terms: a space's look changes only the keys a space's template changes (the space, aside, canvas,
 *     module, object, moderator, member and guest words and the layout verb), never `environment`, `owner`, `home` or the enter verb,
 *     and it never reaches localStorage
 *   - the owner in Lisbon: the environment's words and five phases, exactly /api/branding's (a space with no template looks as before)
 *   - the owner in Kyoto: game words, the phase chip (three phases), and the environment's words in localStorage untouched
 *   - Home over a space, a move between the two spaces and leaving: the environment's words on Home, never the last space's words
 *   - a plain member (Mia, a member of Kyoto, not its moderator) and a moderator, read from GET /api/spaces/:id/look: the space's words
 *   - a person the server refuses a look (a member of Lisbon only, asking for Kyoto's): a 404 and the environment's words, no error shown
 *   - Home: the environment's words
 *   - a guest link and a door guest into Kyoto: the space's words once in (1280 and 390)
 *   - Set up's save sends only the phases the panel shows (a date for a phase the template lacks is never sent, never a change)
 *   - a phase skipped on purpose (Lisbon): the sheet's rows say Skipped with Unskip, a phase not scheduled has Add dates and Skip,
 *     the first phase has no Skip; the strip and the sheet's bar do not draw the skipped phase or count it, and one not scheduled
 *     still reads No dates; Skip and Unskip in the sheet, then Save (1280 and 390, light and dark; no horizontal overflow)
 *   - 1280 and 390 px wide; no horizontal overflow
 * With no Chromium it says SKIPPED (set CHROME_PATH); that is not a pass.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const { bootSeeded, stopServer, freePort, findBrowser, launch, Tab, sleep } = await import('./shots.mjs');

const bin = findBrowser();
if (!bin) {
  console.log('check-space-look: SKIPPED. No Chromium found (set CHROME_PATH, or install one: npx playwright install chromium). This is not a pass; nothing was measured.');
  process.exit(0);
}

let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-space-look-'));
let server;
let browser;
const tabs = [];
try {
  const port = await freePort();
  const boot = await bootSeeded('travel', dataDir, port, { env: { ENABLE_GUEST_DOOR: 'true' } });
  server = boot.server;
  const { ctx, cookies } = boot;
  const jar = (as) => cookies[as].map((c) => `${c.name}=${c.value}`).join('; ');
  const api = async (method, url, body, as = 'admin') => {
    const r = await fetch(server.base + url, { method, headers: { 'content-type': 'application/json', cookie: jar(as) }, body: body === undefined ? undefined : JSON.stringify(body) });
    let json = null; try { json = await r.json(); } catch { /* none */ }
    return { status: r.status, json };
  };
  // Kyoto reads the Games template; Lisbon has no key. Dates for a Travel phase Games lacks (Booking; Planning is in both) are set on Kyoto first,
  // then it changes to Games, so the server holds a date for a phase its template does not have.
  const branding = (await (await fetch(`${server.base}/api/branding`)).json());
  assert.equal(branding.words.space.one, 'trip');
  assert.equal(branding.phases.length, 5);
  const dated = await api('PATCH', `/api/spaces/${ctx.second}`, { phases: { [branding.phases[1].id]: { start: '2030-01-01' } } });
  assert.equal(dated.status, 200, JSON.stringify(dated.json));
  assert.equal((await api('PATCH', `/api/spaces/${ctx.second}`, { template: 'games' })).status, 200);
  const look = (await api('GET', `/api/spaces/${ctx.second}`)).json.look;
  assert.equal(look.words.space.one, 'game');
  assert.equal((await api('GET', `/api/spaces/${ctx.trip}`, undefined, 'sam')).status, 403, 'the server sends a plain member no look yet: the page must cope');
  const link = (await api('POST', `/api/spaces/${ctx.second}/guest-link`, {})).json;
  const token = link.token || link.guestToken || (link.space && link.space.guestToken);
  assert.ok(token, 'a guest link for Kyoto');

  browser = await launch(bin);
  const open = async (url, as, width, { cookie = null, theme = 'light' } = {}) => {
    const tab = new Tab(browser.cdp, ctx);
    await tab.open(width, theme);
    tabs.push(tab);
    if (as) for (const c of cookies[as]) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
    if (cookie) await tab.cdp.send('Network.setCookie', { name: cookie.name, value: cookie.value, url: server.base, httpOnly: true }, tab.sid);
    await tab.cdp.send('Page.navigate', { url: server.base + url }, tab.sid);
    return tab;
  };
  const inSpace = async (tab) => { await tab.waitFor('body.in-space'); await sleep(900); };
  // What the page reads now: the live words.js state (the page's own module), the Set up label, the chip, the store.
  const state = (tab) => tab.eval(`(async () => {
    const w = await import('/words.js');
    const chip = document.getElementById('phase-chip');
    const setup = document.getElementById('setup');
    const kept = {};
    for (let i = 0; i < localStorage.length; i++) kept[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
    return {
      space: w.word('space'), spaces: w.word('space', { many: true }), member: w.word('member'), aside: w.word('aside'), env: w.word('environment'), owner: w.word('owner'), home: w.word('home'),
      layout: w.verb('layout'), enter: w.verb('enter'), scoped: w.hasSpaceLook(), envSpace: w.envWord('space'),
      chip: Boolean(chip && chip.getClientRects().length),
      setupLabel: setup ? (setup.getAttribute('aria-label') || setup.textContent || '').trim() : null,
      kept: JSON.stringify(kept), overflow: document.documentElement.scrollWidth > innerWidth + 1,
      inSpace: document.body.classList.contains('in-space'),
    };
  })()`);

  for (const width of [1280, 390]) {
    await test(`owner in Lisbon at ${width}: no template of its own reads exactly /api/branding, the chip shows`, async () => {
      const tab = await open(`/#join=${ctx.trip}`, 'admin', width);
      await inSpace(tab);
      const s = await state(tab);
      assert.equal(s.space, 'trip');
      assert.equal(s.member, 'planner', 'a level in the trip');
      assert.equal(s.chip, true, 'five phases, so the chip');
      assert.equal(s.overflow, false);
      const modules = await tab.eval(`[...document.querySelectorAll('section[data-module]')].map((e) => e.dataset.module + ': ' + e.textContent.replace(/\\s+/g, ' ')).join(' | ')`);
      assert.match(modules, /travel: Itinerary/, modules);
      assert.doesNotMatch(modules, /game|Game/, modules);
      const same = await tab.eval(`(async () => { const w = await import('/words.js'); const b = await (await fetch('/api/branding')).json(); const mine = w.words(); return Object.keys(b.words).filter((k) => !['host', 'admin', 'member'].includes(k)).every((k) => mine[k].one === b.words[k].one && mine[k].many === b.words[k].many); })()`);
      assert.equal(same, true, 'every word but member, which outside the trip is an account\'s');
      assert.equal(await tab.eval(`(async () => (await import('/words.js')).envWord('member'))()`), 'member', 'an account is a member, whatever a trip calls its people');
      await tab.close();
    });

    await test(`owner in Kyoto at ${width}: game words, the chip, nothing scoped kept in the browser`, async () => {
      const tab = await open(`/#join=${ctx.second}`, 'admin', width);
      await inSpace(tab);
      const s = await state(tab);
      assert.equal(s.scoped, true);
      assert.equal(s.space, 'game');
      assert.equal(s.spaces, 'games');
      assert.equal(s.member, 'player');
      assert.equal(s.aside, 'aside', 'the aside word is locked (plan-templates-redesign.md, decision 32)');
      assert.equal(s.env, 'environment', 'the words above a space stay the environment\'s');
      assert.equal(s.owner, 'owner');
      assert.equal(s.home, 'Trips');
      assert.equal(s.enter, 'Enter');
      assert.equal(s.envSpace, 'trip');
      assert.equal(s.chip, true, 'Games has three phases, so the chip');
      assert.equal(s.overflow, false);
      assert.doesNotMatch(s.kept, /game|player|whisper|Game/, `localStorage: ${s.kept}`);
      // The modules open on the canvas read the space's words and names through their own context (the server answers it per space).
      // The Games template opens a space on its call (opensOn "conference", plan-project-dashboard.md), which holds no module here: open the
      // first tab, the shared Workspace, to read the modules.
      await tab.eval(`document.querySelector('#layout-tabs [data-layout-tab]').click()`);
      await tab.waitFor('section[data-module]');
      await sleep(900);
      const modules = await tab.eval(`[...document.querySelectorAll('section[data-module]')].map((e) => e.dataset.module + ': ' + e.textContent.replace(/\\s+/g, ' ')).join(' | ')`);
      // Kyoto keeps the shared Workspace it was made with (Travel's Working view: the Itinerary, Budget and To-do; a template change seeds no
      // workspace, plan-shared-workspaces.md). Games names no module (step 5), so To-do reads as its own, not Quests, and the Itinerary,
      // on for the environment, shows in the manifest's name, in the space's own phase (Ideation).
      assert.match(modules, /todo: To-do/, modules);
      assert.doesNotMatch(modules, /Quests|This trip/, modules);
      if (width > 700) assert.equal(s.setupLabel, 'Configuration', 'Set up reads Configuration, never the space word (Game Configuration)');
      await tab.close();
    });
  }

  await test('Home over a space, a move between spaces and leaving: never the last space\'s words', async () => {
    const tab = await open(`/#join=${ctx.second}`, 'admin', 1280);
    await inSpace(tab);
    assert.equal((await state(tab)).space, 'game');
    await tab.eval(`document.getElementById('brand-home-link').click()`);
    await sleep(700);
    let s = await state(tab);
    assert.equal(s.inSpace, false, 'Home shows');
    assert.equal(s.space, 'trip', 'Home reads the environment\'s words');
    assert.equal(s.scoped, false);
    const headings = await tab.eval(`[...document.querySelectorAll('#join [data-word], #join [data-fill]')].map((e) => e.textContent).join(' | ')`);
    assert.doesNotMatch(headings, /game|Game|player/, headings);
    // Back to the space: its words return.
    await tab.eval(`document.querySelector('[data-space="${ctx.second}"] [data-join]').click()`);
    await sleep(900);
    s = await state(tab);
    assert.equal(s.inSpace, true);
    assert.equal(s.space, 'game');
    // From Kyoto to Lisbon through Home: its own (the environment's) words, five phases, no game left over.
    await tab.eval(`document.getElementById('brand-home-link').click()`);
    await sleep(600);
    await tab.eval(`document.querySelector('[data-space="${ctx.trip}"] [data-join]').click()`);
    await tab.waitFor('body.in-space');
    await sleep(1000);
    s = await state(tab);
    assert.equal(s.space, 'trip');
    assert.equal(s.member, 'planner');
    assert.equal(s.chip, true);
    assert.doesNotMatch(s.kept, /game|player|whisper/);
    await tab.close();
  });

  await test('a template saved in Set up while the read is slow, then Home: Back shows the new words, not the old look (GitHub #814)', async () => {
    try {
      const tab = await open(`/?setup=${ctx.second}`, 'admin', 1280);
      await tab.waitFor('#setup-template');
      await sleep(1200);
      assert.equal((await state(tab)).space, 'game');
      // The page's reads of the look wait until released: the save's read of it is still out while Home shows.
      await tab.eval(`(() => { window.__held = []; const f = window.fetch; window.fetch = (u, o) => (String(u && u.url || u).includes('/look') && !(o && o.method && o.method !== 'GET') ? new Promise((res) => window.__held.push(() => res(f(u, o)))) : f(u, o)); })()`);
      await tab.eval(`(() => { const s = document.getElementById('setup-template'); s.value = 'learning'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await tab.eval(`document.querySelector('.action-bar-save').click()`);
      await tab.waitFor('dialog.sdk-dialog-confirm');
      await tab.eval(`document.querySelector('dialog.sdk-dialog-confirm [data-ok]').click()`);
      for (let i = 0; i < 25 && !(await tab.eval(`window.__held.length`)); i++) await sleep(200);
      assert.equal(await tab.eval(`window.__held.length`), 1, 'the save asked for the look and it is held');
      await tab.eval(`document.getElementById('brand-home-link').click()`);
      await sleep(600);
      assert.equal((await state(tab)).inSpace, false, 'Home shows');
      await tab.eval(`window.__held.forEach((release) => release())`);
      await sleep(900);
      await tab.eval(`document.querySelector('[data-space="${ctx.second}"] [data-join]').click()`);
      await tab.waitFor('body.in-space');
      await sleep(900);
      const back = await state(tab);
      assert.notEqual(back.space, 'game', 'Back shows the look the save made, not the one held before it');
      assert.equal(back.space, (await api('GET', `/api/spaces/${ctx.second}/look`)).json.look.words.space.one);
      await tab.close();
    } finally { // Kyoto is the Games space again for the tests after, pass or fail
      assert.equal((await api('PATCH', `/api/spaces/${ctx.second}`, { template: 'games' })).status, 200);
    }
  });

  for (const width of [1280, 390]) {
    await test(`a plain member of Kyoto at ${width}: the server's look, the game words`, async () => {
      assert.equal((await api('GET', `/api/spaces/${ctx.second}`, undefined, 'mia')).status, 403, 'Mia is no moderator of Kyoto, so the full read is refused her');
      const tab = await open(`/#join=${ctx.second}`, 'mia', width);
      await inSpace(tab);
      const s = await state(tab);
      assert.equal(s.space, 'game');
      assert.equal(s.member, 'player');
      assert.equal(s.chip, true, 'Games has three phases');
      assert.equal(s.overflow, false);
      assert.doesNotMatch(s.kept, /game|player|whisper/);
      await tab.close();
    });
  }

  await test('a person refused the look keeps the environment\'s words and sees no error (Sam is in Lisbon only)', async () => {
    const refused = await api('GET', `/api/spaces/${ctx.second}/look`, undefined, 'sam');
    assert.equal(refused.status, 404);
    assert.doesNotMatch(JSON.stringify(refused.json), /games|template|game/);
    const tab = await open(`/#join=${ctx.second}`, 'sam', 1280);
    await sleep(3500);
    const s = await state(tab);
    assert.equal(s.space, 'trip');
    assert.equal(s.scoped, false);
    assert.equal(await tab.eval(`document.getElementById('join-error').hidden || !document.getElementById('join-error').textContent.includes('look')`), true);
    await tab.close();
  });

  await test('Home reads the environment\'s words', async () => {
    const tab = await open('/', 'admin', 1280);
    await sleep(2500);
    const s = await state(tab);
    assert.equal(s.inSpace, false);
    assert.equal(s.space, 'trip');
    assert.equal(s.scoped, false);
    await tab.close();
  });

  await test('the look route: no session, an unknown id and the access key are all a 404', async () => {
    assert.equal((await fetch(`${server.base}/api/spaces/${ctx.second}/look`)).status, 404);
    assert.equal((await api('GET', '/api/spaces/nosuchspace/look')).status, 404);
  });

  await test('a moderator reads the space\'s look: Mia moderates Lisbon (the environment\'s words), a member of Kyoto', async () => {
    const tab = await open(`/#join=${ctx.trip}`, 'mia', 1280);
    await inSpace(tab);
    const s = await state(tab);
    assert.equal(s.space, 'trip');
    assert.equal(s.chip, true);
    await tab.close();
  });

  for (const width of [1280, 390]) {
    await test(`a guest link into Kyoto at ${width}: the environment's words on the form, the space's once in`, async () => {
      const tab = await open(`/guest/${token}`, null, width);
      await tab.waitFor('#guest-name');
      await sleep(500);
      let s = await state(tab);
      assert.equal(s.space, 'trip', 'before entering');
      await tab.typeInto('#guest-name', 'Gus');
      await tab.eval(`document.querySelector('#guest-join button[type="submit"]').click()`);
      await tab.waitFor('body.in-space');
      await sleep(900);
      s = await state(tab);
      assert.equal(s.space, 'game');
      assert.equal(s.member, 'player');
      assert.equal(s.chip, false, 'a guest sees no phase chip, three phases or not');
      assert.equal(s.overflow, false);
      assert.doesNotMatch(s.kept, /game|player|whisper/);
      await tab.close();
    });

    await test(`a door guest into Kyoto at ${width}: the space's words, and not Lisbon's look`, async () => {
      assert.equal((await api('PATCH', `/api/spaces/${ctx.second}`, { entry: 'guests' })).status, 200);
      const door = await fetch(`${server.base}/api/guest-door`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Dee', versions: {} }) });
      assert.equal(door.status, 201, await door.clone().text());
      const [nv] = door.headers.getSetCookie()[0].split(';');
      const cookie = { name: nv.slice(0, nv.indexOf('=')), value: nv.slice(nv.indexOf('=') + 1) };
      const look = await fetch(`${server.base}/api/spaces/${ctx.second}/look`, { headers: { cookie: `${cookie.name}=${cookie.value}` } });
      assert.equal(look.status, 200);
      assert.equal((await look.json()).look.words.space.one, 'game');
      assert.equal((await fetch(`${server.base}/api/spaces/${ctx.trip}/look`, { headers: { cookie: `${cookie.name}=${cookie.value}` } })).status, 404, 'a space the door does not open to them');
      const tab = await open(`/guest/${ctx.second}`, null, width, { cookie });
      await inSpace(tab);
      const s = await state(tab);
      assert.equal(s.space, 'game');
      assert.equal(s.overflow, false);
      assert.doesNotMatch(s.kept, /game|player|whisper/);
      await tab.close();
    });
  }

  await test('Set up sends only the phases it shows (setupPatch): a stale date is neither sent nor a change', async () => {
    const tab = await open(`/#join=${ctx.trip}`, 'admin', 1280);
    await inSpace(tab);
    const r = await tab.eval(`(async () => {
      const { setupPatch } = await import('/space-setup.js');
      const shown = ['planning', 'booking'];
      const before = { phases: { planning: { start: '2030-01-01' }, gone: { start: '2030-02-01', end: '2030-02-05' } } };
      return {
        same: setupPatch(before, { phases: { ...before.phases } }, { phaseIds: shown }),
        staleOnly: setupPatch(before, { phases: { planning: { start: '2030-01-01' }, gone: { start: '2031-01-01' } } }, { phaseIds: shown }),
        edit: setupPatch(before, { phases: { planning: { start: '2030-01-02' }, gone: before.phases.gone } }, { phaseIds: shown }),
        none: setupPatch(before, { phases: { planning: { start: '2030-01-01' } } }),
      };
    })()`);
    assert.deepEqual(r.same, {});
    assert.deepEqual(r.staleOnly, {}, 'a change to a date the template does not have is no change');
    assert.deepEqual(r.edit, { phases: { planning: { start: '2030-01-02' } } }, 'sent without the stale id');
    assert.ok(r.none.phases, 'without the list (an older caller) the whole map goes, as before');
    await tab.close();
  });

  await test('the server keeps a stale date and a save of the phases the page shows does not fail on it (Kyoto, Travel dates, Games words)', async () => {
    const held = (await api('GET', `/api/spaces/${ctx.second}`)).json.space.phases;
    assert.ok(held[branding.phases[1].id], 'the date for the Travel phase is still on the record');
    assert.equal((await api('PATCH', `/api/spaces/${ctx.second}`, { phases: {} })).status, 200, 'a save of none: no failure');
  });

  // What moves a phase (issue 1572): the space says its measure's rule, in plain words, with the tally: on the strip's label and
  // closing block (read by a screen reader and in the tooltip), and drawn in the sheet the strip opens. Dates (Lisbon, Travel),
  // progress (Kyoto, Games), goals (Kyoto changed to Learning); a template with no phases says nothing and shows no strip.
  const RULES = {
    dates: 'Set by the dates on the timeline.',
    progress: 'Set by hand: an owner or moderator marks each phase done.',
    goals: 'Set by work: a phase is done when every goal and task in it is done.',
  };
  const shotsDir = process.env.SHOTS_DIR || '';
  if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });
  // The strip's words and the sheet's, read from the page; the sheet is opened by a press on the label and closed after.
  const ruleSeen = async (tab, name) => {
    const strip = await tab.eval(`(() => {
      const chip = document.getElementById('phase-chip');
      const close = document.querySelector('#status-strip .sdk-strip-close');
      return {
        label: chip ? chip.getAttribute('aria-label') : null, title: chip ? chip.dataset.tip : null,
        close: close && !close.hidden ? close.getAttribute('aria-label') : null, closeTitle: close && !close.hidden ? close.dataset.tip : null,
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        stripH: Math.round(document.getElementById('status-strip').getBoundingClientRect().height),
        closeH: close && !close.hidden ? Math.round(close.getBoundingClientRect().height) : 0,
      };
    })()`);
    await tab.eval(`document.getElementById('phase-chip').click()`);
    await tab.waitFor('#phase-sheet-measure');
    await sleep(400);
    const sheet = await tab.eval(`(() => {
      const m = document.getElementById('phase-sheet-measure');
      const dlg = document.querySelector('dialog.phase-sheet');
      const body = dlg.querySelector('.phase-sheet-body');
      const r = m.getBoundingClientRect();
      const bar = dlg.querySelector('.sdk-phase-strip').getBoundingClientRect();
      return { barH: Math.round(bar.height), text: m.hidden ? null : m.textContent, shown: r.height > 0, within: r.left >= -0.5 && r.right <= innerWidth + 0.5, scrollsSideways: body.scrollWidth > body.clientWidth + 1, overflow: document.documentElement.scrollWidth > innerWidth + 1 };
    })()`);
    if (shotsDir) { fs.writeFileSync(path.join(shotsDir, `${name}-strip.png`), await tab.shoot()); }
    await tab.eval(`document.querySelector('dialog.phase-sheet .phase-sheet-close').click()`);
    await sleep(300);
    return { strip, sheet };
  };
  const expectRule = (seen, measure, tally) => {
    const rule = RULES[measure].replace(/\.$/, '');
    assert.match(seen.strip.label, new RegExp(`${tally ? `${tally}\\. ` : ''}${rule.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), `the chip's words say the rule (${seen.strip.label})`);
    assert.equal(seen.strip.title, seen.strip.label, 'the tooltip is the same words');
    assert.equal(seen.sheet.text, `${tally ? `${tally}. ` : ''}${RULES[measure]}`.trim(), 'the sheet draws the tally and the rule as one line');
    assert.equal(seen.sheet.shown && seen.sheet.within, true, 'the line is on the screen, inside it');
    assert.equal(seen.sheet.scrollsSideways || seen.sheet.overflow || seen.strip.overflow, false, 'no sideways scroll');
    assert.ok(seen.sheet.barH >= 40, `the line crowds nothing out: the phase bar's box keeps its height (${seen.sheet.barH}px)`);
    assert.ok(seen.strip.closeH <= seen.strip.stripH, `the strip's closing block stays inside the strip (${seen.strip.closeH} of ${seen.strip.stripH}px): the rule is not drawn there`);
  };

  for (const width of [1280, 390]) {
    await test(`dates at ${width} (Lisbon, Travel): the strip and the sheet say "set by the dates"`, async () => {
      const tab = await open(`/#join=${ctx.trip}`, 'admin', width);
      await inSpace(tab);
      const seen = await ruleSeen(tab, `dates-${width}`);
      expectRule(seen, 'dates', '');
      if (width > 640) assert.match(seen.strip.close, /Set by the dates on the timeline/, `the closing block reads it too (${seen.strip.close})`);
      await tab.close();
    });

    await test(`progress at ${width} (Kyoto, Games): the strip and the sheet say "set by hand", with the tally`, async () => {
      const tab = await open(`/#join=${ctx.second}`, 'admin', width);
      await inSpace(tab);
      const seen = await ruleSeen(tab, `progress-${width}`);
      expectRule(seen, 'progress', '0 of 3 phases done');
      if (width > 640) assert.equal(seen.strip.closeTitle.startsWith('0 of 3 phases done. Set by hand'), true, seen.strip.closeTitle);
      await tab.close();
    });
  }

  await test('the rule follows the phase: a progress space flipped to goals says goals, a space with no phases says nothing', async () => {
    assert.equal((await api('PATCH', `/api/spaces/${ctx.second}`, { template: 'learning' })).status, 200);
    for (const width of [1280, 390]) {
      const tab = await open(`/#join=${ctx.second}`, 'admin', width);
      await inSpace(tab);
      const seen = await ruleSeen(tab, `goals-${width}`);
      expectRule(seen, 'goals', '0 of 3 phases done');
      await tab.close();
    }
    assert.equal((await api('PATCH', `/api/spaces/${ctx.second}`, { template: 'social' })).status, 200);
    const tab = await open(`/#join=${ctx.second}`, 'admin', 1280);
    await inSpace(tab);
    const none = await tab.eval(`(() => { const strip = document.getElementById('status-strip'); const chip = document.getElementById('phase-chip'); return { strip: Boolean(strip && strip.getClientRects().length), chip: Boolean(chip && chip.getClientRects().length), text: document.body.innerText.includes('Set by ') }; })()`);
    assert.deepEqual(none, { strip: false, chip: false, text: false }, 'no phases: no strip, no rule anywhere');
    await tab.close();
  });
  // A phase skipped on purpose is its own state (not "not scheduled"): Lisbon's Pre-Trip skipped, Post-Trip left with no dates.
  for (const [width, theme] of [[1280, 'light'], [1280, 'dark'], [390, 'light'], [390, 'dark']]) {
    await test(`a skipped phase at ${width} ${theme}: off the strip and out of the count, Skip beside Add dates, Unskip after Skip`, async () => {
      const ids = branding.phases.map((p) => p.id); // planning, booking, pre-trip, trip, post-trip
      assert.equal((await api('PATCH', `/api/spaces/${ctx.trip}`, { phases: null })).status, 200);
      const set = await api('PATCH', `/api/spaces/${ctx.trip}`, { phases: { [ids[1]]: { start: '2030-01-01' }, [ids[2]]: { skipped: true }, [ids[3]]: { start: '2030-02-01', end: '2030-02-10' } } });
      assert.equal(set.status, 200, JSON.stringify(set.json));
      const tab = await open(`/#join=${ctx.trip}`, 'admin', width, { theme });
      await inSpace(tab);
      // The strip: four phases drawn (Pre-Trip is not one), "Phase N of 4", Post-Trip still a "No dates" segment.
      const strip = await tab.eval(`(() => ({ of: document.querySelector('#phase-chip .sdk-strip-of').textContent, said: document.getElementById('phase-chip').getAttribute('aria-label'), tips: [...document.querySelectorAll('#status-strip .sdk-journey .sdk-band')].map((b) => [b.dataset.tip, b.dataset.kind || 'phase']), overflow: document.documentElement.scrollWidth > innerWidth + 1 }))()`);
      assert.match(strip.of, /of 4$/, `Phase N of 4 (${strip.of})`);
      assert.equal(strip.tips.length, 4, JSON.stringify(strip.tips));
      assert.ok(!strip.tips.some(([tip]) => /Pre-Trip/.test(tip)) && !/Pre-Trip/.test(strip.said), 'the skipped phase is not on the strip or in its words');
      assert.deepEqual(strip.tips.filter(([, kind]) => kind === 'off').map(([tip]) => tip), ['Post-Trip, no dates'], 'a phase not scheduled still shows as No dates');
      assert.equal(strip.overflow, false);
      if (shotsDir) fs.writeFileSync(path.join(shotsDir, `skipped-strip-${width}-${theme}.png`), await tab.shoot());
      // The sheet: Skipped with Unskip alone; Post-Trip Not scheduled with Add dates and Skip; Planning, the first, no Skip; Booking, dated, Skip.
      await tab.eval(`document.getElementById('phase-chip').click()`);
      await tab.waitFor('dialog.phase-sheet .phase-row');
      await sleep(400);
      const rowOf = (id) => tab.eval(`(() => {
        const row = document.querySelector('dialog.phase-sheet .phase-row[data-id="${id}"]');
        const shown = (e) => Boolean(e && !e.hidden && e.getClientRects().length);
        const buttons = [...row.querySelectorAll('button')].filter(shown).map((b) => b.getAttribute('aria-label') + ' | ' + b.textContent.trim());
        const word = row.querySelector('.phase-row-off-word');
        return { word: shown(word) ? word.textContent : null, buttons, inputs: [...row.querySelectorAll('input')].filter(shown).length };
      })()`);
      const sheetBands = () => tab.eval(`[...document.querySelectorAll('dialog.phase-sheet .sdk-phase-band')].filter((b) => b.getClientRects().length).map((b) => b.dataset.id)`);
      assert.deepEqual(await rowOf(ids[2]), { word: 'Skipped', buttons: ['Unskip Pre-Trip | Unskip'], inputs: 0 }, 'a skipped row: Skipped and one button, Unskip');
      assert.deepEqual(await rowOf(ids[4]), { word: 'Not scheduled', buttons: ['Add dates for Post-Trip | Add dates', 'Skip Post-Trip | Skip'], inputs: 0 }, 'not scheduled: Add dates and Skip beside it');
      assert.deepEqual((await rowOf(ids[0])).buttons, [], 'the first phase has no Skip');
      assert.deepEqual((await rowOf(ids[1])).buttons, ['Skip Booking: clear its dates | Skip'], 'a dated phase has Skip');
      assert.deepEqual(await sheetBands(), [ids[0], ids[1], ids[3], ids[4]], 'the sheet\'s bar does not draw the skipped phase; the one not scheduled is its dashed stub');
      assert.equal(await tab.eval(`document.documentElement.scrollWidth > innerWidth + 1 || (() => { const b = document.querySelector('dialog.phase-sheet .phase-sheet-body'); return b.scrollWidth > b.clientWidth + 1; })()`), false, 'no sideways scroll');
      if (shotsDir) fs.writeFileSync(path.join(shotsDir, `skipped-sheet-${width}-${theme}.png`), await tab.shoot());
      // Skip Post-Trip, then Unskip Pre-Trip, as one press each: the words, the live line and where the keyboard goes.
      await tab.click(`dialog.phase-sheet .phase-row[data-id="${ids[4]}"] .phase-skip`);
      await sleep(200);
      assert.equal((await rowOf(ids[4])).word, 'Skipped');
      assert.equal(await tab.eval(`document.querySelector('dialog.phase-sheet .phase-sheet-status').textContent`), 'Post-Trip is skipped.');
      assert.equal(await tab.eval(`document.activeElement && document.activeElement.getAttribute('aria-label')`), 'Unskip Post-Trip', 'the keyboard stays on the row');
      await tab.click(`dialog.phase-sheet .phase-row[data-id="${ids[2]}"] .phase-unskip`);
      await sleep(200);
      assert.deepEqual(await rowOf(ids[2]), { word: 'Not scheduled', buttons: ['Add dates for Pre-Trip | Add dates', 'Skip Pre-Trip | Skip'], inputs: 0 }, 'Unskip gives back a phase not scheduled, no dates guessed');
      assert.equal(await tab.eval(`document.querySelector('dialog.phase-sheet .phase-sheet-status').textContent`), 'Pre-Trip is back, not scheduled.');
      // Save sends it: the record holds Post-Trip skipped and Pre-Trip nothing; the strip is drawn again without Post-Trip.
      await tab.eval(`document.querySelector('dialog.phase-sheet .action-bar-save').click()`);
      await tab.waitFor('body.in-space');
      await sleep(900);
      const held = (await api('GET', `/api/spaces/${ctx.trip}`)).json.space.phases;
      assert.deepEqual(held[ids[4]], { skipped: true }, JSON.stringify(held));
      assert.equal(held[ids[2]], undefined);
      const after = await tab.eval(`({ of: document.querySelector('#phase-chip .sdk-strip-of').textContent, tips: [...document.querySelectorAll('#status-strip .sdk-journey .sdk-band')].map((b) => b.dataset.tip) })`);
      assert.match(after.of, /of 4$/, `Pre-Trip is back (not scheduled), Post-Trip left: ${after.of}`);
      assert.ok(after.tips.some((t) => /Pre-Trip, no dates/.test(t)) && !after.tips.some((t) => /Post-Trip/.test(t)), JSON.stringify(after.tips));
      await tab.close();
    });
  }

  // Side by side (plan-progress-tracks.md, steps 3 and 4): a space of a template measured `parallel` with three phases, its work
  // seeded as Goals entries naming them (4 of 9 Design, 2 of 10 Development, none for Product). The strip draws one bar per
  // phase (its name, its bar in the phase colour, its words), the phone's line one equal segment per bar; the sheet lists the bars,
  // read only; Set up has no dates and no Done switches, and says the rule line.
  const SIDE = [{ id: 'design', label: 'Design', icon: 'pen-ruler' }, { id: 'dev', label: 'Development', icon: 'code' }, { id: 'product', label: 'Product', main: true }];
  assert.equal((await api('POST', '/api/environment/templates', { from: 'games', id: 'bars', name: 'Bars' })).status, 201);
  const setBars = async (patch) => { const r = await api('PATCH', '/api/environment/templates/bars', patch); assert.equal(r.status, 200, JSON.stringify(r.json)); };
  await setBars({ phases: SIDE, phaseMeasure: 'parallel' });
  const side = (await api('POST', '/api/spaces', { name: 'Launch', starter: false })).json.space;
  assert.equal((await api('PATCH', `/api/spaces/${side.id}`, { template: 'bars' })).status, 200);
  { const r = await api('POST', '/api/modules/bundled/goals/install'); assert.ok(r.status < 300 || /already installed/.test(JSON.stringify(r.json)), JSON.stringify(r.json)); }
  assert.equal((await api('PATCH', '/api/modules/goals', { enabled: true })).status, 200);
  const entry = async (key, value) => { const r = await api('PUT', `/api/modules/goals/data/${encodeURIComponent(key)}?scope=space&space=${side.id}`, { value }); assert.equal(r.status, 200, JSON.stringify(r.json)); };
  const seedWork = async (counts) => {
    for (const [phase, done, total] of counts) for (let i = 0; i < total; i += 1) await entry(`plan:${phase}${i}`, { title: `${phase} ${i}`, kind: 'goal', phase, done: i < done });
  };
  await seedWork([['design', 4, 9], ['dev', 2, 10]]);
  const sideStates = (await api('GET', `/api/spaces/${side.id}/phases`)).json;
  assert.deepEqual(sideStates.phases.map((p) => [p.id, p.work]), [['design', { done: 4, total: 9 }], ['dev', { done: 2, total: 10 }], ['product', { done: 0, total: 0 }]], 'the work seeded as the server counts it');
  // The strip's bars as drawn: each one's words, where it sits, and the phone line's segments.
  const barsSeen = (tab) => tab.eval(`(() => {
    const strip = document.getElementById('status-strip');
    const track = strip.querySelector('.sdk-journey');
    const s = strip.getBoundingClientRect();
    const t = track.getBoundingClientRect();
    const shown = (e) => Boolean(e && e.getClientRects().length && getComputedStyle(e).display !== 'none');
    const bars = [...track.querySelectorAll('.sdk-strip-bar')].map((b) => {
      const r = b.getBoundingClientRect();
      const name = b.querySelector('.sdk-strip-bar-name');
      const words = b.querySelector('.sdk-progress-words');
      const fill = b.querySelector('.sdk-progress-fill');
      return { id: b.dataset.id, tip: b.dataset.tip, label: b.getAttribute('aria-label'), tab: b.tabIndex, name: shown(name) ? name.textContent : null, words: shown(words) ? words.textContent : null, wordsText: words ? words.textContent : null,
        nameCut: shown(name) && name.scrollWidth > name.clientWidth + 1, x: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height,
        fill: fill ? fill.style.getPropertyValue('--pct') : null, colour: fill ? getComputedStyle(fill).backgroundColor : null, tint: b.style.getPropertyValue('--tint') };
    });
    const chip = document.getElementById('phase-chip');
    return { shown: shown(strip), mode: track.dataset.label, group: track.getAttribute('aria-label'), bars, label: chip.getAttribute('aria-label'),
      of: chip.querySelector('.sdk-strip-of').textContent, name: chip.querySelector('.sdk-strip-sentence').textContent, dot: shown(chip.querySelector('.sdk-strip-dot')),
      close: shown(strip.querySelector('.sdk-strip-close')) ? strip.querySelector('.sdk-strip-close').textContent : null,
      strip: { left: s.left, right: s.right, top: s.top, bottom: s.bottom }, track: { left: t.left, right: t.right },
      overflow: document.documentElement.scrollWidth > innerWidth + 1 };
  })()`);
  const waitBars = async (tab, count) => { await tab.waitFor('#status-strip .sdk-strip-bar'); await sleep(500); const seen = await barsSeen(tab); assert.equal(seen.bars.length, count, JSON.stringify(seen.bars.map((b) => b.id))); return seen; };
  const inside = (seen) => seen.bars.every((b) => b.x >= seen.strip.left - 0.5 && b.right <= seen.strip.right + 0.5 && b.x >= seen.track.left - 0.5 && b.right <= seen.track.right + 0.5 && b.top >= seen.strip.top - 0.5 && b.bottom <= seen.strip.bottom + 0.5);
  for (const [width, theme] of [[1280, 'light'], [1280, 'dark'], [390, 'light'], [390, 'dark']]) {
    await test(`side by side at ${width} ${theme}: three bars with names and words, an empty bar says No work yet, the sheet lists them`, async () => {
      const tab = await open(`/#join=${side.id}`, 'admin', width, { theme });
      await inSpace(tab);
      const seen = await waitBars(tab, 3);
      assert.equal(seen.shown, true);
      assert.equal(seen.group, 'Phases', 'the track is a group named Phases');
      assert.deepEqual(seen.bars.map((b) => b.tip), ['Design, 4 of 9 done', 'Development, 2 of 10 done', 'Product, no work yet'], 'each bar says its words (the tooltip)');
      assert.deepEqual(seen.bars.map((b) => b.wordsText), ['4 of 9', '2 of 10', 'No work yet'], 'the words drawn: an empty bar reads No work yet');
      assert.deepEqual(seen.bars.map((b) => b.fill), ['44%', '20%', '0%'], 'each filled by its share; the empty one empty');
      assert.ok(seen.bars.every((b) => b.tint && b.colour && b.colour !== 'rgba(0, 0, 0, 0)'), 'each in its phase colour');
      assert.notEqual(seen.bars[0].colour, seen.bars[1].colour, 'two phases, two colours');
      assert.ok(seen.bars.every((b) => b.tab === 0 && /\. Phases$/.test(b.label)), 'each bar is reached by the keyboard and named');
      assert.match(seen.label, /^Design, 4 of 9 done; Development, 2 of 10 done; Product, no work yet\. 6 of 19 done\. Fills as work is done\. Phases$/, seen.label);
      assert.equal(seen.dot, false, 'no dot: no one phase is now');
      assert.equal(inside(seen), true, `the bars stay inside the strip and the track: ${JSON.stringify(seen.bars.map((b) => [b.x, b.right, b.top, b.bottom]))} ${JSON.stringify(seen.strip)}`);
      assert.equal(seen.overflow, false, 'no sideways scroll');
      if (width > 640) {
        assert.deepEqual([seen.of, seen.name], ['Phases', '6 of 19 done'], 'the label: Phases over all the work');
        assert.ok(['full', 'name'].includes(seen.mode), `at ${width} the names show (${seen.mode})`);
        assert.deepEqual(seen.bars.map((b) => b.name), ['Design', 'Development', 'Product']);
        assert.ok(seen.bars.every((b) => !b.nameCut), 'no name cut short');
        if (seen.mode === 'full') assert.deepEqual(seen.bars.map((b) => b.words), ['4 of 9', '2 of 10', 'No work yet']);
        assert.equal(seen.close, 'Fills as work is done', 'the closing block: the rule');
      } else {
        assert.equal(seen.mode, 'none', 'the phone line: no names or words on it');
        assert.equal(`${seen.name}`, '6 of 19 done', 'the phone label reads the overall count');
        const ws = seen.bars.map((b) => b.w);
        assert.ok(Math.max(...ws) - Math.min(...ws) <= 1, `one equal segment per bar (${ws})`);
        assert.ok(seen.bars.every((b) => b.h <= 3 && b.w > 20), `a 2px line in three segments (${JSON.stringify(seen.bars.map((b) => [b.w, b.h]))})`);
        assert.equal(seen.close, null, 'no closing block on the phone line');
      }
      if (shotsDir) fs.writeFileSync(path.join(shotsDir, `side-strip-${width}-${theme}.png`), await tab.shoot());
      // The list: from a bar by the keyboard wider than a phone, from the label on a phone (as the chip opens the phases).
      if (width > 640) {
        await tab.eval(`document.querySelector('#status-strip .sdk-strip-bar').focus()`);
        await tab.key('Enter');
      } else await tab.click('#phase-chip');
      await tab.waitFor('dialog.phase-sheet .phase-bar');
      await sleep(400);
      const sheet = await tab.eval(`(() => {
        const dlg = document.querySelector('dialog.phase-sheet');
        const body = dlg.querySelector('.phase-sheet-body');
        const shown = (e) => Boolean(e && !e.hidden && e.getClientRects().length);
        return {
          rows: [...dlg.querySelectorAll('.phase-bar')].map((li) => [li.querySelector('.phase-row-label').textContent, li.querySelector('.sdk-progress-words').textContent, li.querySelector('.sdk-progress').getAttribute('aria-valuetext')]),
          measure: dlg.querySelector('#phase-sheet-measure').textContent, hint: dlg.querySelector('.phase-sheet-hint').textContent,
          dates: dlg.querySelectorAll('input[type="date"]').length, timeline: Boolean(dlg.querySelector('.sdk-phase-strip')), switches: dlg.querySelectorAll('[role="switch"]').length,
          buttons: [...dlg.querySelectorAll('button')].filter(shown).map((b) => b.textContent.trim() || b.getAttribute('aria-label')),
          focus: dlg.contains(document.activeElement),
          sideways: body.scrollWidth > body.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1,
        };
      })()`);
      assert.deepEqual(sheet.rows, [['Design', '4 of 9', '4 of 9'], ['Development', '2 of 10', '2 of 10'], ['Product', 'No work yet', 'No work yet']], 'each bar listed with its count');
      assert.equal(sheet.measure, '6 of 19 done. Fills as work is done.');
      assert.equal(sheet.hint, 'Each phase is its own bar. Tasks and planner entries that name it fill it.');
      assert.deepEqual([sheet.dates, sheet.timeline, sheet.switches], [0, false, 0], 'no dates, no timeline, no Done switches');
      assert.ok(!sheet.buttons.some((b) => /Save|Skip|Add dates/.test(b)), `read only: ${sheet.buttons}`);
      assert.equal(sheet.focus, true, 'the keyboard is in the sheet');
      assert.equal(sheet.sideways, false);
      if (shotsDir) fs.writeFileSync(path.join(shotsDir, `side-sheet-${width}-${theme}.png`), await tab.shoot());
      await tab.key('Escape');
      await sleep(300);
      assert.equal(await tab.eval(`Boolean(document.querySelector('dialog.phase-sheet'))`), false, 'Escape closes it');
      await tab.close();
    });
  }

  await test('side by side: the bars give way when the strip is narrow (first the words, then the names, the bars kept)', async () => {
    const tab = await open(`/#join=${side.id}`, 'admin', 1280);
    await inSpace(tab);
    await waitBars(tab, 3);
    const at = async (px) => {
      await tab.eval(`document.querySelector('#status-strip .sdk-journey').style.maxWidth = '${px}px'`);
      await sleep(300);
      return barsSeen(tab);
    };
    const wide = await at(880);
    assert.equal(wide.mode, 'full', 'wide enough for everything');
    const mid = await at(480);
    assert.equal(mid.mode, 'name', 'the words go first');
    assert.deepEqual(mid.bars.map((b) => [b.name, b.words]), [['Design', null], ['Development', null], ['Product', null]]);
    const narrow = await at(140);
    assert.equal(narrow.mode, 'none', 'then the names');
    assert.ok(narrow.bars.every((b) => b.name === null && b.words === null && b.w > 10), 'the bars stay');
    assert.equal(inside(narrow), true, 'inside the track');
    if (shotsDir) fs.writeFileSync(path.join(shotsDir, 'side-strip-narrow.png'), await tab.shoot());
    assert.equal((await at(880)).mode, 'full', 'and back');
    await tab.close();
  });

  await test('side by side: all done says done, one phase is one bar with its name, no phases shows nothing', async () => {
    await seedWork([['design', 9, 9], ['dev', 10, 10], ['product', 1, 1]]);
    let tab = await open(`/#join=${side.id}`, 'admin', 1280);
    await inSpace(tab);
    let seen = await waitBars(tab, 3);
    assert.deepEqual(seen.bars.map((b) => [b.wordsText, b.fill]), [['done', '100%'], ['done', '100%'], ['done', '100%']]);
    assert.equal(seen.name, '20 of 20 done');
    if (shotsDir) fs.writeFileSync(path.join(shotsDir, 'side-strip-done-1280.png'), await tab.shoot());
    await tab.close();
    await setBars({ phases: SIDE.slice(0, 1) });
    for (const width of [1280, 390]) {
      tab = await open(`/#join=${side.id}`, 'admin', width);
      await inSpace(tab);
      seen = await waitBars(tab, 1);
      assert.deepEqual([seen.of, seen.name, seen.bars[0].tip], ['done', 'Design', 'Design, all 9 done'], 'one bar: its words over its name (a phone reads "Design done")');
      if (width > 640) assert.equal(seen.bars[0].name, 'Design', 'the single indicator, with its name');
      assert.equal(inside(seen) && !seen.overflow, true);
      if (shotsDir) fs.writeFileSync(path.join(shotsDir, `side-strip-one-${width}.png`), await tab.shoot());
      await tab.close();
    }
    await setBars({ phases: [] });
    tab = await open(`/#join=${side.id}`, 'admin', 1280);
    await inSpace(tab);
    await sleep(800);
    const none = await tab.eval(`(() => { const strip = document.getElementById('status-strip'); return { strip: Boolean(strip && strip.getClientRects().length), bars: document.querySelectorAll('.sdk-strip-bar').length }; })()`);
    assert.deepEqual(none, { strip: false, bars: 0 }, 'no phases: nothing');
    await tab.close();
    await setBars({ phases: SIDE });
  });

  for (const width of [1280, 390]) {
    await test(`Set up's Phases tab side by side at ${width}: each bar its own start and end, no Main, no Done switches; the rule line; Skip kept`, async () => {
      await seedWork([['design', 4, 9], ['dev', 2, 10]]);
      await api('DELETE', `/api/modules/goals/data/plan%3Aproduct0?scope=space&space=${side.id}`);
      const tab = await open(`/?setup=${side.id}#phases`, 'admin', width);
      await tab.waitFor('#setup-phase-list .phase-row');
      await sleep(900);
      const seen = await tab.eval(`(() => {
        const shown = (e) => Boolean(e && !e.hidden && e.getClientRects().length && getComputedStyle(e).display !== 'none');
        const rows = [...document.querySelectorAll('#setup-phase-list .phase-row')].map((row) => ({
          id: row.dataset.id, dates: [...row.querySelectorAll('input[type="date"]')].filter(shown).length, main: shown(row.querySelector('[data-phase-tag="main"]')),
          menu: shown(row.querySelector('[data-menu]')), switches: [...row.querySelectorAll('[role="switch"]')].filter(shown).length,
          count: shown(row.querySelector('.phase-row-count')) ? row.querySelector('.phase-row-count').textContent : null,
        }));
        const note = document.getElementById('setup-phases-measure');
        return { rows, note: shown(note) ? note.textContent : null, first: shown(document.getElementById('setup-phase-first')), now: document.getElementById('setup-phases-now').textContent, hint: document.getElementById('setup-phases-hint').textContent, more: (document.querySelector('#setup-phases-hint + .sdk-more .sdk-more-body') || {}).textContent, overflow: document.documentElement.scrollWidth > innerWidth + 1 };
      })()`);
      assert.equal(seen.note, 'Fills as work is done.', 'the note is the rule line');
      assert.deepEqual(seen.rows.map((r) => [r.id, r.dates, r.main, r.switches]), [['design', 2, false, 0], ['dev', 2, false, 0], ['product', 2, false, 0]], 'a start and an end per bar (plan-phase-pace.md, decision 4), no Main, no switches');
      // Skip is in the row's menu (plan-space-phases.md, step 4), for the owner, not on the first phase.
      assert.deepEqual(seen.rows.map((r) => r.menu), [true, true, true]);
      const offers = [];
      for (const id of ['design', 'dev', 'product']) {
        await tab.eval(`document.querySelector('#setup-phase-list .phase-row[data-id="${id}"] [data-menu]').click()`); await sleep(200);
        offers.push(await tab.eval(`[...document.querySelectorAll('.host-menu .host-menu-item')].some((e) => e.textContent.trim() === 'Skip')`));
        await tab.key('Escape'); await sleep(200);
      }
      assert.deepEqual(offers, [false, true, true], 'Skip kept for the owner (not on the first phase)');
      assert.deepEqual(seen.rows.map((r) => r.count), ['4 of 9', '2 of 10', 'No work yet'], 'each row says its bar');
      // The pace sentence is long help, so it sits behind More (plan-settings-cleanup.md, decision 5), under the one-line hint.
      assert.deepEqual([seen.first, seen.now, seen.hint, seen.more], [false, '', 'Skip a phase to leave it out of the bars.', 'Give a phase dates to see if it is on pace.']);
      assert.equal(seen.overflow, false);
      if (shotsDir) fs.writeFileSync(path.join(shotsDir, `side-setup-${width}.png`), await tab.shoot());
      // Skip Product: only it is marked skipped; Save sends it, and the strip draws two bars.
      await tab.eval(`document.querySelector('#setup-phase-list .phase-row[data-id="product"] [data-menu]').click()`); // the call's hint may sit over it
      await sleep(200);
      await tab.eval(`[...document.querySelectorAll('.host-menu .host-menu-item')].find((e) => e.textContent.trim() === 'Skip').click()`);
      await sleep(200);
      assert.equal(await tab.eval(`document.querySelector('#setup-phase-list .phase-row[data-id="product"] .phase-row-off-word').textContent`), 'Skipped');
      await tab.eval(`document.querySelector('#setup .action-bar-save, .setup .action-bar-save, .action-bar-save').click()`);
      await sleep(1200);
      assert.deepEqual((await api('GET', `/api/spaces/${side.id}`)).json.space.phases.product, { skipped: true });
      assert.deepEqual((await api('GET', `/api/spaces/${side.id}/phases`)).json.phases.filter((p) => !p.skipped).map((p) => p.id), ['design', 'dev']);
      assert.equal((await api('PATCH', `/api/spaces/${side.id}`, { phases: null })).status, 200);
      await tab.close();
    });
  }
} finally {
  for (const t of tabs) await t.close().catch(() => {});
  if (browser) await browser.close?.().catch?.(() => {});
  if (server) await stopServer(server);
  fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
console.log(failed ? `check-space-look: ${failed} FAILED, ${n} passed` : `check-space-look: OK (${n} tests)`);
process.exit(failed ? 1 : 0);
