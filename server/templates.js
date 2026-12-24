'use strict';

// Templates (documentation/plans/plan-templates-redesign.md, "The template, as stored"; and plan-environment-templates.md
// for picking and switching): a template is a lens over the environment's catalog. It renames the words people may rename
// (space and member; home and the Lobby only as the environment's default template), offers a set of the catalog's
// modules and names them, adds reactions and icons to the environment's own lists, and says what a new space and a new
// environment start with. One shape for every source: the bundled files (templates/<id>.json), the host's (host.json)
// and the owner's own (app.json).
//
// Its words, phases, home icon and module names and icons follow the template live (the store reads them from here on
// every build); its settings, Lobby, space defaults, added reactions and icons and modules are applied once when the
// environment is made, or offered on a switch and applied as confirmed, and recorded in app.json's own `template`.
//
// A template is easy to import, so every field is checked here, and nothing in it can reach a module's permissions,
// uploads, refs or access (decision 15): a module entry takes only name, icon, settings, labels and starter, settings
// only where the module's manifest marks them for a template, labels only where it declares them, starter content only
// for a module that opts in.
//
// A template is data: nothing in the code knows which template names which module.

const fs = require('fs');
const path = require('path');
const { fingerprint, workspaceFingerprint } = require('./fingerprint');
const words = require('./words');
const { SPACE_NAME_MAX, SPACE_PROFILES, QUALITY_OPTIONS, LANGUAGES, CURRENCIES, LOBBY, displayNameProblem, StoreError } = require('./store');
const { deepFreeze } = require('./deep-freeze');
const { DESTINATIONS } = require('./destinations');
const { LAYOUT_LIMITS, KEEP_ONE, tabsOf, LayoutError } = require('./layouts');
const { BUILTIN_MODULES } = require('./builtin-modules');
const { declaredWorkspaces } = require('./module-workspaces');
const { bundledModules, bundledBuild } = require('./module-build');
const { cleanValue } = require('./module-settings');
const { CALL_KEYS, CALL_POSITIONS, CALL_LAYOUTS } = require('./call-settings');
const { cleanShape } = require('./layout-shapes');

const ROOT = path.join(__dirname, '..');
const TEMPLATES_DIR = path.join(ROOT, 'templates');
const MODULES_DIR = path.join(ROOT, 'modules');
// Font Awesome Free's own solid icons (server/fa-solid.js): what a template's icons must be, so every page can draw them (fa-solid fa-<id>).
const { FA_FREE_SOLID } = require('./fa-solid');
// The modules built into every environment: named like a bundled one, never installed.
const BUILTIN_MODULE_IDS = ['conference', 'chat'];
const ID_RE = /^[a-z][a-z0-9-]{0,31}$/;
const FIELDS = ['id', 'name', 'description', 'version', 'words', 'home', 'icons', 'lobby', 'modules', 'call', 'workspace', 'phases', 'phaseMeasure', 'reactions', 'iconSet', 'spaceDefaults', 'starterSpaces', 'settings', 'phone', 'opensOn'];
// What a module entry may hold (decision 15): nothing else, ever.
const MODULE_KEYS = ['name', 'icon', 'settings', 'labels', 'starter'];
const MODULE_KEYS_SENTENCE = 'a template sets only name, icon, settings, labels and starter.';
const MAX_MODULES = 60;
// A template's version: a whole number, at most this.
const MAX_VERSION = 1000000;
const MAX_PHASES = 12;
const PHASE_KEYS = ['id', 'label', 'main', 'icon', 'color'];
// A phase's own colour, '#rrggbb' (decision 32): kept lowercased when it is one, else dropped (the pages give it its default).
const PHASE_COLOR_RE = /^#[0-9a-f]{6}$/i;
// `parallel`: the phases read side by side, each its own bar filled by its work (plan-progress-tracks.md); `main` is kept but ignored under it.
const PHASE_MEASURES = ['dates', 'goals', 'progress', 'parallel'];
// Additions only (decision 12, corrected 2026-11-16): added on top of the environment's own lists, which a template
// never sees. A repeat of an entry already in an environment's list is dropped where the lists are joined
// (Store#lookOf, Store#allIcons), never refused here: a template does not know which environment will read it.
const MAX_REACTIONS = 40;
const MAX_ICON_SET = 60;
const REACTION_ID_RE = /^[a-z0-9][a-z0-9-]{0,23}$/;
// The core call settings a template may give (decision 16). The tile layouts are the call's own (public/space.js).
// What a new space opens with (plan-shared-workspaces.md, decision 13 and question 7): the template's first version of the shared
// workspaces, `shared`, each { name, icon?, shape, areas } (a shape and its areas as a layout for everyone has them, plan-layout-picker.md,
// decision 12, checked by cleanShape against the template's modules; at most LAYOUT_LIMITS.shared, each name once), and its tab list,
// `tabs` (the order and which tabs show; the first shown one opens first). A row of `tabs` is { id, show } for a module's workspace
// (the Conference's too) or { shared: <a shared workspace's name>, show } for one of `shared`. Seeded on a new space only (Store#seedWorkspaces).
const WORKSPACE_KEYS = ['shared', 'tabs'];
const SHARED_KEYS = ['name', 'icon', 'shape', 'areas'];
const SHARED_ICON_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
// What a phone leads with (plan-phone-app.md, "How templates choose"): a fixed menu, live like the words (Store#lookOf).
const PHONE_KEYS = ['bar', 'lead', 'add', 'hide'];
const PHONE_LEADS = ['next', 'needs', 'on'];
const PHONE_BAR_MAX = 4;
const PHONE_ADD_MAX = 6;
const PHONE_ADD_RE = /^([a-z][a-z0-9-]{0,31})\.([A-Za-z][A-Za-z0-9]{0,39})$/;
const MAX_STARTER_SPACES = 5;
const STARTER_SPACE_NAME_MAX = SPACE_NAME_MAX; // what the store keeps, so a longer name is refused rather than cut
const STARTER_SPACE_DESCRIPTION_MAX = 300;
// Starter content: the module's own data keys (the data route's rule, server/module-data.js) and values.
const STARTER_KEY_RE = /^[A-Za-z0-9_.:/-]{1,128}$/;
const MAX_STARTER_KEYS = 20;
const MAX_STARTER_BYTES = 64 * 1024;
// The whole template, as JSON, and how deep it may nest.
const MAX_TEMPLATE_BYTES = 128 * 1024;
const MAX_DEPTH = 16;
// Keys no template may hold anywhere: they reach an object's prototype in some code that reads them.
const FORBIDDEN_KEYS = ['__proto__', 'constructor', 'prototype'];
// Module setting types a template can never set (decision 15): a key, a file, or an outside address a module would contact.
const REFUSED_SETTING_TYPES = ['secret', 'file', 'files', 'url', 'note'];
const TEMPLATE_MARKS = ['driven', 'default'];
// The applied-once parts an update can offer, each with a fingerprint of the template's value kept in the record once
// applied or passed over (addendum 2), so a part is offered again only when the template changed it.
// Reactions and icons are not among them: a template's additions are read live (Store#lookOf), at once, on any change.
// `workspace` is the template's shared workspaces that have a module in them (offeredWorkspaces), the offer of the workspaces
// plan-template-workspaces.md names; `tabs` is its tab list (workspace.tabs), a part of its own so a change of the order or of which
// tabs show opens the offer (plan-template-tab-list.md, decision 4). A tab list is applied to a space that exists only by that
// space's reset (resetTabs).
const PARTS = ['modules', 'lobby', 'spaceDefaults', 'workspace', 'tabs'];
// The value of one applied-once part: the module ids (their names and icons are live), and what a new space starts with
// (its profile; the Default Workspace is read live from the template, so it is not part of this).
function partValue(template, part) {
  if (part === 'modules') return moduleIdsOf(template);
  if (part === 'spaceDefaults') return template.spaceDefaults ?? null;
  if (part === 'workspace') { const given = offeredWorkspaces(template).map(({ spec }) => spec); return given.length ? given : null; }
  if (part === 'tabs') return hasTabList(template) ? template.workspace.tabs : null;
  return template[part] ?? null;
}
// The template's shared workspaces an existing space may be offered, each with its place in `workspace.shared`: one whose every
// area is empty is never offered, as an add or as a replace (plan-template-workspaces.md, decision 10), so it can't put nothing
// over a moderator's workspace.
const offeredWorkspaces = (template) => (Array.isArray(template.workspace?.shared) ? template.workspace.shared : [])
  .map((spec, index) => ({ spec, index }))
  .filter(({ spec }) => Array.isArray(spec.areas) && spec.areas.some((a) => a !== null));
// Whether the template gives a tab list (the order and which tabs show).
const hasTabList = (template) => Array.isArray(template?.workspace?.tabs) && template.workspace.tabs.length > 0;
function partFingerprints(template) {
  return Object.fromEntries(PARTS.map((part) => [part, fingerprint(partValue(template, part))]));
}
// Whether a part the template applies once changed since a record's fingerprints (`applied`) were taken; a record
// without them counts as changed.
function appliedPartsChanged(record, template) {
  const applied = record && record.applied;
  if (!applied || typeof applied !== 'object') return true;
  const prints = partFingerprints(template);
  return PARTS.some((part) => applied[part] !== prints[part]);
}
// What a template applies or creates once, as a whole: a bundled template's version must go up when this changes
// (tools/template-versions.json).
const starterOf = (template) => (isObject(template.modules) ? Object.entries(template.modules).filter(([, m]) => m.starter).map(([id, m]) => [id, m.starter]) : []);
const appliedOnceFingerprint = (template) => fingerprint([moduleIdsOf(template), ...['settings', 'lobby', 'spaceDefaults', 'reactions', 'iconSet', 'workspace', 'starterSpaces'].map((k) => template[k] ?? null), starterOf(template)]);
// The whole template apart from its version. An edited bundled template's notice opens when this or the applied-once
// fingerprint differs from the file the edits were made against (addendum 3).
const wholeFingerprint = (template) => fingerprint(FIELDS.filter((k) => k !== 'version').map((k) => template[k] ?? null));
const bool = (v) => typeof v === 'boolean';
// The environment's settings a template may give, applied once when an environment is made from it (each also the
// owner's to change afterwards), with what each takes. No theme: the theme left templates (decision 13).
const SETTINGS = {
  language: (v) => LANGUAGES.includes(v),
  clock: (v) => v === '12' || v === '24',
  currency: (v) => typeof v === 'string' && CURRENCIES.has(v),
  loginText: (v) => typeof v === 'string' && v.length <= 1000,
  allowRegistration: bool,
  mfaRequired: bool,
  maxQuality: (v) => QUALITY_OPTIONS.includes(v),
  allowScreenShare: bool,
  allowAsides: bool,
  allowPrivate: bool,
  allowReactions: bool,
  ...Object.fromEntries(DESTINATIONS.filter((d) => d.setting).map((d) => [d.setting, bool])), // showCalendar, showMap, showTodo ...
  calendarFeeds: bool,
  otherCalendars: bool,
  publishedCalendar: bool,
  bookingPages: bool,
};
const LOBBY_NAME_MAX = 40;
const LOBBY_DESCRIPTION_MAX = 300;

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const drawable = (icon, faDir) => typeof icon === 'string' && /^[a-z0-9-]{1,40}$/.test(icon) && fs.existsSync(path.join(faDir, `${icon}.svg`));
// Text a person reads, on one line: no control or text-direction characters and no < or >.
// Plain text: no control characters, soft hyphen, text-direction marks or overrides, zero-width characters, < or >. A
// reaction's glyph (`glyph`) may hold the zero-width joiner (U+200D), which emoji are built from, as an environment's
// list keeps it (server/store.js cleanGlyph).
const UNSAFE_TEXT = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff<>]/;
const UNSAFE_GLYPH = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff<>]/;
const plainText = (v, max, { empty = false, glyph = false } = {}) => typeof v === 'string' && (empty || v.trim().length > 0) && v.length <= max && !(glyph ? UNSAFE_GLYPH : UNSAFE_TEXT).test(v);
// What a sentence shows of a key someone typed: at most 40 characters, quoted by the caller.
const shown = (key) => String(key).slice(0, 40);

// The module ids a template lists (and sets up), in display order.
function moduleIdsOf(template) {
  return template && isObject(template.modules) ? Object.keys(template.modules) : [];
}
// Whether a template lists module `id`.
const offers = (template, id) => isObject(template.modules) && Object.hasOwn(template.modules, id);
// A template's module display names (or icons) by module id, for the store's live part.
const moduleField = (template, field) => (isObject(template?.modules) ? Object.fromEntries(Object.entries(template.modules).filter(([, m]) => typeof m[field] === 'string' && m[field]).map(([id, m]) => [id, m[field]])) : {});

// The manifests a template is checked against, by module id: the bundled modules' by default.
let bundledCache = null;
const bundledManifests = () => (bundledCache ||= new Map(bundledModules(MODULES_DIR).map((m) => [m.id, m])));
const asManifestMap = (manifests) => (manifests instanceof Map ? manifests : Array.isArray(manifests) ? new Map(manifests.map((m) => [m.id, m])) : bundledManifests());

// The first key no template may hold, anywhere in `value`, or the first place it nests too deep: one sentence, or null.
function hostileShape(value, depth = 0) {
  if (depth > MAX_DEPTH) return `A template can nest at most ${MAX_DEPTH} levels deep.`;
  if (Array.isArray(value)) {
    for (const v of value) { const p = hostileShape(v, depth + 1); if (p) return p; }
    return null;
  }
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.includes(key)) return `A template can't hold a key called "${key}".`;
      const p = hostileShape(value[key], depth + 1);
      if (p) return p;
    }
  }
  return null;
}

// What is wrong with one module entry (modules.<id>), as sentences. `manifest`: the module's, or null for a built-in one.
function moduleEntryProblems(id, entry, manifest, faDir, say) {
  const where = `modules.${id}`;
  if (!isObject(entry)) { say(`${where} must be an object; ${MODULE_KEYS_SENTENCE}`); return; }
  if (Object.keys(entry).some((k) => !MODULE_KEYS.includes(k))) say(`${where}: ${MODULE_KEYS_SENTENCE}`);
  let named = null; // the template's own name for the module, when it is a good one
  if (entry.name !== undefined) {
    const name = typeof entry.name === 'string' ? entry.name.replace(/\s+/g, ' ').trim() : '';
    const problem = typeof entry.name !== 'string' || !name ? 'A display name must be text.' : displayNameProblem(name);
    if (problem) say(`${where}.name: ${problem}`);
    else named = name;
  }
  // What a sentence calls the module: the name this template gives it, else its manifest's, else its id (a built-in one).
  const called = shown(named || (typeof manifest?.name === 'string' && manifest.name.trim()) || id);
  if (entry.icon !== undefined && !drawable(entry.icon, faDir)) say(`${where}.icon: "${shown(entry.icon)}" is not a Font Awesome Free solid icon.`);
  if (entry.settings !== undefined) {
    if (!isObject(entry.settings)) say(`${where}.settings must be an object of settings by key.`);
    else {
      const defs = new Map((Array.isArray(manifest?.settings) ? manifest.settings : []).filter((d) => d && typeof d.key === 'string').map((d) => [d.key, d]));
      for (const [key, value] of Object.entries(entry.settings)) {
        const def = defs.get(key);
        if (!def || !TEMPLATE_MARKS.includes(def.template)) { say(`${where}.settings: "${shown(key)}" is not a setting the ${called} module lets a template set.`); continue; }
        if (REFUSED_SETTING_TYPES.includes(def.type)) { say(`${where}.settings: "${key}" is a ${def.type}, so a template can't set it.`); continue; }
        if (def.scope === 'person' && def.template === 'driven') { say(`${where}.settings: "${key}" is each person's own, so a template can only suggest it.`); continue; }
        try {
          cleanValue({ ...def, label: def.label || key }, value); // the module's own rules (server/module-settings.js); a setting with no label is named by its key
        } catch (err) {
          say(`${where}.settings: ${err.message}.`);
        }
      }
    }
  }
  if (entry.labels !== undefined) {
    if (!isObject(entry.labels)) say(`${where}.labels must be an object of words by key.`);
    else {
      const declared = isObject(manifest?.labels) ? manifest.labels : {};
      for (const [key, value] of Object.entries(entry.labels)) {
        if (!Object.hasOwn(declared, key)) { say(`${where}.labels: "${shown(key)}" is not a word the ${called} module lets a template rename.`); continue; }
        const { error } = words.cleanWord(key, value);
        if (error) say(`${where}.labels: ${error}`);
      }
    }
  }
  if (entry.starter !== undefined) {
    if (manifest?.starter !== true) say(`${where}: the ${called} module takes no starter content.`);
    else if (!isObject(entry.starter)) say(`${where}.starter must be an object of the module's own data by key.`);
    else {
      const keys = Object.keys(entry.starter);
      if (keys.length > MAX_STARTER_KEYS) say(`${where}.starter can hold at most ${MAX_STARTER_KEYS} keys.`);
      for (const key of keys) if (!STARTER_KEY_RE.test(key)) say(`${where}.starter: "${shown(key)}" is not a data key; a key is 1 to 128 letters, digits and . _ : / -.`);
    }
  }
}

// What is wrong with one template, as sentences ([] when nothing is). `manifests`: the modules the catalog has, by id (a
// Map, or a list of manifests; the bundled modules' by default). `file`: the file it came from, whose name its id must
// match.
function problemsOf(raw, { file = null, manifests = null, faDir = FA_FREE_SOLID } = {}) {
  const out = [];
  // `part`: the template field a sentence is about when its first word does not say so (the page files it there).
  const parts = [];
  const say = (text, part = null) => { out.push(text); parts.push(part); };
  if (!isObject(raw)) return ['A template must be a JSON object.'];
  let size = 0;
  try { size = Buffer.byteLength(JSON.stringify(raw)); } catch { return ['A template must be plain JSON.']; }
  if (size > MAX_TEMPLATE_BYTES) return [`A template can be at most ${MAX_TEMPLATE_BYTES / 1024} KB.`];
  const hostile = hostileShape(raw);
  if (hostile) return [hostile];
  const catalog = asManifestMap(manifests);
  const knownModule = (id) => typeof id === 'string' && ID_RE.test(id) && (catalog.has(id) || BUILTIN_MODULE_IDS.includes(id));
  for (const key of Object.keys(raw)) if (!FIELDS.includes(key)) say(`"${shown(key)}" is not a template field; the fields are ${FIELDS.join(', ')}.`);
  if (typeof raw.id !== 'string' || !ID_RE.test(raw.id)) say('"id" must be lowercase letters, digits and dashes, starting with a letter.');
  else if (file && path.basename(file, '.json') !== raw.id) say(`"id" must match the file's name (${path.basename(file)}).`);
  if (!plainText(raw.name, 40)) say('"name" must be plain text of 1 to 40 characters.');
  if (!plainText(raw.description, 200)) say('"description" must be plain text of 1 to 200 characters.');
  if (raw.version !== undefined && (!Number.isInteger(raw.version) || raw.version < 1 || raw.version > MAX_VERSION)) say(`"version" must be a whole number from 1 to ${MAX_VERSION}.`);

  if (raw.words !== undefined) {
    if (!isObject(raw.words)) say('"words" must be an object of words by name.');
    else {
      for (const [key, value] of Object.entries(raw.words)) {
        if (key === 'home') say('words: the Home word goes in "home", not in "words".');
        else if (words.LOCKED.includes(key)) say(`words: "${key}" reads the same everywhere, so a template can't change it.`);
        else if (!words.SPACE_KEYS.includes(key)) say(`words: there is no word called "${shown(key)}"; a template may change ${words.SPACE_KEYS.join(' and ')}.`);
        else {
          const { error } = words.cleanWord(key, value);
          if (error) say(`words: ${error}`);
        }
      }
    }
  }
  if (raw.home !== undefined) {
    const { error } = words.cleanWord('home', raw.home);
    if (error) say(`home: ${error}`);
  }
  if (raw.icons !== undefined) {
    if (!isObject(raw.icons) || Object.keys(raw.icons).some((k) => k !== 'home')) say('"icons" takes only "home".');
    else if (raw.icons.home !== undefined && !drawable(raw.icons.home, faDir)) say(`icons.home: "${shown(raw.icons.home)}" is not a Font Awesome Free solid icon.`);
  }
  if (raw.lobby !== undefined) {
    if (!isObject(raw.lobby) || Object.keys(raw.lobby).some((k) => !['name', 'description'].includes(k))) say('"lobby" takes only "name" and "description".');
    else {
      if (raw.lobby.name !== undefined && !plainText(raw.lobby.name, LOBBY_NAME_MAX)) say(`lobby.name must be plain text of 1 to ${LOBBY_NAME_MAX} characters.`);
      if (raw.lobby.description !== undefined && !plainText(raw.lobby.description, LOBBY_DESCRIPTION_MAX, { empty: true })) say(`lobby.description must be plain text of at most ${LOBBY_DESCRIPTION_MAX} characters.`);
    }
  }

  // modules: one entry per module id, in display order. "*" (every module) is not allowed: a template lists what it sets up.
  const listed = new Set();
  if (!isObject(raw.modules)) {
    say('List the modules this template sets up.');
  } else {
    const ids = Object.keys(raw.modules);
    if (ids.length > MAX_MODULES) say(`"modules" can list at most ${MAX_MODULES} modules.`);
    for (const id of ids.slice(0, MAX_MODULES)) {
      if (!knownModule(id)) { say(`modules: "${shown(id)}" is not a module this server has.`); continue; }
      listed.add(id);
      moduleEntryProblems(id, raw.modules[id], catalog.get(id) || null, faDir, say);
    }
    // Chat has no switch of its own yet (plan-optional-conference), so a template can't leave it out.
    if (!Object.hasOwn(raw.modules, 'chat')) say('modules: "chat" must be listed; Chat can\'t be switched off yet.');
    const starterBytes = Buffer.byteLength(JSON.stringify(starterOf(raw)));
    if (starterBytes > MAX_STARTER_BYTES) say(`A template's starter content can be at most ${MAX_STARTER_BYTES / 1024} KB.`);
  }

  if (raw.call !== undefined) {
    if (!isObject(raw.call) || Object.keys(raw.call).some((k) => !CALL_KEYS.includes(k))) say('"call" takes only joinOnEntry, position and layout.');
    else {
      if (raw.call.joinOnEntry !== undefined && typeof raw.call.joinOnEntry !== 'boolean') say('call.joinOnEntry must be true or false.');
      if (raw.call.position !== undefined && !CALL_POSITIONS.includes(raw.call.position)) say(`call.position must be one of ${CALL_POSITIONS.join(', ')}.`);
      if (raw.call.layout !== undefined && !CALL_LAYOUTS.includes(raw.call.layout)) say(`call.layout must be one of ${CALL_LAYOUTS.join(', ')}.`);
    }
  }
  // The name a person reads in this template: its own for the module when it is a good display name, else the manifest's. A
  // null-prototype object, so an id such as __proto__ is only ever an id.
  const names = Object.assign(Object.create(null), Object.fromEntries([...catalog.values()].map((m) => [m.id, m.name])));
  if (isObject(raw.modules)) {
    for (const [id, entry] of Object.entries(raw.modules)) {
      const own = isObject(entry) && typeof entry.name === 'string' ? entry.name.trim() : '';
      if (own && !displayNameProblem(own)) names[id] = own;
    }
  }
  // Only a well-formed id is ever put in a sentence by name; anything else is quoted, plain and short.
  const plain = (id) => String(id).replace(/[^\x20-\x7e]/g, '').slice(0, 40);
  const nameOf = (id) => names[id] || plain(id);
  // (Read once the modules are a list: without one, every module the workspace names would be flagged as not included.)
  if (raw.workspace !== undefined && isObject(raw.modules)) {
    if (!isObject(raw.workspace) || Object.keys(raw.workspace).some((k) => !WORKSPACE_KEYS.includes(k))) say('workspace takes only shared and tabs.');
    else {
      const w = raw.workspace;
      const sharedNames = [];
      if (w.shared !== undefined) {
        // The modules an area may name: this template's own. Only modules with a place on the canvas can fill an area (the
        // Assistant and the Stream have none).
        const onCanvas = (id) => Boolean(catalog.get(id)?.surfaces?.canvas);
        const named = [...listed].filter(onCanvas);
        if (!Array.isArray(w.shared) || w.shared.length > LAYOUT_LIMITS.shared) say(`workspace.shared must be a list of at most ${LAYOUT_LIMITS.shared} shared workspaces.`, 'workspace');
        else {
          w.shared.forEach((spec, i) => {
            const label = isObject(spec) && typeof spec.name === 'string' && spec.name.trim() ? `The workspace "${plain(spec.name.trim())}"` : `workspace.shared[${i}]`;
            if (!isObject(spec) || Object.keys(spec).some((k) => !SHARED_KEYS.includes(k))) { say(`${label} takes only a name, an icon, a shape and its areas.`, 'workspace'); return; }
            const name = typeof spec.name === 'string' ? spec.name.replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim() : '';
            if (!name || [...name].length > LAYOUT_LIMITS.name) { say(`${label} needs a name of 1 to ${LAYOUT_LIMITS.name} characters.`, 'workspace'); return; }
            if (sharedNames.some((n) => n.toLowerCase() === name.toLowerCase())) { say(`${label} is named twice.`, 'workspace'); return; }
            sharedNames.push(name);
            if (spec.icon !== undefined && !(typeof spec.icon === 'string' && SHARED_ICON_RE.test(spec.icon))) say(`${label} has an icon that is not an icon name.`, 'workspace');
            const areas = Array.isArray(spec.areas) ? spec.areas : [];
            const strings = areas.filter((id) => typeof id === 'string');
            const unusable = [...new Set(strings.filter((id) => !named.includes(id) && !BUILTIN_MODULE_IDS.includes(id)))];
            for (const id of unusable) {
              if (!ID_RE.test(id)) say(`"${plain(id)}" is not a module you can use here.`, 'workspace');
              else say(catalog.has(id) && listed.has(id) ? `${label} uses ${nameOf(id)}, which can't go in an area.` : `${label} uses ${nameOf(id)}, which this template doesn't include.`, 'workspace');
            }
            const twice = [...new Set(strings.filter((id, j) => named.includes(id) && strings.indexOf(id) !== j))];
            for (const id of twice) say(`${nameOf(id)} is in two areas; a module can be in one area only.`, 'workspace');
            if (!unusable.length && !twice.length) {
              const { error } = cleanShape({ shape: spec.shape, areas: spec.areas }, { modules: named, on: named, names });
              if (error) say(error, 'workspace');
            }
          });
        }
      }
      if (w.tabs !== undefined) {
        // The tab list: rows { id, show } over the modules' workspaces and rows { shared, show } over this template's shared ones,
        // each at most once, the first shown row what a new space opens first, with at least one shown.
        // The ids a row may name: each workspace a module of the catalog declares (and the Conference's).
        const tabIds = declaredWorkspaces({ builtins: BUILTIN_MODULES, enabled: [...catalog.values()].map((manifest) => ({ manifest })) }).map((d) => d.id);
        const rows = w.tabs;
        const key = (r) => (isObject(r) ? (typeof r.shared === 'string' ? `shared:${r.shared}` : r.id) : null);
        const keys = Array.isArray(rows) ? rows.map(key) : [];
        const rowOk = (r) => isObject(r) && typeof r.show === 'boolean'
          && (typeof r.shared === 'string'
            ? Object.keys(r).every((k) => k === 'shared' || k === 'show') && sharedNames.includes(r.shared)
            : Object.keys(r).every((k) => k === 'id' || k === 'show') && tabIds.includes(r.id));
        const good = Array.isArray(rows) && rows.length > 0 && rows.length <= tabIds.length + sharedNames.length
          && rows.every(rowOk) && new Set(keys).size === keys.length && rows.some((r) => r.show);
        if (!good) say(`workspace.tabs must be a list of rows { id, show } (each of ${tabIds.join(', ')}) or { shared, show } (the name of one of workspace.shared), each at most once, with at least one shown.`, 'workspace');
        // A row may name only a module this template lists, and the Conference (a list that leaves it out gets it, cleanTemplate).
        else {
          const called = plainText(raw.name, 40) ? raw.name.trim() : 'This template';
          for (const id of new Set(rows.filter((r) => typeof r.id === 'string' && !listed.has(r.id) && r.id !== 'conference').map((r) => r.id))) {
            say(`${called}'s tab list names ${nameOf(id)}, which this template doesn't include.`, 'workspace');
          }
        }
      }
    }
  }
  // What a new project opens on (plan-project-dashboard.md, "What a project opens with"): "dashboard", a module's workspace that is a
  // shown row of this template's own tab list (the Conference too), or { shared: <name> } for a shown one of its shared workspaces.
  // Live, like the call, so it is not part of `workspace` (whose fingerprint tells a project its tabs are behind).
  if (raw.opensOn !== undefined && raw.opensOn !== 'dashboard') {
    const rows = Array.isArray(raw.workspace?.tabs) ? raw.workspace.tabs.filter((r) => isObject(r) && r.show === true) : [];
    const conferenceToo = rows.length > 0 && BUILTIN_MODULES.some((b) => b.workspace && offers(raw, b.id) && !(Array.isArray(raw.workspace.tabs) && raw.workspace.tabs.some((r) => isObject(r) && r.id === b.id)));
    const ok = typeof raw.opensOn === 'string'
      ? rows.some((r) => r.id === raw.opensOn) || (conferenceToo && BUILTIN_MODULES.some((b) => b.workspace && b.id === raw.opensOn))
      : isObject(raw.opensOn) && Object.keys(raw.opensOn).length === 1 && typeof raw.opensOn.shared === 'string' && rows.some((r) => r.shared === raw.opensOn.shared);
    if (!ok) say('"opensOn" must be "dashboard" or a workspace in this template.');
  }
  if (raw.phases !== undefined) {
    if (!Array.isArray(raw.phases) || raw.phases.length > MAX_PHASES) say(`"phases" must be a list of at most ${MAX_PHASES} phases.`);
    else {
      const seen = new Set();
      let main = false;
      raw.phases.forEach((phase, i) => {
        if (!isObject(phase)) { say(`phases[${i}] must be an object with an id and a label.`); return; }
        for (const key of Object.keys(phase)) if (!PHASE_KEYS.includes(key)) say(`phases[${i}]: "${shown(key)}" is not a phase field; a phase takes id, label, main, icon and color.`);
        if (typeof phase.id !== 'string' || !ID_RE.test(phase.id)) say(`phases[${i}]: an id is lowercase letters, digits and dashes, starting with a letter.`);
        else if (seen.has(phase.id)) say(`phases: "${phase.id}" is listed twice.`);
        else seen.add(phase.id);
        if (!plainText(phase.label, 40)) say(`phases[${i}]: a label is plain text of 1 to 40 characters.`);
        if (phase.icon !== undefined && !drawable(phase.icon, faDir)) say(`phases[${i}]: icon "${shown(phase.icon)}" is not a Font Awesome Free solid icon.`);
        if (phase.main !== undefined && phase.main !== true) say(`phases[${i}]: "main" is true or left out.`);
        else if (phase.main === true) {
          if (main) say('phases: only one phase can be the main one.');
          main = true;
        }
      });
    }
  }
  if (raw.phaseMeasure !== undefined && !PHASE_MEASURES.includes(raw.phaseMeasure)) say(`"phaseMeasure" must be one of ${PHASE_MEASURES.join(', ')}.`);
  if (raw.reactions !== undefined) {
    if (!Array.isArray(raw.reactions) || raw.reactions.length > MAX_REACTIONS) say(`"reactions" must be a list of at most ${MAX_REACTIONS} reactions to add.`);
    else {
      const ids = new Set();
      const glyphs = new Set();
      raw.reactions.forEach((r, i) => {
        if (!isObject(r) || Object.keys(r).some((k) => !['id', 'glyph', 'label'].includes(k))) { say(`reactions[${i}]: a reaction takes only id, glyph and label.`); return; }
        if (typeof r.id !== 'string' || !REACTION_ID_RE.test(r.id)) say(`reactions[${i}]: an id is 1 to 24 lowercase letters, digits and dashes.`);
        if (!plainText(r.glyph, 8, { glyph: true })) { say(`reactions[${i}]: each reaction needs a glyph of 1 to 8 characters, with no hidden characters.`); return; }
        if (r.label !== undefined && !plainText(r.label, 40)) say(`reactions[${i}]: a label is plain text of 1 to 40 characters.`);
        // Compared as the lists are joined (Store#lookOf): trimmed, nothing hidden left in it (refused above).
        const glyph = r.glyph.trim();
        const goodId = typeof r.id === 'string' && REACTION_ID_RE.test(r.id);
        if (goodId && ids.has(r.id)) say(`reactions[${i}]: the id "${shown(r.id)}" is listed twice.`);
        else if (glyphs.has(glyph)) say(`reactions[${i}]: ${glyph} is listed twice.`);
        glyphs.add(glyph);
        if (goodId) ids.add(r.id);
      });
    }
  }
  if (raw.iconSet !== undefined) {
    if (!Array.isArray(raw.iconSet) || raw.iconSet.length > MAX_ICON_SET) say(`"iconSet" must be a list of at most ${MAX_ICON_SET} icon names to add.`);
    else {
      const seen = new Set();
      for (const icon of raw.iconSet) {
        if (!drawable(icon, faDir)) say(`iconSet: "${shown(icon)}" is not a Font Awesome Free solid icon.`);
        else if (seen.has(icon)) say(`iconSet: "${icon}" is listed twice.`);
        seen.add(icon);
      }
    }
  }
  if (raw.spaceDefaults !== undefined) {
    if (!isObject(raw.spaceDefaults) || Object.keys(raw.spaceDefaults).some((k) => k !== 'profile')) say(`"spaceDefaults" takes only "profile"; what a new ${words.word('space')} opens with is in "workspace".`);
    else if (raw.spaceDefaults.profile !== undefined && !SPACE_PROFILES.includes(raw.spaceDefaults.profile)) say(`spaceDefaults.profile must be one of ${SPACE_PROFILES.join(', ')}.`);
  }
  if (raw.starterSpaces !== undefined) {
    if (!Array.isArray(raw.starterSpaces) || raw.starterSpaces.length > MAX_STARTER_SPACES) say(`"starterSpaces" must be a list of at most ${MAX_STARTER_SPACES} ${words.word('space', { many: true })}.`);
    else {
      raw.starterSpaces.forEach((sp, i) => {
        if (!isObject(sp) || Object.keys(sp).some((k) => !['name', 'description'].includes(k))) { say(`starterSpaces[${i}] takes only name and description.`); return; }
        if (!plainText(sp.name, STARTER_SPACE_NAME_MAX)) say(`starterSpaces[${i}]: a name is plain text of 1 to ${STARTER_SPACE_NAME_MAX} characters.`);
        if (sp.description !== undefined && !plainText(sp.description, STARTER_SPACE_DESCRIPTION_MAX, { empty: true })) say(`starterSpaces[${i}]: a description is plain text of at most ${STARTER_SPACE_DESCRIPTION_MAX} characters.`);
      });
    }
  }
  if (raw.settings !== undefined) {
    if (!isObject(raw.settings)) say('"settings" must be an object.');
    else {
      for (const [key, value] of Object.entries(raw.settings)) {
        if (!Object.hasOwn(SETTINGS, key)) say(`settings: "${shown(key)}" is not a setting a template can give; those are ${Object.keys(SETTINGS).join(', ')}.`);
        else if (!SETTINGS[key](value)) say(`settings: ${shown(JSON.stringify(value))} is not a value "${key}" takes.`);
      }
    }
  }
  if (raw.phone !== undefined) {
    const ph = raw.phone;
    const modulesOf = (list) => Array.isArray(list) && list.every((id) => typeof id === 'string');
    const unknown = (id) => !knownModule(id);
    if (!isObject(ph) || Object.keys(ph).some((k) => !PHONE_KEYS.includes(k))) say(`"phone" takes only ${PHONE_KEYS.join(', ')}.`, 'phone');
    else {
      if (ph.bar !== undefined) {
        if (!modulesOf(ph.bar) || ph.bar.length < 1 || ph.bar.length > PHONE_BAR_MAX || new Set(ph.bar).size !== ph.bar.length) say(`phone.bar must be a list of 1 to ${PHONE_BAR_MAX} different module ids.`, 'phone');
        else for (const id of ph.bar) {
          if (unknown(id)) say(`phone.bar: "${shown(id)}" is not a module this server has.`, 'phone');
        }
      }
      if (ph.lead !== undefined && !PHONE_LEADS.includes(ph.lead)) say(`phone.lead must be one of ${PHONE_LEADS.join(', ')}.`, 'phone');
      if (ph.add !== undefined) {
        if (!modulesOf(ph.add) || ph.add.length > PHONE_ADD_MAX || new Set(ph.add).size !== ph.add.length) say(`phone.add must be a list of at most ${PHONE_ADD_MAX} different adds, each written module.action.`, 'phone');
        else for (const entry of ph.add) {
          const m = PHONE_ADD_RE.exec(entry);
          if (!m) { say(`phone.add: "${shown(entry)}" must be written module.action.`, 'phone'); continue; }
          const [, id, action] = m;
          const declared = catalog.get(id)?.surfaces?.phone?.add;
          if (!catalog.has(id)) say(`phone.add: "${id}" is not a module this server has.`, 'phone');
          else if (!Array.isArray(declared) || !declared.includes(action)) say(`phone.add: ${nameOf(id)} has no add called "${action}".`, 'phone');
        }
      }
      if (ph.hide !== undefined) {
        if (!modulesOf(ph.hide) || ph.hide.length > MAX_MODULES || new Set(ph.hide).size !== ph.hide.length) say('phone.hide must be a list of different module ids.', 'phone');
        else for (const id of ph.hide) if (unknown(id)) say(`phone.hide: "${shown(id)}" is not a module this server has.`, 'phone');
      }
    }
  }
  // `parts` rides on the answer without being part of it: the field each sentence is about, or null (see `say`).
  Object.defineProperty(out, 'parts', { value: parts, enumerable: false });
  return out;
}

function cleanPhases(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map((phase) => ({ id: phase.id, label: String(phase.label).trim(), ...(phase.main === true ? { main: true } : {}), ...(phase.icon ? { icon: phase.icon } : {}), ...(typeof phase.color === 'string' && PHASE_COLOR_RE.test(phase.color) ? { color: phase.color.toLowerCase() } : {}) }));
}

// One module entry as the server keeps it: only the five keys, each there only when given.
function cleanModuleEntry(entry, manifest) {
  const out = {};
  if (typeof entry.name === 'string') out.name = entry.name.replace(/\s+/g, ' ').trim();
  if (typeof entry.icon === 'string') out.icon = entry.icon;
  if (isObject(entry.settings) && Object.keys(entry.settings).length) {
    // Only what the module (as installed now) still marks for a template, each by its rules; anything else is left out,
    // so a template saved before its module changed still reads.
    const defs = new Map((Array.isArray(manifest?.settings) ? manifest.settings : []).filter((d) => d && TEMPLATE_MARKS.includes(d.template) && !REFUSED_SETTING_TYPES.includes(d.type)).map((d) => [d.key, d]));
    const settings = {};
    for (const [k, v] of Object.entries(entry.settings)) {
      if (!defs.has(k)) continue;
      try { settings[k] = cleanValue(defs.get(k), v); } catch { /* no longer a value it takes */ }
    }
    if (Object.keys(settings).length) out.settings = settings;
  }
  if (isObject(entry.labels) && Object.keys(entry.labels).length) {
    const declared = isObject(manifest?.labels) ? manifest.labels : {};
    const labels = {};
    for (const [k, v] of Object.entries(entry.labels)) {
      const { word } = Object.hasOwn(declared, k) ? words.cleanWord(k, v) : {};
      if (word) labels[k] = word;
    }
    if (Object.keys(labels).length) out.labels = labels;
  }
  if (manifest?.starter === true && isObject(entry.starter) && Object.keys(entry.starter).length) out.starter = structuredClone(entry.starter);
  return out;
}

// The phone block as kept: only the keys given.
function cleanPhone(raw) {
  const out = {};
  if (!isObject(raw)) return out;
  if (Array.isArray(raw.bar)) out.bar = [...raw.bar];
  if (typeof raw.lead === 'string') out.lead = raw.lead;
  if (Array.isArray(raw.add)) out.add = [...raw.add];
  if (Array.isArray(raw.hide)) out.hide = [...raw.hide];
  return out;
}

// A valid template (problemsOf answered []) as the server keeps it: every field there, tidied.
function cleanTemplate(raw, { manifests = null } = {}) {
  const catalog = asManifestMap(manifests);
  const own = {};
  for (const [key, value] of Object.entries(raw.words || {})) own[key] = words.cleanWord(key, value).word;
  const call = {};
  for (const key of CALL_KEYS) if (raw.call && raw.call[key] !== undefined) call[key] = raw.call[key];
  const workspace = {};
  if (raw.workspace?.shared) {
    workspace.shared = raw.workspace.shared.map((spec) => ({ name: spec.name.replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim(), ...(spec.icon ? { icon: spec.icon } : {}), shape: spec.shape, areas: [...spec.areas] }));
  }
  if (raw.workspace?.tabs) workspace.tabs = raw.workspace.tabs.map((r) => (typeof r.shared === 'string' ? { shared: r.shared, show: r.show } : { id: r.id, show: r.show }));
  // The Conference is a workspace tab wherever the template offers it (Thomas, 2026-11-19): a list that leaves it out gets it last, shown.
  // (A built-in module's workspace is declared on its entry, server/builtin-modules.js: the Conference's is the one.)
  if (workspace.tabs) for (const b of BUILTIN_MODULES) if (b.workspace && offers(raw, b.id) && !workspace.tabs.some((r) => r.id === b.id)) workspace.tabs.push({ id: b.id, show: true });
  return {
    id: raw.id,
    name: raw.name.trim(),
    description: raw.description.trim(),
    // A template's version (a bundled file without one is 1).
    version: Number.isInteger(raw.version) ? raw.version : 1,
    words: own,
    home: raw.home !== undefined ? words.cleanWord('home', raw.home).word : null,
    icons: { ...(raw.icons?.home ? { home: raw.icons.home } : {}) },
    lobby: { ...(raw.lobby?.name !== undefined ? { name: raw.lobby.name.trim() } : {}), ...(raw.lobby?.description !== undefined ? { description: raw.lobby.description.trim() } : {}) },
    modules: Object.fromEntries(Object.entries(raw.modules).map(([id, entry]) => [id, cleanModuleEntry(entry, catalog.get(id))])),
    call,
    workspace,
    ...(raw.opensOn !== undefined ? { opensOn: isObject(raw.opensOn) ? { shared: raw.opensOn.shared } : raw.opensOn } : {}),
    phases: cleanPhases(raw.phases),
    phaseMeasure: raw.phaseMeasure || 'dates',
    reactions: (raw.reactions || []).map((r) => ({ id: r.id, glyph: r.glyph.trim(), label: (r.label || r.glyph).trim() })),
    iconSet: Array.isArray(raw.iconSet) ? [...raw.iconSet] : [],
    spaceDefaults: { ...(raw.spaceDefaults?.profile ? { profile: raw.spaceDefaults.profile } : {}) },
    starterSpaces: (raw.starterSpaces || []).map((sp) => ({ name: sp.name.trim(), description: (sp.description || '').trim() })),
    settings: { ...(raw.settings || {}) },
    phone: cleanPhone(raw.phone),
  };
}

// A template's own fields as they are stored or written to a file: every field, without those it leaves empty.
function storedFields(t) {
  const out = {};
  for (const key of FIELDS) {
    const v = t[key];
    if (v === undefined || v === null) continue;
    if (key !== 'modules' && key !== 'words' && isObject(v) && !Object.keys(v).length) continue;
    if (Array.isArray(v) && !v.length) continue;
    out[key] = structuredClone(v);
  }
  return out;
}

// Every template in `dir`, checked against the modules in `modulesDir`. Throws one Error naming each problem (file:
// sentence) when any is invalid, so a server never starts with a template it can't apply.
function loadTemplates({ dir = TEMPLATES_DIR, modulesDir = MODULES_DIR, faDir = FA_FREE_SOLID } = {}) {
  const manifests = new Map(bundledModules(modulesDir).map((m) => [m.id, m]));
  const found = new Map();
  const problems = [];
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : [];
  for (const f of files) {
    const file = path.join(dir, f);
    let raw;
    try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { problems.push(`templates/${f}: not valid JSON (${err.message}).`); continue; }
    const wrong = problemsOf(raw, { file, manifests, faDir });
    if (wrong.length) { for (const p of wrong) problems.push(`templates/${f}: ${p}`); continue; }
    // Frozen: every environment reads the same bundled template live (useLive), so none may change it.
    found.set(raw.id, deepFreeze(cleanTemplate(raw, { manifests })));
  }
  if (problems.length) throw new Error(`A template is not valid, so the server will not start:\n  ${problems.join('\n  ')}`);
  // By id (the files are read in order of their names).
  return found;
}

// The bundled templates, loaded once.
let loaded = null;
const all = () => (loaded ||= loadTemplates());
const get = (id) => all().get(id) || null;
const list = () => [...all().values()].map((t) => ({ id: t.id, name: t.name, description: t.description }));

// The live part of a template (the template itself, its words, the Home word, phases, home icon and module names and icons) onto an
// environment's store. Answers the template; null clears it (the store then reads the defaults).
function useLive(store, template) {
  // The whole template too: which modules it offers, its phase measure, call, workspace and additions (store.lookOf).
  store.envTemplate = template || null;
  store.templateWords = template ? { ...template.words, ...(template.home ? { home: template.home } : {}) } : null;
  store.templatePhases = template ? template.phases || [] : null;
  store.templateModuleNames = template ? moduleField(template, 'name') : null;
  store.templateModuleIcons = template ? moduleField(template, 'icon') : null;
  store.templateHomeIcon = template ? template.icons.home || null : null;
  return template;
}

// The bundled module ids a template's list needs, each after what it requires (a module after the ones it requires), with the modules
// it requires added though the template left them out.
function withRequirements(ids, manifests) {
  const out = [];
  const visit = (id, seen = new Set()) => {
    if (out.includes(id) || seen.has(id) || !manifests.has(id)) return;
    seen.add(id);
    for (const r of manifests.get(id).requires || []) visit(r, seen);
    out.push(id);
  };
  for (const id of ids) visit(id);
  return out;
}

// The modules a template turns on once, by id: its own entries.
const modulesToTurnOn = (template) => moduleIdsOf(template);

// Installs (when needed), puts in every space and turns on the bundled modules `ids`, each after what it requires,
// with those added. Answers what was skipped: [{ id, why }]. An enabled module is on in every space it may be in; a
// module not made for the Lobby never lands there (plan-modules, "the Lobby is for being together").
async function turnOnModules(env, ids, { allowed = () => true, modulesDir = MODULES_DIR, name = (id) => id } = {}) {
  const { modules } = env;
  const manifests = new Map(bundledModules(modulesDir).map((m) => [m.id, m]));
  const skipped = [];
  const failed = new Set();
  for (const id of withRequirements(ids.filter((m) => !BUILTIN_MODULE_IDS.includes(m)), manifests)) {
    const manifest = manifests.get(id);
    const missing = (manifest.requires || []).find((r) => failed.has(r));
    let why = null;
    // The AI Assistant is a module like the rest (plan-ai-assistant.md): a template that lists it gets it.
    if (!allowed(id)) why = 'not in the plan';
    else if (missing) why = `needs ${name(missing)}, which was skipped`;
    else {
      // In every space first, then on: one that installs but can't be turned on yet (Research, until the AI service is
      // set up) stays in every space, off, and is recorded with why, so turning it on later is all the owner does.
      try {
        if (!modules.isInstalled(id)) {
          const { zip } = bundledBuild(path.join(modulesDir, id));
          await modules.install(zip, { source: 'bundled' });
        }
        modules.update(id, { enabled: true });
      } catch (err) {
        why = err.message;
      }
    }
    if (why) { failed.add(id); skipped.push({ id, why }); }
  }
  return skipped;
}

// What a new space starts with, from a template: its profile (what the Workspace opens with is read live, store.lookOf).
function spaceDefaultsOf(template) {
  const out = {};
  if (template.spaceDefaults?.profile) out.profile = template.spaceDefaults.profile;
  return out;
}

// Applies a template's once-only part to an environment made from it (settings, the Lobby, the space defaults, then
// its modules; its icons are read live, store.allIcons), and answers what was skipped: [{ id, why }]. Safe
// to run again (the same result), but the server runs it only while the record has no appliedAt. `allowed(id)`: whether
// the billing plan includes a bundled module (a template never widens a plan); `modulesDir` where the bundled modules are.
async function applyTemplate(env, template, { allowed = () => true, modulesDir = MODULES_DIR, name = (id) => id } = {}) {
  const { store } = env;
  if (Object.keys(template.settings).length) store.updateSettings(template.settings);
  if (template.lobby.name !== undefined || template.lobby.description !== undefined) store.updateSpace(LOBBY, template.lobby);
  const defaults = spaceDefaultsOf(template);
  if (Object.keys(defaults).length) store.updateSettings({ spaceDefaults: defaults });
  // The home icon itself stays the template's (settings.homeIcon unset) until the owner picks one. Its icons are read
  // live (store.allIcons), never copied into the environment's own list (decision 12).
  if (template.icons.home) store.updateSettings({ homeIcon: null });
  store.updateSettings({ conferenceEnabled: offers(template, 'conference') });
  return turnOnModules(env, modulesToTurnOn(template), { allowed, modulesDir, name });
}

// --- switching (the switching addendum, GitHub #59) ------------------------------------------------------------------
// A switch changes only the live part at once (the store's useLive; the template's icons are read live); its
// once-only part is offered, and applied only as confirmed. A switch never turns anything off, never clears the owner's
// home icon, never touches the environment's settings (decision 1 at approval) or any module's data.

// What a switch to `template` would add, for the person switching to confirm:
//   modules: each module it lists (with what it requires) not already on in every space it may be in, with whether
//            the plan allows it ({ id, name, allowed, why? }); the conference when listed and off
//   lobby: the template's Lobby name and description when they differ from the Lobby's own, else null
//   spaceDefaults: the new-space profile, for each that differs from the environment's, else null
//   workspace: the template's shared workspaces for the spaces that read it (workspaceOffer), else null
//   tabs: { rows } when the template's tab list changed (the order and which tabs show), else null; applied to a space only by its reset
//   changes: [{ part, text }], one plain line for each part that changed (changesOf), then the fixed line that words and phases follow
//            the template by themselves
//   resettable: the spaces that read the template and whose tabs were set from another version of its workspaces (tabsFrom), for the
//            confirm's `resetSpaces`: { count, spaces: [{ id, name }] (at most 20), more }, else null
function offerFor(env, template, { allowed = () => true, modulesDir = MODULES_DIR, name = (id) => id, applied = null } = {}) {
  const { store, modules } = env;
  // With fingerprints from the last time this template's once-only part was applied or passed over, a part is offered
  // only when the template changed it since; without them (a switch, or a record from before), by the environment as
  // it is now.
  const prints = partFingerprints(template);
  const changed = (part) => !applied || applied[part] !== prints[part];
  const manifests = new Map(bundledModules(modulesDir).map((m) => [m.id, m]));
  const offered = [];
  if (changed('modules')) for (const id of withRequirements(modulesToTurnOn(template).filter((m) => !BUILTIN_MODULE_IDS.includes(m)), manifests)) {
    const view = modules.isInstalled(id) ? modules.view(id) : null;
    if (view && view.enabled) continue; // an enabled module is on in every space already
    const ok = Boolean(allowed(id));
    offered.push({ id, name: name(id), allowed: ok, ...(ok ? {} : { why: 'not in the plan' }) });
  }
  if (changed('modules') && offers(template, 'conference') && store.settings.conferenceEnabled === false) offered.push({ id: 'conference', name: name('conference'), allowed: true });
  const lobby = store.spaceById(LOBBY);
  const lobbyDiffers = (template.lobby.name !== undefined && template.lobby.name !== lobby?.name) || (template.lobby.description !== undefined && template.lobby.description !== lobby?.description);
  const wanted = spaceDefaultsOf(template);
  const haveDefaults = store.settings.spaceDefaults;
  const defaultsOffer = {};
  if (wanted.profile && wanted.profile !== haveDefaults?.profile) defaultsOffer.profile = wanted.profile;
  const offer = {
    modules: offered,
    lobby: changed('lobby') && lobbyDiffers ? { name: template.lobby.name ?? lobby?.name ?? '', description: template.lobby.description ?? lobby?.description ?? '' } : null,
    spaceDefaults: changed('spaceDefaults') && Object.keys(defaultsOffer).length ? defaultsOffer : null,
    workspace: changed('workspace') ? workspaceOffer(env, template) : null,
    tabs: changed('tabs') && hasTabList(template) ? { rows: template.workspace.tabs.length } : null,
  };
  return { ...offer, changes: changesOf(store, offer, name), resettable: resettableOf(store, template) };
}

// The plain list of what changed, one line for each part of an offer that has something, in the environment's words, and last the
// fixed line: words and phases are read live from the template, so nothing records that they changed and nothing can say so.
// [{ part: 'modules' | 'lobby' | 'spaceDefaults' | 'workspace' | 'tabs' | 'live', text }]
function changesOf(store, offer, name) {
  const space = store.word('space');
  const out = [];
  if (offer.modules.length) out.push({ part: 'modules', text: `${store.word('module', { many: true, cap: true })} to turn on: ${offer.modules.map((m) => `${m.name || name(m.id)}${m.allowed === false ? ' (not in the plan)' : ''}`).join(', ')}.` });
  if (offer.lobby) out.push({ part: 'lobby', text: "The Lobby's name or description changes." });
  if (offer.spaceDefaults) out.push({ part: 'spaceDefaults', text: `What a new ${space} starts with changes.` });
  if (offer.workspace) out.push({ part: 'workspace', text: `Workspaces to add or replace: ${offer.workspace.rows.map((r) => r.name).join(', ')}.` });
  if (offer.tabs) out.push({ part: 'tabs', text: 'The tab order and which tabs show changed.' });
  out.push({ part: 'live', text: `Words and phases already follow the template, in every ${space}.` });
  return out;
}

// The spaces whose tabs are behind the template (plan-template-tab-list.md, decisions 6 and 7): the spaces that read it (spacesReading)
// when it has tabs to reset (hasTabsToReset), whose `tabsFrom` is not the fingerprint of its workspace now. A space with no key counts as
// behind. None when the template has nothing to reset a space to.
const tabsBehind = (space, template) => hasTabsToReset(template) && space.tabsFrom !== workspaceFingerprint(template.workspace);
const behindSpaces = (store, template) => spacesReading(store, template).filter((sp) => tabsBehind(sp, template));
function resettableOf(store, template) {
  const behind = behindSpaces(store, template);
  if (!behind.length) return null;
  return { count: behind.length, spaces: behind.slice(0, DIFFERS_LISTED).map((sp) => ({ id: sp.id, name: sp.name })), more: Math.max(0, behind.length - DIFFERS_LISTED) };
}

// --- the template's shared workspaces, for the spaces that exist (plan-template-workspaces.md) ---------------------------
// The spaces a template's workspaces reach: every space but the Lobby (never seeded; asides are not spaces) that reads the template,
// through its own (while the environment lets a space have one) or the environment's: Store#lensTemplateOf, the one resolver.
const DIFFERS_LISTED = 20;
const spacesReading = (store, template) => store.spaces.filter((sp) => !sp.isLobby && store.lensTemplateOf(sp.id).template?.id === template.id);
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
const hasWorkspace = (store, spaceId, spec) => store.layouts.sharedOf(spaceId).find((l) => sameName(l.name, spec.name)) || null;
// Whether a space's workspace is not what the template gives: another shape or areas, or another icon when the template gives
// one (a replace never takes an icon away, so one it leaves alone is not a difference).
const workspaceDiffers = (have, spec) => JSON.stringify([have.shape, have.areas]) !== JSON.stringify([spec.shape, spec.areas]) || (Boolean(spec.icon) && have.icon !== spec.icon);
// What the template's workspaces offer the spaces that read it, or null when it has none to offer (one with no area filled is
// never offered):
//   { spaces: <spaces reading it>,
//     rows: [{ index, name, icon?, add, here, differs: [{ id, name }], differsMore }],
//           index: the place in the template's workspace.shared; add: spaces with no workspace of the name; here: spaces with one
//           (case not counted); differs: of those, the spaces whose own differs from the template's, at most 20 (differsMore: the rest)
//     full: [{ id, name, free }] } spaces that can't take every row that adds to them: `free` places left
function workspaceOffer(env, template) {
  const offered = offeredWorkspaces(template);
  if (!offered.length) return null;
  const { store } = env;
  const spaces = spacesReading(store, template);
  const rows = offered.map(({ spec, index }) => {
    const here = spaces.map((sp) => ({ sp, have: hasWorkspace(store, sp.id, spec) })).filter((x) => x.have);
    const differs = here.filter(({ have }) => workspaceDiffers(have, spec)).map(({ sp }) => ({ id: sp.id, name: sp.name }));
    return { index, name: spec.name, ...(spec.icon ? { icon: spec.icon } : {}), add: spaces.length - here.length, here: here.length, differs: differs.slice(0, DIFFERS_LISTED), differsMore: Math.max(0, differs.length - DIFFERS_LISTED) };
  });
  const full = [];
  for (const sp of spaces) {
    const free = LAYOUT_LIMITS.shared - store.layouts.sharedOf(sp.id).length;
    if (offered.filter(({ spec }) => !hasWorkspace(store, sp.id, spec)).length > free) full.push({ id: sp.id, name: sp.name, free });
  }
  return { spaces: spaces.length, rows, full };
}

// What adding and replacing the template's workspaces does to ONE space, the one rule the offer's confirm and a space's reset
// of its tabs share: `adds` are the specs to add where the space has none of the name, `replaces` the specs whose same-named
// workspace is overwritten. Answers { full, added: [{ layout, name }], replaced: [{ layout, name }] }.
//   - adds that would take the space over the cap (LAYOUT_LIMITS.shared) add none (`full`: true); a replace still applies, because
//     it adds nothing;
//   - an added workspace goes last (Layouts#add; this never writes the space's tabs or default), by `by` (a user key, or null);
//   - a replaced one takes the template's shape and areas, and its icon when the template gives one, through Layouts#update: its
//     id, its own spelling of the name and its place stay. One that is the template's already is left alone.
const missingFrom = (store, spaceId, specs) => specs.filter((spec) => !hasWorkspace(store, spaceId, spec));
const freeSharedIn = (store, spaceId) => LAYOUT_LIMITS.shared - store.layouts.sharedOf(spaceId).length;
function writeWorkspaces(store, spaceId, { adds = [], replaces = [], by = null } = {}) {
  const out = { full: false, added: [], replaced: [] };
  const toAdd = missingFrom(store, spaceId, adds);
  if (toAdd.length > freeSharedIn(store, spaceId)) out.full = true;
  else {
    for (const spec of toAdd) {
      const made = store.layouts.add(spaceId, by, { name: spec.name, shape: spec.shape, areas: spec.areas, ...(spec.icon ? { icon: spec.icon } : {}) });
      out.added.push({ layout: made.id, name: made.name });
    }
  }
  for (const spec of replaces) {
    const have = hasWorkspace(store, spaceId, spec);
    if (!have || !workspaceDiffers(have, spec)) continue;
    store.layouts.update(spaceId, have.id, { shape: spec.shape, areas: spec.areas, ...(spec.icon ? { icon: spec.icon } : {}) });
    out.replaced.push({ layout: have.id, name: have.name });
  }
  return out;
}

// Adds and replaces the template's workspaces in each space that reads it, as confirmed (decisions 4 to 7, 10 and 11):
// `add`: the `index` of each row to add where a space has none of the name; `replace`: the rows whose same-named workspace to
// overwrite. Both are checked against the offer by the caller. For each space, writeWorkspaces' rule.
// Answers { added, replaced, spaces, full: [{ id, name }], changes: [{ space, layout, change: 'added' | 'saved' }] }.
function applyWorkspaces(env, template, { add = [], replace = [], by = null } = {}) {
  const { store } = env;
  const offered = new Map(offeredWorkspaces(template).map(({ spec, index }) => [index, spec]));
  const adds = [...add].sort((a, b) => a - b).map((i) => offered.get(i)).filter(Boolean);
  const replaces = [...replace].sort((a, b) => a - b).map((i) => offered.get(i)).filter(Boolean);
  const out = { added: 0, replaced: 0, spaces: 0, full: [], changes: [] };
  if (!adds.length && !replaces.length) return out;
  for (const sp of spacesReading(store, template)) {
    const done = writeWorkspaces(store, sp.id, { adds, replaces, by });
    if (done.full) out.full.push({ id: sp.id, name: sp.name });
    for (const a of done.added) out.changes.push({ space: sp.id, layout: a.layout, change: 'added' });
    for (const r of done.replaced) out.changes.push({ space: sp.id, layout: r.layout, change: 'saved' });
    out.added += done.added.length;
    out.replaced += done.replaced.length;
    if (done.added.length || done.replaced.length) out.spaces += 1;
  }
  return out;
}

// Whether a template has tabs to reset a space to: a shared workspace with something in it, or a tab list.
const hasTabsToReset = (template) => offeredWorkspaces(template).length > 0 || hasTabList(template);

// What the template's tab list makes of one space's tabs (Store#workspaceSeed, as a new space gets them): the shared workspaces of the
// template by name -> this space's id (`made`: ids for those not added yet, so the check before the first write can run), the
// space's other workspaces following in the order it has now.
function seedFor(store, template, spaceId, made = new Map()) {
  const given = Array.isArray(template.workspace?.shared) ? template.workspace.shared : [];
  const ids = new Map(given.map((spec) => [spec.name, hasWorkspace(store, spaceId, spec)?.id || made.get(spec.name)]).filter(([, id]) => id));
  const space = store.spaceById(spaceId);
  const follow = tabsOf(space.tabs, store.tabIdsOf(spaceId)).order;
  return { ids, seed: store.workspaceSeed(template.workspace, ids, follow) };
}

// Resets ONE space's tabs to its template (plan-template-tab-list.md, Decision 1): every shared workspace the template gives
// (offeredWorkspaces) is added where the space has none of the name and set to the template's shape, areas and icon where it has
// one (writeWorkspaces, as the offer does), then the space's tabs order and hide list are written from the template's
// tab list (Store#workspaceSeed, as a new space gets them), the shared ids by name for this space. A shared workspace the template
// does not name is left as it is, follows in the order it has now and is hidden. Nothing else in the space changes; a module that
// is off stays off (its tab is listed and shows when the module is on). The first tab shown opens first.
// Answers { refused: <one sentence> } and writes nothing when the reset can't be done: the space would be over the cap of shared
// workspaces, or nothing would be on in the bar. Else { added, saved, hidden: [the names of the space's own shared workspaces the
// template does not name] }.
function resetTabs(env, template, spaceId, { by = null } = {}) {
  const { store } = env;
  const offered = offeredWorkspaces(template).map(({ spec }) => spec);
  const adding = missingFrom(store, spaceId, offered);
  if (adding.length > freeSharedIn(store, spaceId)) {
    const free = freeSharedIn(store, spaceId);
    return { refused: `This ${store.word('space')} can take ${free} more shared workspace${free === 1 ? '' : 's'}, and the template adds ${adding.length}. Delete one first.` };
  }
  store.layouts.mustWrite(); // an unreadable layouts file refuses before anything is changed
  // Everything that can refuse is checked before the first write (the shared workspaces and the space record are two stores).
  const fake = new Map(adding.map((spec) => [spec.name, `l${String(adding.indexOf(spec)).padStart(6, 'z')}`]));
  const plan = seedFor(store, template, spaceId, fake).seed;
  const here = new Set([...store.onHereIds(spaceId), ...fake.values()]);
  const planned = tabsOf(plan.tabs, [...store.tabIdsOf(spaceId), ...fake.values()]);
  if (!planned.order.some((id) => here.has(id) && !planned.hide.includes(id))) return { refused: KEEP_ONE };
  const done = writeWorkspaces(store, spaceId, { adds: offered, replaces: offered, by });
  const { ids, seed } = seedFor(store, template, spaceId);
  const named = new Set(ids.values());
  const hidden = store.layouts.sharedOf(spaceId).filter((l) => !named.has(l.id)).map((l) => l.name);
  // tabsFrom in the same save as the tabs: a reset that fails leaves the notice (decision 6).
  store.updateSpace(spaceId, { tabs: seed.tabs }, { by, tabsFrom: workspaceFingerprint(template.workspace) });
  return { added: done.added, saved: done.replaced, hidden };
}

// Keep mine (plan-template-tab-list.md, decision 9): one space's tabs stay as they are and the notice goes until the template's
// workspace changes again. Writes `tabsFrom` and nothing else.
function keepTabs(env, template, spaceId, { by = null } = {}) {
  env.store.updateSpace(spaceId, {}, { by, tabsFrom: workspaceFingerprint(template.workspace) });
}

// Resets the tabs of every space that reads the template and is behind it (behindSpaces), one at a time, each through resetTabs, so the
// offer's confirm and a space's own button share one rule. A space resetTabs refuses (over the cap, or nothing would be on), or whose
// files refuse, is left as it was and named; the rest still go (decision 10). Answers { done, refused: [{ id, name, why }], changes }:
// `changes` are the notices to send, [{ space, layout, change: 'added' | 'saved' | 'tabs' }], once for each workspace added or set,
// then one for the tabs of each space reset.
function resetSpaces(env, template, { by = null } = {}) {
  const out = { done: 0, refused: [], changes: [] };
  for (const sp of behindSpaces(env.store, template)) {
    let did;
    try { did = resetTabs(env, template, sp.id, { by }); } catch (err) {
      if (!(err instanceof StoreError || err instanceof LayoutError)) throw err;
      did = { refused: err.message };
    }
    if (did.refused) { out.refused.push({ id: sp.id, name: sp.name, why: did.refused }); continue; }
    for (const a of did.added) out.changes.push({ space: sp.id, layout: a.layout, change: 'added' });
    for (const r of did.saved) out.changes.push({ space: sp.id, layout: r.layout, change: 'saved' });
    out.changes.push({ space: sp.id, layout: null, change: 'tabs' });
    out.done += 1;
  }
  return out;
}

// Applies what was confirmed of the offer: `modules` (ids from the offer; anything else is ignored), and `lobby` and
// `spaceDefaults` (true to take the template's). Answers what was skipped: every offered
// module the plan leaves out, and any confirmed one that could not be turned on, with why. Turns nothing off.
async function applyOffer(env, template, { modules: ids = [], lobby = false, spaceDefaults = false } = {}, opts = {}) {
  const { store } = env;
  const offer = offerFor(env, template, opts);
  const offeredIds = new Set(offer.modules.map((m) => m.id));
  const chosen = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string' && offeredIds.has(id)))];
  if (lobby === true && offer.lobby) store.updateSpace(LOBBY, offer.lobby);
  if (spaceDefaults === true && offer.spaceDefaults) store.updateSettings({ spaceDefaults: offer.spaceDefaults });
  if (chosen.includes('conference')) store.updateSettings({ conferenceEnabled: true }); // offered only while off; never turned off
  const skipped = offer.modules.filter((m) => !m.allowed).map((m) => ({ id: m.id, why: m.why }));
  const allowedChosen = chosen.filter((id) => !BUILTIN_MODULE_IDS.includes(id) && offer.modules.find((m) => m.id === id).allowed);
  for (const miss of await turnOnModules(env, allowedChosen, opts)) if (!skipped.some((x) => x.id === miss.id)) skipped.push(miss);
  return skipped;
}

module.exports = {
  PARTS, partFingerprints, appliedPartsChanged, appliedOnceFingerprint, wholeFingerprint, loadTemplates, problemsOf, cleanTemplate, storedFields,
  get, list, all, useLive, applyTemplate, withRequirements, turnOnModules, offerFor, applyOffer, applyWorkspaces, resetTabs, keepTabs, resetSpaces, tabsBehind, hasTabsToReset, moduleIdsOf, offers,
  bundledManifests, FIELDS, MODULE_KEYS, BUILTIN_MODULE_IDS, SETTINGS, TEMPLATES_DIR, CALL_POSITIONS, CALL_LAYOUTS, PHASE_MEASURES,
  MAX_VERSION, MAX_TEMPLATE_BYTES, MAX_STARTER_BYTES, MAX_STARTER_KEYS, MAX_REACTIONS, MAX_ICON_SET, MAX_STARTER_SPACES, STARTER_SPACE_NAME_MAX, MAX_MODULES,
};
