// check-phone-targets.mjs: what a thumb meets on a phone, measured in the running product (headless Chromium, the screenshot seed,
// a 375 px wide window, a touch screen). On a phone (640 px and narrower) the controls below must be at least 44 CSS px tall (and 44 wide where noted),
// by their box or by an enlarged hit area (a transparent ::after), and the brand link in the top bar must not be clipped by the
// left edge of the window. The 11-12 px text, the layout and the navigation are not judged here.
// The Dashboard (plan-project-dashboard.md, step 8) is measured at 360, 390 and 430, folded and with zone 3 open: every link, button and
// fold is 44 px, a tap 21 px over or under a control's middle never lands on another control, nothing is wider than the page, the pace
// chart is drawn, and no tab of the tab bar is current (the Dashboard is not a view of the canvas); a
// workspace picked from it shows its module, not the chat. The Conference, picked or continued to, shows the call. At 1000 on a touch screen the left
// rail's rows are centred under the project's mark.
// Usage: node tools/check-phone-targets.mjs. With no Chromium it says SKIPPED and exits 0 (a skip, never a pass).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findBrowser, launch, freePort, stopServer, bootSeeded, Tab, sleep, driveScreen } from './shots.mjs';

const say = (...a) => console.log('check-phone-targets:', ...a);
const WIDTH = 375;
const MIN = 44;
const failures = [];

// In the page: for each selector, every drawn match (in the document and its same-origin frames) with the largest of its box and its
// ::after, and the box's left and right edge in the top window.
const MEASURE = (specs) => `(() => {
  const specs = ${JSON.stringify(specs)};
  const out = {};
  const px = (v) => (parseFloat(v) || 0);
  const scan = (root, off) => {
    const doc = root.ownerDocument || root; const win = doc.defaultView;
    for (const [sel] of specs) {
      for (const e of root.querySelectorAll(sel)) {
        if (!e.getClientRects().length || win.getComputedStyle(e).visibility === 'hidden') continue;
        const b = e.getBoundingClientRect();
        if (!b.width && !b.height) continue;
        const a = win.getComputedStyle(e, '::after');
        const hit = a.content !== 'none' && a.position === 'absolute' ? { w: px(a.width), h: px(a.height) } : { w: 0, h: 0 };
        (out[sel] = out[sel] || []).push({ w: Math.max(b.width, hit.w), h: Math.max(b.height, hit.h), left: b.left + off.x, right: b.right + off.x, text: (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 24) });
      }
    }
    for (const e of root.querySelectorAll('*')) {
      if (e.shadowRoot) scan(e.shadowRoot, off);
      if (e.tagName === 'IFRAME') {
        try { if (e.contentDocument) { const r = e.getBoundingClientRect(); scan(e.contentDocument, { x: off.x + r.left, y: off.y + r.top }); } } catch { /* another origin */ }
      }
    }
  };
  scan(document, { x: 0, y: 0 });
  return { out, vw: innerWidth }; })()`;

const BAR = [['#notifications-bell', 'h', 'w'], ['#nav-toggle', 'h', 'w']];
const SCREENS = [
  // Home (plan-home-vision.md): the space cards and the ghost card (the Calendar tile and its month buttons left Home).
  { id: 'Home', as: 'mia', url: '/', wait: '.space-choice', specs: [...BAR, ['#spaces .space-choice', 'h'], ['#home-add-space', 'h']] },
  { id: 'a space page', as: 'mia', url: '/#join={trip}', wait: '[data-layout-tab][aria-label^="Working view,"]', space: true, specs: [...BAR, ['#phase-chip', 'h']] },
  // The phone drawer (plan-left-nav-cards.md, "Phone"): the menu button carries the space's name; in the drawer your places, All
  // projects, the project's cover card and its menu button (Leave), each workspace with its chevron, and in the foot the plus (New
  // workspace's menu).
  { id: 'the phone drawer', as: 'mia', url: '/#join={trip}', wait: '[data-layout-tab][aria-label^="Working view,"]', space: true,
    steps: [{ click: '#nav-toggle' }, { wait: '#space-nav-card-menu' }, { sleep: 600 }],
    specs: [...BAR, ['#space-nav a[data-place]', 'h'], ['#space-nav-all', 'h'], ['#space-nav .space-nav-current .sdk-space-card-link', 'h'], ['#space-nav-card-menu', 'h', 'w'], ['#space-nav [data-layout-tab]', 'h'], ['#space-nav .layout-tab-menu', 'h', 'w'], ['#space-nav .layout-tab-side', 'h', 'w'], ['#space-nav-add', 'h', 'w']] },
  // The same drawer out of a project (Home): your places and All projects (it shows Home's cards), the deck's rows as a tap
  // shows them (each row's shown look set here: a mouse here would open a project; check-left-column taps it), + New <space>.
  { id: 'the phone drawer on Home', as: 'mia', url: '/', wait: '.space-choice',
    steps: [{ click: '#nav-toggle' }, { wait: '#space-nav .sdk-space-deck .sdk-space-card-link' }, { sleep: 400 }, { eval: "document.querySelectorAll('#space-nav .sdk-space-deck-row').forEach((r) => r.classList.add('is-shown'))" }, { sleep: 500 }],
    specs: [...BAR, ['#space-nav a[data-place]', 'h'], ['#space-nav-all', 'h'], ['#space-nav .sdk-space-deck .sdk-space-card-link', 'h'], ['#space-nav-add-space', 'h']] },
  { id: 'Set up', as: 'admin', url: '/#join={trip}', wait: '[data-layout-tab][aria-label^="Working view,"]', space: true,
    steps: [{ click: '#nav-toggle' }, { click: '#setup' }, { wait: '#setup-pick' }, { sleep: 800 }],
    specs: [...BAR, ['#setup-pick', 'h'], ['#setup-delete', 'h'], ['#setup-save', 'h'], ['#setup-cancel-button', 'h'], ['#setup-bar-name', 'h']] },
  // At 390 the settings place's list is a selector at the top (plan-settings-cleanup.md, step 1): each section opens by address.
  { id: 'Set up, Basics', as: 'admin', url: '/?setup={trip}#details', wait: '#setup-content-details:not([hidden])', space: true,
    steps: [{ sleep: 800 }],
    specs: [['#setup-welcome-how [role=radio]', 'h'], ['#setup-welcome-preview', 'h'], ['#setup-welcome-field .sdk-more > summary', 'h']] },
  { id: 'Set up, Layout', as: 'admin', url: '/?setup={trip}#layout', wait: '#setup-layout-rows .setup-layout-row', space: true,
    steps: [{ sleep: 800 }],
    specs: [['#setup-layout-rows .setup-layout-pin', 'h', 'w'], ['#setup-layout-rows [data-move]', 'h', 'w']] },
  // The You group's Tabs (plan-settings-cleanup.md, decision 13): Remember the last tab I used, once the layouts are in.
  { id: 'Set up, Tabs', as: 'admin', url: '/?setup={trip}#you-tabs', wait: '#setup-remember-box:not([hidden]) #setup-remember-last', space: true,
    steps: [{ sleep: 800 }],
    specs: [['#setup-remember-last', 'h', 'w'], ['#setup-manage-tabs', 'h']] },
  // The Manage tabs sheet (plan-settings-cleanup.md, decision 15): a member's Remember the last tab I used, the same switch as Set up's.
  { id: 'Manage tabs', as: 'sam', url: '/#join={trip}', wait: '[data-layout-tab][aria-label^="Working view,"]', space: true,
    steps: [{ click: '#nav-toggle' }, { wait: '#space-nav-card-menu' }, { sleep: 400 }, { click: '#space-nav-add' }, { sleep: 300 }, { click: '.host-menu [role="menuitem"]', text: 'Manage tabs' }, { wait: '#manage-tabs-remember-box:not([hidden]) #manage-tabs-remember-last' }, { sleep: 400 }],
    specs: [['#manage-tabs-remember-last', 'h', 'w']] },
  { id: 'Set up, Conference', as: 'admin', url: '/?setup={trip}#module-conference', wait: '#setup-content-module-conference:not([hidden]) #setup-call-join', space: true,
    steps: [{ sleep: 1500 }],
    specs: [['#setup-content-module-conference select', 'h']] },
  { id: 'Set up, To-do', as: 'admin', url: '/?setup={trip}#module-todo', wait: '#setup-content-module-todo:not([hidden]) [data-fixed]', space: true,
    steps: [{ sleep: 1500 }],
    specs: [['#setup-content-module-todo input.sdk-switch', 'h', 'w']] },
  { id: 'Set up, Calendar', as: 'admin', url: '/?setup={trip}#module-calendar', wait: '#setup-content-module-calendar:not([hidden]) [data-key="defaultView"]', space: true,
    steps: [{ sleep: 1500 }],
    specs: [['#setup-content-module-calendar select', 'h']] },
  { id: 'Set up, You', as: 'admin', url: '/?setup={trip}#you-profile', wait: '#setup-content-you-profile:not([hidden])', space: true,
    steps: [{ sleep: 800 }],
    specs: [['#setup-content-you-profile .btn', 'h']] },
  { id: 'Set up, People', as: 'admin', url: '/?setup={trip}#members', wait: '#setup-content-members:not([hidden])', space: true,
    steps: [{ sleep: 800 }],
    specs: [['#setup-content-members button.btn', 'h']] },
  { id: 'Planner', as: 'mia', url: '/modules/travel?space={trip}', wait: '#module-frame >>> .day-add', specs: [...BAR, ['.jointadd', 'h', 'w'], ['.day-add', 'h'], ['.mf-switch-btn', 'h', 'w']] },
  { id: 'Manage, Basics', as: 'admin', url: '/admin#basics', wait: '#manage-content-basics:not([hidden])', specs: [...BAR, ['#manage-pick', 'h'], ['.slot-paste', 'h', 'w']] },
  { id: 'Manage, Template', as: 'admin', url: '/admin#template/list', wait: '#manage-content-template:not([hidden])', specs: [...BAR, ['#manage-pick', 'h'], ['#tpl-subtabs .subtab', 'h'], ['#tpl-list .btn', 'h'], ['#template-import', 'h']] },
  { id: 'Manage, Experience Labels', as: 'admin', url: '/admin#template/travel/labels', wait: '#manage-content-template:not([hidden])', specs: [['.tpl-head .btn', 'h'], ['#tpl-subtabs .subtab', 'h']] },
  { id: 'Manage, Turn on', as: 'admin', url: '/admin#modules', wait: '#manage-content-modules:not([hidden])', specs: [...BAR, ['#manage-pick', 'h']] },
];
const DASH_ALL = ['.sdk-dash-list a.sdk-row', '.sdk-dash-next-open', '.sdk-dash-fold-head', '.sdk-insight-link'];
const FOLDS = [{ eval: "document.querySelectorAll('.sdk-dash-fold').forEach((d) => { if (!d.open) d.querySelector('summary').click(); })" }, { sleep: 1200 }];
for (const width of [360, 390, 430]) {
  SCREENS.push({ id: `the Dashboard at ${width}`, as: 'mia', url: '/#join={trip}', wait: '#space-dashboard .sdk-dash-fold-head', space: true, width, dash: true, steps: [{ sleep: 800 }], specs: DASH_ALL.map((x) => [x, 'h', 'w']) });
  SCREENS.push({ id: `the Dashboard at ${width}, zone 3 open`, as: 'mia', url: '/#join={trip}', wait: '#space-dashboard .sdk-dash-fold-head', space: true, width, dash: true, steps: [{ sleep: 800 }, ...FOLDS], specs: [...DASH_ALL, '.sdk-door'].map((x) => [x, 'h', 'w']) });
}
// From the Dashboard a pick of the workspace waiting behind it (its drawer row; Continue takes the same way) shows its module, not the chat.
SCREENS.push({ id: 'a workspace picked from the Dashboard at 390', as: 'mia', url: '/#join={trip}', wait: '#space-dashboard .sdk-dash-fold-head', space: true, width: 390, pick: true,
  steps: [{ sleep: 800 }, { click: '#nav-toggle' }, { wait: '#space-nav-card-menu' }, { sleep: 600 }, { eval: "document.querySelector(`#layout-tabs > [data-layout-tab=\"${document.getElementById('canvas').dataset.workspace}\"]`).click()" }, { sleep: 1200 }], specs: [] });
// The Conference is the call on a phone (plan-workspaces.md, step 7): picked from the drawer while the chat shows, and by
// Continue on the Dashboard, the call shows and not the chat.
const PICK_CONFERENCE = [{ click: '#nav-toggle' }, { wait: '#space-nav-card-menu' }, { sleep: 600 }, { click: '#layout-tabs > [data-layout-tab="conference"]' }, { sleep: 900 }];
const TO_CHAT = [{ click: '#subnav-more' }, { sleep: 400 }, { click: '.sdk-bottom-sheet-tile', text: 'Chat' }, { sleep: 600 }]; // not one of Travel's four: in More
const AT_390 = { as: 'mia', url: '/#join={trip}', wait: '#space-dashboard .sdk-dash-fold-head', space: true, width: 390, call: true, specs: [] };
SCREENS.push({ id: 'the Conference picked over the chat at 390', ...AT_390, steps: [{ sleep: 800 }, ...TO_CHAT, ...PICK_CONFERENCE] });
SCREENS.push({ id: 'the left rail beside the Dashboard, a touch screen at 1000', as: 'mia', url: '/#join={trip}', wait: '#space-dashboard .sdk-dash-fold-head', space: true, width: 1000, rail: true, steps: [{ sleep: 800 }], specs: [] });
// Last, since it changes what mia's next entry opens on: the Conference remembered as her last workspace, the Dashboard her last place.
SCREENS.push({ id: 'Continue in Conference at 390', ...AT_390,
  before: [['remember-last', { remember: true }], ['last-layout', { layout: 'conference' }], ['last-layout', { dashboard: true }]],
  steps: [{ sleep: 800 }, { click: '#space-dashboard button', text: 'Continue in Conference' }, { sleep: 900 }] });

// In the page: what is wrong with the Dashboard as drawn, a line each.
const DASH = `(() => {
  const box = document.getElementById('space-dashboard'); const bad = [];
  const b = box.getBoundingClientRect(); const shown = (e) => e.getClientRects().length > 0;
  if (box.scrollWidth > box.clientWidth) bad.push('the page scrolls sideways (' + box.scrollWidth + ' in ' + box.clientWidth + ')');
  if (document.documentElement.scrollWidth > innerWidth) bad.push('the window scrolls sideways');
  for (const e of box.querySelectorAll('.sdk-dash *')) {
    if (!shown(e) || e.closest('.sdk-dash-card-picture, .visually-hidden, svg')) continue;
    const r = e.getBoundingClientRect();
    if (r.right > b.right + 1 || r.left < b.left - 1) bad.push('.' + e.className + ' is wider than the page');
  }
  const chart = box.querySelector('.sdk-dash-pace .sdk-burndown-chart');
  if (chart && !shown(chart)) bad.push('the pace chart is not drawn (it drops to its sentence only below 360)');
  const now = [...document.querySelectorAll('.sdk-tabbar-tab')].filter((t) => t.classList.contains('on') || t.getAttribute('aria-current'));
  if (!document.querySelector('.sdk-tabbar-tab')) bad.push('no tab bar');
  if (now.length) bad.push('the tab bar marks ' + now.map((t) => t.textContent.trim()).join(', ') + ' as current');
  const all = [...box.querySelectorAll('a[href], button, summary')].filter((e) => shown(e) && (e.tagName === 'SUMMARY' || !e.closest('details:not([open])')));
  for (const e of all) {
    e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect();
    for (const dy of [0, -21, 21]) {
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2 + dy);
      const hit = at && at.closest('a[href], button, summary');
      if (hit !== e) bad.push('a tap ' + dy + 'px from the middle of "' + e.textContent.trim().slice(0, 24) + '" lands on ' + (hit ? '"' + hit.textContent.trim().slice(0, 24) + '"' : 'nothing'));
    }
  }
  return { bad, controls: all.length };
})()`;
const PICK = `(() => {
  const now = [...document.querySelectorAll('.sdk-tabbar-tab')].filter((t) => t.getAttribute('aria-current'));
  const bad = [];
  if (!document.getElementById('space-dashboard').hidden) bad.push('the Dashboard still shows');
  if (now.length !== 1 || !now[0].dataset.module) bad.push('the current tab is ' + (now.map((t) => t.textContent.trim()).join(', ') || 'none') + ', not a module of the workspace');
  return { bad, controls: 1 };
})()`;
const CALL = `(() => {
  const shown = (id) => Boolean(document.getElementById(id)?.getClientRects().length);
  const bad = [];
  if (shown('space-dashboard')) bad.push('the Dashboard still shows');
  if (!shown('no-call-said')) bad.push('the call does not show');
  if (shown('messages')) bad.push('the chat shows');
  return { bad, controls: 1 };
})()`;
const RAIL = `(() => {
  const mark = document.querySelector('#space-nav .space-nav-current .sdk-space-mark'); const rows = [...document.querySelectorAll('#layout-tabs > .layout-tab')].filter((e) => e.getClientRects().length);
  const mid = (e) => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; };
  if (!mark || !rows.length) return { bad: ['no mark or no rows in the rail'], controls: 0 };
  const bad = rows.filter((e) => Math.abs(mid(e) - mid(mark)) > 2).map((e) => 'the row ' + (e.getAttribute('aria-label') || e.textContent.trim()) + ' is not centred under the mark');
  if (mark.getBoundingClientRect().bottom > rows[0].getBoundingClientRect().top) bad.push('the mark is not over the rows');
  return { bad, controls: rows.length };
})()`;

async function measure(browser, S, screen) {
  const WIDE = screen.width || WIDTH;
  const tab = new Tab(browser.cdp, S.ctx);
  await tab.open(WIDE, 'light', screen.space === true);
  const settle = tab.settle.bind(tab); tab.settle = () => Promise.race([settle(), sleep(3000)]);
  const send = (m, p) => tab.cdp.send(m, p, tab.sid);
  await send('Emulation.setDeviceMetricsOverride', { width: WIDE, height: 800, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  try {
    for (const [route, body] of screen.before || []) {
      const cookie = S.cookies[screen.as].map((c) => `${c.name}=${c.value}`).join('; ');
      const r = await fetch(`${S.base}/api/spaces/${S.ctx.trip}/${route}`, { method: 'PUT', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error(`PUT ${route} answered ${r.status}`);
    }
    await driveScreen(tab, screen, S.base, S.cookies, S.ctx);
    await sleep(800);
    const got = await tab.eval(MEASURE(screen.specs));
    const brand = await tab.eval(`(() => { const a = document.getElementById('brand-home-link'); if (!a) return null; const r = a.getBoundingClientRect(); return { left: r.left, right: r.right, vw: innerWidth }; })()`);
    const more = screen.dash ? await tab.eval(DASH) : screen.pick ? await tab.eval(PICK) : screen.call ? await tab.eval(CALL) : screen.rail ? await tab.eval(RAIL) : null;
    return { ...got, brand, more };
  } finally { await tab.close(); }
}

async function main() {
  const bin = findBrowser();
  if (!bin) { say('SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return 0; }
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-targets-'));
  let server = null; let browser = null; let measured = 0; let brands = 0;
  try {
    const boot = await bootSeeded('travel', dataDir, await freePort());
    server = boot.server;
    const S = { base: server.base, ctx: boot.ctx, cookies: boot.cookies };
    browser = await launch(bin);
    for (const screen of SCREENS) {
      let got;
      try { got = await measure(browser, S, screen); } catch (e) { failures.push(`${screen.id}: could not be opened (${String(e.message || e).slice(0, 120)})`); continue; }
      const wide = screen.width || WIDTH;
      if (got.more) { if (!got.more.controls) failures.push(`${screen.id}: no control was found`); measured += got.more.controls; for (const line of got.more.bad) failures.push(`${screen.id}: ${line}`); }
      for (const [sel, ...dims] of screen.specs) {
        const list = got.out[sel] || [];
        if (!list.length) { failures.push(`${screen.id}: nothing matched ${sel}, so nothing was measured`); continue; }
        for (const m of list) {
          measured++;
          if (dims.includes('h') && m.h < MIN - 0.5) failures.push(`${screen.id}: ${sel} "${m.text}" is ${Math.round(m.h)}px tall at ${wide} (44 is the least)`);
          if (dims.includes('w') && m.w < MIN - 0.5) failures.push(`${screen.id}: ${sel} "${m.text}" is ${Math.round(m.w)}px wide at ${wide} (44 is the least)`);
        }
      }
      if (got.brand) {
        brands++;
        if (got.brand.left < -0.5 || got.brand.right > got.brand.vw + 0.5) failures.push(`${screen.id}: #brand-home-link is clipped by the window (left ${Math.round(got.brand.left)}, right ${Math.round(got.brand.right)} of ${got.brand.vw})`);
      }
    }
    say(`${measured} controls measured, ${brands} brand links, on ${SCREENS.length} screens (${WIDTH} px wide unless the screen says)`);
    if (!brands) failures.push('no #brand-home-link was found on any screen');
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
