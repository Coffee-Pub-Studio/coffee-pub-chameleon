// check-touch.mjs: what a phone person meets when a field takes focus, measured in the running product (headless Chromium, the
// screenshot seed, touch emulation: Emulation.setTouchEmulationEnabled plus a mobile device override, so (pointer: coarse) answers).
//   1. iOS Safari zooms the page when a field with text under 16px takes focus. Every visible text field, text area and select on
//      the Workspace, Research, Maps, Polls, the home page's chat and an open editor window must compute to 16px or more,
//      at 390 and 360 wide and in landscape (844x390).
//      Each view also asks host.screen's rule (window.hostScreen.read(), public/sdk/host.js): a compact touch screen with no hover,
//      upright or sideways as the window is.
//   2. The host console (hosted: BASE_DOMAIN set) must not scroll sideways at 360 or 390: its Host tab holds long web addresses.
//      Booting a hosted server needs a host name that resolves to this machine, so that part reads the CSS rule instead
//      (the facts list wraps long values and its grid column may shrink).
// It cannot prove how a real iPhone behaves: only that the size the browser computes is 16px or more where the pointer is coarse.
//   3. Static, first and with no browser (plan-phone-experience.md, step 3, "The checks to add"), over the product's stylesheets and the
//      CSS inside its scripts (public/, modules/*/src, as the drift guards read them; tools/lib/drift.mjs):
//      - "hover only": a :hover rule that shows or hides something (opacity 0 or 1, visibility, display) is an offender unless the same
//        rule also answers :focus-visible or :focus-within, or the same file has a (hover: none) or (pointer: coarse) rule for the same
//        element. A touch screen cannot hover, so what only hover shows is never seen there, and a control only hover shows is tapped
//        unseen (the call tiles' controls, audit problem 7).
//      - "drag": each draggable or drag handler in a module's code (draggable="true", .draggable = true, a dragstart listener,
//        host.objects.draggable). A touch press-and-move fires no dragstart, so each needs a menu entry for the same action (decision 7).
//        Counted, not matched to its menu entry: the list a module declares of its drags and their menu entries is not built yet.
//      Today's offenders are recorded per file in tools/check-touch-allow.json; the static part fails on a new file or a higher count
//      and says when a count has dropped (a ratchet, as the drift guards).
// Usage: node tools/check-touch.mjs. With no Chromium the live part says SKIPPED (a skip, never a pass); the static part still runs.
//   node tools/check-touch.mjs --static                  the static part only
//   node tools/check-touch.mjs --update                  lower the static allow-list to today's counts (never raises)
//   node tools/check-touch.mjs --update --force-raise    also allow raising (how it was first made)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findBrowser, launch, freePort, stopServer, bootSeeded, Tab, sleep, driveScreen } from './shots.mjs';
import { collectFiles, clean, lineOf, Tally, runRatchet, summary } from './lib/drift.mjs';

const say = (...a) => console.log('check-touch:', ...a);
const failures = [];
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

// In the page: every text field, text area and select that is drawn, in the document, its shadow roots and its same-origin frames.
const FIELDS = `(() => {
  const FIELD = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]):not([type=button]):not([type=submit]),textarea,select';
  const out = { coarse: matchMedia('(pointer: coarse)').matches, screen: window.hostScreen ? window.hostScreen.read() : null, n: 0, small: [] };
  const scan = (r) => {
    for (const e of r.querySelectorAll('*')) {
      if (e.shadowRoot) scan(e.shadowRoot);
      if (e.tagName === 'IFRAME') { try { if (e.contentDocument) scan(e.contentDocument); } catch { /* another origin */ } }
      if (!e.matches(FIELD)) continue;
      if (!e.getClientRects().length) continue;
      const win = e.ownerDocument.defaultView; const cs = win.getComputedStyle(e);
      if (cs.visibility === 'hidden') continue;
      out.n++;
      const px = parseFloat(cs.fontSize);
      if (px < 16) out.small.push((e.id ? '#' + e.id : '') + '.' + String(e.className).trim().split(/\\s+/).slice(0, 2).join('.') + ' <' + e.tagName.toLowerCase() + '> ' + (e.placeholder || e.getAttribute('aria-label') || '') + ' ' + px + 'px');
    }
  };
  scan(document);
  return out; })()`;

// ---- 3. the static part ----
// Every rule of a stylesheet's text (comments blanked): { selector, body, media (the @media preludes around it), index }.
function cssRules(text) {
  const out = [];
  const stack = [];
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '{') {
      const prelude = text.slice(start, i).split(';').pop().trim();
      stack.push({ prelude, body: i + 1, at: i - prelude.length });
      start = i + 1;
    } else if (c === '}') {
      const open = stack.pop();
      start = i + 1;
      if (!open || open.prelude.startsWith('@')) continue;
      out.push({ selector: open.prelude, body: text.slice(open.body, i), media: stack.filter((s) => s.prelude.startsWith('@media')).map((s) => s.prelude).join(' '), index: open.at });
    }
  }
  return out;
}
// The CSS rules written inside a script's strings that name :hover (a script's own braces are not read as CSS).
function jsHoverRules(text) {
  return [...text.matchAll(/([^{}'"`;]*:hover[^{}'"`;]*)\{([^{}'"`]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2], media: '', index: m.index }));
}
const norm = (sel) => sel.replace(/\s+/g, ' ').replace(/\s*([>+~])\s*/g, '$1').trim();
// Hidden: opacity 0, visibility hidden, display none. Shown: anything else for those.
const HIDES = /(?:^|[;\s])(?:opacity\s*:\s*(?:0|0?\.0+|0%)\s*(?:!important\s*)?(?:;|$)|visibility\s*:\s*hidden|display\s*:\s*none)/;
const SHOWS = /(?:^|[;\s])(?:opacity\s*:\s*(?:1|1\.0+|100%)\s*(?:!important\s*)?(?:;|$)|visibility\s*:\s*visible|display\s*:\s*(?!none)[a-z-]+)/;
// The element a selector styles: its last compound, without the states that come and go (:hover and the like).
const subject = (sel) => norm(sel).split(/[\s>+~]/).pop().replace(/:(?:hover|focus|focus-visible|focus-within|active)\b/g, '');
const TOUCH_MEDIA = /\(\s*(?:hover\s*:\s*none|pointer\s*:\s*coarse)\s*\)/;
const DRAG = /draggable\s*=\s*(?:true\b|\\?["']true\\?["'])|\.draggable\s*=\s*true\b|setAttribute\(\s*['"]draggable['"]\s*,\s*['"]true['"]|addEventListener\(\s*['"]dragstart['"]|\.ondragstart\s*=|objects\.draggable\(/g;

function staticTally(files) {
  const tally = new Tally();
  for (const file of files) {
    const text = clean(file.text, file.kind);
    const rules = file.kind === 'css' ? cssRules(text) : jsHoverRules(text);
    // The elements this file styles for a touch screen: a (hover: none) or (pointer: coarse) rule's selectors.
    const touchTargets = new Set();
    if (file.kind === 'css') for (const r of rules) if (TOUCH_MEDIA.test(r.media)) for (const part of r.selector.split(',')) touchTargets.add(norm(part.replace(/:hover/g, '')));
    // The elements this file hides (outside a :hover rule): a hover rule that shows one of them shows it only on hover.
    const hidden = new Set();
    for (const r of rules) if (!r.selector.includes(':hover') && HIDES.test(r.body)) for (const part of r.selector.split(',')) hidden.add(subject(part));
    for (const r of rules) {
      const parts = r.selector.split(',').map((p) => p.trim());
      if (!parts.some((p) => p.includes(':hover')) || !SHOWS.test(r.body)) continue;
      if (TOUCH_MEDIA.test(r.media)) continue; // itself the touch screen's answer
      if (parts.some((p) => /:focus-(?:visible|within)/.test(p))) continue;
      const hovered = parts.filter((p) => p.includes(':hover') && hidden.has(subject(p)));
      if (!hovered.length || hovered.every((p) => touchTargets.has(norm(p.replace(/:hover/g, ''))))) continue;
      tally.add(file.rel, 'hover only', lineOf(text, r.index));
    }
    // Read from the file as written, less its comment lines: blanking comments in a script can swallow code ('image/*' opens one).
    if (file.rel.startsWith('modules/')) {
      const code = file.text.replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, (m) => m.replace(/[^\n]/g, ' '));
      for (const m of code.matchAll(DRAG)) tally.add(file.rel, 'drag', lineOf(code, m.index));
    }
  }
  return tally;
}

// Runs the ratchet; answers 0 or 1 and leaves process.exitCode as it was.
function staticPart(argv) {
  const was = process.exitCode;
  process.exitCode = 0;
  const tally = staticTally(collectFiles());
  runRatchet({
    name: 'check-touch',
    allowFile: 'check-touch-allow.json',
    about: 'check-touch (static): today\'s :hover rules that show or hide something with no :focus-visible or touch counterpart ("hover only"), and the drags in modules\' code, each of which needs a menu entry ("drag"), per file. Counts may only fall; lower them with: node tools/check-touch.mjs --update',
    tally,
    unit: 'hover-only rules and drags',
    extraReport: [...summary(tally, 'kind')],
    argv,
  });
  const code = process.exitCode ? 1 : 0;
  process.exitCode = was;
  return code;
}

async function touchView(browser, S, w, h, screen, wait = 1500) {
  const tab = new Tab(browser.cdp, S.ctx);
  await tab.open(w, 'light', screen.call === true);
  const settle = tab.settle.bind(tab); tab.settle = () => Promise.race([settle(), sleep(3000)]);
  const s = (m, p) => tab.cdp.send(m, p, tab.sid);
  await s('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  try { await driveScreen(tab, screen, S.base, S.cookies, S.ctx); await sleep(wait); return await tab.eval(FIELDS); } finally { await tab.close(); }
}

async function main() {
  const argv = process.argv.slice(2);
  const staticFailed = staticPart(argv);
  if (argv.includes('--update') || argv.includes('--static')) return staticFailed;
  if (staticFailed) failures.push('the static part failed (above): a :hover rule that shows or hides something with no touch counterpart, or a new drag in a module');
  // 2, static part: the host console's rule is in the page's own CSS.
  const hostCss = fs.readFileSync(path.join(root, 'public', 'host.html'), 'utf8') + fs.readdirSync(path.join(root, 'public')).filter((f) => /^host.*\.css$/.test(f)).map((f) => fs.readFileSync(path.join(root, 'public', f), 'utf8')).join('\n');
  if (!/#host-facts[^{]*\{[^}]*(overflow-wrap:\s*anywhere|word-break:\s*break-all)/.test(hostCss + fs.readFileSync(path.join(root, 'public', 'style.css'), 'utf8'))) failures.push('the host console facts list (#host-facts) has no rule that wraps a long value (overflow-wrap: anywhere), so a web address makes the page scroll sideways on a phone');
  const pop = fs.readFileSync(path.join(root, 'public', 'popout.html'), 'utf8');
  if (!/<meta name="viewport" content="width=device-width, initial-scale=1/.test(pop)) failures.push('public/popout.html has no meta viewport, so a phone draws it 980px wide');

  const bin = findBrowser();
  if (!bin) { say('SKIPPED the live part. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); for (const f of failures) say('FAIL', f); return failures.length ? 1 : 0; }
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'touch-data-'));
  let server = null; let browser = null;
  try {
    const boot = await bootSeeded('travel', dataDir, await freePort());
    server = boot.server;
    const S = { base: server.base, ctx: boot.ctx, cookies: boot.cookies };
    browser = await launch(bin);
    const mod = (id, wait, steps) => ({ id, as: 'mia', url: `/modules/${id}?space={trip}`, wait, steps });
    const W = { id: 'workspace', as: 'mia', url: '/#join={trip}', wait: '[data-layout-tab][aria-label^="Working view,"]', call: true };
    const HOME = { id: 'home', as: 'mia', url: '/', wait: '.space-choice' };
    const RESEARCH = mod('research', '#module-frame >>> button');
    const POLLS = mod('polls', '#module-frame >>> .poll');
    const MAPS = mod('maps', '#module-frame >>> *');
    // Each screen at the sizes where it once failed (the run stays near 30 seconds).
    const runs = [[390, 844, [W, HOME, RESEARCH, MAPS]], [844, 390, [W, POLLS]], [360, 780, [MAPS]]];
    let total = 0; let views = 0;
    for (const [w, h, screens] of runs) {
      for (const screen of screens) {
        const got = await touchView(browser, S, w, h, screen, 1000);
        views++;
        if (!got || !got.coarse) { failures.push(`${screen.id} at ${w}x${h}: (pointer: coarse) did not answer, so nothing was measured`); continue; }
        total += got.n;
        // host.screen's rule (public/sdk/host.js): every view here is a phone, upright or sideways (decision 2).
        if (!got.screen || got.screen.width !== 'compact' || !got.screen.touch || got.screen.hover || got.screen.orientation !== (w > h ? 'landscape' : 'portrait')) failures.push(`${screen.id} at ${w}x${h}: host.screen's rule answered ${JSON.stringify(got.screen)}, not a compact touch screen ${w > h ? 'sideways' : 'upright'}`);
        for (const f of got.small) failures.push(`${screen.id} at ${w}x${h}: ${f}, under 16px (iOS zooms the page when it takes focus)`);
      }
    }
    say(`${total} fields measured in ${views} views (390x844, 844x390, 360x780) with a coarse pointer`);
    if (!total) failures.push('no field was found on any screen, so nothing was measured');
  } finally {
    try { if (browser) { browser.cdp.ws.close(); browser.child.kill(); fs.rmSync(browser.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } } catch { /* best effort */ }
    if (server) await stopServer(server);
    fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  if (failures.length) { for (const f of failures) say('FAIL', f); return 1; }
  say('ok');
  return 0;
}
process.exit(await main());
