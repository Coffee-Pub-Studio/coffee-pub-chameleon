#!/usr/bin/env node
/*
 * check-agent-pages.mjs -- the agent pages (documentation/plans/plan-agent-access.md, step 2), live in headless Chromium against
 * throwaway servers (AGENT_TOKENS=true, and one without it):
 *   - Manage > Agents: with the server variable off it says so and offers no switch, no list and no "Add agent"; with it on, the owner
 *     turns the switch on (saved on the server), and "Add agent" appears above the list of every agent; Users lists people only;
 *   - Add agent (agent-add.js, #agents/add): "What are you connecting?" alone first; an app that signs in needs the address and steps
 *     and adds nothing; anything else needs a name and a lifetime, and Make token makes the agent and its token at once (two presses
 *     make one; a refusal is said in place; a reload or Back part way leaves nothing); the token's window (the token once, the steps
 *     of the chosen way only, the spaces to tick first, closing uncopied asks, leaving the page warns), then the agent's page, with
 *     the list behind Back;
 *   - the agent's page: its state, owner and rename, the Connection panel with Reconnect (a new token after a warning; an app that
 *     signed in is connected again from inside itself) and nothing to revoke, make or connect with; after Done and after a reload the
 *     token is on no page, and the server never tells it again; Turn off and Turn on (no Reconnect while it is off), Delete (typed
 *     confirm, says to remove it from the app too) and What it did (the log in plain words, notes for a line over its limit or a
 *     refused token, paged with Show older);
 *   - no Post in Chat switch: the agent's page says what agents may do is set on Roles (plan-agent-matrix.md); What it did
 *     reads the Chat lines (Read Chat, Posted in Chat, Refused post) and the Vault lines (Added a file to Vault, Refused file), and the Limits panel draws the file lines;
 *   - the Roles grid (plan-agent-matrix.md, step 2): the Agent column only when the server's `columns` has it; a cell on the server's
 *     `never.agent` list has no box (and is kept aligned); the Agents row has a box only under Agent; the sentence of what an agent
 *     never does is under the grid; a tick saves as it is clicked and is kept; the links to Roles resolve; 1280 and 390 wide;
 *   - set-up agents (plan-admin-agent.md, step 1): the Set-up agents switch only with AGENT_SETUP, the kind offered only while it
 *     is on, a set-up agent made from the page and shown as "Claude (admin's set-up agent)", and the grid's Set-up agent column (its two
 *     rows boxed only there, every other cell of it boxless, a tick saved);
 *   - the set-up agent's page (plan-admin-agent.md, step 4): Waiting for you with Approve and Decline (a 409's plain sentence, the list
 *     drawn again), Undo on each change (off with the server's reason; a made space asks "Remove this space?" first, Cancel keeps
 *     it), What it did in plain words with no person's name, a token window with no spaces to tick, what it has left today, the bell
 *     line's address opening the right agent, and no such lists on an ordinary agent's page; "Made by Claude (admin's set-up agent)" with Keep
 *     on Manage's spaces list and on Home (owners and the admin only, one question, Keep does not enter the space); 1280 and 390 wide;
 *   - the Limits panel (plan-agent-limits.md, step 2; own server with a ceiling above the default): the server's defaults as the
 *     placeholders and the ceiling as each field's max, what is left today, Save limits sending only what changed (an emptied field
 *     as null) and saying Saved with the server's numbers, a refused value showing the server's sentence and keeping the fields,
 *     "Use the server's numbers" sending null, a number above a lowered ceiling shown held ("Held to 60 by the server.") and never
 *     rewritten, the panel on a set-up agent's page too, none for a member or a space's moderator (the server's 403); 1280 and 390 wide;
 *   - a member has no Manage page and the server refuses them the agent's token and log (403);
 *   - a script-looking name, route, action, address, message and space name is drawn as text: no element is made, nothing runs;
 *   - a space's Set up, People: the agent is not among the members but under Agents in this space, as "<name> (<person>'s agent)", with no
 *     moderator tick, and Take off takes it out of the space;
 *   - at 390 wide: nothing scrolls sideways and the buttons on the agent's page and in the token dialog are at least 44 px tall
 *     (by their box or a hit area), and the page reads the same way.
 * `--shots=<dir>`: also writes pictures (the Users tab, the agent's page, the token dialog; dark, and light for the page and the dialog).
 * With no Chromium it says SKIPPED (not a pass).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stopBrowser } from './browser-launch.mjs';
import { findBrowser, launch, freePort, startServer, stopServer, Tab, sleep } from './shots.mjs';
import { waitForPage } from './lib/page-wait.mjs';
import { PASSWORD, TODAY } from './shots-seed.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildModule } = require('../server/module-build.js');

const say = (...a) => console.log('check-agent-pages:', ...a);
const failures = [];
const expect = (ok, text) => { if (!ok) failures.push(text); };
const shotsArg = process.argv.find((a) => a.startsWith('--shots='));
const SHOTS = shotsArg ? path.resolve(shotsArg.slice('--shots='.length)) : '';
const HOSTILE = '<img src=x onerror=window.__pwn=1>';
const NEVER_NOTE = 'Keep a lasting token secret, and reconnect if it leaks.'; // a helper: one sentence, 60 characters at most (check-forms)
const SPACE_NAME = 'Paris <b>trip</b>';

const jarOf = (res) => res.headers.getSetCookie().map((c) => { const [nv] = c.split(';'); const i = nv.indexOf('='); return { name: nv.slice(0, i), value: nv.slice(i + 1) }; });

// The token's window: the token once, how it stands, and the steps of the chosen way only (`route`), the first of them the spaces to
// tick (none for a set-up agent). Answers the token.
const WHERE = { code: 'This runs in a terminal on your own computer. Put the token only there, never in a chat.', form: "Put the token only in the app's own form, never in a chat.", script: "Put the token only in your tool's own settings, never in a chat." };
async function tokenWindow(t, { route, title, label, setup = false }) {
  const v = await t.eval(`(() => {
    const d = document.querySelector('dialog.agent-token-dialog[open]'); if (!d) return null;
    const views = [...d.querySelectorAll('[data-agent-route-view]')]; const p = views[0];
    return { title: d.querySelector('.sdk-dialog-title').textContent, first: d.querySelector('.sdk-dialog-body > p').textContent, token: d.querySelector('.agent-token-value').textContent,
      ends: d.querySelector('[data-agent-token-ends]').textContent, chip: d.querySelector('[data-agent-connected]').textContent, hints: [...d.querySelectorAll('.agent-token > p.hint')].map((x) => x.textContent),
      views: views.map((x) => x.dataset.agentRouteView), chooser: d.querySelectorAll('select').length, steps: [...p.querySelectorAll(':scope > ol > li')].map((li) => li.firstChild.textContent), ticks: p.querySelectorAll('ol > li:first-child [data-agent-space]').length,
      boxes: [...p.querySelectorAll('.agent-copy')].map((c) => ({ label: c.querySelector('p.hint').textContent, value: c.querySelector('.agent-copy-text').textContent, button: c.querySelector('button').textContent === 'Copy', inline: !c.getClientRects().length || c.querySelector('.agent-copy-text').getBoundingClientRect().right <= window.innerWidth + 1 && c.querySelector('button').getBoundingClientRect().right <= window.innerWidth + 1 })),
      closed: [...p.querySelectorAll('details')].every((x) => !x.open), focus: document.activeElement.dataset.agent || '', buttons: [...d.querySelectorAll('.sdk-dialog-foot button')].map((b) => b.textContent), wide: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  })()`);
  expect(!!v, `${label}: no token window`);
  if (!v) return '';
  const { token } = v;
  const origin = await t.eval('location.origin');
  expect(/^agt_[A-Za-z0-9_-]{43}$/.test(token), `${label}: the window shows no token`);
  expect(v.title === title && v.first === 'Copy the token now. It is shown once.' && v.focus === 'copy' && v.buttons.join() === 'Done', `${label}: the window reads ${JSON.stringify([v.title, v.first, v.focus, v.buttons])}`);
  expect(/^(Never expires|Ends [A-Z][a-z]{2} \d{1,2}, \d{4})\.$/.test(v.ends) && v.chip === 'Not used yet' && v.hints[1] === WHERE[route], `${label}: the end, the state or where the token goes reads ${JSON.stringify([v.ends, v.chip, v.hints])}`);
  expect(v.views.join() === route && v.chooser === 0, `${label}: the window shows the steps of ${v.views} and ${v.chooser} choosers, not ${route} alone`);
  expect(!/connector|Press Allow|Leave any token empty/.test(v.steps.join(' ')), `${label}: the window tells how to sign in, which would end the token just made`);
  expect(v.boxes.every((b) => b.button && b.inline) && v.closed && v.wide <= 1, `${label}: a copy box lacks its button or runs outside, a part is open, or the page scrolls sideways (${v.wide})`);
  const n = setup ? 0 : 1;
  expect(setup ? v.ticks === 0 : /^Choose the spaces it works in\. It sees nothing until you tick one\.$/.test(v.steps[0]), `${label}: the first step reads "${v.steps[0]}" with ${v.ticks} ticks`);
  const pairs = v.boxes.map((b) => `${b.label}=${b.value}`);
  const question = setup ? 'First question=Use the chameleon tools. Which templates can you use to make a space?' : 'First question=Use the chameleon tools. Which spaces can you see, and what is in the to-do list?';
  const header = `Header name=Authorization|Header value=Bearer ${token}`;
  if (route === 'code') expect(pairs[0] === `Command=claude mcp add --transport http chameleon ${origin}/mcp --header "Authorization: Bearer ${token}"` && pairs[1] === 'Start command=claude' && pairs[2].startsWith('.mcp.json=') && pairs[2].includes(token) && pairs[3] === question && pairs.length === 4 && v.steps.length === 3 + n, `${label}: the terminal steps are ${JSON.stringify([v.steps, pairs])}`);
  else if (route === 'form') expect(pairs.slice(0, 4).join('|') === `Name=chameleon|URL=${origin}/mcp|${header}` && pairs.slice(4, 8).join('|') === `Variable name=CHAMELEON_TOKEN|Windows (PowerShell)=setx CHAMELEON_TOKEN "${token}"|macOS (Terminal)=echo 'export CHAMELEON_TOKEN="${token}"' >> ~/.zshrc|Linux (shell)=echo 'export CHAMELEON_TOKEN="${token}"' >> ~/.bashrc` && pairs[8] === question && v.steps.length === 6 + n && /Settings, then MCP servers, then Add server, and choose Streamable HTTP/.test(v.steps[n]), `${label}: the form's steps are ${JSON.stringify([v.steps, pairs])}`);
  else expect(pairs.join('|') === `Address=${origin}/mcp|${header}` && v.steps.length === 2 + n, `${label}: the script's steps are ${JSON.stringify([v.steps, pairs])}`);
  return token;
}

async function main() {
  const bin = findBrowser();
  if (!bin) { say('SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return 0; }
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const dirs = [];
  const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-pages-')); dirs.push(d); return d; };
  let server = null; let plain = null; let browser = null; let exp = null; let setup = null; let rev = null; let lim = null;
  try {
    plain = await startServer(tmp(), await freePort(), 'first', { AGENT_TOKENS: '' });
    const dataDir = tmp();
    server = await startServer(dataDir, await freePort(), 'first', { AGENT_TOKENS: 'true' });
    const jars = {};
    const call = async (as, method, url, body, srv = server, bearer = null) => {
      const headers = { 'content-type': 'application/json', accept: 'application/json', origin: srv.base };
      if (bearer) headers.authorization = `Bearer ${bearer}`;
      else if (jars[`${srv.base}|${as}`]) headers.cookie = jars[`${srv.base}|${as}`].map((c) => `${c.name}=${c.value}`).join('; ');
      const res = await fetch(srv.base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      let json = null; try { json = await res.json(); } catch { /* none */ }
      return { status: res.status, json, res };
    };
    const signIn = async (login, srv = server) => {
      const r = await call('__none', 'POST', '/api/login', { login, password: PASSWORD }, srv);
      expect(r.status === 200, `cannot sign in as ${login}: ${r.status}`);
      jars[`${srv.base}|${login}`] = jarOf(r.res);
    };
    await signIn('admin'); await signIn('admin', plain);
    expect((await call('admin', 'POST', '/api/users', { login: 'mia', displayName: 'Mia', role: 'member', password: PASSWORD })).status === 201, 'could not make the member');
    await signIn('mia');
    const space = (await call('admin', 'POST', '/api/spaces', { name: SPACE_NAME, description: '', members: [] })).json.space;

    browser = await launch(bin);
    const open = async (size, mode, as, srv = server) => {
      const tab = new Tab(browser.cdp, {});
      await tab.open(size, mode, false);
      for (const c of jars[`${srv.base}|${as}`] || []) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: srv.base, httpOnly: true }, tab.sid);
      const problems = [];
      tab.cdp.listeners.push((m) => {
        if (m.sessionId !== tab.sid) return;
        if (m.method === 'Runtime.exceptionThrown') problems.push('uncaught: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
      });
      tab.problems = problems;
      tab.srv = srv;
      return tab;
    };
    // Through a blank page first, so an address that differs only by its #part is a real load, as a reload is.
    const go = async (tab, url) => { await tab.cdp.send('Page.navigate', { url: 'about:blank' }, tab.sid); await sleep(100); await tab.cdp.send('Page.navigate', { url: tab.srv.base + url }, tab.sid); await sleep(300); await tab.settle(); if (url.includes('#agent/') && !url.endsWith('/nobody')) await tab.waitFor('[data-agent-title]:not(:empty)', '', 40000).catch(() => {}); }; // the agent's page has drawn before a step reads it
    const shot = async (tab, name, full = true) => { if (SHOTS) fs.writeFileSync(path.join(SHOTS, `${name}.png`), await tab.shoot(full)); };
    const text = (tab, sel) => tab.eval(`(document.querySelector(${JSON.stringify(sel)}) || {}).textContent || ''`);
    const hiddenOf = (tab, sel) => tab.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !e || e.hidden || !e.getClientRects().length; })()`);
    const waitText = (tab, sel, want, ms) => waitForPage(tab, async () => (await text(tab, sel)).includes(want), { timeoutMs: ms, soft: true }).then(Boolean); // tools/lib/page-wait.mjs, 30 s
    const dialogOpen = (tab) => tab.eval(`!!document.querySelector('dialog[open]')`);
    const waitDialog = (tab, on, ms) => waitForPage(tab, async () => (await dialogOpen(tab)) === on, { timeoutMs: ms, soft: true }).then(Boolean); // tools/lib/page-wait.mjs, 30 s
    const wide = (tab) => tab.eval(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
    // The tallest of a control's box and its enlarged hit area (a transparent ::after), as check-phone-targets measures it.
    const hit = (tab, sel) => tab.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return 0; const b = e.getBoundingClientRect(); const cut = getComputedStyle(e).overflow !== 'visible'; const grown = ['::before', '::after'].map((w) => { const a = getComputedStyle(e, w); return !cut && a.content !== 'none' && a.position === 'absolute' ? parseFloat(a.height) || 0 : 0; }); return Math.max(b.height, ...grown); })()`);
    // A click after the control is brought to the middle of the window: nearest would leave it under the top bar's tabs.
    const press = async (tab, sel) => { await tab.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (e) e.scrollIntoView({ block: 'center' }); })()`); await sleep(100); await tab.click(sel); };
    const choose = (tab, sel, value) => tab.eval(`(() => { const s = document.querySelector(${JSON.stringify(sel)}); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true })); return s.value; })()`);
    const inPage = (tab, secret) => tab.eval(`document.documentElement.outerHTML.includes(${JSON.stringify(secret)}) || document.body.innerText.includes(${JSON.stringify(secret)})`);
    const warns = (tab) => tab.eval(`(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })()`);
    // Copies the token (the clipboard stood in for: headless Chromium has none) and closes its window.
    const copyAndClose = async (tab, label) => {
      await tab.eval(`Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (x) => { window.__copied = x; } } })`);
      const shown = await text(tab, '.agent-token-value');
      await press(tab, 'dialog [data-agent="copy"]');
      expect(await waitForPage(tab, async () => await tab.eval('window.__copied') === shown, { soft: true }), `${label}: Copy did not copy the token`);
      expect(!(await warns(tab)), `${label}: leaving still warns once the token was copied`);
      await press(tab, '[data-agent="token-done"]');
      expect(await waitDialog(tab, false), `${label}: Done did not close the token window`);
      expect(!(await inPage(tab, shown)), `${label}: the token is still on the page after Done`);
    };
    // Reconnect on an agent's page, up to the new token's window.
    const reconnect = async (tab, { route = 'code', life = '30d' } = {}) => {
      await tab.waitFor('[data-agent="reconnect"]:not([hidden])');
      await press(tab, '[data-agent="reconnect"]');
      await tab.waitFor('dialog[open] .agent-reconnect');
      await choose(tab, 'dialog [data-agent-route]', route);
      await choose(tab, 'dialog [data-agent-lifetime]', life);
      await press(tab, 'dialog [data-ok]');
      await tab.waitFor('dialog.agent-token-dialog[open]');
    };
    // Holds the answer of the next token made (`url`, a pattern) until window.__answer(): the server has done it, the page does not know yet.
    const holdAnswer = (tab, url) => tab.eval(`(() => { const real = window.fetch; window.__held = false; window.fetch = async (u, o) => { const r = await real(u, o); if (o && o.method === 'POST' && ${url}.test(u)) { window.fetch = real; window.__held = true; await new Promise((go) => { window.__answer = go; }); } return r; }; })()`);
    const connectionOf = (tab) => tab.eval(`(() => { const g = (s) => { const e = document.querySelector('#agent-page ' + s); return !e || e.hidden || !e.getClientRects().length ? '' : e.textContent; }; return { state: g('[data-agent-state]'), owner: g('[data-agent-owner]'), way: g('[data-agent-way]'), ended: g('[data-agent-ended]'), used: g('[data-agent-used]'), life: g('[data-agent-life]'), ending: g('[data-agent-ending]'), hint: g('[data-agent-reconnect-hint]'), reconnect: g('[data-agent="reconnect"]'), del: g('[data-agent="delete-ended"]'), primary: document.querySelector('[data-agent="reconnect"]').classList.contains('btn-primary') }; })()`);
    const pwn = (tab) => tab.eval(`window.__pwn === undefined ? 0 : 1`);

    // ---- the server's variable off: the section says so, nothing to switch or add ----
    {
      const tab = await open(1280, 'dark', 'admin', plain);
      await go(tab, '/admin#agents'); // the switches are in Manage's Agents section (plan-settings-cleanup.md, step 3)
      await tab.waitFor('#agents-off-server:not([hidden])').catch(() => {});
      expect(!(await hiddenOf(tab, '#agents-off-server')), 'the server variable is off and the page does not say so');
      const offSays = `${(await text(tab, '#agents-off-server .sdk-hint')).trim()} | ${(await text(tab, '#agents-off-server .sdk-more-body')).trim()}`;
      expect(offSays === 'Agents are off on this server. | The person who runs the server sets AGENT_TOKENS=true and restarts it.', `the off-server sentence is "${offSays}"`);
      expect(await hiddenOf(tab, '#agents-on-server') && await hiddenOf(tab, '#add-agent-toggle'), 'the server variable is off and the page still offers the switch or "Add agent"');
      expect(tab.problems.length === 0, `server variable off: ${tab.problems.join('; ')}`);
      await tab.close();
    }

    // ---- the Limits panel (plan-agent-limits.md, step 2): own server, the ceiling for reads a minute and writes a day above the default ----
    {
      const failedBefore = failures.length;
      const dir = tmp(); const port = await freePort();
      const env = { AGENT_TOKENS: 'true', AGENT_SETUP: 'true', AGENT_MAX_READS_PER_MINUTE: '100', AGENT_MAX_WRITES_PER_DAY: '400' };
      lim = await startServer(dir, port, 'first', env);
      await signIn('admin', lim);
      const adm = (method, url, body) => call('admin', method, url, body, lim);
      expect((await adm('PATCH', '/api/settings', { agents: true, setupAgents: true })).status === 200, 'limits: could not turn Agents on');
      const ag = (await adm('POST', '/api/users', { agent: true })).json.user;
      const sag = (await adm('POST', '/api/users', { agent: true, kind: 'setup' })).json.user;
      expect(ag && sag && sag.kind === 'setup', 'limits: could not make the two agents');
      const made2 = {};
      for (const [login, displayName] of [['mia', 'Mia'], ['max', 'Max']]) { const r = await adm('POST', '/api/users', { login, displayName, role: 'member', password: PASSWORD }); expect(r.status === 201, `limits: could not make ${login}`); made2[login] = r.json.user; }
      const camp = (await adm('POST', '/api/spaces', { name: 'Camp', description: '', members: [made2.max.key, ag.key] })).json.space;
      expect((await adm('PATCH', `/api/users/${made2.max.key}/spaces/${camp.id}`, { level: 'moderator' })).status === 200, 'limits: could not make Max a moderator');
      await signIn('mia', lim); await signIn('max', lim);
      // Three reads by the agent itself, so there is something used today.
      const made = await adm('POST', `/api/users/${ag.key}/token`, { expires: '30d' });
      expect(typeof made.json.token === 'string', 'limits: could not make a token');
      for (let i = 0; i < 3; i++) expect((await call('__none', 'GET', '/api/agent/me', undefined, lim, made.json.token)).status === 200, 'limits: the agent could not read its limits');
      const used = (await adm('GET', `/api/users/${ag.key}/agent-log`)).json.usedToday;
      expect(used && used.reads >= 3 && used.writes === 0, `limits: the log's usedToday is ${JSON.stringify(used)}`);
      const KEYS = ['reads.perMinute', 'reads.perDay', 'writes.perMinute', 'writes.perDay'];
      const view = (t) => t.eval(`(() => {
        const p = document.querySelector('[data-agent-own-limits]');
        const f = (k) => document.querySelector('[data-agent-limit="' + k + '"]');
        const keys = ${JSON.stringify(KEYS)};
        const clear = document.querySelector('[data-agent="limits-clear"]');
        const st = p.querySelector('[data-agent-limits-status]');
        return { shown: !p.hidden && p.getClientRects().length > 0, title: p.querySelector('h2').textContent,
          labels: keys.map((k) => f(k).closest('label').firstChild.textContent.trim()), values: keys.map((k) => f(k).value), placeholders: keys.map((k) => f(k).placeholder), max: keys.map((k) => f(k).max), min: keys.map((k) => f(k).min),
          held: keys.map((k) => { const n = f(k).closest('label').querySelector('[data-agent-held]'); return n.hidden ? '' : n.textContent; }),
          hint: p.querySelector('[data-agent-limits-hint]').textContent, left: [...p.querySelectorAll('[data-agent-left] li')].map((li) => li.textContent),
          save: p.querySelector('[data-agent="limits-save"]').textContent, clear: clear.textContent, clearShown: !clear.hidden && clear.getClientRects().length > 0, status: st.textContent, statusError: st.classList.contains('error') };
      })()`);
      const typeIn = (t, key, value) => t.eval(`(() => { const i = document.querySelector('[data-agent-limit="${key}"]'); i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      const bodies = (t) => t.eval(`window.__limitBodies.slice()`);
      const userNow = async () => (await adm('GET', `/api/users/${ag.key}`)).json.user;
      const fmt = (n) => n.toLocaleString('en-US');

      const t = await open(1280, 'dark', 'admin', lim);
      await go(t, `/admin#agent/${ag.key}`);
      await t.waitFor('[data-agent-own-limits]:not([hidden])');
      await t.waitFor('[data-agent-left] li');
      await t.eval(`(() => { window.__limitBodies = []; const f = window.fetch; window.fetch = (u, o) => { if (o && o.method === 'PATCH' && /limits/.test(String(o.body))) window.__limitBodies.push(String(o.body)); return f(u, o); }; })()`);
      let v = await view(t);
      expect(v.shown && v.title === 'Limits', `limits: the panel is ${JSON.stringify({ s: v.shown, t: v.title })}`);
      expect(v.labels.join('|') === 'Reads a minute|Reads a day|Writes a minute|Writes a day', `limits: the labels are ${v.labels.join('|')}`);
      expect(v.placeholders.join() === '60,3000,20,300' && v.values.every((x) => x === ''), `limits: the placeholders are ${v.placeholders} and the values ${JSON.stringify(v.values)}`);
      expect(v.max.join() === '100,3000,20,400' && v.min.every((x) => x === '1'), `limits: the fields' max is ${v.max} and min ${v.min}`);
      expect(v.hint === "Leave a field empty to use the server's number. The most this server allows: 100 and 3,000 reads, 20 and 400 writes.", `limits: the hint is "${v.hint}"`);
      expect(v.save === 'Save limits' && v.clear === "Use the server's numbers" && !v.clearShown, `limits: the buttons are ${v.save} / ${v.clear} (clear shown: ${v.clearShown})`);
      expect(v.held.every((x) => x === ''), `limits: a held note shows with nothing held: ${v.held}`);
      // An ordinary agent also has the Vault's file lines (#1758), from the numbers the log answer carries in `usedToday.files`; whole megabytes here.
      const uf = used.files;
      const mb = (n) => `${n / 1048576} MB`;
      expect(uf && Number.isInteger(uf.perDay) && Number.isInteger(uf.bytesPerDay) && Number.isInteger(uf.fileBytes), `limits: the log's usedToday.files is ${JSON.stringify(uf)}`);
      expect(v.left.join('|') === [`Reads left today: ${fmt(3000 - used.reads)} of 3,000`, 'Writes left today: 300 of 300', `Files left today: ${fmt(uf.perDay - uf.usedToday)} of ${fmt(uf.perDay)}, up to ${mb(uf.fileBytes)} each`, `File size left today: ${mb(uf.bytesPerDay - uf.bytesToday)} of ${mb(uf.bytesPerDay)}`].join('|'), `limits: what is left reads ${JSON.stringify(v.left)}`);
      expect(await t.eval(`(() => { const p = document.querySelector('[data-agent-own-limits]'); const c = document.querySelector('[data-agent-connection]'); const w = document.querySelector('[data-agent-changes-section]'); return !!(c.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_FOLLOWING) && !!(p.compareDocumentPosition(w) & Node.DOCUMENT_POSITION_FOLLOWING); })()`), 'limits: the panel is not between Connection and What it changed');
      await shot(t, 'limits-1280-dark');

      // Save: only the fields that changed, and the server's numbers come back.
      await typeIn(t, 'reads.perMinute', '90'); await typeIn(t, 'writes.perDay', '150');
      await press(t, '[data-agent="limits-save"]');
      expect(await waitText(t, '[data-agent-limits-status]', 'Saved'), 'limits: Save limits did not say Saved');
      expect((await bodies(t)).join('|') === '{"limits":{"reads":{"perMinute":90},"writes":{"perDay":150}}}', `limits: the body sent was ${(await bodies(t)).join('|')}`);
      expect(JSON.stringify((await userNow()).limits) === '{"reads":{"perMinute":90},"writes":{"perDay":150}}', `limits: the server keeps ${JSON.stringify((await userNow()).limits)}`);
      v = await view(t);
      expect(v.values.join() === '90,,,150' && v.clearShown && !v.statusError, `limits: after Save the fields are ${JSON.stringify(v.values)}, clear shown ${v.clearShown}`);
      expect(v.left[1] === 'Writes left today: 150 of 150', `limits: after Save what is left reads ${JSON.stringify(v.left)}`);
      await shot(t, 'limits-saved-1280-dark');

      // A refused value: the server's sentence as given, the fields kept, nothing stored.
      for (const [key, value, sentence] of [['reads.perMinute', '101', 'Reads a minute can be at most 100 on this server.'], ['reads.perMinute', '0', 'A limit is a whole number of 1 or more.'], ['reads.perDay', '50', "Reads a minute can't be more than reads a day."]]) {
        await typeIn(t, key, value);
        await press(t, '[data-agent="limits-save"]');
        expect(await waitText(t, '[data-agent-limits-status]', sentence), `limits: ${key}=${value} did not show "${sentence}" (it shows "${await text(t, '[data-agent-limits-status]')}")`);
        v = await view(t);
        expect(v.statusError && v.values[KEYS.indexOf(key)] === value, `limits: after the refusal of ${key}=${value} the status error is ${v.statusError} and the field ${v.values[KEYS.indexOf(key)]}`);
        expect(JSON.stringify((await userNow()).limits) === '{"reads":{"perMinute":90},"writes":{"perDay":150}}', `limits: a refused ${key}=${value} changed the server's numbers`);
        await typeIn(t, key, key === 'reads.perMinute' ? '90' : '');
      }
      if (SHOTS) { await typeIn(t, 'reads.perMinute', '101'); await press(t, '[data-agent="limits-save"]'); await waitText(t, '[data-agent-limits-status]', 'at most 100'); await shot(t, 'limits-refused-1280-dark'); await typeIn(t, 'reads.perMinute', '90'); }

      // An emptied field is sent as null, and only it.
      await typeIn(t, 'reads.perMinute', '');
      await press(t, '[data-agent="limits-save"]');
      expect(await waitText(t, '[data-agent-limits-status]', 'Saved'), 'limits: emptying a field did not save');
      const sent = await bodies(t);
      expect(sent[sent.length - 1] === '{"limits":{"reads":{"perMinute":null}}}', `limits: the emptied field's body was ${sent[sent.length - 1]}`);
      expect(JSON.stringify((await userNow()).limits) === '{"writes":{"perDay":150}}', `limits: after emptying the server keeps ${JSON.stringify((await userNow()).limits)}`);

      // Nothing changed: nothing is sent.
      const before = (await bodies(t)).length;
      await press(t, '[data-agent="limits-save"]');
      expect(await waitText(t, '[data-agent-limits-status]', 'Nothing changed') && (await bodies(t)).length === before, 'limits: Save limits with no change sent something or said nothing');

      // Use the server's numbers: null, every field empty, the button gone.
      await press(t, '[data-agent="limits-clear"]');
      expect(await waitText(t, '[data-agent-limits-status]', "Using the server's numbers"), 'limits: "Use the server\'s numbers" said nothing');
      const sent2 = await bodies(t);
      expect(sent2[sent2.length - 1] === '{"limits":null}', `limits: the clear body was ${sent2[sent2.length - 1]}`);
      v = await view(t);
      expect(v.values.every((x) => x === '') && !v.clearShown && v.left[1] === 'Writes left today: 300 of 300', `limits: after clearing the page shows ${JSON.stringify({ v: v.values, c: v.clearShown, l: v.left })}`);
      expect((await userNow()).limits === undefined, `limits: after clearing the server keeps ${JSON.stringify((await userNow()).limits)}`);
      // The list has no stale numbers: back to the list and the agent again.
      await adm('PATCH', `/api/users/${ag.key}`, { limits: { reads: { perDay: 2000 } } });
      await go(t, `/admin#agent/${ag.key}`);
      await t.waitFor('[data-agent-left] li');
      v = await view(t);
      expect(v.values.join() === ',2000,,' && v.left[0] === `Reads left today: ${fmt(2000 - used.reads)} of 2,000`, `limits: a stored number reads ${JSON.stringify({ v: v.values, l: v.left })}`);
      expect(t.problems.length === 0, `limits: ${t.problems.join('; ')}`);
      await t.close();

      // A set-up agent has the panel too, and keeps its own list of what it has left.
      {
        const s = await open(1280, 'dark', 'admin', lim);
        await go(s, `/admin#agent/${sag.key}`);
        await s.waitFor('[data-agent-own-limits]:not([hidden])');
        const sv = await view(s);
        expect(sv.shown && sv.placeholders.join() === '60,3000,20,300', `limits: the set-up agent's panel is ${JSON.stringify(sv)}`);
        expect(sv.left.length === 2 && sv.left.every((x) => /^(Reads|Writes) left today: /.test(x)), `limits: the set-up agent's panel has no file lines, it reads ${JSON.stringify(sv.left)}`);
        expect(await s.eval(`document.querySelectorAll('[data-agent-setup]:not([hidden]) [data-agent-limits] li').length`) >= 1, 'limits: the set-up agent lost its own "what it has left" list');
        await s.close();
      }

      // A stored number above a lowered ceiling: kept on the server, shown held, nothing rewritten.
      await adm('PATCH', `/api/users/${ag.key}`, { limits: null });
      expect((await adm('PATCH', `/api/users/${ag.key}`, { limits: { reads: { perMinute: 90 } } })).status === 200, 'limits: could not store 90 under the ceiling of 100');
      await stopServer(lim);
      lim = await startServer(dir, port, 'second', { AGENT_TOKENS: 'true', AGENT_SETUP: 'true' });
      await signIn('admin', lim);
      {
        const h = await open(1280, 'dark', 'admin', lim);
        await go(h, `/admin#agent/${ag.key}`);
        await h.waitFor('[data-agent-own-limits]:not([hidden])');
        const hv = await view(h);
        expect(hv.values.join() === '60,,,' && hv.held.join('|') === 'Held to 60 by the server.|||', `limits: the held field shows ${JSON.stringify({ v: hv.values, h: hv.held })}`);
        expect(hv.hint === 'You can lower these. The person who runs the server can allow more.' && hv.max.join() === '60,3000,20,300' && hv.clearShown, `limits: with no ceiling set the hint is "${hv.hint}", the fields' max ${hv.max}`);
        expect((await userNow()).limits.reads.perMinute === 90, `limits: the held number was rewritten to ${JSON.stringify((await userNow()).limits)}`);
        await shot(h, 'limits-held-1280-dark');
        await h.eval(`(() => { window.__limitBodies = []; const f = window.fetch; window.fetch = (u, o) => { if (o && o.method === 'PATCH') window.__limitBodies.push(String(o.body)); return f(u, o); }; })()`);
        await press(h, '[data-agent="limits-save"]');
        expect(await waitText(h, '[data-agent-limits-status]', 'Nothing changed') && (await bodies(h)).length === 0 && (await userNow()).limits.reads.perMinute === 90, 'limits: Save limits on a held field sent it back');
        expect(h.problems.length === 0, `limits held: ${h.problems.join('; ')}`);
        await h.close();
      }

      // A member and a space's moderator: no Manage page, no panel; the server refuses the numbers and the change.
      for (const who of ['mia', 'max']) {
        const m = await open(1280, 'dark', who, lim);
        await go(m, `/admin#agent/${ag.key}`);
        await sleep(1500);
        expect(await m.eval(`(() => { const p = document.querySelector('[data-agent-own-limits]'); return !p || p.hidden || p.getClientRects().length === 0; })()`) && /Owners only/.test(await m.eval(`document.body.innerText`)), `limits: ${who} is shown the Limits panel`);
        await m.close();
        expect((await call(who, 'GET', '/api/settings', undefined, lim)).status === 403, `limits: ${who} could read the server's numbers`);
        expect((await call(who, 'PATCH', `/api/users/${ag.key}`, { limits: { reads: { perMinute: 5 } } }, lim)).status === 404, `limits: ${who} could set limits`);
      }
      expect((await userNow()).limits.reads.perMinute === 90, 'limits: a refused person changed the numbers');

      // 390 wide, and the light mode.
      {
        const ph = await open(390, 'dark', 'admin', lim);
        await go(ph, `/admin#agent/${ag.key}`);
        await ph.waitFor('[data-agent-own-limits]:not([hidden])');
        expect(await wide(ph) <= 1, `limits: the page scrolls sideways at 390 (${await wide(ph)})`);
        for (const sel of ['[data-agent="limits-save"]', '[data-agent="limits-clear"]']) expect(await hit(ph, sel) >= 44, `limits: ${sel} is ${await hit(ph, sel)} px tall at 390`);
        expect(await ph.eval(`[...document.querySelectorAll('[data-agent-limit]')].every((i) => i.getBoundingClientRect().right <= window.innerWidth && i.getBoundingClientRect().height >= 36)`), 'limits: a field runs outside the window or is too short at 390');
        await ph.eval(`document.querySelector('[data-agent-own-limits]').scrollIntoView()`);
        await shot(ph, 'limits-390-dark', false);
        expect(ph.problems.length === 0, `limits 390: ${ph.problems.join('; ')}`);
        await ph.close();
        const li = await open(1280, 'light', 'admin', lim);
        await go(li, `/admin#agent/${ag.key}`);
        await li.waitFor('[data-agent-own-limits]:not([hidden])');
        await shot(li, 'limits-1280-light');
        await li.close();
      }
      say(failures.length === failedBefore ? 'the Limits panel: every case passed' : `the Limits panel: ${failures.length - failedBefore} case(s) failed`); // printed here because a later block's known failure stops the run before its summary
    }

    // ---- the owner: the switch, add an agent, the row ----
    const tab = await open(1280, 'dark', 'admin');
    await go(tab, '/admin#agents');
    await tab.waitFor('#agents-on-server:not([hidden])');
    expect(await tab.eval(`!document.getElementById('set-agents').checked && document.getElementById('add-agent-toggle').hidden`), 'before the switch is on, the page offers "Add agent"');
    if (SHOTS) await shot(tab, 'agents-before-switch-1280-dark');
    await go(tab, '/admin#agents/add');
    await tab.waitFor('[data-agent-add-no]');
    expect((await text(tab, '[data-agent-add-no]')) === 'Agents are off in this environment.' && await tab.eval(`!document.querySelector('#agent-add select')`), 'Add agent with agents off does not say so, or still offers the choice');
    await go(tab, '/admin#agents');
    await tab.waitFor('#agents-on-server:not([hidden])');
    await tab.click('#set-agents');
    await tab.waitFor('#add-agent-toggle:not([hidden])');
    expect((await call('admin', 'GET', '/api/settings')).json.settings.agents === true, 'the switch did not turn Agents on on the server');
    expect((await text(tab, '#agents-title')) === 'Switches' && (await text(tab, '#agents-list-title')) === 'Agents' && !(await hiddenOf(tab, '#agents-empty')), 'the switches and the list are not two named parts, or an empty list says nothing');
    // Add agent: one question, then only what the answer needs.
    const agentsNow = async () => (await call('admin', 'GET', '/api/users')).json.users.filter((u) => u.agent);
    const formNow = () => tab.eval(`(() => { const f = document.querySelector('#agent-add form'); const vis = (e) => e.getClientRects().length > 0; return { labels: [...f.querySelectorAll('.sdk-field > .sdk-label')].filter(vis).map((l) => l.textContent), options: [...f.querySelector('select').options].map((o) => o.value + '=' + o.textContent), steps: [...f.querySelectorAll('ol > li')].map((l) => l.firstChild.textContent), boxes: [...f.querySelectorAll('.agent-copy')].map((c) => c.querySelector('p.hint').textContent + '=' + c.querySelector('.agent-copy-text').textContent), hints: [...f.querySelectorAll('.agent-add-rest > .hint, .agent-route > .hint')].map((h) => h.textContent), buttons: [...f.querySelectorAll('.row .btn')].map((b) => b.textContent) }; })()`);
    await press(tab, '#add-agent-toggle');
    await tab.waitFor('#agent-add select');
    let f = await formNow();
    expect(await tab.eval('location.hash') === '#agents/add' && f.labels.join() === 'What are you connecting?' && !f.buttons.length && !f.steps.length, `Add agent opens with more than one question: ${JSON.stringify(f)}`);
    expect(f.options.join('|') === '=Choose one|signin=An app that signs in (Claude, Codex, etc.)|code=Claude Code|form=Codex or another app with a form|script=A script or other tool', `the ways are ${f.options.join('|')}`);
    await choose(tab, '#agent-add [data-agent-route]', 'signin');
    f = await formNow();
    const ORIGIN = await tab.eval('location.origin');
    // This server is plain http on a port of its own: Claude, the first app, can't reach it and says so, with no address to paste.
    expect(f.labels.join('|') === 'What are you connecting?|Which app?' && !f.steps.length && !f.boxes.length && (await text(tab, '[data-agent-app-view="claude"]')) === `Needs a server on the internet. Claude connects from its own servers, and can't reach ${new URL(ORIGIN).host}.`, `Claude on a server it can't reach reads ${JSON.stringify(f)}`);
    await choose(tab, '#agent-add select[data-agent-app]', 'other');
    f = await formNow();
    expect(f.labels.join('|') === 'What are you connecting?|Which app?' && !f.buttons.length && f.steps.join('|') === 'Copy this address.|In the app, add a connector and paste it. Leave any token empty.|Press Allow on the page that opens. You name the agent and choose its spaces there.|Then ask it:' && new RegExp(`^Address=${ORIGIN}/mcp/[a-z2-9]{6}$`).test(f.boxes[0]) && f.hints.join() === 'Nothing is added until you press Allow.', `an app that signs in reads ${JSON.stringify(f)}`);
    expect((await agentsNow()).length === 0, 'choosing an app that signs in added an agent');
    await choose(tab, '#agent-add [data-agent-route]', 'form');
    expect(await tab.eval(`document.querySelector('[data-agent-new-name]').value`) === 'Codex', "the name does not start as the app's");
    await choose(tab, '#agent-add [data-agent-route]', 'code');
    f = await formNow();
    expect(f.labels.join('|') === 'What are you connecting?|Name|How long should it work?' && f.buttons.join() === 'Make token,Cancel' && f.hints.join() === 'Nothing is added until you press Make token.' && !f.steps.length, `Claude Code reads ${JSON.stringify(f)}`);
    expect(await tab.eval(`document.querySelector('[data-agent-new-name]').value`) === 'Claude' && (await text(tab, '[data-agent-new-shows]')) === "Shows as Claude (admin's agent).", `the name box says "${await text(tab, '[data-agent-new-shows]')}"`);
    // Part way, a reload and Back leave nothing behind.
    await choose(tab, '#agent-add [data-agent-new-name]', 'Half done');
    await tab.cdp.send('Page.reload', {}, tab.sid);
    await sleep(500); await tab.settle();
    await tab.waitFor('#agent-add select');
    f = await formNow();
    expect(f.labels.length === 1 && (await agentsNow()).length === 0, `after a reload part way the form is ${JSON.stringify(f.labels)}, or an agent is there`);
    // The server refuses (a name that says whose agent it is): said in place, nothing made, and the form still works.
    await choose(tab, '#agent-add [data-agent-route]', 'code');
    await choose(tab, '#agent-add [data-agent-new-name]', "X (Bob's agent)");
    await press(tab, '#agent-add [data-agent="make"]');
    await tab.waitFor('[data-agent-add-error]:not([hidden])');
    expect((await text(tab, '[data-agent-add-error]')).length > 10 && (await agentsNow()).length === 0 && !(await dialogOpen(tab)), 'a refused name is not said in place, or left an agent');
    // Two presses at once make one agent, with its token. Escape while it is made does not lose the token.
    await choose(tab, '#agent-add [data-agent-new-name]', HOSTILE);
    await holdAnswer(tab, '/\\/api\\/users$/');
    await tab.eval(`(() => { const b = document.querySelector('#agent-add [data-agent="make"]'); b.click(); b.click(); b.form.requestSubmit(); })()`);
    expect(await waitForPage(tab, () => tab.eval('window.__held'), { soft: true }) && await warns(tab), 'leaving while the agent is made does not warn');
    await tab.key('Escape');
    await tab.eval('(window.__answer(), 1)');
    await tab.waitFor('dialog.agent-token-dialog[open]');
    const firstToken = await tokenWindow(tab, { route: 'code', title: `${HOSTILE} (admin's agent) is added`, label: 'the first token' });
    const agents = await agentsNow();
    expect(agents.length === 1 && agents[0].displayName === HOSTILE && agents[0].wayIn && agents[0].wayIn.kind === 'token' && agents[0].used === false, `two presses made ${agents.length} agents, or one with no token`);
    const agent = agents[0];
    expect((await call('x', 'GET', '/api/agent/me', undefined, server, firstToken)).status === 200, 'the token shown does not work');
    // Closing uncopied asks, by Done, the x and Escape; Go back keeps the token; leaving the page warns.
    expect(await warns(tab), 'leaving with the token uncopied does not warn');
    for (const how of ['done', 'x', 'Escape']) {
      if (how === 'Escape') await tab.key('Escape'); else await press(tab, how === 'done' ? '[data-agent="token-done"]' : '.agent-token-dialog [data-close]');
      await tab.waitFor('dialog[open]:not(.agent-token-dialog)');
      const q = await tab.eval(`(() => { const d = [...document.querySelectorAll('dialog[open]')].pop(); return [d.querySelector('.sdk-dialog-title').textContent, d.querySelector('.sdk-dialog-body').textContent, [...d.querySelectorAll('.sdk-dialog-foot button')].map((b) => b.textContent).join()]; })()`);
      expect(q.join('|') === "Close without copying?|The token can't be shown again. To get a new one you would have to reconnect.|Go back,Close", `closing uncopied (${how}) asks ${JSON.stringify(q)}`);
      await tab.click('dialog[open]:not(.agent-token-dialog) button', 'Go back');
      await sleep(200);
      expect((await text(tab, '.agent-token-value')) === firstToken, `Go back (${how}) lost the token`);
    }
    await copyAndClose(tab, 'the first token');
    await tab.waitFor('#agent-page:not([hidden])');
    expect(!(await warns(tab)), 'leaving warns with no token on the page');
    expect(await tab.eval(`location.hash`) === `#agent/${agent.key}`, `the address after Done is ${await tab.eval('location.hash')}`);
    expect((await text(tab, '[data-agent-title]')) === `${HOSTILE} (admin's agent)`, 'a script-looking name is not drawn as text in the title');
    expect(await tab.eval(`document.querySelectorAll('#agent-page img, #agent-page script').length`) === 0 && !(await pwn(tab)), 'a script-looking name made an element or ran');
    expect(await hiddenOf(tab, '#agents-main') && await hiddenOf(tab, '#agent-add'), 'the list or the form shows beside the agent page');
    await tab.eval('history.back()');
    await tab.waitFor('#agents-main:not([hidden])');
    expect(await tab.eval('location.hash') === '#agents' && await hiddenOf(tab, '#agent-add'), `Back from the new agent's page is ${await tab.eval('location.hash')}, not the list`);
    await tab.click(`[data-agent-row="${agent.key}"]`);
    await tab.waitFor('#agent-page:not([hidden])');

    // The name, renamed to Claude.
    await tab.eval(`(() => { const i = document.querySelector('[data-agent-name]'); i.value = 'Claude'; })()`);
    await press(tab, '[data-agent="rename"]');
    expect(await waitText(tab, '[data-agent-title]', "Claude (admin's agent)"), 'Save name did not change the title');
    expect((await call('admin', 'GET', `/api/users/${agent.key}`)).json.user.displayName === 'Claude', 'Save name did not save on the server');

    // Its row in the list, and none in Users.
    await press(tab, '[data-agent="back"]');
    await tab.waitFor('#agents-main:not([hidden])');
    const rowOf = (t, key) => t.eval(`(() => { const c = document.querySelector('#agents-list [data-agent-row="${key}"]'); if (!c) return null; const s = c.querySelector('.sdk-status'); return { name: c.querySelector('.sdk-row-title').textContent, sub: c.querySelector('.sdk-row-sub').textContent, state: s.textContent, tone: s.dataset.tone || '', href: c.getAttribute('href'), tag: c.tagName }; })()`);
    const row = await rowOf(tab, agent.key);
    expect(row && row.name === "Claude (admin's agent)" && row.sub === 'Owner: admin \u00b7 Not in any space yet' && row.state === 'Active' && row.tone === 'ok' && row.tag === 'A' && row.href === `#agent/${agent.key}`, `the agent's row reads ${JSON.stringify(row)}`);
    await go(tab, '/admin#users');
    await tab.waitFor('#users .user-card');
    expect(await tab.eval(`!document.querySelector('#users .user-card[data-key="${agent.key}"]') && !/agent/i.test(document.querySelector('#users-main').textContent.replace(/Let them connect agents|can't connect agents/g, ''))`), 'Users lists an agent, or a way to add one');
    await shot(tab, 'users-1280-dark');
    await go(tab, '/admin#agents');
    await tab.waitFor(`[data-agent-row="${agent.key}"]`);
    await shot(tab, 'agents-1280-dark');
    await tab.click(`[data-agent-row="${agent.key}"]`);
    await tab.waitFor('#agent-page:not([hidden])');
    expect(await tab.eval(`location.hash`) === `#agent/${agent.key}`, 'the row did not go to the agent page');

    // Seed the log: a space it works in, and older lines (a previous day), some of them hostile.
    expect((await call('admin', 'PATCH', `/api/spaces/${space.id}`, { members: ['mia', agent.onBehalfOf.key] })).status === 200, 'could not add its person to the space');
    expect((await call('admin', 'PATCH', `/api/users/${agent.key}/spaces/${space.id}`, { member: true })).status === 200, 'could not add the agent to the space');
    const logDir = path.join(dataDir, 'agent-log', agent.key);
    fs.mkdirSync(logDir, { recursive: true });
    // The module's name as this environment shows it (the page reads it from GET /api/modules, installed first, then bundled).
    const modulesAnswer = (await call('admin', 'GET', '/api/modules')).json;
    const sched = (modulesAnswer.modules || []).find((m) => m.id === 'schedule') || (modulesAnswer.bundled || []).find((m) => m.id === 'schedule');
    const SCHEDULE_NAME = sched && (sched.displayName || sched.name);
    expect(SCHEDULE_NAME, 'the schedule module has no name in GET /api/modules');
    const lines = [];
    const at = (n) => new Date(Date.UTC(2026, 9, 14, 8, 0, 0) + n * 1000).toISOString();
    // A client's health check: four /mcp handshake lines in one minute from one address (one displayed line), then a tool call after them (its own line).
    for (let i = 0; i < 4; i++) lines.push({ at: at(-10 + i), agent: agent.key, token: 'tok1', method: i === 3 ? 'GET' : 'POST', route: '/mcp', space: null, module: null, action: null, request: null, message: null, status: i === 3 ? 405 : 200, address: '203.0.113.9', kind: 'read' });
    lines.push({ at: at(-6), agent: agent.key, token: 'tok1', method: 'GET', route: '/api/objects/search', space: null, module: null, action: null, request: null, message: null, status: 200, address: '203.0.113.9', kind: 'read' });
    for (let i = 0; i < 120; i++) lines.push({ at: at(i), agent: agent.key, token: 'tok1', method: 'GET', route: '/api/modules/:id/data', space: space.id, action: null, request: null, message: null, status: 200, address: '203.0.113.9', kind: 'read', module: 'schedule' });
    lines.push({ at: at(200), agent: agent.key, token: 'tok1', method: 'POST', route: '/api/spaces/:id/action', space: space.id, module: 'schedule', action: 'schedule:addMilestone', request: 7, message: null, status: 202, address: '203.0.113.9', kind: 'write' });
    lines.push({ at: at(201), agent: agent.key, token: 'tok1', method: 'GET', route: HOSTILE, space: null, module: HOSTILE, action: HOSTILE, request: null, message: '<b>hi</b>', status: 200, address: HOSTILE, kind: 'read' });
    lines.push({ at: at(205), agent: agent.key, token: 'tok1', method: 'GET', route: '/api/modules/:id/data', space: space.id, module: HOSTILE, action: null, request: null, message: null, status: 200, address: '203.0.113.9', kind: 'read' });
    lines.push({ at: at(206), agent: agent.key, token: 'tok1', method: 'GET', route: '/api/modules/:id/data/:key', space: space.id, module: 'to-do-list', action: null, request: null, message: null, status: 200, address: '203.0.113.9', kind: 'read' });
    const wrongMethod = (n, method, route) => lines.push({ at: at(n), agent: agent.key, token: 'tok1', method, route, space: space.id, module: 'schedule', action: null, request: null, message: null, status: 403, address: '203.0.113.9', kind: 'read' });
    wrongMethod(207, 'DELETE', '/api/modules/:id/data');
    wrongMethod(208, 'POST', '/api/modules/:id/data/:key');
    wrongMethod(209, 'POST', '/api/spaces/:id/actions');
    wrongMethod(210, 'DELETE', '/api/spaces/:id/action/:requestId');
    wrongMethod(211, 'GET', '/api/spaces/:id/action');
    lines.push({ at: at(202), agent: agent.key, token: 'tok1', method: 'POST', route: '/api/spaces/:id/action', space: space.id, action: `x:${HOSTILE}`, request: 8, message: null, status: 202, address: '<script>window.__pwn=1</script>', kind: 'write' });
    lines.push({ at: at(203), agent: agent.key, token: 'tok1', method: 'GET', route: '/api/modules/:x/data/:x', space: null, module: null, action: null, request: null, message: null, status: 403, address: '203.0.113.9', kind: 'read' });
    lines.push({ at: at(204), agent: agent.key, token: 'tok1', method: 'GET', route: '/api/agent/me', space: null, module: null, action: null, request: null, message: null, status: 401, address: '203.0.113.9', kind: null });
    const chatLine = (n, method, status, message) => ({ at: at(n), agent: agent.key, token: 'tok1', method, route: '/api/spaces/:id/chat', space: space.id, action: null, request: null, message, status, address: '203.0.113.9', kind: method === 'GET' ? 'read' : 'write' });
    lines.push(chatLine(205, 'GET', 200, 12), chatLine(206, 'GET', 200, 1), chatLine(207, 'POST', 200, 'a1b2c3d4e5f6'), chatLine(208, 'POST', 403, null), chatLine(209, 'GET', 200, 0));
    // A file added to the Vault (plan-agent-vault.md, step 3): a kept one has its id and size (never a name), any refusal reads "Refused file".
    const fileLine = (n, status, extra) => ({ at: at(n), agent: agent.key, token: 'tok1', method: 'POST', route: '/api/modules/:id/library', space: space.id, module: 'vault', action: null, request: null, message: null, status, address: '203.0.113.9', kind: 'write', ...extra });
    lines.push(fileLine(212, 201, { file: 'a1b2c3d4e5f6a1b2c3d4e5f6', size: 2048 }), fileLine(213, 400, {}), fileLine(214, 429, {}));
    // The shapes are the server's own (server/agent-log.js): a read's count is a NUMBER, a post's id a 12-hex string.
    fs.writeFileSync(path.join(logDir, '2026-10-14.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n') + '\n');

    // The Connection panel: how it gets in, and Reconnect; nothing to revoke, and no way to make a token or connect an app beside it.
    await go(tab, `/admin#agent/${agent.key}`);
    await tab.waitFor('[data-agent="reconnect"]:not([hidden])');
    let cp = await connectionOf(tab);
    expect(cp.state === 'Active' && cp.owner === 'Owner: admin' && /^Has a token, made [A-Z][a-z]{2} \d{1,2}, \d{4}\.$/.test(cp.way) && /^Last used /.test(cp.used) && /^Works for 30 days, until /.test(cp.life) && cp.reconnect === 'Reconnect' && !cp.primary && !cp.del && !cp.ended, `the Connection panel reads ${JSON.stringify(cp)}`);
    expect(await tab.eval(`(() => { const p = document.querySelector('#agent-page'); return !/Revoke|End connection|Make token|Connect an app|What to try next/.test(p.textContent) && !p.querySelector('[data-agent-lifetime], [data-agent-route], [data-agent="make"], [data-agent="revoke"]'); })()`), 'the page still has Revoke, a lifetime, Make token or Connect an app');
    await shot(tab, 'agent-page-connection-1280-dark');
    // Reconnect: warned, a new token for the way chosen, the old one ended at once.
    await press(tab, '[data-agent="reconnect"]');
    await tab.waitFor('dialog[open] .agent-reconnect');
    const rc = await tab.eval(`(() => { const d = document.querySelector('dialog[open]'); const s = d.querySelector('[data-agent-lifetime]'); return { title: d.querySelector('.sdk-dialog-title').textContent, says: d.querySelector('.sdk-dialog-body > p').textContent, ways: [...d.querySelector('[data-agent-route]').options].map((o) => o.value).join(), life: s.value, options: [...s.options].map((o) => o.value + '|' + o.textContent).join(), buttons: [...d.querySelectorAll('.sdk-dialog-foot button')].map((b) => b.textContent).join(), focus: document.activeElement.tagName }; })()`);
    expect(rc.title === "Reconnect Claude (admin's agent)?" && rc.says === 'The old connection stops at once. You get a new token to paste.' && rc.ways === 'code,form,script' && rc.buttons === 'Cancel,Make new token' && rc.focus === 'SELECT', `Reconnect asks ${JSON.stringify(rc)}`);
    expect(rc.life === '30d' && rc.options === '30d|30 days (recommended),60d|60 days,90d|90 days,1y|1 year,never|Never expires', `the lifetimes are ${rc.options}, ${rc.life} first`);
    expect(await hiddenOf(tab, 'dialog [data-agent-never]'), 'the never-expires note shows with 30 days chosen');
    await choose(tab, 'dialog [data-agent-lifetime]', 'never');
    expect(!(await hiddenOf(tab, 'dialog [data-agent-never]')) && await text(tab, 'dialog [data-agent-never]') === NEVER_NOTE, `the never-expires note reads "${await text(tab, 'dialog [data-agent-never]')}"`);
    await shot(tab, 'reconnect-1280-dark', false);
    await tab.click('dialog[open] button', 'Cancel');
    expect(await waitDialog(tab, false) && (await call('x', 'GET', '/api/agent/me', undefined, server, firstToken)).status === 200, 'Cancel on Reconnect ended the token');
    // While it makes the new token nothing closes Reconnect: the old one is gone, so the new one is always shown.
    await holdAnswer(tab, '/\\/token$/');
    await tab.eval(`(location.hash = '#agents', 1)`); await tab.waitFor(`[data-agent-row="${agent.key}"]`);
    await tab.eval(`(location.hash = '#agent/${agent.key}', 1)`);
    await tab.waitFor('[data-agent="reconnect"]:not([hidden])');
    await press(tab, '[data-agent="reconnect"]');
    await tab.waitFor('dialog[open] .agent-reconnect');
    await choose(tab, 'dialog [data-agent-route]', 'form');
    await choose(tab, 'dialog [data-agent-lifetime]', '1y');
    await press(tab, 'dialog [data-ok]');
    expect(await waitForPage(tab, () => tab.eval('window.__held'), { soft: true }), 'Reconnect sent nothing');
    await shot(tab, 'reconnect-working-1280-dark', false);
    expect(await warns(tab), 'leaving while the new token is made does not warn');
    await tab.key('Escape'); await tab.key('Escape');
    await tab.eval(`document.querySelectorAll('dialog[open] [data-close]').forEach((b) => b.click())`);
    await tab.eval('history.back()'); await sleep(400);
    expect(await tab.eval(`location.hash === '#agents' && !!document.querySelector('dialog[open] .agent-reconnect')`), 'Escape, the x, Cancel or Back closed Reconnect while it was working');
    await tab.eval(`(location.hash = '#agent/${agent.key}', window.__answer(), 1)`);
    await tab.waitFor('dialog.agent-token-dialog[open]');
    const token = await tokenWindow(tab, { route: 'form', title: "New token for Claude (admin's agent)", label: '1280 token window' });
    expect((await call('admin', 'GET', `/api/users/${agent.key}/token`)).json.token.lifetime === '1y', 'the page did not send the chosen lifetime (expires) with the request');
    expect((await call('x', 'GET', '/api/agent/me', undefined, server, firstToken)).status === 401, 'the old token still works after Reconnect');
    // The spaces are ticked in the window, saved at once.
    expect(await tab.eval(`document.querySelector('dialog [data-agent-space="${space.id}"]').checked`), "the window does not tick the space it's in");
    await press(tab, `dialog [data-agent-space="${space.id}"]`);
    expect(await waitForPage(tab, async () => !(await call('admin', 'GET', `/api/spaces/${space.id}`)).json.space.members.includes(agent.key), { soft: true }), 'unticking a space in the window did not save');
    await tab.waitFor(`dialog [data-agent-space="${space.id}"]:not(:disabled):not(:checked)`);
    await press(tab, `dialog [data-agent-space="${space.id}"]`);
    expect(await waitForPage(tab, async () => (await call('admin', 'GET', `/api/spaces/${space.id}`)).json.space.members.includes(agent.key), { soft: true }), 'ticking a space in the window did not save');
    expect((await call('x', 'GET', '/api/agent/me', undefined, server, token)).status === 200, 'the new token does not work');
    expect(await waitText(tab, 'dialog.agent-token-dialog [data-agent-connected]', 'Connected, '), 'the live line in the window did not flip to "Connected" within the refresh window');
    await shot(tab, 'token-dialog-1280-dark', false);
    await tab.switchMode('light'); await tab.settle();
    await shot(tab, 'token-dialog-1280-light', false);
    await tab.switchMode('dark'); await tab.settle();
    // Another tab makes a new one meanwhile: this window says its token has ended.
    const other = (await call('admin', 'POST', `/api/users/${agent.key}/token`, {})).json.token;
    expect(await waitText(tab, 'dialog.agent-token-dialog [data-agent-connected]', 'This token has ended'), 'a token replaced from another tab still looks good in its window');
    await copyAndClose(tab, 'the second token');
    expect((await call('x', 'GET', '/api/agent/me', undefined, server, other)).status === 200, 'closing the window ended the other tab\'s token');
    cp = await connectionOf(tab);
    expect(cp.state === 'Active', `a reconnected agent that was used reads ${cp.state}, not Active`);
    await go(tab, `/admin#agent/${agent.key}`);
    await tab.waitFor('[data-agent="reconnect"]:not([hidden])');
    expect(!(await tab.eval(`document.documentElement.outerHTML.includes(${JSON.stringify(token)}) || document.body.innerText.includes(${JSON.stringify(token)})`)), 'the token is on the page after a reload');
    const again = await call('admin', 'GET', `/api/users/${agent.key}/token`);
    expect(again.status === 200 && !JSON.stringify(again.json).includes(token) && again.json.token && !('token' in again.json.token), 'the server told the token again');

    // The log: the agent's own calls, then over its limit.
    for (let i = 0; i < 62; i++) await call('x', 'GET', '/api/agent/me', undefined, server, other);
    expect((await call('x', 'GET', '/api/agent/me', undefined, server, other)).status === 429, 'the agent was not over its limit after 62 reads');
    await go(tab, `/admin#agent/${agent.key}`);
    await tab.waitFor('[data-agent-log] li');
    await tab.waitFor('[data-agent="older"]:not([hidden])').catch(() => {});
    const log = await tab.eval(`(() => { const items = [...document.querySelectorAll('[data-agent-log] li')]; return { whats: items.map((l) => l.querySelector('.agent-log-what').textContent), details: items.map((l) => l.textContent), count: items.length, older: !document.querySelector('[data-agent="older"]').hidden, markup: document.querySelectorAll('[data-agent-log] img, [data-agent-log] script, [data-agent-log] b').length, notes: document.querySelectorAll('[data-agent-log] .is-note').length }; })()`);
    expect(log.whats.includes('Looked at its own limits'), 'the log has no "Looked at its own limits" line');
    expect(log.whats.includes('Over its limit') && log.notes >= 1, 'the log has no "Over its limit" note');
    expect(log.whats[0] === 'Over its limit' || log.whats.slice(0, 3).includes('Over its limit'), `the newest lines are not the newest first (${log.whats.slice(0, 3).join(' | ')})`);
    expect(log.count === 100 && log.older, `the first page is ${log.count} lines with Show older ${log.older ? 'shown' : 'hidden'}, not 100 with it shown`);
    expect(log.whats.includes('Ask for add milestone in ' + SPACE_NAME), `no "Ask for add milestone in ${SPACE_NAME}" line (${log.whats.filter((w) => /Ask/.test(w)).join(' | ')})`);
    expect(log.whats.includes('Refused: GET /api/modules/:x/data/:x'), `no "Refused: GET /api/modules/:x/data/:x" line (${log.whats.filter((w) => /Refused/.test(w)).join(' | ')})`);
    for (const w of ['Refused: DELETE /api/modules/:id/data', 'Refused: POST /api/modules/:id/data/:key', 'Refused: POST /api/spaces/:id/actions', 'Refused: DELETE /api/spaces/:id/action/:requestId', 'Refused: GET /api/spaces/:id/action']) expect(log.whats.includes(w), `a wrong method on a read route is not "${w}" (${log.whats.filter((x) => /Refused/.test(x)).join(' | ')})`);
    expect(log.whats.includes(`Read ${SCHEDULE_NAME} data in ${SPACE_NAME}`), `a data read with a module is not "Read ${SCHEDULE_NAME} data in <space>"`);
    expect(log.whats.includes(`Read To Do List data in ${SPACE_NAME}`), 'an unknown module is not its id, title-cased, "Read To Do List data in <space>"');
    expect(log.whats.includes(`Read data in ${SPACE_NAME}`), 'a script-looking module id is not dropped, leaving "Read data in <space>"');
    expect(log.whats.includes('Token refused'), 'no "Token refused" note for a kind-null 401 line');
    expect(log.whats.includes(`Refused: GET ${HOSTILE}`), 'a script-looking route is not read out as text');
    expect(log.whats.some((w) => w === `Ask for ${('x:' + HOSTILE).split(':').pop().replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()} in ${SPACE_NAME}`), 'a script-looking action is not read out as text');
    expect(log.details.some((d) => d.includes(HOSTILE)) && log.details.some((d) => d.includes('<script>window.__pwn=1</script>')) && log.details.some((d) => d.includes('<b>hi</b>')), 'a script-looking address or message is not shown as text');
    expect(log.markup === 0 && !(await pwn(tab)), 'a value in the log made an element or ran');
    {
      const chatRows = await tab.eval(`[...document.querySelectorAll('[data-agent-log] li')].filter((l) => /Chat|post/.test(l.querySelector('.agent-log-what').textContent)).map((l) => ({ what: l.querySelector('.agent-log-what').textContent, text: l.textContent }))`);
      const row = (what) => chatRows.find((r) => r.what === what);
      expect(chatRows.filter((r) => r.what === 'Read Chat in ' + SPACE_NAME).length === 3, `the log has ${chatRows.filter((r) => r.what === 'Read Chat in ' + SPACE_NAME).length} "Read Chat in ${SPACE_NAME}" lines, not 3 (${chatRows.map((r) => r.what).join(' | ')})`);
      expect(chatRows.some((r) => r.what === 'Read Chat in ' + SPACE_NAME && r.text.includes('12 messages')) && chatRows.some((r) => r.what === 'Read Chat in ' + SPACE_NAME && /1 message(?!s)/.test(r.text)) && chatRows.some((r) => r.what === 'Read Chat in ' + SPACE_NAME && r.text.includes('0 messages')), 'a Chat read (count as a number) does not say "12 messages", "1 message" and "0 messages"');
      expect(row('Posted in Chat in ' + SPACE_NAME) && !row('Posted in Chat in ' + SPACE_NAME).text.includes('a1b2c3d4e5f6'), 'a post is not "Posted in Chat in <space>", or it shows the message id');
      expect(row('Refused post in ' + SPACE_NAME) && row('Refused post in ' + SPACE_NAME).text.includes('didn\'t work (403)'), 'a refused post is not "Refused post in <space>"');
    }
    {
      const fileRows = await tab.eval(`[...document.querySelectorAll('[data-agent-log] li')].filter((l) => /file/.test(l.querySelector('.agent-log-what').textContent)).map((l) => ({ what: l.querySelector('.agent-log-what').textContent, text: l.textContent }))`);
      expect(fileRows.filter((r) => r.what === 'Added a file to Vault in ' + SPACE_NAME).length === 1 && !fileRows.find((r) => r.what === 'Added a file to Vault in ' + SPACE_NAME).text.includes('a1b2c3d4e5f6'), `a kept file is not "Added a file to Vault in <space>" without its id (${fileRows.map((r) => r.what).join(' | ')})`);
      expect(fileRows.filter((r) => r.what === 'Refused file in ' + SPACE_NAME && /didn't work \((400|429)\)/.test(r.text)).length === 2, `a refused file is not "Refused file in <space>" with its status (${fileRows.map((r) => r.what + ' / ' + r.text).join(' | ')})`);
      // The Limits panel's file lines, from the numbers the agent's own me answer carries (limits.files).
      const fl = await tab.eval(`import('/agent-page.js').then((m) => ({ some: m.fileLines({ fileBytes: 26214400, perDay: 20, usedToday: 3, bytesPerDay: 209715200, bytesToday: 5242880 }), none: m.fileLines(undefined), over: m.fileLines({ fileBytes: 26214400, perDay: 20, usedToday: 25, bytesPerDay: 209715200, bytesToday: 300000000 }) }))`);
      expect(fl.some.join('|') === 'Files left today: 17 of 20, up to 25 MB each|File size left today: 195 MB of 200 MB' && fl.none.length === 0 && fl.over[0].startsWith('Files left today: 0 of 20') && fl.over[1].startsWith('File size left today: 0 B of 200 MB'), `the Limits panel's file lines read ${JSON.stringify(fl)}`);
    }
    await shot(tab, 'agent-page-1280-dark');
    await tab.switchMode('light'); await tab.settle();
    await shot(tab, 'agent-page-1280-light');
    await tab.switchMode('dark'); await tab.settle();
    await press(tab, '[data-agent="older"]');
    await sleep(800);
    expect(await tab.eval(`document.querySelectorAll('[data-agent-log] li').length`) > 100, 'Show older did not add older lines');
    expect(await tab.eval(`(() => { const items = [...document.querySelectorAll('[data-agent-log] li .agent-log-what')].map((e) => e.textContent); return items.filter((w) => w === 'Read ${SCHEDULE_NAME} data in ${SPACE_NAME}').length; })()`) >= 20, 'the older page is not the older lines');
    for (let i = 0; i < 5 && !(await hiddenOf(tab, '[data-agent="older"]')); i++) { await press(tab, '[data-agent="older"]'); await sleep(800); }
    expect(await hiddenOf(tab, '[data-agent="older"]'), 'Show older stays after the last page');
    {
      const whats = await tab.eval(`[...document.querySelectorAll('[data-agent-log] li .agent-log-what')].map((e) => e.textContent)`);
      const at = whats.indexOf('Connected through MCP (4 messages)');
      expect(at >= 1 && whats.filter((w) => /^Connected through MCP/.test(w)).length === 1, `four /mcp lines are not one line "Connected through MCP (4 messages)" (${whats.filter((w) => /MCP/.test(w)).join(' | ')})`);
      expect(/^Searched /.test(whats[at - 1]), `the tool call after the /mcp lines is "${whats[at - 1]}", not its own line`);
    }

    // Post in Chat is gone (plan-agent-matrix.md): Send chat messages is a row of the Roles grid's Agent column, and the page says so.
    {
      expect(!(await tab.eval(`!!document.querySelector('[data-agent-chat-post]')`)), 'the Post in Chat switch is still on the agent page');
      expect((await tab.eval(`document.querySelector('#agent-page').textContent`)).includes('What agents may do is set in Roles.'), 'the agent page does not say what agents may do is set in Roles');
    }
    // The Roles grid (plan-agent-matrix.md, step 2): its columns are the server's, the Agent column only when it names one, a
    // cell an agent can never have shows no box, the Agents row has a box only under Agent, the sentence under the grid, a tick
    // saves as it is clicked, the links to Roles resolve, and it works at 390 and 1280.
    {
      const grid = (t) => t.eval(`(() => {
        const heads = [...document.querySelectorAll('#roles-table thead th')].slice(1).map((h) => h.textContent.trim());
        const rows = [...document.querySelectorAll('#roles-table tbody tr:not(.sdk-table-group)')].map((tr) => ({ cells: tr.children.length, perm: (tr.querySelector('input') || {}).dataset ? tr.querySelector('input').dataset.perm : null, label: tr.children[0].textContent, boxes: [...tr.querySelectorAll('td')].map((td) => !!td.querySelector('input')) }));
        const groups = [...document.querySelectorAll('#roles-table .sdk-table-group')].map((g) => g.textContent.trim());
        const s = document.getElementById('roles-agent-never');
        return { heads, rows, groups, summary: s.querySelector('summary').textContent.trim(), sentence: [...s.querySelectorAll('.sdk-more-body p')].map((p) => p.textContent).join(' '), sentenceShown: !s.hidden && s.getClientRects().length > 0 }; // under the grid, behind its own disclosure
      })()`);
      // Without the Agent column: five columns, no Agents group, no sentence.
      {
        const t = await open(1280, 'dark', 'admin', plain);
        await go(t, '/admin#roles');
        await t.waitFor('#roles-table tbody tr');
        const g = await grid(t);
        expect(g.heads.length === 5 && !g.heads.includes('Agent'), `AGENT_TOKENS off: the columns are ${g.heads.join(', ')}`);
        expect(!g.groups.includes('Agents') && !g.sentenceShown, 'AGENT_TOKENS off: the grid shows the Agents group or the agent sentence');
        expect(t.problems.length === 0, `roles grid, agents off: ${t.problems.join('; ')}`);
        await t.close();
      }
      const roles = (await call('admin', 'GET', '/api/roles')).json;
      expect(roles.columns.join() === 'owner,moderator,member,visitor,guest,agent', `the server's columns are ${roles.columns}`);
      const neverAgent = new Set(roles.never.agent);
      const SENTENCE = "For objects, an agent deletes only where you tick Delete without asking, and only what it made; anything else waits for a person's approval. With Ask to delete ticked it may ask, and nothing goes until an owner, the admin or that space's moderator approves each one. Tags are separate. With \"Rename, recolour and delete a space's tags\" ticked, an agent changes and deletes tags at once, and a deleted tag can't be brought back. It never clears a module, changes roles, makes tokens or other agents, changes this environment's settings or billing, uses the host console, works outside its own spaces, or becomes a moderator, owner or admin. An agent also can't do what the person it belongs to can't.";
      for (const [width, mode] of [[1280, 'dark'], [390, 'dark']]) {
        const t = await open(width, mode, 'admin');
        await go(t, '/admin#roles');
        await t.waitFor('#roles-table tbody tr');
        const g = await grid(t);
        expect(g.heads.join() === 'Owner,Moderator,Member,Visitor,Guest,Agent', `at ${width}: the columns are ${g.heads.join(', ')}`);
        expect(g.rows.length > 5 && g.rows.every((r) => r.cells === 7 && r.boxes.length === 6), `at ${width}: a row is not seven cells wide (the cells are not aligned)`);
        // A never cell has no box, and every other cell of the Agent column has one.
        const bad = g.rows.filter((r) => r.perm !== null || r.boxes.some(Boolean)).filter((r) => {
          const key = r.perm; const agentBox = r.boxes[5];
          return key && (neverAgent.has(key) ? agentBox : !agentBox);
        });
        expect(bad.length === 0, `at ${width}: the Agent column's boxes are not the server's never list (${bad.map((r) => r.label).join(', ')})`);
        const neverRows = roles.permissions.filter((p) => neverAgent.has(p.key) && !p.agentOnly);
        expect(neverRows.length > 3, 'the server lists too few never rows for the Agent column');
        const drawn = await t.eval(`(() => { const out = {}; for (const b of document.querySelectorAll('#roles-table input[data-role="agent"]')) out[b.dataset.perm] = true; return out; })()`);
        expect(!Object.keys(drawn).some((k) => neverAgent.has(k)), `at ${width}: a box is drawn on a never cell`);
        expect(await t.eval(`[...document.querySelectorAll('#roles-table td:last-child')].every((td) => !td.querySelector('.is-disabled, [disabled], .sdk-table-dim') && (td.textContent.trim() === ''))`), `at ${width}: a never cell holds a dash, a label or a greyed box`);
        // The Agents group: its row has a box under Agent only.
        const agentRows = roles.permissions.filter((p) => p.agentOnly);
        expect(g.groups.includes('Agents') && agentRows.length >= 1, `at ${width}: the Agents group is not drawn`);
        for (const p of agentRows) {
          const row = g.rows.find((r) => r.perm === p.key);
          expect(row && row.boxes.join() === 'false,false,false,false,false,true', `at ${width}: the "${p.label}" row's boxes are ${row && row.boxes} (only the Agent column has one)`);
        }
        expect(g.sentenceShown && g.summary === 'What an agent never does' && g.sentence.trim() === SENTENCE, `at ${width}: the sentence under the grid reads "${g.sentence.trim()}"`);
        expect(await t.eval(`(() => { const s = document.getElementById('roles-agent-never'); const w = document.querySelector('.sdk-table-wrap'); return !!(w.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING) && s.closest('#manage-content-roles') !== null; })()`), `at ${width}: the sentence is not under the grid`);
        expect(!/\b(items?|rooms?|tables?|stages?|panes?|tenants?)\b/i.test(g.sentence), `at ${width}: the sentence uses an old word`);
        expect(await wide(t) <= 0, `at ${width}: the Roles page scrolls sideways`);
        if (width === 390) expect(await t.eval(`(() => { const w = document.querySelector('#manage-content-roles .sdk-table-wrap'); return w.scrollWidth >= w.clientWidth && w.clientWidth <= window.innerWidth; })()`), 'at 390: the grid does not stay inside its own box');
        await shot(t, `roles-agent-${width}-${mode}`);
        if (width === 1280) {
          // A tick saves as it is clicked, and is kept after a reload.
          const before = (await call('admin', 'GET', '/api/roles')).json.roles.agent['chat'] === true;
          await press(t, '#roles-table input[data-role="agent"][data-perm="chat"]');
          await sleep(500);
          const after = (await call('admin', 'GET', '/api/roles')).json.roles.agent['chat'] === true;
          expect(before !== after, 'a tick in the Agent column did not save on the server');
          await go(t, '/admin#roles');
          await t.waitFor('#roles-table tbody tr');
          expect(await t.eval(`document.querySelector('#roles-table input[data-role="agent"][data-perm="chat"]').checked`) === after, 'the Agent column tick is not kept after a reload');
          if (before === after) say('note: chat tick unchanged');
          await call('admin', 'PATCH', '/api/roles/agent', { chat: before }); // back to how it was
        }
        expect(t.problems.length === 0, `roles grid at ${width}: ${t.problems.join('; ')}`);
        await t.close();
      }
      // The links to Roles: the admin Chat panel's, from the agent's page, goes to the Roles tab.
      {
        const t = await open(1280, 'dark', 'admin');
        await go(t, `/admin#agent/${agent.key}`);
        await t.waitFor('#agent-page:not([hidden])');
        const href = await t.eval(`(document.querySelector('#agent-page [data-agent-roles-link]') || {}).getAttribute ? document.querySelector('#agent-page [data-agent-roles-link]').getAttribute('href') : null`);
        expect(href === '#roles' && (await text(t, '#agent-page')).includes('What agents may do is set in Roles.'), `the Chat panel's Roles link is ${href}`);
        await press(t, '#agent-page [data-agent-roles-link]');
        await t.waitFor('#manage-content-roles:not([hidden])').catch(() => {});
        expect(await t.eval(`location.hash`) === '#roles' && !(await hiddenOf(t, '#manage-content-roles')) && await hiddenOf(t, '#agent-page'), 'the Chat panel link does not open Manage > Roles');
        const page = await fetch(server.base + '/admin', { headers: { cookie: jars[`${server.base}|admin`].map((c) => `${c.name}=${c.value}`).join('; ') } });
        expect(page.status === 200 && (await page.text()).includes('data-part="roles"'), 'the address /admin#roles has no Roles section to open');
        expect(t.problems.length === 0, `Roles links: ${t.problems.join('; ')}`);
        await t.close();
      }
    }
    // With no way in at all (its person changed their password): Disconnected, and what to do about it.
    await call('admin', 'DELETE', `/api/users/${agent.key}/token`);
    await go(tab, `/admin#agent/${agent.key}`);
    expect(await waitText(tab, '[data-agent-way]', 'Not connected.'), 'an agent with no way in does not say Not connected');
    cp = await connectionOf(tab);
    expect(cp.state === 'Disconnected' && cp.ended === "Claude can't get in." && cp.hint === 'Reconnect it, or delete it here and remove it from the app too.' && cp.primary && cp.del === 'Delete' && !cp.life, `a disconnected agent reads ${JSON.stringify(cp)}`);
    await press(tab, '[data-agent="reconnect"]');
    await tab.waitFor('dialog[open] .agent-reconnect');
    const none = await tab.eval(`(() => { const d = document.querySelector('dialog[open]'); return { ways: [...d.querySelector('[data-agent-route]').options].map((o) => o.value).join(), way: d.querySelector('[data-agent-route]').value, make: d.querySelector('[data-ok]').getClientRects().length, text: d.querySelector('.sdk-dialog-body').textContent }; })()`);
    expect(none.ways === 'signin,code,form,script' && none.way === 'signin' && !none.make && /choose Claude \(admin's agent\) under Connect as/.test(none.text), `Reconnect with no way in reads ${JSON.stringify(none)}`);
    await tab.click('dialog[open] button', 'Cancel');
    await waitDialog(tab, false);

    // Turn off and on: it can't be reconnected while it is off.
    await press(tab, '[data-agent="off"]');
    expect(await waitText(tab, '[data-agent="off"]', 'Turn on'), 'Turn off did not change the button to Turn on');
    expect((await call('admin', 'GET', `/api/users/${agent.key}`)).json.user.off === true, 'Turn off did not turn the agent off on the server');
    cp = await connectionOf(tab);
    expect(cp.state === 'Off' && !cp.reconnect && !cp.del && cp.hint === 'It is off. Turn it on to reconnect it.', `while off the panel reads ${JSON.stringify(cp)}`);
    await press(tab, '[data-agent="back"]');
    await tab.waitFor('#agents-main:not([hidden])');
    expect((await rowOf(tab, agent.key)).state === 'Off', 'the row does not say the agent is off');
    await tab.click(`[data-agent-row="${agent.key}"]`);
    await tab.waitFor('#agent-page:not([hidden])');
    await press(tab, '[data-agent="off"]');
    expect(await waitText(tab, '[data-agent="off"]', 'Turn off') && (await connectionOf(tab)).state === 'Disconnected', 'Turn on did not turn it on');
    expect((await call('admin', 'GET', `/api/users/${agent.key}`)).json.user.off === false, 'Turn on did not turn the agent on on the server');

    // Set up, People (before the delete): whose agent it is, no role to pick, and Take off.
    {
      const t = await open(1280, 'dark', 'admin');
      await go(t, `/?setup=${encodeURIComponent(space.id)}#members`);
      await t.waitFor(`#setup-agents [data-agent="${agent.key}"]`);
      const m = await t.eval(`(() => { const row = document.querySelector('#setup-agents [data-agent="${agent.key}"]'); return { label: row.querySelector('strong').textContent, among: Boolean(document.querySelector('[data-member="${agent.key}"]')), role: /moderator|member|visitor/i.test(row.textContent) || Boolean(document.querySelector('[data-role-of="${agent.key}"]')), ticks: row.querySelectorAll('input, select, .mf-switch-btn').length }; })()`);
      expect(m.label === "Claude (admin's agent)", `the agent's line reads "${m.label}"`);
      expect(!m.among && !m.role && m.ticks === 0, 'the agent is among the members, or has a role to pick');
      await t.click(`#setup-agents [data-agent="${agent.key}"] button`);
      await t.waitFor('dialog[open] [data-ok]');
      await t.click('dialog[open] [data-ok]');
      await sleep(1200);
      const members = (await call('admin', 'GET', `/api/spaces/${space.id}`)).json.space.members || [];
      expect(!members.includes(agent.key), 'Take off in Set up did not take it out of the space');
      await shot(t, 'setup-members-1280-dark', false);
      expect(t.problems.length === 0, `Set up: ${t.problems.join('; ')}`);
      await t.close();
    }

    // Modules > Configuration > Recent activity: a line names its asker from the fields, as text (the list is stubbed, so the
    // lines are exact: the server's own are read by check-agent-asker).
    {
      const lines = [
        { at: '2026-10-15T08:55:00.000Z', moduleName: 'Planner', what: 'saved a milestone', askerName: "Claude (Mia's agent)", askerAgent: true, carrierName: 'Mia', byName: "Claude (Mia's agent), carried out by Mia's page" },
        { at: '2026-10-15T08:50:00.000Z', moduleName: 'Planner', what: 'saved a note', askerName: `${HOSTILE} (Mia's agent)`, askerAgent: true, carrierName: HOSTILE, byName: 'x' },
        { at: '2026-10-15T08:45:00.000Z', moduleName: 'Planner', what: 'saved work', askerName: '<b>Zed</b>', askerAgent: false, byName: '<b>Zed</b>' },
        { at: '2026-10-15T08:40:00.000Z', moduleName: 'Planner', what: 'saved an old line', byName: 'Old Name' },
        { at: '2026-10-15T08:35:00.000Z', moduleName: 'Planner', what: 'saved a person line named like an agent', askerName: 'Claude (agent)', askerAgent: false },
      ];
      for (const size of [1280, 390]) {
        const t = await open(size, 'dark', 'admin');
        await t.cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/modules/activity' }] }, t.sid);
        t.cdp.listeners.push((m) => {
          if (m.method !== 'Fetch.requestPaused' || m.sessionId !== t.sid) return;
          t.cdp.send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify({ activity: lines })).toString('base64') }, t.sid).catch(() => {});
        });
        await go(t, '/admin#modules');
        await t.waitFor('#module-activity li');
        const rows = await t.eval(`[...document.querySelectorAll('#module-activity li .activity-event')].map((e) => ({ text: e.textContent, marks: e.querySelectorAll('.activity-agent').length, markup: e.querySelectorAll('img, b, script').length }))`);
        expect(rows.length === 5, `${size}: the activity list has ${rows.length} rows, not 5`);
        expect(rows[0] && /^saved a milestone by Claude \(Mia's agent\), carried out by Mia's page$/.test(rows[0].text) && rows[0].marks === 0, `${size}: an agent line with a carrier reads "${rows[0] && rows[0].text}" with ${rows[0] && rows[0].marks} marks`);
        expect(rows[1] && rows[1].text.includes(`by ${HOSTILE} (Mia's agent), carried out by ${HOSTILE}'s page`) && rows[1].markup === 0, `${size}: a script-looking asker or carrier is not drawn as text`);
        expect(rows[2] && rows[2].text === 'saved work by <b>Zed</b>' && rows[2].marks === 0 && rows[2].markup === 0, `${size}: a plain person line reads "${rows[2] && rows[2].text}"`);
        expect(rows[3] && rows[3].text === 'saved an old line by Old Name' && rows[3].marks === 0, `${size}: a line with only byName reads "${rows[3] && rows[3].text}"`);
        expect(rows[4] && rows[4].marks === 0, `${size}: the agent mark is drawn without askerAgent`);
        expect(!(await pwn(t)) && await wide(t) <= 1, `${size}: the activity list ran a script or scrolls sideways`);
        await t.eval(`(() => { const b = document.getElementById('activity-box'); b.scrollIntoView({ block: 'center' }); })()`);
        await shot(t, `activity-${size}-dark`, false);
        await t.switchMode('light'); await t.settle();
        await shot(t, `activity-${size}-light`, false);
        await t.close();
      }
    }

    // A member: no Manage page, no agent controls, the server refuses.
    {
      const t = await open(1280, 'dark', 'mia');
      await go(t, '/admin#users');
      await sleep(1500);
      expect(await t.eval(`document.getElementById('agents-section') === null || document.getElementById('agents-section').getClientRects().length === 0`) && /Owners only/.test(await t.eval(`document.body.innerText`)), 'a member is shown the Manage page, or its agent controls');
      await t.close();
      expect((await call('mia', 'GET', `/api/users/${agent.key}/token`)).status === 404, 'a member could read the agent\'s token record');
      expect((await call('mia', 'POST', `/api/users/${agent.key}/token`)).status === 404, 'a member could make a token for someone else\'s agent');
      expect((await call('mia', 'GET', `/api/users/${agent.key}/agent-log`)).status === 404, 'a member could read the agent\'s log');
      const own = await call('mia', 'POST', '/api/users', { agent: true });
      expect(own.status === 201 && own.json.user.onBehalfOf.name === 'Mia', 'a member could not add an agent of their own');
      expect((await call('mia', 'DELETE', `/api/users/${own.json.user.key}`)).status === 200, 'a member could not delete their own agent');
      expect((await call('mia', 'PATCH', '/api/settings', { agents: false })).status === 403, 'a member could turn Agents off');
    }

    // 390 wide: the agent's page and the token dialog.
    {
      const t = await open(390, 'dark', 'admin');
      await go(t, `/admin#agent/${agent.key}`);
      await t.waitFor('[data-agent="reconnect"]:not([hidden])');
      await sleep(400);
      expect(await wide(t) <= 1, '390: the agent page scrolls sideways');
      for (const sel of ['[data-agent="reconnect"]', '[data-agent="off"]', '[data-agent="delete"]', '[data-agent="rename"]']) expect(await hit(t, sel) >= 43.5, `390: ${sel} is ${await hit(t, sel)} px tall (44 is the least)`);
      // The state is whole beside a short name, and goes under one that leaves it no space.
      const head = () => t.eval(`(() => { const c = document.querySelector('[data-agent-state]'); const h = document.querySelector('[data-agent-title]'); const words = document.createRange(); words.selectNodeContents(c); const w = words.getBoundingClientRect(); const b = c.getBoundingClientRect(); const n = h.getBoundingClientRect(); return { text: c.textContent, whole: w.left >= b.left && w.right <= b.right && b.right <= innerWidth, under: b.top >= n.bottom - 1, left: Math.round(b.left - n.left) }; })()`);
      for (const [name, under] of [['Bo', false], ['Claude', null], ['Planning helper for trips', true]]) {
        const other = (await call('admin', 'POST', '/api/users', { agent: true, displayName: name, expires: '30d' })).json.user;
        await go(t, `/admin#agent/${other.key}`);
        const at = await head();
        expect(at.text === 'Not used yet' && at.whole && (under === null || at.under === under) && (!at.under || at.left === 0), `390: the state of "${name}" reads ${JSON.stringify(at)}`);
        const file = `agent-head-${name.split(' ')[0].toLowerCase()}-390`;
        await shot(t, `${file}-dark`);
        await t.switchMode('light'); await t.settle();
        await shot(t, `${file}-light`);
        await t.switchMode('dark'); await t.settle();
        await call('admin', 'DELETE', `/api/users/${other.key}`);
      }
      await go(t, `/admin#agent/${agent.key}`);
      await shot(t, 'agent-page-390-dark');
      await t.switchMode('light'); await t.settle();
      await shot(t, 'agent-page-390-light');
      await t.switchMode('dark'); await t.settle();
      await go(t, '/admin#agents/add');
      await t.waitFor('#agent-add select');
      await choose(t, '#agent-add [data-agent-route]', 'signin');
      expect(await wide(t) <= 1, '390: the address and its steps scroll sideways');
      await shot(t, 'add-address-390-dark');
      await choose(t, '#agent-add [data-agent-route]', 'script');
      expect(await wide(t) <= 1 && await hit(t, '#agent-add [data-agent="make"]') >= 43.5, '390: Add agent scrolls sideways, or Make token is under 44 px tall');
      await shot(t, 'add-token-390-dark');
      // Cancel while the token is made: it is made, so its window still opens.
      await holdAnswer(t, '/\\/api\\/users$/');
      await press(t, '#agent-add [data-agent="make"]');
      expect(await waitForPage(t, () => t.eval('window.__held'), { soft: true }), '390: Make token sent nothing');
      await press(t, '#agent-add .agent-add-rest a.btn'); await sleep(300);
      expect(await t.eval('location.hash') === '#agents', '390: Cancel on Add agent did not go back to the list');
      await t.eval('(window.__answer(), 1)');
      await t.waitFor('dialog.agent-token-dialog[open]');
      await tokenWindow(t, { route: 'script', title: "Script (admin's agent) is added", label: '390 token window' });
      expect(await wide(t) <= 1, '390: the token dialog makes the page scroll sideways');
      const tokenWide = await t.eval(`(() => { const d = document.querySelector('dialog.agent-token-dialog'); const r = d.getBoundingClientRect(); const k = d.querySelector('.agent-token-value').getBoundingClientRect(); return { left: r.left, right: r.right, kLeft: k.left, kRight: k.right, width: window.innerWidth }; })()`);
      expect(tokenWide.left >= 0 && tokenWide.right <= tokenWide.width && tokenWide.kLeft >= tokenWide.left && tokenWide.kRight <= tokenWide.right + 1, `390: the token box is outside the dialog or the window (${JSON.stringify(tokenWide)})`);
      for (const sel of ['dialog [data-agent="copy"]', 'dialog [data-agent="token-done"]']) expect(await hit(t, sel) >= 43.5, `390: ${sel} is ${await hit(t, sel)} px tall (44 is the least)`);
      await shot(t, 'token-dialog-390-dark', false);
      await t.switchMode('light'); await t.settle();
      await shot(t, 'token-dialog-390-light', false);
      await t.switchMode('dark'); await t.settle();
      await copyAndClose(t, '390');
      const scriptKey = await t.eval(`location.hash.slice('#agent/'.length)`);
      await t.waitFor('[data-agent="reconnect"]:not([hidden])');
      const lost = await connectionOf(t);
      expect(lost.state === 'Not used yet' && lost.hint === 'Lost the token? Reconnect makes a new one.', `an unused token's panel reads ${JSON.stringify(lost)}`);
      await call('admin', 'DELETE', `/api/users/${scriptKey}`);
      await go(t, `/admin#agents`);
      await t.waitFor(`[data-agent-row="${agent.key}"]`);
      expect(await wide(t) <= 1, '390: the Agents tab scrolls sideways');
      expect(await hit(t, `[data-agent-row="${agent.key}"]`) >= 43.5 && await hit(t, '#add-agent-toggle') >= 43.5, '390: a row or Add agent is under 44 px tall');
      await shot(t, 'agents-390-dark');
      await go(t, '/admin#users');
      await t.waitFor('#users .user-card');
      expect(await wide(t) <= 1, '390: the Users tab scrolls sideways');
      await shot(t, 'users-390-dark');
      expect(t.problems.length === 0, `390: ${t.problems.join('; ')}`);
      await t.close();
    }

    // Delete: a typed confirm, then the list without it.
    await go(tab, `/admin#agent/${agent.key}`);
    await tab.waitFor('[data-agent="delete"]');
    await press(tab, '[data-agent="delete"]');
    expect(await waitDialog(tab, true), 'Delete asked nothing');
    expect(await tab.eval(`document.querySelector('dialog [data-ok]').disabled`), 'Delete is on before the name is typed');
    expect(/Its connection stops\. What it added keeps its name\./.test(await text(tab, 'dialog[open]')) && /Remove it from the app too\. In Claude: Settings, then Connectors\./.test(await text(tab, 'dialog[open]')), 'Delete does not say to remove it from the app too');
    await tab.typeInto('dialog input', 'Claude');
    await tab.click('dialog [data-ok]');
    expect(await waitDialog(tab, false), 'the Delete question did not close');
    await tab.waitFor('#agents-main:not([hidden])');
    expect(await tab.eval(`location.hash`) === '#agents', `after Delete the address is ${await tab.eval('location.hash')}`);
    expect(await tab.eval(`!document.querySelector('[data-agent-row="${agent.key}"]')`), 'the deleted agent is still in the list');
    expect((await call('admin', 'GET', `/api/users/${agent.key}`)).status === 404, 'Delete did not delete the agent on the server');
    expect(tab.problems.length === 0, `Manage: ${tab.problems.join('; ')}`);
    await tab.close();

    // Set-up agents (plan-admin-agent.md, step 1): the switch only with the server's AGENT_SETUP, the kind to choose only while
    // it is on here, the account shown as "(admin's set-up agent)", and the Roles grid's Set-up agent column (plan-agent-matrix.md,
    // decision 3): headed in plain words, its two rows boxed only there, every other cell of it boxless.
    {
      const t0 = await open(1280, 'dark', 'admin');
      await go(t0, '/admin#agents');
      await t0.waitFor('#agents-on-server:not([hidden])');
      expect(await hiddenOf(t0, '#setup-agents-on-server'), 'without AGENT_SETUP the Set-up agents switch shows');
      expect(t0.problems.length === 0, `users, no AGENT_SETUP: ${t0.problems.join('; ')}`);
      await t0.close();
      const dir = tmp(); const port = await freePort();
      setup = await startServer(dir, port, 'first', { AGENT_TOKENS: 'true', AGENT_SETUP: 'true' });
      await signIn('admin', setup);
      expect((await call('admin', 'PATCH', '/api/settings', { agents: true }, setup)).status === 200, 'could not turn Agents on for the set-up block');
      const t = await open(1280, 'dark', 'admin', setup);
      await go(t, '/admin#agents/add');
      await t.waitFor('#agent-add select');
      expect(!(await t.eval(`document.getElementById('set-setup-agents').checked`)), 'Set-up agents start on');
      await choose(t, '#agent-add [data-agent-route]', 'code');
      expect(await t.eval(`!document.querySelector('[data-agent-kind]')`), 'the kind shows while Set-up agents are off');
      await t.eval(`location.hash = 'agents'`);
      await t.waitFor('#setup-agents-on-server:not([hidden])');
      await press(t, '#set-setup-agents');
      await sleep(600);
      expect((await call('admin', 'GET', '/api/settings', undefined, setup)).json.settings.setupAgents === true, 'the switch did not save');
      await press(t, '#add-agent-toggle');
      await t.waitFor('#agent-add select');
      await choose(t, '#agent-add [data-agent-route]', 'code');
      const kinds = await t.eval(`[...document.querySelectorAll('[data-agent-kind] option')].map((o) => o.textContent)`);
      expect(kinds.join() === 'Works in spaces,Sets up spaces', `the kinds read ${kinds}`);
      // Set-up agents are turned off elsewhere while the form is open: the server's sentence, and nothing made.
      await choose(t, '[data-agent-kind]', 'setup');
      await call('admin', 'PATCH', '/api/settings', { setupAgents: false }, setup);
      await press(t, '#agent-add [data-agent="make"]');
      await t.waitFor('[data-agent-add-error]:not([hidden])');
      expect((await call('admin', 'GET', '/api/users', undefined, setup)).json.users.every((u) => !u.agent), 'set-up agents turned off part way still made one');
      await call('admin', 'PATCH', '/api/settings', { setupAgents: true }, setup);
      await press(t, '#agent-add [data-agent="make"]');
      await t.waitFor('dialog.agent-token-dialog[open]');
      await tokenWindow(t, { route: 'code', title: "Claude (admin's set-up agent) is added", label: 'the set-up agent\'s token', setup: true });
      await copyAndClose(t, 'the set-up agent\'s token');
      await t.waitFor('#agent-page:not([hidden])');
      const made = (await call('admin', 'GET', '/api/users', undefined, setup)).json.users.find((u) => u.agent);
      expect(made && made.kind === 'setup', `the page made ${made && made.kind}`);
      expect(await waitText(t, '[data-agent-title]', "Claude (admin's set-up agent)"), `its page is titled ${await text(t, '[data-agent-title]')}`);
      await go(t, '/admin#agents');
      await t.waitFor(`[data-agent-row="${made.key}"]`);
      const sr = await rowOf(t, made.key);
      expect(sr.name === "Claude (admin's set-up agent)" && sr.sub === 'Owner: admin \u00b7 Sets up spaces', `its row reads ${JSON.stringify(sr)}`);
      const roles = (await call('admin', 'GET', '/api/roles', undefined, setup)).json;
      expect(roles.columns.join() === 'owner,moderator,member,visitor,guest,agent,setup', `the server's columns are ${roles.columns}`);
      await go(t, '/admin#roles');
      await t.waitFor('#roles-table tbody tr');
      const g = await t.eval(`(() => ({
        heads: [...document.querySelectorAll('#roles-table thead th')].slice(1).map((h) => h.textContent.trim()),
        rows: [...document.querySelectorAll('#roles-table tbody tr:not(.sdk-table-group)')].map((tr) => ({ key: (tr.querySelector('input') || { dataset: {} }).dataset.perm || null, cells: tr.children.length, boxes: [...tr.querySelectorAll('td')].map((td) => !!td.querySelector('input')) })),
      }))()`);
      expect(g.heads.join() === 'Owner,Moderator,Member,Visitor,Guest,Agent,Set-up agent', `the columns are ${g.heads.join(', ')}`);
      expect(g.rows.every((r) => r.cells === 8), 'a row is not eight cells wide');
      for (const key of ['agentMakeSpaces', 'agentChangeSpaces', 'agentAskPeople']) {
        const row = g.rows.find((r) => r.key === key);
        expect(row && row.boxes.join() === 'false,false,false,false,false,false,true', `the ${key} row's boxes are ${row && row.boxes}`);
      }
      const members = g.rows.find((r) => r.key === 'agentMembers');
      expect(members && members.boxes.join() === 'false,false,false,false,false,true,false', `the agentMembers row's boxes are ${members && members.boxes}`);
      expect(g.rows.filter((r) => r.key && !['agentMakeSpaces', 'agentChangeSpaces', 'agentAskPeople'].includes(r.key)).every((r) => !r.boxes[6]), 'a box under Set-up agent on a row it can never have');
      await press(t, '#roles-table input[data-role="setup"][data-perm="agentMakeSpaces"]');
      await sleep(500);
      expect((await call('admin', 'GET', '/api/roles', undefined, setup)).json.roles.setup.agentMakeSpaces === true, 'a tick in the Set-up agent column did not save');
      await shot(t, 'roles-setup-agent-1280-dark');
      expect(t.problems.length === 0, `set-up agents: ${t.problems.join('; ')}`);
      await t.close();
    }

    // How long a token lasts, (the page counts days by its own clock, frozen by tools/shots.mjs): the default,
    // Never expires (no date, never "NaN"), the warning inside 7 days, and the line once it has ended (stored tokens, the server restarted).
    {
      const dir = tmp(); const port = await freePort();
      const env = { AGENT_TOKENS: 'true' };
      const NOW = Date.parse(`${TODAY}T12:00:00.000Z`); // the page's clock, frozen (tools/shots.mjs)
      exp = await startServer(dir, port, 'first', env);
      await signIn('admin', exp);
      expect((await call('admin', 'PATCH', '/api/settings', { agents: true }, exp)).status === 200, 'could not turn Agents on for the lifetime block');
      const ag = (await call('admin', 'POST', '/api/users', { agent: true }, exp)).json.user;
      const page = `/admin#agent/${ag.key}`;
      const stored = () => call('admin', 'GET', `/api/users/${ag.key}/token`, undefined, exp);
      const DATE = '[A-Z][a-z]{2} \\d{1,2}, \\d{4}';
      let t = await open(1280, 'dark', 'admin', exp);
      await go(t, page);
      // Never expires.
      await reconnect(t, { life: 'never' });
      expect(await text(t, '[data-agent-token-ends]') === 'Never expires.' && !/NaN|Invalid/.test(await text(t, 'dialog.agent-token-dialog')), `the token window's end reads "${await text(t, '[data-agent-token-ends]')}"`);
      const never = (await stored()).json.token;
      expect(never.lifetime === 'never' && never.expiresAt === null, `the page did not send expires: never (stored ${JSON.stringify(never)})`);
      await copyAndClose(t, 'never');
      await waitText(t, '[data-agent-life]', 'Never expires.'); // the panel is read again once the window closes
      let st = await connectionOf(t);
      expect(st.life === 'Never expires.' && !st.ending && st.state === 'Not used yet', `a never-expiring token reads ${JSON.stringify(st)}`);
      // The default: 30 days.
      await press(t, '[data-agent="reconnect"]');
      await t.waitFor('dialog[open] .agent-reconnect');
      await press(t, 'dialog [data-ok]');
      await t.waitFor('dialog.agent-token-dialog[open]');
      // The window's end is the stored token's own end (the same date the page shows), never "Never expires." for 30 days.
      const madeEnd = (await stored()).json.token;
      const endLine = await text(t, '[data-agent-token-ends]');
      expect(madeEnd.lifetime === '30d' && madeEnd.expiresAt !== null, `the default was not 30 days (stored ${JSON.stringify(madeEnd)})`);
      expect(new RegExp(`^Ends ${DATE}\\.$`).test(endLine) && endLine.includes(await t.eval(`new Date(${JSON.stringify(madeEnd.expiresAt)}).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })`)), `the 30-day token window's end reads "${endLine}"`);
      await copyAndClose(t, '30 days');
      await waitText(t, '[data-agent-life]', 'Works for 30 days'); // the panel is read again once the window closes
      st = await connectionOf(t);
      expect(new RegExp(`^Works for 30 days, until ${DATE}\\.$`).test(st.life) && !st.ending, `a 30-day token reads ${JSON.stringify(st)}`);
      const rowNow = async () => { await go(t, '/admin#agents'); await t.waitFor(`[data-agent-row="${ag.key}"]`); return rowOf(t, ag.key); };
      let ends = await rowNow();
      expect(ends.state === 'Not used yet' && !/ends/.test(ends.sub), `a 30-day token's row reads ${JSON.stringify(ends)}`);
      await t.close();
      // Stored tokens with an end in 3 days, then one that has passed.
      const restartWith = async (createdAt, expiresAt) => {
        await stopServer(exp);
        const file = path.join(dir, 'tokens.json');
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        data.tokens = data.tokens.map((x) => ({ ...x, lifetime: '30d', createdAt, expiresAt }));
        fs.writeFileSync(file, JSON.stringify(data));
        exp = await startServer(dir, port, 'second', env);
        await signIn('admin', exp);
      };
      const DAY = 86400000;
      await restartWith(new Date(NOW - 27 * DAY).toISOString(), new Date(NOW + 3 * DAY - 3600000).toISOString());
      t = await open(1280, 'dark', 'admin', exp);
      await go(t, page);
      await t.waitFor('[data-agent="reconnect"]:not([hidden])');
      st = await connectionOf(t);
      expect(new RegExp(`^Ends in 3 days \\(${DATE}\\)\\. Reconnect before then\\.$`).test(st.ending) && st.state === 'Not used yet' && new RegExp(`^Works for 30 days, until ${DATE}\\.$`).test(st.life), `a token ending in 3 days reads ${JSON.stringify(st)}`);
      await shot(t, 'agent-page-token-ends-soon-1280-dark');
      ends = await rowNow();
      expect(ends.sub.endsWith(' \u00b7 Token ends in 3 days'), `the row does not say "Token ends in 3 days": ${JSON.stringify(ends)}`);
      await t.close();
      await restartWith(new Date(NOW - 30 * DAY).toISOString(), new Date(NOW - 3600000).toISOString());
      t = await open(1280, 'dark', 'admin', exp);
      await go(t, page);
      await t.waitFor('[data-agent="reconnect"]:not([hidden])');
      st = await connectionOf(t);
      expect(st.state === 'Disconnected' && new RegExp(`^The token ended ${DATE}\\.$`).test(st.way) && st.ended === "Claude can't get in." && st.primary && st.del === 'Delete' && !st.ending && !st.life, `an ended token reads ${JSON.stringify(st)}`);
      await shot(t, 'agent-page-token-ended-1280-dark');
      ends = await rowNow();
      expect(ends.state === 'Disconnected' && ends.tone === 'danger', `an ended token's row reads ${JSON.stringify(ends)}`);
      expect(t.problems.length === 0, `lifetime block: ${t.problems.join('; ')}`);
      await t.close();
    }
    // The set-up agent's page (plan-admin-agent.md, step 4): Waiting for you (Approve, Decline, a 409's sentence), Undo on each change
    // (disabled with its reason; a made space asks first), What it did, the connect guide, what it has left today, and the mark
    // "Made by Claude (admin's set-up agent)" with Keep on Manage's spaces list and on Home. Run on the throwaway server with AGENT_SETUP.
    {
      const MARK = "Made by Builder (admin's set-up agent)";
      const adm = async (method, url, body) => call('admin', method, url, body, setup);
      expect((await adm('PATCH', '/api/roles/setup', { agentMakeSpaces: true, agentChangeSpaces: true, agentAskPeople: true })).status === 200, 'could not tick the set-up agent rows');
      expect((await adm('POST', '/api/users', { login: 'olga', displayName: 'Olga', role: 'owner', password: PASSWORD })).status === 201, 'could not make the owner (set-up block)');
      expect((await adm('POST', '/api/users', { login: 'mia', displayName: 'Mia', role: 'member', password: PASSWORD })).status === 201, 'could not make the member (set-up block)');
      await signIn('olga', setup); await signIn('mia', setup);
      const users = (await adm('GET', '/api/users')).json.users;
      const mia = users.find((u) => u.login === 'mia');
      const agent = users.find((u) => u.agent && u.kind === 'setup');
      expect((await adm('PATCH', `/api/users/${agent.key}`, { displayName: 'Builder' })).status === 200, 'could not name the set-up agent');
      const other = (await adm('POST', '/api/users', { agent: true, kind: 'setup', displayName: 'Other' })).json.user;
      const token = (await adm('POST', `/api/users/${agent.key}/token`)).json.token;
      const bot = (method, url, body) => call('__none', method, url, body, setup, token);
      const template = (await bot('GET', '/api/agent/templates')).json.templates[0].id;
      const icons = (await bot('GET', '/api/agent/icons')).json.icons;
      const make = async (name) => { const r = await bot('POST', '/api/agent/spaces', { name, template }); expect(r.status === 200, `the agent could not make ${name}: ${r.status}`); return r.json.space; };
      const lisbon = await make('Lisbon');
      const porto = await make(`Porto ${HOSTILE}`);
      const quiet = await make('Quiet');
      expect((await bot('PATCH', `/api/agent/spaces/${lisbon.id}`, { name: 'Lisbon 2027' })).status === 200, 'the agent could not rename');
      expect((await bot('PATCH', `/api/agent/spaces/${quiet.id}`, { icon: icons[1] })).status === 200, 'the agent could not change an icon');
      const askAdd = await bot('POST', `/api/agent/spaces/${lisbon.id}/asks`, { ask: 'add', person: mia.key });
      expect(askAdd.status === 202, `the ask was ${askAdd.status}`);
      const asksUrl = `/api/users/${agent.key}/asks`;
      const page = `/admin#agent/${agent.key}`;
      const listed = async () => (await adm('GET', asksUrl)).json.asks;
      const t = await open(1280, 'dark', 'admin', setup);
      await go(t, page);
      await t.waitFor('[data-agent-ask]');
      expect(await waitText(t, '[data-agent-title]', "Builder (admin's set-up agent)"), `the page is titled ${await text(t, '[data-agent-title]')}`);
      const view = await t.eval(`(() => {
        const vis = (sel) => { const e = document.querySelector(sel); return !!e && !e.hidden && e.getClientRects().length > 0; };
        const panel = (title) => [...document.querySelectorAll('#agent-page .panel')].find((p) => (p.querySelector('h2') || {}).textContent === title);
        const shown = (title) => { const p = panel(title); return !!p && !p.hidden && p.getClientRects().length > 0; };
        return {
          waiting: shown('Waiting for you'), undo: shown('What it changed'), can: vis('#agent-page [data-agent-setup]'), ordinary: vis('#agent-page [data-agent-ordinary]'),
          asks: [...document.querySelectorAll('[data-agent-ask]')].map((li) => ({ text: li.querySelector('.agent-ask-what > span').textContent, buttons: [...li.querySelectorAll('button')].map((b) => b.textContent) })),
          changes: [...document.querySelectorAll('[data-agent-change]')].map((li) => ({ text: li.querySelector('.agent-change-text').textContent, undo: !!li.querySelector('[data-agent-undo]') && !li.querySelector('[data-agent-undo]').disabled })),
          limits: [...document.querySelectorAll('[data-agent-limits] li')].map((l) => l.textContent),
          log: [...document.querySelectorAll('[data-agent-log] .agent-log-what')].map((l) => l.textContent),
        };
      })()`);
      expect(view.waiting && view.undo && view.can && !view.ordinary, `the set-up agent's panels are ${JSON.stringify({ w: view.waiting, u: view.undo, c: view.can, ordinary: view.ordinary })}`);
      expect(view.asks.length === 1 && view.asks[0].buttons.join() === 'Approve,Decline', `waiting reads ${JSON.stringify(view.asks)}`);
      expect(view.asks[0].text === (await listed())[0].text && /asks to add Mia to Lisbon 2027\./.test(view.asks[0].text), `the ask reads "${view.asks[0].text}"`);
      expect(view.changes.length === 5 && view.changes.every((c) => c.undo), `the changes are ${JSON.stringify(view.changes)}`);
      expect(view.changes.some((c) => c.text === 'Renamed the space Lisbon 2027') && view.changes.some((c) => c.text === 'Changed the icon of the space Quiet') && view.changes.some((c) => c.text === 'Made the space Quiet'), `the changes read ${JSON.stringify(view.changes.map((c) => c.text))}`);
      expect(view.limits.join('|') === 'Spaces it can still make today: 2 of 5|Changes it can still make today: 28 of 30|Waiting for you: 1', `the limits read ${view.limits.join('|')}`);
      expect(view.log.includes('Asked to add a person to the space Lisbon 2027') && view.log.includes('Renamed the space Lisbon 2027') && view.log.includes('Made the space Quiet'), `What it did reads ${JSON.stringify(view.log)}`);
      expect(!view.log.some((l) => /Mia/.test(l)) && !view.changes.some((c) => /Mia/.test(c.text)), 'a person is named in What it did or in the changes');
      expect(await pwn(t) === 0 && !(await t.eval(`!!document.querySelector('#agent-page img[src="x"]')`)), 'a script-looking space name ran or became an element');
      expect(await wide(t) <= 0, `the set-up agent's page scrolls sideways at 1280 (${await wide(t)})`);
      await shot(t, 'setup-agent-page-1280-dark');
      // Another agent's bell line opens its own page.
      await signIn('olga', setup);
      const bell = (await call('olga', 'GET', '/api/notifications', undefined, setup)).json.notifications.find((x) => /asks to add Mia to Lisbon 2027/.test(x.title));
      expect(bell && bell.href === page, `the bell line opens ${bell && bell.href}`);
      await go(t, `/admin#agent/${other.key}`);
      expect(await waitText(t, '[data-agent-title]', "Other (admin's set-up agent)"), 'the other set-up agent\'s page did not open');
      expect((await t.eval(`document.querySelectorAll('[data-agent-ask]').length`)) === 0 && !(await hiddenOf(t, '[data-agent-asks-empty]')), 'another agent shows this one\'s asks');
      await go(t, bell.href);
      // The title is drawn at once; the asks list fills after the page's own request, so wait for the ask, not the title.
      await t.waitFor('[data-agent-ask]').catch(() => {});
      expect(await waitText(t, '[data-agent-title]', "Builder (admin's set-up agent)") && await t.eval(`document.querySelectorAll('[data-agent-ask]').length`) === 1, 'the bell line did not open the right agent with its ask');
      // An ordinary agent's page has none of this.
      const ord = (await adm('POST', '/api/users', { agent: true, displayName: 'Reader' })).json.user;
      await go(t, `/admin#agent/${ord.key}`);
      // An ordinary agent's page has both lists too (plan-agent-edit-delete.md, step 7), empty, and none of the set-up limits.
      expect(await waitText(t, '[data-agent-title]', "Reader (admin's agent)") && !(await hiddenOf(t, '[data-agent-asks-empty]')) && !(await hiddenOf(t, '[data-agent-changes-empty]')) && await hiddenOf(t, '[data-agent-limits]') && !(await hiddenOf(t, '[data-agent-works]')), 'the ordinary agent\'s page does not show its two lists, or shows the set-up limits');
      // A set-up agent with no way in: Reconnect makes a token, whose window has no spaces to tick.
      await go(t, `/admin#agent/${other.key}`);
      await reconnect(t, { route: 'form' });
      await tokenWindow(t, { route: 'form', title: "New token for Other (admin's set-up agent)", label: 'set-up token window', setup: true });
      await copyAndClose(t, 'set-up token window');
      await go(t, page);
      await t.waitFor('[data-agent-ask]');
      // A 409: the owner answered elsewhere; the page's Decline gets the server's sentence, and the list is drawn again.
      expect((await adm('POST', `${asksUrl}/${askAdd.json.ask.id}`, { decision: 'approve' })).status === 200, 'could not approve by the API');
      await press(t, '[data-agent-answer="decline"]');
      expect(await waitText(t, '[data-agent-asks-status]', '.'), 'a 409 said nothing');
      const sentence = (await adm('POST', `${asksUrl}/${askAdd.json.ask.id}`, { decision: 'decline' }));
      expect(sentence.status === 409 && (await text(t, '[data-agent-asks-status]')) === sentence.json.error, `the 409 reads "${await text(t, '[data-agent-asks-status]')}" and the server says "${sentence.json.error}"`);
      expect(await t.eval(`document.querySelectorAll('[data-agent-ask]').length`) === 0 && !(await hiddenOf(t, '[data-agent-asks-empty]')), 'the answered ask is still listed');
      // Approve works: a moderator tick for Mia, now a member of Lisbon.
      const mod = await bot('POST', `/api/agent/spaces/${lisbon.id}/asks`, { ask: 'moderator', person: mia.key, on: true });
      expect(mod.status === 202, `the moderator ask was ${mod.status}`);
      await go(t, page);
      await t.waitFor('[data-agent-ask]');
      expect(/moderator/i.test(await text(t, '[data-agent-ask] .agent-ask-what')), 'the moderator ask does not read as one');
      await press(t, '[data-agent-answer="approve"]');
      expect(await waitText(t, '[data-agent-asks-status]', 'Approved'), `Approve said "${await text(t, '[data-agent-asks-status]')}"`);
      expect((await listed()).find((a) => a.id === mod.json.ask.id).state === 'approved' && await t.eval(`document.querySelectorAll('[data-agent-ask]').length`) === 0, 'Approve did not end the ask');
      // Undo: a rename puts the name back, with no question; a made space asks first, and Cancel keeps it.
      const spaceStatus = async (id) => (await adm('GET', `/api/spaces/${id}`)).status;
      const nameOf = async (id) => ((await adm('GET', `/api/spaces/${id}`)).json.space || {}).name;
      const undoIdOf = (what) => t.eval(`(() => { const li = [...document.querySelectorAll('[data-agent-change]')].find((x) => x.querySelector('.agent-change-text').textContent === ${JSON.stringify(what)}); const b = li && li.querySelector('[data-agent-undo]'); return b ? b.dataset.agentUndo : ''; })()`);
      const renameId = await undoIdOf('Renamed the space Lisbon 2027');
      expect(renameId !== '', 'the rename has no Undo');
      await press(t, `[data-agent-undo="${renameId}"]`);
      expect(await waitText(t, '[data-agent-changes-status]', 'Undone'), `Undo said "${await text(t, '[data-agent-changes-status]')}"`);
      expect(await nameOf(lisbon.id) === 'Lisbon', `the name after Undo is ${await nameOf(lisbon.id)}`);
      // The page tells "Undone" first and draws the list again a moment after (agent-review.js `undo`), so wait for the row rather than read it at once.
      const undoneRow = () => t.eval(`(() => { const li = [...document.querySelectorAll('[data-agent-change]')].find((x) => x.textContent.includes('Renamed')); return !!li && li.classList.contains('is-undone') && !li.querySelector('[data-agent-undo]') && /Undone/.test(li.textContent); })()`);
      await waitForPage(t, undoneRow, { soft: true });
      expect(await undoneRow(), 'an undone change still offers Undo');
      const quietId = await undoIdOf('Made the space Quiet');
      await press(t, `[data-agent-undo="${quietId}"]`);
      expect(await waitDialog(t, true), 'undoing a made space asked nothing');
      const ask = await t.eval(`(() => { const d = document.querySelector('dialog[open]'); return d.textContent; })()`);
      expect(/Remove this space\?/.test(ask) && /Everything in it goes\./.test(ask), `the question reads "${ask}"`);
      await t.click('dialog[open] button', 'Cancel');
      expect(await waitDialog(t, false) && await spaceStatus(quiet.id) === 200, 'Cancel did not keep the space');
      await press(t, `[data-agent-undo="${quietId}"]`);
      expect(await waitDialog(t, true), 'the question did not come again');
      await t.click('dialog[open] button', 'Remove');
      expect(await waitDialog(t, false), 'Remove did not close the question');
      for (let i = 0; i < 40 && await spaceStatus(quiet.id) !== 404; i += 1) await sleep(100);
      expect(await spaceStatus(quiet.id) === 404, 'Remove did not erase the space');
      const quietListed = () => t.eval(`[...document.querySelectorAll('.agent-change-text')].some((x) => x.textContent.includes('Quiet'))`);
      for (let i = 0; i < 40 && await quietListed(); i += 1) await sleep(100);
      expect(!(await quietListed()), 'the erased space\'s changes are still listed');
      // The mark and Keep on Manage's list.
      await go(t, '/admin#spaces');
      await t.waitFor(`#spaces [data-space="${porto.id}"] [data-made-keep]`);
      const mark = await t.eval(`(() => ({ lisbon: (document.querySelector('#spaces [data-space="${lisbon.id}"] .made-mark') || {}).textContent, porto: (document.querySelector('#spaces [data-space="${porto.id}"] .made-mark') || {}).textContent, lobby: !!document.querySelector('#spaces .lobby .made-mark') }))()`);
      expect(mark.lisbon === MARK && mark.porto === MARK, `the marks read ${JSON.stringify(mark)}`);
      expect(await pwn(t) === 0 && !(await t.eval(`!!document.querySelector('#spaces img[src="x"]')`)), 'a script-looking space name ran on Manage\'s list');
      await shot(t, 'setup-agent-mark-manage-1280-dark');
      await press(t, `[data-made-keep="${porto.id}"]`);
      expect(await waitDialog(t, true), 'Keep asked nothing');
      expect(/^Keep "Porto/.test(await t.eval(`document.querySelector('dialog[open] .sdk-dialog-title').textContent`)) && /the set-up agent can no longer change it/.test(await t.eval(`document.querySelector('dialog[open]').textContent`)), 'the Keep question reads wrong');
      await t.click('dialog[open] button', 'Cancel');
      expect(await waitDialog(t, false) && !(await hiddenOf(t, `#spaces [data-space="${porto.id}"] .made-mark`)), 'Cancel on Keep removed the mark');
      await press(t, `[data-made-keep="${porto.id}"]`);
      await waitDialog(t, true);
      await t.click('dialog[open] button', 'Keep');
      expect(await waitDialog(t, false), 'Keep did not close its question');
      for (let i = 0; i < 40 && !(await hiddenOf(t, `#spaces [data-space="${porto.id}"] [data-made]`)); i += 1) await sleep(100);
      expect(await hiddenOf(t, `#spaces [data-space="${porto.id}"] [data-made]`) && !(await hiddenOf(t, `#spaces [data-space="${lisbon.id}"] [data-made]`)), 'Keep did not clear the mark on Porto alone');
      expect(!('madeBy' in (await adm('GET', `/api/spaces/${porto.id}`)).json.space) && 'madeBy' in (await adm('GET', `/api/spaces/${lisbon.id}`)).json.space, 'the server did not clear madeBy on Porto alone');
      // After Keep, Undo of that made space is off, with the server's reason.
      await go(t, page);
      await t.waitFor('[data-agent-change]');
      const kept = await t.eval(`(() => { const li = [...document.querySelectorAll('[data-agent-change]')].find((x) => x.querySelector('.agent-change-text').textContent.startsWith('Made the space Porto')); const b = li && li.querySelector('[data-agent-undo]'); return li ? { button: !!b, why: (li.querySelector('[data-agent-why]') || {}).textContent || '' } : null; })()`);
      expect(kept && !kept.button && kept.why === 'An owner chose Keep for this space, so it stays.', `a kept space's Undo reads ${JSON.stringify(kept)}`);
      // The mark on Home: owners see it and Keep; a member does not. Keep there does not enter the space.
      const mHome = await open(1280, 'dark', 'mia', setup);
      await go(mHome, '/');
      await mHome.waitFor(`.space-choice[data-space="${lisbon.id}"]`);
      expect(await hiddenOf(mHome, `.space-choice[data-space="${lisbon.id}"] [data-made]`) && !(await mHome.eval(`document.body.textContent.includes(${JSON.stringify(MARK)})`)), 'a member sees the mark on Home');
      await mHome.close();
      const home = await open(1280, 'dark', 'admin', setup);
      await go(home, '/');
      await home.waitFor(`.space-choice[data-space="${lisbon.id}"] [data-made-keep]`);
      expect(await text(home, `.space-choice[data-space="${lisbon.id}"] .made-mark`) === MARK, 'Home does not show the mark to the admin');
      await shot(home, 'setup-agent-mark-home-1280-dark', false);
      await press(home, `[data-made-keep="${lisbon.id}"]`);
      expect(await waitDialog(home, true), 'Keep on Home asked nothing');
      await home.click('dialog[open] button', 'Keep');
      for (let i = 0; i < 50 && !(await hiddenOf(home, `.space-choice[data-space="${lisbon.id}"] [data-made]`)); i += 1) await sleep(100);
      expect(await hiddenOf(home, `.space-choice[data-space="${lisbon.id}"] [data-made]`) && !(await home.eval(`document.body.classList.contains('in-space')`)), 'Keep on Home did not clear the mark, or entered the space');
      expect(!('madeBy' in (await adm('GET', `/api/spaces/${lisbon.id}`)).json.space), 'the server did not clear madeBy for Lisbon');
      expect(home.problems.length === 0, `Home: ${home.problems.join('; ')}`);
      await home.close();
      // 390 wide: a waiting ask and an undoable change.
      const faro = await make('Faro');
      expect((await bot('POST', `/api/agent/spaces/${faro.id}/asks`, { ask: 'add', person: mia.key })).status === 202, 'could not make the 390 ask');
      await t.close();
      const ph = await open(390, 'dark', 'admin', setup);
      await go(ph, page);
      await ph.waitFor('[data-agent-ask]');
      await ph.waitFor('[data-agent-undo]:not([disabled])');
      expect(await wide(ph) <= 0, `the set-up agent's page scrolls sideways at 390 (${await wide(ph)})`);
      for (const sel of ['[data-agent-answer="approve"]', '[data-agent-answer="decline"]', '[data-agent-undo]:not([disabled])']) expect(await hit(ph, sel) >= 44, `${sel} is ${await hit(ph, sel)} px tall at 390`);
      await shot(ph, 'setup-agent-page-390-dark');
      await go(ph, '/admin#spaces');
      await ph.waitFor(`#spaces [data-space="${faro.id}"] [data-made-keep]`);
      expect(await ph.eval(`(() => { const c = document.querySelector('#spaces [data-space="${faro.id}"] .made-mark'); return c.scrollWidth <= c.clientWidth && c.scrollHeight <= c.clientHeight; })()`), 'at 390 the mark on Manage\'s list is cut');
      expect(await wide(ph) <= 0 && await hit(ph, `[data-made-keep="${faro.id}"]`) >= 44, `Manage's list at 390: ${await wide(ph)} wide, Keep ${await hit(ph, `[data-made-keep="${faro.id}"]`)} px`);
      await shot(ph, 'setup-agent-mark-manage-390-dark');
      expect(ph.problems.length === 0, `390: ${ph.problems.join('; ')}`);
      await ph.close();
      expect(t.problems.length === 0, `set-up agent's page: ${t.problems.join('; ')}`);
    }
    // The review of what an ordinary agent asks and changed (plan-agent-edit-delete.md, step 7; public/agent-review.js): the space's
    // Agents entry with its count and its view (Waiting for you, What it changed), opened by the bell line's address at the ask; the
    // approval dialog (what goes with it, who made it, the agent's words; Delete and Decline); Approve deletes exactly that object,
    // Undo puts it back, Decline ends the ask; a moderator the module's guards refuse sees why in Approve's place, and a change that
    // can't be undone shows why in Undo's place; the bell and Manage count the asks; the agent's page has both lists and What it did
    // reads the ask with how it went. 1280 and 390, dark and light. Run on its own throwaway server.
    {
      const dir = tmp();
      rev = await startServer(dir, await freePort(), 'first', { AGENT_TOKENS: 'true' });
      await signIn('admin', rev);
      const adm = (method, url, body) => call('admin', method, url, body, rev);
      expect((await adm('PATCH', '/api/settings', { agents: true })).status === 200, 'review: could not turn Agents on');
      for (const [login, displayName] of [['mia', 'Mia'], ['max', 'Max']]) expect((await adm('POST', '/api/users', { login, displayName, role: 'member', password: PASSWORD })).status === 201, `review: could not make ${login}`);
      const users = (await adm('GET', '/api/users')).json.users;
      const mia = users.find((u) => u.login === 'mia');
      const max = users.find((u) => u.login === 'max');
      const agent = (await adm('POST', '/api/users', { agent: true, displayName: 'Claude' })).json.user;
      const camp = (await adm('POST', '/api/spaces', { name: 'Camp', members: [agent.key, mia.key, max.key] })).json.space.id;
      expect((await adm('PATCH', `/api/users/${max.key}/spaces/${camp}`, { level: 'moderator' })).status === 200, 'review: Max is not a moderator');
      for (const id of ['polls', 'todo']) {
        expect((await adm('POST', `/api/modules/bundled/${id}/install`, {})).status === 201, `review: ${id} did not install`);
        expect((await adm('PATCH', `/api/modules/${id}`, { enabled: true, allSpaces: true })).status === 200, `review: ${id} is not on`);
      }
      // Polls as an upload of the next version, with its delete action (the bundled manifest declares it; added only if not).
      const src = path.join(dir, 'upload-polls');
      fs.cpSync(path.join(process.cwd(), 'modules', 'polls'), src, { recursive: true });
      const manifest = JSON.parse(fs.readFileSync(path.join(src, 'module.json'), 'utf8'));
      if (!manifest.actions.provides.some((a) => a.name === 'deletePoll')) manifest.actions.provides.push({ name: 'deletePoll', label: 'Delete a poll', description: 'Deletes a poll and its votes.', effect: 'delete', input: { poll: 'ref:polls:poll' } });
      manifest.version = '99.0.0';
      delete manifest.actions.server;
      fs.writeFileSync(path.join(src, 'module.json'), JSON.stringify(manifest));
      const up = await fetch(`${rev.base}/api/modules`, { method: 'POST', headers: { 'content-type': 'application/zip', origin: rev.base, cookie: jars[`${rev.base}|admin`].map((c) => `${c.name}=${c.value}`).join('; ') }, body: buildModule(src).zip });
      expect(up.status === 201, `review: the polls upload was ${up.status}`);
      expect((await adm('PATCH', '/api/roles/agent', { agentDelete: true })).status === 200, 'review: could not tick Ask to delete');
      await signIn('mia', rev); await signIn('max', rev);
      const put = (as, key, value) => call(as, 'PUT', `/api/modules/polls/data/${encodeURIComponent(key)}?scope=space&space=${camp}`, { value }, rev);
      const poll = (id, question) => ({ id, question, options: [{ id: 'a', label: 'Yes' }, { id: 'b', label: 'No' }], byKey: mia.key, by: 'Mia', multi: false, addable: false, closed: false, closesAt: null });
      expect((await put('mia', 'poll:p1', poll('p1', 'Lunch by the sea'))).status === 200 && (await put('mia', 'poll:p2', poll('p2', 'Dinner at eight'))).status === 200, 'review: the polls were not made');
      expect((await put('max', `vote:p1:${max.key}`, { options: ['a'], name: 'Max' })).status === 200, 'review: the vote was not made');
      const token = (await adm('POST', `/api/users/${agent.key}/token`)).json.token;
      const bot = (method, url, body) => call('__none', method, url, body, rev, token);
      const ref = (id) => ({ module: 'polls', kind: 'poll', id, scope: 'space', space: camp });
      const a1 = await bot('POST', `/api/spaces/${camp}/delete-asks`, { object: ref('p1'), reason: 'The lunch moved to Friday, so this poll is old.' });
      const a2 = await bot('POST', `/api/spaces/${camp}/delete-asks`, { object: ref('p2') });
      expect(a1.status === 202 && a2.status === 202, `review: the asks were ${a1.status}, ${a2.status}`);
      const made = await bot('POST', `/api/spaces/${camp}/action`, { action: 'todo:createTask', input: { title: 'Book the taxi' } });
      expect(made.status === 200 && made.json.ok, `review: createTask was ${made.status}`);
      const taskRef = made.json.ref;
      expect((await bot('POST', `/api/spaces/${camp}/action`, { action: 'todo:createTask', input: { title: 'Pack the tent' } })).status === 200, 'review: the second task');
      // Someone changes "Book the taxi" after the agent: its add can no longer be undone, and says why.
      const tasks = Object.fromEntries((await adm('GET', `/api/modules/todo/data?scope=space&space=${camp}`)).json.items.map((i) => [i.key, i]));
      const tk = `task:${taskRef.id}`;
      expect((await call('mia', 'PUT', `/api/modules/todo/data/${encodeURIComponent(tk)}?scope=space&space=${camp}`, { value: { ...tasks[tk].value, title: 'Book the taxi for six' } }, rev)).status === 200, 'review: Mia could not change the task');
      const answerBell = (await adm('GET', '/api/notifications')).json;
      const line = answerBell.notifications.find((x) => /asks to delete the poll "Lunch by the sea" in Polls, in Camp\./.test(x.title));
      expect(answerBell.asks === 2 && line && line.href === `/?agents=${camp}#ask-${a1.json.ask.id}`, `review: the bell counts ${answerBell.asks}, its line opens ${line && line.href}`);
      const view = (tab) => tab.eval(`(() => {
        const d = document.querySelector('dialog[data-agent-review][open]'); if (!d) return null;
        return {
          title: d.querySelector('.sdk-dialog-title').textContent,
          heads: [...d.querySelectorAll('.agent-review-heading')].map((h) => h.textContent),
          asks: [...d.querySelectorAll('[data-agent-ask]')].map((li) => ({ id: li.dataset.agentAsk, text: li.querySelector('.agent-ask-what > span').textContent, buttons: [...li.querySelectorAll('button')].map((b) => b.textContent), why: (li.querySelector('[data-agent-why]') || {}).textContent || '', asked: li.classList.contains('is-asked') })),
          done: [...d.querySelectorAll('[data-agent-change]')].map((li) => ({ id: li.dataset.agentChange, text: li.querySelector('.agent-change-text').textContent, undo: !!li.querySelector('[data-agent-undo]'), why: (li.querySelector('[data-agent-why]') || {}).textContent || '' })),
        };
      })()`);
      const openView = async (tab, url) => { await go(tab, url); await tab.waitFor('dialog[data-agent-review][open] [data-agent-ask]', '', 30000).catch(() => {}); await sleep(300); };
      const reviewUrl = `/?agents=${camp}#ask-${a1.json.ask.id}`;
      for (const [width, mode] of [[1280, 'dark'], [1280, 'light'], [390, 'dark'], [390, 'light']]) {
        const t = await open(width, mode, 'admin', rev);
        await openView(t, reviewUrl);
        const v = await view(t);
        expect(!!v && v.title === 'Agents' && v.heads.join('|') === 'Waiting for you|What it changed', `review ${width} ${mode}: the view is ${JSON.stringify(v && [v.title, v.heads])}`);
        if (v) {
          expect(v.asks.length === 2 && v.asks.every((a) => a.buttons.join() === 'Approve,Decline'), `review ${width} ${mode}: the asks are ${JSON.stringify(v.asks)}`);
          expect(v.asks.some((a) => a.id === a1.json.ask.id && a.asked && a.text === `Claude (admin's agent) asks to delete the poll "Lunch by the sea" in Polls.`), `review ${width} ${mode}: the bell's ask is not marked, or reads ${JSON.stringify(v.asks.map((a) => a.text))}`);
          const taxi = v.done.find((c) => /added a task "Book the taxi for six" in To-do/.test(c.text));
          const tent = v.done.find((c) => /added a task "Pack the tent" in To-do/.test(c.text));
          expect(taxi && !taxi.undo && taxi.why === 'That has been changed since, so undo would lose that change.' && tent && tent.undo, `review ${width} ${mode}: the changes are ${JSON.stringify(v.done)}`);
        }
        expect(await wide(t) <= 0, `review ${width} ${mode}: the page scrolls sideways`);
        if (width === 390) for (const sel of ['dialog[data-agent-review] [data-agent-answer="approve"]', 'dialog[data-agent-review] [data-agent-answer="decline"]', 'dialog[data-agent-review] [data-agent-undo]']) expect(await hit(t, sel) >= 44, `review 390: ${sel} is ${await hit(t, sel)} px tall`);
        await shot(t, `review-view-${width}-${mode}`, false);
        // The approval dialog: what it is, where, who made it, what goes with it, the agent's words; Close answers nothing.
        await press(t, `dialog[data-agent-review] [data-agent-answer="approve"][data-ask="${a1.json.ask.id}"]`);
        await t.waitFor('dialog.agent-approve[open]').catch(() => {});
        const q = await t.eval(`(() => { const d = document.querySelector('dialog.agent-approve[open]'); return d ? { title: d.querySelector('.sdk-dialog-title').textContent, lines: [...d.querySelectorAll('.sdk-confirm-effects li')].map((l) => l.textContent), said: (d.querySelector('blockquote') || {}).textContent || '', who: (d.querySelector('figcaption') || {}).textContent || '', asks: d.querySelector('.sdk-dialog-body > p').textContent, buttons: [...d.querySelectorAll('.sdk-dialog-foot button')].map((b) => b.textContent), focus: document.activeElement.textContent } : null; })()`);
        expect(q && q.title === 'Delete the poll "Lunch by the sea"?' && q.lines.join('|') === 'In Polls, in Camp|Made by Mia|1 thing that belongs to it goes too' && q.said === 'The lunch moved to Friday, so this poll is old.' && q.who === 'Why, in its own words:' && q.asks === `Claude (admin's agent) asks to delete the poll "Lunch by the sea" in Polls. Nothing is deleted until you say so.` && q.buttons.join() === 'Decline,Delete' && q.focus === 'Decline', `review ${width} ${mode}: the approval reads ${JSON.stringify(q)}`);
        if (width === 390) expect(await hit(t, 'dialog.agent-approve [data-approve-answer="approve"]') >= 44, 'review 390: Delete is under 44 px');
        await shot(t, `review-approve-${width}-${mode}`, false);
        await t.click('dialog.agent-approve .sdk-dialog-close');
        expect(await t.eval(`!document.querySelector('dialog.agent-approve') && !!document.querySelector('dialog[data-agent-review][open]')`), `review ${width} ${mode}: Close did not leave the view open with nothing answered`);
        // A moderator the module's guards refuse: the reason in Approve's place, Decline still there.
        const m = await open(width, mode, 'max', rev);
        await openView(m, reviewUrl);
        const mv = await view(m);
        const mine = mv && mv.asks.find((a) => a.id === a1.json.ask.id);
        expect(mine && mine.buttons.join() === 'Decline' && mine.why.length > 5, `review ${width} ${mode}: Max's ask reads ${JSON.stringify(mine)}`);
        await shot(m, `review-why-${width}-${mode}`, false);
        expect(m.problems.length === 0, `review ${width} ${mode} (Max): ${m.problems.join('; ')}`);
        await m.close();
        // The bell: its count has the asks, its list a line for them.
        await t.eval(`document.querySelector('dialog[data-agent-review] .sdk-dialog-close').click()`);
        await sleep(200);
        const bellOf = () => t.eval(`(() => { const b = document.getElementById('notifications-bell'); return b ? { n: (b.querySelector('.sdk-badge-micro') || {}).textContent || '', label: b.getAttribute('aria-label') || '' } : null; })()`);
        const b = await bellOf();
        expect(b && /2 asks waiting for you/.test(b.label) && Number(b.n) >= 2, `review ${width} ${mode}: the bell reads ${JSON.stringify(b)}`);
        const agentsEntry = await t.eval(`(() => { const e = document.getElementById('agent-review'); return e && e.getClientRects().length ? [e.getAttribute('aria-label') || e.textContent, (e.querySelector('.sdk-badge-micro, .sdk-badge') || {}).textContent || ''].join('|') : ''; })()`);
        if (width === 1280) expect(/Agents, 2 asks waiting for you\|2$/.test(agentsEntry), `review: the Agents entry reads "${agentsEntry}"`);
        await t.eval(`document.getElementById('notifications-bell').click()`);
        await t.waitFor('#notifications-list [data-bell-asks]').catch(() => {});
        expect(/2 asks from agents wait for you/.test(await text(t, '#notifications-list')), `review ${width} ${mode}: the bell's list has no line for the asks`);
        await shot(t, `review-bell-${width}-${mode}`, false);
        expect(t.problems.length === 0, `review ${width} ${mode}: ${t.problems.join('; ')}`);
        await t.close();
        // The Roles sentence, light too (the dark ones are the grid block's).
        if (mode === 'light') {
          const r = await open(width, mode, 'admin', rev);
          await go(r, '/admin#roles');
          await r.waitFor('#roles-table tbody tr');
          await r.eval(`document.getElementById('roles-agent-never').scrollIntoView({ block: 'center' })`);
          await shot(r, `review-roles-${width}-${mode}`, false);
          await r.close();
        }
      }
      // The whole round at 1280: Delete deletes exactly that poll (its vote with it) and says so; Undo puts it back; Decline ends the other.
      {
        const t = await open(1280, 'dark', 'admin', rev);
        await openView(t, reviewUrl);
        await press(t, `dialog[data-agent-review] [data-agent-answer="approve"][data-ask="${a1.json.ask.id}"]`);
        await t.waitFor('dialog.agent-approve[open]');
        await t.click('dialog.agent-approve [data-approve-answer="approve"]');
        for (let i = 0; i < 50 && await t.eval(`!!document.querySelector('dialog.agent-approve')`); i += 1) await sleep(100);
        const left = Object.keys(Object.fromEntries((await adm('GET', `/api/modules/polls/data?scope=space&space=${camp}`)).json.items.map((i) => [i.key, 1])));
        expect(!left.includes('poll:p1') && !left.includes(`vote:p1:${max.key}`) && left.includes('poll:p2'), `review: after Delete the polls are ${left.join(', ')}`);
        expect(await waitText(t, 'dialog[data-agent-review]', 'Deleted'), 'review: the view did not say Deleted');
        for (let i = 0; i < 50 && !(await t.eval(`[...document.querySelectorAll('dialog[data-agent-review] .agent-change-text')].some((x) => /deleted the poll "Lunch by the sea"/.test(x.textContent))`)); i += 1) await sleep(100);
        const v = await view(t);
        const gone = v && v.done.find((c) => /Claude \(admin's agent\) deleted the poll "Lunch by the sea" in Polls/.test(c.text));
        expect(gone && gone.undo && v.asks.length === 1, `review: after Delete the view is ${JSON.stringify(v)}`);
        await shot(t, 'review-done-1280-dark', false);
        await press(t, `dialog[data-agent-review] [data-agent-undo="${gone && gone.id}"]`);
        for (let i = 0; i < 50 && !(await adm('GET', `/api/modules/polls/data?scope=space&space=${camp}`)).json.items.some((x) => x.key === 'poll:p1'); i += 1) await sleep(100);
        const back = (await adm('GET', `/api/modules/polls/data?scope=space&space=${camp}`)).json.items.map((x) => x.key);
        expect(back.includes('poll:p1') && back.includes(`vote:p1:${max.key}`), `review: Undo put back ${back.join(', ')}`);
        expect(await waitText(t, 'dialog[data-agent-review]', 'Undone'), 'review: Undo said nothing');
        await press(t, `dialog[data-agent-review] [data-agent-answer="decline"][data-ask="${a2.json.ask.id}"]`);
        expect(await waitText(t, 'dialog[data-agent-review]', 'Declined'), 'review: Decline said nothing');
        const states = Object.fromEntries((await adm('GET', `/api/users/${agent.key}/asks`)).json.asks.map((a) => [a.id, a.state]));
        expect(states[a1.json.ask.id] === 'undone' && states[a2.json.ask.id] === 'declined', `review: the asks end ${JSON.stringify(states)}`);
        expect(t.problems.length === 0, `review round: ${t.problems.join('; ')}`);
        await t.close();
      }
      // Delete without asking (plan-agent-delete-and-roles.md, Part A, step 3): its rows are in the Roles grid's Agent column (only a module
      // with a delete action has one, the server's label as given, last in its group, a box under Agent only); a tick saves through
      // PATCH /api/roles/agent; the line of a delete made without asking reads so in both lists, with Undo and no "approved by"; the bell
      // line opens the Agents view at it; What it did says it in words.
      {
        expect((await adm('POST', '/api/modules/bundled/vault/install', {})).status === 201 && (await adm('PATCH', '/api/modules/vault', { enabled: true, allSpaces: true })).status === 200, 'direct: Vault (no delete action) did not install');
        const roles = (await adm('GET', '/api/roles')).json;
        const direct = roles.permissions.filter((p) => /^module\.[a-z0-9-]+\.agentDeleteDirect$/.test(p.key));
        expect(direct.some((p) => p.key === 'module.todo.agentDeleteDirect' && p.label === 'Delete tasks without asking') && direct.some((p) => p.key === 'module.polls.agentDeleteDirect') && !direct.some((p) => p.key === 'module.vault.agentDeleteDirect'), `direct: the server's rows are ${direct.map((p) => p.key)}`);
        for (const [width, mode] of [[1280, 'dark'], [390, 'dark']]) {
          const t = await open(width, mode, 'admin', rev);
          await go(t, '/admin#roles');
          await t.waitFor('#roles-table tbody tr');
          const rows = await t.eval(`(() => { const out = []; let group = ''; for (const tr of document.querySelectorAll('#roles-table tbody tr')) { if (tr.classList.contains('sdk-table-group')) { group = tr.textContent.trim(); continue; } const b = tr.querySelector('input'); out.push({ group, key: b ? b.dataset.perm : '', label: tr.children[0].textContent.trim(), boxes: [...tr.querySelectorAll('td')].map((td) => !!td.querySelector('input')), checked: [...tr.querySelectorAll('input')].map((i) => i.checked) }); } return out; })()`);
          const drawn = rows.filter((r) => /\.agentDeleteDirect$/.test(r.key));
          expect(drawn.map((r) => r.key).sort().join() === direct.map((p) => p.key).sort().join(), `direct ${width}: the grid draws ${drawn.map((r) => r.key)}, the server lists ${direct.map((p) => p.key)}`);
          for (const r of drawn) {
            const p = direct.find((x) => x.key === r.key);
            expect(r.label === p.label && r.group === p.group && r.boxes.join() === 'false,false,false,false,false,true' && (width !== 1280 || r.checked.join() === 'false'), `direct ${width}: the row ${r.key} reads ${JSON.stringify(r)}`);
            const inGroup = rows.filter((x) => x.group === r.group);
            expect(inGroup[inGroup.length - 1].key === r.key, `direct ${width}: ${r.key} is not last in ${r.group}`);
          }
          expect(rows.some((r) => /Vault/.test(r.group)) && !rows.filter((r) => /Vault/.test(r.group)).some((r) => /agentDeleteDirect/.test(r.key)), `direct ${width}: a module with no delete action has the row`);
          if (width === 1280) {
            // A tick saves through PATCH /api/roles/agent, and is kept.
            await press(t, '#roles-table input[data-role="agent"][data-perm="module.todo.agentDeleteDirect"]');
            await sleep(500);
            expect((await adm('GET', '/api/roles')).json.roles.agent['module.todo.agentDeleteDirect'] === true, 'direct: the tick did not save on the server');
            await go(t, '/admin#roles');
            await t.waitFor('#roles-table tbody tr');
            expect(await t.eval(`document.querySelector('#roles-table input[data-perm="module.todo.agentDeleteDirect"]').checked`), 'direct: the tick is not kept after a reload');
          }
          await t.eval(`(() => { document.querySelector('#roles-table input[data-perm="module.todo.agentDeleteDirect"]').scrollIntoView({ block: 'center' }); document.querySelector('#manage-content-roles .sdk-table-wrap').scrollLeft = 0; })()`);
          await shot(t, `direct-roles-${width}-${mode}`, false);
          expect(await wide(t) <= 0, `direct ${width}: the Roles page scrolls sideways`);
          expect(t.problems.length === 0, `direct roles ${width}: ${t.problems.join('; ')}`);
          await t.close();
        }
        // Ticked (above): the agent's own task goes at once, and its line reads as a delete made without asking.
        const mine = await bot('POST', `/api/spaces/${camp}/action`, { action: 'todo:createTask', input: { title: 'Pitch the tent' } });
        expect(mine.status === 200 && mine.json.ok, `direct: createTask was ${mine.status}`);
        const gone = await bot('POST', `/api/spaces/${camp}/action`, { action: 'todo:deleteTask', input: { task: mine.json.ref } });
        expect(gone.status === 200 && gone.json.ok, `direct: deleteTask was ${gone.status} ${JSON.stringify(gone.json)}`);
        const lineOf = (await adm('GET', `/api/spaces/${camp}/agent-review`)).json.done.find((c) => c.change === 'deleted' && c.object.id === mine.json.ref.id);
        expect(lineOf && lineOf.direct === true && lineOf.undoable, `direct: the review line is ${JSON.stringify(lineOf)}`);
        const note = (await adm('GET', '/api/notifications')).json.notifications.find((x) => x.href === `/?agents=${camp}#change-${lineOf.id}`);
        expect(!!note, 'direct: the bell has no line for the delete');
        const doneView = (tab) => tab.eval(`(() => { const li = document.querySelector('dialog[data-agent-review][open] [data-agent-change="${lineOf.id}"]'); return li ? { text: li.querySelector('.agent-change-text').textContent, when: li.querySelector('.agent-change-when').textContent, direct: li.hasAttribute('data-agent-direct'), undo: !!li.querySelector('[data-agent-undo]'), marked: li.classList.contains('is-asked'), all: li.textContent } : null; })()`);
        for (const [width, mode] of [[1280, 'dark'], [390, 'light']]) {
          const t = await open(width, mode, 'admin', rev);
          await go(t, `/?agents=${camp}#change-${lineOf.id}`);
          await t.waitFor(`dialog[data-agent-review][open] [data-agent-change="${lineOf.id}"]`, '', 30000).catch(() => {});
          await sleep(300);
          const v = await doneView(t);
          expect(v && v.direct && v.undo && v.marked && /^Claude \(admin's agent\) deleted the task "Pitch the tent" in To-do$/.test(v.text) && /Deleted without asking/.test(v.when) && !/approved by/i.test(v.all), `direct ${width}: the line reads ${JSON.stringify(v)}`);
          expect(await t.eval(`(() => { const li = document.querySelector('dialog[data-agent-review] [data-agent-change="${lineOf.id}"]'); const r = li.getBoundingClientRect(); const d = li.closest('.sdk-dialog-body').getBoundingClientRect(); return r.top >= d.top - 1 && r.bottom <= d.bottom + 1; })()`), `direct ${width}: the line is not scrolled into sight`);
          if (width === 390) expect(await hit(t, `dialog[data-agent-review] [data-agent-change="${lineOf.id}"] [data-agent-undo]`) >= 44, 'direct 390: Undo is under 44 px');
          expect(await wide(t) <= 0, `direct ${width}: the page scrolls sideways`);
          await shot(t, `direct-review-${width}-${mode}`, false);
          // The bell's line opens the view at it from inside the page, too.
          await t.eval(`document.querySelector('dialog[data-agent-review] .sdk-dialog-close').click()`);
          await sleep(200);
          await t.eval(`document.getElementById('notifications-bell').click()`);
          await t.waitFor(`#notifications-list [data-review$="#change-${lineOf.id}"]`).catch(() => {});
          await t.eval(`document.querySelector('#notifications-list [data-review$="#change-${lineOf.id}"]').click()`);
          await t.waitFor(`dialog[data-agent-review][open] [data-agent-change="${lineOf.id}"].is-asked`).catch(() => {});
          const again = await doneView(t);
          expect(!!again && again.marked, `direct ${width}: the bell line did not open the view at the delete`);
          expect(t.problems.length === 0, `direct review ${width}: ${t.problems.join('; ')}`);
          await t.close();
        }
      }
      // The agent's page: both lists for an ordinary agent, and What it did reads the ask with how it went.
      {
        const t = await open(1280, 'dark', 'admin', rev);
        await go(t, `/admin#agent/${agent.key}`);
        await t.waitFor('[data-agent-change]').catch(() => {});
        await t.waitFor('[data-agent-log] .agent-log-what').catch(() => {});
        const log = await t.eval(`[...document.querySelectorAll('[data-agent-log] .agent-log-what')].map((l) => l.textContent)`);
        expect(log.some((l) => /^Asked to delete a poll in Polls in Camp, undone by admin$/i.test(l)) && log.includes('Asked to delete a poll in Polls in Camp, declined'), `review: What it did reads ${JSON.stringify(log)}`);
        const changes = await t.eval(`[...document.querySelectorAll('[data-agent-change] .agent-change-text')].map((x) => x.textContent)`);
        expect(changes.some((c) => /deleted the poll "Lunch by the sea" in Polls, in Camp/.test(c)) && changes.some((c) => /added a task "Pack the tent" in To-do, in Camp/.test(c)), `review: the agent's page lists ${JSON.stringify(changes)}`);
        expect(changes.some((c) => /^Claude \(admin's agent\) deleted the task "Pitch the tent" in To-do, in Camp$/.test(c)), `direct: the agent's page lists ${JSON.stringify(changes)}`);
        const direct = await t.eval(`(() => { const li = document.querySelector('[data-agent-change][data-agent-direct]'); return li ? { when: li.querySelector('.agent-change-when').textContent, undo: !!li.querySelector('[data-agent-undo]'), all: li.textContent } : null; })()`);
        expect(direct && /Deleted without asking/.test(direct.when) && direct.undo && !/approved by/i.test(direct.all), `direct: the agent's page line reads ${JSON.stringify(direct)}`);
        expect(log.includes('Deleted a task in To-do in Camp'), `direct: What it did reads ${JSON.stringify(log)}`);
        await shot(t, 'review-agent-page-1280-dark');
        expect(t.problems.length === 0, `review agent page: ${t.problems.join('; ')}`);
        await t.close();
      }
      // Manage counts the asks for owners and the admin.
      {
        const a3 = await bot('POST', `/api/spaces/${camp}/delete-asks`, { object: ref('p1') });
        expect(a3.status === 202, `review: the third ask was ${a3.status}`);
        const t = await open(1280, 'dark', 'admin', rev);
        await go(t, '/admin#users');
        await sleep(1500);
        const badge = await t.eval(`(() => { const b = document.querySelector('#page-bar-manage .sdk-badge, #page-bar-manage .sdk-badge-micro, #manage-tool .sdk-badge, #manage-tool .sdk-badge-micro, #admin-link .sdk-badge, #admin-link .sdk-badge-micro'); return b ? (b.getAttribute('aria-label') || b.textContent) : ''; })()`);
        expect(/1 ask waiting for you/.test(badge), `review: Manage's badge reads "${badge}"`);
        // Approved on the agent's page: the same dialog, through the owners' route, then a "Deleted." toast with Undo.
        await go(t, `/admin#agent/${agent.key}`);
        await t.waitFor(`[data-agent-answer="approve"][data-ask="${a3.json.ask.id}"]`);
        await press(t, `[data-agent-answer="approve"][data-ask="${a3.json.ask.id}"]`);
        await t.waitFor('dialog.agent-approve[open]');
        await t.click('dialog.agent-approve [data-approve-answer="approve"]');
        expect(await waitText(t, '.sdk-toasts', 'Deleted.') && await waitText(t, '[data-agent-asks-status]', 'Deleted'), 'review: the agent\'s page did not say Deleted with an Undo toast');
        expect(!(await adm('GET', `/api/modules/polls/data?scope=space&space=${camp}`)).json.items.some((x) => x.key === 'poll:p1'), 'review: the agent\'s page approval did not delete');
        await shot(t, 'review-agent-page-toast-1280-dark', false);
        expect(t.problems.length === 0, `review agent page approval: ${t.problems.join('; ')}`);
        await t.close();
      }
    }
    // An address that names no agent opens the list.
    {
      const t = await open(1280, 'dark', 'admin');
      await go(t, '/admin#agent/nobody');
      await t.waitFor('#agents-main:not([hidden])');
      expect(await hiddenOf(t, '#agent-page') && await t.eval(`location.hash`) === '#agents', 'an address with no such agent shows the agent page');
      await t.close();
    }
  } catch (err) {
    for (const f of failures) console.error('check-agent-pages: ' + f); // what failed before it stopped
    throw err;
  } finally {
    if (browser) await stopBrowser(browser.child, browser.dir);
    await stopServer(server);
    await stopServer(plain);
    await stopServer(exp);
    await stopServer(setup);
    await stopServer(rev);
    await stopServer(lim);
    for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
  }
  if (failures.length) { for (const f of failures) console.error('check-agent-pages: ' + f); return 1; }
  say('ok');
  return 0;
}
process.exitCode = await main();
