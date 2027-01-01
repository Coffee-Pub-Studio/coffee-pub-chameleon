#!/usr/bin/env node
/*
 * check-agreement-page.mjs -- the texts a person agrees to, as read (GitHub #2344), live in headless Chromium against a
 * throwaway server with placeholder texts:
 *   - at 1280 and 390, for an account, for a guest from the sign-in page (both on /agree) and for a guest by a guest link:
 *     the Markdown is drawn (headings, bold, italics, lists, a clause keeps its number), HTML in a file shows as words, a
 *     javascript: address is no link; one text at a time ("1 of 3": the terms, privacy, the NDA), the name and the button only with the last, Back goes
 *     back, the new text has the focus, nothing scrolls sideways;
 *   - one agreement records every version; a text changed meanwhile (409) starts again from the first;
 *   - with one text there are no steps, and with none a guest is asked only for a name.
 *   - Legal in the profile menu, at 1280 (a flyout) and 390 (from the header's menu), lists only the texts the server has and
 *     opens each, drawn, in the shared dialog; with no text there is no Legal;
 *   - Connections in Manage says of each of the three whether it is set up, with its setting's name and no path.
 * `--shots=<dir>`: also writes pictures. With no Chromium it says SKIPPED (not a pass).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stopBrowser } from './browser-launch.mjs';
import { findBrowser, launch, freePort, startServer, stopServer, Tab, sleep } from './shots.mjs';
import { waitForPage } from './lib/page-wait.mjs';
import { PASSWORD } from './shots-seed.mjs';

const say = (...a) => console.log('check-agreement-page:', ...a);
const failures = [];
const expect = (ok, text) => { if (!ok) failures.push(text); };
const shotsArg = process.argv.find((a) => a.startsWith('--shots='));
const SHOTS = shotsArg ? path.resolve(shotsArg.slice('--shots='.length)) : '';
const filler = Array.from({ length: 8 }, (_, i) => `${i + 3}. Placeholder clause ${i + 3}\n\nThis is a placeholder sentence, here so the text is long enough to scroll.`).join('\n\n');
const TERMS = `# Placeholder terms\n\nThese are **placeholder** terms with *no meaning*. <img src=x onerror="window.__pwn = 1">\n\n## What you may do\n\n- Read this\n- Scroll this\n\n1. First clause\n\nA paragraph between the clauses.\n\n2. Second clause\n\n${filler}\n\nRead [the example](https://example.com/terms) or [this](javascript:window.__pwn=1).\n`;
const PRIVACY = '# Placeholder privacy\n\nA **placeholder** for the privacy text.\n\n- One thing kept\n- Another thing kept\n';
const NDA = '# Placeholder NDA\n\nA **placeholder** for the second text.\n\n## What stays here\n\n- The first thing\n- The second thing\n';

async function main() {
  const bin = findBrowser();
  if (!bin) { say('SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return 0; }
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agreement-page-'));
  const dataDir = path.join(dir, 'data');
  fs.mkdirSync(dataDir);
  const termsFile = path.join(dir, 'terms.md');
  const ndaFile = path.join(dir, 'nda.md');
  fs.writeFileSync(termsFile, TERMS);
  fs.writeFileSync(ndaFile, NDA);
  const privacyFile = path.join(dir, 'privacy.md');
  fs.writeFileSync(privacyFile, PRIVACY);
  const port = Number(process.env.PORT) || await freePort();
  const ALL = { ENABLE_GUEST_DOOR: 'true', TERMS_FILE: termsFile, PRIVACY_FILE: privacyFile, NDA_FILE: ndaFile };
  let server = null; let browser = null;
  const restart = async (env) => { await stopServer(server); server = null; server = await startServer(dataDir, port, 'agree', env); };
  const jars = { nobody: [] };
  const call = async (as, method, url, body) => {
    const headers = { 'content-type': 'application/json', accept: 'application/json', origin: server.base };
    if ((jars[as] || []).length) headers.cookie = jars[as].map((c) => `${c.name}=${c.value}`).join('; ');
    const res = await fetch(server.base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    let json = null; try { json = await res.json(); } catch { /* none */ }
    return { status: res.status, json, res };
  };
  const signIn = async (login) => {
    const r = await call('nobody', 'POST', '/api/login', { login, password: PASSWORD });
    expect(r.status === 200, `cannot sign in as ${login}: ${r.status}`);
    jars[login] = r.res.headers.getSetCookie().map((c) => { const [nv] = c.split(';'); const i = nv.indexOf('='); return { name: nv.slice(0, i), value: nv.slice(i + 1) }; });
  };
  try {
    // Set up with no text asked for: two members, a space open to guests, and its guest link.
    await restart({ ENABLE_GUEST_DOOR: 'true' });
    await signIn('admin');
    const people = ['mia', 'lee', 'sam'];
    for (const login of people) expect((await call('admin', 'POST', '/api/users', { login, displayName: login, role: 'member', password: PASSWORD })).status === 201, `could not make ${login}`);
    const made = await call('admin', 'POST', '/api/spaces', { name: 'The hall' });
    const spaceId = made.json?.space?.id;
    expect((await call('admin', 'PATCH', `/api/spaces/${spaceId}`, { entry: 'guests' })).status === 200, 'could not open a space to guests');
    const link = (await call('admin', 'POST', `/api/spaces/${spaceId}/guest-link`, {})).json?.guestUrl?.split('/guest/')[1];
    expect(Boolean(link), 'could not make a guest link');

    browser = await launch(bin);
    const open = async (size, mode, as, url) => {
      const tab = new Tab(browser.cdp, {});
      await tab.open(size, mode, false);
      for (const c of jars[as] || []) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
      await tab.cdp.send('Page.navigate', { url: server.base + url }, tab.sid);
      await sleep(300);
      await tab.settle();
      return tab;
    };
    const shot = async (tab, name) => {
      if (!SHOTS) return;
      for (const mode of ['dark', 'light']) { await tab.switchMode(mode); await tab.settle(); fs.writeFileSync(path.join(SHOTS, `${name}-${tab.size}-${mode}.png`), await tab.shoot(false)); }
    };
    const until = (tab, expr, what) => waitForPage(tab, expr, { what });

    // --- no text: a guest is asked only for a name
    {
      const tab = await open(390, 'dark', 'nobody', '/agree?next=%2Fguest');
      await tab.waitFor('#agree-name');
      await until(tab, `document.getElementById('agree-name').checkVisibility()`, 'the name');
      expect(await tab.eval(`!document.querySelector('.agree-doc') && document.getElementById('agree-go').textContent.trim() === 'Continue' && !document.getElementById('agree-note').textContent`), 'no text: the guest page is not just a name and Continue');
      await tab.close();
    }

    { // no text: no Legal
      const tab = await open(1280, 'dark', 'admin', '/profile');
      await until(tab, `Boolean(document.getElementById('whoami-img')?.getAttribute('src'))`, 'the account');
      await tab.click('#whoami-link');
      await until(tab, `performance.getEntriesByName(location.origin + '/api/agreements').length > 0`, 'the texts to be asked for');
      await sleep(300);
      expect(await tab.eval(`document.querySelectorAll('.host-menu-item').length > 1 && ![...document.querySelectorAll('.host-menu-item')].some((b) => b.textContent === 'Legal')`), 'no text: the profile menu has Legal');
      await shot(tab, 'no-texts-menu');
      await tab.close();
    }

    // --- all three texts
    await restart(ALL);
    for (const login of people) await signIn(login);
    const DOORS = [
      { who: 'account', as: 'mia', url: '/agree?next=%2Fprofile', box: '#agree-docs', name: '#agree-name', go: '#agree-go' },
      { who: 'guest-door', as: 'nobody', url: '/agree?next=%2Fguest', box: '#agree-docs', name: '#agree-name', go: '#agree-go' },
      { who: 'guest-link', as: 'nobody', url: `/guest/${link}`, box: '#guest-docs', name: '#guest-name', go: '#guest-join button[type="submit"]' },
    ];
    const tabs = {};
    for (const size of [1280, 390]) {
      for (const d of DOORS) {
        const at = `${d.who} ${size}`;
        const tab = await open(size, 'dark', d.as, d.url);
        const see = () => tab.eval(`(() => { const box = document.querySelector('${d.box}'); const shows = (s) => document.querySelector(s).checkVisibility(); const doc = box.querySelector('.agree-doc');
          return { title: box.querySelector('h2').textContent, count: box.querySelector('.agree-head .hint')?.textContent || '', docs: box.querySelectorAll('.agree-doc').length, buttons: [...box.querySelectorAll('button')].map((b) => b.textContent).join(','),
            name: shows('${d.name}'), go: shows('${d.go}'), html: doc.innerHTML, text: doc.innerText, focus: document.activeElement === doc, top: doc.scrollTop,
            wide: document.documentElement.scrollWidth > window.innerWidth || doc.scrollWidth > doc.clientWidth, goSeen: document.querySelector('${d.go}').getBoundingClientRect().bottom <= window.innerHeight,
            nextSeen: [...box.querySelectorAll('button')].every((b) => { const r = b.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.bottom - 2) === b; }) }; })()`);
        await tab.waitFor(`${d.box} .agree-doc`);
        let s = await see();
        expect(s.title === 'Terms of service' && s.count === '1 of 3' && s.docs === 1 && s.buttons === 'Continue' && !s.name && !s.go, `${at}: the first step is not the terms alone with Continue: ${JSON.stringify({ ...s, html: '', text: '' })}`);
        expect(/<h1>Placeholder terms<\/h1>/.test(s.html) && /<h2>What you may do<\/h2>/.test(s.html) && /<strong>placeholder<\/strong>/.test(s.html) && /<em>no meaning<\/em>/.test(s.html) && /<ul><li>Read this<\/li>/.test(s.html), `${at}: the Markdown is not drawn`);
        expect(/<ol start="2"><li>Second clause/.test(s.html), `${at}: the second clause lost its number`);
        expect(s.text.includes('<img src=x') && !/<img/.test(s.html) && !/href="javascript/i.test(s.html) && /href="https:\/\/example\.com\/terms"/.test(s.html) && !(await tab.eval('Boolean(window.__pwn)')), `${at}: HTML or a script address in a text is not left as words`);
        expect(!s.wide && s.nextSeen, `${at}: the first step is too wide, or Continue is off the page`);
        await shot(tab, `${d.who}-1`);
        await tab.click(`${d.box} .agree-steps button`, 'Continue');
        s = await see();
        expect(s.title === 'Privacy' && s.count === '2 of 3' && s.buttons === 'Back,Continue' && !s.name && !s.go && /<strong>placeholder<\/strong>/.test(s.html), `${at}: the second step is not Privacy: ${JSON.stringify({ ...s, html: '', text: '' })}`);
        await shot(tab, `${d.who}-2`);
        await tab.click(`${d.box} .agree-steps button`, 'Continue');
        s = await see();
        expect(s.title === 'Beta NDA' && s.count === '3 of 3' && s.docs === 1 && s.buttons === 'Back' && s.name && s.go && s.focus && s.top === 0, `${at}: the last step is not the NDA with the name and the button: ${JSON.stringify({ ...s, html: '', text: '' })}`);
        expect(!s.wide && s.goSeen && s.nextSeen, `${at}: the last step is too wide, or its button is off the page`);
        await shot(tab, `${d.who}-3`);
        await tab.click(`${d.box} .agree-steps button`, 'Back');
        await tab.click(`${d.box} .agree-steps button`, 'Back');
        s = await see();
        expect(s.count === '1 of 3' && !s.name, `${at}: Back does not go back`);
        await tab.click(`${d.box} .agree-steps button`, 'Continue');
        await tab.click(`${d.box} .agree-steps button`, 'Continue');
        if (size === 1280) tabs[d.who] = tab; else await tab.close();
      }
    }
    const agree = async (d, tab, name) => { await tab.typeInto(d.name, name); await tab.click(d.go); };
    await agree(DOORS[0], tabs.account, 'Mia Placeholder');
    await until(tabs.account, `location.pathname === '/profile'`, 'the account to go on to its page');
    await agree(DOORS[1], tabs['guest-door'], 'Gus');
    await until(tabs['guest-door'], `location.pathname === '/guest'`, 'the guest to go on');
    await agree(DOORS[2], tabs['guest-link'], 'Lin');
    await until(tabs['guest-link'], `document.body.classList.contains('in-space')`, 'the link guest to enter');
    const users = JSON.parse(fs.readFileSync(path.join(dataDir, 'app.json'), 'utf8')).users;
    const mia = Object.values(users).find((u) => u.login === 'mia');
    expect(mia?.agreed?.map((a) => a.doc).join() === 'terms,privacy,nda', `the account's agreement to all three is not recorded: ${JSON.stringify(mia?.agreed)}`);
    const guests = JSON.parse(fs.readFileSync(path.join(dataDir, 'agreements.json'), 'utf8')).agreements;
    expect(guests.length === 6 && guests.filter((g) => g.doc === 'nda').length === 2, `the guests' agreements to all three are not recorded: ${guests.length}`);
    for (const t of Object.values(tabs)) await t.close();

    // --- Legal in the profile menu: each text again, on every kind of page with the menu
    const ROWS = `[...document.querySelectorAll('.host-menu-item')].map((b) => b.textContent)`;
    const openLegal = async (tab, size) => {
      if (size === 390) {
        await tab.click('#nav-toggle');
        await until(tab, `document.getElementById('account-legal')?.checkVisibility()`, 'Legal in the header menu');
        if (!tab.shotMenu) { tab.shotMenu = true; await shot(tab, 'legal-header-menu'); }
        await tab.click('#account-legal');
      } else {
        await tab.click('#whoami-link');
        await until(tab, `[...document.querySelectorAll('.host-menu-category')].some((b) => b.textContent === 'Legal')`, 'Legal in the profile menu');
        await tab.click('.host-menu-category', 'Legal');
      }
      await until(tab, `${ROWS}.includes('Privacy')`, 'the texts under Legal');
    };
    const signedIn = (tab) => until(tab, `Boolean(document.getElementById('whoami-img')?.getAttribute('src'))`, 'the account');
    for (const size of [1280, 390]) {
      const tab = await open(size, 'dark', 'mia', '/profile');
      await signedIn(tab);
      for (const [title, words] of [['Terms of service', 'Placeholder terms'], ['Privacy', 'Placeholder privacy'], ['Beta NDA', 'Placeholder NDA']]) {
        await openLegal(tab, size);
        const rows = await tab.eval(ROWS);
        expect(rows.slice(-3).join() === 'Terms of service,Privacy,Beta NDA', `${size}: Legal does not list the three texts in order: ${rows}`);
        if (title === 'Privacy') await shot(tab, 'legal-menu');
        await tab.click('.host-menu-item', title);
        await tab.waitFor('dialog.sdk-dialog-confirm[open]');
        const s = await tab.eval(`(() => { const d = document.querySelector('dialog.sdk-dialog-confirm'); const b = d.querySelector('.sdk-dialog-body'); const r = d.getBoundingClientRect();
          return { title: d.querySelector('.sdk-dialog-title').textContent, h1: d.querySelector('h1')?.textContent, strong: Boolean(d.querySelector('strong')), list: Boolean(d.querySelector('ul > li')), img: Boolean(d.querySelector('.sdk-welcome img')), js: /href="javascript/i.test(d.innerHTML),
            buttons: [...d.querySelectorAll('.sdk-dialog-foot button')].map((x) => x.textContent).join(), focus: document.activeElement?.className, top: b.scrollTop, tall: b.scrollHeight > b.clientHeight, wide: b.scrollWidth > b.clientWidth, fits: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth }; })()`);
        expect(s.title === title && s.h1 === words && s.strong && s.list && !s.img && !s.js && s.buttons === 'Close' && s.focus === 'sdk-welcome' && s.top === 0 && !s.wide && s.fits && (title !== 'Terms of service' || s.tall), `${size}: ${title} does not open to read: ${JSON.stringify(s)}`);
        await shot(tab, `legal-${title.toLowerCase().replace(/ /g, '-')}`);
        if (title === 'Terms of service') {
          for (let i = 0; i < 5; i += 1) await tab.key('ArrowDown');
          await until(tab, `document.querySelector('dialog.sdk-dialog-confirm .sdk-dialog-body').scrollTop > 0`, 'the keyboard to scroll the text');
          await tab.key('Escape');
        } else await tab.click('dialog.sdk-dialog-confirm .sdk-dialog-foot button');
        await until(tab, `!document.querySelector('dialog.sdk-dialog-confirm')`, 'the text to close');
        const back = await tab.eval(`document.activeElement?.id`);
        expect(back === (size === 390 ? 'nav-toggle' : 'whoami-link'), `${size}: closing ${title} leaves the keyboard on ${back}`);
      }
      await tab.close();
    }
    for (const url of ['/members', '/']) { // a page that does not have the reader yet, and Home
      const tab = await open(1280, 'dark', 'mia', url);
      await signedIn(tab);
      await openLegal(tab, 1280);
      await tab.click('.host-menu-item', 'Privacy');
      await until(tab, `document.querySelector('dialog.sdk-dialog-confirm h1')?.textContent === 'Placeholder privacy'`, `Privacy on ${url}`);
      await tab.close();
    }

    // --- a text changes while the page is open
    {
      const tab = await open(1280, 'dark', 'lee', '/agree?next=%2Fprofile');
      await tab.waitFor('#agree-docs .agree-steps');
      await tab.click('#agree-docs .agree-steps button', 'Continue');
      await tab.click('#agree-docs .agree-steps button', 'Continue');
      fs.writeFileSync(ndaFile, `${NDA}\nOne more line.\n`);
      await restart(ALL);
      await agree(DOORS[0], tab, 'Lee Placeholder');
      await until(tab, `document.querySelector('#agree-docs .agree-head .hint')?.textContent === '1 of 3'`, 'the texts from the first again');
      expect(await tab.eval(`/has changed/.test(document.getElementById('agree-error').textContent) && !document.getElementById('agree-name').checkVisibility()`), 'a changed text does not start again from the first, and say why');
      await tab.close();
    }

    // --- one text
    await restart({ ENABLE_GUEST_DOOR: 'true', TERMS_FILE: termsFile });
    for (const size of [1280, 390]) {
      const tab = await open(size, 'dark', 'sam', '/agree?next=%2Fprofile');
      await tab.waitFor('#agree-docs .agree-doc');
      expect(await tab.eval(`!document.querySelector('.agree-steps, .agree-head .hint') && ['agree-name', 'agree-go', 'agree-note'].every((id) => document.getElementById(id).checkVisibility())`), `${size}: one text has steps, or no name`);
      await shot(tab, 'account-one-text');
      await tab.close();
    }
    { // Legal lists only what there is, and Manage > Connections says which of the three is set up
      const tab = await open(1280, 'dark', 'mia', '/profile');
      await signedIn(tab);
      await tab.click('#whoami-link');
      await until(tab, `[...document.querySelectorAll('.host-menu-category')].some((b) => b.textContent === 'Legal')`, 'Legal with one text');
      await tab.click('.host-menu-category', 'Legal');
      await tab.waitFor('.host-menu-flyout');
      expect(await tab.eval(`[...document.querySelectorAll('.host-menu-flyout .host-menu-item')].map((b) => b.textContent).join()`) === 'Terms of service', 'one text: Legal lists more than the terms');
      await tab.close();
    }
    const asked = (await call('admin', 'GET', '/api/agreements')).json.docs;
    expect((await call('admin', 'POST', '/api/agreements/accept', { versions: Object.fromEntries(asked.map((d) => [d.id, d.version])) })).status === 200, 'the admin cannot agree');
    for (const size of [1280, 390]) {
      const tab = await open(size, 'dark', 'admin', '/admin#connections');
      await tab.waitFor('[data-connection="agreement-nda"]');
      const rows = await tab.eval(`['terms', 'privacy', 'nda'].map((id) => { const r = document.querySelector('[data-connection="agreement-' + id + '"]'); return [r.querySelector('strong').textContent, r.querySelector('.sdk-status').textContent, r.querySelector('[data-connection-settings] code').textContent].join('|'); }).join()`);
      expect(rows === 'Terms of service|Set up|TERMS_FILE,Privacy|Not set up|PRIVACY_FILE,Beta NDA|Not set up|NDA_FILE', `${size}: Connections does not say which text is set up: ${rows}`);
      expect(!(await tab.eval(`document.getElementById('connections-list').textContent`)).includes(dir), `${size}: Connections shows a file's path`);
      await tab.eval(`document.querySelector('[data-connection="agreement-terms"]').scrollIntoView({ block: 'center' })`);
      await shot(tab, 'connections-manage');
      await tab.close();
    }
  } finally {
    if (browser) await stopBrowser(browser.child, browser.dir);
    await stopServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures.length) { for (const f of failures) console.error('check-agreement-page: ' + f); return 1; }
  say('OK: the texts are drawn as Markdown, one at a time, for an account, a guest and a guest link.');
  return 0;
}
main().then((code) => { process.exitCode = code; }, (err) => { console.error('check-agreement-page:', err); process.exitCode = 1; });
