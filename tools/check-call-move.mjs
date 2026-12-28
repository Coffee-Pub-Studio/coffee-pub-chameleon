#!/usr/bin/env node
// check-call-move.mjs: a person on a call who moves to another space themselves is asked what happens to the call
// (plan-call-on-move.md, phase 1; GitHub #1929; Thomas, 2026-12-27: "Ask each time", and "Arrive muted" when they were muted).
// Measured in the running product: headless Chromium, the screenshot seed, the call's client library replaced by
// tools/shots-livekit-stub.mjs and a silent microphone given to the page (no call service, so sound is not measured).
// At 1280 and 390: off a call, no question; on one, the title, the message, the three answers and focus on Stay here; Stay here, Escape
// and the close button keep the space, the call and an open page; Leave the call arrives off the call where Join on entry is on; Join
// arrives on the new call, with the microphone as it was, on or muted; a refused join stays on the old call and says why; "Start a
// call there" with nobody on it; no third choice for a person who may not join there; an object, a Set up and a request in another
// space ask; Home, Profile and coming back ask nothing; a pull and a private conversation move the call and ask nothing, muted staying muted.
// SHOT_DIR=<dir> also saves the question's pictures, light and dark. Usage: node tools/check-call-move.mjs. With no Chromium it says
// SKIPPED and exits 0 (a skip, never a pass).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findBrowser, launch, freePort, stopServer, bootSeeded, Tab, sleep, driveScreen } from './shots.mjs';
import { waitForPage } from './lib/page-wait.mjs';

const say = (...a) => console.log('check-call-move:', ...a);
const failures = [];
const DIALOG = 'dialog.sdk-dialog-confirm[open]';
const FRAME = `document.getElementById('page-overlay-frame')`;
const REFUSED = "This environment's plan allows 1 call at once; one is running in Lisbon.";
// Before the page's own scripts: a silent microphone, a mark that a reload loses, the joins asked of the server, and a refusal or a
// changed permission when the check asks for one.
const PRELUDE = `
  window.__joins = []; window.__refuse = '';
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { window.__micOpened = (window.__micOpened || 0) + 1; const c = new AudioContext(); return c.createMediaStreamDestination().stream; };
  const real = window.fetch;
  window.fetch = async (url, o) => {
    if (String(url).endsWith('/api/call/join')) {
      window.__joins.push(JSON.parse(o.body).space);
      if (window.__refuse) return new Response(JSON.stringify({ error: window.__refuse }), { status: 403, headers: { 'content-type': 'application/json' } });
    }
    const r = await real(url, o);
    const barred = sessionStorage.getItem('barred');
    if (!barred || !String(url).endsWith('/api/me')) return r;
    const body = await r.json();
    body.user.spaces = { ...body.user.spaces, [barred]: { effective: { ...body.user.permissions, conference: false } } };
    return new Response(JSON.stringify(body), { status: r.status, headers: { 'content-type': 'application/json' } });
  };`;
const STATE = `(() => { const c = window.shotsCall; const on = Boolean(document.getElementById('hangup')?.classList.contains('danger')) && document.querySelectorAll('.tile').length > 0; return {
  space: sessionStorage.getItem('app.space') || '',
  on, call: on ? c.grant : '', mic: on ? (c.localParticipant.isMicrophoneEnabled ? 'on' : 'off') : '',
  away: Boolean(document.getElementById('away-toggle')?.classList.contains('off')),
  asking: Boolean(document.querySelector('${DIALOG}')),
}; })()`;

async function pageOn(browser, S, { size, mode = 'light', as = 'admin', space = '{trip}', call = true, barred = '', mic = 'on' }) {
  const tab = new Tab(browser.cdp, S.ctx);
  await tab.open(size, mode, true);
  await tab.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `${barred ? `try { sessionStorage.setItem('barred', ${JSON.stringify(barred)}); } catch {}` : ''}${PRELUDE}` }, tab.sid);
  const settle = tab.settle.bind(tab); tab.settle = () => Promise.race([settle(), sleep(3000)]);
  await driveScreen(tab, { id: 'move', as, url: `/#join=${space}`, wait: '[data-layout-tab][aria-label^="Working view,"]', call, steps: call ? [{ click: '#join-call' }] : [] }, S.base, S.cookies, S.ctx);
  if (call) await waitForPage(tab, `${STATE}.on && ${STATE}.mic === '${mic}'`, { what: `the call, with the microphone ${mic}` });
  await tab.eval('window.__moved = 1');
  return tab;
}

function hands(tab, S, size, label) {
  const inSpace = `document.body.classList.contains('in-space')`;
  const check = (ok, what) => { if (!ok) throw new Error(`${label}: ${what}`); };
  const h = {
    check,
    state: () => tab.eval(STATE),
    // The page's own events, as the left column, the bell, a card's Set up and an invitation send them.
    enter: (id, more = {}) => tab.eval(`(document.dispatchEvent(new CustomEvent('app:enter-space', { detail: ${JSON.stringify({ id, ...more })}, cancelable: true })), 0)`),
    asking: async (what) => { await waitForPage(tab, `Boolean(document.querySelector('${DIALOG}'))`, { what: `${label}: the question (${what})`, timeoutMs: 8000 }); return tab.eval(`(() => { const d = document.querySelector('${DIALOG}'); return { title: d.querySelector('.sdk-dialog-title').textContent, text: d.querySelector('.sdk-dialog-body').innerText.trim(), buttons: [...d.querySelectorAll('.sdk-dialog-foot button')].map((b) => b.textContent), focus: document.activeElement?.textContent }; })()`); },
    press: (text) => tab.click(`${DIALOG} button`, text),
    gone: (what) => waitForPage(tab, `!document.querySelector('${DIALOG}')`, { what: `${label}: the question to close (${what})`, timeoutMs: 8000 }),
    // Nothing moved: the same space, the same call.
    kept: async (what, mic = 'on') => { await sleep(500); const s = await h.state(); check(s.on && !s.asking && s.call === h.home && s.mic === mic && await tab.eval(`window.__moved === 1`), `${what}: should still be on the first call, microphone ${mic}: ${JSON.stringify(s)}`); },
    arrived: async (id, want, what) => {
      const word = await waitForPage(tab, `${inSpace} && sessionStorage.getItem('app.space') === ${JSON.stringify(id)}`, { soft: true, timeoutMs: 12000 });
      check(word, `${what}: never arrived: ${JSON.stringify(await h.state())}`);
      const fits = (s) => s.on === want.on && (!want.on || (s.call !== h.home && s.call !== '' && s.mic === want.mic));
      if (want.on) await waitForPage(tab, async () => fits(await h.state()), { soft: true, timeoutMs: 8000 });
      else await sleep(1500); // a join on entry that must not come
      await sleep(300);
      const s = await h.state();
      check(fits(s) && !s.asking && await tab.eval(`window.__moved === 1`), `${what}: arrived as ${JSON.stringify(s)}, wanted ${JSON.stringify(want)}`);
    },
    // Home over the space and back to a fresh start on the first call.
    again: async () => {
      if ((await h.state()).on) { await tab.eval(`(document.getElementById('hangup').click(), 0)`); await waitForPage(tab, `!${STATE}.on`, { what: 'the call to end' }); }
      await h.enter(S.ctx.trip);
      await waitForPage(tab, `${inSpace} && sessionStorage.getItem('app.space') === ${JSON.stringify(S.ctx.trip)} && document.querySelector('#join-call')?.getClientRects().length > 0`, { what: `${label}: back in the first space` });
      await sleep(500);
      await tab.eval(`(document.getElementById('join-call').click(), 0)`);
      await waitForPage(tab, `${STATE}.on && ${STATE}.mic === 'on'`, { what: `${label}: on the first call again` });
      h.home = (await h.state()).call;
    },
    mute: async () => { await tab.eval(`(document.getElementById('mic').click(), 0)`); await waitForPage(tab, `${STATE}.mic === 'off'`, { what: `${label}: muted` }); },
    shot: async (name) => {
      if (!process.env.SHOT_DIR) return;
      fs.mkdirSync(process.env.SHOT_DIR, { recursive: true });
      await sleep(400);
      const shot = await tab.cdp.send('Page.captureScreenshot', { format: 'png' }, tab.sid);
      fs.writeFileSync(path.join(process.env.SHOT_DIR, `callmove-built-${name}.png`), Buffer.from(shot.data, 'base64'));
    },
  };
  return h;
}

async function run(browser, S, size) {
  const other = S.ctx.second;
  const seen = (q) => JSON.stringify([q.title, q.text, q.buttons, q.focus]);
  const wants = (offer) => JSON.stringify(['Move to Kyoto in spring?', `You're on the call in ${S.tripName}.`, ['Stay here', 'Leave the call', ...(offer ? [offer] : [])], 'Stay here']);
  let mia = null; let tab = null;
  const guard = async (label, what) => { try { await what(); say(size, label, 'ok'); } catch (err) { failures.push(`${size}, ${label}: ${err.message}`); say(size, label, 'FAILED', err.message); } };
  const nobodyThere = () => waitForPage({ eval: async () => { const p = await S.api('GET', '/api/presence'); return !p.users.some((u) => u.space === other && u.inCall); } }, 'true', { what: 'the other call to be empty' });
  try {
    await nobodyThere();
    await guard('off a call', async () => {
      tab = await pageOn(browser, S, { size, call: false });
      const h = hands(tab, S, size, 'off a call');
      await tab.mouse('mousePressed', 2, 2); await tab.mouse('mouseReleased', 2, 2); // a browser joins on entry only after a press
      await h.enter(other); await h.arrived(other, { on: true, mic: 'off' }, 'moving off a call (Join on entry joins, as before)');
      await tab.close(); tab = null;
    });
    tab = await pageOn(browser, S, { size });
    const h = hands(tab, S, size, 'on a call');
    h.home = (await h.state()).call;
    const ask = async (offer, what, go = () => h.enter(other)) => { await go(); const q = await h.asking(what); h.check(seen(q) === wants(offer), `${what}: it reads ${seen(q)}, wanted ${wants(offer)}`); };

    await guard('nobody there: Start a call there; Stay here, Escape and the close button', async () => {
      await ask('Start a call there', 'nobody on the call there'); await h.shot(`start-${size}-light`);
      const f = await tab.eval(`JSON.stringify([...document.querySelectorAll('${DIALOG} .sdk-dialog-foot button')].map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.width), Math.round(r.height)]; }))`).then(JSON.parse);
      if (size <= 640) h.check(f[0][0] < f[1][0] && f[1][0] < f[2][0] && f.every(([, w, t]) => t >= 44 && w === f[0][1] && w > 250), `a phone stacks the answers, 44px high: ${JSON.stringify(f)}`);
      await h.press('Stay here'); await h.gone('Stay here'); await h.kept('Stay here');
      await ask('Start a call there', 'asked again: nothing is remembered'); await tab.key('Escape'); await h.gone('Escape'); await h.kept('Escape');
      await ask('Start a call there', 'a third time'); await tab.click(`${DIALOG} .sdk-dialog-close`); await h.gone('the close button'); await h.kept('the close button');
      h.check(await tab.eval(`window.__joins.length === 1`), 'asking is not joining: no other call was asked of the server');
    });
    await guard('Home, Profile and coming back ask nothing; Stay here keeps an open page', async () => {
      await tab.eval(`(document.querySelector('.brand-home').click(), 0)`);
      await waitForPage(tab, `!document.body.classList.contains('in-space')`, { what: 'Home' }); await sleep(400);
      h.check(!(await h.state()).asking && (await h.state()).on, 'Home asked, or ended the call');
      await ask('Start a call there', 'a card on Home', () => tab.eval(`(document.querySelector('.space-choice[data-space="${other}"] a.sdk-open[data-go]').click(), 0)`));
      await h.press('Stay here'); await h.gone('a card');
      h.check(await tab.eval(`!document.body.classList.contains('in-space')`) && (await h.state()).on, 'Stay here on Home leaves Home and the call');
      await h.enter(S.ctx.trip, { action: 'back' });
      await waitForPage(tab, `document.body.classList.contains('in-space') && !${STATE}.away && ${STATE}.mic === 'on'`, { what: 'back in the space with no question' });
      await tab.eval(`(document.dispatchEvent(new CustomEvent('app:open-profile', { cancelable: true })), 0)`);
      await waitForPage(tab, `!${FRAME}.hidden && ${FRAME}.contentDocument?.readyState === 'complete'`, { what: 'Profile' });
      h.check(!(await h.state()).asking && (await h.state()).on, 'Profile asked, or ended the call');
      await ask('Start a call there', 'a space picked from Profile');
      await h.press('Stay here'); await h.gone('from Profile');
      h.check(await tab.eval(`!${FRAME}.hidden`) && (await h.state()).away, 'Stay here leaves Profile open, and me Away');
      await tab.eval('(window.closeProfileOverlay(), 0)');
      await waitForPage(tab, `!${STATE}.away && ${STATE}.mic === 'on'`, { what: 'Profile closed' });
      await h.kept('after Profile');
    });
    await guard('an object, a Set up, a request and an agent\'s ask in another space', async () => {
      await tab.eval(`(import('/dashboard.js').then((m) => m.openRef({ module: 'todo', kind: 'task', id: 'x', scope: 'space', space: '${other}' })), 0)`);
      await h.asking('an object'); await h.press('Stay here'); await h.gone('an object'); await h.kept('an object');
      await h.enter(other, { action: 'setup', tab: '#members' });
      await h.asking('a request in the bell'); await h.press('Stay here'); await h.gone('a request'); await h.kept('a request');
      h.check(await tab.eval(`!document.body.classList.contains('setting-up')`), 'Stay here must not open Set up');
      await tab.eval(`(document.dispatchEvent(new CustomEvent('app:open-agent-review', { detail: { space: '${other}', ask: '' }, cancelable: true })), 0)`);
      await h.asking('an agent\'s ask'); await h.press('Stay here'); await h.gone('an agent\'s ask'); await h.kept('an agent\'s ask');
    });
    await guard('Leave the call, where Join on entry is on', async () => {
      await ask('Start a call there', 'before leaving'); await h.press('Leave the call'); await h.arrived(other, { on: false }, 'Leave the call');
      await h.again();
    });
    await guard('Start a call there', async () => {
      await ask('Start a call there', 'before starting'); await h.press('Start a call there'); await h.arrived(other, { on: true, mic: 'on' }, 'Start a call there');
      await h.again();
    });

    mia = await pageOn(browser, S, { size: 1280, as: 'mia', space: '{second}', mic: 'off' }); // she joins as Join on entry does, muted

    await waitForPage(tab, `fetch('/api/presence').then((r) => r.json()).then((p) => p.users.some((u) => u.space === '${other}' && u.inCall))`, { what: 'the first page to read somebody on the other call' });
    await sleep(5500); // the page reads presence every 5 s
    await guard('a refused join', async () => {
      await tab.eval(`(window.__refuse = ${JSON.stringify(REFUSED)}, window.__joins = [], 0)`);
      await ask('Join the call there', 'somebody on it'); await h.shot(`join-${size}-light`);
      await h.press('Join the call there');
      await waitForPage(tab, `Boolean(document.querySelector('${DIALOG} [role="alert"]')?.textContent)`, { what: 'the reason' });
      const q = await h.asking('refused');
      h.check(q.text.includes(REFUSED), `the server's sentence is not in the dialog: ${JSON.stringify(q)}`);
      const s = await h.state(); h.check(s.on && s.call === h.home && s.mic === 'on', `refused, still on the old call: ${JSON.stringify(s)}`);
      h.check(await tab.eval(`JSON.stringify(window.__joins) === JSON.stringify(['${other}'])`), 'the new call was asked for once');
      await h.shot(`refused-${size}-light`);
      await tab.eval(`(window.__refuse = '', 0)`);
      await h.press('Stay here'); await h.gone('refused'); await h.kept('refused');
    });
    await guard('Join the call there, with the microphone on, then muted', async () => {
      await ask('Join the call there', 'unmuted'); await h.press('Join the call there'); await h.arrived(other, { on: true, mic: 'on' }, 'Join, unmuted'); await h.shot(`arrived-${size}-light`);
      await h.again(); await h.mute();
      await tab.eval('(window.__micOpened = 0, 0)');
      await ask('Join the call there', 'muted'); await h.press('Join the call there'); await h.arrived(other, { on: true, mic: 'off' }, 'Join, muted');
      h.check(await tab.eval('window.__micOpened === 0'), 'muted, the microphone is not opened on the way in');
      await tab.eval(`(document.getElementById('mic').click(), 0)`);
      await waitForPage(tab, `${STATE}.mic === 'on'`, { what: 'the microphone to come on when pressed' });
      await h.again();
    });
    // #2055: moved to open an object, then Join: on a phone the object's module stays showing and the call still joins; wide, the call shows as before.
    await guard('Join the call there after moving to open an object: a phone keeps the object showing', async () => {
      const openObject = () => tab.eval(`(import('/dashboard.js').then((m) => m.openRef({ module: 'todo', kind: 'task', id: 'x', scope: 'space', space: '${other}' })), 0)`);
      await ask('Join the call there', 'an object, then Join', openObject); await h.press('Join the call there');
      await h.arrived(other, { on: true, mic: 'on' }, 'Join after an object');
      await sleep(1500);
      const shown = await tab.eval(`document.querySelector('.sdk-tabbar-tab[aria-current="page"]')?.textContent || ''`);
      if (size <= 640) h.check(/to-?do/i.test(shown), `on a phone the object's module should stay showing after Join; the tab showing is ${JSON.stringify(shown)}`);
      else h.check(!/to-?do/i.test(shown), `wide, the call shows after Join; the tab showing is ${JSON.stringify(shown)}`);
      await h.again();
    });
    await guard('a private conversation of my own asks nothing and keeps the call, muted staying muted', async () => {
      const start = `fetch('/api/asides/invite', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ to: '${S.ctx.mia}' }) }).then((r) => r.json()).then((a) => { document.dispatchEvent(new CustomEvent('app:invite-accept', { detail: { spaceId: a.aside.id }, cancelable: true })); return a.aside.id; })`;
      await h.mute();
      await tab.eval(start);
      await waitForPage(tab, async () => { const s = await h.state(); h.check(!s.asking, 'a private conversation asked'); return s.on && s.call !== h.home; }, { what: 'on the private conversation\'s call', timeoutMs: 12000 });
      await sleep(500); h.check((await h.state()).mic === 'off', 'muted, a private conversation opened the microphone');
      await h.enter(S.ctx.trip); await h.asking('out of a private conversation');
      const q = await h.asking('its words'); h.check(q.text === "You're on the call in a private conversation.", `from a private conversation it reads ${JSON.stringify(q.text)}`);
      await h.press('Leave the call'); await waitForPage(tab, `sessionStorage.getItem('app.space') === '${S.ctx.trip}' && document.body.classList.contains('in-space')`, { what: 'back in the first space' });
      await h.again();
    });
    await tab.close(); tab = null;
    await guard('dark pictures', async () => {
      if (!process.env.SHOT_DIR) return;
      tab = await pageOn(browser, S, { size, mode: 'dark' });
      const d = hands(tab, S, size, 'dark'); d.home = (await d.state()).call;
      await tab.eval(`(window.__refuse = ${JSON.stringify(REFUSED)}, 0)`);
      await d.enter(other); await d.asking('dark'); await d.shot(`join-${size}-dark`);
      await d.press('Join the call there'); await waitForPage(tab, `Boolean(document.querySelector('${DIALOG} [role="alert"]')?.textContent)`, { what: 'the reason' }); await d.shot(`refused-${size}-dark`);
      await d.press('Stay here'); await mia.close(); mia = null; await nobodyThere(); await sleep(6000);
      await d.enter(other); await d.asking('dark, nobody there'); await d.shot(`start-${size}-dark`);
      await tab.close(); tab = null;
    });
    if (mia) { await mia.close(); mia = null; }
    await guard('a pull asks nothing and keeps the call, muted staying muted', async () => {
      const puller = await pageOn(browser, S, { size: 1280 });
      try {
        tab = await pageOn(browser, S, { size, as: 'mia' });
        const p = hands(tab, S, size, 'pulled'); p.home = (await p.state()).call;
        await p.mute();
        const status = await puller.eval(`fetch('/api/asides', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ with: ['${S.ctx.mia}'], private: false }) }).then((r) => r.status)`);
        p.check(status === 200, `the pull was refused (${status})`);
        await waitForPage(tab, async () => { const s = await p.state(); p.check(!s.asking, 'a pull asked'); return s.on && s.call !== p.home; }, { what: 'on the aside\'s call after a pull', timeoutMs: 12000 });
        await sleep(500); p.check((await p.state()).mic === 'off', 'muted, a pull opened the microphone');
      } finally { await puller.close(); if (tab) await tab.close(); tab = null; }
    });
    await guard('a person who may not join the call there', async () => {
      tab = await pageOn(browser, S, { size, as: 'mia', barred: other });
      const b = hands(tab, S, size, 'barred'); b.home = (await b.state()).call;
      await b.enter(other); const q = await b.asking('barred'); b.check(seen(q) === wants(''), `it reads ${seen(q)}, wanted ${wants('')}`);
      await b.shot(`nojoin-${size}-light`);
      await b.press('Leave the call'); await b.arrived(other, { on: false }, 'Leave, where they may not join');
    });
  } catch (err) { failures.push(`${size}: ${err.message}`); } finally { for (const t of [tab, mia]) if (t) await t.close().catch(() => {}); }
}

async function main() {
  const bin = findBrowser();
  if (!bin) { say('SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return 0; }
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'call-move-data-'));
  let server = null; let browser = null;
  try {
    const boot = await bootSeeded('travel', dataDir, await freePort());
    server = boot.server;
    const S = { base: server.base, ctx: boot.ctx, cookies: boot.cookies };
    const cookie = boot.cookies.admin.map((c) => `${c.name}=${c.value}`).join('; ');
    const api = async (method, url, body) => { const r = await fetch(S.base + url, { method, headers: { cookie, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); if (!r.ok) throw new Error(`${method} ${url}: ${r.status}`); return r.json(); };
    S.api = api;
    S.tripName = (await api('GET', `/api/spaces/${S.ctx.trip}`)).space.name;
    await api('PATCH', `/api/spaces/${S.ctx.second}`, { call: { joinOnEntry: true } });
    browser = await launch(bin);
    for (const size of [1280, 390]) await run(browser, S, size);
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
