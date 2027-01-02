// Installed modules: validating an uploaded zip, unpacking it, and keeping the
// registry of what is installed, enabled, and approved. See docs/MODULES.md.
//
// On disk, under DATA_DIR/modules:
//   registry.json                     what is installed and its state
//   <id>/versions/<version>/...       the module's files, one folder per version
//   <id>/data/                        the module's own data (kept across upgrades)
//
// Modules are front-end only: nothing in a zip is ever run by the server, so
// the file types are allowlisted and the zip is read entirely in memory
// against hard caps before a single byte is written.

const fs = require('fs');
const { writePrivate, makePrivateDir } = require('./private-files');
const path = require('path');
const { storageLine, STORAGE_SAY } = require('./server-log');
const yauzl = require('yauzl');
const { productName } = require('./product-name');
const { StoreError } = require('./store');
const weatherProviders = require('./weather-providers');
const { KINDS: WEATHER_WORD_KINDS } = require('./weather-places');
const { word, fill } = require('./words');
const { DESTINATION_IDS, DESTINATION_PARTS } = require('./destinations');
const { cleanShape } = require('./layout-shapes');
const { cleanWorkspaceId } = require('./module-workspaces');
const objectFormat = require('./object-format');
const { cleanGuards, unreadableGuards } = require('./module-guards');
const { cleanActionAi } = require('./action-catalog');
const { SERVER_FILE_RE } = require('./module-actions');
const { serverLibraryOf } = require('./module-build');
const { cleanComments } = require('./comments');
const { PART_PREFIX_RE, PARTS_MAX, hasParts } = require('./object-parts');

// The text a person reads from a manifest, which may name levels by {space}-style placeholders (server/words.js's fill):
// its description, its permissions' labels, its settings' labels and help (and their
// options'), its events' and actions' labels, and what its kinds of item are called. The module's name is a name and
// is not filled. Answers the manifest itself when it has no placeholder, else a filled copy.
// `{name}` is not a word: in a kind's name it stands for the module's shown name, filled where the kind is named
// (kindNameOf in index.js), so it never counts here and fill() leaves it as it is.
const PLACEHOLDER_RE = /\{(?:(?:a|an|A|An) )?(?!name\})[A-Za-z]+\}/;
function manifestTexts(m) {
  const out = [];
  const at = (obj, key) => { if (obj && typeof obj[key] === 'string') out.push([obj, key]); };
  at(m, 'description');
  for (const d of Array.isArray(m.surfaces?.destination) ? m.surfaces.destination : []) at(d, 'label');
  for (const p of m.permissions || []) at(p, 'label');
  for (const d of m.settings || []) {
    at(d, 'label'); at(d, 'help');
    for (const o of d.options || []) { at(o, 'label'); at(o, 'help'); }
  }
  for (const e of m.events?.publishes || []) at(e, 'label');
  for (const a of m.actions?.provides || []) { at(a, 'label'); at(a, 'description'); for (const k of Object.keys(a.inputHints || {})) at(a.inputHints, k); }
  for (const k of m.refs?.produces || []) { at(k, 'name'); at(k.today?.ready, 'label'); }
  return out;
}
const hasPlaceholders = (manifest) => manifestTexts(manifest).some(([o, k]) => PLACEHOLDER_RE.test(o[k]));
function fillManifest(manifest, resolved) {
  if (!manifest || !hasPlaceholders(manifest)) return manifest;
  const copy = structuredClone(manifest);
  for (const [o, k] of manifestTexts(copy)) o[k] = fill(o[k], resolved);
  return copy;
}

// Most inputs one action may declare. The Calendar's createEvent takes ten and an Itinerary suggestion more; the cleaner keeps
// the first this many and says in the log which it dropped.
const MAX_ACTION_INPUTS = 20;
// The most actions one module declares; one more is left out of the manifest, with a warning naming it.
const MAX_MODULE_ACTIONS = 16;
const MB = 1024 * 1024;
const LIMITS = {
  zipBytes: 10 * MB, // the upload itself
  files: 500,
  fileBytes: 10 * MB, // any one file, unpacked
  totalBytes: 40 * MB, // everything, unpacked
  keepVersions: 3, // newest versions kept for rollback, plus the active one
};
const ALLOWED_EXT = new Set([
  '.html', '.htm', '.js', '.mjs', '.css', '.json', '.txt', '.md', '.map',
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.ico',
  '.woff', '.woff2', '.ttf', '.otf',
]);
const HOOKS = ['schedule', 'notify', 'ai', 'external', 'weather', 'booking'];

// A manifest's hooks, each true or false, except `ai`: true (it can't work without the AI service) or "optional" (it uses the
// service when it is on and works without it). Anything else for `ai` is refused.
function cleanHooks(raw) {
  const hooks = Object.fromEntries(HOOKS.map((h) => [h, Boolean(raw?.[h])]));
  if (raw && Object.prototype.hasOwnProperty.call(raw, 'ai')) {
    if (raw.ai !== true && raw.ai !== 'optional') throw new ModuleError('module.json: hooks.ai must be true (the module needs AI, so it requires the AI Assistant module) or "optional" (it uses the service when it is on)');
    hooks.ai = raw.ai;
  }
  return hooks;
}
// What an object's summary (what another module may show of it) can carry, and which of the producing module's own
// stored fields fill it (`refs.produces[].summary`). See documentation/api/api-module-sdk.md ("Objects").
// `doneAt`: a time (milliseconds) after which the summary's `done` is true whatever the `done` field says (a poll that
// closes by its time). `phase`: the id of the template phase an entry names (a planner's; a phase measured by goals is done when every
// entry that names it is done); `progress`: how far along it is, a whole number from 0 to 100. `minutes`: time spent, a whole
// number from 1 to 1440; `billable`: true when it may be billed to a client (has=billable); `person`: the key of the person it
// belongs to (plan-timesheets-invoicing.md, step 1). `number`: the object's own number, shown as "#1929" and found exactly by
// the search (an issue's number, an invoice's); a whole number from 1 or a short text. Its field may be a dotted path
// into the stored value ("source.number", up to three names), as no other key's may.
const SUMMARY_FIELDS = ['title', 'subtitle', 'when', 'end', 'allDay', 'done', 'doneAt', 'place', 'category', 'type', 'text', 'amount', 'planned', 'paidBy', 'sharedBy', 'icon', 'visit', 'color', 'spaces', 'phase', 'progress', 'minutes', 'billable', 'person', 'number'];
const REF_KIND_RE = /^[a-z][a-z0-9-]{0,23}$/;
const REF_CONSUME_RE = /^[a-z][a-z0-9-]{1,31}:[a-z][a-z0-9-]{0,23}$/;
const SCOPES = ['environment', 'space', 'person'];
// Plan-names step 5c, the hard break: a manifest speaks only the new names. One that still uses an old one (a scope
// `room` or `server`, a setting's scope `room` or `server`, `install.settingsFrom: "server"`, a permission default
// keyed `user`, from step 6 `surfaces.panel`, and from step 7 a kind's `card`) is refused at install with a sentence naming the field and what to use instead; one already
// installed does not run (see ModuleManager.outdated) and its card says so.
const OLD_SCOPE_NAMES = {
  room: { use: 'space', why: productName() + ' renamed rooms to spaces' },
  server: { use: 'environment', why: productName() + ' renamed the server to the environment' },
};
// Filled with the environment's words where it is shown (list()); OUTDATED is the text in the default words.
const OUTDATED_TEXT = 'This {module} was built for an older version of ' + productName() + ' and needs an update from its author.';
const OUTDATED = fill(OUTDATED_TEXT, null);
// The old name of surfaces.canvas (plan-names decision 13), named only so a manifest that still uses it is refused.
const OLD_CANVAS_SURFACE = 'panel';
// The old name of a kind's summary (plan-names decision 6), named only so a manifest that still uses it is refused.
const OLD_SUMMARY = 'card';
const isOldScope = (s) => typeof s === 'string' && Object.prototype.hasOwnProperty.call(OLD_SCOPE_NAMES, s);
// The first old name a raw manifest uses, as the sentence that refuses it, or null when it uses none.
function oldNameIn(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const scopes = Array.isArray(raw.scope) ? raw.scope : [raw.scope];
  const oldScope = scopes.find(isOldScope);
  if (oldScope) return `module.json uses the old scope "${oldScope}"; use "${OLD_SCOPE_NAMES[oldScope].use}" (${OLD_SCOPE_NAMES[oldScope].why}).`;
  for (const r of Array.isArray(raw.settings) ? raw.settings : []) {
    if (r && isOldScope(r.scope)) return `module.json: setting "${String(r.key ?? '')}" uses the old scope "${r.scope}"; use "${OLD_SCOPE_NAMES[r.scope].use}" (${OLD_SCOPE_NAMES[r.scope].why}).`;
  }
  const from = raw.install && typeof raw.install === 'object' ? raw.install.settingsFrom : undefined;
  if (isOldScope(from)) return `module.json: install.settingsFrom uses the old name "${from}"; use "${OLD_SCOPE_NAMES[from].use}" (${OLD_SCOPE_NAMES[from].why}).`;
  for (const p of Array.isArray(raw.permissions) ? raw.permissions : []) {
    if (p && p.default && typeof p.default === 'object' && Object.prototype.hasOwnProperty.call(p.default, 'user')) {
      return `module.json: permission "${String(p.key ?? '')}" names the old role "user" in its default; use "member" (${productName()} renamed the user role to member).`;
    }
  }
  // Plan-names step 6: a module's docked or floating surface is on the canvas (surfaces.canvas), no longer a panel.
  if (raw.surfaces && typeof raw.surfaces === 'object' && Object.prototype.hasOwnProperty.call(raw.surfaces, OLD_CANVAS_SURFACE)) {
    return `module.json uses the old surfaces.${OLD_CANVAS_SURFACE}; use surfaces.canvas (${productName()} renamed a module's panel to its place on the canvas).`;
  }
  // Plan-names step 7: what a kind of object shows of itself is its summary, no longer a card.
  for (const p of Array.isArray(raw.refs?.produces) ? raw.refs.produces : []) {
    if (p && typeof p === 'object' && Object.prototype.hasOwnProperty.call(p, OLD_SUMMARY)) {
      return `module.json: refs kind "${String(p.kind ?? '')}" uses the old ${OLD_SUMMARY}; use summary (${productName()} renamed an object's ${OLD_SUMMARY} to its summary).`;
    }
  }
  return null;
}
const ID_RE = /^[a-z][a-z0-9-]{1,31}$/;
// The folders the host keeps inside DATA_DIR/modules/<id>/, which a module's file setting can't name.
const RESERVED_FOLDERS = ['versions', 'library', 'data', 'uploads', 'trash', 'shared-pages', 'booking-pages', 'bookings'];
const { cleanRows, cleanFields, cleanMaxRows, rowCap, MAX_ROWS_LIMIT } = require('./setting-list');
const VERSION_RE = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

class ModuleError extends StoreError {}

const parseVersion = (v) => v.split('.').map(Number);
function compareVersions(a, b) {
  const [x, y] = [parseVersion(a), parseVersion(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

// --- reading the zip ------------------------------------------------------

// Every regular file in the zip as name -> Buffer, or a ModuleError. Nothing
// touches the disk here.
function readZip(buffer) {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true }, (err, zip) => {
      if (err) return reject(new ModuleError("that isn't a readable zip file"));
      const files = new Map();
      let total = 0;
      const fail = (message) => { zip.close(); reject(new ModuleError(message)); };
      zip.on('error', (e) => fail(/relative path|absolute path|invalid characters/.test(e?.message || '') ? 'the zip contains an unsafe file path' : "that isn't a readable zip file"));
      zip.on('end', () => resolve(files));
      zip.on('entry', (entry) => {
        const name = entry.fileName;
        if (name.endsWith('/')) return zip.readEntry(); // a folder
        if (name.startsWith('__MACOSX/') || path.posix.basename(name) === '.DS_Store') return zip.readEntry();
        if (files.size >= LIMITS.files) return fail(`too many files (more than ${LIMITS.files})`);
        // yauzl has already refused absolute paths, "..", and backslashes.
        if (/[\u0000-\u001f]/.test(name)) return fail(`bad file name: ${name}`);
        const mode = (entry.externalFileAttributes >>> 16) & 0o170000;
        if (mode === 0o120000) return fail(`symbolic links aren't allowed: ${name}`);
        if (!ALLOWED_EXT.has(path.posix.extname(name).toLowerCase())) return fail(`file type not allowed: ${name}`);
        if (entry.uncompressedSize > LIMITS.fileBytes) return fail(`${name} is larger than ${LIMITS.fileBytes / MB} MB`);
        total += entry.uncompressedSize;
        if (total > LIMITS.totalBytes) return fail(`the ${word('module')} is larger than ${LIMITS.totalBytes / MB} MB unpacked`);
        zip.openReadStream(entry, (streamErr, stream) => {
          if (streamErr) return fail("that isn't a readable zip file");
          const chunks = [];
          let size = 0;
          stream.on('data', (chunk) => {
            size += chunk.length; // trust the bytes, not the header's claim
            if (size > LIMITS.fileBytes) { stream.destroy(); return fail(`${name} is larger than ${LIMITS.fileBytes / MB} MB`); }
            chunks.push(chunk);
          });
          stream.on('error', () => fail("that isn't a readable zip file"));
          stream.on('end', () => {
            files.set(name, Buffer.concat(chunks));
            zip.readEntry();
          });
        });
      });
      zip.readEntry();
    });
  });
}

// A zip made by right-clicking a folder has everything inside that one
// folder; accept that as well as module.json at the root.
function stripWrapperFolder(files) {
  if (files.has('module.json')) return files;
  const roots = new Set([...files.keys()].map((n) => n.split('/')[0]));
  if (roots.size !== 1) return files;
  const [root] = roots;
  if (!files.has(`${root}/module.json`)) return files;
  return new Map([...files].map(([n, data]) => [n.slice(root.length + 1), data]));
}

// --- the manifest ---------------------------------------------------------

const text = (value, max) => String(value ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

function cleanEntry(value, files, what) {
  const entry = typeof value === 'string' ? value.trim() : '';
  if (!entry || !/^[A-Za-z0-9_.\-/]+$/.test(entry) || entry.startsWith('/') || entry.split('/').includes('..')) {
    throw new ModuleError(`${what} needs a valid "entry" file`);
  }
  if (!/\.html?$/i.test(entry)) throw new ModuleError(`${what} entry must be an .html file`);
  if (!files.has(entry)) throw new ModuleError(`${what} entry ${entry} isn't in the zip`);
  return entry;
}

// A number for each set of words manifestOf has seen (by identity), so the filled-manifest cache is keyed without reading the words.
const wordsSerial = new WeakMap();
let wordsSerialLast = 0;

const clamp = (value, min, max, fallback) => (Number.isFinite(Number(value)) ? Math.max(min, Math.min(max, Math.round(Number(value)))) : fallback);

// The validated manifest we keep, or a ModuleError saying what's wrong.
// Anything the manifest says beyond these fields is ignored.
// Refs: the kinds of object a module lets other modules point at (`produces`), and other modules' objects it
// wants to point at (`consumes`, approved by an admin like permissions and hooks are). Always returns both
// lists; throws on a bad declaration. The stored module.json is the author's original, so this runs
// again whenever a manifest is read (see manifestOf).
function cleanRefs(rawRefs, id) {
  const refs = { produces: [], consumes: [] };
  for (const p of Array.isArray(rawRefs?.produces) ? rawRefs.produces.slice(0, 10) : []) {
    const kind = typeof p?.kind === 'string' ? p.kind.trim() : '';
    if (!REF_KIND_RE.test(kind)) throw new ModuleError(`module.json: refs kind "${kind}" must be lowercase letters, digits or dashes`);
    if (refs.produces.some((x) => x.kind === kind)) throw new ModuleError(`module.json: refs kind "${kind}" is listed twice`);
    // The stored key an item lives under: a fixed prefix then {id}, such as "event:{id}".
    const key = typeof p.key === 'string' ? p.key : '';
    if (!/^[a-z][a-z0-9_-]{0,23}:\{id\}$/.test(key)) throw new ModuleError(`module.json: refs "${kind}" needs a "key" like "event:{id}"`);
    const summary = {};
    for (const field of SUMMARY_FIELDS) {
      const from = p.summary?.[field];
      if (from === undefined || from === null) continue;
      // Only `number` may be a dotted path: the other keys are also read straight from the stored value in places.
      const shape = field === 'number' ? /^[A-Za-z][A-Za-z0-9_]{0,31}(\.[A-Za-z][A-Za-z0-9_]{0,31}){0,2}$/ : /^[A-Za-z][A-Za-z0-9_]{0,31}$/;
      if (typeof from !== 'string' || !shape.test(from)) throw new ModuleError(`module.json: refs "${kind}" summary.${field} must name a stored field`);
      summary[field] = from;
    }
    if (!summary.title) throw new ModuleError(`module.json: refs "${kind}" needs a summary.title`);
    // What a person sees it called; whether the module can open one of its objects when asked (it
    // handles host.objects.onOpen); whether it shows what links to its objects (host.objects.linksTo).
    const name = String(p.name ?? '').replace(/\p{Cc}/gu, ' ').trim().slice(0, 40) || kind.charAt(0).toUpperCase() + kind.slice(1);
    const produced = { kind, name, key, summary, open: Boolean(p.open), backlinks: Boolean(p.backlinks) };
    // Plain words for the stored `category` (or, when it is empty, the stored `kind`): { "stay": "Lodging" }. The summary
    // then offers the words, so a module that reads categories by name (Budget) needs no table of this module's kinds.
    if (p.categoryNames && typeof p.categoryNames === 'object' && !Array.isArray(p.categoryNames)) {
      if (!summary.category) throw new ModuleError(`module.json: refs "${kind}" categoryNames needs a summary.category`);
      const names = {};
      for (const [from, to] of Object.entries(p.categoryNames).slice(0, 40)) {
        const words = typeof to === 'string' ? to.replace(/\p{Cc}/gu, ' ').trim().slice(0, 30) : '';
        if (/^[A-Za-z0-9_-]{1,32}$/.test(from) && words) names[from] = words;
      }
      if (Object.keys(names).length) produced.categoryNames = names;
    }
    const holds = cleanHolds(kind, p.holds);
    if (holds) produced.holds = holds;
    const dated = cleanDated(kind, p.dated);
    if (dated) produced.dated = dated;
    const mirror = cleanMirror(kind, p.mirror, dated);
    if (mirror) produced.mirror = mirror;
    const create = cleanCreate(kind, p.create, mirror);
    if (create) produced.create = create;
    // Offered to a person's calendar feed (plan-google-calendar.md, decision 6): only what its author marks, and only
    // a dated kind.
    if (p.feed !== undefined && p.feed !== null) {
      if (typeof p.feed !== 'boolean') throw new ModuleError(`module.json: refs "${kind}" feed must be true or false`);
      if (p.feed && !dated) throw new ModuleError(`module.json: refs "${kind}" feed needs "dated"`);
      if (p.feed) produced.feed = true;
    }
    // Shown on a calendar as a marker that links back to the object (plan-calendar-markers.md, decision 1): never a
    // twin and never in a calendar feed, so not with "mirror" or "feed".
    if (p.marker !== undefined && p.marker !== null) {
      if (typeof p.marker !== 'boolean') throw new ModuleError(`module.json: refs "${kind}" marker must be true or false`);
      if (p.marker && !dated) throw new ModuleError(`module.json: refs "${kind}" marker needs "dated"`);
      if (p.marker && mirror) throw new ModuleError(`module.json: refs "${kind}" marker can't be used with "mirror"`);
      if (p.marker && produced.feed) throw new ModuleError(`module.json: refs "${kind}" marker can't be used with "feed"`);
      if (p.marker) produced.marker = true;
    }
    // What the kind gives a person's Today (plan-today.md, "The manifest"): read by the server from the stored objects.
    const today = cleanToday(kind, p.today, summary, dated);
    if (today) produced.today = today;
    // The stored keys that belong to one of its objects beside its record (server/object-parts.js): `parts: ["text"]` makes
    // `text:<id>:<rest>` a part of the object at this kind's key with that id.
    if (p.parts !== undefined && p.parts !== null) {
      if (!Array.isArray(p.parts) || !p.parts.length || p.parts.length > PARTS_MAX) throw new ModuleError(`module.json: refs "${kind}" parts must list 1 to ${PARTS_MAX} key prefixes`);
      const parts = [];
      for (const prefix of p.parts) {
        if (typeof prefix !== 'string' || !PART_PREFIX_RE.test(prefix)) throw new ModuleError(`module.json: refs "${kind}" parts must be key prefixes like "text": lowercase letters, digits, dashes or underscores`);
        if (!parts.includes(prefix)) parts.push(prefix);
      }
      produced.parts = parts;
    }
    // The parts the open page applies itself (server/object-parts.js handedOverPart): `handedOver: ["handover"]`, each one of this
    // kind's `parts`. A change to such a part is listed in What it changed with no Undo, and says why. Only a bundled module may
    // declare it (server/module-check.js).
    if (p.handedOver !== undefined && p.handedOver !== null) {
      if (!Array.isArray(p.handedOver) || !p.handedOver.length || !produced.parts || p.handedOver.some((x) => typeof x !== 'string' || !produced.parts.includes(x))) {
        throw new ModuleError(`module.json: refs "${kind}" handedOver must list some of the kind's own parts`);
      }
      produced.handedOver = [...new Set(p.handedOver)];
    }
    // While an object of this kind is open (server/delete-path.js undoGroupProblem): `openWhile: { prefix: "ydoc:{id}:w:", freshMs: 15000 }`. A key of the
    // module's space data that starts with the prefix (`{id}` is the object's id) and whose value has an `at` time within freshMs says someone has the
    // object open, and an agent's change to it is not undone meanwhile. Only a bundled module may declare it (server/module-check.js).
    if (p.openWhile !== undefined && p.openWhile !== null) {
      const o = p.openWhile;
      const ok = o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every((k) => k === 'prefix' || k === 'freshMs')
        && typeof o.prefix === 'string' && /^[a-z0-9_.:-]*\{id\}[a-z0-9_.:-]*$/.test(o.prefix) && o.prefix.split('{id}').length === 2 && o.prefix.length <= 80
        && Number.isInteger(o.freshMs) && o.freshMs >= 1000 && o.freshMs <= 600000;
      if (!ok) throw new ModuleError(`module.json: refs "${kind}" openWhile must be { "prefix": "<key start with {id} once>", "freshMs": 1000 to 600000 }`);
      produced.openWhile = { prefix: o.prefix, freshMs: o.freshMs };
    }
    refs.produces.push(produced);
  }
  // A stored key belongs to one thing: a part prefix is no kind's own key, and only one kind names it.
  const heads = refs.produces.map((p) => p.key.slice(0, p.key.indexOf(':')));
  const named = new Set();
  for (const p of refs.produces) {
    for (const prefix of p.parts || []) {
      if (heads.includes(prefix)) throw new ModuleError(`module.json: refs "${p.kind}" part "${prefix}" is a kind's own key`);
      if (named.has(prefix)) throw new ModuleError(`module.json: refs part "${prefix}" is named by two kinds`);
      named.add(prefix);
    }
  }
  // "*" means whatever other modules share, so a module can link to the items of a module written
  // after it without either being changed; otherwise named kinds, "module:kind".
  for (const c of Array.isArray(rawRefs?.consumes) ? rawRefs.consumes.slice(0, 20) : []) {
    if (typeof c !== 'string' || (c !== '*' && !REF_CONSUME_RE.test(c))) throw new ModuleError(`module.json: refs.consumes "${c}" must be "*" or look like "module:kind"`);
    if (c !== '*' && c.split(':')[0] === id) throw new ModuleError('module.json: a module does not need to consume its own kinds');
    if (!refs.consumes.includes(c)) refs.consumes.push(c);
  }

  return refs;
}

// What a kind's objects hold (plan-linked-objects.md). One `holds` per kind: the stored field that is the pointer,
// what to do when that object is deleted, and which of the holder's fields follow the object's title and day.
const HOLDS_FIELD_RE = /^[A-Za-z][A-Za-z0-9_]{0,31}$/;
function cleanHolds(kind, raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new ModuleError(`module.json: refs "${kind}" holds must be an object`);
  for (const key of Object.keys(raw)) {
    if (key !== 'field' && key !== 'onDelete' && key !== 'markField' && key !== 'follow') throw new ModuleError(`module.json: refs "${kind}" holds.${key} is not used`);
  }
  if (typeof raw.field !== 'string' || !HOLDS_FIELD_RE.test(raw.field)) throw new ModuleError(`module.json: refs "${kind}" holds.field must name a stored field`);
  if (raw.onDelete !== 'remove' && raw.onDelete !== 'mark') throw new ModuleError(`module.json: refs "${kind}" holds.onDelete must be "remove" or "mark"`);
  const holds = { field: raw.field, onDelete: raw.onDelete };
  if (Object.prototype.hasOwnProperty.call(raw, 'markField')) {
    if (raw.onDelete !== 'mark') throw new ModuleError(`module.json: refs "${kind}" holds.markField is only for onDelete "mark"`);
    if (typeof raw.markField !== 'string' || !HOLDS_FIELD_RE.test(raw.markField)) throw new ModuleError(`module.json: refs "${kind}" holds.markField must name a stored field`);
    holds.markField = raw.markField;
  } else if (raw.onDelete === 'mark') {
    throw new ModuleError(`module.json: refs "${kind}" holds.onDelete "mark" needs a markField`);
  }
  if (raw.follow !== undefined) {
    if (typeof raw.follow !== 'object' || raw.follow === null || Array.isArray(raw.follow)) throw new ModuleError(`module.json: refs "${kind}" holds.follow must be an object`);
    const follow = {};
    for (const key of Object.keys(raw.follow)) {
      if (key !== 'title' && key !== 'day' && key !== 'pin') throw new ModuleError(`module.json: refs "${kind}" holds.follow.${key} is not used`);
      const from = raw.follow[key];
      if (typeof from !== 'string' || !HOLDS_FIELD_RE.test(from)) throw new ModuleError(`module.json: refs "${kind}" holds.follow.${key} must name a stored field`);
      follow[key] = from;
    }
    if (!follow.title && !follow.day) throw new ModuleError(`module.json: refs "${kind}" holds.follow needs a title or a day`);
    holds.follow = follow;
  }
  return holds;
}

// How a kind's objects are dated, and whether the server keeps a twin of each one (plan-plan-calendar-sync.md).
// A kind either sends twins (`mirror: out`) or receives them (`mirror: in`), and says which stored fields hold the
// title and the day. The two shapes are a wall clock (a day, and maybe a time) or an instant.
// A kind's `today` block (plan-today.md, "The manifest: today on a kind"), or null when it gives Today nothing. Every part is
// optional and each is refused when it names what the kind lacks:
//   on: true        its dated objects are listed on their day. Needs "dated".
//   due: true       one not done needs doing once its day (the summary's `end`, else `when`) comes. Needs summary.done and a
//                   summary.when or summary.end.
//   answer: "<key>" one not done needs each person until that stored key exists: a key like "vote:{id}:{person}", with {id}
//                   (the object's id) and {person} (the person's key) once each.
//   people: "<f>"   the stored field holding whom the object is for (one key or a list): `due` goes only to them. Needs "due".
//   finished: "<f>" the stored field holding when the object became done, a time in milliseconds or a day ('YYYY-MM-DD'),
//                   written by the module; Today counts each space's objects finished in the last seven days (plan-home-vision.md,
//                   decision 11). Needs summary.done. Alone it gives Today no rows, only the count.
//   ready: { field, is, label }   an object not done whose stored `field` holds one of `is` (1 to 8 words, numbers or true or
//                   false) is waiting for someone to check, test, confirm or pay; the Dashboard groups those under `label`
//                   (at most 40 characters; may name {name}, the module's shown name, and level words like {space}),
//                   plan-project-dashboard.md, decisions 15 and 16. Gives Today nothing.
const TODAY_PARTS = ['on', 'due', 'answer', 'people', 'finished', 'ready'];
const READY_IS_MAX = 8;
const READY_VALUE_MAX = 40;
const READY_LABEL_MAX = 40;
const TODAY_ANSWER_RE = /^[a-z][a-z0-9_-]{0,23}(?::(?:\{id\}|\{person\}|[a-z0-9_-]{1,24})){2,4}$/;
function cleanToday(kind, raw, summary, dated) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new ModuleError(`module.json: refs "${kind}" today must be an object`);
  for (const key of Object.keys(raw)) {
    if (!TODAY_PARTS.includes(key)) throw new ModuleError(`module.json: refs "${kind}" today.${key} is not used`);
  }
  const out = {};
  for (const flag of ['on', 'due']) {
    if (raw[flag] === undefined || raw[flag] === null) continue;
    if (typeof raw[flag] !== 'boolean') throw new ModuleError(`module.json: refs "${kind}" today.${flag} must be true or false`);
    if (raw[flag]) out[flag] = true;
  }
  if (out.on && !dated) throw new ModuleError(`module.json: refs "${kind}" today.on needs "dated"`);
  if (out.due && !summary.done) throw new ModuleError(`module.json: refs "${kind}" today.due needs a summary.done`);
  if (out.due && !summary.when && !summary.end) throw new ModuleError(`module.json: refs "${kind}" today.due needs a summary.when or summary.end`);
  if (raw.answer !== undefined && raw.answer !== null) {
    const a = raw.answer;
    const once = (part) => typeof a === 'string' && a.split(part).length === 2;
    if (typeof a !== 'string' || !TODAY_ANSWER_RE.test(a) || !once('{id}') || !once('{person}')) {
      throw new ModuleError(`module.json: refs "${kind}" today.answer must be a stored key like "vote:{id}:{person}", with {id} and {person} once each`);
    }
    out.answer = a;
  }
  if (raw.people !== undefined && raw.people !== null) {
    if (typeof raw.people !== 'string' || !HOLDS_FIELD_RE.test(raw.people)) throw new ModuleError(`module.json: refs "${kind}" today.people must name a stored field`);
    if (!out.due) throw new ModuleError(`module.json: refs "${kind}" today.people needs today.due`);
    out.people = raw.people;
  }
  if (raw.finished !== undefined && raw.finished !== null) {
    if (typeof raw.finished !== 'string' || !HOLDS_FIELD_RE.test(raw.finished)) throw new ModuleError(`module.json: refs "${kind}" today.finished must name a stored field`);
    if (!summary.done) throw new ModuleError(`module.json: refs "${kind}" today.finished needs a summary.done`);
    out.finished = raw.finished;
  }
  if (raw.ready !== undefined && raw.ready !== null) out.ready = cleanReady(kind, raw.ready);
  return Object.keys(out).length ? out : null;
}

// today.ready: { field, is, label } (see TODAY_PARTS). Refused with one sentence naming what is wrong.
function cleanReady(kind, raw) {
  const what = `module.json: refs "${kind}" today.ready`;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ModuleError(`${what} must be an object with field, is and label`);
  for (const key of Object.keys(raw)) {
    if (!['field', 'is', 'label'].includes(key)) throw new ModuleError(`${what}.${key} is not used; use field, is and label`);
  }
  if (typeof raw.field !== 'string' || !HOLDS_FIELD_RE.test(raw.field)) throw new ModuleError(`${what}.field must name a stored field`);
  const okValue = (v) => typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length > 0 && v.length <= READY_VALUE_MAX);
  if (!Array.isArray(raw.is) || !raw.is.length || raw.is.length > READY_IS_MAX || !raw.is.every(okValue)) {
    throw new ModuleError(`${what}.is must list 1 to ${READY_IS_MAX} values: words of up to ${READY_VALUE_MAX} characters, numbers, or true or false`);
  }
  if (typeof raw.label !== 'string' || !raw.label.trim() || raw.label.trim().length > READY_LABEL_MAX) {
    throw new ModuleError(`${what}.label must be the words for the group, 1 to ${READY_LABEL_MAX} characters`);
  }
  return { field: raw.field, is: [...new Set(raw.is)], label: raw.label.trim() };
}

// surfaces.phone (plan-phone-app.md, question 5): what the module is on a phone. `mode`: full, view, add or desktop. `add`: names of
// the module's own actions.provides entries the phone's (+) offers, each drawn as a short form of at most three fields. A module
// that declares nothing is `desktop` (phoneModeOf).
const PHONE_MODES = ['full', 'view', 'add', 'desktop'];
const PHONE_ADD_FIELDS = 3;
function cleanPhone(raw, actions) {
  const what = 'module.json: surfaces.phone';
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ModuleError(`${what} must be an object with a mode`);
  for (const key of Object.keys(raw)) {
    if (key !== 'mode' && key !== 'add') throw new ModuleError(`${what}.${key} is not used; use mode and add`);
  }
  if (!PHONE_MODES.includes(raw.mode)) throw new ModuleError(`${what}.mode must be one of ${PHONE_MODES.join(', ')}`);
  const out = { mode: raw.mode };
  if (raw.add !== undefined) {
    if (!Array.isArray(raw.add) || raw.add.some((n) => typeof n !== 'string')) throw new ModuleError(`${what}.add must be a list of action names`);
    if (raw.add.length && raw.mode === 'desktop') throw new ModuleError(`${what}.add needs a mode other than desktop, since a desktop module is not offered on a phone`);
    const add = [];
    for (const name of raw.add) {
      const action = actions.provides.find((a) => a.name === name);
      if (!action) throw new ModuleError(`${what}.add names "${name}", which is not in actions.provides`);
      const required = Object.values(action.input).filter((type) => !type.endsWith('?')).length;
      if (required > PHONE_ADD_FIELDS) throw new ModuleError(`${what}.add "${name}" has ${required} required fields; a phone form draws at most ${PHONE_ADD_FIELDS}`);
      if (!add.includes(name)) add.push(name);
    }
    if (add.length) out.add = add;
  }
  return out;
}

// What a manifest is on a phone: its declared mode, else `desktop` (plan-phone-app.md, question 6).
function phoneModeOf(manifest) {
  return manifest?.surfaces?.phone?.mode || 'desktop';
}

function cleanDated(kind, raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new ModuleError(`module.json: refs "${kind}" dated must be an object`);
  const wall = ['day', 'time', 'endDay'].some((name) => raw[name] !== undefined);
  const instant = ['start', 'end', 'allDay'].some((name) => raw[name] !== undefined);
  if (wall === instant) throw new ModuleError(`module.json: refs "${kind}" dated is either a day or an instant`);
  // `repeat` (either shape): the stored field holding a repeat in the Calendar's shape, { every, until }.
  // A wall-clock kind may also name `endTime` (the check-out time), `minutes` (its length) and `zone` (where the zone its
  // times are written in is kept: { key, field }, a stored object of the module and the field holding the zone name). An
  // instant kind may name `tz`, the field a copy keeps that zone in.
  // `skips` (with `repeat`): the stored field holding the days ('YYYY-MM-DD') of single occurrences taken out of the repeat.
  const allowed = wall ? ['title', 'day', 'time', 'endDay', 'endTime', 'minutes', 'zone', 'repeat', 'skips'] : ['title', 'start', 'end', 'allDay', 'tz', 'repeat', 'skips'];
  for (const key of Object.keys(raw)) {
    if (!allowed.includes(key)) throw new ModuleError(`module.json: refs "${kind}" dated.${key} is not used`);
  }
  const field = (name, required) => {
    if (raw[name] === undefined || raw[name] === null) {
      if (required) throw new ModuleError(`module.json: refs "${kind}" dated.${name} must name a stored field`);
      return null;
    }
    if (typeof raw[name] !== 'string' || !HOLDS_FIELD_RE.test(raw[name])) throw new ModuleError(`module.json: refs "${kind}" dated.${name} must name a stored field`);
    return raw[name];
  };
  const title = field('title', true);
  const repeat = field('repeat', false);
  const skips = field('skips', false);
  if (skips && !repeat) throw new ModuleError(`module.json: refs "${kind}" dated.skips needs dated.repeat`);
  if (wall) {
    const dated = { form: 'wall', title, day: field('day', true) };
    const time = field('time', false);
    const endDay = field('endDay', false);
    const endTime = field('endTime', false);
    const minutes = field('minutes', false);
    if (time) dated.time = time;
    if (endDay) dated.endDay = endDay;
    if (endTime) dated.endTime = endTime;
    if (minutes) dated.minutes = minutes;
    if (raw.zone !== undefined && raw.zone !== null) {
      const z = raw.zone;
      if (typeof z !== 'object' || Array.isArray(z) || typeof z.key !== 'string' || !/^[A-Za-z0-9:_.-]{1,80}$/.test(z.key) || typeof z.field !== 'string' || !HOLDS_FIELD_RE.test(z.field)) {
        throw new ModuleError(`module.json: refs "${kind}" dated.zone must be { "key": a stored key, "field": a stored field }`);
      }
      dated.zone = { key: z.key, field: z.field };
    }
    if (repeat) dated.repeat = repeat;
    if (skips) dated.skips = skips;
    return dated;
  }
  const dated = { form: 'instant', title, start: field('start', true) };
  const end = field('end', false);
  const allDay = field('allDay', false);
  const tz = field('tz', false);
  if (end) dated.end = end;
  if (allDay) dated.allDay = allDay;
  if (tz) dated.tz = tz;
  if (repeat) dated.repeat = repeat;
  if (skips) dated.skips = skips;
  return dated;
}

function cleanMirror(kind, raw, dated) {
  if (raw === undefined || raw === null) return null;
  if (raw !== 'out' && raw !== 'in') throw new ModuleError(`module.json: refs "${kind}" mirror must be "out" or "in"`);
  if (!dated) throw new ModuleError(`module.json: refs "${kind}" mirror needs dated`);
  return raw;
}

function cleanCreate(kind, raw, mirror) {
  if (raw === undefined || raw === null) {
    if (mirror === 'in') throw new ModuleError(`module.json: refs "${kind}" mirror "in" needs create`);
    return null;
  }
  if (mirror !== 'in') throw new ModuleError(`module.json: refs "${kind}" create is only for mirror "in"`);
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new ModuleError(`module.json: refs "${kind}" create must be an object`);
  const create = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!HOLDS_FIELD_RE.test(key)) throw new ModuleError(`module.json: refs "${kind}" create.${key} must name a stored field`);
    const ok = value === null || typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value));
    if (!ok || (typeof value === 'string' && value.length > 200)) throw new ModuleError(`module.json: refs "${kind}" create.${key} must be text, a number, or null`);
    create[key] = value;
  }
  if (!Object.keys(create).length) throw new ModuleError(`module.json: refs "${kind}" create needs a field`);
  return create;
}

// Events and actions: how modules react to and ask things of each other, carried by the host without
// naming any module. A module lists the events it `publishes` and the ones it wants to hear
// (`subscribes`), and the actions it `provides` (a name, a label, the input it takes) and the ones it
// wants to ask for (`uses`). What a module subscribes to or uses is approved by an admin, like refs.
const EVENT_NAME_RE = /^[a-z][a-zA-Z0-9]{0,31}$/;
const FIELD_RE = /^[a-z][a-zA-Z0-9]{0,23}$/;
const FIELD_TYPES = ['string', 'text', 'date', 'datetime', 'boolean', 'number', 'ref'];
// An action's input may also be `object`: a whole object of the objects format, cleaned by its checker on the bus
// (plan-object-handoff.md, "What modules declare"). Event data may not.
const INPUT_TYPES = [...FIELD_TYPES, 'object'];
const BUS_USE_RE = /^[a-z][a-z0-9-]{1,31}:[a-z][a-zA-Z0-9]{0,31}$/;

// Stored keys a module's author renamed (`storage.renamed: [{ from, to }]`, each a key prefix, applied in the order
// listed): whenever the module's running version declares a rename, the server moves every stored key starting with
// `from` to the same key starting with `to`, in every scope of the module's data (syncStoredKeys in index.js). A prefix
// uses a key's own characters; a pair's `to` must not start with, or be the start of, its own `from` or an earlier
// pair's (so a rename never applies to its own result and no set of renames moves a key back: a:→b: with b:→a: is
// refused, a chain a:→b: then b:→c: is not), and a prefix is renamed from only once. Always returns a list.
const STORAGE_PREFIX_RE = /^[A-Za-z0-9_.:/-]{1,64}$/;
function cleanStorage(raw) {
  if (raw === undefined || raw === null) return { renamed: [] };
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new ModuleError('module.json: "storage" must be an object, such as { "renamed": [{ "from": "item:", "to": "plan:" }] }.');
  const list = raw.renamed === undefined ? [] : raw.renamed;
  if (!Array.isArray(list) || list.length > 10) throw new ModuleError('module.json: storage.renamed must be a list of at most 10 { "from", "to" } key prefixes.');
  const renamed = [];
  for (const r of list) {
    if (!r || typeof r !== 'object' || typeof r.from !== 'string' || typeof r.to !== 'string') throw new ModuleError('module.json: each storage.renamed entry needs a "from" and a "to" key prefix.');
    if (!STORAGE_PREFIX_RE.test(r.from) || !STORAGE_PREFIX_RE.test(r.to)) throw new ModuleError(`module.json: storage.renamed "${r.from}" to "${r.to}": a key prefix is 1 to 64 letters, digits and . _ : / -.`);
    if (r.from.startsWith(r.to) || r.to.startsWith(r.from)) throw new ModuleError(`module.json: storage.renamed "${r.from}" to "${r.to}": one prefix must not start with the other.`);
    if (renamed.some((x) => x.from === r.from)) throw new ModuleError(`module.json: storage.renamed lists "${r.from}" more than once.`);
    const back = renamed.find((x) => r.to.startsWith(x.from) || x.from.startsWith(r.to));
    if (back) throw new ModuleError(`module.json: storage.renamed "${r.from}" to "${r.to}" would move keys back under "${back.from}", which an earlier entry renames from.`);
    renamed.push({ from: r.from, to: r.to });
  }
  return { renamed };
}

// An action's `takes`: what objects it accepts (plan-object-handoff.md, "What modules declare"), as a list of
// { kinds, except?, as, permission? }. `kinds` are kinds from the objects format's catalogue, "*" (any object) or "text"
// (an ordinary message's words); `except` (with "*" only) the catalogue kinds "*" leaves out; `as` the words after
// "Add to <module> as", up to 40 characters ({kind} is the object's kind with "a" or "an"); `permission` one of the
// module's own permissions the person must also have. Null when the action declares none.
const MAX_TAKES = 10;
const MAX_TAKE_AS = 40;
function cleanTakes(raw, action, permissionKeys) {
  if (raw === undefined || raw === null) return null;
  const known = [...objectFormat.KINDS, ...objectFormat.HANDOFF_KINDS];
  const where = `module.json: action "${action}" takes`;
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_TAKES) throw new ModuleError(`${where} must be a list of 1 to ${MAX_TAKES} entries, such as { "kinds": ["note"], "as": "a note" }`);
  return raw.map((e) => {
    if (!e || typeof e !== 'object' || Array.isArray(e)) throw new ModuleError(`${where} entries must each be an object with "kinds" and "as"`);
    if (!Array.isArray(e.kinds) || !e.kinds.length || e.kinds.length > known.length + objectFormat.TAKE_WORDS.length) throw new ModuleError(`${where} needs "kinds": a list of kinds of object, "*" or "text"`);
    const kinds = [];
    for (const k of e.kinds) {
      if (typeof k !== 'string' || (!known.includes(k) && !objectFormat.TAKE_WORDS.includes(k))) throw new ModuleError(`${where} "${String(k).slice(0, 40)}", which is not a kind of object, "*" or "text"`);
      if (!kinds.includes(k)) kinds.push(k);
    }
    const entry = { kinds };
    if (e.except !== undefined) {
      if (!kinds.includes('*')) throw new ModuleError(`${where} "except" needs "*" in its kinds`);
      if (!Array.isArray(e.except) || !e.except.length || e.except.length > objectFormat.KINDS.length) throw new ModuleError(`${where} "except" must be a list of kinds of object`);
      const except = [];
      for (const k of e.except) {
        if (typeof k !== 'string' || !objectFormat.KINDS.includes(k)) throw new ModuleError(`${where} except "${String(k).slice(0, 40)}", which is not a kind of object "*" can take`);
        if (kinds.includes(k)) throw new ModuleError(`${where} both lists and leaves out "${k}"`);
        if (!except.includes(k)) except.push(k);
      }
      entry.except = except;
    }
    const as = typeof e.as === 'string' ? e.as.replace(/[\s\p{Cc}]+/gu, ' ').trim() : '';
    if (!as || as.length > MAX_TAKE_AS) throw new ModuleError(`${where} needs "as": the words after "Add to <module> as", up to ${MAX_TAKE_AS} characters`);
    entry.as = as;
    if (e.permission !== undefined) {
      if (typeof e.permission !== 'string' || !permissionKeys.includes(e.permission)) throw new ModuleError(`${where} permission "${String(e.permission).slice(0, 40)}" must name one of the module's own permissions`);
      entry.permission = e.permission;
    }
    return entry;
  });
}

// The input types an action may declare in `clears`: `ref` covers every pointer type (`ref` and `ref:<module>:<kind>`), so a
// pointer can be cleared (plan-agent-server-actions.md, section 6: Goals moving a note back to the top level).
const CLEARABLE_TYPES = ['string', 'text', 'number', 'date', 'ref'];
const ACTION_LOOKUPS_MAX = 2; // inputs one action may have the server look up before its handler runs
const ACTION_LOOKUPS_SKIP_MAX = 4; // inputs an action's skipLookupWhen may name
const PAGE_ONLY_MAX = 12; // library files a module may keep out of what the server's runner loads (actions.pageOnly)
const clearableType = (base) => CLEARABLE_TYPES.includes(base) || base.startsWith('ref:');

// `permissionKeys`: the keys of the module's own permissions, which a `takes` entry may name. `kinds`: the kinds of object
// the module makes (refs.produces), which a delete action may point at. `withParts`: whether any of those kinds names parts
// (an action's `ownParts` needs one).
function cleanBus(rawEvents, rawActions, id, permissionKeys = [], kinds = [], withParts = false) {
  const events = { publishes: [], subscribes: [] };
  for (const p of Array.isArray(rawEvents?.publishes) ? rawEvents.publishes.slice(0, 10) : []) {
    const name = typeof p?.name === 'string' ? p.name.trim() : '';
    if (!EVENT_NAME_RE.test(name)) throw new ModuleError(`module.json: event name "${name}" must be letters and digits, starting with a lowercase letter`);
    if (events.publishes.some((x) => x.name === name)) throw new ModuleError(`module.json: event "${name}" is listed twice`);
    const kind = typeof p.kind === 'string' && REF_KIND_RE.test(p.kind) ? p.kind : '';
    // What the event carries in its data (up to 6 named fields, typed as an action's input is), so a module
    // that follows an item can offer what to do with each.
    const data = {};
    for (const [field, type] of Object.entries(p.data && typeof p.data === 'object' ? p.data : {}).slice(0, 6)) {
      const base = typeof type === 'string' ? type.replace(/\?$/, '') : '';
      if (!FIELD_RE.test(field) || !FIELD_TYPES.includes(base)) throw new ModuleError(`module.json: event "${name}" data "${field}" must be one of ${FIELD_TYPES.join(', ')} (add ? for optional)`);
      data[field] = type;
    }
    events.publishes.push({ name, kind, label: String(p.label ?? '').replace(/\p{Cc}/gu, ' ').trim().slice(0, 60) || name, data });
  }
  for (const c of Array.isArray(rawEvents?.subscribes) ? rawEvents.subscribes.slice(0, 20) : []) {
    if (typeof c !== 'string' || (c !== '*' && !BUS_USE_RE.test(c))) throw new ModuleError(`module.json: events.subscribes "${c}" must be "*" or look like "module:event"`);
    if (c !== '*' && c.split(':')[0] === id) throw new ModuleError('module.json: a module does not need to subscribe to its own events');
    if (!events.subscribes.includes(c)) events.subscribes.push(c);
  }
  const actions = { provides: [], uses: [] };
  const declaredActions = Array.isArray(rawActions?.provides) ? rawActions.provides : [];
  if (declaredActions.length > MAX_MODULE_ACTIONS) console.warn(`module.json: module "${id}" declares more than ${MAX_MODULE_ACTIONS} actions; left out: ${declaredActions.slice(MAX_MODULE_ACTIONS).map((a) => (typeof a?.name === 'string' ? a.name.trim() : '')).join(', ')}`);
  for (const p of declaredActions.slice(0, MAX_MODULE_ACTIONS)) {
    const name = typeof p?.name === 'string' ? p.name.trim() : '';
    if (!EVENT_NAME_RE.test(name)) throw new ModuleError(`module.json: action name "${name}" must be letters and digits, starting with a lowercase letter`);
    if (actions.provides.some((x) => x.name === name)) throw new ModuleError(`module.json: action "${name}" is listed twice`);
    const input = {};
    const declared = Object.entries(p.input && typeof p.input === 'object' ? p.input : {});
    if (declared.length > MAX_ACTION_INPUTS) console.warn(`module.json: action "${name}" declares more than ${MAX_ACTION_INPUTS} inputs; left out: ${declared.slice(MAX_ACTION_INPUTS).map(([f]) => f).join(', ')}`);
    for (const [field, type] of declared.slice(0, MAX_ACTION_INPUTS)) {
      const base = typeof type === 'string' ? type.replace(/\?$/, '') : '';
      // A pointer field may say which kind of item it takes: "ref" (any) or "ref:module:kind".
      const plain = /^ref:[a-z][a-z0-9-]{1,31}:[a-z][a-z0-9-]{0,31}$/.test(base) ? 'ref' : base;
      if (!FIELD_RE.test(field) || !INPUT_TYPES.includes(plain)) throw new ModuleError(`module.json: action "${name}" input "${field}" must be one of ${INPUT_TYPES.join(', ')} (add ? for optional)`);
      input[field] = type;
    }
    // `inputHints`: one short plain sentence per declared input saying what to put in it ("Start time as HH:MM, 24-hour"),
    // shown to an AI client beside the action. A hint for an input the action does not declare is dropped.
    let inputHints = null;
    if (p.inputHints !== undefined) {
      if (!p.inputHints || typeof p.inputHints !== 'object' || Array.isArray(p.inputHints)) throw new ModuleError(`module.json: action "${name}" inputHints must be an object of input name to a short sentence`);
      for (const [field, hint] of Object.entries(p.inputHints)) {
        if (!Object.prototype.hasOwnProperty.call(input, field)) continue;
        const h = typeof hint === 'string' ? hint.replace(/[\s\p{Cc}]+/gu, ' ').trim() : '';
        if (!h) throw new ModuleError(`module.json: action "${name}" hint for "${field}" must be a short sentence.`);
        if ([...h].length > 200) throw new ModuleError(`module.json: action "${name}" hint for "${field}" is at most 200 characters.`);
        (inputHints = inputHints || {})[field] = h;
      }
    }
    // An `object` input and `takes` go together: the bus checks the object's kind against `takes`.
    const objectFields = Object.entries(input).filter(([, type]) => type.replace(/\?$/, '') === 'object').map(([field]) => field);
    if (objectFields.length > 1) throw new ModuleError(`module.json: action "${name}" can have only one input of type "object"`);
    const takes = cleanTakes(p.takes, name, permissionKeys);
    if (takes && !objectFields.length) throw new ModuleError(`module.json: action "${name}" takes objects, so it needs an input of type "object"`);
    if (!takes && objectFields.length) throw new ModuleError(`module.json: action "${name}" input "${objectFields[0]}" is an object, so the action needs "takes"`);
    // `local`: a view, carried out only by the requesting person's own open page of the module and needing only read access
    // (showing something on a map), not something done for the room.
    // `needs` has two meanings, both read by the asking side, never by the bus. With a `ref` input: what the object it
    // points at must have on its card for this action to make sense of it (a position, a date, text), so a drop menu
    // leaves it out for an object without -- "Show on the map" for a task, say. On any action, with or without a `ref`
    // input: what the request itself must carry, so a module offers the action only when it can fill that in -- the
    // Calendar's createEvent needs ["date"], and To-do's rules and Polls offer it only when they have a day to give.
    // Kept as declared either way; the bus does not refuse a request that leaves an optional field out.
    const needs = [...new Set((Array.isArray(p.needs) ? p.needs : []).filter((f) => ['place', 'date', 'text', 'subtitle'].includes(f)))];
    // `askerOnly`: what the action makes belongs to the person who asked (a photo in their name, from their upload), so only
    // their own open page of the module takes the request, which waits until then; asking still needs write access.
    if (p.askerOnly !== undefined && typeof p.askerOnly !== 'boolean') throw new ModuleError(`module.json: action "${name}" askerOnly must be true or false`);
    if (p.askerOnly && p.local === true) throw new ModuleError(`module.json: action "${name}" is local, which is already for the asker only`);
    // `clears` (plan-agent-edit-delete.md, "The contract", 1: "An empty text field clears it; a field left out is kept"): the
    // optional inputs a request may send as "" to clear them. The bus hands the action "" for those and leaves every other ""
    // out, as before. Only a string, text, number, date or pointer can be cleared.
    const clears = [];
    if (p.clears !== undefined) {
      if (!Array.isArray(p.clears) || p.clears.some((f) => typeof f !== 'string')) throw new ModuleError(`module.json: action "${name}" clears must be a list of its input names`);
      for (const f of p.clears) {
        const type = Object.prototype.hasOwnProperty.call(input, f) ? input[f] : null;
        if (!type) throw new ModuleError(`module.json: action "${name}" clears "${f}", which is not one of its inputs`);
        if (!type.endsWith('?')) throw new ModuleError(`module.json: action "${name}" clears "${f}", which is required; only an optional input can be cleared`);
        if (!clearableType(type.slice(0, -1))) throw new ModuleError(`module.json: action "${name}" clears "${f}"; only ${CLEARABLE_TYPES.join(', ')} inputs can be cleared`);
        if (!clears.includes(f)) clears.push(f);
      }
    }
    // `patch`: its object input changes an object already there (an edit action's): only what it gives changes, so its title
    // may be left out (the bus still checks its kind, when it names one, against `takes`).
    if (p.patch !== undefined && typeof p.patch !== 'boolean') throw new ModuleError(`module.json: action "${name}" patch must be true or false`);
    if (p.patch === true && !objectFields.length) throw new ModuleError(`module.json: action "${name}" is a patch, so it needs an input of type "object"`);
    // What the AI is told of it and what it changes (server/action-catalog.js): `description`, `effect` and `ai`.
    const told = cleanActionAi(p, name, p.local === true, (message) => { throw new ModuleError(message); });
    // `effect: "delete"` (plan-agent-edit-delete.md, "The contract", 2): an agent may ask to delete one object of this kind,
    // and a person approves each ask. It has no handler (the server deletes, through the shared delete path), so it is one
    // required pointer to one of the module's own kinds and nothing else, and a kind has at most one.
    if (told.effect === 'delete') {
      const fields = Object.entries(input);
      const kind = fields.length === 1 ? (new RegExp(`^ref:${id}:([a-z][a-z0-9-]{0,31})$`).exec(fields[0][1]) || [])[1] : null;
      if (!kind || !kinds.includes(kind)) throw new ModuleError(`module.json: action "${name}" deletes, so it takes exactly one input, required, of type "ref:${id}:<one of the module's own kinds>"`);
      if (takes || p.askerOnly || needs.length || clears.length || p.patch === true || inputHints) throw new ModuleError(`module.json: action "${name}" deletes, so it has no takes, askerOnly, needs, clears, patch or inputHints`);
      if (actions.provides.some((x) => x.effect === 'delete' && Object.values(x.input)[0] === fields[0][1])) throw new ModuleError(`module.json: only one action may delete the kind "${kind}"`);
    }
    // `lookups` (plan-agent-server-actions.md, section 3): `{ "<input>": "geocode" }`, at most ACTION_LOOKUPS_MAX. When the
    // server carries the action for an agent it searches that input's text with the module's own place search before the
    // handler runs and hands it the results (ctx.lookups.<input>); the handler itself never reaches a network. Only a
    // string or text input, never a local or delete action, and only in a module that declares `geocoder` (cleanManifest).
    const lookups = {};
    if (p.lookups !== undefined) {
      if (!p.lookups || typeof p.lookups !== 'object' || Array.isArray(p.lookups)) throw new ModuleError(`module.json: action "${name}" lookups must be an object of input name to "geocode"`);
      for (const [f, kind] of Object.entries(p.lookups)) {
        if (kind !== 'geocode') throw new ModuleError(`module.json: action "${name}" lookup for "${String(f).slice(0, 40)}" must be "geocode"`);
        const type = Object.prototype.hasOwnProperty.call(input, f) ? input[f] : null;
        if (!type) throw new ModuleError(`module.json: action "${name}" looks up "${String(f).slice(0, 40)}", which is not one of its inputs`);
        if (!['string', 'text'].includes(type.replace(/\?$/, ''))) throw new ModuleError(`module.json: action "${name}" looks up "${f}"; only a string or text input can be looked up`);
        lookups[f] = 'geocode';
      }
      const count = Object.keys(lookups).length;
      if (count > ACTION_LOOKUPS_MAX) throw new ModuleError(`module.json: action "${name}" looks up more than ${ACTION_LOOKUPS_MAX} inputs`);
      if (count && (p.local === true || told.effect === 'delete')) throw new ModuleError(`module.json: action "${name}" is ${p.local === true ? 'local' : 'a delete'}, so it has no lookups`);
    }
    // `skipLookupWhen` (GitHub #1117): a list of the action's own inputs; when every one is given (not left out, null or ""),
    // the server makes none of the action's lookups (each would cost the agent a read it does not need: Maps' addPlace with
    // lat and lng). Only beside `lookups`, at most ACTION_LOOKUPS_SKIP_MAX names.
    let skipLookupWhen = null;
    if (p.skipLookupWhen !== undefined) {
      if (!Object.keys(lookups).length) throw new ModuleError(`module.json: action "${name}" has no lookups, so it has no skipLookupWhen`);
      if (!Array.isArray(p.skipLookupWhen) || !p.skipLookupWhen.length || p.skipLookupWhen.length > ACTION_LOOKUPS_SKIP_MAX) throw new ModuleError(`module.json: action "${name}" skipLookupWhen must be a list of 1 to ${ACTION_LOOKUPS_SKIP_MAX} of its inputs`);
      for (const f of p.skipLookupWhen) {
        if (typeof f !== 'string' || !Object.prototype.hasOwnProperty.call(input, f)) throw new ModuleError(`module.json: action "${name}" skipLookupWhen names "${String(f).slice(0, 40)}", which is not one of its inputs`);
      }
      skipLookupWhen = [...new Set(p.skipLookupWhen)];
    }
    // `phaseEnd` (plan-agent-server-actions.md, section 2): the action's handler may answer `phaseEnd: { date }`, which moves the
    // space's main phase's end later to cover that day (server/action-effects.js). Only a `write` that is not local says so.
    if (p.phaseEnd !== undefined && typeof p.phaseEnd !== 'boolean') throw new ModuleError(`module.json: action "${name}" phaseEnd must be true or false`);
    if (p.phaseEnd === true && (told.effect !== 'write' || p.local === true)) throw new ModuleError(`module.json: action "${name}" may move the main phase's end only as a write that is not local`);
    // `ownParts` (plan-agent-documents-whiteboard.md, decision 2): the action's handler may answer a write `{ key, delete: true }`
    // that removes a part of one of the module's objects (a kind's `parts`) which the asking agent added itself and nobody
    // changed since; the server checks that against the agents' records (server/index.js agentOwnPartRefusal), records it with
    // Undo and refuses any other delete. Only a `write` that is not local, in a module whose kinds name parts.
    if (p.ownParts !== undefined && typeof p.ownParts !== 'boolean') throw new ModuleError(`module.json: action "${name}" ownParts must be true or false`);
    if (p.ownParts === true && (told.effect !== 'write' || p.local === true)) throw new ModuleError(`module.json: action "${name}" may remove its own parts only as a write that is not local`);
    if (p.ownParts === true && !withParts) throw new ModuleError(`module.json: action "${name}" removes parts, so one of the module's refs kinds must name its parts`);
    actions.provides.push({ name, label: String(p.label ?? '').replace(/\p{Cc}/gu, ' ').trim().slice(0, 60) || name, input, ...(inputHints ? { inputHints } : {}), ...(p.local === true ? { local: true } : {}), ...(p.askerOnly ? { askerOnly: true } : {}), ...(needs.length ? { needs } : {}), ...(takes ? { takes } : {}), ...(clears.length ? { clears } : {}), ...(p.patch === true ? { patch: true } : {}), ...(Object.keys(lookups).length ? { lookups } : {}), ...(skipLookupWhen ? { skipLookupWhen } : {}), ...(p.phaseEnd === true ? { phaseEnd: true } : {}), ...(p.ownParts === true ? { ownParts: true } : {}), ...told });
  }
  // `server` (plan-agent-edit-delete.md, decision 4): the module's own library whose handlers the server runs for an agent's
  // requests (server/module-actions.js). Honoured for a bundled module only; install refuses an upload that declares it.
  if (rawActions && typeof rawActions === 'object' && rawActions.server !== undefined) {
    if (typeof rawActions.server !== 'string' || !SERVER_FILE_RE(id).test(rawActions.server)) throw new ModuleError(`module.json: actions.server must name one of the module's own libraries, such as "src/${id}-lib-actions.js"`);
    actions.server = rawActions.server;
  }
  // `pageOnly`: files of the module's library that only its page needs (a map's drawing code, a vendor bundle), which the
  // server's runner leaves out of what it loads (server/module-actions.js libraryFor). Each one of the module's own library
  // files, never the server's own.
  if (rawActions && typeof rawActions === 'object' && rawActions.pageOnly !== undefined) {
    const own = new RegExp(`^src/${id.replace(/[^a-z0-9-]/g, '')}-lib-[a-z0-9-]+\\.js$`);
    if (!Array.isArray(rawActions.pageOnly) || rawActions.pageOnly.length > PAGE_ONLY_MAX || rawActions.pageOnly.some((f) => typeof f !== 'string' || !own.test(f) || f === actions.server)) {
      throw new ModuleError(`module.json: actions.pageOnly must list at most ${PAGE_ONLY_MAX} of the module's own library files, such as "src/${id}-lib-map.js", and not the one in actions.server`);
    }
    if (rawActions.pageOnly.length) actions.pageOnly = [...new Set(rawActions.pageOnly)];
  }
  for (const c of Array.isArray(rawActions?.uses) ? rawActions.uses.slice(0, 20) : []) {
    if (typeof c !== 'string' || (c !== '*' && !BUS_USE_RE.test(c))) throw new ModuleError(`module.json: actions.uses "${c}" must be "*" or look like "module:action"`);
    if (c !== '*' && c.split(':')[0] === id) throw new ModuleError('module.json: a module does not need to use its own actions');
    if (!actions.uses.includes(c)) actions.uses.push(c);
  }
  return { events, actions };
}

// The tints a module may take as its colour (plan-chat-model.md): names of the theme's --tint-* tokens, never a
// fixed colour (the one list, server/tints.js). Absent means neutral. `gold` is AI's, which is the host's, but a module may use it too.
const { TINTS } = require('./tints');
function cleanColor(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string' || !TINTS.includes(raw)) throw new ModuleError(`module.json: "color" must be one of ${TINTS.join(', ')}`);
  return raw;
}

// Commands Chat lists and routes: each names a local action that takes `{ text }`. `ai` is reserved by the host.
const COMMAND_NAME_RE = /^[a-z0-9]{1,12}$/;
const COMMAND_WORD_RE = /^[a-z]{2,12}$/;
function cleanCommands(raw, actions) {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new ModuleError('module.json: "commands" must be a list');
  if (raw.length > 20) throw new ModuleError('module.json: "commands" can list at most 20 commands');
  const out = [];
  const seen = new Set();
  for (const c of raw) {
    const name = typeof c?.name === 'string' ? c.name.trim() : '';
    if (!COMMAND_NAME_RE.test(name)) throw new ModuleError(`module.json: command name "${name}" must be 1 to 12 lowercase letters or digits`);
    if (name === 'ai') throw new ModuleError('module.json: command name "ai" is reserved');
    if (seen.has(name)) throw new ModuleError(`module.json: command "${name}" is listed twice`);
    seen.add(name);
    const action = typeof c?.action === 'string' ? c.action.trim() : '';
    const def = (actions.provides || []).find((a) => a.name === action);
    if (!action || !def) throw new ModuleError(`module.json: command "${name}" action "${action || ''}" is not in actions.provides`);
    if (!def.local) throw new ModuleError(`module.json: command "${name}" action "${action}" must be local`);
    const textType = def.input && def.input.text;
    const textBase = typeof textType === 'string' ? textType.replace(/\?$/, '') : '';
    if (textBase !== 'string' && textBase !== 'text') throw new ModuleError(`module.json: command "${name}" action "${action}" must accept { "text": "string" }`);
    const label = String(c.label ?? '').replace(/\p{Cc}/gu, ' ').trim().slice(0, 60) || name;
    const hint = String(c.hint ?? '').replace(/\p{Cc}/gu, ' ').trim().slice(0, 80);
    // The full word the short name stands for (/t or /todo): its first letter is the name, so the two can't drift apart.
    let word = '';
    if (c.word !== undefined && c.word !== null && c.word !== '') {
      word = typeof c.word === 'string' ? c.word.trim() : '';
      if (!COMMAND_WORD_RE.test(word) || word[0] !== name) throw new ModuleError(`module.json: command "${name}" word must be 2 to 12 lowercase letters and start with "${name}"`);
    }
    out.push({ name, ...(word ? { word } : {}), label, action, ...(hint ? { hint } : {}) });
  }
  return out;
}

// The settings a module declares: up to 40, each with a scope (who chooses it), a type and a default.
const SETTING_TYPES = ['boolean', 'choice', 'number', 'text', 'url', 'file', 'files', 'list', 'color', 'note', 'secret'];
const SETTING_SCOPES = ['environment', 'space', 'person'];
// A setting's `template` mark, and the types a template can never set (server/module-settings.js keeps both).
const { TEMPLATE_MARKS, REFUSED_TEMPLATE_TYPES } = require('./module-settings');
const { cleanLabels } = require('./module-labels');
const COLOR_RE = /^#[0-9a-f]{6}$/i;
// A path a keyed surface (surfaces.keyed.path) may not claim: the host's own top-level routes, kept here so a
// module manifest is refused up front rather than claiming a path nothing would ever route to it. "view" is
// deliberately not here -- the Stream module's own claim, left reachable once GET /view/:key's page-serving
// goes in phase 3 (see plan-stream-module.md); until then the old route simply answers first (it is registered
// earlier), so the claim exists but nothing reaches it yet.
const RESERVED_KEYED_PATHS = ['api', 'm', 'modules', 'img', 'login', 'logout', 'register', 'guest', 'rooms', 'spaces', 'admin', 'profile', 'fa', 'lib', 'assets', 'sdk', 'invite', 'me', 'module-settings'];
const KEYED_PATH_RE = /^[a-z0-9-]{2,20}$/;
// A module's place search, asked from the server (see geocode.js): which settings say where to search, and the providers it knows.
// { provider: <a choice setting>, address: <a url setting for a custom address>, save: <a boolean setting: keep what comes back>,
//   custom: <the provider value that means the address>, providers: { <provider value>: { address, credit } } }, or null.
// A module's `uploads`: the files its people may add ({ types, maxBytes, maxFiles }), or null for none. Only pictures for now.
function cleanUploads(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new ModuleError('module.json: uploads must be an object');
  const allowed = ['image/jpeg', 'image/png', 'image/webp'];
  const types = Array.isArray(raw.types) ? [...new Set(raw.types.filter((t) => allowed.includes(t)))] : allowed;
  if (!types.length) throw new ModuleError('module.json: uploads.types can be image/jpeg, image/png and image/webp');
  const num = (v, max, def) => (Number.isInteger(v) && v >= 1 ? Math.min(v, max) : def);
  return { types, maxBytes: num(raw.maxBytes, 10 * 1024 * 1024, 10 * 1024 * 1024), maxFiles: num(raw.maxFiles, 5000, 500) };
}

// A module's `library: true`: it keeps a space's files (server/vault-store.js, documentation/plans/plan-attachments-vault.md),
// served by the host's library routes. It needs the space scope and the four permissions those routes are guarded by:
// view (see the files), add (add them), download, remove_any (remove someone else's). Guests never reach a library
// route, whatever Roles says, so none of the four is on for them by default.
const LIBRARY_PERMISSIONS = ['view', 'add', 'download', 'remove_any'];
function cleanLibrary(raw, scope, permissions) {
  if (raw === undefined || raw === null || raw === false) return false;
  if (raw !== true) throw new ModuleError('module.json: library must be true, or left out');
  if (!scope.includes('space')) throw new ModuleError('module.json: library needs the "space" scope');
  const missing = LIBRARY_PERMISSIONS.filter((k) => !permissions.some((p) => p.key === k));
  if (missing.length) throw new ModuleError(`module.json: library needs the permission${missing.length === 1 ? '' : 's'} ${missing.join(', ')}`);
  return true;
}

// A module's `share` (documentation/plans/plan-share-link.md): `{ "page": true }` lets the people given its `share`
// permission send a read-only page of it out by a link that needs no account (server/page-share.js). It needs the space
// scope and a permission named `share`, which is never a guest's (the routes refuse guests whatever Roles says). Answers
// { page: true }, or null when the module shares nothing.
function cleanShare(raw, scope, permissions) {
  if (raw === undefined || raw === null || raw === false) return null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.page !== true || Object.keys(raw).some((k) => k !== 'page')) throw new ModuleError('module.json: share must be { "page": true }, or left out');
  if (!scope.includes('space')) throw new ModuleError('module.json: share needs the "space" scope');
  if (!permissions.some((p) => p.key === 'share')) throw new ModuleError('module.json: share needs a permission named "share"');
  return { page: true };
}

// A module's `booking` (documentation/plans/plan-booking-pages.md): `true` lets the people given its `booking` permission
// publish booking pages, which strangers with the link book times on (server/booking.js). It needs the environment scope
// (a booking page is a person's, not a space's), a permission named `booking`, which is never a guest's or an agent's, and
// the `booking` hook, which the admin approves once. Answers true, or false when the module offers none.
function cleanBooking(raw, scope, permissions, hooks) {
  if (raw === undefined || raw === null || raw === false) return false;
  if (raw !== true) throw new ModuleError('module.json: booking must be true, or left out');
  if (!scope.includes('environment')) throw new ModuleError('module.json: booking needs the "environment" scope');
  if (!permissions.some((p) => p.key === 'booking')) throw new ModuleError('module.json: booking needs a permission named "booking"');
  if (!hooks || !hooks.booking) throw new ModuleError('module.json: booking needs the "booking" hook');
  return true;
}

// A module's `live` (documentation/plans/plan-module-live.md): short live messages between the people using it in a
// space (server/module-live.js). `true`, or `{ "publish": "<permission>", "bytes": n, "perSecond": n }`, every key
// optional: `publish` names one of the module's own permissions that sending needs (without it, seeing the module is
// enough); `bytes` (1 to 65536) is the most a message's data may be and `perSecond` (1 to 200) the messages a second for one
// person in this module, each kept to the server's maximum when it sends (server/module-live.js effectiveLiveLimits). It
// needs the space scope. Answers { publish, bytes, perSecond } (null for none), or null when the module has no live messages.
// No approval: the messages never leave the module.
const LIVE_KEYS = ['publish', 'bytes', 'perSecond'];
const LIVE_SHAPE = 'module.json: live must be true, or { "publish": "<permission>", "bytes": <1 to 65536>, "perSecond": <1 to 200> }';
function cleanLiveNumber(raw, name, max) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw > max) throw new ModuleError(`module.json: live.${name} must be a whole number from 1 to ${max}`);
  return raw;
}
function cleanLive(raw, scope, permissions) {
  if (raw === undefined || raw === null || raw === false) return null;
  if (raw !== true && (typeof raw !== 'object' || Array.isArray(raw))) throw new ModuleError(LIVE_SHAPE);
  if (raw !== true && Object.keys(raw).some((k) => !LIVE_KEYS.includes(k))) throw new ModuleError(LIVE_SHAPE);
  if (!scope.includes('space')) throw new ModuleError('module.json: live needs the "space" scope');
  const own = (k) => (raw !== true && Object.prototype.hasOwnProperty.call(raw, k) ? raw[k] : undefined);
  const publish = own('publish') === undefined || own('publish') === null ? null : own('publish');
  if (publish !== null && (typeof publish !== 'string' || !permissions.some((p) => p && p.key === publish))) {
    throw new ModuleError('module.json: live.publish must name one of the module\'s own permissions');
  }
  return { publish, bytes: cleanLiveNumber(own('bytes'), 'bytes', 65536), perSecond: cleanLiveNumber(own('perSecond'), 'perSecond', 200) };
}

// A module's own `regionSource`: cutting a region out of a larger PMTiles file into one of its own file folders (see
// server/region-cut.js). `folder` must be a `files`-type setting's own folder (so the admin already has a way to see and
// tick what lands there), and `address` a `url` setting naming where to cut from.
function cleanRegionSource(raw, settings) {
  if (!raw || typeof raw !== 'object') return null;
  const known = (k, type) => typeof k === 'string' && settings.some((d) => d.key === k && (!type || d.type === type));
  if (typeof raw.folder !== 'string' || !settings.some((d) => d.type === 'files' && d.folder === raw.folder)) throw new ModuleError('module.json: regionSource needs a `folder` matching a "files" setting\'s own folder');
  if (!known(raw.address, 'url')) throw new ModuleError('module.json: regionSource needs an `address` url setting');
  return { folder: raw.folder, address: raw.address };
}

// A module's own `pictureMap`: the `file` setting that names a picture map (a raster PMTiles file of an invented world)
// for the whole environment. It must be a `file` setting that takes an upload of picture tiles, so the server can check
// what is put there. The server then tells every module (the context's `environment.pictureMap`) while it is set.
function cleanPictureMap(raw, settings) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.setting !== 'string' || !settings.some((d) => d.key === raw.setting && d.type === 'file' && d.upload && d.upload.accept === 'pmtiles-picture')) throw new ModuleError('module.json: pictureMap needs a `setting` naming a "file" setting with "upload": { "accept": "pmtiles-picture" }');
  return { setting: raw.setting };
}

// The lookups a module asks the server for (documentation/plans/plan-flight-lookup.md): `"lookups": ["flight"]`, or none.
// The one kind today is `flight`: GET /api/modules/:id/flight-lookup and POST .../flight-lookup/remember (index.js).
const LOOKUP_KINDS = ['flight'];
function cleanLookups(raw) {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new ModuleError(`module.json: lookups must be a list; the lookups are ${LOOKUP_KINDS.join(', ')}`);
  const out = [];
  for (const k of raw.slice(0, 10)) {
    if (!LOOKUP_KINDS.includes(k)) throw new ModuleError(`module.json: lookups: "${typeof k === 'string' ? k.slice(0, 40) : k}" is not a lookup; the lookups are ${LOOKUP_KINDS.join(', ')}`);
    if (!out.includes(k)) out.push(k);
  }
  return out;
}

function cleanGeocoder(raw, settings) {
  if (!raw || typeof raw !== 'object') return null;
  const known = (k, type) => typeof k === 'string' && settings.some((d) => d.key === k && (!type || d.type === type));
  if (!known(raw.provider, 'choice') || !known(raw.address, 'url')) throw new ModuleError('module.json: geocoder needs a `provider` choice setting and an `address` url setting');
  const out = { provider: raw.provider, address: raw.address, save: known(raw.save, 'boolean') ? raw.save : '', custom: typeof raw.custom === 'string' ? raw.custom.slice(0, 40) : 'custom', providers: {} };
  for (const [k, v] of Object.entries(raw.providers && typeof raw.providers === 'object' ? raw.providers : {}).slice(0, 5)) {
    if (!/^[a-z][a-z0-9-]{0,23}$/.test(k) || !v || typeof v.address !== 'string' || !/^https:\/\/[^\s]{1,300}$/.test(v.address)) throw new ModuleError(`module.json: geocoder provider "${k}" needs an https address`);
    out.providers[k] = { address: v.address, credit: text(v.credit, 100), name: text(v.name, 30) || k };
  }
  return out;
}

// A module whose days get the weather from the server (documentation/plans/plan-itinerary-weather.md) declares only where its
// days' places are in its own stored data: `stops` (the stored values under `prefix`, each with a `day`, optionally a `time`
// and an `order`, and a `place` pointer to an object whose summary has a position) and `main` (one stored `key` with the
// main place as text in `place`, and optionally the first and last day in `from` and `to`). Whether weather is on, which
// service and which units are the Weather module's settings, never the asking module's (plan-weather-part.md, step 1).
// `words` (plan-weather-places.md): which fields of the same rows hold the words typed for a place, so the server can find the
// town itself. A list, in the order it is tried: { kind (the row's own `kind`: stay, stop or journey), day, orDay?, until? (the day
// it ends, not itself counted), code? (an airport code), text: [field, ...] (the first that is known is used), key? (the town a
// person confirmed, "geonames:<id>") }. `main` may name such a field too, as `confirmed` (its `key` is the stored key).
const WEATHER_FIELD = /^[a-zA-Z][a-zA-Z0-9]{0,29}$/;
const WEATHER_KEY = /^[a-z][a-zA-Z0-9:_-]{0,59}$/;
function cleanWeather(raw, scope) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.provider !== undefined || raw.units !== undefined) throw new ModuleError('module.json: weather names only where the days are; the service and units are the Weather module\'s settings');
  if (!Array.isArray(scope) || !scope.includes('space')) throw new ModuleError('module.json: weather needs the "space" scope');
  const field = (v, what, optional) => {
    if (optional && (v === undefined || v === null || v === '')) return '';
    if (typeof v !== 'string' || !WEATHER_FIELD.test(v)) throw new ModuleError(`module.json: weather ${what} must be a field name`);
    return v;
  };
  const st = raw.stops && typeof raw.stops === 'object' ? raw.stops : null;
  const mn = raw.main && typeof raw.main === 'object' ? raw.main : null;
  // `space: true`: this module's days have no place of their own and use the space's place (plan-weather-users.md).
  if (raw.space !== undefined && raw.space !== true) throw new ModuleError('module.json: weather `space` must be true');
  const sp = raw.space === true;
  if (!st && !mn && !sp) throw new ModuleError('module.json: weather needs `stops`, `main` or `space`, to say where a day is');
  if (st && (typeof st.prefix !== 'string' || !WEATHER_KEY.test(st.prefix))) throw new ModuleError('module.json: weather stops need a `prefix`, the start of their stored keys');
  if (mn && (typeof mn.key !== 'string' || !WEATHER_KEY.test(mn.key))) throw new ModuleError('module.json: weather main needs a `key`, the stored key it is read from');
  let words = [];
  if (raw.words !== undefined && raw.words !== null) {
    if (!Array.isArray(raw.words) || raw.words.length > WEATHER_WORD_KINDS.length) throw new ModuleError('module.json: weather `words` must be a list of a stay, a stop and a journey');
    if (raw.words.length && !st) throw new ModuleError('module.json: weather `words` needs `stops`, whose `prefix` its rows are read from');
    words = raw.words.map((w) => {
      if (!w || typeof w !== 'object' || !WEATHER_WORD_KINDS.includes(w.kind)) throw new ModuleError('module.json: weather words need a `kind`: stay, stop or journey');
      if (!Array.isArray(w.text) || !w.text.length || w.text.length > 3) throw new ModuleError('module.json: weather words need `text`, a list of 1 to 3 field names');
      return { kind: w.kind, day: field(w.day, 'words `day`'), orDay: field(w.orDay, 'words `orDay`', true), until: field(w.until, 'words `until`', true), code: field(w.code, 'words `code`', true), text: w.text.map((t) => field(t, 'words `text`')), key: field(w.key, 'words `key`', true) };
    });
    if (new Set(words.map((w) => w.kind)).size !== words.length) throw new ModuleError('module.json: weather words name each `kind` once');
  }
  return {
    stops: st ? { prefix: st.prefix, day: field(st.day, 'stops `day`'), time: field(st.time, 'stops `time`', true), order: field(st.order, 'stops `order`', true), place: field(st.place, 'stops `place`') } : null,
    main: mn ? { key: mn.key, place: field(mn.place, 'main `place`', true), from: field(mn.from, 'main `from`', true), to: field(mn.to, 'main `to`', true), confirmed: field(mn.confirmed, 'main `confirmed`', true) } : null,
    space: sp,
    words,
  };
}
// A choice setting marked `"adapters": "weather"` (the Weather module's service) is filled from the registered adapters, once
// each (a manifest is cleaned more than once).
function fillWeatherAdapters(settings) {
  for (const def of settings) {
    if (def.adapters !== 'weather' || !Array.isArray(def.options)) continue;
    for (const p of weatherProviders.list()) {
      const help = [p.credit, p.terms ? `Its terms: ${p.terms}` : ''].filter(Boolean).join(' ');
      if (!def.options.some((o) => o.value === p.id)) def.options.push({ value: p.id, label: p.name, ...(help ? { help } : {}) });
    }
  }
}

// Longer text that keeps its line breaks, for help that needs more than a line: a setting's own help, and a choice option's.
const longText = (s, n) => String(s ?? '').replace(/(?!\n)\p{Cc}/gu, ' ').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);

function cleanSettings(raw) {
  const out = [];
  for (const r of Array.isArray(raw) ? raw.slice(0, 40) : []) {
    const key = typeof r?.key === 'string' ? r.key.trim() : '';
    if (!/^[a-z][a-zA-Z0-9]{0,23}$/.test(key)) throw new ModuleError(`module.json: setting key "${key}" must be letters and digits, starting with a lowercase letter`);
    if (out.some((d) => d.key === key)) throw new ModuleError(`module.json: setting "${key}" is listed twice`);
    const type = SETTING_TYPES.includes(r.type) ? r.type : null;
    if (!type) throw new ModuleError(`module.json: setting "${key}" needs a type: ${SETTING_TYPES.join(', ')}`);
    const scope = SETTING_SCOPES.includes(r.scope) ? r.scope : 'environment';
    const def = { key, label: text(r.label, 60) || key, help: longText(r.help, 600), type, scope };
    // `needsModule`: the setting is offered, and counts, only while that other module is installed and on (the host asks;
    // server/index.js settingOffered). Whether such a module exists is not known here, only that the id is a module id.
    if (r.needsModule !== undefined) {
      if (typeof r.needsModule !== 'string' || !ID_RE.test(r.needsModule)) throw new ModuleError(`module.json: setting "${key}" needsModule must be the id of another module`);
      def.needsModule = r.needsModule;
    }
    // A setting may be shown only while another one has a given value (`showWhen`), and a choice may start as one of its options
    // when another setting already holds a value and it has none of its own (`defaultIfSet`: for a setting that grew into a choice).
    if (r.showWhen && typeof r.showWhen === 'object') {
      const k = typeof r.showWhen.key === 'string' ? r.showWhen.key : '';
      if (/^[a-z][a-zA-Z0-9]{0,23}$/.test(k) && typeof r.showWhen.value === 'string') def.showWhen = { key: k, value: r.showWhen.value.slice(0, 40) };
      else if (/^[a-z][a-zA-Z0-9]{0,23}$/.test(k) && typeof r.showWhen.not === 'string') def.showWhen = { key: k, not: r.showWhen.not.slice(0, 40) }; // shown unless it has this value
    }
    if (type === 'choice') {
      def.options = (Array.isArray(r.options) ? r.options.slice(0, 12) : []).map((o) => ({ value: typeof o?.value === 'string' ? o.value.trim().slice(0, 40) : '', label: text(o?.label, 40), help: longText(o?.help, 600) })).filter((o) => o.value).map((o) => ({ value: o.value, label: o.label || o.value, ...(o.help ? { help: o.help } : {}) }));
      // A choice whose other options are the server's own (the weather services it has registered) may name just one.
      if (r.adapters === 'weather') def.adapters = 'weather';
      if (def.options.length < (def.adapters ? 1 : 2)) throw new ModuleError(`module.json: setting "${key}" needs at least two options`);
      def.default = def.options.some((o) => o.value === r.default) ? r.default : def.options[0].value;
      const dif = r.defaultIfSet;
      if (dif && typeof dif.key === 'string' && /^[a-z][a-zA-Z0-9]{0,23}$/.test(dif.key) && def.options.some((o) => o.value === dif.value)) def.defaultIfSet = { key: dif.key, value: dif.value };
    } else if (type === 'number') {
      if (Number.isFinite(r.min)) def.min = r.min;
      if (Number.isFinite(r.max)) def.max = r.max;
      let d = Number.isFinite(r.default) ? r.default : def.min ?? 0;
      if (def.min !== undefined) d = Math.max(def.min, d);
      if (def.max !== undefined) d = Math.min(def.max, d);
      def.default = d;
    } else if (type === 'list') {
      // Rows with a label, an icon and a colour, and any extra `fields` (see setting-list.js); `fixed` names rows that cannot be removed.
      def.fixed = (Array.isArray(r.fixed) ? r.fixed : []).filter((x) => typeof x === 'string' && /^[a-z][a-z0-9-]{0,29}$/.test(x)).slice(0, MAX_ROWS_LIMIT);
      def.maxLength = clamp(r.maxLength, 1, 30, 30);
      // `maxRows`: how many rows the list may hold (20 when left out), from 1 to the ceiling; never below its fixed rows or its default.
      try {
        const maxRows = cleanMaxRows(r.maxRows, `setting "${key}"`);
        if (maxRows !== undefined) def.maxRows = maxRows;
      } catch (err) {
        throw new ModuleError(`module.json: ${err.message}`);
      }
      if (def.fixed.length > rowCap(def)) throw new ModuleError(`module.json: setting "${key}" maxRows must be at least ${def.fixed.length}, the number of its fixed rows`);
      if (def.maxRows !== undefined && Array.isArray(r.default) && r.default.length > def.maxRows) throw new ModuleError(`module.json: setting "${key}" maxRows must be at least ${r.default.length}, the number of rows in its default`);
      // `fields`: up to six extra values on each row (text, a web address or a tick), after the label, icon and colour.
      try {
        const fields = cleanFields(r.fields, `setting "${key}"`);
        if (fields.length) def.fields = fields;
      } catch (err) {
        throw new ModuleError(`module.json: ${err.message}`);
      }
      try {
        def.default = cleanRows(Array.isArray(r.default) ? r.default : [], def);
      } catch (err) {
        throw new ModuleError(`module.json: setting "${key}" default ${err.message}`);
      }
    } else if (type === 'url') {
      def.default = '';
      // Optional limits on an address: https only, and the path must end so (".pmtiles"). Credentials in an address are always refused.
      if (r.httpsOnly === true) def.httpsOnly = true;
      if (typeof r.pathEnds === 'string' && /^\.?[A-Za-z0-9]{1,12}$/.test(r.pathEnds)) def.pathEnds = r.pathEnds.startsWith('.') ? r.pathEnds : `.${r.pathEnds}`;
    } else if (type === 'file' || type === 'files') {
      // A file (or, for `files`, several: a table of what is there with a tick for each) the admin placed for the module, in a folder of the module's own (DATA_DIR/modules/<id>/<folder>/): only the
      // server can choose one. `shared: "host"` makes the folder the host's, one for every environment, rather
      // than each environment's own (documentation/plans/plan-environments.md, "Shared files: the host's map") --
      // only with a base domain; without one the declaration has no effect, since there is no separate host.
      if (def.scope !== 'environment') throw new ModuleError(`module.json: setting "${key}" is a file, so its scope must be "environment"`);
      const folder = r.folder === undefined ? 'files' : String(r.folder);
      // The host's own folders beside it (its versions, data, uploads, a Clear's held data, a library's files) can't be named.
      if (!/^[a-z0-9][a-z0-9-]{0,31}$/.test(folder) || RESERVED_FOLDERS.includes(folder)) throw new ModuleError(`module.json: setting "${key}" folder must be lowercase letters, digits and dashes, and not ${RESERVED_FOLDERS.map((f) => `"${f}"`).join(', ')}`);
      def.folder = folder;
      if (r.shared === 'host') def.shared = 'host';
      // `upload`: the owner may put a file here through the page (PUT /api/modules/:id/files/:folder), checked as `accept` says.
      // The one kind is `pmtiles-picture`: a PMTiles file of picture (raster) tiles, one file, no host sharing.
      if (r.upload !== undefined) {
        if (type !== 'file' || !r.upload || r.upload.accept !== 'pmtiles-picture') throw new ModuleError(`module.json: setting "${key}" upload must be { "accept": "pmtiles-picture" } on a "file" setting`);
        if (def.shared) throw new ModuleError(`module.json: setting "${key}" takes uploads, so it cannot be shared with the host`);
        def.upload = { accept: 'pmtiles-picture' };
      }
      def.default = type === 'files' ? [] : '';
    } else if (type === 'color') {
      def.default = typeof r.default === 'string' && COLOR_RE.test(r.default.trim()) ? r.default.trim().toLowerCase() : '#000000';
    } else if (type === 'note') {
      // A label and a hint among the other settings, with no control and no value of its own -- a way for a
      // module to say where something is set up (a search a sibling module owns, e.g.) without a value to read,
      // validate or store. Always environment-level display, whatever scope the manifest asks for or none at all.
      if (r.scope !== undefined && r.scope !== 'environment') throw new ModuleError(`module.json: setting "${key}" is a note, so its scope must be "environment"`);
      def.scope = 'environment';
    } else if (type === 'secret') {
      // A key or token the owner sets and can only replace or clear, never read back (server/module-secrets.js). It is the
      // environment's alone: a space's or a person's value would have no one allowed to set it. No default, no showWhen of its own value.
      if (r.scope !== undefined && r.scope !== 'environment') throw new ModuleError(`module.json: setting "${key}" is a secret, so its scope must be "environment"`);
      def.scope = 'environment';
      def.maxLength = clamp(r.maxLength, 8, 500, 200);
    } else if (type === 'text') {
      // `follows: "issues"`: the repository a space's issue pull follows (plan-github-pull.md); the settings form draws the
      // pull's status and its On and Off beside the box. Only a space's own setting, and only the one service kind there is.
      if (r.follows !== undefined) {
        if (r.follows !== 'issues' || def.scope !== 'space') throw new ModuleError(`module.json: setting "${key}" follows must be "issues", on a text setting whose scope is "space"`);
        def.follows = 'issues';
      }
      def.maxLength = clamp(r.maxLength, 1, 200, 100);
      def.default = typeof r.default === 'string' ? r.default.slice(0, def.maxLength) : '';
    } else {
      def.default = Boolean(r.default);
    }
    // `template`: whether a template may set it (plan-templates-redesign.md, "The module manifest", 1). "driven": the
    // space's template sets it, read-only while it does; "default": the template seeds it, a stored value wins. Absent: the
    // module's own, which no template can touch. Never a key, a file or an outside address, and a person's own setting
    // may only be seeded.
    if (r.template !== undefined) {
      if (!TEMPLATE_MARKS.includes(r.template)) throw new ModuleError(`module.json: setting "${key}" template must be "driven" or "default"`);
      if (REFUSED_TEMPLATE_TYPES.includes(type)) throw new ModuleError(`module.json: setting "${key}" is a ${type}, so a template can't set it.`);
      if (def.scope === 'person' && r.template === 'driven') throw new ModuleError(`module.json: setting "${key}" is each person's own, so a template can only seed it ("template": "default").`);
      def.template = r.template;
    }
    out.push(def);
  }
  return out;
}

// A module's own permission key: lowercase letters, digits and underscores, starting with a letter (tools/check-modules.mjs
// holds the bundled modules to it).
const PERMISSION_KEY_RE = /^[a-z][a-z0-9_]{0,23}$/;

// The module's own scopes, each once.
function cleanScope(raw) {
  return [...new Set(Array.isArray(raw) ? raw : [])].filter((s) => SCOPES.includes(s));
}

// A module's parts of the host's destinations (plan-calendar-destination.md, "Server"; server/destinations.js): up to two,
// each { id, part, entry, label?, order? }, for a destination the host knows, at most one main and one panel per
// destination. A part is mounted at environment scope, so it needs that scope. Asks the admin for nothing new.
const DESTINATION_PART_KEYS = ['id', 'part', 'entry', 'label', 'order', 'showWhenSetting'];
function cleanDestinationParts(raw, files, scope) {
  const what = 'module.json: surfaces.destination';
  if (!Array.isArray(raw)) throw new ModuleError(`${what} must be a list of parts`);
  if (raw.length > 2) throw new ModuleError(`${what} lists at most two parts`);
  if (raw.length && !scope.includes('environment')) throw new ModuleError('module.json: surfaces.destination needs the "environment" scope');
  const seen = new Set();
  return raw.map((p) => {
    if (!p || typeof p !== 'object' || Array.isArray(p)) throw new ModuleError(`${what}: write each part as { "id", "part", "entry" }`);
    const extra = Object.keys(p).find((k) => !DESTINATION_PART_KEYS.includes(k));
    if (extra) throw new ModuleError(`${what}: "${extra}" is not a part's field; the fields are ${DESTINATION_PART_KEYS.join(', ')}`);
    if (!DESTINATION_IDS.includes(p.id)) throw new ModuleError(`${what}: "${String(p.id ?? '').slice(0, 40)}" is not a destination; the destinations are ${DESTINATION_IDS.slice(0, -1).join(', ')} and ${DESTINATION_IDS[DESTINATION_IDS.length - 1]}`);
    if (!DESTINATION_PARTS.includes(p.part)) throw new ModuleError(`${what}: a part must be "main" or "panel"`);
    if (seen.has(`${p.id}:${p.part}`)) throw new ModuleError(`${what}: only one ${p.part} part for ${p.id}`);
    seen.add(`${p.id}:${p.part}`);
    if (p.label !== undefined && typeof p.label !== 'string') throw new ModuleError(`${what}: a part's label must be words`);
    if (p.order !== undefined && !Number.isFinite(p.order)) throw new ModuleError(`${what}: a part's order must be a number`);
    // `showWhenSetting`: a panel shown only while one of this module's own boolean settings is not off. The setting is checked
    // against the manifest's settings in cleanManifest (this runs before they are read). A main part cannot carry it.
    if (p.showWhenSetting !== undefined && (p.part !== DESTINATION_PARTS[1] || typeof p.showWhenSetting !== 'string' || !/^[a-z][a-zA-Z0-9]{0,23}$/.test(p.showWhenSetting))) {
      throw new ModuleError(`${what}: showWhenSetting belongs on a panel and must name one of its own settings`);
    }
    const part = { id: p.id, part: p.part, entry: cleanEntry(p.entry, files, `surfaces.destination (${p.id} ${p.part})`) };
    if (p.showWhenSetting !== undefined) part.showWhenSetting = p.showWhenSetting;
    const label = text(p.label, 40);
    if (label) part.label = label;
    if (p.order !== undefined) part.order = clamp(Math.round(p.order), -1000, 1000, 100);
    return part;
  });
}
// A module's own workspace (documentation/plans/plan-shared-workspaces.md, "The module workspace declaration"): one object,
// { name?, icon?, shape?, areas? }, a tab that comes and goes with the module; its id is the module's own id.
// `name` (at most 40 characters) and `icon` (a Font Awesome name) are the module's own when left out. `shape` and `areas` are
// one shape's check (cleanShape, with no module list: the space decides which modules are on); left out, the workspace is the
// module alone, docked. Needs the "space" scope and a place to be shown: a canvas, or a destination.
const WORKSPACE_KEYS = ['name', 'icon', 'shape', 'areas'];
function cleanWorkspace(raw, { moduleId, scope, surfaces }) {
  const what = 'module.json: surfaces.workspace';
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ModuleError(`${what} must be an object`);
  if (!scope.includes('space')) throw new ModuleError(`${what} needs the "space" scope`);
  if (!surfaces.canvas && !surfaces.destination) throw new ModuleError(`${what} needs a surfaces.canvas or a surfaces.destination`);
  const extra = Object.keys(raw).find((k) => !WORKSPACE_KEYS.includes(k));
  if (extra) throw new ModuleError(`${what} does not take "${String(extra).slice(0, 40)}"`);
  const out = {};
  const idProblem = cleanWorkspaceId(moduleId);
  if (idProblem) throw new ModuleError(`${what}: ${idProblem}`);
  if (raw.name !== undefined) {
    const name = typeof raw.name === 'string' ? text(raw.name, 41) : '';
    if (!name || name.length > 40) throw new ModuleError(`${what}: the name is words, 1 to 40 characters`);
    out.name = name;
  }
  if (raw.icon !== undefined) {
    if (typeof raw.icon !== 'string' || !/^[a-z0-9-]{1,40}$/.test(raw.icon)) throw new ModuleError(`${what}: the icon is a Font Awesome name, such as "calendar-days"`);
    out.icon = raw.icon;
  }
  if (raw.shape !== undefined || raw.areas !== undefined) {
    const checked = cleanShape({ shape: raw.shape, areas: raw.areas }, { on: [] });
    if (checked.error) throw new ModuleError(`${what}: ${checked.error}`);
    out.shape = checked.shape;
  }
  return out;
}
function cleanManifest(raw, files) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ModuleError('module.json must be an object');
  const old = oldNameIn(raw);
  if (old) throw new ModuleError(old);
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!ID_RE.test(id)) throw new ModuleError('module.json: "id" must be 2-32 lowercase letters, digits or dashes, starting with a letter');
  const name = text(raw.name, 40);
  if (!name) throw new ModuleError('module.json: "name" is required');
  const version = typeof raw.version === 'string' ? raw.version.trim() : '';
  if (!VERSION_RE.test(version)) throw new ModuleError('module.json: "version" must look like 1.2.3');
  const scope = cleanScope(raw.scope);
  if (!scope.length) throw new ModuleError('module.json: "scope" must include "environment", "space", or both');
  const icon = typeof raw.icon === 'string' && /^[a-z0-9-]{1,40}$/.test(raw.icon) ? raw.icon : 'puzzle-piece';
  const color = cleanColor(raw.color);

  const surfaces = {};
  // `nav: false` (default true) leaves a module's page out of the main nav's icon row -- for one better
  // reached another way (a space's canvas, a link from what it's about), so the row is not clutter.
  if (raw.surfaces?.page) surfaces.page = { entry: cleanEntry(raw.surfaces.page.entry, files, 'surfaces.page'), nav: raw.surfaces.page.nav !== false };
  if (raw.surfaces?.canvas) {
    const c = raw.surfaces.canvas;
    surfaces.canvas = {
      entry: cleanEntry(c.entry, files, 'surfaces.canvas'),
      width: clamp(c.width, 240, 1200, 420),
      height: clamp(c.height, 200, 1000, 520),
      // How the module may be shown on a space's canvas: floating over the call, docked as a column, or both.
      mode: (() => {
        const modes = [...new Set(Array.isArray(c.mode) ? c.mode : [])].filter((m) => ['float', 'dock'].includes(m));
        return modes.length ? modes : ['float'];
      })(),
      // Whether the canvas menu offers it to open. A module can be on in a space (permissions, hooks)
      // without a window of its own. Absent or true: listed. False: not offered, not restored.
      menu: (() => {
        if (c.menu !== undefined && typeof c.menu !== 'boolean') throw new ModuleError('module.json: surfaces.canvas.menu must be true or false');
        return c.menu !== false;
      })(),
    };
  }
  if (raw.surfaces?.keyed) {
    // A page the access key opens instead of a session, at a path this module claims (one enabled module per
    // path -- see ModuleManager.update's enable guard). Always runs in the page, never a frame, since the host
    // draws media into it directly.
    const k = raw.surfaces.keyed;
    const kpath = typeof k.path === 'string' ? k.path.trim() : '';
    if (!KEYED_PATH_RE.test(kpath)) throw new ModuleError('module.json: surfaces.keyed.path must be 2-20 lowercase letters, digits and dashes');
    if (RESERVED_KEYED_PATHS.includes(kpath)) throw new ModuleError(`module.json: "${kpath}" is a path the host already serves and cannot be claimed`);
    surfaces.keyed = { path: kpath, entry: cleanEntry(k.entry, files, 'surfaces.keyed') };
  }
  if (raw.surfaces?.destination !== undefined) surfaces.destination = cleanDestinationParts(raw.surfaces.destination, files, scope);
  if (raw.surfaces?.workspace !== undefined) surfaces.workspace = cleanWorkspace(raw.surfaces.workspace, { moduleId: id, scope, surfaces });
  // A service-only module (the AI Assistant, the Weather module) declares no surface of any kind and an `ai` hook (true, which also needs
  // requires: ["assistant"], or "optional", which is what the Assistant itself declares) or `weather: true` (it is the weather
  // service's settings): it has no page or canvas to need. Any surface at all, or no ai hook (schedule, notify and external alone do not count), and the usual rules hold.
  const serviceOnly = !Object.keys(surfaces).length && (raw.hooks?.ai === true || raw.hooks?.ai === 'optional' || raw.hooks?.weather === true);
  if (!serviceOnly && scope.includes('environment') && !surfaces.page) throw new ModuleError('a module with the "environment" scope needs a surfaces.page');
  if (!serviceOnly && scope.includes('space') && !surfaces.canvas) throw new ModuleError('a module with the "space" scope needs a surfaces.canvas');

  const permissions = [];
  for (const p of Array.isArray(raw.permissions) ? raw.permissions.slice(0, 20) : []) {
    const key = typeof p?.key === 'string' ? p.key.trim() : '';
    if (!PERMISSION_KEY_RE.test(key)) throw new ModuleError(`module.json: permission key "${key}" must be lowercase letters, digits or underscores`);
    if (permissions.some((x) => x.key === key)) throw new ModuleError(`module.json: permission "${key}" is listed twice`);
    const d = p.default && typeof p.default === 'object' ? p.default : {};
    // `replaces`: the key this permission had in an earlier version, so each role's choice for it is carried over
    // (carryReplacedGrants in index.js) rather than lost when the author renames it.
    const sameReplaces = p.replaces !== undefined && permissions.find((x) => x.replaces === p.replaces);
    if (sameReplaces) throw new ModuleError(`module.json: permission "${key}" replaces "${p.replaces}", which permission "${sameReplaces.key}" already replaces`);
    if (p.replaces !== undefined && (typeof p.replaces !== 'string' || !PERMISSION_KEY_RE.test(p.replaces) || p.replaces === key || (raw.permissions || []).some((x) => x && x.key === p.replaces))) {
      throw new ModuleError(`module.json: permission "${key}" replaces must name a key this module no longer uses`);
    }
    permissions.push({
      ...(p.replaces !== undefined ? { replaces: p.replaces } : {}),
      key,
      label: text(p.label, 60) || key,
      // A manifest names its defaults by the editable roles (an old `user` key is refused above, by oldNameIn).
      default: { member: Boolean(d.member), guest: Boolean(d.guest), moderator: Boolean(d.moderator ?? d.member), ...(d.visitor === undefined ? {} : { visitor: Boolean(d.visitor) }) },
    });
  }
  const hooks = cleanHooks(raw.hooks);

  const refs = cleanRefs(raw.refs, id);
  const storage = cleanStorage(raw.storage);
  // What the server holds the module's data to beyond access.read and access.write (server/module-guards.js). It only
  // narrows what people may do, so it asks for no approval.
  const guards = cleanGuards(raw.guards, permissions.map((p) => p.key), ModuleError);
  const { events, actions } = cleanBus(raw.events, raw.actions, id, permissions.map((p) => p.key), refs.produces.map((p) => p.kind), hasParts({ refs }));
  const commands = cleanCommands(raw.commands, actions);
  // After the service-only test above, so a phone declaration does not count as a surface of the module's own.
  if (raw.surfaces?.phone !== undefined) surfaces.phone = cleanPhone(raw.surfaces.phone, actions);

  // Which of the module's own permissions guards reading and writing its data. `personWrite`: the one that guards writing
  // a person's own data (scope "person") in place of `write`, for a module where anyone who may read keeps their own.
  const access = {};
  if (raw.access?.personWrite !== undefined && raw.access?.personWrite !== null && !scope.includes('person')) {
    throw new ModuleError('module.json: access.personWrite needs the "person" scope');
  }
  for (const kind of ['read', 'write', 'personWrite']) {
    const named = raw.access?.[kind];
    if (named === undefined || named === null) continue;
    if (typeof named !== 'string' || !permissions.some((p) => p.key === named)) {
      throw new ModuleError(`module.json: access.${kind} must name one of the module's own permissions`);
    }
    access[kind] = named;
  }

  const settings = cleanSettings(raw.settings);
  for (const part of surfaces.destination || []) {
    if (part.showWhenSetting === undefined) continue;
    const named = settings.find((d) => d.key === part.showWhenSetting);
    if (!named || named.type !== 'boolean' || named.scope !== 'environment') {
      throw new ModuleError(`module.json: surfaces.destination: showWhenSetting "${part.showWhenSetting}" must name a boolean setting of this module with the "environment" scope`);
    }
  }
  for (const d of settings) if (d.needsModule === id) throw new ModuleError(`module.json: setting "${d.key}" needsModule must be another module`);
  // The words a template may rename (plan-templates-redesign.md, "The module manifest", 2), and whether the module takes
  // starter content (3): objects a template creates once when a space is made, so only a module with the "space" scope.
  const labels = cleanLabels(raw.labels, (sentence) => new ModuleError(sentence));
  if (raw.starter !== undefined && typeof raw.starter !== 'boolean') throw new ModuleError('module.json: starter must be true or false');
  if (raw.starter === true && !scope.includes('space')) throw new ModuleError('module.json: starter needs the "space" scope, since starter content is written into a new space');
  const starter = raw.starter === true;
  const geocoder = cleanGeocoder(raw.geocoder, settings);
  const looksUp = actions.provides.find((a) => a.lookups);
  if (looksUp && !geocoder) throw new ModuleError(`module.json: action "${looksUp.name}" looks up a place, so the module needs a "geocoder"`);
  fillWeatherAdapters(settings);
  const weather = cleanWeather(raw.weather, scope);
  const regionSource = cleanRegionSource(raw.regionSource, settings);
  const pictureMap = cleanPictureMap(raw.pictureMap, settings);
  const uploads = cleanUploads(raw.uploads);
  const lookups = cleanLookups(raw.lookups);
  const library = cleanLibrary(raw.library, scope, permissions);
  if (library) for (const p of permissions) if (LIBRARY_PERMISSIONS.includes(p.key)) p.default.guest = false;
  const share = cleanShare(raw.share, scope, permissions);
  if (share) for (const p of permissions) if (p.key === 'share') p.default.guest = false;
  const booking = cleanBooking(raw.booking, scope, permissions, hooks);
  if (booking) for (const p of permissions) if (p.key === 'booking') p.default.guest = false;
  const live = cleanLive(raw.live, scope, permissions);

  // The modules this one cannot work without: the one place a manifest names another module (at run time every module still
  // reaches another only through the generic conduits). It cannot be turned on until they are on.
  const requires = [];
  for (const r of Array.isArray(raw.requires) ? raw.requires.slice(0, 5) : []) {
    if (typeof r !== 'string' || !ID_RE.test(r) || r === id) throw new ModuleError('module.json: requires must list other modules by id');
    if (!requires.includes(r)) requires.push(r);
  }
  // A module that can't work without AI says so the way it names any module it needs: AI is the AI Assistant's.
  if (raw.hooks && raw.hooks.ai === true && !requires.includes('assistant')) throw new ModuleError('module.json: hooks.ai true needs requires: ["assistant"] (AI comes from the AI Assistant module)');

  // How a bundled module gets onto a fresh or updated environment without an admin visiting Modules first (see
  // ModuleManager.autoInstall in index.js's environmentFor): `auto` installs and enables it once, ever, per
  // environment; `settingsFrom: "environment"` copies each declared environment-scope setting's value out of the host's
  // own store.settings on that same install, for one whose fields used to live there.
  const install = raw.install && typeof raw.install === 'object'
    ? { auto: raw.install.auto === true, settingsFrom: raw.install.settingsFrom === 'environment' ? 'environment' : null }
    : null;

  // `"budget": true`: the module reads the space's budget target (host.space().budget; #216), so Set up offers the
  // target in every space while the module is on. Absent or anything else: false.
  const budget = raw.budget === true;
  // `"billable": true`: the module reads billable work (time entries and costs marked billable; Invoices sets it), so Budget and
  // Timesheets offer their Billable switch while it is on in the space (host.billable.readers). Absent or anything else: false.
  const billable = raw.billable === true;
  // `"tags": true`: the module tags its objects from the space's shared tags (server/tags.js), and may create them. Absent or
  // anything else: false.
  const tags = raw.tags === true;
  // `"comments": true` (or `{ "parts": { "<object kind>": "<part kind>" } }`): people may comment on the module's objects, kept by
  // core (server/comments.js, the one rule). Needs the space scope; asks the admin for nothing, as `tags` does not. false when absent.
  const commentsRule = cleanComments(raw.comments, scope);
  if (commentsRule.error) throw new ModuleError(commentsRule.error);
  const comments = commentsRule.value;

  // How the module's content sits in the slot the host draws (plan-unified-layout.md): padded (the default) or flush,
  // edge to edge, for a module whose content fills the slot (a map).
  if (raw.content !== undefined && raw.content !== 'padded' && raw.content !== 'flush') throw new ModuleError('module.json: content must be "padded" or "flush"');
  const content = raw.content === 'flush' ? 'flush' : 'padded';

  return { id, name, version, description: text(raw.description, 200), author: text(raw.author, 60), icon, color, scope, surfaces, permissions, hooks, refs, storage, guards, events, actions, commands, access, settings, requires, geocoder, weather, uploads, library, share, booking, regionSource, pictureMap, lookups, budget, billable, tags, comments, content, install, live, labels, starter };
}

// --- the registry ---------------------------------------------------------

// A permission's defaults from a stored manifest (the author's original), keyed by the editable roles. A missing
// moderator stays off, as it always has here. (A stored manifest with an old `user` key is outdated and never runs.)
// A manifest that says nothing for a visitor gives them only the permission it reads with (`reads`: this is the one
// `access.read` names), and that only where a member has it (plan-space-roles.md, "Module permissions and the Roles grid").
function permissionDefaults(d, reads = false) {
  const given = d && typeof d === 'object' ? d : {};
  const visitor = given.visitor === undefined ? reads && Boolean(given.member) : Boolean(given.visitor);
  return { moderator: Boolean(given.moderator), member: Boolean(given.member), visitor, guest: Boolean(given.guest) };
}

// Whether what an update newly asks for (pendingFor's answer) is only permissions that are off for every role, so
// approving it gives nobody but owners (and the admin) anything new. Used only by the bundled update at start
// (updateBundled in index.js), which approves such permissions on its own; anything else new, or a new permission on for
// some role, is not.
function pendingWidensNothing(pending, permissions) {
  if (!pending || pending.hooks.length || pending.refs.length || pending.events.length || pending.actions.length) return false;
  return pending.permissions.every((key) => {
    const p = (permissions || []).find((x) => x.key === key);
    return Boolean(p) && Object.values(permissionDefaults(p.default)).every((on) => !on);
  });
}

// Whether a running module ({ manifest, entry }, as enabled() answers) may use a hook: its version asks for it and an owner
// approved it. An update keeps a module on with what was approved before, so a hook its new version newly asks for is not
// granted until an owner approves the update in Modules.
function hookGranted(found, hook) {
  return Boolean(found?.manifest?.hooks?.[hook]) && (found.entry?.approved?.hooks || []).includes(hook);
}

class ModuleManager {
  constructor(dataDir) {
    this.dir = path.join(dataDir, 'modules');
    this.file = path.join(this.dir, 'registry.json');
    this.registry = { modules: {} };
    this.manifests = new Map(); // "id@version" -> manifest, so permission checks do not hit the disk
    // This environment's words (for the placeholders in a manifest's text) and a module's display name and icon (the
    // owner's, else the template's; null for the manifest's own), set by the environment's build (environment.js).
    this.wordsOf = () => null;
    this.displayOf = () => ({ name: null, icon: null, ownName: null, ownIcon: null, templateName: null, templateIcon: null });
    // Goes up on every save of the registry, so what is read from it (the manifests a template is
    // checked against) is read again after an install, an update or a switch (store.templateNamed).
    this.revision = 0;
    this.filled = new Map(); // "id@version|words" -> the manifest with its placeholders filled
    this.withPlaceholders = new WeakSet(); // the stored manifests that have any
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (raw && typeof raw.modules === 'object') this.registry = raw;
    } catch (err) {
      // first run, or unreadable: start empty (module files are untouched); unreadable is a storage line
      if (err && err.code !== 'ENOENT') storageLine({ file: this.file, reason: STORAGE_SAY.readsEmpty, err });
    }
    if (!Array.isArray(this.registry.autoInstalled)) this.registry.autoInstalled = [];
    // Each entry knows its own id (the one check for where a module is on is asked by entry); read, never saved here.
    for (const [id, entry] of Object.entries(this.registry.modules)) if (entry && typeof entry === 'object' && !entry.id) entry.id = id;
  }

  save() {
    this.revision += 1;
    writePrivate(this.file, JSON.stringify(this.registry, null, 2));
  }

  // The stored-key renames in effect for a module's data ([{ from, to, at }], storage.renamed; syncStoredKeys in
  // index.js), kept on its registry entry so they travel with a backup, and setting them.
  appliedRenames(id) {
    const entry = this.registry.modules[id];
    return entry && Array.isArray(entry.renamed) ? entry.renamed.filter((r) => r && typeof r.from === 'string' && typeof r.to === 'string') : [];
  }

  setAppliedRenames(id, list) {
    const entry = this.registry.modules[id];
    if (!entry) return;
    entry.renamed = list;
    this.save();
  }

  versionDir(id, version) {
    return path.join(this.dir, id, 'versions', version);
  }

  isInstalled(id) {
    return Boolean(this.registry.modules[id]);
  }

  // Whether a bundled module's install.auto has already run for this environment, ever -- checked before
  // running it again (see autoInstall in index.js's environmentFor), so an admin who later uninstalls the
  // module is respected rather than having it reinstalled out from under them on the next start.
  autoInstalled(id) {
    return this.registry.autoInstalled.includes(id);
  }

  markAutoInstalled(id) {
    if (!this.registry.autoInstalled.includes(id)) {
      this.registry.autoInstalled.push(id);
      this.save();
    }
  }

  dataDirFor(id) {
    return path.join(this.dir, id, 'data');
  }

  // A module's manifest with its text in this environment's words (fillManifest): the stored one itself when it has
  // no placeholders, else a filled copy, kept per set of words.
  manifestOf(id, version) {
    const manifest = this.storedManifestOf(id, version);
    if (!manifest || !this.withPlaceholders.has(manifest)) return manifest;
    const words = this.wordsOf();
    // The words object itself stands for its content: the store hands out the same one until the words change.
    let serial = '';
    if (words) {
      serial = wordsSerial.get(words);
      if (serial === undefined) wordsSerial.set(words, (serial = ++wordsSerialLast));
    }
    const key = `${id}@${version}|${serial}`;
    if (!this.filled.has(key)) {
      if (this.filled.size > 500) this.filled.clear();
      this.filled.set(key, fillManifest(manifest, words));
    }
    return this.filled.get(key);
  }

  // What a person reads a module called: its display name in this environment, else its manifest's name.
  shownName(manifest) {
    return this.displayOf(manifest.id).name || manifest.name;
  }

  storedManifestOf(id, version) {
    const cacheKey = `${id}@${version}`;
    if (this.manifests.has(cacheKey)) return this.manifests.get(cacheKey);
    let manifest = null;
    try {
      manifest = JSON.parse(fs.readFileSync(path.join(this.versionDir(id, version), 'module.json'), 'utf8'));
    } catch {
      // not installed
    }
    if (manifest) {
      // The stored file is the author's original. One that uses an old name (plan-names step 5c) is kept, and shown,
      // but never runs: enabled() answers null for it and view() says why.
      manifest.outdated = oldNameIn(manifest);
      // Fill in what it left out.
      manifest.hooks = Object.fromEntries(HOOKS.map((h) => [h, h === 'ai' ? (manifest.hooks?.ai === 'optional' ? 'optional' : Boolean(manifest.hooks?.ai)) : Boolean(manifest.hooks?.[h])]));
      manifest.scope = cleanScope(manifest.scope);
      // A service-only module declares no surfaces at all (cleanManifest).
      if (!manifest.surfaces || typeof manifest.surfaces !== 'object' || Array.isArray(manifest.surfaces)) manifest.surfaces = {};
      if (!Array.isArray(manifest.permissions)) manifest.permissions = [];
      if (!manifest.access || typeof manifest.access !== 'object') manifest.access = {};
      manifest.requires = Array.isArray(manifest.requires) ? manifest.requires.filter((r) => typeof r === 'string' && ID_RE.test(r) && r !== id).slice(0, 5) : [];
      try {
        manifest.refs = cleanRefs(manifest.refs, id);
      } catch {
        manifest.refs = { produces: [], consumes: [] };
      }
      try {
        manifest.storage = cleanStorage(manifest.storage);
      } catch {
        manifest.storage = { renamed: [] };
      }
      // Guards that no longer read are not dropped (that would lift them): every write is refused, the fields kept from
      // guests are kept as far as they still read, and when those don't read either guests get none of its data
      // (unreadableGuards).
      try {
        manifest.guards = cleanGuards(manifest.guards, manifest.permissions.map((p) => p && p.key), ModuleError);
      } catch {
        manifest.guards = unreadableGuards(manifest.guards);
      }
      try {
        const bus = cleanBus(manifest.events, manifest.actions, id, manifest.permissions.map((p) => p && p.key), manifest.refs.produces.map((p) => p.kind), hasParts(manifest));
        manifest.events = bus.events;
        manifest.actions = bus.actions;
      } catch {
        manifest.events = { publishes: [], subscribes: [] };
        manifest.actions = { provides: [], uses: [] };
      }
      manifest.color = TINTS.includes(manifest.color) ? manifest.color : null;
      manifest.content = manifest.content === 'flush' ? 'flush' : 'padded';
      try {
        manifest.commands = cleanCommands(manifest.commands, manifest.actions);
      } catch {
        manifest.commands = [];
      }
      try {
        manifest.settings = cleanSettings(manifest.settings);
      } catch {
        manifest.settings = [];
      }
      // Labels that no longer read rename nothing; starter content only for a module with the "space" scope.
      try { manifest.labels = cleanLabels(manifest.labels, (sentence) => new ModuleError(sentence)); } catch { manifest.labels = {}; }
      manifest.starter = manifest.starter === true && manifest.scope.includes('space');
      try { manifest.geocoder = cleanGeocoder(manifest.geocoder, manifest.settings); } catch { manifest.geocoder = null; }
      try { fillWeatherAdapters(manifest.settings); manifest.weather = cleanWeather(manifest.weather, manifest.scope); } catch { manifest.weather = null; }
      try { manifest.regionSource = cleanRegionSource(manifest.regionSource, manifest.settings); } catch { manifest.regionSource = null; }
      try { manifest.pictureMap = cleanPictureMap(manifest.pictureMap, manifest.settings); } catch { manifest.pictureMap = null; }
      try { manifest.uploads = cleanUploads(manifest.uploads); } catch { manifest.uploads = null; }
      try { manifest.library = cleanLibrary(manifest.library, manifest.scope || [], manifest.permissions); } catch { manifest.library = false; }
      try { manifest.share = cleanShare(manifest.share, manifest.scope || [], manifest.permissions); } catch { manifest.share = null; }
      try { manifest.booking = cleanBooking(manifest.booking, manifest.scope || [], manifest.permissions, manifest.hooks); } catch { manifest.booking = false; }
      try { manifest.lookups = cleanLookups(manifest.lookups); } catch { manifest.lookups = []; }
      manifest.budget = manifest.budget === true;
      manifest.billable = manifest.billable === true;
      manifest.tags = manifest.tags === true;
      manifest.comments = cleanComments(manifest.comments, manifest.scope || []).value || false;
      // A `live` that no longer reads gives no live messages (it only ever adds them).
      try { manifest.live = cleanLive(manifest.live, manifest.scope || [], manifest.permissions); } catch { manifest.live = null; }
      if (hasPlaceholders(manifest)) this.withPlaceholders.add(manifest);
      this.manifests.set(cacheKey, manifest);
    }
    return manifest;
  }

  // The active manifest of an enabled module, with its registry entry, or null.
  // An outdated one (its manifest uses an old name) counts as off, whatever the registry says: it can't run. So does
  // one that requires an outdated one (needsUpdateFor), since what it needs cannot run.
  //
  // Nor does one whose required modules are not all running: turning a module off and uninstalling it already switch
  // what requires it off in the registry, and this keeps that true when the registry says otherwise (a requirement that
  // went off because it was outdated, or because its update waits for approval). The owner's own choice is kept, so it
  // runs again as soon as what it requires does.
  enabled(id, seen = new Set()) {
    const entry = this.registry.modules[id];
    if (!entry || !entry.enabled || seen.has(id)) return null;
    const manifest = this.manifestOf(id, entry.version);
    if (!manifest || manifest.outdated || this.needsUpdateFor(manifest).length) return null;
    seen.add(id);
    return (manifest.requires || []).every((r) => this.enabled(r, seen)) ? { manifest, entry } : null;
  }

  // Whether an installed module cannot run until an author updates something: its own manifest is outdated, or one it
  // requires is (at any depth). Whether it is on does not matter here.
  stale(id, seen = new Set()) {
    const entry = this.registry.modules[id];
    if (!entry || seen.has(id)) return false;
    seen.add(id);
    const manifest = this.manifestOf(id, entry.version);
    if (!manifest) return false;
    return Boolean(manifest.outdated) || (manifest.requires || []).some((r) => this.stale(r, seen));
  }

  // The modules a manifest requires that cannot run until their author updates them (or one they require).
  needsUpdateFor(manifest) {
    return (manifest.requires || []).filter((r) => this.stale(r, new Set([manifest.id])));
  }

  // Every enabled module, for lists and for the permissions grid.
  enabledAll() {
    return Object.keys(this.registry.modules).map((id) => this.enabled(id)).filter(Boolean);
  }

  // The enabled module claiming a keyed path (surfaces.keyed.path), with its run mode -- at most one, kept true
  // by the enable guard in update(). null when nothing enabled claims it.
  keyedFor(path) {
    const found = this.enabledAll().find(({ manifest }) => manifest.surfaces.keyed?.path === path);
    return found ? { manifest: found.manifest, entry: found.entry, runMode: this.runModeOf(found.entry) } : null;
  }

  // Every path an enabled module currently claims.
  keyedPaths() {
    return this.enabledAll().filter(({ manifest }) => manifest.surfaces.keyed).map(({ manifest }) => manifest.surfaces.keyed.path);
  }

  // The installed module claiming a path even while off -- for the 404 sentence when a keyed path's module is
  // not enabled. Not the bundled-but-never-installed case (index.js checks the bundled list itself for that,
  // since only it knows where bundled modules live on disk).
  keyedClaimant(path) {
    for (const id of Object.keys(this.registry.modules)) {
      const entry = this.registry.modules[id];
      const manifest = this.manifestOf(id, entry.version);
      if (manifest?.surfaces.keyed?.path === path) return manifest;
    }
    return null;
  }

  // The permissions enabled modules add to the Roles grid: module.<id>.<key>. `defaults` is keyed by the editable
  // roles (moderator, member, visitor, guest), whatever the stored manifest calls them. Only the approved ones: a permission an
  // update newly asks for is held by nobody, owners included, until an owner approves the update in Modules.
  // The Roles grid's group a module's rows sit in: "Module: To-do".
  permissionGroup(manifest) {
    return `${word('module', { cap: true })}: ${this.shownName(manifest)}`;
  }

  permissionList() {
    return this.enabledAll().flatMap(({ manifest, entry }) => manifest.permissions.filter((p) => (entry.approved?.permissions || []).includes(p.key)).map((p) => ({
      key: `module.${manifest.id}.${p.key}`,
      label: p.label,
      group: this.permissionGroup(manifest),
      // A library's permissions, a shared page's `share` and booking pages' `booking` are never on for guests (their routes refuse them whatever Roles says).
      defaults: (manifest.library && LIBRARY_PERMISSIONS.includes(p.key)) || (manifest.share && p.key === 'share') || (manifest.booking && p.key === 'booking') ? { ...permissionDefaults(p.default, p.key === manifest.access?.read), guest: false } : permissionDefaults(p.default, p.key === manifest.access?.read),
    })));
  }

  // A file of the active version of an enabled module, as an absolute path, or null.
  resolveFile(id, version, rel) {
    const found = this.enabled(id);
    if (!found || found.entry.version !== version) return null;
    if (typeof rel !== 'string' || rel.includes('\0') || rel.split('/').includes('..')) return null;
    const root = this.versionDir(id, version);
    const full = path.join(root, rel);
    if (!full.startsWith(root + path.sep)) return null;
    try {
      return fs.statSync(full).isFile() ? full : null;
    } catch {
      return null;
    }
  }

  // What the active version asks for that an admin hasn't approved yet.
  pendingFor(entry, manifest) {
    const approved = entry.approved || { permissions: [], hooks: [], refs: [], events: [], actions: [] };
    return {
      permissions: manifest.permissions.filter((p) => !approved.permissions.includes(p.key)).map((p) => p.key),
      hooks: HOOKS.filter((h) => manifest.hooks[h] && !approved.hooks.includes(h)),
      refs: manifest.refs.consumes.filter((c) => !(approved.refs || []).includes(c)),
      events: manifest.events.subscribes.filter((c) => !(approved.events || []).includes(c)),
      actions: manifest.actions.uses.filter((c) => !(approved.actions || []).includes(c)),
    };
  }

  hasPending(pending) {
    return pending.permissions.length > 0 || pending.hooks.length > 0 || pending.refs.length > 0 || pending.events.length > 0 || pending.actions.length > 0;
  }

  view(id) {
    const entry = this.registry.modules[id];
    if (!entry) return null;
    const manifest = this.manifestOf(id, entry.version);
    if (!manifest) return null;
    const pending = this.pendingFor(entry, manifest);
    const { outdated, ...shown } = manifest;
    const display = this.displayOf(id);
    return {
      ...shown,
      // `name` and `icon` stay the manifest's own; `displayName`/`displayIcon` are what this environment calls it and
      // shows it as (the owner's, else the template's), null for none; `ownDisplayName`/`ownDisplayIcon` the owner's alone.
      displayName: display.name,
      displayIcon: display.icon,
      // What it is on a phone: full, view, add or desktop (desktop when it declares nothing).
      phoneMode: phoneModeOf(manifest),
      ownDisplayName: display.ownName,
      ownDisplayIcon: display.ownIcon,
      // What the environment's template gives it, whether or not the owner's own is set over it (null for none).
      templateDisplayName: display.templateName,
      templateDisplayIcon: display.templateIcon,
      // An outdated module is off (it can't run) and says why: `outdated` for its card, `outdatedWhy` naming the
      // old name its module.json uses. The registry keeps the admin's own choice, so an update that fixes it
      // runs again as it was.
      enabled: Boolean(this.enabled(id)),
      outdated: outdated ? fill(OUTDATED_TEXT) : null,
      outdatedWhy: outdated || null,
      // What it requires that is installed but needs an update from its author first (not in `missing`, since turning it
      // on would not help).
      needsUpdate: this.needsUpdateFor(manifest),
      // No longer live settings: kept so an older page still reads them, fixed (the stored values are ignored).
      allSpaces: true,
      spaces: [],
      versions: [...entry.versions].sort(compareVersions).reverse(),
      // The installed versions whose manifest uses an old name: kept, but never run or rolled back to.
      outdatedVersions: [...entry.versions].sort(compareVersions).reverse().filter((v) => this.manifestOf(id, v)?.outdated),
      // What this needs that is not on (module ids), and the enabled modules that need this one.
      missing: this.missingFor(manifest),
      dependents: this.dependentsOf(id),
      needsApproval: this.hasPending(pending),
      source: entry.source || 'upload',
      runMode: this.runModeOf(entry),
      runModeChosen: entry.runMode === 'page' || entry.runMode === 'sandbox',
      riskAcceptedAt: entry.riskAcceptedAt || null,
      // What the module check advised about this version (server/module-check.js), uploaded modules only.
      findings: entry.source === 'bundled' ? [] : ((entry.findings && entry.findings[entry.version]) || []),
      pending,
      installedAt: entry.installedAt,
      updatedAt: entry.updatedAt,
    };
  }

  // --- where a module is on (plan-template-modules.md, decision 3) ----
  // The one check for "is this module on in this space": a module is on in a space when it is enabled for the environment
  // (with what it requires running, as enabled() reads it).
  // That is the one gate: the template a space reads names and sets up modules, it never decides which are on. A space cannot
  // turn a module off on its own. A module that is off keeps its data. The stored `allSpaces` and `spaces` stay on the
  // entry, unread.
  onInSpace(entry, manifest, spaceId) {
    if (!entry || !manifest || !entry.enabled || manifest.outdated) return false;
    return (manifest.requires || []).every((r) => this.enabled(r) !== null);
  }

  // The same, by id, on its active version.
  isOnIn(id, spaceId) {
    if (typeof id !== 'string' || !Object.hasOwn(this.registry.modules, id)) return false;
    const entry = this.registry.modules[id];
    return entry ? this.onInSpace(entry, this.manifestOf(id, entry.version), spaceId) : false;
  }

  // The enabled modules that list `id` in their `requires`.
  dependentsOf(id) {
    const out = [];
    for (const [other, e] of Object.entries(this.registry.modules)) {
      if (other === id || !this.enabled(other)) continue;
      const m = this.manifestOf(other, e.version);
      if (m && (m.requires || []).includes(id)) out.push(other);
    }
    return out;
  }

  // What a manifest needs that is not there: other modules from `requires` that are not on. AI is the AI Assistant
  // module's: a module that needs it says `requires: ["assistant"]`.
  missingFor(manifest) {
    const waiting = this.needsUpdateFor(manifest);
    return (manifest.requires || []).filter((r) => !waiting.includes(r) && !this.enabled(r));
  }

  // A missing id's name for a message: the module's own.
  missingName(r) {
    return this.registry.modules[r] ? this.shownName(this.manifestOf(r, this.registry.modules[r].version)) : r;
  }

  list() {
    const shown = (m) => m.displayName || m.name;
    return Object.keys(this.registry.modules).map((id) => this.view(id)).filter(Boolean).sort((a, b) => shown(a).localeCompare(shown(b)));
  }

  // Where a module runs. A module that ships with the app is the server's own code and runs in the page;
  // an uploaded one runs in a sandboxed frame, unless an admin chose otherwise for it and accepted what
  // that means (see update). `sandbox`: a frame that can reach only what the SDK lets it. `page`: in
  // the page in a container of its own, with the page's own power.
  runModeOf(entry) {
    if (entry.runMode === 'page' || entry.runMode === 'sandbox') return entry.runMode;
    return entry.source === 'bundled' ? 'page' : 'sandbox';
  }

  // What installing this zip over the installed module would newly ask for, without installing anything: { manifest,
  // pending } (pending as pendingFor answers it, or null when the module is not installed). Refuses as install would.
  async preview(buffer) {
    const files = stripWrapperFolder(await readZip(buffer));
    const manifestFile = files.get('module.json');
    if (!manifestFile) throw new ModuleError('module.json is missing from the zip');
    const manifest = cleanManifest(JSON.parse(manifestFile.toString('utf8')), files);
    const entry = this.registry.modules[manifest.id];
    return { manifest, pending: entry ? this.pendingFor(entry, manifest) : null };
  }

  async install(buffer, { source = 'upload' } = {}) {
    if (!buffer || !buffer.length) throw new ModuleError('choose a zip file to install');
    if (buffer.length > LIMITS.zipBytes) throw new ModuleError(`the zip is larger than ${LIMITS.zipBytes / MB} MB`);
    const files = stripWrapperFolder(await readZip(buffer));
    const manifestFile = files.get('module.json');
    if (!manifestFile) throw new ModuleError('module.json is missing from the zip');
    let raw;
    try {
      raw = JSON.parse(manifestFile.toString('utf8'));
    } catch {
      throw new ModuleError("module.json isn't valid JSON");
    }
    // The one module check (server/module-check.js; plan-agent-server-actions.md, section 9) decides what refuses the install
    // (a `refuse` finding: the first one's sentence, with every finding in the error) and what is kept with the version (the
    // `advise` findings). Required here and not at the top: the check itself reads this file's cleanManifest.
    const { checkModule, keptFindings } = require('./module-check');
    // A bundled install leaves out the checks that only advise (`advise: false`): it keeps and shows none of their findings, and
    // reading every built page for them was most of the time a template took to apply (GitHub #1343). A refused one is checked
    // again in full, so the refusal carries every finding as an upload's does.
    const bundledCheck = { via: 'bundled', ownCode: true };
    let checked = checkModule(files, source === 'bundled' ? { ...bundledCheck, advise: false } : { via: 'upload' });
    if (checked.refused) {
      if (source === 'bundled') checked = checkModule(files, bundledCheck);
      const refusal = new ModuleError(checked.refused);
      refusal.findings = checked.findings;
      throw refusal;
    }
    const manifest = checked.manifest;
    const existing = this.registry.modules[manifest.id];
    if (existing) {
      const newest = [...existing.versions].sort(compareVersions).pop();
      if (compareVersions(manifest.version, newest) <= 0) {
        throw new ModuleError(`${this.shownName(manifest)} ${newest} is already installed; upload a newer version, or use Roll back for an older one`);
      }
    }

    // Unpack next to the final spot, then move into place in one step.
    const finalDir = this.versionDir(manifest.id, manifest.version);
    const staging = path.join(this.dir, `.staging-${process.pid}-${Date.now()}`);
    try {
      for (const [name, data] of files) {
        const target = path.join(staging, name);
        if (!target.startsWith(staging + path.sep)) throw new ModuleError(`bad file name: ${name}`);
        writePrivate(target, data, { inPlace: true }); // staging is thrown away on any failure, so no temp file is needed
      }
      makePrivateDir(path.dirname(finalDir));
      fs.rmSync(finalDir, { recursive: true, force: true });
      fs.renameSync(staging, finalDir);
    } finally {
      fs.rmSync(staging, { recursive: true, force: true });
    }

    const now = new Date().toISOString();
    const entry = existing || {
      id: manifest.id, versions: [], enabled: false, allSpaces: false, spaces: [], approved: { permissions: [], hooks: [], refs: [], events: [], actions: [] }, installedAt: now,
    };
    entry.versions.push(manifest.version);
    entry.version = manifest.version;
    entry.updatedAt = now;
    entry.source = source; // 'bundled' (shipped with this deployment) or 'upload'
    // A new version replaces what the admin approved to run on the server (plan-agent-server-actions.md, section 8): its library is
    // approved again, or it does not run.
    delete entry.serverRun;
    // An update keeps the module as it was: on stays on, with exactly what was approved before (entry.approved is not
    // touched). Anything the new version newly asks for is not granted until an owner approves it in Modules (view's
    // needsApproval and pending; update() with enabled: true approves it), so an update never widens access on its own.
    this.registry.modules[manifest.id] = entry;
    // The advise findings stay with the version, for an uploaded module only (a bundled module is held by the repository's own
    // checks, and its card shows none).
    if (source !== 'bundled') entry.findings = { ...(entry.findings || {}), [manifest.version]: keptFindings(checked.findings) };
    this.manifests.delete(`${manifest.id}@${manifest.version}`);
    this.filled.clear();
    this.prune(entry);
    this.save();
    const view = this.view(manifest.id);
    return view;
  }

  // Keep only the newest few versions for rollback (never the active one).
  prune(entry) {
    const sorted = [...entry.versions].sort(compareVersions).reverse();
    for (const v of sorted.slice(LIMITS.keepVersions)) {
      if (v === entry.version) continue;
      fs.rmSync(this.versionDir(entry.id, v), { recursive: true, force: true });
      entry.versions = entry.versions.filter((x) => x !== v);
      if (entry.findings) delete entry.findings[v];
    }
  }

  get(id) {
    const entry = this.registry.modules[id];
    if (!entry) throw new ModuleError(`no such ${word('module')}`, 404);
    return entry;
  }

  // enabled: turning a module on records that the admin approved what its
  // active version asks for. (allSpaces / spaces are ignored: an enabled module is on in every space.)
  // Everything is checked into a draft first and applied only once all of it is accepted: a refused update
  // changes nothing, not this module and not the ones that need it (GitHub #17).
  update(id, patch, { spaceExists = () => true } = {}) {
    const entry = this.get(id);
    const manifest = this.manifestOf(id, entry.version);
    const draft = {}; // the fields of this entry to set
    let switchOff = []; // the modules that need this one, to turn off with it
    if (patch.enabled !== undefined) {
      if (patch.enabled) {
        if (manifest.outdated) throw new ModuleError(`${this.shownName(manifest)} was built for an older version of ${productName()} and needs an update from its author.`, 409);
        const waiting = this.needsUpdateFor(manifest);
        if (waiting.length) throw new ModuleError(`${this.shownName(manifest)} needs ${waiting.map((r) => this.missingName(r)).join(' and ')}, which ${waiting.length === 1 ? 'needs an update from its author' : 'need an update from their authors'}.`, 409);
        const missing = this.missingFor(manifest);
        if (missing.length) throw new ModuleError(`${this.shownName(manifest)} needs ${missing.map((r) => this.missingName(r)).join(' and ')} installed and turned on first`);
        // One enabled module per keyed path: another one already there means naming it, not silently taking over.
        if (manifest.surfaces.keyed) {
          const holder = this.keyedFor(manifest.surfaces.keyed.path);
          if (holder && holder.manifest.id !== id) throw new ModuleError(`"${manifest.surfaces.keyed.path}" is already claimed by ${this.shownName(holder.manifest)}`);
        }
      } else {
        // Turning off a module others need: those go off with it, but only when the caller said so (`force`).
        const needing = this.dependentsOf(id);
        if (needing.length && patch.force !== true) throw new ModuleError(`${needing.map((r) => this.shownName(this.manifestOf(r, this.registry.modules[r].version))).join(' and ')} needs ${this.shownName(manifest)}; turn ${needing.length === 1 ? 'it' : 'them'} off too?`);
        switchOff = needing;
      }
      draft.enabled = Boolean(patch.enabled);
      if (draft.enabled) {
        draft.approved = { permissions: manifest.permissions.map((p) => p.key), hooks: HOOKS.filter((h) => manifest.hooks[h]), refs: [...manifest.refs.consumes], events: [...manifest.events.subscribes], actions: [...manifest.actions.uses] };
      }
    }
    // Running in the page gives a module the page's own power, so for an uploaded module the admin has to
    // say they understand (`acceptRisk`); one that ships with the app already does. Sandboxed is always allowed.
    if (patch.runMode !== undefined) {
      if (patch.runMode === 'sandbox') {
        if (manifest.surfaces.keyed) throw new ModuleError(`this ${word('module')} has a keyed page, so it must run in the page, not a frame`);
        draft.runMode = 'sandbox';
      } else if (patch.runMode === 'page') {
        if (entry.source !== 'bundled' && patch.acceptRisk !== true) throw new ModuleError(`running ${word('module', { a: true })} in the page means accepting the risk`);
        draft.runMode = 'page';
        if (entry.source !== 'bundled') draft.riskAcceptedAt = new Date().toISOString();
      } else {
        throw new ModuleError('runMode must be "page" or "sandbox"');
      }
    }
    // `allSpaces` and `spaces` are accepted and ignored: an enabled module is on in every space (older pages and scripts
    // still send them). The stored values are left as they are.
    // All accepted: apply at once.
    for (const r of switchOff) this.registry.modules[r].enabled = false;
    Object.assign(entry, draft);
    // Turned off, it loses the admin's approval to run on the server, and so does each module turned off with it.
    if (draft.enabled === false) for (const e of [entry, ...switchOff.map((r) => this.registry.modules[r])]) delete e.serverRun;
    this.save();
    return this.view(id);
  }

  rollback(id, version) {
    const entry = this.get(id);
    if (!entry.versions.includes(version) || version === entry.version) throw new ModuleError('that version is not available');
    if (this.manifestOf(id, version)?.outdated) throw new ModuleError(`${this.shownName(this.manifestOf(id, version))} ${version} was built for an older version of ${productName()}, so it can't be rolled back to.`, 409);
    // As an update: on stays on with what was approved before; anything newly asked for waits for an owner (see install). The
    // admin's approval to run it on the server goes: the version rolled back to is approved again, or it does not run.
    entry.version = version;
    delete entry.serverRun;
    entry.updatedAt = new Date().toISOString();
    this.save();
    return this.view(id);
  }

  // --- running an uploaded module's actions on the server (plan-agent-server-actions.md, section 8) -----------------------
  // The library its server actions would run from, read now from the installed copy of its active version: { js, files,
  // declared, sha256 } (server/module-build.js serverLibraryOf), or null for a module that ships with the server, one whose
  // version declares no actions.server, or one whose library can't be read.
  serverLibrary(id) {
    const entry = this.registry.modules[id];
    if (!entry || entry.source === 'bundled') return null;
    const manifest = this.manifestOf(id, entry.version);
    if (!manifest || !manifest.actions || typeof manifest.actions.server !== 'string') return null;
    try {
      return serverLibraryOf(this.versionDir(id, entry.version), manifest);
    } catch {
      return null;
    }
  }

  // The admin's approval of exactly this version and library, stored in the module's registry entry as serverRun: { version,
  // sha256, by, at }. `version` and `sha256` are what the admin looked at; both must be the installed version's now, so an
  // approval is never given to something the admin did not see. `by` is the approver's login. Checks of who may approve are the
  // route's (server/index.js).
  approveServerRun(id, { version, sha256, by }) {
    const entry = this.get(id);
    const name = this.shownName(this.manifestOf(id, entry.version) || { id, name: id });
    if (entry.source === 'bundled') throw new ModuleError(`${name} ships with the server, so its actions run there without an approval.`);
    const manifest = this.manifestOf(id, entry.version);
    if (!manifest || !manifest.actions || typeof manifest.actions.server !== 'string') throw new ModuleError(`${name} ${entry.version} has no actions that run on the server.`);
    if (typeof version !== 'string' || typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) throw new ModuleError('Send the version and the sha256 of the library you approve.');
    const lib = this.serverLibrary(id);
    if (!lib) throw new ModuleError(`${name} ${entry.version}'s library for the server can't be read, so it can't be approved.`, 409);
    if (version !== entry.version || sha256 !== lib.sha256) throw new ModuleError('This version changed since you looked at it; look at it again.', 409);
    entry.serverRun = { version, sha256, by: String(by || '').slice(0, 120), at: new Date().toISOString() };
    this.save();
    return entry.serverRun;
  }

  // Takes the approval back. Nothing happens when there is none.
  withdrawServerRun(id) {
    const entry = this.get(id);
    if (entry.serverRun) {
      delete entry.serverRun;
      this.save();
    }
  }

  // Whether the stored approval is of the active version and this very library (`sha256`, hashed from the text about to run).
  serverRunApproved(id, sha256) {
    const entry = this.registry.modules[id];
    const run = entry && entry.serverRun;
    return Boolean(run) && typeof run === 'object' && entry.source !== 'bundled' && run.version === entry.version
      && typeof run.sha256 === 'string' && typeof sha256 === 'string' && run.sha256 === sha256;
  }

  // The folders (inside modules/<id>/) the module's file settings name, across its installed versions.
  fileFolders(id) {
    const out = new Set();
    const entry = this.registry.modules[id];
    for (const v of (entry && entry.versions) || []) {
      const m = this.manifestOf(id, v);
      for (const d of (m && m.settings) || []) if ((d.type === 'file' || d.type === 'files') && d.folder) out.add(d.folder);
    }
    return out;
  }

  // Drops the modules installed from this deployment's bundled copy (source "bundled") that it no longer ships, as
  // `isShipped(id)` says: a module folded into another (Places into Maps) leaves nothing behind in Modules. Their data
  // files stay on the disk. An uploaded module is never touched, whatever its id. Returns the ids dropped.
  dropRetired(isShipped) {
    const gone = [];
    for (const [id, entry] of Object.entries(this.registry.modules)) {
      if (!entry || entry.source !== 'bundled' || isShipped(id)) continue;
      this.uninstall(id, { keepData: true });
      gone.push(id);
    }
    return gone;
  }

  uninstall(id, { keepData = true } = {}) {
    this.get(id);
    // What needed it goes off with it, including one kept from running only because this one was outdated.
    for (const [other, e] of Object.entries(this.registry.modules)) {
      if (other !== id && e.enabled && (this.manifestOf(other, e.version)?.requires || []).includes(id)) e.enabled = false;
    }
    const keep = this.fileFolders(id); // read while the versions are still there
    fs.rmSync(path.join(this.dir, id, 'versions'), { recursive: true, force: true });
    if (!keepData) {
      // Files an admin placed for the module (its `file` settings' folders) are never deleted here: they can be gigabytes and
      // are not the module's data. Everything else in its folder goes.
      const dir = path.join(this.dir, id);
      let names = [];
      try { names = fs.readdirSync(dir); } catch { /* nothing there */ }
      for (const n of names) if (!keep.has(n)) fs.rmSync(path.join(dir, n), { recursive: true, force: true });
      try { fs.rmdirSync(dir); } catch { /* not empty: it holds the admin's files */ }
    }
    delete this.registry.modules[id];
    for (const key of [...this.manifests.keys()]) if (key.startsWith(`${id}@`)) this.manifests.delete(key);
    this.filled.clear();
    this.save();
  }
}

module.exports = { phoneModeOf, ModuleManager, ModuleError, cleanWeather, fillWeatherAdapters, cleanLive, fillManifest, manifestTexts, cleanManifest, cleanCommands, TINTS, cleanStorage, oldNameIn, OUTDATED, permissionDefaults, pendingWidensNothing, hookGranted, PERMISSION_KEY_RE, readZip, compareVersions, LIMITS };
