'use strict';

// Users, spaces, settings and images live in DATA_DIR (a Docker volume in production):
//   app.json             users, spaces, settings, secrets
//   images/<key>/<slot>  one image per user slot (player, character, talking, muted...)
//   images/site/<name>   the server icon and the sign-in background
//   images/spaces/<id>    a space's picture
//   layouts.json         saved layouts, shared per space and each person's own (server/layouts.js)
//   workspaces.json      each person's own workspaces per space and their arrangements (server/workspaces.js)
// Everything is loaded once and written back whole; a group's worth of users
// does not need a database.

const fs = require('fs');
const { writePrivate, makePrivateDir } = require('./private-files');
const path = require('path');
const { storageLine, STORAGE_SAY } = require('./server-log');
const crypto = require('crypto');
const words = require('./words');
const { newSignOut, hasFactor } = require('./auth');
const { shortProductName } = require('./product-name');
const { Layouts, cleanTabs, tabsOf, isSavedLayoutId } = require('./layouts');
const { isDeclaredShape } = require('./module-workspaces');
const { Workspaces } = require('./workspaces');
const { DESTINATIONS } = require('./destinations');
const { LEGACY_ENVIRONMENT_RECORD } = require('./migrate-names');
const { DEFAULT_REACTION_LIST, DEFAULT_ICON_LIST } = require('./default-lists');
const { deepFreeze } = require('./deep-freeze');
const { workspaceFingerprint, FINGERPRINT_RE } = require('./fingerprint');
// A workspace's id as a space's `opensOn` keeps it, or the word "dashboard" (plan-project-dashboard.md, "What a project opens with").
const OPENS_ON_RE = /^[a-z][a-z0-9-]{0,63}$/;
// The phase timeline rule, the one copy the pages use too (plan-one-bar.md, step 1).
const phaseRule = require('../public/phases.js');
const phaseMeasure = require('./phase-measure.js'); // the Done switches (plan-templates-redesign.md, step 6)
const phaseSets = require('./phase-set'); // a set of phases and its measure, a template's or a space's own (plan-space-phases.md)
const aiPolicy = require('./ai-policy');
const { applyCallPatch, resolveCall } = require('./call-settings');
const { cleanAgreed, hasAgreed } = require('./agreements');
const { cleanDay, neverAsked } = require('./age');
const { Friends, cleanFriends } = require('./friends'); // friends, requests and blocks (plan-members.md)
const welcomeNoteLib = require('./welcome-note');
const { cleanGetStarted } = require('./get-started');
const { pickedColor, tonesOf } = require('./tints');
const { endsWithGuestMark, endsWithAgentMark, hasPersonsAgentMark, endsWithSetupMark, hasCarriedWords, nameSkeleton, stripHidden } = require('./guest-door');
const { AGENT_ONLY_PERMISSIONS, AGENT_BUILT_IN, AGENT_DEFAULTS, SETUP_BUILT_IN, SETUP_DEFAULTS } = require('./agent-routes');
const { cleanAgentLimits } = require('./agent-log');
const { cleanAddress: cleanEmailAddress } = require('./mail');

// Whether a stored account was closed for being under 13 (server/age.js).
const closedForAge = (u) => typeof u.ageClosed === 'string' && !Number.isNaN(Date.parse(u.ageClosed));

// Image slots. Participant: what the video box shows when the camera is
// off, plus optional overlays drawn on top while they talk, are muted, are
// aside, or are in a Private Conversation. Character: an optional base
// image plus the same set of overlays for the character box.
// Participant box: offline, online (the camera-off picture), talking,
// muted, aside, private. Character box: characterOffline, character
// (online), talking, muted, characterAside, characterPrivate.
// 'profile' is the player's own photo (header, call tiles, profile page); the
// rest are the admin-set OBS pictures for the Participant and Character boxes.
// The slot keys themselves stay the old "player*" names underneath -- OBS
// scenes and view links already reference them -- only their label changed.
const PARTICIPANT_SLOTS = ['playerOffline', 'player', 'playerTalking', 'playerMuted', 'playerAside', 'playerPrivate'];
const CHARACTER_SLOTS = ['characterOffline', 'character', 'talking', 'muted', 'characterAside', 'characterPrivate'];
// 'background' is a player's own chosen still image behind their camera in
// the call itself (an alternative to blur) -- unrelated to the OBS
// Participant/Character boxes above, but self-service the same way 'profile' is.
const SLOTS = ['profile', 'background', ...PARTICIPANT_SLOTS, ...CHARACTER_SLOTS];
// A space's profile decides which of the two image groups above are even
// offered for it, on a member's per-space section and (eventually) in
// Studio's publish UI: Roleplaying wants both, the other two just one.
const SPACE_PROFILES = ['roleplaying', 'participants', 'characters'];
// A space's budget target (plan-space-story-strip.md, decision 5; #216; plan-budget-module.md, decision 7):
// { amount?, currency? } with at least one of them: a positive amount of at most 12 digits before the point, rounded to
// cents, and a three-letter currency code (absent: the currency the module reporting the money uses). A currency alone
// is a space that chose its currency with no target amount. budgetOf() keeps a stored one or answers null;
// budgetProblem() is the sentence refusing a sent one, or null when it is good. An `amount` that is sent but is not a
// good number (null included: Set up sends that for an entry it cannot read) is refused, never read as "no amount", so
// a bad entry never deletes a stored target.
const BUDGET_MAX = 1e12;
function budgetOf(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const amount = Math.round(Number(v.amount) * 100) / 100;
  const amountOk = typeof v.amount === 'number' && Number.isFinite(amount) && amount > 0 && amount < BUDGET_MAX;
  const code = typeof v.currency === 'string' ? v.currency.trim().toUpperCase() : '';
  const codeOk = /^[A-Z]{3}$/.test(code);
  if (amountOk) return codeOk ? { amount, currency: code } : { amount };
  return codeOk ? { currency: code } : null;
}
const sentBudgetPart = (x) => x !== undefined && x !== null && x !== '';
function budgetProblem(v, settingsCurrency) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return 'The budget needs an amount or a currency, or nothing to clear it.';
  const hasCurrency = sentBudgetPart(v.currency);
  if (v.amount === undefined && !hasCurrency) return 'The budget needs an amount or a currency, or nothing to clear it.';
  if (v.amount !== undefined) {
    if (typeof v.amount !== 'number' || !Number.isFinite(v.amount) || Math.round(v.amount * 100) <= 0) return 'The budget must be an amount above zero.';
    if (Math.round(v.amount * 100) / 100 >= BUDGET_MAX) return 'The budget can be at most 12 digits.';
  }
  if (hasCurrency) {
    const code = typeof v.currency === 'string' ? v.currency.trim().toUpperCase() : '';
    if (!/^[A-Z]{3}$/.test(code)) return 'The budget\'s currency is a three-letter code, such as USD.';
    if (!CURRENCIES.has(code) && code !== String(settingsCurrency || '').toUpperCase()) return `${code} is not a currency this server knows. Choose one from the list, such as USD.`;
  }
  return null;
}
// A space's optional "launch" link (their VTT, wiki, playlist, whatever) --
// shown as a button next to Join and in the in-call toolbar. The icon is
// picked from the admin's Font Awesome list (Theme tab), stored as that
// icon's id, so a bad value can't render nothing.
const DEFAULT_SPACE_LINK_ICON = 'link';
const DEFAULT_HOME_ICON = 'couch';
// A module's display name (settings.moduleNames), at most this long.
const MODULE_NAME_MAX = 40;
// What is wrong with a display name (tidied: its whitespace collapsed), in one sentence, or null. The owner's and a
// template's alike (server/templates.js).
function displayNameProblem(name) {
  if (/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(name)) return "A display name can't hold control or text-direction characters.";
  if (/[<>]/.test(name)) return 'A display name is plain text, without < or >.';
  if (name.length > MODULE_NAME_MAX) return `A display name can be at most ${MODULE_NAME_MAX} characters.`;
  return null;
}
// The template record in app.json (plan-environment-templates.md, "Recording"), or null when there is none or it is
// not one.
// `switchedAt` marks a template an owner or the host switched to (the switching addendum): its once-only part is an
// offer, applied only as confirmed, never on its own at the next build the way a template picked at creation is.
// `appliedVersion`: the template's version when its once-only part was applied (templates grow, addendum 2), or null.
function cleanTemplateRecord(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !/^[a-z][a-z0-9-]{0,31}$/.test(raw.id)) return null;
  const skipped = Array.isArray(raw.skipped) ? raw.skipped.filter((x) => x && typeof x.id === 'string').map((x) => ({ id: x.id.slice(0, 40), why: String(x.why ?? '').slice(0, 300) })) : [];
  return {
    id: raw.id,
    appliedAt: typeof raw.appliedAt === 'string' ? raw.appliedAt : null,
    ...(Number.isInteger(raw.appliedVersion) && raw.appliedVersion >= 0 ? { appliedVersion: raw.appliedVersion } : {}),
    ...(typeof raw.switchedAt === 'string' ? { switchedAt: raw.switchedAt } : {}),
    // A fingerprint of each once-only part as it was when last applied or passed over (addendum 2), so an update offers
    // only what the template changed since.
    ...(raw.applied && typeof raw.applied === 'object' ? { applied: Object.fromEntries(Object.entries(raw.applied).filter(([k, v]) => /^[a-zA-Z]{1,20}$/.test(k) && typeof v === 'string' && v.length <= 64)) } : {}),
    skipped,
  };
}
// The last switches of template (the switching addendum): [{ from, to, at, by }], `from`/`to` a template id or null
// for none, `by` the owner's key or 'host'. Kept to the last TEMPLATE_HISTORY_MAX; for support and the console only.
const TEMPLATE_HISTORY_MAX = 20;
const templateIdOrNull = (v) => (typeof v === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(v) ? v : null);
function cleanTemplateHistory(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((x) => x && typeof x === 'object' && typeof x.at === 'string')
    .map((x) => ({ from: templateIdOrNull(x.from), to: templateIdOrNull(x.to), at: x.at, by: typeof x.by === 'string' ? x.by.slice(0, 40) : null }))
    .slice(-TEMPLATE_HISTORY_MAX);
}
const SPACE_PROFILE_SLOTS = {
  roleplaying: [...PARTICIPANT_SLOTS, ...CHARACTER_SLOTS],
  participants: PARTICIPANT_SLOTS,
  characters: CHARACTER_SLOTS,
};
// Where the name plate sits on the Participant box. bottom-full spans the
// whole width, flush with the bottom edge (no side margin, unlike the rest).
const PLATE_LAYOUTS = ['upper-left', 'upper-right', 'lower-left', 'lower-right', 'bottom-center', 'bottom-full'];
// How the plate's text is cased, independent of however it was actually
// typed as a display name.
const PLATE_TEXT_CASES = ['default', 'upper', 'lower', 'sentence'];
// Pre-0.3 names, accepted on the way in and on image routes.
const LEGACY_SLOTS = { novideo: 'player', normal: 'character' };
const DEFAULT_BORDER_COLOR = '#6fae6b';
// An account's role (plan-names, "Roles", decision 7): `owner` runs the environment, `member` is everyone else with
// an account, and `admin` is the server's admin: on a hosted server the host admin's stand-in account inside an
// environment (hostAdmin: true, see signInWithPassword in signin.js), on a single-environment install the account
// ADMIN_LOGIN and ADMIN_PASSWORD make (see buildEnvironment). A guest has no account, and a moderator is a per-space
// grant (below), so neither is an account's role. Only owner and member can be given to an account by hand; admin
// comes only from the host or the server's start (setServerAdmin), and an admin's role, login and password are not
// changed here. An environment may have no owner.
const ROLES = ['admin', 'owner', 'member'];
const ASSIGNABLE_ROLES = ['owner', 'member'];
// Who has every right in the environment: its owners, and the admin.
const OWNER_RIGHTS = ['owner', 'admin'];
const hasOwnerRights = (user) => Boolean(user) && OWNER_RIGHTS.includes(user.role);
// An account's level in one space (user.spaces[spaceId].level; documentation/plans/plan-space-roles.md): a moderator has the
// whole Moderator column (Manage > Roles) over the member's there, a visitor the Visitor column alone. Absent reads as member.
const SPACE_LEVELS = ['moderator', 'member', 'visitor'];
// What a space's "New people join as" (space.joinAs) may be: never moderator, which only an owner gives one person.
const JOIN_LEVELS = ['member', 'visitor'];
// Marks a visitor's set of rights (spacePermissions), and that of a visitor's agent: whoever reads the set can tell that it
// never writes in a module, one that names no write permission included. A symbol, so it is no row and never leaves as JSON.
const VISITOR = Symbol('visitor');
// An agent account (documentation/plans/plan-agent-access.md): a member that is not a person and can never sign in. What it
// can't be (an owner, the admin, a moderator) or have (a password, a personal link, two-step sign-in) is refused with this.
const AGENT_CANT_BE = "An agent can't be that.";
const AGENT_CLIENT = /^[A-Za-z0-9_-]{8,64}$/; // an app's client id (server/tokens.js, CLIENT_RE)
const AGENT_ADDRESS = /^[a-z2-9]{6}$/; // the id of an agent's own connector address (server/oauth.js)
// The five roles (Settings > Roles): no custom roles yet. Owner always has
// every permission and can't be edited; the other four are a grid of
// on/off per permission, defaults below. The last group are enforced by
// the server (kick/mute/invite, asides and private calls); the in-call ones
// are enforced by the page itself, since chat, reactions and screen share
// travel peer to peer through LiveKit with no server hop to check.
const ROLE_PERMISSIONS = [
  { key: 'conference', label: 'See and join the conference', group: '{Modules}' },
  { key: 'chatRead', label: 'Open and read the chat', group: '{Modules}' },
  { key: 'chat', label: 'Send chat messages', group: 'In the {Space}' },
  { key: 'sendPictures', label: 'Send pictures in chat', group: 'In the {Space}' },
  { key: 'react', label: 'Use reactions', group: 'In the {Space}' },
  { key: 'shareScreen', label: 'Share their screen', group: 'In the {Space}' },
  // Comments on a module's content (plan-comments.md, decision 3; server/comments.js), with the module's read right there.
  { key: 'comment', label: 'Comment on what they can see', group: 'In the {Space}' },
  { key: 'privateCall', label: 'Start a private conversation', group: '{Asides}' },
  { key: 'startAside', label: 'Step aside with someone (recorded)', group: '{Asides}' },
  { key: 'canMute', label: 'Mute other people', group: 'Moderation' },
  { key: 'canKick', label: 'Kick other people', group: 'Moderation' },
  { key: 'canInvite', label: "Manage {a space}'s {guest} link", group: 'Moderation' },
  { key: 'manageTags', label: "Rename, recolour and delete {a space}'s tags", group: 'Moderation' },
  { key: 'manageComments', label: "Delete other people's comments", group: 'Moderation' },
  { key: 'useAi', label: 'Use AI (needs an AI service set up)', group: 'AI' },
  { key: 'image_profile', label: 'Profile photo', group: 'Images' },
  { key: 'image_background', label: 'Call background', group: 'Images' },
  { key: 'image_playerOffline', label: 'Participant: Offline', group: 'Images' },
  { key: 'image_player', label: 'Participant: Online', group: 'Images' },
  { key: 'image_playerTalking', label: 'Participant: Talking', group: 'Images' },
  { key: 'image_playerMuted', label: 'Participant: Muted', group: 'Images' },
  { key: 'image_playerAside', label: 'Participant: {Aside}', group: 'Images' },
  { key: 'image_playerPrivate', label: 'Participant: Private', group: 'Images' },
  { key: 'image_characterOffline', label: 'Character: Offline', group: 'Images' },
  { key: 'image_character', label: 'Character: Online', group: 'Images' },
  { key: 'image_talking', label: 'Character: Talking', group: 'Images' },
  { key: 'image_muted', label: 'Character: Muted', group: 'Images' },
  { key: 'image_characterAside', label: 'Character: {Aside}', group: 'Images' },
  { key: 'image_characterPrivate', label: 'Character: Private', group: 'Images' },
];
deepFreeze(ROLE_PERMISSIONS);
// Images: everyone but an owner starts with just the profile photo and the
// call background; the OBS pictures are the owner's until a role is given them.
const IMAGE_KEYS = ROLE_PERMISSIONS.filter((p) => p.group === 'Images').map((p) => p.key);
const imageDefaults = (own) => Object.fromEntries(IMAGE_KEYS.map((k) => [k, own && (k === 'image_profile' || k === 'image_background')]));
const EDITABLE_ROLES = ['moderator', 'member', 'visitor', 'guest'];
const ROLE_DEFAULTS = {
  moderator: { ...Object.fromEntries(ROLE_PERMISSIONS.map((p) => [p.key, true])), useAi: true, ...imageDefaults(true) },
  member: { conference: true, chatRead: true, chat: true, sendPictures: true, react: true, shareScreen: true, privateCall: true, startAside: false, canMute: false, canKick: false, canInvite: false, manageTags: false, comment: true, manageComments: false, useAi: true, ...imageDefaults(true) },
  // A visitor reads, posts text in Chat, joins the call and comments (plan-space-roles.md, decision 11), and nothing else.
  visitor: { conference: true, chatRead: true, chat: true, sendPictures: false, react: true, shareScreen: false, privateCall: false, startAside: false, canMute: false, canKick: false, canInvite: false, manageTags: false, comment: true, manageComments: false, useAi: false, ...imageDefaults(true) },
  guest: { conference: true, chatRead: true, chat: true, sendPictures: true, react: true, shareScreen: true, privateCall: false, startAside: false, canMute: false, canKick: false, canInvite: false, manageTags: false, comment: false, manageComments: false, useAi: false, ...imageDefaults(false) },
};
deepFreeze(ROLE_DEFAULTS);
// What a person's account keeps of each space's welcome note, `{ <space id>: { v, n } }`: `v` the version of the text they last
// read (welcomeNoteLib.version), `n` how many visits were counted for "every few visits". Either may be missing.
const SEEN_SPACES_MAX = 2000;
const VISITS_MAX = 1000000;
function cleanWelcomeSpaces(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [id, rec] of Object.entries(raw)) {
    if (!/^[a-z0-9]{4,16}$/.test(id) || !rec || typeof rec !== 'object') continue;
    const v = typeof rec.v === 'string' && /^[0-9a-f]{12}$/.test(rec.v) ? rec.v : null;
    const n = Number.isInteger(rec.n) && rec.n > 0 ? Math.min(rec.n, VISITS_MAX) : 0;
    if (v || n) out[id] = { ...(v ? { v } : {}), ...(n ? { n } : {}) };
  }
  const keys = Object.keys(out);
  for (const k of keys.slice(0, Math.max(0, keys.length - SEEN_SPACES_MAX))) delete out[k];
  return out;
}

// The level a stored space record gives, or null for a member's. A record written before levels were stored has the old
// moderator tick instead: it reads as that level, so nobody who moderates loses it, and the next save keeps only `level`.
function storedLevel(r) {
  if (SPACE_LEVELS.includes(r.level)) return r.level === 'member' ? null : r.level;
  return r.permissions?.moderator === true ? 'moderator' : null;
}
// The flags ticked or unticked for a person in one space, { <flag key>: boolean }, or null for none. Whether the space's template
// declares a key is not asked here: one it does not is kept, and shown again when a template that does is back (Store#personFlags).
const FLAG_KEY_RE = /^[a-z][a-z0-9_]{0,23}$/;
function cleanFlags(raw) {
  if (!isPlainObject(raw)) return null;
  const kept = Object.entries(raw).filter(([k, on]) => FLAG_KEY_RE.test(k) && typeof on === 'boolean');
  return kept.length ? Object.fromEntries(kept) : null;
}
// A user's own second factor (documentation/plans/plan-mfa.md), or null. `secret` and `pending.secret` are
// already encrypted by the time they reach here -- this only checks the shape, never the plaintext, which
// this class never sees. A pending-only enrolment (no confirmed secret yet, `start` called but not `enable`)
// is a real, legitimate on-disk state, kept as its own thing rather than folded into "no factor at all".
function sanitizeMfa(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const hasSecret = typeof raw.secret === 'string' && raw.secret;
  const pending = raw.pending && typeof raw.pending === 'object' && typeof raw.pending.secret === 'string' && typeof raw.pending.startedAt === 'string'
    ? { secret: raw.pending.secret, startedAt: raw.pending.startedAt }
    : null;
  if (!hasSecret && !pending) return null;
  return {
    secret: hasSecret ? raw.secret : null,
    enrolledAt: typeof raw.enrolledAt === 'string' ? raw.enrolledAt : null,
    recovery: Array.isArray(raw.recovery) ? raw.recovery.filter((h) => typeof h === 'string') : [],
    version: Number.isFinite(raw.version) ? raw.version : 0,
    lastStep: Number.isFinite(raw.lastStep) ? raw.lastStep : null,
    pending,
  };
}
// The old policy, a four-way string (documentation/plans/plan-mfa.md, before "Regaining access" was redesigned
// around the switches), becomes a plain boolean: 'everyone' meant mandatory for everyone, so that is the only
// case that carries forward as true; 'owners' (mandatory for admins only) has no boolean equivalent and reads
// as false, same as 'optional' and 'off' always did (the old 'off' is now the server's own ENABLE_MFA instead,
// not a per-environment setting at all). Read once, on load; the old key is dropped from what comes back, so
// the very next save leaves it out of the file for good.
function migrateMfaSettings(raw) {
  const settings = raw && typeof raw === 'object' ? raw : {};
  const { mfa, ...rest } = settings;
  if (typeof rest.mfaRequired !== 'boolean') rest.mfaRequired = mfa === 'everyone';
  return rest;
}
const IMAGE_TYPES = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
// The environment's own icon for light mode ("icon") and for dark mode ("icon-dark"), and the sign-in background.
const SITE_IMAGES = ['icon', 'icon-dark', 'background'];
// The id of the space every environment was once made with (documentation/plans/plan-lobby-retire.md): an ordinary space now, and
// none is made any more. Only the one-time write that shows an old one (showOldLobby) asks for it.
const LOBBY = 'lobby';
// The longest a space's name is kept; a template's starter space names are held to the same (server/templates.js).
const SPACE_NAME_MAX = 40;
const MODULE_ID_SHAPE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
// A template's id (server/templates.js ID_RE): the only shape a space's `template` may have.
const TEMPLATE_ID_RE = /^[a-z][a-z0-9-]{0,31}$/;

// A user's own mic/camera processing settings -- everything in the call
// settings popover except which physical device to use (that's per-machine,
// stays in the browser's own localStorage) so they follow the account
// wherever it signs in, not just the browser that last set them.
const QUALITY_OPTIONS = [360, 540, 720, 1080];
// Screen share quality: capture size and frames per second (public/space.js SCREEN_QUALITIES holds what each one asks for).
const SCREEN_QUALITY_OPTIONS = ['720p5', '720p15', '1080p15', '1080p30'];
const BACKGROUND_MODES = ['none', 'blur', 'image'];
// "Mod+KeyD" style strings (see public/hotkeys.js): Mod is Cmd on a Mac,
// Ctrl elsewhere, same as Google Meet's own mute/camera shortcuts.
const HOTKEY_RE = /^(?:(?:Mod|Ctrl|Meta|Alt|Shift)\+){0,4}[A-Za-z0-9]{1,20}$/;
const DEFAULT_CALL_PREFS = {
  gain: 100, gate: 0, noise: true, echo: true, agc: true, ptt: false,
  quality: 720, screenQuality: '1080p15', mirror: true, background: 'none', masterVolume: 100,
  pttKey: 'Space', muteKey: 'Mod+KeyD', camKey: 'Mod+KeyE',
};
deepFreeze(DEFAULT_CALL_PREFS);

// The languages the interface comes in (a setting; only English so far).
const LANGUAGES = ['en'];
// The currencies the server setting accepts: the ISO 4217 codes Node's own Intl knows (the page lists the same ones).
const CURRENCIES = new Set(typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('currency') : []);
// The environment name a never-renamed install still has: a sentinel from before the name was configurable, kept as it
// was so a stored one is still recognised; environmentFor() in server/index.js replaces it once, on start.
const UNNAMED_ENVIRONMENT = 'Coffee Pub Tavern';
const DEFAULT_SETTINGS = {
  environmentName: UNNAMED_ENVIRONMENT, // a sentinel for a never-renamed install; environmentFor() replaces it once, on start
  // null: the owner hasn't chosen one, so the template's shows, else DEFAULT_HOME_ICON (Store#homeIcon). Stored only
  // when the owner picks one.
  homeIcon: null,
  loginText: 'Your browser will ask for camera and microphone once. Nothing to install.',
  // Self-service sign-up at /register, off by default. A self-registered
  // account is a normal user, in no space until someone adds them, with no
  // password requirement beyond what they pick.
  allowRegistration: false,
  // The guest door (plan-access-bundle.md, step 4): guestEpoch is folded into every guest session's signature; raising it
  // ends them all. (The door's switch is the host's alone; there is no owner switch.)
  guestEpoch: 0,
  // Two-step sign-in policy (documentation/plans/plan-mfa.md): off by default (anyone may still enrol and is
  // then asked; this only makes it mandatory). Whether the feature is offered at all is the server's own
  // ENABLE_MFA, not a per-environment setting. Bites at the next sign-in, never an already-open session.
  mfaRequired: false,
  // Agents (plan-agent-access.md, decision 11): the owner's switch. Off by default; it does anything only while the server's
  // AGENT_TOKENS is on. Off, every agent token here answers 401 and no agent or token can be made.
  agents: false,
  // Set-up agents (plan-admin-agent.md, decision 7): the owner's switch for the set-up kind. Off by default; it does anything
  // only while the server's AGENT_SETUP (and AGENT_TOKENS) is on. Off, every set-up agent's token here answers 401 and no
  // set-up agent can be made.
  setupAgents: false,
  // Call features, on by default -- an admin can turn any of these off
  // server-wide. maxQuality caps the "Quality" picker (see QUALITY_OPTIONS)
  // rather than adding a new tier of its own.
  maxQuality: 720,
  allowScreenShare: true,
  allowAsides: true,
  allowPrivate: true,
  // The Members page (plan-members.md, decision 6): whether it lists everyone here. Off, a person sees only the people of their
  // spaces, their friends and those who asked them.
  showEveryone: true,
  allowReactions: true,
  // The video and voice conference. Off, nobody (an admin included) has the "See and join the conference" permission, so joins carry
  // no media and the space page shows no conference; chat, presence and the modules carry on.
  conferenceEnabled: true,
  // Each destination's top-bar switch (showCalendar, showMap, showTodo ...) is named by DESTINATIONS (server/destinations.js)
  // and starts off, until an owner turns it on (or a template does, as Travel's does when an environment is made from it):
  // plan-calendar-destination.md decision 12, plan-map-destination.md decision 17 (shown only while a map file is set, too),
  // plan-todo-list.md decision 5 (To-do's is off in every template).
  ...Object.fromEntries(DESTINATIONS.filter((d) => d.setting).map((d) => [d.setting, false])),
  // The welcome note (GitHub #870): null until the owner writes one, then { text, updatedAt, by } (server/welcome-note.js).
  welcomeNote: null,
  // Calendar feeds (plan-google-calendar.md, decision 4): whether people may make a private address that shares the
  // events they can read with their own calendar app. Off by default; off, every address answers 404 without being
  // deleted.
  calendarFeeds: false,
  // The environment's published calendar (plan-space-calendars.md, decision 8): one address with every space's events,
  // for anyone an owner gives it to. Off by default. (settings.otherCalendars is deliberately not here: absent, it reads
  // as calendarFeeds; see otherCalendarsOn.)
  publishedCalendar: false,
  // Booking pages (plan-booking-pages.md, "Who may publish"): whether people given the Calendar's `booking` permission
  // (owners and the admin always) may publish pages strangers book times on. Off by default; off, every booking page and
  // every visitor's link answers as ended, and nothing is deleted.
  bookingPages: false,
  // Language, time and money: how the server and every module show them. The clock is 12-hour by default; the
  // currency is the one amounts are shown in unless a trip says otherwise; only English is available so far.
  language: 'en',
  clock: '12',
  currency: 'USD',
  // Saved color themes (see /theme.css and the :root comment in style.css)
  // -- each one a light and a dark set of the same seven colors, named and
  // kept around so an admin can switch back without re-picking them.
  // activeThemeId null means the product's own theme, the built-in default (see
  // DEFAULT_THEME): dark, it is style.css's own palette byte for byte,
  // rather than round-tripping the same colors back through an extra
  // stylesheet. The three in BUILTIN_THEMES ship pre-made -- an admin can
  // edit or delete either exactly like one of their own. themeMode picks
  // the light or the dark set of whichever theme is live.
  themes: [],
  activeThemeId: null,
  // Whether an owner has saved the name, the home icon or the theme once (markLookSaved): Get started's own mark (server/get-started.js).
  lookSaved: false,
  themeMode: 'dark',
  // Overrides to ROLE_DEFAULTS per editable role -- only what an admin has
  // actually changed, so a permission added later starts at its default.
  roles: {},
  // Defaults for every player's video box; a user can override their own.
  border: true,
  borderColor: DEFAULT_BORDER_COLOR,
  borderWidth: 6, // px, drawn on the OBS view, talking and muted alike
  mutedBorder: true,
  mutedColor: '#b8503f',
  // Character box borders: off unless the admin wants them, same colours.
  charBorder: false,
  charBorderColor: DEFAULT_BORDER_COLOR,
  charMutedBorder: false,
  charMutedColor: '#b8503f',
  charBorderWidth: 6,
  plate: false, // the name plate is server-wide
  plateLayout: 'lower-left',
  plateColor: '#000000',
  plateTextColor: '#f1e6d8',
  plateFontSize: 16,
  plateOpacity: 60,
  plateTextCase: 'default',
  // Behind the Offline / Online picture in the player box: a colour (or
  // transparent). pictureScale is the conference's portrait size, a percentage
  // of the tile's height. The participant box uses the same number.
  pictureBackground: false,
  pictureColor: '#1a1410',
  pictureScale: 100,
  // Dim and tint the OBS view (view.js) renders for a Participant/Character
  // box whose person isn't actually "here" right now: offline entirely,
  // online but in a pulled-aside space while the stream is following someone
  // else (see activeRoom), or in a Private Conversation specifically (its
  // own separate set, since that one also forces the live video off
  // unconditionally -- see isPrivate in view.js -- and an admin may want it
  // to read differently on stream than an ordinary aside). Global, not
  // per-user -- this used to be an OBS filter on Studio's side, moved here
  // since that filter corrupted these sources' alpha transparency. Two
  // independent effects per state, each optional: Dim is a plain
  // brightness reduction (0 = untouched, 100 = black); Tint is a colour
  // overlay with its own opacity (0 = invisible regardless of colour, 100
  // = the colour solid). All 0 by default: nothing about how a stream
  // looks changes until an admin turns one of these on.
  offlineDim: 0,
  offlineTint: '#000000',
  offlineTintOpacity: 0,
  asideDim: 0,
  asideTint: '#000000',
  asideTintOpacity: 0,
  privateDim: 0,
  privateTint: '#000000',
  privateTintOpacity: 0,
  // The environment's whole icon list, { id, classes, label } in order (plan-templates-redesign.md, decision 12 as
  // corrected 2026-11-16): filled from server/default-lists.js once, when the store first loads (load(),
  // builtinListsSeeded), then its owner's to edit. store.allIcons() is these, then the template's additions.
  icons: [],
  // The environment's whole reaction tray, in order: id (also the data-channel payload), glyph (what's drawn), label (button
  // title/alt). Filled and owned as the icons are; the call's tray is lookOf(): these, then the template's additions.
  reactions: [],
};
deepFreeze(DEFAULT_SETTINGS); // every store copies it (load); none may change it

// A theme is a light and a dark set of colours, each keyed by the colour role it sets (public/sdk/system.css): the key IS the
// CSS custom property without its dashes, so `surface-page` sets `--surface-page`. Seven are required in a set:
const THEME_BASE = ['surface-page', 'surface-panel', 'edge-hairline', 'text-primary', 'text-muted', 'accent-fill', 'text-on-accent'];
// ... and a set may also set these. null means "Auto": the stylesheet derives it from the base colors (system.css), so a theme
// that never touches one keeps following its accent, background and so on. The four status fills are the bases of the status
// colours: the text on each and the colour used as text are picked from them at render (public/theme-colour.js). text-on-accent
// is kept while it reaches 4.5:1 on the accent fill; otherwise the pick replaces it (server/theme-css.js).
const THEME_OPTIONAL = [
  'surface-card', 'surface-bar-top', 'text-bar', 'surface-bar-brand', 'text-bar-brand', 'surface-bar-right', 'text-bar-right',
  'icon-default', 'icon-hover', 'accent-fill-hover', 'fill-secondary', 'text-on-secondary', 'fill-secondary-hover',
  'status-danger-fill', 'status-ok-fill', 'status-warn-fill', 'status-info-fill',
  // Surfaces a theme may set one by one (a theme that does not gets the formulas in system.css), and wash-ink: a neutral ink that
  // tints a chosen card or day, today and your own chat message in place of the accent (server/theme-css.js writes its quieter steps).
  'surface-field', 'surface-menu', 'surface-bar-nav', 'edge-field', 'wash-ink',
  'mf-surface-title', 'mf-surface-toolbar', 'mf-surface-row', 'mf-surface-row-hover',
  // A chat message's box (a step off the window until a theme sets it).
  'surface-message',
  // What a chosen thing is drawn with, apart from the accent that marks an action (public/sdk/system.css): the fill of a chosen segment or
  // day and the base of the tints under a chosen, hovered or pressed thing; the text on that fill; the ink chosen text is mixed from.
  'fill-chosen', 'text-on-chosen', 'ink-chosen',
  // The colour of the second word of the product's lockup (the brand's coral), the accent until a theme sets it. Large text only (24px and up).
  'ink-brand',
  // The ink every neutral wash (a hover, a press, a card's head band, a track) is mixed from: the text colour until a theme sets it.
  'ink-neutral',
  // The colour of the icons and links in the top bar (the bar text at 75% until a theme sets it).
  'icon-bar',
  // The eight tones modules and phases are tinted with (a module's colour, a phase's wash, the kind colours): what each is until a theme sets it.
  'tone-gold', 'tone-blue', 'tone-green', 'tone-teal', 'tone-purple', 'tone-red', 'tone-orange', 'tone-pink',
];
// Every theme has a light and a dark set of those colors (either may be
// missing; the other then shows in both modes), and the server's themeMode
// picks which one is live.
// The product's own theme is the built-in default ("Default" in the chooser, no stored theme), named by the product's short
// name. It is the Coffee Pub Studio's design system read into our roles: the studio's cream ground (--bg), band (--band), surface, line, ink, muted and teal, light and
// dark. Its dark set is the palette public/style.css's :root starts from (tools/check-theme.mjs holds the two equal).
// The studio has no status colours, so the four status fills stay on Auto. Where a studio colour fell short of our
// contrast rule it is adjusted by a stated rule, noted beside the value.
const DEFAULT_THEME = {
  get name() { return shortProductName(); },
  // Dark: navy ground (--bg), the studio's surface for panels, its line for edges, cream ink. The bars are the band, a step off the
  // ground; a card is a step lighter than its panel (--surface mixed 50% with --line). Teal is the accent: the primary buttons, a switch
  // that is on, the focus ring, links. What is chosen (a tab, a chip, a segment, a day) is a lighter navy with cream ink, not teal.
  // The seven base roles are also style.css's :root (tools/check-theme.mjs holds them equal).
  dark: {
    'surface-page': '#0e1a2b', 'surface-panel': '#182c47', 'edge-hairline': '#2a4162', 'text-primary': '#f4ecdd', 'text-muted': '#b9c3d3', 'accent-fill': '#5cc8cf', 'text-on-accent': '#0e1a2b',
    'surface-card': '#213655', 'surface-bar-top': '#13243b', 'surface-bar-nav': '#13243b',
    'wash-ink': '#4d6c99', 'fill-chosen': '#4d6c99', 'text-on-chosen': '#f4ecdd', 'ink-chosen': '#f4ecdd',
    'ink-brand': '#ff8264',
  },
  // Light: the studio's page. Cream ground (--bg); panels, cards, menus and fields white (--surface) on a tan hairline; the bars are the
  // ground itself (the studio's header is cream with a line), so the band tan stays for a deliberate band and the module title bars.
  // Teal (--accent) only on the primary buttons, a switch that is on, the focus ring and links. What is chosen is sand with navy ink:
  // fill-chosen is the --sand family deepened so that a 30% wash over white or cream reads as the studio's sand (#EEE0C6).
  // The field edge is --line2 with 30% ink mixed in (the least that reaches 3:1 on a white field; --line2 alone is 1.75:1).
  light: {
    'surface-page': '#fbf6ec', 'surface-panel': '#ffffff', 'edge-hairline': '#e2d3b3', 'text-primary': '#14243b', 'text-muted': '#475569', 'accent-fill': '#0b757e', 'text-on-accent': '#ffffff',
    'surface-card': '#ffffff', 'surface-field': '#ffffff', 'surface-menu': '#ffffff', 'edge-field': '#9a937e', 'icon-default': '#14243b', 'icon-bar': '#14243b',
    'fill-secondary': '#ffffff', 'fill-secondary-hover': '#f3e9d4',
    'wash-ink': '#cfae6c', 'fill-chosen': '#f3e9d4', 'text-on-chosen': '#14243b', 'ink-chosen': '#14243b',
    'ink-brand': '#e0553c',
    'mf-surface-title': '#f7f0e0', 'mf-surface-toolbar': '#fbf6ec', 'mf-surface-row': '#fbf6ec', 'mf-surface-row-hover': '#f3e9d4',
    'surface-message': '#ffffff',
    // The light pass: every wash is cream or sand, never grey, black or teal. The bars' side zones are the sand a step off the ground; a hover is
    // the studio's teal darkened (--accent-hover); a chosen segment is --sand itself; the neutral ink is the --sand family at full strength, so
    // 8% reads as cream, 14% as sand, 20% as --band; the eight tones are the studio's hues (sea, sand, coral, teal) deepened to read as text and icons (4.5:1 on white) and,
    // at the low strength modules and phases wash them, as soft tints (purple and pink, which the studio has none of, become taupe and coral); danger is --coral-text.
    'surface-bar-brand': '#f7f0e0', 'surface-bar-right': '#f7f0e0', 'accent-fill-hover': '#096870',
    'ink-neutral': '#c9962a',
    'status-danger-fill': '#b83a26', 'status-ok-fill': '#2e7d75', 'status-warn-fill': '#8b6c2c', 'status-info-fill': '#2f6f8f',
    'tone-gold': '#8b6c2c', 'tone-blue': '#2c6498', 'tone-green': '#2e7d75', 'tone-teal': '#0b7a84', 'tone-purple': '#7d6b4f', 'tone-red': '#b83a26', 'tone-orange': '#b8602a', 'tone-pink': '#b4614f',
  },
};
deepFreeze(DEFAULT_THEME);
// Shipped pre-made (see the seeding in load()), fixed ids so seeding is idempotent -- colors read straight off each real site's
// own computed styles (button/link accent, body text, page background), not eyeballed. Strong Coffee, the default before the
// product's own theme, is the first of them, as it was (its dark set is what public/style.css held).
const BUILTIN_THEMES = [
  {
    id: 'strong-coffee',
    name: 'Strong Coffee',
    dark: { 'surface-page': '#1a1410', 'surface-panel': '#241c16', 'edge-hairline': '#3b2e24', 'text-primary': '#f1e6d8', 'text-muted': '#a8998a', 'accent-fill': '#c8873a', 'text-on-accent': '#1a1206' },
    // Light is Cream (Thomas, 2026-10-31): a warm off-white of very low chroma, strong ink, the accent only on actions and markers.
    light: {
      'surface-page': '#eeede8', 'surface-panel': '#f7f6f2', 'edge-hairline': '#c9c7bf', 'text-primary': '#181714', 'text-muted': '#55534b', 'accent-fill': '#9a5518', 'text-on-accent': '#ffffff',
      'surface-card': '#fffffd', 'surface-bar-top': '#dad8d0', 'surface-field': '#ffffff', 'surface-menu': '#fffffd', 'surface-bar-nav': '#dad8d0', 'edge-field': '#8a877d', 'wash-ink': '#181714',
      'mf-surface-title': '#dad8d0', 'mf-surface-toolbar': '#e9e8e2', 'mf-surface-row': '#fffffd', 'mf-surface-row-hover': '#eeede7',
    },
  },
  {
    id: 'staying-blonde',
    name: 'Calming Teal',
    light: { 'surface-page': '#ffffff', 'surface-panel': '#f7f9fa', 'edge-hairline': '#e1e8e8', 'text-primary': '#333333', 'text-muted': '#767676', 'accent-fill': '#0dc9ca', 'text-on-accent': '#ffffff' },
    dark: { 'surface-page': '#111a1b', 'surface-panel': '#182325', 'edge-hairline': '#2a3b3d', 'text-primary': '#e4eeee', 'text-muted': '#8ea3a4', 'accent-fill': '#0dc9ca', 'text-on-accent': '#062021' },
  },
  {
    id: 'willhavebeen',
    name: 'Burnt Orange',
    light: { 'surface-page': '#ffffff', 'surface-panel': '#f7f7f7', 'edge-hairline': '#e0e0e0', 'text-primary': '#333333', 'text-muted': '#767676', 'accent-fill': '#e45628', 'text-on-accent': '#ffffff' },
    dark: { 'surface-page': '#1a1512', 'surface-panel': '#241d19', 'edge-hairline': '#3c302a', 'text-primary': '#eee8e3', 'text-muted': '#a69a91', 'accent-fill': '#e45628', 'text-on-accent': '#ffffff' },
  },
];
deepFreeze(BUILTIN_THEMES);

// One mode's colors: the seven required, the optional ones null on Auto.
function cleanThemeColors(c) {
  if (!c || typeof c !== 'object') return null;
  const base = Object.fromEntries(THEME_BASE.map((key) => [key, cleanColor(c[key])]));
  if (THEME_BASE.some((key) => !base[key])) return null;
  return { ...base, ...Object.fromEntries(THEME_OPTIONAL.map((key) => [key, cleanColor(c[key]) || null])) };
}

const cleanMode = (mode) => (mode === 'light' ? 'light' : 'dark');

function cleanWidth(value) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.max(1, Math.min(24, n)) : null;
}

// A theme's name or author as plain text: line breaks (U+2028 and U+2029 too) and tabs become spaces, every other
// control or format character (direction marks, zero-width ones) is dropped -- except the zero-width joiner between
// two characters, which holds a combined emoji together -- then trimmed and cut to `max` characters, counted by code
// point so an emoji is never cut in half. '' when nothing is left.
function cleanThemeText(value, max) {
  const tidy = (text) => text.replace(/(?<!\S)\u200d+|\u200d+(?!\S)/gu, '').replace(/\u200d{2,}/gu, '\u200d').trim();
  const plain = tidy(String(value ?? '').replace(/[\t\n\v\f\r\u2028\u2029]+/gu, ' ').replace(/(?!\u200d)[\p{Cc}\p{Cf}]/gu, ''));
  return tidy(Array.from(plain).slice(0, max).join(''));
}
// A theme's name, up to 40 characters, "Theme" when nothing is left.
function cleanThemeName(value) {
  return cleanThemeText(value, 40) || 'Theme';
}
// A theme's author: plain text up to 60 characters, or '' for none.
function cleanAuthor(value) {
  return typeof value === 'string' ? cleanThemeText(value, 60) : '';
}
// The most themes one environment keeps (Thomas's decision, 2026-09-25); an import past it is refused.
const THEME_ID = /^[a-z0-9-]{1,40}$/; // the shape of a theme id (a made one, or a shipped one)
const MAX_THEMES = 100;

// A person's colour grid (plan-colour-picker.md, "The person's colour grid"): a list of { color: '#rrggbb', opacity: 0..100 },
// at most MAX_COLOR_GRID, no two the same colour at the same opacity. Checked strictly, with nothing cleaned: lower-case hex
// only (the SDK cleans before it sends), a whole-number opacity, and each entry a plain object with exactly those two keys.
// Answers the sentence that refuses it, or null when it passes. A person's Recent colours (Thomas, 2026-11-22) are the same
// shape, newest first, at most MAX_COLOR_RECENT, checked the same way (colorRecentProblem).
const MAX_COLOR_GRID = 48;
const MAX_COLOR_RECENT = 8;
// A person's pinned projects (plan-left-nav-cards.md, "Pinning a project"): space ids, oldest pin first, at most MAX_PINNED.
const MAX_PINNED = 3;
const cleanPinned = (list) => {
  const out = [];
  if (Array.isArray(list)) for (const id of list) if (typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id) && !out.includes(id) && out.length < MAX_PINNED) out.push(id);
  return out;
};
const GRID_HEX = /^#[0-9a-f]{6}$/;
const isBareObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
function colorListProblem(list, max, tooMany) {
  if (!Array.isArray(list)) return 'Send the colours as a list, such as {"colors":[{"color":"#d62828","opacity":100}]}.';
  if (list.length > max) return tooMany;
  const seen = new Set();
  for (const entry of list) {
    const keys = isBareObject(entry) ? Object.keys(entry) : null;
    const ok = keys && keys.length === 2 && Object.hasOwn(entry, 'color') && Object.hasOwn(entry, 'opacity')
      && typeof entry.color === 'string' && GRID_HEX.test(entry.color)
      && Number.isInteger(entry.opacity) && entry.opacity >= 0 && entry.opacity <= 100;
    if (!ok) return 'Each colour is #rrggbb in lower case, with an opacity from 0 to 100.';
    const id = `${entry.color}/${entry.opacity}`;
    if (seen.has(id)) return 'That colour is in the list twice.';
    seen.add(id);
  }
  return null;
}
const colorGridProblem = (list) => colorListProblem(list, MAX_COLOR_GRID, `The grid holds at most ${MAX_COLOR_GRID} colours.`);
const colorRecentProblem = (list) => colorListProblem(list, MAX_COLOR_RECENT, `Recent holds at most ${MAX_COLOR_RECENT} colours.`);

function cleanColor(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toLowerCase() : '';
}

function cleanTri(value) {
  return value === true || value === false ? value : null;
}

// Text an environment's reaction or icon list may hold, as a template's plain text is (server/templates.js plainText) and a
// display name is (cleanDisplayName): control characters, the soft hyphen, text-direction marks and overrides, zero-width characters, and
// < and > are taken out, then cleanText. A glyph keeps the zero-width joiner (U+200D) and the variation selectors, which
// emoji are built from (the built-in Mushroom, Wizard, Mrs. Claus); a label keeps neither.
const UNSAFE_LIST_TEXT = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u061c\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff<>]/g;
const cleanGlyph = (value) => cleanText(String(value ?? '').replace(UNSAFE_LIST_TEXT, ''), 8);
const cleanListLabel = (value) => cleanText(String(value ?? '').replace(UNSAFE_LIST_TEXT, '').replace(/[\u200d\ufe00-\ufe0f]/g, ''), 40);
const cleanListId = (value, max) => (typeof value === 'string' ? value.trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, max) : '');
// A made-up id: `base` when free, else `base-<random>`, else a random one; never one already taken (`taken`).
function freeId(base, taken, max, fallback) {
  if (base && !taken.has(base)) return base;
  for (let i = 0; i < 20; i += 1) {
    const id = base ? `${base.slice(0, max - 5)}-${randomKey(4)}` : fallback();
    if (!taken.has(id)) return id;
  }
  return fallback() + randomKey(6);
}

// A reaction tray: { id, glyph, label } entries, ids unique and URL/topic-safe. An empty array is valid -- an admin can
// turn the tray off. A caller need not supply an id (the admin page's own editor does not track one either): one is made
// up from the label or glyph, falling back to a random one, rather than silently dropping the entry. An id given is kept
// (the first time it is given); a made-up one never takes an id given anywhere in the list, before or after it.
function cleanReactions(value) {
  if (!Array.isArray(value)) return null;
  const slug = (text) => String(text || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
  const given = new Set(value.map((r) => (r && typeof r === 'object' ? cleanListId(r.id, 24) : '')).filter(Boolean));
  const taken = new Set();
  const out = [];
  for (const r of value) {
    if (!r || typeof r !== 'object') continue;
    const glyph = cleanGlyph(r.glyph);
    if (!glyph) continue;
    const label = cleanListLabel(r.label) || glyph;
    let id = cleanListId(r.id, 24);
    if (!id || taken.has(id)) id = freeId(id ? '' : slug(label) || slug(glyph), new Set([...taken, ...given]), 24, () => `r${randomKey(6)}`);
    taken.add(id);
    out.push({ id, glyph, label });
  }
  return out;
}

// The Font Awesome name an icon's classes draw (fa-dragon), or null when they name none: only styles, sizes, animations
// and the other utility classes (server/fa-solid.js FA_UTILITY), as "fa-solid fa-spin" does.
function iconName(classes) {
  const tokens = String(classes || '').split(/\s+/).filter((t) => /^fa-[a-z0-9-]+$/.test(t)).slice(0, 8);
  return tokens.filter((t) => !isIconUtility(t.slice(3))).pop() || null;
}

// The Font Awesome icons an admin has picked: { id, classes, label }. Only fa-* class names survive, so whatever was
// pasted can't smuggle anything else, and an entry whose classes name no icon (only a style or a size) is dropped: it
// would draw nothing. Ids as cleanReactions keeps them: an id given wins, a made-up one never takes one given.
function cleanIcons(value) {
  if (!Array.isArray(value)) return null;
  const given = new Set(value.map((i) => (i && typeof i === 'object' ? cleanListId(i.id, 40) : '')).filter(Boolean));
  const taken = new Set();
  const out = [];
  for (const i of value) {
    if (!i || typeof i !== 'object') continue;
    const tokens = String(i.classes || '').split(/\s+/).filter((t) => /^fa-[a-z0-9-]+$/.test(t)).slice(0, 8);
    const name = iconName(tokens.join(' '));
    if (!name) continue;
    const classes = tokens.join(' ');
    const label = cleanListLabel(i.label) || name.replace(/^fa-/, '').replace(/-/g, ' ');
    let id = cleanListId(i.id, 40);
    if (!id || taken.has(id)) id = freeId(id ? '' : name.slice(3, 30), new Set([...taken, ...given]), 40, () => `icon-${randomKey(6)}`);
    taken.add(id);
    out.push({ id, classes, label });
  }
  return out;
}

// The environment's whole lists (decision 12 as corrected 2026-11-16): what a list keeps of what was stored or sent, in its
// order, cleaned for shape (cleanReactions, cleanIcons). An entry that repeats one before it is dropped: a reaction by
// its id or its glyph, an icon by its id. Nothing is taken out for repeating server/default-lists.js. At most
// MAX_ENV_REACTIONS and MAX_ENV_ICONS (a save over them is refused, updateSettings; a stored list is cut to them).
const MAX_ENV_REACTIONS = 300;
const MAX_ENV_ICONS = 400;
function ownReactions(value) {
  if (!Array.isArray(value)) return [];
  const ids = new Set();
  const glyphs = new Set();
  const once = value.filter((r) => {
    if (!r || typeof r !== 'object') return false;
    const glyph = cleanGlyph(r.glyph);
    const id = cleanListId(r.id, 24);
    if (!glyph || glyphs.has(glyph) || (id && ids.has(id))) return false;
    glyphs.add(glyph);
    if (id) ids.add(id);
    return true;
  });
  return (cleanReactions(once) || []).slice(0, MAX_ENV_REACTIONS);
}
// The icons a template adds, by id, read live and never copied into the environment's own list (decision 12): its `iconSet`,
// then its home icon and its modules' icons, so the owner's pickers offer what the template uses while it is read.
// server/templates.js takes only Font Awesome Free solid ones; the shape is checked again here all the same.
// Font Awesome Free's solid icons (server/fa-solid.js): what an icon in use must be to be published.
const { isSolidIcon, isIconUtility } = require('./fa-solid');
const MAX_IN_USE_ICONS = 200;

function templateIconIds(template) {
  if (!template || typeof template !== 'object') return [];
  const modules = isPlainObject(template.modules) ? Object.values(template.modules).map((m) => (isPlainObject(m) ? m.icon : null)) : [];
  const ids = [...(Array.isArray(template.iconSet) ? template.iconSet : []), isPlainObject(template.icons) ? template.icons.home : null, ...modules];
  return [...new Set(ids.filter((id) => typeof id === 'string' && /^[a-z0-9-]{1,40}$/.test(id)))];
}

function ownIcons(value) {
  if (!Array.isArray(value)) return [];
  const ids = new Set();
  const once = value.filter((i) => {
    if (!i || typeof i !== 'object') return false;
    const id = cleanListId(i.id, 40);
    if (id && ids.has(id)) return false;
    if (id) ids.add(id);
    return true;
  });
  return (cleanIcons(once) || []).slice(0, MAX_ENV_ICONS);
}

// Short, URL-safe, unambiguous: 8 lowercase letters and digits, no 0/o/1/l/i.
const KEY_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
function randomKey(length = 8) {
  let key = '';
  for (let i = 0; i < length; i += 1) key += KEY_ALPHABET[crypto.randomInt(KEY_ALPHABET.length)];
  return key;
}

function randomToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString('base64url');
}

// The environment's session signing key and stream key: randomToken(SESSION_KEY_BYTES) and randomToken(STREAM_KEY_BYTES).
const SESSION_KEY_BYTES = 32;
const STREAM_KEY_BYTES = 18;
// Whether a stored key is at least as strong as the ones made here: base64url, and as long as `bytes` random bytes make.
function strongKey(value, bytes) {
  return typeof value === 'string' && value.length >= Math.ceil((bytes * 4) / 3) && /^[A-Za-z0-9_-]+$/.test(value);
}

function cleanText(value, max = 60) {
  return String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, max);
}

// The users without any ordinary agent whose person is not a person here (a hand-edited file, a restored zip). `stored`: the
// list as the file has it, for counting the ones left out.
function agentsWithTheirPerson(users, stored) {
  const people = new Set(users.filter((u) => !u.agent).map((u) => u.key));
  const kept = users.filter((u) => !u.onBehalfOf || people.has(u.onBehalfOf));
  // Said once at start, as a count: an ordinary agent stored without a person (one made before agents belonged to people), or
  // with one who is not here. The load then writes the file without them.
  const here = new Set(kept.map((u) => u.key));
  const gone = stored.filter((u) => u && typeof u === 'object' && u.agent === true && !u.hostAdmin && !here.has(u.key)).length;
  if (gone) console.warn(`agents: ${gone} ${gone === 1 ? 'agent that belongs' : 'agents that belong'} to no person here ${gone === 1 ? 'was' : 'were'} dropped; people connect their own again.`);
  return kept;
}

const DISPLAY_NAME_MAX = 40;
// A person's display name as kept: control characters and those that draw nothing removed (stripHidden), then cleaned and cut
// to 40, never through the middle of a character.
function cleanDisplayName(value) {
  return cleanText(stripHidden(value), DISPLAY_NAME_MAX).replace(/\p{Cs}/gu, '').trim();
}
function cleanLogin(value) {
  return cleanText(value, 40).toLowerCase().replace(/\s+/g, '');
}

// Accepts a bare domain ("example.com") as well as a full URL, and only
// ever returns http(s) links -- anything else (or unparseable) is dropped
// rather than stored, since it's rendered straight into a link href.
function cleanSpaceLink(value) {
  let link = cleanText(value, 500);
  if (!link) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(link)) link = `https://${link}`;
  try {
    const url = new URL(link);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.href;
  } catch {
    return null;
  }
}

// How many deleted agents a running server remembers (Store#whoseAgent): far more than have a request under way.
const GONE_AGENTS_MAX = 1000;
class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'app.json');
    // A rename from before this file was called app.json: move it once, so nobody's data goes missing under the
    // new name and nobody needs to touch anything by hand.
    const legacyFile = path.join(dir, LEGACY_ENVIRONMENT_RECORD);
    if (!fs.existsSync(this.file) && fs.existsSync(legacyFile)) fs.renameSync(legacyFile, this.file);
    this.imagesDir = path.join(dir, 'images');
    makePrivateDir(this.imagesDir);
    this.heldBack = null; // (user) => whether they are held back for their age (isHeld); set by index.js, never by this file
    this.data = this.load();
    this.friends = new Friends({ read: () => this.data.friends, save: () => this.save() });
    this.goneAgents = new Map(); // agent key -> whose it was, for the agents deleted since the start (whoseAgent); never written
    // Saved layouts (plan-saved-layouts.md): their own file, kept in step when a space or a person is removed.
    this.layouts = new Layouts(dir);
    // Each person's own workspaces and their arrangements (plan-workspaces.md, decision 39): their own file, kept in step likewise.
    this.workspaces = new Workspaces(dir);
    // The words this environment's template gives (plan-environment-templates.md): none until templates are built,
    // so every key reads the owner's word or the default.
    this.templateWords = null;
    // The module display names and icons this environment's template gives, by module id (step 3; none until then).
    this.templateModuleNames = null;
    this.templateModuleIcons = null;
    this.templateHomeIcon = null; // the template's home icon, for an environment whose own homeIcon is unset
    // The icons installed and built-in modules have of their own (their manifests'), which a display icon may also be;
    // set by the environment's build (environment.js, index.js).
    this.moduleIconIds = () => [];
    // A template, by id, as the environment's catalog has it (server/templates.js cleanTemplate's shape: { words, phases,
    // modules, workspace, spaceDefaults, hidden, ... }) or null; and the id of the space the current request is about, or null (plan-space-templates.md). Both are
    // set by the environment's build in index.js; a Store on its own reads no space's template.
    this.templateById = () => null;
    this.currentSpace = () => null;
    this.unknownTemplatesLogged = new Set();
    // The environment's default template, whole (cleanTemplate's shape), as templates.useLive last set it; null reads as
    // no template at all: every enabled module, nothing added (plan-templates-redesign.md, "Resolution per space").
    this.envTemplate = null;
    // The module ids enabled for this environment, in the catalog's order (the installed ones that are on, then the built-in
    // ones): the one list that decides a place's modules (plan-template-modules.md, decision 3); set by the environment's
    // build. A Store on its own knows of none.
    this.enabledModuleIds = () => [];
    // What a space's template resolves from outside this file (the host's templates, the installed modules), as a short
    // text that changes whenever they do; set by the environment's build. With `revision` (every save here), it keys the
    // memo of templates by id, so an edit anywhere is read on the very next ask.
    this.lensStamp = () => '';
    this.revision = 0;
    this.templateMemo = { stamp: null, fn: null, byId: new Map() };
  }

  load() {
    // A missing app.json is a new environment. One that is there but is not valid JSON is never started as empty
    // (the first save would write over everything in it): the environment's build refuses it first
    // (server/migrate-names.js, refuseUnreadable), and Store refuses it too, in case it changed since.
    let raw = {};
    let text = null;
    try {
      text = fs.readFileSync(this.file, 'utf8');
    } catch (err) {
      if (err.code !== 'ENOENT') throw new StoreError(`Could not read ${this.file} (${err.message}). Fix or restore this file, then start again.`, 500);
    }
    if (text !== null) {
      // An install from before app.json was kept private (or restored, or copied by hand) may have it readable by
      // others: made private to the server's user on every load. Best effort -- a file this user doesn't own stays as is.
      try { fs.chmodSync(this.file, 0o600); } catch { /* not ours to change */ }
      try {
        raw = JSON.parse(text);
      } catch (err) {
        throw new StoreError(`${this.file} is not valid JSON (${err.message}). Fix or restore this file, then start again.`, 500);
      }
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      const what = raw === null ? 'null' : Array.isArray(raw) ? 'a list' : `a ${typeof raw}`;
      throw new StoreError(`${this.file} is not an environment's data (it holds ${what}, not an object). Fix or restore this file, then start again.`, 500);
    }
    const data = {
      // 1 until the Names migration's first part runs (server/migrate-names.js), which records itself here as
      // `migrations`; both are kept exactly as found, so the record survives every later save.
      version: Number.isInteger(raw.version) && raw.version > 1 ? raw.version : 1,
      ...(Array.isArray(raw.migrations) ? { migrations: raw.migrations } : {}),
      // The template this environment was made from (plan-environment-templates.md, decision 14): its own record, not a
      // names migration part. { id, appliedAt (null until applied), skipped: [{ id, why }] }.
      ...(cleanTemplateRecord(raw.template) ? { template: cleanTemplateRecord(raw.template) } : {}),
      ...(cleanTemplateHistory(raw.templateHistory).length ? { templateHistory: cleanTemplateHistory(raw.templateHistory) } : {}),
      // The owner's own templates (plan-templates-redesign.md, "Owners' own templates"), checked by server/templates.js
      // before saving and again on every read of the catalog.
      ...(Array.isArray(raw.templates) && raw.templates.length ? { templates: raw.templates.filter((t) => t && typeof t === 'object' && typeof t.id === 'string') } : {}),
      // A key that is not the shape this server makes (a hand-edited file, say) is replaced with a new one: nobody
      // chooses the key that signs this environment's sessions or opens its stream. A new session key signs everyone out.
      secrets: {
        session: strongKey(raw.secrets?.session, SESSION_KEY_BYTES) ? raw.secrets.session : randomToken(SESSION_KEY_BYTES),
        stream: strongKey(raw.secrets?.stream, STREAM_KEY_BYTES) ? raw.secrets.stream : randomToken(STREAM_KEY_BYTES),
      },
      // A deep copy: DEFAULT_SETTINGS is every store's, and its roles, themes, icons and reactions must not be shared.
      settings: { ...structuredClone(DEFAULT_SETTINGS), ...migrateMfaSettings(raw.settings) },
      users: agentsWithTheirPerson(oneGithubEach(Array.isArray(raw.users) ? raw.users.map((u) => this.sanitizeUser(u)).filter(Boolean) : []), Array.isArray(raw.users) ? raw.users : []),
      spaces: Array.isArray(raw.spaces) ? raw.spaces.map((r) => this.sanitizeSpace(r)).filter(Boolean) : [],
      // Asides (plan-names step 8): their own record, never among the spaces. Each lives until everyone in it has left
      // (server/aside-life.js); its chat is never in here, nor in any file.
      asides: Array.isArray(raw.asides) ? raw.asides.map((a) => this.sanitizeAside(a)).filter(Boolean) : [],
      invites: Array.isArray(raw.invites) ? raw.invites.map((i) => this.sanitizeInvite(i)).filter(Boolean) : [],
      // Friends, friend requests and blocks (server/friends.js); set below, once the people are known.
      friends: null,
      // The old Lobby's one-time write has run here (showOldLobby).
      ...(raw.lobbyShown === true ? { lobbyShown: true } : {}),
    };
    data.friends = cleanFriends(raw.friends, (key) => data.users.some((u) => u.key === key && !u.agent));
    // Ships each of BUILTIN_THEMES exactly once -- a list of the ids already shipped rather than "seed whatever's missing by id"
    // every load, so deleting one (an admin decides they don't want it) sticks instead of it reappearing on the next restart,
    // and a built-in added later reaches an environment that was seeded before it existed.
    let seededThemes = false;
    if (!Array.isArray(data.settings.themes)) data.settings.themes = [];
    data.settings.welcomeNote = welcomeNoteLib.cleanStored(data.settings.welcomeNote); // a stored note is cleaned as a saved one is
    // The published calendar's address (plan-space-calendars.md, section 2): only a hash with its dates, or nothing.
    if (data.settings.publishedCalendarFeed !== undefined && !cleanCalendarFeed(data.settings.publishedCalendarFeed)) delete data.settings.publishedCalendarFeed;
    // The one allowed data migration (Thomas, 2026-11-09): data saved with the old boolean `builtinThemesSeeded` was seeded before
    // Strong Coffee became a built-in (#457), so it counts as having been given every built-in but that one. Remove with the next
    // reset of test data.
    if (!Array.isArray(data.settings.builtinThemesSeeded)) {
      data.settings.builtinThemesSeeded = data.settings.builtinThemesSeeded === true ? BUILTIN_THEMES.filter((t) => t.id !== 'strong-coffee').map((t) => t.id) : [];
      seededThemes = true;
    }
    for (const builtin of BUILTIN_THEMES) {
      if (data.settings.builtinThemesSeeded.includes(builtin.id)) continue;
      if (!data.settings.themes.some((t) => t.id === builtin.id)) data.settings.themes.push(structuredClone(builtin));
      data.settings.builtinThemesSeeded = [...data.settings.builtinThemesSeeded, builtin.id];
      seededThemes = true;
    }
    // There is one theme format (the colour roles, THEME_BASE and THEME_OPTIONAL). A saved theme that does not have at least one
    // complete set in it -- one written under the earlier key names, say -- is not read: it is dropped, one line is logged, and
    // the default theme shows if it was the live one. Nothing is converted.
    // A shipped theme among them is put back as shipped.
    const savedThemes = data.settings.themes;
    data.settings.themes = savedThemes.map((t) => (t && typeof t === 'object' ? this.sanitizeTheme(t) : null)).filter(Boolean);
    const unreadable = savedThemes.length - data.settings.themes.length;
    if (unreadable > 0) {
      for (const builtin of BUILTIN_THEMES) {
        if (savedThemes.some((t) => t?.id === builtin.id) && !data.settings.themes.some((t) => t.id === builtin.id)) data.settings.themes.push(structuredClone(builtin));
      }
      console.warn(`themes: ${unreadable} saved theme${unreadable === 1 ? '' : 's'} in an older format could not be read and ${unreadable === 1 ? 'was' : 'were'} removed`);
      storageLine({ file: this.file, reason: STORAGE_SAY.themesDropped });
      seededThemes = true;
    }
    if (data.settings.activeThemeId && !data.settings.themes.some((t) => t.id === data.settings.activeThemeId)) {
      data.settings.activeThemeId = null;
      seededThemes = true;
    }
    // The environment's reactions and icons are its whole lists (plan-templates-redesign.md, decision 12 as corrected
    // 2026-11-16). Lists never filled from the built-in set (a new environment, or one stored before the correction) are
    // filled with it, once, and marked so (builtinListsSeeded); what an older environment stored there (its owner's
    // additions under the old rule) is not carried over. Filled lists are only cleaned for shape, so whatever the owner
    // removed stays removed.
    let trimmedLists = false;
    if (data.settings.builtinListsSeeded !== true) {
      data.settings.reactions = structuredClone(DEFAULT_REACTION_LIST);
      data.settings.icons = structuredClone(DEFAULT_ICON_LIST);
      data.settings.builtinListsSeeded = true;
      trimmedLists = true;
    } else {
      const reactionsBefore = JSON.stringify(raw.settings?.reactions ?? []);
      const iconsBefore = JSON.stringify(raw.settings?.icons ?? []);
      data.settings.reactions = ownReactions(raw.settings?.reactions);
      data.settings.icons = ownIcons(raw.settings?.icons);
      trimmedLists = reactionsBefore !== JSON.stringify(data.settings.reactions) || iconsBefore !== JSON.stringify(data.settings.icons);
    }
    // Once: environments made before the home icon was stored only as the owner's choice kept the default ("couch") as
    // if chosen, which hid a template's home icon after a switch. A stored default from then is not a choice; one
    // picked from now on is (the flag stays set, so an owner who picks the default later keeps it). An owner who
    // deliberately picked the default before this can't be told apart; with no template it reads the same either way.
    let clearedHomeIcon = false;
    if (!data.settings.homeIconChoiceSeeded) {
      if (data.settings.homeIcon === DEFAULT_HOME_ICON) data.settings.homeIcon = null;
      data.settings.homeIconChoiceSeeded = true;
      clearedHomeIcon = true;
    }
    // Agents dropped for having no person here (agentsWithTheirPerson) leave the file, and their spaces' lists, now, so that is
    // done and said once.
    const droppedKeys = new Set((Array.isArray(raw.users) ? raw.users : []).filter((u) => u && typeof u === 'object' && u.agent === true && !u.hostAdmin && !data.users.some((x) => x.key === u.key)).map((u) => u.key));
    const agentsDropped = droppedKeys.size > 0;
    this.droppedAgents = [...droppedKeys]; // their tokens are ended by the environment's build (environment.js)
    if (agentsDropped) for (const space of data.spaces) space.members = space.members.filter((k) => !droppedKeys.has(k));
    // A host admin's stand-in stored with a sign-in of its own (dropped by sanitizeUser) is written back without it.
    const standInSignIn = Array.isArray(raw.users) && raw.users.some((u) => u && typeof u === 'object' && u.hostAdmin && (u.passwordHash || u.linkToken || u.mfa));
    if (data.secrets.session !== raw.secrets?.session || data.secrets.stream !== raw.secrets?.stream || standInSignIn || agentsDropped || !Array.isArray(raw.spaces) || seededThemes || clearedHomeIcon || trimmedLists) {
      this.data = data;
      this.save();
    }
    return data;
  }

  sanitizeSpace(r) {
    if (!r || typeof r !== 'object') return null;
    const id = typeof r.id === 'string' && /^[a-z0-9]{4,16}$/.test(r.id) ? r.id : null;
    if (!id) return null;
    return {
      id,
      name: cleanText(r.name, SPACE_NAME_MAX) || this.word('space', { cap: true }),
      description: String(r.description ?? '').trim().slice(0, 300),
      members: Array.isArray(r.members) ? [...new Set(r.members.filter((k) => typeof k === 'string'))] : [],
      createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
      // Which set the conference shows. characters uses the Character pictures.
      // participants, and roleplaying (the older name), use the Participant pictures.
      // Both sets stay available to upload. Coffee Pub Studio picks its own sources.
      profile: SPACE_PROFILES.includes(r.profile) ? r.profile : 'roleplaying',
      // An optional external link (their VTT, wiki, playlist...) offered as
      // a button next to Join and in the in-call toolbar. null when unset.
      link: cleanSpaceLink(r.link),
      linkIcon: typeof r.linkIcon === 'string' && /^[a-z0-9-]{1,40}$/.test(r.linkIcon) ? r.linkIcon : DEFAULT_SPACE_LINK_ICON,
      // The set-up agent that made it (plan-admin-agent.md, "Marked"): its key, until an owner chooses Keep. Only a space it
      // made is one it may change. Absent for a space a person made.
      // The space's colour (`tone`), '#rrggbb', only when someone chose one; absent means the one worked out from its id
      // (server/tints.js spaceTone, which the answers read), and anything else stored is dropped.
      ...(pickedColor(r.tone) ? { tone: pickedColor(r.tone) } : {}),
      ...(typeof r.madeBy === 'string' && /^[a-z0-9]{4,16}$/.test(r.madeBy) ? { madeBy: r.madeBy } : {}),
      // A standing door code: anyone with this space's guest link joins it
      // with just a name, no account. null while off. See enableGuestLink.
      guestToken: typeof r.guestToken === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(r.guestToken) ? r.guestToken : null,
      // The link was made by an owner or the admin, and whether the space was: what guestLinkBarred goes by. Absent otherwise.
      ...(r.guestLinkByOwner === true ? { guestLinkByOwner: true } : {}),
      ...(r.ownerMade === true ? { ownerMade: true } : {}),
      // Whether this space allows a guest link at all. Default on: existing
      // spaces from before this setting existed keep working as before.
      allowGuests: r.allowGuests === undefined ? true : Boolean(r.allowGuests),
      // Who can enter (plan-access-bundle.md, step 3): 'accounts' or 'guests'; absent means invited people only.
      ...((r.entry === 'accounts' || r.entry === 'guests') ? { entry: r.entry } : {}),
      // Whether a person who may not enter is told the space exists and may ask to (step 6); absent while off.
      ...(r.requestAccess === true ? { requestAccess: true } : {}),
      // The level someone who joins by themselves, or whose request is approved, comes in at: 'visitor', or absent for member.
      ...(r.joinAs === 'visitor' ? { joinAs: 'visitor' } : {}),
      // The space's welcome note (plan-entering.md, "The space's welcome note, 2026-12-01"): { text, updatedAt, by }, cleaned as
      // the environment's is (server/welcome-note.js); absent while there is none.
      ...(welcomeNoteLib.cleanStored(r.welcomeNote) ? { welcomeNote: welcomeNoteLib.cleanStored(r.welcomeNote) } : {}),
      // How often it is shown: 'off', 'always' or 'every' (with `welcomeEvery`, 2 to 99); absent means once, the default.
      ...(welcomeNoteLib.cleanShow(r.welcomeShow) !== welcomeNoteLib.DEFAULT_SHOW ? { welcomeShow: welcomeNoteLib.cleanShow(r.welcomeShow) } : {}),
      ...(welcomeNoteLib.cleanEvery(r.welcomeEvery) !== welcomeNoteLib.DEFAULT_EVERY ? { welcomeEvery: welcomeNoteLib.cleanEvery(r.welcomeEvery) } : {}),
      // Closed for set up: only owners, the admin and the space's moderators enter it (space-access.js); absent while open.
      ...(r.closed === true ? { closed: true } : {}),
      // What the space opens with is the first tab in its bar (plan-settings-cleanup.md, decision 12): its tabs, seeded from its
      // template on creation (Store#seedWorkspaces). An old stored `defaultLayout` is not read.
      // The owner's tabs (plan-shared-workspaces.md): { order?, hide? } of the module workspaces' and shared workspaces' ids,
      // cleaned as read (unknown ids and the old `workspace` dropped); absent while nothing is set.
      ...(cleanTabs(r.tabs).tabs ? { tabs: cleanTabs(r.tabs).tabs } : {}),
      // Which version of its template's workspace (shared workspaces and tab list) the tabs were last set from (plan-template-tab-list.md,
      // decision 6): the 16-character fingerprint of it (server/fingerprint.js), written when the space is made, when its tabs are reset
      // and by Keep mine; absent for a space made before it (it counts as older).
      ...(typeof r.tabsFrom === 'string' && FINGERPRINT_RE.test(r.tabsFrom) ? { tabsFrom: r.tabsFrom } : {}),
      // AI turned off in this space, whatever a role may do (updateSpace); absent while AI is allowed here.
      ...(r.aiOff === true ? { aiOff: true } : {}),
      // No ordinary agent works in this space, whoever it belongs to (plan-agent-owners.md, choice 13); absent while they may.
      ...(r.agentsOff === true ? { agentsOff: true } : {}),
      // What AI may see in this space, its owner's own choice (server/ai-policy.js); absent means the environment's choice.
      ...(r.aiSees && typeof r.aiSees === 'object' && !Array.isArray(r.aiSees) ? { aiSees: aiPolicy.readSees(r.aiSees) } : {}),
      // Left out of the environment's published calendar (plan-space-calendars.md, section 2); absent means in it.
      ...(r.publishCalendar === false ? { publishCalendar: false } : {}),
      // The space's guests see the fields modules keep from guests (a module's guards.hidden: the Planner's costs and
      // booking codes, Budget's amounts); an owner turns it on. Absent means they don't.
      ...(r.guestsSeeHidden === true ? { guestsSeeHidden: true } : {}),
      // The call's own settings for this space (server/call-settings.js): only the keys that hold a usable value; absent while the template's rule.
      ...(Object.keys(resolveCall(r.call)).length ? { call: resolveCall(r.call) } : {}),
      // The template this space reads (plan-space-templates.md): an id; absent means the environment's. Kept as stored, whether or
      // not this server has it (an unknown one reads as the environment's).
      ...(typeof r.template === 'string' && TEMPLATE_ID_RE.test(r.template) ? { template: r.template } : {}),
      // What entering the space opens on (plan-project-dashboard.md, "What a project opens with"): a workspace's id or "dashboard", only
      // when an owner chose one; absent follows the template's, read live (lookOf). Kept as stored: whether the
      // workspace is still there is the read's (a gone one falls back to the Dashboard), the rule is updateSpace's.
      ...(typeof r.opensOn === 'string' && OPENS_ON_RE.test(r.opensOn) ? { opensOn: r.opensOn } : {}),
      // The template's phases' dates on this space, { <id>: { start?, end? } } (plan-one-bar.md, step 1; the rule is
      // public/phases.js); absent while none is set. Kept as stored: the rule's refusals are updateSpace's.
      ...(Object.keys(phaseRule.cleanDates(r.phases)).length ? { phases: phaseRule.cleanDates(r.phases) } : {}),
      // The Done switches, { <phase id>: true } (the template's phase measure, progress or goals; setPhaseDone). Apart from the
      // dates, which a save of the dates replaces whole; absent while none is on.
      ...(Object.keys(phaseMeasure.cleanDone(r.phaseDone)).length ? { phaseDone: phaseMeasure.cleanDone(r.phaseDone) } : {}),
      // The space's own set of phases (plan-space-phases.md), { measure, phases: [{ id, label, main?, icon?, color }] }; absent while it
      // follows its template's, live. An empty list is a set too.
      ...(phaseSets.readSet(r.phaseSet) ? { phaseSet: phaseSets.readSet(r.phaseSet) } : {}),
      // Phases hidden here altogether; the set, its dates and the Done switches are kept. Absent while they show.
      ...(r.phasesOff === true ? { phasesOff: true } : {}),
      // The phases that left the set in force, [{ id, label }], newest first: work that names one can say which, and it can be brought back.
      ...(phaseSets.readGone(r.phasesGone).length ? { phasesGone: phaseSets.readGone(r.phasesGone) } : {}),
      // The budget target (#216; budgetOf): { amount?, currency? }, absent while none is set.
      ...(budgetOf(r.budget) ? { budget: budgetOf(r.budget) } : {}),
      // Its template's starter content was written, or passed over, when it was made (server/starter.js): never again.
      // Absent on a space made before. Only claimStarter sets it.
      ...(r.starterDone === true ? { starterDone: true } : {}),
    };
  }

  // An aside (plan-names step 8): a conversation pulled out of a space, for the call only. It is not a space: no
  // name, modules, chat, layout, pictures or settings of its own. `origin` is the space it was pulled out of, so
  // leaving it returns everyone there (null for a private conversation started by invite).
  // An aside is still part of the recording -- Studio mutes/dims the members who stepped out, but they stay on stream.
  // A *private* one is a real off-the-record word: Studio hides those sources entirely, and the owner stepping into
  // one must not drag the stream's "follow the owner" space along (followableSpaceId in server/index.js).
  sanitizeAside(a) {
    if (!a || typeof a !== 'object') return null;
    const id = typeof a.id === 'string' && /^[a-z0-9]{4,16}$/.test(a.id) ? a.id : null;
    if (!id) return null;
    return {
      id,
      members: Array.isArray(a.members) ? [...new Set(a.members.filter((k) => typeof k === 'string'))] : [],
      origin: typeof a.origin === 'string' && /^[a-z0-9]{4,16}$/.test(a.origin) ? a.origin : null,
      private: Boolean(a.private),
      createdAt: typeof a.createdAt === 'string' ? a.createdAt : new Date().toISOString(),
    };
  }

  save() {
    this.revision = (this.revision || 0) + 1; // what was read from the data before this may have changed (templateNamed's memo)
    // Private to the server's own user: it holds password hashes, session and link tokens. The mode is set again in
    // case an old .tmp was left behind by a crash (a mode given to writeFileSync only applies to a file it creates).
    writePrivate(this.file, `${JSON.stringify(this.data, null, 2)}\n`);
  }

  sanitizeUser(u) {
    if (!u || typeof u !== 'object') return null;
    const key = typeof u.key === 'string' && /^[a-z0-9]{4,16}$/.test(u.key) ? u.key : null;
    if (!key) return null;
    // An agent account (plan-agent-access.md): never the host admin's stand-in, always a member, and never anything a person
    // signs in or is reached with, whatever the stored record says (a restored zip, a hand-edited file).
    const agent = u.agent === true && !u.hostAdmin;
    // An ordinary agent belongs to a person (`onBehalfOf`, plan-agent-owners.md): one that names nobody is no account at all.
    // Whether the key is a person's here is asked of the whole list (agentsWithTheirPerson). Kept on nobody else's record.
    const ordinary = agent && u.kind !== 'setup';
    if (ordinary && !(typeof u.onBehalfOf === 'string' && /^[a-z0-9]{4,16}$/.test(u.onBehalfOf) && u.onBehalfOf !== key)) return null;
    const images = {};
    for (const [legacy, slot] of Object.entries(LEGACY_SLOTS)) {
      if (typeof u.images?.[legacy] === 'string') images[slot] = u.images[legacy];
    }
    for (const slot of SLOTS) {
      if (typeof u.images?.[slot] === 'string') images[slot] = u.images[slot];
    }
    // Per-space image overrides: a space's picture set stands in for the
    // defaults above only for that space, so the same person can be one
    // character in one campaign and another in a different one.
    const spaces = {};
    if (u.spaces && typeof u.spaces === 'object') {
      for (const [spaceId, r] of Object.entries(u.spaces)) {
        if (!r || typeof r !== 'object') continue;
        const spaceImages = {};
        for (const slot of SLOTS) {
          if (typeof r.images?.[slot] === 'string') spaceImages[slot] = r.images[slot];
        }
        // Existing spaces that already have their own pictures keep using them
        // (an unset flag reads as "custom" for those); a space with none yet
        // starts on the account defaults.
        spaces[spaceId] = {
          images: spaceImages,
          useDefaultImages: typeof r.useDefaultImages === 'boolean' ? r.useDefaultImages : Object.keys(spaceImages).length === 0,
          ...(!agent && storedLevel(r) ? { level: storedLevel(r) } : {}), // an agent has no level of its own
          ...(!agent && !storedLevel(r) && r.leftVisitor === true ? { leftVisitor: true } : {}), // no longer in it, and a visitor when they were (endMembership)
          ...(!agent && cleanFlags(r.flags) ? { flags: cleanFlags(r.flags) } : {}), // nor a flag
          // How they came in, when they came in on their own through a space's "anyone" setting.
          ...(r.joined && (r.joined.by === 'self' || r.joined.by === 'request') && typeof r.joined.at === 'string' ? { joined: { by: r.joined.by, at: r.joined.at } } : {}),
          // Their address for this one space (plan-space-calendars.md, section 1): the SHA-256 of its token, never the
          // token; left off while they have none.
          ...(!agent && cleanCalendarFeed(r.calendarFeed) ? { calendarFeed: cleanCalendarFeed(r.calendarFeed) } : {}),
        };
      }
    }
    return {
      key,
      login: cleanLogin(u.login) || key,
      // A name ending in the guest mark (a restored zip, hand-made data) is not kept: the person is called by their login.
      displayName: ((n) => (n && !endsWithGuestMark(n, this.word('guest')) ? n : null))(cleanDisplayName(u.displayName)) || cleanLogin(u.login) || key,
      // The stand-in is always `admin`; anything else reads as it is stored, or as a member when it is no role at all
      // (the names-roles migration has already renamed the old values, so this only ever meets them in hand-made data).
      role: u.hostAdmin ? 'admin' : agent ? 'member' : ROLES.includes(u.role) ? u.role : 'member',
      // A user record that stands in for a host admin signed in here (see signInWithPassword in signin.js) never has a
      // password, a personal link or a second factor of its own, whatever the stored record says (one restored from a
      // zip, say): nothing inside the environment can ever authenticate as it directly -- the check always goes back
      // to the host registry.
      passwordHash: !u.hostAdmin && !agent && typeof u.passwordHash === 'string' ? u.passwordHash : null,
      hostAdmin: Boolean(u.hostAdmin),
      linkToken: !u.hostAdmin && !agent && typeof u.linkToken === 'string' && u.linkToken ? u.linkToken : null,
      mfa: u.hostAdmin || agent ? null : sanitizeMfa(u.mfa),
      // Their sign-out mark (auth.userStamp): replaced by every change to how they sign in; left off until the first.
      ...(!u.hostAdmin && !agent && typeof u.signOut === 'string' && u.signOut ? { signOut: u.signOut } : {}),
      // An agent account, and whether its owner turned it off (its token answers 401 while it is); left off for a person.
      // `kind: "setup"` marks a set-up agent (plan-admin-agent.md, decision 1), chosen when it is made and never changed;
      // absent for the ordinary agent and for every person. `onBehalfOf`: the key of the ordinary agent's person.
      // `madeBy`: the key of who made a set-up agent, for its name only (Thomas, 2026-12-31): it gives them no right over it.
      // `offByOwner`: an owner turned someone else's agent off, so only an owner turns it on. `limits`: a set-up agent's own
      // numbers (plan-agent-limits.md), only those set and each a whole number up to the code's bound; left off while it
      // follows the server's default. An ordinary agent's are its person's `agentLimits`, for all their agents. `agentsOff`, on a
      // person: an owner turned an agent of theirs off, so they make and connect none (plan-agent-owners.md, decision 22).
      // `used`: it has made a call at least once, whatever way in it had then (its status reads Active). `client`: the id of the app
      // that last signed in as it, so the approval page offers this agent when that app asks again.
      ...(agent ? { agent: true, ...(u.kind === 'setup' ? { kind: 'setup', ...(typeof u.madeBy === 'string' && /^[a-z0-9]{4,16}$/.test(u.madeBy) && u.madeBy !== key ? { madeBy: u.madeBy } : {}) } : { onBehalfOf: u.onBehalfOf }), ...(u.off === true ? { off: true } : {}), ...(u.off === true && u.offByOwner === true && u.kind !== 'setup' ? { offByOwner: true } : {}), ...(u.kind === 'setup' && cleanAgentLimits(u.limits) ? { limits: cleanAgentLimits(u.limits) } : {}), ...(u.used === true ? { used: true } : {}), ...(typeof u.client === 'string' && AGENT_CLIENT.test(u.client) ? { client: u.client } : {}), ...(typeof u.address === 'string' && AGENT_ADDRESS.test(u.address) ? { address: u.address } : {}) } : { ...(cleanAgentLimits(u.agentLimits) ? { agentLimits: cleanAgentLimits(u.agentLimits) } : {}), ...(u.agentsOff === true ? { agentsOff: true } : {}) }),
      images,
      spaces,
      player: {}, // borders and the plate are server-wide now; older per-user values are dropped
      callPrefs: this.sanitizeCallPrefs(u.callPrefs),
      // Their own light or dark (GitHub #62); left off while they follow the environment's default mode.
      ...(u.themeMode === 'light' || u.themeMode === 'dark' ? { themeMode: u.themeMode } : {}),
      // Their own theme (plan-templates-redesign.md, decision 13): the id of one of the environment's themes, left off while
      // they follow the environment's. Read only through personTheme(), which also checks the theme is still there.
      ...(typeof u.theme === 'string' && THEME_ID.test(u.theme) ? { theme: u.theme } : {}),
      // Their colour grid (plan-colour-picker.md, decision 23): kept only when it passes the route's own check, else dropped;
      // left off while they have never edited it (an empty list is kept: they removed everything).
      ...(!agent && colorGridProblem(u.colorGrid) === null ? { colorGrid: u.colorGrid.map((c) => ({ color: c.color, opacity: c.opacity })) } : {}),
      // Their Recent colours (Thomas, 2026-11-22), newest first: kept only when they pass the route's own check, else dropped;
      // left off until first written.
      ...(!agent && colorRecentProblem(u.colorRecent) === null ? { colorRecent: u.colorRecent.map((c) => ({ color: c.color, opacity: c.opacity })) } : {}),
      // Their pinned projects (plan-left-nav-cards.md): space ids, oldest first, at most 3; left off while empty and never on an agent.
      ...(!agent && cleanPinned(u.pinnedSpaces).length ? { pinnedSpaces: cleanPinned(u.pinnedSpaces) } : {}),
      // Their calendar feed's address (plan-google-calendar.md): only the SHA-256 of its token, never the token; left
      // off while they have none.
      ...(!agent && cleanCalendarFeed(u.calendarFeed) ? { calendarFeed: cleanCalendarFeed(u.calendarFeed) } : {}),
      // Their other calendars (plan-google-calendar.md, Part 2): each address sealed with the secrets key, never kept
      // plain; left off while they have none.
      ...(!agent && cleanExternalCalendars(u.externalCalendars).length ? { externalCalendars: cleanExternalCalendars(u.externalCalendars) } : {}),
      // A new owner's first-password link (plan-first-password.md): { hash, expiresAt } until it is used, then
      // { claim, claimedAt, expiresAt } until the password is set (claim: a random id for that use); only the SHA-256 of the token, never the token. Never on a
      // host admin's stand-in or an account that has a password; left off otherwise.
      ...(!agent && cleanFirstPassword(u) ? { firstPassword: cleanFirstPassword(u) } : {}),
      // What they have agreed to (plan-access-bundle.md, step 1; server/agreements.js): [{ doc, version, at }], one per
      // text and version; left off while they have agreed to nothing.
      ...(cleanAgreed(u.agreed).length ? { agreed: cleanAgreed(u.agreed) } : {}),
      // Their birth date, a day, and when an account was closed for being under 13, which keeps no date (plan-minors.md, step 1;
      // server/age.js). Only where a birth date is asked; only the person's own answers carry `born`, and no log or owner's copy.
      // Never on an agent or a host admin's stand-in.
      ...(!agent && !u.hostAdmin && !closedForAge(u) && cleanDay(u.born) ? { born: u.born } : {}),
      ...(!agent && !u.hostAdmin && !closedForAge(u) && u.askBorn === true ? { askBorn: true } : {}), // asked at their next sign-in
      ...(!agent && !u.hostAdmin && closedForAge(u) ? { ageClosed: new Date(u.ageClosed).toISOString() } : {}),
      // When they marked the welcome note read (GitHub #870): an ISO time; left off until they have.
      ...(typeof u.welcomeSeen === 'string' && !Number.isNaN(Date.parse(u.welcomeSeen)) ? { welcomeSeen: new Date(u.welcomeSeen).toISOString() } : {}),
      // What they did with Get started on Today (server/get-started.js): { hidden, skipped, app }, only what is set. Never on an agent.
      ...(!agent && cleanGetStarted(u.getStarted) ? { getStarted: cleanGetStarted(u.getStarted) } : {}),
      // What they have read of each space's own welcome note and how many visits were counted (cleanWelcomeSpaces); left off
      // until there is one. A deleted space's entry goes with the space (removeSpace).
      ...(Object.keys(cleanWelcomeSpaces(u.welcomeSpaces)).length ? { welcomeSpaces: cleanWelcomeSpaces(u.welcomeSpaces) } : {}),
      // Their linked GitHub account (plan-github-full-sync.md, section 4): GitHub's account id, its login as last seen, and when
      // they linked it. Only ever from a verified sign-in (POST /api/me/github); never on an agent; left off while they have none.
      // At most one person per GitHub id in an environment (load keeps the first, linkGithub refuses a second).
      ...(!agent && cleanGithub(u.github) ? { github: cleanGithub(u.github) } : {}),
      // Their email address (plan-added-notices.md, step 5): set by the person only (PUT /api/me/email), and `emailConfirmed`
      // the time they opened its confirm link, left off until then. Nothing is ever sent to an address that is not confirmed.
      // Never on an agent or a host admin's stand-in; only the person's own answers carry it (and the owner's copy).
      ...(!agent && !u.hostAdmin && cleanEmailAddress(u.email) ? { email: cleanEmailAddress(u.email) } : {}),
      ...(!agent && !u.hostAdmin && cleanEmailAddress(u.email) && typeof u.emailConfirmed === 'string' && !Number.isNaN(Date.parse(u.emailConfirmed)) ? { emailConfirmed: new Date(u.emailConfirmed).toISOString() } : {}),
      // Their notice switches (cleanNotices): left off while every one is on, the default.
      ...(!agent && !u.hostAdmin && cleanNotices(u.notices) ? { notices: cleanNotices(u.notices) } : {}),
      // A demo person (server/demo-loader.js): made by a demo load, the only kind of account a later load may give a new
      // password. Never on a host admin's stand-in; left off for everyone else.
      ...(u.demo === true && !u.hostAdmin && !agent ? { demo: true } : {}),
      createdAt: typeof u.createdAt === 'string' ? u.createdAt : new Date().toISOString(),
    };
  }

  // Validates just the fields present in `patch` against `base` (the
  // existing value, or the defaults when there is none yet) -- an invalid
  // field is dropped rather than falling back to the default, so a bad
  // value on one field in a PATCH never resets an already-valid other one.
  sanitizeCallPrefs(patch, base = DEFAULT_CALL_PREFS) {
    const p = patch && typeof patch === 'object' ? patch : {};
    const c = { ...base };
    if (p.gain !== undefined) { const n = Math.round(Number(p.gain)); if (Number.isFinite(n)) c.gain = Math.max(0, Math.min(300, n)); }
    if (p.gate !== undefined) { const n = Math.round(Number(p.gate)); if (Number.isFinite(n)) c.gate = Math.max(0, Math.min(60, n)); }
    if (p.noise !== undefined) c.noise = Boolean(p.noise);
    if (p.echo !== undefined) c.echo = Boolean(p.echo);
    if (p.agc !== undefined) c.agc = Boolean(p.agc);
    if (p.ptt !== undefined) c.ptt = Boolean(p.ptt);
    if (p.quality !== undefined && QUALITY_OPTIONS.includes(Number(p.quality))) {
      // this.data isn't assigned yet the very first time this runs --
      // load() calls sanitizeUser() (and so this) while still building the
      // object load() is about to assign to this.data. Falls back to the
      // same default the cap itself defaults to, which is a no-op clamp.
      c.quality = Math.min(Number(p.quality), this.data?.settings?.maxQuality || 720);
    }
    if (p.screenQuality !== undefined && SCREEN_QUALITY_OPTIONS.includes(p.screenQuality)) c.screenQuality = p.screenQuality;
    if (p.mirror !== undefined) c.mirror = Boolean(p.mirror);
    if (p.background !== undefined && BACKGROUND_MODES.includes(p.background)) c.background = p.background;
    if (p.masterVolume !== undefined) { const n = Math.round(Number(p.masterVolume)); if (Number.isFinite(n)) c.masterVolume = Math.max(0, Math.min(100, n)); }
    if (p.pttKey !== undefined && HOTKEY_RE.test(p.pttKey)) c.pttKey = p.pttKey;
    if (p.muteKey !== undefined && HOTKEY_RE.test(p.muteKey)) c.muteKey = p.muteKey;
    if (p.camKey !== undefined && HOTKEY_RE.test(p.camKey)) c.camKey = p.camKey;
    return c;
  }

  setCallPrefs(key, patch) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    user.callPrefs = this.sanitizeCallPrefs(patch, user.callPrefs);
    this.save();
    return user.callPrefs;
  }

  // --- secrets ------------------------------------------------------------

  // Ends every guest session of this environment at once (the guest door's and the guest links' passes).
  endGuestSessions() {
    this.data.settings.guestEpoch = (Number(this.data.settings.guestEpoch) || 0) + 1;
    this.save();
    return this.data.settings.guestEpoch;
  }

  get sessionSecret() {
    return this.data.secrets.session;
  }

  get streamKey() {
    return this.data.secrets.stream;
  }

  regenerateStreamKey() {
    this.data.secrets.stream = randomToken(STREAM_KEY_BYTES);
    this.save();
    return this.data.secrets.stream;
  }

  // --- settings -----------------------------------------------------------

  get settings() {
    return this.data.settings;
  }

  // Whether people may bring in their other calendars and share busy times (plan-space-calendars.md, decision 7).
  // settings.otherCalendars absent reads as calendarFeeds, the one switch that allowed other calendars before, so an
  // environment that allowed them still does with nothing rewritten; once an owner sets it, it is its own.
  otherCalendarsOn() {
    const s = this.data.settings;
    return typeof s.otherCalendars === 'boolean' ? s.otherCalendars : s.calendarFeeds === true;
  }

  // Every icon the environment has: its own whole list (settings.icons, in its order), then the additions of the template
  // the environment reads (templateIconIds), an addition that repeats an id before it dropped. { id, classes, label }
  // each, ids once. This is the offered list: what a page's pickers show and what a save may pick (iconIds), so the two
  // always agree. Nothing here reads server/default-lists.js.
  // `template`: read another template's additions instead (lookOf, for a space on a template of its own).
  allIcons(template = this.environmentTemplate()) {
    const out = [];
    const seen = new Set();
    const add = (i) => { if (i && typeof i.id === 'string' && !seen.has(i.id)) { seen.add(i.id); out.push({ id: i.id, classes: i.classes, label: i.label }); } };
    for (const i of Array.isArray(this.data.settings.icons) ? this.data.settings.icons : []) add(i);
    for (const id of templateIconIds(template)) add({ id, classes: `fa-solid fa-${id}`, label: id.replace(/-/g, ' ') });
    return out;
  }

  // The icon ids a save may pick where `template` is read (the environment's by default): the environment's list and that
  // template's additions.
  iconIdsFor(template = this.environmentTemplate()) {
    return this.allIcons(template).map((i) => i.id);
  }

  iconIds() {
    return this.iconIdsFor();
  }

  // The icon ids a space's own choices (its link icon, its layouts' icons) may use: what the environment offers (the list
  // Home's and the space's pickers show, /api/branding) and what the space's own template offers (its /look), so every
  // icon either list shows is one the save takes. `template`: the space's own template, or null.
  spaceIconIds(template = null) {
    const env = this.environmentTemplate();
    return [...new Set([...this.iconIdsFor(env), ...(template && template !== env ? this.iconIdsFor(template) : [])])];
  }

  // The same for the space `spaceId` as stored (its own template while the switch is on and the id exists).
  iconIdsAt(spaceId) {
    return this.spaceIconIds(typeof spaceId === 'string' ? this.spaceTemplateFor(spaceId) : null);
  }

  // The icons the environment shows now that the offered list may no longer hold (the owner removed them from the
  // environment's list, or a template switch took away the template that offered them), for drawing only (lookOf's
  // `inUseIcons`, public/brand.js iconClasses); never offered in a picker, never accepted by a new save, never copied into
  // the environment's list (decision 12). Every stored choice that can name an icon: the home icon as shown (the owner's,
  // else the template's, else the default), each space's link icon, each module's display icon (settings.moduleIcons),
  // and every saved layout's and system layout's icon (Layouts#iconIds). Only a real Font Awesome Free solid icon (one
  // with its svg on this server), so a stored or imported id can't publish a utility class (fa-spin) or anything else;
  // at most MAX_IN_USE_ICONS.
  // `offered`: ids to leave out (the list the place offers, lookOf), taken out before the cap, so icons already offered
  // never crowd out one that is not.
  inUseIconIds(offered = []) {
    const skip = new Set(offered);
    const moduleIcons = isPlainObject(this.data.settings.moduleIcons) ? Object.values(this.data.settings.moduleIcons) : [];
    const layoutIcons = this.layouts && typeof this.layouts.iconIds === 'function' ? this.layouts.iconIds() : [];
    const ids = [this.homeIcon, ...this.data.spaces.map((r) => r.linkIcon), ...moduleIcons, ...layoutIcons].filter((id) => isSolidIcon(id) && !skip.has(id));
    return [...new Set(ids)].slice(0, MAX_IN_USE_ICONS);
  }

  // --- a space's own template (plan-space-templates.md; plan-template-modules.md, decision 4) --------------------------
  // A template from this environment's catalog by id (templateById), or null. Remembered until anything it is read from
  // changes: this store's data (every save), the host's templates and the installed modules (lensStamp), or the lookup
  // itself (a new templateById). So an edit of a template is read on the very next ask, and a read in a loop (every
  // module, every space) costs one catalog lookup per template.
  templateNamed(id) {
    if (typeof id !== 'string' || !id) return null;
    const stamp = `${this.revision}|${this.lensStamp()}`;
    const memo = this.templateMemo;
    if (memo.stamp !== stamp || memo.fn !== this.templateById) {
      this.templateMemo = { stamp, fn: this.templateById, byId: new Map() };
    }
    const byId = this.templateMemo.byId;
    if (!byId.has(id)) {
      if (byId.size >= 200) byId.clear(); // ids come from stored spaces, never from a request; a bound all the same
      byId.set(id, this.templateById(id) || null);
    }
    return byId.get(id);
  }

  // The record of the space a place is, for what it reads from a template: a space's own, or an aside's origin space,
  // or null (Home, an id this environment does not have).
  templatedSpaceOf(id) {
    if (typeof id !== 'string' || !id) return null;
    let space = this.data.spaces.find((r) => r.id === id) || null;
    if (!space) {
      const aside = this.data.asides.find((a) => a.id === id);
      space = aside && aside.origin ? this.data.spaces.find((r) => r.id === aside.origin) || null : null;
    }
    return space;
  }

  // The template a space (or an aside, through the space it was pulled out of) reads, from the catalog, or null: it is
  // no space, the space records none, or the id it records is one this server no longer has (said once in the log;
  // then the space reads no template at all, never the environment's). Never answers a thing about a space that is not here.
  spaceTemplateFor(id) {
    const space = this.templatedSpaceOf(id);
    if (!space || typeof space.template !== 'string') return null;
    const found = this.templateNamed(space.template);
    if (!found && !this.unknownTemplatesLogged.has(space.template)) {
      this.unknownTemplatesLogged.add(space.template);
      console.warn(`A space uses the template "${space.template.slice(0, 40)}", which this server does not have, so it reads no template.`);
    }
    return found || null;
  }

  // --- the lens: what a template gives a place (plan-templates-redesign.md, "Resolution per space") -------------------
  // One template per place, never two mixed: a space reads the one it records (spaceTemplateFor), and with none to read (it
  // records none, or the server no longer has it) it reads no template: the core words, the modules' own names, no phases.
  // Home (no space) reads the environment's (environmentTemplate); an aside reads its origin space's.
  lensTemplateOf(id = null) {
    if (!this.templatedSpaceOf(id)) return { template: this.environmentTemplate(), own: false };
    const own = this.spaceTemplateFor(id);
    return { template: own, own: Boolean(own) };
  }

  // The environment's template: the one its record names, read from the catalog as a space's is (so an edit is read at once,
  // whatever refreshed the live part), else the one templates.useLive last set, else null (it records none, or names one this
  // server no longer has: no template is read).
  environmentTemplate() {
    const id = this.data.template && typeof this.data.template.id === 'string' ? this.data.template.id : null;
    return (id && this.templateNamed(id)) || this.envTemplate || null;
  }

  // The words a place reads: the owner's own, then that place's template, then the defaults. Only the keys in
  // words.SPACE_KEYS follow a space's own template (none: the owner's words, else the defaults); every locked word and both verbs
  // read the same everywhere (decisions 5 and 32), and `home` is the environment's. With no space: resolvedWords().
  wordsOf(id = null) {
    const env = { ...this.sharedWords() };
    if (!this.templatedSpaceOf(id)) return env;
    const t = this.spaceTemplateFor(id);
    const full = words.resolve(this.data.settings.words, t ? t.words : null);
    for (const k of words.SPACE_KEYS) env[k] = full[k];
    return env;
  }

  // Everything a template gives a place, resolved (plan-templates-redesign.md, "Resolution per space"). Every route and
  // page reads a template through this; no other code reads one for a space.
  //   template: the space's own template id, or null for a place that reads the environment's or none (never told to a page: /look)
  //   words, verbs: as wordsOf(); verbs are locked
  //   phases, phaseMeasure: the set in force (phasesInForce): the space's own, else the template's, as stored; none while the space
  //          hides them; an aside has none of its own, so it reads the environment's
  //   flags: [{ key, one, many }], the flags its template declares for the people in it (flagsOf); [] at Home
  //   modules: the module ids enabled for this environment, in the catalog's order (enabledModuleIds), whatever the template
  //            lists: the template names and sets up modules, it never decides which are on (plan-template-modules.md,
  //            decision 3). Whether one is on in this place is ModuleManager#onInSpace (enabled)
  //   names: { <module id>: { name, icon } } for each of those: the owner's own, then the template's, else null (the
  //          manifest's own)
  //   labels, settings: { <module id>: {...} }, only for those of them the template has an entry for and gives some to
  //          (step 3 supplies what a manifest lets a template set; templates.cleanTemplate keeps only those)
  //   call, workspace, phone: the template's, as stored ({} when it gives none; phone: { bar, lead, add, hide }, each only when given)
  //   reactions, icons: the environment's whole lists (settings, in their order), then the template's additions, an addition
  //          that repeats an entry before it dropped; a space has none of its own (the environment's and its template's
  //          are read). The first six reactions are the call's keys 1 to 6.
  //   inUseIcons: [{ id, classes }], icons in use (inUseIconIds) that `icons` does not hold, for drawing only; no picker
  //          offers them
  lookOf(id = null) {
    const place = typeof id === 'string' && id ? id : null;
    const { template: t, own } = this.lensTemplateOf(place);
    const isSpace = Boolean(place) && this.data.spaces.some((r) => r.id === place);
    const entries = t && isPlainObject(t.modules) ? t.modules : null;
    // Only ids of a module's shape: nothing else (a hand-edited registry's "__proto__", say) becomes a key of the answer.
    const enabledIds = this.enabledModuleIds();
    const enabled = [...new Set(Array.isArray(enabledIds) ? enabledIds : [])].filter((m) => typeof m === 'string' && MODULE_ID_SHAPE.test(m));
    const byModule = (field) => {
      const out = {};
      for (const m of enabled) {
        const v = entries && Object.hasOwn(entries, m) && isPlainObject(entries[m]) ? entries[m][field] : null;
        if (isPlainObject(v) && Object.keys(v).length) out[m] = structuredClone(v);
      }
      return out;
    };
    // An aside's names are its origin space's, as its words are.
    const aside = !isSpace && place ? this.data.asides.find((a) => a.id === place) : null;
    const nameAt = isSpace ? place : (aside && aside.origin) || null;
    const names = {};
    for (const m of enabled) {
      const d = this.moduleDisplay(m, nameAt);
      names[m] = { name: d.name, icon: d.icon };
    }
    // A copy: the template's own list is the catalog's, which no reader may change.
    // A space reads its set in force; Home and an aside read the environment's template's.
    const inForce = isSpace ? this.phasesInForce(place) : { phases: this.templatePhases, measure: this.environmentTemplate()?.phaseMeasure };
    const phases = structuredClone(inForce.phases);
    // The environment's whole list first, in its order, then the template's additions: a repeat of anything before it (by
    // id or by glyph) is left out, so no list has one twice and a template never changes or removes one of the environment's.
    const reactions = [];
    const addReaction = (r) => {
      if (!isPlainObject(r) || typeof r.id !== 'string' || typeof r.glyph !== 'string') return;
      if (reactions.some((c) => c.id === r.id || c.glyph === r.glyph)) return;
      reactions.push({ id: r.id, glyph: r.glyph, label: typeof r.label === 'string' && r.label ? r.label : r.glyph });
    };
    for (const r of Array.isArray(this.data.settings.reactions) ? this.data.settings.reactions : []) addReaction(r);
    for (const r of Array.isArray(t?.reactions) ? t.reactions : []) addReaction(r);
    // The same for icons, with the template this place reads (one template per place: a space on its own reads its own
    // template's additions, not the environment's); at Home that is the environment's, so this is allIcons there.
    const icons = this.allIcons(t);
    // Icons in use that the list above no longer holds, for drawing them only (inUseIconIds).
    const inUseIcons = this.inUseIconIds(icons.map((i) => i.id)).map((id) => ({ id, classes: `fa-solid fa-${id}` }));
    return {
      template: own ? t.id : null,
      words: this.wordsOf(place),
      verbs: this.resolvedVerbs(),
      phases,
      phaseMeasure: (typeof inForce.measure === 'string' && inForce.measure) || 'dates',
      flags: this.flagsOf(place).map(({ key, one, many }) => ({ key, one, many })),
      modules: enabled,
      names,
      labels: byModule('labels'),
      settings: byModule('settings'),
      // The template's, then this space's own (an aside reads its origin space's): a missing key is the template's (decision 37).
      // What entering the space opens on, the value in force (plan-project-dashboard.md, "What a project opens with"): the space's own
      // choice, else its template's (live, as `call` is), else "dashboard"; a workspace's id or "dashboard". Home and an aside
      // take none ("dashboard"). Whether that workspace is there and open to a person is the reader's (firstVisit).
      opensOn: this.opensOnOf(isSpace ? place : null, t),
      call: resolveCall(t?.call, (nameAt ? this.data.spaces.find((r) => r.id === nameAt) : null)?.call),
      workspace: isPlainObject(t?.workspace) ? structuredClone(t.workspace) : {},
      phone: isPlainObject(t?.phone) ? structuredClone(t.phone) : {},
      reactions,
      icons,
      inUseIcons,
    };
  }

  // What a space opens on, from its own choice, else `template`'s (a space's lens): "dashboard" or a workspace id. A template names a
  // shared workspace by its name (`{ shared }`), looked up in this space by that name; one not found reads as the Dashboard.
  opensOnOf(spaceId, template) {
    if (!spaceId) return 'dashboard';
    const own = this.data.spaces.find((r) => r.id === spaceId)?.opensOn;
    if (typeof own === 'string' && OPENS_ON_RE.test(own)) return own;
    const t = template?.opensOn;
    if (typeof t === 'string') return t === 'dashboard' || OPENS_ON_RE.test(t) ? t : 'dashboard';
    if (isPlainObject(t) && typeof t.shared === 'string') {
      const found = this.layouts.sharedOf(spaceId).find((l) => l.name === t.shared) || this.layouts.sharedOf(spaceId).find((l) => l.name.toLowerCase() === t.shared.toLowerCase());
      return found ? found.id : 'dashboard';
    }
    return 'dashboard';
  }

  // What one module's entry in the template a place reads gives it, for the settings layer (server/module-settings.js) and
  // the labels a module reads: { settings, labels } as the template holds them (unchecked: the reader checks them against
  // the module's manifest), `template` the template's name and `module` what the place calls the module. `settings` and
  // `labels` are null when the template gives none. The name
  // is for those who may change the module's settings (an owner, the admin, a space's moderators), never for a module.
  moduleLens(place, moduleId) {
    const at = typeof place === 'string' && place ? place : null;
    const { template: t } = this.lensTemplateOf(at);
    const entry = t && isPlainObject(t.modules) && typeof moduleId === 'string' && Object.hasOwn(t.modules, moduleId) && isPlainObject(t.modules[moduleId]) ? t.modules[moduleId] : null;
    const isSpace = Boolean(at) && this.data.spaces.some((r) => r.id === at);
    const aside = !isSpace && at ? this.data.asides.find((a) => a.id === at) : null;
    return {
      settings: entry && isPlainObject(entry.settings) ? entry.settings : null,
      labels: entry && isPlainObject(entry.labels) ? entry.labels : null,
      template: t && typeof t.name === 'string' && t.name ? t.name : null,
      module: this.moduleDisplay(moduleId, isSpace ? at : (aside && aside.origin) || null).name || null,
    };
  }

  // The set a space record's template gives it, { measure, phases }, live; no phases when it reads no template.
  templateSetOf(record) {
    const t = this.templateNamed(record.template);
    return { measure: (t && typeof t.phaseMeasure === 'string' && t.phaseMeasure) || 'dates', phases: t && Array.isArray(t.phases) ? t.phases : [] };
  }

  // The set a space record has, { measure, phases }: its own, else its template's. Hidden or not: this is what a save is checked
  // against and what Set up edits; what anyone reads is phasesInForce. `record` may be a draft not saved yet.
  phaseSetOf(record) {
    return record.phaseSet || this.templateSetOf(record);
  }

  // The phases that left a space record's set, [{ id, label }] (`phasesGone`), without any the set has (a template edited since may).
  phasesGoneOf(record) {
    const has = new Set(this.phaseSetOf(record).phases.map((p) => p.id));
    return (record.phasesGone || []).filter((p) => !has.has(p.id)).map((p) => ({ id: p.id, label: p.label }));
  }

  // What a space shows and counts now, { measure, phases, gone }: as a space whose template has no phases while they are hidden
  // (plan-space-phases.md, "Hidden"). An id that is no space has none.
  phasesInForce(id) {
    const space = this.data.spaces.find((r) => r.id === id);
    if (!space || space.phasesOff) return { measure: 'dates', phases: [], gone: [] };
    return { ...this.phaseSetOf(space), gone: this.phasesGoneOf(space) };
  }

  phasesOffSentence() {
    return `Phases are off in this ${this.word('space')}. Turn them on in Configuration.`;
  }

  // The words in force for the current request: the space's when the request is about one (currentSpace), else the environment's.
  wordsNow() {
    const id = typeof this.currentSpace === 'function' ? this.currentSpace() : null;
    return id ? this.wordsOf(id) : this.sharedWords();
  }

  // Every level's and role's words for this environment (server/words.js): the owner's, else the template's, else
  // the default.
  resolvedWords() {
    return words.resolve(this.data.settings.words, this.templateWords);
  }

  // resolvedWords() kept while neither the owner's words nor the template's words object has been replaced (both are only ever
  // replaced, never edited in place), for callers that read it often and never change it: the same object comes back until the
  // words change, so it can also stand as a cheap cache key. Never mutate what it returns.
  sharedWords() {
    const own = this.data.settings.words;
    const c = this.sharedWordsCache;
    if (c && c.own === own && c.template === this.templateWords) return c.resolved;
    const resolved = words.resolve(own, this.templateWords);
    this.sharedWordsCache = { own, template: this.templateWords, resolved };
    return resolved;
  }

  // The template's own words, unresolved ({ <key>: { one, many, a? } }), or null for an environment with no template.
  templateWordsView() {
    return this.templateWords ? words.ownOnly(this.templateWords, words.TEMPLATE_KEYS) : null;
  }

  // The owner's own words as stored (settings.words), unresolved: { <key>: { one, many, a? } }, {} when none are set.
  ownWords() {
    return words.ownOnly(this.data.settings.words);
  }

  // Every verb (server/words.js): locked, so the defaults everywhere.
  resolvedVerbs() {
    return words.resolveVerbs();
  }

  // --- module display names and icons (plan-environment-templates.md, "Module display names and icons") -------
  // What a module is called and shown as in this environment, by module id (installed, bundled or built in): the
  // owner's own (settings.moduleNames / settings.moduleIcons), else the template's, else null, meaning the module's
  // own name and icon from its manifest. `ownName`/`ownIcon`: the owner's alone, for Manage's fields.
  moduleDisplay(id, spaceId = null) {
    const own = (map) => { const v = this.data.settings[map]?.[id]; return typeof v === 'string' && v ? v : null; };
    const from = (map) => { const v = map && typeof map === 'object' ? map[id] : null; return typeof v === 'string' && v ? v : null; };
    // In a space: the owner's, then the space's own template's, then the manifest's; the environment's template is not read there,
    // and a space that reads no template reads none (one template per place, plan-templates-redesign.md, "Resolution per space").
    const inSpace = Boolean(spaceId) && Boolean(this.templatedSpaceOf(spaceId)) && this.data.spaces.some((r) => r.id === spaceId);
    const st = inSpace ? this.spaceTemplateFor(spaceId) : null;
    // A template keeps its names and icons in `modules` (server/templates.js), one entry per module id.
    const entry = (t) => (t && isPlainObject(t.modules) && Object.hasOwn(t.modules, id) && isPlainObject(t.modules[id]) ? t.modules[id] : null);
    const text = (v) => (typeof v === 'string' && v ? v : null);
    const templateName = inSpace ? text(entry(st)?.name) : from(this.templateModuleNames);
    const templateIcon = inSpace ? text(entry(st)?.icon) : from(this.templateModuleIcons);
    const ownName = own('moduleNames');
    const ownIcon = own('moduleIcons');
    // An icon applies only while it can be drawn (displayIconIds); one that cannot now is kept as the owner's, and reported
    // as such, but reads the next one down. The owner's own stays drawn when it is a Font Awesome Free solid icon the owner
    // has since removed from the environment's list (decision 12 as corrected: an icon in use keeps drawing; inUseIconIds).
    // The list of drawable icons is built only when there is an icon to check: a name is asked for far more often.
    const wanted = [ownIcon, templateIcon];
    const icons = wanted.some(Boolean) ? this.displayIconIds(st) : [];
    const icon = wanted.find((i) => i && (icons.includes(i) || (i === ownIcon && isSolidIcon(i)))) || null;
    // templateName/templateIcon: what the template gives, whether or not the owner's own is set over it.
    return { name: ownName || templateName, icon, ownName, ownIcon, templateName, templateIcon };
  }

  // What a display icon may be: one the pages can draw as a module's icon (`fa-solid fa-<id>`), so one of this
  // environment's icons whose classes are exactly that, or any installed or built-in module's own icon.
  // A template's module icons count too: server/templates.js only takes Font Awesome Free solid icons.
  displayIconIds(spaceTemplate = null) {
    const solid = this.allIcons().filter((i) => i.classes === `fa-solid fa-${i.id}`).map((i) => i.id);
    const of = (t) => (t && typeof t === 'object' ? Object.values(t) : []);
    const ofModules = (t) => (t && t.modules && typeof t.modules === 'object' ? Object.values(t.modules).map((m) => m && m.icon).filter((i) => typeof i === 'string') : []);
    return [...new Set([...solid, ...this.moduleIconIds(), ...of(this.templateModuleIcons), ...ofModules(spaceTemplate)])];
  }

  // The template this environment was made from, as recorded, or null (server/templates.js).
  get templateRecord() {
    return this.data.template || null;
  }

  recordTemplate(record) {
    const clean = cleanTemplateRecord(record);
    if (clean) this.data.template = clean;
    else delete this.data.template;
    this.save();
  }

  // The owner's own templates (plan-templates-redesign.md, "Owners' own templates"), as saved: each a template's fields
  // with its version, createdAt, updatedAt and copiedFrom ({ id, version } or null).
  get ownTemplates() {
    return structuredClone(this.data.templates || []);
  }

  putOwnTemplate(template) {
    const list = (this.data.templates || []).filter((t) => t.id !== template.id);
    this.data.templates = [...list, structuredClone(template)];
    this.save();
  }

  removeOwnTemplate(id) {
    this.data.templates = (this.data.templates || []).filter((t) => t.id !== id);
    if (!this.data.templates.length) delete this.data.templates;
    this.save();
  }

  // The last switches of template, oldest first (see cleanTemplateHistory).
  get templateHistory() {
    return this.data.templateHistory || [];
  }

  // A switch: the new record (null removes it, for none) and one more line of history, saved together.
  switchTemplateRecord(record, { from, to, by }) {
    const clean = record ? cleanTemplateRecord(record) : null;
    if (clean) this.data.template = clean;
    else delete this.data.template;
    this.data.templateHistory = cleanTemplateHistory([...this.templateHistory, { from, to, at: new Date().toISOString(), by }]);
    this.save();
  }

  // The home icon people see: the owner's (settings.homeIcon), else the template's, else the default.
  get homeIcon() {
    return this.data.settings.homeIcon || this.templateHomeIcon || DEFAULT_HOME_ICON;
  }

  // A change to a module's display name and icon, checked: { displayName?, displayIcon? }, each a value or null (or
  // '' for the name) to go back to the template's or the module's own. Answers the cleaned change; throws a StoreError
  // (one sentence) and changes nothing when either is refused. applyModuleDisplay() saves it.
  // `id`: the module's, so an icon it already has is always accepted back unchanged, even one that cannot be drawn now.
  checkModuleDisplay(id, { displayName, displayIcon } = {}) {
    const draft = {};
    if (displayName !== undefined) {
      if (displayName === null || displayName === '') draft.name = null;
      else if (typeof displayName !== 'string') throw new StoreError(`A display name must be text, or null to use the ${this.word('module')}'s own name.`);
      else {
        const name = displayName.replace(/\s+/g, ' ').trim(); // tabs and new lines read as spaces
        const problem = displayNameProblem(name);
        if (problem) throw new StoreError(problem);
        draft.name = name || null;
      }
    }
    if (displayIcon !== undefined) {
      if (displayIcon === null || displayIcon === '') draft.icon = null;
      else if (typeof displayIcon !== 'string') throw new StoreError(`An icon must be one of this ${this.word('environment')}'s icons, or null to use the ${this.word('module')}'s own.`);
      else if (displayIcon === this.data.settings.moduleIcons?.[id] || this.displayIconIds().includes(displayIcon)) draft.icon = displayIcon;
      else if (this.iconIds().includes(displayIcon)) throw new StoreError(`The icon ${displayIcon.slice(0, 40)} is not a solid Font Awesome icon, so it can't be ${this.word('module', { a: true })}'s icon.`);
      else throw new StoreError(`There is no icon called ${displayIcon.slice(0, 40)} in this ${this.word('environment')}'s icons.`);
    }
    return draft;
  }

  applyModuleDisplay(id, draft) {
    const set = (map, value) => {
      const next = { ...(this.data.settings[map] || {}) };
      if (value) next[id] = value;
      else delete next[id];
      if (Object.keys(next).length) this.data.settings[map] = next;
      else delete this.data.settings[map];
    };
    if (draft.name !== undefined) set('moduleNames', draft.name);
    if (draft.icon !== undefined) set('moduleIcons', draft.icon);
    if (draft.name !== undefined || draft.icon !== undefined) this.save();
  }

  // One level's or role's word in this environment (server/words.js's format): the defaults while app.json is still
  // being read.
  word(key, options) {
    return words.format(this.data ? this.wordsNow() : null, key, options);
  }

  // Every field is checked into a draft first and the draft applied at the end, so a refused field
  // (a StoreError) leaves the settings exactly as they were, the other fields in the patch included.
  updateSettings(patch) {
    const s = { ...this.data.settings };
    // The owner's words (settings.words): only the keys given change, null returning one to the template's or the
    // default; a refused word refuses the whole patch. Left out of the settings altogether while none are set.
    let clearWords = false;
    if (patch.words !== undefined) {
      const { words: next, error } = words.applyPatch(s.words, patch.words);
      if (error) throw new StoreError(error);
      if (Object.keys(next).length) s.words = next;
      else { delete s.words; clearWords = true; }
    }
    // The verbs are locked (plan-templates-redesign.md, decisions 5 and 32): nobody changes them.
    if (patch.verbs !== undefined) throw new StoreError(words.LOCKED_VERBS);
    if (patch.environmentName !== undefined) s.environmentName = cleanText(patch.environmentName, 60) || DEFAULT_SETTINGS.environmentName;
    // null (or '') goes back to the template's home icon, else the default.
    if (patch.homeIcon !== undefined) {
      if (patch.homeIcon === null || patch.homeIcon === '') s.homeIcon = null;
      else if (patch.homeIcon !== s.homeIcon && !this.iconIds().includes(patch.homeIcon)) throw new StoreError('unknown home icon'); // the one it has already is taken back unchanged
      else s.homeIcon = patch.homeIcon;
    }
    // What a new space starts with (a template sets it): its profile. null clears it (a new space then starts as
    // roleplaying). What it opens with is its template's, never stored here. A key left out is left as it is.
    let clearSpaceDefaults = false;
    if (patch.spaceDefaults !== undefined) {
      const given = patch.spaceDefaults;
      if (given === null) { delete s.spaceDefaults; clearSpaceDefaults = true; }
      else if (!given || typeof given !== 'object' || Array.isArray(given) || Object.keys(given).some((k) => k !== 'profile')) throw new StoreError('spaceDefaults takes only profile.');
      else {
        const next = { ...(s.spaceDefaults || {}) };
        if (given.profile !== undefined) {
          if (!SPACE_PROFILES.includes(given.profile)) throw new StoreError('profile must be roleplaying, participants or characters');
          next.profile = given.profile;
        }
        if (next.profile) s.spaceDefaults = next;
        else { delete s.spaceDefaults; clearSpaceDefaults = true; }
      }
    }
    if (patch.loginText !== undefined) s.loginText = String(patch.loginText ?? '').trim().slice(0, 1000);
    if (patch.allowRegistration !== undefined) s.allowRegistration = Boolean(patch.allowRegistration);
    if (patch.mfaRequired !== undefined) s.mfaRequired = Boolean(patch.mfaRequired);
    if (patch.agents !== undefined) {
      if (typeof patch.agents !== 'boolean') throw new StoreError('agents is true or false');
      s.agents = patch.agents;
    }
    if (patch.setupAgents !== undefined) {
      if (typeof patch.setupAgents !== 'boolean') throw new StoreError('setupAgents is true or false');
      s.setupAgents = patch.setupAgents;
    }
    if (patch.maxQuality !== undefined && QUALITY_OPTIONS.includes(Number(patch.maxQuality))) s.maxQuality = Number(patch.maxQuality);
    if (patch.allowScreenShare !== undefined) s.allowScreenShare = Boolean(patch.allowScreenShare);
    if (patch.allowAsides !== undefined) s.allowAsides = Boolean(patch.allowAsides);
    if (patch.allowPrivate !== undefined) s.allowPrivate = Boolean(patch.allowPrivate);
    if (patch.showEveryone !== undefined) s.showEveryone = Boolean(patch.showEveryone);
    if (patch.allowReactions !== undefined) s.allowReactions = Boolean(patch.allowReactions);
    if (patch.conferenceEnabled !== undefined) s.conferenceEnabled = Boolean(patch.conferenceEnabled);
    for (const { setting } of DESTINATIONS) if (setting && patch[setting] !== undefined) s[setting] = Boolean(patch[setting]);
    if (patch.calendarFeeds !== undefined) {
      if (typeof patch.calendarFeeds !== 'boolean') throw new StoreError('calendarFeeds is true or false');
      s.calendarFeeds = patch.calendarFeeds;
    }
    if (patch.otherCalendars !== undefined) {
      if (typeof patch.otherCalendars !== 'boolean') throw new StoreError('otherCalendars is true or false');
      s.otherCalendars = patch.otherCalendars;
    }
    if (patch.publishedCalendar !== undefined) {
      if (typeof patch.publishedCalendar !== 'boolean') throw new StoreError('publishedCalendar is true or false');
      s.publishedCalendar = patch.publishedCalendar;
    }
    if (patch.bookingPages !== undefined) {
      if (typeof patch.bookingPages !== 'boolean') throw new StoreError('bookingPages is true or false');
      s.bookingPages = patch.bookingPages;
    }
    if (patch.language !== undefined) s.language = LANGUAGES.includes(patch.language) ? patch.language : DEFAULT_SETTINGS.language;
    if (patch.clock !== undefined) s.clock = String(patch.clock) === '24' ? '24' : '12';
    if (patch.currency !== undefined) {
      const code = String(patch.currency || '').trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(code)) throw new StoreError('a currency is a three-letter code, such as USD');
      // An unknown code is refused, unless it is the one already set (an older value saved as it was, not lost).
      if (!CURRENCIES.has(code) && code !== String(s.currency || '').toUpperCase()) throw new StoreError(`${code} is not a currency this server knows. Choose one from the list, such as USD.`);
      s.currency = code;
    }
    // null/empty picks "Default" (style.css's own built-in palette); any
    // other value must be one of the saved themes' ids.
    if (patch.activeThemeId !== undefined) {
      if (!patch.activeThemeId) s.activeThemeId = null;
      else if (s.themes.some((t) => t.id === patch.activeThemeId)) s.activeThemeId = patch.activeThemeId;
      else throw new StoreError('no such theme');
    }
    if (patch.themeMode !== undefined) {
      if (patch.themeMode !== 'light' && patch.themeMode !== 'dark') throw new StoreError('the mode is light or dark');
      s.themeMode = patch.themeMode;
    }
    if (patch.border !== undefined) s.border = Boolean(patch.border);
    if (patch.borderColor !== undefined && cleanColor(patch.borderColor)) s.borderColor = cleanColor(patch.borderColor);
    if (patch.borderWidth !== undefined && cleanWidth(patch.borderWidth)) s.borderWidth = cleanWidth(patch.borderWidth);
    if (patch.mutedBorder !== undefined) s.mutedBorder = Boolean(patch.mutedBorder);
    if (patch.mutedColor !== undefined && cleanColor(patch.mutedColor)) s.mutedColor = cleanColor(patch.mutedColor);
    if (patch.charBorder !== undefined) s.charBorder = Boolean(patch.charBorder);
    if (patch.charBorderColor !== undefined && cleanColor(patch.charBorderColor)) s.charBorderColor = cleanColor(patch.charBorderColor);
    if (patch.charMutedBorder !== undefined) s.charMutedBorder = Boolean(patch.charMutedBorder);
    if (patch.charMutedColor !== undefined && cleanColor(patch.charMutedColor)) s.charMutedColor = cleanColor(patch.charMutedColor);
    if (patch.charBorderWidth !== undefined && cleanWidth(patch.charBorderWidth)) s.charBorderWidth = cleanWidth(patch.charBorderWidth);
    if (patch.plate !== undefined) s.plate = Boolean(patch.plate);
    if (patch.plateLayout !== undefined && PLATE_LAYOUTS.includes(patch.plateLayout)) s.plateLayout = patch.plateLayout;
    if (patch.plateColor !== undefined && cleanColor(patch.plateColor)) s.plateColor = cleanColor(patch.plateColor);
    if (patch.plateTextColor !== undefined && cleanColor(patch.plateTextColor)) s.plateTextColor = cleanColor(patch.plateTextColor);
    if (patch.plateFontSize !== undefined) {
      const n = Math.round(Number(patch.plateFontSize));
      if (Number.isFinite(n)) s.plateFontSize = Math.max(10, Math.min(40, n));
    }
    if (patch.plateOpacity !== undefined) {
      const n = Math.round(Number(patch.plateOpacity));
      if (Number.isFinite(n)) s.plateOpacity = Math.max(0, Math.min(100, n));
    }
    if (patch.plateTextCase !== undefined && PLATE_TEXT_CASES.includes(patch.plateTextCase)) s.plateTextCase = patch.plateTextCase;
    if (patch.pictureBackground !== undefined) s.pictureBackground = Boolean(patch.pictureBackground);
    if (patch.pictureColor !== undefined && cleanColor(patch.pictureColor)) s.pictureColor = cleanColor(patch.pictureColor);
    if (patch.pictureScale !== undefined) {
      const n = Math.round(Number(patch.pictureScale));
      if (Number.isFinite(n)) s.pictureScale = Math.max(20, Math.min(100, n));
    }
    // Dim/Tint/Tint opacity, identically shaped for each of the three
    // states -- one small helper rather than the same nine-line block
    // written out three times.
    const applyDimTint = (prefix) => {
      if (patch[`${prefix}Dim`] !== undefined) {
        const n = Math.round(Number(patch[`${prefix}Dim`]));
        if (Number.isFinite(n)) s[`${prefix}Dim`] = Math.max(0, Math.min(100, n));
      }
      if (patch[`${prefix}Tint`] !== undefined && cleanColor(patch[`${prefix}Tint`])) s[`${prefix}Tint`] = cleanColor(patch[`${prefix}Tint`]);
      if (patch[`${prefix}TintOpacity`] !== undefined) {
        const n = Math.round(Number(patch[`${prefix}TintOpacity`]));
        if (Number.isFinite(n)) s[`${prefix}TintOpacity`] = Math.max(0, Math.min(100, n));
      }
    };
    applyDimTint('offline');
    applyDimTint('aside');
    applyDimTint('private');
    // The environment's whole lists, stored as sent, in their order, cleaned for shape (ownReactions, ownIcons); removing a
    // built-in entry is allowed and an empty list is kept. `resetLists: true` replaces both with the built-in set
    // (server/default-lists.js): Start again from the built-in set.
    if (patch.resetLists !== undefined) {
      if (patch.resetLists !== true) throw new StoreError('resetLists is true, or left out.');
      if (patch.reactions !== undefined || patch.icons !== undefined) throw new StoreError('Send resetLists or the lists, not both.');
      s.reactions = structuredClone(DEFAULT_REACTION_LIST);
      s.icons = structuredClone(DEFAULT_ICON_LIST);
    }
    if (patch.reactions !== undefined) {
      if (!Array.isArray(patch.reactions)) throw new StoreError('reactions is a list of reactions.');
      if (patch.reactions.length > MAX_ENV_REACTIONS) throw new StoreError(`The reaction list holds at most ${MAX_ENV_REACTIONS} reactions.`);
      // An empty list is the owner's to send (no reactions); a list of which nothing can be read is a mistake, not that.
      const reactions = ownReactions(patch.reactions);
      if (patch.reactions.length && !reactions.length) throw new StoreError('None of those reactions could be read.');
      s.reactions = reactions;
    }
    if (patch.icons !== undefined) {
      if (!Array.isArray(patch.icons)) throw new StoreError('icons is a list of icons.');
      if (patch.icons.length > MAX_ENV_ICONS) throw new StoreError(`The icon list holds at most ${MAX_ENV_ICONS} icons.`);
      // A list with nothing that is an icon at all is refused as one; an entry that is one but names no icon is refused by place.
      if (patch.icons.length && !patch.icons.some((i) => i && typeof i === 'object' && !Array.isArray(i))) throw new StoreError('None of those icons could be read.');
      const blank = patch.icons.findIndex((i) => !i || typeof i !== 'object' || !iconName(i.classes));
      if (blank !== -1) throw new StoreError(`Icon ${blank + 1} names no Font Awesome icon; give its classes, such as fa-solid fa-star.`);
      s.icons = ownIcons(patch.icons);
    }
    Object.assign(this.data.settings, s);
    // Show everyone off: the guest links others made where only an owner may have one now end for good (guestLinkBarred).
    for (const space of this.data.spaces) if (space.guestToken && !space.guestLinkByOwner && this.guestLinkBarred(space)) space.guestToken = null;
    if (clearWords) delete this.data.settings.words;
    if (clearSpaceDefaults) delete this.data.settings.spaceDefaults;
    this.save();
    return this.data.settings;
  }

  // --- themes ---------------------------------------------------------------
  // The same seven base colors (THEME_BASE), named and saved so
  // an admin can switch back to one without re-picking every color, in a
  // light and a dark set. Every one of the seven is required in a set (a
  // half-specified one would fall back to whatever stale value style.css's
  // own default carries for the rest, which reads as a bug once it's a
  // named, switchable thing rather than a single live override).
  sanitizeTheme(t) {
    const light = cleanThemeColors(t?.light);
    const dark = cleanThemeColors(t?.dark);
    if (!light && !dark) return null;
    // Who made it, when it came in from a theme file (documentation/plans/plan-themes.md): plain text up to 60
    // characters, kept so a theme exported again still names them. A theme made in Manage has none.
    const author = cleanAuthor(t.author);
    return { id: t.id, name: cleanThemeName(t.name), ...(author ? { author } : {}), light, dark };
  }

  get themes() {
    return this.data.settings.themes;
  }

  // The product's own theme, the built-in default: its name and both sets, for the chooser.
  get defaultTheme() {
    return this.sanitizeTheme({ ...DEFAULT_THEME, id: null });
  }

  // fields: a name, the mode these colors are for, and the colors.
  addTheme(fields) {
    let id;
    do id = randomKey();
    while (this.data.settings.themes.some((t) => t.id === id));
    const colors = cleanThemeColors(fields);
    if (!colors) throw new StoreError('every color is required');
    const theme = { id, name: cleanThemeName(fields.name), light: null, dark: null, [cleanMode(fields.mode)]: colors };
    this.data.settings.themes.push(theme);
    this.save();
    return theme;
  }

  // Colors in the patch go to its mode's set; a set the theme did not have
  // yet starts from the other one.
  updateTheme(id, patch) {
    const theme = this.data.settings.themes.find((t) => t.id === id);
    if (!theme) throw new StoreError('no such theme', 404);
    if (patch.name !== undefined) theme.name = cleanThemeText(patch.name, 40) || theme.name;
    const mode = cleanMode(patch.mode);
    const set = { ...(theme[mode] || theme.light || theme.dark) };
    let changed = false;
    for (const key of THEME_BASE) {
      if (patch[key] === undefined) continue;
      const c = cleanColor(patch[key]);
      if (c) set[key] = c;
      changed = true;
    }
    for (const key of THEME_OPTIONAL) {
      if (patch[key] === undefined) continue;
      set[key] = cleanColor(patch[key]) || null; // null puts it back on Auto
      changed = true;
    }
    if (changed) theme[mode] = set;
    this.save();
    return theme;
  }

  // A theme read from a theme file (server/theme-file.js has already checked it: { name, author?, light, dark },
  // at least one set whole): added as a new theme with a new id, and a name already in use is never overwritten --
  // it becomes "Name (2)", then "(3)" and so on (plan-themes decision 2). Never changes the active theme or the mode.
  importTheme(fields) {
    if (this.data.settings.themes.length >= MAX_THEMES) throw new StoreError(`This ${this.word('environment')} has ${MAX_THEMES} themes, the most it can hold. Delete one to import another.`);
    const clean = this.sanitizeTheme({ id: null, name: fields.name, author: fields.author, light: fields.light, dark: fields.dark });
    if (!clean || (!clean.light && !clean.dark)) throw new StoreError('This theme has no complete light or dark set: each needs all seven base colors.');
    let id;
    do id = randomKey();
    while (this.data.settings.themes.some((t) => t.id === id));
    const theme = { ...clean, id, name: this.freeThemeName(clean.name) };
    this.data.settings.themes.push(theme);
    this.save();
    return theme;
  }

  // `name`, or "name (2)", "(3)"... when a theme (the default included) already has it, ignoring case; the
  // number always fits inside the 40 characters a name may have.
  freeThemeName(name) {
    const lower = (x) => String(x || '').trim().toLowerCase();
    const taken = new Set([...this.data.settings.themes.map((t) => t.name), DEFAULT_THEME.name].map(lower));
    if (!taken.has(lower(name))) return name;
    for (let n = 2; ; n += 1) {
      const suffix = ` (${n})`;
      const candidate = `${Array.from(name).slice(0, 40 - suffix.length).join('').trimEnd()}${suffix}`; // by code point, as cleanThemeName
      if (!taken.has(lower(candidate))) return candidate;
    }
  }

  removeTheme(id) {
    const theme = this.data.settings.themes.find((t) => t.id === id);
    if (!theme) throw new StoreError('no such theme', 404);
    this.data.settings.themes = this.data.settings.themes.filter((t) => t.id !== id);
    if (this.data.settings.activeThemeId === id) this.data.settings.activeThemeId = null;
    for (const u of this.data.users) if (u.theme === id) delete u.theme; // anyone who chose it follows the environment's again
    this.save();
    return theme;
  }

  // Both of the live theme's sets, for /theme.css to send at once (server/theme-css.js): { light, dark }, a theme
  // with only one set showing it in both modes. The default theme, when no saved theme is live, gives both of its sets.
  // `personal`: a person's own theme id (personTheme) to show instead of the environment's.
  activeThemeSets(personal = null) {
    const s = this.data.settings;
    const wanted = (personal && s.themes.some((t) => t.id === personal) ? personal : null) || s.activeThemeId;
    const theme = wanted ? s.themes.find((t) => t.id === wanted) : null;
    if (!theme) return { light: this.defaultTheme.light, dark: this.defaultTheme.dark };
    return { light: theme.light || theme.dark || null, dark: theme.dark || theme.light || null };
  }

  // The eight colours of the environment's theme, in the mode it opens in: what a space nobody coloured takes its colour from
  // (server/tints.js spaceTone). One answer for everyone, whatever theme or mode a person has chosen for themselves.
  spaceTones() {
    const mode = cleanMode(this.data.settings.themeMode);
    return tonesOf(this.activeThemeSets()[mode], mode);
  }

  // A person's own light or dark (GitHub #62): 'light' or 'dark', or null to follow the environment's default mode
  // again (the key is then left off the account altogether). Anything else is refused and nothing changes.
  setThemeMode(key, mode) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    if (mode !== null && mode !== 'light' && mode !== 'dark') throw new StoreError('the mode is light or dark, or null to follow the default');
    if (mode === null) delete user.themeMode;
    else user.themeMode = mode;
    this.markStarted(key, 'mode');
    this.save();
    return user.themeMode || null;
  }

  // A person's own theme (decision 13): the id of the theme they chose, or null while they follow the environment's. A
  // theme the owner has since deleted reads as none.
  personTheme(user) {
    const id = user && typeof user.theme === 'string' ? user.theme : null;
    return id && this.data.settings.themes.some((t) => t.id === id) ? id : null;
  }

  // Their own theme, chosen among the environment's themes (never free-form: an id from the list, or null to follow the
  // environment's again, which leaves the key off the account). Answers the id now kept.
  setPersonTheme(key, id) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    if (id !== null) {
      if (typeof id !== 'string' || !this.data.settings.themes.some((t) => t.id === id)) throw new StoreError(`That theme is not one of this ${this.word('environment')}'s themes.`);
    }
    if (id === null) delete user.theme;
    else user.theme = id;
    this.save();
    return user.theme || null;
  }

  // A person's colour grid (plan-colour-picker.md, decision 23): the list they keep, or null while they have never edited it.
  colorGrid(user) {
    return user && Array.isArray(user.colorGrid) ? user.colorGrid.map((c) => ({ color: c.color, opacity: c.opacity })) : null;
  }

  // Replaces their whole grid with `list`, checked first (colorGridProblem); a refusal changes nothing. Answers the list kept.
  setColorGrid(key, list) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    const problem = colorGridProblem(list);
    if (problem) throw new StoreError(problem);
    user.colorGrid = list.map((c) => ({ color: c.color, opacity: c.opacity }));
    this.save();
    return this.colorGrid(user);
  }

  // A person's Recent colours (Thomas, 2026-11-22): the list they keep, newest first, or null while it has never been written.
  colorRecent(user) {
    return user && Array.isArray(user.colorRecent) ? user.colorRecent.map((c) => ({ color: c.color, opacity: c.opacity })) : null;
  }

  // Replaces their whole Recent list with `list`, checked first (colorRecentProblem); a refusal changes nothing. Answers the list kept.
  setColorRecent(key, list) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    const problem = colorRecentProblem(list);
    if (problem) throw new StoreError(problem);
    user.colorRecent = list.map((c) => ({ color: c.color, opacity: c.opacity }));
    this.save();
    return this.colorRecent(user);
  }

  // A person's pinned projects, oldest pin first (the ids as stored; the route keeps only those they are still in).
  pinnedSpaces(user) {
    return user && Array.isArray(user.pinnedSpaces) ? [...user.pinnedSpaces] : [];
  }

  // Replaces their pinned list with `list` (at most MAX_PINNED space ids, no repeat); an empty list leaves the field off.
  setPinnedSpaces(key, list) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    const clean = cleanPinned(list);
    if (clean.length) user.pinnedSpaces = clean;
    else delete user.pinnedSpaces;
    this.save();
    return this.pinnedSpaces(user);
  }

  // A user's video-box settings with the server defaults filled in.
  effectivePlayer(user) {
    const s = this.data.settings;
    return {
      border: s.border,
      borderColor: s.borderColor,
      borderWidth: s.borderWidth || DEFAULT_SETTINGS.borderWidth,
      mutedBorder: s.mutedBorder !== false,
      mutedColor: s.mutedColor || DEFAULT_SETTINGS.mutedColor,
      plate: Boolean(s.plate),
      plateLayout: PLATE_LAYOUTS.includes(s.plateLayout) ? s.plateLayout : DEFAULT_SETTINGS.plateLayout,
      plateColor: s.plateColor || DEFAULT_SETTINGS.plateColor,
      plateTextColor: s.plateTextColor || DEFAULT_SETTINGS.plateTextColor,
      plateFontSize: s.plateFontSize || DEFAULT_SETTINGS.plateFontSize,
      plateOpacity: s.plateOpacity ?? DEFAULT_SETTINGS.plateOpacity,
      plateTextCase: PLATE_TEXT_CASES.includes(s.plateTextCase) ? s.plateTextCase : DEFAULT_SETTINGS.plateTextCase,
      charBorder: Boolean(s.charBorder),
      charBorderColor: s.charBorderColor || DEFAULT_BORDER_COLOR,
      charMutedBorder: Boolean(s.charMutedBorder),
      charMutedColor: s.charMutedColor || '#b8503f',
      charBorderWidth: s.charBorderWidth || 6,
      pictureBackground: Boolean(s.pictureBackground),
      pictureColor: s.pictureColor || DEFAULT_SETTINGS.pictureColor,
      pictureScale: s.pictureScale || 100,
    };
  }

  // --- users --------------------------------------------------------------

  get users() {
    return this.data.users;
  }

  userByKey(key) {
    return this.data.users.find((u) => u.key === key) || null;
  }

  userByLogin(login) {
    const wanted = cleanLogin(login);
    return this.data.users.find((u) => u.login === wanted) || null;
  }

  userByLinkToken(token) {
    if (!token) return null;
    return this.data.users.find((u) => u.linkToken && !u.agent && u.linkToken === token) || null;
  }

  // The person whose calendar feed token hashes to `hash` (hex SHA-256), or null.
  userByFeedHash(hash) {
    if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash)) return null;
    return this.data.users.find((u) => u.calendarFeed?.hash === hash) || null;
  }

  // A new feed address for this person, replacing any old one (the caller made the token and gives its hash), or none
  // (null). Touches nothing else: a feed signs nobody in.
  setCalendarFeed(key, hash) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    if (hash === null) {
      if (!user.calendarFeed) return null;
      delete user.calendarFeed;
    } else {
      if (!/^[0-9a-f]{64}$/.test(String(hash))) throw new StoreError('a feed is kept by its hash');
      user.calendarFeed = { hash, made: new Date().toISOString(), readAt: null };
    }
    this.save();
    return user.calendarFeed || null;
  }

  // A read of the feed: kept at most once an hour, so a calendar app polling it does not rewrite app.json each time.
  noteCalendarFeedRead(key, now = Date.now()) {
    const feed = this.userByKey(key)?.calendarFeed;
    if (!feed) return;
    if (feed.readAt && now - Date.parse(feed.readAt) < 60 * 60 * 1000) return;
    feed.readAt = new Date(now).toISOString();
    this.save();
  }

  // --- other calendars (plan-google-calendar.md, Part 2) --------------------------------------------------------
  // Each { id, name, url, readAt, error }, `url` already sealed by the caller (server/index.js holds the key). The
  // events read from them are never kept here.

  externalCalendarsOf(key) {
    return this.userByKey(key)?.externalCalendars || [];
  }

  addExternalCalendar(key, { name, url }) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    const list = user.externalCalendars || [];
    if (list.length >= MAX_EXTERNAL_CALENDARS) throw new StoreError('You can add up to five calendars.');
    if (typeof url !== 'string' || !url.startsWith('aesgcm$')) throw new StoreError('a calendar address is kept sealed');
    let id;
    do id = randomToken(6);
    while (list.some((c) => c.id === id));
    const calendar = { id, name: cleanText(name, 40) || 'Calendar', url, readAt: null, error: null };
    user.externalCalendars = [...list, calendar];
    this.save();
    return calendar;
  }

  removeExternalCalendar(key, id) {
    const user = this.userByKey(key);
    const list = user?.externalCalendars || [];
    if (!list.some((c) => c.id === id)) return false;
    user.externalCalendars = list.filter((c) => c.id !== id);
    if (!user.externalCalendars.length) delete user.externalCalendars;
    this.save();
    return true;
  }

  // A read of one: its time and its error (null when it went well). Written when the error changes, and otherwise at
  // most once an hour, so a read every 30 minutes does not rewrite app.json each time.
  noteExternalCalendarRead(key, id, { readAt = null, error = null } = {}, now = Date.now()) {
    const calendar = this.externalCalendarsOf(key).find((c) => c.id === id);
    if (!calendar) return null;
    const changed = (calendar.error || null) !== (error || null);
    const due = readAt && (!calendar.readAt || now - Date.parse(calendar.readAt) >= 60 * 60 * 1000);
    if (readAt) calendar.readAt = readAt;
    calendar.error = error || null;
    if (changed || due) this.save();
    return calendar;
  }

  newKey() {
    let key;
    do key = randomKey();
    while (this.userByKey(key));
    return key;
  }

  // A member is never called by the guest mark ("Anna (Guest)"), so no one can pass as a guest, or a guest as them.
  // Checked on the name as it will be kept (cleaned and cut to 40 first), so a long name or a hidden character can't hide the mark.
  checkDisplayName(displayName) {
    if (displayName !== undefined && displayName !== null && typeof displayName !== 'string') throw new StoreError('A name is text.');
    if (typeof displayName === 'string' && endsWithGuestMark(cleanDisplayName(displayName), this.word('guest'))) throw new StoreError(`A name can't end in (${this.word('guest')}).`);
    // Nor in "(agent)", which only an agent's account is shown with, nor with the activity list's own words in it.
    if (typeof displayName === 'string' && hasCarriedWords(cleanDisplayName(displayName))) throw new StoreError("A name can't have \"carried out by\" in it.");
    if (typeof displayName === 'string' && endsWithSetupMark(cleanDisplayName(displayName))) throw new StoreError("A name can't end in (set-up agent).");
    if (typeof displayName === 'string' && hasPersonsAgentMark(cleanDisplayName(displayName), () => this.data.users.filter((u) => !u.agent).flatMap((u) => [u.displayName, u.login]))) throw new StoreError("A name can't end in (someone's agent).");
    if (typeof displayName === 'string' && endsWithAgentMark(cleanDisplayName(displayName))) throw new StoreError("A name can't end in (agent).");
  }

  addUser({ login, displayName, role, passwordHash, hostAdmin, firstPassword, demo, born, askBorn }) {
    const cleaned = cleanLogin(login);
    if (!cleaned) throw new StoreError('username is required');
    if (role !== undefined && !hostAdmin && !ASSIGNABLE_ROLES.includes(role)) throw new StoreError('role must be owner or member');
    if (this.userByLogin(cleaned)) throw new StoreError('that username is taken');
    this.checkDisplayName(displayName);
    this.checkDisplayName(cleanDisplayName(displayName) || cleaned); // the name as it will be kept, the login when none is sent
    if (!hostAdmin) this.checkDisplayName(cleaned); // a login is shown, and is a name when the name is cleared
    const user = this.sanitizeUser({
      key: this.newKey(),
      login: cleaned,
      displayName: displayName || cleaned,
      role,
      passwordHash: passwordHash || null,
      hostAdmin,
      firstPassword,
      demo: demo === true,
      born,
      askBorn,
      images: {},
      createdAt: new Date().toISOString(),
    });
    this.data.users.push(user);
    this.save();
    return user;
  }

  // A new agent account (plan-agent-access.md, decision 1): a member with no password, personal link or second factor, named
  // `displayName` (default "Claude"). Its login is made here and is never one anybody can sign in with: no door accepts
  // an agent. It is in no space until it is added to one. `onBehalfOf`: the key of the person it belongs to
  // (plan-agent-owners.md), who has at most `max` of them; the name gets the next free number when they have one of that
  // name. `kind: 'setup'` makes a set-up agent (plan-admin-agent.md), which belongs to nobody and is in no space until it
  // makes one. Neither the kind nor the person ever changes.
  addAgent({ displayName, kind, onBehalfOf, madeBy, max = Infinity } = {}) {
    if (displayName !== undefined && displayName !== null && typeof displayName !== 'string') throw new StoreError("An agent's name is text.");
    if (kind !== undefined && kind !== 'setup') throw new StoreError(`kind is setup, or left out for an agent that works in ${this.word('space', { many: true })}.`);
    const name = cleanDisplayName(displayName || '') || 'Claude';
    this.checkDisplayName(name);
    if (kind === 'setup' && onBehalfOf !== undefined) throw new StoreError('A set-up agent belongs to nobody.');
    if (kind !== 'setup') {
      const person = this.userByKey(onBehalfOf);
      if (!person || person.agent) throw new StoreError('An agent belongs to a person here.');
      if (this.agentsOf(onBehalfOf).length >= max) throw new StoreError('You have connected as many agents as you can. Delete one first.', 409);
    }
    const key = this.newKey();
    const user = this.sanitizeUser({ key, login: `agent-${key}`, displayName: kind === 'setup' ? name : this.freeAgentName(onBehalfOf, name), role: 'member', agent: true, ...(kind === 'setup' ? { kind, madeBy } : { onBehalfOf }), images: {}, createdAt: new Date().toISOString() });
    if (this.userByLogin(user.login)) throw new StoreError('that username is taken');
    this.data.users.push(user);
    try { this.save(); } catch (err) { this.data.users = this.data.users.filter((u) => u !== user); throw err; } // not written: not made
    return user;
  }

  // An agent's first call: kept for good, so its status still reads Active after it is connected again. Written once; a write that
  // fails leaves the call alone, and the next save has it.
  agentUsed(key) {
    const agent = this.userByKey(key);
    if (!agent?.agent || agent.used) return;
    agent.used = true;
    try { this.save(); } catch (err) { console.error(`An agent's first use could not be written: ${err.message}`); }
  }

  // The app (its client id) that signed in as this agent; null when a pasted token took its place. An app is one agent's at a time
  // among those `person` may connect: their own, and the set-up agents when they have an owner's rights (`owner`). It only says where the
  // approval page starts, so a write that fails leaves the sign-in alone, and the next save has it.
  setAgentClient(key, client, { person = null, owner = false, address = null, mine = () => false } = {}) {
    const agent = this.userByKey(key);
    if (!agent?.agent) throw new StoreError('Only an agent has an app.');
    if (client === null && !agent.client) return;
    if (client !== null) for (const a of this.data.users) if (a.agent && a.client === client && (a.kind === 'setup' ? owner : a.onBehalfOf === person)) delete a.client;
    if (client === null) delete agent.client;
    else agent.client = client;
    // The connector address it was signed in on (/mcp/<id>, issue #2269) is its own from now, among the same person's agents.
    if (address) {
      for (const a of this.data.users) if (a.agent && a.address === address && mine(a)) delete a.address;
      agent.address = address;
    }
    try { this.save(); } catch (err) { console.error(`The app an agent signed in with could not be written: ${err.message}`); }
  }

  // The ordinary agents that belong to this person.
  agentsOf(key) {
    return key ? this.data.users.filter((u) => u.agent && u.onBehalfOf === key) : [];
  }

  // The accounts that take a member's seat in the environment's plan: everyone but the ordinary agents, who come with their person.
  memberCount() {
    return this.data.users.filter((u) => !u.agent || u.kind === 'setup').length;
  }

  // Whose an agent is, for a record of what it did to keep with it (server/agent-whose.js), so the record still says so once
  // the account is gone: { name, person, personName }, or { name, kind: 'setup', madeBy }; null for anyone else. An agent deleted while a
  // request of its own still waited on something (a service's answer, a file arriving) is said as it was when it was deleted, so
  // what that request then writes is named too.
  whoseAgent(key) {
    const agent = typeof key === 'string' ? this.userByKey(key) : null;
    if (!agent) return this.goneAgents.get(key) || null;
    if (!agent.agent) return null;
    const person = agent.kind === 'setup' ? null : this.userByKey(agent.onBehalfOf);
    return { name: agent.displayName, ...(agent.kind === 'setup' ? { kind: 'setup', ...(agent.madeBy ? { madeBy: agent.madeBy } : {}) } : person ? { person: person.key, personName: person.displayName } : {}) };
  }

  // The agent `key`, as { key, displayName, agent: true, kind?, madeBy?, onBehalfOf?, personName? }: its account, or once that is gone
  // what the record it is asked for kept of it (`whose`; `gone: true`); null for anyone else.
  agentByKey(key, whose = null) {
    const user = typeof key === 'string' ? this.userByKey(key) : null;
    if (user) return user.agent ? user : null;
    if (!whose) return null;
    return { key, displayName: whose.name, agent: true, gone: true, ...(whose.kind ? { kind: whose.kind } : {}), ...(whose.madeBy ? { madeBy: whose.madeBy } : {}), ...(whose.person ? { onBehalfOf: whose.person, personName: whose.personName } : {}) };
  }

  // The members a space may have, of `keys`: an ordinary agent only while its person is one (plan-agent-owners.md, choice 12), so
  // an agent goes with its person and is added again by them. And only one that is in the space already (`had`) or belongs to who
  // makes the space (`maker`): a list never puts an agent in, so an older list saved again brings back none that was taken off.
  // Its person adds it to a space that is there (addAgentToSpace). A set-up agent belongs to nobody and is listed as anyone is.
  withAgentsPeople(keys, { had = [], maker = null } = {}) {
    return keys.filter((k) => { const person = this.userByKey(k)?.onBehalfOf; return !person || (keys.includes(person) && (had.includes(k) || person === maker)); });
  }

  // Puts an ordinary agent in a space its person is in. The caller has asked that it is its person who does (index.js, spaceForOwnAgent).
  addAgentToSpace(id, key) {
    const space = this.data.spaces.find((r) => r.id === id);
    const agent = this.userByKey(key);
    if (!space) throw new StoreError(`no such ${this.word('space')}`, 404);
    if (!agent?.onBehalfOf || !space.members.includes(agent.onBehalfOf)) throw new StoreError(`An agent goes only in ${this.word('space', { many: true })} its person is in.`, 403);
    if (!space.members.includes(key)) { space.members.push(key); this.save(); }
    return this.spaceById(id);
  }

  // `name` for an agent of `person`, with the next free number when another of their agents (never `except`, the one being
  // renamed) is called that already, however it is spelled: "Claude", "Claude 2", "Claude 3" (plan-agent-owners.md, choice 20).
  freeAgentName(person, name, except = null) {
    const taken = new Set(this.agentsOf(person).filter((a) => a.key !== except).map((a) => nameSkeleton(a.displayName)));
    if (!taken.has(nameSkeleton(name))) return name;
    const numbered = /^(.*\S)\s+(\d{1,3})$/u.exec(name);
    const base = numbered ? numbered[1] : name;
    for (let n = numbered ? Number(numbered[2]) + 1 : 2; ; n += 1) {
      const next = `${base.slice(0, DISPLAY_NAME_MAX - String(n).length - 1).trim()} ${n}`;
      if (!taken.has(nameSkeleton(next))) return next;
    }
  }

  // Turns an agent off (its token answers 401) or on again. Only an agent. `byOwner`: an owner did it to someone else's, which
  // stays so (`offByOwner`) until it is turned on, and stops its person making or connecting any (`agentsOff` on the person). That
  // ends when the last of theirs an owner turned off is on again, or by letAgentsAgain; deleting the agent never ends it.
  setAgentOff(key, off, { byOwner = false } = {}) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    if (!user.agent) throw new StoreError('Only an agent can be turned off.');
    if (typeof off !== 'boolean') throw new StoreError('off is true or false');
    const person = user.kind === 'setup' ? null : this.userByKey(user.onBehalfOf);
    if (off) {
      user.off = true;
      if (byOwner && person) { user.offByOwner = true; person.agentsOff = true; }
    } else {
      const held = user.offByOwner === true;
      delete user.off;
      delete user.offByOwner;
      if (held && !this.agentsOf(person.key).some((a) => a.offByOwner)) delete person.agentsOff;
    }
    this.save();
    return user;
  }

  // An owner lets a person make and connect agents again; what is off stays off.
  letAgentsAgain(key) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    delete user.agentsOff;
    this.save();
    return user;
  }

  // The limits an owner set that hold for this agent, or null: its person's, or a set-up agent's own.
  agentLimitsOf(agent) {
    return (agent?.kind === 'setup' ? agent.limits : this.userByKey(agent?.onBehalfOf)?.agentLimits) || null;
  }

  // An agent's limits (plan-agent-limits.md), kept with its person for all their agents: `limits` as changeAgentLimits worked it out (null: back to the default).
  setAgentLimits(key, limits) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    if (!user.agent) throw new StoreError('Only an agent has limits.');
    const kept = cleanAgentLimits(limits);
    const holder = user.kind === 'setup' ? user : this.userByKey(user.onBehalfOf);
    const field = user.kind === 'setup' ? 'limits' : 'agentLimits';
    if (kept) holder[field] = kept;
    else delete holder[field];
    this.save();
    return user;
  }

  updateUser(key, patch) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    // An agent is a member and nothing more, and has no sign-in of its own (plan-agent-access.md, "The agent account").
    // Its login is the one it was made with (agent-<key>), so no ADMIN_LOGIN and no person's login is ever an agent's.
    if (user.agent && ((patch.role !== undefined && patch.role !== 'member') || patch.passwordHash || patch.linkToken || (patch.login !== undefined && cleanLogin(patch.login) !== user.login))) throw new StoreError(AGENT_CANT_BE);
    // The admin's sign-in is the host's (the stand-in) or the server start's (ADMIN_LOGIN and ADMIN_PASSWORD), never
    // an owner's to change: its role, login, password and personal link are refused here.
    if (user.role === 'admin') {
      const serverAdmin = !user.hostAdmin;
      if (patch.role !== undefined && patch.role !== user.role) throw new StoreError(serverAdmin ? "this account is the server's admin, so its role can't be changed here" : "this account is the host admin's, so its role can't be changed here");
      if ((patch.login !== undefined && cleanLogin(patch.login) !== user.login) || patch.passwordHash !== undefined || patch.linkToken) {
        throw new StoreError(serverAdmin ? "this account is the server's admin: it signs in with ADMIN_LOGIN and ADMIN_PASSWORD, so its sign-in can't be changed here" : "this account signs in through the host console, so its sign-in can't be changed here");
      }
    }
    // Checked into a draft, applied at the end: a refused field changes nothing.
    const draft = { ...user };
    if (patch.login !== undefined) {
      const cleaned = cleanLogin(patch.login);
      if (!cleaned) throw new StoreError('username is required');
      const other = this.userByLogin(cleaned);
      if (other && other.key !== key) throw new StoreError('that username is taken');
      if (cleaned !== user.login) this.checkDisplayName(cleaned); // as addUser: a login is shown, and is a name when the name is cleared
      draft.login = cleaned;
    }
    if (patch.displayName !== undefined) {
      this.checkDisplayName(patch.displayName);
      const name = cleanDisplayName(patch.displayName) || draft.login;
      this.checkDisplayName(name);
      draft.displayName = user.onBehalfOf ? this.freeAgentName(user.onBehalfOf, name, key) : name;
    }
    if (patch.role !== undefined && patch.role !== user.role) {
      if (!ASSIGNABLE_ROLES.includes(patch.role)) throw new StoreError('role must be owner or member');
      draft.role = patch.role;
    }
    if (patch.passwordHash !== undefined) draft.passwordHash = patch.passwordHash || null;
    if (patch.linkToken !== undefined) draft.linkToken = patch.linkToken || null;
    if (draft.passwordHash !== user.passwordHash || draft.linkToken !== user.linkToken) draft.signOut = newSignOut();
    Object.assign(user, draft);
    if (patch.noLongerDemo && user.demo) { delete user.demo; user.askBorn = true; } // a person's account now: asked at their next sign-in
    if (user.passwordHash) delete user.firstPassword; // a password set any other way ends a first-password link
    this.save();
    return user;
  }

  // --- agreements (plan-access-bundle.md, step 1) -------------------------------------------------------------------
  // Records that this account agrees to the current version of each of `docs` ([{ id, version }], the server's own
  // texts, never a request's): one entry per text and version, so agreeing again adds nothing. Only ever added to here;
  // nothing else writes `agreed`. Returns the account.
  recordAgreement(key, docs, at = new Date().toISOString()) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    const had = user.agreed || [];
    const fresh = docs.filter((d) => !had.some((a) => a.doc === d.id && a.version === d.version));
    if (!fresh.length) return user;
    const agreed = cleanAgreed([...had, ...fresh.map((d) => ({ doc: d.id, version: d.version, at }))]);
    if (!hasAgreed(agreed, docs)) throw new StoreError('that is not one of the texts');
    user.agreed = agreed;
    this.save();
    return user;
  }

  // --- age (plan-minors.md, step 1; server/age.js) --------------------------------------------------------------------
  // Keeps this account's birth date, or (`null`) closes it for being under 13, which keeps no date. The caller has read the age.
  setBorn(key, { born = null, closed = false }) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    if (neverAsked(user)) throw new StoreError('This account has no birth date.');
    if (born !== null && !cleanDay(born)) throw new StoreError('That is not a date.');
    delete user.born;
    delete user.ageClosed;
    delete user.askBorn;
    if (closed) user.ageClosed = new Date().toISOString();
    else if (born !== null) user.born = born;
    this.save();
    return user;
  }

  // Whether an account is held back: in no space's people and on no list, though its memberships stay stored. `heldBack` answers it for a
  // person (index.js sets it where a birth date is asked); null, as on every other server, and nobody is. An ordinary agent goes with its person.
  isHeld(user) {
    if (!this.heldBack || !user) return false;
    return this.heldBack((user.agent && user.onBehalfOf && this.userByKey(user.onBehalfOf)) || user);
  }

  // The keys a list of people may hold.
  keysHere() {
    return new Set((this.heldBack ? this.data.users.filter((u) => !this.isHeld(u)) : this.data.users).map((u) => u.key));
  }

  // --- the welcome note (GitHub #870) -------------------------------------------------------------------------------
  // The note as stored ({ text, updatedAt, by }) or null.
  get welcomeNote() {
    const n = this.data.settings.welcomeNote;
    return n && typeof n.text === 'string' && n.text ? n : null;
  }

  // Writes the note (text already cleaned; '' removes it). Marks nobody as seen or unseen.
  setWelcomeNote(text, by) {
    this.data.settings.welcomeNote = text ? { text, updatedAt: new Date().toISOString(), by: typeof by === 'string' ? by : null } : null;
    this.save();
    return this.welcomeNote;
  }

  // Whether this person has marked the note read.
  welcomeSeen(key) {
    return Boolean(this.userByKey(key)?.welcomeSeen);
  }

  markWelcomeSeen(key, at = new Date().toISOString()) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    if (!user.welcomeSeen) { user.welcomeSeen = at; this.save(); }
    return user.welcomeSeen;
  }

  // What this person did with Get started on Today, in place of what was kept (server/get-started.js). Answers the user.
  // Notes on the account that a step of Get started has been done (server/get-started.js), where nothing else stored says so.
  markStarted(key, step) {
    const user = this.userByKey(key);
    if (!user || user.agent || cleanGetStarted(user.getStarted)?.[step]) return;
    this.setGetStarted(key, { ...cleanGetStarted(user.getStarted), [step]: true });
  }

  setGetStarted(key, value) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    const clean = cleanGetStarted(value);
    if (clean) user.getStarted = clean; else delete user.getStarted;
    this.save();
    return user;
  }

  // An owner saved the name, the home icon or the theme once: Get started's "Name it and choose its look" is done.
  markLookSaved() {
    if (this.data.settings.lookSaved === true) return;
    this.data.settings.lookSaved = true;
    this.save();
  }

  // --- a space's welcome note (plan-entering.md, "The space's welcome note, 2026-12-01") ---------------------------------
  // The note as stored on the space ({ text, updatedAt, by }) or null. Written by updateSpace({ welcomeNote }).
  spaceWelcomeNote(id) {
    const n = this.spaceById(id)?.welcomeNote;
    return n && typeof n.text === 'string' && n.text ? n : null;
  }

  // How often the space's note is shown: { show: 'off'|'always'|'once'|'every', every: 2..99 }, the defaults when none is stored.
  spaceWelcomeHow(id) {
    const s = this.spaceById(id);
    return { show: welcomeNoteLib.cleanShow(s?.welcomeShow), every: welcomeNoteLib.cleanEvery(s?.welcomeEvery) };
  }

  // The version of the space's current note text, or null with no note.
  spaceWelcomeVersion(id) {
    const n = this.spaceWelcomeNote(id);
    return n ? welcomeNoteLib.version(n.text) : null;
  }

  // Whether this person has read the space's current text (a changed text is not read).
  spaceWelcomeSeen(key, id) {
    const v = this.spaceWelcomeVersion(id);
    return Boolean(v) && this.userByKey(key)?.welcomeSpaces?.[id]?.v === v;
  }

  // Whether the note is due for this person now, by the space's choice (the rule is in plan-entering.md, "How often").
  // `visit`: this call is one entry into the space, so a visit is counted first (only for 'every'; the others keep no count).
  spaceWelcomeDue(key, id, { visit = false } = {}) {
    const note = this.spaceWelcomeNote(id);
    const user = this.userByKey(key);
    if (!note || !user) return false;
    const { show, every } = this.spaceWelcomeHow(id);
    if (show === 'off') return false;
    if (show === 'always') return true;
    if (show === 'once') return !this.spaceWelcomeSeen(key, id);
    let rec = user.welcomeSpaces?.[id];
    if (visit) {
      if (!user.welcomeSpaces) user.welcomeSpaces = {};
      rec = user.welcomeSpaces[id] = { ...(rec || {}), n: Math.min((rec?.n || 0) + 1, VISITS_MAX) };
      this.save();
    }
    if (!this.spaceWelcomeSeen(key, id)) return true; // a text they have not read is shown at once
    return ((rec?.n || 1) - 1) % every === 0; // the first visit, then every Nth
  }

  // Marks the current text read by this person; the visit count is kept.
  markSpaceWelcomeSeen(key, id) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    if (!this.spaceById(id)) throw new StoreError(`no such ${this.word('space')}`, 404);
    const v = this.spaceWelcomeVersion(id);
    if (!v) return true;
    if (user.welcomeSpaces?.[id]?.v !== v) {
      user.welcomeSpaces = cleanWelcomeSpaces({ ...(user.welcomeSpaces || {}), [id]: { ...(user.welcomeSpaces?.[id] || {}), v } });
      this.save();
    }
    return true;
  }

  // --- a person's GitHub account (plan-github-full-sync.md, section 4) ---------------------------------------------
  // Only the person's own routes read or change it (GET, POST and DELETE /api/me/github) and the issue pull reads the map of ids;
  // it is never in another person's answer, an agent's, an export (environment-export.js leaves it out) or a log line.

  // Links `key`'s person to GitHub account { id, login }: { ok: true, github } or { ok: false, taken: true } when someone else here
  // has that id already. An agent never links (null). Relinking the same id refreshes its login and time.
  linkGithub(key, { id, login }, at = new Date().toISOString()) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    const github = cleanGithub({ id, login, at });
    if (user.agent || !github) return null;
    if (this.data.users.some((u) => u.key !== key && u.github && u.github.id === github.id)) return { ok: false, taken: true };
    user.github = github;
    this.save();
    return { ok: true, github };
  }

  unlinkGithub(key) {
    const user = this.userByKey(key);
    if (!user || !user.github) return false;
    delete user.github;
    this.save();
    return true;
  }

  // --- a person's email address and notice switches (plan-added-notices.md, step 5) ----------------------------------------
  // Only the person's own routes (PUT and DELETE /api/me/email, PATCH /api/me/notices, the confirm and turn-off links) change
  // them. An address is never looked up: two accounts may share one.

  // Sets `key`'s address: a new one is unconfirmed; the same one (any letter case) keeps its confirmation. Answers the user.
  setEmail(key, address) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    if (user.agent || user.hostAdmin) throw new StoreError('This account has no email address.', 403);
    const clean = cleanEmailAddress(address);
    if (!clean) throw new StoreError('Give your email address, such as ana@example.com.');
    const same = typeof user.email === 'string' && user.email.toLowerCase() === clean.toLowerCase();
    if (!same) delete user.emailConfirmed;
    user.email = clean;
    this.save();
    return user;
  }

  // Takes the address and its confirmation off. Answers whether there was one.
  removeEmail(key) {
    const user = this.userByKey(key);
    if (!user || !user.email) return false;
    delete user.email;
    delete user.emailConfirmed;
    this.save();
    return true;
  }

  // Marks the address confirmed, at `at`. Answers the user.
  confirmEmail(key, at = new Date().toISOString()) {
    const user = this.userByKey(key);
    if (!user || !user.email) throw new StoreError('no such address', 404);
    user.emailConfirmed = at;
    this.save();
    return user;
  }

  // Their switches, every kind and both ways: { added: { bell, email }, role: {...}, named: {...} }.
  noticeSwitches(user) {
    const stored = user && cleanNotices(user.notices);
    return Object.fromEntries(NOTICE_KINDS.map((k) => [k, { bell: stored ? stored[k].bell : true, email: stored ? stored[k].email : true }]));
  }

  // Applies `patch` ({ <kind>: { bell?, email? } }, already checked by the route) and answers the switches.
  setNoticeSwitches(key, patch) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    const next = this.noticeSwitches(user);
    for (const [kind, ways] of Object.entries(patch || {})) {
      if (!NOTICE_KINDS.includes(kind) || !ways || typeof ways !== 'object') continue;
      for (const way of NOTICE_WAYS) if (typeof ways[way] === 'boolean') next[kind][way] = ways[way];
    }
    const clean = cleanNotices(next);
    if (clean) user.notices = clean; else delete user.notices;
    this.markStarted(key, 'notices');
    this.save();
    return this.noticeSwitches(user);
  }

  // Map(GitHub account id -> person key) of everyone here who linked one: what the issue pull matches assignees by.
  githubLinks() {
    return new Map(this.data.users.filter((u) => u.github && !u.agent).map((u) => [u.github.id, u.key]));
  }

  // The pull saw these accounts ([{ id, login }]): a linked person whose account now has another login (renamed on GitHub) keeps
  // the link, with the new login stored. Answers how many changed.
  refreshGithubLogins(accounts) {
    let changed = 0;
    for (const a of Array.isArray(accounts) ? accounts : []) {
      const fresh = a && cleanGithub({ id: a.id, login: a.login, at: new Date().toISOString() });
      if (!fresh) continue;
      const user = this.data.users.find((u) => u.github && u.github.id === fresh.id);
      if (user && user.github.login !== fresh.login) { user.github = { ...user.github, login: fresh.login }; changed += 1; }
    }
    if (changed) this.save();
    return changed;
  }

  // --- the first password (plan-first-password.md) ----------------------------------------------------------------
  // A new owner made with no password holds firstPassword: the SHA-256 of a one-time token and when it ends. Each
  // method is synchronous from its check to its write, so one token can be used once only.

  // Whether an owner here is still waiting to set their first password (the link used or not, ended or not).
  awaitingFirstPassword() {
    return this.data.users.some((u) => u.firstPassword);
  }

  // A new link for an owner with no password, replacing any old one (and so ending it, and any step begun from it).
  setFirstPassword(key, { hash, expiresAt }) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    if (user.role !== 'owner' || user.hostAdmin || user.passwordHash) throw new StoreError('only an owner with no password can have a first-password link');
    const next = cleanFirstPassword({ firstPassword: { hash, expiresAt } });
    if (!next?.hash) throw new StoreError('a first-password link is kept by its hash and its end');
    user.firstPassword = next;
    this.save();
    return next;
  }

  // Uses a link: the owner here whose unused link has this hash, has not ended, and who still has no password. The hash
  // is removed at once and a random id for this use (the claim) kept instead, with its time. Returns
  // { user, claim, claimedAt }, or null for any other case.
  claimFirstPassword(hash, now = Date.now()) {
    if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash)) return null;
    const user = this.data.users.find((u) => u.firstPassword?.hash === hash);
    if (!user || user.role !== 'owner' || user.hostAdmin || user.passwordHash) return null;
    const ends = Date.parse(user.firstPassword.expiresAt);
    if (!(ends > now)) return null;
    const claim = crypto.randomBytes(16).toString('hex');
    const claimedAt = new Date(now).toISOString();
    user.firstPassword = { claim, claimedAt, expiresAt: user.firstPassword.expiresAt };
    this.save();
    return { user, claim, claimedAt };
  }

  // Sets the first password of the owner whose link's current claim is `claim`, and removes the link. Returns the
  // account, or null when it is not (or no longer) that claim.
  finishFirstPassword(key, claim, passwordHash) {
    const user = this.userByKey(key);
    if (!user || user.role !== 'owner' || user.hostAdmin || user.passwordHash) return null;
    if (typeof claim !== 'string' || !user.firstPassword?.claim || user.firstPassword.claim !== claim) return null;
    if (typeof passwordHash !== 'string' || !passwordHash) return null;
    user.passwordHash = passwordHash;
    user.signOut = newSignOut();
    delete user.firstPassword;
    this.save();
    return user;
  }

  // --- two-step sign-in (documentation/plans/plan-mfa.md) -------------------------------------------------
  // The secret and the recovery codes arrive already encrypted/hashed (server/index.js, server/auth.js) --
  // this class only ever stores and returns exactly what it is given, the same separation passwordHash
  // already keeps.

  // Kept unconfirmed until mfaEnable; another start simply replaces it (server/index.js drops one over an
  // hour old rather than sweeping it here).
  mfaStart(key, secretCipher) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    if (user.agent) throw new StoreError(AGENT_CANT_BE);
    user.mfa = user.mfa || { secret: null, enrolledAt: null, recovery: [], version: 0, lastStep: null, pending: null };
    user.mfa.pending = { secret: secretCipher, startedAt: new Date().toISOString() };
    this.save();
    return user.mfa;
  }

  // Confirms the pending secret as the real one and replaces the recovery codes; version always goes up, so
  // re-enrolling (over an existing factor, e.g. a lost device replaced without an admin's help) signs out
  // every session and trusted browser under the old one, the same as a reset does.
  mfaEnable(key, recoveryHashes) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    if (!user.mfa?.pending) throw new StoreError('start enrolment first');
    user.mfa = { secret: user.mfa.pending.secret, enrolledAt: new Date().toISOString(), recovery: recoveryHashes, version: (user.mfa.version || 0) + 1, lastStep: null, pending: null };
    user.signOut = newSignOut();
    this.save();
    return user.mfa;
  }

  // Removes the factor entirely -- by the person themselves (a correct code) or an admin's reset. The new
  // sign-out mark is what signs that person out everywhere, and keeps every earlier session and trusted browser
  // out when a factor is set up again (documentation/plans/plan-mfa.md, "Resetting").
  mfaDisable(key) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    if (hasFactor(user)) user.signOut = newSignOut(); // none to remove: nobody is signed out
    user.mfa = null;
    this.save();
  }

  // The step just used, so it (and anything at or before it) is refused next time -- the one-time part of a
  // one-time code.
  mfaRecordStep(key, step) {
    const user = this.userByKey(key);
    if (!user?.mfa) return;
    user.mfa.lastStep = step;
    this.save();
  }

  // A spent recovery code is gone, and -- since using one means the normal device is unavailable, a
  // security-relevant event in its own right -- version goes up too, signing out every other session and
  // trusted browser this person has, not just resuming this one.
  mfaSpendRecovery(key, hash) {
    const user = this.userByKey(key);
    if (!user?.mfa) return;
    user.mfa.recovery = user.mfa.recovery.filter((h) => h !== hash);
    user.mfa.version = (user.mfa.version || 0) + 1;
    user.signOut = newSignOut();
    this.save();
  }

  removeUser(key) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    if (user.role === 'admin' && !user.hostAdmin) throw new StoreError("this account is the server's admin, so it can't be removed here");
    for (const agent of this.agentsOf(key)) this.removeUser(agent.key); // a person's agents go with them (plan-agent-owners.md)
    if (user.agent) {
      this.goneAgents.set(key, this.whoseAgent(key));
      if (this.goneAgents.size > GONE_AGENTS_MAX) this.goneAgents.delete(this.goneAgents.keys().next().value);
    }
    this.data.users = this.data.users.filter((u) => u.key !== key);
    for (const space of this.data.spaces) space.members = space.members.filter((k) => k !== key);
    for (const aside of this.data.asides) aside.members = aside.members.filter((k) => k !== key);
    this.data.friends = cleanFriends(this.data.friends, (k) => k !== key); // their friends, requests and blocks, both ways
    this.save();
    this.layouts.forgetPerson(key);
    this.workspaces.forgetPerson(key);
    fs.rmSync(path.join(this.imagesDir, key), { recursive: true, force: true });
    return user;
  }

  // Owners only: the admin is not one.
  ownerCount() {
    return this.data.users.filter((u) => u.role === 'owner').length;
  }

  // The single-environment install's admin, from ADMIN_LOGIN and ADMIN_PASSWORD on every start (buildEnvironment):
  // makes an existing account the admin (an install upgraded by step 4 had made it an owner) and, when given, sets its
  // password hash. The one way an account becomes `admin` other than the host's stand-in.
  setServerAdmin(key, passwordHash) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    if (user.hostAdmin) throw new StoreError("this account is the host admin's");
    if (user.agent) throw new StoreError(AGENT_CANT_BE);
    user.role = 'admin';
    if (passwordHash !== undefined) Object.assign(user, { passwordHash, signOut: newSignOut() });
    this.save();
    return user;
  }

  // ADMIN_LOGIN names another account now (buildEnvironment): this one is an ordinary member from here on, with its
  // password, spaces and objects as they were.
  demoteServerAdmin(key) {
    const user = this.userByKey(key);
    if (!user || user.hostAdmin || user.role !== 'admin') throw new StoreError('not the server\'s admin', 404);
    user.role = 'member';
    this.save();
    return user;
  }

  // The server's own admin on a single-environment install: role admin, not the host's stand-in.
  serverAdmins() {
    return this.data.users.filter((u) => u.role === 'admin' && !u.hostAdmin);
  }

  // --- spaces --------------------------------------------------------------
  // Each holds the members its owner picks.

  get spaces() {
    const everyone = this.keysHere();
    return this.data.spaces.map((r) => ({
      ...r,
      members: r.members.filter((k) => everyone.has(k)),
      hasImage: !!this.spaceImagePath(r.id),
      // The phases' dates, always an object here ({} while none is set) so every reader of a space can count on it.
      phases: r.phases ? { ...r.phases } : {},
      phaseDone: r.phaseDone ? { ...r.phaseDone } : {},
    }));
  }

  // Shows the old Lobby as an ordinary space, once (plan-lobby-retire.md, step 2, decisions 2 and 6): every account but an agent is
  // written as a member, since until now "everyone" was worked out on each read and the stored list was empty, and every tab but
  // the Calendar's is hidden, unless an owner's tabs are stored or the Calendar is not on. Nobody is told. Marked (`lobbyShown`), so
  // it never runs again, even once an owner has emptied the list. The environment's build calls it once the workspaces that are on
  // are known. Remove it when the environments that have an old Lobby have started once.
  showOldLobby() {
    const space = this.data.spaces.find((r) => r.id === LOBBY);
    if (!space || this.data.lobbyShown === true) return false;
    space.members = this.data.users.filter((u) => !u.agent).map((u) => u.key);
    const on = this.onHereIds(LOBBY).filter((id) => !isSavedLayoutId(id));
    if (!space.tabs && on.includes('calendar')) {
      const { tabs } = cleanTabs({ hide: on.filter((id) => id !== 'calendar') });
      if (tabs) space.tabs = tabs;
    }
    this.data.lobbyShown = true;
    this.save();
    return true;
  }

  spaceById(id) {
    return this.spaces.find((r) => r.id === id) || null;
  }

  // The spaces whose member list holds this account. A list read, never the entry rule: a closed space lists people it shuts out.
  spacesListing(key) {
    return this.spaces.filter((r) => r.members.includes(key));
  }

  // The Spaces tab's own order: reorder to
  // match `order`, a full or partial list of space ids -- anything named
  // that exists moves into that order, anything left out keeps its place
  // relative to the rest, nothing is ever dropped.
  reorderSpaces(order) {
    if (!Array.isArray(order)) throw new StoreError('order must be a list of space ids');
    const rest = this.data.spaces;
    const wanted = order.filter((id) => rest.some((r) => r.id === id));
    const byId = new Map(rest.map((r) => [r.id, r]));
    this.data.spaces = [...wanted.map((id) => byId.get(id)), ...rest.filter((r) => !wanted.includes(r.id))];
    this.save();
    return this.spaces;
  }

  // `creator` is the key of whoever makes it: they become one of its members (GitHub #239) so they can be picked in its
  // people lists; never twice. The host admin's stand-in
  // (hostAdmin: true) does not join what it makes (GitHub #334): it manages everything without being a member, and it can
  // still be added on purpose.
  // `madeBy`: a set-up agent's key when one made it (plan-admin-agent.md), kept on the space until an owner chooses Keep.
  // `byMember`: someone who is not an owner made it (guestLinkBarred); any other way counts as an owner's.
  addSpace({ name, description, members, profile, link, linkIcon, creator, template, madeBy, byMember = false }) {
    let id;
    do id = randomKey();
    while (this.idTaken(id));
    // Every space records its own template (plan-template-modules.md, decision 4): the one named (checked as updateSpace checks it), else
    // the environment's, written on the space as a choice made now, never read live from the environment. An environment with no
    // template records none, and its spaces read none. Its starting profile and opens-with come from it.
    const asked = template === undefined || template === null ? null : this.chosenTemplate(template, null);
    const recorded = (this.data.template && typeof this.data.template.id === 'string' ? this.data.template.id : null) || (this.envTemplate && this.envTemplate.id) || null;
    const own = asked || this.environmentTemplate();
    const templateId = asked ? asked.id : recorded;
    // Its link icon, checked as updateSpace checks one: from what the environment or the space's own template offers.
    if (linkIcon !== undefined && linkIcon !== null && !this.spaceIconIds(own).includes(linkIcon)) throw new StoreError(`That icon is not one this ${this.word('environment')} offers.`);
    const startsWith = profile ?? own?.spaceDefaults?.profile ?? this.data.settings.spaceDefaults?.profile; // the environment's default (a template's)
    const space = this.sanitizeSpace({ id, name: name || `New ${this.word('space')}`, description, members, profile: startsWith, link, linkIcon, createdAt: new Date().toISOString(), ...(templateId ? { template: templateId } : {}), ...(madeBy ? { madeBy } : {}), ...(byMember ? {} : { ownerMade: true }) });
    // The template seeds the space's shared workspaces, its tab order and which workspaces it shows (plan-shared-workspaces.md,
    // decision 13); the first shown tab opens first (plan-settings-cleanup.md, decision 12). The owner changes them in Set up.
    const seeded = this.seedWorkspaces(id, own?.workspace, creator || null);
    if (seeded.tabs) space.tabs = seeded.tabs;
    if (own) space.tabsFrom = workspaceFingerprint(own.workspace); // what it was set from, to tell when its template's workspace changes
    space.members = space.members.filter((k) => this.userByKey(k));
    if (creator && this.userByKey(creator) && !this.userByKey(creator).hostAdmin && !space.members.includes(creator)) space.members.push(creator);
    space.members = this.withAgentsPeople(space.members, { maker: creator });
    this.data.spaces.push(space);
    this.save();
    return this.spaceById(id);
  }

  // Claims a space's starter content (server/starter.js): records starterDone and answers true the first time, false for
  // a space that has it already or an id this environment does not have. Recorded before any write, so a
  // write that fails, or a stop halfway, never leads to a second run.
  claimStarter(id) {
    const space = this.data.spaces.find((r) => r.id === id);
    if (!space || space.starterDone === true) return false;
    space.starterDone = true;
    this.save();
    return true;
  }

  // Writes what a template's `workspace` gives a new space `spaceId`: its shared workspaces into layouts.json (`by`: the person who made the
  // space, a user key or null), then answers { tabs } (workspaceSeed), to be put on the space record. A later change of
  // template touches none of it. Writes nothing when the template names no shared workspace; the template is trusted as templates.js cleaned it.
  seedWorkspaces(spaceId, workspace, by) {
    const w = isPlainObject(workspace) ? workspace : {};
    const ids = new Map();
    for (const spec of Array.isArray(w.shared) ? w.shared : []) {
      const made = this.layouts.add(spaceId, by, { name: spec.name, shape: spec.shape, areas: spec.areas, ...(spec.icon ? { icon: spec.icon } : {}) });
      ids.set(spec.name, made.id);
    }
    return this.workspaceSeed(w, ids);
  }

  // What a template's `workspace` seeds on a new space: { tabs }, null when it gives nothing. `shared` is the
  // ids the space's shared workspaces were given, by the template's name for each (seedWorkspaces; a Map). The rows of `tabs` are the
  // owner's order (every workspace left out follows in the default order and is hidden), a row that does not show is hidden, so the
  // first shown row is the first tab in the bar, which opens first. With shared workspaces and no `tabs`, they come first in the order
  // they are listed, all shown (the modules' workspaces follow, shown). A row naming a shared workspace this space does not have
  // is passed over. `follow`: for a reset of an existing space's tabs (templates.js resetTabs), the ids of everything the space has
  // in the order it has them now (its own shared workspaces the template does not name too): what the template leaves out follows
  // in that order and is hidden, with a tab list or without one. A new space has none. Pure.
  workspaceSeed(workspace, shared = new Map(), follow = []) {
    const w = isPlainObject(workspace) ? workspace : {};
    // The modules declare which workspaces there are (workspaceIds); a store with none knows none, and any well-formed id passes.
    const known = this.workspaceIds();
    const sharedIds = [...shared.values()];
    const all = [...new Set([...known, ...sharedIds, ...follow])];
    const after = (listed) => follow.filter((id) => all.includes(id) && !listed.includes(id)); // what is left out, in the order the space has now
    const rows = [];
    const rowId = (r) => (typeof r.shared === 'string' ? shared.get(r.shared) : (known.length ? known.includes(r.id) : isDeclaredShape(r.id)) ? r.id : undefined);
    for (const r of Array.isArray(w.tabs) ? w.tabs : []) {
      const id = isPlainObject(r) ? rowId(r) : undefined;
      if (id && !rows.some((x) => x.id === id)) rows.push({ id, show: r.show === true });
    }
    if (!rows.length) {
      if (!sharedIds.length) return { tabs: null };
      const left = follow.length ? all.filter((id) => !sharedIds.includes(id)) : [];
      return { tabs: cleanTabs({ order: [...sharedIds, ...after(sharedIds)], hide: left }, { known: known.length ? all : null }).tabs };
    }
    const listed = rows.map((r) => r.id);
    // A workspace the template leaves out is hidden.
    const hide = [...rows.filter((r) => !r.show).map((r) => r.id), ...all.filter((id) => !listed.includes(id))];
    return { tabs: cleanTabs({ order: [...listed, ...after(listed)], hide }, { known: known.length ? all : null }).tabs };
  }

  // A template named for a space, checked: the catalog's entry. 400 with one sentence for a value that is not an id, an id
  // this environment cannot see, or one hidden now unless the space already has it (`current`).
  chosenTemplate(value, current) {
    const shown = typeof value === 'string' ? value.slice(0, 40) : 'that';
    if (typeof value !== 'string' || !TEMPLATE_ID_RE.test(value)) throw new StoreError(`There is no template called ${shown}.`, 400);
    const found = this.templateById(value);
    if (!found || (found.hidden && value !== current)) throw new StoreError(`There is no template called ${shown}.`, 400);
    return found;
  }

  // Whether a space or an aside already has this id: the two share the call's names and the `space` a person is in.
  idTaken(id) {
    return this.data.spaces.some((r) => r.id === id) || this.data.asides.some((a) => a.id === id);
  }

  // --- asides ----------------------------------------------------------------
  // Their own record (sanitizeAside), never a space.

  get asides() {
    const everyone = this.keysHere();
    return this.data.asides.map((a) => ({ ...a, members: a.members.filter((k) => everyone.has(k)) }));
  }

  asideById(id) {
    return this.asides.find((a) => a.id === id) || null;
  }

  // An aside for exactly the members given (typically an owner and one member). `origin` is the space they were
  // pulled out of, so they can all be sent back to it later; `priv` marks a real off-the-record word rather than an
  // in-fiction private moment (see sanitizeAside).
  addAside(members, origin, priv = false) {
    let id;
    do id = randomKey();
    while (this.idTaken(id));
    const aside = this.sanitizeAside({ id, members, origin, private: priv, createdAt: new Date().toISOString() });
    aside.members = aside.members.filter((k) => this.userByKey(k));
    this.data.asides.push(aside);
    this.save();
    return this.asideById(id);
  }

  // Asides that are over (server/aside-life.js says when): their records go.
  dropAsides(ids) {
    const before = this.data.asides.length;
    this.data.asides = this.data.asides.filter((a) => !ids.includes(a.id));
    if (this.data.asides.length !== before) this.save();
  }

  // `namedPhases`: answers the phase ids the space's work names (the route's to count), read only when a set with a new id is saved.
  updateSpace(id, patch, { by = null, tabsFrom, namedPhases = () => [] } = {}) {
    const space = this.data.spaces.find((r) => r.id === id);
    if (!space) throw new StoreError(`no such ${this.word('space')}`, 404);
    // Checked into a draft, applied at the end: a refused field changes nothing.
    const draft = { ...space };
    // The space's welcome note: text (cleaned by the one cleaner, server/welcome-note.js), or null or '' for none. Over the
    // length or not text is refused with the cleaner's sentence. `by`: who saved it. Marks nobody as seen or unseen.
    if (patch.welcomeNote !== undefined) {
      let text;
      try { text = welcomeNoteLib.clean(patch.welcomeNote); } catch (err) {
        if (err instanceof welcomeNoteLib.NoteError) throw new StoreError(err.message);
        throw err;
      }
      if (!text) delete draft.welcomeNote;
      else if (!draft.welcomeNote || draft.welcomeNote.text !== text) draft.welcomeNote = { text, updatedAt: new Date().toISOString(), by: typeof by === 'string' ? by : null };
    }
    // How often the note is shown (welcomeShow) and every how many visits (welcomeEvery, 2 to 99). The defaults, once and 5,
    // are stored as nothing. Marks nobody as seen or unseen and resets no count.
    if (patch.welcomeShow !== undefined || patch.welcomeEvery !== undefined) {
      try {
        if (patch.welcomeShow !== undefined) {
          if (welcomeNoteLib.checkShow(patch.welcomeShow) === welcomeNoteLib.DEFAULT_SHOW) delete draft.welcomeShow; else draft.welcomeShow = patch.welcomeShow;
        }
        if (patch.welcomeEvery !== undefined) {
          if (welcomeNoteLib.checkEvery(patch.welcomeEvery) === welcomeNoteLib.DEFAULT_EVERY) delete draft.welcomeEvery; else draft.welcomeEvery = patch.welcomeEvery;
        }
      } catch (err) {
        if (err instanceof welcomeNoteLib.NoteError) throw new StoreError(err.message);
        throw err;
      }
    }
    if (patch.name !== undefined) draft.name = cleanText(patch.name, SPACE_NAME_MAX) || draft.name;
    if (patch.description !== undefined) draft.description = String(patch.description ?? '').trim().slice(0, 300);
    // The space's colour (plan-left-nav-cards.md, "Any colour for a project"): any '#rrggbb', stored lower case, or null to go back
    // to the one its id gives (stored as nothing); anything else is refused. Who may send it is the route's to decide (owners, the
    // admin and that space's moderators).
    if (patch.tone !== undefined) {
      if (patch.tone === null) delete draft.tone;
      else if (pickedColor(patch.tone)) draft.tone = pickedColor(patch.tone);
      else throw new StoreError('Pick a colour, such as #00796b.', 400);
    }
    // Keep (plan-admin-agent.md, "Marked"): `madeBy: null` clears the set-up agent's mark, and with it the agent's reach over
    // the space. Nothing else is taken: the mark is only ever set by the agent's own route.
    if (patch.madeBy !== undefined) {
      if (patch.madeBy !== null) throw new StoreError('madeBy can only be cleared, with null.');
      delete draft.madeBy;
    }
    // The space's own template (plan-space-templates.md): an id, always one (a space has none to fall back to). Changes the live
    // part only: nothing else on the record is touched. Who may send it is the route's to decide (owners and the admin).
    if (patch.template !== undefined) {
      if (patch.template === null) throw new StoreError(`Pick a template for the ${this.word('space')}.`, 400);
      else if (patch.template === space.template) { /* the id already stored: nothing to check or change, even if it is gone */ }
      else draft.template = this.chosenTemplate(patch.template, space.template).id;
    }
    if (patch.members !== undefined) {
      if (!Array.isArray(patch.members)) throw new StoreError('members must be a list of user keys');
      // Someone held back is on no list a page shows, so a list sent back never takes them off.
      const held = space.members.filter((k) => this.isHeld(this.userByKey(k)));
      draft.members = this.withAgentsPeople([...new Set([...patch.members.filter((k) => typeof k === 'string' && this.userByKey(k)), ...held])], { had: space.members });
    }
    if (patch.entry !== undefined) {
      if (!['invited', 'accounts', 'guests'].includes(patch.entry)) throw new StoreError('that is not a choice for who can enter');
      if (patch.entry === 'invited') delete draft.entry;
      else draft.entry = patch.entry;
    }
    if (patch.requestAccess !== undefined) {
      if (typeof patch.requestAccess !== 'boolean') throw new StoreError('requestAccess must be true or false');
      if (patch.requestAccess) draft.requestAccess = true;
      else delete draft.requestAccess;
    }
    if (patch.joinAs !== undefined) {
      if (!JOIN_LEVELS.includes(patch.joinAs)) throw new StoreError(`joinAs must be ${JOIN_LEVELS.join(' or ')}.`);
      if (patch.joinAs === 'visitor') draft.joinAs = 'visitor';
      else delete draft.joinAs;
    }
    // The levels of the people this save adds, { <key>: level }; anyone it adds and does not name comes in as a member, or as a
    // visitor when they were one here before (startLevel). Someone
    // in the space already changes level by setSpacePrefs, which tells them. Who may send it is the route's (owners and the admin).
    const added = draft.members.filter((k) => !space.members.includes(k));
    if (patch.levels !== undefined) {
      if (!isPlainObject(patch.levels)) throw new StoreError('levels must be an object of user keys and their level.');
      for (const [key, level] of Object.entries(patch.levels)) {
        if (!added.includes(key)) throw new StoreError('levels may only name people this change adds.');
        if (!SPACE_LEVELS.includes(level)) throw new StoreError(`level must be one of ${SPACE_LEVELS.join(', ')}.`);
        if (this.userByKey(key).agent && level !== 'member') throw new StoreError(AGENT_CANT_BE);
      }
    }
    if (patch.closed !== undefined) {
      if (typeof patch.closed !== 'boolean') throw new StoreError('closed must be true or false');
      if (patch.closed) draft.closed = true;
      else delete draft.closed;
    }
    // Whether ordinary agents may work here (plan-agent-owners.md, choice 13): false is the default, stored as nothing. Their
    // memberships stay, so turning it back on lets them in again.
    if (patch.agentsOff !== undefined) {
      if (typeof patch.agentsOff !== 'boolean') throw new StoreError('agentsOff must be true or false');
      if (patch.agentsOff) draft.agentsOff = true;
      else delete draft.agentsOff;
    }
    if (patch.aiOff !== undefined) draft.aiOff = patch.aiOff === true; // this space does not use AI, whatever a role may do
    // What AI may see here (plan-ai-integration.md, "What AI may see"): an object of the setting's keys, or null to go back
    // to the environment's choice. A bad key or value is refused with the policy's sentence.
    if (patch.aiSees !== undefined) {
      if (patch.aiSees === null) delete draft.aiSees;
      else {
        try { draft.aiSees = aiPolicy.cleanSees(patch.aiSees); } catch (err) { throw new StoreError(err.message, 400); }
      }
    }
    // In the published calendar (plan-space-calendars.md, section 2): true is the default and is stored as nothing.
    if (patch.publishCalendar !== undefined) {
      if (typeof patch.publishCalendar !== 'boolean') throw new StoreError('publishCalendar is true or false');
      if (patch.publishCalendar) delete draft.publishCalendar;
      else draft.publishCalendar = false;
    }
    // Whether guests see what modules keep from guests (server/module-guards.js, `hidden`): false is the default and is
    // stored as nothing. Who may send it is the route's to decide (owners and the admin).
    if (patch.guestsSeeHidden !== undefined) {
      if (typeof patch.guestsSeeHidden !== 'boolean') throw new StoreError('guestsSeeHidden is true or false');
      if (patch.guestsSeeHidden) draft.guestsSeeHidden = true;
      else delete draft.guestsSeeHidden;
    }
    // The call's settings (plan-templates-redesign.md, decisions 16 and 37): { joinOnEntry?, position?, layout? }, each a default
    // the template gives and this space may change; a key set to null, or the whole of it null, follows the template again.
    // Who may send it is the route's to decide (owners, the admin and this space's moderators).
    if (patch.call !== undefined) {
      const { call, error } = applyCallPatch(space.call, patch.call);
      if (error) throw new StoreError(error, 400);
      if (Object.keys(call).length) draft.call = call;
      else delete draft.call;
    }
    // What entering the space opens on: a workspace of this space (its id), "dashboard", or null to follow the template again.
    // Who may send it is the route's to decide (owners and the admin).
    if (patch.opensOn !== undefined) {
      if (patch.opensOn === null) delete draft.opensOn;
      else if (patch.opensOn === 'dashboard' || (typeof patch.opensOn === 'string' && this.tabIdsOf(id).includes(patch.opensOn))) draft.opensOn = patch.opensOn;
      else throw new StoreError(`Pick a workspace in this ${this.word('space')}, or the Dashboard.`, 400);
    }
    if (patch.profile !== undefined) {
      if (!SPACE_PROFILES.includes(patch.profile)) throw new StoreError('profile must be roleplaying, participants or characters');
      draft.profile = patch.profile;
    }
    if (patch.link !== undefined) {
      if (patch.link) {
        const link = cleanSpaceLink(patch.link);
        if (!link) throw new StoreError('link must be a valid http(s) URL');
        draft.link = link;
      } else {
        draft.link = null;
      }
    }
    if (patch.linkIcon !== undefined) {
      // What the environment offers and what this space's own template offers (as this save leaves it): spaceIconIds.
      const own = typeof draft.template === 'string' ? this.templateNamed(draft.template) : null;
      // The icon it has already is taken back unchanged (it may be one a template switched away offered); a new one is checked.
      if (patch.linkIcon !== space.linkIcon && !this.spaceIconIds(own).includes(patch.linkIcon)) throw new StoreError(`That icon is not one this ${this.word('environment')} offers.`);
      draft.linkIcon = patch.linkIcon;
    }
    if (patch.allowGuests !== undefined) {
      if (typeof patch.allowGuests !== 'boolean') throw new StoreError('allowGuests must be true or false');
      draft.allowGuests = patch.allowGuests;
      if (!draft.allowGuests && draft.guestToken) draft.guestToken = null;
    }
    // The owner's tabs (plan-shared-workspaces.md, "Shared workspaces: stored form"): { order?, hide? } of module and shared
    // workspace ids replaces what is stored; null, {} or the defaults clear it. Strict: an unknown id (the old `workspace` too; one the
    // record itself holds is dropped, not refused: `held`), an id twice or any other shape is refused (layouts.js cleanTabs), and so is a hide that leaves nothing on for everyone, "Keep at least
    // one workspace on." (a person's own workspaces do not count; a module that is off here does not either).
    // Who may send it is the route's to decide (owners, the admin and this space's moderators).
    if (patch.tabs !== undefined) {
      const ids = this.tabIdsOf(id); // none known (a store with no modules behind it): any well-formed id passes
      // `held`: what the record holds now. A whole list that echoes an id the record holds but nothing declares any more (a module
      // gone, an id an older seed wrote) saves, without it; an id the record never held is still refused (layouts.js cleanTabs).
      const held = [...(space.tabs?.order || []), ...(space.tabs?.hide || [])];
      const { tabs, error } = cleanTabs(patch.tabs, { strict: true, known: ids.length ? ids : null, keep: this.onHereIds(id), held });
      if (error) throw new StoreError(error);
      if (tabs) draft.tabs = tabs;
      else delete draft.tabs;
    }
    // Which version of the template's workspace the tabs were set from (templates.js resetTabs and keepTabs write it, in the same save as
    // the tabs): a fingerprint, given as an option and never as a field of the patch, so the space's PATCH route can't set it.
    if (tabsFrom !== undefined) {
      if (typeof tabsFrom !== 'string' || !FINGERPRINT_RE.test(tabsFrom)) throw new StoreError("tabsFrom is the fingerprint of the template's workspace.");
      draft.tabsFrom = tabsFrom;
    }
    // The space's phases (plan-space-phases.md, "The contract"): `phasesOff` hides or shows them, `phaseSet` is the whole set, or null for
    // the template's. Who may send them is the route's to decide (owners, the admin and this space's moderators).
    if (patch.phasesOff !== undefined) {
      if (typeof patch.phasesOff !== 'boolean') throw new StoreError('phasesOff is true or false.', 400);
      if (patch.phasesOff) draft.phasesOff = true;
      else delete draft.phasesOff;
    }
    const setBefore = this.phaseSetOf(space);
    if (patch.phaseSet === null) delete draft.phaseSet;
    else if (patch.phaseSet !== undefined) {
      const problem = phaseSets.setProblem(patch.phaseSet);
      if (problem) throw new StoreError(problem, 400);
      const set = phaseSets.cleanSet(patch.phaseSet, setBefore.phases);
      const follows = this.templateSetOf(draft);
      // An id is a phase for good: one the space has, had (that is Bring back) or its template has is that phase. A new phase takes an id
      // nothing here still names, so it never picks up another's dates, Done switch or work.
      const known = new Set([...setBefore.phases, ...(space.phasesGone || []), ...follows.phases].map((p) => p.id));
      const fresh = set.phases.filter((p) => !known.has(p.id));
      if (fresh.length) {
        const used = new Set([...Object.keys(space.phases || {}), ...Object.keys(space.phaseDone || {}), ...namedPhases()]);
        const again = fresh.find((p) => used.has(p.id));
        if (again) throw new StoreError(`"${again.id}" is the id of an earlier phase here. Give ${again.label} another.`, 400);
      }
      // The same set as the template's is not stored: the space goes on following it.
      if (phaseSets.sameSet(set, follows)) delete draft.phaseSet;
      else draft.phaseSet = set;
    }
    // The phases' dates (plan-one-bar.md, step 1): the whole set replaces what is stored; null or {} clears it. Refused,
    // with public/phases.js's sentence, when a date is not after the previous boundary or not before the next, names
    // a phase the space's set does not have, or sets an end on a phase that is not main. Not taken while phases are hidden.
    if (patch.phases !== undefined && space.phasesOff && draft.phasesOff) throw new StoreError(this.phasesOffSentence(), 409);
    if (patch.phases === null) delete draft.phases;
    else if (patch.phases !== undefined || patch.phaseSet) {
      // The phases are the ones this save leaves the space with; a new set with no dates beside it is checked against the stored ones. A
      // whole-map save from a space whose set changed echoes dates for ids it lacks: the rule leaves those out of the check (`held`)
      // and they stay on the record as they are; an id the set lacks that the record does not hold is still refused.
      const { phases: list, measure } = this.phaseSetOf(draft);
      const known = new Set(list.map((p) => p.id));
      const stored = space.phases && typeof space.phases === 'object' ? space.phases : {};
      const stale = (k) => !known.has(k) && Object.prototype.hasOwnProperty.call(stored, k);
      // Under the parallel measure each bar has its own start and end, overlapping allowed (plan-phase-pace.md, decision 4).
      const problem = phaseRule.problemOf(list, patch.phases === undefined ? stored : patch.phases, { created: draft.createdAt, held: Object.keys(stored).filter(stale), measure });
      if (problem) throw new StoreError(problem);
      if (patch.phases !== undefined) {
        const dates = { ...phaseRule.cleanDates(patch.phases) };
        for (const k of Object.keys(stored)) if (stale(k)) dates[k] = stored[k];
        if (Object.keys(dates).length) draft.phases = dates;
        else delete draft.phases;
      }
    }
    // The phases this save takes out of the set are remembered by name, newest first, and the ones it brings back are not any more.
    // One pushed off the end of the list can't be brought back by name, so its dates and Done switch go with it: nothing piles up.
    if (patch.phaseSet !== undefined || draft.template !== space.template) {
      const has = new Set(this.phaseSetOf(draft).phases.map((p) => p.id));
      const left = setBefore.phases.filter((p) => !has.has(p.id)).map((p) => ({ id: p.id, label: p.label }));
      const all = [...left, ...(space.phasesGone || []).filter((p) => !has.has(p.id) && !left.some((l) => l.id === p.id))];
      const gone = all.slice(0, phaseSets.MAX_GONE);
      if (gone.length) draft.phasesGone = gone;
      else delete draft.phasesGone;
      for (const { id: old } of all.slice(phaseSets.MAX_GONE)) for (const key of ['phases', 'phaseDone']) {
        if (!draft[key] || !Object.hasOwn(draft[key], old)) continue;
        const { [old]: _dropped, ...rest } = draft[key];
        if (Object.keys(rest).length) draft[key] = rest;
        else delete draft[key];
      }
    }
    // The budget target (#216): { amount?, currency? }, or null to clear it. Who may send it is the route's to decide
    // (owners, the admin and that space's moderators; plan-budget-module.md, decision 5).
    if (patch.budget !== undefined) {
      if (patch.budget === null) {
        delete draft.budget;
      } else {
        const problem = budgetProblem(patch.budget, this.data.settings.currency);
        if (problem) throw new StoreError(problem);
        draft.budget = budgetOf(patch.budget);
      }
    }
    Object.assign(space, draft);
    if (!('madeBy' in draft)) delete space.madeBy;
    if (!('welcomeNote' in draft)) delete space.welcomeNote;
    if (!('welcomeShow' in draft)) delete space.welcomeShow;
    if (!('welcomeEvery' in draft)) delete space.welcomeEvery;
    if (!('budget' in draft)) delete space.budget;
    if (!('tabs' in draft)) delete space.tabs;
    if (!('publishCalendar' in draft)) delete space.publishCalendar;
    if (!('guestsSeeHidden' in draft)) delete space.guestsSeeHidden;
    if (!('call' in draft)) delete space.call;
    for (const k of ['phases', 'phaseSet', 'phasesOff', 'phasesGone', 'phaseDone']) if (!(k in draft)) delete space[k];
    if (!('template' in draft)) delete space.template;
    if (!('entry' in draft)) delete space.entry;
    if (!('requestAccess' in draft)) delete space.requestAccess;
    if (!('joinAs' in draft)) delete space.joinAs;
    if (!('closed' in draft)) delete space.closed;
    if (!('agentsOff' in draft)) delete space.agentsOff;
    if (!('aiSees' in draft)) delete space.aiSees;
    if (!('tone' in draft)) delete space.tone;
    if (!('opensOn' in draft)) delete space.opensOn;
    for (const k of added) this.startLevel(this.userByKey(k), id, patch.levels && Object.hasOwn(patch.levels, k) ? patch.levels[k] : undefined);
    // Someone taken off the member list loses their address for this space, how they came in and their ticks, as removeMember does.
    for (const u of this.data.users) if (!space.members.includes(u.key)) this.endMembership(u, id);
    this.save();
    return this.spaceById(id);
  }

  // One phase's Done switch (the measure's, progress or goals): on or off. The phase must be in the space's set (its own, else its
  // template's); a switch left from a phase that is gone stays as it is, and none is flipped while phases are hidden. Who may flip it,
  // and whether the measure has one, is the route's to decide. Answers the space.
  setPhaseDone(id, phaseId, done) {
    const space = this.data.spaces.find((r) => r.id === id);
    if (!space) throw new StoreError(`no such ${this.word('space')}`, 404);
    if (space.phasesOff) throw new StoreError(this.phasesOffSentence(), 409);
    const known = this.phaseSetOf(space).phases.some((p) => p.id === phaseId);
    if (!known) throw new StoreError(`There is no phase called "${String(phaseId).slice(0, 40)}".`, 404);
    if (typeof done !== 'boolean') throw new StoreError('Send done as true or false.', 400);
    const on = phaseMeasure.cleanDone(space.phaseDone);
    if (done) on[phaseId] = true;
    else delete on[phaseId];
    if (Object.keys(on).length) space.phaseDone = on;
    else delete space.phaseDone;
    this.save();
    return this.spaceById(id);
  }

  // A signed-in person enters a space that is open to accounts or guests: added to its members, marked as having come
  // in on their own, at the space's "New people join as" (joinAs), or as the visitor they were when they left (startLevel). `by` 'request': an owner approved it, and `level` is the one they chose, if they did;
  // 'invite': they came by an owner's invite link, so they came in the same way but are not marked as on their own.
  // Already in: nothing changes but a level the owner chose. The caller has asked space-access.mayEnter first.
  joinSpace(key, id, by = 'self', level = undefined) {
    const space = this.data.spaces.find((r) => r.id === id);
    const user = this.userByKey(key);
    if (!space || !user) throw new StoreError(`no such ${this.word('space')}`, 404);
    if (by === 'request' && level !== undefined && !SPACE_LEVELS.includes(level)) throw new StoreError(`level must be one of ${SPACE_LEVELS.join(', ')}.`);
    const chosen = by === 'request' ? level : undefined;
    if (space.members.includes(key)) {
      if (chosen !== undefined) { this.startLevel(user, id, chosen); this.save(); }
      return this.spaceById(id);
    }
    space.members.push(key);
    this.startLevel(user, id, chosen, space.joinAs);
    if (by !== 'invite') this.spaceEntry(user, id).joined = { by: by === 'request' ? 'request' : 'self', at: new Date().toISOString() };
    this.save();
    return this.spaceById(id);
  }

  // After a shared layout is deleted: its id leaves the owner's tabs (so a stored list never names a workspace that is gone).
  // (Replaced, it changes nothing here.) A module's workspace (calendar, maps) stays.
  syncTabs(id) {
    const space = this.data.spaces.find((r) => r.id === id);
    if (!space) return;
    const gone = (x) => isSavedLayoutId(x) && !this.layouts.sharedOf(id).some((l) => l.id === x);
    let changed = false;
    if (space.tabs && [...(space.tabs.order || []), ...(space.tabs.hide || [])].some(gone)) {
      const { tabs } = cleanTabs({ order: (space.tabs.order || []).filter((x) => !gone(x)), hide: (space.tabs.hide || []).filter((x) => !gone(x)) });
      if (tabs) space.tabs = tabs;
      else delete space.tabs;
      changed = true;
    }
    if (changed) this.save();
  }

  // Every id that can be a tab in a space, in the default order (plan-shared-workspaces.md): the workspaces the modules declare
  // (installed or not; whether one is on is onHereIds'), then the space's shared workspaces in the order they were made.
  tabIdsOf(id) {
    return [...this.workspaceIds(), ...this.layouts.sharedOf(id).map((l) => l.id)];
  }

  // The workspaces that are on in a space, for everyone: a module's declared one while its module is on here (systemLayoutOn), and
  // every shared one; hidden or not. A person's own never count. What the "at least one" rule counts (hidden ones leave it).
  onHereIds(id) {
    const declared = this.workspaceIds().filter((w) => typeof this.systemLayoutOn !== 'function' || this.systemLayoutOn(id, w));
    return [...declared, ...this.layouts.sharedOf(id).map((l) => l.id)];
  }

  // The workspaces shown for everyone in a space (on here and not hidden), in the owner's order: [id].
  shownIdsOf(id) {
    const space = this.spaceById(id);
    const on = new Set(this.onHereIds(id));
    const hide = space?.tabs?.hide || [];
    const { order } = tabsOf(space?.tabs, this.tabIdsOf(id));
    return order.filter((w) => on.has(w) && !hide.includes(w));
  }

  removeSpace(id) {
    const space = this.data.spaces.find((r) => r.id === id);
    if (!space) throw new StoreError(`no such ${this.word('space')}`, 404);
    this.data.spaces = this.data.spaces.filter((r) => r.id !== id);
    // Every address for this space goes with it (plan-space-calendars.md, section 1).
    // What each person kept for this space (its pictures, permissions, address) and the invites naming it.
    for (const u of this.data.users) {
      delete u.spaces?.[id];
      if (u.pinnedSpaces?.includes(id)) {
        u.pinnedSpaces = u.pinnedSpaces.filter((s) => s !== id);
        if (!u.pinnedSpaces.length) delete u.pinnedSpaces;
      }
      if (u.welcomeSpaces && id in u.welcomeSpaces) {
        delete u.welcomeSpaces[id];
        if (!Object.keys(u.welcomeSpaces).length) delete u.welcomeSpaces;
      }
      fs.rmSync(path.join(this.imageDir(u.key, id)), { recursive: true, force: true });
    }
    for (const i of this.data.invites) i.spaces = i.spaces.filter((s) => s !== id);
    this.save();
    this.layouts.forgetSpace(id);
    this.workspaces.forgetSpace(id);
    this.removeSpaceImage(id);
    return space;
  }

  // --- guests -----------------------------------------------------------
  // A space's guest link: reusable until turned off or regenerated, unlike
  // the sign-up invites above. Anyone already in the space can manage it --
  // there's no account behind it to gate on.

  // While the owner's Show everyone is off (a school's setup), a space that no owner made has no guest link but an owner's own
  // (Thomas, 2027-01-01): nobody else may make, change or read one there (spacePermissions). A space stored before who made it was
  // kept counts as not an owner's.
  guestLinkBarred(space) {
    return this.data.settings.showEveryone === false && space.ownerMade !== true;
  }

  // `owner`: an owner or the admin is asking, so a link made now is theirs.
  enableGuestLink(id, { owner = false } = {}) {
    const space = this.data.spaces.find((r) => r.id === id);
    if (!space) throw new StoreError(`no such ${this.word('space')}`, 404);
    if (!space.allowGuests) throw new StoreError(`this ${this.word('space')} does not allow ${this.word('guest', { many: true })}`, 403);
    if (!space.guestToken) {
      this.newGuestLink(space, owner);
    }
    return space.guestToken;
  }

  newGuestLink(space, owner) {
    space.guestToken = randomToken(20);
    if (owner) space.guestLinkByOwner = true;
    else delete space.guestLinkByOwner;
    this.save();
  }

  regenerateGuestLink(id, { owner = false } = {}) {
    const space = this.data.spaces.find((r) => r.id === id);
    if (!space) throw new StoreError(`no such ${this.word('space')}`, 404);
    if (!space.allowGuests) throw new StoreError(`this ${this.word('space')} does not allow ${this.word('guest', { many: true })}`, 403);
    this.newGuestLink(space, owner);
    return space.guestToken;
  }

  disableGuestLink(id) {
    const space = this.data.spaces.find((r) => r.id === id);
    if (!space) throw new StoreError(`no such ${this.word('space')}`, 404);
    if (space.guestToken) {
      space.guestToken = null;
      this.save();
    }
  }

  spaceByGuestToken(token) {
    if (typeof token !== 'string' || !token) return null;
    return this.data.spaces.find((r) => r.guestToken && r.guestToken === token) || null;
  }

  // --- invites --------------------------------------------------------------
  // A link an admin hands out that signs someone up and drops them straight
  // into the spaces picked when it was made. Single use, expires on its own after a week.

  sanitizeInvite(i) {
    if (!i || typeof i !== 'object') return null;
    const token = typeof i.token === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(i.token) ? i.token : null;
    if (!token) return null;
    return {
      token,
      spaces: Array.isArray(i.spaces) ? [...new Set(i.spaces.filter((id) => typeof id === 'string'))] : [],
      createdAt: typeof i.createdAt === 'string' ? i.createdAt : new Date().toISOString(),
      expiresAt: typeof i.expiresAt === 'string' ? i.expiresAt : new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
    };
  }

  // Live invites only -- expired ones are swept out the moment anything asks.
  get invites() {
    const now = Date.now();
    const live = this.data.invites.filter((i) => new Date(i.expiresAt).getTime() > now);
    if (live.length !== this.data.invites.length) {
      this.data.invites = live;
      this.save();
    }
    return live;
  }

  createInvite(spaces) {
    const wanted = (Array.isArray(spaces) ? spaces : []).filter((id) => this.data.spaces.some((r) => r.id === id));
    const invite = this.sanitizeInvite({ token: randomToken(24), spaces: wanted });
    this.data.invites.push(invite);
    this.save();
    return invite;
  }

  inviteByToken(token) {
    return this.invites.find((i) => i.token === token) || null;
  }

  removeInvite(token) {
    this.data.invites = this.data.invites.filter((i) => i.token !== token);
    this.save();
  }

  spaceImagePath(id) {
    const dir = path.join(this.imagesDir, 'spaces');
    if (!/^[a-z0-9]{4,16}$/.test(id) || !fs.existsSync(dir)) return null;
    const file = fs.readdirSync(dir).find((f) => f.startsWith(`${id}.`));
    return file ? path.join(dir, file) : null;
  }

  setSpaceImage(id, buffer, contentType) {
    if (!this.data.spaces.some((r) => r.id === id)) throw new StoreError(`no such ${this.word('space')}`, 404);
    const ext = IMAGE_TYPES[contentType];
    if (!ext) throw new StoreError('PNG, JPEG, GIF or WebP only');
    if (!buffer || buffer.length === 0) throw new StoreError('empty upload');
    if (buffer.length > MAX_IMAGE_BYTES) throw new StoreError(`image is larger than ${MAX_IMAGE_BYTES / (1024 * 1024)} MB`);
    this.removeSpaceImage(id);
    const dir = path.join(this.imagesDir, 'spaces');
    writePrivate(path.join(dir, `${id}.${ext}`), buffer, { inPlace: true });
  }

  removeSpaceImage(id) {
    const existing = this.spaceImagePath(id);
    if (existing) fs.rmSync(existing, { force: true });
  }

  // --- images -------------------------------------------------------------
  // A slot's file lives at images/<key>/<file>, or images/<key>/spaces/<spaceId>/<file>
  // for a space-specific override -- a second, independent picture set for
  // the same slot, that only applies inside that one space.

  imageDir(key, spaceId) {
    return spaceId ? path.join(this.imagesDir, key, 'spaces', spaceId) : path.join(this.imagesDir, key);
  }

  spaceEntry(user, spaceId) {
    return (user.spaces[spaceId] ??= { images: {}, useDefaultImages: true });
  }

  // Whether this space's own pictures (if any) stand in for the account's
  // defaults -- off by default, see "Use Default Profile Images".
  usesSpaceImages(key, spaceId) {
    const entry = this.userByKey(key)?.spaces?.[spaceId];
    return !!entry && entry.useDefaultImages === false;
  }

  // --- roles -------------------------------------------------------------
  // Every permission for a role: owner (and the host admin's stand-in) all on,
  // the others defaults plus whatever an owner changed.
  // Permissions enabled modules add to the Roles grid (see ModuleManager.permissionList);
  // the server sets this once modules are loaded.
  extraPermissions = () => [];
  // The permission keys a guest never has and Roles can't turn on for guests: a library module's (server/vault-types.js,
  // GUEST_LOCKED); the server sets this once modules are loaded.
  guestLocked = () => [];
  // The same for visitors: every module's write permission, and what shares, publishes or removes (server/environment.js); the server sets this too.
  visitorLocked = () => [];
  // The ids the modules declare as workspaces here, and the word a refusal calls one: set by server/index.js, which reads the
  // modules (this file knows no module). With none set, there are none.
  workspaceIds = () => [];
  workspaceWord = (id) => id;
  // Whether the server has a call service (LiveKit keys set); the server sets it. Without one nobody has the conference.
  callService = true;
  // Whether the Roles grid shows the Agent column (the server's AGENT_TOKENS); the server sets it
  // (documentation/plans/plan-agent-matrix.md). An agent account always reads the agent column, shown or not.
  agentColumn = false;
  // Whether the Roles grid shows the set-up agent's column (the server's AGENT_SETUP, on top of AGENT_TOKENS;
  // plan-agent-matrix.md, decision 3). A set-up agent always reads its own column, shown or not.
  setupColumn = false;
  // The module rows the Agent column may tick (server/agent-routes.js, agentModuleKeys, over the enabled modules); the
  // server sets this once modules are loaded.
  agentModuleKeys = () => [];
  // Of those, the rows that start off for an agent whatever their member default (agentModuleOffKeys): the guard `need` of an
  // object an agent's action writes, which agents never had before the row was offered (plan-agent-matrix.md, decision 5).
  agentModuleOffKeys = () => [];
  // The Agent column's "Delete {objects} without asking" rows (server/agent-routes.js, agentDeleteDirectRow, over the enabled
  // modules with a delete action): { key, label, group, agentOnly: true, column: 'agent' }. Off until an owner ticks one, and
  // never a person's or the set-up agent's (plan-agent-delete-and-roles.md, step 1). The server sets this once modules load.
  agentDeleteRows = () => [];

  // Every permission the Roles grid knows: the built-in ones, then the modules'.
  // The built-in labels and groups name levels by {space}-style placeholders, filled with this environment's words.
  // With the Agent column shown, the agent-only rows ("Agents", agentOnly: true) close the built-in ones.
  allPermissions() {
    const resolved = this.sharedWords();
    const fill = (p) => ({ ...p, label: words.fill(p.label, resolved), group: words.fill(p.group, resolved) });
    const agentRows = AGENT_ONLY_PERMISSIONS.filter((p) => (p.column === 'setup' ? this.setupColumn : this.agentColumn));
    const extras = [...this.extraPermissions()];
    // Each module's "Delete {objects} without asking" closes that module's own rows, while the Agent column is shown.
    if (this.agentColumn) {
      for (const row of this.agentDeleteRows()) {
        const last = extras.map((p) => p.group).lastIndexOf(row.group);
        extras.splice(last < 0 ? extras.length : last + 1, 0, fill({ ...row, write: undefined }));
      }
    }
    return [...ROLE_PERMISSIONS.map(fill), ...agentRows.map(fill), ...extras];
  }

  // The rows the Agent column may ever tick: its built-in ones and the module rows that guard what an agent can reach.
  agentTickable() {
    return [...AGENT_BUILT_IN, ...this.agentModuleKeys(), ...this.agentDeleteRows().map((p) => p.key)];
  }

  // The rows each column can never have (GET /api/roles, `never`): a visitor's and a guest's locked ones, and, while the Agent column is
  // shown, every row it may not tick.
  neverRows() {
    const keys = this.allPermissions().map((p) => p.key);
    const guestLocked = new Set(this.guestLocked());
    const visitorLocked = new Set(this.visitorLocked());
    const out = { visitor: keys.filter((k) => visitorLocked.has(k)), guest: keys.filter((k) => guestLocked.has(k)) };
    if (this.agentColumn) {
      const tickable = new Set(this.agentTickable());
      out.agent = keys.filter((k) => !tickable.has(k));
    }
    if (this.setupColumn) {
      const tickable = new Set(SETUP_BUILT_IN);
      out.setup = keys.filter((k) => !tickable.has(k));
    }
    return out;
  }

  // The columns of the Roles grid, in order: the five, then the agent's while AGENT_TOKENS is on, then the set-up agent's
  // while AGENT_SETUP is on too.
  roleColumns() {
    return ['owner', ...EDITABLE_ROLES, ...(this.agentColumn ? ['agent'] : []), ...(this.setupColumn ? ['setup'] : [])];
  }

  roleSet(role) {
    const set = this.roleSetRaw(role);
    if (this.settings.conferenceEnabled === false || this.callService === false) set.conference = false;
    return set;
  }

  roleSetRaw(role) {
    const extras = this.extraPermissions();
    if (role === 'agent') return this.agentSetRaw(extras);
    if (role === 'setup') return this.setupSetRaw(extras);
    if (OWNER_RIGHTS.includes(role)) return Object.fromEntries([...ROLE_PERMISSIONS, ...extras].map((p) => [p.key, true]));
    const defaultsFor = EDITABLE_ROLES.includes(role) ? role : 'member';
    const base = { ...ROLE_DEFAULTS[defaultsFor], ...Object.fromEntries(extras.map((p) => [p.key, Boolean(p.defaults?.[defaultsFor])])) };
    const set = { ...base };
    for (const [k, v] of Object.entries(this.data.settings.roles?.[role] || {})) if (k in base) set[k] = Boolean(v);
    if (role === 'guest') for (const k of this.guestLocked()) if (k in set) set[k] = false;
    if (role === 'visitor') for (const k of this.visitorLocked()) if (k in set) set[k] = false;
    return set;
  }

  // The Agent column (documentation/plans/plan-agent-matrix.md): every row it can never have is off; the rows it may tick
  // start as agents worked before the column (decision 5: read Chat and see members on, Send chat messages off, each module
  // row at its member default, an object's own row off: agentModuleOffKeys) and then whatever an owner ticked. Never the member column's ticks.
  agentSetRaw(extras = this.extraPermissions()) {
    const tickable = new Set(this.agentTickable());
    const set = Object.fromEntries([...ROLE_PERMISSIONS, ...AGENT_ONLY_PERMISSIONS].map((p) => [p.key, tickable.has(p.key) && AGENT_DEFAULTS[p.key] === true]));
    const startsOff = new Set(this.agentModuleOffKeys());
    for (const p of extras) set[p.key] = tickable.has(p.key) && !startsOff.has(p.key) && Boolean(p.defaults?.member);
    for (const p of this.agentDeleteRows()) set[p.key] = false; // Delete without asking: off until an owner ticks it
    for (const [k, v] of Object.entries(this.data.settings.roles?.agent || {})) if (tickable.has(k) && k in set) set[k] = Boolean(v);
    return set;
  }

  // The set-up agent's column (plan-agent-matrix.md, "The columns"): only its own rows may be ticked, and they start off
  // (decision 5); every other row, built-in or a module's, is off whatever is stored. Never anyone else's ticks.
  setupSetRaw(extras = this.extraPermissions()) {
    const tickable = new Set(SETUP_BUILT_IN);
    const set = Object.fromEntries([...ROLE_PERMISSIONS, ...AGENT_ONLY_PERMISSIONS].map((p) => [p.key, tickable.has(p.key) && SETUP_DEFAULTS[p.key] === true]));
    for (const p of [...extras, ...this.agentDeleteRows()]) set[p.key] = false;
    for (const [k, v] of Object.entries(this.data.settings.roles?.setup || {})) if (tickable.has(k) && k in set) set[k] = Boolean(v);
    return set;
  }

  roles() {
    return Object.fromEntries(this.roleColumns().map((r) => [r, this.roleSetRaw(r)]));
  }

  setRolePermissions(role, patch) {
    if (OWNER_RIGHTS.includes(role)) throw new StoreError(`the ${this.word('owner')} has every permission, so that role can't be changed`);
    if (!this.roleColumns().includes(role)) throw new StoreError('no such role', 404);
    const resolved = this.sharedWords();
    if (role === 'agent' || role === 'setup') {
      const tickable = new Set(role === 'setup' ? SETUP_BUILT_IN : this.agentTickable());
      const asked = this.allPermissions().find((p) => !tickable.has(p.key) && patch?.[p.key] !== undefined);
      if (asked) throw new StoreError(`${role === 'setup' ? 'A set-up agent' : 'An agent'} can never have "${words.fill(asked.label, resolved)}".`);
    } else {
      const agentOnly = [...AGENT_ONLY_PERMISSIONS, ...this.agentDeleteRows()].find((p) => patch?.[p.key] !== undefined);
      if (agentOnly) throw new StoreError(`Only an agent can have "${words.fill(agentOnly.label, resolved)}".`);
    }
    if (role === 'guest' || role === 'visitor') {
      const locked = new Set(role === 'guest' ? this.guestLocked() : this.visitorLocked());
      const asked = this.allPermissions().find((p) => locked.has(p.key) && patch?.[p.key] === true);
      if (asked) throw new StoreError(`${this.word(role, { many: true, cap: true })} can never have "${words.fill(asked.label, this.sharedWords())}".`);
    }
    const mine = (this.data.settings.roles[role] ??= {});
    for (const p of this.allPermissions()) if (patch?.[p.key] !== undefined) mine[p.key] = Boolean(patch[p.key]);
    this.save();
    return this.roles();
  }

  // A module permission renamed by its author (a manifest's `replaces`): each role's own choice for the old key is
  // carried to the new one, unless that role already has a choice for the new key, and the old key is removed. Answers
  // the roles whose choice was carried (empty when there was nothing to carry, so running it again does nothing).
  carryRoleGrant(oldKey, newKey) {
    const carried = [];
    let changed = false;
    for (const [role, set] of Object.entries(this.data.settings.roles || {})) {
      if (!set || typeof set !== 'object' || !Object.prototype.hasOwnProperty.call(set, oldKey)) continue;
      if (!Object.prototype.hasOwnProperty.call(set, newKey)) { set[newKey] = Boolean(set[oldKey]); carried.push(role); }
      delete set[oldKey];
      changed = true;
    }
    if (changed) this.save();
    return carried;
  }

  // What someone can actually do in one space: their role's permissions, plus the whole Moderator role if they're a moderator
  // there; a visitor there has the Visitor role alone, none of a member's.
  spacePermissions(key, spaceId) {
    const user = this.userByKey(key);
    if (!user) return this.roleSet('guest');
    if (hasOwnerRights(user)) return this.roleSet('owner');
    // The set-up agent reads its own column. An ordinary agent has what the Agent column ticks and its person has there too, their
    // level in that space included (plan-agent-owners.md, decision 2), worked out each time and never stored.
    if (user.agent) return user.kind === 'setup' ? this.roleSet('setup') : this.agentPermissionsFor(user, spaceId);
    const level = this.spaceLevel(key, spaceId);
    const set = this.roleSet(level === 'visitor' ? 'visitor' : user.role);
    if (level === 'visitor') set[VISITOR] = true;
    if (level === 'moderator') Object.assign(set, Object.fromEntries(Object.entries(this.roleSet('moderator')).filter(([, v]) => v)));
    const space = this.data.spaces.find((r) => r.id === spaceId);
    if (space && this.guestLinkBarred(space)) set.canInvite = false;
    return set;
  }

  // The Agent column AND the agent's person's own right in the same place. A row only an agent has follows the person's matching
  // right: a module's "Delete without asking" its write row, "Add files to the Vault" the Vault's own. "See who is in the space"
  // and "Ask to delete" have none: anyone in a space sees its members, and an ask changes nothing (the module's write row is asked
  // when it is made). Nobody behind it: nothing.
  agentPermissionsFor(agent, spaceId) {
    const set = this.roleSet('agent');
    const person = this.userByKey(agent.onBehalfOf);
    const theirs = person && !person.agent ? this.spacePermissions(person.key, spaceId) : null;
    const matching = new Map([['agentMembers', null], ['agentDelete', null], ['agentFiles', 'module.vault.add'], ...this.agentDeleteRows().map((p) => [p.key, p.write || null])]);
    const held = (k) => { const right = matching.has(k) ? matching.get(k) : k; return right === null || theirs[right] === true; };
    for (const k of Object.keys(set)) set[k] = set[k] && Boolean(theirs) && held(k);
    if (theirs?.[VISITOR]) set[VISITOR] = true;
    return set;
  }

  // The level a person comes into a space at, without saving: the one an owner chose (`chosen`), else visitor when they were one
  // here as they left, so only an owner naming a level raises anyone, else `usual`. An agent has none.
  startLevel(user, spaceId, chosen, usual = 'member') {
    const entry = this.spaceEntry(user, spaceId);
    const level = chosen ?? (entry.leftVisitor ? 'visitor' : usual);
    delete entry.level;
    delete entry.leftVisitor;
    if (level !== 'member' && !user.agent) entry.level = level;
  }

  // An account's level in a space: 'moderator', 'member' or 'visitor' (owners and the admin read as moderators everywhere).
  spaceLevel(key, spaceId) {
    const user = this.userByKey(key);
    if (!user) return 'member';
    if (hasOwnerRights(user)) return 'moderator';
    if (user.agent) return 'member'; // never another, whatever is stored
    return user.spaces?.[spaceId]?.level || 'member';
  }

  // The flags a space's own template declares, [{ key, one, many, on }]; [] for none, for a space on no template and for Home.
  flagsOf(spaceId) {
    return this.spaceTemplateFor(spaceId)?.flags || [];
  }

  // The keys of the flags a person in a space has on, in the template's order (plan-space-roles.md, "Flags"): what was ticked or
  // unticked for them, else the template's own start (`on`). A visitor starts with none, so someone who only looks is not counted as a
  // traveler until ticked. A flag the template does not declare is stored and not told. An agent has none, whatever is stored, and neither has someone not in the space. Nothing that decides a right may read this.
  personFlags(key, spaceId) {
    const user = this.userByKey(key);
    if (!user || user.agent || !this.data.spaces.some((r) => r.id === spaceId && r.members.includes(key))) return [];
    const own = user.spaces?.[spaceId]?.flags || {};
    const joins = this.spaceLevel(key, spaceId) !== 'visitor';
    return this.flagsOf(spaceId).filter((f) => (Object.hasOwn(own, f.key) ? own[f.key] : joins && f.on === 'joining')).map((f) => f.key);
  }

  setSpacePrefs(key, spaceId, patch) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    const space = this.spaceById(spaceId);
    if (!space) throw new StoreError(`no such ${this.word('space')}`, 404);
    if (!space.members.includes(key)) throw new StoreError(`not ${this.word('member', { a: true })} of that ${this.word('space')}`);
    if (patch.level !== undefined && !SPACE_LEVELS.includes(patch.level)) throw new StoreError(`level must be one of ${SPACE_LEVELS.join(', ')}.`);
    if (user.agent && patch.level !== undefined && patch.level !== 'member') throw new StoreError(AGENT_CANT_BE);
    if (patch.flags !== undefined) {
      if (user.agent) throw new StoreError('An agent has no flags.');
      if (!isPlainObject(patch.flags) || !Object.keys(patch.flags).length) throw new StoreError('flags must be an object of flag keys, each true or false.');
      const declared = this.flagsOf(spaceId).map((f) => f.key);
      for (const [flag, on] of Object.entries(patch.flags)) {
        if (!declared.includes(flag)) throw new StoreError(`There is no flag called "${flag.slice(0, 40)}" in this ${this.word('space')}.`);
        if (typeof on !== 'boolean') throw new StoreError('flags must be an object of flag keys, each true or false.');
      }
    }
    const entry = this.spaceEntry(user, spaceId);
    if (patch.flags !== undefined) entry.flags = { ...entry.flags, ...patch.flags };
    if (patch.useDefaultImages !== undefined) entry.useDefaultImages = Boolean(patch.useDefaultImages);
    if (patch.level === 'member') delete entry.level;
    else if (patch.level !== undefined) entry.level = patch.level;
    this.save();
    return entry;
  }

  removeMember(spaceId, key) {
    const space = this.data.spaces.find((r) => r.id === spaceId);
    if (!space) throw new StoreError(`no such ${this.word('space')}`, 404);
    if (!space.members.includes(key)) throw new StoreError(`not in that ${this.word('space')}`, 404);
    const before = space.members;
    space.members = this.withAgentsPeople(space.members.filter((k) => k !== key), { had: before }); // their agents there go with them
    // Their address for this space and how they came in and their level there end with their membership; their pictures there stay.
    for (const k of before) if (!space.members.includes(k) && this.userByKey(k)) this.endMembership(this.userByKey(k), spaceId);
    this.save();
    return this.spaceById(spaceId);
  }

  // What ends with a person's membership of a space, without saving: their address for it, `joined` (so someone an owner
  // adds later is not still marked as having come in on their own), their flags and their level (so a moderator who left or was taken
  // off is not one again by joining). That they were a visitor is kept (`leftVisitor`), so coming back does not make them
  // more until an owner names a level (startLevel).
  endMembership(user, spaceId) {
    this.dropSpaceCalendarFeed(user, spaceId);
    const entry = user.spaces?.[spaceId];
    if (entry?.joined) delete entry.joined;
    if (entry?.level === 'visitor') entry.leftVisitor = true;
    if (entry?.level) delete entry.level;
    if (entry?.flags) delete entry.flags;
  }

  // How a member came into a space on their own: { by: 'self' | 'request', at }, or null (an owner added them).
  joinedOf(key, spaceId) {
    const joined = this.userByKey(key)?.spaces?.[spaceId]?.joined;
    return joined ? { by: joined.by, at: joined.at } : null;
  }

  // --- space addresses (plan-space-calendars.md, section 1) --------------------------------------------------------
  // One token per person per space, kept as user.spaces[<space id>].calendarFeed { hash, made, readAt }, the same shape
  // as the personal address. Nothing here checks who may hold one: the routes do, at each read.

  // Deletes the address without saving; the caller saves. True when there was one.
  dropSpaceCalendarFeed(user, spaceId) {
    const entry = user?.spaces?.[spaceId];
    if (!entry?.calendarFeed) return false;
    delete entry.calendarFeed;
    return true;
  }

  // The person and the space whose address hashes to `hash`: { user, spaceId }, or null.
  spaceFeedByHash(hash) {
    if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash)) return null;
    for (const user of this.data.users) {
      for (const [spaceId, entry] of Object.entries(user.spaces || {})) {
        if (entry?.calendarFeed?.hash === hash) return { user, spaceId };
      }
    }
    return null;
  }

  // A new address for this person in this space, replacing any old one (the caller made the token and gives its hash),
  // or none (null).
  setSpaceCalendarFeed(key, spaceId, hash) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    if (hash === null) {
      if (!this.dropSpaceCalendarFeed(user, spaceId)) return null;
      this.save();
      return null;
    }
    if (!/^[0-9a-f]{64}$/.test(String(hash))) throw new StoreError('a feed is kept by its hash');
    const space = this.spaceById(spaceId);
    if (!space) throw new StoreError(`no such ${this.word('space')}`, 404);
    const entry = this.spaceEntry(user, spaceId);
    entry.calendarFeed = { hash, made: new Date().toISOString(), readAt: null };
    this.save();
    return entry.calendarFeed;
  }

  // A read of a space address: kept at most once an hour, as the personal one is.
  noteSpaceCalendarFeedRead(key, spaceId, now = Date.now()) {
    const feed = this.userByKey(key)?.spaces?.[spaceId]?.calendarFeed;
    if (!feed) return;
    if (feed.readAt && now - Date.parse(feed.readAt) < 60 * 60 * 1000) return;
    feed.readAt = new Date(now).toISOString();
    this.save();
  }

  // --- the published calendar (plan-space-calendars.md, section 2) ------------------------------------------------
  // One address for the environment, settings.publishedCalendarFeed { hash, made, readAt }, made by owners and the admin.

  get publishedCalendarFeed() {
    return cleanCalendarFeed(this.data.settings.publishedCalendarFeed);
  }

  setPublishedCalendarFeed(hash) {
    if (hash === null) {
      if (!this.data.settings.publishedCalendarFeed) return null;
      delete this.data.settings.publishedCalendarFeed;
      this.save();
      return null;
    }
    if (!/^[0-9a-f]{64}$/.test(String(hash))) throw new StoreError('a feed is kept by its hash');
    this.data.settings.publishedCalendarFeed = { hash, made: new Date().toISOString(), readAt: null };
    this.save();
    return this.data.settings.publishedCalendarFeed;
  }

  notePublishedCalendarRead(now = Date.now()) {
    const feed = this.data.settings.publishedCalendarFeed;
    if (!feed) return;
    if (feed.readAt && now - Date.parse(feed.readAt) < 60 * 60 * 1000) return;
    feed.readAt = new Date(now).toISOString();
    this.save();
  }

  imageBucket(user, spaceId) {
    if (!spaceId) return user.images;
    return this.spaceEntry(user, spaceId).images;
  }

  imagePath(key, slot, spaceId) {
    const user = this.userByKey(key);
    if (!user) return null;
    const file = spaceId ? user.spaces[spaceId]?.images?.[slot] : user.images[slot];
    if (!file) return null;
    const full = path.join(this.imageDir(key, spaceId), file);
    return fs.existsSync(full) ? full : null;
  }

  // The file to serve for a slot. The profile picture always has a
  // fallback (the initials plate, drawn by the server, not stored here);
  // a Participant slot falls back further, to the server-wide Default
  // Images set below, before finally going transparent; every other slot
  // (Character, background) is simply absent when unset.
  resolveImage(key, slot, spaceId) {
    const full = this.imagePath(key, slot, spaceId);
    return full ? { file: full, slot } : null;
  }

  // The space's own picture if it has one for this slot, else this same
  // user's own picture (no space override), else -- Participant slots only
  // -- the server-wide Default Images picture, else nothing at all. What
  // OBS actually wants to show for a given user in a given space.
  effectiveImage(key, slot, spaceId) {
    const own = (spaceId && this.usesSpaceImages(key, spaceId) && this.resolveImage(key, slot, spaceId)) || this.resolveImage(key, slot);
    if (own) return own;
    if (!PARTICIPANT_SLOTS.includes(slot)) return null;
    const file = this.defaultImagePath(slot);
    return file ? { file, slot } : null;
  }

  setImage(key, slot, buffer, contentType, spaceId) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    if (!SLOTS.includes(slot)) throw new StoreError('unknown image slot');
    if (spaceId && !this.spaceById(spaceId)) throw new StoreError(`no such ${this.word('space')}`, 404);
    const ext = IMAGE_TYPES[contentType];
    if (!ext) throw new StoreError('PNG, JPEG, GIF or WebP only');
    if (!buffer || buffer.length === 0) throw new StoreError('empty upload');
    if (buffer.length > MAX_IMAGE_BYTES) throw new StoreError(`image is larger than ${MAX_IMAGE_BYTES / (1024 * 1024)} MB`);
    const dir = this.imageDir(key, spaceId);
    const bucket = this.imageBucket(user, spaceId);
    const previous = bucket[slot];
    const file = `${slot}-${Date.now().toString(36)}.${ext}`;
    writePrivate(path.join(dir, file), buffer, { inPlace: true });
    bucket[slot] = file;
    this.save();
    if (previous && previous !== file) fs.rmSync(path.join(dir, previous), { force: true });
    return file;
  }

  removeImage(key, slot, spaceId) {
    const user = this.userByKey(key);
    if (!user) throw new StoreError('no such user', 404);
    const bucket = spaceId ? user.spaces[spaceId]?.images : user.images;
    const previous = bucket?.[slot];
    if (bucket) delete bucket[slot];
    this.save();
    if (previous) fs.rmSync(path.join(this.imageDir(key, spaceId), previous), { force: true });
  }

  // Site images: images/site/<name>.<ext>. "icon" is the environment's icon for light mode, "icon-dark" its icon for
  // dark mode, and "background" the picture behind the sign-in page.
  siteImagePath(name) {
    if (!SITE_IMAGES.includes(name)) return null;
    const dir = path.join(this.imagesDir, 'site');
    if (!fs.existsSync(dir)) return null;
    const file = fs.readdirSync(dir).find((f) => f.startsWith(`${name}.`));
    return file ? path.join(dir, file) : null;
  }

  setSiteImage(name, buffer, contentType) {
    if (!SITE_IMAGES.includes(name)) throw new StoreError('unknown image', 404);
    const ext = IMAGE_TYPES[contentType];
    if (!ext) throw new StoreError('PNG, JPEG, GIF or WebP only');
    if (!buffer || buffer.length === 0) throw new StoreError('empty upload');
    if (buffer.length > MAX_IMAGE_BYTES) throw new StoreError(`image is larger than ${MAX_IMAGE_BYTES / (1024 * 1024)} MB`);
    this.removeSiteImage(name);
    const dir = path.join(this.imagesDir, 'site');
    writePrivate(path.join(dir, `${name}.${ext}`), buffer, { inPlace: true });
  }

  removeSiteImage(name) {
    const existing = this.siteImagePath(name);
    if (existing) fs.rmSync(existing, { force: true });
  }

  // The icon the tab, the phone's home screen and a light page show: the light one, else the dark one, else null (the
  // product's mark). A dark page asks for the dark one first (public/brand.js siteIconSrc).
  iconPath() {
    return this.siteImagePath('icon') || this.siteImagePath('icon-dark');
  }

  // Guest images: images/guest/<slot>.<ext>, one shared Participant-only
  // picture set standing in for a real member's own images (guests have no
  // profile, no account, nothing to hang per-guest pictures off of).
  guestImagePath(slot) {
    if (!PARTICIPANT_SLOTS.includes(slot)) return null;
    const dir = path.join(this.imagesDir, 'guest');
    if (!fs.existsSync(dir)) return null;
    const file = fs.readdirSync(dir).find((f) => f.startsWith(`${slot}.`));
    return file ? path.join(dir, file) : null;
  }

  setGuestImage(slot, buffer, contentType) {
    if (!PARTICIPANT_SLOTS.includes(slot)) throw new StoreError('unknown image', 404);
    const ext = IMAGE_TYPES[contentType];
    if (!ext) throw new StoreError('PNG, JPEG, GIF or WebP only');
    if (!buffer || buffer.length === 0) throw new StoreError('empty upload');
    if (buffer.length > MAX_IMAGE_BYTES) throw new StoreError(`image is larger than ${MAX_IMAGE_BYTES / (1024 * 1024)} MB`);
    this.removeGuestImage(slot);
    const dir = path.join(this.imagesDir, 'guest');
    writePrivate(path.join(dir, `${slot}.${ext}`), buffer, { inPlace: true });
  }

  removeGuestImage(slot) {
    const existing = this.guestImagePath(slot);
    if (existing) fs.rmSync(existing, { force: true });
  }

  // Default images: images/default/<slot>.<ext>, the server-wide Participant
  // picture a member's own effectiveImage() falls back to once they (and
  // their space, if any) have neither set one -- see effectiveImage above.
  defaultImagePath(slot) {
    if (!PARTICIPANT_SLOTS.includes(slot)) return null;
    const dir = path.join(this.imagesDir, 'default');
    if (!fs.existsSync(dir)) return null;
    const file = fs.readdirSync(dir).find((f) => f.startsWith(`${slot}.`));
    return file ? path.join(dir, file) : null;
  }

  setDefaultImage(slot, buffer, contentType) {
    if (!PARTICIPANT_SLOTS.includes(slot)) throw new StoreError('unknown image', 404);
    const ext = IMAGE_TYPES[contentType];
    if (!ext) throw new StoreError('PNG, JPEG, GIF or WebP only');
    if (!buffer || buffer.length === 0) throw new StoreError('empty upload');
    if (buffer.length > MAX_IMAGE_BYTES) throw new StoreError(`image is larger than ${MAX_IMAGE_BYTES / (1024 * 1024)} MB`);
    this.removeDefaultImage(slot);
    const dir = path.join(this.imagesDir, 'default');
    writePrivate(path.join(dir, `${slot}.${ext}`), buffer, { inPlace: true });
  }

  removeDefaultImage(slot) {
    const existing = this.defaultImagePath(slot);
    if (existing) fs.rmSync(existing, { force: true });
  }
}

// A stored calendar feed, { hash, made, readAt }, or null when it is not one.
function cleanCalendarFeed(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.hash !== 'string' || !/^[0-9a-f]{64}$/.test(raw.hash)) return null;
  const when = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
  return { hash: raw.hash, made: when(raw.made) || new Date().toISOString(), readAt: when(raw.readAt) };
}

// A first-password link as stored (plan-first-password.md): { hash, expiresAt } (not used yet) or
// { claim, claimedAt, expiresAt } (used, the password not set yet; claim: the random id of that use, 32 hex characters),
// the times ISO. Null for anything else, and for an account that may never have one: a host admin's stand-in, or one
// with a password already.
function cleanFirstPassword(u) {
  const raw = u?.firstPassword;
  if (!raw || typeof raw !== 'object' || u.hostAdmin || typeof u.passwordHash === 'string') return null;
  const when = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
  if (!when(raw.expiresAt)) return null;
  if (typeof raw.hash === 'string' && /^[0-9a-f]{64}$/.test(raw.hash)) return { hash: raw.hash, expiresAt: raw.expiresAt };
  if (typeof raw.claim === 'string' && /^[0-9a-f]{32}$/.test(raw.claim) && when(raw.claimedAt)) return { claim: raw.claim, claimedAt: raw.claimedAt, expiresAt: raw.expiresAt };
  return null;
}

// A person's linked GitHub account as stored (plan-github-full-sync.md, section 4): { id, login, at }, `id` GitHub's account id
// (a positive whole number), `login` as GitHub makes them (letters, digits and single dashes, at most 39), `at` an ISO time. Null
// for anything else. Nothing else of the account is ever kept (no name, picture or e-mail address).
const GITHUB_LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
function cleanGithub(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!Number.isSafeInteger(raw.id) || raw.id < 1 || typeof raw.login !== 'string' || !GITHUB_LOGIN.test(raw.login)) return null;
  if (typeof raw.at !== 'string' || Number.isNaN(Date.parse(raw.at))) return null;
  return { id: raw.id, login: raw.login, at: new Date(raw.at).toISOString() };
}
// A person's notice switches (plan-added-notices.md): the kinds of notice, and for each the bell and email, true or false.
// The whole set, or null when every switch is on (the default, which is not stored).
const NOTICE_KINDS = Object.freeze(['added', 'role', 'named']);
const NOTICE_WAYS = Object.freeze(['bell', 'email']);
function cleanNotices(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  let allOn = true;
  for (const k of NOTICE_KINDS) {
    const r = raw[k] && typeof raw[k] === 'object' ? raw[k] : {};
    out[k] = { bell: r.bell !== false, email: r.email !== false };
    if (!out[k].bell || !out[k].email) allOn = false;
  }
  return allOn ? null : out;
}
// The people as loaded, with at most one per GitHub id: a later record that names an id already linked loses its link.
function oneGithubEach(users) {
  const seen = new Set();
  for (const u of users) {
    if (!u.github) continue;
    if (seen.has(u.github.id)) delete u.github; else seen.add(u.github.id);
  }
  return users;
}

// A person's other calendars as stored: at most five, each with its address sealed (an "aesgcm$" value); one with a
// plain or missing address is dropped rather than kept.
const MAX_EXTERNAL_CALENDARS = 5;
function cleanExternalCalendars(raw) {
  if (!Array.isArray(raw)) return [];
  const when = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
  const out = [];
  for (const c of raw) {
    if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !/^[A-Za-z0-9_-]{1,24}$/.test(c.id)) continue;
    if (typeof c.url !== 'string' || !c.url.startsWith('aesgcm$') || out.some((x) => x.id === c.id)) continue;
    out.push({ id: c.id, name: cleanText(c.name, 40) || 'Calendar', url: c.url, readAt: when(c.readAt), error: typeof c.error === 'string' && c.error ? c.error.slice(0, 200) : null });
    if (out.length >= MAX_EXTERNAL_CALENDARS) break;
  }
  return out;
}

class StoreError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

module.exports = {
  SPACE_NAME_MAX, NOTICE_KINDS, NOTICE_WAYS, cleanNotices,
  Store, StoreError, AGENT_CANT_BE, SLOTS, PARTICIPANT_SLOTS, CHARACTER_SLOTS, SPACE_PROFILES, SPACE_PROFILE_SLOTS,
  VISITOR, SPACE_LEVELS, LEGACY_SLOTS, SITE_IMAGES, ROLES, ASSIGNABLE_ROLES, hasOwnerRights, ROLE_PERMISSIONS, IMAGE_TYPES, MAX_IMAGE_BYTES, DEFAULT_BORDER_COLOR, LOBBY, randomToken, cleanText, cleanLogin,
  sanitizeMfa, CURRENCIES, QUALITY_OPTIONS, SCREEN_QUALITY_OPTIONS, LANGUAGES, BUILTIN_THEME_IDS: BUILTIN_THEMES.map((t) => t.id), displayNameProblem,
  THEME_BASE, THEME_OPTIONAL, DEFAULT_THEME, cleanColor, colorGridProblem, MAX_COLOR_GRID, colorRecentProblem, MAX_COLOR_RECENT, MAX_PINNED, cleanAuthor, cleanReactions, cleanThemeName, MAX_THEMES,
  DEFAULT_HOME_ICON, UNNAMED_ENVIRONMENT, MAX_EXTERNAL_CALENDARS, DEFAULT_SETTINGS,
};
