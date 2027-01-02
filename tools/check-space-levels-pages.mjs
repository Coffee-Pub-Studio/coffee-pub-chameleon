#!/usr/bin/env node
/*
 * check-space-levels-pages.mjs -- a person's role in a space, on the pages (plan-space-roles.md, step 3; #2368), in a real browser
 * against a throwaway seeded Travel server (tools/shots.mjs; no LiveKit). Who may set a level is the server's, held by
 * check-space-roles.mjs and check-request-access.mjs. Covers, by real clicks:
 *   - Configuration > People: a role under each person who is in, in the trip's own words; none for an owner or the admin, or for
 *     someone who is off; a pick waits for Save, and Save changes that person alone; someone added comes in at the role shown
 *   - New people join as: shown while all members can join (or while it is not the usual), saved with Save
 *   - Waiting to come in: Join as starts at New people join as and offers no trip leader; Approve sends it; the person approved joins
 *     the list, and a later Save keeps them
 *   - a person's page: the switch in each space's own words (a trip's, a campaign's), by click and by the arrows, saved at once; a
 *     refusal puts the old one back and says why; an owner has a line and no switch; on your own profile it is off
 *   - nothing is wider than the page at 390
 * With no Chromium it says SKIPPED (set CHROME_PATH); that is not a pass. LEVELS_SHOTS=<dir> keeps screenshots, PORT picks the port.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const { bootSeeded, stopServer, freePort, findBrowser, launch, Tab, sleep } = await import('./shots.mjs');
const bin = findBrowser();
if (!bin) {
  console.log('check-space-levels-pages: SKIPPED. No Chromium found (set CHROME_PATH, or install one: npx playwright install chromium). This is not a pass; nothing was measured.');
  process.exit(0);
}
let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};
const SHOTS = process.env.LEVELS_SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-space-levels-pages-'));
let server;
let browser;
const tabs = [];
try {
  const boot = await bootSeeded('travel', dataDir, Number(process.env.PORT) || await freePort());
  server = boot.server;
  const { ctx, cookies } = boot;
  const { trip } = ctx;
  const api = async (method, url, body, as = 'admin') => {
    const r = await fetch(server.base + url, { method, headers: { 'content-type': 'application/json', cookie: cookies[as].map((c) => `${c.name}=${c.value}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    let json = null; try { json = await r.json(); } catch { /* none */ }
    return { status: r.status, json };
  };
  const ok = (r, what) => { assert.ok(r.status >= 200 && r.status < 300, `${what}: ${r.status} ${JSON.stringify(r.json)}`); return r.json; };
  const levelOf = async (key, id = trip) => ok(await api('GET', `/api/users/${key}`), key).user.spaces[id]?.level || null;
  const until = async (what, fn, want) => { let got; for (let i = 0; i < 60; i += 1) { got = await fn(); if (JSON.stringify(got) === JSON.stringify(want)) return; await sleep(100); } assert.deepEqual(got, want, what); };

  ok(await api('PATCH', `/api/spaces/${trip}`, { name: 'Lisbon in May', requestAccess: true }), 'the trip');
  const dana = ok(await api('POST', '/api/users', { login: 'dana', displayName: 'Dana Ruiz', role: 'member', password: 'memberpass1234' }), 'dana').user.key;
  {
    const r = await fetch(`${server.base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login: 'dana', password: 'memberpass1234' }) });
    cookies.dana = r.headers.getSetCookie().map((c) => { const [nv] = c.split(';'); const i = nv.indexOf('='); return { name: nv.slice(0, i), value: nv.slice(i + 1) }; });
  }
  ok(await api('POST', `/api/spaces/${trip}/request`, undefined, 'dana'), 'dana asks');
  ok(await api('PATCH', `/api/spaces/${ctx.second}`, { name: 'Ember Keep', template: 'games' }), 'a campaign');
  ok(await api('PATCH', `/api/spaces/${ctx.second}`, { members: [...new Set([...ok(await api('GET', `/api/spaces/${ctx.second}`), 'second').space.members, ctx.sam])] }), 'sam is in it');

  browser = await launch(bin);
  const open = async (url, as, width, mode) => {
    const tab = new Tab(browser.cdp, ctx);
    await tab.open(width, mode);
    tabs.push(tab);
    for (const c of cookies[as]) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
    await tab.cdp.send('Page.navigate', { url: server.base + url }, tab.sid);
    return tab;
  };
  const shot = async (tab, name) => { if (SHOTS) { await sleep(300); fs.writeFileSync(path.join(SHOTS, `${name}-${tab.size}-${tab.mode}.png`), Buffer.from((await tab.cdp.send('Page.captureScreenshot', { format: 'png' }, tab.sid)).data, 'base64')); } };
  const people = async (width, mode) => {
    const tab = await open(`/?setup=${trip}#members`, 'admin', width, mode);
    await tab.waitFor('#setup-members [data-role-of]');
    await tab.waitFor('#setup-waiting li, #setup-waiting .sdk-hint');
    await sleep(700);
    return tab;
  };
  const roles = (tab) => tab.eval(`Object.fromEntries([...document.querySelectorAll('#setup-members [data-member]')].map((i) => { const r = i.closest('label').parentElement.querySelector('[data-role-of]'); return [i.dataset.member, r && r.getClientRects().length ? r.querySelector('[aria-checked="true"]').textContent : null]; }))`);
  const wide = (tab) => tab.eval(`(() => { const b = document.querySelector('.sdk-place-body') || document.documentElement; return Math.max(b.scrollWidth - b.clientWidth, document.documentElement.scrollWidth - innerWidth); })()`);
  const save = async (tab) => { await tab.click('.action-bar-save'); await tab.waitFor('body:not(.setting-up)'); };
  const inView = (tab, sel) => tab.eval(`(document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'center' }), true)`);

  const admin = ok(await api('GET', '/api/me'), 'me').user.key;
  await test('People: a role under each person in the trip, in its words; none for the admin or someone who is off', async () => {
    for (const [width, mode] of [[390, 'dark'], [390, 'light'], [1280, 'dark'], [1280, 'light']]) {
      const tab = await people(width, mode);
      const now = await roles(tab);
      assert.deepEqual([now[admin], now[ctx.mia], now[ctx.sam], now[ctx.lee], now[dana]], [null, 'Trip leader', 'Planner', null, null], `${width} ${mode}`);
      assert.deepEqual(await tab.eval(`[...document.querySelectorAll('#setup-role-${ctx.sam} .mf-switch-btn')].map((b) => b.textContent)`), ['Trip leader', 'Planner', 'Viewer']);
      assert.equal(await tab.eval(`document.getElementById('setup-members-heading').textContent`), 'In this trip');
      assert.equal(await tab.eval(`document.getElementById('setup-open-label').textContent`), 'People in Lisbon in May');
      assert.equal(await tab.eval(`document.getElementById('setup-join-as-field').hidden`), true, 'nobody can join by themselves yet');
      assert.ok(await wide(tab) <= 0, `${width}: nothing is wider than the place`);
      await shot(tab, 'people');
      await inView(tab, '#setup-waiting');
      await shot(tab, 'approve');
      await tab.click('#setup-entry-accounts');
      assert.equal(await tab.eval(`document.getElementById('setup-join-as-field').hidden`), false, 'all members on: it shows');
      await tab.click('#setup-join-as [data-value="visitor"]');
      await inView(tab, '#setup-join-as');
      await shot(tab, 'join-as');
      await tab.close();
    }
  });

  await test('People: a pick waits for Save, and Save changes that person alone; someone added comes in at the role shown', async () => {
    const tab = await people(390, 'dark');
    await tab.click(`#setup-role-${ctx.sam} [data-value="visitor"]`);
    assert.equal(await levelOf(ctx.sam), 'member', 'not yet');
    assert.equal(await tab.eval(`document.querySelector('.action-bar-save').disabled`), false, 'there is something to save');
    await tab.click(`#setup-members [data-member="${ctx.lee}"]`);
    assert.equal((await roles(tab))[ctx.lee], 'Planner', 'on: their role shows, the usual one');
    await tab.click(`#setup-role-${ctx.lee} [data-value="visitor"]`);
    await save(tab);
    assert.deepEqual([await levelOf(ctx.sam), await levelOf(ctx.lee), await levelOf(ctx.mia)], ['visitor', 'visitor', 'moderator']);
  });

  await test('Approve: Join as has no trip leader and starts at New people join as; the person joins the list, and a later Save keeps them', async () => {
    ok(await api('PATCH', `/api/spaces/${trip}`, { joinAs: 'visitor' }), 'viewers by default');
    const tab = await people(390, 'dark');
    assert.equal(await tab.eval(`document.getElementById('setup-join-as-field').hidden`), false, 'not the usual: shown though nobody can join by themselves');
    assert.deepEqual(await tab.eval(`[...document.querySelectorAll('#setup-waiting .mf-switch-btn')].map((b) => [b.textContent, b.getAttribute('aria-checked')])`), [['Planner', 'false'], ['Viewer', 'true']]);
    await tab.click('#setup-waiting [data-value="member"]');
    await tab.click('#setup-waiting [data-decision="approve"]');
    await until('approved at the role picked', () => levelOf(dana), 'member');
    await until('she is in the list', async () => (await roles(tab))[dana], 'Planner');
    await tab.click(`#setup-members [data-member="${ctx.lee}"]`);
    await save(tab);
    assert.deepEqual([await levelOf(dana), await levelOf(ctx.lee)], ['member', null], 'Save took Lee off and kept Dana');
  });

  await test('New people join as is saved with Save', async () => {
    const tab = await people(390, 'dark');
    await tab.click('#setup-join-as [data-value="member"]');
    await save(tab);
    assert.equal(ok(await api('GET', `/api/spaces/${trip}`), 'trip').space.joinAs, undefined);
  });

  const part = (id, value) => `#space-level-${id} [data-value="${value}"]`;
  const shown = (tab, id) => tab.eval(`(() => { const s = document.getElementById('section-space-${id}'); return [[...s.querySelectorAll('[data-level-slot] .mf-switch-btn')].map((b) => b.textContent + (b.getAttribute('aria-checked') === 'true' ? '*' : '') + (b.disabled ? '-' : '')), s.querySelector('[data-level-hint]').textContent]; })()`);
  await test('a person\'s page: the role in each space\'s own words, saved at once, by click and by the arrows', async () => {
    for (const [width, mode] of [[390, 'dark'], [390, 'light'], [1280, 'dark'], [1280, 'light']]) {
      const tab = await open(`/profile/${ctx.sam}#spaces`, 'admin', width, mode);
      await tab.waitFor(part(trip, 'visitor'));
      await sleep(400);
      assert.deepEqual(await shown(tab, trip), [['Trip leader', 'Planner', 'Viewer*'], "Viewers can look, chat, join the call and comment. They can't change the trip."]);
      const words = ok(await api('GET', `/api/spaces/${ctx.second}/look`), 'look').look.words;
      assert.notEqual(words.member.one, 'planner');
      assert.equal((await shown(tab, ctx.second))[0][1].toLowerCase(), `${words.member.one}*`, 'the campaign\'s own word');
      assert.ok(await wide(tab) <= 0, `${width}: nothing is wider than the page`);
      await shot(tab, 'person');
      await tab.close();
    }
    const tab = await open(`/profile/${ctx.sam}#spaces`, 'admin', 390, 'dark');
    await tab.waitFor(part(trip, 'visitor'));
    await tab.click(part(trip, 'moderator'));
    await until('a click', () => levelOf(ctx.sam), 'moderator');
    await tab.key('ArrowDown');
    await until('the arrow', () => levelOf(ctx.sam), 'member');
    await until('the line says so', () => shown(tab, trip), [['Trip leader', 'Planner*', 'Viewer'], "Planners can change what's in the trip."]);
    assert.equal(await tab.eval(`document.activeElement.textContent`), 'Planner', 'the keyboard stays on it');
    // Refused: taken off the trip meanwhile.
    const members = ok(await api('GET', `/api/spaces/${trip}`), 'trip').space.members;
    ok(await api('DELETE', `/api/spaces/${trip}/members/${ctx.sam}`), 'off');
    await tab.click(part(trip, 'moderator'));
    await until('the old one is back', async () => (await shown(tab, trip))[0], ['Trip leader', 'Planner*', 'Viewer']);
    assert.match(await tab.eval(`document.getElementById('status').textContent`), /not a/i, 'and why');
    ok(await api('PATCH', `/api/spaces/${trip}`, { members }), 'back in');
  });

  await test('your own page shows your role and changes nothing; an owner has a line and no switch', async () => {
    const tab = await open('/profile#spaces', 'mia', 390, 'dark');
    await tab.waitFor(part(trip, 'moderator'));
    const [parts, line] = await shown(tab, trip);
    assert.deepEqual(parts, ['Trip leader*-', 'Planner-', 'Viewer-']);
    assert.match(line, /Only owners can change your role\.$/);
    await shot(tab, 'own');
    if (!ok(await api('GET', `/api/spaces/${trip}`), 'trip').space.members.includes(admin)) ok(await api('POST', `/api/spaces/${trip}/join`), 'the admin joins');
    const boss = await open('/profile#spaces', 'admin', 390, 'dark');
    await boss.waitFor(`#section-space-${trip}`);
    await sleep(800);
    assert.deepEqual(await shown(boss, trip), [[], 'The admin can do everything in every trip.']);
    await shot(boss, 'own-admin');
  });
} catch (err) {
  failed += 1;
  console.error(err.stack || err);
} finally {
  for (const t of tabs) await t.close().catch(() => {});
  if (browser) await browser.close?.().catch?.(() => {});
  if (server) await stopServer(server);
  fs.rmSync(dataDir, { recursive: true, force: true });
}
if (failed) {
  console.error(`check-space-levels-pages: ${failed} failed, ${n} passed`);
  process.exit(1);
}
console.log(`check-space-levels-pages: ${n} cases ok`);
process.exit(0);
