#!/usr/bin/env node
/*
 * check-owner-key.mjs -- taking an owner away asks about the access key, and adding an uploaded module asks first.
 *   - A real server: PATCH /api/users/:key { role: 'member' } and DELETE /api/users/:key leave the key as it is unless told
 *     `replaceKey` (true in the body, ?replaceKey=1); told so, GET /api/settings has a new key and the old one no longer opens
 *     GET /api/pages/:path. The flag for anything but an owner leaving, or a value that is not one, is a 400 that changes nothing;
 *     a member sends neither.
 *   - In Chromium (skipped, said so, when there is none): the profile's Save (role to member) and Delete for an owner ask with
 *     Cancel, "replace key" and "keep key"; Cancel sends nothing; each answer does what it says; a member's Delete has no key
 *     question. Manage's Install asks before the zip is sent; Cancel sends nothing, Install sends it. At 390 no sideways scroll.
 * `--shots=<dir>` writes a picture of each dialog at 1280 and 390, light and dark. No network beyond localhost, no LiveKit.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { findBrowser, launch, freePort, sleep } from './shots.mjs';
import { stopBrowser } from './browser-launch.mjs';
import { pageWaiter } from './lib/page-wait.mjs';
import { plainData } from './lib/plain-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shotsArg = process.argv.find((a) => a.startsWith('--shots='));
const SHOTS = shotsArg ? path.resolve(shotsArg.slice('--shots='.length)) : '';
let n = 0;
let failed = 0;
const test = async (name, fn) => {
  try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`FAIL ${name}\n${err.stack || err}`); }
};

const port = Number(process.env.CHECK_PORT) || await freePort();
const base = `http://localhost:${port}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-owner-key-'));
plainData(dataDir);
const PW = 'testpass1234';
let log = '';
const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
  cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
  env: { PATH: process.env.PATH, HOME: process.env.HOME, PORT: String(port), DATA_DIR: dataDir, TZ: 'UTC', ADMIN_PASSWORD: PW, LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'devsecretdevsecret' },
});
child.stdout.on('data', (d) => { log += d; });
child.stderr.on('data', (d) => { log += d; });

const call = async (method, url, { body, cookie, key } = {}) => {
  const res = await fetch(base + url, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...(key ? { 'x-stream-key': key } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, json, text, cookie: res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') };
};

let browser = null;
try {
  for (let i = 0; !/listening on :/.test(log); i += 1) {
    if (i > 200 || child.exitCode !== null) throw new Error(`the server did not start:\n${log}`);
    await sleep(100);
  }
  const signIn = async (login, password) => { const r = await call('POST', '/api/login', { body: { login, password } }); assert.equal(r.status, 200, r.text); return r.cookie; };
  const admin = await signIn('admin', PW);
  let made = 0;
  const person = async (role, displayName) => {
    made += 1;
    const r = await call('POST', '/api/users', { cookie: admin, body: { login: `p${made}`, displayName, role, password: PW } });
    assert.equal(r.status, 201, r.text);
    return r.json.user;
  };
  const keyNow = async () => (await call('GET', '/api/settings', { cookie: admin })).json.streamKey;
  const opens = async (key) => (await call('GET', '/api/pages/none', { key })).status; // 404 no such page with a good key, 401 or 403 without
  const roleOf = async (u) => (await call('GET', `/api/users/${u.key}`, { cookie: admin })).json.user?.role;
  const refused = async (res, error) => { const r = await res; assert.deepEqual([r.status, r.json.error], [400, error]); };
  const ONLY_OWNER = 'replaceKey is only for taking an owner away.';

  await test('the key stays when nothing is said, or it is said to', async () => {
    const before = await keyNow();
    const [a, b, c, d] = [await person('owner', 'A'), await person('owner', 'B'), await person('owner', 'C'), await person('owner', 'D')];
    assert.equal((await call('PATCH', `/api/users/${a.key}`, { cookie: admin, body: { role: 'member' } })).json.user.role, 'member');
    assert.equal((await call('PATCH', `/api/users/${b.key}`, { cookie: admin, body: { role: 'member', replaceKey: false } })).status, 200);
    assert.equal((await call('DELETE', `/api/users/${c.key}`, { cookie: admin })).status, 200);
    assert.equal((await call('DELETE', `/api/users/${d.key}?replaceKey=0`, { cookie: admin })).status, 200);
    assert.equal(await keyNow(), before);
  });
  await test('told to, both ways replace it and the old key opens nothing', async () => {
    for (const way of ['PATCH', 'DELETE']) {
      const before = await keyNow();
      assert.equal(await opens(before), 404, 'the key works first');
      const u = await person('owner', way);
      const r = way === 'PATCH' ? await call('PATCH', `/api/users/${u.key}`, { cookie: admin, body: { role: 'member', replaceKey: true } }) : await call('DELETE', `/api/users/${u.key}?replaceKey=1`, { cookie: admin });
      assert.equal(r.status, 200, r.text);
      const after = await keyNow();
      assert.notEqual(after, before, way);
      assert.ok([401, 403].includes(await opens(before)), `${way}: the old key is refused`);
      assert.equal(await opens(after), 404, `${way}: the new key works`);
    }
  });
  await test('anything else is refused and changes nothing', async () => {
    const before = await keyNow();
    const owner = await person('owner', 'Stays');
    const member = await person('member', 'Member');
    const at = `/api/users/${owner.key}`;
    await refused(call('PATCH', at, { cookie: admin, body: { displayName: 'Changed', replaceKey: true } }), ONLY_OWNER);
    await refused(call('PATCH', at, { cookie: admin, body: { role: 'owner', replaceKey: true } }), ONLY_OWNER);
    await refused(call('PATCH', at, { cookie: admin, body: { role: 'member', replaceKey: 'yes' } }), 'replaceKey is true or false.');
    await refused(call('PATCH', `/api/users/${member.key}`, { cookie: admin, body: { role: 'member', replaceKey: true } }), ONLY_OWNER);
    await refused(call('DELETE', `${at}?replaceKey=yes`, { cookie: admin }), 'replaceKey is 1 or 0.');
    await refused(call('DELETE', `/api/users/${member.key}?replaceKey=1`, { cookie: admin }), ONLY_OWNER);
    await refused(call('PATCH', at, { cookie: admin, body: { role: 'nothing', replaceKey: true } }), 'role must be owner or member');
    const mine = await signIn(member.login, PW);
    assert.equal((await call('PATCH', at, { cookie: mine, body: { role: 'member', replaceKey: true } })).status, 403);
    assert.equal((await call('DELETE', `${at}?replaceKey=1`, { cookie: mine })).status, 403);
    const still = (await call('GET', at, { cookie: admin })).json.user;
    assert.deepEqual([still.role, still.displayName, await roleOf(member), await keyNow()], ['owner', 'Stays', 'member', before]);
  });

  const bin = findBrowser();
  if (!bin) console.log('check-owner-key: the page part SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass.');
  else {
    browser = await launch(bin);
    const openTab = async (url, { width = 1280, mode = 'light' } = {}) => {
      const { browserContextId } = await browser.cdp.send('Target.createBrowserContext');
      const { targetId } = await browser.cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId } = await browser.cdp.send('Target.attachToTarget', { targetId, flatten: true });
      const s = (m, p) => browser.cdp.send(m, p, sessionId);
      const sent = [];
      browser.cdp.listeners.push((m) => {
        if (m.sessionId === sessionId && m.method === 'Network.requestWillBeSent' && !['GET', 'HEAD'].includes(m.params.request.method)) sent.push(`${m.params.request.method} ${m.params.request.url.replace(base, '')}`);
      });
      await s('Page.enable'); await s('Runtime.enable'); await s('Network.enable');
      const eq = admin.indexOf('=');
      await s('Network.setCookie', { name: admin.slice(0, eq), value: admin.slice(eq + 1).split(';')[0], url: base });
      await s('Emulation.setDeviceMetricsOverride', { width, height: width <= 640 ? 844 : 800, deviceScaleFactor: 1, mobile: width <= 640 });
      await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: mode }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
      await s('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('app.themeMode', ${JSON.stringify(mode)}); } catch (e) {}` });
      const evaluate = async (expression) => {
        const r = await s('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      };
      const waitFor = pageWaiter(evaluate);
      await s('Page.navigate', { url: base + url });
      const dialog = async () => {
        await waitFor(`Boolean(document.querySelector('dialog.sdk-dialog-confirm[open]'))`, 'the question');
        return evaluate(`(() => { const d = document.querySelector('dialog.sdk-dialog-confirm[open]'); return { title: d.querySelector('h2').textContent, text: d.querySelector('.sdk-dialog-body').textContent, buttons: [...d.querySelectorAll('.sdk-dialog-foot button')].map((b) => b.textContent), focus: document.activeElement.textContent, wide: document.documentElement.scrollWidth > innerWidth + 1 }; })()`);
      };
      const press = async (words) => {
        await evaluate(`[...document.querySelectorAll('dialog.sdk-dialog-confirm[open] .sdk-dialog-foot button')].find((b) => b.textContent === ${JSON.stringify(words)}).click()`);
        await waitFor(`!document.querySelector('dialog.sdk-dialog-confirm[open]')`, 'the question to close');
      };
      const shot = async (name) => {
        if (!SHOTS) return;
        await evaluate(`((m) => { window.appTheme?.mode?.(m); document.documentElement.dataset.themeMode = m; document.documentElement.dataset.modeShown = m; })(${JSON.stringify(mode)})`);
        fs.mkdirSync(SHOTS, { recursive: true });
        await sleep(400);
        fs.writeFileSync(path.join(SHOTS, `${name}-${width}-${mode}.png`), Buffer.from((await s('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
      };
      const close = () => browser.cdp.send('Target.closeTarget', { targetId }).catch(() => {});
      return { evaluate, waitFor, dialog, press, shot, sent, close };
    };
    const profile = async (u, size) => {
      const t = await openTab(`/profile/${u.key}`, size);
      await t.waitFor(`document.getElementById('e-name')?.value === ${JSON.stringify(u.displayName)}`, 'the profile');
      return t;
    };
    const demote = (t) => t.evaluate(`(() => { const r = document.getElementById('e-role'); r.value = 'member'; r.dispatchEvent(new Event('change', { bubbles: true })); document.getElementById('account-save').click(); })()`);
    const remove = (t) => t.evaluate(`document.getElementById('delete-btn').click()`);
    const pick = (t) => t.evaluate(`(() => { const d = new DataTransfer(); d.items.add(new File(['not a zip'], 'module.zip', { type: 'application/zip' })); document.getElementById('module-file').files = d.files; document.getElementById('module-install').click(); })()`);
    const manage = async (size) => {
      const t = await openTab('/admin#modules', size);
      await t.waitFor(`Boolean(document.querySelector('.module-card, [data-bundled-action]'))`, 'the modules');
      return t;
    };
    const ours = (t) => t.sent.filter((x) => /^(PATCH|DELETE) \/api\/users\/|^POST \/api\/modules$/.test(x));

    await test('page: an owner made a member asks each time, and does what is answered', async () => {
      const u = await person('owner', 'Ana Vale');
      const t = await profile(u);
      const before = await keyNow();
      await demote(t);
      const asked = await t.dialog();
      assert.equal(asked.title, 'Stop Ana Vale being an owner?');
      assert.match(asked.text, /OBS links and the Studio app stop working until you copy the new links\./);
      assert.deepEqual([asked.buttons, asked.focus], [['Cancel', 'Change and replace key', 'Change, keep key'], 'Cancel']);
      await t.press('Cancel');
      await sleep(300);
      assert.deepEqual(ours(t), [], 'Cancel sends nothing');
      await demote(t);
      await t.dialog();
      await t.press('Change, keep key');
      await t.waitFor(`document.getElementById('account-status').textContent === 'saved'`, 'saved');
      assert.deepEqual([await roleOf(u), await keyNow()], ['member', before]);
      await call('PATCH', `/api/users/${u.key}`, { cookie: admin, body: { role: 'owner' } });
      const again = await profile(u);
      await demote(again);
      await again.dialog();
      await again.press('Change and replace key');
      await again.waitFor(`document.getElementById('account-status').textContent === 'saved'`, 'saved');
      assert.equal(await roleOf(u), 'member');
      assert.notEqual(await keyNow(), before);
      await t.close(); await again.close();
    });
    await test('page: deleting an owner asks too; deleting a member has no key question', async () => {
      for (const [words, same] of [['Delete, keep key', true], ['Delete and replace key', false]]) {
        const u = await person('owner', 'Ben Hale');
        const before = await keyNow();
        const t = await profile(u);
        await remove(t);
        assert.deepEqual((await t.dialog()).buttons, ['Cancel', 'Delete and replace key', 'Delete, keep key']);
        await t.press(words);
        await t.waitFor(`location.pathname === '/admin'`, 'Manage');
        assert.equal((await call('GET', `/api/users/${u.key}`, { cookie: admin })).status, 404);
        assert.equal((await keyNow()) === before, same, words);
        await t.close();
      }
      const t = await profile(await person('member', 'Cy Moss'));
      await remove(t);
      const asked = await t.dialog();
      assert.deepEqual(asked.buttons, ['Cancel', 'Delete']);
      assert.doesNotMatch(asked.text, /access key/);
      await t.close();
    });
    await test('page: an uploaded module is asked about before it is sent', async () => {
      const t = await manage();
      await pick(t);
      const asked = await t.dialog();
      assert.equal(asked.title, 'Install this module?');
      assert.match(asked.text, /can send data outside this environment, through links or direct connections \(WebRTC\)/);
      assert.deepEqual([asked.buttons, asked.focus], [['Cancel', 'Install'], 'Cancel']);
      await t.press('Cancel');
      await sleep(300);
      assert.deepEqual(ours(t), [], 'Cancel sends nothing');
      await pick(t);
      await t.dialog();
      await t.press('Install');
      await t.waitFor(`!['', 'installing...'].includes(document.getElementById('modules-status').textContent)`, 'the answer');
      assert.deepEqual(ours(t), ['POST /api/modules']);
      await t.close();
    });
    await test('page: each question fits a phone and a desktop, light and dark', async () => {
      const u = await person('owner', 'Ana Vale');
      for (const width of [1280, 390]) for (const mode of ['light', 'dark']) {
        for (const [name, open, ask] of [['owner-change', () => profile(u, { width, mode }), demote], ['owner-delete', () => profile(u, { width, mode }), remove], ['module-install', () => manage({ width, mode }), pick]]) {
          const t = await open();
          await ask(t);
          assert.equal((await t.dialog()).wide, false, `${name} at ${width}: sideways scroll`);
          await t.shot(name);
          await t.close();
        }
      }
    });
  }
} catch (err) {
  failed += 1;
  console.error(err.stack || err);
} finally {
  if (browser) await stopBrowser(browser.child, browser.dir).catch(() => {});
  if (child.exitCode === null) { const gone = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM'); await gone; }
  fs.rmSync(dataDir, { recursive: true, force: true });
}
console.log(failed ? `check-owner-key: ${failed} failed, ${n} passed` : `check-owner-key: ${n} checks passed`);
process.exit(failed ? 1 : 0);
