#!/usr/bin/env node
/*
 * check-home-flow.mjs -- the top of Home flows as the 5b picture does (Thomas, 2026-12-18: "'Then' is above the card on the right, and
 * it is flat with no drop shadow ... we can't have a top area with giant empty spaces. Our code needs to ensure things flow visually
 * like the reference"; and "I have BANNED the edge borders"). Live in headless Chromium against a seeded environment (tools/shots.mjs
 * bootSeeded) with four overdue tasks and a due one, so Home draws the next step, Then and the week with a Late column. At 1280 (light
 * and dark), 1000 and 390:
 *   - the next step and Then are one card: the same background colour, border (each side), corner, shadow and padding; wider than
 *     900px they sit side by side, their tops and bottoms level (within 2px); narrower they stack, Then under the next step;
 *   - Then's label is inside its card (no heading floating above it);
 *   - no gap over 56px between consecutive blocks of the top area (the date, the greeting, the summary, Get started, the focus's cards, the week's
 *     head, its day chips on a phone and its days), and none between consecutive parts inside the two cards;
 *   - nothing in Today (the cards, the week, its days and entries) draws a coloured edge: no inset shadow on one side, no ::before or
 *     ::after bar against an edge, no one-sided border 2px or wider in a colour that is not grey.
 * With no Chromium it says SKIPPED (not a pass). tools/check-no-edge-bars.mjs holds the stylesheets to the same ban without a browser.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stopBrowser } from './browser-launch.mjs';
import { findBrowser, launch, freePort, stopServer, bootSeeded, Tab, sleep, driveScreen } from './shots.mjs';

const say = (...a) => console.log('check-home-flow:', ...a);
const failures = [];
const expect = (ok, text) => { if (!ok) failures.push(text); };
const MAX_GAP = 56;

// Measured in the page: the cards' looks and boxes, the top area's blocks in order, and every edge bar under #today.
const MEASURE = `(() => {
  const box = (e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: r.height }; };
  const look = (e) => { const s = getComputedStyle(e); return {
    bg: s.backgroundColor, radius: [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius].join(' '),
    border: ['Top', 'Right', 'Bottom', 'Left'].map((k) => s['border' + k + 'Width'] + ' ' + s['border' + k + 'Style'] + ' ' + s['border' + k + 'Color']).join(' | '),
    shadow: s.boxShadow, pad: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].join(' ') }; };
  const shown = (e) => e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const next = document.getElementById('today-next');
  const then = document.getElementById('today-then');
  const label = document.getElementById('today-then-title');
  // The top area, top down: the head's lines, the focus's cards (and an opened list), the week's head, on a phone its day chips, and its
  // days.
  const blocks = [];
  const add = (name, e) => { if (shown(e)) blocks.push({ name, ...box(e) }); };
  add('the date', document.getElementById('today-date'));
  add('the greeting', document.getElementById('today-greeting'));
  add('the summary', document.getElementById('today-summary'));
  add('Get started', document.getElementById('get-started')); // what is still to set up, first (GitHub #2270)
  const focus = document.querySelector('#today .today-focus');
  if (focus) for (const c of focus.children) add(c.id || c.className, c);
  add('the week head', document.querySelector('#today-week .today-week-head'));
  add('the day chips', document.querySelector('#today-week .today-week-picks')); // a phone's one line (#1829)
  add('the week', document.querySelector('#today-week .today-week-days'));
  // Inside each card: its parts in order (a gap between two of them is a hole).
  const parts = (card) => card ? [...card.children].filter(shown).map((c) => ({ name: (card.id + ' > ' + (c.id || c.className)).slice(0, 80), ...box(c) })) : [];
  // Edge bars: a one-sided inset shadow, a ::before or ::after bar against an edge, a one-sided coloured border 2px or wider.
  // How far from grey a computed colour is, 0 to 1 (rgb() and the color(srgb ...) a color-mix computes to).
  const chroma = (c) => {
    const m = /rgba?\\(([^)]+)\\)/.exec(c || ''); const f = /color\\(srgb ([^)]+)\\)/.exec(c || '');
    const n = (m || f) ? (m || f)[1].split(/[ ,\\/]+/).filter(Boolean).map(Number) : null;
    if (!n || n.length < 3 || n[3] === 0) return 0;
    const k = m ? 255 : 1;
    return (Math.max(n[0], n[1], n[2]) - Math.min(n[0], n[1], n[2])) / k;
  };
  const bars = [];
  const scope = [...document.querySelectorAll('#today, #today *')].filter(shown);
  for (const e of scope) {
    const s = getComputedStyle(e);
    const name = (e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + [...e.classList].join('.')).slice(0, 80);
    for (const sh of (s.boxShadow === 'none' ? [] : s.boxShadow.split(/,(?![^(]*\\))/))) {
      if (!/inset/.test(sh)) continue;
      const nums = sh.replace(/(rgba?|color)\\([^)]*\\)/, '').replace('inset', '').trim().split(/\\s+/).map(parseFloat);
      const [x, y, blur = 0, spread = 0] = nums;
      if ((x === 0) !== (y === 0) && !blur && !spread) bars.push(name + ': inset shadow on one edge (' + sh.trim() + ')');
    }
    for (const k of ['Top', 'Right', 'Bottom', 'Left']) {
      const w = parseFloat(s['border' + k + 'Width']);
      const opposite = parseFloat(s['border' + { Top: 'Bottom', Bottom: 'Top', Left: 'Right', Right: 'Left' }[k] + 'Width']);
      if (w >= 2 && s['border' + k + 'Style'] !== 'none' && w > opposite && chroma(s['border' + k + 'Color']) > 0.12) bars.push(name + ': a ' + w + 'px coloured border on its ' + k.toLowerCase() + ' edge');
    }
    for (const p of ['::before', '::after']) {
      const ps = getComputedStyle(e, p);
      if (ps.content === 'none' || ps.content === 'normal' || !/absolute|fixed/.test(ps.position)) continue;
      const r = e.getBoundingClientRect();
      const w = parseFloat(ps.width); const h = parseFloat(ps.height);
      const tall = w > 0 && w <= 6 && h >= r.height * 0.5; const wide = h > 0 && h <= 6 && w >= r.width * 0.5;
      if ((tall || wide) && chroma(ps.backgroundColor) > 0.12) bars.push(name + p + ': a ' + (tall ? w : h) + 'px bar in ' + ps.backgroundColor);
    }
  }
  return {
    next: next ? { look: look(next), box: box(next) } : null,
    then: then ? { look: look(then), box: box(then) } : null,
    labelInside: !!(then && label && then.contains(label) && box(label).top >= box(then).top),
    blocks, inside: [parts(next), parts(then)], bars,
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
})()`;

async function main() {
  const bin = findBrowser();
  if (!bin) { say('SKIPPED. No Chromium found (set CHROME_PATH). This is not a pass; nothing was measured.'); return 0; }
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'home-flow-data-'));
  let server = null; let browser = null;
  try {
    const boot = await bootSeeded('travel', dataDir, await freePort());
    server = boot.server;
    const S = { base: server.base, ctx: boot.ctx, cookies: boot.cookies };
    const headers = { cookie: S.cookies.admin.map((c) => `${c.name}=${c.value}`).join('; '), 'content-type': 'application/json', origin: S.base };
    // Four overdue tasks and one due today in the trip: a next step with its Why now, three Then rows, "All N" and a Late column.
    const read = await (await fetch(`${S.base}/api/today?tz=UTC`, { headers })).json();
    const day = (n) => new Date(Date.parse(`${read.day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
    const tasks = [['f1', 'Sign the supplier contract for the whole group booking', -9], ['f2', 'Return the borrowed miniatures', -3], ['f3', 'Send the menu photos to print', -1], ['f4', 'Book the airport transfer', -2], ['f5', 'Pay the deposit', 0]];
    for (const [id, title, d] of tasks) {
      const r = await fetch(`${S.base}/api/modules/todo/data/task:${id}?scope=space&space=${S.ctx.trip}`, { method: 'PUT', headers, body: JSON.stringify({ value: { id, title, notes: '', due: day(d), done: false } }) });
      expect(r.status === 200, `could not store the task ${id}: ${r.status}`);
    }

    browser = await launch(bin);
    for (const [size, mode] of [[1280, 'light'], [1280, 'dark'], [1000, 'light'], [390, 'light']]) {
      const tab = new Tab(browser.cdp, S.ctx);
      await tab.open(size, mode, false);
      try {
        await driveScreen(tab, { as: 'admin', url: '/', wait: '#today-then' }, S.base, S.cookies, S.ctx);
        await sleep(500);
        const m = await tab.eval(MEASURE);
        const at = `${size} ${mode}`;
        expect(m.next && m.then, `${at}: no next step or no Then (${JSON.stringify({ next: !!m.next, then: !!m.then })})`);
        if (!m.next || !m.then) continue;
        for (const k of ['bg', 'border', 'radius', 'shadow', 'pad']) expect(m.next.look[k] === m.then.look[k], `${at}: the next step's and Then's ${k} differ: "${m.next.look[k]}" and "${m.then.look[k]}"`);
        expect(m.next.look.shadow !== 'none', `${at}: the cards have no shadow`);
        expect(m.labelInside, `${at}: Then's label is not inside its card`);
        if (size >= 901) {
          expect(Math.abs(m.next.box.top - m.then.box.top) <= 2, `${at}: the next step's top is ${Math.round(m.next.box.top)}, Then's ${Math.round(m.then.box.top)}`);
          expect(Math.abs(m.next.box.bottom - m.then.box.bottom) <= 2, `${at}: the next step's bottom is ${Math.round(m.next.box.bottom)}, Then's ${Math.round(m.then.box.bottom)}`);
          expect(m.then.box.left > m.next.box.right, `${at}: Then is not beside the next step`);
        } else {
          expect(m.then.box.top >= m.next.box.bottom, `${at}: Then is not under the next step`);
        }
        const gaps = (list, where) => {
          const sorted = [...list].sort((a, b) => a.top - b.top);
          for (let i = 1; i < sorted.length; i++) {
            const above = Math.max(...sorted.slice(0, i).map((b) => b.bottom));
            const gap = sorted[i].top - above;
            expect(gap <= MAX_GAP, `${at}: ${Math.round(gap)}px empty ${where} above ${sorted[i].name} (at most ${MAX_GAP})`);
          }
        };
        gaps(m.blocks, 'in the top area');
        for (const parts of m.inside) gaps(parts, 'inside a card');
        expect(m.blocks.length >= 6, `${at}: the top area has only ${m.blocks.length} blocks (${m.blocks.map((b) => b.name).join(', ')})`);
        for (const b of m.bars) expect(false, `${at}: a coloured edge: ${b}`);
        expect(m.sideways <= 1, `${at}: the page scrolls sideways by ${m.sideways}px`);
        say(`${at}: cards ${Math.round(m.next.box.h)} and ${Math.round(m.then.box.h)} px, ${m.blocks.length} blocks, ${m.bars.length} edge bars`);
      } finally { await tab.close(); }
    }
  } finally {
    if (browser) { browser.cdp.ws.close(); await stopBrowser(browser.child, browser.dir); }
    if (server) await stopServer(server);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
  if (failures.length) { for (const f of [...new Set(failures)]) console.error('check-home-flow: FAIL ' + f); return 1; }
  say('OK');
  return 0;
}

main().then((c) => process.exit(c), (err) => { console.error(err); process.exit(1); });
