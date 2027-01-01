#!/usr/bin/env node
/*
 * check-whiteboard-vault-live.mjs -- a picture of the Vault on the Whiteboard (plan-vault-drop.md, step 4), in a real browser against
 * a throwaway server (tools/shots.mjs; no LiveKit). The Vault and the Whiteboard sit side by side in a shared layout, so the drag is
 * the real one: a Vault row pressed, carried across the host's relay and let go over the board with the mouse.
 *   - a picture row dropped on the board becomes a picture block where it was let go, drawn from the Vault (a blob: address), stored
 *     as a pointer (`file`, no `upload`), and the Vault's row says it is used once; a refresh shows it again (saved and read back);
 *   - a PDF dropped on the board becomes a file card (plan-vault-drop.md, step 4b) where it was let go: the shared file chip with its
 *     name and size, stored as a pointer (`file`, no upload), the Vault's row says it is used once, a click on the chip opens the file
 *     window, a refresh shows it again, a removed file reads "File removed" on it, a card deleted drops its link and Ctrl Z brings it back;
 *   - "Add from the Vault" in the + opens the Vault's file chooser and a picked picture goes in the middle of what is in sight;
 *   - a file removed in the Vault reads "Picture not found" on its block (the existing missing look);
 *   - deleting the block drops the link (the Vault says it is used by nothing); Ctrl Z brings the block back and links it again;
 *   - 820 wide (a tablet, which drags nothing across): the + has the same "Add from the Vault"; a picture goes in, and so does a PDF, as a card. A phone is not given the board (check-whiteboard-strip-phone).
 * With no Chromium it says SKIPPED (set CHROME_PATH); that is not a pass. SHOTS_KEEP=<dir> keeps the pictures.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { startServer, stopServer, freePort, findBrowser, launch, Tab, sleep } = await import('../../../tools/shots.mjs');
const { PASSWORD } = await import('../../../tools/shots-seed.mjs');

const bin = findBrowser();
if (!bin) {
  console.log('check-whiteboard-vault-live: SKIPPED. No Chromium found (set CHROME_PATH, or install one: npx playwright install chromium). This is not a pass; nothing was measured.');
  process.exit(0);
}

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../..');
const fixture = (name) => fs.readFileSync(path.join(root, 'tools', 'fixtures', 'vault', name));
const KEEP = process.env.SHOTS_KEEP || '';
let failed = 0;
let passed = 0;
const check = (ok, what) => { if (ok) passed += 1; else { failed += 1; console.error(`FAIL ${what}`); } };
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-whiteboard-vault-live-'));
let server;
let browser;
const tabs = [];
try {
  const port = await freePort();
  server = await startServer(dataDir, port, 'first');
  let cookie = '';
  const call = async (method, url, body, type) => {
    const r = await fetch(server.base + url, { method, headers: { 'content-type': type || 'application/json', accept: 'application/json', cookie }, body: body === undefined ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body) });
    const set = r.headers.getSetCookie();
    if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
    let json = null; try { json = await r.json(); } catch { /* none */ }
    if (r.status >= 300) throw new Error(`${method} ${url}: ${r.status} ${JSON.stringify(json)}`);
    return json;
  };
  await call('POST', '/api/login', { login: 'admin', password: PASSWORD });
  for (const id of ['whiteboard', 'vault']) {
    await call('POST', `/api/modules/bundled/${id}/install`);
    await call('PATCH', `/api/modules/${id}`, { enabled: true, allSpaces: true });
  }
  const space = (await call('POST', '/api/spaces', { name: 'Lisbon' })).space.id;
  await call('POST', `/api/spaces/${space}/layouts`, { name: 'Work', shared: true, shape: 'two-equal', areas: ['vault', 'whiteboard'] });
  const put = async (name, file, type) => (await call('POST', `/api/modules/vault/library?space=${space}&name=${encodeURIComponent(name)}`, fixture(file), type)).file;
  const files = { png: await put('Harbour.png', 'pic.png', 'image/png'), jpg: await put('Room photo.jpg', 'photo.jpg', 'image/jpeg'), pdf: await put('Booking.pdf', 'plain.pdf', 'application/pdf') };
  const uses = async (f) => ((await call('GET', `/api/modules/vault/library?space=${space}`)).files || []).find((x) => x.id === f.id)?.uses;
  const stored = async () => ((await call('GET', `/api/modules/whiteboard/data?scope=space&space=${space}&prefix=block:`)).items || []).map((i) => i.value);
  browser = await launch(bin);

  const shoot = async (tab, name) => { if (!KEEP) return; fs.mkdirSync(KEEP, { recursive: true }); fs.writeFileSync(path.join(KEEP, `${name}.png`), await tab.shoot(false)); };
  const until = async (fn, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(150); } return false; };
  async function open(size) {
    const tab = new Tab(browser.cdp, {});
    tabs.push(tab);
    await tab.open(size, 'dark', true);
    for (const kv of cookie.split('; ')) { const i = kv.indexOf('='); await tab.cdp.send('Network.setCookie', { name: kv.slice(0, i), value: kv.slice(i + 1), url: server.base, httpOnly: true }, tab.sid); }
    await tab.cdp.send('Page.navigate', { url: `${server.base}/#join=${space}` }, tab.sid);
    await tab.waitFor('[data-layout-tab]');
    await sleep(1500);
    await reseed(tab);
    return tab;
  }
  // The tool freezes the page's clock and seeds Math.random the same way on every load, so a second page (or the same page after a
  // refresh) would make the same block ids and one block would replace another. Real pages never do; this gives each load its own.
  const reseed = (tab) => tab.eval(`(() => { let s = ${Math.floor(Math.random() * 2 ** 31) + 1}; Math.random = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; return true; })()`);
  const blocks = (tab) => tab.eval(`__all('[data-module-root=whiteboard] >>> .wb-block').map((e) => { const r = e.getBoundingClientRect(); const i = e.querySelector('img.wb-picture'); const c = e.querySelector('.wb-file-chips'); return { id: e.dataset.id, type: e.dataset.type, missing: e.dataset.missing === 'true', src: i ? i.src.slice(0, 5) : '', loaded: i ? i.naturalWidth > 0 : false, chip: c ? c.innerText.replace(/\\s+/g, ' ').trim() : '', cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; })`);
  const toasts = (tab) => tab.eval(`__all('[role=status], .toast, .sdk-toast').map((e) => e.innerText.replace(/\\s+/g, ' ').trim()).filter(Boolean).join(' | ')`);
  // Press a Vault row, carry it across the page and let go at (x, y): the host draws the drag and hands the drop to the board.
  async function drag(tab, name, x, y) {
    const r = await tab.rect('[data-module-root=vault] >>> .vt-row', name);
    const sx = r.x + 30;
    const sy = r.y + r.h / 2;
    await tab.mouse('mouseMoved', sx, sy, { button: 'none', clickCount: 0 });
    await tab.mouse('mousePressed', sx, sy);
    for (let i = 1; i <= 14; i += 1) { await tab.mouse('mouseMoved', sx + ((x - sx) * i) / 14, sy + ((y - sy) * i) / 14, { button: 'left', buttons: 1, clickCount: 0 }); await sleep(35); }
    // (The tool's clock is frozen, which the SDK's drag throttle reads, so only the first moves are relayed here and the board's "Drop to
    // add" overlay is not asserted; the drop itself is: the host takes the release's own place.)
    return { release: () => tab.mouse('mouseReleased', x, y) };
  }

  // A choice in a menu the host draws (role=menuitem), by its words.
  async function menuItem(tab, name) {
    const r = await tab.eval(`(() => { const e = [...document.querySelectorAll('[role=menuitem]')].find((x) => x.textContent.replace(/\\s+/g, ' ').trim().startsWith(${JSON.stringify(name)}) && x.getClientRects().length); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
    if (!r) throw new Error(`no menu choice "${name}"`);
    await tab.mouse('mouseMoved', r.x, r.y, { button: 'none', clickCount: 0 });
    await tab.mouse('mousePressed', r.x, r.y);
    await tab.mouse('mouseReleased', r.x, r.y);
  }
  // + , Add a picture, Add from the Vault, tick a file in the chooser, Pick.
  async function addFromVault(tab, name) {
    await tab.click('[aria-label="Add"]');
    await sleep(500);
    await menuItem(tab, 'Add a picture');
    await sleep(400);
    await menuItem(tab, 'Add from the Vault');
    await tab.waitFor('[role=listbox] [role=option]', name);
    await tab.click('[role=listbox] [role=option]', name);
    await sleep(300);
    const pick = await tab.eval(`(() => { const e = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Pick' && x.getClientRects().length); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
    if (!pick) throw new Error('the chooser has no Pick button');
    await tab.mouse('mouseMoved', pick.x, pick.y, { button: 'none', clickCount: 0 });
    await tab.mouse('mousePressed', pick.x, pick.y);
    await tab.mouse('mouseReleased', pick.x, pick.y);
  }

  // ---- 1280: the real drag ----
  const tab = await open(1280);
  await tab.click('[data-layout-tab]', 'Work');
  await tab.waitFor('[data-module-root=whiteboard] >>> #board');
  await tab.click('[data-module-root=whiteboard] >>> #boards .sdk-open'); // the page opens on the list of boards
  await tab.waitFor('[data-module-root=whiteboard] >>> #app[data-view="board"]');
  await tab.waitFor('[data-module-root=vault] >>> .vt-row', 'Harbour.png');
  await sleep(1200);
  const board = await tab.rect('[data-module-root=whiteboard] >>> #board');
  const at = { x: board.x + board.w * 0.5, y: board.y + board.h * 0.5 };

  {
    const d = await drag(tab, 'Harbour.png', at.x, at.y);
    await d.release();
    check(await until(async () => (await blocks(tab)).filter((b) => b.type === 'image').length === 1), 'a Vault picture dropped on the board becomes one picture block');
    const b = (await blocks(tab)).find((x) => x.type === 'image');
    check(b && b.src === 'blob:' && await until(async () => (await blocks(tab)).some((x) => x.loaded)), `it is drawn from the Vault (a blob: address that loaded; got ${b && b.src})`);
    check(b && Math.hypot(b.cx - at.x, b.cy - at.y) < 24, `it is centred where it was let go (block middle ${b && Math.round(b.cx)},${b && Math.round(b.cy)}; dropped at ${Math.round(at.x)},${Math.round(at.y)})`);
    check(await until(async () => (await stored()).some((v) => v.type === 'image' && v.file && v.file.module === 'vault' && v.file.id === files.png.id && v.upload === undefined)), 'it is stored as a pointer to the Vault file, with no upload');
    check(await until(async () => (await uses(files.png)) === 1), `the Vault says the file is used once (got ${await uses(files.png)})`);
    await shoot(tab, 'dropped-1280');
  }
  // A file that is not a picture: a file card where it was let go, the chip with its name, linked, opened by a click on the chip.
  {
    const to = { x: at.x + 160, y: at.y + 90 };
    const d = await drag(tab, 'Booking.pdf', to.x, to.y);
    await d.release();
    check(await until(async () => (await blocks(tab)).filter((b) => b.type === 'file').length === 1), 'a PDF dropped on the board becomes one file card');
    check(!/Only pictures can go here/.test(await toasts(tab)), 'and it is not refused');
    const card = async () => (await blocks(tab)).find((x) => x.type === 'file');
    check(await until(async () => /Booking\.pdf/.test((await card() || {}).chip || '')), `the card shows the file's name in the shared chip (got "${(await card() || {}).chip}")`);
    const b = await card();
    check(b && Math.hypot(b.cx - to.x, b.cy - to.y) < 24, `it is centred where it was let go (middle ${b && Math.round(b.cx)},${b && Math.round(b.cy)}; dropped at ${Math.round(to.x)},${Math.round(to.y)})`);
    check(await until(async () => (await stored()).some((v) => v.type === 'file' && v.file && v.file.module === 'vault' && v.file.id === files.pdf.id && v.upload === undefined && v.name === undefined)), 'it is stored as a pointer to the Vault file, with no upload and no name');
    check(await until(async () => (await uses(files.pdf)) === 1), `the Vault says the file is used once (got ${await uses(files.pdf)})`);
    await shoot(tab, 'card-1280');
    // A click on the chip opens the file in the file window.
    const chip = await tab.rect('[data-module-root=whiteboard] >>> .wb-file-chips .sdk-file-chip');
    await tab.mouse('mouseMoved', chip.x + chip.w / 2, chip.y + chip.h / 2, { button: 'none', clickCount: 0 });
    await tab.mouse('mousePressed', chip.x + chip.w / 2, chip.y + chip.h / 2);
    await tab.mouse('mouseReleased', chip.x + chip.w / 2, chip.y + chip.h / 2);
    check(await until(async () => tab.eval(`Boolean(document.querySelector('.fv-layer'))`), 6000), 'a click on the chip opens the file window');
    await shoot(tab, 'card-open-1280');
    await tab.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, tab.sid);
    await tab.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, tab.sid);
    await until(async () => tab.eval(`!document.querySelector('.fv-layer')`), 4000);
  }
  // A refresh: saved and read back.
  await tab.cdp.send('Page.reload', {}, tab.sid);
  await tab.waitFor('[data-layout-tab]');
  await sleep(1500); // as in open(): a click before the page has settled is lost
  await tab.click('[data-layout-tab]', 'Work');
  await tab.waitFor('[data-module-root=vault] >>> .vt-row', 'Harbour.png');
  await tab.waitFor('[data-module-root=whiteboard] >>> .wb-block');
  await tab.click('[data-module-root=whiteboard] >>> #boards .sdk-open'); // a reload opens on the list of boards again
  await tab.waitFor('[data-module-root=whiteboard] >>> #app[data-view="board"]');
  await reseed(tab);
  check(await until(async () => (await blocks(tab)).some((x) => x.type === 'image' && x.loaded)), 'after a refresh the Vault picture is on the board and drawn again');
  check(await until(async () => (await blocks(tab)).some((x) => x.type === 'file' && /Booking\.pdf/.test(x.chip))), 'after a refresh the file card is on the board and shows the name again');
  check((await uses(files.pdf)) === 1, 'and the file is still linked once (the refresh did not drop or double it)');
  // A removed file: the picture reads "Picture not found".
  await call('DELETE', `/api/modules/vault/library/${files.png.id}?space=${space}`);
  check(await until(async () => (await blocks(tab)).some((x) => x.type === 'image' && x.missing), 8000), 'a file removed in the Vault: its block shows the missing look (Picture not found)');
  await shoot(tab, 'removed-1280');
  check((await tab.eval(`(() => { const e = __q('[data-module-root=whiteboard] >>> .wb-type-image .wb-missing'); return e ? getComputedStyle(e).display + ' ' + e.textContent.trim() : ''; })()`)) === 'flex Picture not found', 'and it says "Picture not found"');
  // A removed file: the card reads "File removed" (the chip's own words); its link is the Vault's to forget.
  await call('DELETE', `/api/modules/vault/library/${files.pdf.id}?space=${space}`);
  check(await until(async () => (await blocks(tab)).some((x) => x.type === 'file' && /File removed/.test(x.chip)), 8000), 'a file removed in the Vault: its card reads "File removed"');
  await shoot(tab, 'card-removed-1280');
  // Add from the Vault in the +: the picker, a picked picture goes in the middle of what is in sight.
  {
    const was = new Set((await blocks(tab)).map((b) => b.id));
    await addFromVault(tab, 'Room photo.jpg');
    check(await until(async () => (await blocks(tab)).filter((b) => b.type === 'image' && !was.has(b.id)).length === 1), '"Add from the Vault" in the + puts the picked picture on the board');
    check(await until(async () => (await uses(files.jpg)) === 1), 'and the Vault says that file is used once');
    const b = (await blocks(tab)).find((x) => !was.has(x.id));
    check(Boolean(b) && Math.hypot(b.cx - (board.x + board.w / 2), b.cy - (board.y + board.h / 2)) < 60, `it is in the middle of what is in sight (${b && Math.round(b.cx)},${b && Math.round(b.cy)})`);
    await shoot(tab, 'added-1280');
  }
  // Delete a block: its link goes (the Vault's row says it is used by nothing); undo brings the block and the link back.
  {
    const hold = await put('Pier.png', 'pic.png', 'image/png');
    const d = await drag(tab, 'Pier.png', at.x - 100, at.y - 60);
    await d.release();
    check(await until(async () => (await uses(hold)) === 1), 'a second Vault picture dropped: used once');
    const near = (b) => Math.hypot(b.cx - (at.x - 100), b.cy - (at.y - 60));
    const mine = (await blocks(tab)).filter((x) => x.type === 'image' && !x.missing).sort((a, b) => near(a) - near(b))[0];
    await tab.mouse('mouseMoved', mine.cx, mine.cy, { button: 'none', clickCount: 0 });
    await tab.mouse('mousePressed', mine.cx, mine.cy);
    await tab.mouse('mouseReleased', mine.cx, mine.cy);
    await sleep(300);
    const key = async (k, code, modifiers = 0) => { const vk = k.length === 1 ? k.toUpperCase().charCodeAt(0) : { Delete: 46 }[k]; await tab.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, modifiers, windowsVirtualKeyCode: vk }, tab.sid); await tab.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, modifiers, windowsVirtualKeyCode: vk }, tab.sid); };
    await key('Delete', 'Delete');
    check(await until(async () => (await uses(hold)) === 0, 8000), `deleting the block drops the link (the Vault says it is used by nothing; got ${await uses(hold)})`);
    await key('z', 'KeyZ', 2);
    check(await until(async () => (await uses(hold)) === 1, 8000), 'undo brings the block back and links the file again');
    check(await until(async () => (await blocks(tab)).some((x) => x.type === 'image' && !x.missing && x.loaded)), 'and its picture is drawn again');
  }
  // A card deleted drops its link; undo brings the card and the link back.
  {
    const sheet = await put('Rooming list.pdf', 'plain.pdf', 'application/pdf');
    const spot = { x: at.x - 40, y: at.y + 120 };
    const d = await drag(tab, 'Rooming list.pdf', spot.x, spot.y);
    await d.release();
    check(await until(async () => (await uses(sheet)) === 1), 'a second PDF dropped: used once');
    await until(async () => (await blocks(tab)).some((x) => x.type === 'file' && /Rooming list/.test(x.chip)));
    const mine = (await blocks(tab)).find((x) => x.type === 'file' && /Rooming list/.test(x.chip));
    // A press on the card's edge (not the chip) picks it.
    const r = await tab.eval(`(() => { const e = [...__all('[data-module-root=whiteboard] >>> .wb-type-file')].find((x) => x.dataset.id === ${JSON.stringify(mine && mine.id)}); const b = e.getBoundingClientRect(); return { x: b.x + 4, y: b.y + b.height / 2 }; })()`);
    await tab.mouse('mouseMoved', r.x, r.y, { button: 'none', clickCount: 0 });
    await tab.mouse('mousePressed', r.x, r.y);
    await tab.mouse('mouseReleased', r.x, r.y);
    await sleep(300);
    const key = async (k, code, modifiers = 0) => { const vk = k.length === 1 ? k.toUpperCase().charCodeAt(0) : { Delete: 46 }[k]; await tab.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, modifiers, windowsVirtualKeyCode: vk }, tab.sid); await tab.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, modifiers, windowsVirtualKeyCode: vk }, tab.sid); };
    await key('Delete', 'Delete');
    check(await until(async () => (await uses(sheet)) === 0, 8000), `deleting the card drops the link (got ${await uses(sheet)})`);
    await key('z', 'KeyZ', 2);
    check(await until(async () => (await uses(sheet)) === 1, 8000), 'undo brings the card back and links the file again');
    check(await until(async () => (await blocks(tab)).some((x) => x.type === 'file' && /Rooming list/.test(x.chip))), 'and the card shows its file again');
  }

  // ---- 820 wide: the + has Add from the Vault (a narrow has no drag) ----
  {
    const narrow = await open(820);
    await narrow.click('[data-layout-tab=whiteboard]');
    await narrow.waitFor('[data-module-root=whiteboard] >>> #board');
    await narrow.click('[data-module-root=whiteboard] >>> #boards .sdk-open'); // the page opens on the list of boards
    await narrow.waitFor('[data-module-root=whiteboard] >>> #app[data-view="board"]');
    await until(async () => (await blocks(narrow)).length > 0);
    await sleep(1500);
    const before = (await blocks(narrow)).filter((b) => b.type === 'image').length;
    await addFromVault(narrow, 'Room photo.jpg');
    await sleep(1500);
    check(await until(async () => (await blocks(narrow)).filter((b) => b.type === 'image').length === before + 1), '820 wide: "Add from the Vault" in the + puts the picture on the board');
    check(await until(async () => (await blocks(narrow)).some((b) => b.type === 'image' && b.loaded)), '820 wide: and it is drawn');
    const cards = (await blocks(narrow)).filter((b) => b.type === 'file').length;
    await addFromVault(narrow, 'Rooming list.pdf');
    check(await until(async () => (await blocks(narrow)).filter((b) => b.type === 'file').length === cards + 1), '820 wide: "Add from the Vault" puts a PDF on the board as a file card');
    check(await until(async () => (await blocks(narrow)).some((b) => b.type === 'file' && /Rooming list/.test(b.chip))), '820 wide: and the card shows the file\'s name');
    const wide = await narrow.eval(`document.documentElement.scrollWidth <= window.innerWidth + 1`);
    check(wide, '820 wide: the page does not scroll sideways');
    await shoot(narrow, 'added-820');
  }
} catch (err) {
  failed += 1;
  console.error(`FAIL the check could not run: ${err.stack || err.message}`);
} finally {
  for (const t of tabs) await t.close().catch(() => {});
  if (browser) { try { browser.child.kill(); } catch { /* gone */ } }
  if (server) await stopServer(server);
  fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
if (failed) { console.error(`check-whiteboard-vault-live: ${failed} failed, ${passed} passed`); process.exit(1); }
console.log(`check-whiteboard-vault-live: OK, ${passed} cases`);
