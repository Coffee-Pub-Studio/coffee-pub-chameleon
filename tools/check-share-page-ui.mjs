// check-share-page-ui.mjs: the front end of shared pages (documentation/plans/plan-share-link.md, steps 3 and 4): the public page of a page link
// (public/shared.js, shared-document.js and .css), the sheet and the list of links (public/share-sheet.js) and host.share.page (public/sdk/host.js,
// public/module-host.js).
//   1. Read from the files, no browser: nothing draws a shared page's text as HTML (shared-document.js and host.share.blocks in host.js hold no
//      innerHTML, outerHTML, insertAdjacentHTML or document.write); the SDK and the host's bridge name the same calls and events, `about` included.
//      The drawing of every block, at 1280, 390 and 320, and text as text in a browser: tools/check-shared-document.mjs; the Markdown helper:
//      tools/check-share-blocks.mjs.
//   2. Live (headless Chromium, the screenshot seed, a throwaway server; the Itinerary's manifest is the module that shares a page): the sheet
//      opened by a real module (the Itinerary's own host) through host.share.page, its build asked for and answered over the bridge; the switches taking lines out of
//      the preview at once, Leave out and Put back, the plain sentence; Make link (30 days chosen first, Never allowed), the address and where to copy it again;
//      a row marked required has no Leave out ("Always shown"), nor has a row of a required section; `about` lists only that page's links;
//      text such as <img src=x onerror=...> in a paragraph, a table cell, a list entry, a stamp and a link's words draws as characters;
//      the public page in a fresh context (title, who shared it, the date of the copy, when it ends, plain text, Print hidden on paper, no
//      sideways scroll at 390, no console error, no policy violation, no request to another site, no inline style); the list of links, Copy link (the same address), Update the
//      shared copy (same address, new copy) and Turn off ("This link has ended.").
// SHARE_UI_SHOTS=<folder> keeps pictures at 1280 and 390, light and dark. Usage: node tools/check-share-page-ui.mjs. No Chromium: SKIPPED, exit 0.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrowser, launch, freePort, stopServer, bootSeeded, Tab, sleep, driveScreen } from './shots.mjs';
import { waitForPage } from './lib/page-wait.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const say = (...a) => console.log('check-share-page-ui:', ...a);
const failures = [];
const fail = (m) => failures.push(m);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// ---- 1. the files ----
{
  // Nothing draws a shared page's text as HTML: the drawing piece, and the Markdown helper in the SDK.
  const doc = read('public/shared-document.js').replace(/\/\/.*$/gm, '');
  if (/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|\.setAttribute\(\s*['"]style['"]|cssText/.test(doc)) fail('shared-document.js writes HTML, evaluates text or sets a style (it draws with textContent only)');
  if (/\.href\s*=/.test(doc) && !/a\.href = href;/.test(doc)) fail('shared-document.js sets an href other than the checked link');
  if ((doc.match(/\.href\s*=/g) || []).length !== 1 || !/const href = safeLink\(r\.link\)/.test(doc)) fail('shared-document.js sets an href from anything but a run\'s checked link');
  const sdk = read('public/sdk/host.js');
  const from = sdk.indexOf('// host.share.blocks (');
  const to = sdk.indexOf('return out;\n  }', sdk.indexOf('function sbParse('));
  if (from < 0 || to < from) fail('host.share.blocks is not where this check looks in public/sdk/host.js');
  else if (/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(sdk.slice(from, to).replace(/\/\/.*$/gm, ''))) fail('host.share.blocks writes HTML');
  const page = read('public/shared.js').replace(/\/\/.*$/gm, '');
  if (!/kind === 'page'/.test(page) || !/drawDocument/.test(page)) fail('shared.js does not branch on kind: "page"');
  const host = read('public/sdk/host.js');
  const mh = read('public/module-host.js');
  for (const name of ['share.page', 'share.links', 'share.built']) {
    if (!host.includes(`'${name}'`)) fail(`the SDK does not call ${name}`);
    if (!mh.includes(`'${name}'`)) fail(`the host's bridge does not answer ${name}`);
  }
  if (!host.includes("host.on('sharebuild'") || !mh.includes("send('sharebuild'")) fail('the sharebuild event is not on both sides of the bridge');
  if (!/call\('share\.page', \{[^}]*about/.test(host) || !/'share\.page'\(\{[^}]*about[^}]*\}\)/.test(mh)) fail('`about` does not cross the bridge from host.share.page to the sheet');
  const sheet = read('public/share-sheet.js');
  if (!/&about=/.test(sheet) || !/about \? \{ about \}/.test(sheet)) fail('the sheet does not list by about or send it with the link');
  for (const f of ['public/shared-document.css', 'public/shared-document.js']) if (!fs.existsSync(path.join(ROOT, f))) fail(`${f} is missing`);
  if (!read('public/shared.html').includes('/shared-document.css')) fail('shared.html does not load shared-document.css');
}

// The page a module sends: rows of blocks (server/page-share.js, the block model). Test data of this check, in the shape the Itinerary moves to in
// step 3 of plan-shared-pages-rich.md. EVIL is text that would make an element and run a handler if anything drew it as HTML.
const EVIL = '<img src=x onerror="window.__pwned=1"> <b>x</b>';
const field = (kind, label, text) => ({ type: 'field', kind, ...(label ? { label } : {}), text });
const DOC_FULL = {
  title: 'Rome in May',
  when: '3 to 9 May 2027',
  sections: [
    { heading: 'Saturday 3 May', note: 'Arrive in the morning.', rows: [
      { id: 'plan:1', time: '10:40', icon: 'plane', title: 'Fly to Rome', blocks: [field('plan', 'From', 'Oslo'), field('plan', 'To', 'Fiumicino'), field('confirm', 'Booking', 'XK3J9'), field('costs', 'Cost', 'EUR 199'), { type: 'stamp', kind: 'plan', text: 'Booked', tone: 'ok' }] },
      { id: 'plan:2', time: '14:00', icon: 'bed', title: 'Hotel Roma', blocks: [field('plan', null, 'Check in'), field('notes', 'Note', 'Ask for a quiet floor\nnear the back. Tom & Jerry &lt;b&gt;bold&lt;/b&gt;'),
        { type: 'paragraph', kind: 'notes', text: [{ text: `Para ${EVIL} ` }, { text: `Link ${EVIL}`, marks: ['bold'], link: 'https://example.org/hotel' }] },
        { type: 'list', kind: 'notes', items: [{ text: `Entry ${EVIL}` }] },
        { type: 'table', kind: 'notes', head: ['What', 'Cost'], rows: [[`Cell ${EVIL}`, '']], align: ['left', 'right'] },
        { type: 'stamp', kind: 'notes', text: '<b>x</b> stamp', tone: 'warn' }] },
    ] },
    { heading: 'Sunday 4 May', rows: [
      { id: 'plan:3', time: '09:00', icon: 'landmark', title: 'The Vatican', blocks: [field('plan', null, 'Meet at the gate'), field('people', 'With', 'Anna and Per')] },
      { id: 'plan:4', title: 'Free evening', blocks: [] },
      { id: 'plan:5', title: 'Pay the deposit', required: true, blocks: [field('plan', null, 'At the desk')] },
    ] },
    { heading: 'Totals', required: true, rows: [
      { id: 'total', blocks: [{ type: 'table', kind: 'plan', rows: [['Flights', 'EUR 240']], footer: [['Total', 'EUR 240']], align: ['left', 'right'], compact: true }] },
    ] },
  ],
};
const LIST = [
  { id: 'plan', label: 'The plan', note: 'Days, times, titles and places.', icon: 'calendar-days', on: true },
  { id: 'notes', label: 'Notes', note: 'What you wrote on each thing.', icon: 'note-sticky', on: false },
  { id: 'confirm', label: 'Booking references', note: 'Confirmation codes.', icon: 'ticket', on: false },
  { id: 'costs', label: 'Costs', note: 'What things cost.', icon: 'coins', on: false },
  { id: 'people', label: 'People', note: 'Who each thing is for.', icon: 'user-group', on: false },
];

async function main() {
  const bin = findBrowser();
  if (!bin) { say('live part SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return failures.length ? 1 : 0; }
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'share-page-ui-'));
  let server = null; let browser = null;
  try {
    const boot = await bootSeeded('travel', dataDir, await freePort());
    server = boot.server;
    const S = { base: server.base, ctx: boot.ctx, cookies: boot.cookies };
    const trip = S.ctx.trip;
    const cookie = (who) => (S.cookies[who] || []).map((c) => `${c.name}=${c.value}`).join('; ');
    const api = async (method, url, body, who = 'admin') => {
      const r = await fetch(S.base + url, { method, headers: { 'content-type': 'application/json', cookie: cookie(who) }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: r.status, json: await r.json().catch(() => null) };
    };
    const links = async () => (await api('GET', `/api/modules/travel/shared-pages?space=${trip}`)).json.links;
    browser = await launch(bin);
    const shot = async (t, name) => { if (!process.env.SHARE_UI_SHOTS) return; fs.mkdirSync(process.env.SHARE_UI_SHOTS, { recursive: true }); fs.writeFileSync(path.join(process.env.SHARE_UI_SHOTS, `${name}.png`), Buffer.from((await t.cdp.send('Page.captureScreenshot', { format: 'png' }, t.sid)).data, 'base64')); };
    const until = (tab, expr, want, ms) => waitForPage(tab, () => tab.eval(expr), { test: want, timeoutMs: ms, soft: true });
    const D = 'dialog[open]';

    // ---- the signed-in side: the Itinerary's own frame asks for the sheet through host.share.page ----
    const open = async (size, mode) => {
      const tab = new Tab(browser.cdp, S.ctx);
      await tab.open(size, mode, false);
      const settle = tab.settle.bind(tab); tab.settle = () => Promise.race([settle(), sleep(3000)]);
      // A module on its own page gets its `host` through document.currentScript.host; keep hold of it, as the module has.
      await tab.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(HTMLScriptElement.prototype, 'host', { configurable: true, get() { return this.__h; }, set(v) { this.__h = v; window.__chHost = v; } });` }, tab.sid);
      await driveScreen(tab, { id: 'travel', as: 'admin', url: '/modules/travel?space={trip}&popout=1', wait: '#module-frame' }, S.base, S.cookies, S.ctx);
      await sleep(1500);
      return tab;
    };
    const frameHost = 'window.__chHost';
    let madeAddress = '';
    let tab = await open(1280, 'light');
    try {
      await until(tab, `!!(${frameHost})`, Boolean);
      if (!(await tab.eval(`!!(${frameHost}) && typeof (${frameHost}).share.page === 'function' && typeof (${frameHost}).share.links === 'function'`))) throw new Error('the module has no host.share.page');
      // The module's side: a build that answers the whole page whatever it is asked (the sheet and the server also filter).
      await tab.eval(`(() => { const host = ${frameHost}; window.__builds = []; window.__doc = ${JSON.stringify(DOC_FULL)}; host.share.page({ title: 'Share the itinerary', list: ${JSON.stringify(LIST)}, words: { section: 'day', row: 'thing' }, build: (a) => { window.__builds.push(a); return window.__doc; } }).then((r) => { window.__opened = r; }, (e) => { window.__opened = 'error: ' + e.message; }); return true; })()`);
      await tab.waitFor(`${D} .sd-doc`);
      const opened = await tab.eval('window.__opened');
      if (opened !== true) fail(`host.share.page resolved ${JSON.stringify(opened)}, not true`);
      const builds = await tab.eval('window.__builds');
      if (!builds.length || JSON.stringify(builds[0].included) !== JSON.stringify(['plan']) || builds[0].leftOut.length) fail(`the first build was asked for ${JSON.stringify(builds[0])}, not the module's defaults`);
      const sheet = await tab.eval(`document.querySelector('${D}').innerText`);
      for (const need of ['Share a copy', 'What is included', 'The plan', 'Booking references', 'Name', 'Ends', 'Never', '7 days', '30 days', '90 days', 'Password', 'Make link', 'Anyone with the link can read this. It shows 3 days and 6 things. It leaves out notes, booking references, costs and people.']) if (!sheet.includes(need)) fail(`the share sheet lacks "${need}" ("${sheet.replace(/\n/g, ' ').slice(0, 300)}")`);
      const chosen = await tab.eval(`document.querySelector('${D} [role=radio][aria-checked=true]')?.innerText`);
      if (chosen !== '30 days') fail(`the first end is "${chosen}", not 30 days`);
      const pre = await tab.eval(`document.querySelector('${D} .sh-doc').innerText`);
      if (!pre.includes('Oslo') || !pre.includes('Fiumicino')) fail('the preview lacks the plan lines');
      for (const bad of ['XK3J9', 'EUR 199', 'quiet floor', 'Anna and Per']) if (pre.includes(bad)) fail(`the preview shows "${bad}" though its kind is off`);
      // Required: a row marked so, and the rows of a section marked so, have no Leave out; they read "Always shown".
      const req = await tab.eval(`(() => { const li = (id) => document.querySelector('${D} li[data-id="' + id + '"]'); return ['plan:5', 'total', 'plan:1'].map((id) => li(id) ? { leave: !!li(id).querySelector('.sh-leave'), always: (li(id).querySelector('.sh-always') || {}).innerText || '' } : null); })()`);
      if (!req[0] || req[0].leave || req[0].always.trim() !== 'Always shown') fail(`a required row offers Leave out or does not say "Always shown": ${JSON.stringify(req[0])}`);
      if (!req[1] || req[1].leave || req[1].always.trim() !== 'Always shown') fail(`a row of a required section offers Leave out: ${JSON.stringify(req[1])}`);
      if (!req[2] || !req[2].leave || req[2].always) fail(`a row that is not required has no Leave out: ${JSON.stringify(req[2])}`);
      const name = await tab.eval(`document.querySelector('${D} input[type=text]').value`);
      if (name !== 'Rome in May') fail(`the name starts as "${name}", not the page's title`);
      await shot(tab, 'sheet-1280-light');
      // A switch takes its lines in at once, and out again.
      await tab.click(`${D} input[data-kind="confirm"]`);
      await until(tab, `document.querySelector('${D} .sh-doc').innerText.includes('XK3J9')`, Boolean);
      if (!(await tab.eval(`document.querySelector('${D} .sh-doc').innerText.includes('XK3J9')`))) fail('turning Booking references on does not show them in the preview');
      if (!(await tab.eval(`document.querySelector('${D} .sh-summary').innerText.includes('leaves out notes, costs and people.')`))) fail('the plain sentence did not follow the switch');
      await tab.click(`${D} input[data-kind="notes"]`);
      await until(tab, `document.querySelector('${D} .sh-doc').innerText.includes('quiet floor')`, Boolean);
      await sleep(500);
      const lit = await tab.eval(`(() => { const d = document.querySelector('${D} .sh-doc'); const t = d.textContent; return { amp: t.includes('Tom & Jerry &lt;b&gt;bold&lt;/b&gt;'), made: d.querySelectorAll('img, b, script').length, pwned: window.__pwned || 0, shown: (t.match(/<img src=x onerror=/g) || []).length, stamp: t.includes('<b>x</b> stamp'), link: (d.querySelector('a.sd-link') || {}).textContent || '' }; })()`);
      if (!lit.amp || lit.made || lit.pwned || lit.shown !== 4 || !lit.stamp || !lit.link.includes('<img src=x')) fail(`text with HTML in it is not drawn as plain text in the preview: ${JSON.stringify(lit)}`);
      await tab.click(`${D} input[data-kind="notes"]`);
      await until(tab, `!document.querySelector('${D} .sh-doc').innerText.includes('quiet floor')`, Boolean);
      // Leave out a row, then put it back.
      await tab.click(`${D} li[data-id="plan:3"] .sh-leave`);
      await until(tab, `!document.querySelector('${D} .sh-doc').innerText.includes('The Vatican')`, Boolean);
      const out = await tab.eval(`document.querySelector('${D} .sh-leftout').innerText`);
      if (!/Left out \(1\)/.test(out) || !out.includes('The Vatican') || !out.includes('Put back')) fail(`the left out list reads "${out}"`);
      if (!(await tab.eval(`document.querySelector('${D} .sh-summary').innerText.includes('5 things') && document.querySelector('${D} .sh-summary').innerText.includes('1 thing.')`))) fail('the sentence does not count the thing left out');
      if (!(await tab.eval(`document.activeElement && document.activeElement.closest('.sh-leftout') !== null`))) fail('focus is lost after Leave out');
      // (The fixture's preview is long: bring Put back clear of the sheet's action bar, which stays at the bottom.)
      await tab.eval(`(() => { document.querySelector('${D} .sh-leftout button').scrollIntoView({ block: 'center' }); return true; })()`);
      await tab.click(`${D} .sh-leftout button`);
      await until(tab, `document.querySelector('${D} .sh-doc').innerText.includes('The Vatican')`, Boolean);
      await tab.click(`${D} li[data-id="plan:4"] .sh-leave`); // left out for good: the public copy must not have it
      await until(tab, `!document.querySelector('${D} .sh-doc').innerText.includes('Free evening')`, Boolean);
      // Make link: the people switch on, Never is a choice, a name, no password.
      await tab.click(`${D} input[data-kind="people"]`);
      await until(tab, `document.querySelector('${D} .sh-doc').innerText.includes('Anna and Per')`, Boolean);
      await tab.eval(`(() => { const i = document.querySelector('${D} input[type=text]'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
      await tab.typeInto(`${D} input[type=text]`, 'Family');
      await tab.click(`${D} .action-bar-save`);
      await tab.waitFor(`${D} .sh-address`);
      madeAddress = await tab.eval(`document.querySelector('${D} .sh-address').value`);
      const made = await tab.eval(`document.querySelector('${D}').innerText`);
      if (!/Link made/.test(made) || !/Copy address/.test(made) || !/Copy it now, or later from Links already made/.test(made) || !/A copy as of today/.test(made) || !/Ends \d/.test(made)) fail(`the made sheet reads "${made.replace(/\n/g, ' ').slice(0, 300)}"`);
      if (!madeAddress.startsWith(`${S.base}/shared/`)) fail(`the address shown is "${madeAddress}"`);
      say(`a link made through the Itinerary's own host: ${madeAddress.replace(/[A-Za-z0-9_-]{43}/, '<token>')}`);
      await tab.click(`${D} button`, 'Close');
      await until(tab, `document.querySelectorAll('${D}').length`, (v) => v === 0);
    } finally { await tab.close(); }
    const made1 = (await links())[0];
    if (!made1 || made1.name !== 'Family' || JSON.stringify([...made1.included].sort()) !== JSON.stringify(['confirm', 'people', 'plan']) || made1.leftOutCount !== 1 || !made1.ends) fail(`the link the sheet made is ${JSON.stringify(made1)}`);
    const days = made1.ends ? Math.round((Date.parse(made1.ends) - Date.parse(made1.at)) / 86400000) : null; // the server's clock, not this one's
    if (days !== 30) fail(`the link ends in ${days} days, not 30`);

    // ---- the public page ----
    const watch = (t) => {
      const seen = { errors: [], csp: [], external: [], failed: [] };
      t.cdp.listeners.push((m) => {
        if (m.sessionId !== t.sid) return;
        if (m.method === 'Log.entryAdded') { const e = m.params.entry; if (e.level === 'error' || e.level === 'warning') (/Content Security Policy|violat/i.test(e.text) ? seen.csp : seen.errors).push(`${e.text} ${e.url || ''}`); }
        if (m.method === 'Runtime.exceptionThrown') seen.errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
        if (m.method === 'Network.requestWillBeSent') { const u = m.params.request.url; if (!u.startsWith(S.base) && !/^(data|blob|about):/.test(u)) seen.external.push(u); }
        if (m.method === 'Network.loadingFailed' && !m.params.canceled) seen.failed.push(`${m.params.errorText} ${m.params.blockedReason || ''}`);
        if (m.method === 'Network.responseReceived' && m.params.response.status >= 400 && m.params.type !== 'Fetch' && !/\/api\/shared\//.test(m.params.response.url)) seen.failed.push(`${m.params.response.status} ${m.params.response.url}`);
      });
      return seen;
    };
    const publicTab = async (url, size, mode, seed = true) => {
      const { cdp } = browser;
      const t = new Tab(cdp, S.ctx);
      const { browserContextId } = await cdp.send('Target.createBrowserContext');
      t.contextId = browserContextId;
      const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
      t.targetId = targetId; t.sid = sessionId; t.size = size; t.mode = mode;
      const sx = (m, p) => cdp.send(m, p, sessionId);
      for (const d of ['Page', 'Runtime', 'Network', 'Log']) await sx(`${d}.enable`);
      const phone = size < 600;
      await sx('Emulation.setDeviceMetricsOverride', { width: size, height: phone ? 800 : 900, deviceScaleFactor: phone ? 2 : 1, mobile: phone });
      await sx('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: mode }] });
      if (seed) await sx('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('app.themeMode', ${JSON.stringify(mode)}); } catch (e) {}` });
      const seen = watch(t);
      await sx('Page.navigate', { url });
      return { t, seen };
    };
    const clean = (name, seen) => {
      const bad = [...seen.errors, ...seen.failed];
      if (bad.length) fail(`${name}: console or network errors: ${bad.slice(0, 4).join(' ; ')}`);
      if (seen.csp.length) fail(`${name}: content security policy violations: ${seen.csp.slice(0, 3).join(' ; ')}`);
      if (seen.external.length) fail(`${name}: requests to another site: ${seen.external.join(', ')}`);
    };
    for (const [size, mode] of [[1280, 'light'], [1280, 'dark'], [390, 'light'], [390, 'dark']]) {
      const { t, seen } = await publicTab(madeAddress, size, mode);
      try {
        await t.waitFor('.sd-doc');
        await sleep(500);
        const g = await t.eval(`({ title: document.querySelector('.sd-doc-title').innerText, when: document.querySelector('.sd-when').innerText, by: document.querySelector('.sh-by').innerText, rows: document.querySelectorAll('.sd-row').length, sections: document.querySelectorAll('.sd-section').length, text: document.querySelector('.sd-doc').innerText, doc: document.title,
          wide: document.documentElement.scrollWidth - window.innerWidth, h1: document.querySelectorAll('h1').length, print: !!document.querySelector('.sh-print'),
          dom: { styles: document.querySelectorAll('style').length, inlineScripts: [...document.scripts].filter((s) => !s.src).length, styleAttrs: document.querySelectorAll('[style]').length }, mode: document.documentElement.dataset.themeMode })`);
        if (g.title !== 'Rome in May' || g.doc !== 'Rome in May') fail(`${size}/${mode}: the title reads "${g.title}" and the tab "${g.doc}"`);
        if (g.when !== '3 to 9 May 2027') fail(`${size}/${mode}: when reads "${g.when}"`);
        if (!/^Shared by \S+ · A copy as of \d{1,2} [A-Z][a-z]+( \d{4})? · Ends \d{1,2} [A-Z][a-z]+( \d{4})?$/.test(g.by)) fail(`${size}/${mode}: the line under the title reads "${g.by}"`);
        if (g.rows !== 5 || g.sections !== 3) fail(`${size}/${mode}: ${g.rows} rows in ${g.sections} sections, not 5 in 3 (a row left out must not be there)`);
        for (const need of ['Fly to Rome', '10:40', 'XK3J9', 'Anna and Per', 'The Vatican', 'Arrive in the morning.', 'Pay the deposit', 'EUR 240']) if (!g.text.includes(need)) fail(`${size}/${mode}: the page lacks "${need}"`);
        for (const bad of ['EUR 199', 'quiet floor', 'Free evening', '<img src=x']) if (g.text.includes(bad)) fail(`${size}/${mode}: the page shows "${bad}", which was switched off or left out`);
        if (g.wide > 0) fail(`${size}/${mode}: the page scrolls sideways by ${g.wide}px`);
        if (g.h1 !== 1 || !g.print) fail(`${size}/${mode}: ${g.h1} h1 and Print ${g.print ? 'is' : 'is not'} there`);
        if (g.dom.styles || g.dom.inlineScripts || g.dom.styleAttrs) fail(`${size}/${mode}: the DOM has inline code: ${JSON.stringify(g.dom)}`);
        if (/map|weather/i.test(await t.eval(`document.body.innerHTML.replace(/<[^>]+>/g, ' ')`).catch(() => ''))) fail(`${size}/${mode}: the page mentions a map or weather`);
        if (size === 390) {
          const small = await t.eval(`[...document.querySelectorAll('.sh-print, .sd-body')].every((e) => e.getBoundingClientRect().right <= window.innerWidth)`);
          if (!small) fail('390: something runs past the right edge');
          const tap = await t.eval(`document.querySelector('.sh-print').getBoundingClientRect().height`);
          if (tap < 43) fail(`390: Print is ${tap}px tall`);
          const sw = await t.eval(`(() => { const r = document.querySelector('.sh-theme').getBoundingClientRect(); return { h: r.height, w: r.width, right: r.right }; })()`);
          if (sw.h < 43 || sw.w < 43 || sw.right > 390) fail(`390: the light or dark switch is ${sw.w}x${sw.h}px, right edge ${sw.right}`);
        }
        await shot(t, `public-${size}-${mode}`);
        if (size === 1280 && mode === 'dark') {
          await t.cdp.send('Emulation.setEmulatedMedia', { media: 'print', features: [{ name: 'prefers-color-scheme', value: 'dark' }] }, t.sid);
          const onPaper = await t.eval(`getComputedStyle(document.querySelector('.sh-print')).display`);
          if (onPaper !== 'none') fail(`Print shows on paper (${onPaper})`);
          await t.cdp.send('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-color-scheme', value: 'dark' }] }, t.sid);
        }
      } finally { await t.close(); }
      clean(`the public page at ${size}/${mode}`, seen);
    }
    // ---- the light or dark switch on the public page (GitHub #1547) ----
    {
      const { t, seen } = await publicTab(madeAddress, 1280, 'light', false); // a visitor who has picked nothing
      try {
        await t.waitFor('.sd-doc');
        await sleep(300);
        const bg = () => t.eval(`getComputedStyle(document.body).backgroundColor`);
        const modeNow = () => t.eval(`document.documentElement.dataset.themeMode`);
        const sw = '.sh-theme[role=switch]';
        const first = await t.eval(`(() => { const b = document.querySelector('${sw}'); return b ? { name: b.getAttribute('aria-label'), on: b.getAttribute('aria-checked'), tip: b.dataset.tip, h: b.getBoundingClientRect().height } : null; })()`);
        if (!first) fail('the public page has no light or dark switch');
        else {
          if (!first.name) fail('the light or dark switch has no name');
          if ((await modeNow()) !== 'light' || first.on !== 'false') fail(`nothing picked and the browser asks for light: the page shows ${await modeNow()}, switch on is ${first.on}`);
          const light = await bg();
          await t.eval(`document.querySelector('${sw}').focus()`);
          await t.cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }, t.sid);
          await t.cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }, t.sid);
          await sleep(300);
          const dark = await bg();
          if ((await modeNow()) !== 'dark' || dark === light) fail(`the switch (by keyboard) did not turn the page dark: mode ${await modeNow()}, background ${light} then ${dark}`);
          if ((await t.eval(`document.querySelector('${sw}').getAttribute('aria-checked')`)) !== 'true') fail('the switch does not say it is on in dark');
          if ((await t.eval(`localStorage.getItem('app.themeMode')`)) !== 'dark') fail('the pick is not kept in this browser');
          // Print stays on white paper in dark (GitHub #1546): the browser says it is about to print, the page goes light on white, then back.
          await t.cdp.send('Emulation.setEmulatedMedia', { media: 'print', features: [{ name: 'prefers-color-scheme', value: 'light' }] }, t.sid);
          await t.eval(`window.dispatchEvent(new Event('beforeprint'))`);
          const paper = await t.eval(`({ html: getComputedStyle(document.documentElement).backgroundColor, body: getComputedStyle(document.body).backgroundColor, ink: getComputedStyle(document.querySelector('.sd-doc')).color, sw: getComputedStyle(document.querySelector('${sw}')).display })`);
          if (paper.html !== 'rgb(255, 255, 255)' || paper.body !== 'rgb(255, 255, 255)') fail(`dark page on paper is ${paper.html} / ${paper.body}, not white`);
          if (paper.sw !== 'none') fail('the light or dark switch shows on paper');
          await shot(t, 'public-print-from-dark');
          await t.eval(`window.dispatchEvent(new Event('afterprint'))`);
          await t.cdp.send('Emulation.setEmulatedMedia', { media: '', features: [{ name: 'prefers-color-scheme', value: 'light' }] }, t.sid);
          await sleep(200);
          if ((await modeNow()) !== 'dark') fail(`after printing the page shows ${await modeNow()}, not the dark the visitor picked`);
          // The pick is remembered on reload, and a click turns it back.
          await t.cdp.send('Page.reload', {}, t.sid);
          await t.waitFor('.sd-doc');
          await sleep(300);
          if ((await modeNow()) !== 'dark' || (await bg()) !== dark) fail('the pick was not remembered on reload');
          await t.click(sw);
          await sleep(300);
          if ((await modeNow()) !== 'light' || (await bg()) !== light) fail('a second press did not turn the page light again');
        }
      } finally { await t.close(); }
      clean('the light or dark switch', seen);
    }
    // Nothing picked and the visitor's browser asks for dark: the page opens dark.
    {
      const { t } = await publicTab(madeAddress, 1280, 'dark', false);
      try {
        await t.waitFor('.sd-doc');
        if ((await t.eval(`document.documentElement.dataset.themeMode`)) !== 'dark') fail('with nothing picked the page does not follow a dark browser');
      } finally { await t.close(); }
    }
    say('the light or dark switch: by keyboard, kept in this browser, white on paper, follows the visitor\'s browser until picked');
    say('the public page: title, who shared it, the copy\'s day, the end, plain text, no sideways scroll, clean console, 1280 and 390, light and dark');
    {
      const info = await api('GET', `/api/shared/${madeAddress.split('/').pop()}`, undefined, 'none');
      if (info.json.kind !== 'page' || info.json.document.sections[1].rows.some((r) => r.id === 'plan:4')) fail('the server answer for the link is not the page kept');
    }

    // ---- the list of links, Update the shared copy, Turn off ----
    tab = await open(390, 'dark'); // a phone: the sheet in one column
    try {
      await until(tab, `!!(${frameHost})`, Boolean);
      await tab.eval(`(() => { const host = ${frameHost}; window.__doc = ${JSON.stringify({ ...DOC_FULL, title: 'Rome in May (new)' })}; host.share.page({ list: ${JSON.stringify(LIST)}, build: () => window.__doc }); return true; })()`);
      await tab.waitFor(`${D} .sd-doc`);
      const wide = await tab.eval(`(() => { const d = document.querySelector('${D}'); return { over: d.scrollWidth - d.clientWidth, doc: document.documentElement.scrollWidth - window.innerWidth, cols: getComputedStyle(d.querySelector('.sh-cols')).gridTemplateColumns.split(' ').length }; })()`);
      if (wide.over > 0 || wide.doc > 0 || wide.cols !== 1) fail(`390: the sheet is ${JSON.stringify(wide)}`);
      const tall = await tab.eval(`Math.min(...[...document.querySelectorAll('${D} .btn, ${D} .sdk-switch')].filter((b) => b.getClientRects().length).map((b) => b.getBoundingClientRect().height))`);
      if (tall < 20) fail(`390: a control in the sheet is ${tall}px tall`);
      await shot(tab, 'sheet-390-dark');
      await tab.click(`${D} .sh-side button`, 'Links already made');
      await tab.waitFor(`${D} .sh-links`);
      const list = await tab.eval(`[...document.querySelectorAll('dialog[open]')].pop().innerText`);
      for (const need of ['Family', 'Made by You', 'A copy as of today', 'Opened', 'Copy link', 'Update the shared copy', 'Turn off', 'Shares the plan, booking references and people', 'Leaves out notes, costs and 1 thing']) if (!list.includes(need)) fail(`the list of links lacks "${need}" ("${list.replace(/\n/g, ' ').slice(0, 400)}")`);
      await shot(tab, 'links-390-dark');
      await tab.eval(`(() => { window.__copied = ''; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied = t; } } }); return true; })()`);
      await tab.click(`${D}.sh-list-sheet .sh-link-actions button`, 'Copy link');
      if ((await until(tab, 'window.__copied', Boolean)) !== madeAddress) fail('Copy link did not copy the address the link was made with');
      if (!(await until(tab, `document.querySelector('${D}.sh-list-sheet .sh-said')?.innerText === 'Copied.'`, Boolean))) fail('Copy link does not say on the card that it copied');
      await tab.click(`${D}.sh-list-sheet .sh-link-actions button`, 'Update the shared copy');
      await tab.waitFor(`dialog.sh-page-sheet .sd-doc`, 'Rome in May (new)');
      await sleep(400);
      const upd = await tab.eval(`(() => { const d = [...document.querySelectorAll('dialog[open]')].pop(); return { text: d.innerText, kinds: [...d.querySelectorAll('input[data-kind]')].map((i) => i.dataset.kind + ':' + i.checked).join(','), ends: !!d.querySelector('[role=radiogroup]'), pw: !!d.querySelector('input[type=password]') }; })()`);
      if (!upd.text.includes('Update the shared copy') || !upd.text.includes('The address stays the same')) fail(`the update sheet reads "${upd.text.replace(/\n/g, ' ').slice(0, 200)}"`);
      if (upd.kinds !== 'plan:true,notes:false,confirm:true,costs:false,people:true') fail(`the update sheet starts with the switches ${upd.kinds}, not the link's`);
      if (upd.ends || upd.pw) fail('the update sheet offers an end or a password again');
      await tab.eval(`(() => { const d = [...document.querySelectorAll('dialog[open]')].pop(); d.querySelector('.action-bar-save').click(); return true; })()`);
      await until(tab, `document.querySelectorAll('dialog[open]').length`, (v) => v === 1, 8000);
    } finally { /* the list stays open for Turn off */ }
    const after = (await links())[0];
    if (!after || after.id !== made1.id) fail('Update the shared copy changed the link');
    {
      const token = madeAddress.split('/').pop();
      const info = await api('GET', `/api/shared/${token}`, undefined, 'none');
      if (info.status !== 200 || info.json.document.title !== 'Rome in May (new)') fail(`after Update the address gives "${info.json && info.json.document && info.json.document.title}", not the new copy`);
    }
    try {
      await tab.click(`${D} .sh-link-actions button`, 'Turn off');
      await tab.waitFor('dialog[open] button', 'Turn off');
      const ask = await tab.eval(`[...document.querySelectorAll('dialog[open]')].pop().innerText`);
      if (!/Turn off "Family"\?/.test(ask)) fail(`the Turn off question reads "${ask.replace(/\n/g, ' ')}"`);
      await tab.click('dialog[open] .btn-danger, dialog[open] button.btn-primary', 'Turn off');
      await until(tab, `!![...document.querySelectorAll('dialog[open]')].pop()?.innerText.includes('No links yet.')`, Boolean);
    } finally { await tab.close(); }
    if ((await links()).length) fail('Turn off left the link in the list');
    {
      const { t, seen } = await publicTab(madeAddress, 1280, 'light');
      try {
        await t.waitFor('.sdk-empty-title', 'This link has ended.');
      } finally { await t.close(); }
      void seen;
    }
    say('the list of links: Update the shared copy (same address, new copy) and Turn off ("This link has ended.")');

    // ---- Never ----
    tab = await open(1000, 'light');
    try {
      await until(tab, `!!(${frameHost})`, Boolean);
      await tab.eval(`(() => { ${frameHost}.share.page({ about: 'page-a', list: ${JSON.stringify(LIST)}, build: () => (${JSON.stringify(DOC_FULL)}) }); return true; })()`);
      await tab.waitFor(`${D} .sd-doc`);
      await tab.click(`${D} [role=radio]`, 'Never');
      await tab.click(`${D} .action-bar-save`);
      await tab.waitFor(`${D} .sh-address`);
      const never = await tab.eval(`document.querySelector('${D}').innerText`);
      if (!/Never ends/.test(never)) fail(`the made sheet for Never reads "${never.replace(/\n/g, ' ').slice(0, 200)}"`);
    } finally { await tab.close(); }
    const nl = (await links())[0];
    if (!nl || nl.ends !== null) fail(`a link made with Never has ends ${JSON.stringify(nl && nl.ends)}`);
    say('Never chosen: a link with no end');

    // ---- about: the links of one page ----
    if (!nl || nl.about !== 'page-a') fail(`the link made with about 'page-a' has about ${JSON.stringify(nl && nl.about)}`);
    {
      const other = await api('POST', `/api/modules/travel/shared-pages?space=${trip}`, { name: 'Other page', about: 'page-b', included: ['plan'], leftOut: [], document: DOC_FULL });
      if (other.status !== 201) fail(`a second link about page-b was not made: ${other.status} ${JSON.stringify(other.json)}`);
      const a = (await api('GET', `/api/modules/travel/shared-pages?space=${trip}&about=page-a`)).json.links.map((l) => l.name);
      if (a.length !== 1 || a.includes('Other page')) fail(`the links about page-a are ${JSON.stringify(a)}`);
    }
    tab = await open(1000, 'light');
    try {
      await until(tab, `!!(${frameHost})`, Boolean);
      for (const [about, want] of [['page-a', 1], ['page-c', 0]]) {
        await tab.eval(`(() => { ${frameHost}.share.page({ about: ${JSON.stringify(about)}, list: ${JSON.stringify(LIST)}, build: () => (${JSON.stringify(DOC_FULL)}) }); return true; })()`);
        await tab.waitFor(`${D} .sd-doc`);
        const btnText = await tab.eval(`[...document.querySelectorAll('${D} .sh-side button')].map((b) => b.innerText).find((t) => t.includes('Links already made')) || ''`);
        if (want ? btnText !== `Links already made (${want})` : btnText) fail(`about ${about}: the sheet offers "${btnText}", not ${want} link(s) of that page`);
        if (want) {
          await tab.click(`${D} .sh-side button`, 'Links already made');
          await tab.waitFor(`${D} .sh-links`);
          const names = await tab.eval(`[...[...document.querySelectorAll('dialog[open]')].pop().querySelectorAll('.sdk-card-title')].map((e) => e.innerText)`);
          if (names.length !== 1 || names.includes('Other page')) fail(`about ${about}: the list of links shows ${JSON.stringify(names)}`);
          await tab.eval(`(() => { [...document.querySelectorAll('dialog[open]')].pop().close(); return true; })()`);
        }
        await tab.eval(`(() => { for (const d of [...document.querySelectorAll('dialog[open]')]) d.close(); return true; })()`);
        await until(tab, `document.querySelectorAll('${D}').length`, (v) => v === 0);
      }
    } finally { await tab.close(); }
    say('about: a link carries it, and the sheet and its list show only that page\'s links');
  } finally {
    if (browser) { try { browser.child.kill(); } catch { /* gone */ } }
    if (server) await stopServer(server);
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* left behind */ }
  }
  return failures.length;
}

let code = 1;
try { code = await main(); } catch (err) { console.error(err); failures.push(`the check stopped: ${err.message}`); code = 1; }
if (failures.length) {
  for (const f of failures) console.error(`check-share-page-ui: FAIL ${f}`);
  process.exit(1);
}
say('ok');
process.exit(code);
