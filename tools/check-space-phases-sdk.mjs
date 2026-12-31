#!/usr/bin/env node
/*
 * check-space-phases-sdk.mjs -- modules hear a space's own phases (documentation/plans/plan-space-phases.md, step 2).
 *
 *   - public/module-host.js phaseEars, run with a stand-in for the server: the set changed by someone else (renamed, added, removed,
 *     moved, recoloured, hidden, shown) reaches a module as 'phaseStates' and then 'phases', even when no date changed; a space
 *     with no phases is still asked; an answer older than what is known is dropped; a read that must happen is asked again.
 *   - public/sdk/host.js, the code itself: host.phases() with `gone`, host.util.phaseChoices, host.phasesCover and its two listeners.
 *   - public/space.js: what the page says (only the dates of phases it shows, held back while the look is behind the record) and
 *     when it reads the look again, run with stand-ins.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const P = createRequire(import.meta.url)('../public/phases.js');
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const cut = (src, from, to) => {
  const a = src.indexOf(from);
  assert.ok(a >= 0, `not found: ${from}`);
  const b = src.indexOf(to, a);
  assert.ok(b >= 0, `no end of: ${from}`);
  return src.slice(a, b + to.length);
};
let n = 0;
let failed = 0;
const test = async (name, fn) => { try { await fn(); n += 1; } catch (err) { failed += 1; console.error(`check-space-phases-sdk: ${name}: ${err.stack || err.message}`); } };
const settle = () => new Promise((r) => setTimeout(r, 0));
const copy = (v) => structuredClone(v);

const SET = [{ id: 'planning', label: 'Planning', color: '#111111' }, { id: 'booking', label: 'Booking', color: '#222222' }, { id: 'trip', label: 'Trip', main: true, color: '#333333' }];
const DATES = { booking: { start: '2027-01-10' }, trip: { start: '2027-02-01', end: '2027-02-05' } };
const context = (over = {}) => ({ space: { id: 's1', createdAt: '2027-01-01T00:00:00.000Z', phases: copy(DATES), budget: null, ...(over.space || {}) }, phases: copy(over.phases || SET), phaseMeasure: over.phaseMeasure || 'dates', gone: over.gone || [] });

// --- the module host ------------------------------------------------------------------------------------------------

const host = read('public/module-host.js');
const phaseEars = new Function(`${cut(host, 'export function phaseEars(', '\n}\n').replace('export ', '')}\nreturn phaseEars;`)();
// A mount: `server` is what its context answers now; `events` what the module heard.
function mount(server = context(), { hello = true } = {}) {
  const m = { server, events: [], reads: 0, held: null };
  m.ears = phaseEars({ space: 's1', wait: 5, send: (event, data) => m.events.push([event, copy(data)]), read: () => { m.reads += 1; const now = copy(m.server); return m.held ? new Promise((res, rej) => { m.held.push({ now, res, rej }); }) : m.fail ? Promise.reject(m.fail) : Promise.resolve(now); } });
  m.names = () => m.events.splice(0).map(([e]) => e);
  if (hello) m.ears.hello(copy(server));
  return m;
}
// What the page says for a context: the set and the dates of its phases.
const said = (c, stamp) => ({ space: 's1', phases: copy(c.space.phases), created: c.space.createdAt, set: { phases: copy(c.phases).map(({ work, done, current, ...p }) => p), measure: c.phaseMeasure }, stamp });

await test('the first word of the page, the same as the hello, says nothing and reads nothing', async () => {
  const m = mount();
  m.ears.heard(said(m.server, 'A'));
  await settle();
  assert.deepEqual([m.events, m.reads], [[], 0]);
});

await test('dates alone: phases, once, with no read', async () => {
  const m = mount();
  const next = context({ space: { phases: { ...DATES, booking: { start: '2027-01-12' } } } });
  m.ears.heard(said(next, 'A'));
  m.ears.heard(said(next, 'A'));
  await settle();
  assert.deepEqual([m.events, m.reads], [[['phases', { phases: next.space.phases, created: next.space.createdAt }]], 0]);
});

const CHANGES = {
  renamed: { phases: SET.map((p) => (p.id === 'trip' ? { ...p, label: 'City break' } : p)) },
  recoloured: { phases: SET.map((p) => (p.id === 'trip' ? { ...p, color: '#abcdef' } : p)) },
  'another icon': { phases: SET.map((p) => (p.id === 'trip' ? { ...p, icon: 'plane' } : p)) },
  'another main phase': { phases: SET.map(({ main, ...p }) => (p.id === 'booking' ? { ...p, main: true } : p)) },
  moved: { phases: [SET[1], SET[0], SET[2]] },
  added: { phases: [...SET, { id: 'after', label: 'After', color: '#444444' }] },
  removed: { phases: [SET[0], SET[2]], gone: [{ id: 'booking', label: 'Booking' }], space: { phases: { trip: DATES.trip } } },
  measured: { phaseMeasure: 'goals' },
};
for (const [what, over] of Object.entries(CHANGES)) {
  await test(`${what}: phaseStates and then phases, whether or not a date changed`, async () => {
    const m = mount();
    m.ears.heard(said(m.server, 'A'));
    const next = context(over);
    // The server's own answer carries the state the page's set does not have.
    m.server = copy(next);
    if (what === 'measured') m.server.phases[0].current = true;
    m.ears.heard(said(next, 'B'));
    await settle();
    assert.equal(m.reads, 1);
    assert.deepEqual(m.events, [
      ['phaseStates', { phases: m.server.phases, measure: m.server.phaseMeasure, gone: m.server.gone, dates: m.server.space.phases, created: m.server.space.createdAt }],
      ['phases', { phases: m.server.space.phases, created: m.server.space.createdAt }],
    ]);
    m.events.length = 0;
    m.ears.heard(said(next, 'B'));
    await settle();
    assert.deepEqual([m.events, m.reads], [[], 1], 'said once');
  });
}

await test('hidden and shown again, heard from the page', async () => {
  const m = mount();
  const off = context({ space: { phases: {} } });
  off.phases = [];
  const on = m.server;
  m.server = off;
  m.ears.heard(said(off, 'OFF'));
  await settle();
  assert.deepEqual(m.events.map(([e, d]) => [e, d.phases]), [['phaseStates', []], ['phases', {}]]);
  m.events.length = 0;
  m.server = on;
  m.ears.heard(said(on, 'A'));
  await settle();
  assert.deepEqual(m.events.map(([e, d]) => [e, d.phases]), [['phaseStates', SET], ['phases', DATES]]);
});

await test('a module opened while a space hides its phases hears them turned on by its own look', async () => {
  const off = context({ space: { phases: {} } });
  off.phases = [];
  const m = mount(off);
  m.ears.look();
  await settle();
  assert.deepEqual([m.events, m.reads], [[], 1], 'asked, and nothing to say');
  m.server = context();
  m.ears.look();
  await settle();
  assert.deepEqual(m.names(), ['phaseStates', 'phases']);
  // The mount's own look asks whatever the module knows; only a page out of view waits.
  assert.match(host, /phasesLook = \(\) => \{ if \(!document\.hidden\) phases\.look\(\); \};/);
  assert.match(host, /phasesTimer = setInterval\(phasesLook, 60000\);/);
});

await test('the same set with other names gone (added and removed between two looks): the stamp says so', async () => {
  const m = mount();
  m.ears.heard(said(m.server, 'A'));
  m.server = context({ gone: [{ id: 'visa', label: 'Visa' }] });
  m.ears.heard(said(m.server, 'C'));
  await settle();
  assert.deepEqual(m.events.map(([e, d]) => [e, d.gone]), [['phaseStates', [{ id: 'visa', label: 'Visa' }]], ['phases', undefined]]);
});

await test('a count or a Done switch alone: phaseStates only; the budget with it', async () => {
  const m = mount();
  m.server = context({ space: { budget: { amount: 5 } } });
  m.server.phases[1].work = { done: 1, total: 2 };
  m.ears.look();
  await settle();
  assert.deepEqual(m.names(), ['phaseStates', 'space']);
  m.ears.heard({ space: 's1', budget: null });
  assert.deepEqual(m.events, [['space', { budget: null }]]);
});

await test('another space\'s word, and nonsense, are not heard', async () => {
  const m = mount();
  for (const d of [null, undefined, 'x', {}, { ...said(context(CHANGES.renamed), 'B'), space: 's2' }, { space: 's1' }, { space: 's1', phases: 'x' }]) m.ears.heard(d);
  await settle();
  assert.deepEqual([m.events, m.reads], [[], 0]);
});

await test('two reads at once: the newest wins, whichever answers first', async () => {
  const m = mount();
  m.held = [];
  m.ears.heard(said(context(CHANGES.renamed), 'B'));
  m.server = context(CHANGES.moved);
  m.ears.heard(said(m.server, 'C'));
  const [first, second] = m.held;
  second.res(second.now);
  await settle();
  first.res(context(CHANGES.renamed));
  await settle();
  assert.deepEqual(m.events.map(([e, d]) => [e, Array.isArray(d.phases) ? d.phases.map((p) => p.id).join(' ') : '']), [['phaseStates', 'booking planning trip'], ['phases', '']]);
});

await test('dates heard while a look is on its way are not put back by its older answer', async () => {
  const m = mount();
  m.held = [];
  m.ears.look();
  const newer = context({ space: { phases: { trip: { start: '2027-03-01' } } } });
  m.ears.heard(said(newer, 'A'));
  m.held[0].res(m.held[0].now);
  await settle();
  assert.deepEqual(m.events, [['phases', { phases: newer.space.phases, created: newer.space.createdAt }]]);
});

await test('a read that must happen is asked again when it fails, not when it is refused, and never after the module is gone', async () => {
  const later = () => new Promise((r) => setTimeout(r, 40));
  const next = context(CHANGES.renamed);
  const m = mount();
  m.server = next;
  m.fail = new Error('down');
  m.ears.heard(said(next, 'B'));
  await settle();
  assert.deepEqual([m.events, m.reads], [[], 1]);
  m.fail = null;
  await later();
  assert.deepEqual(m.names(), ['phaseStates', 'phases']);
  const reads = m.reads;
  await later();
  assert.equal(m.reads, reads, 'and then no more');
  const no = mount();
  no.fail = Object.assign(new Error('no'), { status: 403 });
  no.ears.heard(said(next, 'B'));
  await later();
  assert.equal(no.reads, 1);
  const gone = mount();
  gone.fail = new Error('down');
  gone.ears.heard(said(next, 'B'));
  await settle();
  gone.ears.stop();
  await later();
  assert.equal(gone.reads, 1);
});

await test('said before the hello was answered: read once it is; a hello again starts over', async () => {
  const m = mount(context(), { hello: false });
  m.server = context(CHANGES.renamed);
  m.ears.heard(said(m.server, 'B'));
  assert.equal(m.reads, 0);
  m.ears.hello(context()); // the answer was on its way when the set changed
  await settle();
  assert.deepEqual(m.names(), ['phaseStates', 'phases']);
  m.held = [];
  m.ears.look();
  m.ears.hello(copy(m.server));
  m.held[0].res(context());
  await settle();
  assert.deepEqual(m.events, [], 'a read of the page before says nothing');
  const env = mount(context(), { hello: false });
  env.ears.hello(null);
  env.ears.heard(said(m.server, 'B'));
  env.ears.look();
  await settle();
  assert.deepEqual([env.events, env.reads], [[], 0], 'outside a space there is nothing to hear');
});

// --- the SDK --------------------------------------------------------------------------------------------------------

const sdkSrc = read('public/sdk/host.js');
// host.phases(), phaseChoices, phaseTimeline, phasePace, phasesCover and the two listeners, as they are written, over `info`.
function sdk(info, { cover = null } = {}) {
  const heard = {};
  const env = { info, global: { Phases: P }, phaseRule: () => P, call: async () => cover, heard };
  const pick = (from, to) => cut(sdkSrc, from, to);
  const body = `let info = env.info; const { global, phaseRule, call } = env;
    const host = { on: (e, fn) => { env.heard[e] = fn; }, space: () => (info && info.space) || null,
      ${pick('    phases: () => {\n', '\n    },\n')}
      ${pick('    phasesCover: async (day) => {\n', '\n    },\n')}
      util: { ymd: () => '2027-01-15',
        ${pick('      phaseTimeline: (o) => {\n', '\n      },\n')}
        ${pick('      phasePace: (id, o) => {\n', '\n      },\n')}
        ${pick('      phaseChoices: (held) => {\n', '\n      },\n')}
      } };
    ${pick("  host.on('phases', (e) => {\n", '\n  });\n')}
    ${pick("  host.on('phaseStates', (e) => {\n", '\n  });\n')}
    return host;`;
  const h = new Function('env', body)(env);
  // The order a mount sends them in.
  h.hear = (c) => {
    heard.phaseStates({ phases: copy(c.phases), measure: c.phaseMeasure, gone: copy(c.gone), dates: copy(c.space.phases) });
    const between = { choices: h.util.phaseChoices(), dates: copy(h.space().phases) };
    const e = { phases: copy(c.space.phases), created: c.space.createdAt };
    heard.phases(e);
    return { between, timeline: e.timeline };
  };
  return h;
}
const helloOf = (c) => ({ space: copy(c.space), phases: copy(c.phases), phaseMeasure: c.phaseMeasure, gone: copy(c.gone) });

await test('host.phases() has `gone` beside `measure`, a copy, and [] when there is none', () => {
  const h = sdk(helloOf(context(CHANGES.removed)));
  assert.deepEqual([h.phases().measure, h.phases().gone, h.phases().map((p) => p.id)], ['dates', [{ id: 'booking', label: 'Booking' }], ['planning', 'trip']]);
  h.phases().gone[0].label = 'x';
  assert.equal(h.phases().gone[0].label, 'Booking');
  assert.deepEqual(sdk(null).phases().gone, []);
  assert.match(host, /gone: Array\.isArray\(contextInfo\.gone\) \? contextInfo\.gone : \[\],/, 'the hello carries it');
});

await test('phaseChoices: in order, skipped left out, the object\'s own always kept and named for what it is', () => {
  const c = context({ gone: [{ id: 'visa', label: 'Visa' }], space: { phases: { booking: { skipped: true } } } });
  const h = sdk(helloOf(c));
  const words = (held) => h.util.phaseChoices(held).map((p) => `${p.id}: ${p.label}`);
  const base = ['planning: Planning', 'trip: Trip'];
  for (const held of [undefined, null, '', 'planning', 7, {}]) assert.deepEqual(words(held), base, String(held));
  assert.deepEqual(words('booking'), [base[0], 'booking: Booking (skipped)', base[1]]);
  assert.deepEqual(words('visa'), [...base, 'visa: Visa (removed)']);
  assert.deepEqual(words('constructor'), [...base, 'constructor: A phase that is gone']);
  assert.deepEqual(Object.keys(h.util.phaseChoices('visa').at(-1)), ['id', 'label']);
});

await test('phaseChoices: null when there is no field to draw', () => {
  const off = { ...helloOf(context()), phases: [], space: { ...context().space, phases: {} } };
  assert.equal(sdk(off).util.phaseChoices('booking'), null, 'hidden, or no phases');
  assert.equal(sdk({ ...helloOf(context()), space: null }).util.phaseChoices(), null, 'outside a space');
  assert.equal(sdk(null).util.phaseChoices(), null, 'before the hello');
});

await test('every phase reader answers the set heard: renamed, removed, hidden, shown', () => {
  const h = sdk(helloOf(context()));
  const labels = (bands) => bands.map((b) => `${b.label}${b.dated ? '' : ' -'}`);
  let got = h.hear(context(CHANGES.renamed));
  assert.deepEqual([labels(got.timeline), labels(h.util.phaseTimeline())], [['Planning', 'Booking', 'City break'], ['Planning', 'Booking', 'City break']]);
  got = h.hear(context(CHANGES.removed));
  assert.deepEqual(labels(got.timeline), ['Planning', 'Trip']);
  assert.deepEqual([got.between.choices.map((p) => p.id), got.between.dates], [['planning', 'trip'], { trip: DATES.trip }], 'by phaseStates the dates are the new ones too');
  assert.equal(h.util.phaseChoices('booking').at(-1).label, 'Booking (removed)');
  const off = context({ space: { phases: {} } });
  off.phases = [];
  got = h.hear(off);
  assert.deepEqual([got.timeline, h.phases().length, h.phases().gone, h.space().phases, h.util.phasePace('trip'), h.util.phaseChoices('trip')], [[], 0, [], {}, null, null]);
  got = h.hear(context());
  assert.deepEqual(labels(got.timeline), ['Planning', 'Booking', 'Trip']);
});

await test('phasesCover: the answer has every date the space keeps; the module gets those of its phases', async () => {
  const c = context(CHANGES.removed);
  const h = sdk(helloOf(c), { cover: { phases: { booking: DATES.booking, trip: { start: '2027-02-01', end: '2027-02-09' } } } });
  const want = { trip: { start: '2027-02-01', end: '2027-02-09' } };
  assert.deepEqual(await h.phasesCover('2027-02-09'), want);
  assert.deepEqual(h.space().phases, want);
  assert.equal(await sdk(helloOf(c)).phasesCover('2027-02-01'), null);
});

await test('shownDates: only the phases given, in their order, and nothing inherited', () => {
  assert.deepEqual(P.shownDates([{ id: 'b' }, { id: 'a' }, { id: 'toString' }], { a: { start: '1' }, b: {}, c: {} }), { b: {}, a: { start: '1' } });
  assert.equal(JSON.stringify(P.shownDates([{ id: 'b' }, { id: 'a' }], { a: 1, b: 2 })), '{"b":2,"a":1}');
  for (const [phases, dates] of [[null, DATES], [SET, null], [[], DATES], [SET, 'x']]) assert.deepEqual(P.shownDates(phases, dates), {});
});

// --- the space page -------------------------------------------------------------------------------------------------

const page = read('public/space.js');
// announcePhases, refreshSpaceLook and followPhaseSet as they are written, over a page's own state `s`.
function spacePage(s) {
  const body = `with (s) {
    ${cut(page, 'let phasesSaid = \'\';\nfunction announcePhases() {', '\n}\n')}
    ${cut(page, 'let lookAsked = 0;\n', '\n}\n')}
    ${cut(page, 'let lookFor = null;\nfunction followPhaseSet() {', '\n}\n')}
    return { announcePhases, refreshSpaceLook, followPhaseSet };
  }`;
  return new Function('s', body)(s);
}
function openPage(look = { phases: SET, phaseMeasure: 'dates' }) {
  const record = { id: 's1', createdAt: 'then', phases: { ...copy(DATES), visa: { start: '2026-01-01' } }, phaseStamp: 'A' };
  const s = { said: [], posted: 0, reads: 0, look, record, currentSpace: { id: 's1' }, viewingHome: false, entered: true, heldLook: null, now: 1000, spaceLook: { id: 's1', look, stamp: 'A' }, phasesChannel: null };
  s.window = { dispatchEvent: (e) => s.said.push(copy(e.detail)) };
  s.phasesChannel = { postMessage: () => { s.posted += 1; } };
  s.CustomEvent = class { constructor(type, o) { this.detail = o.detail; } };
  s.Date = { now: () => s.now };
  s.phaseRule = () => P;
  s.phaseSpaceRecord = () => s.record;
  s.lookSpaceOf = (r, id) => id;
  s.fetchSpaceLook = async () => { s.reads += 1; return s.look; };
  s.spaceDash = { again: () => { s.dash = (s.dash || 0) + 1; } };
  s.p = spacePage(s);
  s.adoptLook = (id, l, stamp) => { s.spaceLook = { id, look: l, stamp }; s.p.announcePhases(); };
  s.poll = async () => { s.p.announcePhases(); s.p.followPhaseSet(); await settle(); };
  return s;
}

await test('the page says the set and only the dates of its phases, once, here and to the pop-outs', async () => {
  const s = openPage();
  await s.poll();
  await s.poll();
  assert.deepEqual([s.said, s.posted, s.reads], [[{ space: 's1', phases: DATES, created: 'then', set: { phases: SET, measure: 'dates' }, stamp: 'A' }], 1, 0]);
});

await test('a new stamp: nothing is said until the look is read, then all of it, with one read', async () => {
  const s = openPage();
  await s.poll();
  s.said.length = 0;
  s.record = { ...s.record, phaseStamp: 'B', phases: { trip: { start: '2027-05-01' }, booking: { start: '2027-04-01' } } };
  s.look = { phases: CHANGES.removed.phases, phaseMeasure: 'goals' };
  s.p.announcePhases();
  assert.deepEqual(s.said, [], 'the new dates are not said with the old set');
  s.p.followPhaseSet();
  s.p.followPhaseSet();
  await settle();
  await s.poll();
  assert.equal(s.dash, 1, 'the Dashboard reads again');
  assert.deepEqual([s.reads, s.said], [1, [{ space: 's1', phases: { trip: { start: '2027-05-01' } }, created: 'then', set: { phases: CHANGES.removed.phases, measure: 'goals' }, stamp: 'B' }]]);
});

await test('hidden: an empty set and no dates are said', async () => {
  const s = openPage();
  s.record.phaseStamp = 'OFF';
  s.look = { phases: [], phaseMeasure: 'dates' };
  await s.poll();
  assert.deepEqual(s.said.map((d) => [d.phases, d.set.phases]), [[{}, []]]);
});

await test('a look that can\'t be read keeps what the page has, and is asked again after a while', async () => {
  const s = openPage();
  const kept = s.spaceLook;
  s.record.phaseStamp = 'B';
  s.look = null;
  await s.poll();
  await s.poll();
  assert.deepEqual([s.reads, s.spaceLook, s.said], [1, kept, []]);
  s.now += 15001;
  s.look = { phases: [], phaseMeasure: 'dates' };
  await s.poll();
  assert.deepEqual([s.reads, s.spaceLook.stamp, s.said.length], [2, 'B', 1]);
});

await test('with Home over the space, the look waits for Back and the modules (a pop-out) still hear', async () => {
  const s = openPage();
  s.viewingHome = true;
  s.heldLook = s.spaceLook;
  s.spaceLook = null;
  s.record.phaseStamp = 'B';
  s.look = { phases: CHANGES.renamed.phases, phaseMeasure: 'dates' };
  await s.poll();
  assert.deepEqual([s.spaceLook, s.heldLook.stamp, s.said.map((d) => d.set.phases[2].label)], [null, 'B', ['City break']]);
});

await test('not entered yet, an aside, a space not listed, another space\'s look: nothing said or read', async () => {
  for (const over of [{ entered: false }, { currentSpace: { id: 'a1', isAside: true }, record: null }, { currentSpace: { id: 's1', pending: true } }]) {
    const s = openPage();
    s.record.phaseStamp = 'B';
    Object.assign(s, over);
    await s.poll();
    assert.deepEqual([s.said, s.reads], [[], 0], JSON.stringify(over));
  }
  const s = openPage();
  s.spaceLook = { ...s.spaceLook, id: 's0' };
  s.p.announcePhases();
  assert.deepEqual(s.said, []);
});

await test('the page is wired: each presence read follows the set, and a save of it in Set up is said with its own look', () => {
  assert.match(cut(page, 'async function loadPresence() {', '\n}\n'), /updatePhaseChip\(\);[^\n]*\n\s*followPhaseSet\(\);/);
  const saved = cut(page, 'function setupSaved(', '\n}\n');
  assert.match(saved, /const setMoved = \['template', 'phaseSet', 'phasesOff'\]\.some\(\(k\) => saved\.includes\(k\)\);/);
  assert.match(saved, /if \(setMoved && spaceLook\) spaceLook\.stamp = null;[^\n]*\n\s*announcePhases\(\);/, 'the old set is not said with the new dates');
  assert.match(saved, /if \(setMoved \|\| saved\.includes\('call'\)\) refreshSpaceLook\(\);/);
  for (const call of ['adoptLook(lookId, lookIn, lookStamp);', 'adoptLook(heldLook.id, heldLook.look, heldLook.stamp);']) assert.ok(page.includes(call), call);
});

if (failed) {
  console.error(`check-space-phases-sdk: ${failed} of ${n + failed} failed`);
  process.exit(1);
}
console.log(`check-space-phases-sdk: OK (${n} checks)`);
