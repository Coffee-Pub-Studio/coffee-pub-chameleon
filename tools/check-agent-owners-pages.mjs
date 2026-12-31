#!/usr/bin/env node
/*
 * check-agent-owners-pages.mjs -- an agent belongs to a person, as the pages show it (documentation/plans/plan-agent-owners.md, steps 3
 * and 4), live in headless Chromium against a throwaway server (AGENT_TOKENS, 4 agents a person an hour):
 *   - the pages' one helper (public/agent-name.js) says the label as the server does, for an ordinary agent, a set-up agent and one
 *     nothing is known of; no other page writes "(agent)" of its own;
 *   - the approval page as a member: Connect as lists only their own agents by label; "Shows as" is the name as it will read, follows
 *     the typing, counts to the next free number, and is what the server then stores; a space that refuses agents can't be ticked and
 *     says why; a refused name and the hourly limit show the server's sentence, and the form stays usable;
 *   - Chat's chip says whose agent it is, by the name the person has now; a reply quotes the agent by its label; a long name neither
 *     widens the page nor pushes the time out;
 *   - Set up's member row and Manage's Users row read the label; New link says the person's agents are disconnected too.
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
import { agentMark, agentName, numberedAgentName } from '../public/agent-name.js';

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

// --- the helper, and that it is the only one ---
const thomas = { key: 'p1', name: 'Thomas' };
same(agentName({ displayName: 'Claude', onBehalfOf: thomas }), "Claude (Thomas's agent)", 'an ordinary agent');
same(agentName({ displayName: 'Claude', onBehalfOf: { key: 'p2', name: 'James' } }), "Claude (James's agent)", 'a person whose name ends in s');
same(agentName({ displayName: 'Claude', kind: 'setup' }), 'Claude (set-up agent)', 'a set-up agent');
same(agentName({ displayName: 'Claude' }), 'Claude (agent)', 'an agent with no person known');
same(agentMark({ onBehalfOf: thomas }), "Thomas's agent", 'the mark alone');
same(numberedAgentName('Claude', []), 'Claude', 'a free name');
same(numberedAgentName('claude', ['Claude']), 'claude 2', 'a taken name');
same(numberedAgentName('Claude', ['Claude', 'Claude 2']), 'Claude 3', 'a name taken twice');
same(numberedAgentName('Claude 2', ['Claude 2']), 'Claude 3', 'a taken numbered name');
expect(numberedAgentName('x'.repeat(40), ['x'.repeat(40)]).length === 40, 'a numbered long name is over 40 characters');
for (const f of fs.readdirSync(path.join(ROOT, 'public')).filter((n) => n.endsWith('.js') && n !== 'agent-name.js')) {
  const code = fs.readFileSync(path.join(ROOT, 'public', f), 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  expect(!/ \(agent\)/.test(code), `public/${f} writes "(agent)" itself instead of agentName`);
}

async function main() {
  const bin = findBrowser();
  if (!bin) { say('the live half SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; no page was opened.'); return failures.length ? 1 : 0; }
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-owners-pages-'));
  let server = null; let browser = null;
  try {
    server = await startServer(dir, await freePort(), 'first', { AGENT_TOKENS: 'true', AGENTS_MADE_PER_HOUR: String(LIMIT) });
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
    const camp = (await must(200, 'admin', 'POST', '/api/spaces', { name: 'Camp', description: '', members: [mia.key, claude.key] })).space;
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
      same(await tab.eval(`document.getElementById('connect-name').value`), 'Claude', `${at}: the name box`);
      same(await text(tab, '#connect-shows'), "Shows as Claude 2 (Mia's agent).", `${at}: the line under the name`);
      const spaces = await tab.eval(`[...document.querySelectorAll('#connect-spaces .sdk-choice-row')].map((r) => ({ name: r.querySelector('.sdk-choice-label').textContent, off: r.querySelector('input').disabled, on: r.querySelector('input').checked, why: (r.querySelector('.sdk-choice-desc') || {}).textContent || '' }))`);
      expect(JSON.stringify(spaces.sort((a, b) => a.name.localeCompare(b.name))) === JSON.stringify([{ name: 'Camp', off: false, on: false, why: '' }, { name: 'Quiet', off: true, on: false, why: 'Agents are off in Quiet.' }]), `${at}: Works in lists ${JSON.stringify(spaces)}`);
      expect(await wide(tab) <= 1, `${at}: the page scrolls sideways`);
      await shot(tab, `connect-owners-${size}-${mode}`);
      if (size === 1280 && mode === 'light') {
        await type(tab, 'ChatGPT');
        same(await text(tab, '#connect-shows'), "Shows as ChatGPT (Mia's agent).", 'the line while typing');
        await type(tab, '');
        same(await text(tab, '#connect-shows'), "Shows as Claude 2 (Mia's agent).", 'the line with an empty box');
        await tab.eval(`(() => { const s = document.getElementById('connect-agent'); s.value = ${JSON.stringify(claude.key)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
        expect(await tab.eval(`document.getElementById('connect-shows').getClientRects().length`) === 0, 'an existing agent still shows the "Shows as" line');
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
      await press(tab, '#connect-allow');
      expect(await waitText(tab, '#connect-error', 'You have made as many agents as you may this hour. Try again later.'), `the hourly limit at ${size} says ${JSON.stringify(await text(tab, '#connect-error'))}`);
      expect(!(await tab.eval(`document.getElementById('connect-allow').disabled`)), `after the hourly limit Allow stays off at ${size}`);
      await tab.eval(`document.getElementById('connect-error').scrollIntoView({ block: 'end' })`);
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
          same(await tab.eval(`document.getElementById('chat-input').value`), "> Claude (Mia's agent): I put the tent on the list.\n", 'a reply to an agent');
        }
        await close(tab, at);
      }
    }
    await must(200, 'admin', 'PATCH', `/api/users/${mia.key}`, { displayName: 'Mia' });

    // ---- Set up's members, Manage's Users and New link ----
    for (const [size, mode] of [[1280, 'light'], [1280, 'dark'], [390, 'light'], [390, 'dark']]) {
      const s = await open(size, mode, 'admin', `${server.base}/?setup=${encodeURIComponent(camp.id)}#members`);
      await s.waitFor(`[data-member="${claude.key}"]`);
      same(await s.eval(`document.querySelector('[data-member="${claude.key}"]').closest('label').querySelector('.sdk-choice-label').textContent`), "Claude (Mia's agent)", `Set up ${size} ${mode}: the member row`);
      await s.eval(`document.querySelector('[data-member="${claude.key}"]').scrollIntoView({ block: 'center' })`);
      expect(await wide(s) <= 1, `Set up ${size} ${mode} scrolls sideways`);
      await shot(s, `setup-members-owners-${size}-${mode}`);
      await close(s, `Set up ${size} ${mode}`);
      const u = await open(size, mode, 'admin', `${server.base}/admin#users`);
      await u.waitFor(`[data-key="${claude.key}"] [data-name]:not(:empty)`);
      await waitForPage(u, `document.querySelector('[data-key="${mia.key}"] [data-action="link"]').getClientRects().length > 0`, { what: 'the Users list to show' }); // the page opens on the address once it has loaded
      await u.settle();
      same(await text(u, `[data-key="${claude.key}"] [data-name]`), "Claude (Mia's agent)", `Users ${size} ${mode}: the agent's row`);
      await shot(u, `users-owners-${size}-${mode}`);
      await press(u, `[data-key="${mia.key}"] [data-action="link"]`);
      await u.waitFor('dialog[open]');
      expect((await text(u, 'dialog[open]')).includes('Any link they had stops working, and they are signed out everywhere. Their agents are disconnected too.'), `New link ${size} ${mode} asks ${JSON.stringify(await text(u, 'dialog[open]'))}`);
      await shot(u, `new-link-${size}-${mode}`);
      await close(u, `Users ${size} ${mode}`);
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
