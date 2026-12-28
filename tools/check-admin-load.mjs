#!/usr/bin/env node
/*
 * check-admin-load.mjs -- the Manage page (and the other pages' main scripts) load and draw, in a headless browser against a
 * throwaway seeded server, at 1280 and 390. Why: a script that throws while it loads (for example a `let` read before its line
 * runs: "Cannot access 'x' before initialization") leaves a page blank, and no other check fails on it by name.
 *   - /admin, signed in as the owner: every top-level tab (Environment and its three parts, Template, Theme, the spaces tab,
 *     Roles, Users, Modules and each module's tab inside it, AI Assistant's among them, About, Log) is opened;
 *   - the Name field holds the environment's name, the Template switch has choices, and the Theme swatches are not all black;
 *   - the Template tab's pages (plan-templates-redesign.md, step 11a), each opened by its button and by its address, with its data
 *     drawn and no sideways scroll: the short Template page (the switch has no "none" and no Default, and no "Space templates" switch),
 *     Environment Basics and Experience Labels for a shipped template (read only, Copy to change it) and an owner's own (fields,
 *     Save), the list of templates (the shipped ones, the owner's own with Delete), and the Default Workspace (the layout picker, read only on a shipped template),
 *     Phases, Additional Reactions and Icons and Modules pages (step 11b);
 *   - each tab's main data is there (the template switch; the theme list; the spaces, the roles,
 *     the users, the modules; About's libraries with LiveKit and Node.js, a Licence text control, the version line and the Troubleshooting links);
 *   - for every page: no uncaught error, no console.error, no failed request to /api (status 400 or more) from load to the end;
 *   - the other pages' main scripts, each loaded with no uncaught error: the home and the space, a module's page, the sign-in
 *     page, the guest landing, the shared-file page, the host console's page, the product start page and the registration page (there only an
 *     uncaught error or a console.error counts, not a 404 the page asks for on purpose).
 *
 *   node tools/check-admin-load.mjs        (no Chromium: SKIPPED, exit 0; that is a skip, never a pass)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stopBrowser } from './browser-launch.mjs';
import { findBrowser, launch, freePort, stopServer, bootSeeded, Tab, sleep, driveScreen } from './shots.mjs';

const say = (...a) => console.log('check-admin-load:', ...a);
const failures = [];
const expect = (ok, text) => { if (!ok) failures.push(text); };

// Everything the page does wrong from now on: uncaught errors, console.error, and answers of 400 or more from /api.
function watch(tab) {
  const problems = [];
  const urls = new Map();
  const listener = (m) => {
    if (m.sessionId !== tab.sid) return;
    if (m.method === 'Runtime.exceptionThrown') problems.push('uncaught: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('console.error: ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
    if (m.method === 'Network.responseReceived') {
      const { url, status } = m.params.response;
      if (status >= 400 && new URL(url).pathname.startsWith('/api/')) problems.push(`HTTP ${status} from ${new URL(url).pathname}`);
      urls.set(m.params.requestId, url);
    }
  };
  tab.cdp.listeners.push(listener);
  return { problems, stop: () => { tab.cdp.listeners = tab.cdp.listeners.filter((f) => f !== listener); } };
}

async function main() {
  const bin = findBrowser();
  if (!bin) { say('SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return 0; }
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'admin-load-data-'));
  let server = null; let browser = null;
  try {
    const boot = await bootSeeded('travel', dataDir, await freePort());
    server = boot.server;
    const S = { base: server.base, ctx: boot.ctx, cookies: boot.cookies };
    const settings = await (await fetch(`${S.base}/api/settings`, { headers: { cookie: S.cookies.admin.map((c) => `${c.name}=${c.value}`).join('; ') } })).json();
    const envName = settings.settings.environmentName;
    expect(Boolean(envName), 'the throwaway environment has no name to compare with');

    // No company and no key, so the AI tab asks nobody outside (there is no network here) for a list of models.
    await fetch(`${S.base}/api/ai`, { method: 'PUT', headers: { cookie: S.cookies.admin.map((c) => `${c.name}=${c.value}`).join('; '), 'content-type': 'application/json', origin: S.base }, body: JSON.stringify({ provider: 'none', model: '', clearKey: true, source: 'custom', monthlyTokens: 0 }) });

    // One template of the owner's own, copied from a shipped template, so the pages show an editable one too.
    const asAdmin = { cookie: S.cookies.admin.map((c) => `${c.name}=${c.value}`).join('; '), 'content-type': 'application/json', origin: S.base };
    const copy = await fetch(`${S.base}/api/environment/templates`, { method: 'POST', headers: asAdmin, body: JSON.stringify({ from: 'travel', id: 'mine', name: 'Mine' }) });
    expect(copy.status === 201, `could not copy the Travel template: ${copy.status}`);

    // Every module that ships installed and on, so the Modules tab's Available chip counts 0: the case where the list
    // has nothing to show under it and says so (that line once threw on an element that was gone and the list stayed empty).
    const api = async (method, url, body) => (await fetch(`${S.base}${url}`, { method, headers: asAdmin, body: body ? JSON.stringify(body) : undefined })).json().catch(() => ({}));
    for (const b of (await api('GET', '/api/modules')).bundled || []) if (!b.installed && !b.notInPlan) await api('POST', `/api/modules/bundled/${encodeURIComponent(b.id)}/install`);
    for (const m of (await api('GET', '/api/modules')).modules || []) if (!m.enabled && !m.outdated) await api('PATCH', `/api/modules/${encodeURIComponent(m.id)}`, { enabled: true });
    const left = await api('GET', '/api/modules');
    say(`modules: ${(left.modules || []).length} installed, ${(left.modules || []).filter((m) => !m.enabled && !m.outdated).length} off, ${(left.bundled || []).filter((b) => !b.installed).length} not installed`);
    expect((left.bundled || []).every((b) => b.installed || b.notInPlan) && (left.modules || []).every((m) => m.enabled || m.outdated), 'could not set every module up and on, so the Available chip would not count 0');

    browser = await launch(bin);
    const open = async (size) => {
      const tab = new Tab(browser.cdp, S.ctx);
      await tab.open(size, 'dark', false);
      const settle = tab.settle.bind(tab); tab.settle = () => Promise.race([settle(), sleep(3000)]);
      return tab;
    };

    for (const size of process.env.ADMIN_LOAD_SIZE ? [Number(process.env.ADMIN_LOAD_SIZE)] : [1280, 390]) {
      const tab = await open(size);
      const w = watch(tab);
      const at = (what) => (text) => expect(false, `${size}, ${what}: ${text}`);
      try {
        // Watching starts before the page does, so a script that throws on load is seen.
        await driveScreen(tab, { as: 'admin', url: '/admin', wait: '#set-environment-name' }, S.base, S.cookies, S.ctx);
        await sleep(2000);
        const loaded = await tab.eval(`({
          name: document.getElementById('set-environment-name').value,
          templates: document.getElementById('template-select').options.length,
        })`);
        expect(loaded.name === envName, `${size}: the Name field is "${loaded.name}", not "${envName}"`);
        expect(loaded.templates > 0, `${size}: the Template switch has no choices`);
        const seen = (what) => { const n = w.problems.length; return () => w.problems.slice(n).forEach(at(what)); };

        // The Template tab's pages, by their buttons and by their addresses. Each draws its data and does not scroll sideways.
        const sideways = async (what) => { const w2 = await tab.eval(`document.documentElement.scrollWidth - document.documentElement.clientWidth`); expect(w2 <= 1, `${size}: ${what} scrolls sideways by ${w2} px`); };
        // A row of a page's tabs (Manage's Environment and Template rows): every tab inside the window, nothing scrolling sideways.
        // On a phone the row wraps and each tab's hit area (its box or its ::after) is 44 px tall; wider, it stays one line.
        const rowFits = async (id, what) => {
          const r = await tab.eval(`(() => { const v = innerWidth; const tabs = [...document.querySelectorAll('#${id} .subtab')].filter((b) => b.getClientRects().length);
            return { v, tabs: tabs.map((b) => { const a = getComputedStyle(b, '::after'); const q = b.getBoundingClientRect(); return { t: b.textContent.trim(), l: q.left, r: q.right, top: Math.round(q.top), h: Math.max(q.height, a.content !== 'none' && a.position === 'absolute' ? parseFloat(a.height) || 0 : 0) }; }) }; })()`);
          expect(r.tabs.length > 1, `${size}: ${what}: the row has no tabs drawn`);
          for (const t of r.tabs) {
            expect(t.l >= -0.5 && t.r <= r.v + 0.5, `${size}: ${what}: "${t.t}" is not inside the window (${Math.round(t.l)} to ${Math.round(t.r)} of ${r.v})`);
            if (size <= 640) expect(t.h >= 43.5, `${size}: ${what}: "${t.t}" is ${Math.round(t.h)} px tall (44 is the least)`);
          }
          if (size > 640) expect(new Set(r.tabs.map((t) => t.top)).size === 1, `${size}: ${what}: the row wraps on a wide screen`);
          await sideways(what);
        };
        const pages = async (sz, finish) => {
          const open2 = async (hash, ready, what) => {
            const left = seen(what);
            await tab.eval(`location.hash = ${JSON.stringify(hash)}`); await sleep(1200);
            expect(await tab.eval(ready), `${sz}: ${what} is not drawn (${hash})`);
            await sideways(what);
            // Colours are chosen with the SDK's picker everywhere on Manage, the theme editor too: no native colour input is shown.
            const native = await tab.eval(`[...document.querySelectorAll('input[type=color]')].filter((i) => i.getClientRects().length).map((i) => i.id || i.name || 'an input with no id')`);
            expect(native.length === 0, `${sz}: ${what} shows a native colour input (${native.join(', ')}); use host.ui.colorField`);
            left();
          };
          const box = (id, sel) => `document.querySelectorAll('#${id} ${sel}').length`;
          // Environment Basics: a shipped template is read only with Copy, the owner's own has fields and Save.
          await open2('template/project/basics', `${box('tpl-basics-box', '.tf-line')} === 4 && ${box('tpl-basics-box', 'input')} === 0 && !!document.querySelector('#tpl-basics-card [data-tpl-copy]') && document.querySelector('#tpl-basics-card [data-tpl-save]').hidden`, 'Environment Basics of a shipped template that is not the environment\'s');
          await open2('template/travel/basics', `${box('tpl-basics-box', '.tf-line')} === 4 && document.querySelector('#tpl-basics-box dd').textContent.trim() === 'Travel'`, 'Environment Basics of a shipped template');
          await open2('template/mine/basics', `${box('tpl-basics-box', 'input[data-tf=name]')} === 1 && document.querySelector('#tpl-basics-box [data-tf=name]').value === 'Mine' && ${box('tpl-basics-box', '.icon-grid button')} > 5 && !document.querySelector('#tpl-basics-card [data-tpl-save]').hidden && ${box('tpl-basics-box', 'select[data-tf=profile]')} === 1`, 'Environment Basics of an owner\'s own template');
          // Experience Labels: the editable words, the locked words read only with a reason, no verbs.
          await open2('template/project/labels', `${box('tpl-labels-box', '.tf-line')} - ${box('tpl-labels-box', '.tp-module-labels .tf-line')} === 10 && ${box('tpl-labels-box', '.tp-module-labels .tp-label-group')} >= 5 && ${box('tpl-labels-box', '.tf-locked-list .tf-line')} === 8 && ${box('tpl-labels-box', '.tf-locked > .sdk-hint')} === 1 && !/enter|layout/i.test(document.querySelector('.tf-locked-list').textContent) && ${box('tpl-labels-box', 'input')} === 0`, 'Experience Labels of a shipped template that is not the environment\'s');
          // The environment's own template (travel here) also has the Home page's word and the Lobby's name and description.
          await open2('template/travel/labels', `${box('tpl-labels-box', '.tf-line')} - ${box('tpl-labels-box', '.tp-module-labels .tf-line')} === 13 && ${box('tpl-labels-box', '.tf-locked-list .tf-line')} === 8`, 'Experience Labels of the environment\'s own template');
          await open2('template/mine/labels', `${box('tpl-labels-box', '[data-tf-word]')} === 2 && ${box('tpl-labels-box', 'input[data-tf=lobby-name]')} === 0 && ${box('tpl-labels-box', '.tf-locked-list .tf-line')} === 8`, 'Experience Labels of an owner\'s own template');
          await open2('template/list', `${box('tpl-list', 'li')} >= 4 && document.querySelector('#tpl-list li').dataset.tpl === 'games' && !document.querySelector('#tpl-list li:first-child [data-tpl-action=delete]') && !!document.querySelector('#tpl-list li[data-tpl=mine] [data-tpl-action=delete]') && /Used by this [a-z]+/i.test(document.getElementById('tpl-list').textContent) && !/Default for this/.test(document.getElementById('tpl-list').textContent) && !!document.querySelector('#template-import')`, 'the list of templates');
          // The pages of step 11b: the Default Workspace, Phases, Additional Reactions and Icons (the environment's set and the template's; the owner's own are in Look), Modules.
          // 12 rows: the template's own shared workspace and the workspaces of the modules it lists (Travel's copy lists the Conference and ten modules with one), none for a module it leaves out.
          await open2('template/mine/workspace', `${box('tpl-workspace-box', '[data-tab-id]')} === 12 && !document.querySelector('#tpl-workspace-box [data-tab-id=goals], #tpl-workspace-box [data-tab-id=schedule]') && !document.querySelector('#tpl-workspace-card [data-tpl-save]').hidden && ${box('tpl-workspace-box', '.layout-picker:not(.layout-picker-readonly)')} === 1`, 'the Default Workspace of an owner\'s own template, with the layout picker');
          // A shipped template's layout (plan-layout-picker.md, step 5): the picker read only, nothing in it to press, Copy to change it.
          await open2('template/travel/workspace', `${box('tpl-workspace-box', '.layout-picker-readonly')} === 1 && [...document.querySelectorAll('#tpl-workspace-box :is(.layout-picker-area, .layout-picker-row-main)')].filter((a) => a.getClientRects().length).map((a) => a.getAttribute('aria-label')).join('|') === 'Area 1 of 3: Itinerary|Area 2 of 3: Budget|Area 3 of 3: To-do' && [...document.querySelectorAll('#tpl-workspace-box button')].filter((b) => b.getClientRects().length).length === 0 && !!document.querySelector('#tpl-workspace-card [data-tpl-copy]')`, 'the Default Workspace of a shipped template, read only');
          await open2('template/mine/phases', `${box('tpl-phases-box', '[data-tp-measure]')} === 1`, 'the Phases of an owner\'s own template');
          await open2('template/games/phases', `${box('tpl-phases-box', 'input')} === 0 && ${box('tpl-phases-box', '.tf-line')} === 1`, 'the Phases of a shipped template with none');
          await open2('template/travel/reactions', `${box('tpl-reactions-box', '.tp-chip')} > 20 && !document.getElementById('tpl-own-additions')`, 'the Additional Reactions and Icons of the environment\'s template');
          await open2('look', `!document.getElementById('manage-content-look').hidden && document.querySelectorAll('#reactions-list .reaction-row').length > 100 && document.querySelectorAll('#icons-list .icon-row').length > 100 && !!document.getElementById('lists-reset') && !!document.getElementById('reactions-list') && !!document.getElementById('icons-list')`, 'Look\'s Reactions and icons');
          await open2('template/travel/modules', `${box('tpl-modules-box', '.tp-module')} > 3 && document.getElementById('module-names').children.length > 0 && !document.getElementById('module-names-section').hidden`, 'the Modules of the environment\'s template, with the module names');
          await open2('template/project/modules', `${box('tpl-modules-box', '.tp-module')} > 3 && ${box('tpl-modules-box', 'input')} === 0`, 'the Modules of a shipped template that is not the environment\'s');
          // The buttons of the strip reach the same pages.
          for (const part of await tab.eval(`[...document.querySelectorAll('#tpl-subtabs .subtab')].map((b) => b.dataset.tplPart)`)) {
            await click(`#tpl-subtabs .subtab[data-tpl-part="${part}"]`);
            expect(await tab.eval(`!document.getElementById('tpl-part-${part}').hidden`), `${sz}: the ${part} page of Template did not open`);
            await sideways(`the ${part} page of Template`);
          }
          await rowFits('tpl-subtabs', 'the Template row of tabs');
          // A copy through the page: the form takes a name and makes the template; Delete asks first and names what moves.
          await open2('template/list', `${box('tpl-list', 'li')} >= 4`, 'the list again');
          await tab.eval(`document.querySelector('#tpl-list li[data-tpl=travel] [data-tpl-action=copy]').click()`); await sleep(500);
          expect(await tab.eval(`!document.getElementById('tpl-copy-form').hidden && document.getElementById('tpl-copy-id').value.startsWith('travel-copy')`), `${sz}: Copy did not open its form with an id`);
          await tab.eval(`document.getElementById('tpl-copy-cancel').click()`);
          await tab.eval(`location.hash = 'template'`); await sleep(500);
          finish();
        };

        // Every section of the settings place (plan-settings-cleanup.md, step 3) by its own row: the old row of tabs is gone,
        // each row opens its section, the module places among them.
        const tabs = await tab.eval(`[...document.querySelectorAll('#manage-tabs .sdk-place-item')].filter((b) => !b.hidden).map((b) => b.dataset.tab)`);
        for (const want of ['basics', 'signin', 'joining', 'language', 'look', 'leftnav', 'roles', 'agents', 'template', 'ai', 'users', 'spaces', 'about', 'log', 'modules', 'module-conference', 'module-stream', 'module-assistant', 'you']) expect(tabs.includes(want), `${size}: no ${want} section`);
        // Account leads the list (Thomas, 2026-12-20); no Others: every module that is on has its own place, Conference first and
        // the rest by the name each is shown as.
        expect(tabs[0] === 'you' && !tabs.includes('others') && !(await tab.eval(`!!document.getElementById('manage-tab-others') || !!document.getElementById('others-list')`)), `${size}: the list does not start with Account, or Others is still there (${tabs.join(', ')})`);
        const placeNames = await tab.eval(`[...document.querySelectorAll('#manage-tabs .sdk-place-item[data-tab^="module-"]')].filter((b) => !b.hidden && b.dataset.tab !== 'module-conference').map((b) => b.textContent.trim())`);
        expect(placeNames.length > 2 && placeNames.every((n, i) => !i || placeNames[i - 1].localeCompare(n) <= 0), `${size}: the module places are not in order by name (${placeNames.join(', ')})`);
        // The Design System link (Thomas, 2026-12-21): a quiet row at the foot of the list (beside the selector on a phone), not a
        // section, opening the design system in a new tab, its icon on the right and its name saying so.
        const dsLink = await tab.eval(`(() => { const a = document.querySelector('#manage-link-design-system'); const nav = document.querySelector('#manage .sdk-place-nav'); if (!a) return null; return { href: a.getAttribute('href'), target: a.target, rel: a.rel, name: a.getAttribute('aria-label'), text: a.textContent.trim(), icon: !!a.querySelector('i.fa-arrow-up-right-from-square'), iconLast: a.lastElementChild.tagName === 'I', inList: !!a.closest('#manage-tabs'), isTab: a.getAttribute('role') === 'tab', hash: location.hash }; })()`);
        expect(dsLink && dsLink.href === '/design-system/' && dsLink.target === '_blank' && /noopener/.test(dsLink.rel) && dsLink.name === 'Design System, opens in a new tab' && dsLink.text === 'Design System' && dsLink.icon && dsLink.iconLast && !dsLink.inList && !dsLink.isTab, `${size}: the Design System link is missing or wrong (${JSON.stringify(dsLink)})`);
        // Left nav (Thomas, 2026-12-20) comes right after Look.
        expect(tabs.indexOf('leftnav') === tabs.indexOf('look') + 1, `${size}: Left nav is not right after Look (${tabs.join(', ')})`);
        expect(tabs.indexOf('module-conference') === tabs.indexOf('modules') + 1, `${size}: Conference's place is not first after Turn on`);
        expect(await tab.eval(`!document.getElementById('subtabs') && !document.getElementById('env-subtabs') && !document.getElementById('module-subtabs') && !document.querySelector('[id^="tab-"]')`), `${size}: the old row of tabs, or an old tab, is left`);
        const click = async (sel) => { await tab.eval(`document.querySelector(${JSON.stringify(sel)}).click()`); await sleep(700); };
        for (const t of tabs) {
          const done = seen(`the ${t} section`);
          await click(`#manage-tabs .sdk-place-item[data-tab="${t}"]`);
          expect(await tab.eval(`!document.getElementById('manage-content-${t}').hidden && document.getElementById('manage-tab-${t}').getAttribute('aria-selected') === 'true'`), `${size}: the ${t} section did not open`);
          if (size <= 400) expect(await tab.eval(`document.getElementById('manage-pick').value === ${JSON.stringify(t)} && !!document.getElementById('manage-pick').getClientRects().length`), `${size}: the phone selector does not show ${t}`);
          if (t === 'look') {
            // Each theme colour is a colour field (the SDK's colour chip) on its hidden input: each chip's tooltip is the theme's colour
            // and its swatch draws exactly that colour.
            const sw = await tab.eval(`[...document.querySelectorAll('#manage-content-look input[id^="theme-"][type=text]')].filter((i) => !i.disabled).map((i) => { const t = i.previousElementSibling; if (!t || !t.classList.contains('sdk-picker')) return [i.value, '', '']; const n = parseInt(i.value.slice(1), 16); return [i.value, t.dataset.tip, getComputedStyle(t.querySelector('.sdk-picker-sw')).backgroundColor, 'rgb(' + (n >> 16) + ', ' + ((n >> 8) & 255) + ', ' + (n & 255) + ')']; })`);
            expect(sw.length > 5 && sw.some(([v]) => v !== '#000000'), `${size}: the Theme swatches are all black (${sw.length} of them)`);
            expect(sw.every(([v, shown]) => shown && shown === v.toLowerCase()), `${size}: a Theme colour has no colour chip, or its chip does not name its colour`);
            expect(sw.every(([, , drawn, want]) => drawn === want), `${size}: a Theme colour chip does not draw exactly its colour (${JSON.stringify(sw.filter(([, , d, w]) => d !== w).slice(0, 3))})`);
            // Reactions and icons sit in Look now.
            expect(await tab.eval(`document.querySelectorAll('#manage-content-look #reactions-list .reaction-row').length > 100 && document.querySelectorAll('#manage-content-look #icons-list .icon-row').length > 100 && !!document.getElementById('lists-reset')`), `${size}: Look has no Reactions and icons`);
          }
          if (t === 'modules') {
            // Every filter chip draws something: cards, or the line that says there is none (a chip with a count of
            // 0 once threw on a lookup of an element that was gone, and the list stayed empty).
            for (const f of await tab.eval(`[...document.querySelectorAll('#module-filters [data-module-filter]')].map((b) => b.dataset.moduleFilter)`)) {
              expect(['all', 'updates', 'approval', 'configurable', 'available'].includes(f), `${size}: unexpected Modules filter ${f}`);
              await click(`#module-filters [data-module-filter="${f}"]`);
              expect(await tab.eval(`document.getElementById('modules-list').children.length`) > 0, `${size}: the Modules list drew nothing under the ${f} filter`);
            }
            expect(await tab.eval(`document.querySelectorAll('#module-filters [data-module-filter]').length`) === 5, `${size}: the Modules filter chips are not the five expected`);
            await click('#module-filters [data-module-filter="all"]');
          }
          if (t.startsWith('module-') && t !== 'module-conference') {
            // A module place: its card with the name it is shown as and Change, then its environment settings drawn in this section
            // (none for one with nothing to set here, the AI Assistant: no Settings heading either), then its permissions and versions.
            const id = t.slice('module-'.length);
            await sleep(800);
            const placed = await tab.eval(`(() => { const s = document.getElementById('manage-content-${t}'); return { card: s.querySelector('#module-tab-card [data-id="${id}"]') ? 1 : 0, shownAs: !!s.querySelector('#module-tab-card .module-shown-as a[href="#template-module-${id}"]'), more: !!s.querySelector('#module-tab-more [data-module-action="uninstall"]'), settings: s.querySelectorAll('#module-tab-settings .sdk-field, #module-tab-settings .sdk-choice-row, #module-tab-settings label').length, heading: !!s.querySelector('#module-tab-settings .sdk-section-title'), key: !s.querySelector('#stream-key-section')?.hidden }; })()`);
            expect(placed.card === 1 && placed.shownAs && placed.more, `${size}: the ${id} place has no card of ${id}, no Shown as with Change, or no Uninstall (${JSON.stringify(placed)})`);
            // A Settings heading only over settings: none with nothing under it, and Stream's (it has some) drawn.
            expect(placed.heading ? placed.settings > 0 : placed.settings === 0, `${size}: the ${id} place draws ${placed.heading ? 'a Settings heading with none of its settings' : 'settings with no heading'}`);
            if (id === 'assistant') expect(!placed.heading, `${size}: the ${id} place draws a Settings section with nothing to set`);
            if (id === 'stream') expect(placed.heading, `${size}: the ${id} place draws none of its settings`);
            expect(placed.key === (id === 'stream'), `${size}: the access key ${placed.key ? 'shows' : 'does not show'} in the ${id} place`);
          }
          if (t === 'module-conference') expect(await tab.eval(`!!document.querySelector('#manage-content-module-conference #conference-card > *') && !!document.querySelector('#manage-content-module-conference #set-max-quality')`), `${size}: Conference's place has no card or no call quality`);
          // The section's main data is drawn, not only free of errors.
          const data = {
            basics: `document.getElementById('set-environment-name').value.length`,
            template: `document.getElementById('template-select').options.length`,
            look: `document.getElementById('theme-select').options.length`,
            spaces: `document.querySelectorAll('#spaces > *').length`,
            roles: `document.querySelectorAll('#roles-table tr').length`,
            users: `document.querySelectorAll('#users > *').length`,
            modules: `document.querySelectorAll('#modules-list > *').length`,
            about: `document.querySelectorAll('#credits-list .credit').length`,
            you: `document.getElementById('you-name').textContent.trim().length`,
          }[t];
          if (data) expect(await tab.eval(data) > 0, `${size}: the ${t} section has none of its main data`);
          if (t === 'modules') {
            // The switch says what it does now: on in every <space> (plan-template-modules.md, "Pages").
            const sw = await tab.eval(`[...document.querySelectorAll('#modules-list .module-toggle')].map((l) => l.textContent.trim())`);
            expect(sw.length > 0 && sw.every((x) => /^On in every [a-z]+$/i.test(x)), `${size}: the Modules switch says ${JSON.stringify([...new Set(sw)])}, not "On in every <space>"`);
          }
          if (t === 'template') {
            // The short page: no "none", no Default, the shipped ones and the owner's own among the choices, and no switch for a space's own template.
            const main = await tab.eval(`({ values: [...document.getElementById('template-select').options].map((o) => o.value), chosen: document.getElementById('template-select').value, own: !!document.getElementById('set-space-templates') || !!document.getElementById('space-templates-section'), made: document.getElementById('template-made').textContent })`);
            expect(!main.values.includes('none') && !main.values.includes('default') && main.values.includes('games') && main.values.includes('travel') && main.values.includes('mine'), `${size}: the Template switch lists ${main.values.join(', ')}`);
            expect(!main.own && /Uses the .+ template/.test(main.made), `${size}: the short Template page is not drawn (${JSON.stringify(main)})`);
            await pages(size, () => {});
          }
          if (t === 'about') {
            await sleep(800);
            const about = await tab.eval(`(() => { const rows = [...document.querySelectorAll('#credits-list .credit')]; const names = rows.map((r) => r.querySelector('strong')?.textContent || ''); return { rows: rows.length, livekit: names.some((n) => /livekit/i.test(n)), node: !!document.querySelector('#credits-section a[href*="nodejs.org"]'), licence: [...document.querySelectorAll('#credits-list summary')].filter((x) => x.textContent === 'Licence text').length, version: document.querySelector('#manage-content-about [data-brand=version]').textContent.trim(), trouble: [...document.querySelectorAll('#manage-content-about a[href*="diag.html"], #manage-content-about a[href*="layout=1"]')].length, status: document.getElementById('credits-status').textContent }; })()`);
            expect(about.rows > 5 && about.livekit && about.node, `${size}: About lists too few libraries, or not LiveKit (a row) and Node.js (the intro's link) (${JSON.stringify(about)})`);
            expect(about.licence > 0, `${size}: About has no "Licence text" control`);
            expect(about.version.length > 0, `${size}: About has no version line`);
            expect(about.trouble >= 3, `${size}: About's Troubleshooting links are missing (${about.trouble})`);
          }
          done();
        }
        // The sections again by address, as a link opens them: a module's address lands on its place (the space panel's
        // "Open in Manage"), the assistant's on its own place too, AI on its own section, no address on Basics (not Account, first).
        for (const [hash, want] of [['basics', 'basics'], ['template', 'template'], ['look', 'look'], ['spaces', 'spaces'], ['roles', 'roles'], ['users', 'users'], ['modules/stream', 'module-stream'], ['modules/conference', 'module-conference'], ['modules/assistant', 'module-assistant'], ['ai', 'ai'], ['about', 'about'], ['modules', 'modules']]) {
          const done = seen(`#${hash}`);
          await tab.eval(`location.hash = ${JSON.stringify(hash)}`); await sleep(700);
          expect(await tab.eval(`!document.getElementById('manage-content-${want}').hidden`), `${size}: #${hash} did not open the ${want} section`);
          done();
        }
        // The page's own load, reload and all, with nothing wrong anywhere.
        const done = seen('the reload');
        await tab.cdp.send('Page.reload', {}, tab.sid);
        await tab.waitFor('#set-environment-name'); await sleep(1500);
        expect(await tab.eval(`document.getElementById('set-environment-name').value`) === envName, `${size}: after a reload the Name field is not "${envName}"`);
        done();
        for (const p of w.problems) if (!failures.some((f) => f.includes(p))) expect(false, `${size}, /admin: ${p}`);
        say(`${size}: /admin loads, ${tabs.length} sections open, ${loaded.templates} templates, name "${loaded.name}"`);
      } finally { w.stop(); await tab.close(); }

      // The other pages, one by one.
      const pages = [
        ['admin', '/'], ['admin', `/modules/travel?space=${S.ctx.trip}`], ['admin', `/?setup=${S.ctx.trip}`], ['mia', '/'],
        ['none', '/login'], ['none', '/guest'], ['none', '/shared/not-a-real-token'], ['none', '/host.html'], ['none', '/start.html'], ['none', '/register.html'],
      ];
      for (const [as, url] of pages) {
        const t = await open(size);
        const pw = watch(t);
        try {
          for (const c of S.cookies[as] || []) await t.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: S.base, httpOnly: true }, t.sid);
          await t.cdp.send('Page.navigate', { url: S.base + url }, t.sid);
          await sleep(2500);
          // These pages ask for things that may not exist (a host console on a one-environment install has no /api/host; a module
          // looks for a map or a moved key), so a 404 from /api is not a fault here; an uncaught error or a console.error is.
          const bad = pw.problems.filter((p) => !/^HTTP /.test(p));
          for (const p of bad) expect(false, `${size}, ${url} as ${as}: ${p}`);
          say(`${size}: ${url} (${as}) ${bad.length ? 'PROBLEM' : 'loads'}`);
        } finally { pw.stop(); await t.close(); }
      }
    }
  } finally {
    if (browser) { browser.cdp.ws.close(); await stopBrowser(browser.child, browser.dir); }
    if (server) await stopServer(server);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
  if (failures.length) { for (const f of [...new Set(failures)]) console.error('check-admin-load: FAIL ' + f); return 1; }
  say('OK');
  return 0;
}

main().then((c) => process.exit(c), (err) => { console.error(err); process.exit(1); });
