#!/usr/bin/env node
/*
 * check-age-page.mjs -- "When were you born?" on the forms that let someone in (public/birth-date.js; plan-minors.md, step 1),
 * live in headless Chromium against a throwaway server with ASK_BIRTH_DATE=true:
 *   - sign-up, an invite, a guest from the sign-in page and a guest link's form, at 1280 and 390: one date field above the button,
 *     its calendar mark drawn for the mode that shows, nothing sideways; with no date the browser stops the form;
 *   - under 13: the refusal takes the form's place, says no age and leaves no field; opened again, or any other of the forms, it
 *     says so at once; 13 and over goes in;
 *   - an account an owner made is asked at its first sign-in, before anything else: under 13 is told the account is closed, its row in
 *     Manage says why with no date, and the owner's corrected date opens it;
 *   - not asked (the switch off): no field.
 * `--shots=<dir>`: also writes pictures. With no Chromium it says SKIPPED (not a pass).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stopBrowser } from './browser-launch.mjs';
import { findBrowser, launch, freePort, startServer, stopServer, Tab, sleep } from './shots.mjs';
import { waitForPage } from './lib/page-wait.mjs';
import { PASSWORD } from './shots-seed.mjs';

const say = (...a) => console.log('check-age-page:', ...a);
const failures = [];
const expect = (ok, text) => { if (!ok) failures.push(text); };
const shotsArg = process.argv.find((a) => a.startsWith('--shots='));
const SHOTS = shotsArg ? path.resolve(shotsArg.slice('--shots='.length)) : '';
const bornAgo = (years) => new Date(Date.now() - (years * 365.25 + 180) * 86400000).toISOString().slice(0, 10);

async function main() {
  const bin = findBrowser();
  if (!bin) { say('SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return 0; }
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'age-page-'));
  const port = Number(process.env.PORT) || await freePort();
  let server = null; let browser = null; let cookie = '';
  const restart = async (env) => { await stopServer(server); server = null; server = await startServer(dir, port, 'age', { ENABLE_GUEST_DOOR: 'true', ...env }); };
  const call = async (method, url, body) => {
    const res = await fetch(server.base + url, { method, headers: { 'content-type': 'application/json', origin: server.base, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
    return { status: res.status, json: await res.json().catch(() => null), res };
  };
  try {
    await restart({});
    const login = await call('POST', '/api/login', { login: 'admin', password: PASSWORD });
    cookie = login.res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    expect((await call('PATCH', '/api/settings', { allowRegistration: true })).status === 200, 'could not turn sign-up on');
    const spaceId = (await call('POST', '/api/spaces', { name: 'The hall' })).json?.space?.id;
    expect((await call('PATCH', `/api/spaces/${spaceId}`, { entry: 'guests' })).status === 200, 'could not open a space to guests');
    const link = (await call('POST', `/api/spaces/${spaceId}/guest-link`, {})).json?.guestUrl?.split('/guest/')[1];
    const invite = async () => `/invite/${(await call('POST', '/api/invites', { spaces: [spaceId] })).json.invite.token}`;

    await restart({ ASK_BIRTH_DATE: 'true' });
    browser = await launch(bin);
    const fresh = async (tab) => { await tab.cdp.send('Network.clearBrowserCookies', {}, tab.sid); };
    const go = async (tab, url) => { await tab.cdp.send('Page.navigate', { url: server.base + url }, tab.sid); await sleep(300); await tab.settle(); };
    const open = async (size, url) => { const tab = new Tab(browser.cdp, {}); await tab.open(size, 'dark', false); await fresh(tab); await go(tab, url); return tab; };
    const until = (tab, expr, what) => waitForPage(tab, expr, { what });
    const shot = async (tab, name) => {
      if (!SHOTS) return;
      for (const mode of ['dark', 'light']) { await tab.switchMode(mode); await tab.settle(); fs.writeFileSync(path.join(SHOTS, `${name}-${tab.size}-${mode}.png`), await tab.shoot(false)); }
      await tab.switchMode('dark');
    };
    const NO_ACCOUNT = "You can't make an account here.";
    const NO_GUEST = "You can't come in as a guest here.";
    let n = 0;
    const account = () => { n += 1; return { '#display-name': `New ${n}`, '#login-name': `new${n}`, '#password': PASSWORD }; };
    const FORMS = [
      { what: 'sign-up', form: '#register', url: async () => '/register', fill: account, no: NO_ACCOUNT, back: true, inside: `!/register|invite|login/.test(location.pathname)` },
      { what: 'invite', form: '#register', url: invite, fill: account, no: NO_ACCOUNT, back: true, inside: `!/register|invite|login/.test(location.pathname)` },
      { what: 'guest-door', form: '#agree', url: async () => '/agree?next=%2Fguest', fill: () => ({ '#agree-name': `Gus ${n += 1}` }), no: NO_GUEST, back: true, inside: `location.pathname === '/guest'` },
      { what: 'guest-link', form: '#guest-join', url: async () => `/guest/${link}`, fill: () => ({ '#guest-name': `Lin ${n += 1}` }), no: NO_GUEST, back: false, inside: `document.body.classList.contains('in-space')` },
    ];
    const setDate = (tab, born) => tab.eval(`(() => { const i = document.getElementById('birth-date'); i.value = ${JSON.stringify(born)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const FIELD = `document.getElementById('birth-date')`;
    for (const size of [1280, 390]) {
      for (const f of FORMS) {
        const at = `${f.what} ${size}`;
        const press = (tab) => tab.click(`${f.form} button[type="submit"]`);
        const fill = async (tab, born) => { for (const [sel, text] of Object.entries(f.fill())) await tab.typeInto(sel, text); if (born) await setDate(tab, born); };
        const refused = (tab) => tab.eval(`(() => { const form = document.querySelector('${f.form}'); return { said: form.querySelector('.refused')?.textContent, text: form.innerText, left: form.querySelectorAll('input, button, label').length, link: form.querySelector('a')?.getAttribute('href') || '' }; })()`);
        const tab = await open(size, await f.url());
        await until(tab, `${FIELD}?.checkVisibility()`, `${at}: the date field`);
        const seen = await tab.eval(`(() => { const i = ${FIELD}; const b = document.querySelector('${f.form} button[type="submit"]').getBoundingClientRect(); const r = i.getBoundingClientRect();
          return { count: document.querySelectorAll('input[type="date"]').length, label: i.closest('label').firstChild.textContent, above: r.bottom <= b.top, scheme: getComputedStyle(i).colorScheme, wide: document.documentElement.scrollWidth > window.innerWidth, note: document.getElementById('birth-date-note').textContent }; })()`);
        expect(seen.count === 1 && seen.label === 'When were you born?' && seen.above && seen.scheme === 'dark' && !seen.wide && !/1[38]/.test(seen.note), `${at}: the field is not as drawn: ${JSON.stringify(seen)}`);
        await tab.switchMode('light');
        expect(await tab.eval(`getComputedStyle(${FIELD}).colorScheme`) === 'light', `${at}: the calendar mark does not follow light mode`);
        await tab.switchMode('dark');
        await fill(tab, '');
        await shot(tab, `${f.what}-ask`);
        const url = await tab.eval('location.href');
        await press(tab);
        await sleep(200);
        expect(await tab.eval(`location.href === ${JSON.stringify(url)} && !${FIELD}.validity.valid`), `${at}: the form went without a date`);
        await setDate(tab, bornAgo(11));
        await press(tab);
        await until(tab, `Boolean(document.querySelector('${f.form} .refused'))`, `${at}: the refusal`);
        const no = await refused(tab);
        expect(no.said === f.no && no.left === 0 && !/\b1[2-9]\b|years|old/i.test(no.text.replace(/v\d.*/, '')) && (no.link === '/login') === f.back, `${at}: the refusal is not as drawn: ${JSON.stringify(no)}`);
        await shot(tab, `${f.what}-refused`);
        // Back to it, and to every other form: the same answer at once, no field to type another date in.
        for (const other of FORMS) {
          await go(tab, await other.url());
          await until(tab, `document.querySelector('${other.form} .refused')?.checkVisibility()`, `${at}, then ${other.what}: the refusal`);
          expect(await tab.eval(`document.querySelector('.refused').textContent === ${JSON.stringify(other.no)} && !${FIELD}`), `${at}, then ${other.what}: asked again`);
        }
        await fresh(tab);
        await go(tab, await f.url());
        await until(tab, `${FIELD}?.checkVisibility()`, `${at}: the field again`);
        await fill(tab, bornAgo(15));
        await press(tab);
        await until(tab, f.inside, `${at}: someone of 15 to come in`);
        await tab.close();
      }
    }
    for (const size of [1280, 390]) {
      const login = `made${size}`;
      const key = (await call('POST', '/api/users', { login, displayName: `Made ${size}`, role: 'member', password: PASSWORD })).json.user.key;
      const pass = async () => { const r = await fetch(`${server.base}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: server.base }, body: JSON.stringify({ login, password: PASSWORD }) }); return r.headers.getSetCookie().map((c) => c.split(';')[0]); };
      const use = async (tab, cookies) => { await fresh(tab); for (const c of cookies) { const i = c.indexOf('='); await tab.cdp.send('Network.setCookie', { name: c.slice(0, i), value: c.slice(i + 1), url: server.base, httpOnly: true }, tab.sid); } };
      const tab = await open(size, '/login');
      await use(tab, await pass());
      await go(tab, '/profile');
      await until(tab, `location.pathname === '/birth-date' && ${FIELD}?.checkVisibility()`, `first sign-in ${size}: the question`);
      expect(await tab.eval(`document.documentElement.scrollWidth <= window.innerWidth && getComputedStyle(${FIELD}).colorScheme === 'dark'`), `first sign-in ${size}: not as drawn`);
      await shot(tab, 'first-sign-in-ask');
      await setDate(tab, bornAgo(11));
      await tab.click('#birth button[type="submit"]');
      await until(tab, `document.querySelector('#birth .refused')?.textContent === 'This account is closed.'`, `first sign-in ${size}: the account closed`);
      expect(await tab.eval(`document.querySelector('#birth a').getAttribute('href') === '/logout' && !${FIELD}`), `first sign-in ${size}: no way out`);
      await shot(tab, 'first-sign-in-closed');
      await use(tab, cookie.split('; '));
      await go(tab, '/admin#users');
      const ROW = `document.querySelector('.user-card[data-key="${key}"]')`;
      await until(tab, `${ROW}?.querySelector('[data-action="birth-date"]')?.checkVisibility()`, `Manage ${size}: the closed account`);
      expect(await tab.eval(`${ROW}.querySelector('[data-age]').textContent === 'closed: under 13' && !document.body.innerText.includes(${JSON.stringify(bornAgo(11))})`), `Manage ${size}: why is not said, or the date is`);
      await tab.eval(`${ROW}.scrollIntoView({ block: 'center' })`);
      expect(await tab.eval(`[...${ROW}.children].every((c) => c.getBoundingClientRect().right <= ${ROW}.getBoundingClientRect().right)`), `Manage ${size}: the row is cut`);
      await shot(tab, 'manage-closed');
      await tab.click(`.user-card[data-key="${key}"] [data-action="birth-date"]`);
      await until(tab, `document.querySelector('dialog[open]') && ${FIELD}?.checkVisibility()`, `Manage ${size}: the date dialog`);
      await shot(tab, 'manage-correct');
      await setDate(tab, bornAgo(15));
      await tab.eval(`[...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent.trim() === 'Save').click()`);
      await until(tab, `${ROW} && !${ROW}.querySelector('[data-action="birth-date"]').checkVisibility()`, `Manage ${size}: the account open again`);
      await use(tab, await pass());
      await go(tab, '/profile');
      expect(await tab.eval(`location.pathname === '/profile'`), `first sign-in ${size}: still kept out`);
      await tab.close();
    }
    await restart({});
    const tab = await open(390, '/register');
    await until(tab, `document.getElementById('password')?.checkVisibility()`, 'the sign-up form');
    for (const url of ['/register', '/agree?next=%2Fguest', `/guest/${link}`]) {
      await go(tab, url);
      expect(!(await tab.eval(`document.querySelector('input[type="date"], .birth-date')`)), `off: ${url} asks a date`);
    }
    await tab.close();
  } finally {
    if (browser) await stopBrowser(browser.child, browser.dir);
    await stopServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures.length) { for (const f of failures) say(`FAIL ${f}`); return 1; }
  say('OK: sign-up, an invite, the guest door and a guest link and a first sign-in ask a birth date, refuse under 13 in place and let 13 and over in; an owner can put a slip right.');
  return 0;
}
process.exitCode = await main().catch((err) => { console.error('check-age-page:', err); return 1; });
