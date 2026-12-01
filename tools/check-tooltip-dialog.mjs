#!/usr/bin/env node
/*
 * check-tooltip-dialog.mjs -- the tooltip (public/tooltip.js) inside an open modal <dialog>, in real Chromium over the DevTools protocol.
 * A modal dialog is in the browser's top layer, above every z-index of the body, so a label kept in the body is drawn under it.
 * This fails when, hovering a control with data-tip:
 *   - inside a modal dialog, the label is not the topmost thing at its own centre (elementFromPoint);
 *   - the same inside a shadow root in a modal dialog;
 *   - moving to a second control in the dialog does not show its words, or the label does not stay on top;
 *   - after the dialog closes, the label is left in the closed dialog (it must go back to the body) or a control on the page
 *     under it no longer shows its label on top.
 * Skipped, and said so, when there is no Chromium (set CHROME_PATH). A skip is not a pass.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
      s.innerHTML = '<button id="sb" data-tip="In a shadow">S</button>';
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

    await tab.eval("document.getElementById('dlg').close()");
    const after = await tab.eval("(() => { const t = document.getElementById('sdk-tip'); return !t || t.parentNode === document.body; })()");
    ok(after, 'after the dialog closed, the label is still inside it (it must go back to the body)');
    p = await hover("document.getElementById('page')");
    ok(p.shown && p.text === 'On the page' && p.onTop && p.parent === 'BODY', 'after the dialog closed, a control on the page does not show its label on top');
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
