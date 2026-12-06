// check-dest-split.mjs: the split of a destination's page, Calendar and Maps (GitHub #1549), in the running product (headless
// Chromium, the screenshot seed): the panel's drag handle and no dead strip.
//   1. No dead strip. At 1920 the main part, the handle and the panel add up to the page's width, the empty note holder claims
//      none of it, and the panel is at its default (480 px); at 1280 it is a third of the page.
//   2. The handle is a separator with a name, an orientation and values that are true (now, least, most); nothing covers it.
//   3. A drag moves the split; it stops at the least (280 px for the panel) and the most (the main part keeps 420 px).
//   4. The width is remembered for each module (Calendar and Maps apart) and is there after a reload; one remembered from a bigger
//      window is held inside the limits of a smaller one; without storage the handle still works.
//   5. The keyboard: Left and Right (Shift for more), Home and End; Enter, a double click and a double tap put the default back.
//   6. A touch moves it too.
//   7. Narrow: at 800 px (the panel stacks under the main part) and at 390 px (tabs) there is no handle and the layout is as before.
//   8. A page whose module could not start still shows its note at its width, and the holder goes again when the note does.
// Usage: node tools/check-dest-split.mjs. With no Chromium it says SKIPPED and exits 0 (a skip, never a pass).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { findBrowser, launch, freePort, stopServer, bootSeeded, Tab, sleep, driveScreen } from './shots.mjs';
import { waitForPage } from './lib/page-wait.mjs';

const say = (...a) => console.log('check-dest-split:', ...a);
const failures = [];
const expect = (ok, what) => { if (!ok) failures.push(what); return ok; };
const near = (a, b, tol = 2) => Math.abs(a - b) <= tol;

// A whole PMTiles v3 vector file with no tiles in it (as check-maps-live.mjs): the map page is there, which is all this needs.
function emptyMap() {
  const dir = zlib.gzipSync(Buffer.from([0]));
  const head = Buffer.alloc(127);
  head.write('PMTiles', 0, 'ascii'); head.writeUInt8(3, 7);
  head.writeBigUInt64LE(127n, 8); head.writeBigUInt64LE(BigInt(dir.length), 16);
  head.writeBigUInt64LE(BigInt(127 + dir.length), 56);
  head.writeUInt8(2, 97); head.writeUInt8(2, 98); head.writeUInt8(1, 99); head.writeUInt8(0, 100); head.writeUInt8(6, 101);
  [-10, 36, 0, 42].forEach((d, i) => head.writeInt32LE(Math.round(d * 1e7), 102 + i * 4));
  return Buffer.concat([head, dir]);
}

const MEASURE = `(() => {
  const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, shown: e.getClientRects().length > 0 }; };
  const sp = document.getElementById('dest-split');
  const holder = document.querySelector('[data-start-note-holder]');
  const r = sp && R(sp);
  const at = r && r.shown ? document.elementFromPoint(r.x + r.w / 2, r.y + r.h / 2) : null;
  const store = (() => { try { return JSON.parse(localStorage.getItem('app.destination.' + location.pathname.slice(1)) || '{}').sideW; } catch (e) { return 'unreadable'; } })();
  return {
    dest: R(document.getElementById('dest')), main: R(document.getElementById('dest-main')), side: R(document.getElementById('dest-side')), split: r, holder: R(holder),
    top: at === sp, noWebgl: document.body.classList.contains('dest-no-webgl'), store,
    aria: sp ? { role: sp.getAttribute('role'), orient: sp.getAttribute('aria-orientation'), name: sp.getAttribute('aria-label'), now: Number(sp.getAttribute('aria-valuenow')), min: Number(sp.getAttribute('aria-valuemin')), max: Number(sp.getAttribute('aria-valuemax')), tab: sp.tabIndex, focused: document.activeElement === sp } : null,
    errors: window.__errors || 0,
  };
})()`;
const READY = `(() => { const s = document.getElementById('dest-side'); return !!s && !s.hidden && !!document.querySelector('#dest-side-body .dest-side-part:not([hidden])') && !!document.querySelector('#dest-main:not([hidden]), #dest-tabs:not([hidden])'); })()`;

const PHONE_READY = `!!document.querySelector('#dest-tabs:not([hidden]) [data-tab]') && !!document.querySelector('#dest-main:not([hidden])')`;

async function open(browser, S, size, as, url, extra = '') {
  const ready = size <= 640 ? PHONE_READY : READY;
  const tab = new Tab(browser.cdp, S.ctx);
  await tab.open(size, 'dark', false);
  if (extra) await tab.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: extra }, tab.sid);
  await tab.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__errors = 0; addEventListener('error', () => { window.__errors += 1; });` }, tab.sid);
  const settle = tab.settle.bind(tab); tab.settle = () => Promise.race([settle(), sleep(3000)]);
  await driveScreen(tab, { id: 'dest', as, url, wait: '#dest' }, S.base, S.cookies, S.ctx);
  await waitForPage(tab, ready, { what: `the panel on ${url} at ${size}px` });
  const view = {
    tab,
    m: () => tab.eval(MEASURE),
    // The page again, in the same browser context (what it remembered is still there).
    reload: async () => { await tab.cdp.send('Page.navigate', { url: S.base + url }, tab.sid); await waitForPage(tab, `document.readyState === 'complete' && (${ready})`, { what: `${url} again` }); await tab.settle(); },
    // A press on the handle, a move to `dx` px from where it was, and the release; `hold` leaves the button down.
    drag: async (dx, { hold = false } = {}) => {
      const m = await view.m(); const x = m.split.x + m.split.w / 2; const y = m.split.y + m.split.h / 2;
      await tab.mouse('mouseMoved', x, y, { button: 'none', clickCount: 0 });
      await tab.mouse('mousePressed', x, y);
      for (const f of [0.25, 0.5, 0.75, 1]) await tab.mouse('mouseMoved', x + dx * f, y, { buttons: 1 });
      if (!hold) await tab.mouse('mouseReleased', x + dx, y);
      return { x, y, to: x + dx };
    },
    focus: () => tab.eval(`document.getElementById('dest-split').focus()`),
    key: async (key, { shift = false } = {}) => {
      const codes = { ArrowLeft: 37, ArrowRight: 39, Home: 36, End: 35, Enter: 13 };
      const p = { key, code: key, windowsVirtualKeyCode: codes[key], modifiers: shift ? 8 : 0 };
      await tab.cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...p }, tab.sid);
      await tab.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...p }, tab.sid);
    },
    done: () => tab.close(),
  };
  return view;
}

// What a page's panel width is, waited for (the page settles a frame after a change).
const widthIs = (v, px, what) => waitForPage(v.tab, `Math.abs(document.getElementById('dest-side').getBoundingClientRect().width - ${px}) <= 2`, { what, soft: true }).then(Boolean);

async function main() {
  const bin = findBrowser();
  if (!bin) { say('SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return 0; }
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dest-split-'));
  let server = null; let browser = null;
  try {
    const boot = await bootSeeded('travel', dataDir, await freePort());
    server = boot.server;
    const S = { base: server.base, ctx: boot.ctx, cookies: boot.cookies };
    const cookie = (who) => (S.cookies[who] || []).map((c) => `${c.name}=${c.value}`).join('; ');
    const api = async (method, url, body) => {
      const r = await fetch(S.base + url, { method, headers: { 'content-type': 'application/json', cookie: cookie('admin') }, body: body === undefined ? undefined : JSON.stringify(body) });
      return r.status;
    };
    fs.mkdirSync(path.join(dataDir, 'modules', 'maps', 'map-tiles'), { recursive: true });
    fs.writeFileSync(path.join(dataDir, 'modules', 'maps', 'map-tiles', 'empty.pmtiles'), emptyMap());
    if (await api('PUT', '/api/modules/maps/settings/environment', { values: { map: ['empty.pmtiles'] } }) !== 200) throw new Error('the map file could not be ticked');
    if (await api('PATCH', '/api/settings', { showMap: true }) !== 200) throw new Error('the Map could not be turned on');
    browser = await launch(bin);

    for (const [name, url] of [['calendar', '/calendar'], ['map', '/map']]) {
      // 1 and 2. No dead strip at 1920 and 1280; the handle's own facts.
      for (const [size, want] of [[1920, 480], [1280, 1280 / 3]]) {
        const v = await open(browser, S, size, 'mia', url);
        try {
          const m = await v.m();
          if (name === 'map' && m.noWebgl) { say('SKIPPED the Map cases: this Chromium has no WebGL, so the Map page has no beside layout to measure'); continue; }
          expect(m.split.shown, `${name} at ${size}: no handle between the main part and the panel`);
          const sum = m.main.w + m.split.w + m.side.w;
          expect(near(sum, m.dest.w, 1), `${name} at ${size}: main ${m.main.w} + handle ${m.split.w} + panel ${m.side.w} = ${sum}, not the page's ${m.dest.w} (a strip is left)`);
          expect(m.holder && m.holder.w === 0 && !m.holder.shown, `${name} at ${size}: the empty note holder takes ${m.holder && m.holder.w}px`);
          expect(near(m.side.w, want, 2), `${name} at ${size}: the panel is ${m.side.w}px by default, not ${Math.round(want)}`);
          expect(m.aria && m.aria.role === 'separator' && m.aria.orient === 'vertical', `${name}: the handle is not a vertical separator: ${JSON.stringify(m.aria)}`);
          expect(m.aria && m.aria.name === 'Panel width' && m.aria.tab === 0, `${name}: the handle has no name or is not in the tab order`);
          expect(m.aria && near(m.aria.now, m.side.w, 1) && m.aria.min === 280 && near(m.aria.max, m.dest.w - 1 - 420, 1), `${name} at ${size}: the handle's values are not true: ${JSON.stringify(m.aria)} for a ${m.side.w}px panel in ${m.dest.w}px`);
          expect(m.top, `${name} at ${size}: something covers the handle`);
          expect(m.store === undefined, `${name}: a default width was stored (${m.store})`);
          say(`${name} ${size}: main ${Math.round(m.main.w)} + handle ${m.split.w} + panel ${Math.round(m.side.w)} = ${Math.round(sum)} of ${m.dest.w}; holder ${m.holder.w}px`);
        } finally { await v.done(); }
      }
    }

    // 3, 4, 5. Calendar at 1280 (a drag has room both ways); Maps beside it for "each module".
    {
      const v = await open(browser, S, 1280, 'mia', '/calendar');
      try {
        const start = await v.m();
        const full = start.dest.w;
        const most = full - 1 - 420;
        // 3. A drag to the left widens the panel by as much; held, the handle shows it is held.
        await v.drag(-150, { hold: true });
        let m = await v.m();
        expect(near(m.side.w, start.side.w + 150, 3), `a drag of 150px to the left made the panel ${m.side.w}px, not ${Math.round(start.side.w + 150)}`);
        expect(await v.tab.eval(`document.getElementById('dest-split').classList.contains('dragging') && document.getElementById('dest').classList.contains('resizing')`), 'the handle and the page do not show the drag while it is held');
        await v.tab.mouse('mouseReleased', m.split.x, m.split.y + 20);
        m = await v.m();
        expect(!(await v.tab.eval(`document.getElementById('dest').classList.contains('resizing')`)), 'the page stays in its drag after the release');
        const widened = Math.round(m.side.w);
        expect(m.store === widened, `the width after a drag is ${widened}px but ${m.store} is remembered`);
        expect(near(m.main.w + m.split.w + m.side.w, full, 1), 'after a drag the parts do not add up to the page');
        say(`calendar drag: panel ${Math.round(start.side.w)} -> ${widened}`);
        // The limits.
        await v.drag(-2000);
        m = await v.m();
        expect(near(m.side.w, most, 2) && m.main.w >= 419, `dragged far left, the panel is ${m.side.w}px and the main part ${m.main.w}px (most ${most}, main at least 420)`);
        expect(m.aria && m.aria.now === Math.round(m.side.w) && m.aria.now <= m.aria.max, 'at the most, the handle\'s values are not true');
        await v.drag(2000);
        m = await v.m();
        expect(near(m.side.w, 280, 1), `dragged far right, the panel is ${m.side.w}px, not 280`);
        // Not a press that moves nothing: a click keeps the default (nothing stored).
        // 4. The width after a reload, and Maps apart.
        await v.drag(-100);
        const kept = Math.round((await v.m()).side.w);
        await v.reload();
        m = await v.m();
        expect(near(m.side.w, kept, 1) && m.store === kept, `after a reload the panel is ${m.side.w}px, not the ${kept} it was left at`);
        say(`calendar remembered ${kept} after a reload`);
        // A width from a bigger window, and a nonsense one, held inside the limits.
        await v.tab.eval(`localStorage.setItem('app.destination.calendar', JSON.stringify({ sideW: 5000 }))`);
        await v.reload();
        m = await v.m();
        expect(near(m.side.w, most, 2) && m.main.w >= 419, `a remembered 5000px gave a ${m.side.w}px panel and a ${m.main.w}px main part (most ${most})`);
        expect(near(m.main.w + m.split.w + m.side.w, full, 1), 'a held width leaves a strip');
        // A window made smaller after the page was drawn holds the panel inside the limits (the stylesheet's, as the width is kept).
        await v.tab.eval(`localStorage.setItem('app.destination.calendar', JSON.stringify({ sideW: 800 }))`);
        await v.reload();
        await v.tab.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false }, v.tab.sid);
        await waitForPage(v.tab, `document.getElementById('dest').getBoundingClientRect().width === 1000 && document.getElementById('dest-split').getAttribute('aria-valuemax') === '579'`, { what: 'the smaller window and the handle saying so', soft: true, timeoutMs: 5000 });
        m = await v.m();
        expect(near(m.side.w, 1000 - 1 - 420, 2) && m.main.w >= 419 && near(m.main.w + m.split.w + m.side.w, 1000, 1), `a window made 1000px wide with 800px kept gave a ${m.side.w}px panel and a ${m.main.w}px main part`);
        expect(m.aria && m.aria.now === Math.round(m.side.w) && m.aria.max === 1000 - 1 - 420, `after the window shrank the handle says ${JSON.stringify(m.aria)}`);
        await v.tab.cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }, v.tab.sid);
        await v.tab.eval(`localStorage.setItem('app.destination.calendar', JSON.stringify({ sideW: 10 }))`);
        await v.reload();
        expect(near((await v.m()).side.w, 280, 1), 'a remembered 10px did not give the least');
        await v.tab.eval(`localStorage.setItem('app.destination.calendar', JSON.stringify({ sideW: 'wide' }))`);
        await v.reload();
        expect(near((await v.m()).side.w, 1280 / 3, 2), 'a remembered word did not give the default');
        // 5. The keyboard, from a known width.
        await v.tab.eval(`localStorage.setItem('app.destination.calendar', JSON.stringify({ sideW: 500 }))`);
        await v.reload();
        await v.focus();
        expect((await v.m()).aria.focused, 'the handle cannot take the focus');
        await v.key('ArrowLeft');
        expect(await widthIs(v, 516, 'Left'), `Left: the panel is ${(await v.m()).side.w}px, not 516`);
        await v.key('ArrowRight');
        expect(await widthIs(v, 500, 'Right'), `Right: the panel is ${(await v.m()).side.w}px, not 500`);
        await v.key('ArrowLeft', { shift: true });
        expect(await widthIs(v, 564, 'Shift+Left'), `Shift+Left: the panel is ${(await v.m()).side.w}px, not 564`);
        m = await v.m();
        expect(m.store === 564, `a key press is not remembered: ${m.store}`);
        await v.key('Home');
        expect(await widthIs(v, most, 'Home'), `Home: the panel is ${(await v.m()).side.w}px, not the most ${most}`);
        await v.key('End');
        expect(await widthIs(v, 280, 'End'), `End: the panel is ${(await v.m()).side.w}px, not the least 280`);
        await v.key('Enter');
        expect(await widthIs(v, 1280 / 3, 'Enter'), `Enter: the panel is ${(await v.m()).side.w}px, not the default`);
        m = await v.m();
        expect(m.store === undefined || m.store === null, `Enter did not forget the width: ${m.store}`);
        // A double click.
        await v.drag(-120);
        expect(!near((await v.m()).side.w, 1280 / 3, 10), 'the drag before the double click did nothing');
        {
          const h = await v.m(); const x = h.split.x + h.split.w / 2; const y = h.split.y + h.split.h / 2;
          for (const n of [1, 2]) { await v.tab.mouse('mousePressed', x, y, { clickCount: n }); await v.tab.mouse('mouseReleased', x, y, { clickCount: n }); }
        }
        expect(await widthIs(v, 1280 / 3, 'a double click'), `a double click: the panel is ${(await v.m()).side.w}px, not the default`);
        m = await v.m();
        expect(m.store === undefined || m.store === null, `a double click did not forget the width: ${m.store}`);
        // Without storage the handle still works for the visit, and the page raises nothing.
        await v.tab.eval(`Storage.prototype.setItem = () => { throw new Error('no storage'); }`);
        await v.drag(-60);
        m = await v.m();
        expect(near(m.side.w, 1280 / 3 + 60, 3) && m.errors === 0, `with no storage a drag gave a ${m.side.w}px panel and ${m.errors} page errors`);
        // 6. A touch: a finger moves it, a double tap resets it.
        await v.tab.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, v.tab.sid);
        {
          const h = await v.m(); const x = h.split.x + h.split.w / 2; const y = h.split.y + h.split.h / 2;
          const touch = (type, px) => v.tab.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y, id: 1 }] }, v.tab.sid);
          await touch('touchStart', x); await touch('touchMove', x - 40); await touch('touchMove', x - 80); await touch('touchEnd', x - 80);
          expect(await widthIs(v, h.side.w + 80, 'a touch'), `a finger dragging 80px left made the panel ${(await v.m()).side.w}px, not ${Math.round(h.side.w + 80)}`);
          const g = await v.m(); const x2 = g.split.x + g.split.w / 2;
          // Chromium also sends a double click for a double tap; Safari on a phone does not, so the tap is counted on its own: shut that one out.
          await v.tab.eval(`document.getElementById('dest-split').addEventListener('dblclick', (e) => e.stopImmediatePropagation(), true)`);
          for (let i = 0; i < 2; i += 1) { await touch('touchStart', x2); await touch('touchEnd', x2); }
          expect(await widthIs(v, 1280 / 3, 'a double tap'), `a double tap: the panel is ${(await v.m()).side.w}px, not the default`);
        }
        await v.tab.cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false }, v.tab.sid);
        // A handle with no panel beside it (the page says so with `hidden`) is not drawn.
        expect(await v.tab.eval(`(() => { const h = document.getElementById('dest-split'); h.hidden = true; const d = getComputedStyle(h).display; h.hidden = false; return d; })()`) === 'none', 'a hidden handle is still drawn');
        // 8. A note: the holder is as wide as the room while it holds the note, and goes with it.
        await v.reload();
        const noted = await v.tab.eval(`(async () => {
          const { drawStartNote } = await import('/start-note.js');
          const h = document.querySelector('[data-start-note-holder]');
          const w = () => Math.round(h.getBoundingClientRect().width);
          const before = w();
          drawStartNote(h, { kind: 'failed', err: new TypeError('x'), again: true }, { what: 'This page', onReload: () => {} });
          await new Promise((r) => setTimeout(r, 50));
          const during = w(); const text = h.textContent.trim();
          drawStartNote(h, { kind: 'ok' }, {});
          await new Promise((r) => setTimeout(r, 50));
          return { before, during, text, after: w() };
        })()`);
        expect(noted.before === 0 && noted.during > 200 && noted.after === 0 && /could not start/.test(noted.text), `the note holder is ${noted.before}px empty, ${noted.during}px with the note ("${noted.text}"), ${noted.after}px after: ${JSON.stringify(noted)}`);
        say(`note holder: ${noted.before}px empty, ${noted.during}px with a note, ${noted.after}px after`);
      } finally { await v.done(); }
    }

    // 4. Maps keeps its own width.
    {
      const c = await open(browser, S, 1280, 'mia', '/calendar');
      try {
        await c.tab.eval(`localStorage.setItem('app.destination.calendar', JSON.stringify({ sideW: 600 }))`);
        await c.reload();
        expect(near((await c.m()).side.w, 600, 1), 'Calendar did not take a remembered 600px');
        const mp = await open(browser, S, 1280, 'mia', '/map');
        try {
          const m = await mp.m();
          if (m.noWebgl) say('SKIPPED Maps\' own width: no WebGL here');
          else {
            expect(near(m.side.w, 1280 / 3, 2), `Maps took the Calendar's width: ${m.side.w}px`);
            await mp.drag(-80);
            const kept = Math.round((await mp.m()).side.w);
            await mp.reload();
            expect(near((await mp.m()).side.w, kept, 1), 'Maps did not keep its own width after a reload');
            const own = await mp.tab.eval(`JSON.parse(localStorage.getItem('app.destination.map')).sideW`);
            expect(own === kept, `Maps remembers ${own}, not ${kept}`);
            await c.reload();
            expect(near((await c.m()).side.w, 600, 1), 'Calendar lost its own width when Maps set theirs');
            say(`calendar 600 and map ${kept}, each its own`);
          }
        } finally { await mp.done(); }
      } finally { await c.done(); }
    }

    // 7. Narrow: no handle, the layout as it was.
    for (const name of ['/calendar', '/map']) {
      {
        const v = await open(browser, S, 800, 'mia', name);
        try {
          const m = await v.m();
          if (name === '/map' && m.noWebgl) { say('SKIPPED Map at 800: no WebGL'); } else {
            expect(!m.split.shown, `${name} at 800: the handle is there in the stacked layout`);
            expect(m.side.y > m.main.y + 100 && near(m.side.w, m.dest.w, 20), `${name} at 800: the panel is not stacked full width under the main part (${JSON.stringify([m.main, m.side])})`);
            say(`${name} 800: no handle, panel ${Math.round(m.side.w)}px at y ${Math.round(m.side.y)} under the main part`);
          }
        } finally { await v.done(); }
      }
      {
        const v = await open(browser, S, 390, 'mia', name);
        try {
          const m = await v.m();
          expect(!m.split.shown, `${name} at 390: the handle is there on a phone`);
          expect(near(m.main.w, m.dest.w, 1) && !m.side.shown, `${name} at 390: the main part is ${m.main.w}px of ${m.dest.w}px with the panel ${m.side.shown ? 'shown' : 'hidden'} (a tab each)`);
          const tabs = await v.tab.eval(`[...document.querySelectorAll('#dest-tabs [data-tab]')].map((b) => b.dataset.tab)`);
          expect(tabs.length >= 2, `${name} at 390: no tab for the panel`);
          await v.tab.eval(`document.querySelectorAll('#dest-tabs [data-tab]')[1].click()`);
          await waitForPage(v.tab, `!document.getElementById('dest-side').hidden`, { what: 'the panel tab' });
          const p = await v.m();
          expect(near(p.side.w, p.dest.w, 1) && !p.split.shown, `${name} at 390: the panel's tab is ${p.side.w}px of ${p.dest.w}px, handle ${p.split.shown ? 'shown' : 'hidden'}`);
          expect(await v.tab.eval(`getComputedStyle(document.getElementById('dest-split')).display === 'none'`), `${name} at 390: the handle is drawn`);
          say(`${name} 390: no handle`);
        } finally { await v.done(); }
      }
    }
  } finally {
    try { if (browser) { browser.cdp.ws.close(); browser.child.kill(); fs.rmSync(browser.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } } catch { /* best effort */ }
    if (server) await stopServer(server);
    fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  if (failures.length) { for (const f of failures) say('FAIL', f); return 1; }
  say('ok');
  return 0;
}
process.exit(await main());
