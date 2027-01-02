#!/usr/bin/env node
/*
 * check-get-started-page.mjs -- Get started on Today, the page's half (GitHub #2270, public/get-started.js), live in headless Chromium
 * against a throwaway server, at 1280 and 390, for a new owner and a member:
 *   - the card is first in Today with its rows, its groups one under another, their rows in two columns at 1280 and one at 390, the rows side by side
 *     one height for one to eight rows with a tall one in either column;
 *     exactly one Start, on the first open row, and it is Today's one Primary button; a done row opens nothing; nothing scrolls sideways;
 *   - Skip folds the row and keeps the focus in the card, Undo opens it again; the count in the head and the menu follow;
 *   - Set up your profile opens Profile over the page, and what was done there is ticked once it is closed;
 *   - Hide takes the card away and says where it went; the account menu's "Get started (n left)" brings it back, from Home, from inside a
 *     space (which goes Home, the space kept) and from another page;
 *   - the picture is the template's, one piece a step, drawn or an outline as its row says; the steps bar and the counts agree; its file
 *     is not read while the card is hidden; a template's own scene is drawn, and a scene the page does not know is the shopfront;
 *   - what was done plays once when the person is back: the row, its step and its piece move, a group done throws a small burst, the whole
 *     list a larger one that the first press ends; a reload plays nothing again; with reduced motion nothing is thrown or moved;
 *   - everything done: the head alone, "All set", its close beside the words on a phone, gone for good once closed; the menu still opens the list;
 *   - the terms, a call check and your email are not offered where they do not exist;
 *   - where the server has a Google app, Sign in with Google in Manage over Home opens Google in a new tab (never the frame),
 *     the sign-in finishes there with the fake Google, and Manage shows the account when the person comes back;
 *   - the camera and microphone check (Chromium's fake devices): blocked says how to allow it; closed, nothing is ticked and both are let
 *     go; with no camera the microphone is enough; Choose light or dark applies and keeps the pick;
 *   - Say hello opens a space's chat ready to type, Look around a space is ticked by opening a tool and not by the Dashboard, Add a
 *     friend opens Members and is ticked by asking;
 *   - Choose your notices opens Profile > Notices and is ticked once a switch is set there, not by looking; with mail set up, Add your
 *     email opens the address field there and no row has a Notices link (GS_SHOTS=<dir> keeps screenshots).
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
    // Chromium's own fake camera and microphone (a picture and a beep), allowed without asking: the camera check runs against them.
    browser = await launch(bin, ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required']);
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
        groups: [...c.querySelectorAll('.sdk-group-head')].map((e) => [...e.children].map((x) => x.textContent).join(' ').trim()),
        rows: [...c.querySelectorAll('[data-gs-row]')].map((e) => e.dataset.gsRow + ':' + e.dataset.state),
        titles: [...c.querySelectorAll('.sdk-row-title')].map((e) => e.textContent),
        starts: [...c.querySelectorAll('.btn-primary')].map((e) => e.closest('[data-gs-row]').dataset.gsRow + ' ' + e.textContent),
        primaries: [...document.querySelectorAll('#today .btn-primary')].filter((e) => e.getClientRects().length).length,
        doneOpens: c.querySelectorAll('[data-state="done"] :is(a, button)').length,
        head: c.querySelector('.get-started-count').textContent,
        steps: [...c.querySelectorAll('.sdk-progress-steps > *')].map((e) => e.dataset.gsStep + ':' + e.dataset.state).join(' '),
        bar: c.querySelector('.sdk-progress-steps').getAttribute('aria-valuetext'),
        pieces: [...c.querySelectorAll('.sdk-art-piece')].map((e) => e.dataset.piece + ':' + e.dataset.on),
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

    // Records what moves and what is thrown from now on, in this page.
    // (A Tab asks for less motion, so a picture of it is still; here it does not, unless `less`.)
    const record = async (tab, { less = false } = {}) => {
      await tab.cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: less ? 'reduce' : 'no-preference' }] }, tab.sid);
      return tab.eval(`(() => {
      window.__moved = []; window.__thrown = [];
      if (window.__recording) return true;
      window.__recording = true;
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, o) {
        const at = this.closest('[data-gs-row], [data-gs-step], [data-piece], .sdk-celebrate');
        const moves = frames.some((f) => 'transform' in f || 'height' in f || 'strokeDashoffset' in f);
        window.__moved.push((at ? at.dataset.gsRow ? 'row ' + at.dataset.gsRow : at.dataset.gsStep ? 'step ' + at.dataset.gsStep : at.dataset.piece ? 'piece ' + at.dataset.piece : 'bit' : 'other') + (moves ? '' : ' fades'));
        return animate.call(this, frames, o);
      };
      new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.className === 'sdk-celebrate') window.__thrown.push(n.children.length); }).observe(document.body, { childList: true });
      return true;
    })()`);
    };
    const moved = (tab) => tab.eval(`({ moved: window.__moved, thrown: window.__thrown })`);

    const shot = async (tab, name) => { if (process.env.GS_SHOTS) { await sleep(700); fs.writeFileSync(path.join(process.env.GS_SHOTS, `get-started-${name}.png`), Buffer.from((await tab.cdp.send('Page.captureScreenshot', { format: 'png' }, tab.sid)).data, 'base64')); } };
    // The same page in dark, by the attribute alone.
    const shotDark = async (tab, name) => {
      if (!process.env.GS_SHOTS) return;
      const set = (mode) => tab.eval(`(window.__shotsMode = '${mode}', document.documentElement.dataset.themeMode = '${mode}', true)`);
      await set('dark');
      await shot(tab, name);
      await set('light');
    };
    // The camera and microphone check, as it stands. `gum`: what the browser does when asked, in place of the fake devices.
    const check = (tab) => tab.eval(`(() => { const d = document.querySelector('dialog .device-check'); if (!d) return null; const dlg = d.closest('dialog'); const v = d.querySelector('video'); const e = d.querySelector('.sdk-error'); return {
      works: !dlg.querySelector('[data-ok]').disabled, video: !v.hidden && v.videoWidth > 0, level: Number(d.querySelector('.device-check-meter').getAttribute('aria-valuenow')),
      error: e.hidden ? '' : e.textContent, again: !d.querySelector('.device-check-again').hidden,
      cameras: d.querySelector('[data-device="videoinput"]').options.length, mics: d.querySelector('[data-device="audioinput"]').options.length,
      focus: dlg.contains(document.activeElement), sideways: dlg.scrollWidth - dlg.clientWidth, right: dlg.getBoundingClientRect().right <= innerWidth,
    }; })()`);
    const gum = (tab, refuse, name) => tab.eval(`(() => {
      const m = navigator.mediaDevices;
      window.__gum ||= m.getUserMedia.bind(m);
      window.__tracks = [];
      m.getUserMedia = async (c) => {
        if (${JSON.stringify(refuse)}.some((k) => c[k])) throw new DOMException('no', ${JSON.stringify(name)});
        const s = await window.__gum(c); window.__tracks.push(...s.getTracks()); return s;
      };
      return true;
    })()`);
    const letGo = (tab) => tab.eval(`window.__tracks.length > 0 && window.__tracks.every((t) => t.readyState === 'ended')`);
    const openCheck = async (tab) => {
      await press(tab, '[data-gs-row="devices"] [data-gs-open]');
      return until(tab, `!!document.querySelector('dialog[open] .device-check')`, 'the camera check');
    };
    const answer = (tab, sel) => press(tab, `dialog[open] ${sel}`);

    // A group of one to eight rows with a tall one in either column, made from a real row in the first group's list and then put back.
    // In two columns the rows side by side start and end together; an odd count leaves one empty cell, closed by a line.
    const grid = (tab) => tab.eval(`(() => {
      const ul = document.querySelector('[data-gs-group="everyone"] ul');
      const kept = [...ul.children];
      const style = ul.getAttribute('style');
      const out = { set: [...document.querySelectorAll('#get-started .sdk-list')].every((l) => Number(l.style.getPropertyValue('--gs-rows')) === Math.ceil(l.children.length / 2)), bad: [] };
      const near = (a, b) => Math.abs(a - b) < 1;
      for (let n = 1; n <= 8; n++) {
        const half = Math.ceil(n / 2);
        for (const tall of new Set([0, Math.min(half, n - 1), n - 1])) {
          ul.replaceChildren(...Array.from({ length: n }, (_, i) => {
            const li = kept[0].cloneNode(true);
            li.querySelector('.sdk-row-sub').textContent = i === tall ? 'A second line that goes on and on. '.repeat(8) : '';
            return li;
          }));
          ul.style.setProperty('--gs-rows', half);
          const box = ul.getBoundingClientRect();
          const at = [...ul.children].map((e) => ({ li: e.getBoundingClientRect(), row: e.firstElementChild.getBoundingClientRect(), shadow: getComputedStyle(e).boxShadow }));
          const two = new Set(at.map((a) => Math.round(a.li.left))).size === 2;
          const fail = (why) => out.bad.push(n + ' rows, tall ' + tall + ': ' + why);
          if (document.documentElement.scrollWidth > innerWidth) fail('sideways');
          if (at.some((a) => !near(a.li.height, a.row.height))) fail('a row does not fill its cell');
          if (innerWidth < 756 || n === 1) {
            if (two || at.some((a) => !near(a.li.width, box.width - 2))) fail('not one full column');
            continue;
          }
          if (!two) { fail('not two columns'); continue; }
          for (let i = half; i < n; i++) {
            const l = at[i - half].li; const r = at[i].li;
            if (!near(l.top, r.top) || !near(l.height, r.height)) fail('row ' + (i - half) + ' is ' + [l.top, l.height] + ' beside ' + [r.top, r.height]);
          }
          if (!near(at[half - 1].li.bottom, box.bottom - 1)) fail('the first column does not reach the foot');
          if ((n % 2 === 1) !== (at[n - 1].shadow.split('rgb').length + at[n - 1].shadow.split('color(').length > 3)) fail('the line over the empty cell: ' + at[n - 1].shadow);
        }
      }
      ul.replaceChildren(...kept);
      ul.setAttribute('style', style);
      return out;
    })()`);

    // A new owner, nothing made yet, at both widths.
    await person('olive', 'Olive Marsh', 'owner');
    for (const size of [1280, 390]) {
      const tab = await open(size, 'olive');
      expect(await until(tab, `!!document.getElementById('get-started')`, 'the owner\'s card'), `${size} owner: no card`);
      const v = await look(tab);
      expect(v && v.first && v.groups.join('|') === 'For everyone here 0 of 5|Set up 0 of 5|Join in 0 of 1', `${size} owner: ${JSON.stringify(v)}`);
      expect(v?.rows.join(' ') === 'look:open welcome:open space:open people:open email:open devices:open profile:open notices:open mode:open app:open friend:open', `${size} owner: the rows are ${v?.rows}`);
      expect(v?.starts.join() === 'look Start' && v.primaries === 1, `${size} owner: Start is on ${v?.starts}, ${v?.primaries} Primary buttons`);
      expect(v?.quiet, `${size} owner: Today still says nothing needs them, under the card`);
      expect(v?.head === '0 of 11 done', `${size} owner: the head says ${v?.head}`);
      expect(v?.steps === v?.rows.join(' ') && v.bar === '0 of 11 done', `${size} owner: the steps bar is ${v?.steps}, ${v?.bar}`);
      expect(await until(tab, `!!document.querySelector('.get-started-scene > svg')`, 'the picture'), `${size} owner: no picture`);
      const pieces = (await look(tab)).pieces;
      // Everything open is an outline; Connect your AI is off here, so its piece is simply there; no terms, no notice.
      expect(JSON.stringify([...new Set(pieces)].sort()) === JSON.stringify(['address:yes', 'ai:yes', 'app:no', 'around:yes', 'devices:no', 'email:no', 'friend:no', 'hello:yes', 'look:no', 'mode:no', 'notices:no', 'people:no', 'profile:no', 'space:no', 'terms:none', 'welcome:no']), `${size} owner: the pieces are ${pieces}`);
      const skipAt = await tab.eval(`(() => { const r = document.querySelector('[data-gs-row="email"]'); const main = r.querySelector('.sdk-row-main').getBoundingClientRect(); const meta = r.querySelector('[data-gs-skip]').getBoundingClientRect(); return { under: meta.top >= main.bottom - 1, level: Math.abs(meta.left + 9 - main.left) < 3, right: meta.right <= innerWidth }; })()`);
      expect(skipAt.right && (size === 390 ? skipAt.under && skipAt.level : !skipAt.under), `${size} owner: Skip is ${JSON.stringify(skipAt)}`);
      expect(v?.sideways <= 0, `${size} owner: ${v?.sideways}px sideways`);
      // The groups one under another at the card's width; a group's rows down one column, then the next (one column on a phone).
      const side = await tab.eval(`(() => { const g = [...document.querySelectorAll('[data-gs-group]')].map((e) => e.getBoundingClientRect()); const rows = [...document.querySelector('[data-gs-group="everyone"] ul').children].map((e) => e.getBoundingClientRect()); const at = rows.map((r) => Math.round(r.left)); return { under: g.every((b, i) => !i || (b.top >= g[i - 1].bottom && Math.abs(b.width - g[0].width) < 1)), cols: new Set(at).size, down: at.every((x, i) => !i || (x === at[i - 1] ? rows[i].top >= rows[i - 1].bottom - 1 : x > at[i - 1] && Math.abs(rows[i].top - rows[0].top) < 1)) }; })()`);
      expect(side.under && side.down && side.cols === (size === 1280 ? 2 : 1), `${size} owner: the lists are ${JSON.stringify(side)}`);
      const cells = await grid(tab);
      expect(cells.set && !cells.bad.length, `${size} owner: the rows do not line up: ${JSON.stringify(cells)}`);
      expect(!/terms|your email/i.test(v?.titles.join(' ') || ''), `${size} owner: something is offered that is not there: ${v?.titles}`);
      const mailRow = await tab.eval(`(() => { const r = document.querySelector('[data-gs-row="email"]'); const s = r.querySelector('.sdk-row-sub'); return { sub: s.textContent, wraps: s.getClientRects()[0].height > 1.8 * parseFloat(getComputedStyle(s).lineHeight || 20), skip: !!r.querySelector('[data-gs-skip]'), cut: r.querySelector('.sdk-row-title').scrollWidth > r.querySelector('.sdk-row-title').clientWidth + 1 }; })()`);
      expect(mailRow.sub === 'Connect with an app password' && mailRow.skip && !mailRow.cut && !mailRow.wraps, `${size} owner: the email row is ${JSON.stringify(mailRow)}`);
      await shot(tab, `${size}-light-email`);
      if (process.env.GS_SHOTS) {
        await shotDark(tab, `${size}-dark-email`);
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
    // A tool to look around with.
    expect((await call('admin', 'POST', '/api/modules/bundled/todo/install', {})).status < 300 && (await call('admin', 'PATCH', '/api/modules/todo', { enabled: true })).status === 200, 'To-do was not installed');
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
      expect(v && v.groups.join('|') === 'Set up 0 of 5|Join in 0 of 3' && v.rows.join(' ') === 'devices:open profile:open notices:open mode:open app:open hello:open around:open friend:open', `${size} member: ${JSON.stringify(v)}`);
      // Opening the row and looking is no choice: it stays open until a switch is set.
      await press(tab, '[data-gs-row="notices"] .sdk-open');
      const frame = (hash, id) => `(() => { const f = document.getElementById('page-overlay-frame'); const e = !f.hidden && new RegExp('/profile[^ ]*${hash}').test(f.src) && f.contentDocument && f.contentDocument.getElementById('${id}'); return !!e && e.offsetParent !== null; })()`;
      expect(await until(tab, frame('#notices', 'notice-bell-title'), 'Profile > Notices'), `${size} member: Choose your notices did not open Profile on Notices`);
      await tab.eval('window.closeProfileOverlay()');
      await sleep(800);
      expect((await look(tab)).rows.includes('notices:open'), `${size} member: only looking ticked the notices`);
      await press(tab, '[data-gs-row="notices"] .sdk-open');
      await until(tab, frame('#notices', 'notice-bell-title'), 'Profile > Notices again');
      await tab.eval(`(document.getElementById('page-overlay-frame').contentDocument.querySelector('input[data-notice="added"][data-way="bell"]').click(), true)`);
      expect(await until(tab, `document.getElementById('page-overlay-frame').contentDocument.getElementById('notice-status').textContent === 'Saved'`, 'Saved'), `${size} member: the switch was not saved`);
      await tab.eval('window.closeProfileOverlay()');
      expect(await until(tab, `document.querySelector('[data-gs-row="notices"]')?.dataset.state === 'done'`, 'the notices ticked'), `${size} member: the notices are not ticked once a switch is set`);
      // The camera and microphone: refused, camera-less, closed without an answer, then working. Only "It works" ticks the row.
      expect(v.starts.join() === 'devices Start', `${size} member: Start is on ${v.starts}`);
      await gum(tab, ['audio', 'video'], 'NotAllowedError');
      expect(await openCheck(tab), `${size} member: Start did not open the camera check`);
      expect(await until(tab, `!document.querySelector('.device-check .sdk-error').hidden`, 'the blocked sentence'), `${size} blocked: nothing is said`);
      let c = await check(tab);
      expect(!c.works && c.again && c.error === 'Your browser is blocking the microphone and camera. Allow them from the icon beside the address, then press Try again.', `${size} blocked: ${JSON.stringify(c)}`);
      await shot(tab, `${size}-light-check-blocked`);
      // Allowed since: Try again.
      await gum(tab, [], '');
      await press(tab, '.device-check-again');
      expect(await until(tab, `(() => { const v = document.querySelector('.device-check-video'); return !v.hidden && v.videoWidth > 0 && Number(document.querySelector('.device-check-meter').getAttribute('aria-valuenow')) > 0 && !document.querySelector('dialog[open] [data-ok]').disabled; })()`, 'picture and meter'), `${size} check: ${JSON.stringify(await check(tab))}`);
      c = await check(tab);
      expect(c.video && c.works && !c.error && c.cameras > 0 && c.mics > 0 && c.sideways <= 0 && c.right, `${size} check: ${JSON.stringify(c)}`);
      await shot(tab, `${size}-light-check`);
      await shotDark(tab, `${size}-dark-check`);
      await answer(tab, '.sdk-dialog-foot [data-close]');
      await sleep(400);
      expect(await letGo(tab), `${size} check: closing it kept the camera or microphone on`);
      expect((await look(tab)).rows.includes('devices:open'), `${size} check: closing it ticked the row`);
      // No camera: the microphone is enough.
      await gum(tab, ['video'], 'NotFoundError');
      await openCheck(tab);
      expect(await until(tab, `!document.querySelector('dialog[open] [data-ok]').disabled`, 'the microphone alone'), `${size} no camera: It works stays off`);
      c = await check(tab);
      expect(!c.video && c.works && c.error === 'No camera found. Your microphone is enough.', `${size} no camera: ${JSON.stringify(c)}`);
      await answer(tab, '[data-ok]');
      expect(await until(tab, `document.querySelector('[data-gs-row="devices"]')?.dataset.state === 'done'`, 'the check ticked'), `${size} check: It works did not tick the row`);
      expect(await letGo(tab), `${size} check: It works kept the microphone on`);
      // Light or dark: Cancel chooses nothing; Dark is applied, kept and ticked.
      // (A Tab holds its page to the mode it was opened in: let it follow the page, so a pick shows.)
      await tab.eval(`(Object.defineProperty(window, '__shotsMode', { configurable: true, get: () => document.documentElement.dataset.themeMode }), true)`);
      await press(tab, '[data-gs-row="mode"] .sdk-open');
      expect(await until(tab, `!!document.querySelector('dialog[open] [data-choice="dark"]')`, 'the choices'), `${size} mode: no choices`);
      expect(await tab.eval(`[...document.querySelectorAll('dialog[open] [data-choice]')].map((b) => b.textContent).join()`) === 'Light,Dark,Default', `${size} mode: the choices`);
      await shot(tab, `${size}-light-mode`);
      await answer(tab, '.sdk-dialog-foot [data-close]');
      await sleep(300);
      expect((await look(tab)).rows.includes('mode:open'), `${size} mode: Cancel ticked the row`);
      await press(tab, '[data-gs-row="mode"] .sdk-open');
      await until(tab, `!!document.querySelector('dialog[open] [data-choice="dark"]')`, 'the choices again');
      await answer(tab, '[data-choice="dark"]');
      expect(await until(tab, `document.querySelector('[data-gs-row="mode"]')?.dataset.state === 'done'`, 'the mode ticked'), `${size} mode: Dark did not tick the row`);
      const kept = { shown: await tab.eval(`document.documentElement.dataset.themeMode`), account: (await call(who, 'GET', '/api/me')).json.user.themeMode };
      expect(kept.shown === 'dark' && kept.account === 'dark', `${size} mode: Dark is not applied and kept: ${JSON.stringify(kept)}`);
      // Say hello: Start's row takes the person to the space's chat, ready to type; the message ticks it.
      await go(tab, '/');
      await until(tab, `!!document.querySelector('[data-gs-row="hello"] .sdk-open')`, 'Say hello');
      await press(tab, '[data-gs-row="hello"] .sdk-open');
      expect(await until(tab, `document.body.classList.contains('in-space') && document.activeElement?.id === 'chat-input' && document.activeElement.offsetParent !== null`, 'the chat'), `${size} member: Say hello did not open the chat, ready to type`);
      await shot(tab, `${size}-light-hello`);
      await tab.cdp.send('Input.insertText', { text: 'Hello all' }, tab.sid);
      for (const type of ['keyDown', 'keyUp']) await tab.cdp.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined }, tab.sid);
      const state = async (id) => (await call(who, 'GET', '/api/today')).json.getStarted.rows.find((r) => r.id === id).state;
      const becomes = async (id) => { for (let i = 0; i < 40; i++) { if (await state(id) === 'done') return true; await sleep(250); } return false; };
      expect(await becomes('hello'), `${size} member: a message did not tick Say hello`);
      // Look around: into the space; opening a tool there is what ticks it.
      await menu(tab, size, true);
      await until(tab, `!document.body.classList.contains('in-space') && !!document.querySelector('[data-gs-row="around"] .sdk-open')`, 'Home again');
      expect(await state('around') === 'open', `${size} member: Look around is ticked before a tool was opened`);
      await press(tab, '[data-gs-row="around"] .sdk-open');
      expect(await until(tab, `document.body.classList.contains('in-space') && !!document.querySelector('.sdk-door')`, 'the space'), `${size} member: Look around did not open the space`);
      await sleep(1200);
      expect(await state('around') === 'open', `${size} member: the Dashboard alone ticked Look around`);
      await press(tab, '.sdk-door');
      expect(await becomes('around'), `${size} member: opening a tool did not tick Look around`);
      // Add a friend: Members, where asking ticks it.
      await menu(tab, size, true);
      await until(tab, `!document.body.classList.contains('in-space') && !!document.querySelector('[data-gs-row="friend"] .sdk-open')`, 'Home again');
      await press(tab, '[data-gs-row="friend"] .sdk-open');
      expect(await until(tab, `(() => { const docs = [document, ...[...document.querySelectorAll('iframe')].map((f) => f.contentDocument).filter(Boolean)]; return docs.some((d) => /members/.test(d.location.pathname) || d.getElementById('members-list')); })()`, 'Members'), `${size} member: Add a friend did not open Members`);
      const oliveKey = (await call('olive', 'GET', '/api/me')).json.user.key;
      expect((await call(who, 'POST', `/api/members/${oliveKey}/request`)).status === 200, `${size}: the request was refused`);
      expect(await becomes('friend'), `${size} member: asking did not tick Add a friend`);
      await go(tab, '/');
      await sleep(500);
      if (!await tab.eval(`!!document.getElementById('get-started') && !document.body.classList.contains('in-space')`)) await menu(tab, size, true);
      expect(await until(tab, `!!document.querySelector('[data-gs-row="friend"][data-state="done"]')`, 'the card after joining in'), `${size} member: the card after joining in`);
      // Skip folds it, the focus stays in the card.
      await press(tab, '[data-gs-skip="app"]');
      expect(await until(tab, `document.querySelector('[data-gs-row="app"]')?.dataset.state === 'skipped'`, 'the skipped row'), `${size} member: Skip did nothing`);
      expect(await until(tab, `document.getElementById('get-started').contains(document.activeElement)`, 'the focus'), `${size} member: Skip lost the focus`);
      // Undo makes it open again, with the focus on its Skip; skipped once more for what follows. A done row has neither.
      await press(tab, '[data-gs-undo="app"]');
      expect(await until(tab, `document.querySelector('[data-gs-row="app"]')?.dataset.state === 'open' && document.activeElement?.dataset.gsSkip === 'app'`, 'Undo'), `${size} member: Undo did not open the row again with the focus on Skip`);
      expect(await tab.eval(`!document.querySelector('[data-state="done"] [data-gs-undo]')`), `${size} member: a done row has Undo`);
      await press(tab, '[data-gs-skip="app"]');
      expect(await until(tab, `document.querySelector('[data-gs-row="app"]')?.dataset.state === 'skipped'`, 'the row skipped again'), `${size} member: Skip after Undo did nothing`);
      // Hide, then back from the menu.
      await press(tab, '#get-started-hide');
      expect(await until(tab, `!document.getElementById('get-started')`, 'Hide'), `${size} member: Hide left the card`);
      expect(await until(tab, `[...document.querySelectorAll('.sdk-toast')].some((e) => /account menu/.test(e.textContent))`, 'where it went'), `${size} member: Hide does not say where the list went`);
      await go(tab, '/');
      expect(await until(tab, `!document.getElementById('today').hidden && !document.querySelector('.today-loading')`, 'Today') && !(await look(tab)), `${size} member: the hidden card came back by itself`);
      expect(await tab.eval(`!performance.getEntriesByType('resource').some((e) => /get-started-scenes/.test(e.name))`), `${size} member: the pictures are read while the card is hidden`);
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
      // Start opens Profile over the page; the picture set there is ticked once it closes, and the last one is celebrated.
      await until(tab, `!!document.querySelector('.get-started-scene > svg')`, 'the picture');
      await record(tab);
      await press(tab, '[data-gs-row="profile"] .btn-primary');
      expect(await until(tab, `!document.getElementById('page-overlay-frame').hidden && /\\/profile/.test(document.getElementById('page-overlay-frame').src)`, 'Profile'), `${size} member: Start did not open Profile`);
      expect((await call(who, 'PUT', '/api/me/images/profile', PNG, 'image/png')).status === 200, `${size}: the picture was refused`);
      await tab.eval('window.closeProfileOverlay()');
      if (!await until(tab, `!!document.getElementById('get-started-done')`, 'All set')) throw new Error(`${size} member: with nothing left there is no All set: ${JSON.stringify((await call(who, 'GET', '/api/today')).json.getStarted.rows.map((r) => [r.id, r.state]))}; ${failures.join(' | ')}`);
      v = await tab.eval(`(() => { const b = document.getElementById('get-started-done').getBoundingClientRect(); const x = document.getElementById('get-started-close').getBoundingClientRect(); const t = document.getElementById('get-started-title').getBoundingClientRect(); return { beside: x.left >= t.left && x.top < t.bottom, card: !!document.getElementById('get-started'), inside: x.right <= b.right }; })()`);
      expect(v.beside && v.inside && !v.card, `${size} member: All set is ${JSON.stringify(v)}`);
      const scene = await tab.eval(`({ bunting: !!document.querySelector('#get-started-done [data-bunting]'), skipped: getComputedStyle(document.querySelector('#get-started-done [data-piece="app"]')).display, done: document.querySelector('#get-started-done [data-piece="profile"]').dataset.on })`);
      expect(scene.bunting && scene.skipped === 'none' && scene.done === 'yes', `${size} member: the finished picture is ${JSON.stringify(scene)}`);
      expect(await until(tab, `window.__thrown.length > 0`, 'the celebration'), `${size} member: nothing is thrown when all is set`);
      let m = await moved(tab);
      expect(m.thrown.join() === '34' && m.moved.includes('piece profile') && m.moved.includes('step profile'), `${size} member: what moved is ${JSON.stringify({ ...m, moved: [...new Set(m.moved)] })}`);
      await tab.eval(`(window.dispatchEvent(new PointerEvent('pointerdown')), true)`);
      expect(await tab.eval(`!document.querySelector('.sdk-celebrate')`), `${size} member: a press does not end the celebration`);
      expect(/^All set/.test(await tab.eval(`document.getElementById('today-said').textContent`)), `${size} member: All set is not said`);
      await go(tab, '/');
      await until(tab, `!!document.querySelector('#get-started-done svg')`, 'All set after a reload');
      await sleep(400);
      expect(await tab.eval(`!document.querySelector('.sdk-celebrate') && !document.querySelector('.get-started').getAnimations({ subtree: true }).length`), `${size} member: a reload plays it again`);
      await press(tab, '#get-started-close');
      expect(await until(tab, `!document.getElementById('get-started-done')`, 'All set closed'), `${size} member: All set did not close`);
      await go(tab, '/');
      expect(await until(tab, `!document.getElementById('today').hidden && !document.querySelector('.today-loading')`, 'Today') && await tab.eval(`!document.getElementById('get-started-done') && !document.getElementById('get-started')`), `${size} member: All set came back`);
      expect(await menu(tab, size, true) === 'Get started', `${size} member: the menu's entry is not plain with nothing left`);
      expect(await until(tab, `!!document.getElementById('get-started')`, 'the finished list'), `${size} member: the finished list does not open`);
      v = await look(tab);
      expect(v && v.starts.length === 0 && v.doneOpens === 0 && v.head === '8 of 8 done', `${size} member: the finished list is ${JSON.stringify(v)}`);
      await tab.close();
    }

    // The owner's email row: open until the account is saved below, then done.
    const emailRow = async () => (await call('olive', 'GET', '/api/today')).json.getStarted.rows.find((r) => r.id === 'email').state;
    expect(await emailRow() === 'open', 'the email row is not open with no account');

    // With mail set up, Add your email is there and opens Profile > Notices, where the address is set; the app row offers no link.
    const mail = { server: 'smtp.example.com', port: 587, security: 'starttls', user: 'mailer', password: 'mail-account-pw', from: 'no-reply@example.com' };
    expect((await call('olive', 'PUT', '/api/mail', mail)).status === 200, 'the mail account was not saved');
    expect(await emailRow() === 'done', 'the email row is not done once an account is saved');
    for (const size of [1280, 390]) {
      const who = `kim${size}`;
      await person(who, 'Kim Reed', 'member');
      const tab = await open(size, who);
      expect(await until(tab, `!!document.querySelector('[data-gs-row="address"]')`, 'Add your email'), `${size} mail: no Add your email row`);
      const v = await look(tab);
      expect(v.rows.join(' ') === 'devices:open profile:open address:open notices:open mode:open app:open friend:open' && v.sideways <= 0, `${size} mail: ${JSON.stringify(v)}`);
      expect(v.titles.join('|') === 'Test your camera and microphone|Set up your profile|Add your email|Choose your notices|Choose light or dark|Get the app|Add a friend', `${size} mail: the titles are ${v.titles}`);
      const cut = await tab.eval(`[...document.querySelectorAll('#get-started .sdk-row-title')].filter((t) => t.scrollWidth > t.clientWidth + 1).length`);
      expect(!cut && await tab.eval(`![...document.querySelectorAll('#get-started a, #get-started button')].some((e) => e.textContent === 'Notices')`), `${size} mail: ${cut} titles cut, or a Notices link is left`);
      expect(await until(tab, `!!document.querySelector('.get-started-scene > svg')`, 'the picture') && (await look(tab)).pieces.includes('address:no'), `${size} mail: the address piece is not an outline`);
      await shot(tab, `${size}-light-mail-on`);
      if (process.env.GS_SHOTS) {
        await shotDark(tab, `${size}-dark-mail-on`);
      }
      await press(tab, '[data-gs-row="address"] .sdk-open');
      expect(await until(tab, `(() => { const f = document.getElementById('page-overlay-frame'); const e = !f.hidden && /\\/profile[^ ]*#notices/.test(f.src) && f.contentDocument && f.contentDocument.getElementById('notice-email'); return !!e && e.offsetParent !== null; })()`, 'the address field'), `${size} mail: Add your email did not open Profile on the address`);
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
      // Manage opens its address again once the page has drawn: that must not read the form again over what is being typed.
      const named = await tab.eval(frame(`$('mail-sender').value`));
      await tab.eval(frame(`($('mail-sender').value = 'Typed early', true)`));
      await sleep(1500);
      expect(await tab.eval(frame(`$('mail-sender').value`)) === 'Typed early', 'the email form was read again over what was typed');
      await tab.eval(frame(`($('mail-sender').value = ${JSON.stringify(named)}, true)`));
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
    // The template's picture and its icon on the sign; a group done is a small burst; then the same again with less motion.
    expect((await call('admin', 'PATCH', '/api/settings', { template: 'games' })).status === 200, 'the template was refused');
    await call('olive', 'PUT', '/api/environment/welcome', { text: 'Hello' });
    for (const less of [false, true]) {
      const settings = (body) => call('olive', 'PATCH', '/api/settings', body);
      if (less) await person('reed', 'Reed Lane', 'owner');
      const who = less ? 'reed' : 'olive';
      const tab = await open(1280, who);
      await until(tab, `!!document.querySelector('.get-started-scene > svg')`, 'the picture');
      const sign = await tab.eval(`(() => { const s = document.querySelector('.get-started-scene'); const t = s.querySelector('text'); return { scene: s.dataset.scene, glyph: t ? [...t.textContent].map((x) => x.codePointAt(0).toString(16)).join() : '', castle: s.innerHTML.includes('M200 174V82h16') }; })()`);
      expect(sign.scene === 'castle' && sign.castle && sign.glyph === 'f6cf', `the games picture is ${JSON.stringify(sign)}`);
      await record(tab, { less });
      if (less) await call(who, 'PUT', '/api/me/images/profile', PNG, 'image/png');
      else await settings({ environmentName: 'Friday Pub' });
      await tab.eval(`(document.dispatchEvent(new CustomEvent('app:notification')), true)`);
      const row = less ? 'profile' : 'look';
      expect(await until(tab, `document.querySelector('[data-gs-row="${row}"]')?.dataset.state === 'done'`, 'the step done'), `${who}: the step is not ticked`);
      await sleep(500);
      const m = await moved(tab);
      const which = [...new Set(m.moved)];
      if (less) expect(!m.thrown.length && which.length && which.every((x) => x.endsWith(' fades')), `reduced motion: ${JSON.stringify({ thrown: m.thrown, which })}`);
      else expect(m.thrown.join() === '10' && which.includes('row look') && which.includes('piece look'), `a group done: ${JSON.stringify({ thrown: m.thrown, which })}`);
      if (less) expect(await tab.eval(`import('/celebrate.js').then((c) => { c.celebrate(200, 200); return !document.querySelector('.sdk-celebrate'); })`), 'a celebration with reduced motion');
      await shot(tab, less ? 'games-reduced' : 'games-group-done');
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
