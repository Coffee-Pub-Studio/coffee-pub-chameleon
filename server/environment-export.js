'use strict';

// An owner's copy of their environment (GET /api/environment/export). Built from allow-lists: a field or a file is in
// the copy only when it is named below, so anything added later stays out until someone decides it may go in
// (tools/check-environment-export.mjs fails on a field or file that is on neither list). The host admin's backup
// (POST /api/host/environments/:slug/backup) is not filtered: it stays complete.
//
// What the copy leaves out, and what a restore of it makes again:
//   app.json   secrets (session signing key and stream key: a restore always makes new ones), invites (sign-up links);
//              on each person passwordHash, linkToken (personal link), mfa (two-step secret, pending secret and
//              recovery-code hashes), externalCalendars (addresses sealed with a key the copy does not carry) and
//              calendarFeed (their calendar address), also per space, and firstPassword (a new owner's first-password
//              link: the hash of a one-time token and its end), agreed (what they agreed to and when: everyone
//              is asked again after a restore of the copy) and github (their linked GitHub account: only ever theirs to
//              see, so it is linked again after a restore); on each space guestToken (guest link: a new one
//              is made when asked for); settings.publishedCalendarFeed (the published calendar's address).
//   modules/assistant/ai.json   the AI setting; the key is not kept in it (it is the AI Assistant's sealed secret, in
//              modules/secrets.json, which is never copied), and a `key` field a file carries anyway is dropped, so the AI
//              service has to be given its key again.
//   modules/notifications.json  the host's notices about a friend or a missed call (MEMBER_NOTICES): who asked, befriended or called whom
//   mail.json, mail-queue.json  the environment's mail account and the notice emails waiting (the password is in modules/secrets.json)
//   files      everything not on FILE_RULES: among them secrets.key (the key a single install sealed with), pre-names/
//              (copies of the data from before the Names migration, which hold the same secrets), agreements.json
//              (guests' agreements: the host's backup carries them, never an owner's copy), access.json (requests to enter
//              a space, by people and guests, and a guest's approvals: the same), tokens.json (agents' tokens and sign-in connections:
//              a restore of the copy leaves every agent without one), oauth-clients.json (the apps registered for sign-in), agent-log/ (what agents did) and server-log/ (the server log), agent-records.json and
//              modules/<id>/trash/agent/ (agents' asks and the undo records of their changes, and what those hold: a restore starts with none), chat-private.json and
//              ai-threads.moved.json (other people's private chat), each person's own module data, held clears and
//              uploads (modules/<id>/data/person-<key>.json, modules/<id>/trash/person-<key>.json,
//              modules/<id>/uploads/person-<key>/...: private to that person), a library module's share links
//              (modules/<id>/library/*.shares.json), a module's shared pages and their links (modules/<id>/shared-pages/),
//              each person's booking pages and the bookings made on them (modules/<id>/booking-pages/, modules/<id>/bookings/),
//              and half-written files (*.tmp, *.part, names starting with a dot).
//              A left-out file is never in the copy, even where a rule above would allow it.
// The zip's layout is otherwise the backup's, so the host console's restore reads it the same way.

const path = require('path');
const { DEFAULT_SETTINGS } = require('./store');
const { cleanStored } = require('./welcome-note');
const { HOST_SOURCE } = require('./module-hooks');
const { ENVIRONMENT_COPY_DIR, LEGACY_ENVIRONMENT_RECORD } = require('./migrate-names');

const APP_FILE = 'app.json';
const AI_FILE = 'modules/assistant/ai.json';
const LAYOUTS_FILE = 'layouts.json';
const NOTICES_FILE = 'modules/notifications.json';

// --- app.json ------------------------------------------------------------------------------------------------------

// The top level of app.json that goes in the copy, and what is left out.
const APP_FIELDS = ['version', 'migrations', 'template', 'templateHistory', 'templates', 'settings', 'users', 'spaces', 'asides'];
// `friends`: who is friends with whom and who blocked whom is theirs alone, never an owner's to read.
const APP_LEFT_OUT = ['secrets', 'invites', 'friends'];
// A person (Store#sanitizeUser). `demo` marks a demo person (server/demo-loader.js): kept, so a demo load in the copy may
// give them new passwords.
// `agent` and `off` mark an agent account and whether it is turned off
// (plan-agent-access.md), `kind` a set-up agent (plan-admin-agent.md), `onBehalfOf` the
// person an ordinary one belongs to (plan-agent-owners.md), `madeBy` who made a set-up agent (its name says so), `offByOwner` that an owner turned it off, `limits` a
// set-up agent's own numbers and `agentLimits` those of a person's agents (plan-agent-limits.md), `agentsOff` that an owner's Off stops a person connecting any: kept, its token is not (tokens.json).
// `email`, `emailConfirmed`, and `notices`: kept, like the rest of the account (plan-added-notices.md, "Small choices").
// `used`: whether an agent has ever made a call; the app that signed in as it (`client`) and its own connector address (`address`) are left out, as oauth-clients.json is.
// `born` is left out: a birth date is only ever its person's to read, and everyone is asked again. `ageClosed`, an account closed for being
// under 13, is kept (it holds no date), so a restore does not open it (plan-minors.md, step 1).
// `pinnedSpaces` is left out: personal state, like visits.json and a person's last place (plan-left-nav-cards.md, "Pinning a project").
const USER_FIELDS = ['key', 'login', 'displayName', 'role', 'hostAdmin', 'images', 'spaces', 'player', 'callPrefs', 'themeMode', 'theme', 'colorGrid', 'colorRecent', 'demo', 'agent', 'kind', 'onBehalfOf', 'madeBy', 'off', 'offByOwner', 'used', 'limits', 'agentLimits', 'agentsOff', 'email', 'emailConfirmed', 'notices', 'ageClosed', 'askBorn', 'createdAt'];
const USER_LEFT_OUT = ['passwordHash', 'linkToken', 'mfa', 'signOut', 'externalCalendars', 'calendarFeed', 'firstPassword', 'agreed', 'born', 'welcomeSeen', 'getStarted', 'welcomeSpaces', 'github', 'pinnedSpaces', 'client', 'address'];
// A person's own record for one space (user.spaces[<space id>]).
const USER_SPACE_FIELDS = ['images', 'useDefaultImages', 'level', 'leftVisitor', 'flags', 'joined'];
const USER_SPACE_LEFT_OUT = ['calendarFeed'];
// A space (Store#sanitizeSpace). `madeBy`: the set-up agent that made it, until an owner chose Keep (plan-admin-agent.md).
const SPACE_FIELDS = ['id', 'name', 'description', 'members', 'createdAt', 'madeBy', 'ownerMade', 'profile', 'link', 'linkIcon', 'tone', 'allowGuests', 'entry', 'requestAccess', 'joinAs', 'closed', 'welcomeNote', 'welcomeShow', 'welcomeEvery', 'tabs', 'tabsFrom', 'aiOff', 'agentsOff', 'aiSees', 'publishCalendar', 'guestsSeeHidden', 'call', 'opensOn', 'phases', 'phaseDone', 'phaseSet', 'phasesOff', 'phasesGone', 'budget', 'template', 'starterDone'];
const SPACE_LEFT_OUT = ['guestToken', 'guestLinkByOwner'];
// An aside (Store#sanitizeAside).
const ASIDE_FIELDS = ['id', 'members', 'origin', 'private', 'createdAt'];
// The settings: every default one, the once-only flags load() sets, and those stored only while set.
const SETTINGS_FIELDS = [
  ...Object.keys(DEFAULT_SETTINGS),
  'builtinThemesSeeded', 'homeIconChoiceSeeded', 'builtinListsSeeded',
  'words', 'spaceDefaults', 'otherCalendars',
];
const SETTINGS_LEFT_OUT = ['publishedCalendarFeed'];

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
// A deep copy of the named fields of `obj` that are there.
function pick(obj, fields) {
  const out = {};
  for (const f of fields) if (Object.prototype.hasOwnProperty.call(obj, f) && obj[f] !== undefined) out[f] = structuredClone(obj[f]);
  return out;
}
const pickEach = (list, fields, each = (x) => x) => (Array.isArray(list) ? list.filter(isObject).map((x) => each(pick(x, fields), x)) : []);

// app.json for the copy, from the live data (Store#data). The live data is never changed.
function exportApp(data) {
  const src = isObject(data) ? data : {};
  const app = pick(src, APP_FIELDS.filter((f) => !['settings', 'users', 'spaces', 'asides'].includes(f)));
  app.settings = pick(isObject(src.settings) ? src.settings : {}, SETTINGS_FIELDS);
  app.users = pickEach(src.users, USER_FIELDS, (user, raw) => {
    if (isObject(raw.spaces)) {
      user.spaces = {};
      for (const [id, own] of Object.entries(raw.spaces)) if (isObject(own)) user.spaces[id] = pick(own, USER_SPACE_FIELDS);
    }
    return user;
  });
  app.spaces = pickEach(src.spaces, SPACE_FIELDS);
  app.asides = pickEach(src.asides, ASIDE_FIELDS);
  return app;
}

// The fields of app.json data on neither list above, by where they are ("users[]: newField"): what the checks fail on, so a
// field added to the store is classified here before anyone relies on the copy.
function unclassifiedFields(data) {
  const src = isObject(data) ? data : {};
  const objects = (list) => (Array.isArray(list) ? list.filter(isObject) : []);
  const levels = [
    ['app.json', [src], APP_FIELDS, APP_LEFT_OUT],
    ['settings', objects([src.settings]), SETTINGS_FIELDS, SETTINGS_LEFT_OUT],
    ['users[]', objects(src.users), USER_FIELDS, USER_LEFT_OUT],
    ['users[].spaces{}', objects(src.users).flatMap((u) => (isObject(u.spaces) ? objects(Object.values(u.spaces)) : [])), USER_SPACE_FIELDS, USER_SPACE_LEFT_OUT],
    ['spaces[]', objects(src.spaces), SPACE_FIELDS, SPACE_LEFT_OUT],
    ['asides[]', objects(src.asides), ASIDE_FIELDS, []],
  ];
  const out = [];
  for (const [level, list, allowed, leftOut] of levels) {
    for (const o of list) for (const k of Object.keys(o)) if (!allowed.includes(k) && !leftOut.includes(k)) out.push(`${level}: ${k}`);
  }
  return [...new Set(out)];
}

// --- modules/assistant/ai.json -------------------------------------------------------------------------------------------------------

// The AI setting for the copy: the same settings without any `key`. A file that cannot be read is left out.
function exportAi(buffer) {
  let ai;
  try { ai = JSON.parse(Buffer.from(buffer).toString('utf8')); } catch { return null; }
  if (!isObject(ai)) return null;
  delete ai.key;
  return ai;
}

// --- layouts.json ----------------------------------------------------------------------------------------------------

// layouts.json for the copy: the same file without each person's last layout (`last`, plan-workspaces.md decision 20) and
// their choice to remember it (`remember`, plan-settings-cleanup.md decision 13). Both are personal state, so they stay with the
// environment that kept them and do not travel in an owner's copy. A file that is not JSON in the shape of the layouts file is passed on as it is.
function exportLayouts(buffer) {
  let file;
  try { file = JSON.parse(Buffer.from(buffer).toString('utf8')); } catch { return buffer; }
  if (!isObject(file) || !isObject(file.spaces)) return buffer;
  for (const entry of Object.values(file.spaces)) if (isObject(entry)) { delete entry.last; delete entry.remember; }
  return Buffer.from(`${JSON.stringify(file, null, 2)}\n`);
}

// --- modules/notifications.json ------------------------------------------------------------------------------------------

// The bells for the copy: without the host's notices that say who asked, befriended or called whom, which like `friends` are
// theirs alone. A file that cannot be read is left out.
const MEMBER_NOTICES = ['friend', 'missed'];
function exportNotices(buffer) {
  let bells;
  try { bells = JSON.parse(Buffer.from(buffer).toString('utf8')); } catch { return null; }
  if (!isObject(bells)) return null;
  const kept = (n) => !(n?.module === HOST_SOURCE && MEMBER_NOTICES.includes(n.about?.kind));
  return Object.fromEntries(Object.entries(bells).map(([key, list]) => [key, Array.isArray(list) ? list.filter(kept) : []]).filter(([, list]) => list.length));
}

// --- files ---------------------------------------------------------------------------------------------------------

const MODULE_ID = '[a-z][a-z0-9-]{1,31}';
const SPACE_ID = '[a-z0-9]{4,16}';
// The files an environment's folder holds that go in the copy, by their path in it. app.json and the AI setting are made
// above. `declared`: a module's own folders for the files an owner places (its manifest's file settings).
const FILE_RULES = [
  /^(chat|layouts|attention|facts|tags)\.json$/,
  // The comment threads, one file per space (server/comments.js): the space's shared discussion, so it travels with its data.
  new RegExp(`^comments/space-${SPACE_ID}\\.json$`),
  /^modules\/assistant\/ai-usage\.json$/,
  /^modules\/assistant\/ai-log\.jsonl$/,
  /^images\/.+$/,
  /^modules\/(registry|settings|activity|announced|links|schedules|notifications|bus)\.json$/,
  new RegExp(`^modules/${MODULE_ID}/(data|trash)/[^/]+\\.json$`),
  new RegExp(`^modules/${MODULE_ID}/(uploads|versions)/.+$`),
  new RegExp(`^modules/${MODULE_ID}/library/space-${SPACE_ID}\\.json$`),
  new RegExp(`^modules/${MODULE_ID}/geocode\\.json$`),
];
// Never in the copy, whatever a rule says: a half-written file, or one the server keeps out of sight.
const half = (name) => name.split('/').some((part) => part.startsWith('.')) || /\.(tmp|part)$/.test(name);
// What the server may keep in an environment's folder that is deliberately left out (the guard check's other list).
const FILE_LEFT_OUT = [
  /^secrets\.key$/,
  /^modules\/secrets\.json$/, // the sealed values of modules' `secret` settings (server/module-secrets.js): never in an owner's copy
  new RegExp(`^${ENVIRONMENT_COPY_DIR}/`),
  /^chat-private\.json$/,
  /^agreements(\.unreadable-\d+)?\.json$/, // guests' agreements (server/agreements.js): the host's backup only
  /^access(\.unreadable-\d+)?\.json$/, // access requests and the grants a guest holds (server/access-requests.js): the host's backup only
  /^ai-threads(\.moved)?\.json$/,
  /^tokens\.json$/, // agents' tokens (server/tokens.js, their hashes): never in an owner's copy, so a restore of one leaves agents without a token
  /^oauth-clients\.json$/, // the apps registered for sign-in (server/oauth.js): with tokens.json, the host's backup only
  /^agent-log\//, // what agents did (server/agent-log.js, a folder of day files): the host's backup only
  /^server-log\//, // the server log (server/server-log.js, a folder of day files): the host's backup only
  /^agent-records(\.unreadable-\d+)?\.json$/, // agents' asks and undo records (server/agent-records.js): the host's backup only
  new RegExp(`^modules/${MODULE_ID}/trash/agent/`), // what agents' changes held for an Undo (server/module-holds.js): with agent-records.json
  (name) => name === LEGACY_ENVIRONMENT_RECORD, // the older name of app.json: only app.json speaks for the environment
  /^mail(-queue)?\.json$/, // the environment's mail account (server/mail-settings.js) and the notice emails waiting (server/notice-mail.js): the host's backup only
  /^tmp\//,
  /^workspaces\.json$/, // each person's own workspaces and arrangements (server/workspaces.js): personal state, the host's backup only
  /^visits\.json$/, // when each person last saw Home and entered each space (server/visits.js, Today): personal state, the host's backup only
  new RegExp(`^modules/${MODULE_ID}/library/[^/]+\\.shares\\.json$`),
  new RegExp(`^modules/${MODULE_ID}/shared-pages/`), // a module's shared pages and their links (server/page-share.js): left out as a library's links are
  new RegExp(`^modules/${MODULE_ID}/(booking-pages|bookings)/`), // a person's booking pages and the visitors' details (server/booking.js): the host's backup only
  // Each person's own module data, held clears and uploads: private to that person, so not the owner's to carry.
  new RegExp(`^modules/${MODULE_ID}/(data|trash)/person-[^/]+$`),
  new RegExp(`^modules/${MODULE_ID}/uploads/person-[^/]+/.+$`),
];

// Whether a file of the folder goes in the copy. `declared(id)`: the folders module <id> declares for its files.
function fileAllowed(name, declared = () => []) {
  if (half(name) || name.includes('\\') || name.split('/').some((p) => p === '' || p === '..')) return false;
  if (fileLeftOut(name)) return false;
  if (FILE_RULES.some((rule) => rule.test(name))) return true;
  const m = new RegExp(`^modules/(${MODULE_ID})/([a-z0-9][a-z0-9-]{0,31})/.+$`).exec(name);
  return Boolean(m && declared(m[1]).includes(m[2]));
}
const fileLeftOut = (name) => half(name) || FILE_LEFT_OUT.some((rule) => (typeof rule === 'function' ? rule(name) : rule.test(name)));

// The entries of an owner's copy, from the folder's files ([name, Buffer], as walkFiles gives them) and the live
// app.json data. `declared` as for fileAllowed.
function exportEntries(files, appData, { declared } = {}) {
  const out = [];
  for (const [name, data] of files) {
    if (name === APP_FILE) continue;
    if (name === AI_FILE) {
      const ai = exportAi(data);
      if (ai) out.push([name, Buffer.from(`${JSON.stringify(ai, null, 2)}\n`)]);
      continue;
    }
    if (name === NOTICES_FILE) {
      const bells = exportNotices(data);
      if (bells) out.push([name, Buffer.from(JSON.stringify(bells))]);
      continue;
    }
    if (name === LAYOUTS_FILE && fileAllowed(name, declared)) { out.push([name, exportLayouts(data)]); continue; }
    if (fileAllowed(name, declared)) out.push([name, data]);
  }
  out.unshift([APP_FILE, Buffer.from(`${JSON.stringify(exportApp(appData), null, 2)}\n`)]);
  return out;
}

// --- a restore ------------------------------------------------------------------------------------------------------

// The files of a zip being restored (POST /api/host/environments/:slug/restore), with the session and stream keys taken
// out of the environment's record (app.json, or its older name), so the restored environment always makes new ones:
// nobody chooses them by writing a zip, and everyone signs in again. A restore is hosted only, and a hosted environment's
// only admin is the host admin's stand-in (hostAdmin: true), so every other record with role `admin` (a single install's
// admin, or a hand-made one) is restored as an `owner`, as moving a single install into a host does (ownersFromServerAdmin
// in index.js). A record that is not JSON is left as it is (the restore refuses it before this).
// `backup`: the zip is the host's own backup (kept complete, with what people agreed to). Otherwise it is taken as an
// owner's copy, which never carries agreements: any `agreed` on a person and any agreements.json is dropped, so nobody
// is let in on an agreement a zip says they made; any `born` the same, so nobody is let in on an age it says they have. `friends` the same: a zip cannot make two people friends or lift a block.
function restoreEntries(files, { backup = false } = {}) {
  // An owner's copy never carries the sealed values of modules' `secret` settings (modules/secrets.json): a zip written by hand
  // cannot plant one, and they were never made with this host's key anyway. Nor agents' tokens (tokens.json) or their log
  // (agent-log/, which sets the day's counts), nor the server log (server-log/: a copy cannot plant lines an owner or the host admin reads), nor agents' asks and undo records (agent-records.json) and what they hold (modules/<id>/trash/agent/): a hand-made copy
  // could otherwise plant a token it chose, spend a limit, or plant an ask or an undo an owner never saw made. Nor the mail account
  // (mail.json) or the notice emails waiting (mail-queue.json): a copy cannot choose who the environment's emails are sent from, or queue one.
  // Names are compared as a case-insensitive folder, or one that reads "\" as "/", would store them; a name with a NUL in it
  // names no file anywhere and is dropped.
  const kept = backup ? files : files.filter(([name]) => { const n = path.posix.normalize(String(name).replace(/\\/g, '/')).replace(/^\/+/, '').toLowerCase(); return !n.includes('\u0000') && !/^(agreements|access|agent-records|mail|mail-queue)(\.unreadable-\d+)?\.json$/.test(n) && !/^modules\/[^/]+\/trash\/agent\//.test(n) && n !== 'modules/secrets.json' && !/^(tokens\.json|oauth-clients\.json|agent-log|server-log)(\/|$)/.test(n); });
  return kept.map(([name, data]) => {
    const where = path.posix.normalize(name);
    if (where !== APP_FILE && where !== LEGACY_ENVIRONMENT_RECORD) return [name, data];
    let app;
    try { app = JSON.parse(Buffer.from(data).toString('utf8')); } catch { return [name, data]; }
    if (!isObject(app)) return [name, data];
    const admins = Array.isArray(app.users) ? app.users.filter((u) => isObject(u) && u.role === 'admin' && !u.hostAdmin) : [];
    const friends = !backup && 'friends' in app;
    const agreed = !backup && Array.isArray(app.users) && app.users.some((u) => isObject(u) && ('agreed' in u || 'born' in u));
    // The welcome note is text a person reads, so a copy's is cleaned as a saved one is (a hand-made zip cannot plant markup).
    const note = isObject(app.settings) && 'welcomeNote' in app.settings;
    if (!('secrets' in app) && !admins.length && !agreed && !friends && !note) return [name, data];
    delete app.secrets;
    if (friends) delete app.friends;
    if (note) app.settings.welcomeNote = cleanStored(app.settings.welcomeNote);
    for (const u of admins) u.role = 'owner';
    if (!backup && Array.isArray(app.users)) for (const u of app.users) if (isObject(u)) { delete u.agreed; delete u.born; }
    return [name, Buffer.from(`${JSON.stringify(app, null, 2)}\n`)];
  });
}

module.exports = {
  exportEntries, restoreEntries, exportApp, exportAi, exportLayouts, exportNotices, fileAllowed, fileLeftOut, unclassifiedFields,
  APP_FIELDS, APP_LEFT_OUT, USER_FIELDS, USER_LEFT_OUT, USER_SPACE_FIELDS, USER_SPACE_LEFT_OUT,
  SPACE_FIELDS, SPACE_LEFT_OUT, ASIDE_FIELDS, SETTINGS_FIELDS, SETTINGS_LEFT_OUT,
};
