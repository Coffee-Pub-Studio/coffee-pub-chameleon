#!/usr/bin/env node
/*
 * check-welcome-note-page.mjs -- the welcome note's pages (GitHub #870), live in headless Chromium against a throwaway server:
 *   - Manage > Environment > Welcome note: the owner (the admin's stand-in on a single install) types a note, sees the count,
 *     saves it (the box then holds the server's cleaned text), and Remove clears it; a member has no Manage page;
 *   - a member signing in sees the note once in the SDK's dialog (hostText.markdown only: a script in the text is text, a
 *     mailto link is a link), "Got it" is kept on the server (a reload shows nothing), the Welcome entry in the account menu
 *     opens it again and Escape closes it; with no note there is no Welcome entry;
 *   - at 390 wide: Got it is at least 44px tall, nothing scrolls sideways, and Welcome is in the header's menu;
 *   - a signed-out caller is refused (401). A guest's sessionStorage mark is NOT driven here (read as code only);
 *   - a door guest (ENABLE_GUEST_DOOR) sees the note once per session: Got it is kept in sessionStorage (a reload in the tab shows
 *     nothing, a fresh context shows it again), no note shows nothing, and there is no Welcome entry;
 *   - the Markdown reader links mailto: and still turns javascript: into plain words.
 * `--shots=<dir>`: also writes pictures (the Manage section, the dialog light and dark, the Welcome entry) at 1280 and 390.
 * With no Chromium it says SKIPPED (not a pass).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stopBrowser } from './browser-launch.mjs';
import { findBrowser, launch, freePort, startServer, stopServer, Tab, sleep } from './shots.mjs';
import { waitForPage } from './lib/page-wait.mjs';
import { PASSWORD } from './shots-seed.mjs';

const say = (...a) => console.log('check-welcome-note-page:', ...a);
const failures = [];
const expect = (ok, text) => { if (!ok) failures.push(text); };
const shotsArg = process.argv.find((a) => a.startsWith('--shots='));
const SHOTS = shotsArg ? path.resolve(shotsArg.slice('--shots='.length)) : '';
const NOTE = 'Welcome to the **campaign**. <script>window.__pwn = 1</script>\n\n- bring dice\n- be kind\n\nWrite to [the owner](mailto:owner@example.com) or read [the rules](https://example.com/rules).';

async function main() {
  const bin = findBrowser();
  if (!bin) { say('SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return 0; }
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'welcome-page-data-'));
  let server = null; let browser = null; let guestServer = null; let base = null; // base: another server's address, while set
  try {
    server = await startServer(dataDir, await freePort(), 'first');
    const jars = {};
    const call = async (as, method, url, body) => {
      const headers = { 'content-type': 'application/json', accept: 'application/json', origin: server.base };
      if (jars[as]) headers.cookie = jars[as].map((c) => `${c.name}=${c.value}`).join('; ');
      const res = await fetch(server.base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      let json = null; try { json = await res.json(); } catch { /* none */ }
      return { status: res.status, json, res };
    };
    const signIn = async (login) => {
      const r = await call('__none', 'POST', '/api/login', { login, password: PASSWORD });
      expect(r.status === 200, `cannot sign in as ${login}: ${r.status}`);
      jars[login] = r.res.headers.getSetCookie().map((c) => { const [nv] = c.split(';'); const i = nv.indexOf('='); return { name: nv.slice(0, i), value: nv.slice(i + 1) }; });
    };
    await signIn('admin');
    expect((await call('admin', 'POST', '/api/users', { login: 'mia', displayName: 'Mia', role: 'member', password: PASSWORD })).status === 201, 'could not make the member');
    await signIn('mia');

    browser = await launch(bin);
    const open = async (size, mode, as) => {
      const tab = new Tab(browser.cdp, {});
      await tab.open(size, mode, false);
      for (const c of jars[as] || []) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: base || server.base, httpOnly: true }, tab.sid);
      const problems = [];
      tab.cdp.listeners.push((m) => {
        if (m.sessionId !== tab.sid) return;
        if (m.method === 'Runtime.exceptionThrown') problems.push('uncaught: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
      });
      tab.problems = problems;
      return tab;
    };
    const go = async (tab, url) => { await tab.cdp.send('Page.navigate', { url: (base || server.base) + url }, tab.sid); await sleep(300); await tab.settle(); };
    const shot = async (tab, name) => { if (SHOTS) fs.writeFileSync(path.join(SHOTS, `${name}.png`), await tab.shoot(false)); };
    const dialogOpen = (tab) => tab.eval(`!!document.querySelector('dialog.sdk-dialog-confirm[open]')`);
    const waitDialog = (tab, on, ms) => waitForPage(tab, async () => (await dialogOpen(tab)) === on, { timeoutMs: ms, soft: true }).then(Boolean); // tools/lib/page-wait.mjs, 30 s

    // The owner, before any note: Manage > Basics > Welcome note (plan-settings-cleanup.md, step 3: Welcome joins Basics).
    for (const size of [1280, 390]) {
      const tab = await open(size, 'dark', 'admin');
      await go(tab, '/admin#basics');
      await tab.waitFor('#set-welcome').catch(async (e) => { throw new Error(e.message + ' at ' + await tab.eval('location.href + " " + document.title + " " + document.body.innerText.slice(0,200) + " " + document.querySelectorAll("textarea").length') + ' ' + tab.problems.join(';')); });
      expect(await tab.eval(`!document.getElementById('manage-content-basics').hidden && !!document.querySelector('#manage-content-basics #set-welcome') && document.getElementById('manage-tab-basics').getAttribute('aria-selected') === 'true'`), `${size}: Basics, with the Welcome note, did not open by its address`);
      expect(await tab.eval(`document.getElementById('remove-welcome').hidden`), `${size}: Remove shows with no note`);
      if (size === 1280) await shot(tab, 'manage-welcome-empty-1280-dark');
      await tab.typeInto('#set-welcome', 'Hello');
      expect(/^5 of 4000 characters$/.test(await tab.eval(`document.getElementById('welcome-count').textContent`)), `${size}: the count is not "5 of 4000 characters"`);
      await tab.eval(`(() => { const t = document.getElementById('set-welcome'); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await tab.eval(`(() => { const t = document.getElementById('set-welcome'); t.value = ${JSON.stringify(NOTE)}; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      // Preview opens the real dialog for the draft as it stands (unsaved), says "Close", marks nothing seen, asks the server for nothing.
      expect(await tab.eval(`!document.querySelector('#set-welcome-mode') && document.getElementById('set-welcome-preview').textContent.trim() === 'Preview' && !document.getElementById('set-welcome').hidden`), `${size}: Preview is not a plain button (the Write | Preview switch is gone) beside the text area`);
      await tab.eval(`(() => { window.__sent = []; const f = window.fetch; window.fetch = (...a) => { window.__sent.push(String(a[0]) + ' ' + ((a[1] && a[1].method) || 'GET')); return f(...a); }; })()`);
      await tab.click('#set-welcome-preview');
      expect(await waitDialog(tab, true), `${size}: Preview did not open the welcome dialog`);
      const pv = await tab.eval(`(() => { const dlg = document.querySelector('dialog.sdk-dialog-confirm[open]'); return { title: dlg.querySelector('.sdk-dialog-title').textContent, ok: dlg.querySelector('[data-ok]').textContent, cancel: !!dlg.querySelector('.sdk-dialog-foot .btn:not([data-ok])'), strong: dlg.querySelectorAll('strong').length, items: dlg.querySelectorAll('li').length, scripts: dlg.querySelectorAll('script').length }; })()`);
      expect(pv.title === 'Welcome' && pv.ok === 'Close' && !pv.cancel && pv.strong === 1 && pv.items === 2 && pv.scripts === 0, `${size}: the Preview dialog is not the welcome dialog with "Close" (${JSON.stringify(pv)})`);
      await shot(tab, `manage-welcome-preview-${size}-dark`);
      await tab.click('[data-ok]');
      expect(await waitDialog(tab, false), `${size}: Close did not close the Preview`);
      expect(await tab.eval(`window.__sent.length`) === 0, `${size}: Preview asked the server for something: ${await tab.eval('JSON.stringify(window.__sent)')}`);
      expect((await call('admin', 'GET', '/api/environment/welcome')).json.seen === false, `${size}: Preview marked the note seen`);
      // With no text nothing opens, and the page says so.
      await tab.eval(`(() => { const t = document.getElementById('set-welcome'); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await tab.click('#set-welcome-preview');
      await sleep(300);
      expect(!(await dialogOpen(tab)) && await tab.eval(`document.getElementById('set-welcome-preview-note').textContent`) === 'No note yet.', `${size}: Preview with no text did not say "No note yet."`);
      await tab.eval(`(() => { const t = document.getElementById('set-welcome'); t.value = ${JSON.stringify(NOTE)}; t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await tab.click('#save-welcome');
      await tab.waitFor('#remove-welcome:not([hidden])');
      const kept = await tab.eval(`document.getElementById('set-welcome').value`);
      expect(!kept.includes('<script>') && kept.includes('**campaign**'), `${size}: the box does not show the server's cleaned text (${kept.slice(0, 60)})`);
      expect(await tab.eval(`document.getElementById('welcome-status').textContent`) === 'saved', `${size}: no "saved" after Save`);
      await shot(tab, `manage-welcome-${size}-dark`);
      // Over the length: the count turns to the error and Save is off.
      await tab.eval(`(() => { const t = document.getElementById('set-welcome'); t.value = 'x'.repeat(4001); t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      expect(await tab.eval(`document.getElementById('save-welcome').disabled && document.getElementById('welcome-count').classList.contains('error')`), `${size}: over the length, Save is not off`);
      expect(await tab.eval(`document.documentElement.scrollWidth - document.documentElement.clientWidth`) <= 1, `${size}: Manage scrolls sideways`);
      await tab.click('#remove-welcome');
      await sleep(600);
      expect(await tab.eval(`document.getElementById('remove-welcome').hidden && document.getElementById('set-welcome').value === ''`), `${size}: Remove did not clear the note`);
      expect((await call('admin', 'GET', '/api/environment/welcome')).json.note === null, `${size}: Remove did not remove the note on the server`);
      expect(tab.problems.length === 0, `${size}: Manage: ${tab.problems.join('; ')}`);
      await tab.close();
    }

    // A member: no Manage page, no way to save, and the note once.
    expect((await call('mia', 'PUT', '/api/environment/welcome', { text: 'x' })).status === 403, 'a member could save the note');
    for (const size of [1280, 390]) {
      await call('admin', 'PUT', '/api/environment/welcome', { text: NOTE });
      await call('admin', 'POST', '/api/users', { login: `m${size}`, displayName: `M${size}`, role: 'member', password: PASSWORD });
      await signIn(`m${size}`);
      const tab = await open(size, 'dark', `m${size}`);
      await go(tab, '/');
      expect(await waitDialog(tab, true), `${size}: the member's first sign-in showed no note`);
      const d = await tab.eval(`(() => { const dlg = document.querySelector('dialog.sdk-dialog-confirm[open]'); const b = dlg.querySelector('[data-ok]'); const r = b.getBoundingClientRect(); return { title: dlg.querySelector('.sdk-dialog-title').textContent, text: dlg.querySelector('.sdk-welcome').textContent, scripts: dlg.querySelectorAll('script').length, strong: dlg.querySelectorAll('strong').length, items: dlg.querySelectorAll('li').length, mailto: [...dlg.querySelectorAll('a')].map((a) => a.getAttribute('href')), ok: b.textContent, h: r.height, cancel: !!dlg.querySelector('.sdk-dialog-foot .btn:not([data-ok])'), focused: document.activeElement === b, pwn: window.__pwn || 0, wide: document.documentElement.scrollWidth - document.documentElement.clientWidth }; })()`);
      expect(d.title === 'Welcome' && d.ok === 'Got it' && !d.cancel, `${size}: the dialog is not "Welcome" with only "Got it" (${d.title}, ${d.ok})`);
      expect(d.strong === 1 && d.items === 2 && d.mailto.includes('mailto:owner@example.com') && d.mailto.includes('https://example.com/rules'), `${size}: the note is not drawn as Markdown (${JSON.stringify(d)})`);
      expect(d.scripts === 0 && d.pwn === 0, `${size}: a script in the note ran or was added`);
      expect(d.focused, `${size}: focus is not on Got it`);
      if (size === 390) expect(d.h >= 43.5, `${size}: Got it is ${d.h} px tall (44 is the least)`);
      expect(d.wide <= 1, `${size}: the dialog's page scrolls sideways`);
      await shot(tab, `dialog-${size}-dark`);
      await tab.switchMode('light'); await tab.settle();
      await shot(tab, `dialog-${size}-light`);
      await tab.click('[data-ok]');
      expect(await waitDialog(tab, false), `${size}: Got it did not close the dialog`);
      await sleep(400);
      expect((await call(`m${size}`, 'GET', '/api/environment/welcome')).json.seen === true, `${size}: Got it was not kept on the server`);
      await go(tab, '/');
      await sleep(1500);
      expect(!(await dialogOpen(tab)), `${size}: the note came back after a reload`);
      // The Welcome entry.
      if (size === 1280) {
        await tab.click('#whoami-link');
        await tab.waitFor('.host-menu [role=menuitem]', 'Welcome');
        expect(await tab.eval(`!!document.querySelector('#nav-toggle') && true`) !== null, 'sanity');
        await shot(tab, 'welcome-entry-1280-dark');
        await tab.click('.host-menu [role=menuitem]', 'Welcome');
      } else {
        await tab.click('#nav-toggle');
        await tab.waitFor('#account-welcome');
        expect(await tab.eval(`document.querySelector('#account-welcome').getBoundingClientRect().height`) >= 43.5, `${size}: the Welcome entry is under 44 px tall`);
        await shot(tab, 'welcome-entry-390-dark');
        await tab.click('#account-welcome');
      }
      expect(await waitDialog(tab, true), `${size}: the Welcome entry did not open the note`);
      await tab.key('Escape');
      expect(await waitDialog(tab, false), `${size}: Escape did not close the note`);
      expect(await tab.eval(`document.querySelectorAll('dialog.sdk-dialog-confirm').length`) === 0, `${size}: a dialog is left in the page`);
      // A member has no Manage.
      await go(tab, '/admin');
      await sleep(800);
      expect(await tab.eval(`!document.getElementById('set-welcome') && !document.getElementById('manage-tabs')`), `${size}: a member is given the Manage page`);
      expect(tab.problems.length === 0, `${size}: ${tab.problems.join('; ')}`);
      await tab.close();
    }

    // The reader: mailto links, javascript: stays words, a script is text.
    {
      const tab = await open(1280, 'dark', 'mia');
      await go(tab, '/');
      const r = await tab.eval(`({ a: hostText.markdown('[mail](mailto:a@b.co?subject=x)'), b: hostText.markdown('[x](javascript:alert(1))'), c: hostText.markdown('<img src=x onerror=alert(1)> "q"') })`);
      expect(/<a href="mailto:a@b\.co\?subject=x"/.test(r.a), `a mailto link is not linked: ${r.a}`);
      expect(!/<a /.test(r.b) && !/<img/.test(r.c) && r.c.includes('&lt;img'), `the reader let a bad link or tag through: ${r.b} ${r.c}`);
      await tab.close();
    }

    // No note: no Welcome entry and no dialog.
    {
      await call('admin', 'PUT', '/api/environment/welcome', { text: '' });
      const tab = await open(1280, 'dark', 'mia');
      await go(tab, '/');
      await sleep(1500);
      expect(!(await dialogOpen(tab)), 'a dialog shows with no note');
      await tab.click('#whoami-link');
      await tab.waitFor('.host-menu [role=menuitem]');
      expect(!(await tab.eval(`[...document.querySelectorAll('.host-menu [role=menuitem]')].some((e) => /Welcome/.test(e.textContent))`)), 'a Welcome entry shows with no note');
      await shot(tab, 'no-welcome-entry-1280-dark');
      await tab.close();
    }

    // A signed-out caller.
    {
      await call('admin', 'PUT', '/api/environment/welcome', { text: NOTE });
      const guest = await call('__none', 'GET', '/api/environment/welcome');
      expect(guest.status === 401, `a signed-out caller was answered ${guest.status}`);
    }

    // A space's own note and how often it shows (Configuration > Basics > Welcome note > How often): the choice drawn and saved at 1280 and
    // 390, light and dark, and a member entering the space by the rule: once (again when the text changes), every visit, off, every 3rd.
    {
      await call('admin', 'PUT', '/api/environment/welcome', { text: '' }); // the environment's note is its own; none, so only this one can show
      expect((await call('admin', 'POST', '/api/users', { login: 'ned', displayName: 'Ned', role: 'member', password: PASSWORD })).status === 201, 'could not make the second member');
      await signIn('ned');
      const nedKey = (await call('ned', 'GET', '/api/me')).json.user.key;
      const hall = (await call('admin', 'POST', '/api/spaces', { name: 'Hall', members: [nedKey] })).json.space.id;
      expect((await call('admin', 'PATCH', `/api/spaces/${hall}`, { welcomeNote: 'Hall rules, **read them**.' })).status === 200, 'could not write the space note');
      const owner = (await call('admin', 'GET', `/api/spaces/${hall}`)).json.space;
      expect(owner.welcomeShow === 'once' && owner.welcomeEvery === 5, `Set up's read does not say the defaults: ${owner.welcomeShow} ${owner.welcomeEvery}`);
      for (const [size, mode] of [[1280, 'light'], [1280, 'dark'], [390, 'light'], [390, 'dark']]) {
        const tab = await open(size, mode, 'admin');
        await go(tab, `/?setup=${hall}#details`);
        await tab.waitFor('#setup-welcome-how');
        await waitForPage(tab, async () => (await tab.eval(`document.getElementById('setup-welcome').value`)) !== '', { timeoutMs: 15000, soft: true }); // the panel has filled its fields
        const first = size === 1280 && mode === 'light';
        const state = await tab.eval(`({ how: document.querySelector('#setup-welcome-how [aria-checked="true"]')?.dataset.value, every: document.getElementById('setup-welcome-every').value, labels: [...document.querySelectorAll('#setup-welcome-how [role=radio]')].map((e) => e.textContent.trim()).join('|'), unit: document.querySelector('#setup-welcome-every ~ .sdk-unit, .setup-how-every .sdk-unit')?.textContent.trim(), scroll: document.documentElement.scrollWidth > innerWidth + 1, tall: [...document.querySelectorAll('#setup-welcome-how [role=radio]')].every((e) => e.getBoundingClientRect().height >= ${size < 600 ? 43 : 20}), fits: document.getElementById('setup-welcome-every').getBoundingClientRect().right <= innerWidth })`);
        expect(state.labels === 'Off|Once|Every visit|Every' && state.unit === 'visits', `${size} ${mode}: the choices read "${state.labels}" then "${state.unit}"`);
        expect(!state.scroll && state.tall && state.fits, `${size} ${mode}: the choice overflows or its targets are small: ${JSON.stringify(state)}`);
        if (first) {
          expect(state.how === 'once' && state.every === '5', `the choice starts as ${state.how} ${state.every}`);
          const typeCount = async (v) => { await tab.eval(`(() => { const e = document.getElementById('setup-welcome-every'); e.focus(); e.select(); })()`); await tab.cdp.send('Input.insertText', { text: v }, tab.sid); };
          await typeCount('3'); // typing a count picks "Every N visits"
          expect(await tab.eval(`document.querySelector('#setup-welcome-how [aria-checked="true"]')?.dataset.value`) === 'every', 'typing a count did not pick Every');
          await tab.eval(`document.getElementById('setup-welcome-how').scrollIntoView({ block: 'center' })`);
          await shot(tab, 'space-how-often-1280-light');
          await typeCount('1');
          await tab.click('.action-bar-save');
          await sleep(900);
          expect(/How many visits must be a whole number from 2 to 99\./.test(await tab.eval(`document.body.innerText`)), 'the refusal for a count of 1 is not said');
          await typeCount('3');
          await tab.click('.action-bar-save');
          await sleep(1200);
          const saved = (await call('admin', 'GET', `/api/spaces/${hall}`)).json.space;
          expect(saved.welcomeShow === 'every' && saved.welcomeEvery === 3, `the choice did not save: ${saved.welcomeShow} ${saved.welcomeEvery}`);
        } else {
          expect(state.how === 'every' && state.every === '3', `${size} ${mode}: the saved choice reads back as ${state.how} ${state.every}`);
        }
        if (!first) { await tab.eval(`document.getElementById('setup-welcome-how').scrollIntoView({ block: 'center' })`); await shot(tab, `space-how-often-${size}-${mode}`); }
        await tab.close();
      }
      // A member's visits, one fresh browser each. `shows` says whether the note opens; the rule is the server's.
      const visit = async () => {
        const tab = await open(1280, 'light', 'ned');
        await go(tab, `/#join=${hall}`);
        let shown = await waitDialog(tab, true, 6000);
        if (shown) {
          expect(/Welcome to Hall/.test(await tab.eval(`document.querySelector('dialog.sdk-dialog-confirm[open]').innerText`)), 'the space note has the wrong title');
          await tab.click('[data-ok]');
          await waitDialog(tab, false);
        }
        await tab.close();
        return shown;
      };
      const setHow = (body) => call('admin', 'PATCH', `/api/spaces/${hall}`, body);
      // every 3rd (what the owner just saved): the first visit, then the 4th
      const run = [];
      for (let i = 0; i < 4; i += 1) run.push(await visit());
      expect(run.join() === 'true,false,false,true', `every 3 visits showed as ${run.join()}`);
      await setHow({ welcomeShow: 'always' });
      expect(await visit() && await visit(), 'every visit did not show twice');
      await setHow({ welcomeShow: 'off' });
      expect(!(await visit()), 'Off showed the note');
      await setHow({ welcomeShow: 'once' });
      expect(!(await visit()), 'Once showed a text the person had read under another choice');
      await setHow({ welcomeNote: 'Hall rules, **new ones**.' });
      expect(await visit(), 'Once did not show again after the text changed');
      expect(!(await visit()), 'Once showed the same text twice');
    }

    // A door guest (the server needs ENABLE_GUEST_DOOR): the note once per browser session; the mark is sessionStorage, the
    // server stores none. A reload in the same tab shows nothing, a fresh browser context shows it again, no note shows nothing.
    {
      guestServer = await startServer(fs.mkdtempSync(path.join(os.tmpdir(), 'welcome-page-guest-')), await freePort(), 'first', { ENABLE_GUEST_DOOR: 'true' });
      base = guestServer.base;
      const gcall = async (method, url, body, cookie) => {
        const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', accept: 'application/json', origin: base, ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
        let json = null; try { json = await res.json(); } catch { /* none */ }
        return { status: res.status, json, res };
      };
      const login = await gcall('POST', '/api/login', { login: 'admin', password: PASSWORD });
      const adminCookie = login.res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
      const made = await gcall('POST', '/api/spaces', { name: 'Open', members: [] }, adminCookie);
      const spaceId = made.json && made.json.space && made.json.space.id;
      expect((await gcall('PATCH', `/api/spaces/${spaceId}`, { entry: 'guests' }, adminCookie)).status === 200, 'could not open a space to guests');
      expect((await gcall('PUT', '/api/environment/welcome', { text: NOTE }, adminCookie)).status === 200, 'could not save the note on the guest server');
      const door = await gcall('POST', '/api/guest-door', { name: 'Gus' });
      expect(door.status === 201, `the guest door answered ${door.status}`);
      jars.gus = door.res.headers.getSetCookie().map((c) => { const [nv] = c.split(';'); const i = nv.indexOf('='); return { name: nv.slice(0, i), value: nv.slice(i + 1) }; }).filter((c) => c.value);
      const url = `/guest/${spaceId}`;
      const first = await open(1280, 'dark', 'gus');
      await go(first, url);
      expect(await waitDialog(first, true), 'a door guest was shown no note');
      expect(await first.eval(`!!document.querySelector('dialog.sdk-dialog-confirm .sdk-welcome strong')`), "the guest's note is not drawn as Markdown");
      await shot(first, 'guest-dialog-1280-dark');
      await first.click('[data-ok]');
      expect(await waitDialog(first, false), "Got it did not close the guest's note");
      expect(await first.eval(`sessionStorage.getItem('welcome-seen')`) === '1', "the guest's mark is not in sessionStorage");
      await go(first, url);
      await sleep(2000);
      expect(!(await dialogOpen(first)), 'the note came back to a guest after a reload in the same tab');
      expect(await first.eval(`!document.getElementById('account-welcome')`), 'a guest has a Welcome entry');
      const fresh = await open(1280, 'dark', 'gus');
      await go(fresh, url);
      expect(await waitDialog(fresh, true), 'a fresh browser session for the guest showed no note');
      await fresh.close();
      await first.close();
      // A door guest whose join fails: no note. The stream cannot open (EventSource throws), so joinAsGuest fails and says so.
      {
        const failing = await open(1280, 'dark', 'gus');
        await failing.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.EventSource = function () { throw new Error('no stream'); };` }, failing.sid);
        await go(failing, url);
        await sleep(2500);
        const said = await failing.eval(`(document.getElementById('guest-join-error')?.textContent || '') + ' | ' + (document.getElementById('status')?.textContent || '') + ' | ' + location.pathname + ' | ' + document.body.innerText.slice(0, 300)`);
        // A failed entry sends a door guest back to the landing (/guest); a good one stays on /guest/<space> (the case above).
        expect(/ \| \/guest \| /.test(said), `the failed join was not made to fail (the check is not testing what it says): ${said}`);
        expect(!(await dialogOpen(failing)), 'a door guest whose join failed was shown the note');
        await failing.close();
      }
      // A guest by a guest link (no cookie: the link says who asks): the note once, after the name is sent; not again on a reload.
      {
        const link = await gcall('POST', `/api/spaces/${spaceId}/guest-link`, {}, adminCookie);
        const token = link.json && link.json.guestUrl && link.json.guestUrl.split('/guest/')[1];
        expect(Boolean(token), 'could not make a guest link');
        jars.link = [];
        const lt = await open(1280, 'dark', 'link');
        await go(lt, `/guest/${token}`);
        await lt.waitFor('#guest-name');
        await sleep(600);
        expect(!(await dialogOpen(lt)), 'a link guest was shown the note before entering');
        await lt.typeInto('#guest-name', 'Lin');
        await lt.click('#guest-join button[type="submit"]');
        expect(await waitDialog(lt, true), 'a guest by link was shown no note');
        await lt.click('[data-ok]');
        expect(await waitDialog(lt, false), "Got it did not close the link guest's note");
        expect(await lt.eval(`sessionStorage.getItem('welcome-seen')`) === '1', "the link guest's mark is not in sessionStorage");
        await go(lt, `/guest/${token}`);
        await lt.waitFor('#guest-name');
        await lt.typeInto('#guest-name', 'Lin');
        await lt.click('#guest-join button[type="submit"]');
        await sleep(2500);
        expect(await lt.eval(`!document.getElementById('guest-join') || document.getElementById('guest-join').hidden`), 'the link guest did not enter the second time');
        expect(!(await dialogOpen(lt)), 'the note came back to a link guest after a reload in the same tab');
        await lt.close();
      }
      await gcall('PUT', '/api/environment/welcome', { text: '' }, adminCookie);
      const none = await open(1280, 'dark', 'gus');
      await go(none, url);
      await sleep(2000);
      expect(!(await dialogOpen(none)), 'a guest sees a dialog with no note');
      await none.close();
      base = null;
    }
  } finally {
    if (browser) await stopBrowser(browser.child, browser.dir);
    await stopServer(server);
    await stopServer(guestServer);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
  if (failures.length) { for (const f of failures) console.error('check-welcome-note-page: ' + f); return 1; }
  say('ok');
  return 0;
}
process.exitCode = await main();
