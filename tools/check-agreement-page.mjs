#!/usr/bin/env node
/*
 * check-agreement-page.mjs -- the texts a person agrees to, as read (GitHub #2344), live in headless Chromium against a
 * throwaway server with placeholder texts:
 *   - at 1280 and 390, for an account, for a guest from the sign-in page (both on /agree) and for a guest by a guest link:
 *     the Markdown is drawn (headings, bold, italics, lists, a clause keeps its number), HTML in a file shows as words, a
 *     javascript: address is no link; one text at a time ("1 of 2"), the name and the button only with the last, Back goes
 *     back, the new text has the focus, nothing scrolls sideways;
 *   - one agreement records both versions; a text changed meanwhile (409) starts again from the first;
 *   - with one text there are no steps, and with none a guest is asked only for a name.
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
  const port = Number(process.env.PORT) || await freePort();
  const BOTH = { ENABLE_GUEST_DOOR: 'true', TERMS_FILE: termsFile, NDA_FILE: ndaFile };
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

    // --- both texts
    await restart(BOTH);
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
        expect(s.title === 'Terms of service' && s.count === '1 of 2' && s.docs === 1 && s.buttons === 'Continue' && !s.name && !s.go, `${at}: the first step is not the terms alone with Continue: ${JSON.stringify({ ...s, html: '', text: '' })}`);
        expect(/<h1>Placeholder terms<\/h1>/.test(s.html) && /<h2>What you may do<\/h2>/.test(s.html) && /<strong>placeholder<\/strong>/.test(s.html) && /<em>no meaning<\/em>/.test(s.html) && /<ul><li>Read this<\/li>/.test(s.html), `${at}: the Markdown is not drawn`);
        expect(/<ol start="2"><li>Second clause/.test(s.html), `${at}: the second clause lost its number`);
        expect(s.text.includes('<img src=x') && !/<img/.test(s.html) && !/href="javascript/i.test(s.html) && /href="https:\/\/example\.com\/terms"/.test(s.html) && !(await tab.eval('Boolean(window.__pwn)')), `${at}: HTML or a script address in a text is not left as words`);
        expect(!s.wide && s.nextSeen, `${at}: the first step is too wide, or Continue is off the page`);
        await shot(tab, `${d.who}-1`);
        await tab.click(`${d.box} .agree-steps button`, 'Continue');
        s = await see();
        expect(s.title === 'Beta NDA' && s.count === '2 of 2' && s.docs === 1 && s.buttons === 'Back' && s.name && s.go && s.focus && s.top === 0, `${at}: the last step is not the NDA with the name and the button: ${JSON.stringify({ ...s, html: '', text: '' })}`);
        expect(!s.wide && s.goSeen && s.nextSeen, `${at}: the last step is too wide, or its button is off the page`);
        await shot(tab, `${d.who}-2`);
        await tab.click(`${d.box} .agree-steps button`, 'Back');
        s = await see();
        expect(s.count === '1 of 2' && !s.name, `${at}: Back does not go back`);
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
    expect(mia?.agreed?.map((a) => a.doc).join() === 'terms,nda', `the account's agreement to both is not recorded: ${JSON.stringify(mia?.agreed)}`);
    const guests = JSON.parse(fs.readFileSync(path.join(dataDir, 'agreements.json'), 'utf8')).agreements;
    expect(guests.length === 4 && guests.filter((g) => g.doc === 'nda').length === 2, `the guests' agreements to both are not recorded: ${guests.length}`);
    for (const t of Object.values(tabs)) await t.close();

    // --- a text changes while the page is open
    {
      const tab = await open(1280, 'dark', 'lee', '/agree?next=%2Fprofile');
      await tab.waitFor('#agree-docs .agree-steps');
      await tab.click('#agree-docs .agree-steps button', 'Continue');
      fs.writeFileSync(ndaFile, `${NDA}\nOne more line.\n`);
      await restart(BOTH);
      await agree(DOORS[0], tab, 'Lee Placeholder');
      await until(tab, `document.querySelector('#agree-docs .agree-head .hint')?.textContent === '1 of 2'`, 'the texts from the first again');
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
