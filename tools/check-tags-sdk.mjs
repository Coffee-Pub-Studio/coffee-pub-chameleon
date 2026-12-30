#!/usr/bin/env node
/*
 * check-tags-sdk.mjs -- host.tags, the SDK half of the shared tags (documentation/plans/plan-tags.md, "SDK"; step 2).
 *
 * Runs on its own, no browser and no server: it slices the real source out of public/sdk/host.js (makeTags), public/module-host.js
 * (the bridge's tags.list and tags.add, cleanTag, the 'tags' stream event) and public/space-setup.js (the Tags section) and runs it
 * against stand-ins, and reads the rest as text. What it holds:
 *   - a tag's colour is '#rrggbb' or none (plan-colour-picker.md, decision 30): the SDK and the bridge keep only that, an old tone
 *     name reads as plain; paintTag draws the fill with readable words (host.util.readableOn), system.css holds no tone list;
 *   - the bridge lets only a module whose manifest says "tags": true in, only in a space, asks the server on its behalf
 *     (`from`) and passes on only a tag of the right shape; the mounts hand the flag over; for-space sends it;
 *   - the stream's 'tags' event reaches only a module that opted in, for its own space, cleaned;
 *   - the SDK keeps the list current from the event, chip() draws a name with textContent in the tag's colour, filterOptions() gives a
 *     toolbar's options, add() refuses a colour that is not #rrggbb before asking, and a server refusal reaches the module as it came;
 *   - the rules for the tag ids on an object (tagRules, moved here from Documents): cleaned, known, a change applied, counted and
 *     matched, one copy that host.tags gives a page (against the list as it is now) and ctx.util.tags a module's action; and names to
 *     ids (ctx.util.tags.named), with the refusal that lists the tags there are;
 *   - host.tags.commit, the one way a page saves a tag change (moved here from Documents and Study Guide): applied to what is stored
 *     now and written with the version read, read again on a 409 up to 4 times, in order for one key, the record's shape the module's;
 *     no bundled module keeps a copy;
 *   - no tag text goes through innerHTML (SDK, bridge, Set up);
 *   - Set up's Tags section calls the server's routes, asks before deleting, and shows the server's sentence; its colour is the SDK's
 *     colour field (no opacity) with "No colour" beside it, and its chips are drawn by the SDK's paintTag.
 *
 *   node tools/check-tags-sdk.mjs
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { cleanColor, LIMITS, ID_RE } = require('../server/tags.js');
const rd = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const slice = (file, from, to) => {
  const src = rd(file);
  const a = src.indexOf(from);
  const b = src.indexOf(to, a + from.length);
  if (a === -1 || b === -1) { console.error(`check-tags-sdk: could not find "${from}" ... "${to}" in ${file}`); process.exit(1); }
  return src.slice(a, b + to.length);
};
let failed = 0;
let n = 0;
const pending = [];
const test = (name, fn) => {
  const bad = (err) => { failed += 1; console.error(`check-tags-sdk: ${name}: ${err.stack || err.message}`); };
  try { const r = fn(); if (r && typeof r.then === 'function') pending.push(r.then(() => { n += 1; }, bad)); else n += 1; } catch (err) { bad(err); }
};

const host = rd('public/sdk/host.js');
const bridge = rd('public/module-host.js');
const setup = rd('public/space-setup.js');
const css = rd('public/sdk/system.css');
const makeSrc = slice('public/sdk/host.js', '  const TAG_HEX = ', '  host.tags = makeTags();');
const rulesSrc = slice('public/sdk/host.js', '  // tags:start', '  // tags:end');
const { tagRules, utilTags } = new Function(`${rulesSrc}\nreturn { tagRules, utilTags };`)();
// paintTag and what it stands on: the colour picker's pure block (colourReadableOn) and paintTag itself, run in Node.
const colourBlock = slice('public/sdk/host.js', '  // colour:start', '  // colour:end');
const paintSrc = slice('public/sdk/host.js', '  function paintTag(el, color) {', '\n    return el;\n  }');
const paintTag = new Function(`${colourBlock}\n${paintSrc}\nreturn paintTag;`)();
const fakeEl = () => {
  const style = new Map();
  return {
    className: '', dataset: {}, children: [], textContent: '', style: { setProperty: (k, v) => style.set(k, v), removeProperty: (k) => style.delete(k), get: (k) => style.get(k) },
    appendChild(c) { this.children.push(c); return c; },
    removeAttribute(a) { const k = a.replace(/^data-/, '').replace(/-([a-z])/g, (_, c) => c.toUpperCase()); delete this.dataset[k]; },
  };
};

test('a tag\'s colour is #rrggbb or none, one rule in the server, the SDK and the bridge; paintTag draws it with readable words', () => {
  assert.equal(/TONES|tagTone|tag-tone/.test(rd('server/tags.js')), false, 'no tone list in the server');
  assert.equal(/TAG_TONES|tagTone/.test(makeSrc), false, 'no tone list in the SDK');
  assert.equal(/TAG_TONES/.test(bridge), false, 'no tone list in the bridge');
  const tagsPart = slice('public/space-setup.js', '  const TAG_NO_COLOUR = ', '  const TAB_HTML = {');
  assert.equal(/TAG_TONES|tagTone|select/.test(tagsPart) || /TAG_TONES|tagTone/.test(setup), false, 'no tone dropdown in Set up');
  assert.equal(/data-tag-tone/.test(css), false, 'system.css draws no tone by name');
  assert.match(makeSrc, /const TAG_HEX = \/\^#\[0-9a-f\]\{6\}\$\/;/);
  assert.match(bridge, /export const TAG_HEX = \/\^#\[0-9a-f\]\{6\}\$\/;/);
  for (const [given, kept] of [['#2F6CBF', '#2f6cbf'], ['#00ff00', '#00ff00'], ['', ''], ['red', null], ['#fff', null]]) {
    const c = cleanColor(given);
    assert.equal(kept === null ? Boolean(c.error) : c.color === kept, true, `server: ${given}`);
  }
  // The look: a colour is the fill with white or near-black words, whichever reads; no colour is the plain chip.
  const dark = paintTag(fakeEl(), '#1a237e');
  assert.equal(dark.dataset.tagFill, '');
  assert.equal('tone' in dark.dataset, false, 'a coloured tag is not a tone');
  assert.equal(dark.style.get('--tag-fill'), '#1a237e');
  assert.equal(dark.style.get('--tag-ink'), '#ffffff');
  const light = paintTag(fakeEl(), '#ffeb3b');
  assert.equal(light.style.get('--tag-ink'), '#0a0a0a');
  for (const plain of ['', 'red', '#FFF', null, undefined, 'url(x)']) {
    const p = paintTag(paintTag(fakeEl(), '#1a237e'), plain);
    assert.equal(p.dataset.tone, 'neutral', `plain: ${plain}`);
    assert.equal('tagFill' in p.dataset, false);
    assert.equal(p.style.get('--tag-fill'), undefined);
  }
  assert.match(css, /\.sdk-chip-tag\[data-tag-fill\] \{\s*background: var\(--tag-fill\);\s*color: var\(--tag-ink\);/);
  assert.match(css, /\.sdk-chip-dot\[data-tag-fill\] \{ --chip-tone: var\(--tag-fill\);/);
  assert.match(host, /global\.hostColour = \{[^}]*\bpaintTag\b[^}]*\};/, 'a page draws a tag with the same piece');
  // The toolbar's filter options keep a tag's colour: the cleaner takes '#rrggbb' as well as the tint names, the Filters menu hands
  // it to the menu as `colour`, and the menu draws the dot with paintTag.
  const chrome = rd('public/module-chrome.js');
  assert.match(chrome, /if \(TINT\.test\(o\?\.tint \|\| ''\)\) opt\.tint = o\.tint;\s*else if \(HEX\.test\(o\?\.tint \|\| ''\)\) opt\.tint = o\.tint\.toLowerCase\(\);/);
  assert.match(rd('public/filters-menu.js'), /\? \{ colour: o\.tint \}/);
  const menu = rd('public/host-menu.js');
  assert.match(menu, /dot\.className = 'sdk-chip-dot host-menu-dot';/);
  assert.match(menu, /hostColour\.paintTag/);
});

const cleanSrc = slice('public/module-host.js', 'export const TAG_HEX', 'export const cleanTagList = (list) => (Array.isArray(list) ? list : []).slice(0, 200).map(cleanTag).filter(Boolean);').replace(/export /g, '');
const { cleanTag, cleanTagList } = new Function(`${cleanSrc}\nreturn { cleanTag, cleanTagList };`)();

test('the bridge passes on only a tag of the right shape', () => {
  assert.deepEqual(cleanTag({ id: 'abcd1234ef', name: 'ski-trip', color: '#2a62b0', by: 'x', at: 'y' }), { id: 'abcd1234ef', name: 'ski-trip', color: '#2a62b0' });
  for (const c of ['blue', 'pink-ish', '#FFF', '#2A62B0', 7]) assert.deepEqual(cleanTag({ id: 'abcd1234ef', name: 'été', color: c }), { id: 'abcd1234ef', name: 'été', color: '' }, `${c}: a colour that is not #rrggbb is plain`);
  for (const bad of [null, 'x', [], {}, { id: 'ABCD1234', name: 'a' }, { id: 'abc', name: 'a' }, { id: 'abcd1234ef', name: '' }, { id: 'abcd1234ef', name: '<b>x</b>' },
    { id: 'abcd1234ef', name: 'a&b' }, { id: 'abcd1234ef', name: 'x'.repeat(25) }, { id: 'abcd1234ef', name: 'a b' }, { id: 'abcd1234ef', name: 7 }, { id: '../../etc/pass', name: 'a' }]) {
    assert.equal(cleanTag(bad), null, JSON.stringify(bad));
  }
  assert.equal(cleanTagList(new Array(500).fill({ id: 'abcd1234ef', name: 'a' })).length, 200);
  assert.deepEqual(cleanTagList('nope'), []);
});

test('the bridge: only a module that says "tags": true, only in a space, on its own behalf, as a guest with the pass', async () => {
  const handlers = slice('public/module-host.js', "    async 'tags.list'() {", "      return tag;\n    },");
  const place = slice('public/module-host.js', '  const tagsPlace = () => {', '\n  };');
  const make = (module, scope, spaceId, keyed, guestToken, api) => new Function('module', 'scope', 'spaceId', 'keyed', 'guestToken', 'api', 'word', 'cleanTag', 'cleanTagList', 'URLSearchParams',
    `${place}\nreturn { ${handlers} };`)(module, scope, spaceId, keyed, guestToken, api, (w, o) => (o && o.a ? 'a space' : w), cleanTag, cleanTagList, URLSearchParams);
  const calls = [];
  const api = async (method, url, body) => { calls.push({ method, url, body }); return method === 'GET' ? { tags: [{ id: 'abcd1234ef', name: 'a', color: '#c0392b' }, { id: 'bad', name: '<i>' }] } : { tag: { id: 'abcd1234ef', name: 'ski', color: '' } }; };
  const h = make({ id: 'docs', tags: true }, 'space', 'sp1', null, null, api);
  assert.deepEqual(await h['tags.list'](), [{ id: 'abcd1234ef', name: 'a', color: '#c0392b' }], 'a malformed tag is left out');
  assert.equal(calls[0].url, '/api/spaces/sp1/tags?from=docs');
  assert.deepEqual(await h['tags.add']({ name: 'ski', color: '#2a62b0' }), { id: 'abcd1234ef', name: 'ski', color: '' });
  assert.deepEqual(calls[1], { method: 'POST', url: '/api/spaces/sp1/tags', body: { from: 'docs', name: 'ski', color: '#2a62b0' } }, 'the module is named by the host, never by the module');
  await h['tags.add']({ name: 'ski' });
  assert.equal('color' in calls[2].body, false);
  await assert.rejects(() => h['tags.add']({ name: 5 }), (e) => e.status === 400);
  const g = make({ id: 'docs', tags: true }, 'space', 'sp1', null, 'g tok/1', api);
  await g['tags.list']();
  assert.equal(calls.at(-1).url, '/api/spaces/sp1/tags?from=docs&guest=g+tok%2F1');
  await g['tags.add']({ name: 'x' });
  assert.equal(calls.at(-1).url, '/api/spaces/sp1/tags?guest=g%20tok%2F1');
  const before = calls.length;
  for (const [what, bad, status] of [['no flag', make({ id: 'docs' }, 'space', 'sp1', null, null, api), 403], ['flag false', make({ id: 'docs', tags: false }, 'space', 'sp1', null, null, api), 403],
    ['flag as text', make({ id: 'docs', tags: 'true' }, 'space', 'sp1', null, null, api), 403], ['environment page', make({ id: 'docs', tags: true }, 'environment', null, null, null, api), 400],
    ['keyed page', make({ id: 'docs', tags: true }, 'space', 'sp1', { path: 'x' }, null, api), 400]]) {
    await assert.rejects(() => bad['tags.list'](), (e) => e.status === status, `list: ${what}`);
    await assert.rejects(() => bad['tags.add']({ name: 'a' }), (e) => e.status === status, `add: ${what}`);
  }
  assert.equal(calls.length, before, 'a refused call never reached the server');
  // A server refusal reaches the module as the server said it.
  const refused = make({ id: 'docs', tags: true }, 'space', 'sp1', null, null, async () => { throw Object.assign(new Error('This list already holds 200 tags. Delete one first.'), { status: 409 }); });
  await assert.rejects(() => refused['tags.add']({ name: 'a' }), (e) => e.status === 409 && /200 tags/.test(e.message));
});

test('the bridge: the mounts hand the flag over and for-space sends it; the stream event reaches only an opted-in module in its space', () => {
  assert.match(rd('public/canvas.js'), /module: \{ id: m\.id, version: m\.version, scope: m\.scope, budget: m\.budget === true, tags: m\.tags === true, comments: m\.comments === true, content: m\.content, name: m\.name \},/);
  assert.match(rd('public/module.js'), /module: \{ id: mod\.id, version: mod\.version, scope: mod\.scope, budget: mod\.budget === true, tags: mod\.tags === true, comments: mod\.comments === true, content: mod\.content, name: mod\.name \},/);
  assert.match(rd('server/index.js'), /tags: manifest\.tags === true, scope: manifest\.scope, runMode/, 'GET /api/modules/for-space says which modules opted in');
  assert.match(rd('public/module-stream.js'), /STREAM_TYPES = Object\.freeze\(\[[^\]]*'tags'[^\]]*\]\)/, 'the shared stream listens for it, or the event never leaves the page (public/module-stream.js)');
  const ev = slice('public/module-host.js', "    if (type === 'tags') {", '      return;\n    }');
  assert.match(ev, /module\.tags === true && scope === 'space' && !keyed && spaceId && d && d\.spaceId === spaceId && tag && TAG_OPS\.includes\(d\.op\)/);
  assert.ok(bridge.indexOf("if (type === 'tags') {") < bridge.indexOf("if (type !== 'bus' && type !== 'action'"), 'handled before the module filter, which would drop it');
  const run = (module, scope, spaceId, d, keyed = null) => {
    const sent = [];
    new Function('module', 'scope', 'spaceId', 'keyed', 'send', 'cleanTag', 'TAG_OPS', 'd', 'type', `${ev.replace(/return;\n    }$/, '}')}`)(module, scope, spaceId, keyed, (e, x) => sent.push([e, x]), cleanTag, ['added', 'changed', 'removed'], d, 'tags');
    return sent;
  };
  const tag = { id: 'abcd1234ef', name: 'ski', color: '#c0392b', by: 'secret' };
  assert.deepEqual(run({ tags: true }, 'space', 'sp1', { op: 'added', spaceId: 'sp1', tag }), [['tags', { op: 'added', tag: { id: 'abcd1234ef', name: 'ski', color: '#c0392b' } }]]);
  assert.deepEqual(run({ tags: false }, 'space', 'sp1', { op: 'added', spaceId: 'sp1', tag }), [], 'a module that did not opt in');
  assert.deepEqual(run({ tags: true }, 'space', 'sp1', { op: 'added', spaceId: 'sp2', tag }), [], 'another space');
  assert.deepEqual(run({ tags: true }, 'environment', null, { op: 'added', spaceId: 'sp1', tag }), [], 'an environment page');
  assert.deepEqual(run({ tags: true }, 'space', 'sp1', { op: 'added', spaceId: 'sp1', tag }, { path: 'x' }), [], 'a keyed page, even one mounted in a space');
  for (const bad of [undefined, null, 7, {}, ['sp1'], true]) assert.deepEqual(run({ tags: true }, 'space', 'sp1', { op: 'added', spaceId: bad, tag }), [], `spaceId ${JSON.stringify(bad)}`);
  assert.deepEqual(run({ tags: true }, 'space', 'sp1', { op: 'added', tag }), [], 'no spaceId');
  assert.deepEqual(run({ tags: true }, 'space', 'sp1', null), [], 'no data');
  assert.deepEqual(run({ tags: true }, 'space', 'sp1', { op: 'explode', spaceId: 'sp1', tag }), [], 'an unknown op');
  assert.deepEqual(run({ tags: true }, 'space', 'sp1', { op: 'added', spaceId: 'sp1', tag: { id: 'abcd1234ef', name: '<script>' } }), [], 'a tag of the wrong shape');
});

// A stand-in for the SDK around makeTags: the call to the page, the event bus, the DOM it draws a chip with.
function sdkWith(callImpl, storage) {
  const listeners = new Map();
  const hostStub = { on: (e, fn) => { if (!listeners.has(e)) listeners.set(e, new Set()); listeners.get(e).add(fn); }, util: { word: () => 'object' }, storage, tags: null };
  const document = { createElement: () => fakeEl() };
  const calls = [];
  const call = async (m, p) => { calls.push([m, p]); return callImpl(m, p); };
  const make = new Function('host', 'call', 'readyPromise', 'document', 'openMenu', 'closeMenu', 'editorAt', 'env', 'menuStep', 'window', 'menuIcon', 'paintTag', `${rulesSrc}\n${makeSrc}\nreturn host.tags;`);
  hostStub.tags = make(hostStub, call, Promise.resolve(), document, null, () => {}, () => null, { root: document, rootElement: {} }, () => 0, {}, async () => '<svg/>', paintTag);
  return { tags: hostStub.tags, calls, hear: (e, d) => { for (const fn of listeners.get(e) || []) fn(d); }, listeners };
}
const T = (id, name, color = '') => ({ id, name, color });

test('host.tags: list is kept and current; chip uses textContent in the tag\'s colour; filterOptions are toolbar options in its colour', async () => {
  const s = sdkWith(async (m) => (m === 'tags.list' ? [T('aaaaaaaa11', 'zebra', '#c0392b'), T('bbbbbbbb22', 'apple'), T('cccccccc33', 'old', 'teal'), { id: 'x', name: '<b>' }] : null));
  assert.equal(s.tags.chip('aaaaaaaa11'), null, 'before list() there is nothing to draw');
  const list = await s.tags.list();
  assert.deepEqual(list.map((t) => t.name), ['apple', 'old', 'zebra'], 'in name order, a bad shape left out');
  assert.equal(list[1].color, '', 'an old tone name is plain');
  await s.tags.list();
  assert.equal(s.calls.filter(([m]) => m === 'tags.list').length, 1, 'kept, not asked again');
  const chip = s.tags.chip('aaaaaaaa11');
  assert.equal(chip.className, 'sdk-chip-tag');
  assert.equal('tone' in chip.dataset, false);
  assert.equal(chip.dataset.tagFill, '');
  assert.equal(chip.style.get('--tag-fill'), '#c0392b');
  assert.equal(chip.style.get('--tag-ink'), '#ffffff');
  assert.equal(chip.children[0].textContent, 'zebra', 'the name is text');
  assert.equal(s.tags.chip('bbbbbbbb22').dataset.tone, 'neutral');
  assert.equal(s.tags.chip('nope0000'), null, 'a dead id');
  assert.equal(s.tags.chip({}), null);
  assert.deepEqual(s.tags.filterOptions({ aaaaaaaa11: 3, bbbbbbbb22: 0, dddddddd99: 9 }), [
    { id: 'bbbbbbbb22', label: 'apple', default: false, count: 0 },
    { id: 'aaaaaaaa11', label: 'zebra', default: false, count: 3, tint: '#c0392b' },
  ], 'only tags that are counts, in name order; a tag\'s colour as its tint, a plain tag none');
  assert.deepEqual(s.tags.filterOptions(new Map([['bbbbbbbb22', 2]])).map((o) => o.id), ['bbbbbbbb22']);
  assert.deepEqual(s.tags.filterOptions(null), []);
  // The event first, then the module's: rename, recolour, delete, add.
  s.hear('tags', { op: 'changed', tag: T('bbbbbbbb22', 'banana', '#0b7a84') });
  assert.equal(s.tags.chip('bbbbbbbb22').children[0].textContent, 'banana');
  assert.equal(s.tags.chip('bbbbbbbb22').style.get('--tag-fill'), '#0b7a84');
  s.hear('tags', { op: 'removed', tag: T('aaaaaaaa11', 'zebra', '#c0392b') });
  s.hear('tags', { op: 'removed', tag: T('cccccccc33', 'old') });
  assert.equal(s.tags.chip('aaaaaaaa11'), null);
  s.hear('tags', { op: 'added', tag: T('dddddddd44', 'new') });
  assert.deepEqual((await s.tags.list()).map((t) => t.name), ['banana', 'new']);
  s.hear('tags', { op: 'added', tag: { id: 'zz', name: '<i>' } });
  s.hear('tags', { op: 'weird', tag: T('eeeeeeee55', 'no') });
  assert.equal((await s.tags.list()).length, 2, 'a bad event changes nothing');
  assert.equal((await s.tags.list({ fresh: true })).length, 3, 'fresh is what the server sends');
  assert.equal(s.calls.filter(([m]) => m === 'tags.list').length, 2, 'fresh asks again');
  assert.equal(s.listeners.get('tags').size, 1, 'the SDK listens once, first');
});

const T1 = 'tagaaaa1', T2 = 'tagbbbb2', T3 = 'tagcccc3';
const here = [T1, T2, T3].map((id) => ({ id }));
const many = Array.from({ length: 12 }, (_, i) => `tagnum${String(i).padStart(2, '0')}`);

test('the tags on an object: ids cleaned strictly (shape, duplicates, 8 at most, never a name), dead ids known as such', () => {
  assert.ok(Object.isFrozen(tagRules));
  assert.equal(tagRules.max, LIMITS.perObject, 'the server\'s limit');
  assert.match(rulesSrc, new RegExp(`const TAG_ID = ${ID_RE.toString().replace(/[/\\^$*+?.()|[\]{}]/g, '\\$&')};`), 'the server\'s shape of an id');
  assert.deepEqual(tagRules.clean([T1, T1, 'ski-trip', 'Short', 'UPPERCASE1', 5, null, {}, '<b>x</b>', T2]), [T1, T2]);
  for (const bad of ['nope', null, undefined, {}]) assert.deepEqual(tagRules.clean(bad), []);
  assert.deepEqual(tagRules.clean(many), many.slice(0, 8));
  assert.deepEqual(tagRules.clean(['a'.repeat(13), 'a'.repeat(7), 'a'.repeat(8), 'a'.repeat(12)]), ['a'.repeat(8), 'a'.repeat(12)]);
  assert.deepEqual(tagRules.known([T1, 'deleted01', T2], here), [T1, T2]);
  for (const none of [[], new Map(), null, undefined]) assert.deepEqual(tagRules.known([T1], none), []);
  assert.deepEqual(tagRules.known([T1, T2], new Map([[T2, 1]])), [T2], 'a Map or a Set of ids does for the list');
  assert.deepEqual(tagRules.known([T1, T2], new Set([T1])), [T1]);
});

test('the tags on an object: a change is applied to what is stored: removals out, additions in, dead ids dropped, 8 kept', () => {
  assert.deepEqual(tagRules.delta([T1], [T1, T2]), { add: [T2], remove: [] });
  assert.deepEqual(tagRules.delta([T1, T2], [T2, T3]), { add: [T3], remove: [T1] });
  assert.deepEqual(tagRules.apply([T1], { add: [T2], remove: [] }, here), { ids: [T1, T2], full: false });
  assert.deepEqual(tagRules.apply([T1, T2], { add: [], remove: [T1] }, here), { ids: [T2], full: false });
  assert.deepEqual(tagRules.apply([T1, 'deleted01'], { add: [T2, 'deleted02'], remove: [] }, here).ids, [T1, T2]);
  assert.deepEqual(tagRules.apply([T1], null, here), { ids: [T1], full: false });
  const big = many.map((id) => ({ id }));
  const over = tagRules.apply(many.slice(0, 8), { add: [many[8]], remove: [] }, big);
  assert.deepEqual(over, { ids: many.slice(0, 8), full: true });
  assert.equal(tagRules.apply(many.slice(0, 8), { add: [many[8]], remove: [many[0]] }, big).full, false);
  assert.equal(tagRules.apply([], { add: many.slice(0, 9), remove: [] }, big).full, true, 'nine added at once never fit');
  assert.deepEqual(tagRules.apply([many[9]], { add: [], remove: many }, big).ids, [], 'every removal counts, past the eighth too');
});

test('the tags on an object: the filter is "has all of them", ignores a dead choice, and only known tags are counted', () => {
  assert.ok(tagRules.matches([T1, T2], [T1, T2], here));
  assert.ok(!tagRules.matches([T1], [T1, T2], here));
  assert.ok(tagRules.matches([], [], here));
  assert.ok(tagRules.matches([T1], ['deleted01'], here), 'a deleted chosen tag no longer filters');
  assert.ok(!tagRules.matches([], [T3], here));
  const c = tagRules.counts([[T1, T2], [T1, T1, 'deleted01'], [], null], here);
  assert.deepEqual([...c], [[T1, 2], [T2, 1]]);
});

test('host.tags gives a page the same rules against the space\'s list as it is now', async () => {
  const s = sdkWith(async () => [T(T1, 'food', '#c0392b'), T(T2, 'rain-plan')]);
  assert.deepEqual(s.tags.known([T1]), [], 'before list() no id is known');
  assert.equal(s.tags.get(T1), null);
  assert.ok(s.tags.matches([], [T1]), 'and nothing is filtered');
  await s.tags.list();
  assert.equal(s.tags.max, 8);
  assert.deepEqual(s.tags.clean([T3, 'x']), [T3]);
  assert.deepEqual(s.tags.known([T1, T3]), [T1]);
  assert.deepEqual(s.tags.delta([T1], [T2]), { add: [T2], remove: [T1] });
  assert.deepEqual(s.tags.apply([T1, T3], { add: [T2], remove: [] }), { ids: [T1, T2], full: false });
  assert.deepEqual(s.tags.filterOptions(s.tags.counts([[T1], [T1, T2], [T3]])).map((o) => [o.label, o.count]), [['food', 2], ['rain-plan', 1]]);
  assert.ok(!s.tags.matches([T1], [T1, T2]));
  assert.deepEqual(s.tags.get(T1), { id: T1, name: 'food', color: '#c0392b' });
  s.tags.get(T1).name = 'changed';
  assert.equal(s.tags.get(T1).name, 'food', 'a copy');
  s.hear('tags', { op: 'removed', tag: T(T2, 'rain-plan') });
  assert.deepEqual(s.tags.known([T1, T2]), [T1], 'a tag deleted in Set up is dropped at once');
  assert.ok(s.tags.matches([T1], [T1, T2]));
});

// A store with compare-and-set, as host.storage: set with { version } is a 409 when the record moved on. `hook` runs once, just before
// the next write: someone else writing between this page's read and its write.
function fakeStore() {
  const m = new Map();
  const copy = (v) => JSON.parse(JSON.stringify(v));
  return {
    m, sets: 0, hook: null,
    async get(k) { const e = m.get(k); return e ? { key: k, ...copy(e) } : null; },
    async set(k, v, o = {}) {
      this.sets += 1;
      if (this.hook) { const h = this.hook; this.hook = null; await h(); }
      const e = m.get(k);
      if (o.version !== undefined && (e ? e.version : 0) !== o.version) throw Object.assign(new Error('conflict'), { status: 409 });
      m.set(k, { value: copy(v), version: (e ? e.version : 0) + 1 });
      return { key: k, ...copy(m.get(k)) };
    },
  };
}
const add = (...ids) => ({ add: ids, remove: [] });
const off = (...ids) => ({ add: [], remove: ids });
// Pages of different people on one store. Two shapes: a record of its own for the tags (Documents), and tags on the object itself (Study Guide).
const pageOn = (store, tagList = [T1, T2, T3]) => sdkWith(async () => tagList.map((id, i) => T(id, `tag-${i}`)), store).tags;
const KEY = 'tags:abcd1234';
const own = (me) => ({ ids: (v) => (v && v.type === 'tags' ? v.tags : []), value: (ids) => ({ id: 'abcd1234', type: 'tags', tags: ids, by: me, at: 'n' }) });

test('host.tags.commit: two people tag one object at once and both tags stay, in a record of its own and on the object itself', async () => {
  const s = fakeStore();
  const [ann, bob] = [pageOn(s), pageOn(s)];
  const first = await ann.commit(KEY, add(T1), own('ann'));
  assert.deepEqual(first, { ids: [T1], full: false, value: { id: 'abcd1234', type: 'tags', tags: [T1], by: 'ann', at: 'n' }, version: 1 }, 'made when there was none');
  s.hook = () => bob.commit(KEY, add(T3), own('bob'));
  assert.deepEqual((await ann.commit(KEY, add(T2), own('ann'))).ids, [T1, T3, T2]);
  assert.deepEqual(s.m.get(KEY), { value: { id: 'abcd1234', type: 'tags', tags: [T1, T3, T2], by: 'ann', at: 'n' }, version: 3 });
  s.hook = () => bob.commit(KEY, off(T3), own('bob'));
  await ann.commit(KEY, off(T1), own('ann'));
  assert.deepEqual(s.m.get(KEY).value.tags, [T2], 'two removals both stand');
  // On the object: the rest of the record is what is stored now, never what this page read before.
  await s.set('deck:d1', { id: 'd1', title: 'Cells', tags: [T1] });
  s.hook = () => s.set('deck:d1', { id: 'd1', title: 'Renamed', draft: false, tags: [T1, T3] });
  assert.deepEqual((await ann.commit('deck:d1', add(T2))).value, { id: 'd1', title: 'Renamed', draft: false, tags: [T1, T3, T2] });
  await s.set('deck:d2', { id: 'd2' });
  assert.deepEqual((await ann.commit('deck:d2', add(T2))).ids, [T2], 'an object with no tags yet');
});

test('host.tags.commit: gives up with the last 409 after 4 tries, other refusals at once; nothing there, nothing written', async () => {
  const refuse = (status) => ({ sets: 0, async get() { return null; }, async set() { this.sets += 1; throw Object.assign(new Error('no'), { status }); } });
  for (const [status, sets] of [[409, 4], [403, 1]]) {
    const s = refuse(status);
    await assert.rejects(pageOn(s).commit(KEY, add(T1), own('ann')), (e) => e.status === status);
    assert.equal(s.sets, sets, `${status}`);
  }
  const s = fakeStore();
  assert.equal(await pageOn(s).commit('deck:gone', add(T1)), null, 'an object deleted meanwhile is not made again');
  assert.equal(s.sets, 0);
  const noList = sdkWith(async () => { throw Object.assign(new Error('Away.'), { status: 503 }); }, s).tags;
  await s.set('deck:d1', { id: 'd1', tags: [T1] });
  await assert.rejects(noList.commit('deck:d1', add(T2)), (e) => e.status === 503);
  assert.deepEqual(s.m.get('deck:d1').value.tags, [T1], 'without the space\'s list nothing is taken off');
  assert.deepEqual((await pageOn(s).commit('deck:d1', add(T2))).ids, [T1, T2], 'the list is asked for when it was not there yet');
});

test('host.tags.commit: one key in the order asked, one that failed does not stop the next; 8 kept and said', async () => {
  const s = fakeStore();
  const page = pageOn(s, many);
  await s.set('deck:d1', { id: 'd1', tags: [] });
  const quick = await Promise.all([page.commit('deck:d1', add(many[0])), page.commit('deck:d1', off(many[0])), page.commit('deck:d1', add(many[1]))]);
  assert.deepEqual(quick.map((r) => r.ids), [[many[0]], [], [many[1]]]);
  assert.equal(s.sets, 4, 'none of its own writes met another');
  s.hook = () => { throw Object.assign(new Error('no'), { status: 500 }); };
  const [bad, good] = await Promise.allSettled([page.commit('deck:d1', add(many[2])), page.commit('deck:d1', add(many[3]))]);
  assert.equal(bad.reason.status, 500);
  assert.deepEqual(good.value.ids, [many[1], many[3]]);
  await s.set('deck:d2', { id: 'd2', tags: many.slice(0, 7) });
  s.hook = () => s.set('deck:d2', { id: 'd2', tags: many.slice(0, 8) });
  const over = await page.commit('deck:d2', add(many[8]));
  assert.deepEqual([over.ids, over.full], [many.slice(0, 8), true], 'the eighth was someone else\'s: it stays');
});

test('the modules that tag use it, and none keeps a copy of the save', () => {
  const files = (dir) => fs.readdirSync(new URL(`../${dir}`, import.meta.url), { recursive: true }).filter((f) => /^[^/]+\/src\/.*\.js$/.test(f)).map((f) => `${dir}/${f}`);
  const src = files('modules').map((f) => [f, rd(f)]);
  for (const id of ['documents', 'studyguide']) assert.ok(src.some(([f, s]) => f.startsWith(`modules/${id}/`) && /host\.tags\.commit\(/.test(s)), id);
  assert.deepEqual(src.filter(([, s]) => /tags\.apply\([\s\S]{0,400}?\.set\([^\n]*version/.test(s)).map(([f]) => f), [], 'a page that applies a change and stores it by hand');
  for (const id of ['documents', 'studyguide', 'whiteboard']) assert.equal(JSON.parse(rd(`modules/${id}/module.json`)).tags, true, id);
});

test('ctx.util.tags.named: an agent\'s tag names to ids, or the sentence that lists the ones there are', () => {
  const u = utilTags((key) => (key === 'space' ? 'trip' : key));
  assert.ok(Object.isFrozen(u));
  for (const k of Object.keys(tagRules)) assert.equal(u[k], tagRules[k], `${k}: the page\'s own copy`);
  const list = [T(T1, 'food'), T(T2, 'must-see'), T(T3, 'été')];
  assert.deepEqual(u.named(' Must See, food,, FOOD , ÉTÉ', list), [T2, T1, T3], 'read as the server reads a name, each once, in order');
  for (const none of [undefined, null, '', ' , ']) assert.deepEqual(u.named(none, list), []);
  const says = (typed, tags, what) => { try { u.named(typed, tags, what); return null; } catch (err) { return err.message; } };
  assert.equal(says('food, beach', list), "That tag isn't in this trip. Tags here: food, must-see, été.");
  assert.equal(says('beach', []), "That tag isn't in this trip. There are no tags here.");
  assert.equal(says('food', undefined), 'Tags are not available here.');
  assert.equal(says(['food'], list), 'Name the tags to add in one line, with commas between them.');
  assert.equal(says(5, list, 'remove'), 'Name the tags to remove in one line, with commas between them.');
  assert.match(host, /    tags: utilTags\(typeof util\.word === 'function' \? util\.word : /, 'every library\'s ctx.util has it, on a page and on the server');
});

test('host.tags.add asks the page, refuses a colour that is not #rrggbb before asking, and keeps what it made', async () => {
  const s = sdkWith(async (m, p) => (m === 'tags.list' ? [] : { id: 'ffffffff66', name: p.name, color: p.color }));
  await s.tags.list();
  const t = await s.tags.add('ski', { color: '#2A62B0' });
  assert.deepEqual(t, T('ffffffff66', 'ski', '#2a62b0'));
  assert.deepEqual(s.calls.at(-1), ['tags.add', { name: 'ski', color: '#2a62b0' }], 'sent lower case');
  assert.equal(s.tags.chip('ffffffff66').children[0].textContent, 'ski');
  const asked = s.calls.length;
  await assert.rejects(() => s.tags.add('x', { color: 'blue' }), (e) => e.status === 400);
  await assert.rejects(() => s.tags.add('x', { color: '#f00' }), (e) => e.status === 400);
  await assert.rejects(() => s.tags.add('x', { color: 'chartreuse' }), (e) => e.status === 400);
  await assert.rejects(() => s.tags.add(42), (e) => e.status === 400);
  assert.equal(s.calls.length, asked, 'nothing was asked');
  const refusing = sdkWith(async (m) => { if (m === 'tags.add') throw Object.assign(new Error("Your role can't do that in this module."), { status: 403 }); return []; });
  await assert.rejects(() => refusing.tags.add('a'), (e) => e.status === 403 && e.message === "Your role can't do that in this module.");
  const junk = sdkWith(async (m) => (m === 'tags.add' ? { id: 'x', name: '<script>' } : []));
  await assert.rejects(() => junk.tags.add('a'), (e) => e.status === 502);
});

test('the bridge ignores a forged from or spaceId sent with tags.add; the host sets them', async () => {
  const handlers = slice('public/module-host.js', "    async 'tags.list'() {", "      return tag;\n    },");
  const place = slice('public/module-host.js', '  const tagsPlace = () => {', '\n  };');
  const calls = [];
  const api = async (method, url, body) => { calls.push({ method, url, body }); return method === 'GET' ? { tags: [] } : { tag: { id: 'abcd1234ef', name: 'ski' } }; };
  const h = new Function('module', 'scope', 'spaceId', 'keyed', 'guestToken', 'api', 'word', 'cleanTag', 'cleanTagList', 'URLSearchParams',
    `${place}\nreturn { ${handlers} };`)({ id: 'docs', tags: true }, 'space', 'sp1', null, null, api, (w) => w, cleanTag, cleanTagList, URLSearchParams);
  await h['tags.add']({ name: 'ski', from: 'chat', spaceId: 'sp2', space: 'sp2', by: 'admin', id: 'zzzzzzzz99' });
  assert.equal(calls[0].url, '/api/spaces/sp1/tags');
  assert.deepEqual(calls[0].body, { from: 'docs', name: 'ski' }, 'only from (the host\'s), name and a colour go to the server');
  await h['tags.list']({ from: 'chat', spaceId: 'sp2' });
  assert.equal(calls[1].url, '/api/spaces/sp1/tags?from=docs');
});

test('a hostile name comes out as text only and within the limits (cleanTag, the SDK chip)', async () => {
  const hostile = ['<img src=x onerror=alert(1)>', '<b>x</b>', 'a‮b', '‮abc', 'ab​cd', 'a‍b', '⁦x⁩', 'a﻿b', 'x'.repeat(25), '😀'.repeat(25), 'a"onmouseover="x', "a'b", 'a;b', 'a/b', 'a b', '\ta', 'a\nb'];
  for (const name of hostile) assert.equal(cleanTag({ id: 'abcd1234ef', name }), null, JSON.stringify(name));
  assert.equal(cleanTag({ id: 'abcd1234ef', name: 'x'.repeat(24) }).name.length, 24, '24 is the limit, allowed');
  assert.equal(cleanTag({ id: 'abcd1234ef', name: '漢字-été' }).name, '漢字-été');
  // The SDK's own shape check is the second fence: a name over 24 never gets in, and whatever gets in is drawn with textContent.
  const s = sdkWith(async () => [T('aaaaaaaa11', 'x'.repeat(25)), T('bbbbbbbb22', '<b>x</b>'), T('cccccccc33', 'ok')]);
  assert.deepEqual((await s.tags.list()).map((t) => t.name), ['<b>x</b>', 'ok'], 'the bridge is the fence for characters (above); the SDK keeps the length');
  const chip = s.tags.chip('bbbbbbbb22');
  assert.equal(chip.children.length, 1);
  assert.equal(chip.children[0].textContent, '<b>x</b>', 'as text');
  assert.equal(chip.children[0].children.length, 0, 'no element made from it');
  assert.equal(s.tags.chip('aaaaaaaa11'), null, 'over 24 characters');
});

test('Set up\'s tagsManage: admin and owner always, a moderator only with the manageTags right, a member never', () => {
  const line = slice('public/space-setup.js', 'state.tagsManage = ', ';\n');
  const run = (role, spaces) => { const state = {}; new Function('state', 'role', 'mine', 'space', line)(state, role, spaces, { id: 'sp1' }); return state.tagsManage; };
  const eff = (manageTags) => ({ sp1: { effective: { manageTags } } });
  assert.equal(run('admin', {}), true);
  assert.equal(run('owner', {}), true);
  assert.equal(run('moderator', eff(true)), true, 'moderator with the right');
  assert.equal(run('moderator', eff(false)), false, 'moderator without it');
  assert.equal(run('moderator', {}), false, 'moderator with no entry for the space');
  assert.equal(run('moderator', { sp2: { effective: { manageTags: true } } }), false, 'the right in another space');
  assert.equal(run('moderator', undefined), false);
  assert.equal(run('member', eff(true)), true, 'a member the Roles grid gives the right to');
  assert.equal(run('member', eff(false)), false, 'a member without it');
  assert.equal(run('member', {}), false);
  assert.equal(run(undefined, undefined), false, 'not signed in');
});

test('the picker: Enter in an empty box does nothing; with text, an exact match, else the first match', () => {
  const branch = slice('public/sdk/host.js', "} else if (e.key === 'Enter' && now === input) {", 'if (target) target.click();');
  const normal = (s) => s.trim().toLowerCase().replace(/\s+/g, '-');
  const press = (query, labels) => {
    const clicked = [];
    const rows = () => labels.map((l) => ({ textContent: l, getAttribute: () => (l.startsWith('Create ') ? 'menuitem' : 'menuitemcheckbox'), click: () => clicked.push(l) }));
    let prevented = 0;
    new Function('e', 'now', 'input', 'query', 'normal', 'rows', `if (false) {} ${branch.replace(/^\} else if/, 'else if')} }`.replace('if (false) {} else if', 'if'))({ preventDefault: () => { prevented += 1; }, key: 'Enter' }, 'I', 'I', query, normal, rows);
    return { clicked, prevented };
  };
  assert.deepEqual(press('', ['apple', 'zebra']).clicked, [], 'empty: nothing ticked');
  assert.deepEqual(press('   ', ['apple', 'zebra']).clicked, [], 'spaces only: nothing');
  assert.equal(press('', ['apple']).prevented, 1, 'the key is still taken, so the field does not submit');
  assert.deepEqual(press('ap', ['apple', 'apricot']).clicked, ['apple'], 'the first match');
  assert.deepEqual(press('apricot', ['apple', 'apricot']).clicked, ['apricot'], 'the exact match over the first');
  assert.deepEqual(press('Mu Se', ['mu-se', 'museum']).clicked, ['mu-se'], 'typed as the tag is named');
  assert.deepEqual(press('new', ['Create "new"']).clicked, ['Create "new"'], 'text with no match makes the tag');
  assert.match(makeSrc, /if \(!q\) return;/);
});

test('the chip surface has a fallback a framed module has (the tint fill needs it)', () => {
  assert.match(rd('public/sdk/host.css'), /\.sdk-status\)\[data-tone\] \{\s*background: color-mix\(in srgb, var\(--chip-tone, var\(--text-muted\)\) var\(--chip-tint\), var\(--chip-surface, var\(--bg-section\)\)\);/);
  assert.match(rd('public/module-host.js'), /'--bg-section'/, 'the host hands --bg-section to a frame');
});

test('the picker draws a tick mark (the check icon, the shared menu icon) on ticked rows, none on the others', () => {
  assert.match(makeSrc, /if \(on && !create\) \{[\s\S]*?tick\.className = 'sdk-menu-icon';[\s\S]*?menuIcon\('check'\)/);
  assert.equal(/#[0-9a-fA-F]{3,8}\b|rgb\(/.test(makeSrc), false);
});

test('no tag text goes through innerHTML, and the picker is the SDK\'s own pieces', () => {
  assert.equal(/innerHTML|insertAdjacentHTML|outerHTML/.test(makeSrc.replace('tick.innerHTML = svg;', '')), false, 'makeTags (the one exception is the tick: the host\'s own check icon, never a tag\'s text)');
  assert.equal((makeSrc.match(/innerHTML/g) || []).length, 1, 'one innerHTML, for the icon');
  assert.equal(/innerHTML|insertAdjacentHTML/.test(slice('public/module-host.js', "    async 'tags.list'() {", "      return tag;\n    },")), false, 'the bridge');
  const tagsSet = slice('public/space-setup.js', '  const TAG_NO_COLOUR = ', '  const TAB_HTML = {');
  assert.equal(/innerHTML|insertAdjacentHTML/.test(tagsSet.replace(/function tagsSectionHtml[\s\S]*?\n  }\n/, '')), false, 'Set up\'s Tags section (its fixed intro aside)');
  assert.match(makeSrc, /menu\.className = 'sdk-menu sdk-tag-picker'/, 'the menu surface');
  assert.match(makeSrc, /search\.className = 'sdk-search'/, 'the search field');
  assert.match(makeSrc, /b\.className = 'sdk-menu-item'/, 'the menu item');
  assert.match(makeSrc, /openMenu = \{\s*id: 'tags-picker'/, 'one menu or picker at a time');
  assert.match(makeSrc, /dot\.className = 'sdk-chip-dot'/);
  assert.match(makeSrc, /text\.textContent = label;/);
  assert.match(makeSrc, /said = errText\(err, 'The tag could not be made\.'\)/, 'a refusal is the server\'s sentence');
  assert.equal(/#[0-9a-fA-F]{3,8}\b|rgb\(/.test(makeSrc), false, 'no raw colour in the SDK piece');
});

test('Set up\'s Tags section: the server\'s routes, asked before deleting, the server\'s sentence', () => {
  const src = slice('public/space-setup.js', '  const TAG_NO_COLOUR = ', '  const TAB_HTML = {');
  assert.match(src, /api\('PATCH', tagsPath\(spaceId, tag\.id\), patch\)/);
  assert.match(src, /api\('DELETE', tagsPath\(spaceId, tag\.id\)\)/);
  assert.match(src, /api\('GET', tagsPath\(space\.id\)\)/);
  assert.ok(src.indexOf('confirmDialog(') < src.indexOf("api('DELETE'"), 'asks first');
  assert.match(src, /kind: 'destructive'/);
  assert.match(src, /takes it off everything that uses it|taken off everything that uses it/);
  assert.match(src, /tagsSay\(err\.message, true\)/);
  assert.match(setup, /tags: tagsSectionHtml,/, 'the Tags tab draws the section');
  assert.match(setup, /if \(state\.tabs\.includes\('tags'\)\) loadTags\(space\);/, 'loaded only when the person has the tab');
  assert.doesNotMatch(setup, /!lobby\b/, 'and for every space alike');
  assert.match(src, /name\.value = t\.name;/);
  assert.match(src, /chip\.textContent = t\.name;/);
  assert.match(src, /paintTagChip\(chip, t\.color\);/, 'the read-only chip is drawn by the SDK\'s paintTag');
  assert.match(src, /window\.hostColour\.paintTag\(chip, color\)/);
  assert.match(src, /window\.hostColour\.field\(colour, \{ opacity: false, none: TAG_NO_COLOUR,/, 'the colour is the SDK\'s colour field, no opacity');
  assert.match(src, /const TAG_NO_COLOUR = 'No colour';/);
  assert.match(src, /changeTag\(t, \{ color: '' \}/, '"No colour" sends an empty colour');
  assert.match(src, /plain\.disabled = !t\.color;/);
  assert.equal(/\.post|POST/.test(src), false, 'a tag is made from a module\'s picker, not here');
});

test('the SDK documents host.tags where the other pieces are, and a module can find the event', () => {
  assert.match(host, /host\.tags = makeTags\(\);/);
  assert.match(host, /host\.on\('tags', \(\{ op, tag \}\)/);
});

await Promise.all(pending);
if (failed) process.exit(1);
console.log(`check-tags-sdk: OK (${n} groups)`);
