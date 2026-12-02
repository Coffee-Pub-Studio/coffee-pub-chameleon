#!/usr/bin/env node
/*
 * check-booking-page-ui.mjs -- the public booking pages in a real browser (documentation/plans/plan-booking-pages.md, step 5:
 * public/shared.js, public/booking-page.js and .css) against a throwaway server (tools/lib/booking-live.mjs), plus the files of
 * the SDK's host.booking (step 6) read as code.
 *   - Read as code: host.booking names every call the bridge answers; the page writes plain text only (no innerHTML).
 *   - A booking page, phone and desktop, light and dark: title, who, the length choice, a month of days with the first free day
 *     chosen, the visitor's zone by default (a zone the browser is set to) and changed from a plain list, times in that zone,
 *     Book off for 3 seconds and until a time is picked, the form with the hidden field out of sight, the confirmation (time in
 *     their zone, the place, Add to calendar, the private link), the booking in the person's list.
 *   - The refusals in the page's words: a hidden field filled (the server's "reload" sentence: the page reloads its data and
 *     says so, and the next Book works), a time just taken (the server's sentence, the time gone from the list), too many tries.
 *   - The visitor's own link: the meeting, Move (another time, through the free times) and Cancel (asked first), the calendar file,
 *     "This meeting is cancelled." and, with the server's clock moved on, "This meeting can no longer be changed here."
 *   - Keyboard: a day and a time chosen with Enter; every control has a name. 390 and 1280: no sideways scroll, 44px targets.
 *   - Every page: no console error, no policy violation, no request to another site, no inline script, style or style attribute.
 * BOOKING_UI_SHOTS=<folder> keeps pictures at 1280 and 390, light and dark. No Chromium: SKIPPED, exit 0.
 */
import fs from 'node:fs';
import path from 'node:path';
import { findBrowser, launch, Tab, sleep } from './shots.mjs';
import { waitForPage } from './lib/page-wait.mjs';
import { startServer, send, setUp, tempBase, dayFromNow, OPEN_PAGE, ROOT } from './lib/booking-live.mjs';

const say = (...a) => console.log('check-booking-page-ui:', ...a);
const failures = [];
const fail = (m) => failures.push(m);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// ---- the files, as code ----
{
  const host = read('public/sdk/host.js');
  const mh = read('public/module-host.js');
  for (const name of ['pages', 'create', 'update', 'remember', 'newAddress', 'remove', 'bookings', 'cancel']) {
    if (!new RegExp(`\\b${name}: \\(`).test(host.slice(host.indexOf('booking: {')))) fail(`host.booking.${name} is not in the SDK`);
  }
  for (const name of ['booking.pages', 'booking.create', 'booking.update', 'booking.remember', 'booking.newAddress', 'booking.remove', 'booking.bookings', 'booking.cancel']) {
    if (!host.includes(`'${name}'`) || !mh.includes(`'${name}'`)) fail(`${name} is not on both sides of the bridge`);
  }
  const page = read('public/booking-page.js').replace(/\/\/.*$/gm, '');
  if (/innerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|\.setAttribute\(\s*['"]style['"]|cssText/.test(page)) fail('booking-page.js writes HTML, evaluates text or sets a style');
  if (!read('public/shared.html').includes('/booking-page.css')) fail('shared.html does not load booking-page.css');
}

const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
const zoneWord = (z) => z.replace(/_/g, ' ');
const clock = (iso, tz) => norm(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(new Date(iso)));
const dateLong = (iso, tz) => norm(new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso)));
const plus = (day, k) => new Date(Date.parse(`${day}T00:00:00Z`) + k * 86400000).toISOString().slice(0, 10);
const RELOAD = 'That could not be booked. Reload the page and try again.';

async function main() {
  const bin = findBrowser();
  if (!bin) { say('live part SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return failures.length ? 1 : 0; }
  const base = tempBase('check-booking-page-ui');
  const servers = [];
  let browser = null;
  let ipN = 0;
  const nextIp = () => { ipN += 1; return `10.9.${(ipN >> 8) & 255}.${ipN & 255}`; };
  try {
    let S = await startServer(base, 'b', {});
    servers.push(S);
    const url = (p) => `http://127.0.0.1:${S.port}${p}`;
    const { people } = await setUp(S);
    const mk = async (fields) => {
      const r = await send(S, 'POST', '/api/modules/calendar/booking-pages', { cookie: people.pat.token, body: fields });
      if (r.status !== 201) throw new Error(`a booking page was not made: ${r.text}`);
      return r.json.url.slice('/shared/'.length);
    };
    const A = await mk({ ...OPEN_PAGE, description: 'A short call.\nBring questions.' });
    const B = await mk({ ...OPEN_PAGE, title: 'Quick chat', description: '', lengths: [45], questions: [] });
    const pub = (method, p, body, ip) => send(S, method, p, { body, ip: ip || nextIp() });
    const D = dayFromNow(3);

    browser = await launch(bin);
    const shotDir = process.env.BOOKING_UI_SHOTS || '';
    const shot = async (t, name) => {
      if (!shotDir) return;
      fs.mkdirSync(shotDir, { recursive: true });
      const m = await t.cdp.send('Page.getLayoutMetrics', {}, t.sid);
      const size = m.cssContentSize || m.contentSize;
      const r = await t.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: t.size, height: Math.min(Math.ceil(size.height), 2400), scale: 1 } }, t.sid);
      fs.writeFileSync(path.join(shotDir, `${name}.png`), Buffer.from(r.data, 'base64'));
    };

    // A fresh browser context, as a stranger: its own address, its zone and language, the theme asked for.
    const open = async (token, { size = 1280, mode = 'light', zone = 'America/New_York', ip = nextIp(), expect = [] } = {}) => {
      const { cdp } = browser;
      const t = new Tab(cdp, {});
      const { browserContextId } = await cdp.send('Target.createBrowserContext');
      t.contextId = browserContextId;
      const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
      t.targetId = targetId; t.sid = sessionId; t.size = size; t.mode = mode;
      const sx = (m, p) => cdp.send(m, p, sessionId);
      for (const d of ['Page', 'Runtime', 'Network', 'Log']) await sx(`${d}.enable`);
      const phone = size < 600;
      await sx('Emulation.setDeviceMetricsOverride', { width: size, height: phone ? 800 : 900, deviceScaleFactor: phone ? 2 : 1, mobile: phone });
      await sx('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: mode }] });
      await sx('Emulation.setTimezoneOverride', { timezoneId: zone });
      await sx('Emulation.setLocaleOverride', { locale: 'en-US' }).catch(() => {});
      await sx('Network.setExtraHTTPHeaders', { headers: { 'X-Forwarded-For': ip } });
      await sx('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('app.themeMode', ${JSON.stringify(mode)}); } catch (e) {}` });
      const seen = { errors: [], csp: [], external: [], failed: [] };
      t.seen = seen;
      cdp.listeners.push((m) => {
        if (m.sessionId !== sessionId) return;
        if (m.method === 'Log.entryAdded') {
          const e = m.params.entry;
          if (e.level !== 'error' && e.level !== 'warning') return;
          // A refusal the check provokes on purpose is logged by the browser as a failed load; it is not a page error.
          if (e.source === 'network' && expect.some((c) => e.text.includes(`status of ${c}`))) return;
          (/Content Security Policy|violat/i.test(e.text) ? seen.csp : seen.errors).push(`${e.text} ${e.url || ''}`);
        }
        if (m.method === 'Runtime.exceptionThrown') seen.errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
        if (m.method === 'Network.requestWillBeSent') { const u = m.params.request.url; if (!u.startsWith(url('')) && !/^(data|blob|about):/.test(u)) seen.external.push(u); }
        if (m.method === 'Network.loadingFailed' && !m.params.canceled) seen.failed.push(`${m.params.errorText} ${m.params.blockedReason || ''}`);
        if (m.method === 'Network.responseReceived' && m.params.response.status >= 400 && !/\/api\/shared\//.test(m.params.response.url)) seen.failed.push(`${m.params.response.status} ${m.params.response.url}`);
      });
      t.loadedAt = Date.now();
      await sx('Page.navigate', { url: url(`/shared/${token}`) });
      return t;
    };
    const clean = (name, t) => {
      const bad = [...t.seen.errors, ...t.seen.failed];
      if (bad.length) fail(`${name}: console or network errors: ${bad.slice(0, 4).join(' ; ')}`);
      if (t.seen.csp.length) fail(`${name}: content security policy violations: ${t.seen.csp.slice(0, 3).join(' ; ')}`);
      if (t.seen.external.length) fail(`${name}: requests to another site: ${t.seen.external.join(', ')}`);
    };
    const until = (t, expr, test, what, ms = 15000) => waitForPage(t, expr, { what, test, timeoutMs: ms, soft: true });
    const text = (t, sel) => t.eval(`(document.querySelector(${JSON.stringify(sel)}) || {}).innerText || ''`);
    const doc = (t) => t.eval(`({ wide: document.documentElement.scrollWidth - window.innerWidth, styles: document.querySelectorAll('style').length, inline: [...document.scripts].filter((s) => !s.src).length, attrs: document.querySelectorAll('[style]').length, mode: document.documentElement.dataset.themeMode })`);
    const pickDay = async (t, day, nth = 0) => {
      await t.click(`.bk-day[data-day="${day}"]`);
      await t.waitFor('.bk-time');
      return t.eval(`(() => { const b = document.querySelectorAll('.bk-time')[${nth}]; b.click(); return b.dataset.start; })()`);
    };
    const bookEnabled = (t) => until(t, `!document.querySelector('.bk-book').disabled`, Boolean, 'Book to turn on', 8000);

    // ---- 1. the page, in New York's time: the first look, 3 seconds, the form ----
    const t1 = await open(A, { zone: 'America/New_York', expect: [] });
    try {
      await t1.waitFor('.bk-day:not(:disabled)');
      const early = await t1.eval(`document.querySelector('.bk-book').disabled`);
      if (early !== true) fail('Book is on before the page has waited 3 seconds');
      const first = await t1.eval(`({ h1: document.querySelector('h1').innerText, by: document.querySelector('.sh-by').innerText, about: document.querySelector('.bk-about').innerText, title: document.title,
        chips: [...document.querySelectorAll('.bk-chip')].map((c) => c.innerText + ':' + c.getAttribute('aria-pressed')), zone: document.querySelector('.bk-zone select').value,
        on: !!document.querySelector('.bk-day.is-on'), firstTimes: document.querySelectorAll('.bk-time').length, formShown: !document.querySelector('.bk-form').hidden,
        prevOff: document.querySelector('.bk-nav').disabled, month: document.querySelector('.bk-month-title').innerText })`);
      if (first.h1 !== 'Talk' || first.title !== 'Talk') fail(`the page's title reads "${first.h1}" and the tab "${first.title}"`);
      if (first.by !== 'with Pat') fail(`who reads "${first.by}"`);
      if (!first.about.includes('A short call.') || !first.about.includes('Bring questions.')) fail(`the description reads "${first.about}"`);
      if (first.chips.join('|') !== '30 minutes:true|1 hour:false') fail(`the lengths read ${first.chips.join('|')}`);
      if (first.zone !== 'America/New_York') fail(`the visitor's zone starts as ${first.zone}, not the browser's`);
      if (!first.on || !first.firstTimes) fail('the page does not open on the first day with a free time');
      if (first.formShown) fail('the form shows before a time is picked');
      if (!first.prevOff) fail('Earlier month is on in the current month');
      // Another zone, from the plain list: the times follow it.
      await t1.eval(`(() => { const s = document.querySelector('.bk-zone select'); s.value = 'Asia/Tokyo'; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
      await t1.waitFor('.bk-time');
      const start = await pickDay(t1, D, 2);
      const label = await text(t1, '.bk-time[aria-pressed="true"]');
      if (norm(label) !== clock(start, 'Asia/Tokyo')) fail(`a time reads "${label}" in Tokyo, not ${clock(start, 'Asia/Tokyo')}`);
      await until(t1, `!document.querySelector('.bk-form').hidden`, Boolean, 'the form');
      const picked = await text(t1, '.bk-picked');
      if (!picked.includes('(Asia/Tokyo)') || !norm(picked).includes(clock(start, 'Asia/Tokyo'))) fail(`the chosen time reads "${picked}"`);
      // The hidden field is out of sight and out of the tab order; the name field is the first thing asked.
      const trap = await t1.eval(`(() => { const t = document.querySelector('.bk-trap input'); const r = t.closest('.bk-trap').getBoundingClientRect(); return { w: r.width, h: r.height, tab: t.tabIndex, hidden: t.closest('[aria-hidden="true"]') !== null, name: t.name }; })()`);
      if (trap.w > 2 || trap.h > 2 || trap.tab !== -1 || !trap.hidden || trap.name !== 'website') fail(`the hidden field is ${JSON.stringify(trap)}`);
      // Required fields: pressing Book with nothing says what is missing.
      const wait = 3200 - (Date.now() - t1.loadedAt);
      if (wait > 0) await sleep(wait);
      if (!(await bookEnabled(t1))) fail('Book stays off after 3 seconds with a time picked');
      await t1.click('.bk-book');
      const errs = await t1.eval(`[...document.querySelectorAll('.bk-form .sdk-error')].map((e) => e.innerText).filter(Boolean)`);
      if (errs.length !== 3 || !errs[0].includes('name') || !errs[1].includes('email') || !errs[2].includes('What about?')) fail(`empty form says ${JSON.stringify(errs)}`);
      if (!(await t1.eval(`document.activeElement.type === 'text' && document.activeElement.autocomplete === 'name'`))) fail('focus does not go to the first missing field');
      await t1.typeInto('input[autocomplete="name"]', 'Ana Visitor');
      await t1.typeInto('input[autocomplete="email"]', 'ana@example.com');
      await t1.typeInto('.bk-form input[type="text"]:not([name="website"]):not([autocomplete])', 'Planning');
      await shot(t1, 'booking-form-1280-light');
      await t1.click('.bk-book');
      await t1.waitFor('.bk-done');
      const done = await t1.eval(`({ h1: document.querySelector('h1').innerText, text: document.querySelector('.bk-done').innerText, cal: document.querySelector('.bk-cta').getAttribute('href'), place: document.querySelector('.bk-place a')?.href || '', addr: document.querySelector('.bk-address').value, link: document.querySelector('.bk-private .bk-link').getAttribute('href') })`);
      if (done.h1 !== 'You are booked.') fail(`the confirmation reads "${done.h1}"`);
      const flat = norm(done.text);
      for (const need of [dateLong(start, 'Asia/Tokyo'), clock(start, 'Asia/Tokyo'), '(Asia/Tokyo)', 'Add to calendar', 'Change or cancel', 'Ana Visitor', 'Copy']) if (!flat.includes(need)) fail(`the confirmation lacks "${need}" ("${flat.slice(0, 260)}")`);
      if (done.place !== 'https://call.example.com/pat') fail(`the place link is "${done.place}"`);
      if (!/^\/api\/shared\/[A-Za-z0-9_-]{43}\/calendar\.ics$/.test(done.cal)) fail(`the calendar file's address is ${done.cal}`);
      if (!done.addr.startsWith(url('/shared/'))) fail(`the private link is ${done.addr}`);
      const ics = await pub('GET', done.cal);
      if (ics.status !== 200 || !/text\/calendar/.test(ics.headers['content-type'] || '') || !ics.text.includes('BEGIN:VCALENDAR')) fail(`the calendar file answers ${ics.status} ${ics.headers['content-type']}`);
      await shot(t1, 'booking-done-1280-light');
      const list = await send(S, 'GET', '/api/modules/calendar/bookings', { cookie: people.pat.token });
      const mine = (list.json?.bookings || []).find((b) => b.name === 'Ana Visitor');
      if (!mine || mine.start !== start || mine.email !== 'ana@example.com' || JSON.stringify(mine.answers) !== JSON.stringify([{ label: 'What about?', text: 'Planning' }])) fail(`the booking the person sees is ${JSON.stringify(mine)}`);
      var manage = done.addr.slice(done.addr.lastIndexOf('/') + 1);
      var firstStart = start;
      const g = await doc(t1);
      if (g.wide > 0 || g.styles || g.inline || g.attrs) fail(`1280 light: ${JSON.stringify(g)}`);
      clean('the first booking', t1);
    } finally { await t1.close(); }
    say('a booking made in Tokyo time from a New York browser: zone from a plain list, 3 seconds, the form, the confirmation, the calendar file, the person\'s list');

    // ---- 2. a hidden field filled: the page reloads its data, says so, and the next Book works ----
    const t2 = await open(A, { expect: [400] });
    try {
      await t2.waitFor('.bk-day:not(:disabled)');
      const start = await pickDay(t2, plus(D, 1), 0);
      await t2.typeInto('input[autocomplete="name"]', 'Bot Bert');
      await t2.typeInto('input[autocomplete="email"]', 'bert@example.com');
      await t2.typeInto('.bk-form input[type="text"]:not([name="website"]):not([autocomplete])', 'Spam');
      await t2.eval(`(() => { document.querySelector('.bk-trap input').value = 'x'; return true; })()`);
      const wait = 3300 - (Date.now() - t2.loadedAt);
      if (wait > 0) await sleep(wait);
      await bookEnabled(t2);
      await t2.click('.bk-book');
      await until(t2, `document.querySelector('.bk-form .bk-status')?.innerText || ''`, (v) => /reloaded/i.test(v), 'the reload sentence');
      const said = await text(t2, '.bk-form .bk-status');
      if (!/The page was reloaded\./.test(said)) fail(`after the reload sentence the page says "${said}"`);
      if (await t2.eval(`!!document.querySelector('.bk-done')`)) fail('a booking with the hidden field filled went through');
      if (!(await t2.eval(`document.querySelector('.bk-book').disabled`))) fail('Book is on at once after a reload (the 3 seconds start again)');
      if ((await t2.eval(`document.querySelector('input[autocomplete="name"]').value`)) !== 'Bot Bert') fail('the reload lost what the visitor typed');
      await t2.eval(`(() => { document.querySelector('.bk-trap input').value = ''; return true; })()`);
      await sleep(3300);
      await bookEnabled(t2);
      await t2.click('.bk-book');
      await t2.waitFor('.bk-done');
      const flat = norm(await text(t2, '.bk-done'));
      if (!flat.includes(dateLong(start, 'America/New_York')) || !flat.includes(clock(start, 'America/New_York')) || !flat.includes('(America/New York)')) fail(`the second confirmation lacks the time in New York: "${flat.slice(0, 200)}"`);
      var manageTwo = await t2.eval(`document.querySelector('.bk-address').value.split('/').pop()`);
      clean('the reload path', t2);
    } finally { await t2.close(); }
    say('a filled hidden field: the page says it reloaded, keeps the details, waits again, and the next Book works');

    // ---- 3. a time just taken ----
    const t3 = await open(A, { expect: [409] });
    try {
      await t3.waitFor('.bk-day:not(:disabled)');
      const start = await pickDay(t3, plus(D, 3), 4);
      await t3.typeInto('input[autocomplete="name"]', 'Late Lena');
      await t3.typeInto('input[autocomplete="email"]', 'lena@example.com');
      await t3.typeInto('.bk-form input[type="text"]:not([name="website"]):not([autocomplete])', 'Hello');
      // Someone else books the same time first.
      const got = await pub('GET', `/api/shared/${A}`);
      await sleep(3300);
      const r = await pub('POST', `/api/shared/${A}/book`, { start, length: 30, name: 'First Finn', email: 'finn@example.com', answers: { topic: 'x' }, tz: 'UTC', stamp: got.json.stamp, website: '' });
      if (r.status !== 201) fail(`the other visitor's booking answered ${r.status}: ${r.text}`);
      await bookEnabled(t3);
      await t3.click('.bk-book');
      await until(t3, `document.querySelector('.bk-form .bk-status')?.innerText || ''`, (v) => v.includes('That time was just taken. Pick another.'), 'the taken sentence');
      if (!(await text(t3, '.bk-form .bk-status')).includes('That time was just taken. Pick another.')) fail('the taken time is not said in the server\'s words');
      await until(t3, `!document.querySelector('.bk-time[data-start="${start}"]')`, Boolean, 'the taken time to leave the list');
      if (await t3.eval(`!!document.querySelector('.bk-time[data-start="${start}"]')`)) fail('the taken time is still in the list');
      if (!(await t3.eval(`document.querySelector('.bk-form').hidden`))) fail('the form stays open on a time that is gone');
      clean('the taken time', t3);
    } finally { await t3.close(); }
    say('a time just taken: the server\'s sentence, the time gone from the list');

    // ---- 4. too many tries ----
    {
      const ip = nextIp();
      const got = await pub('GET', `/api/shared/${A}`, undefined, ip);
      await sleep(3300);
      for (let i = 0; i < 5; i += 1) await pub('POST', `/api/shared/${A}/book`, { start: new Date(Date.now() + 86400000 * 5).toISOString(), length: 30, name: '', email: 'a@example.com', answers: {}, tz: 'UTC', stamp: got.json.stamp, website: '' }, ip);
      const t = await open(A, { ip, expect: [429] });
      try {
        await t.waitFor('.bk-day:not(:disabled)');
        await pickDay(t, plus(D, 4), 0);
        await t.typeInto('input[autocomplete="name"]', 'Many Mia');
        await t.typeInto('input[autocomplete="email"]', 'mia@example.com');
        await t.typeInto('.bk-form input[type="text"]:not([name="website"]):not([autocomplete])', 'Hi');
        await sleep(Math.max(0, 3300 - (Date.now() - t.loadedAt)));
        await bookEnabled(t);
        await t.click('.bk-book');
        await until(t, `document.querySelector('.bk-form .bk-status')?.innerText || ''`, (v) => v.includes('Too many tries'), 'the 429 sentence');
        const said = await text(t, '.bk-form .bk-status');
        if (said !== 'Too many tries. Wait a while and try again.') fail(`the 429 reads "${said}"`);
        clean('too many tries', t);
      } finally { await t.close(); }
      say('too many tries: the server\'s sentence');
    }

    // ---- 5. the visitor's own link: Move, then Cancel; a moved booking keeps its link ----
    const v1 = await open(manage, { expect: [] });
    try {
      await v1.waitFor('.bk-card');
      const g = await v1.eval(`({ h1: document.querySelector('h1').innerText, by: document.querySelector('.sh-by').innerText, text: document.querySelector('.bk-card').innerText, buttons: [...document.querySelectorAll('.bk-actions .btn')].map((b) => b.innerText.trim()) })`);
      if (g.h1 !== 'Talk' || g.by !== 'with Pat') fail(`the visitor's page reads "${g.h1}" "${g.by}"`);
      for (const need of [dateLong(firstStart, 'America/New_York'), clock(firstStart, 'America/New_York'), 'Ana Visitor', 'https://call.example.com/pat']) if (!norm(g.text).includes(need)) fail(`the visitor's page lacks "${need}" in New York time ("${norm(g.text).slice(0, 240)}")`);
      if (g.buttons.join('|') !== 'Add to calendar|Move|Cancel meeting') fail(`the visitor's actions read ${g.buttons.join('|')}`);
      await shot(v1, 'visitor-1280-light');
      await v1.click('.bk-actions button', 'Move');
      await v1.waitFor('.bk-move .bk-time', undefined, 20000);
      if (!(await v1.eval(`document.querySelector('.bk-move .bk-actions .btn-primary').disabled`))) fail('Move to this time is on before a time is picked');
      const target = await pickDay(v1, plus(D, 2), 1);
      await sleep(Math.max(0, 3300 - (Date.now() - v1.loadedAt)));
      await until(v1, `!document.querySelector('.bk-move .bk-actions .btn-primary').disabled`, Boolean, 'Move to this time to turn on', 8000);
      await v1.click('.bk-move .bk-actions .btn-primary');
      await until(v1, `document.querySelector('.bk-notice')?.innerText || ''`, (v) => v.includes('Moved'), 'the moved line');
      const after = norm(await text(v1, '.bk-card'));
      if (!after.includes(clock(target, 'America/New_York')) || !after.includes(dateLong(target, 'America/New_York'))) fail(`after Move the page reads "${after.slice(0, 200)}", not ${target}`);
      const stored = (await send(S, 'GET', '/api/modules/calendar/bookings', { cookie: people.pat.token })).json.bookings.find((b) => b.name === 'Ana Visitor');
      if (!stored || stored.start !== target) fail(`the person's list shows ${stored && stored.start} after the move, not ${target}`);
      // Cancel: asked first, and Keep it leaves it be.
      await v1.click('.bk-actions button', 'Cancel meeting');
      await v1.waitFor('.bk-confirm');
      await v1.click('.bk-confirm button', 'Keep it');
      if (!(await v1.eval(`!document.querySelector('.bk-confirm') && !document.querySelector('.bk-actions').hidden`))) fail('Keep it does not close the question');
      await v1.click('.bk-actions button', 'Cancel meeting');
      await v1.click('.bk-confirm button', 'Yes, cancel it');
      await until(v1, `document.querySelector('.bk-state')?.innerText || ''`, (v) => v.includes('This meeting is cancelled.'), 'the cancelled state');
      const gone = await text(v1, '.bk-card');
      if (!gone.includes('You cancelled it.') || /Move|Cancel meeting|Add to calendar/.test(gone)) fail(`the cancelled page reads "${norm(gone)}"`);
      const ics = await pub('GET', `/api/shared/${manage}/calendar.ics`);
      if (ics.status !== 409) fail(`the calendar file of a cancelled meeting answers ${ics.status}`);
      clean('the visitor\'s link', v1);
    } finally { await v1.close(); }
    say('the visitor\'s link: the meeting in their zone, Move (another time, the same link), Cancel (asked first), the cancelled state');

    // ---- 6. a person's cancel, with a note, shown on the visitor's link ----
    {
      const list = (await send(S, 'GET', '/api/modules/calendar/bookings', { cookie: people.pat.token })).json.bookings;
      const two = list.find((b) => b.name === 'Bot Bert');
      const c = await send(S, 'DELETE', `/api/modules/calendar/bookings/${two.id}`, { cookie: people.pat.token, body: { note: 'Sorry, I am away.' } });
      if (c.status !== 200) fail(`the person's cancel answered ${c.status}`);
      const v = await open(manageTwo, { expect: [] });
      try {
        await v.waitFor('.bk-state');
        const g = norm(await text(v, '.bk-card'));
        if (!g.includes('Pat cancelled it.') || !g.includes('Sorry, I am away.')) fail(`a cancelled-by-person page reads "${g}"`);
        clean('cancelled by the person', v);
      } finally { await v.close(); }
    }

    // ---- 7. both widths, both themes: no sideways scroll, 44px targets, the theme, no inline code ----
    const bookNow = async () => {
      const got = await pub('GET', `/api/shared/${A}`);
      await sleep(3300);
      const r = await pub('POST', `/api/shared/${A}/book`, { start: new Date(Date.parse(`${plus(D, 5)}T10:00:00Z`)).toISOString(), length: 30, name: 'Vera Visitor', email: 'vera@example.com', answers: { topic: 'Layout' }, tz: 'UTC', stamp: got.json.stamp, website: '' });
      if (r.status !== 201) throw new Error(`the layout booking answered ${r.status}`);
      return r.json.manage.split('/').pop();
    };
    const layoutLink = await bookNow();
    const backgrounds = {};
    for (const [size, mode] of [[1280, 'light'], [1280, 'dark'], [390, 'light'], [390, 'dark']]) {
      const t = await open(A, { size, mode });
      try {
        await t.waitFor('.bk-day:not(:disabled)');
        await pickDay(t, plus(D, 1), 0);
        await t.typeInto('input[autocomplete="name"]', 'Pat Tern');
        const m = await t.eval(`(() => {
          const targets = [...document.querySelectorAll('.bk-chip, .bk-time, .bk-day:not(:disabled), .bk-nav, .bk-zone select, .bk-form input:not([name="website"]), .bk-book')].map((e) => { const r = e.getBoundingClientRect(); return { cls: e.className, w: Math.round(r.width), h: Math.round(r.height) }; });
          const short = targets.filter((x) => x.h < 43.5 || (x.w < 43.5 && !/bk-form|input/.test(x.cls)));
          const edge = [...document.querySelectorAll('.bk-card, .bk-form, .bk-grid, .bk-zone')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 0.5).length;
          const unnamed = [...document.querySelectorAll('button, select, input:not([name="website"]), textarea, a[href]')].filter((e) => !(e.getAttribute('aria-label') || (e.labels && [...e.labels].map((l) => l.textContent).join('').trim()) || e.textContent.trim() || e.value)).length;
          return { short: short.slice(0, 4), count: targets.length, edge, unnamed, bg: getComputedStyle(document.body).backgroundColor, ink: getComputedStyle(document.querySelector('h1')).color, h1s: document.querySelectorAll('h1').length };
        })()`);
        const g = await doc(t);
        if (g.wide > 0) fail(`${size}/${mode}: scrolls sideways by ${g.wide}px`);
        if (g.styles || g.inline || g.attrs) fail(`${size}/${mode}: inline code in the DOM: ${JSON.stringify(g)}`);
        if (g.mode !== mode) fail(`${size}/${mode}: the theme is "${g.mode}"`);
        if (m.short.length) fail(`${size}/${mode}: targets under 44px: ${JSON.stringify(m.short)}`);
        if (m.edge) fail(`${size}/${mode}: ${m.edge} boxes run past the right edge`);
        if (m.unnamed) fail(`${size}/${mode}: ${m.unnamed} controls have no name`);
        if (m.h1s !== 1) fail(`${size}/${mode}: ${m.h1s} h1`);
        backgrounds[`${size}/${mode}`] = m.bg;
        await shot(t, `booking-${size}-${mode}`);
        clean(`${size}/${mode}`, t);
      } finally { await t.close(); }
      const v = await open(layoutLink, { size, mode });
      try {
        await v.waitFor('.bk-card');
        const g = await doc(v);
        if (g.wide > 0 || g.styles || g.inline || g.attrs) fail(`visitor ${size}/${mode}: ${JSON.stringify(g)}`);
        const short = await v.eval(`[...document.querySelectorAll('.bk-actions .btn')].filter((b) => b.getBoundingClientRect().height < 43.5).length`);
        if (short) fail(`visitor ${size}/${mode}: ${short} buttons under 44px`);
        await shot(v, `visitor-${size}-${mode}`);
        clean(`visitor ${size}/${mode}`, v);
      } finally { await v.close(); }
    }
    if (backgrounds['1280/light'] === backgrounds['1280/dark']) fail('light and dark look the same');
    say('1280 and 390, light and dark: no sideways scroll, targets 44px, controls named, no inline code');

    // ---- 8. keyboard, and a page with one length and no questions ----
    const tk = await open(B, { size: 390, zone: 'Europe/Oslo' });
    try {
      await tk.waitFor('.bk-day:not(:disabled)');
      const one = await tk.eval(`({ chips: document.querySelectorAll('.bk-chip').length, len: document.querySelector('.bk-length-one').innerText, fields: document.querySelectorAll('.bk-form .bk-field').length, about: !!document.querySelector('.bk-about') })`);
      if (one.chips || one.len !== '45 minutes' || one.fields !== 2 || one.about) fail(`a one-length page without questions draws ${JSON.stringify(one)}`);
      const key = (type, k, code, vk, txt) => tk.cdp.send('Input.dispatchKeyEvent', { type, key: k, code, windowsVirtualKeyCode: vk, ...(txt ? { text: txt } : {}) }, tk.sid);
      const enter = async () => { await key('keyDown', 'Enter', 'Enter', 13, '\r'); await key('keyUp', 'Enter', 'Enter', 13); };
      await tk.eval(`document.querySelector('.bk-day:not(:disabled):not(.is-on)').focus()`);
      await enter();
      await until(tk, `document.querySelectorAll('.bk-day[aria-pressed="true"]').length`, (n) => n === 1, 'a day chosen with Enter');
      await tk.eval(`document.querySelector('.bk-time').focus()`);
      await enter();
      if ((await tk.eval(`document.querySelector('.bk-time[aria-pressed="true"]') !== null && !document.querySelector('.bk-form').hidden`)) !== true) fail('a time chosen with Enter does not open the form');
      clean('keyboard and one length', tk);
    } finally { await tk.close(); }
    say('keyboard: a day and a time with Enter; one length and no questions drawn plainly');

    // ---- 9. a meeting that can no longer be changed: the server's clock moved on ----
    await S.stop();
    S = await startServer(base, 'b', {}, { dataDir: S.dataDir, clock: 20 * 86400000 });
    servers.push(S);
    const late = await open(layoutLink, { expect: [] });
    try {
      await late.waitFor('.bk-card');
      const g = norm(await text(late, '.bk-card'));
      if (!g.includes('This meeting can no longer be changed here.') || /Move|Cancel meeting/.test(g)) fail(`a meeting past its change time reads "${g}"`);
      clean('can no longer be changed', late);
    } finally { await late.close(); }
    say('a meeting past its change time: "This meeting can no longer be changed here."');
  } finally {
    if (browser) { try { browser.child.kill(); } catch { /* gone */ } }
    for (const s of servers) { try { await s.stop(); } catch { /* gone */ } }
    try { fs.rmSync(base, { recursive: true, force: true }); } catch { /* left behind */ }
  }
  return failures.length;
}

let code = 1;
try { code = await main(); } catch (err) { console.error(err); failures.push(`the check stopped: ${err.message}`); code = 1; }
if (failures.length) {
  for (const f of failures) console.error(`check-booking-page-ui: FAIL ${f}`);
  process.exit(1);
}
say('ok');
process.exit(code);
