#!/usr/bin/env node
/*
 * check-server-log-page.mjs -- the host console's Log section (documentation/plans/plan-server-log.md, step 2; section 9).
 *
 * In this process:
 *   - the page's line (public/server-log-view.js, consoleLine) is the server's own console line (server/server-log.js,
 *     ServerLog.say), word for word, for lines with and without each field, and for a line that carries a repeat count;
 *   - Copy for support's text: a first line with the product, the version and the filter in words, then each line as its time and
 *     the console's line, at most 500; "Reference: K7Q2MX" searches for K7Q2MX; the page's areas are the server's;
 *   - the console has the sixth section: the Log button in the navigation, #section-log, 'log' among the sections.
 * Live, against a throwaway host (BASE_DOMAIN=localhost, tools/host-console-seed.mjs) with two environments, 130 host lines
 * written into today's file before the start, an owner's refused GitHub link (409) and an unknown back address on the product
 * host (a refusal page with "Reference: XXXXXX"), in headless Chromium (tools/shots.mjs):
 *   - at 1280 and 390, light and dark: the section shows the newest 100 with "100 lines, more to load", no sideways scroll, the
 *     table in its own scrolling box, and at 390 every control a 44px target;
 *   - the refusal page's "Reference: XXXXXX", typed as it is into the search, finds exactly that line, shown as Host;
 *   - the area filter (GitHub; Sign-in with nothing yet: the empty state in plain words), the level switch from the keyboard
 *     (Problems: warn and error only, the focus kept on the switch), More (the rest, then no More), the log picker (one
 *     environment: its line only, no environment column), a log that cannot be read (the error in plain words);
 *   - Copy for support copies the shown lines in the console's format, no secret of the request among them, and a toast says how
 *     many; a row's menu has Copy this line.
 * `--shots=<dir>` also writes a picture of each width and mode (server-log-<width>-<mode>.png) and of a few states.
 * With no Chromium the live part says SKIPPED (not a pass).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { findBrowser, launch, freePort, sleep } from './shots.mjs';
import { startServer, stopServer, hostCookie, call } from './host-console-seed.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOG = require(path.join(ROOT, 'server', 'server-log.js'));
// The page's own module, read as the browser reads it (an ES module; package.json says nothing of the kind, so not by its path).
const VIEW = await import(`data:text/javascript;base64,${fs.readFileSync(path.join(ROOT, 'public', 'server-log-view.js')).toString('base64')}`);
const shotsArg = process.argv.find((a) => a.startsWith('--shots='));
const SHOTS = shotsArg ? path.resolve(shotsArg.slice('--shots='.length)) : '';
const say = (...a) => console.log('check-server-log-page:', ...a);
let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`check-server-log-page: ${name}: ${err.stack || err.message}`); }
};

// --- in this process -----------------------------------------------------------------------------------------------------------
await test('the page says a line as the server says it on its own output', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-server-log-page-say-'));
  try {
    const said = [];
    const out = { log: (t) => said.push(t), warn: (t) => said.push(t), error: (t) => said.push(t) };
    let clock = Date.parse('2026-11-29T10:00:00Z');
    const log = new LOG.ServerLog(dir, { env: 'acme', now: () => clock, out });
    const lines = [
      { area: 'github', level: 'warn', who: 'abcd1234', role: 'owner', method: 'POST', route: '/api/me/github', status: 409, reason: 'This server has no GitHub app.' },
      { area: 'server', level: 'error', reason: 'Something broke.', detail: 'ENOENT: no such file' },
      { area: 'startup', level: 'info', reason: 'Started.' },
      { area: 'github', level: 'warn', status: 502, reason: 'The issue pull failed.', space: 'S1' },
      { area: 'modules', level: 'error', reason: 'A hook threw.', module: 'schedule', route: '/api/modules/:id/data' },
    ];
    for (const l of lines) { log.write(l); clock += 1000; }
    // A repeat within the minute is folded; the next line after the minute carries the count.
    const rep = { area: 'refused', level: 'warn', reason: 'Another site\'s write.', route: '/api/spaces' };
    log.write(rep); log.write(rep); log.write(rep);
    clock += 61000;
    log.write(rep);
    const entries = log.entries().entries.slice().reverse();
    assert.equal(entries.length, said.length, 'a said line each');
    assert.ok(entries.some((e) => e.count === 2), 'a line with its count');
    entries.forEach((e, i) => assert.equal(VIEW.consoleLine(e), said[i], `line ${i}`));
    // The owner's answer has no env: no prefix, as the server says an environment-less line.
    const { env: _e, ...noEnv } = entries[0];
    assert.equal(VIEW.consoleLine(noEnv), said[0].replace(/^\[acme\] /, ''));
    assert.equal(VIEW.copyLine(entries[0]), `${entries[0].at} ${said[0]}`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

await test('Copy for support\'s text, the search, the areas', () => {
  const entries = Array.from({ length: 520 }, (_, i) => ({ at: new Date(Date.UTC(2026, 10, 29, 10, 0, i % 60)).toISOString(), ref: 'K7Q2MX', area: 'github', level: 'warn', env: 'host', reason: `Line ${i}.`, status: null, route: null, who: null, role: null, detail: null, space: null, addr: null, count: null }));
  const text = VIEW.supportText(entries, { product: 'Chameleon', version: '0.4.0', filter: { logLabel: 'All logs', level: 'problems', area: 'github', q: 'K7Q2MX' }, now: new Date('2026-11-29T11:00:00Z') });
  const rows = text.split('\n');
  assert.equal(rows[0], 'Chameleon 0.4.0 server log. Log: All logs. Level: Problems. Area: GitHub. Search: "K7Q2MX". 500 lines, newest first. Copied 2026-11-29T11:00:00.000Z.');
  assert.equal(rows.length, 501, 'at most 500 lines');
  assert.equal(rows[1], `${entries[0].at} [host] github warn K7Q2MX: Line 0.`);
  assert.equal(VIEW.searchOf('Reference: K7Q2MX'), 'K7Q2MX');
  assert.equal(VIEW.searchOf('  ref:k7q2mx '), 'k7q2mx');
  assert.equal(VIEW.searchOf('refused'), 'refused', 'a word that starts like it is left alone');
  assert.deepEqual(VIEW.AREAS.map(([a]) => a), [...LOG.AREAS], 'the page\'s areas are the server\'s');
  assert.deepEqual(VIEW.LEVELS.map(([v]) => v), ['', 'problems', 'error', 'warn']);
});

await test('the console has the Log section', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'host.html'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'public', 'host.js'), 'utf8');
  assert.match(html, /<button class="subtab" type="button" data-section="log">.*<span>Log<\/span><\/button>/);
  assert.match(html, /<section class="hc-section" id="section-log" data-section="log"/);
  assert.match(html, /<h1 class="hc-title" id="log-title" tabindex="-1">Server log<\/h1>/);
  assert.match(html, /account keys and roles, never names/, 'the console says what of an environment it reads');
  assert.match(js, /const SECTIONS = \[[^\]]*'log'\]/);
  assert.match(js, /from '\/server-log-view\.js'/);
});

// --- live --------------------------------------------------------------------------------------------------------------------
const bin = findBrowser();
if (!bin) {
  say(`the live part SKIPPED: no Chromium found (set CHROME_PATH). This is not a pass. ${n} groups in this process.`);
  process.exit(failed ? 1 : 0);
}

let browser = null;
async function openTab(port, { width = 1280, mode = 'dark', cookie = '' } = {}) {
  const { browserContextId } = await browser.cdp.send('Target.createBrowserContext');
  const { targetId } = await browser.cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await browser.cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => browser.cdp.send(m, p, sessionId);
  const problems = [];
  const listener = (m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Runtime.exceptionThrown') problems.push(`exception: ${m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text}`);
  };
  browser.cdp.listeners.push(listener);
  await s('Page.enable');
  await s('Runtime.enable');
  await s('Network.enable');
  await s('Emulation.setDeviceMetricsOverride', { width, height: width <= 640 ? 844 : 900, deviceScaleFactor: 1, mobile: width <= 640 });
  await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: mode }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
  await s('Emulation.setFocusEmulationEnabled', { enabled: true });
  if (cookie) { const [name, value] = cookie.split('='); await s('Network.setCookie', { name, value, domain: 'admin.localhost', path: '/' }); }
  const evaluate = async (expr) => {
    const r = await s('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(`page error: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    return r.result.value;
  };
  const waitFor = async (expr, what, ms = 20000) => {
    const end = Date.now() + ms;
    while (!(await evaluate(expr).catch(() => false))) {
      if (Date.now() > end) throw new Error(`timed out waiting for ${what} (at ${await evaluate('location.href').catch(() => '?')})`);
      await sleep(80);
    }
  };
  const go = async (hash) => {
    await s('Page.navigate', { url: `http://admin.localhost:${port}/${hash}` });
    await waitFor("document.readyState === 'complete' && !document.getElementById('host-main').hidden", 'the console');
    // The console is drawn in dark only today: its host answers /theme.css with 404 (tools/check-host-console.mjs says so too), so
    // the page links none (public/host.html) and the light set is not there. To hold the section to the light set as well, the
    // product host's /theme.css (both sets) is put in the page where every other page links it, straight after /style.css, and
    // the mode is the page's attribute, as a person's pick sets it on every other page.
    await evaluate(`(() => { const st = document.createElement('style'); st.id = 'check-theme'; st.textContent = ${JSON.stringify(themeCss)}; const base = document.querySelector('link[rel="stylesheet"][href="/style.css"]'); if (!base) throw new Error('the console links no /style.css to put the theme after'); base.after(st); document.documentElement.dataset.themeMode = ${JSON.stringify(mode)}; })()`);
  };
  const key = async (k, code, keyCode) => {
    await s('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: keyCode });
    await s('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: keyCode });
  };
  const type = async (selector, text) => {
    await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.focus(); el.select?.(); })()`);
    await s('Input.insertText', { text });
  };
  const shot = async (name) => {
    if (!SHOTS) return;
    await sleep(300);
    const { data } = await s('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(data, 'base64'));
  };
  // As tools/check-host-console.mjs measures a section: no sideways scroll, every table in its own scrolling box, and at 640 and
  // under every control shown a 44px target (or a 44px hit area past its box).
  const layoutProblems = () => evaluate(`(() => {
    const out = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > doc.clientWidth + 1) out.push('sideways scroll: ' + doc.scrollWidth + ' > ' + doc.clientWidth);
    for (const t of document.querySelectorAll('#section-log table')) {
      const wrap = t.closest('.sdk-table-wrap');
      if (!wrap || getComputedStyle(wrap).overflowX !== 'auto') out.push('a table outside a scrolling box');
    }
    if (innerWidth <= 640) {
      for (const el of document.querySelectorAll('#section-log button, #section-log input, #section-log select, #hc-nav button')) {
        if (el.closest('[hidden]') || !el.getClientRects().length || el.disabled) continue;
        const r = el.getBoundingClientRect();
        if (r.top < 22 || r.bottom > innerHeight - 22 || r.right < 0 || r.left > innerWidth) continue;
        if (r.height >= 44 - 0.5) continue;
        const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2));
        const y = r.top + r.height / 2;
        const hits = [y - 21, y + 21].every((yy) => { const at = document.elementFromPoint(x, yy); return at === el || el.contains(at); });
        if (!hits) out.push((el.getAttribute('aria-label') || el.id || el.textContent.trim().slice(0, 30) || el.tagName) + ' is ' + Math.round(r.height) + 'px tall, with no 44px hit area');
      }
    }
    return out;
  })()`).then((found) => [...found, ...problems]);
  const close = async () => {
    browser.cdp.listeners = browser.cdp.listeners.filter((f) => f !== listener);
    await browser.cdp.send('Target.disposeBrowserContext', { browserContextId }).catch(() => {});
  };
  return { s, evaluate, waitFor, go, key, type, shot, layoutProblems, problems, close };
}

const rowsOf = (tab) => tab.evaluate("[...document.querySelectorAll('#log-rows tr[data-ref]')].map((r) => ({ ref: r.dataset.ref, level: r.dataset.level, area: r.querySelector('.slog-area-cell').textContent, env: r.querySelector('.slog-env-cell')?.textContent ?? null }))");
const countOf = (tab) => tab.evaluate("document.getElementById('log-count').textContent");
const pick = (tab, id, value) => tab.evaluate(`{ const s = document.getElementById(${JSON.stringify(id)}); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change')); }`);

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-server-log-page-'));
let child = null;
let themeCss = '';
const SECRET_CODE = 'c0dec0dePlanted77';
const SECRET_STATE = 'q'.repeat(20) + 'PlantedState' + 'q'.repeat(11);
try {
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  // 130 of the host's own lines in today's file, written before the start (the store reads its files as they are).
  const now = Date.now();
  const kinds = [['startup', 'info', 'Started.'], ['github', 'warn', 'The issue pull failed.'], ['server', 'error', 'Something broke.'], ['storage', 'warn', 'A file could not be read and was set aside.'], ['refused', 'warn', 'Another site\'s write.']];
  const day = new Date(now).toISOString().slice(0, 10);
  fs.mkdirSync(path.join(dataDir, 'server-log'), { recursive: true });
  const seeded = Array.from({ length: 130 }, (_, i) => {
    const [area, level, reason] = kinds[i % kinds.length];
    return JSON.stringify({ at: new Date(now - (200 - i) * 20000).toISOString(), ref: `SEED${'23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[i % 32]}${'23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(i / 32)]}`, area, level, env: 'host', who: null, role: null, method: area === 'refused' ? 'POST' : null, route: area === 'refused' ? '/api/spaces' : null, status: area === 'refused' ? 403 : null, reason, detail: area === 'server' ? 'ENOENT: no such file' : null, space: null, module: null, addr: null, count: i === 4 ? 3 : null });
  });
  fs.writeFileSync(path.join(dataDir, 'server-log', `${day}.jsonl`), `${seeded.join('\n')}\n`, { mode: 0o600 });

  const port = await freePort();
  child = await startServer(dataDir, port);
  const cookie = await hostCookie(port);
  const theme = await call(port, 'GET', '', '/theme.css', undefined, { accept: 'text/css' });
  assert.equal(theme.status, 200, 'the product host\'s /theme.css');
  themeCss = theme.text;
  for (const [slug, name] of [['acme', 'Acme Club'], ['beta', 'Beta Lodge']]) {
    const made = await call(port, 'POST', 'admin', '/api/host/environments', { slug, name, owner: { login: 'owner', password: 'owner-password-1' } }, { cookie });
    assert.equal(made.status, 201, made.text);
  }
  const owner = await call(port, 'POST', 'acme', '/api/login', { login: 'owner', password: 'owner-password-1' });
  assert.equal(owner.status, 200, owner.text);
  const refused = await call(port, 'POST', 'acme', '/api/me/github', {}, { cookie: owner.cookies.join('; ') });
  assert.equal(refused.status, 409, refused.text);
  const back = await call(port, 'GET', '', `/api/issues-link/back?code=${SECRET_CODE}&state=${SECRET_STATE}`, undefined, { accept: 'text/html' });
  assert.equal(back.status, 400, back.text);
  const reference = (/<p>(Reference: [23456789A-HJ-NP-Z]{6})<\/p>/.exec(back.text) || [])[1];
  assert.ok(reference, `the refusal page names its line: ${back.text.slice(0, 300)}`);
  const hostRef = reference.slice('Reference: '.length);
  const acmeLines = (await call(port, 'GET', 'admin', '/api/host/server-log?log=acme', undefined, { cookie })).json.entries;
  assert.equal(acmeLines.length, 1, 'acme has its one line');

  browser = await launch(bin);

  for (const mode of ['light', 'dark']) {
    for (const width of [1280, 390]) {
      await test(`${width} ${mode}: the section, the newest 100, the layout`, async () => {
        const tab = await openTab(port, { width, mode, cookie });
        try {
          await tab.go('#log');
          await tab.waitFor("document.querySelectorAll('#log-rows tr[data-ref]').length === 100", 'the newest 100');
          assert.equal(await tab.evaluate("document.querySelector('#hc-nav [aria-current=page]').dataset.section"), 'log');
          assert.equal(await tab.evaluate("document.getElementById('log-title').textContent"), 'Server log');
          assert.equal(await countOf(tab), '100 lines, more to load');
          assert.equal(await tab.evaluate("document.documentElement.dataset.themeMode"), mode);
          await sleep(300);
          assert.deepEqual(await tab.layoutProblems(), []);
          if (width <= 640) assert.equal(await tab.evaluate("(() => { const w = document.querySelector('#log-list').closest('.sdk-table-wrap'); return w.scrollWidth > w.clientWidth; })()"), true, 'the table scrolls inside its box');
          await tab.shot(`server-log-${width}-${mode}`);
        } finally { await tab.close(); }
      });
    }
  }

  await test('a reference from a refusal page finds its line; the filters; More; the log picker; Copy for support', async () => {
    const tab = await openTab(port, { cookie });
    try {
      await tab.go('#log');
      await tab.waitFor("document.querySelectorAll('#log-rows tr[data-ref]').length === 100", 'the lines');
      // The words of the refusal page, typed as they are.
      await tab.type('#log-search', reference);
      await tab.key('Enter', 'Enter', 13);
      await tab.waitFor(`document.querySelectorAll('#log-rows tr[data-ref]').length === 1 && document.querySelector('#log-rows tr[data-ref]').dataset.ref === ${JSON.stringify(hostRef)}`, 'the line by its reference');
      assert.equal(await countOf(tab), '1 line');
      assert.deepEqual(await rowsOf(tab), [{ ref: hostRef, level: 'warn', area: 'GitHub', env: 'Host' }]);
      await tab.shot('server-log-found');
      await tab.evaluate("{ const s = document.getElementById('log-search'); s.value = ''; s.dispatchEvent(new Event('search')); }");
      await tab.waitFor("document.querySelectorAll('#log-rows tr[data-ref]').length === 100", 'all again');

      // The area: GitHub (the seeded pull failures and the two links); Sign-in has nothing yet.
      await pick(tab, 'log-area', 'github');
      await tab.waitFor("document.querySelectorAll('#log-rows tr[data-ref]').length === 28", 'GitHub only');
      assert.ok((await rowsOf(tab)).every((r) => r.area === 'GitHub'));
      assert.ok((await rowsOf(tab)).some((r) => r.env === 'Acme Clubacme'), 'an environment by its name, its address under it');
      await pick(tab, 'log-area', 'signin');
      await tab.waitFor("/^No line/.test(document.querySelector('#log-rows .sdk-table-empty')?.textContent || '')", 'the empty state');
      assert.equal(await tab.evaluate("document.querySelector('#log-rows .sdk-table-empty').textContent"), 'No line matches. Clear the search, or pick All for the level and the area.');
      assert.equal(await countOf(tab), '0 lines');
      assert.equal(await tab.evaluate("document.getElementById('log-copy').disabled"), true, 'nothing to copy');
      await tab.shot('server-log-empty');
      await pick(tab, 'log-area', '');

      // The level from the keyboard: All, then the arrow to Problems; the focus stays on the switch.
      await tab.waitFor("document.querySelectorAll('#log-rows tr[data-ref]').length === 100", 'all again');
      await tab.evaluate("document.querySelector('#log-level [aria-checked=true]').focus()");
      await tab.key('ArrowRight', 'ArrowRight', 39);
      await tab.waitFor("document.querySelector('#log-level [aria-checked=true]').dataset.level === 'problems' && !document.querySelector('#log-rows tr[data-level=info]') && document.querySelectorAll('#log-rows tr[data-ref]').length > 0", 'Problems');
      assert.equal(await tab.evaluate("document.activeElement.dataset.level"), 'problems', 'the focus on Problems');
      assert.equal(await tab.evaluate("[...document.querySelectorAll('#log-level [role=radio]')].filter((b) => b.tabIndex === 0).length"), 1, 'one Tab stop');
      await tab.key('ArrowRight', 'ArrowRight', 39);
      await tab.waitFor("document.querySelector('#log-level [aria-checked=true]').dataset.level === 'error' && [...document.querySelectorAll('#log-rows tr[data-ref]')].every((r) => r.dataset.level === 'error')", 'Errors');
      await tab.key('Home', 'Home', 36);
      await tab.waitFor("document.querySelector('#log-level [aria-checked=true]').dataset.level === '' && document.querySelectorAll('#log-rows tr[data-ref]').length === 100", 'All again');

      // More: the rest, then no More.
      await tab.evaluate("document.getElementById('log-more').click()");
      await tab.waitFor("document.querySelectorAll('#log-rows tr[data-ref]').length === 133 && document.getElementById('log-more').hidden", 'the rest');
      assert.equal(await countOf(tab), '133 lines'); // the 130 seeded, the two links' and the start's (step 6)
      const refs = (await rowsOf(tab)).map((r) => r.ref);
      assert.equal(new Set(refs).size, 133, 'no line twice');
      assert.ok(refs.includes('SEED22'), 'the oldest seeded line');
      assert.equal(await tab.evaluate("[...document.querySelectorAll('#log-rows .slog-repeat')].map((e) => e.textContent).join()"), 'And 3 more like it in the minute before', 'a folded repeat says how many');

      // The log picker: one environment, its line, no environment column.
      assert.deepEqual(await tab.evaluate("[...document.getElementById('log-which').options].map((o) => o.textContent)"), ['All logs', 'Host', 'Acme Club', 'Beta Lodge']);
      await pick(tab, 'log-which', 'acme');
      await tab.waitFor(`document.querySelectorAll('#log-rows tr[data-ref]').length === 1 && document.querySelector('#log-rows tr[data-ref]').dataset.ref === ${JSON.stringify(acmeLines[0].ref)}`, 'acme\'s line');
      assert.equal(await tab.evaluate("document.querySelector('#log-rows .slog-env-cell')"), null, 'no environment column for one log');
      assert.equal(await tab.evaluate("document.querySelector('#log-rows .slog-who-cell').textContent"), `${acmeLines[0].who}Owner`, 'the account key and the role, never a name');

      // Copy for support: what the clipboard is given.
      await tab.evaluate("window.__copied = []; navigator.clipboard.writeText = (t) => { window.__copied.push(t); return Promise.resolve(); };");
      await tab.evaluate("document.getElementById('log-copy').click()");
      await tab.waitFor("window.__copied.length === 1 && [...document.querySelectorAll('.sdk-toast')].some((t) => t.textContent.includes('Copied 1 line for support.'))", 'the copy and its toast');
      const copied = (await tab.evaluate('window.__copied[0]')).split('\n');
      assert.match(copied[0], /^.+ server log\. Log: Acme Club\. Level: All\. Area: All\. 1 line, newest first\. Copied \d{4}-\d\d-\d\dT[\d:.]+Z\.$/);
      assert.equal(copied[1], VIEW.copyLine(acmeLines[0]));
      assert.match(copied[1], new RegExp(`^${acmeLines[0].at.replace(/\./g, '\\.')} \\[acme\\] github warn ${acmeLines[0].ref}: `));
      await tab.shot('server-log-copied');
      await pick(tab, 'log-which', 'all');
      await tab.waitFor("document.querySelectorAll('#log-rows tr[data-ref]').length === 100", 'all again');
      await tab.evaluate("document.getElementById('log-copy').click()");
      await tab.waitFor('window.__copied.length === 2', 'the second copy');
      const all = await tab.evaluate('window.__copied[1]');
      assert.equal(all.split('\n').length, 101, 'the 100 shown and the first line');
      for (const secret of [SECRET_CODE, 'PlantedState', 'owner-password-1']) assert.ok(!all.includes(secret), `no ${secret} in the copy`);
      assert.ok(all.includes(hostRef), 'the refusal\'s line is in it');

      // A row's menu: Copy this line.
      await tab.evaluate(`document.querySelector('#log-rows tr[data-ref="${hostRef}"] [data-action=line-menu]').click()`);
      await tab.waitFor("document.querySelectorAll('[role=menuitem]').length > 0", 'the row menu');
      assert.deepEqual(await tab.evaluate("[...document.querySelectorAll('[role=menuitem]')].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim())"), ['Copy this line', 'Search for this reference']);
      await tab.shot('server-log-row-menu');
      await tab.evaluate("[...document.querySelectorAll('[role=menuitem]')].find((e) => e.textContent.trim() === 'Copy this line').click()");
      await tab.waitFor('window.__copied.length === 3', 'one line copied');
      assert.equal(await tab.evaluate('window.__copied[2]'), VIEW.copyLine((await call(port, 'GET', 'admin', '/api/host/server-log?log=host', undefined, { cookie })).json.entries.find((l) => l.ref === hostRef)));

      // A log that cannot be read: said in plain words.
      await tab.evaluate("{ const s = document.getElementById('log-which'); s.append(new Option('Gone', 'gone-away')); }");
      await pick(tab, 'log-which', 'gone-away');
      await tab.waitFor("!document.getElementById('log-error').hidden && document.getElementById('log-count').textContent === '0 lines'", 'the error');
      assert.equal(await tab.evaluate("document.getElementById('log-error').textContent"), 'The log could not be read: no such environment.');
      assert.equal(await tab.evaluate("document.querySelector('#log-rows .sdk-table-empty').textContent"), 'The log could not be read. Try Refresh.');
      await tab.shot('server-log-error');
      assert.deepEqual(tab.problems, []);
    } finally { await tab.close(); }
  });

  await test('signed out: the console\'s log route is closed', async () => {
    assert.equal((await call(port, 'GET', 'admin', '/api/host/server-log')).status, 401);
  });
} catch (err) {
  failed += 1;
  console.error(`check-server-log-page: ${err.stack || err.message}`);
} finally {
  if (browser) {
    const done = new Promise((r) => browser.child.once('exit', r));
    browser.child.kill('SIGTERM'); // this browser only
    await Promise.race([done, sleep(5000)]);
    try { fs.rmSync(browser.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* still closing */ }
  }
  if (child) await stopServer(child);
  fs.rmSync(dataDir, { recursive: true, force: true });
}

if (failed) { console.error(`check-server-log-page: FAILED (${failed} failed, ${n} passed)`); process.exit(1); }
say(`OK (${n} groups)`);
process.exit(0);
