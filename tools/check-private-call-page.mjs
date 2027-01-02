#!/usr/bin/env node
/*
 * check-private-call-page.mjs -- a private call's screen (GitHub #2244, #2249), live in headless Chromium against a throwaway
 * server, at 1280 and at 390 (tools/check-private-call.mjs covers the server, the words and how long it lasts):
 *   - the normal layout: the left nav with the temporary card and the person's places, no other space's card and no workspaces;
 *   - before joining, Join the call in the middle and who was asked; the phone is not blank, whatever is tapped or closed;
 *   - on the call, the tiles fill the area over the call bar, and nothing is under the bar (a phone: the tab bar);
 *   - the chat is its own: its title, who can read it, no Assistant and no commands (a slash is a word), what is written reaches it;
 *   - Away the card says so, and one press is back; the other leaving is said and ends nothing; Leave takes the card and the chat;
 *   - on a page of its own (Calendar) the same card is there, and its Leave ends it with the notice.
 * The media library is the stand-in (shots-livekit-stub.mjs): no real call is made here.
 * `--shots=<dir>`: also writes pictures, dark and light. Run it under the browser lock: flock /tmp/browser-checks.lock node <this>
 * With no Chromium it says SKIPPED (not a pass).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stopBrowser } from './browser-launch.mjs';
import { findBrowser, launch, freePort, stopServer, bootSeeded, Tab, sleep, driveScreen } from './shots.mjs';
import { waitForPage } from './lib/page-wait.mjs';

const say = (...a) => console.log('check-private-call-page:', ...a);
const failures = [];
const expect = (ok, text) => { if (!ok) failures.push(text); };
const shotsArg = process.argv.find((a) => a.startsWith('--shots='));
const SHOTS = shotsArg ? path.resolve(shotsArg.slice('--shots='.length)) : '';
const STUB = `localStorage.setItem('shots.call.people', '1'); if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => new AudioContext().createMediaStreamDestination().stream;`;

async function main() {
  const bin = findBrowser();
  if (!bin) { say('SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return 0; }
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'private-call-page-'));
  let server = null; let browser = null;
  try {
    const boot = await bootSeeded('travel', dir, await freePort());
    server = boot.server;
    const cookie = (w) => boot.cookies[w].map((c) => `${c.name}=${c.value}`).join('; ');
    const call = async (as, method, url, body) => (await fetch(server.base + url, { method, headers: { cookie: cookie(as), 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })).json().catch(() => ({}));
    browser = await launch(bin);
    for (const width of [1280, 390]) {
      const phone = width < 600;
      const at = (text) => `${width}: ${text}`;
      const invite = async () => {
        await call('mia', 'POST', '/api/presence', {});
        return (await call('admin', 'POST', '/api/asides/invite', { to: boot.ctx.mia })).aside.id;
      };
      const id = await invite();
      const tab = new Tab(browser.cdp, boot.ctx);
      await tab.open(width, 'light', true);
      await tab.cdp.send('Emulation.setDeviceMetricsOverride', { width, height: phone ? 800 : 760, deviceScaleFactor: 1, mobile: false }, tab.sid);
      await tab.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: STUB }, tab.sid);
      const settle = tab.settle.bind(tab);
      tab.settle = () => Promise.race([settle(), sleep(3000)]); // the call bar's meters never rest
      const page = `const all = (s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length); const words = (s) => all(s).map((e) => e.innerText.trim()); const box = (s) => { const r = all(s)[0]?.getBoundingClientRect(); return r ? { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height } : null; };`;
      const read = (expr) => tab.eval(`(() => { ${page} return (${expr}); })()`);
      const press = (sel, text = '') => read(`(() => { const e = all(${JSON.stringify(sel)}).find((x) => (x.textContent + (x.getAttribute('aria-label') || '')).includes(${JSON.stringify(text)})); if (!e) return false; e.click(); return true; })()`);
      const until = (expr, what) => waitForPage(read, expr, { what, timeoutMs: 8000, soft: true }).then((v) => { if (!v) failures.push(at(what)); return Boolean(v); });
      const shot = async (name) => {
        if (!SHOTS) return;
        for (const mode of ['light', 'dark']) {
          await tab.switchMode(mode); await sleep(600);
          const s = await tab.cdp.send('Page.captureScreenshot', { format: 'png' }, tab.sid);
          fs.writeFileSync(path.join(SHOTS, `${name}-${width}-${mode}.png`), Buffer.from(s.data, 'base64'));
        }
        await tab.switchMode('light');
      };
      const drawer = async (open) => { if (phone && (await read(`Boolean(box('.space-nav-temporary'))`)) !== open) { await press('#nav-toggle'); await sleep(500); } };
      const tabBar = (name) => press('.sdk-tabbar button', name);

      await driveScreen(tab, { id: 'private', as: 'admin', url: `/#join=${id}`, wait: '#no-call-join', space: true, call: true }, server.base, boot.cookies, boot.ctx);

      // Before joining.
      await until(`words('#no-call-empty').join() === 'Mia has been asked. No one is on the call yet.'`, 'the note says who was asked');
      expect((await read(`words('#no-call-join').join()`)) === 'Join the call', at('Join the call is there'));
      const mid = await read(`(() => { const a = box('#no-call'); const b = box('#no-call-join'); return a && b ? Math.abs((a.left + a.right) / 2 - (b.left + b.right) / 2) : 999; })()`);
      expect(mid < 4, at(`Join the call is in the middle of the call's area (off by ${mid})`));
      const area = await read(`box('#no-call')`);
      expect(area && area.height > 500, at('the call fills the middle before joining too'));
      await shot('1-before');
      await drawer(true);
      expect((await read(`words('.space-nav-temporary .sdk-space-card-name').join()`)) === 'Private with Mia', at('the temporary card, once'));
      expect((await read(`words('.space-nav-temporary .sdk-space-card-line').join()`)) === 'Temporary. Gone when you both leave.', at('and its line'));
      expect((await read(`all('.space-nav-temporary [aria-current="true"]').length`)) === 1, at('it is the open one'));
      const nav = await read(`words('.space-nav').join(' ')`);
      for (const place of ['Today', 'Calendar', 'All trips']) expect(nav.includes(place), at(`the left nav keeps ${place}`));
      expect((await read(`all('.space-nav-current .sdk-space-card, .space-nav-foot #space-nav-add').length`)) === 0, at('no other space\'s card and no New workspace'));
      expect((await read(`words('body').join().includes('Configuration')`)) === false, at('no Configuration'));
      await drawer(false);
      if (phone) {
        expect((await read(`words('.sdk-tabbar button').join('|')`)) === 'Call|Chat|Leave', at('the tab bar is Call, Chat, Leave'));
        for (const [name, go, there] of [['tapping Call again', () => tabBar('Call'), '#no-call-join'], ['Chat', () => tabBar('Chat'), '#chat-input'], ['closing Chat', () => press('#chat-close'), '#no-call-join']]) {
          await go(); await sleep(300);
          expect(await read(`Boolean(box(${JSON.stringify(there)}))`), at(`${name}: the page is not blank`));
        }
      }
      expect((await read(`words(${JSON.stringify(phone ? '#conference [data-module-name]' : '#call-head-name')}).join()`)).startsWith('Call'), at('the call is called Call'));
      expect((await read(`document.documentElement.scrollWidth <= innerWidth`)), at('nothing scrolls sideways'));

      // On the call. `under`: what is between the call bar and the floating tab bar besides that bar's own margin.
      await press('#no-call-join');
      await until(`all('#grid .tile').length === 2`, 'two tiles on the call');
      await sleep(600);
      const fill = await read(`(() => { const g = box('#grid'); const t = all('#grid .tile').map((e) => e.getBoundingClientRect()); const bar = box('#conference .video-bar'); return { side: Math.max(g.right - Math.max(...t.map((r) => r.right)), Math.min(...t.map((r) => r.left)) - g.left), end: g.bottom - Math.max(...t.map((r) => r.bottom)), under: (box('.sdk-tabbar') || { top: innerHeight }).top - (parseFloat(getComputedStyle(document.querySelector('.sdk-tabbar') || document.body).marginTop) || 0) - bar.bottom }; })()`);
      expect(fill.side <= 16 && fill.end <= 16, at(`the tiles fill the area (${JSON.stringify(fill)})`));
      expect(Math.abs(fill.under) <= 2, at(`nothing under the call bar (${fill.under})`));
      await shot('2-call');

      // The chat: Mia there, and what each writes.
      const stop = new AbortController();
      await fetch(`${server.base}/api/live?space=${id}`, { headers: { cookie: cookie('mia') }, signal: stop.signal });
      await call('mia', 'POST', `/api/spaces/${id}/chat`, { text: 'Have you got a minute?' });
      if (phone) await tabBar('Chat');
      await until(`words('#messages').join().includes('Have you got a minute?')`, 'her message is there');
      expect((await read(`words('#chat [data-module-name]').join()`)) === 'Private chat', at('it is called Private chat'));
      expect((await read(`words('#chat-private-note').join()`)) === 'Only you and Mia can read this. It is deleted when you both leave. A copy you save stays yours.', at('who can read it is said'));
      expect((await read(`document.querySelector('#chat-input').placeholder`)) === 'Message Mia', at('the box says Message Mia'));
      expect((await read(`all('#chat-views').length`)) === 0, at('no Assistant to switch to'));
      await read(`(() => { const i = document.querySelector('#chat-input'); i.value = '/ask is a word here'; i.dispatchEvent(new Event('input', { bubbles: true })); return 0; })()`);
      await sleep(300);
      expect((await read(`words('body').join().includes('Ask the Assistant')`)) === false, at('no commands are offered'));
      await read(`(document.querySelector('#chat-input').form.requestSubmit(), 0)`);
      await until(`words('#messages').join().includes('/ask is a word here')`, 'a slash is a word');
      const kept = await call('mia', 'GET', `/api/spaces/${id}/chat`);
      expect(kept.messages?.some((m) => m.text === '/ask is a word here'), at('and it reached the chat'));
      await shot('3-chat');
      await drawer(true);
      await press('.space-nav-temporary .sdk-space-card-menu');
      await sleep(400);
      expect((await read(`words('[role="menuitem"]').join('|')`)).endsWith('Leave'), at('the card\'s menu has Leave'));
      await shot('4-card-menu');
      await tab.key('Escape'); await sleep(300);
      await drawer(false);

      // Away on Home, then back.
      await press('.brand-home'); await sleep(900);
      await press('dialog[open] button', 'be Away');
      await until(`words('#call-away, .call-away').join().includes('Away') || words('.topbar').join().includes('Away')`, 'the top bar says Away');
      await drawer(true);
      await until(`words('.space-nav-temporary .sdk-space-card-line').join() === 'Away, still on the call'`, 'the card says Away');
      await shot('5-away');
      await press('.space-nav-temporary .sdk-space-card-link');
      await until(`all('#grid .tile, #chat-input').length > 0`, 'the card brings me back');

      // She leaves: said, and it goes on. Then I do.
      stop.abort();
      await call('mia', 'POST', `/api/asides/${id}/leave`, {});
      if (phone) await tabBar('Chat');
      await until(`words('#chat-private-gone').join() === 'Mia left. This closes when you leave too.'`, 'she left is said');
      expect((await read(`words('#messages').join().includes('Have you got a minute?')`)), at('and the chat is still there'));
      await shot('6-other-left');
      if (phone) await tabBar('Leave');
      else { await press('.space-nav-temporary .sdk-space-card-menu'); await sleep(400); await press('[role="menuitem"]', 'Leave'); }
      await sleep(500);
      await press('dialog[open] button', 'Leave');
      await until(`words('.sdk-toast').join().includes('Your private chat with Mia ended')`, 'the notice says it ended');
      await shot('7-ended');
      await drawer(true);
      expect((await read(`all('.space-nav-temporary .sdk-space-card').length`)) === 0, at('and the card is gone'));
      expect(((await call('admin', 'GET', '/api/presence')).asides || []).length === 0, at('and the server has none of it'));

      // On a page of its own.
      if (!phone) {
        const next = await invite();
        await call('mia', 'POST', `/api/asides/${next}/leave`, {});
        await tab.cdp.send('Page.navigate', { url: `${server.base}/calendar` }, tab.sid);
        await until(`words('.space-nav-temporary .sdk-space-card-name').join() === 'Private with Mia'`, 'Calendar has the card too');
        await press('.space-nav-temporary .sdk-space-card-menu'); await sleep(400);
        await press('[role="menuitem"]', 'Leave');
        await until(`words('.sdk-toast').join().includes('Your private chat with Mia ended')`, 'Leave there ends it');
        await until(`all('.space-nav-temporary .sdk-space-card').length === 0`, 'and the card goes');
      }
      const bad = tab.cdp.events.filter((m) => m.sessionId === tab.sid && m.method === 'Runtime.exceptionThrown').map((m) => m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      expect(!bad.length, at(`no page errors (${bad.join(' / ')})`));
      await tab.close();
    }
  } catch (err) {
    for (const f of failures) console.error('check-private-call-page: ' + f);
    throw err;
  } finally {
    if (browser) await stopBrowser(browser.child, browser.dir);
    await stopServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures.length) { for (const f of failures) console.error('check-private-call-page: ' + f); return 1; }
  say('ok');
  return 0;
}
process.exitCode = await main();
