#!/usr/bin/env node
/*
 * check-today-page.mjs -- Today on Home (documentation/plans/plan-today.md, phase 1b; public/today.js), live in headless
 * Chromium against a throwaway server with the Calendar, To-do and Polls on, a member (mia) in two spaces and one in none (lee):
 *   - the page: a region named by the date (an h2), the next step first (the shared banner, its button the first stop), Needs you
 *     (overdue, due today, a vote to cast, in the server's order) and Today (all day first, then by time), each group an h3 and a
 *     list of links; a polite status says how many things need you; nothing of a space mia is not in;
 *   - a row opens its object in its space: Enter on the poll's row enters that space with Polls open; the next step's Open enters
 *     the overdue task's space with To-do open; coming back to Home reads Today again;
 *   - a person in no space sees only the start slot: "You're not in any <spaces> yet.";
 *   - a failed read shows one line with Retry, Who's around still draws, and Retry brings the rows;
 *   - phase 2: no New group before the first mark; after one, a row a space with counts and the module's name (never an object's
 *     words, a markup-like space name as text), no mark on the first paint, marks sent on leaving (a failing one breaks nothing),
 *     and delivered (the group is gone the next time);
 *   - a guest (a guest link) never sees Today;
 *   - at 390 wide nothing scrolls sideways.
 * With no Chromium it says SKIPPED (not a pass).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stopBrowser } from './browser-launch.mjs';
import { findBrowser, launch, freePort, startServer, stopServer, Tab, sleep } from './shots.mjs';
import { waitForPage } from './lib/page-wait.mjs';
import { PASSWORD } from './shots-seed.mjs';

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
    // The server's day (its clock is the screenshot tool's), so the dates below are its own.
    const day0 = (await call('mia', 'GET', '/api/today?tz=UTC')).json.day;
    const day = (n) => new Date(Date.parse(`${day0}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
    const put = async (moduleId, key, value, spaceId) => {
      const r = await call('admin', 'PUT', `/api/modules/${moduleId}/data/${encodeURIComponent(key)}?scope=space&space=${spaceId}`, { value });
      expect(r.status === 200, `could not store ${moduleId} ${key}: ${r.status}`);
    };
    await put('todo', 'task:t1', { id: 't1', title: 'Proofread the menu page', notes: '', due: day(-2), done: false }, B);
    await put('todo', 'task:t2', { id: 't2', title: 'Exchange some euros', notes: '', due: day(0), done: false }, A);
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
    const rowsOf = (tab, group) => tab.eval(`[...document.querySelectorAll('#today [data-group="${group}"] .today-row')].map((a) => a.querySelector('.sdk-row-title').textContent)`);
    const inSpace = (tab, id, moduleId) => until(tab, `document.body.classList.contains('in-space') && Object.values(sessionStorage).includes(${JSON.stringify(id)}) && !!document.querySelector('section.module[data-module="${moduleId}"], .module[data-module="${moduleId}"]')`, `${moduleId} open in ${id}`);

    // Before the first mark nothing is new: kai (in Portugal, never marked) sees no New group, though others have changed things.
    {
      await person('kai', 'Kai');
      const kai = (await call('admin', 'GET', '/api/users')).json?.users?.find((u) => u.login === 'kai')?.key;
      if (kai) await call('admin', 'PATCH', `/api/spaces/${A}`, { members: [mia, kai] });
      const tab = await open(1280, 'kai');
      await go(tab, '/');
      expect(await until(tab, `!!document.querySelector('#today .today-row')`, 'Today rows for kai'), 'kai: Today drew no rows');
      expect(await tab.eval(`!document.querySelector('#today [data-group="new"]')`), 'a New group is drawn before the first mark');
      await tab.close();
    }

    // The page, at both widths.
    for (const size of [1280, 390]) {
      const tab = await open(size, 'mia');
      await go(tab, '/');
      expect(await until(tab, `!!document.querySelector('#today .today-row')`, 'Today rows'), `${size}: Today drew no rows`);
      const shape = await tab.eval(`(() => {
        const s = document.getElementById('today');
        const h2 = document.getElementById('today-date');
        const stops = [...s.querySelectorAll('a[href], button')].filter((e) => e.getClientRects().length);
        return {
          section: s.tagName, hidden: s.hidden, named: s.getAttribute('aria-labelledby') === 'today-date', h2: h2.tagName, date: h2.textContent,
          above: !!(s.compareDocumentPosition(document.getElementById('whos-around')) & Node.DOCUMENT_POSITION_FOLLOWING),
          next: document.getElementById('today-next')?.classList.contains('sdk-banner') || false,
          nextText: document.getElementById('today-next-text')?.textContent || '',
          firstStop: stops[0]?.id || '',
          heads: [...s.querySelectorAll('h3.sdk-group-head')].map((h) => h.textContent.replace(/\\s+/g, ' ').trim()),
          lists: s.querySelectorAll('ul.sdk-list > li > a.sdk-row').length,
          said: document.getElementById('today-said').textContent,
          role: document.getElementById('today-said').getAttribute('role'),
          text: s.textContent,
          sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      })()`);
      expect(shape.section === 'SECTION' && !shape.hidden && shape.named && shape.h2 === 'H2', `${size}: Today is not a region named by its h2 (${JSON.stringify(shape)})`);
      expect(shape.above, `${size}: Today is not above Who's around`);
      expect(/\w+day, \w+ \d+/.test(shape.date), `${size}: the heading is not the date (${shape.date})`);
      expect(shape.next && /Proofread the menu page is overdue by 2 days in Linden Bakery/.test(shape.nextText), `${size}: the next step is not the overdue task (${shape.nextText})`);
      expect(shape.firstStop === 'today-next-go', `${size}: the next step's button is not the first stop (${shape.firstStop})`);
      expect(shape.heads[0] === 'Needs you 3' && shape.heads[1] === 'Today 2', `${size}: the group heads are ${JSON.stringify(shape.heads)}`);
      expect(shape.lists === 5, `${size}: ${shape.lists} rows are links in lists, not 5`);
      expect(shape.said === '3 things need you' && shape.role === 'status', `${size}: the status says "${shape.said}"`);
      expect(!shape.text.includes('SECRET') && !shape.text.includes('Otto Only'), `${size}: Today shows a space mia is not in`);
      expect(JSON.stringify(await rowsOf(tab, 'needs')) === JSON.stringify(['Proofread the menu page', 'Exchange some euros', 'Where do we eat?']), `${size}: Needs you is ${JSON.stringify(await rowsOf(tab, 'needs'))}`);
      expect(JSON.stringify(await rowsOf(tab, 'on')) === JSON.stringify(['Level 4: update', 'Weekly check-in']), `${size}: Today is ${JSON.stringify(await rowsOf(tab, 'on'))}`);
      const metas = await tab.eval(`[...document.querySelectorAll('#today .today-row .sdk-row-meta')].map((m) => m.textContent)`);
      expect(metas[0] === 'Overdue by 2 days' && metas[1] === 'Due today' && metas[2] === 'Needs your answer' && metas[3] === 'All day', `${size}: the rows' words are ${JSON.stringify(metas)}`);
      expect(shape.sideways <= 1, `${size}: Home scrolls sideways by ${shape.sideways}px`);
      if (size === 1280) {
        // Enter on the poll's row: Portugal, with Polls open.
        await tab.eval(`[...document.querySelectorAll('#today .today-row')].find((a) => a.textContent.includes('Where do we eat?'))?.focus()`);
        await tab.key('Enter');
        expect(await inSpace(tab, A, 'polls'), 'Enter on the poll row did not enter Portugal with Polls open');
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
      expect(await tab.eval(`document.getElementById('today-next-go').textContent`) === 'Open', 'the next step\'s button does not say Open');
      await tab.click('#today-next-go');
      expect(await inSpace(tab, B, 'todo'), 'Open did not enter Linden Bakery with To-do open');
      await tab.close();
    }

    // No spaces: the start slot only.
    {
      const tab = await open(390, 'lee');
      await go(tab, '/');
      expect(await until(tab, `!document.getElementById('today-start').hidden`, 'the start slot'), 'a person in no space has no start slot');
      const s = await tab.eval(`({ reason: document.querySelector('#today-start [data-reason]')?.dataset.reason, text: document.getElementById('today-start').textContent.trim(), rows: document.querySelectorAll('#today .today-row').length, next: !!document.getElementById('today-next'), sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth })`);
      expect(s.reason === 'no-spaces' && /^You're not in any \S+ yet\.$/.test(s.text) && s.rows === 0 && !s.next, `the empty Today is ${JSON.stringify(s)}`);
      expect(s.sideways <= 1, `390, no spaces: Home scrolls sideways by ${s.sideways}px`);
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
      const e = await tab.eval(`({ line: document.getElementById('today-error')?.dataset.kind, rows: document.querySelectorAll('#today .today-row').length, who: !document.getElementById('whos-around').hidden, sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth })`);
      expect(e.line === 'error' && e.rows === 0 && e.who, `the error state is ${JSON.stringify(e)}`);
      expect(e.sideways <= 1, `390, error: Home scrolls sideways by ${e.sideways}px`);
      fail = false;
      await tab.click('#today-retry');
      expect(await until(tab, `document.querySelectorAll('#today .today-row').length === 5 && !document.getElementById('today-error')`, 'rows after Retry'), 'Retry did not bring the rows');
      tab.cdp.listeners = tab.cdp.listeners.filter((f) => f !== hook);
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
        expect(await until(tab, `!!document.querySelector('#today [data-group="new"] .today-new')`, 'the New group'), `${size}: no New group`);
        const s = await tab.eval(`(() => {
          const g = document.querySelector('#today [data-group="new"]');
          return {
            head: g.querySelector('h3').textContent.replace(/\\s+/g, ' ').trim(),
            rows: [...g.querySelectorAll('.today-new')].map((b) => ({ title: b.querySelector('.sdk-row-title').textContent, sub: b.querySelector('.sdk-row-sub').textContent })),
            marks: window.__marks.length, pwn: window.__pwn || 0, imgs: document.querySelectorAll('#today img').length,
            text: document.getElementById('today').textContent, sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        })()`);
        expect(/^New since (earlier today|\w+day) 2$/.test(s.head), `${size}: the New head is "${s.head}"`);
        const pt = s.rows.find((r) => r.title === 'Portugal');
        expect(pt && /2 new in To-do/.test(pt.sub), `${size}: Portugal's row is ${JSON.stringify(pt)}`);
        expect(s.rows.some((r) => r.title === bad), `${size}: the hostile name is not shown as text (${JSON.stringify(s.rows)})`);
        expect(!s.text.includes('NEWSECRET'), `${size}: an object's words are in the New group`);
        expect(s.marks === 0 && s.pwn === 0 && s.imgs === 0, `${size}: marks on first paint ${s.marks}, markup ran ${s.pwn}/${s.imgs}`);
        expect(s.sideways <= 1, `${size}: New group scrolls sideways by ${s.sideways}px`);
        if (size === 1280) {
          // Leaving: a failing mark does not break the page; the space is entered and both marks were tried.
          await tab.click('#today [data-group="new"] .today-new');
          expect(await until(tab, `document.body.classList.contains('in-space')`, 'in the space'), 'a New row did not enter its space');
          await sleep(500);
          const sent = await tab.eval(`window.__marks`);
          expect(sent.includes('{}') && sent.some((b) => String(b).includes('"space"')), `marks on leaving were ${JSON.stringify(sent)}`);
          expect(await tab.eval(`!!document.getElementById('canvas') && !document.getElementById('canvas').hidden`), 'the space did not show after failed marks');
        }
        expect(tab.problems.length === 0, `${size}: ${tab.problems.join('; ')}`);
        await tab.close();
      }
      // Leaving for real: the marks reach the server, and the group is gone the next time.
      const before = (await call('mia', 'GET', '/api/today?tz=UTC')).json;
      expect(Boolean(before.since) && before.changed.length === 2, `before leaving, since ${before.since} and ${before.changed?.length} changed`);
      const tab = await open(1280, 'mia');
      await go(tab, '/');
      expect(await until(tab, `!!document.querySelector('#today .today-new')`, 'the New group again'), 'no New group on the second visit');
      await tab.click('#today .today-new');
      expect(await until(tab, `document.body.classList.contains('in-space')`, 'in the space'), 'a New row did not enter its space');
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
  say('ok. Today on Home draws its rows, opens them in their space, and shows its empty, error and guest states.');
  return 0;
}

main().then((code) => process.exit(code), (err) => { console.error('check-today-page:', err.stack || err.message); process.exit(1); });
