#!/usr/bin/env node
// check-call-move.mjs: a person on a call who moves to another space themselves is asked what happens to the call
// (plan-call-on-move.md, phase 1; GitHub #1929; Thomas, 2026-12-27: "Ask each time", and "Arrive muted" when they were muted).
// Measured in the running product: headless Chromium, the screenshot seed, the call's client library replaced by
// tools/shots-livekit-stub.mjs and a silent microphone given to the page (no call service, so sound is not measured).
// At 1280 and 390: off a call, no question; on one, the title, the message, the four answers and focus on Stay here; Stay here, Escape
// and the close button keep the space, the call and an open page; Leave the call arrives off the call where Join on entry is on; Join
// arrives on the new call, with the microphone as it was, on or muted; a refused join stays on the old call and says why; "Start a
// call there" with nobody on it; no such choice for a person who may not join there; an object, a Set up and a request in another
// space ask. Home and the other places ask without the join; a phone's Back does not. Away (GitHub #1929): the call goes on, silent, while
// the page is Home or in another space, moving on asks nothing and Join on entry does not join; the entry in the top bar, its menu, Back
// and Hang up, and nothing in the bar meeting it at any width; starting a call there asks to hang up; the server's record of where
// I am and which call I am on; the others' Away mark whole on every size of tile, their word when an Away person leaves, a kick, and
// one call across two devices. A pull and a private conversation move the call and ask nothing, muted staying muted.
// SHOT_DIR=<dir> also saves the question's pictures, light and dark. Usage: node tools/check-call-move.mjs. With no Chromium it says
// SKIPPED and exits 0 (a skip, never a pass).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findBrowser, launch, freePort, stopServer, bootSeeded, Tab, sleep, driveScreen } from './shots.mjs';
import { waitForPage } from './lib/page-wait.mjs';

const say = (...a) => console.log('check-call-move:', ...a);
const failures = [];
const ONLY = process.env.ONLY || ''; // the cases whose name has these words, by hand
const DIALOG = 'dialog.sdk-dialog-confirm[open]';
const FRAME = `document.getElementById('page-overlay-frame')`;
const MEANS = 'Away, you stay on it: your microphone and camera are off and you hear nothing.';
const REFUSED = "This environment's plan allows 1 call at once; one is running in Lisbon.";
// Before the page's own scripts: a silent microphone, a mark that a reload loses, the joins asked of the server, and a refusal or a
// changed permission when the check asks for one.
const PRELUDE = `
  window.__joins = []; window.__refuse = '';
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { window.__micOpened = (window.__micOpened || 0) + 1; const c = new AudioContext(); return c.createMediaStreamDestination().stream; };
  if (window.EventSource && Object.getPrototypeOf(window.EventSource) !== EventTarget) window.EventSource = Object.getPrototypeOf(window.EventSource); // everyone on the live stream, not the pictures' one person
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
  marked: Boolean(c && document.querySelector('.tile[data-identity="' + c.localParticipant.identity + '"].tile-away')), // the Away mark on my own tile
  entry: (() => { const e = document.getElementById('call-away'); return e && e.getClientRects().length ? e.innerText.replace(/\\s+/g, ' ').trim() : ''; })(),
}; })()`;

// Joining from the page: the call's title bar wider than a phone, the conference's own Join the call on one (its Call is in the bar's More).
const JOIN = "(document.getElementById('join-call') || document.getElementById('no-call-join'))";
// Pressed as a person can: a phone whose Conference is not showing opens it first (the bar's More > Call). Its Join the call is
// in the page all along, and a press on it hidden asks the server and then stops, the Conference being closed.
async function pressJoin(tab, size) {
  const shows = `Boolean(document.getElementById('no-call-join')?.checkVisibility())`;
  if (size <= 640 && !await tab.eval(shows)) {
    await tab.click('#subnav-more'); await sleep(400);
    await tab.click('.sdk-bottom-sheet-tile', 'Call');
    await waitForPage(tab, shows, { what: 'the Conference with its Join the call' });
  }
  await tab.eval(`(${JOIN}.click(), 0)`);
}
const JOIN_SEEN = "(document.getElementById('join-call') || document.getElementById('subnav-more'))?.getClientRects().length > 0";

async function pageOn(browser, S, { size, mode = 'light', as = 'admin', space = '{trip}', call = true, barred = '', mic = 'on' }) {
  const tab = new Tab(browser.cdp, S.ctx);
  await tab.open(size, mode, true);
  await tab.cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `${barred ? `try { sessionStorage.setItem('barred', ${JSON.stringify(barred)}); } catch {}` : ''}${PRELUDE}` }, tab.sid);
  const settle = tab.settle.bind(tab); tab.settle = () => Promise.race([settle(), sleep(3000)]);
  await driveScreen(tab, { id: 'move', as, url: `/#join=${space}`, wait: '[data-layout-tab][aria-label^="Working view,"]', call, steps: !call ? [] : size > 640 ? [{ click: '#join-call' }] : [{ click: '#subnav-more' }, { sleep: 400 }, { click: '.sdk-bottom-sheet-tile', text: 'Call' }, { sleep: 400 }, { click: '#no-call-join' }] }, S.base, S.cookies, S.ctx);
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
    kept: async (what, mic = 'on') => { await sleep(500); const s = await h.state(); check(s.on && !s.asking && !s.marked && s.call === h.home && s.mic === mic && await tab.eval(`window.__moved === 1`), `${what}: should still be on the first call, microphone ${mic}: ${JSON.stringify(s)}`); },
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
    // Away, the entry in the bar saying so (a phone's has no name); `asking`: the hang-up question is open over it.
    away: (s, what, asking = false) => check(s.away && s.asking === asking && (size > 640 ? new RegExp(`^Away · ${S.tripName} · \\d+:\\d\\d$`) : /^Away \d+:\d\d$/).test(s.entry) && !(s.mic === 'on'), `${what}: should be Away on the first call: ${JSON.stringify(s)}`),
    // In another space, Away on the first call: nothing asked, not on its call.
    elsewhere: async (id, what) => {
      await waitForPage(tab, `${inSpace} && sessionStorage.getItem('app.space') === ${JSON.stringify(id)}`, { what: `${label}, ${what}: to arrive`, timeoutMs: 12000 });
      await sleep(1500);
      const s = await h.state();
      h.away(s, what); check(!s.on && await tab.eval(`window.__moved === 1 && window.shotsCall.state === 'connected' && window.shotsCall.localParticipant.isMicrophoneEnabled === false && window.shotsCall.grant === ${JSON.stringify(h.home)}`), `${what}: the first call should go on, silent: ${JSON.stringify(s)}`);
    },
    hangUpAway: async () => { await tab.click('#call-away'); await tab.click('.host-menu [role="menuitem"]', 'Hang up'); await waitForPage(tab, `!${STATE}.entry && !${STATE}.away && window.shotsCall.state === 'disconnected'`, { what: `${label}: Hang up in the entry` }); },
    // Nothing in the bar runs into the entry, nor past the bar's own edge.
    fits: async (what) => {
      const bad = await tab.eval(`(() => { const bar = document.getElementById('topbar') || document.querySelector('.topbar'); const e = document.getElementById('call-away').getBoundingClientRect(); const out = []; if (bar.scrollWidth > bar.clientWidth + 1) out.push('the bar is wider than the page'); for (const n of bar.querySelectorAll('button, a, input, .topbar-search')) { if (n.closest('#call-away') || !n.getClientRects().length) continue; const r = n.getBoundingClientRect(); if (r.width && r.left < e.right - 1 && e.left < r.right - 1 && r.top < e.bottom - 1 && e.top < r.bottom - 1) out.push(n.id || n.className); } return out.join(', '); })()`);
      check(!bad, `${what}: runs into the entry in the bar: ${bad}`);
    },
    // Home over the space and back to a fresh start on the first call.
    again: async () => {
      if ((await h.state()).entry) await h.hangUpAway();
      if ((await h.state()).on) { await tab.eval(`(document.getElementById('hangup').click(), 0)`); await waitForPage(tab, `!${STATE}.on`, { what: 'the call to end' }); }
      await h.enter(S.ctx.trip);
      await waitForPage(tab, `${inSpace} && sessionStorage.getItem('app.space') === ${JSON.stringify(S.ctx.trip)} && ${JOIN_SEEN}`, { what: `${label}: back in the first space` });
      await sleep(500);
      await pressJoin(tab, size);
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
  const wants = (offer) => JSON.stringify(['Move to Kyoto in spring?', `You're on the call in ${S.tripName}. ${MEANS}${offer ? ' Joining a call there hangs this one up.' : ''}`, ['Stay here', 'Go and be Away', ...(offer ? [offer] : []), 'Leave the call'], 'Stay here']);
  let mia = null; let tab = null;
  const guard = async (label, what) => { if (!label.includes(ONLY)) return; try { await what(); say(size, label, 'ok'); } catch (err) { failures.push(`${size}, ${label}: ${err.message}`); say(size, label, 'FAILED', err.message); } };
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
    await guard('Home, Today, Profile, Manage and Calendar ask; Stay here stays; Leave the call leaves and goes', async () => {
      const place = (title) => JSON.stringify([title, `You're on the call in ${S.tripName}. ${MEANS}`, ['Stay here', 'Go and be Away', 'Leave the call'], 'Stay here']);
      const page = (type, detail = {}) => () => tab.eval(`(document.dispatchEvent(new CustomEvent(${JSON.stringify(type)}, { detail: ${JSON.stringify(detail)}, cancelable: true })), 0)`);
      const home = () => tab.eval(`(document.querySelector('.brand-home').click(), 0)`);
      const ways = [['Go to Trips?', home], ['Open Profile?', page('app:open-profile')], ['Open Manage?', page('app:open-page', { href: '/admin', kind: 'manage' })], ['Open Calendar?', page('app:open-page', { href: '/calendar', kind: 'destination' })]];
      if (size > 640) ways.push(['Open Today?', () => tab.eval(`([...document.querySelectorAll('button, a')].find((b) => b.getClientRects().length && b.textContent.trim().startsWith('Today')).click(), 0)`)]);
      for (const [title, go] of ways) {
        await go(); const q = await h.asking(title); h.check(seen(q) === place(title), `${title} it reads ${seen(q)}, wanted ${place(title)}`);
        if (title.startsWith('Go to')) await h.shot(`home-${size}-light`);
        await h.press('Stay here'); await h.gone(title); await h.kept(title);
        h.check(await tab.eval(`document.body.classList.contains('in-space') && ${FRAME}.hidden && document.getElementById('place-frame').hidden`), `${title} Stay here went there anyway`);
      }
      await home(); await h.asking('Leave, to Home'); await h.press('Leave the call');
      await waitForPage(tab, `!document.body.classList.contains('in-space') && !${STATE}.on`, { what: 'Home, off the call' });
      h.check(!(await h.state()).entry, 'off the call, the entry in the bar shows');
      await h.again();
    });
    await guard('Away: Home, then another space with nothing asked, the entry in the bar, and Back', async () => {
      await tab.eval('(window.__joins = [], 0)');
      await tab.eval(`(document.querySelector('.brand-home').click(), 0)`); await h.asking('Home'); await h.press('Go and be Away');
      await waitForPage(tab, `!document.body.classList.contains('in-space') && ${STATE}.away && Boolean(${STATE}.entry)`, { what: 'Home, Away' });
      h.away(await h.state(), 'on Home');
      await h.shot(`entry-home-${size}-light`); await h.fits('Home');
      await tab.eval(`(document.querySelector('.space-choice[data-space="${other}"] a.sdk-open[data-go]').click(), 0)`);
      await h.elsewhere(other, 'a card on Home');
      h.check(await tab.eval('window.__joins.length === 0'), 'Join on entry joined while Away on another call');
      const mine = (await S.api('GET', '/api/presence')).users.find((u) => u.key === S.me);
      h.check(mine.space === other && mine.callSpace === S.ctx.trip && mine.inCall === false, `the server has ${JSON.stringify([mine.space, mine.callSpace, mine.inCall])}`);
      await h.shot(`entry-space-${size}-light`); await h.fits('another space');
      if (size > 640) {
        for (const width of [1440, 1201, 1024, 820, 700]) { await tab.cdp.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false }, tab.sid); await sleep(500); await h.fits(`another space at ${width}`); await h.shot(`entry-space-${width}-light`); }
        await tab.cdp.send('Emulation.setDeviceMetricsOverride', { width: size, height: 900, deviceScaleFactor: 1, mobile: false }, tab.sid); await sleep(500);
      }
      if (size > 640) h.check(await tab.eval(`[...document.querySelectorAll('#no-call-said, #call-empty-note')].some((n) => n.textContent === "You're Away on the call in ${S.tripName}.")`), 'the call area says where I am Away');
      // A page over it, and moving on: nothing asked, still Away; the page's own Back link gives way to the entry.
      await tab.eval(`(document.dispatchEvent(new CustomEvent('app:open-profile', { cancelable: true })), 0)`);
      await waitForPage(tab, `!${FRAME}.hidden && ${FRAME}.contentDocument?.readyState === 'complete' && Boolean(${FRAME}.contentDocument.querySelector('.page-bar'))`, { what: 'Profile' }); await sleep(600);
      h.away(await h.state(), 'with Profile open');
      h.check(await tab.eval(`![...${FRAME}.contentDocument.querySelectorAll('#page-bar-back')].some((b) => b.getClientRects().length)`), 'the page over the space still has its own Back link');
      await tab.click('#call-away');
      const menu = await tab.eval(`JSON.stringify([...document.querySelectorAll('.host-menu [role="menuitem"]')].map((b) => b.textContent.trim()))`);
      h.check(menu === JSON.stringify([`Back to ${S.tripName}`, 'Hang up']), `the entry's menu is ${menu}`);
      await h.shot(`entry-menu-${size}-light`);
      await tab.click('.host-menu [role="menuitem"]', 'Back to');
      await waitForPage(tab, `document.body.classList.contains('in-space') && sessionStorage.getItem('app.space') === '${S.ctx.trip}' && ${STATE}.on && !${STATE}.away && ${STATE}.mic === 'on'`, { what: 'back on the call', timeoutMs: 12000 });
      await h.kept('Back to the call'); h.check(!(await h.state()).entry, 'back on the call, the entry still shows');
      h.check(await tab.eval('window.__joins.length === 0'), 'Back joined the call again; it had never left it');
      const back = (await S.api('GET', '/api/presence')).users.find((u) => u.key === S.me);
      h.check(back.space === S.ctx.trip && back.callSpace === S.ctx.trip && back.inCall === true, `back, the server has ${JSON.stringify([back.space, back.callSpace, back.inCall])}`);
    });
    await guard('Go and be Away to a space; the space\'s own card is Back too; a muted microphone stays off', async () => {
      await h.mute();
      await ask('Start a call there', 'before going Away'); await h.press('Go and be Away'); await h.elsewhere(other, 'Go and be Away');
      await h.enter(S.ctx.trip);
      await waitForPage(tab, `document.body.classList.contains('in-space') && sessionStorage.getItem('app.space') === '${S.ctx.trip}' && ${STATE}.on && !${STATE}.away`, { what: 'the first space entered again' });
      await h.kept('entered again', 'off');
      await h.again();
    });
    await guard('Leaving the other space goes Home, still Away; Hang up in the entry ends the call', async () => {
      await ask('Start a call there', 'before Leave'); await h.press('Go and be Away'); await h.elsewhere(other, 'before Leave');
      await h.enter(other, { action: 'leave' });
      await waitForPage(tab, `!document.body.classList.contains('in-space')`, { what: 'Home after Leave' }); await sleep(1200);
      h.away(await h.state(), 'after Leave');
      const mine = async () => { const u = (await S.api('GET', '/api/presence')).users.find((x) => x.key === S.me); return JSON.stringify([u.space, u.callSpace]); };
      const home = JSON.stringify([null, S.ctx.trip]); // the space left keeps me for its grace, as any does
      h.check(await waitForPage(tab, mine, { test: (v) => v === home, soft: true, timeoutMs: 60000 }) === home, `on Home the server has ${await mine()}, wanted ${home}`);
      await h.hangUpAway();
      await waitForPage(tab, `fetch('/api/presence').then((r) => r.json()).then((p) => !p.users.find((u) => u.key === '${S.me}').callSpace)`, { what: 'the server to have me off the call' });
      await h.again();
    });
    await guard('Starting a call while Away on another: Stay Away, a refusal, Hang up and start here', async () => {
      await ask('Start a call there', 'before the hang-up question'); await h.press('Go and be Away'); await h.elsewhere(other, 'before the hang-up question');
      const start = () => pressJoin(tab, size);
      const reads = JSON.stringify([`Hang up the call in ${S.tripName}?`, "You're Away on it, and you can be on only one call. The others there are told you left.", ['Stay Away', 'Hang up and start here'], 'Stay Away']);
      await start(); const q = await h.asking('hang up'); h.check(seen(q) === reads, `it reads ${seen(q)}, wanted ${reads}`); await h.shot(`hangup-${size}-light`);
      await h.press('Stay Away'); await h.gone('Stay Away'); await sleep(500); h.away(await h.state(), 'after Stay Away');
      await tab.eval(`(window.__refuse = ${JSON.stringify(REFUSED)}, 0)`);
      await start(); await h.asking('hang up, refused'); await h.press('Hang up and start here');
      await waitForPage(tab, `Boolean(document.querySelector('${DIALOG} [role="alert"]')?.textContent)`, { what: 'the reason' }); h.away(await h.state(), 'refused', true);
      await tab.eval(`(window.__refuse = '', 0)`);
      await h.press('Hang up and start here'); await h.gone('Hang up and start here'); await h.arrived(other, { on: true, mic: 'on' }, 'Hang up and start here');
      h.check(!(await h.state()).entry && !(await h.state()).away, 'on the new call, still Away on the old one');
      const mine = (await S.api('GET', '/api/presence')).users.find((u) => u.key === S.me);
      h.check(mine.callSpace === other && mine.inCall === true, `the server has ${JSON.stringify([mine.callSpace, mine.inCall])}`);
      await h.again();
    });
    if (size <= 640) await guard('the phone\'s Back to Home asks nothing: just Away', async () => {
      await tab.eval('(history.back(), 0)');
      await waitForPage(tab, `!document.body.classList.contains('in-space')`, { what: 'Home by Back' }); await sleep(400);
      h.away(await h.state(), 'Back to Home');
      await tab.click('#call-away'); await tab.click('.host-menu [role="menuitem"]', 'Back to');
      await waitForPage(tab, `document.body.classList.contains('in-space') && !${STATE}.away && ${STATE}.mic === 'on'`, { what: 'back in the space' }); await h.kept('after the phone\'s Back');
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
    // #2267: the Dashboard is in the canvas's place, so a call In the workspace goes back to the column there, on it and off it.
    if (size > 640) await guard('the Dashboard shows with the call In the workspace, on a call and after hanging up from Conference', async () => {
      const press = (sel) => tab.eval(`(document.querySelector('${sel}').click(), 0)`);
      const dashboard = async (what) => {
        await press('[data-dashboard]'); await sleep(800);
        const got = await tab.eval(`(() => { const d = document.getElementById('space-dashboard').getBoundingClientRect(); const c = document.getElementById('side-column'); return { dash: Math.round(d.width), column: Math.round(c.getBoundingClientRect().width), seen: Boolean(d.width && document.getElementById('space-dashboard').contains(document.elementFromPoint(d.left + d.width / 2, d.top + d.height / 2))), inWork: c.classList.contains('call-work') }; })()`);
        h.check(got.seen && !got.inWork && got.dash > got.column, `${what}: the Dashboard is not what shows: ${JSON.stringify(got)}`);
      };
      await press('[data-layout-tab="travel"]'); await sleep(500);
      await press('#call-more'); await tab.click('.host-menu [role="menuitem"]', 'Call position'); await tab.click('.host-menu button', 'In the workspace');
      await waitForPage(tab, `document.getElementById('side-column').classList.contains('call-work')`, { what: 'the call In the workspace' });
      await dashboard('on a call, from a workspace');
      await press('[data-layout-tab="conference"]'); await sleep(500);
      await dashboard('on a call, from Conference');
      await press('[data-layout-tab="conference"]'); await sleep(500);
      await press('#hangup'); await waitForPage(tab, `!${STATE}.on`, { what: 'the call to end' });
      await dashboard('after hanging up on Conference');
      await press('[data-layout-tab="travel"]');
      await waitForPage(tab, `document.getElementById('side-column').classList.contains('call-work')`, { what: 'the call In the workspace again off the Dashboard' });
      await tab.eval(`(Object.keys(localStorage).filter((k) => k.startsWith('app.column.')).forEach((k) => localStorage.removeItem(k)), 0)`);
      await tab.close();
      tab = await pageOn(browser, S, { size });
      Object.assign(h, hands(tab, S, size, 'on a call')); h.home = (await h.state()).call;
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
      const talk = await tab.eval(start);
      await waitForPage(tab, async () => { const s = await h.state(); h.check(!s.asking, 'a private conversation asked'); return s.on && s.call !== h.home; }, { what: 'on the private conversation\'s call', timeoutMs: 12000 });
      await sleep(500); h.check((await h.state()).mic === 'off', 'muted, a private conversation opened the microphone');
      await h.enter(S.ctx.trip); await h.asking('out of a private conversation');
      const q = await h.asking('its words'); h.check(q.text.startsWith("You're on the call in a private conversation. Away,"), `from a private conversation it reads ${JSON.stringify(q.text)}`);
      await h.press('Leave the call'); await waitForPage(tab, `sessionStorage.getItem('app.space') === '${S.ctx.trip}' && document.body.classList.contains('in-space')`, { what: 'back in the first space' });
      await tab.eval(`fetch('/api/asides/${talk}/leave', { method: 'POST' }).then((r) => r.status)`); // for good: the next width asks her again (one open invitation a pair)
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
    await guard('what the others see: the Away mark whole on any tile, a word when an Away person leaves, none for others; a kick', async () => {
      tab = await pageOn(browser, S, { size });
      const her = await pageOn(browser, S, { size: 1280, as: 'mia' });
      try {
        const a = hands(tab, S, size, 'others'); const m = hands(her, S, 1280, 'Mia'); m.home = (await m.state()).call;
        // No call service here, so her coming and going there is said to the first page by hand; that she is Away is the live stream's.
        const lk = (event) => tab.eval(`(async () => { const { RemoteParticipant } = await import('/lib/livekit-client.esm.mjs'); const c = window.shotsCall; let p = c.remoteParticipants.get('${S.ctx.mia}'); if ('${event}' === 'ParticipantConnected') { p = new RemoteParticipant('${S.ctx.mia}', 'Mia'); c.remoteParticipants.set(p.identity, p); } else c.remoteParticipants.delete(p.identity); c.emit('${event}', p); return 0; })()`);
        const toasts = `[...document.querySelectorAll('.toast, [class*="toast"]')].map((t) => t.textContent).join('|')`;
        const TILE = `document.querySelector('.tile[data-identity="${S.ctx.mia}"]')`;
        await lk('ParticipantConnected');
        await m.enter(other); await m.asking('Mia moves'); await m.press('Go and be Away'); await m.elsewhere(other, 'Mia, Away');
        await waitForPage(tab, `Boolean(${TILE}?.classList.contains('tile-away'))`, { what: 'the Away mark on her tile' });
        const cut = await tab.eval(`(() => { const t = ${TILE}; const o = t.querySelector('.tile-away-overlay'); const was = t.getAttribute('style'); const out = []; const msg = document.createElement('div'); msg.className = 'away-msg'; msg.textContent = 'Back in a bit, packing the car and the dog'; o.querySelector('.away-bubble').append(msg);
          for (const [w, h] of [[320, 180], [240, 135], [200, 112], [160, 90], [106, 60], [80, 45]]) { t.style.cssText = 'position:fixed;left:0;top:0;flex:none;max-width:none;max-height:none;min-width:0;min-height:0;width:' + w + 'px;height:' + h + 'px'; const r = t.getBoundingClientRect(); const head = o.querySelector('.away-head'); const range = document.createRange(); range.selectNodeContents(head); for (const n of [o.querySelector('.away-bubble'), range]) { const b = n.getBoundingClientRect(); if (b.left < r.left - 0.5 || b.right > r.right + 0.5 || b.top < r.top - 0.5 || b.bottom > r.bottom + 0.5) out.push(w + 'x' + h); } if (head.scrollWidth > head.clientWidth + 1) out.push(w + 'x' + h + ' (the word)'); }
          msg.remove(); if (was === null) t.removeAttribute('style'); else t.setAttribute('style', was); return out.join(', '); })()`);
        a.check(!cut, `the Away mark is cut off on a tile of ${cut}`);
        await a.shot(`others-away-${size}-light`);
        await m.hangUpAway();
        await waitForPage(tab, `!${TILE}?.classList.contains('tile-away')`, { what: 'the stream to have her off the call' });
        await lk('ParticipantDisconnected'); await sleep(300);
        a.check(/Mia left the call/.test(await tab.eval(toasts)), `nothing says Mia left: ${JSON.stringify(await tab.eval(toasts))}`);
        a.check(!/Kyoto/.test(await tab.eval(toasts)), 'where she went is said'); await a.shot(`others-left-${size}-light`);
        await tab.eval(`([...document.querySelectorAll('[data-toast-close]')].forEach((b) => b.click()), 0)`); await sleep(400);
        await lk('ParticipantConnected'); await sleep(200); await lk('ParticipantDisconnected'); await sleep(300);
        a.check(!/left the call/.test(await tab.eval(toasts)), 'someone not Away who leaves is announced');
        // Kicked from the call she is Away on: off it, told so, and still where she is.
        await m.again(); await m.enter(other); await m.asking('Mia moves again'); await m.press('Go and be Away'); await m.elsewhere(other, 'Mia, Away again');
        await S.api('POST', `/api/users/${S.ctx.mia}/kick`, { space: S.ctx.trip }).catch(() => {}); // no call service answers here
        await waitForPage(her, `!${STATE}.entry && !${STATE}.away && window.shotsCall.state === 'disconnected'`, { what: 'the kick to end her call' });
        m.check(await her.eval(`sessionStorage.getItem('app.space') === '${other}' && document.body.classList.contains('in-space')`), 'a kick from the call took her out of the space she is in');
        m.check((await her.eval(toasts)).includes(`You were taken off the call in ${S.tripName}.`), `she is not told: ${await her.eval(toasts)}`);
      } finally { await her.close(); await tab.close(); tab = null; }
    });
    await guard('one call for a person: starting one here while on another on another device', async () => {
      const first = await pageOn(browser, S, { size: 1280 });
      try {
        tab = await pageOn(browser, S, { size, call: false }); // the second device: another page of the same person
        const h = hands(tab, S, size, 'two devices');
        await sleep(5500); // its presence has me on that call
        await tab.mouse('mousePressed', 2, 2); await tab.mouse('mouseReleased', 2, 2);
        await S.api('PATCH', `/api/spaces/${other}`, { call: { joinOnEntry: false } });
        await h.enter(other); await waitForPage(tab, `document.body.classList.contains('in-space') && sessionStorage.getItem('app.space') === '${other}'`, { what: 'the other space' }); await sleep(1500);
        await pressJoin(tab, size);
        const q = await h.asking('on another device');
        h.check(seen(q) === JSON.stringify([`Hang up the call in ${S.tripName}?`, "You're on it on another device, and you can be on only one call.", ['Cancel', 'Hang up and start here'], 'Cancel']), `it reads ${seen(q)}`);
        await h.press('Hang up and start here'); await waitForPage(tab, `${STATE}.on`, { what: 'the call here' });
        await waitForPage(first, `!${STATE}.on && window.shotsCall.state === 'disconnected'`, { what: 'the first device to be off its call' });
        await sleep(500); h.check((await h.state()).on, 'the new call ended too');
      } finally { await S.api('PATCH', `/api/spaces/${other}`, { call: { joinOnEntry: true } }); await first.close(); if (tab) await tab.close(); tab = null; }
    });
    await guard('one call for a person: a page that slept through a join on another device ends its own call', async () => {
      const slept = await pageOn(browser, S, { size: 1280 });
      try {
        await slept.eval(`(window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })), 0)`); // its live stream closes; the call goes on
        tab = await pageOn(browser, S, { size, space: other, call: false });
        const h = hands(tab, S, size, 'slept');
        if (!(await h.state()).on) await pressJoin(tab, size);
        await waitForPage(tab, `${STATE}.on || ${STATE}.asking`, { what: 'the call on the second device' });
        if ((await h.state()).asking) await h.press('Hang up and start here');
        await waitForPage(tab, `${STATE}.on`, { what: 'the call on the second device' }); await sleep(500);
        h.check(await slept.eval(`${STATE}.on`), 'the sleeping page heard of it (nothing is tested)');
        await slept.eval(`(window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })), 0)`);
        await waitForPage(slept, `!${STATE}.on && window.shotsCall.state === 'disconnected'`, { what: 'the page that woke to be off its call' });
        const toasts = await slept.eval(`[...document.querySelectorAll('.toast, [class*="toast"]')].map((t) => t.textContent).join('|')`);
        h.check(toasts.includes(`The call in ${S.tripName} ended here: you're on a call on another device.`), `the page that woke is not told: ${toasts}`);
        await sleep(1000); h.check((await h.state()).on, 'the newer call was ended by the page that woke');
      } finally { await slept.close(); if (tab) await tab.close(); tab = null; }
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
    S.me = (await api('GET', '/api/me')).user.key;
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
