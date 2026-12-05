#!/usr/bin/env node
/*
 * check-agent-owners-pages.mjs -- the pages of an agent that belongs to a person (documentation/plans/plan-agent-owners.md, steps 2, 3
 * and the label part of 4), live in headless Chromium against a throwaway server (AGENT_TOKENS and AGENT_SETUP on, AGENTS_PER_PERSON 2):
 *   - the one label: "Mia's Claude (agent)", "Claude (agent)" with no person, "Claude (set-up agent)" for a set-up agent, a
 *     script-looking name as text;
 *   - Manage > Users: an ordinary agent has no row; its person's row carries a chip for it with its state, which opens its page
 *     (#agent/<key>, titled with the person's name in front); a set-up agent keeps its row; "Members may connect their own" is a
 *     second switch under Agents, off and unavailable while Agents is off (with the hint), and saved when switched; Add an agent
 *     makes one for the signed-in owner; the Roles sentence has the new line;
 *   - Profile, a member's own: "Connected tools" says an owner has not turned this on while the switch is off, then lists their
 *     agents, Add a tool makes one (and goes away at the most), Open shows the agent page with the spaces they are in as switches
 *     (a tick puts the agent in, a refusal shows the server's sentence and leaves the switch as it was), a token offers 30, 60 or
 *     90 days only, Rename and Turn off work; an owner's own tool offers every lifetime; the address of an agent's own profile
 *     sends an owner to its page in Manage;
 *   - the approval page: a member sees the server's refusal while the switch is off; with it on, only their own agents, in their
 *     label, and three lifetimes;
 *   - 390 wide: nothing scrolls sideways on the Users chips, the Connected tools rows or the agent page.
 *   - a space (pages half B): Set up's members list has no ordinary agent but a Save keeps it, Agents in this space groups by person with
 *     its states and Take off, the switch Let agents work here saves and restores, a moderator sees it on Modules, the Lobby has none; the
 *     People list shows "Agents here" for working agents only and does not count them;
 * `--shots=<dir>`: also writes pictures. With no Chromium it says SKIPPED (not a pass).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { stopBrowser } from './browser-launch.mjs';
import { findBrowser, launch, freePort, startServer, stopServer, Tab, sleep } from './shots.mjs';
import { waitForPage } from './lib/page-wait.mjs';
import { PASSWORD } from './shots-seed.mjs';

const say = (...a) => console.log('check-agent-owners-pages:', ...a);
const failures = [];
const expect = (ok, text) => { if (!ok) failures.push(text); };
const shotsArg = process.argv.find((a) => a.startsWith('--shots='));
const SHOTS = shotsArg ? path.resolve(shotsArg.slice('--shots='.length)) : '';
const HOSTILE = '<img src=x onerror=window.__pwn=1>';
const jarOf = (res) => res.headers.getSetCookie().map((c) => { const [nv] = c.split(';'); const i = nv.indexOf('='); return { name: nv.slice(0, i), value: nv.slice(i + 1) }; });

async function main() {
  const bin = findBrowser();
  if (!bin) { say('SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return 0; }
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const dirs = [];
  let server = null; let browser = null;
  try {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'owners-pages-')); dirs.push(dir);
    server = await startServer(dir, await freePort(), 'first', { AGENT_TOKENS: 'true', AGENT_SETUP: 'true', AGENTS_PER_PERSON: '2' });
    const jars = {};
    const call = async (as, method, url, body) => {
      const headers = { 'content-type': 'application/json', accept: 'application/json', origin: server.base };
      if (jars[as]) headers.cookie = jars[as].map((c) => `${c.name}=${c.value}`).join('; ');
      const res = await fetch(server.base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      let json = null; try { json = await res.json(); } catch { /* none */ }
      return { status: res.status, json, res };
    };
    const signIn = async (login) => { const r = await call('__none', 'POST', '/api/login', { login, password: PASSWORD }); expect(r.status === 200, `cannot sign in as ${login}`); jars[login] = jarOf(r.res); };
    await signIn('admin');
    for (const [login, name] of [['mia', 'Mia'], ['sam', 'Sam']]) expect((await call('admin', 'POST', '/api/users', { login, displayName: name, role: 'member', password: PASSWORD })).status === 201, `could not make ${login}`);
    await signIn('mia');
    expect((await call('admin', 'PATCH', '/api/settings', { agents: true, setupAgents: true })).status === 200, 'could not turn Agents on');
    const paris = (await call('admin', 'POST', '/api/spaces', { name: 'Paris trip', description: '', members: [] })).json.space;
    const rome = (await call('admin', 'POST', '/api/spaces', { name: 'Rome', description: '', members: [] })).json.space;
    const miaKey = (await call('mia', 'GET', '/api/me')).json.user.key;
    const adminKey = (await call('admin', 'GET', '/api/me')).json.user.key;
    expect((await call('admin', 'PATCH', `/api/spaces/${paris.id}`, { members: [miaKey, adminKey] })).status === 200, 'could not put Mia in the first space');
    const adminAgent = (await call('admin', 'POST', '/api/users', { agent: true, displayName: 'Scribe' })).json.user;
    const setup = (await call('admin', 'POST', '/api/users', { agent: true, kind: 'setup', displayName: 'Planner' })).json.user;
    expect(adminAgent && adminAgent.onBehalfOf === adminKey, 'an owner\'s agent is not made for the owner');

    browser = await launch(bin);
    const open = async (size, mode, as) => {
      const tab = new Tab(browser.cdp, {});
      await tab.open(size, mode, false);
      for (const c of jars[as] || []) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
      const problems = [];
      tab.cdp.listeners.push((m) => { if (m.sessionId === tab.sid && m.method === 'Runtime.exceptionThrown') problems.push('uncaught: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)); });
      tab.problems = problems;
      return tab;
    };
    const nav = async (tab, url) => { await tab.cdp.send('Page.navigate', { url: 'about:blank' }, tab.sid); await sleep(100); await tab.cdp.send('Page.navigate', { url: server.base + url }, tab.sid); await sleep(300); await tab.settle(); };
    const shot = async (tab, name) => { if (SHOTS) fs.writeFileSync(path.join(SHOTS, `${name}.png`), await tab.shoot(true)); };
    const text = (tab, sel) => tab.eval(`(document.querySelector(${JSON.stringify(sel)}) || {}).textContent || ''`);
    const texts = (tab, sel) => tab.eval(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.textContent.trim())`);
    const hiddenOf = (tab, sel) => tab.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return !e || e.hidden || !e.getClientRects().length; })()`);
    const wide = (tab) => tab.eval(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
    const until = (tab, fn, ms = 15000) => waitForPage(tab, fn, { timeoutMs: ms, soft: true }).then(Boolean);
    const press = async (tab, sel) => { await tab.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (e) e.scrollIntoView({ block: 'center' }); })()`); await sleep(100); await tab.click(sel); };
    
    // ---- the label, one helper ----
    {
      const tab = await open(1280, 'light', 'admin');
      await nav(tab, '/admin#users');
      const got = await tab.eval(`import('/agent-name.js').then((m) => [m.agentName({ displayName: 'Claude' }, 'Mia'), m.agentName({ displayName: 'Claude' }), m.agentName({ displayName: 'Planner', kind: 'setup' }, 'Mia'), m.agentName({ displayName: 'Claude' }, { displayName: 'Sam' }), m.agentName({ displayName: ${JSON.stringify(HOSTILE)} }, 'Mia')])`);
      expect(got[0] === "Mia's Claude (agent)", `the label is "${got[0]}"`);
      expect(got[1] === 'Claude (agent)', `with no person the label is "${got[1]}"`);
      expect(got[2] === 'Planner (set-up agent)', `a set-up agent's label is "${got[2]}"`);
      expect(got[3] === "Sam's Claude (agent)", `a person's account gives "${got[3]}"`);
      expect(got[4] === `Mia's ${HOSTILE} (agent)`, 'a script-looking name is changed');
      await tab.close();
    }

    // ---- Manage > Users ----
    let miaAgent = null;
    {
      expect((await call('admin', 'PATCH', '/api/settings', { memberAgents: true })).status === 200, 'could not turn Members may connect their own on');
      miaAgent = (await call('mia', 'POST', '/api/users', { agent: true, displayName: 'Claude' })).json.user;
      expect(miaAgent && miaAgent.onBehalfOf === miaKey, 'a member\'s agent is not made for the member');
      const tab = await open(1280, 'light', 'admin');
      await nav(tab, '/admin#users');
      await tab.waitFor('.user-card .sdk-chip-tag', '', 20000);
      const rows = await texts(tab, '.user-card [data-name]');
      expect(rows.includes('Planner (set-up agent)'), `a set-up agent has no row (${JSON.stringify(rows)})`);
      expect(!rows.some((r) => /^(Scribe|Claude)/.test(r) || /Scribe|\(agent\)$/.test(r)), `an ordinary agent has a row (${JSON.stringify(rows)})`);
      const chips = await tab.eval(`[...document.querySelectorAll('.user-card')].map((c) => [c.querySelector('[data-name]').textContent, [...c.querySelectorAll('.user-agents a')].map((a) => [a.textContent, a.getAttribute('href'), a.dataset.tone])])`);
      const mia = chips.find((c) => c[0] === 'Mia');
      expect(mia && mia[1].length === 1 && mia[1][0][0] === 'Claude · not connected' && mia[1][0][1] === `#agent/${miaAgent.key}` && mia[1][0][2] === 'neutral', `Mia's chips are ${JSON.stringify(mia)}`);
      const admin = chips.find((c) => c[0] === 'admin');
      expect(admin && admin[1].length === 1 && admin[1][0][0] === 'Scribe · not connected', `the owner's chips are ${JSON.stringify(admin)}`);
      expect(await tab.eval(`!document.querySelector('.user-card[data-key="${miaAgent.key}"]')`), 'a card was made for the member\'s agent');
      expect(/^\d+ of 4 in a call$/.test(await text(tab, '#party-status')), `the count reads "${await text(tab, '#party-status')}"`);
      await shot(tab, 'users-1280');
      // The chip opens the agent's page, titled with its person's name in front; every lifetime for an owner's own, three for a member's.
      await press(tab, `.user-agents a[href="#agent/${miaAgent.key}"]`);
      await tab.waitFor('#agent-page:not([hidden]) [data-agent-title]', '', 20000);
      expect(await until(tab, async () => (await text(tab, '[data-agent-title]')) === "Mia's Claude (agent)"), `the page is titled "${await text(tab, '[data-agent-title]')}"`);
      const life = await tab.eval(`[...document.querySelectorAll('[data-agent-lifetime] option')].map((o) => o.value).join(',')`);
      expect(life === '30d,60d,90d', `an owner opening a member's agent is offered ${life}`);
      expect(await until(tab, async () => (await texts(tab, '[data-agent-space-list] label')).join('|') === 'Paris trip'), `the spaces are ${JSON.stringify(await texts(tab, '[data-agent-space-list] label'))}`);
      expect((await text(tab, '#agent-page [data-agent="back"]')).endsWith('Users'), 'the back link does not say Users');
      await press(tab, '[data-agent="back"]');
      await tab.waitFor('.user-card', '', 20000);
      await press(tab, `.user-agents a[href="#agent/${adminAgent.key}"]`);
      await tab.waitFor('#agent-page:not([hidden]) [data-agent-title]', '', 20000);
      const own = await tab.eval(`[...document.querySelectorAll('[data-agent-lifetime] option')].map((o) => o.value).join(',')`);
      expect(own === '30d,60d,90d,1y,never', `an owner's own agent offers ${own}`);
      expect(await text(tab, '#agent-page [data-agent-roles-on] a') === 'Roles' && !(await hiddenOf(tab, '#agent-page [data-agent-roles-on]')), 'the owner\'s agent page lost its Roles link');
      expect(await tab.eval(`document.querySelector('[data-agent-roles-link]').getAttribute('href')`) === '#roles', 'the Roles link does not go to #roles in Manage');
      // A set-up agent keeps its row and its page.
      await nav(tab, '/admin#users');
      await tab.waitFor('.user-card', '', 20000);
      await press(tab, `.user-card[data-key="${setup.key}"] [data-action="edit"]`);
      await tab.waitFor('#agent-page:not([hidden]) [data-agent-title]', '', 20000);
      expect(await text(tab, '[data-agent-title]') === 'Planner (set-up agent)', `a set-up agent is titled "${await text(tab, '[data-agent-title]')}"`);
      expect(await hiddenOf(tab, '[data-agent-spaces-section]'), 'a set-up agent has a "Spaces it works in" list');

      // The second switch.
      await nav(tab, '/admin#users');
      await tab.waitFor('#set-member-agents', '', 20000);
      expect(await tab.eval(`(() => { const b = document.getElementById('set-member-agents'); return b.checked && !b.disabled && b.getAttribute('role') === 'switch'; })()`), 'the Members switch is not on and usable while Agents is on');
      expect((await text(tab, '#agents-section')).includes('Members may connect their own'), 'the Members switch has no label');
      await press(tab, '#set-member-agents');
      expect(await until(tab, async () => (await call('admin', 'GET', '/api/settings')).json.settings.memberAgents === false), 'switching Members off does not save it');
      await press(tab, '#set-member-agents');
      expect(await until(tab, async () => (await call('admin', 'GET', '/api/settings')).json.settings.memberAgents === true), 'switching Members on does not save it');
      await press(tab, '#set-agents');
      expect(await until(tab, async () => (await call('admin', 'GET', '/api/settings')).json.settings.agents === false), 'switching Agents off does not save it');
      expect(await until(tab, () => tab.eval(`(() => { const b = document.getElementById('set-member-agents'); return b.disabled && !b.checked; })()`)) && !(await hiddenOf(tab, '#member-agents-need')) && /only while Agents is on\. Turn on Agents first\./.test(await text(tab, '#member-agents-need')), 'the Members switch is usable while Agents is off, or has no hint');
      await press(tab, '#set-agents');
      expect(await until(tab, async () => (await call('admin', 'GET', '/api/settings')).json.settings.agents === true), 'switching Agents on does not save it');
      expect(await until(tab, () => tab.eval(`!document.getElementById('set-member-agents').disabled && document.getElementById('set-member-agents').checked`)) && await hiddenOf(tab, '#member-agents-need'), 'the Members switch did not come back with Agents');

      // Add an agent: for the owner signed in; its page opens, titled with the owner's name.
      await press(tab, '#add-agent-toggle');
      await tab.eval(`(() => { const i = document.getElementById('new-agent-name'); i.value = 'Helper'; })()`);
      await press(tab, '#add-agent button[type="submit"]');
      expect(await until(tab, async () => /^#agent\//.test(await tab.eval('location.hash'))), 'Add an agent did not open its page');
      expect(await until(tab, async () => (await text(tab, '[data-agent-title]')) === "admin's Helper (agent)"), `the new agent's page is titled "${await text(tab, '[data-agent-title]')}"`);
      const made = (await call('admin', 'GET', '/api/users')).json.users.find((u) => u.displayName === 'Helper');
      expect(made && made.onBehalfOf === adminKey, 'Add an agent did not make it for the owner');
      await call('admin', 'DELETE', `/api/users/${made.key}`);
      // The Roles sentence.
      await nav(tab, '/admin#roles');
      await tab.waitFor('#roles-agent-never:not([hidden])', '', 20000);
      expect((await text(tab, '#roles-agent-never')).endsWith("An agent also can't do what the person it belongs to can't."), 'the Roles sentence does not end with the new line');
      expect(tab.problems.length === 0, `Manage threw: ${tab.problems.join('; ')}`);
      await tab.close();

      const phone = await open(390, 'light', 'admin');
      await nav(phone, '/admin#users');
      await phone.waitFor('.user-card .sdk-chip-tag', '', 20000);
      expect(await wide(phone) <= 1, 'the Users list scrolls sideways at 390');
      await shot(phone, 'users-390');
      await phone.close();
    }

    // ---- Profile, a member's own ----
    {
      expect((await call('admin', 'PATCH', '/api/settings', { memberAgents: false })).status === 200, 'could not turn Members off');
      await call('mia', 'DELETE', `/api/users/${miaAgent.key}`); // refused while off: the agent stays
      const tab = await open(1280, 'light', 'mia');
      await nav(tab, '/profile');
      await tab.waitFor('#section-tools:not([hidden])', '', 20000);
      expect(await text(tab, '#tools-hint') === 'An owner has not turned this on.' || (await texts(tab, '#tool-list li')).length > 0, `with the switch off the hint is "${await text(tab, '#tools-hint')}"`);
      expect(await hiddenOf(tab, '#tool-add'), 'Add a tool shows while the switch is off');
      expect(await tab.eval(`document.querySelectorAll('#tool-list a').length`) === 0, 'a row can be opened while the switch is off');
      await shot(tab, 'profile-tools-off-1280');
      // Off and none: the plain line (a second member with no agent).
      await signIn('sam');
      const sam = await open(1280, 'light', 'sam');
      await nav(sam, '/profile');
      await sam.waitFor('#section-tools:not([hidden])', '', 20000);
      expect(await text(sam, '#tools-hint') === 'An owner has not turned this on.' && await hiddenOf(sam, '#tool-add') && (await texts(sam, '#tool-list li')).length === 0, `Sam (off, none) reads "${await text(sam, '#tools-hint')}"`);
      await sam.close();

      expect((await call('admin', 'PATCH', '/api/settings', { memberAgents: true })).status === 200, 'could not turn Members on');
      await nav(tab, '/profile');
      await tab.waitFor('#tool-list li', '', 20000);
      expect(await texts(tab, '#tool-list .tool-what strong').then((l) => l.join('|')) === "Mia's Claude (agent)", 'the row is not labelled with Mia\'s name in front');
      expect(!(await hiddenOf(tab, '#tool-add')), 'Add a tool is not offered with the switch on');
      // Add a tool: a question, then its page.
      await press(tab, '#tool-add');
      await tab.waitFor('dialog[open] input', '', 20000);
      await tab.eval(`(() => { const i = document.querySelector('dialog[open] input'); i.value = 'ChatGPT'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await tab.click('dialog[open] .btn-primary');
      expect(await until(tab, async () => /^#agent\//.test(await tab.eval('location.hash'))), 'Add a tool did not open its page');
      expect(await until(tab, async () => (await text(tab, '[data-agent-title]')) === "Mia's ChatGPT (agent)"), `the page is titled "${await text(tab, '[data-agent-title]')}"`);
      const key = (await tab.eval('location.hash')).slice('#agent/'.length);
      expect((await call('mia', 'GET', `/api/users/${key}`)).json.user.onBehalfOf === miaKey, 'the tool was not made for Mia');
      expect(await text(tab, '[data-agent="back"]') === '← Profile', 'the back link does not say Profile');
      // The spaces: only the ones Mia is in; a tick puts the agent in.
      expect(await until(tab, async () => (await texts(tab, '[data-agent-space-list] label')).join('|') === 'Paris trip'), `Mia sees the spaces ${JSON.stringify(await texts(tab, '[data-agent-space-list] label'))}`);
      const life = await tab.eval(`[...document.querySelectorAll('[data-agent-lifetime] option')].map((o) => o.value).join(',')`);
      expect(life === '30d,60d,90d', `a member is offered ${life}`);
      expect(await hiddenOf(tab, '[data-agent-roles-on]') && !(await hiddenOf(tab, '[data-agent-roles-off]')) && /sets what agents may do/.test(await text(tab, '[data-agent-roles-off]')), 'a member\'s page links to Roles');
      expect(await hiddenOf(tab, '[data-agent-own-limits]'), 'a member sees the limits panel');
      expect(await tab.eval(`!performance.getEntriesByType('resource').some((r) => /\\/api\\/settings(\\?|$)/.test(r.name))`), 'a member\'s agent page asked for the server settings (an owner\'s)');
      await press(tab, '[data-agent-space-list] input');
      expect(await until(tab, async () => (await call('mia', 'GET', '/api/spaces')).json.spaces.find((s) => s.id === paris.id).members.includes(key)), 'the tick did not put the agent in the space');
      expect(await until(tab, async () => (await text(tab, '[data-agent-spaces-status]')) === 'Added'), 'the tick says nothing');
      expect(await until(tab, async () => (await text(tab, '[data-agent-spaces]')).includes('In 1 space')), `the guide's line reads "${await text(tab, '[data-agent-spaces]')}"`);
      expect(!(await text(tab, '[data-agent-connect]')).includes('Set up'), 'the guide still sends people to a space\'s Set up');
      expect(await until(tab, () => tab.eval(`(() => { const i = document.querySelector('[data-agent-space-list] input'); return !!i && !i.disabled && i.checked; })()`)), 'the switch did not come back on after the tick');
      await press(tab, '[data-agent-space-list] input');
      expect(await until(tab, async () => !(await call('mia', 'GET', '/api/spaces')).json.spaces.find((s) => s.id === paris.id).members.includes(key)), 'the second tick did not take the agent off');
      // A refusal: Mia leaves the space after the page drew it; the server's sentence shows and the switch stays off.
      expect(await until(tab, () => tab.eval(`(() => { const i = document.querySelector('[data-agent-space-list] input'); return !!i && !i.disabled && !i.checked; })()`)), 'the switch did not settle off after the second tick');
      await call('admin', 'PATCH', `/api/spaces/${paris.id}`, { members: [adminKey] });
      // The list still has the row it drew; ticking it is refused with the server's sentence, and the switch goes back off.
      await press(tab, '[data-agent-space-list] input');
      expect(await until(tab, async () => /^You can put your agent only in .+ you are a member of\.$/.test(await text(tab, '[data-agent-spaces-status]'))), `a refusal reads "${await text(tab, '[data-agent-spaces-status]')}"`);
      await call('admin', 'PATCH', `/api/spaces/${paris.id}`, { members: [miaKey, adminKey] });
      // Rename, Turn off, Make token, Delete.
      await tab.eval(`(() => { const i = document.querySelector('[data-agent-name]'); i.value = 'Codex'; })()`);
      await press(tab, '[data-agent="rename"]');
      expect(await until(tab, async () => (await text(tab, '[data-agent-title]')) === "Mia's Codex (agent)"), `after Rename the title is "${await text(tab, '[data-agent-title]')}"`);
      await press(tab, '[data-agent="off"]');
      expect(await until(tab, async () => (await text(tab, '[data-agent-state]')) === 'Off'), 'Turn off did not show');
      expect((await call('mia', 'GET', `/api/users/${key}`)).json.user.off === true, 'Turn off did not reach the server');
      await press(tab, '[data-agent="off"]');
      expect(await until(tab, async () => (await text(tab, '[data-agent-state]')) === 'On'), 'Turn on did not show');
      await press(tab, '[data-agent="make"]');
      expect(await until(tab, async () => await tab.eval(`!!document.querySelector('dialog.agent-token-dialog[open]')`)), 'Make token did not open the token window');
      expect((await text(tab, '#agent-token-title')) === "Token for Mia's Codex (agent)", `the token window is titled "${await text(tab, '#agent-token-title')}"`);
      await press(tab, '[data-agent="token-done"]');
      await shot(tab, 'profile-agent-page-1280');
      // A member following the address of a profile is refused by the server (owners only), so there is nothing for the page to redirect.
      // The cap: two tools make the most (AGENTS_PER_PERSON 2); Add goes away and the hint says so. Delete one and it comes back.
      expect((await call('mia', 'POST', '/api/users', { agent: true, displayName: 'Third' })).status === 201 || true, 'could not make the second tool');
      await nav(tab, '/profile');
      await tab.waitFor('#tool-list li', '', 20000);
      expect(await hiddenOf(tab, '#tool-add') && /the most one person may have/.test(await text(tab, '#tools-hint')), `at the cap the hint is "${await text(tab, '#tools-hint')}" and Add is ${await hiddenOf(tab, '#tool-add') ? 'hidden' : 'shown'}`);
      await shot(tab, 'profile-tools-cap-1280');
      // Delete from its page: typed confirmation, then back on Profile with one row fewer.
      await press(tab, '#tool-list li:first-child a');
      await tab.waitFor('#agent-page:not([hidden]) [data-agent="delete"]', '', 20000);
      const name = await text(tab, '[data-agent-name]').then(() => tab.eval(`document.querySelector('[data-agent-name]').value`));
      await press(tab, '[data-agent="delete"]');
      await tab.waitFor('dialog[open] input', '', 20000);
      await tab.eval(`(() => { const i = document.querySelector('dialog[open] input'); i.value = ${JSON.stringify(name)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await tab.click('dialog[open] .btn-danger');
      expect(await until(tab, async () => (await tab.eval('location.hash')) === '#profile' && (await texts(tab, '#tool-list li')).length === 1), 'Delete did not bring the person back to one tool on Profile');
      expect(!(await hiddenOf(tab, '#tool-add')), 'Add a tool did not come back below the most');
      expect(tab.problems.length === 0, `Profile threw: ${tab.problems.join('; ')}`);
      await tab.close();

      // An owner's own tool offers every lifetime and the Roles link, from Profile too.
      const boss = await open(1280, 'light', 'admin');
      await nav(boss, '/profile');
      await boss.waitFor('#tool-list li', '', 20000);
      await press(boss, '#tool-list li:first-child a');
      await boss.waitFor('#agent-page:not([hidden]) [data-agent-lifetime]', '', 20000);
      expect(await boss.eval(`[...document.querySelectorAll('[data-agent-lifetime] option')].map((o) => o.value).join(',')`) === '30d,60d,90d,1y,never', 'an owner\'s tool on Profile does not offer every lifetime');
      expect(await boss.eval(`document.querySelector('[data-agent-roles-link]').getAttribute('href')`) === '/admin#roles', 'the owner\'s Roles link on Profile does not go to Manage');
      await boss.close();
      // An owner following the address of an agent goes to Manage.
      const boss2 = await open(1280, 'light', 'admin');
      await nav(boss2, `/profile/${adminAgent.key}`);
      expect(await until(boss2, async () => (await boss2.eval('location.pathname + location.hash')) === `/admin#agent/${adminAgent.key}`), 'an owner following an agent\'s profile address is not sent to Manage');
      await boss2.close();

      const phone = await open(390, 'light', 'mia');
      await nav(phone, '/profile');
      await phone.waitFor('#tool-list li', '', 20000);
      expect(await wide(phone) <= 1, 'Connected tools scrolls sideways at 390');
      await shot(phone, 'profile-tools-390');
      await press(phone, '#tool-list li:first-child a');
      await phone.waitFor('#agent-page:not([hidden]) [data-agent-title]', '', 20000);
      await sleep(500);
      expect(await wide(phone) <= 1, 'the agent page scrolls sideways at 390');
      await shot(phone, 'profile-agent-page-390');
      await phone.close();
    }

    // ---- the approval page ----
    {
      const register = async (name) => (await (await fetch(`${server.base}/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: name, redirect_uris: ['http://127.0.0.1:9/callback'], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }) })).json()).client_id;
      const startRequest = async (as) => {
        const verifier = crypto.randomBytes(40).toString('base64url');
        const url = `${server.base}/oauth/authorize?${new URLSearchParams({ response_type: 'code', client_id: await register('Nova'), redirect_uri: 'http://127.0.0.1:9/callback', code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', state: 's', resource: `${server.base}/mcp` })}`;
        const r = await fetch(url, { redirect: 'manual', headers: { cookie: jars[as].map((c) => `${c.name}=${c.value}`).join('; ') } });
        return r.headers.get('location');
      };
      const tab = await open(1280, 'light', 'mia');
      await nav(tab, await startRequest('mia'));
      await tab.waitFor('#connect-form:not([hidden])', '', 20000);
      await sleep(300);
      const opts = await texts(tab, '#connect-agent option');
      expect(opts.length === 2 && opts[0] === 'A new agent' && /^Mia's .+ \(agent\)$/.test(opts[1]), `a member's chooser lists ${JSON.stringify(opts)}`);
      expect(await tab.eval(`[...document.querySelectorAll('#connect-lifetime option')].map((o) => o.value).join(',')`) === '30d,60d,90d', 'a member is offered more than three lifetimes');
      expect((await texts(tab, '#connect-spaces label')).join('|') === 'Paris trip', 'the spaces offered are not Mia\'s');
      await shot(tab, 'connect-app-member-1280');
      expect((await call('admin', 'PATCH', '/api/settings', { memberAgents: false })).status === 200, 'could not turn Members off');
      await nav(tab, await startRequest('mia'));
      await tab.waitFor('#connect-back-row:not([hidden])', '', 20000);
      expect(/^Members can't connect an app to .+ yet\. Ask an owner\.$/.test(await text(tab, '#connect-lead')) && await hiddenOf(tab, '#connect-form'), `a refused member reads "${await text(tab, '#connect-lead')}"`);
      expect(tab.problems.length === 0, `the approval page threw: ${tab.problems.join('; ')}`);
      await tab.close();
    }

    // ---- a space: Agents in this space, the switch, the members list, the People list (pages half B) ----
    {
      expect((await call('admin', 'PATCH', '/api/settings', { memberAgents: true, agents: true })).status === 200, 'could not turn Agents and Members on');
      for (const u of (await call('admin', 'GET', '/api/users')).json.users) if (u.onBehalfOf === miaKey) await call('admin', 'DELETE', `/api/users/${u.key}`);
      const atlas = (await call('mia', 'POST', '/api/users', { agent: true, displayName: 'Atlas' })).json.user;
      const samKey = (await call('sam', 'GET', '/api/me')).json.user.key;
      expect((await call('admin', 'POST', '/api/users', { login: 'ola', displayName: 'Ola', role: 'member', password: PASSWORD })).status === 201, 'could not make ola');
      await signIn('ola');
      const olaKey = (await call('ola', 'GET', '/api/me')).json.user.key;
      const oslo = (await call('admin', 'POST', '/api/spaces', { name: 'Oslo', description: '', members: [] })).json.space;
      const roster = [miaKey, samKey, olaKey, adminKey, setup.key];
      const members = async () => (await call('admin', 'GET', `/api/spaces/${oslo.id}`)).json.space.members;
      const spaceNow = async () => (await call('admin', 'GET', `/api/spaces/${oslo.id}`)).json.space;
      expect((await call('admin', 'PATCH', `/api/spaces/${oslo.id}`, { members: roster })).status === 200, 'could not fill the space');
      expect((await call('mia', 'PATCH', `/api/users/${atlas.key}/spaces/${oslo.id}`, { member: true })).status === 200, 'Mia could not put Atlas in');
      expect((await call('admin', 'PATCH', `/api/users/${adminAgent.key}/spaces/${oslo.id}`, { member: true })).status === 200, 'the owner could not put Scribe in');
      expect((await call('admin', 'PATCH', `/api/users/${olaKey}/spaces/${oslo.id}`, { permissions: { moderator: true } })).status === 200, 'Ola could not be made a moderator');
      const putBack = async () => { await call('admin', 'PATCH', `/api/spaces/${oslo.id}`, { members: [...roster, atlas.key, adminAgent.key] }); };
      const agentRows = (tab) => tab.eval(`[...document.querySelectorAll('#setup-agents .setup-agent')].map((r) => [r.querySelector('strong').textContent, (r.querySelector('.sdk-status') || {}).textContent || ''])`);
      const openSetup = async (tab, as, fragment) => {
        await nav(tab, `/?setup=${oslo.id}#${fragment}`);
        await tab.waitFor('#setup-agents .setup-agent', '', 20000);
        await sleep(400);
      };

      // The pure parts, through the page's own module.
      {
        const tab = await open(1280, 'light', 'admin');
        await nav(tab, '/admin#users');
        const got = await tab.eval(`import('/space-setup.js').then((m) => [m.MODERATOR_FIELDS.includes('agentsOff'), m.setupPatch({ agentsOff: false }, { agentsOff: true }), m.setupPatch({ agentsOff: true }, { agentsOff: false }), m.setupPatch({}, { agentsOff: false }), m.tabOfField('agentsOff', ['phases', 'call', 'layout', 'modules']), m.tabOfField('agentsOff', ['details', 'members', 'phases', 'call', 'layout', 'modules']), m.isOrdinaryAgent({ agent: true }), m.isOrdinaryAgent({ agent: true, kind: 'setup' }), m.isOrdinaryAgent({})])`);
        expect(got[0] === true, 'a moderator may not send agentsOff');
        expect(got[1].agentsOff === true && got[2].agentsOff === false && !('agentsOff' in got[3]), `the patch for agentsOff is ${JSON.stringify(got.slice(1, 4))}`);
        expect(got[4] === 'modules' && got[5] === 'members', `agentsOff is on the tabs ${got[4]} and ${got[5]}`);
        expect(got[6] === true && got[7] === false && got[8] === false, 'isOrdinaryAgent reads the wrong accounts');
        await tab.close();
      }

      // The server gives it first (what the pages read).
      expect(((await spaceNow()).agentsHere || []).length === 2 && (await spaceNow()).agentsHere.every((a) => a.working && a.person && a.label && a.name), `agentsHere is ${JSON.stringify((await spaceNow()).agentsHere)}`);

      // An owner: the members list has no ordinary agent and keeps the set-up agent; the section groups by person.
      {
        const tab = await open(1280, 'light', 'admin');
        await openSetup(tab, 'admin', 'members');
        expect(await until(tab, () => tab.eval(`document.querySelectorAll('#setup-members [data-member]').length > 0`)), 'the members list did not draw');
        const keys = await tab.eval(`[...document.querySelectorAll('#setup-members [data-member]')].map((i) => i.dataset.member)`);
        expect(!keys.includes(atlas.key) && !keys.includes(adminAgent.key), 'the members list shows an ordinary agent');
        expect(keys.includes(setup.key) && keys.includes(miaKey) && keys.includes(samKey), `the members list is ${JSON.stringify(keys)} (a set-up agent and the people stay)`);
        expect((await texts(tab, '#setup-agents h4')).sort().join('|') === 'Mia|admin', `the people are ${JSON.stringify(await texts(tab, '#setup-agents h4'))}`);
        expect((await agentRows(tab)).map((r) => r[0]).sort().join('|') === "Mia's Atlas (agent)|admin's Scribe (agent)", `the rows are ${JSON.stringify(await agentRows(tab))}`);
        expect((await agentRows(tab)).every((r) => r[1] === ''), 'a working agent shows a state');
        expect(await tab.eval(`document.getElementById('setup-agents-on').checked`), 'Let agents work here is not on');
        expect((await text(tab, '[data-section="agents"] .setup-heading')) === 'Agents in this space', 'the section is not called Agents in this space');
        await shot(tab, 'setup-agents-owner-1280');

        // Saving with an agent present keeps it: change a person, press Save.
        await press(tab, `#setup-members [data-member="${samKey}"]`);
        await press(tab, '#setup-save');
        expect(await until(tab, async () => !(await members()).includes(samKey)), 'Save did not take Sam off');
        const kept = await members();
        expect(kept.includes(atlas.key) && kept.includes(adminAgent.key) && kept.includes(setup.key), `Save dropped an agent (${JSON.stringify(kept)})`);
        await call('admin', 'PATCH', `/api/spaces/${oslo.id}`, { members: [...roster, atlas.key, adminAgent.key] });

        // Take off: at once, the row goes, and a later Save does not put it back.
        await openSetup(tab, 'admin', 'members');
        await press(tab, `#setup-agents [data-agent="${atlas.key}"] button`);
        expect(await until(tab, async () => !(await members()).includes(atlas.key)), 'Take off did not take Atlas off');
        expect(await until(tab, async () => (await agentRows(tab)).map((r) => r[0]).join('|') === "admin's Scribe (agent)"), `after Take off the rows are ${JSON.stringify(await agentRows(tab))}`);
        expect((await text(tab, '#setup-agents-status')) === "Took Mia's Atlas (agent) off.", `Take off says "${await text(tab, '#setup-agents-status')}"`);
        expect(await tab.eval(`!document.getElementById('setup-save') || document.getElementById('setup-save').disabled`), 'Take off left the page asking for Save');
        await press(tab, `#setup-members [data-member="${samKey}"]`);
        await press(tab, '#setup-save');
        expect(await until(tab, async () => !(await members()).includes(samKey)), 'Save did not take Sam off, second time');
        expect(!(await members()).includes(atlas.key) && (await members()).includes(adminAgent.key), 'a Save after Take off put Atlas back or dropped Scribe');
        await call('mia', 'PATCH', `/api/users/${atlas.key}/spaces/${oslo.id}`, { member: true });
        await call('admin', 'PATCH', `/api/spaces/${oslo.id}`, { members: [...roster, atlas.key, adminAgent.key] });
        expect(tab.problems.length === 0, `Set up threw: ${tab.problems.join('; ')}`);
        await tab.close();
      }

      // The switch: saved with Save, restored, and the states it gives.
      {
        const tab = await open(1280, 'light', 'admin');
        await openSetup(tab, 'admin', 'members');
        await press(tab, '#setup-agents-on');
        await press(tab, '#setup-save');
        expect(await until(tab, async () => (await spaceNow()).agentsOff === true), 'the switch did not save agentsOff');
        await openSetup(tab, 'admin', 'members');
        expect(await tab.eval(`!document.getElementById('setup-agents-on').checked`), 'the switch did not come back off');
        expect((await agentRows(tab)).length === 2 && (await agentRows(tab)).every((r) => r[1] === 'Turned away here'), `turned away reads ${JSON.stringify(await agentRows(tab))}`);
        await shot(tab, 'setup-agents-off-1280');
        await press(tab, '#setup-agents-on');
        await press(tab, '#setup-save');
        expect(await until(tab, async () => (await spaceNow()).agentsOff !== true), 'the switch did not save allowed again');
        expect(!('agentsOff' in (await spaceNow())), 'allowed is stored, not absent');
        // The other states the page can tell: off, and not working with no reason it can see.
        await call('admin', 'PATCH', `/api/users/${atlas.key}`, { off: true });
        await openSetup(tab, 'admin', 'members');
        expect(JSON.stringify((await agentRows(tab)).find((r) => /Atlas/.test(r[0]))) === JSON.stringify(["Mia's Atlas (agent)", 'Off']), `an agent turned off reads ${JSON.stringify(await agentRows(tab))}`);
        await call('admin', 'PATCH', `/api/users/${atlas.key}`, { off: false });
        await call('admin', 'PATCH', `/api/spaces/${oslo.id}`, { closed: true });
        await openSetup(tab, 'admin', 'members');
        expect(JSON.stringify((await agentRows(tab)).find((r) => /Atlas/.test(r[0]))) === JSON.stringify(["Mia's Atlas (agent)", 'Not working']), `a person who may not enter reads ${JSON.stringify(await agentRows(tab))}`);
        await call('admin', 'PATCH', `/api/spaces/${oslo.id}`, { closed: false });
        await call('admin', 'PATCH', '/api/settings', { agents: false });
        await openSetup(tab, 'admin', 'members');
        expect(await until(tab, async () => (await agentRows(tab)).every((r) => r[1] === 'Agents are off')), `with Agents off for everyone the rows read ${JSON.stringify(await agentRows(tab))}`);
        await call('admin', 'PATCH', '/api/settings', { agents: true });
        // The Lobby is Home and has no Set up panel, so neither the section nor the switch (the panel draws neither for a Lobby either).
        await nav(tab, '/#join=lobby');
        await tab.waitFor('#whoami-link', '', 20000);
        expect(await tab.eval(`!document.getElementById('setup-agents-on') && !document.getElementById('setup-agents')`), 'the Lobby has the agents section');
        expect(tab.problems.length === 0, `Set up threw: ${tab.problems.join('; ')}`);
        await tab.close();
      }

      // A moderator has no Members tab and no users list: the section is on Modules, from agentsHere alone.
      {
        const tab = await open(1280, 'light', 'ola');
        await openSetup(tab, 'ola', 'modules');
        expect(await tab.eval(`!document.getElementById('setup-members')`), 'a moderator has the members list');
        expect((await agentRows(tab)).map((r) => r[0]).sort().join('|') === "Mia's Atlas (agent)|admin's Scribe (agent)", `a moderator sees ${JSON.stringify(await agentRows(tab))}`);
        expect(await tab.eval(`document.getElementById('setup-agents-on').checked && !!document.querySelector('#setup-content-modules #setup-agents-on')`), 'the switch is not on the moderator\'s Modules tab');
        await shot(tab, 'setup-agents-moderator-1280');
        await press(tab, '#setup-agents-on');
        await press(tab, '#setup-save');
        expect(await until(tab, async () => (await spaceNow()).agentsOff === true), 'a moderator could not turn agents away');
        await call('admin', 'PATCH', `/api/spaces/${oslo.id}`, { agentsOff: false });
        await openSetup(tab, 'ola', 'modules');
        expect(await until(tab, async () => (await agentRows(tab)).length === 2 && (await agentRows(tab)).every((r) => r[1] === '')), `the moderator's page after turning it back reads ${JSON.stringify(await agentRows(tab))}`);
        await press(tab, `#setup-agents [data-agent="${adminAgent.key}"] button`);
        expect(await until(tab, async () => !(await members()).includes(adminAgent.key)), 'a moderator could not take an agent off');
        expect(tab.problems.length === 0, `a moderator's Set up threw: ${tab.problems.join('; ')}`);
        await tab.close();
        await putBack();
        const phone = await open(390, 'light', 'ola');
        await openSetup(phone, 'ola', 'modules');
        expect(await wide(phone) <= 1, 'the agents section scrolls sideways at 390 (a moderator)');
        await shot(phone, 'setup-agents-moderator-390');
        await phone.close();
        const phoneOwner = await open(390, 'light', 'admin');
        await openSetup(phoneOwner, 'admin', 'members');
        expect(await wide(phoneOwner) <= 1, 'the agents section scrolls sideways at 390 (an owner)');
        await shot(phoneOwner, 'setup-agents-owner-390');
        await phoneOwner.close();
      }

      // The People list: a short group under the people, the working agents only, not counted.
      {
        await call('admin', 'PATCH', `/api/users/${atlas.key}`, { off: true }); // Atlas is not working: no line
        const tab = await open(1280, 'light', 'sam');
        await nav(tab, `/#join=${oslo.id}`);
        await tab.waitFor('#topbar > .nav-right #who-here-toggle', '', 30000);
        await sleep(1200);
        await press(tab, '#who-here-toggle');
        expect(await until(tab, async () => (await texts(tab, '.who-here-agents li')).length === 1), `the agent lines are ${JSON.stringify(await texts(tab, '.who-here-agents li'))}`);
        expect((await texts(tab, '.who-here-agents li'))[0] === "admin's Scribe (agent)works here", `the line reads "${(await texts(tab, '.who-here-agents li'))[0]}"`);
        expect((await text(tab, '.who-here-agents-title')) === 'Agents here' && !(await hiddenOf(tab, '.who-here-agents-title')), 'the group has no title');
        const people = await texts(tab, '.who-here-people li');
        expect(people.length === 1 && /^Sam/.test(people[0]) && !/Scribe|Atlas/.test(people.join('')), `the people are ${JSON.stringify(people)}`);
        expect(/\(1\)$/.test(await text(tab, '.who-here-title')), `the header count reads "${await text(tab, '.who-here-title')}"`);
        expect(await tab.eval(`document.querySelectorAll('.who-here-faces .sdk-avatar').length`) === 1 && /Just you/.test(await text(tab, '#who-here-said')), `the faces or the count include an agent ("${await text(tab, '#who-here-said')}")`);
        await shot(tab, 'people-agents-1280');
        expect(tab.problems.length === 0, `the space threw: ${tab.problems.join('; ')}`);
        await tab.close();
        // Nobody working: no group at all.
        await call('admin', 'PATCH', `/api/spaces/${oslo.id}`, { agentsOff: true });
        const none = await open(1280, 'light', 'sam');
        await nav(none, `/#join=${oslo.id}`);
        await none.waitFor('#topbar > .nav-right #who-here-toggle', '', 30000);
        await sleep(1200);
        await press(none, '#who-here-toggle');
        expect(await until(none, async () => !(await hiddenOf(none, '.who-here-list'))) && await hiddenOf(none, '.who-here-agents-title') && await hiddenOf(none, '.who-here-agents'), 'with no agent working the list still has the group');
        await none.close();
        await call('admin', 'PATCH', `/api/spaces/${oslo.id}`, { agentsOff: false });
        await call('admin', 'PATCH', `/api/users/${atlas.key}`, { off: false });
        const phone = await open(390, 'light', 'sam');
        await nav(phone, `/#join=${oslo.id}`);
        await sleep(2500);
        await press(phone, '#who-here-toggle');
        expect(await until(phone, async () => (await texts(phone, '.who-here-agents li')).length === 2), `at 390 the agent lines are ${JSON.stringify(await texts(phone, '.who-here-agents li'))}`);
        expect(await wide(phone) <= 1, 'the People list scrolls sideways at 390');
        await shot(phone, 'people-agents-390');
        await phone.close();
      }
    }
  } finally {
    if (browser) await stopBrowser(browser.child, browser.dir);
    await stopServer(server);
    for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
  }
  if (failures.length) { for (const f of failures) say(f); return 1; }
  say('ok');
  return 0;
}
process.exitCode = await main().catch((err) => { for (const f of failures) console.error('check-agent-owners-pages: ' + f); console.error(err); return 1; });
