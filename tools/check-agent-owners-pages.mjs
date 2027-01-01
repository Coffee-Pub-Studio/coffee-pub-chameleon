#!/usr/bin/env node
/*
 * check-agent-owners-pages.mjs -- an agent belongs to a person, as the pages show it (documentation/plans/plan-agent-owners.md, steps 3
 * to 6), live in headless Chromium against a throwaway server (AGENT_TOKENS, 2 agents a person, 4 made an hour):
 *   - the pages' one helper (public/agent-name.js) says the label as the server does, for an ordinary agent, a set-up agent and one
 *     nothing is known of; no other page writes "(agent)" of its own;
 *   - the approval page as a member: Connect as lists only their own agents by label; "Shows as" is the name as it will read, follows
 *     the typing, counts to the next free number, and is what the server then stores; a space that refuses agents can't be ticked and
 *     says why; a refused name shows the server's sentence and the form stays usable; a name they already have is said; a reached limit is
 *     said before the form, where their own agents can still be connected again;
 *   - Chat's chip says whose agent it is, by the name the person has now; a reply quotes the agent by its label; a long name neither
 *     widens the page nor pushes the time out;
 *   - Profile > Connections with no agents: the example and a row for each app, each opening Add agent with "Which app?" chosen; every
 *     app's link, address and steps on a public address (an https one answered by this server), and "Needs a server on the internet" on
 *     this plain one; the same question in Manage; off here, an owner reads where to turn agents on and a member has no section;
 *   - Profile > Connections as a member: in the list only on their own Profile while agents are on; Add agent (agent-add.js, the piece Manage
 *     has) with its "Shows as" line, 90 days at most and no set-up kind, the cap said before the form and the hourly limit's sentence; the agent's page there (one markup, agent-page.js): rename, the spaces ticked at
 *     once with a refusing space's two lines, Reconnect, no limits; an owner's Off (no Turn on, no Delete, no
 *     Reconnect); Delete;
 *   - Manage > Agents: every agent with its owner, where it works and how it stands, each opening the same page, which for someone else's
 *     agent has no Reconnect or ticks; Manage > Users lists people only;
 *   - Set up: no agent among the members; who works in the space with Take off at once; Let agents work here saved with Save, which
 *     keeps the agents' places; a moderator has the switch on Layout and the list of who works here, without Take off;
 *   - the space's Agents view opens for a member with an agent, and not for one without;
 *   - an owner's Off holds the person: Profile > Connections, the agent's page and the approval page say so instead of offering a
 *     connection; Manage > Users says it on the row and lets the person connect again;
 *   - New link, and on a person's Profile a new password and a new or removed link, say the person's agents are disconnected too.
 * `--shots=<dir>`: also writes pictures (1280 and 390, light and dark).
 * Run it under the browser lock: flock /tmp/browser-checks.lock node tools/check-agent-owners-pages.mjs
 * With no Chromium the live half says SKIPPED (not a pass).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { stopBrowser } from './browser-launch.mjs';
import { findBrowser, launch, freePort, startServer, stopServer, Tab, sleep } from './shots.mjs';
import { waitForPage } from './lib/page-wait.mjs';
import { PASSWORD } from './shots-seed.mjs';
import { onInternet } from '../public/agent-apps.js';
import { agentMark, agentName, numberedAgentName, showsAsText } from '../public/agent-name.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const say = (...a) => console.log('check-agent-owners-pages:', ...a);
const failures = [];
const expect = (ok, text) => { if (!ok) failures.push(text); };
const same = (got, want, what) => expect(got === want, `${what} reads ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
const shotsArg = process.argv.find((a) => a.startsWith('--shots='));
const SHOTS = shotsArg ? path.resolve(shotsArg.slice('--shots='.length)) : '';
const LIMIT = 4;
const LONG = 'Bartholomew Featherstonehaugh-Wellington'; // 40 characters, the most a name may have
const jarOf = (res) => res.headers.getSetCookie().map((c) => { const [nv] = c.split(';'); const i = nv.indexOf('='); return { name: nv.slice(0, i), value: nv.slice(i + 1) }; });

// --- which addresses an app's maker could reach (public/agent-apps.js) ---
const reach = (url) => onInternet(new URL(url));
for (const url of ['https://pub.example.com/', 'https://pub.example.com:443/', 'https://8.8.8.8/', 'https://172.32.0.1/', 'https://100.128.0.1/', 'https://[2606:4700::1111]/', 'https://localhost.example.com/']) expect(reach(url), `${url} is said not to be on the internet`);
for (const url of ['http://pub.example.com/', 'https://pub.example.com:8443/', 'https://localhost/', 'https://app.localhost/', 'https://pub.local/', 'https://pub.lan/', 'https://pub.internal/', 'https://pub.home.arpa/', 'https://pub/', 'https://127.0.0.1/', 'https://10.1.2.3/', 'https://172.16.0.1/', 'https://172.31.9.9/', 'https://192.168.1.5/', 'https://169.254.1.1/', 'https://100.64.0.1/', 'https://[::1]/', 'https://[fd00::1]/', 'https://[fe80::1]/']) expect(!reach(url), `${url} is said to be on the internet`);

// --- the helper, and that it is the only one ---
const thomas = { key: 'p1', name: 'Thomas' };
same(agentName({ displayName: 'Claude', onBehalfOf: thomas }), "Claude (Thomas's agent)", 'an ordinary agent');
same(agentName({ displayName: 'Claude', onBehalfOf: { key: 'p2', name: 'James' } }), "Claude (James's agent)", 'a person whose name ends in s');
same(agentName({ displayName: 'Claude', kind: 'setup', madeBy: thomas }), "Claude (Thomas's set-up agent)", 'a set-up agent');
same(agentName({ displayName: 'Claude', kind: 'setup' }), 'Claude (set-up agent)', 'a set-up agent nobody here is known to have made');
same(showsAsText('Claude', { person: thomas, taken: ['Claude'], kind: 'setup' }), "Shows as Claude (Thomas's set-up agent).", 'under the name box');
same(agentName({ displayName: 'Claude' }), 'Claude (agent)', 'an agent with no person known');
same(agentMark({ onBehalfOf: thomas }), "Thomas's agent", 'the mark alone');
same(numberedAgentName('Claude', []), 'Claude', 'a free name');
same(numberedAgentName('claude', ['Claude']), 'claude 2', 'a taken name');
same(numberedAgentName('Claude', ['Claude', 'Claude 2']), 'Claude 3', 'a name taken twice');
same(numberedAgentName('Claude 2', ['Claude 2']), 'Claude 3', 'a taken numbered name');
expect(numberedAgentName('x'.repeat(40), ['x'.repeat(40)]).length === 40, 'a numbered long name is over 40 characters');
for (const f of fs.readdirSync(path.join(ROOT, 'public')).filter((n) => n.endsWith('.js') && n !== 'agent-name.js')) {
  const code = fs.readFileSync(path.join(ROOT, 'public', f), 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  // `if (agent)` is code, not a name.
  expect(!/ \(agent\)/.test(code.replace(/\bif \(agent\)/g, 'if')), `public/${f} writes "(agent)" itself instead of agentName`);
}

expect(fs.readdirSync(path.join(ROOT, 'public')).filter((f) => /\.(js|html)$/.test(f) && /data-agent-asks-section/.test(fs.readFileSync(path.join(ROOT, 'public', f), 'utf8'))).join() === 'agent-page.js', "the agent's page has a second copy of its markup");

async function main() {
  const bin = findBrowser();
  if (!bin) { say('the live half SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; no page was opened.'); return failures.length ? 1 : 0; }
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-owners-pages-'));
  let server = null; let browser = null;
  try {
    server = await startServer(dir, await freePort(), 'first', { AGENT_TOKENS: 'true', AGENT_SETUP: 'true', AGENTS_MADE_PER_HOUR: String(LIMIT), AGENTS_PER_PERSON: '2' });
    const jars = {};
    const call = async (as, method, url, body, bearer = null) => {
      const headers = { 'content-type': 'application/json', accept: 'application/json', origin: server.base };
      if (bearer) headers.authorization = `Bearer ${bearer}`;
      else if (jars[as]) headers.cookie = jars[as].map((c) => `${c.name}=${c.value}`).join('; ');
      const res = await fetch(server.base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      let json = null; try { json = await res.json(); } catch { /* none */ }
      return { status: res.status, json, res };
    };
    const must = async (want, ...args) => { const r = await call(...args); if (r.status !== want) throw new Error(`${args[1]} ${args[2]}: ${r.status} ${JSON.stringify(r.json)}`); return r.json; };
    const signIn = async (login) => { const r = await call('__none', 'POST', '/api/login', { login, password: PASSWORD }); if (r.status !== 200) throw new Error(`cannot sign in as ${login}: ${r.status}`); jars[login] = jarOf(r.res); };
    await signIn('admin');
    await must(200, 'admin', 'PATCH', '/api/settings', { agents: true });
    const mia = (await must(201, 'admin', 'POST', '/api/users', { login: 'mia', displayName: 'Mia', role: 'member', password: PASSWORD })).user;
    await signIn('mia');
    await must(201, 'admin', 'POST', '/api/users', { agent: true, displayName: 'Helper' }); // someone else's: never offered to Mia
    const claude = (await must(201, 'mia', 'POST', '/api/users', { agent: true, displayName: 'Claude' })).user; // Mia's 1st this hour
    await must(200, 'admin', 'PATCH', '/api/roles/agent', { chat: true });
    const camp = (await must(200, 'admin', 'POST', '/api/spaces', { name: 'Camp', description: '', members: [mia.key] })).space;
    await must(200, 'mia', 'PATCH', `/api/users/${claude.key}/spaces/${camp.id}`, { member: true });
    const quiet = (await must(200, 'admin', 'POST', '/api/spaces', { name: 'Quiet', description: '', members: [mia.key] })).space;
    await must(200, 'admin', 'PATCH', `/api/spaces/${quiet.id}`, { agentsOff: true });
    const made = await call('mia', 'POST', `/api/users/${claude.key}/token`, { expires: '30d' });
    const token = made.json.token;

    const CALLBACK = 'http://127.0.0.1:9/callback'; // nothing listens: what the server stored is read instead
    const authorizeUrl = async (name) => {
      const r = await fetch(`${server.base}/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: name, redirect_uris: [CALLBACK], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }) });
      const id = (await r.json()).client_id;
      const challenge = crypto.createHash('sha256').update(crypto.randomBytes(40).toString('base64url')).digest('base64url');
      return `${server.base}/oauth/authorize?${new URLSearchParams({ response_type: 'code', client_id: id, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: 'S256', state: 's', resource: `${server.base}/mcp` })}`;
    };

    browser = await launch(bin);
    const open = async (size, mode, as, url) => {
      const tab = new Tab(browser.cdp, {});
      await tab.open(size, mode, false);
      for (const c of jars[as]) await tab.cdp.send('Network.setCookie', { name: c.name, value: c.value, url: server.base, httpOnly: true }, tab.sid);
      tab.problems = [];
      tab.cdp.listeners.push((m) => { if (m.sessionId === tab.sid && m.method === 'Runtime.exceptionThrown') tab.problems.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); });
      await tab.cdp.send('Page.navigate', { url }, tab.sid);
      await sleep(400);
      return tab;
    };
    const close = async (tab, what) => { expect(tab.problems.length === 0, `${what} threw: ${tab.problems.join('; ')}`); await tab.close(); };
    const shot = async (tab, name) => { if (SHOTS) { await tab.settle(); fs.writeFileSync(path.join(SHOTS, `${name}.png`), await tab.shoot(false)); } };
    const text = (tab, sel) => tab.eval(`(document.querySelector(${JSON.stringify(sel)}) || {}).textContent || ''`);
    const waitText = (tab, sel, want) => waitForPage(tab, async () => (await text(tab, sel)).includes(want), { soft: true }).then(Boolean);
    const type = (tab, value) => tab.eval(`(() => { const n = document.getElementById('connect-name'); n.value = ${JSON.stringify(value)}; n.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const wide = (tab) => tab.eval(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
    const press = async (tab, sel) => { await tab.eval(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'center' })`); await sleep(150); await tab.click(sel); };
    const mine = async () => (await must(200, 'mia', 'GET', '/api/me')).user.agents;

    // ---- the approval page, as Mia, who has a "Claude" ----
    for (const [size, mode] of [[1280, 'light'], [1280, 'dark'], [390, 'light'], [390, 'dark']]) {
      const at = `connect ${size} ${mode}`;
      const tab = await open(size, mode, 'mia', await authorizeUrl('Claude'));
      await tab.waitFor('#connect-form:not([hidden])', '', 20000);
      same(await tab.eval(`[...document.querySelectorAll('#connect-agent option')].map((o) => o.textContent).join('|')`), "A new agent|Claude (Mia's agent)", `${at}: Connect as`);
      // The app calls itself what her one "Claude" is called, so that one is chosen; she can still make a new one.
      same(await tab.eval(`document.getElementById('connect-agent').value`), claude.key, `${at}: the agent chosen first`);
      same(await text(tab, '#connect-agent-note'), 'Chosen because it has the same name as this app. Its token stops working. If this is another app, choose A new agent.', `${at}: why it is chosen`);
      await tab.eval(`(() => { const s = document.getElementById('connect-agent'); s.value = 'new'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      same(await tab.eval(`document.getElementById('connect-name').value`), 'Claude', `${at}: the name box`);
      same(await text(tab, '#connect-shows'), "Shows as Claude 2 (Mia's agent).", `${at}: the line under the name`);
      const spaces = await tab.eval(`[...document.querySelectorAll('#connect-spaces .sdk-choice-row')].map((r) => ({ name: r.querySelector('.sdk-choice-label').textContent, off: r.querySelector('input').disabled, on: r.querySelector('input').checked, why: (r.querySelector('.sdk-choice-desc') || {}).textContent || '' }))`);
      expect(JSON.stringify(spaces.sort((a, b) => a.name.localeCompare(b.name))) === JSON.stringify([{ name: 'Camp', off: false, on: false, why: '' }, { name: 'Quiet', off: true, on: false, why: 'Agents are off in Quiet.' }]), `${at}: Works in lists ${JSON.stringify(spaces)}`);
      same(await text(tab, '#connect-twin'), "You already have Claude (Mia's agent). Choose it under Connect as to reconnect it, so you do not get two.", `${at}: a name she already has`);
      expect(await wide(tab) <= 1, `${at}: the page scrolls sideways`);
      await shot(tab, `connect-owners-${size}-${mode}`);
      if (size === 1280 && mode === 'light') {
        await type(tab, 'ChatGPT');
        same(await text(tab, '#connect-shows'), "Shows as ChatGPT (Mia's agent).", 'the line while typing');
        expect(!(await tab.eval(`document.getElementById('connect-twin').getClientRects().length`)), 'a free name still says she has it');
        await type(tab, '');
        same(await text(tab, '#connect-shows'), "Shows as Claude 2 (Mia's agent).", 'the line with an empty box');
        await tab.eval(`(() => { const s = document.getElementById('connect-agent'); s.value = ${JSON.stringify(claude.key)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
        expect(await tab.eval(`document.getElementById('connect-shows').getClientRects().length`) === 0, 'an existing agent still shows the "Shows as" line');
        same(await tab.eval(`[...document.querySelectorAll('#connect-spaces input:checked')].map((i) => i.value).join()`), camp.id, "an existing agent's spaces, ticked already");
        await tab.eval(`(() => { const s = document.getElementById('connect-agent'); s.value = 'new'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      }
      if (mode === 'light') {
        // A refused name: the server's sentence, and the form can be sent again.
        const before = (await mine()).length;
        await type(tab, "Claude (Bob's agent)");
        await press(tab, '#connect-allow');
        expect(await waitText(tab, '#connect-error', "A name can't end in (someone's agent)."), `${at}: a refused name says ${JSON.stringify(await text(tab, '#connect-error'))}`);
        expect(!(await tab.eval(`document.getElementById('connect-allow').disabled`)) && (await mine()).length === before, `${at}: after a refused name Allow stays off, or an agent was made`);
        await tab.eval(`document.getElementById('connect-error').scrollIntoView({ block: 'end' })`);
        await shot(tab, `connect-name-refused-${size}-${mode}`);
      }
      if (size === 1280 && mode === 'light') {
        await type(tab, 'Claude');
        const promised = (await text(tab, '#connect-shows')).replace(/^Shows as (.*)\.$/, '$1');
        await press(tab, '#connect-allow');
        let stored = null;
        for (let i = 0; i < 50 && !stored; i += 1) { await sleep(100); stored = (await mine()).find((a) => a.name !== 'Claude'); }
        same(stored && `${stored.name} (Mia's agent)`, promised, 'what the server stored against "Shows as"');
        await must(200, 'mia', 'DELETE', `/api/users/${stored.key}`); // so the next page offers what this one did
      }
      await close(tab, at);
    }

    // ---- the hourly limit: its sentence, on the page ----
    let last = null;
    for (let i = 0; i < LIMIT + 1 && !last; i += 1) {
      const r = await call('mia', 'POST', '/api/users', { agent: true, displayName: 'Spare' });
      if (r.status === 429) last = r; else await must(200, 'mia', 'DELETE', `/api/users/${r.json.user.key}`);
    }
    expect(!!last, 'the hourly limit was never reached');
    for (const [size, mode] of [[1280, 'dark'], [390, 'light']]) {
      const tab = await open(size, mode, 'mia', await authorizeUrl('ChatGPT'));
      await tab.waitFor('#connect-form:not([hidden])', '', 20000);
      same(await text(tab, '#connect-full'), 'You have made as many agents as you may this hour. Try again later.', `the hourly limit at ${size}, before the form`);
      same(await tab.eval(`[...document.querySelectorAll('#connect-agent option')].map((o) => o.textContent).join('|')`), "Choose one|Claude (Mia's agent)", `at the limit, Connect as at ${size}`);
      expect(await tab.eval(`document.getElementById('connect-allow').disabled && !document.getElementById('connect-name-field').getClientRects().length`), `at the limit Allow is on before an agent is chosen, or a name is asked, at ${size}`);
      await tab.eval(`(() => { const s = document.getElementById('connect-agent'); s.value = ${JSON.stringify(claude.key)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      expect(await tab.eval(`!document.getElementById('connect-allow').disabled`), `at the limit an agent of theirs can't be connected again at ${size}`);
      await shot(tab, `connect-hourly-limit-${size}-${mode}`);
      await close(tab, 'the hourly limit');
    }

    // ---- Chat: the chip follows the person's name; a long one is cut, not the page ----
    const said = await call(null, 'POST', `/api/spaces/${camp.id}/chat`, { text: 'I put the tent on the list.' }, token);
    expect(said.status === 200, `the agent could not post (${said.status})`);
    const chat = async (size, mode) => {
      const tab = await open(size, mode, 'admin', `${server.base}/#join=${camp.id}`);
      if (size < 600) { await sleep(800); await tab.eval(`[...document.querySelectorAll('button, a')].filter((b) => b.getClientRects().length && /chat/i.test((b.getAttribute('aria-label') || '') + b.textContent))[0]?.click()`); }
      await tab.waitFor('#messages .message-agent');
      await sleep(500);
      return tab;
    };
    for (const [name, sizes] of [['Mia', [[1280, 'light'], [1280, 'dark'], [390, 'light'], [390, 'dark']]], [LONG, [[1280, 'light'], [390, 'light'], [390, 'dark']]]]) {
      await must(200, 'admin', 'PATCH', `/api/users/${mia.key}`, { displayName: name });
      for (const [size, mode] of sizes) {
        const at = `chat ${name === LONG ? 'long' : 'short'} ${size} ${mode}`;
        const tab = await chat(size, mode);
        const m = await tab.eval(`(() => { const h = document.querySelector('#messages .message-agent').closest('.message-head'); const box = (s) => { const r = h.querySelector(s).getBoundingClientRect(); return [r.left, r.right]; }; const list = document.getElementById('messages').getBoundingClientRect(); const n = h.querySelector('.message-name'); return { name: n.textContent, cut: n.scrollWidth > n.clientWidth, chip: h.querySelector('.message-agent').textContent, nameW: box('.message-name')[1] - box('.message-name')[0], chipR: box('.message-agent')[1], whenL: box('.message-when')[0], whenR: box('.message-when')[1], listR: list.right }; })()`);
        same(`${m.name}|${m.chip}`, `Claude|${name}'s agent`, `${at}: the message`);
        expect(!m.cut && m.nameW > 20 && m.chipR <= m.whenL && m.whenR <= m.listR + 1, `${at}: the name, the chip and the time do not fit the line (${JSON.stringify(m)})`);
        expect(await wide(tab) <= 1, `${at}: Chat scrolls sideways`);
        await shot(tab, `chat-owners-${name === LONG ? 'long-' : ''}${size}-${mode}`);
        if (name === 'Mia' && size === 1280 && mode === 'light') {
          await tab.eval(`(() => { const m = document.querySelector('#messages .message-agent').closest('.message'); m.querySelector('.message-acts button[aria-label="Reply"]').click(); })()`);
          same(await tab.eval(`[...document.querySelectorAll('#chat-about .chat-about-words > *')].map((e) => e.textContent).join('|')`), "Replying to Claude (Mia's agent)|I put the tent on the list.", 'a reply to an agent');
        }
        await close(tab, at);
      }
    }
    await must(200, 'admin', 'PATCH', `/api/users/${mia.key}`, { displayName: 'Mia' });

    // ---- Profile > Connections, as Lou: a member of Camp and Quiet (which refuses agents), with no agent yet ----
    const lou = (await must(201, 'admin', 'POST', '/api/users', { login: 'lou', displayName: 'Lou', role: 'member', password: PASSWORD })).user;
    await signIn('lou');
    const add = async (id, key) => { const m = (await must(200, 'admin', 'GET', `/api/spaces/${id}`)).space.members; await must(200, 'admin', 'PATCH', `/api/spaces/${id}`, { members: [...m, key] }); };
    await add(camp.id, lou.key); await add(quiet.id, lou.key);
    const membersOf = async (id) => (await must(200, 'admin', 'GET', `/api/spaces/${id}`)).space.members;
    const seen = (tab, sel) => tab.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return Boolean(e) && e.getClientRects().length > 0; })()`);
    const until = async (tab, expression, what) => expect(await waitForPage(tab, expression, { soft: true }), what);
    const put = (tab, sel, value) => tab.eval(`(() => { const n = document.querySelector(${JSON.stringify(sel)}); n.value = ${JSON.stringify(value)}; n.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const profile = async (size, mode, as, hash = '#connections') => { const tab = await open(size, mode, as, `${server.base}/profile${hash}`); await until(tab, `document.querySelector('#connect-apps:not([hidden]), #own-agents-held:not([hidden]), #own-agents .sdk-row, #agent-page:not([hidden]) [data-agent-space], #agent-add select, [data-agent-add-no]')`, `Connections did not open for ${as} at ${size}`); await tab.settle(); return tab; };
    const pick = (tab, sel, value) => tab.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.value = ${JSON.stringify(value)}; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    // The token's window: copied (the clipboard stood in for), then closed.
    const closeToken = async (tab) => {
      await tab.eval(`Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => {} } })`);
      await press(tab, 'dialog [data-agent="copy"]');
      await until(tab, `document.querySelector('.agent-token-dialog .status').textContent === 'Copied'`, 'Copy said nothing');
      await tab.click('[data-agent="token-done"]');
      await until(tab, `!document.querySelector('dialog[open]')`, 'the token window did not close');
    };
    // The same pages as if this server were on the internet: an https address whose every request is answered by it (GET only is needed).
    const PUBLIC = 'https://pub.example.com';
    const onPublic = async (size, mode, as, url) => {
      const tab = await open(size, mode, as, 'about:blank');
      tab.fetchHook = (m) => { // Tab.close takes it off
        if (m.method !== 'Fetch.requestPaused' || m.sessionId !== tab.sid) return;
        const { requestId, request } = m.params;
        const at = new URL(request.url);
        const answer = async () => {
          if (/stream/.test(at.pathname)) return tab.cdp.send('Fetch.failRequest', { requestId, errorReason: 'Failed' }, tab.sid);
          const res = await fetch(`${server.base}${at.pathname}${at.search}`, { method: request.method, redirect: 'manual', headers: { cookie: jars[as].map((c) => `${c.name}=${c.value}`).join('; '), accept: request.headers.Accept || '*/*' } });
          const body = Buffer.from(await res.arrayBuffer()).toString('base64');
          const responseHeaders = [...res.headers].filter(([n]) => !/^(content-encoding|content-length|transfer-encoding|connection|set-cookie)$/i.test(n)).map(([name, value]) => ({ name, value }));
          return tab.cdp.send('Fetch.fulfillRequest', { requestId, responseCode: res.status, responseHeaders, body }, tab.sid);
        };
        answer().catch(() => {});
      };
      tab.cdp.listeners.push(tab.fetchHook);
      await tab.cdp.send('Fetch.enable', { patterns: [{ urlPattern: `${PUBLIC}/*` }] }, tab.sid);
      await tab.cdp.send('Page.navigate', { url: `${PUBLIC}${url}` }, tab.sid);
      await sleep(400);
      return tab;
    };
    const ALLOW = 'Press Allow on the page that opens. You name the agent and choose its spaces there.';
    const QUESTION = 'First question=Use the chameleon tools. Which spaces can you see, and what is in the to-do list?';
    const NOTHING = 'Nothing is added until you press Allow.';
    const appNow = (tab) => tab.eval(`(() => { const v = document.querySelector('[data-agent-app-view]'); return { app: v.dataset.agentAppView, steps: [...v.querySelectorAll(':scope > ol > li')].map((l) => l.firstChild.textContent), open: [...v.querySelectorAll('ol a.btn')].map((a) => [a.textContent, a.href, a.target, a.rel]), copies: [...v.querySelectorAll('ol .agent-copy')].map((c) => c.querySelector('.hint').textContent + '=' + c.querySelector('.agent-copy-text').textContent), more: [...v.querySelectorAll('details')].map((d) => [d.querySelector('summary').textContent, d.open, ...[...d.querySelectorAll('.agent-copy')].map((c) => c.querySelector('.hint').textContent + '=' + c.querySelector('.agent-copy-text').textContent)]), hints: [...v.querySelectorAll(':scope > .hint')].map((h) => h.textContent) }; })()`);
    const WAS = (await must(200, 'admin', 'GET', '/api/settings')).settings.environmentName;
    const NAMED = 'Mum & Dad\u2019s caf\u00e9 #1'; // a name that needs encoding in the link
    await must(200, 'admin', 'PATCH', '/api/settings', { environmentName: NAMED });
    for (const [size, mode] of [[1280, 'light'], [1280, 'dark'], [390, 'light'], [390, 'dark']]) {
      const t = await onPublic(size, mode, 'lou', '/profile#connections');
      await until(t, `document.querySelector('#connect-apps [data-agent-app]') && !document.getElementById('agents-main').hidden`, `Connections did not open on a public address at ${size}`);
      same(await t.eval(`[...document.querySelectorAll('#connect-apps [data-agent-app]')].map((r) => r.querySelector('.sdk-row-sub').textContent + '>' + r.querySelector('a').getAttribute('href')).join('|')`), 'Opens Claude with the form filled in>#connections&add&app=claude|In Codex, with your ChatGPT account>#connections&add&app=codex|Anything else that takes a connector or a token>#connections&add&app=other', `the apps on a public address at ${size}`);
      expect(await wide(t) <= 1 && await t.eval(`[...document.querySelectorAll('#connect-apps .sdk-row-sub, #connect-apps .sdk-row-title')].every((e) => e.scrollWidth <= e.clientWidth + 1)`), `the apps are cut, or the page scrolls sideways, at ${size}`);
      await shot(t, `connect-rows-${size}-${mode}`);
      await press(t, '[data-agent-app="claude"] .sdk-open');
      await t.waitFor('#agent-add select[data-agent-app]');
      const claude = await appNow(t);
      const address = (claude.more[0] || [])[2]?.replace('Address=', '') || '';
      expect(/^https:\/\/pub\.example\.com\/mcp\/[a-z2-9]{6}$/.test(address), `Claude's address is "${address}"`);
      const link = new URL(claude.open[0][1]);
      same(JSON.stringify([link.origin + link.pathname, ...link.searchParams]), JSON.stringify(['https://claude.ai/customize/connectors', ['modal', 'add-custom-connector'], ['connectorName', NAMED], ['connectorUrl', address]]), "Claude's link");
      same(JSON.stringify([claude.open.map((o) => [o[0], o[2], o[3]]), claude.steps, claude.copies, claude.more, claude.hints]), JSON.stringify([[['Open Claude', '_blank', 'noopener noreferrer']], ['Open Claude. The name and the address are filled in.', 'In Claude, check the form and add it. Then press Connect.', ALLOW, 'Then ask it:'], [QUESTION], [['Paste the address instead', false, `Address=${address}`]], ['A free Claude account can have one connector. On a Team or Enterprise plan, your Claude admin adds it first.', NOTHING]]), 'the steps for Claude');
      const views = { claude };
      if (size === 390) expect(await t.eval(`document.querySelector('[data-agent-app-view] ol a.btn').getBoundingClientRect().height`) >= 44, 'Open Claude is under 44px tall on a phone');
      await shot(t, `connect-claude-${size}-${mode}`);
      for (const id of ['codex', 'other']) { await pick(t, '#agent-add select[data-agent-app]', id); views[id] = await appNow(t); expect(await wide(t) <= 1, `the steps for ${id} scroll sideways at ${size}`); await shot(t, `connect-${id}-${size}-${mode}`); }
      // One address for as long as the form is up, whichever app is chosen.
      same(JSON.stringify(views.codex), JSON.stringify({ app: 'codex', steps: ['In Codex, open Settings, then MCP servers, then Add server, and choose Streamable HTTP.', 'Type this in Name.', 'Paste this in URL.', 'Save, select Restart, then Authenticate.', ALLOW, 'Then ask it:'], open: [], copies: ['Name=chameleon', `URL=${address}`, QUESTION], more: [['Use a terminal instead', false, `Add it=codex mcp add chameleon --url ${address}`, 'Sign in=codex mcp login chameleon']], hints: ["Use Codex with your ChatGPT account. A chat in ChatGPT can't connect.", NOTHING] }), 'the steps for Codex');
      same(JSON.stringify(views.other), JSON.stringify({ app: 'other', steps: ['Copy this address.', 'In the app, add a connector and paste it. Leave any token empty.', ALLOW, 'Then ask it:'], open: [], copies: [`Address=${address}`, QUESTION], more: [], hints: [NOTHING] }), 'the steps for another app');
      await close(t, 'Connections on a public address');
    }
    { // Manage > Agents has the same question.
      const t = await onPublic(1280, 'light', 'admin', '/admin#agents/add');
      await t.waitFor('#agent-add [data-agent-route]');
      await pick(t, '#agent-add [data-agent-route]', 'signin');
      const m = await appNow(t);
      same([await t.eval(`[...document.querySelectorAll('#agent-add select[data-agent-app] option')].map((o) => o.textContent).join()`), m.app, new URL(m.open[0][1]).searchParams.get('connectorName')].join('|'), `Claude,Codex,Another app|claude|${NAMED}`, 'Which app? in Manage');
      await shot(t, 'connect-manage-1280-light');
      await close(t, 'Manage, Add agent on a public address');
    }
    await must(200, 'admin', 'PATCH', '/api/settings', { environmentName: WAS });
    let own = null;
    {
      const t = await profile(1280, 'light', 'lou');
      // None yet: the written example and a row for each app, in place of Add agent. This server is plain http on a port of its own, so the
      // one that connects from its maker's servers (Claude) says so and opens nothing.
      const rowsNow = (tab) => tab.eval(`[...document.querySelectorAll('#connect-apps [data-agent-app]')].map((r) => [r.dataset.agentApp, r.querySelector('.sdk-row-title').textContent, r.querySelector('.sdk-row-sub').textContent, r.querySelector('a')?.getAttribute('href') || ''].join('/')).join('|')`);
      same(await rowsNow(t), 'claude/Claude/Needs a server on the internet/|codex/Codex/In Codex, with your ChatGPT account/#connections&add&app=codex|other/Another app/Anything else that takes a connector or a token/#connections&add&app=other', 'the apps');
      expect(await seen(t, '#connect-apps') && !(await seen(t, '#own-agent-add')) && !(await seen(t, '#own-agents')), 'with no agent, Connections shows Add agent or an empty list, or no apps');
      same(await text(t, '#own-agents-title'), 'Connect your AI', 'the heading with no agent');
      same(await t.eval(`[...document.querySelectorAll('#connect-example > *')].map((e) => e.textContent).join('|')`), 'Example|What is still to do in our space?|Two tasks are open: book the venue and send the invitations. In Chat, Mia asked if Friday still works.', 'the example');
      same(await t.eval(`document.querySelector('#profile-tabs [data-tab="connections"]').textContent.trim()`), 'Connections', 'the section');
      await shot(t, 'connections-empty-1280-light');
      // A row opens Add agent with its app chosen, and a reload keeps it.
      await press(t, '[data-agent-app="codex"] .sdk-open');
      await t.waitFor('#agent-add [data-agent-app]');
      const addNow = () => t.eval(`[location.hash, document.querySelector('#agent-add [data-agent-route]').value, document.querySelector('#agent-add select[data-agent-app]').value, document.querySelector('[data-agent-app-view]').dataset.agentAppView].join()`);
      same(await addNow(), '#connections&add&app=codex,signin,codex,codex', "a row's Add agent");
      await t.cdp.send('Page.reload', {}, t.sid); await sleep(500); await t.settle();
      await t.waitFor('#agent-add select[data-agent-app]');
      same(await addNow(), '#connections&add&app=codex,signin,codex,codex', 'Add agent after a reload');
      await shot(t, 'connections-add-codex-1280-light');
      await pick(t, '#agent-add select[data-agent-app]', 'claude');
      same(await t.eval(`document.querySelector('[data-agent-app-view]').textContent`), `Needs a server on the internet. Claude connects from its own servers, and can't reach ${new URL(server.base).host}.`, 'Claude on a server it cannot reach');
      await shot(t, 'connections-add-claude-unreachable-1280-light');
      await pick(t, '#agent-add [data-agent-route]', 'code');
      same(await text(t, '[data-agent-new-shows]'), "Shows as Claude (Lou's agent).", 'the line under the new name');
      same(await t.eval(`[...document.querySelectorAll('#agent-add [data-agent-lifetime] option')].map((o) => o.value).join()`), '30d,60d,90d', "a member's lifetimes");
      expect(!(await seen(t, '[data-agent-kind]')), 'a member is offered a set-up agent');
      await shot(t, 'connections-add-1280-light');
      await press(t, '#agent-add [data-agent="make"]');
      await t.waitFor('dialog.agent-token-dialog[open]');
      expect(await waitText(t, 'dialog [data-agent-route-view] li', 'Choose the spaces it works in.'), 'the token window does not start with the spaces');
      await shot(t, 'connections-token-1280-light');
      await closeToken(t);
      await until(t, `document.querySelector('#agent-page:not([hidden]) [data-agent-space]')`, "the token window did not lead to the agent's page");
      own = (await must(200, 'lou', 'GET', '/api/me')).user.agents[0];
      same(await text(t, '[data-agent-title]'), "Claude (Lou's agent)", "the agent's page");
      same(await t.eval('location.hash'), `#connections&agent=${own.key}`, 'the address of the page');
      expect(!(await seen(t, '[data-agent-own-limits]')), 'a person sees the limits of their own agent on Profile');
      expect(await seen(t, '[data-agent="reconnect"]') && await text(t, '[data-agent-owner]') === 'Owner: Lou', 'a person has no Reconnect for their own agent');
      const ticks = () => t.eval(`[...document.querySelectorAll('[data-agent-works-list] .sdk-choice-row')].map((r) => [r.querySelector('.sdk-choice-label').textContent, r.querySelector('input').checked, r.querySelector('input').disabled, (r.querySelector('.sdk-choice-desc') || {}).textContent || ''].join('/')).sort().join('|')`);
      same(await ticks(), 'Camp/false/false/|Quiet/false/true/Agents are off in Quiet.', 'Works in');
      await press(t, `[data-agent-space="${camp.id}"]`);
      await until(t, `document.querySelector('[data-agent-space="${camp.id}"]').checked && !document.querySelector('[data-agent-space="${camp.id}"]').disabled && document.querySelector('[data-agent-works-status]').textContent === 'Saved'`, 'ticking a space did not save');
      expect((await membersOf(camp.id)).includes(own.key), 'ticking a space did not add the agent to it');
      // A name: the line leaves the agent's own name out of what is taken, and the server stores what it said.
      same(await text(t, '[data-agent-shows]'), "Shows as Claude (Lou's agent).", "the line under the agent's own name");
      await put(t, '[data-agent-name]', 'Codex');
      same(await text(t, '[data-agent-shows]'), "Shows as Codex (Lou's agent).", 'the line while renaming');
      await press(t, '[data-agent="rename"]');
      expect(await waitText(t, '[data-agent-title]', "Codex (Lou's agent)"), 'Save name did not rename');
      await press(t, '[data-agent="reconnect"]');
      await t.waitFor('dialog[open] .agent-reconnect');
      same(await t.eval(`[...document.querySelectorAll('dialog [data-agent-lifetime] option')].map((o) => o.value).join()`), '30d,60d,90d', "a member's lifetimes in Reconnect");
      await press(t, 'dialog [data-ok]');
      await t.waitFor('dialog.agent-token-dialog[open]');
      await closeToken(t);
      await press(t, '[data-agent="back"]');
      await until(t, `document.querySelector('#own-agents .sdk-row .sdk-status') && !document.getElementById('agents-main').hidden && document.querySelector('#own-agents .sdk-row .sdk-status').textContent === 'Not used yet'`, `the list does not say Not used yet (${await text(t, '#own-agents')})`);
      same(await text(t, '#own-agents .sdk-row-title'), "Codex (Lou's agent)", 'the row');
      same(await text(t, '#own-agents .sdk-row-sub'), 'Works in Camp', 'the row\'s line');
      // The cap (2 here): the second goes through; then Add agent says so and asks nothing.
      await must(201, 'lou', 'POST', '/api/users', { agent: true, displayName: 'Codex' });
      await press(t, '#own-agent-add');
      await t.waitFor('[data-agent-add-no]');
      same(await text(t, '[data-agent-add-no]'), 'You have connected as many agents as you can. Delete one first.', 'the cap');
      expect(!(await seen(t, '#agent-add select')), 'at the cap Add agent still asks what to connect');
      await shot(t, 'connections-cap-1280-light');
      await close(t, 'Connections, a new agent');
    }
    {
      const t = await profile(390, 'dark', 'mia'); // Mia has used her hour
      await press(t, '#own-agent-add');
      await t.waitFor('#agent-add select');
      await pick(t, '#agent-add [data-agent-route]', 'script');
      await press(t, '#agent-add [data-agent="make"]');
      expect(await waitText(t, '[data-agent-add-error]', 'You have made as many agents as you may this hour. Try again later.'), `the hourly limit on Profile says ${JSON.stringify(await text(t, '[data-agent-add-error]'))}`);
      expect(!(await t.eval(`document.querySelector('#agent-add [data-agent="make"]').disabled`)) && await wide(t) <= 1, 'after the hourly limit Make token stays off, or the form scrolls sideways');
      await shot(t, 'connections-hourly-390-dark');
      await close(t, 'Connections, the hourly limit');
    }
    // A space it works in turns agents off: the tick stays and says so, and with nowhere else the list says it can't work.
    await must(200, 'admin', 'PATCH', `/api/spaces/${camp.id}`, { agentsOff: true });
    for (const [size, mode] of [[1280, 'light'], [1280, 'dark'], [390, 'light'], [390, 'dark']]) {
      const t = await profile(size, mode, 'lou');
      same(await text(t, `[data-agent-row="${own.key}"] .sdk-row-sub`), "Can't work anywhere now", `Connections ${size} ${mode}: the row`);
      expect(await wide(t) <= 1, `Connections ${size} ${mode} scrolls sideways`);
      await shot(t, `connections-${size}-${mode}`);
      await press(t, `[data-agent-row="${own.key}"]`);
      await until(t, `document.querySelector('#agent-page:not([hidden]) [data-agent-space="${camp.id}"]')`, `the agent's page did not open at ${size}`);
      const c = await t.eval(`(() => { const i = document.querySelector('[data-agent-space="${camp.id}"]'); return [i.checked, i.disabled, i.closest('label').querySelector('.sdk-choice-desc').textContent].join('/'); })()`);
      same(c, "true/false/Off here for now: Camp doesn't let agents work in it.", `Connections ${size} ${mode}: the ticked space`);
      expect(await wide(t) <= 1, `the agent's page ${size} ${mode} scrolls sideways`);
      await shot(t, `own-agent-${size}-${mode}`);
      await t.eval(`document.querySelector('[data-agent-works]').scrollIntoView({ block: 'start' })`);
      await shot(t, `own-agent-works-${size}-${mode}`);
      await close(t, `Connections ${size} ${mode}`);
    }
    await must(200, 'admin', 'PATCH', `/api/spaces/${camp.id}`, { agentsOff: false });
    // An owner's Off: its person can't turn it on or delete it, and a token is refused with the server's sentence.
    await must(200, 'admin', 'PATCH', `/api/users/${own.key}`, { off: true });
    for (const [size, mode] of [[1280, 'dark'], [390, 'light']]) {
      const t = await profile(size, mode, 'lou', `#connections&agent=${own.key}`);
      expect(!(await seen(t, '[data-agent="off"]')) && !(await seen(t, '[data-agent="delete"]')), `an owner's Off at ${size}: Turn on or Delete is still there`);
      same(await text(t, '[data-agent-off-hint]'), "An owner turned this agent off. Only owners and the admin can turn it on again or delete it. You can't connect another until then.", `an owner's Off at ${size}`);
      await shot(t, `own-agent-held-${size}-${mode}`);
      // The person is held: no Reconnect, the server's sentence in its place (decision 22).
      const HELD = "An owner turned off an agent of yours. Only owners and the admin can let you connect one again.";
      expect(!(await seen(t, '[data-agent="reconnect"]')) && !(await seen(t, '[data-agent="delete-ended"]')), `a held person at ${size} is still offered Reconnect`);
      same(await text(t, '[data-agent-reconnect-hint]'), HELD, `the held hint at ${size}`);
      await t.eval(`document.querySelector('[data-agent-reconnect-hint]').scrollIntoView({ block: 'center' })`);
      await shot(t, `own-agent-held-token-${size}-${mode}`);
      const list = await profile(size, mode, 'lou', '#connections');
      same(await text(list, '#own-agents-held'), HELD, `the held line on Connections at ${size}`);
      expect(!(await seen(list, '#own-agent-add')), `Add agent is offered to a held person at ${size}`);
      const go = await profile(size, mode, 'lou', '#connections&add');
      expect(await waitText(go, '[data-agent-add-no]', HELD) && !(await seen(go, '#agent-add select')), `the address of Add agent offers a held person the form at ${size}`);
      await close(go, `held Add agent ${size}`);
      await shot(list, `own-agents-held-${size}-${mode}`);
      await close(list, `held Connections ${size}`);
      await close(t, `an owner's Off ${size}`);
    }
    // The approval page for a held person, and the Users row that lets them connect again.
    {
      const HELD = "An owner turned off an agent of yours. Only owners and the admin can let you connect one again.";
      for (const [size, mode] of [[1280, 'light'], [1280, 'dark'], [390, 'light'], [390, 'dark']]) {
        const c = await open(size, mode, 'lou', await authorizeUrl('Claude'));
        await c.waitFor('#connect-back-row:not([hidden])', '', 20000);
        same(await text(c, '#connect-lead'), HELD, `connect ${size} ${mode}: a held person`);
        expect(!(await seen(c, '#connect-form')), `connect ${size} ${mode}: a held person still has the form`);
        expect(await wide(c) <= 1, `connect ${size} ${mode} held scrolls sideways`);
        await shot(c, `connect-held-${size}-${mode}`);
        await close(c, `connect held ${size} ${mode}`);
      }
      for (const [size, mode] of [[1280, 'light'], [1280, 'dark'], [390, 'light'], [390, 'dark']]) {
        const u = await open(size, mode, 'admin', `${server.base}/admin#users`);
        await until(u, `document.querySelector('[data-key="${lou.key}"] [data-held]') && !document.querySelector('[data-key="${lou.key}"] [data-held]').hidden`, `the Users row does not say ${size} ${mode} that Lou can't connect agents`);
        expect(await wide(u) <= 1, `Users held ${size} ${mode} scrolls sideways`);
        expect(await u.eval(`[...document.querySelectorAll('[data-key="${lou.key}"] > .btn')].filter((b) => b.getClientRects().length).every((b) => { const c = b.closest('.user-card').getBoundingClientRect(); const x = b.getBoundingClientRect(); return x.right <= c.right && b.scrollWidth <= b.clientWidth + 1; })`), `Users held ${size} ${mode}: a button is cut or runs outside its row`);
        await shot(u, `users-held-${size}-${mode}`);
        if (size === 390 && mode === 'dark') {
          await press(u, `[data-key="${lou.key}"] [data-action="allow-agents"]`);
          await until(u, `document.querySelector('[data-key="${lou.key}"] [data-held]').hidden`, 'Let them connect agents left the row held');
          expect((await must(200, 'admin', 'GET', `/api/users/${lou.key}`)).user.agentsOff !== true, 'Let them connect agents did not lift the hold');
        }
        await close(u, `Users held ${size} ${mode}`);
      }
    }
    await must(200, 'admin', 'PATCH', `/api/users/${own.key}`, { off: false });

    // ---- Manage > Users: people only; Manage > Agents: every agent, and the same page as a manager ----
    for (const [size, mode] of [[1280, 'light'], [1280, 'dark'], [390, 'light'], [390, 'dark']]) {
      const u = await open(size, mode, 'admin', `${server.base}/admin#users`);
      await until(u, `document.querySelector('[data-key="${mia.key}"] [data-action="link"]') && document.querySelector('[data-key="${mia.key}"] [data-action="link"]').getClientRects().length > 0`, 'the Users list did not show'); // the page opens on the address once it has loaded
      await u.settle();
      expect(await u.eval(`document.querySelectorAll('#users .user-card').length === 3 && !document.querySelector('#users a[href*="#agent/"]')`), `Users ${size} ${mode}: an agent is listed, or a person is not`);
      expect(await wide(u) <= 1, `Users ${size} ${mode} scrolls sideways`);
      await shot(u, `users-owners-${size}-${mode}`);
      await press(u, `[data-key="${mia.key}"] [data-action="link"]`);
      await u.waitFor('dialog[open]');
      expect((await text(u, 'dialog[open]')).includes('Any link they had stops working, and they are signed out everywhere. Their agents, and the set-up agents they connected, are disconnected too.'), `New link ${size} ${mode} asks ${JSON.stringify(await text(u, 'dialog[open]'))}`);
      await u.click('dialog[open] .sdk-dialog-foot .btn:not([data-ok])');
      await until(u, `!document.querySelector('dialog[open]')`, 'the New link question did not close');
      await u.eval(`location.hash = 'agents'`);
      await u.waitFor(`[data-agent-row="${own.key}"]`);
      await until(u, `document.querySelectorAll('#agents-list .sdk-row').length === 4`, `Agents ${size} ${mode} does not list every agent`);
      same(await u.eval(`[...document.querySelectorAll('#agents-list .sdk-row')].map((x) => ['.sdk-row-title', '.sdk-row-sub', '.sdk-status'].map((q) => x.querySelector(q).textContent).join(' / ')).filter((x) => /Lou/.test(x)).sort().join('|')`), "Codex (Lou's agent) / Owner: Lou \u00b7 Works in Camp / Not used yet|Codex 2 (Lou's agent) / Owner: Lou \u00b7 Not in any space yet / Disconnected", `Agents ${size} ${mode}: Lou's`);
      expect(await wide(u) <= 1, `Agents ${size} ${mode} scrolls sideways`);
      await shot(u, `agents-${size}-${mode}`);
      await press(u, `[data-agent-row="${own.key}"]`);
      await until(u, `document.querySelector('#agent-page:not([hidden]) .agent-works-in')`, `the row did not open the agent's page at ${size}`);
      same(await text(u, '[data-agent-title]'), "Codex (Lou's agent)", `the manager's page ${size}`);
      const has = {};
      for (const [k, sel] of Object.entries({ reconnect: '[data-agent="reconnect"]', tick: '[data-agent-space]', off: '[data-agent="off"]', del: '[data-agent="delete"]', limits: '[data-agent-own-limits]' })) { if (k === 'limits') await until(u, `document.querySelector('[data-agent-own-limits]').getClientRects().length > 0`, 'no Limits for a manager'); has[k] = await seen(u, sel); }
      expect(!has.reconnect && !has.tick && has.off && has.del && has.limits, `the manager's page ${size} shows ${JSON.stringify(has)}`);
      same(await text(u, '[data-agent-owner]'), 'Owner: Lou', `the manager's page ${size}: the owner`);
      same(await text(u, '[data-agent-reconnect-hint]'), 'Only Lou can reconnect it.', `the manager's page ${size}: the line`);
      await shot(u, `manager-agent-${size}-${mode}`);
      await close(u, `Users and Agents ${size} ${mode}`);
    }

    // ---- Set up: who works in the space, and the switch. A set-up agent here is one of them, never among the people; one that is not here is nowhere ----
    await must(200, 'admin', 'PATCH', '/api/settings', { setupAgents: true });
    const builder = (await must(201, 'admin', 'POST', '/api/users', { agent: true, kind: 'setup', displayName: 'Builder' })).user;
    const idle = (await must(201, 'admin', 'POST', '/api/users', { agent: true, kind: 'setup', displayName: 'Idle' })).user;
    await add(camp.id, builder.key);
    const BUILDER = agentName({ displayName: 'Builder', kind: 'setup', madeBy: { key: 'x', name: (await must(200, 'admin', 'GET', '/api/me')).user.displayName } });
    for (const [size, mode] of [[1280, 'light'], [1280, 'dark'], [390, 'light'], [390, 'dark']]) {
      const s = await open(size, mode, 'admin', `${server.base}/?setup=${encodeURIComponent(camp.id)}#members`);
      await s.waitFor(`#setup-agents [data-agent="${own.key}"]`);
      expect(await s.eval(`!document.querySelector('[data-member="${claude.key}"], [data-member="${own.key}"], [data-member="${builder.key}"], [data-member="${idle.key}"]') && Boolean(document.querySelector('[data-member="${mia.key}"]'))`), `Set up ${size} ${mode}: an agent is among the members`);
      expect(!(await text(s, '#setup-members')).includes('agent'), `Set up ${size} ${mode}: the people list names an agent`);
      same(await s.eval(`[...document.querySelectorAll('#setup-agents strong')].map((e) => e.textContent).sort().join('|')`), `${BUILDER}|Claude (Mia's agent)|Codex (Lou's agent)`, `Set up ${size} ${mode}: who works here`);
      await s.eval(`document.querySelector('[data-section="agents"]').scrollIntoView({ block: 'center' })`);
      expect(await wide(s) <= 1, `Set up ${size} ${mode} scrolls sideways`);
      await shot(s, `setup-agents-${size}-${mode}`);
      if (size === 1280 && mode === 'light') {
        // The switch waits for Save; saving it with a change to the members keeps the agents' places.
        await press(s, '#setup-agents-on');
        await press(s, `[data-member="${lou.key}"]`); await press(s, `[data-member="${lou.key}"]`); // off and on again: the list is worked out from the rows
        expect((await must(200, 'admin', 'GET', `/api/spaces/${camp.id}`)).space.agentsOff !== true, 'the switch did not wait for Save');
        await s.click('#setup-save');
        let after = null;
        for (let i = 0; i < 50 && !(after && after.agentsOff); i += 1) { await sleep(100); after = (await must(200, 'admin', 'GET', `/api/spaces/${camp.id}`)).space; }
        expect(after.agentsOff === true, 'Let agents work here off was not saved');
        expect(after.members.includes(own.key) && after.members.includes(claude.key) && after.members.includes(builder.key) && !after.members.includes(idle.key), 'saving took the agents out of the space');
      }
      await close(s, `Set up ${size} ${mode}`);
      if (size === 1280 && mode === 'light') {
        // Opened again: the two it stops say so, and the set-up agent, which it does not stop, doesn't.
        const o = await open(size, mode, 'admin', `${server.base}/?setup=${encodeURIComponent(camp.id)}#members`);
        await o.waitFor(`#setup-agents [data-agent="${builder.key}"]`);
        same(await o.eval(`[...document.querySelectorAll('#setup-agents [data-agent]')].map((r) => r.querySelector('strong').textContent + ':' + ((r.querySelector('.sdk-hint') || {}).textContent || '')).sort().join('|')`), `${BUILDER}:|Claude (Mia's agent):Off here for now|Codex (Lou's agent):Off here for now`, 'agents off here');
        await close(o, 'Set up, agents off here');
        await must(200, 'admin', 'PATCH', `/api/spaces/${camp.id}`, { agentsOff: false });
      }
    }
    {
      const s = await open(1280, 'light', 'admin', `${server.base}/?setup=${encodeURIComponent(camp.id)}#members`);
      await s.waitFor(`#setup-agents [data-agent="${own.key}"] button`);
      await press(s, `#setup-agents [data-agent="${own.key}"] button`);
      await s.waitFor('dialog[open]');
      expect((await text(s, 'dialog[open]')).includes('Only Lou can add it again.'), `Take off asks ${JSON.stringify(await text(s, 'dialog[open]'))}`);
      await shot(s, 'setup-take-off-1280-light');
      await s.click('dialog[open] [data-ok]');
      await until(s, `!document.querySelector('#setup-agents [data-agent="${own.key}"]')`, 'Take off left the agent in the list');
      const now = await membersOf(camp.id);
      expect(!now.includes(own.key) && now.includes(lou.key) && now.includes(builder.key), 'Take off did not take the agent, and only the agent, off');
      await close(s, 'Take off');
      // A moderator: the switch, on Layout, and the list of who works here from the space itself, without Take off.
      await must(200, 'admin', 'PATCH', `/api/users/${mia.key}/spaces/${camp.id}`, { permissions: { moderator: true } });
      const m = await open(1280, 'light', 'mia', `${server.base}/?setup=${encodeURIComponent(camp.id)}#layout`);
      await until(m, `document.querySelector('#setup-agents-on') && document.querySelector('#setup-agents-on').getClientRects().length > 0`, 'a moderator has no Let agents work here');
      await until(m, `document.querySelectorAll('#setup-agents [data-agent]').length > 0`, 'a moderator is not shown who works here');
      same(await m.eval(`[...document.querySelectorAll('#setup-agents strong')].map((e) => e.textContent).join('|')`), `${agentName({ displayName: 'Claude', onBehalfOf: { key: mia.key, name: 'Mia' } })}|${BUILDER}`, 'a moderator sees who works here');
      expect(await m.eval(`!document.querySelector('#setup-agents button')`), 'a moderator is offered Take off');
      await press(m, '#setup-agents-on');
      await shot(m, 'setup-moderator-1280-light');
      await m.click('#setup-save');
      let off = false;
      for (let i = 0; i < 50 && !off; i += 1) { await sleep(100); off = (await must(200, 'admin', 'GET', `/api/spaces/${camp.id}`)).space.agentsOff === true; }
      expect(off, "a moderator's switch was not saved");
      await close(m, 'Set up, a moderator');
      // The set-up agent's own Take off, an owner's: it says what ends, and nothing here offers it back.
      const b = await open(1280, 'light', 'admin', `${server.base}/?setup=${encodeURIComponent(camp.id)}#members`);
      await b.waitFor(`#setup-agents [data-agent="${builder.key}"] button`);
      await press(b, `#setup-agents [data-agent="${builder.key}"] button`);
      await b.waitFor('dialog[open]');
      expect((await text(b, 'dialog[open]')).includes("Without a place here it can't change this space, and it can't be added again."), `its Take off asks ${JSON.stringify(await text(b, 'dialog[open]'))}`);
      await shot(b, 'setup-take-off-setup-agent-1280-light');
      await b.click('dialog[open] [data-ok]');
      await until(b, `!document.querySelector('#setup-agents [data-agent="${builder.key}"]')`, 'Take off left the set-up agent in the list');
      expect(!(await membersOf(camp.id)).includes(builder.key) && await b.eval(`!document.querySelector('[data-member="${builder.key}"]')`), 'the set-up agent is still here, or offered back');
      await close(b, 'Take off, a set-up agent');
      await must(200, 'admin', 'PATCH', `/api/spaces/${camp.id}`, { agentsOff: false });
    }

    // ---- the space's Agents view, where a bell line about an ask opens: for a person with an agent, and not for one without ----
    const ned = (await must(201, 'admin', 'POST', '/api/users', { login: 'ned', displayName: 'Ned', role: 'member', password: PASSWORD })).user;
    await signIn('ned');
    await add(camp.id, ned.key);
    for (const [who, shows] of [['lou', true], ['ned', false]]) {
      const t = await open(1280, 'light', who, `${server.base}/?agents=${encodeURIComponent(camp.id)}`);
      if (shows) { await until(t, `document.querySelector('dialog.agent-review-sheet[open]')`, `the Agents view did not open for ${who}`); await shot(t, 'agents-view-member-1280-light'); }
      else { await sleep(4000); expect(!(await seen(t, 'dialog.agent-review-sheet')), 'the Agents view opened for a member with no agent'); }
      await close(t, `the Agents view, ${who}`);
    }

    // ---- someone else's Profile: no Connections, and what a new sign-in ends is said before it does ----
    {
      const t = await open(1280, 'light', 'admin', `${server.base}/profile/${lou.key}#signin`);
      await until(t, `document.getElementById('link-new').getClientRects().length > 0`, "Lou's Profile did not open");
      expect(await t.eval(`document.querySelector('#profile-tabs [data-tab="connections"]').hidden`), "Connections shows on someone else's Profile");
      const asks = async (sel, what) => {
        await press(t, sel);
        await until(t, `document.querySelector('dialog[open]')`, `${what} asked nothing`);
        expect((await text(t, 'dialog[open]')).includes('They are signed out everywhere. Their agents are disconnected too.'), `${what} asks ${JSON.stringify(await text(t, 'dialog[open]'))}`);
      };
      const no = async () => { await t.click('dialog[open] .sdk-dialog-foot .btn:not([data-ok])'); await until(t, `!document.querySelector('dialog[open]')`, 'the question did not close'); };
      await asks('#link-new', 'a first link'); await no();
      await must(200, 'admin', 'POST', `/api/users/${lou.key}/link`);
      await t.eval('location.reload()'); await sleep(600);
      await until(t, `document.getElementById('link-off') && document.getElementById('link-off').getClientRects().length > 0`, 'the link did not show');
      await asks('#link-new', 'Regenerate'); await shot(t, 'profile-regenerate-1280-light'); await no();
      await asks('#link-off', 'Turn off'); await no();
      await t.eval(`document.querySelector('#profile-tabs [data-tab="account"]').click()`);
      await asks('#account-clear-password', 'Remove password'); await no();
      await put(t, '#e-password', 'another-pass-1234');
      await asks('#account-save', 'a new password'); await no();
      expect((await call('__none', 'POST', '/api/login', { login: 'lou', password: PASSWORD })).status === 200, 'Cancel still changed the password');
      await close(t, "someone else's Profile");
    }
    // Delete, by its person: the page goes back to the list.
    {
      await signIn('lou'); // the new link signed Lou out
      const t = await profile(1280, 'light', 'lou', `#connections&agent=${own.key}`);
      await press(t, '[data-agent="delete"]');
      await t.waitFor('dialog[open]');
      await put(t, 'dialog[open] input', 'Codex');
      await t.click('dialog[open] [data-ok]');
      await until(t, `!document.getElementById('agents-main').hidden && !document.querySelector('[data-agent-row="${own.key}"]') && document.querySelectorAll('#own-agents .sdk-row').length === 1`, 'Delete did not go back to the list without it');
      expect((await call('lou', 'GET', `/api/users/${own.key}`)).status === 404, 'the agent was not deleted');
      await close(t, 'Delete');
    }
    // Agents off here: an owner's Connections says so and where to turn them on, a member has none, and Set up has no agents part where
    // there is nothing to see.
    await must(200, 'admin', 'PATCH', '/api/settings', { agents: false });
    {
      const t = await open(1280, 'light', 'admin', `${server.base}/profile#connections`);
      await until(t, `document.getElementById('f-name').textContent !== ''`, 'Profile did not load');
      await t.settle(); await sleep(600);
      const shown = (tab) => tab.eval(`[...document.getElementById('agents-main').children].filter((e) => e.getClientRects().length).map((e) => e.textContent.trim()).join('|')`);
      same(await shown(t), `Connect your AI|Agents are off for ${await text(t, '[data-brand="environmentName"]')}. Turn them on in Manage, Agents.`, "an owner's Connections while agents are off");
      same(await t.eval(`document.querySelector('#own-agents-off a').getAttribute('href')`), '/admin#agents', 'where agents are turned on');
      for (const [size, mode] of [[1280, 'dark'], [390, 'light'], [390, 'dark'], [1280, 'light']]) { const o = await open(size, mode, 'admin', `${server.base}/profile#connections&add`); await until(o, `!document.getElementById('agents-main').hidden`, 'Connections did not open for an owner while agents are off'); await o.settle(); same(await o.eval('location.hash'), '#connections&add', 'the address'); expect(!(await seen(o, '#agent-add')) && await wide(o) <= 1, `Add agent shows while agents are off, or the page scrolls sideways at ${size}`); await shot(o, `connections-off-${size}-${mode}`); await close(o, 'agents off, pictures'); }
      await close(t, 'agents off');
      const z = await open(1280, 'light', 'mia', `${server.base}/profile#connections`);
      await until(z, `document.getElementById('f-name').textContent !== ''`, 'Profile did not load for a member');
      await z.settle(); await sleep(600);
      expect(await z.eval(`document.querySelector('#profile-tabs [data-tab="connections"]').hidden`), 'a member sees Connections while agents are off');
      await close(z, 'agents off, a member');
      const s = await open(1280, 'light', 'admin', `${server.base}/?setup=${encodeURIComponent((await must(200, 'admin', 'POST', '/api/spaces', { name: 'Bare', description: '', members: [] })).space.id)}#members`);
      await s.waitFor(`[data-member="${mia.key}"]`); await sleep(600);
      expect(!(await seen(s, '[data-section="agents"]')), 'Set up offers agents while they are off here');
      await close(s, 'Set up, agents off');
    }
    await stopServer(server); server = null;
    server = await startServer(fs.mkdtempSync(path.join(dir, 'plain-')), await freePort(), 'first', { AGENT_TOKENS: '' });
    await signIn('admin');
    await must(201, 'admin', 'POST', '/api/users', { login: 'zoe', displayName: 'Zoe', role: 'member', password: PASSWORD });
    await signIn('zoe');
    {
      const t = await open(1280, 'light', 'zoe', `${server.base}/profile`);
      // Off on the server: nothing an owner could turn on either.
      const o = await open(1280, 'light', 'admin', `${server.base}/profile#connections`);
      await until(o, `document.getElementById('f-name').textContent !== ''`, 'Profile did not load for the admin without agents');
      await o.settle(); await sleep(600);
      expect(await o.eval(`document.querySelector('#profile-tabs [data-tab="connections"]').hidden`), 'an owner sees Connections on a server without agents');
      await close(o, 'no agents on the server, an owner');
      await until(t, `document.getElementById('f-name').textContent === 'Zoe'`, 'Profile did not load without agents');
      await t.settle(); await sleep(600);
      expect(await t.eval(`document.querySelector('#profile-tabs [data-tab="connections"]').hidden`), 'a member sees Connections on a server without agents');
      await close(t, 'no agents on the server');
    }
  } catch (err) {
    for (const f of failures) console.error('check-agent-owners-pages: ' + f);
    throw err;
  } finally {
    if (browser) await stopBrowser(browser.child, browser.dir);
    await stopServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures.length) { for (const f of failures) console.error('check-agent-owners-pages: ' + f); return 1; }
  say('ok');
  return 0;
}
process.exitCode = await main();
