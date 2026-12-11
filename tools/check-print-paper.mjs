// check-print-paper.mjs: print is on white paper with dark ink in every theme and mode (GitHub #1546).
//   1. Read from the files, no browser: the one piece (public/print-paper.js) is what the standard Print (public/module-actions.js) and the
//      public shared page (public/shared.js) both use; style.css makes the page and panel roles read --surface-paper (white) under
//      @media print for a page that is printing (data-mf-printing, or .sdk-printing inside a module's frame), so everything drawn from them
//      is white too; the print block of system.css holds no colour of its own.
//   2. Live (headless Chromium, the screenshot seed, a throwaway server), in the dark and the light mode, with print media emulated:
//      - the app: a module's standard Print (its menu, then the Itinerary's own "What to include" sheet) with window.print stood in for, so
//        the page stays as it is drawn for paper: <html>, <body> and the module frame compute rgb(255, 255, 255), the body's text is dark, the page shows
//        its light mode; and once the page is put back (the next click) it is the person's mode again, with no print attribute;
//      - the public shared page (/shared/<token>) the same, once through the browser's own print (Page.printToPDF, which fires beforeprint
//        and afterprint as a real print does; the page must have heard both) and once with the events sent by hand to read the
//        colours while the page is "on paper". The screen is not touched: with print media off the dark page is still dark.
// PRINT_PAPER_SHOTS=<folder> keeps a picture and a PDF of each. Usage: node tools/check-print-paper.mjs. No Chromium: SKIPPED, exit 0.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser, launch, freePort, stopServer, bootSeeded, Tab, sleep } from './shots.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const say = (...a) => console.log('check-print-paper:', ...a);
const failures = [];
const fail = (m) => failures.push(m);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const code = (f) => read(f).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

// ---- 1. the files ----
{
  const paper = code('public/print-paper.js');
  if (!/export function putOnPaper/.test(paper) || !/mfPrinting/.test(paper) || !/themeMode = 'light'/.test(paper)) fail('print-paper.js does not set the print attribute and the light mode');
  for (const f of ['public/module-actions.js', 'public/shared.js']) {
    const src = code(f);
    if (!/from '\/print-paper\.js'/.test(src) || !/putOnPaper\(/.test(src)) fail(`${f} does not go through print-paper.js`);
    if (/dataset\.mfPrinting\s*=|setAttribute\(\s*['"]data-theme-mode['"]/.test(src)) fail(`${f} sets the print attribute or the mode itself, not through print-paper.js`);
  }
  if (!/addEventListener\('beforeprint'/.test(code('public/shared.js')) || !/addEventListener\('afterprint'/.test(code('public/shared.js'))) fail('shared.js does not put the page on paper at beforeprint and back at afterprint');
  const css = read('public/style.css');
  if (!/^\s*--surface-paper:\s*white\s*;/m.test(css)) fail('style.css does not define --surface-paper as white');
  const rules = [...css.matchAll(/@media print \{\s*html:root:is\(\[data-mf-printing\], \.sdk-printing\) \{([^}]*)\}\s*\}/g)];
  if (rules.length !== 1) fail(`style.css has ${rules.length} paper rules (html:root:is([data-mf-printing], .sdk-printing) under @media print), not one`);
  else {
    const body = rules[0][1].trim().replace(/\s+/g, ' ');
    if (body !== '--surface-page: var(--surface-paper); --surface-panel: var(--surface-paper);') fail(`the paper rule says "${body}", not the page and panel roles read --surface-paper`);
  }
  // The print block of system.css paints no surface but the page and the panel, which read the paper.
  const printBlock = read('public/sdk/system.css');
  const block = printBlock.slice(printBlock.indexOf('/* ---- print (the standard Print'), printBlock.indexOf('/* moduleframe:end */')).replace(/\/\*[\s\S]*?\*\//g, '');
  if (/#[0-9a-f]{3,8}\b|rgba?\(|\bwhite\b/i.test(block)) fail('the print block of system.css has a hard-coded colour; the paper is --surface-paper');
  for (const m of block.matchAll(/background:\s*var\((--surface-[a-z-]+)\)/g)) if (!['--surface-page', '--surface-panel'].includes(m[1])) fail(`the print block of system.css paints with ${m[1]}, not a role that reads the paper`);
}

// ---- 2. live ----
const lum = (rgb) => { const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(rgb || ''); return m ? (0.2126 * m[1] + 0.7152 * m[2] + 0.0722 * m[3]) / 255 : null; };
const WHITE = 'rgb(255, 255, 255)';
const DOC = { title: 'Rome in May', when: '3 to 9 May 2027', sections: [{ heading: 'Saturday 3 May', note: 'Arrive in the morning.', rows: [
  { id: 'plan:1', time: '10:40', icon: 'plane', title: 'Fly to Rome', blocks: [{ type: 'field', kind: 'plan', label: 'From', text: 'Oslo' }, { type: 'field', kind: 'plan', label: 'To', text: 'Fiumicino' }] },
  { id: 'plan:2', time: '14:00', icon: 'bed', title: 'Hotel Roma', blocks: [{ type: 'field', kind: 'plan', text: 'Check in' }] }] }] };
// The boxes that carry the module onto the paper (the module frame and every box around it) and whatever inside it is a page tall: none may be coloured.
const COVERS = `(() => { const f = document.querySelector('.mf-printing'); if (!f) return ['no .mf-printing']; const chain = []; for (let e = f; e; e = e.parentElement) chain.push(e); const bad = []; for (const e of [...chain, ...f.querySelectorAll('*')]) { const c = getComputedStyle(e).backgroundColor; if (c !== 'rgba(0, 0, 0, 0)' && c !== 'rgb(255, 255, 255)' && (chain.includes(e) || e.getBoundingClientRect().height > 300)) bad.push(e.tagName + '.' + e.className + ' ' + c); } return bad; })()`;
const PAINT = `(() => { const g = (e) => getComputedStyle(e); const h = document.documentElement; return { html: g(h).backgroundColor, body: g(document.body).backgroundColor, text: g(document.body).color, mode: h.dataset.themeMode || null, printing: h.hasAttribute('data-mf-printing') }; })()`;

async function main() {
  const bin = findBrowser();
  if (!bin) { say('live part SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return failures.length ? 1 : 0; }
  const shots = process.env.PRINT_PAPER_SHOTS || '';
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'print-paper-'));
  let server = null; let browser = null;
  try {
    const boot = await bootSeeded('travel', dataDir, await freePort());
    server = boot.server;
    const S = { base: server.base, ctx: boot.ctx, cookies: boot.cookies };
    const cookie = (S.cookies.admin || []).map((c) => `${c.name}=${c.value}`).join('; ');
    browser = await launch(bin);
    // A tab of its own and nothing of the screenshot harness's prelude, which pins the page to one mode: the page must switch itself to
    // its light mode for paper, as it does for a person. The mode is the person's pick (localStorage, as the header's switch keeps it).
    const plainTab = async (size, mode, init) => {
      const { cdp } = browser;
      const t = new Tab(cdp, S.ctx);
      const { browserContextId } = await cdp.send('Target.createBrowserContext');
      t.contextId = browserContextId;
      const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
      t.targetId = targetId; t.sid = sessionId; t.size = size; t.mode = mode;
      const sx = (m, p) => cdp.send(m, p, sessionId);
      for (const d of ['Page', 'Runtime', 'Network']) await sx(`${d}.enable`);
      await sx('Emulation.setDeviceMetricsOverride', { width: size, height: 900, deviceScaleFactor: 1, mobile: false });
      await sx('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: mode }] });
      await sx('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('app.themeMode', ${JSON.stringify(mode)}); } catch (e) {} ${init}` });
      return t;
    };
    const media = (t, mode, on) => t.cdp.send('Emulation.setEmulatedMedia', { media: on ? 'print' : '', features: [{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: mode }] }, t.sid);
    const keep = async (t, name, pdf) => {
      if (!shots) return;
      fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from((await t.cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }, t.sid)).data, 'base64'));
      if (pdf) fs.writeFileSync(path.join(shots, `${name}.pdf`), Buffer.from((await t.cdp.send('Page.printToPDF', { printBackground: true, paperWidth: 8.27, paperHeight: 11.69 }, t.sid)).data, 'base64'));
    };
    const onPaper = (name, p) => {
      if (p.html !== WHITE) fail(`${name}: <html> is ${p.html} on paper, not white`);
      if (p.body !== WHITE && p.body !== 'rgba(0, 0, 0, 0)') fail(`${name}: <body> is ${p.body} on paper, not white or clear`);
      const l = lum(p.text);
      if (l === null || l > 0.35) fail(`${name}: the text is ${p.text} on paper, not dark`);
    };

    // Two themes: the default, and one whose light set tints both the page and the panel (a cream page, a sand panel), the case where the
    // paper came out coloured. Both have a dark set too.
    const api = async (method, url, json) => {
      const r = await fetch(S.base + url, { method, headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(json) });
      if (!r.ok) throw new Error(`${method} ${url} answered ${r.status}`);
      return r.json();
    };
    const tinted = (await api('POST', '/api/themes', { name: 'Tinted', mode: 'light', 'surface-page': '#e9d8b4', 'surface-panel': '#f0e2c0', 'edge-hairline': '#c8b48a', 'text-primary': '#2b2112', 'text-muted': '#5b4a2a', 'accent-fill': '#8a5a1a', 'text-on-accent': '#ffffff' })).theme;
    await api('PATCH', `/api/themes/${tinted.id}`, { mode: 'dark', 'surface-page': '#1a1408', 'surface-panel': '#2a2010', 'edge-hairline': '#4a3a1c', 'text-primary': '#f3e7c9', 'text-muted': '#c9b88f', 'accent-fill': '#e0a64a', 'text-on-accent': '#1a1408' });
    const made = await fetch(`${S.base}/api/modules/travel/shared-pages?space=${S.ctx.trip}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ name: 'Family', included: ['plan'], leftOut: [], document: DOC }) });
    const token = (await made.json().catch(() => ({}))).token;
    if (made.status !== 201 || !token) throw new Error(`could not make a shared page link (${made.status})`);
    for (const [theme, id] of [['default', null], ['tinted', tinted.id]]) {
      await api('PATCH', '/api/settings', { activeThemeId: id });
      const css = await (await fetch(`${S.base}/theme.css`)).text();
      if ((id !== null) !== css.includes('#e9d8b4')) fail(`${theme}: /theme.css does not carry the ${theme} theme`);
      // ---- the app: the standard Print of a module ----
      for (const mode of ['dark', 'light']) {
        // The signed-in person's own mode is kept on the account (it wins over this browser's pick once the page knows who signed in).
        const pick = await fetch(`${S.base}/api/me`, { method: 'PATCH', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ themeMode: mode }) });
        if (pick.status !== 200) throw new Error(`could not set the ${mode} mode on the account (${pick.status})`);
        const tab = await plainTab(1280, mode, `window.print = () => { window.__printed = (window.__printed || 0) + 1; };`);
        try {
          for (const c of S.cookies.admin || []) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: S.base, httpOnly: true }, tab.sid);
          await tab.cdp.send('Page.navigate', { url: `${S.base}/#join=${S.ctx.trip}` }, tab.sid);
          await tab.waitFor('.mf-docked .mf-titlebar');
          await sleep(4000); // the modules' frames are loaded and have handed over their Settings, Share and Print
          const screen = await tab.eval(PAINT);
          if (lum(screen.html) > 0.5 === (mode === 'dark')) fail(`app/${theme}/${mode}: the page on screen is ${screen.html}, not the ${mode} mode`);
          await tab.eval(`(() => { const b = [...document.querySelectorAll('.mf-docked')[0].querySelectorAll('.mf-titlebar [aria-haspopup]')].pop(); b.setAttribute('data-pp', 'menu'); })()`);
          await tab.click('[data-pp=menu]');
          await tab.click('[role=menuitem]', 'Print');
          await tab.click('.module-root >>> dialog[open] button', 'Print'); // the Itinerary's own sheet (in its shadow root): what to include
          let n = 0;
          for (let i = 0; i < 40 && !n; i++) { n = await tab.eval('window.__printed || 0'); if (!n) await sleep(250); }
          if (!n) { fail(`app/${theme}/${mode}: Print never reached window.print`); continue; }
          await media(tab, mode, true);
          await sleep(300);
          const paper = await tab.eval(PAINT);
          if (!paper.printing) fail(`app/${theme}/${mode}: the page is not marked as printing`);
          if (paper.mode !== 'light') fail(`app/${theme}/${mode}: the page shows ${paper.mode} on paper, not light`);
          onPaper(`app/${theme}/${mode}`, paper);
          const covers = await tab.eval(COVERS);
          if (covers.length) fail(`app/${theme}/${mode}: coloured on paper: ${covers.join('; ')}`);
          await keep(tab, `app-${theme}-${mode}-print`, true);
          await media(tab, mode, false);
          await tab.click('body'); // the next thing the person does puts the page back
          await sleep(500);
          const back = await tab.eval(PAINT);
          if (back.printing || back.mode !== screen.mode) fail(`app/${theme}/${mode}: the page was not put back (printing ${back.printing}, mode ${back.mode})`);
        } finally { await tab.close(); }
      }

      // ---- the public shared page ----
      for (const mode of ['dark', 'light']) {
        const t = await plainTab(1000, mode, `window.addEventListener('beforeprint', () => { window.__before = (window.__before || 0) + 1; }); window.addEventListener('afterprint', () => { window.__after = (window.__after || 0) + 1; });`);
        try {
          await t.cdp.send('Page.navigate', { url: `${S.base}/shared/${token}` }, t.sid);
          await t.waitFor('.sd-doc');
          await sleep(500);
          const screen = await t.eval(PAINT);
          if (lum(screen.html) > 0.5 === (mode === 'dark')) fail(`shared/${theme}/${mode}: the page on screen is ${screen.html}, not the ${mode} mode`);
          // The browser's own print: it fires beforeprint and afterprint, and the page is back to its mode after.
          await media(t, mode, true);
          await t.cdp.send('Page.printToPDF', { printBackground: true }, t.sid);
          const heard = await t.eval('[window.__before || 0, window.__after || 0]');
          if (heard[0] < 1 || heard[1] < 1) fail(`shared/${theme}/${mode}: the page heard beforeprint ${heard[0]} and afterprint ${heard[1]} times in a real print`);
          const after = await t.eval(PAINT);
          if (after.printing || after.mode !== screen.mode || after.html !== screen.html) fail(`shared/${theme}/${mode}: the page was not put back after printing (${JSON.stringify(after)})`);
          // The events by hand: the colours while the page is on paper.
          await t.eval(`window.dispatchEvent(new Event('beforeprint'))`);
          await sleep(200);
          const paper = await t.eval(PAINT);
          if (!paper.printing || paper.mode !== 'light') fail(`shared/${theme}/${mode}: not on paper at beforeprint (${JSON.stringify(paper)})`);
          onPaper(`shared/${theme}/${mode}`, paper);
          await keep(t, `shared-${theme}-${mode}-print`, true);
          await t.eval(`window.dispatchEvent(new Event('afterprint'))`);
          await media(t, mode, false);
          await sleep(200);
          const screenAgain = await t.eval(PAINT);
          if (screenAgain.html !== screen.html || screenAgain.printing) fail(`shared/${theme}/${mode}: the screen changed after printing (${screenAgain.html}, was ${screen.html})`);
        } finally { await t.close(); }
      }
    }
    say(`live part ran in the dark and the light mode, for the app's Print and the shared page${shots ? `; pictures in ${shots}` : ''}`);
  } catch (e) {
    fail(`live part: ${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e}`);
  } finally {
    if (browser) { try { browser.child.kill(); } catch { /* gone */ } }
    if (server) await stopServer(server);
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* left */ }
  }
  return failures.length ? 1 : 0;
}

const code0 = await main();
if (failures.length) { for (const f of failures) console.error('check-print-paper: FAIL', f); process.exit(1); }
say('ok');
process.exit(code0);
