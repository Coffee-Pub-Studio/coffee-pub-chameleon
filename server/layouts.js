// Layouts for everyone (documentation/plans/plan-saved-layouts.md, step 1; plan-layout-picker.md, decision 5): a space's
// shared layouts, kept on the server so they reach everyone in it. One file per environment, DATA_DIR/layouts.json (so the
// environment's export and the host console's backup, which zip the whole data folder, carry it):
//
//   { "spaces": { "<space id>": { "shared": [layout],
//                                  "last": { "<user key>": { "layout": "<layout id>", "dashboard": true, "at": <ms> } },
//                                  "remember": { "<user key>": true } } } }
//
// A person's own layouts and favorites are gone (plan-workspaces.md, decision 44): a person adds a workspace instead
// (server/workspaces.js), which is a tab. A person's own name, icon and tab for a system layout are gone too (issue #1091:
// nobody renames or re-icons the owner's tabs). A file's old `people`, `favorites` and `system` keys are dropped on read.
//
// The module workspaces (each module's declared workspace) are never stored; server/index.js makes them per space from what
// is on, with their own names and icons. A shared workspace is a layout for everyone, kept here (plan-shared-workspaces.md, step 2).
// last (documentation/plans/plan-workspaces.md, decision 20, step 11): the layout each signed-in person last used in a
// space, so entering the space can open it: "last": { "<user key>": { "layout": "<layout id>", "at": <ms> } }. One entry per
// person per space, about 100 bytes, no history; the server writes `at`. `layout` is a system id or a saved layout the
// person can see, or a workspace the person added (`w` and six characters; whether it is still there is the route's,
// server/workspaces.js). remove() clears the entries that name a deleted layout; forgetPerson() and forgetSpace() clear the rest;
// the key is left out of a space's entry while nobody there has one. `dashboard: true` (plan-project-dashboard.md, "What a project
// opens with") says the person's last place was the Dashboard; it sits beside the last workspace, which stays so "Continue in ..."
// still has one, and a later `layout` clears it. A guest has none. It is personal state, so an owner's
// environment copy leaves it out (server/environment-export.js).
// remember (plan-settings-cleanup.md, decision 13): whether a person wants `last` kept at all, per person per space, off by
// default and stored only while on: "remember": { "<user key>": true }. While it is off, no `last` is written or answered, and
// turning it off deletes the person's `last` in that space. forgetPerson(), forgetSpace() and tidy() handle it as `last`;
// it is personal state too, so an environment copy leaves it out.
// A user layout may carry an `icon`; one stored without reads as kind `user` with the default icon.
//
// A shared layout (for everyone in a space) is a shape and its areas, { id, name, by, at, shape, areas, icon? }
// (documentation/plans/plan-layout-picker.md, decision 5): it has no modules, snap or arrange, and a stored shared entry
// that is not a valid shape is dropped on read (nothing is converted or rewritten until the next save). cleanLayout()
// is the one shape check, pure; the Layouts class keeps the lists, their limits and the clean-up when a space or a
// person is removed (server/store.js calls forgetSpace and forgetPerson). Each workspace's remembered arrangement is
// server/workspaces.js's, separate from these. An aside has no layouts: index.js only finds spaces.

'use strict';

const fs = require('fs');
const { writePrivate } = require('./private-files');
const path = require('path');
const crypto = require('crypto');
const words = require('./words');
const { cleanShape, COLUMN_IDS } = require('./layout-shapes');
const { isDeclaredShape, RETIRED_IDS } = require('./module-workspaces');

const LAYOUT_LIMITS = Object.freeze({
  shared: 10, // per space
  name: 40, // characters, after trimming
});
// The host owns no workspace (plan-shared-workspaces.md, decision 13): a module's workspace is declared by the module
// (`surfaces.workspace`; server/module-workspaces.js) and a shared workspace is a layout for everyone, so no id is listed here.
// Today's Workspace is a shared workspace too (decision 13); a stored `workspace` id is no id of anything and is dropped on read.
const USER_ICON = 'object-group';
const ICON_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
// A module id: the same rule as a template's module ids (server/layout-shapes.js).
const MODULE_ID = /^[a-z][a-z0-9-]{0,31}$/;
const TOP_KEYS = ['name', 'shared', 'shape', 'areas', 'icon'];
// The canvas's own words for an arrangement, which a layout for everyone never takes (a stored entry with one is dropped on read).
const FREE_FORM_KEYS = ['modules', 'snap', 'arrange'];
// POST takes only a layout for everyone (plan-workspaces.md, decision 44).
const OWN_LAYOUT_SENTENCE = 'A layout of your own is a workspace now: add one with the + at the foot of the left nav.';
const LAST_ID_MAX = 64; // a layout id as `last` keeps it
const ADDED_WORKSPACE_ID = /^w[a-z0-9]{6}$/; // a workspace a person added (server/workspaces.js), as `last` may name
const ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
// Whether an id has the form of a layout for everyone's (`l` and six characters), as against a module's declared workspace's: a module
// workspace's id may not have it (server/module-workspaces.js).
const isSavedLayoutId = (id) => typeof id === 'string' && /^l[a-z0-9]{6}$/.test(id);

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const many = (key) => words.word(key, { many: true });

// A layout's name as it is kept: control characters out, whitespace collapsed, trimmed.
function cleanName(value) {
  return typeof value === 'string' ? value.replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim() : '';
}

// The text of a module id as a sentence may show it: printable ASCII, short.
// Each character that is not printable ASCII shows as ?, so an id is never shown as another id; one with nothing printable
// in it has no text to show (hasText false).
const plainId = (id) => [...String(id)].map((c) => (/[\x20-\x7e]/.test(c) ? c : '?')).join('').slice(0, 40);
const hasText = (id) => /[\x20-\x7e]/.test(String(id));
const notAModule = (id) => (hasText(id) ? `"${plainId(id)}" is not ${words.word('module', { a: true })} you can use here.` : `That id is not ${words.word('module', { a: true })} you can use here.`);

// The check of a shared layout's shape (decision 5), pure: `input` is { shape, areas } as a request sends them. `options`
// is { modules, on, names }: the ids an area may name (the modules on in the space with a place on the canvas), the ids
// that are on (decides whether the Calendar reads as a composite; layout-shapes.js), and { <id>: <name as the space
// shows it> } for every module installed. Left out, any well-formed id passes. Answers { shape: { shape, areas } }, or
// { problems: [sentence...], parts: ['shape' | 'areas', ...] }, one plain sentence each: an id that is not text-safe is
// quoted plain and short, a module is named as the space shows it, and a module listed twice is named once.
function checkShape(input, options) {
  const { modules = null, on = null, names = null, noArea = null } = isObject(options) ? options : {};
  const shown = Object.assign(Object.create(null), isObject(names) ? names : {});
  const nameOf = (id) => (typeof shown[id] === 'string' && shown[id].trim() ? shown[id].replace(/\p{Cc}/gu, ' ').trim().slice(0, 40) : plainId(id));
  const areas = isObject(input) && Array.isArray(input.areas) ? input.areas : [];
  const strings = areas.filter((id) => typeof id === 'string' && !COLUMN_IDS.includes(id));
  const problems = [];
  const parts = [];
  const say = (text, part) => { problems.push(text); parts.push(part); };
  if (Array.isArray(modules)) {
    for (const id of new Set(strings.filter((i) => !MODULE_ID.test(i) || !modules.includes(i)))) {
      if (!MODULE_ID.test(id) || typeof shown[id] !== 'string') say(notAModule(id), 'areas');
      else if (Array.isArray(noArea) && noArea.includes(id)) say(`${nameOf(id)} can't go in an area.`, 'areas');
      else say(`${nameOf(id)} is not available in this ${words.word('space')}.`, 'areas');
    }
  }
  const twice = [...new Set(strings.filter((id, i) => MODULE_ID.test(id) && strings.indexOf(id) !== i && (!Array.isArray(modules) || modules.includes(id))))];
  for (const id of twice) say(`${nameOf(id)} is in two areas; ${words.word('module', { a: true })} can be in one area only.`, 'areas');
  if (problems.length) return { problems, parts };
  const out = cleanShape({ shape: isObject(input) ? input.shape : undefined, areas: isObject(input) ? input.areas : undefined }, { modules, on, names: shown });
  if (out.error) return { problems: [out.error], parts: [/^(Pick a shape|A shape does not take|Send the layout)/.test(out.error) ? 'shape' : 'areas'] };
  return { shape: out.shape };
}

// The one layout check, pure. `input` is what a request sends: a layout for everyone, { name, shared: true, shape, areas,
// icon? }, a shape and its areas, checked by cleanShape against `shapeOptions` ({ modules, on, names }; see checkShape)
// (plan-layout-picker.md, decisions 5 and 15). A person's own layout is a workspace (plan-workspaces.md, decision 44), so
// `shared` must be true, and the free-form keys of the canvas's own arrangement (modules, snap, arrange) are refused. With
// `partial` (a PUT) name and shape with areas may be left out and `shared` is not taken. `icons`, when given, is the list
// of icon ids an `icon` must come from. Returns { layout } with only the fields given, cleaned, or { error, problems,
// parts } with one sentence saying what is wrong (`problems` all the sentences, `parts` the field each is about, as a
// template's refusal); anything wrong refuses the whole layout.
function cleanLayout(input, { partial = false, icons = null, shapeOptions = null } = {}) {
  const out = cleanLayoutParts(input, { partial, icons, shapeOptions });
  if (out.layout) return out;
  const problems = out.problems || [out.error];
  return { error: problems[0], problems, parts: out.parts || [out.part ?? null] };
}
function cleanLayoutParts(input, { partial, icons, shapeOptions }) {
  const no = (error, part = null) => ({ error, part });
  if (!isObject(input)) return no('Send the layout as JSON: a name, a shape and its areas.');
  const free = FREE_FORM_KEYS.find((k) => input[k] !== undefined);
  if (free) return no('A layout for everyone is a shape; pick one with the picker.', 'shape');
  const allowed = partial ? TOP_KEYS.filter((k) => k !== 'shared') : TOP_KEYS;
  const extra = Object.keys(input).find((k) => !allowed.includes(k));
  if (extra) return no(partial && extra === 'shared' ? 'A layout for everyone stays one; save a workspace instead.' : `A layout does not take ${JSON.stringify(plainId(extra))}.`, null);
  if (!partial && input.shared !== true) return no(OWN_LAYOUT_SENTENCE, 'shared');
  const out = {};

  if (!partial || input.name !== undefined) {
    if (input.name !== undefined && typeof input.name !== 'string') return no('A layout\'s name must be text.', 'name');
    const name = cleanName(input.name);
    if (!name) return no('Give the layout a name.', 'name');
    if ([...name].length > LAYOUT_LIMITS.name) return no(`A layout's name can be at most ${LAYOUT_LIMITS.name} characters.`, 'name');
    out.name = name;
  }
  if (!partial) out.shared = true;

  if (!partial || input.shape !== undefined || input.areas !== undefined) {
    const checked = checkShape(input, shapeOptions);
    if (!checked.shape) return { error: checked.problems[0], problems: checked.problems, parts: checked.parts };
    out.shape = checked.shape.shape;
    out.areas = checked.shape.areas;
  }

  if (input.icon !== undefined) {
    const bad = typeof input.icon !== 'string' || !ICON_RE.test(input.icon) || (Array.isArray(icons) && !icons.includes(input.icon));
    if (bad) return no('Pick an icon from the list.', 'icon');
    out.icon = input.icon;
  }
  return { layout: out };
}

// The owner's tabs on a space record (plan-shared-workspaces.md, "Shared workspaces: stored form"): { order?: [ids], hide?: [ids] },
// ids of a module's declared workspace (server/module-workspaces.js, the Conference's included) or of a shared workspace (a
// layout for everyone: `l` and six characters). `known`, when given, is every id that can be a tab in this space, in the default
// order (the modules' declared ones, then the shared ones in the order they were made; server/index.js tabIdsFor); without it any
// well-formed id passes, so a stored list survives a start before the modules are known, and an id that is not there is
// dropped when the tabs are made. `order` is the owner's order (every known id left out is added at the end in the default
// order, so a new shared workspace comes last; stored whole, and only when it differs from the default); `hide` is the ids not
// in the bar for anyone ("not enabled"; kept in the order; left out while empty). Nothing set (or equal to the defaults) is
// null. The old `workspace` id is no tab: it is dropped on read and refused in a request. Pure.
//   strict (a PATCH): anything wrong is refused with { error } -- one sentence: not an object, a key other than order and
//     hide, not a list, more ids than there are workspaces, an unknown id, an id listed twice; and, when `keep` is given, a
//     hide that leaves none of `keep` shown ("Keep at least one workspace on.").
//   lenient (what is read from the file or an import): wrong keys, unknown ids and repeats are dropped.
// `keep` (strict only): the ids that count for the "at least one" rule (the workspaces that are on here: a module's while the
// module is on, and the shared ones; a person's own never count). With none in it, nothing is refused.
// `held` (strict only, with `known`): the ids the space's own record holds now. One of them that is not known any more (its module
// is not installed, or the id is one an older seed wrote) is not an id the caller made up: the server handed it out in the record,
// so a whole-list save that echoes it is no mistake. It is dropped, not refused, and the saved list holds none. An id the record
// does not hold and `known` lacks (a shared workspace deleted meanwhile, an invented one) is still refused.
// Answers { tabs } (an object or null) or { error }.
const TABS_KEYS = ['order', 'hide'];
const TABS_MAX = 40; // the most ids a list may hold when the workspaces here are not known
const KEEP_ONE = 'Keep at least one workspace on.';
// An id in a request that is no workspace here: say which and what to do (the list the person holds is out of date, and saving it
// again cannot work). The old Workspace is named as the person knew it.
const noLayout = (id) => `${RETIRED_IDS.includes(id) ? 'The old Workspace' : `A workspace in the list ("${plainId(id)}")`} is not here any more. Cancel and open Configuration again to see the current list.`;
function cleanTabs(input, { strict = false, known = null, keep = null, held = null } = {}) {
  if (input === null || input === undefined) return { tabs: null };
  if (!isObject(input)) return strict ? { error: 'Send the tabs as { order, hide }, each a list of layout ids.' } : { tabs: null };
  if (strict) {
    const extra = Object.keys(input).find((k) => !TABS_KEYS.includes(k));
    if (extra) return { error: `The tabs do not take "${extra}".` };
  }
  const base = Array.isArray(known) ? [...new Set(known)] : [];
  const valid = (id) => typeof id === 'string' && (Array.isArray(known) ? base.includes(id) : isDeclaredShape(id) || isSavedLayoutId(id));
  const stale = (id) => strict && Array.isArray(known) && Array.isArray(held) && held.includes(id) && !base.includes(id);
  const lists = {};
  for (const key of TABS_KEYS) {
    const raw = input[key];
    if (raw === undefined || raw === null) { lists[key] = []; continue; }
    if (!Array.isArray(raw)) {
      if (strict) return { error: `The ${key} must be a list of layout ids.` };
      lists[key] = [];
      continue;
    }
    const most = Array.isArray(known) ? base.length : TABS_MAX;
    if (strict && raw.filter((id) => !stale(id)).length > most) return { error: `The ${key} can name each layout once, at most ${most}.` };
    const kept = [];
    for (const id of raw) {
      if (stale(id)) continue;
      if (!valid(id)) {
        if (strict) return { error: noLayout(id) };
        continue;
      }
      if (kept.includes(id)) {
        if (strict) return { error: `"${id}" is listed twice.` };
        continue;
      }
      kept.push(id);
    }
    lists[key] = kept;
  }
  const order = [...new Set([...lists.order, ...base])];
  // `hide` follows `order`, then any id of it the order does not name (a lenient read of a module that is not known yet).
  const hide = [...order.filter((id) => lists.hide.includes(id)), ...lists.hide.filter((id) => !order.includes(id))];
  if (strict && Array.isArray(keep) && keep.length && keep.every((id) => hide.includes(id))) return { error: KEEP_ONE };
  const out = {};
  if (order.length !== base.length || order.some((id, i) => id !== base[i])) out.order = order;
  if (hide.length) out.hide = hide;
  return { tabs: Object.keys(out).length ? out : null };
}
// A space's tabs whole, for the owner's controls and for ordering: { order: [every id], hide: [ids] }; unset reads as the
// defaults. `known`, when given, is every id that can be a tab here, in the default order: an id the owner's order leaves out
// follows it, and a stored id that is not there (its module is not installed, its shared workspace was deleted) is left out.
function tabsOf(stored, known = null) {
  const { tabs } = cleanTabs(stored, { known: null });
  const base = Array.isArray(known) ? [...new Set(known)] : [];
  const mine = (list) => (Array.isArray(known) ? list.filter((id) => base.includes(id)) : list);
  const order = mine(tabs?.order ? [...tabs.order] : []);
  return { order: [...order, ...base.filter((id) => !order.includes(id))], hide: mine(tabs?.hide ? [...tabs.hide] : []) };
}

class LayoutError extends Error {
  constructor(message, status = 400, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

// A shared layout as read from the file: a valid shape and its areas (cleanShape with no module list; `on: []` so the shape rules read nothing as a composite). A free-form one (modules, from before shared layouts were
// shapes) is dropped, as is anything else that is not a shape; the file is not rewritten until the next save.
// Any free-form key present (modules, snap, arrange, whatever its value) drops the entry, and only the shape's own fields are kept.
const storedShared = (l) => isObject(l) && typeof l.id === 'string' && l.id && typeof l.name === 'string' && !FREE_FORM_KEYS.some((k) => k in l)
  && Boolean(cleanShape({ shape: l.shape, areas: l.areas }, { on: [] }).shape);
const SHARED_FIELDS = ['id', 'name', 'by', 'at', 'shape', 'areas', 'icon'];
const storedSharedList = (list) => (Array.isArray(list) ? list.filter(storedShared).map((l) => Object.fromEntries(SHARED_FIELDS.filter((k) => k in l).map((k) => [k, l[k]]))) : []);
const copy = (l) => structuredClone(l);

class Layouts {
  constructor(dataDir) {
    this.dir = dataDir;
    this.file = path.join(dataDir, 'layouts.json');
    this.spaces = {};
    // None yet is the usual case. One that is there but cannot be read is never written over: the lists read as
    // empty and every change is refused, until the file is fixed or restored and the server started again.
    this.unreadable = false;
    let raw = null;
    try {
      raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT') this.unreadable = true;
    }
    for (const [spaceId, entry] of Object.entries(isObject(raw?.spaces) ? raw.spaces : {})) {
      if (!isObject(entry)) continue;
      const shared = storedSharedList(entry.shared);
      const sharedIds = new Set(shared.map((l) => l.id));
      // Each person's last layout: one { layout, at } per person, kept only while it names a fixed layout, a shared layout
      // or a workspace id (a gone one, a malformed one or a hand-edited one is dropped), the id at most 64 characters.
      const last = {};
      for (const [key, record] of Object.entries(isObject(entry.last) ? entry.last : {})) {
        if (key === '__proto__' || !isObject(record)) continue;
        const { layout, at } = record;
        if (typeof at !== 'number' || !Number.isFinite(at)) continue;
        const named = typeof layout === 'string' && layout && layout.length <= LAST_ID_MAX && (isDeclaredShape(layout) || sharedIds.has(layout) || ADDED_WORKSPACE_ID.test(layout));
        const dashboard = record.dashboard === true;
        if (named || dashboard) last[key] = { ...(named ? { layout } : {}), ...(dashboard ? { dashboard: true } : {}), at };
      }
      // Each person's choice to remember their last tab: kept only as `true` (anything else reads as off and is dropped).
      const remember = {};
      for (const [key, on] of Object.entries(isObject(entry.remember) ? entry.remember : {})) {
        if (key !== '__proto__' && on === true) remember[key] = true;
      }
      if (shared.length || Object.keys(last).length || Object.keys(remember).length) {
        this.spaces[spaceId] = { shared, ...(Object.keys(last).length ? { last } : {}), ...(Object.keys(remember).length ? { remember } : {}) };
      }
    }
  }

  // Before any change: refused whole while layouts.json cannot be read.
  mustWrite() {
    this.iconCache = null; // a change may follow: iconIds() is read again
    if (this.unreadable) throw new LayoutError('The saved layouts file cannot be read, so nothing can be saved until it is fixed.', 500);
  }

  save() {
    this.iconCache = null;
    writePrivate(this.file, `${JSON.stringify({ spaces: this.spaces }, null, 2)}\n`);
  }

  // The space's shared list. Made when `create`.
  sharedOf(spaceId, create = false) {
    let entry = this.spaces[spaceId];
    if (!entry) {
      if (!create) return [];
      entry = this.spaces[spaceId] = { shared: [] };
    }
    return entry.shared;
  }

  // Drops empty lists and spaces, so the file holds only what someone saved.
  tidy(spaceId) {
    const entry = this.spaces[spaceId];
    if (!entry) return;
    if (entry.last && !Object.keys(entry.last).length) delete entry.last;
    if (entry.remember && !Object.keys(entry.remember).length) delete entry.remember;
    if (!entry.shared.length && !entry.last && !entry.remember) delete this.spaces[spaceId];
  }

  // { shared } in a space. Each is a copy with `kind: 'user'` and its `icon` (the default one when none was stored);
  // nothing stored is changed.
  list(spaceId) {
    const shown = (l) => ({ ...copy(l), kind: 'user', icon: typeof l.icon === 'string' && l.icon ? l.icon : USER_ICON });
    return { shared: this.sharedOf(spaceId).map(shown) };
  }

  // The layout id `userKey` last used in a space, as stored (null for a guest, or when there is none). Whether it is still
  // available is the route's (a fixed layout may be off, or hidden by the owner): the record is not rewritten for that.
  lastOf(spaceId, userKey) {
    return userKey ? this.spaces[spaceId]?.last?.[userKey]?.layout || null : null;
  }

  // Whether `userKey` has asked to remember their last tab in a space (false for a guest, and by default).
  remembers(spaceId, userKey) {
    return Boolean(userKey) && this.spaces[spaceId]?.remember?.[userKey] === true;
  }

  // Turns remembering the last tab on or off for `userKey` in a space. Off deletes their stored `last` there too. Answers the
  // new state; the same state again writes nothing. The caller has checked this is a signed-in person in the space.
  setRemember(spaceId, userKey, on) {
    this.mustWrite();
    const entry = this.spaces[spaceId];
    if (on) {
      if (this.remembers(spaceId, userKey)) return true;
      const made = entry || (this.spaces[spaceId] = { shared: [] });
      made.remember = made.remember || {};
      made.remember[userKey] = true;
    } else {
      if (!entry || (!entry.remember?.[userKey] && !entry.last?.[userKey])) return false;
      if (entry.remember) delete entry.remember[userKey];
      if (entry.last) delete entry.last[userKey];
      this.tidy(spaceId);
    }
    this.save();
    return on;
  }

  // Whether `layoutId` can be a person's last layout: one of `declared` (the ids the modules declare as
  // workspaces), a shared layout, or one of `ownIds` (the workspaces the person added, server/workspaces.js). The caller
  // decides whether a declared one is on here.
  knows(spaceId, layoutId, ownIds = [], declared = []) {
    return typeof layoutId === 'string' && layoutId.length > 0 && layoutId.length <= LAST_ID_MAX
      && (declared.includes(layoutId) || Boolean(this.find(spaceId, layoutId)) || (ADDED_WORKSPACE_ID.test(layoutId) && ownIds.includes(layoutId)));
  }

  // Sets `userKey`'s last layout in a space; the server writes `at`. The same layout again changes nothing (no write).
  // The caller has checked the id (knows(), and that a fixed one is on) and that this is a signed-in person.
  setLast(spaceId, userKey, layoutId) {
    this.mustWrite();
    if (this.lastOf(spaceId, userKey) === layoutId && !this.lastIsDashboard(spaceId, userKey)) return layoutId;
    const entry = this.spaces[spaceId] || (this.spaces[spaceId] = { shared: [] });
    entry.last = entry.last || {};
    entry.last[userKey] = { layout: layoutId, at: Date.now() };
    this.save();
    return layoutId;
  }

  // Whether `userKey`'s last place in a space was the Dashboard (false for a guest, and by default).
  lastIsDashboard(spaceId, userKey) {
    return Boolean(userKey) && this.spaces[spaceId]?.last?.[userKey]?.dashboard === true;
  }

  // Makes the Dashboard `userKey`'s last place in a space. The last workspace stays beside it (so "Continue in ..." has one);
  // the server writes `at`. Already the Dashboard: no write. The caller has checked this is a signed-in person who remembers.
  setLastDashboard(spaceId, userKey) {
    this.mustWrite();
    if (this.lastIsDashboard(spaceId, userKey)) return true;
    const entry = this.spaces[spaceId] || (this.spaces[spaceId] = { shared: [] });
    entry.last = entry.last || {};
    entry.last[userKey] = { ...(entry.last[userKey]?.layout ? { layout: entry.last[userKey].layout } : {}), dashboard: true, at: Date.now() };
    this.save();
    return true;
  }

  // A shared layout by id in a space. { layout, shared: true } or null.
  find(spaceId, layoutId) {
    const shared = this.sharedOf(spaceId).find((l) => l.id === layoutId);
    return shared ? { layout: copy(shared), shared: true } : null;
  }

  newId(spaceId) {
    const entry = this.spaces[spaceId];
    const taken = new Set(entry ? entry.shared.map((l) => l.id) : []);
    let id;
    do id = `l${Array.from({ length: 6 }, () => ID_ALPHABET[crypto.randomInt(ID_ALPHABET.length)]).join('')}`;
    while (taken.has(id));
    return id;
  }

  // Saves a new layout for everyone, already cleaned by cleanLayout (a shape and its areas). Throws a LayoutError (409)
  // when the name is taken (with the id of the one that has it) or the list is full.
  add(spaceId, by, { name, shape, areas, icon }) {
    this.mustWrite();
    const current = this.sharedOf(spaceId);
    const same = current.find((l) => l.name.toLowerCase() === name.toLowerCase());
    if (same) throw new LayoutError(`There is already a layout called ${same.name}.`, 409, { id: same.id });
    const cap = LAYOUT_LIMITS.shared;
    if (current.length >= cap) throw new LayoutError(`This ${words.word('space')} has ${cap} shared layouts. Delete one first.`, 409);
    const layout = { id: this.newId(spaceId), name, by, at: new Date().toISOString(), shape, areas, ...(icon ? { icon } : {}) };
    this.sharedOf(spaceId, true).push(layout);
    this.save();
    return copy(layout);
  }

  // Renames or replaces a shared layout (found by find()); `patch` is cleanLayout's partial answer. The caller has
  // already decided whether this person may change it. `at` moves to now; `by` stays who first saved it.
  update(spaceId, layoutId, patch) {
    this.mustWrite();
    const found = this.find(spaceId, layoutId);
    if (!found) return null;
    const list = this.sharedOf(spaceId);
    const layout = list.find((l) => l.id === layoutId);
    if (patch.name !== undefined) {
      const same = list.find((l) => l.id !== layoutId && l.name.toLowerCase() === patch.name.toLowerCase());
      if (same) throw new LayoutError(`There is already a layout called ${same.name}.`, 409, { id: same.id });
      layout.name = patch.name;
    }
    if (patch.shape !== undefined) { layout.shape = patch.shape; layout.areas = patch.areas; }
    if (patch.icon !== undefined) layout.icon = patch.icon;
    layout.at = new Date().toISOString();
    this.save();
    return copy(layout);
  }

  // Deletes a shared layout, and takes it out of every person's last layout in the space. true when there was one.
  remove(spaceId, layoutId) {
    this.mustWrite();
    if (!this.find(spaceId, layoutId)) return false;
    const list = this.sharedOf(spaceId);
    list.splice(list.findIndex((l) => l.id === layoutId), 1);
    const last = this.spaces[spaceId].last || {};
    for (const key of Object.keys(last)) {
      if (last[key].layout !== layoutId) continue;
      // A person whose last place is the Dashboard keeps that; only the workspace that is gone leaves.
      if (last[key].dashboard === true) delete last[key].layout; else delete last[key];
    }
    this.tidy(spaceId);
    this.save();
    return true;
  }

  // Every icon id a stored layout names, in every space: the shared layouts' icons. Read by Store#inUseIconIds, so an icon the owner removes from the environment's
  // list still draws where it is used. Ids only, each once; nothing is changed. Remembered until the next change
  // (mustWrite, save): signed-out /api/branding reads it on every call, and a big file takes milliseconds to walk.
  iconIds() {
    if (this.iconCache) return [...this.iconCache];
    const ids = new Set();
    for (const entry of Object.values(this.spaces)) {
      for (const l of entry.shared || []) if (typeof l.icon === 'string') ids.add(l.icon);
    }
    this.iconCache = ids;
    return [...ids];
  }

  // A removed space takes its layouts.
  forgetSpace(spaceId) {
    if (this.unreadable || !this.spaces[spaceId]) return;
    delete this.spaces[spaceId];
    this.save();
  }

  // A removed person takes their last layout and their remember choice in every space. Shared layouts they saved stay: they
  // are the space's.
  forgetPerson(userKey) {
    if (this.unreadable) return;
    let changed = false;
    for (const spaceId of Object.keys(this.spaces)) {
      const entry = this.spaces[spaceId];
      if (entry.last?.[userKey] || entry.remember?.[userKey]) {
        if (entry.last) delete entry.last[userKey];
        if (entry.remember) delete entry.remember[userKey];
        this.tidy(spaceId);
        changed = true;
      }
    }
    if (changed) this.save();
  }
}

module.exports = { Layouts, LayoutError, cleanLayout, cleanTabs, tabsOf, LAYOUT_LIMITS, KEEP_ONE, isSavedLayoutId, USER_ICON };
