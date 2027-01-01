#!/usr/bin/env node
/*
 * check-chat-layout.mjs -- how Chat's list is laid out (the design system's Chat messages, "Page"; Thomas, 2026-12-28).
 *   Without a browser: which messages are one run, where a day line goes and what it says (public/chat-list.js).
 *   Live in headless Chromium against a throwaway server, 1280 and 390 wide:
 *   - your own messages end at the right in a filled bubble with no name or face drawn; everyone else's start at the left with no
 *     fill, a face and a name;
 *   - a run shows the face and the name once, its messages closer than two speakers';
 *   - the day line and "You opened Chat"; no people icon on an ordinary message, one on a shared answer;
 *   - Reply and More: hidden and out of the way, shown on hover, on keyboard focus and after a tap; 44px on a touch screen;
 *   - Share and Make private are in More, and move the message between Discussion and Assistant;
 *   - a new message leaves the list at its end; nothing scrolls sideways; a question that fails says Not sent under its bubble;
 *   - the words reach 4.5 to 1 in every theme of the Design System, light and dark.
 * `--shots=<dir>` writes pictures. With no Chromium the live part says SKIPPED (not a pass).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { dayWord, readRows, RUN_MS } from '../public/chat-list.js';
import { contrast } from './lib/contrast.mjs';
import { stopBrowser } from './browser-launch.mjs';
import { findBrowser, launch, freePort, startServer, stopServer, Tab, sleep } from './shots.mjs';
import { PASSWORD } from './shots-seed.mjs';

const say = (...a) => console.log('check-chat-layout:', ...a);
const failures = [];
const expect = (ok, text) => { if (!ok) failures.push(text); };
const shotsArg = process.argv.find((a) => a.startsWith('--shots='));
const SHOTS = shotsArg ? path.resolve(shotsArg.slice('--shots='.length)) : '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

// ---- the rows, without a browser ----
{
  const t = (d, h, m) => new Date(2026, 9, d, h, m).getTime();
  const row = (who, at, alone = false) => ({ who, at, alone });
  const firsts = (rows) => readRows(rows).map((r) => r.first);
  assert.equal(RUN_MS, 5 * 60 * 1000);
  assert.deepEqual(readRows([row('sam', t(14, 18, 2)), row('sam', t(14, 18, 7)), row('sam', t(14, 18, 13)), row('mia', t(14, 18, 14)), row('sam', t(15, 7, 0))]),
    [{ day: true, first: 'top' }, { day: false, first: null }, { day: false, first: '' }, { day: false, first: '' }, { day: true, first: 'top' }], 'joined up to five minutes apart; a new speaker and a new day start again');
  assert.deepEqual(firsts([row('sam', t(14, 23, 59)), row('sam', t(15, 0, 1))]), ['top', 'top'], 'midnight ends a run');
  assert.deepEqual(firsts([row('sam', t(14, 9, 0)), { line: true }, row('sam', t(14, 9, 1))]), ['top', null, 'top'], 'a line between two messages ends a run');
  assert.deepEqual(firsts([row('mia', t(14, 9, 0), true), row('mia', t(14, 9, 1), true), row('mia', t(14, 9, 2))]), ['top', '', ''], 'a command or an answer stands alone');
  assert.deepEqual(firsts([row('', t(14, 9, 0)), row('', t(14, 9, 1))]), ['top', ''], 'nobody is not somebody');
  const now = new Date(2026, 9, 15, 0, 30);
  assert.equal(dayWord(t(15, 0, 1), now), 'Today');
  assert.equal(dayWord(t(14, 0, 1), now), 'Yesterday', 'the day before, not 24 hours');
  assert.equal(dayWord(t(13, 9, 0), now), new Date(2026, 9, 13).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }));
  assert.match(dayWord(new Date(2025, 9, 13), now), /2025/, 'another year is said');
}

const jarOf = (res) => res.headers.getSetCookie().map((c) => { const [nv] = c.split(';'); const i = nv.indexOf('='); return { name: nv.slice(0, i), value: nv.slice(i + 1) }; });
// Every shown row, as drawn. `find` gives one message by its own words, not by a reply's quote of them.
const HELP = `(() => { const m = document.getElementById('messages'); const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
  const seen = (e) => Boolean(e) && e.getClientRects().length > 0 && e.getBoundingClientRect().width > 2 && getComputedStyle(e).visibility !== 'hidden';
  window.__find = (words) => [...m.querySelectorAll('.message')].filter((e) => e.getClientRects().length && [...e.querySelector('.message-body').querySelectorAll(':scope > :not(button.message-quote)')].some((p) => p.textContent.includes(words))).pop();
  window.__row = (e) => { const body = e.querySelector('.message-body'); const acts = e.querySelector('.message-acts'); return { own: e.classList.contains('own'), first: e.dataset.first ?? null, box: box(body), row: box(e), fill: getComputedStyle(body).backgroundColor, face: seen(e.querySelector('.message-portrait')), name: seen(e.querySelector('.message-name')), said: e.querySelector('.message-name').textContent, shared: seen(e.querySelector('.message-shared')), acts: getComputedStyle(acts).opacity + ' ' + getComputedStyle(acts).pointerEvents, where: e.dataset.in }; };
  window.__lines = () => [...m.querySelectorAll('.chat-line')].filter((e) => e.getClientRects().length).map((e) => e.textContent);
  window.__list = () => ({ ...box(m), end: Math.round(m.scrollHeight - m.scrollTop - m.clientHeight), side: m.scrollWidth - m.clientWidth, page: document.documentElement.scrollWidth - document.documentElement.clientWidth });
  return true; })()`;
const POINT = { button: 'none', clickCount: 0 };
const NONE = /rgba\(0, 0, 0, 0\)|transparent/;

async function live(bin) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-layout-'));
  let server = null; let browser = null;
  try {
    server = await startServer(dir, await freePort(), 'first');
    const jars = {};
    const call = async (as, method, url, body, type = 'application/json') => {
      const headers = { 'content-type': type, accept: 'application/json', origin: server.base };
      if (jars[as]) headers.cookie = jars[as].map((c) => `${c.name}=${c.value}`).join('; ');
      const res = await fetch(server.base + url, { method, headers, body: body === undefined ? undefined : type === 'application/json' ? JSON.stringify(body) : body });
      let json = null; try { json = await res.json(); } catch { /* none */ }
      return { status: res.status, json, res };
    };
    const signIn = async (login) => { const r = await call('', 'POST', '/api/login', { login, password: PASSWORD }); if (r.status !== 200) throw new Error(`cannot sign in as ${login}: ${r.status}`); jars[login] = jarOf(r.res); };
    await signIn('admin');
    const keys = [];
    for (const [login, displayName] of [['mia', 'Mia Alvarez'], ['sam', 'Sam Okafor']]) keys.push((await call('admin', 'POST', '/api/users', { login, displayName, role: 'member', password: PASSWORD })).json.user.key);
    const space = (await call('admin', 'POST', '/api/spaces', { name: 'Camp', description: '', members: keys })).json.space;
    await signIn('mia'); await signIn('sam');
    const post = async (as, text, replyTo) => { const r = await call(as, 'POST', `/api/spaces/${space.id}/chat`, { text, replyTo }); if (r.status !== 200) throw new Error(`post as ${as}: ${r.status}`); return r.json.message; };
    await post('sam', 'Did anyone sort out the hotel?');
    await post('sam', 'Is breakfast included?');
    await post('mia', 'I think so.');
    const page = await post('mia', 'See [the page](https://example.com/hotel) for more.');
    await post('sam', '> typed by hand\n\nGood, thanks.', page.id);
    browser = await launch(bin);

    for (const size of [1280, 390]) {
      const at = `${size}`;
      const tab = new Tab(browser.cdp, { trip: space.id });
      await tab.open(size, 'light', false);
      if (size === 390) await tab.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true }, tab.sid);
      for (const c of jars.mia) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
      tab.problems = [];
      tab.cdp.listeners.push((m) => { if (m.sessionId === tab.sid && m.method === 'Runtime.exceptionThrown') tab.problems.push('uncaught: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)); });
      await tab.cdp.send('Page.navigate', { url: `${server.base}/#join=${space.id}` }, tab.sid);
      if (size === 390) {
        await sleep(1200);
        await tab.eval(`[...document.querySelectorAll('button, a')].filter((b) => b.getClientRects().length && /chat/i.test((b.getAttribute('aria-label') || '') + b.textContent))[0]?.click()`);
      }
      await tab.waitFor('#messages .message');
      await sleep(600); await tab.settle();
      await tab.eval(HELP);
      const row = (words) => tab.eval(`__row(__find(${JSON.stringify(words)}))`);
      const list = () => tab.eval('__list()');

      const L = await list();
      const sam = await row('Did anyone'); const sam2 = await row('Is breakfast'); const mia = await row('I think so.'); const mia2 = await row('See the page'); const reply = await row('Good, thanks');
      expect(!sam.own && sam.face && sam.name && sam.said === 'Sam Okafor' && NONE.test(sam.fill), `${at}: someone else's message is not a face and a name with plain words (${JSON.stringify(sam)})`);
      const column = await tab.eval(`(() => { const r = document.querySelector('#messages .chat-line').getBoundingClientRect(); return { l: r.left, r: r.right }; })()`);
      expect(sam.box.l - column.l <= 41, `${at}: someone else's words do not start at the left (${sam.box.l} from ${column.l})`);
      expect(mia2.own && !mia2.face && !mia2.name && !NONE.test(mia2.fill), `${at}: your own message is not a bubble with no name or face (${JSON.stringify(mia2)})`);
      expect(Math.abs(column.r - mia2.box.r) <= 1 && mia2.box.l - column.l > 40, `${at}: your own bubble is not at the right (${JSON.stringify(mia2.box)} in ${JSON.stringify(column)})`);
      expect(mia2.said === 'Mia Alvarez', `${at}: your own name is not there for a screen reader`);
      expect(sam.first === 'top' && sam2.first === null && !sam2.face && !sam2.name && mia.first === '' && mia2.first === null && reply.first === '', `${at}: the runs are not joined (${[sam, sam2, mia, mia2, reply].map((r) => JSON.stringify(r.first))})`);
      expect(sam2.box.t - sam.box.b < mia.box.t - sam2.box.b, `${at}: a run is not closer than two speakers`);
      expect(![sam, sam2, mia, mia2, reply].some((r) => r.shared), `${at}: an ordinary message carries the people icon`);
      expect(JSON.stringify(await tab.eval('__lines()')) === JSON.stringify(['Today', 'You opened Chat']), `${at}: the lines are ${JSON.stringify(await tab.eval('__lines()'))}`);
      expect(await tab.eval(`__find('Good, thanks').querySelector('.message-quote > b')?.textContent`) === 'Mia Alvarez', `${at}: a reply's quote does not name who said it on a line of its own`);
      expect(L.end <= 1 && L.side <= 0 && L.page <= 1, `${at}: the list is not at its end, or scrolls sideways (${JSON.stringify(L)})`);
      expect([sam, sam2, mia, mia2].every((r) => r.acts === '0 none'), `${at}: Reply and More show, or take a click, before anyone points (${mia.acts})`);

      if (size === 1280) {
        // Hover, then the keyboard.
        await tab.mouse('mouseMoved', sam2.box.l + 20, (sam2.box.t + sam2.box.b) / 2, POINT); await sleep(100);
        expect((await row('Is breakfast')).acts === '1 auto' && (await row('Did anyone')).acts === '0 none', `${at}: pointing at a message does not show its own buttons alone`);
        if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'hover-1280-light.png'), await tab.shoot(false));
        const bar = await tab.eval(`(() => { const b = __find('Is breakfast').querySelector('.message-acts').getBoundingClientRect(); return { x: b.right - 12, y: b.top + b.height / 2 }; })()`);
        await tab.mouse('mouseMoved', bar.x, bar.y, POINT); await sleep(100);
        expect((await row('Is breakfast')).acts === '1 auto', `${at}: the buttons go before the pointer reaches them`);
        await tab.mouse('mouseMoved', 5, 5, POINT);
        await tab.eval(`__find('I think so').querySelector('.message-acts button').focus({ focusVisible: true })`); await sleep(100);
        expect((await row('I think so')).acts === '1 auto', `${at}: keyboard focus does not show the buttons`);
        expect(JSON.stringify(await tab.eval(`[...__find('See the page').querySelectorAll('.message-acts button')].map((b) => b.getAttribute('aria-label'))`)) === '["Reply","More"]', `${at}: the buttons are not Reply and More`);
        await tab.eval('document.activeElement.blur()');
      } else {
        // A tap shows them, one message at a time; each is a 44px target and covers none of the message's own words.
        const tap = (words) => tab.eval(`__find(${JSON.stringify(words)}).querySelector('.message-body').click()`);
        await tap('Is breakfast'); await tap('See the page'); await sleep(100);
        expect((await row('See the page')).acts === '1 auto' && (await row('Is breakfast')).acts === '0 none', `${at}: a tap does not show one message's buttons`);
        const hit = await tab.eval(`(() => { const e = __find('See the page'); const b = [...e.querySelectorAll('.message-acts button')].map((x) => { const r = x.getBoundingClientRect(); return [r.width, r.height]; }); const a = e.querySelector('.message-acts').getBoundingClientRect(); return { b, over: a.bottom - e.querySelector('.message-body').getBoundingClientRect().top, left: a.left, coarse: matchMedia('(pointer: coarse)').matches }; })()`);
        expect(hit.coarse && hit.b.length === 2 && hit.b.every(([w, h]) => w >= 44 && h >= 44), `${at}: Reply and More are not 44px targets (${JSON.stringify(hit)})`);
        expect(hit.over <= 8 && hit.left >= 0, `${at}: the buttons cover the words (${JSON.stringify(hit)})`);
        if (SHOTS) fs.writeFileSync(path.join(SHOTS, 'tap-390-light.png'), await tab.shoot(false));
        await tap('See the page');
        expect((await row('See the page')).acts === '0 none', `${at}: a second tap does not put them away`);
      }

      // More: the date on top, Make private there; the message leaves the Discussion, and Share brings it back.
      const more = (words) => tab.eval(`(() => { __find(${JSON.stringify(words)}).querySelector('.message-acts [aria-label="More"]').click(); return [...document.querySelectorAll('.host-menu .host-menu-item')].map((b) => b.textContent.trim()); })()`);
      const pick = async (word) => { await tab.eval(`[...document.querySelectorAll('.host-menu .host-menu-item')].find((b) => b.textContent.trim().startsWith(${JSON.stringify(word)})).click()`); await sleep(500); };
      const items = await more('I think so.');
      expect(items.includes('Make private') && items.includes('Reply') && items.includes('Delete'), `${at}: More on your own message holds ${JSON.stringify(items)}`);
      expect(/\d/.test(await tab.eval(`document.querySelector('.host-menu .host-menu-heading')?.textContent || ''`)), `${at}: More does not say when it was sent`);
      await tab.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`); await sleep(150);
      await more('See the page'); await pick('Make private');
      expect(!(await tab.eval(`Boolean(__find('See the page'))`)), `${at}: a message made private still shows in the Discussion`);
      await tab.eval(`document.getElementById('chat-view-assistant').click()`); await sleep(300);
      const priv = await row('See the page');
      expect(priv.first === 'top' && priv.where === 'assistant' && JSON.stringify(await tab.eval('__lines()')) === '["Today"]', `${at}: the Assistant does not start its own day and run (${JSON.stringify(priv)}, ${JSON.stringify(await tab.eval('__lines()'))})`);
      await more('See the page'); await pick('Share');
      await tab.eval(`document.getElementById('chat-view-discussion').click()`); await sleep(300);
      expect((await row('See the page')).first === null, `${at}: shared again, it does not join its run`);

      // A shared answer has the icon, a private one has not; a question that cannot be sent says so under its bubble.
      await tab.eval(`window.__of = window.fetch, window.fetch = function (u, o) { if (/\\/ai$/.test(String(u)) && o && o.method === 'POST') { if (window.__answer) { const a = window.__answer; window.__answer = null; return Promise.resolve(new Response(JSON.stringify(a), { status: 200, headers: { 'content-type': 'application/json' } })); } return Promise.reject(new TypeError('no network')); } if (/\\/ai(\\/|\\?|$)/.test(String(u))) return Promise.resolve(new Response(JSON.stringify({ available: true }), { status: 200, headers: { 'content-type': 'application/json' } })); return window.__of.apply(this, arguments); }, true`);
      const now = await tab.eval('Date.now()');
      const stored = (id, kind, text, extra = {}) => ({ id, by: keys[0], who: kind === 'ai' ? 'AI' : 'Mia Alvarez', text, at: now, kind, command: 'ai', visibility: 'private', ...extra });
      await tab.eval(`document.getElementById('chat-view-assistant').click()`); await sleep(500);
      const ask = async (words) => { await tab.typeInto('#chat-input', words); await tab.key('Enter'); await sleep(700); };
      await tab.eval(`window.__answer = ${JSON.stringify({ question: stored('aaaaaaaaaa01', 'command', 'Where is the nearest baker?'), message: stored('aaaaaaaaaa02', 'ai', 'Two doors down.', { visibility: 'public', question: { who: 'Mia Alvarez', text: 'Where is the nearest baker?' } }) })}, true`);
      await ask('Where is the nearest baker?');
      const answered = await tab.eval(`Boolean(__find('Two doors down'))`);
      expect(answered, `${at}: the stand-in answer was not drawn`);
      if (answered) {
        const q = await tab.eval(`__row(__find('Where is the nearest baker?').classList.contains('own') ? __find('Where is the nearest baker?') : [...document.querySelectorAll('#messages .message.own')].filter((e) => e.textContent.includes('nearest baker')).pop())`);
        const a = await row('Two doors down');
        expect(q.own && !q.face && !q.name && !NONE.test(q.fill), `${at}: your question is not in your bubble (${JSON.stringify(q)})`);
        expect(a.shared && !a.own && a.face && a.name && NONE.test(a.fill), `${at}: a shared answer is not plain words with the people icon (${JSON.stringify(a)})`);
      }
      await ask('Will it rain on Sunday?');
      const unsent = await tab.eval(`(() => { const e = document.querySelector('#messages .message[data-unsent]'); if (!e) return null; const b = e.querySelector('.message-body').getBoundingClientRect(); const u = e.querySelector('.message-unsent'); const r = u.getBoundingClientRect(); return { words: e.querySelector('.message-body').textContent, said: u.querySelector('.message-unsent-word').textContent, why: u.querySelector('.message-unsent-why').textContent, again: u.querySelector('button').textContent, under: r.top >= b.bottom, right: Math.abs(r.right - b.right) <= 1, inside: e.querySelector('.message-body').contains(u) }; })()`);
      expect(unsent && unsent.words === 'Will it rain on Sunday?' && unsent.said === 'Not sent' && unsent.why && unsent.again === 'Send again' && unsent.under && unsent.right && !unsent.inside, `${at}: a question that failed does not say Not sent under its bubble (${JSON.stringify(unsent)})`);
      if (SHOTS) for (const mode of ['light', 'dark']) { await tab.switchMode(mode); await sleep(200); fs.writeFileSync(path.join(SHOTS, `assistant-${size}-${mode}.png`), await tab.shoot(false)); }

      // The words, in every theme and both modes: 4.5 to 1 on what is under them.
      if (size === 1280) {
        const WORDS = `(() => { const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true });
          const under = (e) => { const up = []; for (let n = e; n; n = n.parentElement) up.push(getComputedStyle(n).backgroundColor); cx.globalCompositeOperation = 'source-over'; cx.fillStyle = '#fff'; cx.fillRect(0, 0, 1, 1); for (const c of up.reverse()) { cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); } return [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
          const ink = (e) => { const bg = under(e); cx.fillStyle = getComputedStyle(e).color; cx.fillRect(0, 0, 1, 1); return { fg: [...cx.getImageData(0, 0, 1, 1).data].slice(0, 3), bg }; };
          return ['.message.own .message-body', '.message.own .text a', '.message:not(.own) .message-body', '.message-name', '.message-head > .message-when', '.message-command', '.chat-line', '.message-quote', '.message .text blockquote', '.message-unsent-word', '.message-unsent-why'].flatMap((s) => { const e = [...document.querySelectorAll('#messages ' + s)].pop(); return e ? [{ s, ...ink(e) }] : [{ s, none: true }]; }); })()`;
        let least = { ratio: 99 };
        for (const theme of fs.readdirSync(new URL('../public/design-system/themes/', import.meta.url)).filter((f) => f.endsWith('.css'))) {
          await tab.eval(`new Promise((ok) => { document.getElementById('__theme')?.remove(); const l = document.createElement('link'); l.id = '__theme'; l.rel = 'stylesheet'; l.href = '/design-system/themes/${theme}'; l.onload = l.onerror = ok; document.head.append(l); })`);
          for (const mode of ['light', 'dark']) {
            await tab.switchMode(mode); await sleep(150);
            for (const w of await tab.eval(WORDS)) {
              if (w.none) { failures.push(`${w.s} is not on the page to measure`); continue; }
              const ratio = contrast(w.fg, w.bg);
              if (ratio < least.ratio) least = { ratio, s: w.s, theme, mode };
              expect(ratio >= 4.5, `${theme} ${mode}: ${w.s} is ${ratio.toFixed(2)} to 1`);
            }
          }
        }
        say(`the faintest words: ${least.s}, ${least.ratio.toFixed(2)} to 1 (${least.theme}, ${least.mode})`);
      }
      expect(tab.problems.filter((p) => !/no network|\/ai/.test(p)).length === 0, `${at}: ${tab.problems.join('; ')}`);
      await tab.close();
    }
  } finally {
    if (browser) await stopBrowser(browser.child, browser.dir);
    await stopServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const bin = findBrowser();
if (!bin) say('SKIPPED the live part. No Chromium found (set CHROME_PATH). This is not a pass; only the rows were checked.');
else {
  try { await live(bin); } catch (err) { failures.push(err.stack || String(err)); }
}
for (const f of failures) console.error('check-chat-layout: ' + f);
if (failures.length) process.exitCode = 1;
else say('ok');
