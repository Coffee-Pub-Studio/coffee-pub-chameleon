#!/usr/bin/env node
/*
 * check-chat-reply-page.mjs -- replying and editing on the page (GitHub #2305, #2306; public/chat-about.js, public/space.js), live in
 * headless Chromium against a throwaway server, 1280 and 390 wide, as Mia with Sam talking through the API:
 *   - Reply puts a line above the box and nothing in it; the sent quote is a button of two lines at most that goes to the
 *     original, marks it and brings Latest; an original deleted or made private reads "The message this answers is gone.";
 *   - Edit is in More on your own message, with the minutes left, greyed once someone replied and absent on anyone else's; a half
 *     written message and the reply it was come back after it; nobody is told of typing during it;
 *   - a reply that arrives during an edit ends it and leaves its words in the box; someone else's edit shows at once.
 * `--shots=<dir>` writes pictures, light and dark. With no Chromium it says SKIPPED (not a pass).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stopBrowser } from './browser-launch.mjs';
import { findBrowser, launch, freePort, startServer, stopServer, Tab, sleep } from './shots.mjs';
import { PASSWORD } from './shots-seed.mjs';
import { waitForPage } from './lib/page-wait.mjs';

const say = (...a) => console.log('check-chat-reply-page:', ...a);
const failures = [];
const expect = (ok, text) => { if (!ok) failures.push(text); };
const same = (got, want, what) => expect(JSON.stringify(got) === JSON.stringify(want), `${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
const shotsArg = process.argv.find((a) => a.startsWith('--shots='));
const SHOTS = shotsArg ? path.resolve(shotsArg.slice('--shots='.length)) : '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const HELP = `(() => { const m = document.getElementById('messages'); const $ = (id) => document.getElementById(id);
  window.__find = (words) => [...m.querySelectorAll('.message')].filter((e) => e.getClientRects().length && [...e.querySelectorAll('.message-body p:not(.message-quote)')].some((p) => p.textContent.includes(words))).pop();
  window.__more = (words) => { __find(words).querySelector('.message-acts [aria-label="More"]').click(); return [...document.querySelectorAll('.host-menu .host-menu-item')].map((b) => ({ label: b.querySelector('.host-menu-label').textContent, hint: b.querySelector('.host-menu-hint')?.textContent || '', off: b.disabled })); };
  window.__pick = (word) => [...document.querySelectorAll('.host-menu .host-menu-item')].find((b) => b.querySelector('.host-menu-label').textContent === word).click();
  window.__reply = (words) => __find(words).querySelector('.message-acts [aria-label="Reply"]').click();
  window.__quote = (words) => { const q = __find(words).querySelector('.message-quote'); if (!q) return null; const r = q.getBoundingClientRect(); const t = q.querySelector('.message-quote-text'); return { tag: q.tagName, who: q.querySelector('b')?.textContent || '', text: t ? t.textContent : q.textContent, lines: t ? Math.round(t.getBoundingClientRect().height / 16) : 0, h: r.height }; };
  window.__about = () => { const e = $('chat-about'); return e.hidden ? null : [e.dataset.kind, e.querySelector('b').textContent, e.querySelector('.chat-about-words > span').textContent]; };
  window.__box = () => $('chat-input').value;
  window.__note = () => document.querySelector('.chat-status').textContent.trim().replace(/\\s+/g, ' ');
  window.__words = (words) => { const e = __find(words); return e ? { edited: Boolean(e.querySelector('.message-edited')), editing: e.classList.contains('editing'), jumped: e.classList.contains('jumped') } : null; };
  window.__end = () => Math.round(m.scrollHeight - m.scrollTop - m.clientHeight);
  window.__said = []; const real = window.fetch; window.fetch = function (u, o) { if (/chat\\/typing/.test(String(u))) window.__said.push(JSON.parse(o.body).on); return real.apply(this, arguments); };
  return true; })()`;

async function live(bin) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-reply-'));
  let server = null; let browser = null;
  try {
    server = await startServer(dir, await freePort(), 'first');
    const jars = {};
    const call = async (as, method, url, body) => {
      const headers = { 'content-type': 'application/json', accept: 'application/json', origin: server.base };
      if (jars[as]) headers.cookie = jars[as].map((c) => `${c.name}=${c.value}`).join('; ');
      const res = await fetch(server.base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(`${method} ${url} as ${as}: ${res.status} ${json?.error || ''}`);
      return { json, res };
    };
    const signIn = async (login) => { const { res } = await call('', 'POST', '/api/login', { login, password: PASSWORD }); jars[login] = res.headers.getSetCookie().map((c) => { const [nv] = c.split(';'); const i = nv.indexOf('='); return { name: nv.slice(0, i), value: nv.slice(i + 1) }; }); };
    await signIn('admin');
    const keys = [];
    for (const [login, displayName] of [['mia', 'Mia Alvarez'], ['sam', 'Sam Okafor']]) keys.push((await call('admin', 'POST', '/api/users', { login, displayName, role: 'member', password: PASSWORD })).json.user.key);
    await signIn('mia'); await signIn('sam');
    browser = await launch(bin);

    for (const size of [1280, 390]) {
      const space = (await call('admin', 'POST', '/api/spaces', { name: `Camp ${size}`, description: '', members: keys })).json.space;
      const chat = `/api/spaces/${space.id}/chat`;
      const post = async (as, text, replyTo) => (await call(as, 'POST', chat, replyTo ? { text, replyTo } : { text })).json.message;
      const first = await post('sam', 'Is **breakfast** included at the hotel by the river, or do we have to find a place in town every morning, which I would rather not do on the days when the train leaves before eight and nobody has had any coffee yet? Ask them.');
      for (let i = 0; i < 9; i += 1) await post(i % 3 ? 'mia' : 'sam', `Line ${i} of the talk before it.`);
      await post('sam', 'Who has the tickets?');
      const tab = new Tab(browser.cdp, { trip: space.id });
      await tab.open(size, 'light', false);
      if (size === 390) await tab.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true }, tab.sid);
      for (const c of jars.mia) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
      const problems = [];
      tab.cdp.listeners.push((m) => { if (m.sessionId === tab.sid && m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); });
      await tab.cdp.send('Page.navigate', { url: `${server.base}/#join=${space.id}` }, tab.sid);
      if (size === 390) {
        await sleep(1200);
        await tab.eval(`[...document.querySelectorAll('button, a')].filter((b) => b.getClientRects().length && /chat/i.test((b.getAttribute('aria-label') || '') + b.textContent))[0]?.click()`);
      }
      await tab.waitFor('#messages .message');
      await sleep(800); await tab.settle();
      await tab.eval(HELP);
      const js = (code) => tab.eval(code);
      const q = JSON.stringify;
      const shot = async (name) => {
        if (!SHOTS) return;
        for (const mode of ['light', 'dark']) { await tab.switchMode(mode); await sleep(150); fs.writeFileSync(path.join(SHOTS, `reply-${name}-${size}-${mode}.png`), await tab.shoot(false)); }
        await tab.switchMode('light');
      };
      const until = (code, what) => waitForPage(js, code, { what, timeoutMs: 4000, soft: true }).then((v) => { if (!v) expect(false, `${size}: ${what}`); return Boolean(v); });
      const type = (words) => tab.typeInto('#chat-input', words);

      // ---- reply ----
      await js(`(() => { const b = document.getElementById('chat-input'); b.value = 'Half said'; b.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await js(`__reply('breakfast')`); await sleep(150);
      const about = await js('__about()');
      expect(about?.[0] === 'reply' && about[1] === 'Replying to Sam Okafor' && about[2].startsWith('Is breakfast included'), `${size}: the line above the box says ${q(about)}`);
      same(await js('__box()'), 'Half said', `${size}: what was being typed`);
      expect(await js('__end()') <= 2, `${size}: the line above the box covers the newest message`);
      expect(await js(`document.activeElement?.id === 'chat-input'`), `${size}: the box is not ready to type in`);
      await shot('chip');
      await tab.key('Escape'); await sleep(100);
      same([await js('__about()'), await js('__box()')], [null, 'Half said'], `${size}: Escape puts the reply away alone`);
      await js(`__reply('breakfast')`);
      await js(`document.getElementById('chat-input').value = ''`);
      await type('Yes, until 10:30.'); await tab.key('Enter');
      await until(`Boolean(__find('Yes, until'))`, 'the reply was not drawn');
      same(await js('__about()'), null, `${size}: the line goes with the reply`);
      const quote = await js(`__quote('Yes, until')`);
      expect(quote?.tag === 'BUTTON' && quote.who === 'Sam Okafor' && quote.text.startsWith('Is breakfast included') && quote.lines === 2, `${size}: the quote is ${q(quote)}`);
      if (size === 390) expect(quote.h >= 44, `${size}: the quote is ${quote.h}px to press`);
      await shot('sent');
      await js(`__find('Yes, until').querySelector('.message-quote').click()`); await sleep(900);
      const seen = await js(`(() => { const e = __find('breakfast'); const r = e.getBoundingClientRect(); const l = document.getElementById('messages').getBoundingClientRect(); return { in: r.top >= l.top && r.top < l.bottom, jumped: e.classList.contains('jumped'), focus: document.activeElement === e, latest: !document.getElementById('chat-latest').hidden }; })()`);
      same(seen, { in: true, jumped: true, focus: true, latest: true }, `${size}: pressing the quote`);
      await shot('jump');
      await js(`document.getElementById('chat-latest').click()`); await sleep(900);
      same([await js('__end()') <= 2, await js(`document.getElementById('chat-latest').hidden`)], [true, true], `${size}: Latest`);

      // ---- edit ----
      const theirs = await js(`__more('tickets')`);
      same(theirs.map((i) => i.label).filter((l) => ['Reply', 'Edit'].includes(l)), ['Reply'], `${size}: More on someone else's`);
      await tab.key('Escape'); await sleep(150);
      await post('sam', 'And the map?'); await until(`Boolean(__find('And the map'))`, 'a live message');
      await js(`__reply('And the map')`);
      await type('I was sayi');
      const mine = (await js(`__more('Yes, until')`)).find((i) => i.label === 'Edit');
      same(mine, { label: 'Edit', hint: '15 min left', off: false }, `${size}: Edit`);
      await shot('menu');
      await js(`window.__said.length = 0`);
      await js(`__pick('Edit')`); await sleep(200);
      same([await js('__about()'), await js('__box()'), (await js(`__words('Yes, until')`)).editing], [['edit', 'Editing your message', '15 min left'], 'Yes, until 10:30.', true], `${size}: editing`);
      await sleep(3100); // past the time in which a second word of typing is held back anyway (chat-typing.js, TYPING_EVERY)
      await type(' I rang them.'); await sleep(200);
      expect(!(await js('window.__said')).includes(true), `${size}: an edit told others of typing`);
      await shot('edit');
      await tab.key('Enter');
      await until(`__words('I rang them')?.edited === true`, 'the edit was not drawn');
      same([await js('__about()'), await js('__box()')], [['reply', 'Replying to Sam Okafor', 'And the map?'], 'I was sayi'], `${size}: what was put aside comes back`);
      expect(await js(`Boolean(__find('I rang them').querySelector('button.message-quote'))`), `${size}: the edited reply lost its quote`);
      await type('ng.'); await tab.key('Enter');
      await until(`Boolean(__find('I was saying.'))`, 'the message put aside was not sent');
      await shot('edited');

      // ---- someone replies: greyed; and during an edit ----
      const miaLast = (await call('mia', 'GET', chat)).json.messages.at(-1);
      await js(`__more('I was saying')`); await js(`__pick('Edit')`);
      await type(' And more');
      await post('sam', 'Go on.', miaLast.id);
      await until(`Boolean(__find('Go on.'))`, 'the answer was not drawn'); await sleep(150);
      same([await js('__about()'), await js('__box()')], [null, 'I was saying. And more'], `${size}: the edit ends and its words stay`);
      expect((await js('__note()')).includes('Not saved: Sam replied. Your words are in the box.'), `${size}: the status says ${q(await js('__note()'))}`);
      await js(`(() => { const b = document.getElementById('chat-input'); b.value = ''; b.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      same((await js(`__more('I was saying')`)).find((i) => i.label === 'Edit'), { label: 'Edit', hint: 'Sam replied', off: true }, `${size}: Edit once someone replied`);
      await shot('locked');
      await tab.key('Escape'); await sleep(150);

      // ---- what others do ----
      await js(`__reply('breakfast')`);
      const same2 = await post('sam', 'Typo hree.');
      await call('sam', 'PATCH', `${chat}/${same2.id}`, { text: 'Typo here.' });
      await until(`__words('Typo here.')?.edited === true`, 'someone else\'s edit does not show');
      await call('sam', 'PATCH', `${chat}/${first.id}`, { visibility: 'private' });
      await until(`__quote('Yes, until')?.tag === 'P'`, 'the quote of a private message stays');
      same((await js(`__quote('Yes, until')`)).text, 'The message this answers is gone.', `${size}: the quote of a private message`);
      same(await js('__about()'), null, `${size}: a reply being written to it`);
      expect(!(await js(`document.getElementById('messages').textContent`)).includes('by the river'), `${size}: its words are still on the page`);
      await shot('gone');
      await call('sam', 'PATCH', `${chat}/${first.id}`, { visibility: 'public' });
      await until(`__quote('Yes, until')?.tag === 'BUTTON'`, 'public again, it is not quoted');
      await call('sam', 'DELETE', `${chat}/${first.id}`);
      await until(`__quote('Yes, until')?.tag === 'P'`, 'the quote of a deleted message stays');

      // ---- your own made private: no Reply on it ----
      await js(`__more('I rang them')`); await js(`__pick('Make private')`); await sleep(400);
      await js(`document.getElementById('chat-view-assistant').click()`); await sleep(300);
      expect(await js(`__find('I rang them').querySelector('.message-acts [aria-label="Reply"]').hidden`), `${size}: Reply shows on a private message`);
      expect(await js('document.documentElement.scrollWidth - document.documentElement.clientWidth') <= 1, `${size}: the page scrolls sideways`);
      expect(!problems.length, `${size}: ${problems.join('; ')}`);
      await tab.close();
    }
  } finally {
    if (browser) await stopBrowser(browser.child, browser.dir);
    await stopServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const bin = findBrowser();
if (!bin) say('SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass.');
else {
  try { await live(bin); } catch (err) { failures.push(err.stack || String(err)); }
}
for (const f of failures) console.error('check-chat-reply-page: ' + f);
if (failures.length) process.exitCode = 1;
else if (bin) say('ok');
