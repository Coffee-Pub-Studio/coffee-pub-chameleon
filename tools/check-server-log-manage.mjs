#!/usr/bin/env node
/*
 * check-server-log-manage.mjs -- an owner's Log tab in Manage (documentation/plans/plan-server-log.md, step 4; section 9).
 *
 * In this process:
 *   - Manage has the Log tab after About (#subtabs, data-tab="log"), its section #tab-log with the hint in the environment's
 *     words and no host-only wording, 'log' among the tabs, and the list drawn by /server-log-view.js from /api/server-log
 *     with the page's word() and a person's name (whoName), without the log picker.
 * Live, against a throwaway host (BASE_DOMAIN=localhost, tools/host-console-seed.mjs) with two environments, acme (its owner and
 * a member, Mia Member) and beta (its owner), in headless Chromium (tools/shots.mjs):
 *   - refusals make lines: acme's owner and member each ask for a GitHub link with no app (409), and acme's owner comes back with
 *     a link that is unknown (a refusal page with "Reference: XXXXXX"); beta's owner does the same in beta;
 *   - at 1280 and 390, light and dark: the owner opens /admin#log; the tab is chosen, titled Log, its hint in plain words, the
 *     list shows acme's lines only (no environment column, no log picker, never beta's), no sideways scroll, the table in its
 *     own scrolling box, at 390 every control in the tab a 44px target and Log in the header's menu (opening the tab);
 *   - the refusal page's "Reference: XXXXXX", typed as it is into the search, finds exactly that line; a person shows by their
 *     name with the role and the account key under it (Mia Member, "Member, <key>"); the Problems level, the area's empty
 *     state; Copy for support copies the line in the console's format; a row's menu has Copy this line;
 *   - opened by its button from another tab, the Log tab reads the lines; Refresh reads a new line;
 *   - a member never sees it: /admin answers "Owners only." (no Log tab drawn) and GET /api/server-log answers 403 with "Only owners can
 *     read the server log."; signed out it is 401.
 * `--shots=<dir>` also writes a picture of each width and mode (manage-log-<width>-<mode>.png) and of a found line.
 * With no Chromium the live part says SKIPPED (not a pass).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { findBrowser, launch, freePort, sleep } from './shots.mjs';
import { startServer, stopServer, hostCookie, call } from './host-console-seed.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VIEW = await import(`data:text/javascript;base64,${fs.readFileSync(path.join(ROOT, 'public', 'server-log-view.js')).toString('base64')}`);
const shotsArg = process.argv.find((a) => a.startsWith('--shots='));
const SHOTS = shotsArg ? path.resolve(shotsArg.slice('--shots='.length)) : '';
const say = (...a) => console.log('check-server-log-manage:', ...a);
let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`check-server-log-manage: ${name}: ${err.stack || err.message}`); }
};

// --- in this process -----------------------------------------------------------------------------------------------------------
await test('Manage has the Log tab', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'admin.html'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'public', 'admin.js'), 'utf8');
  const tabs = [...(/<nav class="subtabs" id="subtabs">([\s\S]*?)<\/nav>/.exec(html) || [])[1].matchAll(/data-tab="([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(tabs.slice(-2), ['about', 'log'], 'Log is the last tab, after About');
  assert.match(html, /<button class="subtab" data-tab="log" type="button" data-icon="list-ul">Log<\/button>/);
  const section = (/<section class="tab-stack" id="tab-log" hidden>[\s\S]*?<\/section>/.exec(html) || [''])[0];
  assert.ok(section, 'the #tab-log section');
  assert.match(section, /<h2 id="log-title">Log<\/h2>/);
  assert.match(section, /<p class="hint" id="log-hint" data-fill>What went wrong on this server for your \{environment\}: [^<]*Lines are kept 30 days\./);
  assert.doesNotMatch(section, /host admin|every environment|never names/i, 'no host-only wording');
  assert.match(section, /<div id="server-log"><\/div>/);
  assert.match(js, /const TABS = \[[^\]]*'about', 'log'\]/);
  assert.match(js, /from '\/server-log-view\.js'/);
  const mount = (/mountServerLog\(\$\('server-log'\), \{[\s\S]*?\n {4}\}\);/.exec(js) || [''])[0];
  assert.match(mount, /url: '\/api\/server-log'/);
  assert.match(mount, /\bword,/, 'the environment\'s words');
  assert.match(mount, /whoName:/, 'a person by their name');
  assert.doesNotMatch(mount, /\blogs:/, 'no log picker');
  assert.match(js, /if \(tab === 'log'\) showLog\(\);/);
});

// --- live --------------------------------------------------------------------------------------------------------------------
const bin = findBrowser();
if (!bin) {
  say(`the live part SKIPPED: no Chromium found (set CHROME_PATH). This is not a pass. ${n} groups in this process.`);
  process.exit(failed ? 1 : 0);
}

let browser = null;
async function openTab(port, { width = 1280, mode = 'dark', cookies = [], host = 'acme' } = {}) {
  const { browserContextId } = await browser.cdp.send('Target.createBrowserContext');
  const { targetId } = await browser.cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await browser.cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => browser.cdp.send(m, p, sessionId);
  const problems = [];
  const listener = (m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Runtime.exceptionThrown') problems.push(`exception: ${m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text}`);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push(`console.error: ${m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300)}`);
    if (m.method === 'Network.responseReceived') {
      const u = new URL(m.params.response.url);
      if (m.params.response.status >= 400 && u.pathname.startsWith('/api/')) problems.push(`HTTP ${m.params.response.status} from ${u.pathname}`);
    }
  };
  browser.cdp.listeners.push(listener);
  await s('Page.enable');
  await s('Runtime.enable');
  await s('Network.enable');
  await s('Emulation.setDeviceMetricsOverride', { width, height: width <= 640 ? 844 : 900, deviceScaleFactor: 1, mobile: width <= 640 });
  await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: mode }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
  await s('Emulation.setFocusEmulationEnabled', { enabled: true });
  // The mode as a person's pick sets it (theme-head.js reads it before the first paint).
  await s('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('app.themeMode', ${JSON.stringify(mode)}); } catch {}` });
  for (const c of cookies) { const at = c.indexOf('='); await s('Network.setCookie', { name: c.slice(0, at), value: c.slice(at + 1), domain: `${host}.localhost`, path: '/' }); }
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
  const go = (urlPath) => s('Page.navigate', { url: `http://${host}.localhost:${port}${urlPath}` });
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
  // As the console's check measures its section: no sideways scroll, the table in its own scrolling box, and at 640 and under
  // every control in the tab a 44px target (or a 44px hit area past its box).
  const layoutProblems = () => evaluate(`(() => {
    const out = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > doc.clientWidth + 1) out.push('sideways scroll: ' + doc.scrollWidth + ' > ' + doc.clientWidth);
    for (const t of document.querySelectorAll('#tab-log table')) {
      const wrap = t.closest('.sdk-table-wrap');
      if (!wrap || getComputedStyle(wrap).overflowX !== 'auto') out.push('a table outside a scrolling box');
    }
    const box = document.getElementById('tab-log').getBoundingClientRect();
    if (box.left < -0.5 || box.right > innerWidth + 0.5) out.push('the tab is wider than the page: ' + Math.round(box.left) + '..' + Math.round(box.right));
    if (innerWidth <= 640) {
      for (const el of document.querySelectorAll('#tab-log button, #tab-log input, #tab-log select')) {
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

const rowsOf = (tab) => tab.evaluate("[...document.querySelectorAll('#log-rows tr[data-ref]')].map((r) => ({ ref: r.dataset.ref, level: r.dataset.level, area: r.querySelector('.slog-area-cell').textContent, who: r.querySelector('.slog-who-cell').textContent }))");
const countOf = (tab) => tab.evaluate("document.getElementById('log-count').textContent");
const pick = (tab, id, value) => tab.evaluate(`{ const s = document.getElementById(${JSON.stringify(id)}); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change')); }`);
const manageReady = "document.readyState === 'complete' && !document.getElementById('tab-log').hidden && document.querySelector('#subtabs .subtab[data-tab=log]')?.classList.contains('active')";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-server-log-manage-'));
let child = null;
try {
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const port = await freePort();
  child = await startServer(dataDir, port);
  const cookie = await hostCookie(port);
  for (const [slug, name] of [['acme', 'Acme Club'], ['beta', 'Beta Lodge']]) {
    const made = await call(port, 'POST', 'admin', '/api/host/environments', { slug, name, owner: { login: 'owner', password: 'owner-password-1' } }, { cookie });
    assert.equal(made.status, 201, made.text);
  }
  const signIn = async (host, login, password) => {
    const r = await call(port, 'POST', host, '/api/login', { login, password });
    assert.equal(r.status, 200, `${host} ${login}: ${r.text}`);
    return r.cookies;
  };
  const owner = await signIn('acme', 'owner', 'owner-password-1');
  const ownerMe = (await call(port, 'GET', 'acme', '/api/me', undefined, { cookie: owner.join('; ') })).json.user;
  const addMember = await call(port, 'POST', 'acme', '/api/users', { login: 'mia', displayName: 'Mia Member', role: 'member', password: 'member-password-1' }, { cookie: owner.join('; ') });
  assert.equal(addMember.status, 201, addMember.text);
  const memberKey = addMember.json.user.key;
  const member = await signIn('acme', 'mia', 'member-password-1');
  const betaOwner = await signIn('beta', 'owner', 'owner-password-1');

  // The refusals: a GitHub link with no app, from the owner and the member; an unknown link back, from the owner. And beta's own.
  for (const [host, who] of [['acme', owner], ['acme', member], ['beta', betaOwner]]) {
    const r = await call(port, 'POST', host, '/api/me/github', {}, { cookie: who.join('; ') });
    assert.equal(r.status, 409, r.text);
  }
  const back = await call(port, 'GET', 'acme', '/api/me/github/back?link=nosuchlink&done=nosuchdone', undefined, { accept: 'text/html', cookie: owner.join('; ') });
  assert.equal(back.status, 400, back.text);
  const reference = (/<p>(Reference: [23456789A-HJ-NP-Z]{6})<\/p>/.exec(back.text) || [])[1];
  assert.ok(reference, `the refusal page names its line: ${back.text.slice(0, 300)}`);
  const ref = reference.slice('Reference: '.length);
  const betaBack = await call(port, 'GET', 'beta', '/api/me/github/back?link=nosuchlink&done=nosuchdone', undefined, { accept: 'text/html', cookie: betaOwner.join('; ') });
  const betaRef = ((/<p>Reference: ([23456789A-HJ-NP-Z]{6})<\/p>/.exec(betaBack.text) || [])[1]);
  assert.ok(betaRef, 'beta\'s refusal names its line');
  const acmeLines = (await call(port, 'GET', 'acme', '/api/server-log', undefined, { cookie: owner.join('; ') })).json.entries;
  assert.ok(acmeLines.length >= 3, `acme has its lines: ${acmeLines.length}`);
  assert.ok(acmeLines.some((l) => l.ref === ref), 'the refusal\'s line is in acme\'s log');
  assert.ok(!acmeLines.some((l) => l.ref === betaRef), 'never beta\'s');

  browser = await launch(bin);

  for (const mode of ['light', 'dark']) {
    for (const width of [1280, 390]) {
      await test(`${width} ${mode}: the owner's Log tab, the layout`, async () => {
        // The mode as the owner's own pick (kept on the account, which the page follows once it knows who is signed in).
        assert.equal((await call(port, 'PATCH', 'acme', '/api/me', { themeMode: mode }, { cookie: owner.join('; ') })).status, 200);
        const tab = await openTab(port, { width, mode, cookies: owner });
        try {
          await tab.go('/admin#log');
          await tab.waitFor(manageReady, 'the Log tab');
          await tab.waitFor(`document.querySelectorAll('#log-rows tr[data-ref]').length === ${acmeLines.length}`, 'acme\'s lines');
          assert.equal(await tab.evaluate("document.documentElement.dataset.themeMode"), mode);
          assert.equal(await tab.evaluate("document.getElementById('log-title').textContent"), 'Log');
          assert.equal(await tab.evaluate("document.querySelector('#subtabs .subtab[data-tab=log]').textContent.trim()"), 'Log');
          assert.match(await tab.evaluate("document.getElementById('log-hint').textContent"), /^What went wrong on this server for your environment: refusals, failures, and each step of a GitHub link\. Lines are kept 30 days\./);
          assert.equal(await tab.evaluate("document.getElementById('log-which')"), null, 'no log picker');
          assert.equal(await tab.evaluate("document.querySelector('#log-rows .slog-env-cell')"), null, 'no environment column');
          assert.equal(await countOf(tab), `${acmeLines.length} lines`);
          const refs = (await rowsOf(tab)).map((r) => r.ref);
          assert.ok(refs.includes(ref) && !refs.includes(betaRef), 'acme\'s lines, never beta\'s');
          assert.equal(await tab.evaluate('location.hash'), '#log');
          await sleep(300);
          assert.deepEqual(await tab.layoutProblems(), []);
          if (width <= 640) assert.equal(await tab.evaluate("(() => { const w = document.querySelector('#log-list').closest('.sdk-table-wrap'); return w.scrollWidth > w.clientWidth; })()"), true, 'the table scrolls inside its box');
          await tab.shot(`manage-log-${width}-${mode}`);
          if (width <= 640 && mode === 'light') {
            // On a phone the tabs are in the header's menu (page-tabs.js, the nav registry): Log is there and opens the tab.
            await tab.evaluate("location.hash = 'about'");
            await tab.waitFor("!document.getElementById('tab-about').hidden", 'About');
            await tab.evaluate("document.getElementById('nav-toggle').click()");
            const entry = "[...document.querySelectorAll('button, a, [role=menuitem]')].find((e) => !e.closest('#subtabs') && e.getClientRects().length && [e.textContent.trim(), e.getAttribute('aria-label'), e.dataset.tip].includes('Log'))";
            await tab.waitFor(`!!${entry}`, 'Log in the header\'s menu').catch(async (e) => { await tab.shot('manage-log-390-menu-debug'); throw new Error(`${e.message}: ${await tab.evaluate("JSON.stringify([...document.querySelectorAll('header button, header a')].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim() + '|' + e.className))")}`); });
            await tab.shot('manage-log-390-menu');
            await tab.evaluate(`${entry}.click()`);
            await tab.waitFor(manageReady, 'the Log tab from the menu');
          }
        } finally { await tab.close(); }
      });
    }
  }

  await test('a reference from a refusal page finds its line; names; the filters; Copy for support; Refresh', async () => {
    const tab = await openTab(port, { cookies: owner, mode: 'dark' }); // the owner's own pick is dark by now (the last loop above)
    try {
      // By its button from another tab.
      await tab.go('/admin#about');
      await tab.waitFor("document.readyState === 'complete' && !document.getElementById('tab-about').hidden && !!document.querySelector('#credits-list .credit')", 'About');
      await tab.evaluate("document.querySelector('#subtabs .subtab[data-tab=log]').click()");
      await tab.waitFor(manageReady, 'the Log tab by its button');
      await tab.waitFor(`document.querySelectorAll('#log-rows tr[data-ref]').length === ${acmeLines.length}`, 'the lines');

      // A person by their name, the role and the key under it.
      const rows = await rowsOf(tab);
      const mia = rows.find((r) => r.who.startsWith('Mia Member'));
      assert.ok(mia, `the member's line names her: ${JSON.stringify(rows.map((r) => r.who))}`);
      assert.equal(mia.who, `Mia MemberMember, ${memberKey}`);
      assert.ok(rows.some((r) => r.who === `${ownerMe.displayName}Owner, ${ownerMe.key}`), `the owner by name: ${JSON.stringify(rows.map((r) => r.who))}`);

      // The words of the refusal page, typed as they are.
      await tab.type('#log-search', reference);
      await tab.key('Enter', 'Enter', 13);
      await tab.waitFor(`document.querySelectorAll('#log-rows tr[data-ref]').length === 1 && document.querySelector('#log-rows tr[data-ref]').dataset.ref === ${JSON.stringify(ref)}`, 'the line by its reference');
      assert.equal(await countOf(tab), '1 line');
      assert.equal((await rowsOf(tab))[0].area, 'GitHub');
      await tab.shot('manage-log-found');

      // Copy for support: the line in the console's format; a row's menu has Copy this line.
      await tab.evaluate("window.__copied = []; navigator.clipboard.writeText = (t) => { window.__copied.push(t); return Promise.resolve(); };");
      await tab.evaluate("document.getElementById('log-copy').click()");
      await tab.waitFor("window.__copied.length === 1 && [...document.querySelectorAll('.sdk-toast')].some((t) => t.textContent.includes('Copied 1 line for support.'))", 'the copy and its toast');
      const copied = (await tab.evaluate('window.__copied[0]')).split('\n');
      assert.match(copied[0], new RegExp(`^.+ server log\\. Level: All\\. Area: All\\. Search: "${ref}"\\. 1 line, newest first\\. Copied `));
      assert.equal(copied[1], VIEW.copyLine(acmeLines.find((l) => l.ref === ref)));
      assert.doesNotMatch(copied[1], /^\S+ \[/, 'no environment in an owner\'s line');
      await tab.evaluate(`document.querySelector('#log-rows tr[data-ref="${ref}"] [data-action=line-menu]').click()`);
      await tab.waitFor("[...document.querySelectorAll('[role=menuitem]')].some((e) => e.getClientRects().length)", 'the row menu');
      assert.deepEqual(await tab.evaluate("[...document.querySelectorAll('[role=menuitem]')].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim())"), ['Copy this line', 'Search for this reference']);
      await tab.key('Escape', 'Escape', 27);
      await tab.evaluate("{ const s = document.getElementById('log-search'); s.value = ''; s.dispatchEvent(new Event('search')); }");
      await tab.waitFor(`document.querySelectorAll('#log-rows tr[data-ref]').length === ${acmeLines.length}`, 'all again');

      // The level and the area: Problems keeps the warnings; Sign-in has nothing here yet, said in plain words.
      await tab.evaluate("document.querySelector('#log-level [data-level=problems]').click()");
      await tab.waitFor("document.querySelector('#log-level [aria-checked=true]').dataset.level === 'problems' && document.querySelectorAll('#log-rows tr[data-ref]').length > 0 && !document.querySelector('#log-rows tr[data-level=info]')", 'Problems');
      await pick(tab, 'log-area', 'startup');
      await tab.waitFor("/^No line/.test(document.querySelector('#log-rows .sdk-table-empty')?.textContent || '')", 'the empty state');
      assert.equal(await tab.evaluate("document.getElementById('log-copy').disabled"), true, 'nothing to copy');
      await pick(tab, 'log-area', '');
      await tab.evaluate("document.querySelector('#log-level [data-level=\"\"]').click()");
      await tab.waitFor(`document.querySelectorAll('#log-rows tr[data-ref]').length === ${acmeLines.length}`, 'all again');

      // Refresh reads a line written since (a refusal of another kind: a repeat of the same one within a minute writes once).
      const back2 = await call(port, 'GET', 'acme', '/api/me/github/back?link=other&done=other', undefined, { accept: 'text/html', cookie: member.join('; ') });
      const ref2 = (/<p>Reference: ([23456789A-HJ-NP-Z]{6})<\/p>/.exec(back2.text) || [])[1];
      assert.ok(ref2, 'the member\'s refusal names its line');
      await tab.evaluate("document.getElementById('log-refresh').click()");
      await tab.waitFor(`!!document.querySelector('#log-rows tr[data-ref="${ref2}"]')`, 'the new line after Refresh');
      assert.deepEqual(tab.problems, []);
    } finally { await tab.close(); }
  });

  await test('a member never sees the Log tab, and the route refuses them', async () => {
    const r = await call(port, 'GET', 'acme', '/api/server-log', undefined, { cookie: member.join('; ') });
    assert.equal(r.status, 403);
    assert.equal(r.json.error, 'Only owners can read the server log.');
    assert.equal((await call(port, 'GET', 'acme', '/api/server-log')).status, 401, 'signed out');
    const tab = await openTab(port, { cookies: member });
    try {
      await tab.go('/admin#log');
      await tab.waitFor("document.readyState === 'complete' && document.body.innerText.trim().length > 0", 'the answer');
      assert.equal(await tab.evaluate("!!document.querySelector('#tab-log, [data-tab=log], #server-log')"), false, 'no Log tab drawn for a member');
      assert.match(await tab.evaluate('document.body.innerText'), /Owners only\./, 'Manage is refused');
      assert.equal(await tab.evaluate("document.body.innerText.includes('Reference')"), false);
    } finally { await tab.close(); }
  });
} catch (err) {
  failed += 1;
  console.error(`check-server-log-manage: ${err.stack || err.message}`);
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

if (failed) { console.error(`check-server-log-manage: FAILED (${failed} failed, ${n} passed)`); process.exit(1); }
say(`OK (${n} groups)`);
process.exit(0);
