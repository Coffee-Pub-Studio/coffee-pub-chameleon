#!/usr/bin/env node
/*
 * check-vault-drag.mjs -- a Vault file's row, card and thumbnail can be dragged onto another tool (plan-vault-drop.md, step 2), in a
 * real browser against a throwaway server (no LiveKit). What the drag hands the host is read where the module calls it: the first
 * objects.ptrStart carries the pointer { module: 'vault', kind: 'file', id, scope: 'space', space } and the file's name as the label (never
 * the bytes), then moves, then the end. A press that does not move is still a click (it opens the file, or ticks it when choosing). The
 * tick and the More button start no drag. A row whose file is gone from the list (removed, or no longer shared with the person) starts
 * none, and a file a member cannot see has no row at all. A touch press starts none either (the SDK ignores touch; the phone route is the
 * other tool's button). With no Chromium it says SKIPPED (set CHROME_PATH); that is not a pass. VAULT_SHOTS=<folder> keeps a picture.
 */
import { boot, stop, openVault, reporter, findBrowser, startBrowser, COUNT, until, shot, sleep } from './lib/privacy-lib.mjs';

const r = reporter('check-vault-drag');
const bin = findBrowser();
if (!bin) { console.log('check-vault-drag: SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); process.exit(0); }

// The page's own module host builds each module's SDK with window.createHost({ call, ... }); wrapping it records every drag call the
// module makes to the host, as it makes it.
const INIT = `(() => { window.__drag = []; let real; Object.defineProperty(window, 'createHost', { configurable: true, get() { return real; }, set(fn) { real = (o) => fn({ ...o, call: (m, p) => { if (/^objects\\.(ptr|drag)/.test(m)) window.__drag.push({ m, p: JSON.parse(JSON.stringify(p || {})) }); return o.call(m, p); } }); } }); })()`;
const calls = (tab) => tab.eval('window.__drag.slice()');
const reset = (tab) => tab.eval('(window.__drag.length = 0, true)');
// The label the host draws at the pointer while a drag is on (a fixed box on the page's body, above everything).
const GHOST = `(() => { const g = [...document.body.children].find((e) => e.tagName === 'DIV' && e.style.position === 'fixed' && e.style.pointerEvents === 'none' && e.style.zIndex === '2147483001'); return g ? g.textContent : null; })()`;

// A mouse drag from a point: press, move out past the few pixels it takes to start, keep moving, and (when `release`) let go.
async function pull(tab, from, { release = true, dx = 90, dy = 40 } = {}) {
  await tab.mouse('mouseMoved', from.x, from.y, { button: 'none', clickCount: 0 });
  await tab.mouse('mousePressed', from.x, from.y);
  for (let i = 1; i <= 6; i += 1) { await tab.mouse('mouseMoved', from.x + (dx * i) / 6, from.y + (dy * i) / 6, { buttons: 1, clickCount: 0 }); await sleep(45); }
  if (release) await tab.mouse('mouseReleased', from.x + dx, from.y + dy);
}
const centre = (rc) => ({ x: rc.x + rc.w / 2, y: rc.y + rc.h / 2 });
const starts = (list) => list.filter((c) => c.m === 'objects.ptrStart');

let env; let browser; let tab;
try {
  env = await boot('vault-drag');
  const shared = await env.file('lee', 'Hotel Roma booking.png');
  await env.file('lee', 'Lee only notes.png', 'only-me');
  const removable = await env.file('lee', 'Soon removed.png');
  browser = await startBrowser(bin);

  // Ben: a member of the trip. He sees the two files for everyone and nothing of Lee's private one.
  tab = await openVault(env, browser, 'ben', { init: INIT });
  await tab.waitFor('#module-frame >>> .vt-row');
  r.check((await tab.eval(COUNT('.vt-row'))) === 2, 'Ben has two rows (the private file has none)');
  r.check(await tab.eval(`typeof window.__drag === 'object'`), 'the recorder is in place');

  // 1. The list: a drag from a file's thumbnail.
  await reset(tab);
  await pull(tab, centre(await tab.rect('#module-frame >>> .vt-row .vt-thumb')), { release: false });
  let seen = await calls(tab);
  const begun = starts(seen);
  r.check(begun.length === 1, `one drag began (${begun.length})`);
  const want = { module: 'vault', kind: 'file', id: begun.length ? begun[0].p.ref.id : '', scope: 'space', space: env.trip };
  r.check(begun.length === 1 && JSON.stringify(begun[0].p.ref) === JSON.stringify(want), `it carries the file pointer and nothing else (${begun.length ? JSON.stringify(begun[0].p.ref) : 'no drag'})`);
  r.check(begun.length === 1 && [shared.id, removable.id].includes(begun[0].p.ref.id), 'the pointer names a file Ben can see');
  r.check(begun.length === 1 && !('summary' in begun[0].p && begun[0].p.summary) && Object.keys(begun[0].p).sort().join() === 'label,ref,x,y', `the call holds the pointer, the label and the place only (${begun.length ? Object.keys(begun[0].p) : ''})`);
  const label = begun.length ? begun[0].p.label : '';
  r.check(/\.png$/.test(label), `the label is the file's name (${label})`);
  r.check(seen.some((c) => c.m === 'objects.ptrMove'), 'the host is told where the pointer is as it moves');
  r.check((await tab.eval(GHOST)) === label.slice(0, 40), `the host draws the name at the pointer (${await tab.eval(GHOST)})`);
  await shot(tab, 'drag-list-1280');
  await tab.mouse('mouseReleased', 0, 0);
  await sleep(300);
  r.check((await tab.eval(GHOST)) === null, 'the label goes when the pointer is let go');
  r.check((await calls(tab)).some((c) => c.m === 'objects.dragEnd' || c.m === 'objects.ptrDrop'), 'the drag ended at the host');

  // 2. A press that does not move is still a click: it opens the file window.
  await reset(tab);
  await tab.click('#module-frame >>> .sdk-open');
  await tab.waitFor('.fv-win');
  r.check(starts(await calls(tab)).length === 0, 'a plain click on a name starts no drag');
  r.check(await tab.eval(`!!document.querySelector('.fv-win')`), 'it still opens the file');
  await tab.eval(`(() => { const w = document.querySelector('.fv-win'); const b = w && [...w.querySelectorAll('button')].find((x) => /close/i.test(x.getAttribute('aria-label') || x.title || '')); if (b) b.click(); return true; })()`);
  await tab.key('Escape').catch(() => {});
  await sleep(500);

  // 3. A drag that begins on the name does not open the file when it ends.
  await reset(tab);
  const winsBefore = await tab.eval(`document.querySelectorAll('.fv-win').length`);
  await pull(tab, centre(await tab.rect('#module-frame >>> .vt-row .sdk-open')));
  await sleep(400);
  r.check(starts(await calls(tab)).length === 1, 'a drag from a name starts a drag');
  r.check((await tab.eval(`document.querySelectorAll('.fv-win').length`)) === winsBefore, 'and its release is not a click: no file window opens');

  // 4. The More button starts no drag.
  await reset(tab);
  await pull(tab, centre(await tab.rect('#module-frame >>> .vt-row .menu-btn')));
  r.check(starts(await calls(tab)).length === 0, 'a press and move on More starts no drag');
  await tab.key('Escape').catch(() => {});
  await sleep(300);

  // 5. A row whose file is gone from the list starts no drag (a file removed, or no longer shared, a moment ago).
  await reset(tab);
  await tab.eval(`(() => { const row = document.querySelector('#module-frame').shadowRoot.querySelector('.vt-row'); row.dataset.id = 'gone-from-the-list'; return true; })()`);
  await pull(tab, centre(await tab.rect('#module-frame >>> .vt-row .vt-thumb')));
  r.check(starts(await calls(tab)).length === 0, 'a row whose file is not in the list is not draggable');

  // 6. A file removed by someone else leaves the list and cannot be dragged: its row is gone.
  await env.api('lee', 'DELETE', `/api/modules/vault/library/${removable.id}?space=${env.trip}`);
  const left = await until(tab, COUNT('.vt-row'), (v) => v === 1, 20000);
  r.check(left === 1, `a removed file's row goes (${left} left)`);

  // 7. The Grid: the card and its thumbnail.
  await tab.click('.mf-switch-btn', 'Grid');
  await until(tab, COUNT('.vt-card'), (v) => v === 1);
  await reset(tab);
  await pull(tab, centre(await tab.rect('#module-frame >>> .vt-card .vt-thumb')), { release: false });
  seen = starts(await calls(tab));
  r.check(seen.length === 1 && seen[0].p.ref.module === 'vault' && seen[0].p.ref.kind === 'file' && seen[0].p.ref.id === shared.id && seen[0].p.ref.scope === 'space' && seen[0].p.ref.space === env.trip, `a card's thumbnail drags the same pointer (${seen.length ? JSON.stringify(seen[0].p.ref) : 'no drag'})`);
  await shot(tab, 'drag-grid-1280');
  await tab.mouse('mouseReleased', 0, 0);
  await sleep(300);

  // 8. Choosing several: a click on a name ticks it, a drag from it does not change what is chosen, and the tick starts no drag.
  await tab.click('.mf-switch-btn', 'List');
  await until(tab, COUNT('.vt-row'), (v) => v === 1);
  await tab.click('button.mf-titlebar-btn[aria-label="Select"]');
  await tab.waitFor('#module-frame >>> .vt-tick');
  const ticked = () => tab.eval(`document.querySelector('#module-frame').shadowRoot.querySelectorAll('.vt-row[aria-selected="true"]').length`);
  await tab.click('#module-frame >>> .vt-row .sdk-open');
  r.check((await ticked()) === 1, 'while choosing, a click on a name still ticks the file');
  await tab.click('#module-frame >>> .vt-row .sdk-open');
  r.check((await ticked()) === 0, 'and unticks it');
  await reset(tab);
  await pull(tab, centre(await tab.rect('#module-frame >>> .vt-row .sdk-open')));
  r.check(starts(await calls(tab)).length === 1 && (await ticked()) === 0, 'a drag from a name while choosing drags the file and leaves the choice as it was');
  await reset(tab);
  await pull(tab, centre(await tab.rect('#module-frame >>> .vt-row .vt-tick')));
  r.check(starts(await calls(tab)).length === 0, 'the tick starts no drag');
  await stop(env, browser, tab);
  env = null; browser = null; tab = null;

  // 9. Touch: a finger that presses and moves starts no drag (the phone has the other tool's button instead), and the list still opens.
  env = await boot('vault-drag-touch');
  await env.file('lee', 'On a phone.png');
  browser = await startBrowser(bin);
  tab = await openVault(env, browser, 'ben', { size: 390, touch: true, init: INIT });
  await tab.waitFor('#module-frame >>> .vt-row');
  const at = centre(await tab.rect('#module-frame >>> .vt-row .vt-thumb'));
  const touch = (type, x, y) => tab.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }, tab.sid);
  await reset(tab);
  await touch('touchStart', at.x, at.y);
  for (let i = 1; i <= 6; i += 1) { await touch('touchMove', at.x + 12 * i, at.y + 4 * i); await sleep(45); }
  await touch('touchEnd', at.x + 72, at.y + 24);
  await sleep(300);
  r.check(starts(await calls(tab)).length === 0, 'a touch press and move starts no drag');
  await shot(tab, 'touch-390');
  await stop(env, browser, tab);
  env = null; browser = null; tab = null;
  r.done();
} catch (e) {
  console.error(e);
  await stop(env, browser, tab).catch(() => {});
  process.exit(1);
}
