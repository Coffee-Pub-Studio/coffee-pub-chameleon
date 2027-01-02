// check-phone-bars.mjs: Itinerary's one top row on a phone, its View and Add buttons, what moved into More, and the bars stepping aside
// while it is scrolled (GitHub #2362; public/phone-bars.js, public/phone-dock.js, host.screen.oneRow in public/sdk/host.js). The rule (barsMove) in Node, then the running product in headless Chromium with real
// touch swipes at 390 x 844: down hides, a small scroll up, the top, near the end, typing and a sheet bring them back, one turn changes
// the module's height once, a slow read to the end never goes round, less motion fades, another module and a wide window change nothing.
// A real iPhone's smoothness is not judged here. Usage: node tools/check-phone-bars.mjs [port]. SHOTS=<folder> keeps pictures.
// With no Chromium the browser half says SKIPPED.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { findBrowser, launch, freePort, stopServer, bootSeeded, Tab, sleep, driveScreen } from './shots.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const say = (...a) => console.log('check-phone-bars:', ...a);
const failures = [];
const expect = (ok, what, got) => { if (ok) say('ok', what); else { failures.push(what); say('FAIL', what, got === undefined ? '' : JSON.stringify(got)); } };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-bars-'));
fs.writeFileSync(path.join(dir, 'bars.mjs'), fs.readFileSync(path.join(ROOT, 'public/phone-bars.js'), 'utf8').replace(/^import .*$/m, 'const stillMotion = () => false;'));
const { barsMove } = await import(pathToFileURL(path.join(dir, 'bars.mjs')).href);
const at = { extra: 200, y: 500, rest: 2000 };
expect(barsMove({ ...at, away: false, way: 'down' }) === 'away', 'rule: down hides');
expect(barsMove({ ...at, away: false, way: 'down', y: 10 }) === null, 'rule: not at the top');
expect(barsMove({ ...at, away: false, way: 'down', rest: 400 }) === null, 'rule: not with little left');
for (const way of ['up', 'top', 'stay']) expect(barsMove({ ...at, away: true, way }) === 'shown', `rule: ${way} brings back`);
expect(barsMove({ ...at, away: true, way: 'down', rest: 200 }) === 'shown', 'rule: near the end brings back');
// No loop: whichever way the height changes at a turn, the same scroll position does not turn it again.
for (let rest = 0; rest < 1500; rest += 1) {
  const gone = barsMove({ ...at, away: false, way: 'down', rest }) === 'away';
  if (gone && barsMove({ ...at, away: true, way: 'down', rest: rest - at.extra })) { expect(false, 'rule: no loop going away', rest); break; }
  const back = barsMove({ ...at, away: true, way: 'down', rest }) === 'shown';
  if (back && barsMove({ ...at, away: false, way: 'down', rest: rest + at.extra })) { expect(false, 'rule: no loop coming back', rest); break; }
}

const chrome = findBrowser();
if (!chrome) say('SKIPPED: no Chromium, so nothing was looked at');
else {
  let server; let browser;
  try {
    const boot = await bootSeeded('travel', dir, Number(process.argv[2]) || await freePort());
    server = boot.server;
    browser = await launch(chrome);
    const open = async (w, h, mode) => {
      const tab = new Tab(browser.cdp, boot.ctx);
      await tab.open(w, mode, true);
      const send = (m, p) => tab.cdp.send(m, p, tab.sid);
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
      if (w < 700) await send('Emulation.setTouchEmulationEnabled', { enabled: true });
      browser.cdp.listeners.push((m) => { if (m.sessionId === tab.sid && m.method === 'Runtime.exceptionThrown') say('script error', m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); if (m.sessionId === tab.sid && m.method === 'Runtime.consoleAPICalled') say('CONSOLE', m.params.type, JSON.stringify(m.params.args.map((a) => a.description || a.value)).slice(0, 700)); });
      await driveScreen(tab, { id: `bars-${w}`, as: 'mia', url: `/#join=${boot.ctx.trip}`, wait: 'body.in-space', space: true, call: true, steps: [{ sleep: 1500 }] }, server.base, boot.cookies, boot.ctx);
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }, { name: 'prefers-color-scheme', value: mode }] }); // shots.mjs asks for less motion
      const errs = [];
      browser.cdp.listeners.push((m) => { if (m.sessionId === tab.sid && m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); });
      const go = async (name) => {
        await tab.eval(`([...document.querySelectorAll('#modules-menu .sdk-tabbar-tab')].find((b) => b.textContent.trim() === ${JSON.stringify(name)}).click(), 0)`);
        await sleep(2000);
      };
      const body = `(() => { const m = document.querySelector('.module[data-module="travel"]'); const find = (r) => { for (const e of r.querySelectorAll('*')) { if (e.id === 'body') return e; if (e.shadowRoot) { const f = find(e.shadowRoot); if (f) return f; } } return null; }; return find(m); })()`;
      const look = () => tab.eval(`(() => { const r = (e) => e.getBoundingClientRect(); const s = ${body}; return { away: document.body.classList.contains('bars-away'), top: Math.round(r(document.getElementById('topbar')).bottom), bar: Math.round(r(document.getElementById('subnav')).top), h: s.clientHeight, y: Math.round(s.scrollTop), rest: Math.round(s.scrollHeight - s.clientHeight - s.scrollTop), vh: innerHeight, wide: document.documentElement.scrollWidth }; })()`);
      const swipe = async (dy, { ms = 12, x = 200, from = 480 } = {}) => {
        const touch = (type, y) => send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
        await touch('touchStart', from);
        const n = Math.max(4, Math.round(Math.abs(dy) / 15));
        for (let i = 1; i <= n; i += 1) { await touch('touchMove', from + (dy * i) / n); await sleep(ms); }
        await sleep(60); // at rest before the finger lifts: no glide
        await touch('touchEnd', 0);
      };
      const shot = async (name) => { if (!process.env.SHOTS) return; const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(process.env.SHOTS, `${name}.png`), Buffer.from(r.data, 'base64')); };
      const put = async (y) => { await tab.eval(`(${body}.scrollTo({ top: ${y}, behavior: 'instant' }), 0)`); await sleep(500); };
      return { tab, send, go, look, swipe, shot, put, body, errs };
    };

    for (const mode of ['light', 'dark']) {
      const p = await open(390, 844, mode);
      await p.go('Itinerary');
      await p.put(0);
      // One row: the name, the phase under it, Search; none of the rows that were under it.
      const row = await p.tab.eval(`(() => { const on = (q) => [...document.querySelectorAll(q)].some((e) => e.getClientRects().length); const s = document.getElementById('canvas').getBoundingClientRect(); return { name: document.querySelector('.nav-toggle-name').textContent, note: document.querySelector('.nav-toggle-note')?.textContent || '', search: on('#topbar-search-button'), left: ['.topbar .brand-home', '#notifications-bell', '#theme-mode-button', '.topbar .sdk-strip', '.module[data-module="travel"] .mf-titlebar', '.module[data-module="travel"] .mf-toolbar', '.module[data-module="travel"] .mf-status'].filter(on), top: Math.round(s.top), view: document.querySelector('.sdk-phone-view-name').textContent, add: on('.sdk-phone-add') }; })()`);
      expect(row.search && /^.+, \d of \d$/.test(row.note) && !row.left.length && row.top <= 56, `${mode}: one top row, ${row.top}px`, row);
      expect(row.view === 'Days' && row.add, `${mode}: View and Add are over the bar`, row);
      const before = await p.look();
      expect(!before.away && before.rest > 1000, `${mode}: the bars are there on opening`, before);
      await p.shot(`hide-390-${mode}-1-shown`);
      await p.tab.eval(`(() => { const s = ${p.body}; window.__h = []; window.__turns = []; new ResizeObserver(() => window.__h.push(s.clientHeight)).observe(s); new MutationObserver(() => window.__turns.push(document.body.classList.contains('bars-away'))).observe(document.body, { attributeFilter: ['class'] }); return 0; })()`);
      // Every frame's place of the module's list, so a jump at either end of a slide shows.
      await p.tab.eval(`(() => { const s = ${p.body}; window.__y = []; const f = () => { window.__y.push(Math.round(s.getBoundingClientRect().top)); requestAnimationFrame(f); }; f(); return 0; })()`);
      const path = async () => { const ys = await p.tab.eval('window.__y.splice(0)'); return ys.filter((v, i) => i === 0 || v !== ys[i - 1]); };
      await p.swipe(-160);
      await sleep(600);
      const upward = await path();
      expect(upward.length > 4 && upward.every((v, i) => i === 0 || v < upward[i - 1]), `${mode}: going away it slides up without a jump back`, upward);
      const gone = await p.look();
      expect(gone.away && gone.top > 0 && gone.top <= 6 && gone.bar >= gone.vh, `${mode}: down leaves a thin line on top and no bar below`, gone);
      expect(gone.h > before.h + 100 && gone.wide === 390, `${mode}: the module is taller (${before.h} to ${gone.h})`, gone);
      const heights = await p.tab.eval('window.__h');
      expect(heights.length === 2, `${mode}: one turn lays the module out once`, heights);
      await p.shot(`hide-390-${mode}-2-away`);
      await p.swipe(50, { from: 300 });
      await sleep(700);
      const down = await path();
      expect(down.length > 4 && down.every((v, i) => i === 0 || v >= down[i - 1]), `${mode}: coming back it slides down without a jump`, down);
      const back = await p.look();
      expect(!back.away && back.top === before.top && back.bar === before.bar && back.h === before.h, `${mode}: a small scroll up brings all back`, back);
      await p.shot(`hide-390-${mode}-3-back`);
      expect(p.errs.length === 0, `${mode}: no script error`, p.errs);

      const press = async (q, text = '') => { await p.tab.eval(`([...document.querySelectorAll(${JSON.stringify(q)})].filter((e) => e.getClientRects().length).find((e) => e.textContent.includes(${JSON.stringify(text)}) || (e.getAttribute('aria-label') || '').includes(${JSON.stringify(text)})).click(), 0)`); await sleep(700); };
      const words = (q) => p.tab.eval(`[...document.querySelectorAll(${JSON.stringify(q)})].filter((e) => e.getClientRects().length).map((e) => e.innerText.trim().replace(/\\s+/g, ' '))`);
      await press('.sdk-phone-view');
      const views = await words('.host-menu [role^="menuitem"]');
      expect(['Days', 'Decisions', 'Bookings', 'Find and filter'].every((w) => views.some((v) => v.includes(w))), `${mode}: View holds the views and Find and filter`, views);
      await p.shot(`row-390-${mode}-view`);
      await press('.host-menu [role^="menuitem"]', 'Bookings');
      expect((await words('.sdk-phone-view-name'))[0] === 'Bookings', `${mode}: a view picked shows on the button`);
      await p.shot(`row-390-${mode}-bookings`);
      await press('.sdk-phone-view'); await press('.host-menu [role^="menuitem"]', 'Find and filter');
      await p.tab.eval(`(() => { const i = document.querySelector('.module[data-module="travel"] .mf-search-input'); i.value = 'hotel'; i.dispatchEvent(new Event('input', { bubbles: true })); return 0; })()`);
      await sleep(800);
      const found = { status: (await words('.module[data-module="travel"] .mf-status'))[0] || '', bar: await words('.module[data-module="travel"] .mf-toolbar > *') };
      expect(/Found \d/.test(found.status) && found.bar.some((w) => w.includes('Filters')), `${mode}: Find and filter shows the search, Filters and how many`, found);
      await p.shot(`row-390-${mode}-find`);
      await press('.mf-narrow-close');
      expect(!(await words('.module[data-module="travel"] .mf-toolbar')).length, `${mode}: closed, the row is gone`);
      await press('.sdk-phone-view'); await press('.host-menu [role^="menuitem"]', 'Days');
      await press('.sdk-phone-add');
      expect((await words('.host-menu [role^="menuitem"]')).length > 2, `${mode}: Add opens what can be added`);
      await p.shot(`row-390-${mode}-add`);
      await p.tab.eval("(document.querySelector('.sdk-phone-add').click(), 0)");
      await press('#subnav-more');
      const more = await words('dialog.sdk-bottom-sheet .sdk-menu-item');
      expect(['empty days', 'Edit', 'Share', 'Phases', 'Notifications', 'mode'].every((w) => more.some((m) => m.includes(w))), `${mode}: More holds what left the rows`, more);
      await p.shot(`row-390-${mode}-more`);
      await press('dialog.sdk-bottom-sheet .sdk-menu-item', 'Notifications');
      const bell = await p.tab.eval("(() => { const r = document.querySelector('.bell-list')?.getBoundingClientRect(); return r && { top: Math.round(r.top), bottom: Math.round(r.bottom) }; })()");
      expect(bell && bell.top >= 0 && bell.bottom <= 844, `${mode}: the notices open on the screen`, bell);
      await p.shot(`row-390-${mode}-notices`);
      await p.tab.eval("(document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), 0)");
      await press('#subnav-more'); await press('dialog.sdk-bottom-sheet .sdk-menu-item', 'Phases');
      expect((await words('dialog[open]')).length === 1, `${mode}: the phases open`);
      await p.tab.eval("(document.querySelector('dialog[open]').dispatchEvent(new Event('cancel', { cancelable: true })), document.querySelector('dialog[open]')?.close(), 0)");
      await sleep(400);
      expect(p.errs.length === 0, `${mode}: still no script error`, p.errs);

      if (mode === 'light') {
        await p.swipe(-160); await sleep(600);
        await p.put(0);
        expect(!(await p.look()).away, 'at the top they are back');
        await p.tab.eval(`(${p.body}.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })), 0)`);
        await p.put(600);
        expect(!(await p.look()).away, 'a scroll the module makes by itself hides nothing');

        // Slowly to the very end, across both limits.
        const far = await p.look();
        await p.put(far.y + far.rest - 900);
        await p.tab.eval('(window.__turns.length = 0, 0)');
        for (let i = 0; i < 24; i += 1) await p.swipe(-70, { ms: 20 });
        await sleep(600);
        const end = await p.look();
        const turns = (await p.tab.eval('window.__turns')).filter((v, i, a) => i === 0 || v !== a[i - 1]);
        expect(end.rest <= 2 && !end.away, 'at the end they are there', end);
        expect(turns.length <= 2, 'a slow read to the end never goes round', turns);
        await p.shot('hide-390-light-4-end');
        // Flung there, the same.
        await p.put(600); await p.swipe(-160); await sleep(600);
        expect((await p.look()).away, 'down hides again');
        await p.put(99999);
        await sleep(400);
        const flung = await p.look();
        if (flung.away) await p.swipe(-60);
        await sleep(600);
        expect(!(await p.look()).away, 'flung to the end they are back', flung);

        // Typing, and a sheet.
        await p.put(600); await p.swipe(-160); await sleep(600);
        await p.tab.eval(`(() => { const i = document.createElement('input'); i.id = 'probe'; ${p.body}.parentNode.append(i); i.focus(); return 0; })()`);
        await sleep(600);
        expect(!(await p.look()).away, 'typing brings them back');
        await p.swipe(-160); await sleep(600);
        expect(!(await p.look()).away, 'they stay while typing');
        await p.tab.eval(`(() => { let a = document.activeElement; while (a.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; a.blur(); a.remove(); return 0; })()`);
        await p.swipe(-160); await sleep(600);
        expect((await p.look()).away, 'done typing, down hides');
        await p.tab.eval(`(() => { const d = document.createElement('dialog'); d.id = 'probe-sheet'; d.innerHTML = '<button>x</button>'; document.body.append(d); d.showModal(); return 0; })()`);
        await sleep(600);
        expect(!(await p.look()).away, 'a sheet brings them back');
        await p.tab.eval("(document.getElementById('probe-sheet').remove(), 0)");
        // The keyboard on a bar that is off the screen.
        await p.swipe(-160); await sleep(600);
        expect((await p.look()).away, 'down hides after the sheet');
        await p.tab.eval("(document.getElementById('subnav-more').focus(), 0)");
        await sleep(100);
        const key = await p.look();
        expect(!key.away && key.top === before.top && key.bar === before.bar, 'the keyboard on a hidden bar brings them back at once', key);
        // Turned round in the middle of a turn.
        await p.tab.eval("(document.activeElement.blur(), 0)");
        await p.swipe(-120, { ms: 2 }); await p.swipe(60, { from: 300, ms: 2 }); await sleep(900);
        expect(!(await p.look()).away, 'turned round mid-way they end up there', await p.look());

        // Another module: nothing changes.
        await p.swipe(-160); await sleep(600);
        expect((await p.look()).away, 'down hides before another module is opened');
        await p.go('Budget');
        expect(await p.tab.eval("!document.body.classList.contains('bars-away')"), 'another module opened: the bars are back');
        const other = await p.tab.eval(`['.topbar .sdk-strip', '#notifications-bell', '.module[data-module="budget"] .mf-titlebar'].every((q) => [...document.querySelectorAll(q)].some((e) => e.getClientRects().length)) && !document.querySelector('.sdk-phone-dock').getClientRects().length`);
        expect(other, 'another module has its rows as before');
        await p.shot('row-390-light-budget');
        await p.swipe(-300); await sleep(600);
        expect(await p.tab.eval("!document.body.classList.contains('bars-away')"), 'another module scrolled: the bars stay');

        // Less motion: a fade, nothing slides.
        await p.go('Itinerary');
        await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
        await p.put(600);
        await p.tab.eval("(() => { window.__kinds = []; const a = Element.prototype.animate; Element.prototype.animate = function (k, o) { window.__kinds.push(...Object.keys(k[0])); return a.call(this, k, o); }; return 0; })()");
        await p.swipe(-160); await sleep(700);
        const still = await p.look();
        await p.swipe(50, { from: 300 }); await sleep(700);
        const kinds = [...new Set(await p.tab.eval('window.__kinds'))];
        expect(still.away && !(await p.look()).away && kinds.join() === 'opacity', 'less motion: they fade', { still, kinds });
      }
      await p.tab.close();
    }

    const wide = await open(1280, 800, 'light');
    const first = await wide.tab.eval(`Boolean(document.querySelector('.module[data-module="travel"]'))`);
    if (first) {
      await wide.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 640, y: 500, deltaX: 0, deltaY: 600 });
      await sleep(700);
      const w = await wide.look();
      expect(await wide.tab.eval(`document.querySelector('.module[data-module="travel"] .mf-titlebar').getClientRects().length > 0 && !document.querySelector('.sdk-phone-dock').getClientRects().length`), 'wide: its rows as before');
      expect(!w.away && w.top > 30, 'wide: nothing hides', w);
      await wide.shot('hide-1280-light');
    } else expect(false, 'wide: Itinerary is not on the canvas');
    await wide.tab.close();
  } finally {
    try { browser.cdp.ws.close(); browser.child.kill(); } catch { /* not started */ }
    if (server) await stopServer(server);
  }
}
fs.rmSync(dir, { recursive: true, force: true });
if (failures.length) { say(`FAILED: ${failures.length}`); process.exit(1); }
say('passed');
