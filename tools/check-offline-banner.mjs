#!/usr/bin/env node
/*
 * check-offline-banner.mjs -- the offline banner (window.hostOffline, public/sdk/host.js; plan-phone-experience.md, decision 15 and
 * "Offline and a flaky network"; plan-phone-app.md, decisions 15 and 16). No browser: host.js runs on a small stand-in document and
 * window, with a clock the check moves, and the banner is read as the elements it builds:
 *   - mount(topBar) puts one .sdk-offline right after the top bar, the banner (.sdk-banner.sdk-banner-full) hidden while online;
 *   - the window's `offline` event shows it, kind warn, the wifi icon, the words in the order decided: "You're offline." (bold), "Changes
 *     will not be saved until you're back.", then how old the page is ("This is what you saw a moment ago.", "... 5 minutes ago.",
 *     "... 1 hour ago.") as the clock moves; a screen reader's status line says the sentence once, not the age as it ticks;
 *   - `online` shows "Back online." (kind ok, a check) for three seconds, then the banner goes and the status line is emptied;
 *   - offline() and online() do the same for a page whose request failed; a second offline() while offline keeps the first time;
 *   - a page opened while the browser is already offline shows it at once, aged from the page's load;
 *   - destroy() takes it out and stops listening;
 *   - the age words for the edges (59 seconds, 1 minute, 59 minutes, 2 hours);
 *   - public/space.js mounts it under its top bar, and the classes it writes have rules in public/sdk/system.css.
 * Usage: node tools/check-offline-banner.mjs. Exits 1 on any failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const failures = [];
let passed = 0;
const expect = (ok, what) => { if (ok) passed += 1; else failures.push(what); };

// ---- a stand-in document: only what the banner uses ----
class Node {
  constructor(tag, text) { this.tagName = tag; this.children = []; this.parentNode = null; this.attrs = {}; this.dataset = {}; this.hidden = false; this.className = ''; this._text = text || ''; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  append(...kids) { for (const k of kids) { if (k.parentNode) k.remove(); k.parentNode = this; this.children.push(k); } }
  appendChild(k) { this.append(k); return k; }
  prepend(k) { if (k.parentNode) k.remove(); k.parentNode = this; this.children.unshift(k); }
  replaceChildren(...kids) { for (const k of this.children) k.parentNode = null; this.children = []; this.append(...kids); }
  remove() { if (!this.parentNode) return; const p = this.parentNode; p.children = p.children.filter((c) => c !== this); this.parentNode = null; }
  after(k) { const p = this.parentNode; if (k.parentNode) k.remove(); k.parentNode = p; p.children.splice(p.children.indexOf(this) + 1, 0, k); }
  get textContent() { return this.tagName === '#text' ? this._text : this._text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this.children = []; this._text = String(v); }
  find(fn) { for (const c of this.children) { if (fn(c)) return c; const f = c.find(fn); if (f) return f; } return null; }
  has(cls) { return ` ${this.className} `.includes(` ${cls} `); }
}

function world({ onLine = true, timeOrigin = 0 } = {}) {
  let now = 1_000_000_000_000;
  const timers = new Map();
  let seq = 0;
  const listeners = {};
  const body = new Node('body');
  const doc = { body, createElement: (t) => new Node(t), createTextNode: (t) => new Node('#text', t), currentScript: null };
  const win = {
    document: doc,
    navigator: { onLine },
    performance: { timeOrigin: timeOrigin || now },
    location: { search: '' },
    addEventListener(t, fn) { (listeners[t] ||= new Set()).add(fn); },
    removeEventListener(t, fn) { listeners[t]?.delete(fn); },
    fire(t) { for (const fn of [...(listeners[t] || [])]) fn({ type: t }); },
    listening: (t) => (listeners[t] ? listeners[t].size : 0),
    setTimeout(fn, ms) { seq += 1; timers.set(seq, { fn, at: now + ms, every: 0 }); return seq; },
    setInterval(fn, ms) { seq += 1; timers.set(seq, { fn, at: now + ms, every: ms }); return seq; },
    clearTimeout(id) { timers.delete(id); },
    clearInterval(id) { timers.delete(id); },
    // Move the clock, running each timer that falls due on the way, in order.
    advance(ms) {
      const end = now + ms;
      for (;;) {
        let next = null;
        for (const [id, t] of timers) if (t.at <= end && (!next || t.at < next[1].at)) next = [id, t];
        if (!next) break;
        const [id, t] = next;
        now = t.at;
        if (t.every) t.at += t.every; else timers.delete(id);
        t.fn();
      }
      now = end;
    },
  };
  doc.defaultView = win;
  win.parent = win;
  const realNow = Date.now;
  Date.now = () => now;
  return { win, doc, body, restore: () => { Date.now = realNow; }, setNow: (t) => { now = t; }, now: () => now };
}

const sdk = read('public/sdk/host.js');
function load(w) {
  new Function('window', 'document', sdk)(w.win, w.doc);
  return w.win.hostOffline;
}
const parts = (wrap) => {
  const banner = wrap.find((n) => n.has('sdk-banner'));
  const say = wrap.find((n) => n.getAttribute('role') === 'status');
  const text = banner.find((n) => n.has('sdk-banner-text'));
  const glyph = banner.find((n) => n.tagName === 'i');
  return { banner, say, text: text.textContent, bold: (text.children.find((c) => c.tagName === 'b') || { textContent: '' }).textContent, glyph: glyph.className };
};
const SENTENCE = "You're offline. Changes will not be saved until you're back.";

// ---- online, then offline by the event, the age ticking, back online ----
{
  const w = world();
  try {
    const api = load(w);
    expect(api && typeof api.mount === 'function' && typeof api.age === 'function', 'window.hostOffline has mount() and age()');
    const top = new Node('header'); top.id = 'topbar';
    const after = new Node('div');
    w.body.append(top, after);
    const b = api.mount(top);
    expect(w.body.children[1] === b.element && b.element.has('sdk-offline'), 'mount(topBar) puts .sdk-offline right after the top bar');
    let p = parts(b.element);
    expect(p.banner.has('sdk-banner-full') && p.banner.hidden === true, 'online: the banner (.sdk-banner.sdk-banner-full) is there and hidden');
    expect(p.say && p.say.has('visually-hidden') && p.say.textContent === '', 'a hidden status line for screen readers, empty while online');
    expect(b.isOffline === false, 'isOffline is false while online');

    w.win.fire('offline');
    p = parts(b.element);
    expect(p.banner.hidden === false && p.banner.dataset.kind === 'warn', 'offline: the banner shows, kind warn');
    expect(/fa-wifi/.test(p.glyph), 'offline: the wifi icon');
    expect(p.bold === "You're offline.", 'offline: "You\'re offline." in bold');
    expect(p.text === `${SENTENCE} This is what you saw a moment ago.`, `offline: the plan's sentence, then the age (got "${p.text}")`);
    expect(p.say.textContent === SENTENCE, 'offline: the status line says the sentence once');
    expect(b.isOffline === true, 'isOffline is true while offline');

    w.win.advance(5 * 60_000);
    p = parts(b.element);
    expect(p.text === `${SENTENCE} This is what you saw 5 minutes ago.`, `five minutes on: "5 minutes ago" (got "${p.text}")`);
    expect(p.say.textContent === SENTENCE, 'the age ticking leaves the status line alone');
    b.offline(); // a failed request while already offline
    w.win.advance(56 * 60_000);
    p = parts(b.element);
    expect(p.text === `${SENTENCE} This is what you saw 1 hour ago.`, `61 minutes on, a second offline() between: "1 hour ago" from the first time (got "${p.text}")`);

    w.win.fire('online');
    p = parts(b.element);
    expect(p.banner.hidden === false && p.banner.dataset.kind === 'ok' && p.text === 'Back online.' && /fa-check/.test(p.glyph), 'online again: "Back online." in the ok kind with a check');
    expect(p.say.textContent === 'Back online.', 'online again: the status line says "Back online."');
    w.win.advance(2900);
    expect(parts(b.element).banner.hidden === false, '"Back online." still shows before three seconds');
    w.win.advance(200);
    p = parts(b.element);
    expect(p.banner.hidden === true && p.say.textContent === '', 'after three seconds the banner goes and the status line is empty');

    // A failed request: offline() and online() by hand; a new offline starts a new age.
    b.offline();
    p = parts(b.element);
    expect(p.banner.hidden === false && p.text === `${SENTENCE} This is what you saw a moment ago.`, 'offline() by hand shows it, aged from now');
    b.online();
    w.win.advance(1000);
    b.offline();
    expect(parts(b.element).banner.dataset.kind === 'warn', 'offline again during "Back online." shows the offline banner at once');
    w.win.advance(10_000);
    expect(parts(b.element).banner.hidden === false, 'and the three seconds of the earlier "Back online." do not hide it');

    b.destroy();
    expect(!b.element.parentNode && w.win.listening('offline') === 0 && w.win.listening('online') === 0, 'destroy() takes it out and stops listening');
  } catch (err) {
    failures.push(`threw: ${err.stack || err.message}`);
  } finally { w.restore(); }
}

// ---- a page opened while already offline ----
{
  const w = world({ onLine: false });
  try {
    w.win.performance.timeOrigin = w.now() - 3 * 60_000; // the page was loaded three minutes ago
    const api = load(w);
    const top = new Node('header');
    w.body.append(top);
    const b = api.mount(top);
    const p = parts(b.element);
    expect(p.banner.hidden === false && p.text === `${SENTENCE} This is what you saw 3 minutes ago.`, `opened while offline: shown at once, aged from the page's load (got "${p.text}")`);
  } catch (err) {
    failures.push(`threw (opened offline): ${err.stack || err.message}`);
  } finally { w.restore(); }
}

// ---- the age words at their edges ----
{
  const w = world();
  try {
    const { age } = load(w);
    const cases = [[0, 'a moment ago'], [59_000, 'a moment ago'], [60_000, '1 minute ago'], [119_000, '1 minute ago'], [59 * 60_000, '59 minutes ago'], [2 * 3600_000, '2 hours ago'], [-5000, 'a moment ago']];
    for (const [ms, words] of cases) expect(age(ms) === `This is what you saw ${words}.`, `age(${ms}) says "${words}" (got "${age(ms)}")`);
  } finally { w.restore(); }
}

// ---- where it is mounted, and its styles ----
{
  const space = read('public/space.js');
  expect(/window\.hostOffline\.mount\(topbarEl\)/.test(space), 'public/space.js mounts the banner under its top bar');
  const css = read('public/sdk/system.css').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const cls of ['sdk-offline', 'sdk-banner-full', 'sdk-banner', 'sdk-banner-icon', 'sdk-banner-text']) expect(new RegExp(`\\.${cls}\\b[^{]*\\{`).test(css), `system.css has a rule for .${cls}`);
  expect(/\.visually-hidden\s*\{/.test(read('public/style.css')), 'style.css has .visually-hidden (the status line)');
}

if (failures.length) {
  for (const f of failures) console.error(`check-offline-banner: FAIL ${f}`);
  console.error(`check-offline-banner: ${failures.length} failed, ${passed} passed`);
  process.exit(1);
}
console.log(`check-offline-banner: ok (${passed} checks)`);
