#!/usr/bin/env node
/*
 * check-today-page.mjs -- Today on Home (documentation/plans/plan-today.md, phase 1b; public/today.js), live in headless
 * Chromium against a throwaway server with the Calendar, To-do and Polls on, a member (mia) in two spaces and one in none (lee):
 *   - the page: a region named by the date (an h2), the next step first (the shared banner, its button the first stop), Then beside
 *     it, the week, then straight away the space cards (the second layout pass, Thomas 2026-12-18: no separate Needs you, Today or
 *     New since list on Home); a polite status says how many things need you; nothing of a space mia is not in;
 *   - a row opens its object in its space: Enter on the poll's Then row enters that space with Polls open; the next step's Open
 *     enters the overdue task's space with To-do open (it says "Open in <space>", one line); coming back to Home reads Today
 *     again; the finished words compare with the week before ("12 more than last week"), and say the count alone with none;
 *   - a person in no space sees only the start slot: "You're not in any <spaces> yet.";
 *   - a failed read shows one line with Retry, Who's around still draws, and Retry brings the rows;
 *   - phase 2: nothing new on a card before the first mark; after one, each card says "N new since ..." (never an object's words, a
 *     markup-like space name as text), no mark on the first paint, marks sent on leaving (a failing one breaks nothing), and
 *     delivered (nothing new the next time);
 *   - "All N that need you" (a disclosure under Then) opens the whole Needs you list, each row a link with its lateness; the
 *     lateness line follows design 5b's rule (a triangle a day up to a week, then one and the number), in Why now, the rows, the
 *     week's Late column (first, the overdue rows) and a card's sentence;
 *   - a guest (a guest link) never sees Today;
 *   - at 390 wide nothing scrolls sideways;
 *   - phase 5, Brief me: no button without an AI service; with one (the fake model, tools/fake-model.mjs), a button under the next
 *     step that shows one paragraph with Close, the rows and the next step untouched; a failure says "Couldn't write the brief. Try
 *     again."; a second ask within 30 seconds says the server's sentence. TODAY_PAGE_SHOTS=<folder> keeps a picture of each state.
 *   - phase 3, where things stand, as cards (plan-home-vision.md, decision 8, the 5b picture): Home's space cards draw from the
 *     read's `spaces` and `needs` (a seeded answer: its order, one sentence of what the space needs from me, its phase words with
 *     the pace's arrow and words, the thin track, the Budget bar with its words and age, "N new since ..." and the faces), in the
 *     server's order with the quiet ones last (the same card, Thomas 2026-12-20: "Nothing needs you here" a small status line, then
 *     who is in it, "N finished this week" in the foot when the row says more than 0, and its module buttons; never one line, and
 *     each starts a row of its own after the rest), the first that needs me the large one, each
 *     with one link (one stop) that enters its space; a space's and a fact's markup-like words drawn as text; an owner's ask row
 *     opens where it is answered (the bell's link, "/?setup=<space>#members"); a failing read still leaves a card per space, by
 *     name, that enters it; a person with one space has one card and still lands on Today, one with none has no cards and no
 *     "Hours and invoices" line; at 390 the cards are 44px or more. Home has no chat column and no Modules column.
 *   - the focus, with its context (plan-home-vision.md, phase 2): the overdue next step in the danger tone, its Why now (the lateness
 *     line, a picture beside its words; the space's pace and next phase from a seeded answer), the Then rows after it (never the next
 *     step again, each with its status and its space's context) opening their objects, and a space card's pace as words with an arrow
 *     (the shared .sdk-pace, data-dir down).
 *   - the week (plan-home-vision.md, phase 7): under Then, seven days from the read's `week`, today first; each entry the shared mark
 *     of its kind (.sdk-mark, hidden from a screen reader, its kind said in words), its time, title and space, in the read's order; a day
 *     with nothing has no entries; "+N more"; an entry opens its object in its space; no strip when the week is empty (a person in no
 *     space). At 390 the week is one line of the shared day chips (#1829: Late first, then Today and six days, 44px, inside the strip)
 *     and only the picked column is drawn under it (Late to start; a tap on Today's chip shows today's entries); wider, no chips;
 *   - the module buttons (`doors`): a button a module on a card, named "Open <module> in <space>", with its needs count as a badge;
 *     each is one more stop on the card; 44px at 390; a button enters its space with that module open; a quiet card has its own. At most
 *     four: with more, those that need me first (the most first), then module order, then a quiet More; four or fewer, all in order.
 *   - a space's overview (plan-home-vision.md, phase 6, first cut): More and the card's Overview link (one more stop each) open
 *     "/?overview=<space>" in Home's place: Back to Home, the name, the card's sentence, Enter, the phase words with the pace and the
 *     track, the Budget bar, that space's Needs you rows (the module, not the space again), its week entries, what is new there by
 *     module (counts and the module's name, no one's name), who is here, and every module button; Back returns to Home (the address
 *     without it, focus on the card); the browser's Back too; Enter enters the space; the address alone draws it; an unknown id or a
 *     space the person is not in falls back to Home quietly; 390 does not scroll sideways and its buttons are 44px.
 * With no Chromium it says SKIPPED (not a pass).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stopBrowser } from './browser-launch.mjs';
import { findBrowser, launch, freePort, startServer, stopServer, Tab, sleep } from './shots.mjs';
import { waitForPage } from './lib/page-wait.mjs';
import { PASSWORD } from './shots-seed.mjs';
import { startFakeModel } from './fake-model.mjs';
import { createRequire } from 'node:module';
const { leadTitle } = createRequire(import.meta.url)('../public/lead-title.js');

const say = (...a) => console.log('check-today-page:', ...a);
const failures = [];
const expect = (ok, text) => { if (!ok) failures.push(text); };

async function main() {
  const bin = findBrowser();
  if (!bin) { say('SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return 0; }
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'today-page-data-'));
  let server = null; let browser = null;
  try {
    server = await startServer(dataDir, await freePort(), 'first');
    const jars = {};
    const call = async (as, method, url, body) => {
      const headers = { 'content-type': 'application/json', accept: 'application/json', origin: server.base };
      if (jars[as]) headers.cookie = jars[as].map((c) => `${c.name}=${c.value}`).join('; ');
      const res = await fetch(server.base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      let json = null; try { json = await res.json(); } catch { /* none */ }
      return { status: res.status, json, res };
    };
    const signIn = async (login) => {
      const r = await call('__none', 'POST', '/api/login', { login, password: PASSWORD });
      if (r.status !== 200) throw new Error(`cannot sign in as ${login}: ${r.status}`);
      jars[login] = r.res.headers.getSetCookie().map((c) => { const [nv] = c.split(';'); const i = nv.indexOf('='); return { name: nv.slice(0, i), value: nv.slice(i + 1) }; });
    };
    await signIn('admin');
    for (const m of ['calendar', 'todo', 'polls']) {
      expect((await call('admin', 'POST', `/api/modules/bundled/${m}/install`, {})).status === 201, `${m} did not install`);
      expect((await call('admin', 'PATCH', `/api/modules/${m}`, { enabled: true, allSpaces: true })).status === 200, `${m} did not turn on`);
    }
    const person = async (login, displayName) => {
      const r = await call('admin', 'POST', '/api/users', { login, displayName, role: 'member', password: PASSWORD });
      if (r.status !== 201) throw new Error(`could not make ${login}: ${r.status}`);
      await signIn(login);
      return r.json.user.key;
    };
    const mia = await person('mia', 'Mia');
    await person('lee', 'Lee');
    const space = async (name, members) => {
      const r = await call('admin', 'POST', '/api/spaces', { name, members });
      if (r.status !== 200) throw new Error(`could not make ${name}: ${r.status}`);
      await call('admin', 'PATCH', `/api/spaces/${r.json.space.id}`, { members });
      return r.json.space.id;
    };
    const A = await space('Portugal', [mia]);
    const B = await space('Linden Bakery', [mia]);
    const C = await space('Otto Only', []);
    // Two spaces with nothing for mia: quiet lines on Home (one with objects finished this week in the seeded read, one without).
    const Q1 = await space('Spring Garden', [mia]);
    const Q2 = await space('Book Club', [mia]);
    // The server's day (its clock is the screenshot tool's), so the dates below are its own.
    const day0 = (await call('mia', 'GET', '/api/today?tz=UTC')).json.day;
    const day = (n) => new Date(Date.parse(`${day0}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
    const put = async (moduleId, key, value, spaceId) => {
      const r = await call('admin', 'PUT', `/api/modules/${moduleId}/data/${encodeURIComponent(key)}?scope=space&space=${spaceId}`, { value });
      expect(r.status === 200, `could not store ${moduleId} ${key}: ${r.status}`);
    };
    await put('todo', 'task:t1', { id: 't1', title: 'Proofread: Proofread the menu page', notes: '', due: day(-2), done: false }, B);
    await put('todo', 'task:t2', { id: 't2', title: 'Exchange: Exchange some euros', notes: '', due: day(0), done: false }, A);
    await put('polls', 'poll:p1', { id: 'p1', question: 'Where do we eat?', options: [{ id: 'a', text: 'Tasca' }, { id: 'b', text: 'Market' }], multi: false, closed: false, closesAt: null }, A);
    await put('calendar', 'event:e1', { id: 'e1', title: 'Weekly check-in', desc: '', start: `${day(0)}T22:30:00.000Z`, end: `${day(0)}T23:00:00.000Z`, allDay: false }, B);
    await put('calendar', 'event:e2', { id: 'e2', title: 'Level 4: update', desc: '', start: day(0), end: day(0), allDay: true }, A);
    await put('todo', 'task:c1', { id: 'c1', title: 'SECRET other task', notes: '', due: day(-1), done: false }, C);

    browser = await launch(bin);
    const open = async (size, as, mode = 'light') => {
      const tab = new Tab(browser.cdp, {});
      await tab.open(size, mode, false);
      for (const c of jars[as] || []) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
      const problems = [];
      tab.cdp.listeners.push((m) => {
        if (m.sessionId === tab.sid && m.method === 'Runtime.exceptionThrown') problems.push('uncaught: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
      });
      tab.problems = problems;
      return tab;
    };
    const go = async (tab, url) => { await tab.cdp.send('Page.navigate', { url: server.base + url }, tab.sid); await sleep(300); await tab.settle(); };
    const until = (tab, expr, what, ms = 20000) => waitForPage(tab, expr, { what, timeoutMs: ms, soft: true }).then(Boolean);
    const inSpace = (tab, id, moduleId) => until(tab, `document.body.classList.contains('in-space') && Object.values(sessionStorage).includes(${JSON.stringify(id)}) && !!document.querySelector('section.module[data-module="${moduleId}"], .module[data-module="${moduleId}"]')`, `${moduleId} open in ${id}`);

    // Before the first mark nothing is new: kai (in Portugal, never marked) sees no New group, though others have changed things.
    {
      await person('kai', 'Kai');
      const kai = (await call('admin', 'GET', '/api/users')).json?.users?.find((u) => u.login === 'kai')?.key;
      if (kai) await call('admin', 'PATCH', `/api/spaces/${A}`, { members: [mia, kai] });
      const tab = await open(1280, 'kai');
      await go(tab, '/');
      expect(await until(tab, `!!document.querySelector('#today :is(.today-then-row, #today-next)')`, 'Today for kai'), 'kai: Today drew no next step or Then');
      expect(await tab.eval(`!document.querySelector('#today [data-group="new"]') && [...document.querySelectorAll('#spaces [data-new]')].every((e) => e.hidden)`), 'something is said to be new before the first mark');
      // One space (decision 7): still Home with Today on it, and one row for the space.
      expect(await until(tab, `document.querySelectorAll('#spaces .space-choice').length === 1`, 'kai\'s one row'), `kai: ${await tab.eval(`document.querySelectorAll('#spaces .space-choice').length`)} rows, not 1`);
      expect(await tab.eval(`!document.body.classList.contains('in-space') && !document.getElementById('today').hidden && document.querySelector('#spaces .space-choice').dataset.space === ${JSON.stringify(A)}`), 'kai, one space: not on Home with Today, or the card is not Portugal');
      // Home is one column (plan-home-vision.md): no chat column, no Modules column and no tiles.
      expect(await tab.eval(`!document.getElementById('home-chat') && !document.getElementById('home-modules') && !document.getElementById('dashboard') && !document.querySelector('[data-widget], .dashboard-widget') && !document.querySelector('#home #chat')`), 'Home still has a chat column, a Modules column or a tile');
      const gap = await tab.eval(`({ text: document.getElementById('home-gap').textContent, hidden: document.getElementById('home-gap').hidden, home: document.getElementById('space-list-title').textContent.trim() })`);
      expect(gap.text === `Hours and invoices are not on ${gap.home} yet.` && gap.home && !gap.hidden, `the "Hours and invoices" line under the cards is ${JSON.stringify(gap)} (in the home word)`);
      await tab.close();
    }

    // The page, at both widths.
    for (const size of [1280, 390]) {
      const tab = await open(size, 'mia');
      await go(tab, '/');
      expect(await until(tab, `!!document.querySelector('#today .today-then-row')`, 'Then rows'), `${size}: Today drew no Then rows`);
      const shape = await tab.eval(`(() => {
        const s = document.getElementById('today');
        const h2 = document.getElementById('today-date');
        const stops = [...s.querySelectorAll('a[href], button')].filter((e) => e.getClientRects().length);
        return {
          section: s.tagName, hidden: s.hidden, named: s.getAttribute('aria-labelledby') === 'today-date', h2: h2.tagName, date: h2.textContent,
          greeting: document.getElementById('today-greeting')?.textContent || '', summary: document.getElementById('today-summary')?.textContent || '',
          above: !!(s.compareDocumentPosition(document.getElementById('whos-around')) & Node.DOCUMENT_POSITION_FOLLOWING),
          next: document.getElementById('today-next')?.classList.contains('sdk-banner') || false,
          nextText: document.getElementById('today-next-text')?.textContent || '',
          firstStop: stops[0]?.id || '',
          groups: s.querySelectorAll('[data-group]').length,
          why: [...document.querySelectorAll('#today-why .today-why-list > li')].map((li) => li.textContent.replace(/\\s+/g, ' ').trim()),
          whyHead: document.getElementById('today-why-head')?.textContent || '',
          marks: [...document.querySelectorAll('#today-why .sdk-lateline > .sdk-mark')].map((m) => m.dataset.kind),
          marksHidden: document.querySelector('#today-why .sdk-lateline')?.getAttribute('aria-hidden') || '',
          kind: document.getElementById('today-next')?.dataset.kind || '',
          thenHead: document.getElementById('today-then-title')?.textContent || '',
          then: [...document.querySelectorAll('#today-then .today-then-row')].map((a) => ({ title: a.querySelector('.sdk-row-title').textContent, sub: a.querySelector('.sdk-row-sub')?.textContent.replace(/\\s+/g, ' ').trim() || '', meta: a.querySelector('.sdk-row-meta')?.textContent || '' })),
          thenAll: !!document.getElementById('today-then-all'),
          week: (() => {
            const w = document.getElementById('today-week');
            if (!w) return null;
            const then = document.getElementById('today-then');
            return {
              afterThen: !!(then && (then.compareDocumentPosition(w) & Node.DOCUMENT_POSITION_FOLLOWING)) && !!(w.compareDocumentPosition(document.getElementById('spaces')) & Node.DOCUMENT_POSITION_FOLLOWING),
              head: document.getElementById('today-week-title')?.textContent || '',
              late: (() => {
                const c = w.querySelector('.today-week-day[data-late]');
                return c ? { first: c === w.querySelector('.today-week-day'), label: c.querySelector('.today-week-label > [aria-hidden]').textContent.replace(/\\s+/g, ' ').trim() + '|' + c.querySelector('.today-week-label > .visually-hidden').textContent, entries: [...c.querySelectorAll('a.today-week-entry')].map((a) => ({ title: a.querySelector('.today-week-title').textContent, space: a.querySelector('.today-week-space').textContent, marks: a.querySelectorAll('.sdk-lateline[aria-hidden="true"] > .sdk-mark[data-kind="late"]').length, href: a.getAttribute('href') })) } : null;
              })(),
              days: [...w.querySelectorAll('.today-week-day:not([data-late])')].map((d) => ({
                today: d.hasAttribute('data-today'), empty: d.hasAttribute('data-empty'), shown: d.getClientRects().length > 0, picked: d.hasAttribute('data-picked'),
                label: d.querySelector('.today-week-label').textContent.replace(/\\s+/g, ' ').trim(),
                entries: [...d.querySelectorAll('a.today-week-entry')].map((a) => ({
                  kind: a.dataset.kind, mark: a.querySelector('.sdk-mark')?.dataset.kind || '', markHidden: a.querySelector('.sdk-mark')?.getAttribute('aria-hidden') || '',
                  said: a.querySelector('.visually-hidden')?.textContent || '', title: a.querySelector('.today-week-title').textContent,
                  time: a.querySelector('.today-week-time')?.textContent || '', space: a.querySelector('.today-week-space')?.textContent || '', href: a.getAttribute('href'),
                  h: Math.round(a.getBoundingClientRect().height),
                })),
              })),
            };
          })(),
          said: document.getElementById('today-said').textContent,
          role: document.getElementById('today-said').getAttribute('role'),
          text: s.textContent,
          sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      })()`);
      expect(shape.section === 'SECTION' && !shape.hidden && shape.named && shape.h2 === 'H2', `${size}: Today is not a region named by its h2 (${JSON.stringify(shape)})`);
      expect(shape.above, `${size}: Today is not above Who's around`);
      expect(/\w+day, \w+ \d+/.test(shape.date), `${size}: the heading is not the date (${shape.date})`);
      // The head: a greeting by the time of day with the first name, and the read's own counts (Needs you holds 3, one of them late).
      expect(/^Good (morning|afternoon|evening), Mia$/.test(shape.greeting), `${size}: the greeting is "${shape.greeting}"`);
      expect(/^3 things need you( across \d+ \S+)?, 1 late\./.test(shape.summary), `${size}: the summary is "${shape.summary}"`);
      expect(shape.next && /Proofread the menu page is overdue by 2 days in Linden Bakery/.test(shape.nextText), `${size}: the next step is not the overdue task (${shape.nextText})`);
      expect(shape.firstStop === 'today-next-go', `${size}: the next step's button is not the first stop (${shape.firstStop})`);
      // The focus, with its context (plan-home-vision.md, phase 2): late in the danger tone; Why now says how late, with the lateness
      // line (design 5b: a red triangle a day up to a week; a picture beside its words); nothing more, since Linden Bakery has no
      // phases. Then: the other three rows, with their status, never the next step again; Needs you holds no more, so no "All".
      expect(shape.kind === 'danger', `${size}: the overdue next step is in the ${shape.kind} tone, not danger`);
      expect(shape.whyHead === 'Why now' && shape.why.length === 1 && /^Due \w+, \w+ \d+ · 2 days late$/.test(shape.why[0]), `${size}: Why now is ${JSON.stringify(shape.why)}`);
      expect(JSON.stringify(shape.marks) === JSON.stringify(['late', 'late']) && shape.marksHidden === 'true', `${size}: the lateness line is ${JSON.stringify(shape.marks)} (aria-hidden ${shape.marksHidden})`);
      expect(shape.thenHead === 'Then' && JSON.stringify(shape.then.map((t) => t.title)) === JSON.stringify(['Exchange some euros', 'Where do we eat?', 'Level 4: update']), `${size}: Then is ${JSON.stringify(shape.then)}`);
      expect(shape.then[0]?.meta === 'Due today' && shape.then[0]?.sub === 'Portugal' && !shape.thenAll, `${size}: the first Then row is ${JSON.stringify(shape.then[0])}, All ${shape.thenAll}`);
      // The second layout pass: no separate Needs you, Today or New since list (the next step, Then, the week and the cards say them).
      expect(shape.groups === 0, `${size}: Home still draws ${shape.groups} separate lists (Needs you, Today, New since)`);
      // The week: the Late column first (the read's overdue row, its lateness line), then seven days from the read's `week`, today
      // first, under Then and above the space cards; each day's first three entries the read's, in its order, with the shared mark of
      // its kind (hidden from a screen reader, the kind said in words), its time when it has one, its space; the rest "+N more".
      {
        const read = (await call('mia', 'GET', '/api/today?tz=UTC')).json;
        const w = shape.week;
        const kindWord = { event: 'Event', due: 'Due', decision: 'Decision' };
        expect(w && w.afterThen && w.head === 'This week' && w.days.length === 7 && w.days[0].today && w.days.slice(1).every((d) => !d.today), `${size}: the week is ${JSON.stringify(w && { afterThen: w.afterThen, head: w.head, days: w.days.length })}`);
        expect(w && /^Today/.test(w.days[0].label), `${size}: the week's first day is "${w?.days[0]?.label}", not Today`);
        expect(w && w.late && w.late.first && w.late.label === 'Late 1|Late, 1 thing' && w.late.entries.length === 1 && w.late.entries[0].title === 'Proofread the menu page' && w.late.entries[0].space === 'Linden Bakery · 2 days' && w.late.entries[0].marks === 2 && w.late.entries[0].href.startsWith('/modules/todo?space='), `${size}: the week's Late column is ${JSON.stringify(w && w.late)}`);
        for (const [i, d] of (w ? w.days : []).entries()) {
          const want = read.week[i];
          const titles = d.entries.map((e) => (e.time ? e.title.slice(e.time.length + 1) : e.title));
          expect(JSON.stringify(titles) === JSON.stringify(want.entries.slice(0, 3).map((e) => leadTitle(e.title))), `${size}: day ${i} of the week shows ${JSON.stringify(titles)}, the read's first three ${JSON.stringify(want.entries.slice(0, 3).map((e) => leadTitle(e.title)))}`);
          expect(d.empty === (want.entries.length === 0 && !want.more), `${size}: day ${i} empty is ${d.empty}`);
          if (size === 390) expect(d.shown === d.picked, `${size}: day ${i} (picked ${d.picked}) shown is ${d.shown}`);
          else expect(d.shown, `${size}: day ${i} is not drawn`);
          for (const [k, e] of d.entries.entries()) {
            const r = want.entries[k];
            if (!r) continue;
            expect(e.kind === r.kind && e.mark === r.kind && e.markHidden === 'true' && e.said === `${kindWord[r.kind]}: `, `${size}: the week's "${e.title}" has mark ${e.mark} (${e.markHidden}, "${e.said}"), the read's kind ${r.kind}`);
            expect(Boolean(e.time) === !r.allDay && e.space === r.space.name, `${size}: the week's "${e.title}" says time "${e.time}" (all day ${r.allDay}) and space "${e.space}"`);
            if (r.ref) expect(e.href.startsWith(`/modules/${r.ref.module}?space=`), `${size}: the week's "${e.title}" links to ${e.href}`);
            if (size === 390 && d.shown) expect(e.h >= 44, `390: the week's "${e.title}" is ${e.h}px high`);
          }
        }
        // On a phone the week is one line (#1829): the shared day chips, Late and its count first, then Today and the six days, all on
        // one row inside the strip, 44px high; under it only the picked column (Late to start, as the first with something in it). A
        // tap on Today's chip shows today's entries instead, in place. Wider, no chips and every day drawn.
        const chips = () => tab.eval(`(() => {
          const w = document.getElementById('today-week');
          const strip = w.querySelector('.today-week-picks');
          const sb = strip.getBoundingClientRect();
          return { shown: strip.getClientRects().length > 0, height: Math.round(w.getBoundingClientRect().height), right: Math.round(sb.right), cls: strip.className,
            chips: [...strip.querySelectorAll('button.sdk-daychip')].map((b) => { const r = b.getBoundingClientRect(); return { key: b.dataset.pick, label: b.getAttribute('aria-label'), current: b.getAttribute('aria-current') || '', top: Math.round(r.top), right: Math.round(r.right), h: Math.round(r.height), marks: [...b.querySelectorAll('.sdk-mark')].map((m) => m.dataset.kind).join() }; }),
            shownDays: [...w.querySelectorAll('.today-week-day')].filter((d) => d.getClientRects().length > 0).map((d) => d.dataset.day) };
        })()`);
        const c = await chips();
        if (size === 390) {
          expect(c.shown && /\bsdk-daystrip\b/.test(c.cls) && c.chips.length === 8 && c.chips[0].key === 'late' && c.chips[0].label === 'Late, 1 thing' && c.chips[0].marks === 'late' && /^Today, .+, \d+ things?$/.test(c.chips[1].label), `390: the week's day chips are ${JSON.stringify(c)}`);
          expect(c.chips.every((x) => x.top === c.chips[0].top && x.h >= 44 && x.right <= c.right), `390: the week's day chips are not one line of 44px inside the strip ${JSON.stringify(c.chips)}`);
          expect(c.chips[0].current === 'true' && c.chips.slice(1).every((x) => !x.current) && JSON.stringify(c.shownDays) === '["late"]', `390: the week does not start on Late alone (${JSON.stringify(c)})`);
          expect(c.height < 400, `390: the week is ${c.height}px high`);
          await tab.click('#today-week .today-week-pick[data-pick="0"]');
          const t = await chips();
          const today = await tab.eval(`[...document.querySelectorAll('#today-week .today-week-day[data-day="0"] a.today-week-entry')].map((a) => Math.round(a.getBoundingClientRect().height))`);
          expect(t.chips[1].current === 'true' && t.chips.filter((x) => x.current).length === 1 && JSON.stringify(t.shownDays) === '["0"]' && today.length === w.days[0].entries.length && today.every((h) => h >= 44), `390: Today's chip did not show today's entries (${JSON.stringify(t)}, ${JSON.stringify(today)})`);
        } else expect(!c.shown, `${size}: the phone's day chips show (${JSON.stringify(c)})`);
        expect(read.week[0].entries.some((e) => e.title === 'Exchange: Exchange some euros' && e.kind === 'due') && read.week[0].entries.some((e) => e.title === 'Weekly check-in' && e.kind === 'event'), `the read's week today is ${JSON.stringify(read.week[0].entries.map((e) => [e.kind, e.title]))}`);
      }
      expect(shape.said === '3 things need you' && shape.role === 'status', `${size}: the status says "${shape.said}"`);
      expect(!shape.text.includes('SECRET') && !shape.text.includes('Otto Only'), `${size}: Today shows a space mia is not in`);
      const metas = shape.then.map((t) => t.meta);
      expect(metas[0] === 'Due today' && metas[1] === 'Needs your answer' && metas[2] === 'All day', `${size}: the Then rows' words are ${JSON.stringify(metas)}`);
      expect(shape.sideways <= 1, `${size}: Home scrolls sideways by ${shape.sideways}px`);
      expect(await tab.eval(`!document.getElementById('today-brief') && !document.getElementById('today-brief-go')`), `${size}: Brief me is drawn with no AI service`);
      if (size === 1280) {
        // Enter on the poll's row: Portugal, with Polls open.
        await tab.eval(`[...document.querySelectorAll('#today .today-then-row')].find((a) => a.textContent.includes('Where do we eat?'))?.focus()`);
        await tab.key('Enter');
        expect(await inSpace(tab, A, 'polls'), 'Enter on the poll row did not enter Portugal with Polls open');
        // Back to Home, then a week entry: the task due today opens in Portugal with To-do open.
        await tab.click('.brand-home');
        expect(await until(tab, `!document.getElementById('join').hidden && !!document.querySelector('#today-week a.today-week-entry[data-kind="due"]')`, 'Home again, with the week'), 'no week on coming back to Home');
        // A doubled area word is dropped wherever Home draws a title (Late column, week days, Then, the next step), as display only: the
        // read keeps the object's own title, and each link is the object's own address (its ref's, never its words).
        const stored = (await call('mia', 'GET', '/api/today?tz=UTC')).json;
        expect(stored.needs.some((x) => x.title === 'Proofread: Proofread the menu page') && stored.needs.some((x) => x.title === 'Exchange: Exchange some euros'), `the read's needs lost a stored title: ${JSON.stringify(stored.needs.map((x) => x.title))}`);
        const drawn = await tab.eval(`(() => { const t = document.getElementById('today').textContent; const a = [...document.querySelectorAll('#today a.today-week-entry, #today a.today-then-row')]; return { doubled: /Proofread: Proofread|Exchange: Exchange/.test(t) || a.some((x) => /Proofread: Proofread|Exchange: Exchange/.test(x.title || '')), links: a.filter((x) => /Proofread|Exchange/.test(x.textContent)).map((x) => x.getAttribute('href')), late: [...document.querySelectorAll('#today-week [data-kind="late"] .today-week-title')].map((x) => x.textContent), then: [...document.querySelectorAll('#today-then .today-then-row .sdk-row-title')].map((x) => x.textContent), day: [...document.querySelectorAll('#today-week a.today-week-entry:not([data-kind="late"]) .today-week-title')].map((x) => x.textContent) }; })()`);
        expect(!drawn.doubled && drawn.late.includes('Proofread the menu page') && drawn.then.includes('Exchange some euros') && drawn.day.some((x) => x.includes('Exchange some euros')), `${size}: the doubled title is drawn ${JSON.stringify(drawn)}`);
        expect(drawn.links.length >= 3 && drawn.links.every((h) => h.startsWith('/modules/todo?space=') && !/Proofread|Exchange/.test(decodeURIComponent(h))), `${size}: the links are ${JSON.stringify(drawn.links)}`);
        await tab.eval(`[...document.querySelectorAll('#today-week a.today-week-entry')].find((a) => a.textContent.includes('Exchange some euros'))?.click()`);
        expect(await inSpace(tab, A, 'todo'), 'the week\'s due task did not enter Portugal with To-do open');
        // Back to Home: Today is read again.
        await tab.eval(`(() => { window.__todayReads = 0; const f = window.fetch; window.fetch = function (u) { if (String(u).includes('/api/today')) window.__todayReads++; return f.apply(this, arguments); }; })()`);
        await tab.click('.brand-home');
        expect(await until(tab, `!document.getElementById('join').hidden && window.__todayReads >= 1`, 'Today read again on Home'), 'coming back to Home did not read Today again');
      }
      expect(tab.problems.length === 0, `${size}: ${tab.problems.join('; ')}`);
      await tab.close();
    }

    // The next step's button: the overdue task's space with To-do open.
    {
      const tab = await open(1280, 'mia', 'dark');
      await go(tab, '/');
      await tab.waitFor('#today-next-go');
      const goBtn = await tab.eval(`(() => { const b = document.getElementById('today-next-go'); const l = b.querySelector('.today-next-go-label'); const cs = getComputedStyle(l); return { text: b.textContent, title: b.title, one: cs.whiteSpace === 'nowrap' && cs.textOverflow === 'ellipsis' }; })()`);
      expect(goBtn.text === 'Open in Linden Bakery' && goBtn.title === 'Open in Linden Bakery' && goBtn.one, `the next step's button says where it goes: ${JSON.stringify(goBtn)}`);
      // How this week's finished compares, in words only: more, fewer, the same; with no week before, the count alone.
      const fw = await tab.eval(`import('/today.js').then((m) => [m.finishedWords(42, 30), m.finishedWords(5, 8), m.finishedWords(4, 4), m.finishedWords(1, 0), m.finishedWords(3), m.finishedWords(0, 5), m.finishedWords(2, 1)])`);
      expect(JSON.stringify(fw) === JSON.stringify(['42 finished this week, 12 more than last week', '5 finished this week, 3 fewer than last week', '4 finished this week, same as last week', '1 finished this week', '3 finished this week', '', '2 finished this week, 1 more than last week']), `the finished words are ${JSON.stringify(fw)}`);
      await tab.click('#today-next-go');
      expect(await inSpace(tab, B, 'todo'), 'Open did not enter Linden Bakery with To-do open');
      await tab.close();
    }

    // A Then row opens its object as a Needs you row does: the vote, Portugal with Polls open.
    {
      const tab = await open(390, 'mia');
      await go(tab, '/');
      expect(await until(tab, `!!document.querySelector('#today-then .today-then-row[data-why="answer"]')`, 'the Then vote row'), 'no Then row for the vote');
      await tab.click('#today-then .today-then-row[data-why="answer"]');
      expect(await inSpace(tab, A, 'polls'), 'the Then vote row did not enter Portugal with Polls open');
      expect(tab.problems.length === 0, `Then: ${tab.problems.join('; ')}`);
      await tab.close();
    }

    // No spaces: the start slot only.
    {
      const tab = await open(390, 'lee');
      await go(tab, '/');
      expect(await until(tab, `!document.getElementById('today-start').hidden`, 'the start slot'), 'a person in no space has no start slot');
      const s = await tab.eval(`({ reason: document.querySelector('#today-start [data-reason]')?.dataset.reason, text: document.getElementById('today-start').textContent.trim(), rows: document.querySelectorAll('#today :is(.today-row, .today-then-row)').length, next: !!document.getElementById('today-next'), sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth })`);
      expect(s.reason === 'no-spaces' && /^You're not in any \S+ yet\.$/.test(s.text) && s.rows === 0 && !s.next, `the empty Today is ${JSON.stringify(s)}`);
      expect(await tab.eval(`!document.getElementById('today-week')`), 'no spaces: a week is drawn with nothing in it');
      expect(s.sideways <= 1, `390, no spaces: Home scrolls sideways by ${s.sideways}px`);
      expect(await tab.eval(`document.querySelectorAll('#spaces .space-choice').length === 0 && !document.body.classList.contains('in-space')`), 'no spaces: a space card is drawn, or Home was left');
      expect(await tab.eval(`document.getElementById('home-gap').hidden`), 'no spaces: the "Hours and invoices" line shows with no card to say it of');
      await tab.close();
    }

    // A failed read: one line and Retry; Who's around still draws; Retry brings the rows.
    {
      const tab = await open(390, 'mia');
      await tab.cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/today*', requestStage: 'Request' }] }, tab.sid);
      let fail = true;
      const hook = (m) => {
        if (m.method !== 'Fetch.requestPaused' || m.sessionId !== tab.sid) return;
        if (fail) tab.cdp.send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 500, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from('{"error":"down"}').toString('base64') }, tab.sid).catch(() => {});
        else tab.cdp.send('Fetch.continueRequest', { requestId: m.params.requestId }, tab.sid).catch(() => {});
      };
      tab.cdp.listeners.push(hook);
      await go(tab, '/');
      expect(await until(tab, `!!document.getElementById('today-retry')`, 'Retry'), 'a failed read shows no Retry');
      const e = await tab.eval(`({ line: document.getElementById('today-error')?.dataset.kind, rows: document.querySelectorAll('#today :is(.today-row, .today-then-row)').length, who: !document.getElementById('whos-around').hidden, sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth })`);
      expect(e.line === 'error' && e.rows === 0 && e.who, `the error state is ${JSON.stringify(e)}`);
      expect(e.sideways <= 1, `390, error: Home scrolls sideways by ${e.sideways}px`);
      // The read failed: a row per space still, its name and its one link in, and nothing the read would have said.
      expect(await until(tab, `document.querySelectorAll('#spaces .space-choice').length === 4`, 'rows with the read down'), 'a failed read left no space rows');
      const down = await tab.eval(`[...document.querySelectorAll('#spaces .space-choice')].map((c) => ({ id: c.dataset.space, name: c.querySelector('.space-choice-name').textContent, href: c.querySelector('a.sdk-open[data-go]')?.getAttribute('href') || '', said: !c.querySelector('[data-where]').hidden || !c.querySelector('[data-lead]').hidden || !c.querySelector('[data-track]').hidden || !c.querySelector('[data-money]').hidden || c.hasAttribute('data-quiet') }))`);
      expect(down.length === 4 && down.every((r) => r.href === `/#join=${r.id}` && r.name && !r.said), `with the read down the rows are ${JSON.stringify(down)}`);
      fail = false;
      await tab.click('#today-retry');
      expect(await until(tab, `document.querySelectorAll('#today .today-then-row').length === 3 && !document.getElementById('today-error')`, 'rows after Retry'), 'Retry did not bring the rows');
      expect(await until(tab, `!document.querySelector('#spaces .space-choice[data-space="${A}"] [data-lead]').hidden`, 'the sentence after Retry'), 'Retry did not bring the space cards\' sentences');
      tab.cdp.listeners = tab.cdp.listeners.filter((f) => f !== hook);
      await tab.close();
    }
    // The read down for good: a row's link still enters its space.
    {
      const tab = await open(1280, 'mia');
      await tab.cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/today*', requestStage: 'Request' }] }, tab.sid);
      tab.cdp.listeners.push((m) => {
        if (m.method === 'Fetch.requestPaused' && m.sessionId === tab.sid) tab.cdp.send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 500, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from('{"error":"down"}').toString('base64') }, tab.sid).catch(() => {});
      });
      await go(tab, '/');
      expect(await until(tab, `!!document.getElementById('today-retry') && !!document.querySelector('#spaces .space-choice[data-space="${B}"] a.sdk-open')`, 'a row with the read down'), 'no row to enter with the read down');
      await tab.click(`#spaces .space-choice[data-space="${B}"] a.sdk-open`);
      expect(await until(tab, `document.body.classList.contains('in-space') && Object.values(sessionStorage).includes(${JSON.stringify(B)})`, 'in Linden Bakery'), 'with the read down, a row did not enter its space');
      await tab.close();
    }

    // New since: mia's Home is marked seen; then others change things in Portugal and in a space named like markup.
    {
      const bad = '<img src=x onerror="window.__pwn=1">';
      const H = await space(bad, [mia]);
      expect((await call('mia', 'POST', '/api/today/seen', {})).status === 200, 'the mark was refused');
      await sleep(1200);
      await put('todo', 'task:n1', { id: 'n1', title: 'NEWSECRET words', notes: '', due: day(9), done: false }, A);
      await put('todo', 'task:n2', { id: 'n2', title: 'NEWSECRET again', notes: '', due: day(9), done: false }, A);
      await put('todo', 'task:n3', { id: 'n3', title: 'NEWSECRET hostile', notes: '', due: day(9), done: false }, H);
      for (const size of [1280, 390]) {
        const tab = await open(size, 'mia');
        await tab.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__marks = []; window.__failMarks = true; const f = window.fetch; window.fetch = function (u, o) { if (String(u).includes('/api/today/seen')) { window.__marks.push(o && o.body); if (window.__failMarks) return Promise.reject(new TypeError('down')); } return f.apply(this, arguments); };` }, tab.sid);
        await go(tab, '/');
        // What is new is said on each card ("N new since ..."), not in a separate New group (the second layout pass).
        expect(await until(tab, `!document.querySelector('#spaces .space-choice[data-space="${A}"] [data-new]')?.hidden`, 'what is new on the cards'), `${size}: no card says what is new`);
        const s = await tab.eval(`(() => {
          const card = (id) => document.querySelector('#spaces .space-choice[data-space="' + id + '"]');
          return {
            group: !!document.querySelector('#today [data-group="new"]'),
            pt: card(${JSON.stringify(A)}).querySelector('[data-new]').textContent,
            hostile: card(${JSON.stringify(H)}) ? { name: card(${JSON.stringify(H)}).querySelector('.space-choice-name').textContent, fresh: card(${JSON.stringify(H)}).querySelector('[data-new]').textContent } : null,
            marks: window.__marks.length, pwn: window.__pwn || 0, imgs: document.querySelectorAll('#today img, #spaces img:not(.space-choice-image, .sdk-space-mark > img, .sdk-avatar > img)').length,
            text: document.getElementById('home').textContent, sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        })()`);
        expect(!s.group, `${size}: a separate New group is still drawn`);
        expect(/^2 new since \S/.test(s.pt), `${size}: Portugal's card says "${s.pt}"`);
        expect(s.hostile && s.hostile.name === bad && /^1 new since \S/.test(s.hostile.fresh), `${size}: the hostile space's card is ${JSON.stringify(s.hostile)} (its name not as text, or nothing new said)`);
        expect(!s.text.includes('NEWSECRET'), `${size}: an object's words are on Home`);
        expect(s.marks === 0 && s.pwn === 0 && s.imgs === 0, `${size}: marks on first paint ${s.marks}, markup ran ${s.pwn}/${s.imgs}`);
        expect(s.sideways <= 1, `${size}: Home scrolls sideways by ${s.sideways}px`);
        if (size === 1280) {
          // Leaving: a failing mark does not break the page; the space is entered from its card and both marks were tried.
          await tab.click(`#spaces .space-choice[data-space="${A}"] a.sdk-open`);
          expect(await until(tab, `document.body.classList.contains('in-space')`, 'in the space'), 'a card did not enter its space');
          await sleep(500);
          const sent = await tab.eval(`window.__marks`);
          expect(sent.includes('{}') && sent.some((b) => String(b).includes('"space"')), `marks on leaving were ${JSON.stringify(sent)}`);
          expect(await tab.eval(`!!document.getElementById('canvas') && !document.getElementById('canvas').hidden`), 'the space did not show after failed marks');
        }
        expect(tab.problems.length === 0, `${size}: ${tab.problems.join('; ')}`);
        await tab.close();
      }
      // Leaving for real: the marks reach the server, and nothing is new the next time.
      const before = (await call('mia', 'GET', '/api/today?tz=UTC')).json;
      expect(Boolean(before.since) && before.changed.length === 2, `before leaving, since ${before.since} and ${before.changed?.length} changed`);
      const tab = await open(1280, 'mia');
      await go(tab, '/');
      expect(await until(tab, `!document.querySelector('#spaces .space-choice[data-space="${A}"] [data-new]')?.hidden`, 'what is new again'), 'nothing new on the second visit');
      await tab.click(`#spaces .space-choice[data-space="${A}"] a.sdk-open`);
      expect(await until(tab, `document.body.classList.contains('in-space')`, 'in the space'), 'a card did not enter its space');
      await sleep(800);
      const after = (await call('mia', 'GET', '/api/today?tz=UTC')).json;
      expect(Date.parse(after.since) > Date.parse(before.since) && after.changed.length === 0, `after leaving, since ${after.since} and ${after.changed?.length} changed`);
      await tab.close();
    }

    // A guest never sees Today.
    {
      const link = (await call('admin', 'POST', `/api/spaces/${A}/guest-link`, {})).json?.space?.guestToken;
      expect(Boolean(link), 'no guest link');
      if (link) {
        const tab = await open(1280, '__none');
        await go(tab, `/guest/${encodeURIComponent(link)}`);
        await sleep(1500);
        expect(await tab.eval(`document.getElementById('today')?.hidden !== false && !document.querySelector('#today .today-row')`), 'a guest sees Today');
        await tab.close();
      }
    }
    // Where things stand (phase 3), as cards: from the read's `spaces` and `needs`.
    {
      // A seeded answer, in the order the server would give: Linden Bakery first, then Portugal; a markup-like Budget fact with a
      // share; faces. The read's own `needs` stay: Linden Bakery's overdue task, Portugal's task due today and its vote.
      const real = (await call('mia', 'GET', '/api/today?tz=UTC')).json;
      const evil = '<img src=x onerror="window.__pwn=3">';
      const seeded = {
        ...real,
        spaces: [
          { id: B, name: 'Linden Bakery', icon: 'store', here: 2, inCall: 1, faces: [{ key: 'zz1', name: 'Sam' }], facts: [], factsAt: null, needs: 1, changed: 3, finished: 1, finishedBefore: 0, visited: null,
            doors: [{ module: 'todo', name: 'To-do', needs: 1 }, { module: 'calendar', name: 'Calendar', needs: 0 }],
            // Behind (plan-home-vision.md, phase 2): the next step's Why now and the row's pace say so.
            phases: { measure: 'dates', words: 'Build · day 3 of 14', label: { of: 'Phase 2 of 3', name: 'Build', color: '#008080' }, tally: '', pace: { state: 'behind', days: 5, left: 4, words: 'Behind by 5 days', said: 'behind by 5 days', tone: 'warn' }, next: 'Open in 12 days', nextPhase: { name: 'Open', days: 12 }, countdown: null, said: 'Phase 2 of 3, Build', segments: [] } },
          { id: A, name: 'Portugal', icon: 'plane', finished: 3, finishedBefore: 5, here: 0, inCall: 0, faces: [], facts: [{ module: 'todo', icon: 'wallet', text: evil, progress: 0.5 }],
            // Six modules: the card shows four (those that need me first, the most first, then module order) and More.
            doors: [{ module: 'calendar', name: 'Calendar', needs: 0 }, { module: 'chat', name: 'Chat', needs: 0 }, { module: 'polls', name: 'Polls', needs: 1 }, { module: 'notes', name: 'Notes', needs: 0 }, { module: 'todo', name: 'To-do', needs: 2 }, { module: 'files', name: 'Files', needs: 0 }], factsAt: new Date(Date.parse(`${day0}T09:00:00Z`) - 3 * 86400000 - 3600000).toISOString(), // three days before the page's clock (the screenshot tool's day) needs: 0, changed: 0, visited: null,
            phases: { measure: 'dates', words: 'Pre-Trip · day 6 of 15', label: { of: 'Phase 3 of 5', name: 'Pre-Trip', color: '#008080' }, tally: '3 of 8 done', pace: null, next: 'Trip in 10 days', nextPhase: { name: 'Trip', days: 10 }, countdown: { days: 10, words: '10 days to Trip' }, said: 'Phase 3 of 5, Pre-Trip',
              segments: [{ id: 'a', kind: 'phase', state: 'past', color: '#1e5fd0', icon: '', days: 12, names: ['Planning'], dates: ['Nov 1 to 12'], progress: null, fill: null, tip: 'Planning' }, { id: 'b', kind: 'phase', state: 'current', color: '#008080', icon: '', days: 15, names: ['Pre-Trip'], dates: ['Dec 12 to 26'], progress: 0.4, fill: null, tip: 'Pre-Trip, now' }, { id: 'c', kind: 'phase', state: 'ahead', color: '#2e9e3e', icon: '', days: 10, names: ['Trip'], dates: ['Dec 27 to Jan 5'], progress: null, fill: null, tip: 'Trip' }] } },
          // Quiet: nothing needs mia, nothing new, not behind. Spring Garden had 2 finished this week, Book Club none.
          { id: Q1, name: 'Spring Garden', icon: '', here: 0, inCall: 0, faces: [], facts: [], factsAt: null, needs: 0, changed: 0, finished: 2, finishedBefore: 0, visited: null, doors: [{ module: 'todo', name: 'To-do', needs: 0 }], phases: null },
          { id: Q2, name: 'Book Club', icon: '', here: 0, inCall: 0, faces: [], facts: [], factsAt: null, needs: 0, changed: 0, finished: 0, finishedBefore: 0, visited: null, doors: [], phases: null },
        ],
        // What is new: Linden Bakery, two lines of To-do (two kinds) and messages, with a name the overview never says.
        since: new Date(Date.parse(`${day0}T09:00:00Z`) - 2 * 86400000).toISOString(),
        changed: [{ space: { id: B, name: 'Linden Bakery', icon: 'store' }, since: new Date(Date.parse(`${day0}T09:00:00Z`) - 2 * 86400000).toISOString(), messages: 2,
          lines: [{ module: { id: 'todo', name: 'To-do', icon: 'list-check' }, kind: 'task', added: 2, changed: 1, by: ['Zed Namesake'] }, { module: { id: 'todo', name: 'To-do', icon: 'list-check' }, kind: 'list', added: 1, changed: 0, by: [] }] }],
        // The week: a vote closing today (a decision, at a time) and three more than are shown; the other days hold nothing.
        week: real.week.map((d, i) => (i === 0
          ? { day: d.day, entries: [{ space: { id: A, name: 'Portugal', icon: 'plane' }, module: { id: 'polls', name: 'Polls', icon: 'square-poll-vertical' }, title: 'Where do we eat?', kind: 'decision', time: `${day0}T18:00:00.000Z`, allDay: false, ref: { module: 'polls', kind: 'poll', scope: 'space', space: A, id: 'p1' } }], more: 3 }
          : { day: d.day, entries: [], more: 0 })),
      };
      for (const size of [1280, 390]) {
        const tab = await open(size, 'mia', size === 390 ? 'dark' : 'light');
        await tab.cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/today*', requestStage: 'Request' }] }, tab.sid);
        tab.cdp.listeners.push((m) => {
          if (m.method === 'Fetch.requestPaused' && m.sessionId === tab.sid) tab.cdp.send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify(seeded)).toString('base64') }, tab.sid).catch(() => {});
        });
        await go(tab, '/');
        expect(await until(tab, `!document.querySelector('#spaces .space-choice[data-space="${A}"] [data-where]')?.hidden`, 'the seeded cards'), `${size}: the space cards did not draw the seeded answer`);
        const r = await tab.eval(`(() => {
          const rows = [...document.querySelectorAll('#spaces .space-choice')];
          const row = (id) => document.querySelector('#spaces .space-choice[data-space="' + id + '"]');
          const shown = (e) => !!e && e.getClientRects().length > 0;
          const stops = (c) => [...c.querySelectorAll('a[href], button, [tabindex="0"]')].filter((e) => shown(e) && e.tabIndex >= 0).length;
          const a = row(${JSON.stringify(A)}); const b = row(${JSON.stringify(B)});
          return {
            order: rows.map((c) => c.dataset.space),
            words: a.querySelector('[data-words]').textContent,
            phaseOf: a.querySelector('[data-phase-of]').hidden ? '' : a.querySelector('[data-phase-of]').textContent,
            aPace: !a.querySelector('[data-pace]').hidden,
            bPace: (() => { const e = b.querySelector('[data-pace]'); return e.hidden ? '' : e.dataset.tone + ':' + e.querySelector('i').className + ':' + e.textContent.trim(); })(),
            bPaceShared: (() => { const e = b.querySelector('[data-pace]'); return e.classList.contains('sdk-pace') && e.dataset.dir === 'down' && e.querySelector('i').getAttribute('aria-hidden') === 'true'; })(),
            why: [...document.querySelectorAll('#today-why .today-why-list > li')].map((li) => li.textContent.replace(/\\s+/g, ' ').trim()),
            whyTone: document.querySelector('#today-why .sdk-pace')?.dataset.tone || '',
            whyDir: document.querySelector('#today-why .sdk-pace')?.dataset.dir || '',
            lateMark: [...document.querySelectorAll('#today-week .today-week-day[data-late] .today-week-entry')].map((x) => x.querySelectorAll('.sdk-lateline[aria-hidden="true"] > .sdk-mark[data-kind="late"]').length + ':' + x.querySelector('.visually-hidden').textContent + x.querySelector('.today-week-title').textContent + '|' + x.querySelector('.today-week-space').textContent),
            bLeadMarks: b.querySelectorAll('[data-lead] > .sdk-lateline[aria-hidden="true"] > .sdk-mark[data-kind="late"]').length,
            doors: rows.map((c) => [...c.querySelectorAll('[data-doors] button[data-door]')].filter(shown).map((x) => ({ door: x.dataset.door, label: x.getAttribute('aria-label'), text: x.textContent, badge: x.querySelector('.sdk-badge')?.textContent || '', h: Math.round(x.getBoundingClientRect().height - 2 * Math.min(0, parseFloat(getComputedStyle(x, '::after').top) || 0)) }))),
            doorsGroup: b.querySelector('[data-doors]').getAttribute('aria-label'),
            more: rows.map((c) => [...c.querySelectorAll('[data-doors] button[data-doors-more]')].filter(shown).map((x) => ({ text: x.textContent, label: x.getAttribute('aria-label'), cls: x.className }))),
            ovl: rows.map((c) => [...c.querySelectorAll('a[data-overview]')].filter(shown).map((x) => x.getAttribute('href'))),
            weekDays: [...document.querySelectorAll('#today-week .today-week-day:not([data-late])')].map((d) => ({ shown: d.getClientRects().length > 0, entries: [...d.querySelectorAll('.today-week-entry')].map((a) => a.dataset.kind + ':' + a.querySelector('.sdk-mark').dataset.kind + ':' + a.querySelector('.today-week-title').textContent), more: d.querySelector('.today-week-more')?.textContent || '' })),
            weekKey: [...document.querySelectorAll('#today-week .today-week-key > li')].map((li) => li.textContent),
            thenSub: [...document.querySelectorAll('#today-then .today-then-row .sdk-row-sub')].map((x) => x.textContent.replace(/\\s+/g, ' ').trim()),
            bands: a.querySelectorAll('[data-track] .sdk-band').length, current: a.querySelectorAll('[data-track] .sdk-band[data-state="current"]').length,
            trackStops: a.querySelectorAll('[data-track] [tabindex="0"]').length,
            money: a.querySelector('[data-money]').hidden ? '' : a.querySelector('[data-money-words]').textContent, age: a.querySelector('[data-age]').hidden ? '' : a.querySelector('[data-age]').textContent,
            moneyBar: a.querySelector('[data-money] .sdk-progress-fill')?.style.getPropertyValue('--pct') || '', moneyHidden: a.querySelector('[data-money] .sdk-progress')?.getAttribute('aria-hidden') || '',
            bMoney: !b.querySelector('[data-money]').hidden,
            work: a.querySelector('[data-work]').hidden ? '' : a.querySelector('[data-work-words]').textContent, workPct: a.querySelector('[data-work] .sdk-progress-fill')?.style.getPropertyValue('--pct') || '', workHidden: a.querySelector('[data-work] .sdk-progress')?.getAttribute('aria-hidden') || '', bWork: !b.querySelector('[data-work]').hidden,
            aLead: a.querySelector('[data-lead]').textContent, bLead: b.querySelector('[data-lead]').textContent, bLeadTone: b.querySelector('[data-lead]').dataset.tone || '',
            fresh: b.querySelector('[data-new]').textContent, aFresh: a.querySelector('[data-new]').textContent, bFresh0: [...document.querySelectorAll('#spaces .space-choice[data-space]:not([data-space="'+${JSON.stringify(A)}+'"]):not([data-space="'+${JSON.stringify(B)}+'"]):not([data-space="'+${JSON.stringify(Q1)}+'"]) [data-new]')].map((x) => x.textContent), sum: document.getElementById('today-summary').textContent, faces: b.querySelectorAll('[data-faces] .sdk-avatar').length,
            sizes: rows.map((c) => c.dataset.size || ''), quiet: rows.filter((c) => c.hasAttribute('data-quiet')).map((c) => ({ id: c.dataset.space, lead: c.querySelector('[data-lead]').textContent, where: !c.querySelector('[data-where]').hidden, foot: !c.querySelector('[data-foot]').hidden, fresh: c.querySelector('[data-new]').hidden ? '' : c.querySelector('[data-new]').textContent, about: c.querySelector('[data-about]').hidden ? '' : c.querySelector('[data-about]').textContent, h: Math.round(c.getBoundingClientRect().height), top: Math.round(c.getBoundingClientRect().top), w: Math.round(c.getBoundingClientRect().width) })),
            listW: Math.round(document.getElementById('spaces').getBoundingClientRect().width),
            after: rows.filter((c) => c.matches('[data-quiet], [data-unread]')).map((c) => c.dataset.space),
            lastBusyBottom: Math.max(0, ...rows.filter((c) => !c.matches('[data-quiet], [data-unread]')).map((c) => Math.round(c.getBoundingClientRect().bottom))),
            initial: b.querySelector('[data-initial]').textContent,
            stops: rows.map(stops), links: rows.map((c) => c.querySelectorAll('a.sdk-open[data-go]').length), hrefs: rows.map((c) => c.querySelector('a.sdk-open[data-go]')?.getAttribute('href')),
            said: a.querySelector('[data-said]').textContent, describedBy: a.querySelector('a[data-go]').getAttribute('aria-describedby'),
            pwn: window.__pwn || 0, imgs: document.querySelectorAll('#spaces img:not(.space-choice-image, .sdk-space-mark > img, .sdk-avatar > img)').length,
            heights: rows.map((c) => Math.round(c.getBoundingClientRect().height)),
            order3: !!(document.getElementById('today').compareDocumentPosition(document.getElementById('spaces')) & Node.DOCUMENT_POSITION_FOLLOWING) && !!(document.getElementById('spaces').compareDocumentPosition(document.getElementById('whos-around')) & Node.DOCUMENT_POSITION_FOLLOWING),
            sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        })()`);
        expect(JSON.stringify(r.order.slice(0, 2)) === JSON.stringify([B, A]), `${size}: the cards are not in the server's order (${JSON.stringify(r.order)})`);
        expect(r.words === 'Pre-Trip · day 6 of 15 · Trip in 10 days' && !r.aPace, `${size}: Portugal's words are "${r.words}" (pace shown: ${r.aPace})`);
        expect(r.phaseOf === 'Phase 3 of 5', `${size}: Portugal's place under its track is "${r.phaseOf}", not the read's "Phase 3 of 5"`);
        expect(/^warn:.*fa-arrow-down.*:Behind by 5 days$/.test(r.bPace) && r.bPaceShared, `${size}: Linden Bakery's pace is "${r.bPace}" (not the shared .sdk-pace with an arrow down and its words: ${r.bPaceShared})`);
        expect(r.why.length === 3 && / · 2 days late$/.test(r.why[0]) && r.why[1] === 'Behind by 5 days in the Build phase' && r.why[2] === 'Next phase, Open, starts in 12 days' && r.whyTone === 'warn' && r.whyDir === 'down', `${size}: Why now is ${JSON.stringify(r.why)} (${r.whyTone}, ${r.whyDir})`);
        // Late is the shared mark, in the lateness line (design 5b: a triangle a day up to a week): the week's Late column has the overdue
        // row with two, hidden, beside its words; the card's sentence leads with the same line.
        expect(r.lateMark.length === 1 && r.lateMark[0] === '2:Late: Proofread the menu page|Linden Bakery · 2 days', `${size}: the week's Late column is ${JSON.stringify(r.lateMark)}`);
        expect(r.bLeadMarks === 2, `${size}: Linden Bakery's sentence has ${r.bLeadMarks} late marks, not 2`);
        // The module buttons: Linden Bakery's two (To-do with its one need as a badge, Calendar with none), named for the space, in module
        // order and no More; a quiet card its own (Spring Garden's To-do), and no More.
        const bi = r.order.indexOf(B); const ai = r.order.indexOf(A);
        expect(JSON.stringify(r.doors[bi]?.map((d) => [d.door, d.label, d.text, d.badge])) === JSON.stringify([['todo', 'Open To-do in Linden Bakery, 1 needs you', 'To-do1', '1'], ['calendar', 'Open Calendar in Linden Bakery', 'Calendar', '']]) && r.doorsGroup === 'Open in Linden Bakery' && r.more[bi]?.length === 0, `${size}: Linden Bakery's module buttons are ${JSON.stringify(r.doors[bi])} (${r.doorsGroup}, More ${JSON.stringify(r.more[bi])})`);
        const q1i = r.order.indexOf(Q1); const q2i = r.order.indexOf(Q2);
        expect(JSON.stringify(r.doors[q1i]?.map((d) => d.door)) === JSON.stringify(['todo']) && r.more[q1i]?.length === 0 && r.doors[q2i]?.length === 0 && r.ovl[q1i]?.[0] === `/?overview=${Q1}`, `${size}: the quiet cards' module buttons are ${JSON.stringify([r.doors[q1i], r.doors[q2i]])} (Overview ${JSON.stringify(r.ovl[q1i])})`);
        // Portugal's six: To-do (2) and Polls (1) first, then Calendar and Chat in module order; Notes and Files behind a quiet More.
        expect(JSON.stringify(r.doors[ai]?.map((d) => d.door)) === JSON.stringify(['todo', 'polls', 'calendar', 'chat']), `${size}: Portugal's four module buttons are ${JSON.stringify(r.doors[ai]?.map((d) => d.door))}`);
        expect(r.more[ai]?.length === 1 && r.more[ai][0].text === 'More' && r.more[ai][0].label === '2 more in Portugal: the overview' && /\bbtn-quiet\b/.test(r.more[ai][0].cls), `${size}: Portugal's More is ${JSON.stringify(r.more[ai])}`);
        // The Overview link: on each card the read speaks of, to its overview's address.
        expect(r.ovl[ai]?.[0] === `/?overview=${A}` && r.ovl[bi]?.[0] === `/?overview=${B}`, `${size}: the Overview links are ${JSON.stringify(r.ovl)}`);
        if (size === 390) expect(r.doors[bi]?.every((d) => d.h >= 44), `390: a module button's hit area is under 44px (${JSON.stringify(r.doors[bi])})`);
        // The seeded week: today's vote closing (a diamond, at its time), "+3 more"; the other days hold nothing (not drawn at 390).
        expect(r.weekDays.length === 7 && r.weekDays[0].entries.length === 1 && /^decision:decision:\S+ PM Where do we eat\?$/.test(r.weekDays[0].entries[0]) && r.weekDays[0].more === '+3 more', `${size}: the seeded week is ${JSON.stringify(r.weekDays[0])}`);
        expect(r.weekDays.slice(1).every((d) => d.entries.length === 0 && !d.more && d.shown === (size !== 390)), `${size}: the seeded week's other days are ${JSON.stringify(r.weekDays.slice(1))}`);
        // At 390 the week starts on the Late column: today is not drawn until its chip is picked.
        if (size === 390) expect(!r.weekDays[0].shown, `390: the seeded week shows today, not the Late column it started on`);
        expect(JSON.stringify(r.weekKey) === JSON.stringify(['Late, one a day', 'Decision']), `${size}: the week's key is ${JSON.stringify(r.weekKey)}`);
        expect(r.thenSub[0] === 'Portugal · Trip starts in 10 days', `${size}: the Then rows say ${JSON.stringify(r.thenSub)}`);
        // A Then row's context line is never cut (#1850): at 390 a long space name wraps it onto more lines; wider it fits on one.
        const cut = await tab.eval(`(() => {
          const sub = document.querySelector('#today-then .today-then-row .sdk-row-sub');
          if (!sub) return 'no context line';
          const one = sub.getBoundingClientRect().height;
          const was = sub.innerHTML;
          sub.textContent = 'The Long Weekend Away in the Mountains with Everyone · Trip starts in 10 days';
          const out = { cut: sub.scrollWidth > sub.clientWidth + 1, lines: Math.round(sub.getBoundingClientRect().height / one), row: sub.closest('a').scrollWidth > sub.closest('a').clientWidth + 1 };
          sub.innerHTML = was;
          return out;
        })()`);
        if (size === 390) expect(cut && !cut.cut && !cut.row && cut.lines >= 2, `390: a Then row's long context line is cut or does not wrap (${JSON.stringify(cut)})`);
        expect(r.bands === 3 && r.current === 1 && r.trackStops === 0, `${size}: the thin track has ${r.bands} bands, ${r.current} current, ${r.trackStops} stops`);
        // The sentence, from the read's counts and its needs rows: Linden Bakery's task is 2 days late (the danger colour); Portugal has
        // a task due today and a vote. What is new says since when; Portugal has nothing new, so nothing is said.
        expect(r.bLead === '1 thing is 2 days late.' && r.bLeadTone === 'danger' && r.aLead === '2 things need you.', `${size}: the sentences are "${r.bLead}" (${r.bLeadTone}), "${r.aLead}"`);
        expect(/^3 new since \S.* · 1 finished this week$/.test(r.fresh) && r.aFresh === '3 finished this week, 2 fewer than last week', `${size}: what is new says "${r.fresh}" (Portugal's: "${r.aFresh}")`);
        // Finished this week (phase 12): 1 (singular) on Linden Bakery with no week before (no comparison), 3 on Portugal against 5 the
        // week before, nothing said in the foot of cards whose row says 0; the summary adds the sums, Spring Garden's
        // 2 with them (6 against 5).
        expect(r.bFresh0.every((t) => !/finished/.test(t)), `${size}: a card with none finished says "${r.bFresh0}"`);
        expect(/\b6 things finished this week, 1 more than last week\.$/.test(r.sum), `${size}: the summary is "${r.sum}"`);
        // The Budget bar, only where a fact has a share: its words (as text), its age, the bar at its share, hidden from a screen reader.
        expect(r.money === evil && r.age === '3 days ago' && r.moneyBar === '50%' && r.moneyHidden === 'true' && !r.bMoney, `${size}: the Budget line is "${r.money}" (${r.age}, ${r.moneyBar}, aria-hidden ${r.moneyHidden}; Linden's shown: ${r.bMoney})`);
        // The work bar (plan-home-vision.md, principle 7): one bar per project, the numbers in words, only where the read counts the work.
        expect(r.work === '3 of 8 done' && r.workPct === '38%' && r.workHidden === 'true' && !r.bWork, `${size}: the work line is "${r.work}" (${r.workPct}, aria-hidden ${r.workHidden}; Linden's shown: ${r.bWork})`);
        expect(r.faces === 1 && r.initial === 'L', `${size}: ${r.faces} faces on Linden Bakery, not 1 (initial "${r.initial}")`);
        // The first card that needs me is the large one; a space with nothing for me is the same card, after the rest.
        expect(r.sizes[0] === 'large' && r.sizes.slice(1).every((x) => x !== 'large'), `${size}: the card sizes are ${JSON.stringify(r.sizes)}`);
        expect(r.quiet.every((q) => !q.where) && !r.quiet.some((q) => q.id === A || q.id === B), `${size}: the quiet cards are ${JSON.stringify(r.quiet)}`);
        // A quiet card is a card (Thomas, 2026-12-20): "Nothing needs you here" as its status line, who is in it ("Just you": the seeded
        // spaces hold only the person), and what was finished there this week in its foot: Spring Garden "2 finished this week", Book
        // Club none. Each is a card, not a one-line row: never the list's whole width beside another column, and they start below the
        // cards that need me.
        const q1 = r.quiet.find((q) => q.id === Q1); const q2 = r.quiet.find((q) => q.id === Q2);
        expect(q1 && q1.lead === 'Nothing needs you here' && q1.foot && q1.fresh === '2 finished this week' && q2 && q2.lead === 'Nothing needs you here' && !q2.foot && r.quiet.length === 2, `${size}: the quiet cards are ${JSON.stringify(r.quiet)}`);
        expect(r.quiet.every((q) => q.about === 'Just you'), `${size}: the quiet cards do not say who is in them ${JSON.stringify(r.quiet)}`);
        expect(r.quiet.every((q) => q.top >= r.lastBusyBottom && (size === 390 || q.w < r.listW - 1)), `${size}: a quiet card is a full-width row or shares a row with a card that needs me ${JSON.stringify(r.quiet)} (list ${r.listW}, cards that need me end at ${r.lastBusyBottom})`);
        // After the cards that need me: the quiet ones, then any the read does not speak of (data-unread: here the spaces the seeded
        // read leaves out), which say nothing of what they need.
        const firstQuiet = r.order.findIndex((id) => r.after.includes(id));
        expect(firstQuiet === -1 || r.order.slice(firstQuiet).every((id) => r.after.includes(id)), `${size}: a card that needs me comes after a quiet one (${JSON.stringify(r.order)}, after ${JSON.stringify(r.after)})`);
        expect(r.pwn === 0 && r.imgs === 0 && r.said.includes(evil), `${size}: a fact's markup ran (${r.pwn}, ${r.imgs} images)`);
        expect(r.links.every((n) => n === 1) && r.stops.every((n, i) => n === 1 + r.doors[i].length + r.more[i].length + r.ovl[i].length), `${size}: cards' links ${JSON.stringify(r.links)}, stops ${JSON.stringify(r.stops)}: not one link each and one stop more a module button, More and Overview`);
        expect(r.hrefs.every((h, i) => h === `/#join=${r.order[i]}`) && r.describedBy === `space-said-${A}`, `${size}: the cards' links are ${JSON.stringify(r.hrefs)} (${r.describedBy})`);
        expect(r.order3, `${size}: Home is not Today, then the spaces, then Who's around`);
        expect(r.sideways <= 1, `${size}: the space cards scroll sideways by ${r.sideways}px`);
        if (size === 390) expect(r.heights.every((h) => h >= 44), `390: a space card is under 44px (${JSON.stringify(r.heights)})`);
        // The overview: what it shows, read in one go.
        const ov = () => tab.eval(`(() => {
          const o = document.getElementById('overview');
          const shown = (e) => !!e && e.getClientRects().length > 0;
          return {
            search: location.search, shown: shown(o), home: shown(document.querySelector('#home .home-main')),
            back: document.getElementById('overview-back').textContent.trim(), backLabel: document.getElementById('overview-back').getAttribute('aria-label'),
            name: document.getElementById('overview-name').textContent, focus: document.activeElement?.id || '',
            initial: o.querySelector('[data-initial]').textContent,
            lead: document.getElementById('overview-lead').hidden ? '' : document.getElementById('overview-lead').textContent,
            enter: document.getElementById('overview-enter').textContent, enterH: Math.round(document.getElementById('overview-enter').getBoundingClientRect().height),
            words: o.querySelector('[data-where] [data-words]').textContent,
            pace: o.querySelector('[data-pace]').hidden ? '' : o.querySelector('[data-pace]').dataset.dir + ':' + o.querySelector('[data-pace-words]').textContent,
            bands: o.querySelectorAll('[data-track] .sdk-band').length,
            money: o.querySelector('[data-money]').hidden ? '' : o.querySelector('[data-money-words]').textContent,
            needs: [...o.querySelectorAll('[data-part="needs"] a.today-row')].map((a) => ({ title: a.querySelector('.sdk-row-title').textContent, sub: a.querySelector('.sdk-row-sub')?.textContent || '', late: !!a.querySelector('.sdk-mark[data-kind="late"]'), href: a.getAttribute('href') })),
            needsHead: o.querySelector('[data-part="needs"] h3')?.textContent.replace(/\\s+/g, ' ').trim() || '',
            none: document.getElementById('overview-needs-none')?.textContent.trim() || '',
            week: [...o.querySelectorAll('.overview-week-day')].map((d) => ({ label: d.querySelector('.overview-week-label').textContent, entries: [...d.querySelectorAll('a.today-week-entry')].map((a) => a.dataset.kind + ':' + a.querySelector('.sdk-mark').dataset.kind + ':' + a.querySelector('.today-week-title').textContent + ':' + (a.querySelector('.today-week-space')?.textContent || '')) })),
            fin: o.querySelector('[data-part="finished"]')?.textContent || '',
            fresh: [...o.querySelectorAll('[data-part="new"] .overview-new-line')].map((l) => [l.querySelector('.sdk-row-title')?.textContent, l.querySelector('.sdk-row-meta')?.textContent].filter(Boolean).join(' ')),
            freshHead: o.querySelector('[data-part="new"] h3')?.textContent.trim() || '',
            people: document.getElementById('overview-people-words').textContent, faces: o.querySelectorAll('#overview-faces .sdk-avatar').length,
            doors: [...o.querySelectorAll('#overview-doors button[data-door]')].map((x) => x.dataset.door), doorsShown: !document.getElementById('overview-modules').hidden,
            doorH: [...o.querySelectorAll('#overview-doors button[data-door]')].map((x) => Math.round(x.getBoundingClientRect().height - 2 * Math.min(0, parseFloat(getComputedStyle(x, '::after').top) || 0))),
            text: o.textContent, pwn: window.__pwn || 0, imgs: o.querySelectorAll('img:not(.space-choice-image, .sdk-space-mark > img, .sdk-avatar > img)').length,
            sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        })()`);
        if (size === 1280) {
          // More on Portugal's card: its overview, at its address, in Home's place, focus on its name.
          await tab.click(`#spaces .space-choice[data-space="${A}"] button[data-doors-more]`);
          expect(await until(tab, `!document.getElementById('overview').hidden`, 'Portugal\'s overview'), '1280: More did not open the overview');
          const o = await ov();
          expect(o.search === `?overview=${A}` && o.shown && !o.home && o.focus === 'overview-name', `1280: the overview's address, place or focus is ${JSON.stringify({ search: o.search, shown: o.shown, home: o.home, focus: o.focus })}`);
          expect(o.name === 'Portugal' && o.initial === 'P' && o.lead === '2 things need you.' && o.back && o.backLabel === `Back to ${o.back}` && o.enter, `1280: the overview's head is ${JSON.stringify({ name: o.name, initial: o.initial, lead: o.lead, back: o.back, backLabel: o.backLabel, enter: o.enter })}`);
          expect(o.words === 'Pre-Trip · day 6 of 15 · Trip in 10 days' && o.pace === '' && o.bands === 3 && o.money === evil && o.pwn === 0 && o.imgs === 0, `1280: the overview's phase, track or Budget bar is ${JSON.stringify({ words: o.words, pace: o.pace, bands: o.bands, money: o.money, pwn: o.pwn, imgs: o.imgs })}`);
          expect(JSON.stringify(o.needs.map((n) => n.title)) === JSON.stringify(['Exchange some euros', 'Where do we eat?']) && o.needs.every((n) => !n.sub.includes('Portugal') && n.href.startsWith('/modules/')) && o.needsHead === 'Needs you 2', `1280: the overview's Needs you is ${JSON.stringify(o.needs)} (${o.needsHead})`);
          expect(o.week.length === 1 && o.week[0].label === 'Today' && o.week[0].entries.length === 1 && /^decision:decision:\S+ PM Where do we eat\?:$/.test(o.week[0].entries[0]), `1280: the overview's week is ${JSON.stringify(o.week)}`);
          expect(o.fin === '3 finished this week, 2 fewer than last week', `1280: Portugal's overview says finished "${o.fin}"`);
          expect(o.fresh.length === 0 && o.people === 'Nobody is here now.' && o.faces === 0, `1280: Portugal's overview says new ${JSON.stringify(o.fresh)}, people "${o.people}"`);
          expect(JSON.stringify(o.doors) === JSON.stringify(['calendar', 'chat', 'polls', 'notes', 'todo', 'files']) && o.doorsShown, `1280: the overview's module buttons are ${JSON.stringify(o.doors)}`);
          expect(!o.text.includes('SECRET') && !o.text.includes('Weekly check-in') && !o.text.includes('Proofread'), '1280: the overview shows another space\'s things');
          // Back: Home, the address without the overview, focus on the card it came from.
          await tab.click('#overview-back');
          expect(await until(tab, `document.getElementById('overview').hidden && !document.querySelector('#home .home-main').hidden && location.search === ''`, 'Home again'), '1280: Back did not return to Home');
          expect(await tab.eval(`document.activeElement?.closest('.space-choice')?.dataset.space === ${JSON.stringify(A)}`), '1280: after Back, focus is not on Portugal\'s card');
          // Home comes back as it was: the cards' grid at its width (not one column, measured while hidden), and the page not scrolled
          // past its top by the focus put back on the card.
          const back = await tab.eval(`({ cols: document.getElementById('spaces').dataset.cols, top: Math.round(document.getElementById('today').getBoundingClientRect().top) })`);
          expect(back.cols === '3' && back.top >= 0, `1280: Home after Back is ${JSON.stringify(back)} (the cards' columns, the top of Today)`);
          // Linden Bakery's Overview link: its late task, its pace, who is here, what is new by module, and the browser's Back.
          await tab.click(`#spaces .space-choice[data-space="${B}"] a[data-overview]`);
          expect(await until(tab, `!document.getElementById('overview').hidden && document.getElementById('overview-name').textContent === 'Linden Bakery'`, 'Linden Bakery\'s overview'), '1280: the Overview link did not open the overview');
          const l = await ov();
          expect(l.search === `?overview=${B}` && l.lead === '1 thing is 2 days late.' && l.pace === 'down:Behind by 5 days' && l.money === '', `1280: Linden Bakery's overview is ${JSON.stringify({ search: l.search, lead: l.lead, pace: l.pace, money: l.money })}`);
          expect(l.fin === '1 finished this week', `1280: Linden Bakery's overview says finished "${l.fin}"`);
          expect(l.needs.length === 1 && l.needs[0].title === 'Proofread the menu page' && l.needs[0].late, `1280: Linden Bakery's Needs you is ${JSON.stringify(l.needs)}`);
          expect(JSON.stringify(l.fresh) === JSON.stringify(['To-do 3 new · 1 changed', '2 messages']) && /^New since/.test(l.freshHead) && !l.text.includes('Zed Namesake'), `1280: Linden Bakery's new lines are ${JSON.stringify(l.fresh)} (${l.freshHead})`);
          expect(l.people === 'Sam and 1 other · 1 in the call' && l.faces === 1 && JSON.stringify(l.doors) === JSON.stringify(['todo', 'calendar']), `1280: Linden Bakery's people are "${l.people}" (${l.faces} faces), modules ${JSON.stringify(l.doors)}`);
          await tab.eval('history.back()');
          expect(await until(tab, `document.getElementById('overview').hidden && location.search === ''`, 'Home after the browser\'s Back'), '1280: the browser\'s Back did not return to Home');
          await tab.eval('history.forward()');
          expect(await until(tab, `!document.getElementById('overview').hidden && location.search === ${JSON.stringify(`?overview=${B}`)}`, 'the overview after Forward'), '1280: Forward did not bring the overview back');
          // Enter: the space, entered as from its card, and the address without the overview.
          await tab.click('#overview-enter');
          expect(await until(tab, `document.body.classList.contains('in-space') && Object.values(sessionStorage).includes(${JSON.stringify(B)}) && location.search === ''`, 'in Linden Bakery from its overview'), '1280: Enter on the overview did not enter Linden Bakery');
          await tab.click('.brand-home');
          expect(await until(tab, `!document.getElementById('join').hidden && document.getElementById('overview').hidden && !document.querySelector('#home .home-main').hidden`, 'Home, not the overview'), '1280: Home after the overview showed the overview again');
          // Out of the space for the card's own Enter below: a fresh page that remembers no space.
          await tab.eval('sessionStorage.clear()');
          await go(tab, '/');
          expect(await until(tab, `!document.body.classList.contains('in-space') && !!document.querySelector('#spaces .space-choice[data-space="${A}"] a.sdk-open')`, 'Home, in no space'), '1280: Home in no space did not come back');
        }
        if (size === 390) {
          // The address alone: Portugal's overview, nothing sideways, its buttons 44px.
          await go(tab, `/?overview=${A}`);
          expect(await until(tab, `!document.getElementById('overview').hidden && document.getElementById('overview-name').textContent === 'Portugal'`, 'the overview by its address'), '390: the address did not draw the overview');
          const o = await ov();
          expect(o.sideways <= 1 && o.enterH >= 44 && o.doorH.length === 6 && o.doorH.every((h) => h >= 44), `390: the overview scrolls sideways by ${o.sideways}px, Enter ${o.enterH}px, module buttons ${JSON.stringify(o.doorH)}`);
          // Reached by its address, Back is Home all the same.
          await tab.click('#overview-back');
          expect(await until(tab, `document.getElementById('overview').hidden && location.search === '' && !document.querySelector('#home .home-main').hidden`, 'Home from an address'), '390: Back from an overview reached by its address did not show Home');
          await go(tab, '/');
          expect(await until(tab, `!!document.querySelector('#spaces .space-choice[data-space="${B}"] button[data-door="todo"]')`, 'the cards again'), '390: the cards did not come back');
        }
        if (size === 1280) {
          await go(tab, '/');
          expect(await until(tab, `!!document.querySelector('#spaces .space-choice[data-space="${A}"] a.sdk-open')`, 'the cards again'), '1280: the cards did not come back');
          // Enter on a card's one link enters its space.
          await tab.eval(`document.querySelector('#spaces .space-choice[data-space="${A}"] a.sdk-open').focus()`);
          await tab.key('Enter');
          expect(await until(tab, `document.body.classList.contains('in-space') && Object.values(sessionStorage).includes(${JSON.stringify(A)})`, 'in Portugal from its card'), 'Enter on a space card did not enter its space');
        }
        if (size === 390) {
          // A module button enters its space with that module open: To-do in Linden Bakery.
          await tab.click(`#spaces .space-choice[data-space="${B}"] button[data-door="todo"]`);
          expect(await inSpace(tab, B, 'todo'), 'the To-do button on Linden Bakery did not enter it with To-do open');
        }
        expect(tab.problems.length === 0, `${size}: ${tab.problems.join('; ')}`);
        await tab.close();
      }
      // The read itself: the cards are the server's spaces, in its order with the quiet ones last (mia's, with a markup-like name
      // among them). Quiet: no needs, nothing new, not behind or late.
      {
        const tab = await open(1280, 'mia');
        await go(tab, '/');
        const read = (await call('mia', 'GET', '/api/today?tz=UTC')).json;
        const quiet = (x) => !(x.needs > 0) && !(x.changed > 0) && !['behind', 'late'].includes(x.phases?.pace?.state) && !read.needs.some((n) => n.space?.id === x.id);
        const ids = [...read.spaces.filter((x) => !quiet(x)), ...read.spaces.filter(quiet)].map((x) => x.id);
        expect(await until(tab, `[...document.querySelectorAll('#spaces .space-choice')].map((c) => c.dataset.space).join() === ${JSON.stringify(ids.join())}`, 'the server\'s order'), `the cards are not the read's spaces in its order, the quiet ones last (${ids.join()})`);
        expect(await tab.eval(`[...document.querySelectorAll('#spaces .space-choice-name')].some((n) => n.textContent === '<img src=x onerror="window.__pwn=1">') && !window.__pwn`), 'a markup-like space name is not drawn as text');
        // The module buttons are the read's `doors`, in its order, on every card, quiet or not (Thomas, 2026-12-20).
        const drawn = await tab.eval(`Object.fromEntries([...document.querySelectorAll('#spaces .space-choice')].map((c) => [c.dataset.space, [...c.querySelectorAll('[data-doors] button[data-door]')].filter((b) => b.getClientRects().length).map((b) => b.dataset.door)]))`);
        const capped = (doors) => {
          if (doors.length <= 4) return doors;
          const needing = doors.map((d, i) => ({ d, i })).filter((x) => x.d.needs > 0).sort((a, b) => b.d.needs - a.d.needs || a.i - b.i).map((x) => x.d);
          return [...needing, ...doors.filter((d) => !needing.includes(d))].slice(0, 4);
        };
        for (const x of read.spaces) {
          const want = capped(x.doors || []).map((d) => d.module);
          expect(JSON.stringify(drawn[x.id] || []) === JSON.stringify(want), `${x.name}: the module buttons are ${JSON.stringify(drawn[x.id])}, the read's doors ${JSON.stringify(want)}`);
        }
        expect(read.spaces.some((x) => !quiet(x) && (x.doors || []).length >= 3), `no card that needs mia has three doors in the read (${JSON.stringify(read.spaces.map((x) => [x.name, (x.doors || []).length]))})`);
        // The overview from the real read: Portugal's Needs you rows are the read's for Portugal, and its module buttons all its doors.
        await go(tab, `/?overview=${A}`);
        expect(await until(tab, `!document.getElementById('overview').hidden && document.getElementById('overview-name').textContent === 'Portugal'`, 'the real overview'), 'the overview did not draw from the real read');
        const real = await tab.eval(`({ needs: [...document.querySelectorAll('#overview [data-part="needs"] a.today-row .sdk-row-title')].map((t) => t.textContent), doors: [...document.querySelectorAll('#overview-doors button[data-door]')].map((b) => b.dataset.door) })`);
        const pt = read.spaces.find((x) => x.id === A);
        expect(JSON.stringify(real.needs) === JSON.stringify(read.needs.filter((n) => n.space?.id === A).map((n) => leadTitle(n.title))) && JSON.stringify(real.doors) === JSON.stringify((pt?.doors || []).map((d) => d.module)), `the real overview is ${JSON.stringify(real)}`);
        // The top bar's Home link on an overview: Home, in the page.
        await tab.click('.brand-home');
        expect(await until(tab, `document.getElementById('overview').hidden && !document.querySelector('#home .home-main').hidden && location.search === ''`, 'Home from the top bar'), 'the top bar\'s Home link on an overview did not show Home');
        // A space mia is not in, and an id that is no space: Home, quietly, the address put back.
        for (const id of [C, 'zzzzzzzz']) {
          await go(tab, `/?overview=${id}`);
          expect(await until(tab, `location.search === '' && document.getElementById('overview').hidden && !document.querySelector('#home .home-main').hidden && document.querySelectorAll('#spaces .space-choice').length > 0`, `Home for ${id}`), `the overview of ${id} did not fall back to Home`);
          expect(await tab.eval(`!document.getElementById('overview').textContent.includes('Otto Only')`), `the overview of ${id} shows Otto Only`);
        }
        expect(tab.problems.length === 0, `overview from the read: ${tab.problems.join('; ')}`);
        await tab.close();
      }
      // An owner's ask: Lee asks to enter Otto Only; the admin's Needs you row opens Set up's People there (the bell's link).
      expect((await call('admin', 'PATCH', `/api/spaces/${C}`, { requestAccess: true })).status === 200, 'could not let people ask to enter');
      expect((await call('lee', 'POST', `/api/spaces/${C}/request`)).status === 201, 'lee could not ask to enter');
      const tab = await open(1280, 'admin');
      await go(tab, '/');
      // The ask is the next step when it is the admin's only need (its Open), else a Then row; either opens where it is answered.
      expect(await until(tab, `!!document.querySelector('#today :is(.today-row, .today-then-row)[data-why="ask"], #today-next[data-why="ask"]')`, 'the ask'), 'the admin has no ask');
      const ask = await tab.eval(`(() => { const a = document.querySelector('#today :is(.today-row, .today-then-row)[data-why="ask"]'); return a ? { href: a.getAttribute('href'), title: a.querySelector('.sdk-row-title').textContent } : { next: document.getElementById('today-next-text').textContent }; })()`);
      expect(ask.next ? /Lee asks to enter/.test(ask.next) : ask.href === `/?setup=${C}#members` && /^Lee asks to enter$/.test(ask.title), `the ask is ${JSON.stringify(ask)}`);
      await tab.click(ask.next ? '#today-next-go' : '#today :is(.today-row, .today-then-row)[data-why="ask"]');
      expect(await until(tab, `document.body.classList.contains('setting-up') && Object.values(sessionStorage).includes(${JSON.stringify(C)}) && location.hash === '#members'`, 'Set up at People'), 'the ask row did not open Set up\'s People in that space');
      await tab.close();
    }
    // "All N that need you" and the lateness rule (the second layout pass; design 5b, Thomas 2026-12-18): the real read, with mia's
    // overdue task copied at 84 and 5 days late and her vote twice more, so Needs you holds more than the next step and Then show.
    {
      const real = (await call('mia', 'GET', '/api/today?tz=UTC')).json;
      const late = real.needs.find((r) => r.why === 'overdue');
      const vote = real.needs.find((r) => r.why === 'answer');
      const more = {
        ...real,
        needs: [{ ...late, title: 'Long late task', days: -84 }, { ...late, title: 'Five days late task', days: -5 }, ...real.needs, { ...vote, title: 'Second vote' }, { ...vote, title: 'Third vote' }],
      };
      for (const size of [1280, 390]) {
        const tab = await open(size, 'mia', size === 390 ? 'dark' : 'light');
        await tab.cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/today?*', requestStage: 'Request' }] }, tab.sid);
        tab.cdp.listeners.push((m) => { if (m.method === 'Fetch.requestPaused' && m.sessionId === tab.sid) tab.cdp.send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify(more)).toString('base64') }, tab.sid).catch(() => {}); });
        await go(tab, '/');
        expect(await until(tab, `!!document.getElementById('today-then-all')`, 'All that need you'), `${size}: no "All N that need you" with more needs than shown`);
        const shut = await tab.eval(`(() => {
          const b = document.getElementById('today-then-all');
          const c = document.querySelector('#today-week .today-week-day[data-late]');
          return {
            text: b.textContent.trim(), expanded: b.getAttribute('aria-expanded'), controls: b.getAttribute('aria-controls'), list: !!document.getElementById('today-needs'),
            h: Math.round(b.getBoundingClientRect().height - 2 * Math.min(0, parseFloat(getComputedStyle(b, '::after').top) || 0)),
            late: [...c.querySelectorAll('.today-week-entry')].map((a) => a.querySelector('.today-week-title').textContent + ':' + a.querySelectorAll('.sdk-lateline > .sdk-mark').length),
            lateLabel: c.querySelector('.today-week-label > [aria-hidden]').textContent.replace(/\\s+/g, ' ').trim(), lateMore: c.querySelector('.today-week-more')?.textContent || '',
          };
        })()`);
        expect(shut.text === `All ${more.needs.length} that need you` && shut.expanded === 'false' && shut.controls === 'today-needs' && !shut.list, `${size}: the closed disclosure is ${JSON.stringify(shut)}`);
        if (size === 390) expect(shut.h >= 44, `390: "All N that need you" is ${shut.h}px high`);
        // The Late column: the overdue rows, the oldest first, three shown; 84 days is one triangle, 5 days five, 2 days two.
        expect(shut.lateLabel === 'Late 3' && JSON.stringify(shut.late) === JSON.stringify(['Long late task:1', 'Five days late task:5', 'Proofread the menu page:2']) && !shut.lateMore, `${size}: the Late column is ${JSON.stringify(shut)}`);
        await tab.click('#today-then-all');
        expect(await until(tab, `document.getElementById('today-then-all')?.getAttribute('aria-expanded') === 'true' && !!document.getElementById('today-needs')`, 'the list open'), `${size}: "All N that need you" did not open the list`);
        const opened = await tab.eval(`(() => ({
          focus: document.activeElement?.id || '',
          rows: [...document.querySelectorAll('#today-needs a.today-row[href]')].map((a) => ({ title: a.querySelector('.sdk-row-title').textContent, meta: a.querySelector('.sdk-row-meta')?.textContent || '', marks: a.querySelectorAll('.sdk-row-meta .sdk-lateline[aria-hidden="true"] > .sdk-mark[data-kind="late"]').length })),
          sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        }))()`);
        expect(opened.focus === 'today-then-all' && JSON.stringify(opened.rows.map((r) => r.title)) === JSON.stringify(more.needs.map((r) => leadTitle(r.title))), `${size}: the opened list is ${JSON.stringify(opened)}`);
        const row = (t) => opened.rows.find((r) => r.title === t) || {};
        expect(row('Long late task').meta === '84 days late' && row('Long late task').marks === 1 && row('Five days late task').meta === '5 days late' && row('Five days late task').marks === 5 && row('Proofread the menu page').marks === 2, `${size}: the late rows are ${JSON.stringify(opened.rows.slice(0, 3))}`);
        expect(opened.sideways <= 1, `${size}: the opened list scrolls sideways by ${opened.sideways}px`);
        await tab.click('#today-then-all');
        expect(await until(tab, `document.getElementById('today-then-all')?.getAttribute('aria-expanded') === 'false' && !document.getElementById('today-needs')`, 'the list shut'), `${size}: "All N that need you" did not close the list`);
        expect(tab.problems.length === 0, `${size}: ${tab.problems.join('; ')}`);
        await tab.close();
      }
    }
    // Phase 5, Brief me: with an AI service (the fake model), the button under the next step, its paragraph, Close, a failure.
    {
      const fake = await startFakeModel();
      const snap = async (tab, name) => { if (process.env.TODAY_PAGE_SHOTS) fs.writeFileSync(path.join(process.env.TODAY_PAGE_SHOTS, `${name}.png`), Buffer.from((await tab.cdp.send('Page.captureScreenshot', { format: 'png' }, tab.sid)).data, 'base64')); };
      try {
        expect((await call('admin', 'POST', '/api/modules/bundled/assistant/install', {})).status === 201, 'the AI Assistant did not install');
        expect((await call('admin', 'PATCH', '/api/modules/assistant', { enabled: true, allSpaces: true })).status === 200, 'the AI Assistant did not turn on');
        expect((await call('admin', 'PUT', '/api/ai', { source: 'custom', provider: 'compatible', address: `${fake.url}/v1`, model: 'fake-1' })).status === 200, 'could not point the AI at the fake model');
        expect((await call('admin', 'PATCH', '/api/roles/member', { useAi: true })).status === 200, 'could not give members Use AI');
        const PARAGRAPH = 'You have one thing overdue: proofread the menu page in Linden Bakery. Exchange some euros today, and answer where to eat in Portugal.';
        const state = (tab) => tab.eval(`(() => {
          const b = document.getElementById('today-brief');
          const next = document.getElementById('today-next');
          return {
            state: b?.dataset.state || '', text: document.getElementById('today-brief-text')?.textContent || '',
            error: document.getElementById('today-brief-error')?.textContent.trim() || '',
            below: !!(b && next && (next.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)),
            needs: [...document.querySelectorAll('#today .today-then-row .sdk-row-title')].map((t) => t.textContent),
            nextText: document.getElementById('today-next-text')?.textContent || '',
            focus: document.activeElement?.id || '',
            sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        })()`);
        for (const size of [1280, 390]) {
          const tab = await open(size, 'mia', size === 390 ? 'dark' : 'light');
          // At 390 the answer is the route's shape, fulfilled here: one brief a person every 30 seconds on the server.
          if (size === 390) {
            await tab.cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/today/brief*', requestStage: 'Request' }] }, tab.sid);
            tab.cdp.listeners.push((m) => { if (m.method === 'Fetch.requestPaused' && m.sessionId === tab.sid) tab.cdp.send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify({ text: PARAGRAPH })).toString('base64') }, tab.sid).catch(() => {}); });
          }
          await go(tab, '/');
          expect(await until(tab, `!!document.getElementById('today-brief-go')`, 'Brief me'), `${size}: no Brief me with an AI service`);
          const before = await state(tab);
          expect(before.below && before.state === 'idle', `${size}: Brief me is not under the next step (${JSON.stringify(before)})`);
          await snap(tab, `brief-button-${size}`);
          fake.next({ text: PARAGRAPH, delayMs: 600 });
          await tab.click('#today-brief-go');
          if (size === 1280) {
            expect(await until(tab, `document.getElementById('today-brief')?.dataset.state === 'loading' && document.getElementById('today-brief-go').disabled`, 'the wait'), '1280: no loading state');
            await snap(tab, 'brief-loading-1280');
          }
          expect(await until(tab, `!!document.getElementById('today-brief-text')`, 'the paragraph'), `${size}: no paragraph`);
          const shown = await state(tab);
          expect(shown.text === PARAGRAPH && shown.below, `${size}: the paragraph is ${JSON.stringify(shown.text)}`);
          expect(JSON.stringify(shown.needs) === JSON.stringify(before.needs) && shown.nextText === before.nextText, `${size}: the brief changed the rows or the next step`);
          expect(shown.focus === 'today-brief-close' && shown.sideways <= 1, `${size}: focus ${shown.focus}, sideways ${shown.sideways}`);
          await snap(tab, `brief-shown-${size}`);
          await tab.click('#today-brief-close');
          expect(await until(tab, `!!document.getElementById('today-brief-go') && !document.getElementById('today-brief-text')`, 'closed'), `${size}: Close did not put the button back`);
          if (size === 1280) {
            // Again at once: the server's own sentence (one brief every 30 seconds).
            await tab.click('#today-brief-go');
            expect(await until(tab, `/One brief every 30 seconds/.test(document.getElementById('today-brief-error')?.textContent || '')`, 'the 30 seconds'), '1280: a second brief at once does not say to wait');
            await snap(tab, 'brief-wait-1280');
            await tab.click('#today-brief-close');
          }
          expect(tab.problems.length === 0, `${size}: ${tab.problems.join('; ')}`);
          await tab.close();
        }
        // A failure: the plain sentence, Try again, and the page as it was.
        {
          const tab = await open(390, 'mia');
          await tab.cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/today/brief*', requestStage: 'Request' }] }, tab.sid);
          tab.cdp.listeners.push((m) => { if (m.method === 'Fetch.requestPaused' && m.sessionId === tab.sid) tab.cdp.send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 502, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from('{"error":"The AI Assistant gave no answer."}').toString('base64') }, tab.sid).catch(() => {}); });
          await go(tab, '/');
          expect(await until(tab, `!!document.getElementById('today-brief-go')`, 'Brief me'), 'failure case: no Brief me');
          const before = await state(tab);
          await tab.click('#today-brief-go');
          expect(await until(tab, `!!document.getElementById('today-brief-error')`, 'the failure'), 'a failed brief shows nothing');
          const failed = await state(tab);
          expect(failed.error === "Couldn't write the brief. Try again." && failed.focus === 'today-brief-retry', `the failure says "${failed.error}" (focus ${failed.focus})`);
          expect(JSON.stringify(failed.needs) === JSON.stringify(before.needs) && failed.nextText === before.nextText && failed.sideways <= 1, 'a failed brief changed the page');
          await snap(tab, 'brief-error-390');
          expect(tab.problems.length === 0, `failure: ${tab.problems.join('; ')}`);
          await tab.close();
        }
      } finally {
        await fake.close();
      }
    }
  } catch (err) {
    for (const f of failures) console.error('FAIL', f);
    throw err;
  } finally {
    if (browser) await stopBrowser(browser.child, browser.dir);
    await stopServer(server);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
  if (failures.length) {
    for (const f of failures) console.error('FAIL', f);
    return 1;
  }
  say('ok. Today on Home draws its next step, Then, "All N that need you" and the week with its Late column (lateness as design 5b draws it), opens them in their space, and shows its empty, error and guest states; the space cards say what each space needs from me, in the server\'s order with the quiet ones last, and still enter with the read down; at most four module buttons and More; a space\'s overview draws from the same read, goes Back, enters, and falls back to Home for a space that is not mine.');
  return 0;
}

main().then((code) => process.exit(code), (err) => { console.error('check-today-page:', err.stack || err.message); process.exit(1); });
