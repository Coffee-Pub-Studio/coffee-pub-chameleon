#!/usr/bin/env node
/*
 * check-documents-page-ring.mjs -- the reading sheet draws no focus ring when a document opens (#778, #1336, held by #1742).
 * focusPage() (documents.js) adds `.quiet` before it focuses the sheet, and `.page.quiet:focus-visible { outline: none }` (documents.css)
 * hides the ring; the class comes off on blur, so a person who tabs away and back sees it.
 * Runs in headless Chromium (Playwright) on a minimal page: the real documents.css, the real #page markup, and focusPage() and the blur
 * listener cut out of the real documents.js. Without a browser this says SKIPPED, which is not a pass.
 * Cases: a plain focus shows the ring; focusPage() shows none; Shift+Tab away and Tab back shows it again; and the source still holds
 * the class add before the focus() call and the removal on blur.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
const js = fs.readFileSync(path.join(src, 'documents.js'), 'utf8');
const css = fs.readFileSync(path.join(src, 'documents.css'), 'utf8');
let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch (err) { /* no Playwright here */ }
if (!chromium) { console.log('check-documents-page-ring: SKIPPED. No Playwright/Chromium here (it measures the drawn outline). This is not a pass; nothing was measured.'); process.exit(0); }

// The real code, cut out of the page script. If either moves or changes shape, the source cases fail by name (and the browser cases then see no code).
const fn = js.match(/^[ \t]*function focusPage\(\) \{.*\}[ \t]*$/m);
const blur = js.match(/^[ \t]*\$\('page'\)\.addEventListener\('blur', .*\);[ \t]*$/m);
const sourceCases = [
  ['documents.js still has a one-line focusPage() and the sheet\'s blur listener', () => { assert.ok(fn, 'focusPage()'); assert.ok(blur, 'the blur listener'); }],
  ['focusPage() adds .quiet before it focuses the sheet', () => assert.ok(fn && /classList\.add\('quiet'\);\s*\w+\.focus\(\)/.test(fn[0]))],
  ['blur takes .quiet off the sheet', () => assert.ok(blur && /classList\.remove\('quiet'\)/.test(blur[0]))],
  ['documents.css hides the ring on .page.quiet', () => assert.ok(/\.page\.quiet:focus-visible\s*\{\s*outline:\s*none;?\s*\}/.test(css))],
];

const html = `<!doctype html><html><head><style>:root { --accent: rgb(255, 0, 0); }\n${css}</style></head><body>
<button id="before">before</button>
<section id="read" class="view"><div class="sheet"><p id="read-meta" class="meta"></p><article id="page" class="page" tabindex="0">Words</article></div></section>
<button id="after">after</button></body></html>`;

const browser = await chromium.launch();
let passed = 0;
let failed = 0;
try {
  const page = await browser.newPage();
  await page.setContent(html);
  await page.evaluate(`const $ = (id) => document.getElementById(id);\n${fn ? fn[0] : ''}\n${blur ? blur[0] : ''}\nwindow.focusPage = typeof focusPage === 'function' ? focusPage : () => {};`);
  const ring = () => page.evaluate(() => { const p = document.getElementById('page'); const s = getComputedStyle(p); return { focused: document.activeElement === p, style: s.outlineStyle, width: s.outlineWidth, quiet: p.classList.contains('quiet') }; });
  const test = async (name, fn2) => { try { await fn2(); passed += 1; } catch (err) { failed += 1; console.log(`FAIL ${name}\n  ${err.message}`); } };

  for (const [name, check] of sourceCases) await test(name, async () => check());
  await test('a plain keyboard focus shows the ring', async () => {
    await page.focus('#before');
    await page.keyboard.press('Tab');
    const r = await ring();
    assert.ok(r.focused, 'the sheet has focus');
    assert.equal(r.style, 'solid'); assert.equal(r.width, '2px');
  });
  await test('focusPage() (a document opens) draws no ring', async () => {
    await page.evaluate(() => document.activeElement.blur());
    await page.focus('#before');
    await page.evaluate(() => window.focusPage());
    const r = await ring();
    assert.ok(r.focused, 'the sheet has focus'); assert.ok(r.quiet, 'it is marked .quiet');
    assert.equal(r.style, 'none', 'no outline');
  });
  await test('Shift+Tab away and Tab back shows the ring', async () => {
    await page.keyboard.press('Shift+Tab');
    let r = await ring();
    assert.ok(!r.focused && !r.quiet, 'away from the sheet, .quiet is off');
    await page.keyboard.press('Tab');
    r = await ring();
    assert.ok(r.focused, 'back on the sheet');
    assert.equal(r.style, 'solid', 'the ring is back'); assert.equal(r.width, '2px');
  });
} finally { await browser.close(); }
if (failed) { console.log(`check-documents-page-ring: ${failed} failed, ${passed} passed`); process.exit(1); }
console.log(`check-documents-page-ring: ${passed} passed`);
