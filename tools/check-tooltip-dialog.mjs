#!/usr/bin/env node
/*
 * check-tooltip-dialog.mjs -- the tooltip (public/tooltip.js) inside an open modal <dialog>, in real Chromium over the DevTools protocol.
 * A modal dialog is in the browser's top layer, above every z-index of the body, so a label kept in the body is drawn under it.
 * This fails when, hovering a control with data-tip:
 *   - inside a modal dialog, the label is not the topmost thing at its own centre (elementFromPoint);
 *   - the same inside a shadow root in a modal dialog;
 *   - moving to a second control in the dialog does not show its words, or the label does not stay on top;
 *   - moving straight from one control to the next inside one shadow root (a module's window), pointer glided in steps, does not
 *     change the label, or the label stays when the pointer goes away (over/out stop at a shadow root; tooltip.js follows pointermove);
 *   - after the dialog closes, the label is left in the closed dialog (it must go back to the body) or a control on the page
 *     under it no longer shows its label on top;
 *   - Tab moving between controls inside one shadow root (a module) does not show each control's label, or the label stays when
 *     Tab reaches a control with none (the document hears no focusin/focusout for moves inside a shadow root; tooltip.js listens
 *     on each shadow root it meets).
 * Skipped, and said so, when there is no Chromium (set CHROME_PATH). A skip is not a pass.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { waitFor } from './lib/wait.mjs';
import { findBrowser, launch, Tab, sleep } from './shots.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
let passed = 0;
const ok = (c, m) => { if (c) passed += 1; else failures.push(m); };
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/sdk/system.css"></head><body>
<button id="page" data-tip="On the page" style="position:fixed;left:20px;top:200px">Page</button>
<dialog id="dlg" style="width:420px;height:300px;padding:0">
<button id="a" data-tip="Close" style="position:absolute;left:200px;top:100px">A</button>
<button id="b" data-tip="Second" style="position:absolute;left:300px;top:100px">B</button>
<div id="host" style="position:absolute;left:100px;top:200px"></div></dialog>
<div id="khost" style="position:fixed;left:20px;top:300px"></div>
<script src="/tooltip.js"></script></body></html>`;

// The label's centre, the topmost element there, and whether that is the label (or inside it).
const PROBE = `(() => {
  const t = document.getElementById('sdk-tip');
  if (!t || !t.hasAttribute('data-show')) return { shown: false };
  const r = t.getBoundingClientRect();
  t.style.pointerEvents = 'auto'; // the label ignores the pointer; elementFromPoint must see it to say what is drawn on top
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  t.style.pointerEvents = '';
  return { shown: true, text: t.textContent, onTop: !!top && (top === t || t.contains(top)), parent: t.parentNode.nodeName };
})()`;


const bin = findBrowser();
let note = '';
if (!bin) note = ' (browser part SKIPPED: no Chromium found; set CHROME_PATH. This is not a pass)';
else {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/t.html') { res.setHeader('content-type', 'text/html'); res.end(PAGE); return; }
    const root = path.join(ROOT, 'public');
    const file = path.join(root, path.normalize(url.pathname).replace(/^(\.\.[/\\])+/, ''));
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; res.end(); return; }
    res.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const { cdp, child, dir } = await launch(bin);
  try {
    const tab = new Tab(cdp, {});
    await tab.open(1280, 'light');
    await cdp.send('Page.navigate', { url: `${base}/t.html` }, tab.sid);
    for (let i = 0; i < 100 && !(await tab.eval("document.readyState === 'complete'").catch(() => false)); i += 1) await sleep(100);
    const centre = (sel) => tab.eval(`(() => { const e = ${sel}; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const move = (p) => cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y }, tab.sid);
    const hover = async (sel) => {
      await move({ x: 5, y: 5 });
      await sleep(50);
      await move(await centre(sel));
      for (let i = 0; i < 20; i += 1) { await sleep(100); if ((await tab.eval(PROBE)).shown) break; }
      return tab.eval(PROBE);
    };
    await tab.eval(`(() => {
      const s = document.getElementById('host').attachShadow({ mode: 'open' });
      s.innerHTML = '<button id="sb" data-tip="In a shadow">S</button><button id="sc" data-tip="Next in the shadow">T</button>';
      document.getElementById('dlg').showModal();
    })()`);

    await sleep(1000); // tooltip.js ignores the mouse for 800 ms after a touch, counted from page start
    let p = await hover("document.getElementById('a')");
    ok(p.shown && p.text === 'Close', 'the label did not show for a control in a modal dialog');
    ok(p.onTop, 'the label is under the modal dialog (not topmost at its own centre)');
    ok(p.parent === 'DIALOG', `the label should sit in the open dialog, it is in ${p.parent}`);

    p = await hover("document.getElementById('b')");
    ok(p.shown && p.text === 'Second' && p.onTop, 'moving to the next control in the dialog: its label is missing or under the dialog');

    p = await hover("document.getElementById('host').shadowRoot.getElementById('sb')");
    ok(p.shown && p.text === 'In a shadow' && p.onTop, 'a control in a shadow root in the dialog: its label is missing or under the dialog');

    // The real window's case: both controls in one shadow root, the pointer glides from one to the other without leaving, then away.
    const sh = (id) => `document.getElementById('host').shadowRoot.getElementById('${id}')`;
    const glide = async (from, to) => { for (let i = 1; i <= 12; i += 1) { await move({ x: from.x + (to.x - from.x) * i / 12, y: from.y + (to.y - from.y) * i / 12 }); await sleep(15); } };
    const waitText = async (want) => {
      const matches = (q) => (want === null ? !q.shown : q.shown && q.text === want);
      try { return await waitFor(async () => { const q = await tab.eval(PROBE); return matches(q) ? q : null; }, { what: `the label ${want === null ? 'to go' : JSON.stringify(want)}`, timeoutMs: 2000, intervalMs: 100 }); } catch { return tab.eval(PROBE); }
    };
    const SB = await centre(sh('sb'));
    const SC = await centre(sh('sc'));
    await move({ x: 5, y: 5 });
    await glide({ x: 5, y: 5 }, SB);
    p = await waitText('In a shadow');
    ok(p.shown && p.text === 'In a shadow', 'in a shadow root: the first control does not show its label');
    await glide(SB, SC);
    p = await waitText('Next in the shadow');
    ok(p.shown && p.text === 'Next in the shadow' && p.onTop, 'moving straight to the next control in the same shadow root: the label stays on the first control or is under the dialog');
    await glide(SC, SB);
    p = await waitText('In a shadow');
    ok(p.shown && p.text === 'In a shadow', 'moving back to the first control in the shadow root: the label does not follow');
    await glide(SB, { x: 5, y: 5 });
    p = await waitText(null);
    ok(!p.shown, 'leaving the control in the shadow root: the label stays on screen');

    await tab.eval("document.getElementById('dlg').close()");
    const after = await tab.eval("(() => { const t = document.getElementById('sdk-tip'); return !t || t.parentNode === document.body; })()");
    ok(after, 'after the dialog closed, the label is still inside it (it must go back to the body)');
    p = await hover("document.getElementById('page')");
    ok(p.shown && p.text === 'On the page' && p.onTop && p.parent === 'BODY', 'after the dialog closed, a control on the page does not show its label on top');

    // Keyboard: Tab through the controls of one shadow root. Only the first entry reaches the document; the moves after it stay inside.
    await tab.eval(`(() => {
      const s = document.getElementById('khost').attachShadow({ mode: 'open' });
      s.innerHTML = '<button id="k1" data-tip="First by keyboard">1</button><button id="k2" data-tip="Second by keyboard">2</button><button id="k3">3</button><button id="k4" data-tip="Fourth by keyboard">4</button>';
    })()`);
    await tab.eval('document.activeElement && document.activeElement.blur()');
    const tabKey = async () => {
      const k = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 };
      await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...k }, tab.sid);
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k }, tab.sid);
    };
    const focusedId = () => tab.eval("(() => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a ? a.id : ''; })()");
    for (let i = 0; i < 8 && (await focusedId()) !== 'k1'; i += 1) { await tabKey(); await sleep(60); }
    ok((await focusedId()) === 'k1', 'Tab did not reach the first control in the shadow root (the check itself is broken)');
    p = await waitText('First by keyboard');
    ok(p.shown && p.text === 'First by keyboard', 'by keyboard, the first control in a shadow root does not show its label');
    await tabKey();
    p = await waitText('Second by keyboard');
    ok(p.shown && p.text === 'Second by keyboard', 'by keyboard, the next control in the same shadow root does not show its label (the document hears no focusin for it)');
    await tabKey();
    p = await waitText(null);
    ok(!p.shown, 'by keyboard, a control with no label in the same shadow root: the previous label stays on screen');
    await tabKey();
    p = await waitText('Fourth by keyboard');
    ok(p.shown && p.text === 'Fourth by keyboard', 'by keyboard, a later control in the same shadow root does not show its label');
    await tab.close();
  } finally {
    try { child.kill(); } catch { /* gone */ }
    server.close();
    await sleep(300);
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } catch { /* still closing */ }
  }
}
if (failures.length) { console.error('check-tooltip-dialog: FAILED\n  ' + failures.join('\n  ')); process.exit(1); }
console.log(`check-tooltip-dialog: ok (${passed} checks)${note}`);
