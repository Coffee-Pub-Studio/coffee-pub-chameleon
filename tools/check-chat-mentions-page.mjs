#!/usr/bin/env node
/*
 * check-chat-mentions-page.mjs -- naming people in Chat on the page (GitHub #2304; public/mentions.js, space.js, brand.js, today.js), live in
 * headless Chromium against a throwaway server, 1280 and 390 wide, as Mia with Sam (a moderator) and Lee talking through the API:
 *   - "@" opens the list above the box: names with the typed part bold, Away, the keyboard and the press; Escape closes it alone, and it
 *     is never there in the Assistant, after a "/" or for a guest; everyone is offered to a moderator only, last;
 *   - a name in a message is marked, mine filled, never in code; an edit adds and takes marks;
 *   - a message that names me: a toast and "@1" on Chat until I have seen it, neither when it comes while I read; the bell's line and
 *     Home's line go to the message, entering the space when needed; opening the bell leaves Home's line, seeing the message takes it.
 * `--shots=<dir>` writes pictures, light and dark. With no Chromium it says SKIPPED (not a pass).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stopBrowser } from './browser-launch.mjs';
import { findBrowser, launch, freePort, startServer, stopServer, Tab, sleep } from './shots.mjs';
import { PASSWORD } from './shots-seed.mjs';

const say = (...a) => console.log('check-chat-mentions-page:', ...a);
const failures = [];
const expect = (ok, text) => { if (!ok) failures.push(text); };
const same = (got, want, what) => expect(JSON.stringify(got) === JSON.stringify(want), `${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
const shotsArg = process.argv.find((a) => a.startsWith('--shots='));
const SHOTS = shotsArg ? path.resolve(shotsArg.slice('--shots='.length)) : '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const HELP = `(() => { const $ = (id) => document.getElementById(id);
  window.__find = (words) => [...$('messages').querySelectorAll('.message')].filter((e) => e.textContent.includes(words)).pop();
  window.__list = () => { const m = document.querySelector('#chat-form .mention-menu'); if (!m) return null; const r = m.getBoundingClientRect(); const box = $('chat-input').getBoundingClientRect(); const rows = [...m.children];
    return { names: rows.map((o) => o.querySelector('.mention-name').textContent), bold: rows.map((o) => o.querySelector('b')?.textContent || ''), hints: rows.map((o) => o.querySelector('.host-menu-hint')?.textContent || ''), on: rows.findIndex((o) => o.getAttribute('aria-selected') === 'true'), faces: rows.filter((o) => o.querySelector('.sdk-avatar, .mention-everyone')).length,
      above: r.bottom <= box.top, inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0, h: Math.min(...rows.map((o) => o.getBoundingClientRect().height)), active: $('chat-input').getAttribute('aria-activedescendant') === rows.find((o) => o.getAttribute('aria-selected') === 'true')?.id, expanded: $('chat-input').getAttribute('aria-expanded') }; };
  window.__names = (words) => [...__find(words).querySelectorAll('.cm-mention')].map((e) => [e.textContent, e.classList.contains('mention-you')]);
  window.__box = () => $('chat-input').value;
  window.__toasts = () => [...document.querySelectorAll('.sdk-toasts .sdk-toast')].map((t) => t.textContent.replace(/\\s+/g, ' ').trim());
  window.__badge = () => { const seen = (e) => e && !e.hidden && e.getClientRects().length; const rail = $('side-column-rail-unread'); if (seen(rail)) return [rail.textContent, $('side-column-rail-chat').getAttribute('aria-label')];
    const chat = document.querySelector('.sdk-tabbar-tab[data-builtin="chat"]'); const tab = chat?.getClientRects().length ? chat : $('subnav-more'); const b = tab?.querySelector('.sdk-badge-micro'); return seen(b) ? [b.textContent, tab.getAttribute('aria-label')] : null; };
  window.__top = () => { $('messages').scrollTop = 0; };
  return true; })()`;

async function live(bin) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-mentions-'));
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
    for (const [login, displayName] of [['mia', 'Mia Alvarez'], ['sam', 'Sam Okafor'], ['lee', 'Lee Moreau'], ['mina', 'Mina Park'], ['leo', 'Leo Brandt']]) keys.push((await call('admin', 'POST', '/api/users', { login, displayName, role: 'member', password: PASSWORD })).json.user.key);
    const [mia, sam, lee] = keys;
    for (const login of ['mia', 'sam', 'lee']) await signIn(login);
    browser = await launch(bin);

    for (const size of [1280, 390]) {
      const space = (await call('admin', 'POST', '/api/spaces', { name: `Camp ${size}`, description: '', members: keys })).json.space;
      const chat = `/api/spaces/${space.id}/chat`;
      const post = async (as, text, mentions = [], more = {}) => (await call(as, 'POST', chat, { text, mentions, ...more })).json.message;
      await call('admin', 'PATCH', `/api/users/${sam}/spaces/${space.id}`, { level: 'moderator' });
      await post('lee', 'Morning, everyone. The tickets are on my phone.');
      for (let i = 0; i < 9; i += 1) await post(i % 3 ? 'mia' : 'lee', `Line ${i} of the talk before it.`);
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
        for (const mode of ['light', 'dark']) { await tab.switchMode(mode); await sleep(150); fs.writeFileSync(path.join(SHOTS, `mention-${name}-${size}-${mode}.png`), await tab.shoot(false)); }
        await tab.switchMode('light');
      };
      const until = async (code, what) => { for (let i = 0; i < 40; i += 1) { if (await js(code)) return true; await sleep(100); } expect(false, `${size}: ${what}`); return false; };
      const type = async (words) => { await js(`(() => { const b = document.getElementById('chat-input'); b.focus(); b.setSelectionRange(b.value.length, b.value.length); })()`); await tab.cdp.send('Input.insertText', { text: words }, tab.sid); };

      const where = async (is, what) => until(`(() => { const e = __find(${q(is)}); if (!e) return false; const r = e.getBoundingClientRect(); const l = document.getElementById('messages').getBoundingClientRect(); return r.height > 0 && r.top >= l.top - 1 && r.top < l.bottom && e.classList.contains('jumped'); })()`, what);

      // ---- the list ----
      same(await js(`document.getElementById('chat-input').placeholder.startsWith('Message, @')`), true, `${size}: the hint`);
      await type('Ask @'); await until('Boolean(__list())', 'the list does not open');
      let list = await js('__list()');
      same([list.names, list.on, list.above, list.inside, list.faces, list.active, list.expanded], [['admin', 'Lee Moreau', 'Leo Brandt', 'Mina Park', 'Sam Okafor'], 0, true, true, 5, true, 'true'], `${size}: the list`);
      expect(list.hints.slice(0, 4).every((h) => h === 'Away'), `${size}: who is not here: ${q(list.hints)}`);
      if (size === 390) expect(list.h >= 44, `${size}: a row is ${list.h}px to press`);
      await type('le'); await sleep(150);
      list = await js('__list()');
      same([list.names, list.bold], [['Lee Moreau', 'Leo Brandt'], ['Le', 'Le']], `${size}: typing narrows it`);
      await shot('list');
      await tab.key('ArrowDown'); same((await js('__list()')).on, 1, `${size}: the arrow`);
      await tab.key('ArrowDown'); same((await js('__list()')).on, 0, `${size}: round again`);
      await tab.key('Escape'); await sleep(50);
      same([await js('__list()'), await js('__box()')], [null, 'Ask @le'], `${size}: Escape closes the list alone`);
      await js(`__find('Morning, everyone').querySelector('.message-acts [aria-label="Reply"]').click()`);
      await type(' '); await type('@le'); await until('Boolean(__list())', 'the list in a reply');
      await tab.key('Escape'); await sleep(50);
      same([await js('__list()'), await js(`document.getElementById('chat-about').hidden`)], [null, false], `${size}: Escape leaves the reply`);
      await tab.key('Escape'); await sleep(50);
      await js(`(() => { const b = document.getElementById('chat-input'); b.value = 'Ask @le'; })()`);
      await type('e'); await until('Boolean(__list())', 'typing on opens it');
      await tab.key('Enter'); await sleep(80);
      same([await js('__list()'), await js('__box()'), await js(`document.activeElement?.id`)], [null, 'Ask @Lee Moreau ', 'chat-input'], `${size}: Enter takes the name and sends nothing`);
      await type('or @mi'); await until('Boolean(__list())', 'a second name');
      await js(`document.querySelector('.mention-menu [role=option]').click()`);
      await type('about `@Lee Moreau`'); await tab.key('Enter');
      await until(`Boolean(__find('Ask @Lee'))`, 'it was not sent');
      same(await js(`__names('Ask @Lee')`), [['@Lee Moreau', false], ['@Mina Park', false]], `${size}: the names in it, none in code`);
      same((await call('mia', 'GET', chat)).json.messages.at(-1).mentions.map((m) => m.key).sort(), [lee, keys[3]].sort(), `${size}: who it names`);
      await type('By hand @Sam Okafor, yes'); await sleep(200); await tab.key('Enter');
      await until(`__find('By hand') && __names('By hand').length === 1`, 'a name typed out is not marked');
      await type('@ev'); await sleep(300); same(await js('__list()'), null, `${size}: everyone is not a member's to name`);
      await js(`(() => { const b = document.getElementById('chat-input'); b.value = ''; b.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await type('/x @le'); await sleep(250); same(await js('__list()'), null, `${size}: after a slash`);
      await js(`(() => { const b = document.getElementById('chat-input'); b.value = ''; b.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await js(`document.getElementById('chat-view-assistant').click()`);
      await type('@le'); await sleep(250); same(await js('__list()'), null, `${size}: in the Assistant`);
      await js(`(() => { const b = document.getElementById('chat-input'); b.value = ''; b.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await js(`document.getElementById('chat-view-discussion').click()`);

      // ---- named while reading: marked, and nothing else ----
      const here = await post('lee', '@Mia Alvarez and @Sam Okafor, the gate is 12', [mia, sam]);
      await until(`Boolean(__find('the gate is 12'))`, 'it does not come');
      same(await js(`__names('the gate is 12')`), [['@Mia Alvarez', true], ['@Sam Okafor', false]], `${size}: mine is filled`);
      await sleep(1200);
      same([(await js('__toasts()')).filter((t) => /mentioned|replied/.test(t)), await js('__badge()')], [[], null], `${size}: read as it came`);
      const waiting = async () => (await call('mia', 'GET', '/api/today')).json.mentions.map((m) => m.title);
      same(await waiting(), [], `${size}: and seen`);
      await post('sam', '@everyone dinner at eight', ['@everyone']);
      await until(`__find('dinner at eight') && __names('dinner at eight')[0]?.[1] === true`, 'everyone is me too');
      for (let i = 0; i < 30 && (await waiting()).length; i += 1) await sleep(100);
      same(await waiting(), [], `${size}: everyone, seen too`);
      await shot('names');
      await call('lee', 'PATCH', `${chat}/${here.id}`, { text: 'The gate is 14, @Sam Okafor', mentions: [sam] });
      await until(`__find('The gate is 14') && __names('The gate is 14').length === 1`, 'an edit that takes my name out');

      // ---- named elsewhere ----
      await js(`document.getElementById('messages').scrollTop = 0`); await sleep(300);
      const close = size === 390 ? `[...document.querySelectorAll('.sdk-tabbar-tab')].find((t) => !t.matches('[data-builtin="chat"]') && t.getClientRects().length)?.click()` : `document.getElementById('side-column-toggle')?.click()`;
      await js(close); await sleep(700);
      expect(!(await js(`document.getElementById('messages').getClientRects().length > 0`)), `${size}: Chat is still in sight`);
      const asked = await post('lee', '@Mia Alvarez can you bring the train tickets?', [mia]);
      await until(`__badge()?.[0] === '@1'`, 'Chat does not say @1');
      expect(/1 mentions you$/.test((await js('__badge()'))[1]), `${size}: its name says ${q(await js('__badge()'))}`);
      await until(`__toasts().some((t) => t.includes('mentioned you'))`, 'no toast');
      expect((await js('__toasts()')).some((t) => t.includes('Lee mentioned you') && t.includes('train tickets')), `${size}: the toast: ${q(await js('__toasts()'))}`);
      await shot('count');
      for (let i = 0; i < 14; i += 1) await post(i % 2 ? 'sam' : 'lee', `And ${i} more after it.`);
      await js(`document.getElementById('notifications-bell').click()`); await until(`Boolean(document.querySelector('.bell-notice[data-setup]'))`, 'the bell has no line');
      await shot('bell');
      same(await waiting(), ['Lee mentioned you'], `${size}: opening the bell is not seeing it`);
      await js(`document.querySelector('.bell-notice[data-setup]').click()`);
      await where('train tickets', 'the bell does not go to the message');
      await until('__badge() === null || !__badge()[0].startsWith("@")', 'seen, the @ stays');
      await sleep(300);
      same(await waiting(), [], `${size}: and off Home`);
      await shot('jump');

      // ---- Home, and back in by its address ----
      const mine = (await call('mia', 'POST', chat, { text: 'Who has the map?' })).json.message;
      await tab.cdp.send('Page.navigate', { url: 'about:blank' }, tab.sid); await sleep(400);
      await post('lee', '@Mia Alvarez are you there?', [mia]);
      await post('sam', 'I do.', [], { replyTo: mine.id });
      await call('admin', 'DELETE', `${chat}/${(await post('lee', '@Mia Alvarez oops', [mia])).id}`);
      await tab.cdp.send('Page.navigate', { url: `${server.base}/` }, tab.sid);
      await js('sessionStorage.clear()').catch(() => {});
      await tab.cdp.send('Page.navigate', { url: `${server.base}/?home` }, tab.sid);
      await tab.waitFor('#today-then [data-mention]'); await sleep(900); await js(HELP);
      const rows = await js(`[...document.querySelectorAll('#today-then [data-mention]')].map((r) => [r.querySelector('.sdk-row-title').textContent, r.querySelector('.sdk-row-sub').textContent])`);
      same(rows, [['Sam replied to you', `Camp ${size} · I do.`], ['Lee mentioned you', `Camp ${size} · @Mia Alvarez are you there?`]], `${size}: Home's lines`);
      await shot('home');
      await js(`[...document.querySelectorAll('#today-then [data-mention="mention"]')][0].click()`);
      await until(`document.body.classList.contains('in-space') && Boolean(document.querySelector('#messages .message'))`, 'the line does not enter');
      await where('are you there?', 'Home does not go to the message');
      await sleep(900);
      same((await waiting()).includes('Lee mentioned you'), false, `${size}: and it is seen`);
      const last = (await call('mia', 'GET', chat)).json.messages.find((m) => m.text === 'I do.');
      await tab.cdp.send('Page.navigate', { url: `${server.base}/?chat=${space.id}#message-${last.id}` }, tab.sid);
      await sleep(600); await tab.waitFor('#messages .message'); await js(HELP);
      await where('I do.', 'the address does not go to the message');
      same(await js('location.search + location.hash'), '', `${size}: the address is put back`);

      // ---- entering with one further up: it waits until it is scrolled to ----
      await tab.cdp.send('Page.navigate', { url: 'about:blank' }, tab.sid); await sleep(400);
      await post('lee', '@Mia Alvarez the one further up', [mia]);
      let end = null;
      for (let i = 0; i < 16; i += 1) end = await post(i % 2 ? 'sam' : 'lee', `Later ${i}.`);
      await tab.cdp.send('Page.navigate', { url: `${server.base}/?chat=${space.id}#message-${end.id}` }, tab.sid);
      await sleep(600); await tab.waitFor('#messages .message'); await js(HELP);
      await where('Later 15.', 'the newest message'); await sleep(1500);
      same([await waiting(), (await js('__badge()'))?.[0] ?? (size === 390 ? 'none' : '@1')], [['Lee mentioned you'], '@1'], `${size}: out of sight it still waits`);
      await js(`__find('the one further up').scrollIntoView()`);
      for (let i = 0; i < 40 && (await waiting()).length; i += 1) await sleep(100);
      same(await waiting(), [], `${size}: scrolled to, it is seen`);

      // ---- a moderator: everyone, last ----
      for (const c of jars.sam) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
      await tab.cdp.send('Page.navigate', { url: `${server.base}/?chat=${space.id}#message-${last.id}` }, tab.sid);
      await sleep(600); await tab.waitFor('#messages .message'); await js(HELP); await where('I do.', 'Sam in Chat');
      await type('@'); await until('Boolean(__list())', 'his list');
      list = await js('__list()');
      same([list.names.at(-1), list.on, list.hints.at(-1)], ['everyone', 0, 'Tells 5 people'], `${size}: everyone`);
      await shot('everyone');
      // ---- a guest: no list, and no word of it ----
      const link = (await call('admin', 'POST', `/api/spaces/${space.id}/guest-link`, {})).json.space.guestToken;
      await tab.cdp.send('Network.clearBrowserCookies', {}, tab.sid);
      await tab.cdp.send('Page.navigate', { url: `${server.base}/guest/${link}` }, tab.sid);
      await tab.waitFor('#guest-join:not([hidden]) #guest-name');
      await js(`(() => { document.getElementById('guest-name').value = 'Gil'; document.getElementById('guest-join').requestSubmit(); return true; })()`);
      await sleep(1500); await js(HELP);
      if (size === 390) await js(`document.querySelector('.sdk-tabbar-tab[data-builtin="chat"]')?.click()`);
      else await js(`(() => { const b = document.getElementById('side-column-rail-chat'); if (b.getClientRects().length) b.click(); })()`);
      await until(`document.getElementById('chat-input').getClientRects().length > 0 && Boolean(document.querySelector('#messages .message'))`, 'the guest has no Chat');
      await sleep(300);
      await type('@le'); await sleep(300);
      same([await js('__list()'), await js(`/^(Send a message|Type)/.test(document.getElementById('chat-input').placeholder)`)], [null, true], `${size}: a guest: ${await js(`document.getElementById('chat-input').placeholder`)}`);
      const left = (await call('mia', 'GET', '/api/notifications')).json.notifications.map((x) => x.id);
      await call('mia', 'POST', '/api/notifications/read', { seen: left });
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
for (const f of failures) console.error('check-chat-mentions-page: ' + f);
if (failures.length) process.exitCode = 1;
else if (bin) say('ok');
