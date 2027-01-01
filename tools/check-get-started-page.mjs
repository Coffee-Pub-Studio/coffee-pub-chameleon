#!/usr/bin/env node
/*
 * check-get-started-page.mjs -- Get started on Today, the page's half (GitHub #2270, public/get-started.js), live in headless Chromium
 * against a throwaway server, at 1280 and 390, for a new owner and a member:
 *   - the card is first in Today with its rows, two groups for the owner and one list for the member; exactly one Start, on the first
 *     open row, and it is Today's one Primary button; a done row opens nothing; nothing scrolls sideways;
 *   - Skip folds the row and keeps the focus in the card; the count in the head and the menu follow;
 *   - Set up your profile opens Profile over the page, and what was done there is ticked once it is closed;
 *   - Hide takes the card away and says where it went; the account menu's "Get started (n left)" brings it back, from Home, from inside a
 *     space (which goes Home, the space kept) and from another page;
 *   - everything done: one "All set" line, its close beside the words on a phone, gone for good once closed; the menu still opens the list;
 *   - the terms, a call check and email notices are not offered where they do not exist;
 *   - where the server has a Google app, Sign in with Google in Manage over Home opens Google in a new tab (never the frame),
 *     the sign-in finishes there with the fake Google, and Manage shows the account when the person comes back;
 *   - with mail set up, the app row offers Profile > Notices and still installs (GS_SHOTS=<dir> keeps screenshots).
 * With no Chromium it says SKIPPED (not a pass).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stopBrowser } from './browser-launch.mjs';
import { findBrowser, launch, freePort, startServer, stopServer, Tab, sleep } from './shots.mjs';
import { waitForPage } from './lib/page-wait.mjs';
import { PASSWORD } from './shots-seed.mjs';
import { googleFake } from './lib/google-fake.mjs';

const say = (...a) => console.log('check-get-started-page:', ...a);
const failures = [];
const expect = (ok, text) => { if (!ok) failures.push(text); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

async function main() {
  const bin = findBrowser();
  if (!bin) { say('SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return 0; }
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'get-started-page-'));
  let server = null; let browser = null; let google = null;
  try {
    // The mail check's stand-in for the outside world, so a mail account can be saved; nothing is sent here.
    const fixture = path.join(path.dirname(fileURLToPath(import.meta.url)), 'lib', 'mail-fixture.cjs');
    const port = await freePort();
    const mailEnv = { NODE_OPTIONS: `--require ${fixture}`, MAIL_FIXTURE_ASKED: path.join(dataDir, 'mail-asked'), MAIL_FIXTURE_CLOCK: path.join(dataDir, 'mail-clock'), MAIL_FIXTURE_SINK: '9' };
    server = await startServer(dataDir, port, 'first', mailEnv);
    const jars = {};
    const call = async (as, method, url, body, type = 'application/json') => {
      const headers = { 'content-type': type, accept: 'application/json', origin: server.base };
      if (jars[as]) headers.cookie = jars[as].map((c) => `${c.name}=${c.value}`).join('; ');
      const res = await fetch(server.base + url, { method, headers, body: body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body) });
      return { status: res.status, json: await res.json().catch(() => null), res };
    };
    const signIn = async (login) => {
      const r = await call('__none', 'POST', '/api/login', { login, password: PASSWORD });
      if (r.status !== 200) throw new Error(`cannot sign in as ${login}: ${r.status}`);
      jars[login] = r.res.headers.getSetCookie().map((c) => { const [nv] = c.split(';'); const i = nv.indexOf('='); return { name: nv.slice(0, i), value: nv.slice(i + 1) }; });
    };
    const person = async (login, displayName, role) => {
      const r = await call('admin', 'POST', '/api/users', { login, displayName, role, password: PASSWORD });
      if (r.status !== 201) throw new Error(`could not make ${login}: ${r.status}`);
      await signIn(login);
      return r.json.user.key;
    };
    await signIn('admin');
    browser = await launch(bin);
    const open = async (size, as, url = '/', mode = 'light') => {
      const tab = new Tab(browser.cdp, {});
      await tab.open(size, mode, false);
      for (const c of jars[as]) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
      await go(tab, url);
      return tab;
    };
    const go = async (tab, url) => { await tab.cdp.send('Page.navigate', { url: server.base + url }, tab.sid); await sleep(300); await tab.settle(); };
    const until = (tab, expr, what) => waitForPage(tab, expr, { what, timeoutMs: 15000, soft: true }).then(Boolean);
    const press = (tab, sel) => tab.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
    const look = (tab) => tab.eval(`(() => {
      const c = document.getElementById('get-started');
      if (!c) return null;
      return {
        first: document.getElementById('today-body').firstElementChild === c,
        groups: [...c.querySelectorAll('.sdk-group-head')].map((e) => e.textContent),
        rows: [...c.querySelectorAll('[data-gs-row]')].map((e) => e.dataset.gsRow + ':' + e.dataset.state),
        titles: [...c.querySelectorAll('.sdk-row-title')].map((e) => e.textContent),
        starts: [...c.querySelectorAll('.btn-primary')].map((e) => e.closest('[data-gs-row]').dataset.gsRow + ' ' + e.textContent),
        primaries: [...document.querySelectorAll('#today .btn-primary')].filter((e) => e.getClientRects().length).length,
        doneOpens: c.querySelectorAll('[data-state="done"] :is(a, button)').length,
        head: c.querySelector('.get-started-head .sdk-row-meta').textContent,
        quiet: !document.getElementById('today-empty') && document.getElementById('today-start').hidden && document.getElementById('today-summary').hidden,
        sideways: document.documentElement.scrollWidth - innerWidth,
      };
    })()`);
    // The account menu's entry: under the picture on a wide page, in the header's menu on a phone. Its words, or '' when it is not there.
    const menu = async (tab, size, pick) => {
      await press(tab, size === 390 ? '#nav-toggle' : '#whoami-link');
      await sleep(200);
      return tab.eval(`(() => {
        const all = ${size === 390 ? `[document.getElementById('account-get-started')]` : `[...document.querySelectorAll('.host-menu [role^="menuitem"]')]`};
        const e = all.find((x) => x && !x.hidden && /^\\s*Get started/.test(x.textContent || x.getAttribute('aria-label') || ''));
        const words = e ? (e.textContent.trim() || e.getAttribute('aria-label')) : '';
        if (e && ${pick}) e.click(); else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return words;
      })()`);
    };

    const shot = async (tab, name) => { if (process.env.GS_SHOTS) { await sleep(700); fs.writeFileSync(path.join(process.env.GS_SHOTS, `get-started-${name}.png`), Buffer.from((await tab.cdp.send('Page.captureScreenshot', { format: 'png' }, tab.sid)).data, 'base64')); } };
    // A new owner, nothing made yet, at both widths.
    await person('olive', 'Olive Marsh', 'owner');
    for (const size of [1280, 390]) {
      const tab = await open(size, 'olive');
      expect(await until(tab, `!!document.getElementById('get-started')`, 'the owner\'s card'), `${size} owner: no card`);
      const v = await look(tab);
      expect(v && v.first && v.groups.join('|') === 'For everyone here|You', `${size} owner: ${JSON.stringify(v)}`);
      expect(v?.rows.join(' ') === 'look:open welcome:open space:open people:open email:open profile:open app:open', `${size} owner: the rows are ${v?.rows}`);
      expect(v?.starts.join() === 'look Start' && v.primaries === 1, `${size} owner: Start is on ${v?.starts}, ${v?.primaries} Primary buttons`);
      expect(v?.quiet, `${size} owner: Today still says nothing needs them, under the card`);
      expect(v?.head === '0 of 7 done', `${size} owner: the head says ${v?.head}`);
      expect(v?.sideways <= 0, `${size} owner: ${v?.sideways}px sideways`);
      const side = await tab.eval(`(() => { const [a, b] = [...document.querySelectorAll('.get-started-groups > *')].map((e) => e.getBoundingClientRect()); return { level: Math.abs(a.top - b.top) < 1, under: b.top >= a.bottom }; })()`);
      expect(size === 1280 ? side.level : side.under, `${size} owner: the two lists are ${JSON.stringify(side)}`);
      expect(!/terms|camera|notice/i.test(v?.titles.join(' ') || ''), `${size} owner: something is offered that is not there: ${v?.titles}`);
      const mailRow = await tab.eval(`(() => { const r = document.querySelector('[data-gs-row="email"]'); const s = r.querySelector('.sdk-row-sub'); return { sub: s.textContent, wraps: s.getClientRects()[0].height > 1.8 * parseFloat(getComputedStyle(s).lineHeight || 20), skip: !!r.querySelector('[data-gs-skip]'), cut: r.querySelector('.sdk-row-title').scrollWidth > r.querySelector('.sdk-row-title').clientWidth + 1 }; })()`);
      expect(mailRow.sub === 'Connect with an app password' && mailRow.skip && !mailRow.cut && !mailRow.wraps, `${size} owner: the email row is ${JSON.stringify(mailRow)}`);
      await shot(tab, `${size}-light-email`);
      if (process.env.GS_SHOTS) {
        await call('olive', 'PATCH', '/api/me', { themeMode: 'dark' });
        const dark = await open(size, 'olive', '/', 'dark');
        await until(dark, `!!document.getElementById('get-started')`, 'the dark card');
        await shot(dark, `${size}-dark-email`);
        await dark.close();
        await call('olive', 'PATCH', '/api/me', { themeMode: null });
      }
      await press(tab, '[data-gs-row="email"] .sdk-open');
      expect(await until(tab, `(() => { const f = document.getElementById('page-overlay-frame'); const e = !f.hidden && /\\/admin[^ ]*#email/.test(f.src) && f.contentDocument && f.contentDocument.getElementById('mail-save'); return !!e && e.offsetParent !== null; })()`, 'Manage > Email'), `${size} owner: Set up email did not open Manage on Email`);
      await tab.eval('window.closeProfileOverlay()');
      if (size === 1280) {
        // Manage over the page; what was done there is ticked once it closes.
        await press(tab, '[data-gs-row="welcome"] .sdk-open');
        expect(await until(tab, `/\\/admin.*#basics/.test(document.getElementById('page-overlay-frame').src)`, 'Manage'), 'owner: Write a welcome note did not open Manage');
        await call('olive', 'PUT', '/api/environment/welcome', { text: 'Hello' });
        await tab.eval('window.closeProfileOverlay()');
        expect(await until(tab, `document.querySelector('[data-gs-row="welcome"]')?.dataset.state === 'done'`, 'the note ticked'), 'owner: the note is not ticked once Manage closes');
        await call('olive', 'PUT', '/api/environment/welcome', { text: '' });
        await press(tab, '[data-gs-row="space"] .sdk-open');
        expect(await until(tab, `!!document.querySelector('dialog.space-add[open]')`, 'the Add form'), 'owner: Make your first space did not open the Add form');
      }
      await tab.close();
    }
    const made = await call('olive', 'POST', '/api/spaces', { name: 'Portugal' });
    const space = made.json.space.id;

    for (const size of [1280, 390]) {
      const who = `lee${size}`;
      const key = await person(who, 'Lee Park', 'member');
      const members = (await call('olive', 'GET', `/api/spaces/${space}`)).json?.space?.members || [];
      await call('olive', 'PATCH', `/api/spaces/${space}`, { members: [...members, key] });
      let tab = await open(size, who);
      expect(await until(tab, `!!document.getElementById('get-started')`, 'the member\'s card'), `${size} member: no card`);
      let v = await look(tab);
      expect(v && !v.groups.length && v.rows.join(' ') === 'profile:open app:open', `${size} member: ${JSON.stringify(v)}`);
      // Skip folds it, the focus stays in the card.
      await press(tab, '[data-gs-skip="app"]');
      expect(await until(tab, `document.querySelector('[data-gs-row="app"]')?.dataset.state === 'skipped'`, 'the skipped row'), `${size} member: Skip did nothing`);
      expect(await until(tab, `document.getElementById('get-started').contains(document.activeElement)`, 'the focus'), `${size} member: Skip lost the focus`);
      // Hide, then back from the menu.
      await press(tab, '#get-started-hide');
      expect(await until(tab, `!document.getElementById('get-started')`, 'Hide'), `${size} member: Hide left the card`);
      expect(await until(tab, `[...document.querySelectorAll('.sdk-toast')].some((e) => /account menu/.test(e.textContent))`, 'where it went'), `${size} member: Hide does not say where the list went`);
      await go(tab, '/');
      expect(await until(tab, `!document.getElementById('today').hidden && !document.querySelector('.today-loading')`, 'Today') && !(await look(tab)), `${size} member: the hidden card came back by itself`);
      expect(await menu(tab, size, true) === 'Get started (1 left)', `${size} member: the menu does not say how many are left`);
      expect(await until(tab, `!!document.getElementById('get-started')`, 'the card again'), `${size} member: the menu did not bring the card back`);
      // From inside a space: Home over it, the space kept.
      await press(tab, '#spaces .space-choice .sdk-open');
      expect(await until(tab, `document.body.classList.contains('in-space')`, 'the space'), `${size} member: did not enter the space`);
      await menu(tab, size, true);
      expect(await until(tab, `!document.body.classList.contains('in-space') && !!document.getElementById('get-started') && document.getElementById('join').hidden === false`, 'Home from the space'), `${size} member: the menu in a space did not open the list on Home`);
      await tab.close();
      // From another page.
      await call(who, 'PATCH', '/api/me/get-started', { hidden: true });
      tab = await open(size, who, '/profile');
      expect(await menu(tab, size, true) === 'Get started (1 left)', `${size} member: Profile's menu has no Get started`);
      expect(await until(tab, `location.pathname === '/' && !!document.getElementById('get-started')`, 'the list from Profile'), `${size} member: Get started on Profile did not open the list`);
      // A real next step stays under the card, and Start is still the one Primary button.
      v = await tab.eval(`({ kicker: document.querySelector('#today-next .today-next-kicker')?.textContent, go: !!document.getElementById('today-next-go'), primaries: document.querySelectorAll('#today .btn-primary').length })`);
      expect(v.go && v.kicker === 'Next up' && v.primaries === 1, `${size} member: the next step under the card is ${JSON.stringify(v)}`);
      // Start opens Profile over the page; the picture set there is ticked once it closes.
      await press(tab, '[data-gs-row="profile"] .btn-primary');
      expect(await until(tab, `!document.getElementById('page-overlay-frame').hidden && /\\/profile/.test(document.getElementById('page-overlay-frame').src)`, 'Profile'), `${size} member: Start did not open Profile`);
      expect((await call(who, 'PUT', '/api/me/images/profile', PNG, 'image/png')).status === 200, `${size}: the picture was refused`);
      await tab.eval('window.closeProfileOverlay()');
      expect(await until(tab, `!!document.getElementById('get-started-done')`, 'All set'), `${size} member: with nothing left there is no All set`);
      v = await tab.eval(`(() => { const b = document.getElementById('get-started-done').getBoundingClientRect(); const x = document.getElementById('get-started-close').getBoundingClientRect(); const t = document.querySelector('#get-started-done .sdk-banner-text').getBoundingClientRect(); return { beside: x.left >= t.right - 1 && x.top < t.bottom, card: !!document.getElementById('get-started'), inside: x.right <= b.right }; })()`);
      expect(v.beside && v.inside && !v.card, `${size} member: All set is ${JSON.stringify(v)}`);
      await press(tab, '#get-started-close');
      expect(await until(tab, `!document.getElementById('get-started-done')`, 'All set closed'), `${size} member: All set did not close`);
      await go(tab, '/');
      expect(await until(tab, `!document.getElementById('today').hidden && !document.querySelector('.today-loading')`, 'Today') && await tab.eval(`!document.getElementById('get-started-done') && !document.getElementById('get-started')`), `${size} member: All set came back`);
      expect(await menu(tab, size, true) === 'Get started', `${size} member: the menu's entry is not plain with nothing left`);
      expect(await until(tab, `!!document.getElementById('get-started')`, 'the finished list'), `${size} member: the finished list does not open`);
      v = await look(tab);
      expect(v && v.starts.length === 0 && v.doneOpens === 0 && v.head === '2 of 2 done', `${size} member: the finished list is ${JSON.stringify(v)}`);
      await tab.close();
    }

    // The owner's email row: open until the account is saved below, then done.
    const emailRow = async () => (await call('olive', 'GET', '/api/today')).json.getStarted.rows.find((r) => r.id === 'email').state;
    expect(await emailRow() === 'open', 'the email row is not open with no account');

    // With mail set up, the app row says so and leads to Profile > Notices; the row itself still installs.
    const mail = { server: 'smtp.example.com', port: 587, security: 'starttls', user: 'mailer', password: 'mail-account-pw', from: 'no-reply@example.com' };
    expect((await call('olive', 'PUT', '/api/mail', mail)).status === 200, 'the mail account was not saved');
    expect(await emailRow() === 'done', 'the email row is not done once an account is saved');
    for (const size of [1280, 390]) {
      const who = `kim${size}`;
      await person(who, 'Kim Reed', 'member');
      const tab = await open(size, who);
      expect(await until(tab, `!!document.querySelector('[data-gs-notices]')`, 'the Notices link'), `${size} mail: no Notices link`);
      const row = await tab.eval(`(() => { const r = document.querySelector('[data-gs-row="app"]'); const t = r.querySelector('.sdk-row-title'); return { title: t.textContent, cut: t.scrollWidth > t.clientWidth + 1, sideways: document.documentElement.scrollWidth - innerWidth, links: document.querySelectorAll('[data-gs-notices]').length }; })()`);
      expect(row.title === 'Get the app and choose your notices' && !row.cut && row.sideways <= 0 && row.links === 1, `${size} mail: ${JSON.stringify(row)}`);
      await shot(tab, `${size}-light-mail-on`);
      if (process.env.GS_SHOTS) {
        await call(who, 'PATCH', '/api/me', { themeMode: 'dark' });
        const dark = await open(size, who, '/', 'dark');
        await until(dark, `!!document.querySelector('[data-gs-notices]')`, 'the dark card');
        await shot(dark, `${size}-dark-mail-on`);
        await dark.close();
        await call(who, 'PATCH', '/api/me', { themeMode: null });
      }
      await press(tab, '[data-gs-row="app"] .sdk-open');
      expect(await until(tab, `!!document.querySelector('dialog[open]')`, 'how to install'), `${size} mail: the app row no longer installs`);
      await go(tab, '/');
      await until(tab, `!!document.querySelector('[data-gs-notices]')`, 'the card again');
      await press(tab, '[data-gs-notices]');
      expect(await until(tab, `(() => { const f = document.getElementById('page-overlay-frame'); const e = !f.hidden && /\\/profile[^ ]*#notices/.test(f.src) && f.contentDocument && f.contentDocument.getElementById('notice-by-email'); return !!e && e.offsetParent !== null; })()`, 'Profile > Notices'), `${size} mail: Notices did not open Profile on Notices`);
      // A skipped row keeps the way there.
      await call(who, 'PATCH', '/api/me/get-started', { skip: 'app' });
      await go(tab, '/');
      expect(await until(tab, `document.querySelector('[data-gs-row="app"]')?.dataset.state === 'skipped' && !!document.querySelector('[data-gs-notices]')`, 'the skipped row'), `${size} mail: the skipped row lost Notices`);
      await tab.close();
    }
    // The same server with a Google app (the check's fake Google behind it): signing in from Manage over Home.
    expect((await call('olive', 'DELETE', '/api/mail')).status === 200, 'the mail account was not removed');
    await stopServer(server);
    const ID = { clientId: 'client-id', clientSecret: 'client-secret' };
    google = await googleFake({ ...ID, redirectUris: [`${server.base}/api/google/callback`] }).listen();
    server = await startServer(dataDir, port, 'first', { ...mailEnv, NODE_OPTIONS: `${mailEnv.NODE_OPTIONS} --require ${path.join(path.dirname(fixture), 'google-fixture.cjs')}`, GOOGLE_FIXTURE_PORT: String(google.port), GOOGLE_CLIENT_ID: ID.clientId, GOOGLE_CLIENT_SECRET: ID.clientSecret });
    {
      const tab = await open(1280, 'olive');
      await until(tab, `!!document.querySelector('[data-gs-row="email"]')`, 'the email row');
      const sub = await tab.eval(`document.querySelector('[data-gs-row="email"] .sdk-row-sub')?.textContent`);
      expect(sub === 'Sign in with Google or app password', `with a Google app the email row says ${sub}`);
      await press(tab, '[data-gs-row="email"] .sdk-open');
      const frame = (expr) => `(() => { const f = document.getElementById('page-overlay-frame'); const d = f.contentDocument; const w = f.contentWindow; const $ = (id) => d && d.getElementById(id); return ${expr}; })()`;
      expect(await until(tab, frame(`!!$('mail-gmail') && $('mail-gmail').offsetParent !== null`), 'Sign in with Google'), 'no Sign in with Google in Manage over Home');
      // Google's page is outside: the new tab is recorded, not opened.
      await tab.eval(frame(`(w.open = (...a) => { window.__opened = a; return { opener: 'page' }; }, true)`));
      await tab.eval(frame(`($('mail-gmail').click(), true)`));
      expect(await until(tab, `!!window.__opened`, 'the new tab'), 'Sign in with Google did not open a new tab');
      const at = await tab.eval(frame(`({ frame: w.location.pathname, top: location.pathname, words: $('mail-gmail-status').textContent, url: window.__opened?.[0] || '' })`));
      expect(at.frame === '/admin' && at.top === '/' && at.url.startsWith('https://accounts.google.com/') && at.words === 'Finish in the new tab, then come back here.', `framed sign-in: ${JSON.stringify(at)}`);
      // Back before finishing: what was typed stays, and it keeps listening.
      await tab.eval(frame(`($('mail-sender').value = 'Typed', w.dispatchEvent(new w.Event('focus')), true)`));
      await sleep(500);
      expect(await tab.eval(frame(`$('mail-sender').value`)) === 'Typed', 'coming back too soon wiped what was typed');
      // The new tab, in the same browser: Google sends it back and the server finishes the sign-in.
      if (at.url) {
        const { targetId } = await tab.cdp.send('Target.createTarget', { url: google.press(at.url).href, browserContextId: tab.contextId });
        let on = false;
        for (let i = 0; i < 50 && !on; i++) { await sleep(200); on = (await call('olive', 'GET', '/api/mail')).json?.mail?.gmail?.address === 'pub@gmail.com'; }
        expect(on, 'the sign-in did not finish in the new tab');
        await tab.cdp.send('Target.closeTarget', { targetId });
        await tab.eval(frame(`(w.dispatchEvent(new w.Event('focus')), true)`));
        expect(await until(tab, frame(`$('mail-state').textContent === 'Email is on, sent from pub@gmail.com.' && $('mail-status').textContent === 'Connected' && $('mail-gmail-status').textContent === ''`), 'the connected account'), 'Manage does not show the account on coming back');
        await tab.eval('window.closeProfileOverlay()');
        expect(await until(tab, `document.querySelector('[data-gs-row="email"]')?.dataset.state === 'done'`, 'the row ticked'), 'the email row is not ticked after connecting Gmail');
      }
      await tab.close();
    }
  } finally {
    if (google) await google.close();
    if (browser) await stopBrowser(browser.child, browser.dir);
    if (server) await stopServer(server);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
  for (const f of failures) console.error(`FAIL ${f}`);
  if (failures.length) return 1;
  say('ok (1280 and 390: an owner and a member)');
  return 0;
}
process.exit(await main());
