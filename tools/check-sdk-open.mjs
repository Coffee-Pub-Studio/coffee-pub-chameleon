#!/usr/bin/env node
/*
 * check-sdk-open.mjs -- the clickable card and row (public/sdk/system.css, Cards: "the whole box opens something"). The one link or
 * button in a box is .sdk-open and its ::after covers the box. The cover is position: absolute; inset: 0, so it covers the NEAREST
 * POSITIONED box: when that is not the card or row it belongs to, every row's cover stretches over the whole list and the last one
 * wins (a hover or a click anywhere opens the last row; Project's List, #1898, from #1826). This fails when:
 *   1. system.css draws the cover for any .sdk-open, not only inside the boxes that are positioned: the one cover rule must be
 *      `:is(.sdk-card, .sdk-card-banded, .sdk-row, .space-choice) .sdk-open::after`, each of those boxes must be position: relative
 *      in its own rule (.space-choice by being a .sdk-card on Home), and no other stylesheet (modules, public pages) may draw an
 *      .sdk-open cover of its own or set one of those boxes to position: static.
 *   2. a template (a <template> in modules/<id>/src/*.html or public/*.html) has two .sdk-open in one box (two covers, the last on top).
 *      An .sdk-open in a template that sits in none of the boxes is listed (it is a plain link or button with no cover, never a bug,
 *      but the box will not open as a whole; use a .sdk-row or .sdk-card, or drop the class).
 *   3. Chromium (headless, 1280 wide, light, scale 1), with the real style.css and system.css and the real mouse: in a list of three
 *      rows (.sdk-row; .sdk-card; .sdk-card-banded; Home's .space-choice card; rows in a .sdk-row list inside a card), the pointer on
 *      row 2 away from its link hovers row 2 only and a press there opens row 2, and the "..." button in row 2 is above the cover; and
 *      in a list of three plain lines (no box) whose buttons are .sdk-open inside a positioned list, the pointer on row 2 is not under
 *      row 3's cover (the button has no cover at all) and row 2's button opens row 2.
 * With no Chromium the browser part says SKIPPED (a skip, not a pass). Usage: node tools/check-sdk-open.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch, Tab, findBrowser, sleep } from './shots.mjs';
import { stopBrowser } from './browser-launch.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const problems = [];
const notes = [];
const fail = (m) => problems.push(m);
let n = 0;
const ok = (cond, msg) => { n += 1; if (!cond) fail(msg); };
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');

const BOXES = ['.sdk-card', '.sdk-card-banded', '.sdk-row', '.space-choice'];
const BOX_CLASSES = BOXES.map((b) => b.slice(1));

// ---- 1. the shared rule ----
const sys = noComments(read('public/sdk/system.css'));
const rules = [...sys.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim().replace(/\s+/g, ' '), body: m[2] }));
const covers = rules.filter((r) => /\.sdk-open(::?after|::?before)/.test(r.sel));
ok(covers.length === 1, `system.css: one .sdk-open cover rule, found ${covers.length} (${covers.map((r) => r.sel).join(' | ')})`);
const want = `:is(${BOXES.join(', ')}) .sdk-open::after`;
if (covers[0]) {
  ok(covers[0].sel === want, `system.css: the cover is drawn only inside the positioned boxes: "${want}", found "${covers[0].sel}"`);
  ok(/position:\s*absolute/.test(covers[0].body) && /inset:\s*0/.test(covers[0].body), 'system.css: the cover is position: absolute; inset: 0');
}
// The box's own rule: `.cls { ... }` or `:where(.cls, .other) { ... }`, with position: relative.
const ownRule = (sel, cls) => sel === `.${cls}` || (/^:where\(([^()]*)\)$/.test(sel) && sel.slice(7, -1).split(',').map((s) => s.trim()).includes(`.${cls}`));
const positioned = (cls) => rules.some((r) => ownRule(r.sel, cls) && /(^|;)\s*position:\s*relative\s*(;|$)/.test(r.body));
for (const cls of ['sdk-card', 'sdk-card-banded', 'sdk-row']) ok(positioned(cls), `system.css: .${cls} is position: relative in its own rule (the cover's box)`);
const home = read('public/space.html');
ok(/<template id="space-choice">\s*<article class="space-choice sdk-card\b/.test(home), 'Home\'s space card (.space-choice) is a .sdk-card, so it is positioned');

// Every other stylesheet: no cover of its own, no box made static.
const cssFiles = [];
const walk = (dir, out, test) => { if (!fs.existsSync(dir)) return; for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) { if (!/^(node_modules|legacy|vendor|lib|\.)/.test(e.name)) walk(p, out, test); } else if (test(e.name)) out.push(p); } };
walk(path.join(root, 'public'), cssFiles, (f) => f.endsWith('.css'));
for (const m of fs.readdirSync(path.join(root, 'modules'))) walk(path.join(root, 'modules', m, 'src'), cssFiles, (f) => f.endsWith('.css'));
for (const f of cssFiles) {
  const rel = path.relative(root, f);
  if (rel === 'public/sdk/system.css') continue;
  for (const m of noComments(fs.readFileSync(f, 'utf8')).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1].trim().replace(/\s+/g, ' ');
    if (/\.sdk-open::?(after|before)/.test(sel) && /position:\s*absolute/.test(m[2])) fail(`${rel}: "${sel}" draws an .sdk-open cover of its own; the shared one in system.css is the only one`);
    if (/position:\s*static/.test(m[2])) for (const part of sel.split(',')) { const last = part.trim().split(/\s|>|\+|~/).filter(Boolean).pop() || ''; if (BOX_CLASSES.some((c) => new RegExp(`\\.${c}(?![-\\w])`).test(last))) fail(`${rel}: "${part.trim()}" sets a clickable box to position: static; its .sdk-open cover would cover the list`); }
  }
}

// ---- 2. the templates ----
const htmlFiles = [];
for (const m of fs.readdirSync(path.join(root, 'modules'))) walk(path.join(root, 'modules', m, 'src'), htmlFiles, (f) => f.endsWith('.html'));
for (const e of fs.readdirSync(path.join(root, 'public'))) if (e.endsWith('.html')) htmlFiles.push(path.join(root, 'public', e));
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
let templateUses = 0;
for (const f of htmlFiles) {
  const rel = path.relative(root, f);
  const src = fs.readFileSync(f, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  for (const t of src.matchAll(/<template\b([^>]*)>([\s\S]*?)<\/template>/g)) {
    const id = (t[1].match(/id="([^"]+)"/) || [])[1] || '?';
    const stack = []; // { tag, box, opens }
    for (const tag of t[2].matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*?)(\/?)>/g)) {
      const [, close, name, attrs, self] = tag;
      const lower = name.toLowerCase();
      if (close) { while (stack.length && stack.pop().tag !== lower) { /* unclosed */ } continue; }
      const cls = ((attrs.match(/class="([^"]*)"/) || [])[1] || '').split(/\s+/);
      const node = { tag: lower, box: cls.some((c) => BOX_CLASSES.includes(c)), opens: 0 };
      if (cls.includes('sdk-open')) {
        templateUses += 1;
        const box = [...stack].reverse().find((x) => x.box);
        if (!box) notes.push(`${rel} <template id="${id}">: an .sdk-open in no .sdk-row or .sdk-card: a plain ${lower} with no cover (the box does not open as a whole)`);
        else if ((box.opens += 1) > 1) fail(`${rel} <template id="${id}">: two .sdk-open in one box; their covers lie on each other and the last one wins`);
      }
      if (!self && !VOID.has(lower)) stack.push(node);
    }
  }
}

// ---- 3. the browser ----
let skipped = '';
const bin = findBrowser();
if (!bin) skipped = ' (browser part SKIPPED: no Chromium found; set CHROME_PATH. This is a skip, not a pass)';
else {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-sdk-open-'));
  const href = (rel) => pathToFileURL(path.join(root, rel)).href;
  const more = '<button type="button" class="sdk-icon-btn btn-quiet btn-small" data-more aria-label="More">...</button>';
  const three = (fn) => [1, 2, 3].map(fn).join('');
  const CASES = {
    'sdk-row': `<div class="sdk-list">${three((i) => `<div class="sdk-row" data-n="${i}"><span class="sdk-row-main"><button type="button" class="sdk-open sdk-row-title" data-open="${i}">Row ${i}</button><span class="sdk-row-sub">Under ${i}</span></span><span class="sdk-row-meta">Fri</span>${more}</div>`)}</div>`,
    'sdk-card': `<div class="sdk-card-list" style="display:grid;gap:8px">${three((i) => `<article class="sdk-card" data-n="${i}"><div class="sdk-card-head"><div class="sdk-card-main"><h3 class="sdk-card-title"><a class="sdk-open" href="#" data-open="${i}">Card ${i}</a></h3><p class="sdk-card-sub">Under ${i}</p></div>${more}</div></article>`)}</div>`,
    'sdk-card-banded': `<div style="display:grid;gap:8px">${three((i) => `<article class="sdk-card-banded" data-n="${i}"><div class="sdk-card-head"><div class="sdk-card-main"><button type="button" class="sdk-open sdk-card-title" data-open="${i}">Goal ${i}</button></div>${more}</div><div class="sdk-card-body"><p>Under ${i}</p></div></article>`)}</div>`,
    'space-choice': `<div style="display:grid;gap:8px">${three((i) => `<article class="space-choice sdk-card sdk-card-home" data-n="${i}"><div class="space-choice-main"><a class="sdk-open" href="#" data-open="${i}">Space ${i}</a><p>Under ${i}</p></div></article>`)}</div>`,
    nested: `<article class="sdk-card"><div class="sdk-list">${three((i) => `<div class="sdk-row" data-n="${i}"><span class="sdk-row-main"><button type="button" class="sdk-open sdk-row-title" data-open="${i}">Step ${i}</button><span class="sdk-row-sub">Under ${i}</span></span>${more}</div>`)}</div></article>`,
    // No box: a positioned list of plain lines (Project's List before #1898). The cover must not exist at all.
    plain: `<div style="position:relative"><ul style="list-style:none;margin:0;padding:0">${three((i) => `<li style="display:flex;gap:8px;padding:8px" data-n="${i}"><span><button type="button" class="sdk-open" data-open="${i}">Line ${i}</button><br><span class="sub">Under ${i}</span></span><span style="flex:1"></span>${more}</li>`)}</ul></div>`,
  };
  const page = (body) => `<!doctype html><html data-theme-mode="light" data-mode-shown="light"><head><meta charset="utf-8"><link rel="stylesheet" href="${href('public/style.css')}"><link rel="stylesheet" href="${href('public/sdk/system.css')}"></head><body style="padding:16px;width:600px">${body}<script>window.opened=[];document.addEventListener('click',(e)=>{const m=e.target.closest('[data-more]');if(m){e.preventDefault();window.opened.push('more '+m.closest('[data-n]').dataset.n);return;}const o=e.target.closest('[data-open]');if(o){e.preventDefault();window.opened.push('open '+o.dataset.open);}});</script></body></html>`;
  const b = await launch(bin);
  try {
    for (const [name, body] of Object.entries(CASES)) {
      const file = path.join(dir, `${name}.html`);
      fs.writeFileSync(file, page(body));
      const t = new Tab(b.cdp, null);
      await t.open(1280, 'light');
      await t.cdp.send('Page.navigate', { url: pathToFileURL(file).href }, t.sid);
      await t.settle();
      await sleep(150);
      ok(await t.eval(`getComputedStyle(document.querySelector('.sdk-open')).cursor === 'pointer'`), `${name}: system.css loaded (the .sdk-open has a pointer)`);
      // A spot in row 2 away from its link: the sub line's end, or the row's right padding for a box.
      const spot = await t.eval(`(() => { const r = document.querySelector('[data-n="2"]').getBoundingClientRect(); const s = document.querySelector('[data-n="2"] .sdk-row-sub, [data-n="2"] .sdk-card-sub, [data-n="2"] p, [data-n="2"] .sub').getBoundingClientRect(); return { x: Math.min(s.right + 20, r.right - 60), y: s.top + s.height / 2 }; })()`);
      const linkSpot = await t.eval(`(() => { const r = document.querySelector('[data-n="2"] .sdk-open').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
      const moreSpot = await t.eval(`(() => { const m = document.querySelector('[data-n="2"] [data-more]'); if (!m) return null; const r = m.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
      const press = async (p) => { await t.mouse('mouseMoved', p.x, p.y, { button: 'none', clickCount: 0 }); await t.mouse('mousePressed', p.x, p.y); await t.mouse('mouseReleased', p.x, p.y); await sleep(60); };
      await t.mouse('mouseMoved', spot.x, spot.y, { button: 'none', clickCount: 0 });
      await sleep(60);
      const hovered = await t.eval(`[...document.querySelectorAll('[data-n]')].filter((e) => e.matches(':hover')).map((e) => e.dataset.n)`);
      const under = await t.eval(`(() => { const e = document.elementFromPoint(${spot.x}, ${spot.y}); const r = e && e.closest('[data-n]'); return r ? r.dataset.n : null; })()`);
      ok(JSON.stringify(hovered) === '["2"]', `${name}: the pointer on row 2 hovers row 2 only, hovered ${JSON.stringify(hovered)}`);
      ok(under === '2', `${name}: what is under the pointer on row 2 belongs to row 2, found row ${under}`);
      if (name === 'plain') {
        ok(await t.eval(`[...document.querySelectorAll('.sdk-open')].every((b) => getComputedStyle(b, '::after').content === 'none')`), 'plain: an .sdk-open in no box has no cover');
        await press(linkSpot);
        ok(JSON.stringify(await t.eval('window.opened')) === '["open 2"]', `plain: row 2's button opens row 2, got ${JSON.stringify(await t.eval('window.opened'))}`);
      } else {
        const cover = await t.eval(`(() => { const r = document.querySelector('[data-n="2"]').getBoundingClientRect(); const s = getComputedStyle(document.querySelector('[data-n="2"] .sdk-open'), '::after'); return { content: s.content, w: parseFloat(s.width), h: parseFloat(s.height), bw: r.width, bh: r.height }; })()`);
        ok(cover.content !== 'none' && Math.abs(cover.w - cover.bw) < 3 && Math.abs(cover.h - cover.bh) < 3, `${name}: row 2's cover is row 2's own box (${cover.w}x${cover.h} in ${cover.bw}x${cover.bh})`);
        await press(spot);
        await press(linkSpot);
        if (moreSpot) await press(moreSpot);
        const got = await t.eval('window.opened');
        ok(JSON.stringify(got) === JSON.stringify(['open 2', 'open 2', ...(moreSpot ? ['more 2'] : [])]), `${name}: a press on row 2 (away from its link, then on it, then its "...") gives ${JSON.stringify(got)}`);
      }
      await t.close();
    }
  } finally {
    await stopBrowser(b.child, b.dir);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

for (const m of notes) console.log(`check-sdk-open: note: ${m}`);
if (problems.length) {
  console.error(`check-sdk-open: ${problems.length} problem(s):\n  - ${problems.join('\n  - ')}`);
  process.exit(1);
}
console.log(`check-sdk-open: ok (${n} browser and stylesheet checks, ${templateUses} template uses of .sdk-open)${skipped}`);
