// One environment's own services: everything under the seam server/index.js reaches by name (store, modules,
// moduleData, moduleHooks, chatHistory, moduleLinks, moduleBus, moduleSettings, ai, moduleUploads, vault, pageLinks, bookingPages,
// bookings, geocodeCache,
// regionCutJobs, and the smaller in-memory state beside them), built once from one data directory. This is
// phase 1 of documentation/plans/plan-environments.md: with no BASE_DOMAIN there is exactly one environment, built
// from DATA_DIR directly -- this file is what that construction always was, factored out so index.js can build
// the same set again for each environment's own directory (DATA_DIR/environments/<slug>/), and index.js's request handlers
// keep reading `store`, `modules` and the rest by the names they use today (see the AsyncLocalStorage + Proxy
// wiring in index.js, right after this file's exports are required).
//
// What is NOT built here, because it is the host's, not any one environment's: the LiveKit client for the call
// service (one call service, shared -- each environment's calls are named apart, see server/call-names.js), the pre-made backgrounds and Font
// Awesome files (part of the app itself, or an admin's own Pro package at DATA_DIR/fontawesome-pro -- see the
// migration note in plan-environments.md: that folder and host.json are the two things a migration never moves).
'use strict';

const fs = require('fs');
const { writePrivate } = require('./private-files');
const path = require('path');
const { EventEmitter } = require('events');
const { Store, randomToken, hasOwnerRights } = require('./store');
const { ModuleManager } = require('./modules');
const { BUILTIN_MODULE_IDS } = require('./templates');
const { ModuleData } = require('./module-data');
const { ModuleHolds, HOLD_SECONDS } = require('./module-holds');
const { ModuleHooks } = require('./module-hooks');
const { ChatHistory, CHAT_LIMITS } = require('./chat-history');
const { AsideLife } = require('./aside-life');
const { Attention } = require('./attention');
const { Facts } = require('./facts');
const { Visits } = require('./visits');
const { Tags } = require('./tags');
const { Comments, objectAlive } = require('./comments');
const { dropFromMost } = require('./drop-most');
const { ModuleLinks } = require('./module-links');
const { ModuleBus } = require('./module-bus');
const { ModuleSettings } = require('./module-settings');
const { Ai } = require('./ai');
const { ModuleUploads } = require('./module-uploads');
const { VaultStore } = require('./vault-store');
const { LinkRecords } = require('./share-links');
const { GUEST_LOCKED, VISITOR_LOCKED } = require('./vault-types');
const { GeocodeCache } = require('./geocode');
const { RegionCutJobs } = require('./region-cut');
const { ModuleLimits } = require('./module-limits');
const { ExternalCalendars } = require('./external-calendars');
const { LiveRegister } = require('./live');
const { ModuleLive } = require('./module-live');
const { fetchCalendar } = require('./link-preview');
const auth = require('./auth');
const spaceAccess = require('./space-access');
const { migrateEnvironment } = require('./migrate-names');
const { GuestAgreements } = require('./agreements');
const accessRequestsLib = require('./access-requests');
const guestDoorLib = require('./guest-door');
const { Tokens, MEMBER_LIFETIME } = require('./tokens');
const { AgentLog, readAgentsMadePerHour } = require('./agent-log');
const { ServerLog } = require('./server-log');
const { fill: fillWords } = require('./words');
const { AgentRecords } = require('./agent-records');
const { agentModuleKeys, agentModuleOffKeys, agentDeleteDirectRow } = require('./agent-routes');
const { IssuePulls } = require('./issues');

// The same read-access guard index.js's route handlers use (its own moduleCan), needed here only for
// ModuleHooks' resolveRecipients. Duplicated rather than shared, since it is three lines and pure, and this file
// must not require index.js (index.js requires this one).
// The fixed sentences of the `startup` lines an environment's build writes (plan-server-log.md, section 1): never a value.
const START_SAY = Object.freeze({
  migrated: 'The names migration ran a part over this {environment}\'s data.', // its words are the defaults: none is read yet
  adminMade: 'No ADMIN_PASSWORD is set, so an admin was made with a password said once on the console.',
  noAdmin: 'This install has no server admin: ADMIN_LOGIN and ADMIN_PASSWORD are not set.',
  adminIsAgent: 'ADMIN_LOGIN is an agent\'s login here, so it cannot make the server\'s admin.',
  adminIsHost: 'ADMIN_LOGIN is the host admin\'s login here, so it cannot make the server\'s admin.',
  adminMoved: 'ADMIN_LOGIN names another account, so the one it named before is no longer the server\'s admin.',
});

function moduleCan(manifest, perms, need) {
  const guard = need && manifest.access?.[need];
  return !guard || Boolean(perms[`module.${manifest.id}.${guard}`]);
}

// Builds and wires one environment's full set of services from its own data directory: everything that used to
// run once, globally, at server startup now runs here -- once per environment, whether that is the single
// default environment (no BASE_DOMAIN) or one environment's own directory.
//
// `admin`, when given `{ login, password }`, makes the server's admin on a single-environment install (plan-names
// decision 7): ADMIN_LOGIN and ADMIN_PASSWORD on every start. The account with that login becomes `admin` (an install
// upgraded by step 4 had made it an owner) and takes that password when it differs; with no such account one is
// made. With no password set, only a brand-new install (no accounts at all) gets an admin, with a random password
// logged once; an install with accounts gets nothing made and nobody promoted, and one line in the log. Only
// for the default environment; a hosted environment's server admin is the host admin, in host.json.
//
// `managed`, when given, is the function this environment's own Ai instance calls to read the host's managed
// AI service (documentation/plans/plan-environments.md, "Managed AI") -- index.js's own, closing over the host
// registry and the AI_* environment variables. Defaults to offering none, for a caller (a test) that does not
// need it. `secretsKey`, when given, returns the key (a 32-byte Buffer) the environment's own AI key is encrypted
// with at rest in modules/secrets.json -- index.js's secretsKeyBuf, the same key as every two-step secret. Without it (a test
// that does not need it) no key can be kept. `vaultDir` is the folder this environment's library files
// (server/vault-store.js) keep their bytes in: index.js names it under VAULT_DIR; without it (a test), <dataDir>/vault.
// `paused()` says whether the host suspended it: its schedules wait meanwhile.
// `onVaultBytes(delta)` is told every change in what they keep (index.js's total for VAULT_MAX_GB).
//
// `serverLog`, when given, is the server log this environment writes to (index.js hands a single install's host log in, the
// same folder); without it, one of its own in its server-log/ folder.
function buildEnvironment(dataDir, { slug = null, admin = null, log = console.log, managed = () => null, secretsKey = null, vaultDir = null, onVaultBytes = () => {}, vaultSweepMs = 10000, paused = null, serverLog: givenServerLog = null } = {}) {
  // The server log (plan-server-log.md): this environment's own lines, in its server-log/ folder. The key its address tags are
  // made with is set by index.js (the host's, on a host with environments). Made first, so the migration's result is a line.
  const serverLog = givenServerLog || new ServerLog(dataDir, { env: slug || '' });
  const startLine = (level, reason, detail = null) => serverLog.write({ area: 'startup', level, reason: fillWords(reason), detail });
  // The Names migration (documentation/plans/plan-names.md, "The migration") runs before Store reads app.json, so
  // every service below reads this environment's data in its current shape. Throws a MigrationError naming the
  // file when a part cannot finish, and nothing is built. Each part that ran is a `startup` line (its id, how many files moved).
  migrateEnvironment(dataDir, {
    log: (message, ran) => {
      log(message);
      if (ran && typeof ran.part === 'string') startLine('info', START_SAY.migrated, `Part ${ran.part}, ${ran.moved} file${ran.moved === 1 ? '' : 's'} moved.`);
    },
  });
  const store = new Store(dataDir);
  // Which spaces pull a repository's issues into Project (server/issues.js): issues.json, this environment's own.
  const issuePulls = new IssuePulls(dataDir);
  const modules = new ModuleManager(dataDir);
  const moduleData = new ModuleData(modules.dir);
  // What a Clear took, held for its Undo (server/module-holds.js); index.js sets runIn and onExpire.
  const moduleHolds = new ModuleHolds(modules.dir, { holdSeconds: undoSeconds(process.env.CLEAR_UNDO_SECONDS) });
  store.extraPermissions = () => modules.permissionList(); // enabled modules' permissions join the Roles grid
  // The permissions guests never have, whatever is stored for them: a library module's (server/vault-types.js) and changing the
  // space's tags (server/tags.js).
  const libraryLocked = (keys) => modules.enabledAll().filter(({ manifest }) => manifest.library).flatMap(({ manifest }) => keys.map((k) => `module.${manifest.id}.${k}`));
  const publishLocked = () => [
    // a module's `share` when it shares a page (plan-share-link.md, decision 4): never a guest's.
    ...modules.enabledAll().filter(({ manifest }) => manifest.share && manifest.share.page && !manifest.library).map(({ manifest }) => `module.${manifest.id}.share`),
    // and a module's `booking` (plan-booking-pages.md, "Who may publish"): never a guest's.
    ...modules.enabledAll().filter(({ manifest }) => manifest.booking).map(({ manifest }) => `module.${manifest.id}.booking`),
  ];
  store.guestLocked = () => [
    ...libraryLocked(GUEST_LOCKED),
    ...publishLocked(),
    'manageTags',
    // and the comments' (server/comments.js; plan-comments.md, decision 4): guests have no comments in the first version.
    'comment', 'manageComments',
  ];
  // The permissions a visitor never has (plan-space-roles.md: "a visitor writes nowhere but Chat and comments"): each module's
  // write permission, what changes or shares a library's files (they see and download them), sharing and booking pages, and the space's tags.
  store.visitorLocked = () => [
    ...modules.enabledAll().filter(({ manifest }) => manifest.access?.write).map(({ manifest }) => `module.${manifest.id}.${manifest.access.write}`),
    ...libraryLocked(VISITOR_LOCKED),
    ...publishLocked(),
    'manageTags',
  ];
  // The module rows the Roles grid's Agent column may tick: those guarding what an agent can reach (server/agent-routes.js).
  store.agentModuleKeys = () => modules.enabledAll().flatMap(({ manifest }) => agentModuleKeys(manifest));
  store.agentModuleOffKeys = () => modules.enabledAll().flatMap(({ manifest }) => agentModuleOffKeys(manifest));
  // The Agent column's "Delete {objects} without asking" rows, one for each enabled module with a delete action, in that
  // module's group (plan-agent-delete-and-roles.md, step 1).
  store.agentDeleteRows = () => modules.enabledAll().map(({ manifest }) => {
    const row = agentDeleteDirectRow(manifest);
    // `write`: the module's write row, which a person must hold for their agent to have this one (Store#agentPermissionsFor).
    return row ? { ...(manifest.access?.write ? { write: `module.${manifest.id}.${manifest.access.write}` } : {}), key: row.key, label: row.label, group: modules.permissionGroup(manifest), agentOnly: true, column: 'agent' } : null;
  }).filter(Boolean);
  // A manifest's text in this environment's words, and a module's display name and icon (server/store.js).
  modules.wordsOf = () => store.sharedWords();
  modules.displayOf = (id) => store.moduleDisplay(id);
  store.moduleIconIds = () => Object.entries(modules.registry.modules).map(([id, e]) => modules.storedManifestOf(id, e.version)?.icon).filter(Boolean);
  // The one list that decides a place's modules (plan-template-modules.md, decision 3): the installed modules enabled for this
  // environment (with what they require), in the catalog's order, then the built-in ones. store.lookOf answers it.
  store.enabledModuleIds = () => [...modules.enabledAll().map(({ manifest }) => manifest.id), ...BUILTIN_MODULE_IDS];
  // What a space's template resolves from outside the store: here, the installed modules (index.js adds the host's templates).
  store.lensStamp = () => `m${modules.revision}`;

  // Made before the hooks: a notification about a copy asks it who may see the copy's original.
  const moduleLinks = new ModuleLinks(modules.dir);
  // Who a module notification reaches: people who could see that module in that place. One about a copy of another module's
  // object (`ref`, a schedule's: a reminder of a Calendar copy; GitHub #857) reaches only those who may also see the original:
  // in its space (or with the owner's rights) and holding its module's read there; nobody while that module is off there,
  // whoever it was sent to (a space, the environment or one person).
  const moduleHooks = new ModuleHooks(modules.dir, {
    resolveRecipients: ({ module, spaceId, ref }, to) => {
      const found = modules.enabled(module);
      if (!found) return [];
      const original = ref ? moduleLinks.pairIndex().copyOf(ref) : null;
      const source = original ? modules.enabled(original.module) : null;
      if (original && (!source || original.scope !== 'space' || !modules.isOnIn(original.module, original.space))) return [];
      const originalSpace = original ? store.spaceById(original.space) : null;
      if (original && !originalSpace) return [];
      const seesOriginal = (k) => !original || ((hasOwnerRights(store.userByKey(k)) || originalSpace.members.includes(k)) && moduleCan(source.manifest, store.spacePermissions(k, original.space), 'read'));
      let keys = [];
      if (to === 'space') keys = spaceId ? store.spaceById(spaceId)?.members || [] : [];
      else if (to === 'environment') keys = store.users.map((u) => u.key);
      // One person, by key: from a space, only someone in it (or an owner).
      else keys = store.userByKey(to) && (!spaceId || hasOwnerRights(store.userByKey(to)) || (store.spaceById(spaceId)?.members || []).includes(to)) ? [to] : [];
      // A space closed for set up sends its content only to the people who may enter it (spaceAccess.mayEnter).
      const closed = spaceId ? store.spaceById(spaceId) : null;
      const mayEnter = (k) => !spaceAccess.isClosed(closed) || spaceAccess.mayEnter({ key: k, owner: hasOwnerRights(store.userByKey(k)), moderates: store.spaceLevel(k, closed.id) === 'moderator' ? [closed.id] : [] }, closed);
      // An agent account (plan-agent-access.md) is never sent a notification.
      return keys.filter((k) => store.userByKey(k) && !store.userByKey(k).agent && !store.isHeld(store.userByKey(k)) && mayEnter(k) && moduleCan(found.manifest, store.spacePermissions(k, spaceId), 'read') && seesOriginal(k));
    },
  });
  if (paused) moduleHooks.paused = paused;
  moduleHooks.start();

  const limiter = new auth.LoginLimiter();
  const moduleLimits = new ModuleLimits();
  // Guests' agreements to the host's texts (server/agreements.js): this environment's own agreements.json, read now
  // when it is there and made only when a guest first agrees.
  const guestAgreements = new GuestAgreements(dataDir, { log });
  // Who is here as a guest, and how many new guest sessions each address has opened lately (server/guest-door.js).
  const accessLimits = accessRequestsLib.readLimits();
  const accessRequests = new accessRequestsLib.AccessRequests(dataDir, { log, limits: accessLimits });
  const accessAddresses = new guestDoorLib.NewSessionLimiter(accessLimits.perAddress, 24 * 3600000);
  const guestRegister = new guestDoorLib.GuestRegister();
  const guestLimits = guestDoorLib.readLimits();
  const newGuestSessions = new guestDoorLib.NewSessionLimiter(guestLimits.perAddress);
  // Agents (plan-agent-access.md): this environment's own tokens (tokens.json) and its agents' log and limits
  // (the agent-log/ folder), so a token made here is never found in another environment.
  const tokens = new Tokens(dataDir);
  for (const key of store.droppedAgents || []) tokens.revoke(key); // an agent dropped at load leaves no token (store.js)
  const agentLog = new AgentLog(dataDir, { whoseAgent: (key) => store.whoseAgent(key) });
  // How many agents each person made in the last hour.
  const agentsMade = new guestDoorLib.NewSessionLimiter(readAgentsMadePerHour(), 3600000);
  // Agents' asks and the undo records of their changes, both kinds (plan-agent-edit-delete.md, "The contract", 4; agent-records.json).
  const agentRecords = new AgentRecords(dataDir, { log, whoseAgent: (key) => store.whoseAgent(key) });
  // Ends every token and connection of this person's agents, and what waits for an answer: with their own way in (a password, a
  // personal link). The agents stay, and are connected again. `by`: the key of who did it, null for the server itself.
  // So do the set-up agents' tokens and connections this person made (plan-agent-owners.md, decision 23).
  function endAgentsWaysIn(person, by = null) {
    for (const agent of store.agentsOf(person)) endWayIn(agent.key, by);
    endSetupWaysIn(person, by);
  }
  // Ends the set-up agents' tokens and connections this person made: with their sign-in, or with their account.
  function endSetupWaysIn(person, by = null) {
    for (const agent of tokens.agentsMadeBy(person)) endWayIn(agent, by);
  }
  // Someone who stops having an owner's rights keeps their agents, whose tokens and sign-ins then last no longer than a
  // member's may. The set-up agents' tokens and connections they made end (plan-agent-owners.md, decision 23; Thomas,
  // 2026-12-31): the set-up agent stays, and any owner connects it again. Other makers' credentials go on.
  function endOwnerReach(person, by = null) {
    for (const agent of store.agentsOf(person)) tokens.capLife(agent.key, MEMBER_LIFETIME);
    endSetupWaysIn(person, by);
  }
  function endWayIn(agent, by) {
    const connection = tokens.of(agent, 'connection');
    tokens.revoke(agent);
    if (connection) agentLog.write({ agent, token: connection.id, event: 'ended', app: connection.app, by, kind: null });
    agentRecords.expire((a) => a.agent === agent);
  }

  if (admin) {
    const login = admin.login || 'admin';
    const password = admin.password || admin.key;
    const existing = store.userByLogin(login);
    if (!password) {
      // No password set: only a brand-new install (no accounts at all) gets an admin, with a random password logged
      // once. Anywhere else nothing is made and nobody is promoted, not even an owner with the default login.
      if (store.users.length === 0) {
        const given = randomToken(9);
        const made = store.addUser({ login, displayName: login, role: 'member', passwordHash: auth.hashPassword(given) });
        store.setServerAdmin(made.key);
        log(`No admin yet and no ADMIN_PASSWORD set. Created "${login}" with password: ${given}`);
        startLine('warn', START_SAY.adminMade); // never the password, which only the console has
      } else if (store.serverAdmins().length === 0) {
        log('This install has no server admin. Set ADMIN_LOGIN and ADMIN_PASSWORD, then restart, to have one.');
        startLine('warn', START_SAY.noAdmin);
      }
    } else if (existing && existing.agent) {
      log(`"${login}" is an agent's login here, so ADMIN_LOGIN cannot make it the server's admin. Choose another ADMIN_LOGIN.`);
      startLine('warn', START_SAY.adminIsAgent);
    } else if (existing && existing.hostAdmin) {
      log(`"${login}" is the host admin's account here, so ADMIN_LOGIN cannot make it the server's admin. Choose another ADMIN_LOGIN.`);
      startLine('warn', START_SAY.adminIsHost);
    } else if (existing) {
      // Made (again) the admin: an install upgraded by step 4 had made this account an owner. The password is set only
      // when it differs, so a restart with the same ADMIN_PASSWORD signs nobody out.
      const samePassword = auth.checkPassword(password, existing.passwordHash);
      if (existing.role !== 'admin' || !samePassword) {
        store.setServerAdmin(existing.key, samePassword ? undefined : auth.hashPassword(password));
        if (!samePassword) endAgentsWaysIn(existing.key);
        log(`Admin "${login}" updated from the environment.`);
      }
    } else {
      const made = store.addUser({ login, displayName: login, role: 'member', passwordHash: auth.hashPassword(password) });
      store.setServerAdmin(made.key);
      log(`Admin "${login}" created from the environment.`);
    }
    // ADMIN_LOGIN moved to another account (Thomas, 2026-12-31): the one it named before is an ordinary member, and its
    // sessions are a member's from now on. Only once the account it names is the admin, so there is always one; with no
    // ADMIN_PASSWORD, or a login that cannot be the admin, nothing changes.
    const named = password ? store.userByLogin(login) : null;
    if (named && named.role === 'admin' && !named.hostAdmin) {
      for (const old of store.serverAdmins().filter((u) => u.key !== named.key)) {
        store.demoteServerAdmin(old.key);
        endOwnerReach(old.key);
        log(`"${old.login}" is no longer the server's admin: ADMIN_LOGIN names "${named.login}". It is a member now.`);
        startLine('info', START_SAY.adminMoved);
      }
    }
  }

  // Who is on the site, in which space and on the call (server/live.js: the live streams and POST /api/presence), and
  // pending two-person invitations -- both in memory only, never meeting another environment's. liveEvents tells the
  // open live streams (GET /api/live) of a change: ('presence', spaceId); what the server tells a space's chat (tellChat
  // in index.js): ('chat', spaceId, { type, ... }); and that who may read changed: ('access').
  const live = new LiveRegister();
  const liveEvents = new EventEmitter();
  liveEvents.setMaxListeners(0);
  // Modules' live messages (server/module-live.js): who has a module stream open in which space, who joined which
  // module's live messages there, the rates and the sequence numbers. In memory only, never meeting another environment's.
  const moduleLive = new ModuleLive();
  const invites = new Map(); // id -> { id, from, to, spaceId, at }
  const inviteEvents = new EventEmitter();
  inviteEvents.setMaxListeners(0);
  // The theme changed (the owner's theme, its colors or its default mode: 'theme'), or one person picked their own
  // light or dark ('mode'): told to every open page over /api/notifications/stream so it switches without a reload.
  const themeEvents = new EventEmitter();
  themeEvents.setMaxListeners(0);
  // The module list changed (a module installed, turned on or off, rolled back or removed): told to every open page over
  // /api/notifications/stream as a bare 'modules' event (no ids), and each page asks again for what it may see.
  const moduleEvents = new EventEmitter();
  moduleEvents.setMaxListeners(0);

  // The chat pictures relayed lately (POST /api/spaces/:id/chat/pictures): never their bytes, only id -> { space, by, who, at },
  // so the person who sent one (or a moderator) can delete it for everyone and Clear... can take it.
  const chatPictures = new Map();
  // A picture sent in this space and still known: its record goes a day after it was sent.
  const chatPictureOf = (spaceId, id) => {
    const p = chatPictures.get(id);
    return p && p.space === spaceId && Date.now() - p.at < CHAT_LIMITS.PICTURE_RECORD_MS ? p : null;
  };

  const chatHistory = new ChatHistory(dataDir, { pictureOf: chatPictureOf });
  // Once, on the first start after the one chat store (plan-chat-model.md): the old private AI threads move in as
  // private messages, and ai-threads.json is renamed to ai-threads.moved.json. A later start does nothing.
  const movedThreads = chatHistory.moveThreads((key) => store.userByKey(key)?.displayName || null);
  if (movedThreads) log(`Moved ${movedThreads} private AI ${movedThreads === 1 ? 'message' : 'messages'} into the chat.`);
  // An aside's own chat (GitHub #2244): held in memory only, never written, so it is in no file, export or backup, and gone
  // when the aside is (server/index.js, endAside) or the server stops. How long an aside lasts: server/aside-life.js.
  const asideChat = new ChatHistory(null, { pictureOf: chatPictureOf });
  const asideLife = new AsideLife();
  const chatPosts = new Map(); // who -> recent post times, to keep one person from flooding a space's history
  // "<space id>:<message id>:<link>" -> when that link's preview was asked for (plan-chat-links.md): one read per link of a
  // message, never retried after a failure, and never two at once. Only the first five minutes count, so older ones are dropped.
  const chatPreviewsAsked = new Map();

  const attention = new Attention(dataDir);
  const facts = new Facts(dataDir);
  const visits = new Visits(dataDir); // when each person last saw Home and entered each space (server/visits.js, Today)
  const tags = new Tags(dataDir); // the shared tags, one list per space (server/tags.js)
  // Comments on modules' content, one file per space in comments/ (server/comments.js). Its daily sweep asks whether a thread's
  // object is still in the module's data; a module that is not on this server now can't be asked, and its threads wait.
  const comments = new Comments(path.join(dataDir, 'comments'), {
    alive: (spaceId, moduleId, object) => {
      const found = modules.enabled(moduleId);
      if (!found || !found.manifest.comments || !store.spaceById(spaceId)) return null;
      return objectAlive(moduleData, found.manifest, spaceId, object);
    },
  });
  const moduleBus = new ModuleBus(modules.dir);
  const moduleSettings = new ModuleSettings(modules.dir, secretsKey);
  // The template layer of every module setting (plan-templates-redesign.md, "The module manifest"): what the template a place
  // reads gives the module, through the one resolver.
  moduleSettings.lens = (moduleId, place) => store.moduleLens(place, moduleId);

  const ai = new Ai(dataDir, process.env, undefined, managed, secretsKey, moduleSettings.secrets); // its key is the AI Assistant module's sealed secret
  ai.moduleOn = () => modules.enabled('assistant') !== null; // AI is not turned on while the AI Assistant module is not installed or is off

  // A person's other calendars (plan-google-calendar.md, Part 2): read through the private-address guard, kept in
  // memory. Their addresses are sealed with the same key as every other secret; without a key (a test that does not
  // need it) none can be opened, so none is read.
  const externalCalendars = new ExternalCalendars({
    store,
    open: (sealed) => (secretsKey ? auth.decryptSecret(sealed, secretsKey()) : null),
    fetch: fetchCalendar,
  });

  const moduleUploads = new ModuleUploads(modules.dir);
  // A space's library files: their bytes in the vault folder, their records beside the module's data.
  // How a public link's token is kept sealed beside its hash, so its maker can copy the address again (server/share-links.js):
  // one way for the Vault's share links, shared pages and booking pages. Without a key (a test that gives none) nothing is
  // sealed: a link is made and opens as ever, and its address can't be copied again.
  const sealing = secretsKey ? {
    seal: (token) => auth.encryptSecret(token, secretsKey()),
    open: (sealed) => auth.decryptSecret(sealed, secretsKey()),
  } : {};
  const vault = new VaultStore({ bytesDir: vaultDir || path.join(dataDir, 'vault'), modulesDir: modules.dir, onBytes: onVaultBytes, spaceExists: (id) => Boolean(store.spaceById(id)), budgetMs: vaultSweepMs, sealing });
  // Once, with counts, only when something was found.
  {
    const w = vault.swept;
    const found = [
      [w.parts, 'unfinished upload'], [w.orphans, 'file with no record', 'files with no record'], [w.missing, 'record whose file is missing', 'records whose files are missing'],
      [w.folders, 'empty or leftover folder'], [w.spaces, `deleted ${store.word('space')} still holding files`, `deleted ${store.word('space', { many: true })} still holding files`],
    ].filter(([n]) => n).map(([n, one, many]) => `${n} ${n === 1 ? one : (many || `${one}s`)}`);
    if (found.length) log(`Library sweep of ${vaultDir || path.join(dataDir, 'vault')}: ${found.join(', ')}${w.partial ? ' (stopped early; the rest on the next start)' : ''}.`);
  }
  // A module's shared pages (server/page-share.js, plan-share-link.md): its links and their stored copies, one file per
  // module and space in DATA_DIR/modules/<id>/shared-pages/, never in the module's data. A page link may never end.
  const pageLinks = new LinkRecords({ modulesDir: modules.dir, folder: 'shared-pages', never: true, ...sealing });
  {
    const gone = pageLinks.sweep((id) => Boolean(store.spaceById(id)));
    if (gone) log(`Removed the shared pages of ${gone} deleted ${gone === 1 ? store.word('space') : store.word('space', { many: true })}.`);
  }
  // Booking pages (server/booking.js, plan-booking-pages.md): a person's pages and the bookings strangers made on them, one
  // file per module and person in DATA_DIR/modules/<id>/booking-pages/ and .../bookings/, never in the module's data. A
  // page never ends, and its token is kept sealed beside its hash so its maker can copy the address again; a booking's
  // link ends when its visitor's details are to be removed (30 days after the meeting or its cancelling). Both go with
  // their person.
  const bookingPages = new LinkRecords({
    modulesDir: modules.dir, folder: 'booking-pages', holder: 'person', never: true, ...sealing,
  });
  const bookings = new LinkRecords({ modulesDir: modules.dir, folder: 'bookings', holder: 'person', never: false });
  {
    const people = (key) => Boolean(store.userByKey(key));
    const gone = bookingPages.sweep(people) + bookings.sweep(people);
    const old = bookings.dropAllEnded();
    if (gone) log(`Removed the booking pages and bookings of ${gone === 1 ? 'a person' : `${gone} people`} no longer here.`);
    if (old) log(`Removed ${old} ${old === 1 ? 'booking' : 'bookings'} whose visitor's details were due to go.`);
  }
  // A person with a live booking page whose free times their other calendars shape is read on the timer while away.
  externalCalendars.keepFresh = () => {
    if (store.settings.bookingPages !== true) return [];
    const keys = new Set();
    for (const moduleId of bookingPages.modulesWith()) {
      for (const key of bookingPages.holdersOf(moduleId)) {
        if ([...bookingPages.map(moduleId, key).values()].some((p) => p.on !== false && Array.isArray(p.blocks?.external) && p.blocks.external.length)) keys.add(key);
      }
    }
    return [...keys];
  };
  const geocodeCache = new GeocodeCache(modules.dir);
  const regionCutJobs = new RegionCutJobs(dataDir);

  // A Font Awesome icon as inline SVG, cached by id -- keyed off this environment's own custom icons
  // (store.settings.icons), so two environments' same id can mean two different icons.
  const iconSvgs = new Map();

  // What modules have been doing (DATA_DIR/modules/activity.json), for the admin's activity list. Written a few
  // seconds after a change and on the way out (see flushEnvironment).
  const activityFile = path.join(modules.dir, 'activity.json');
  const moduleActivity = (() => {
    try {
      const raw = JSON.parse(fs.readFileSync(activityFile, 'utf8'));
      return Array.isArray(raw) ? raw.slice(-300) : [];
    } catch {
      return [];
    }
  })();
  let activityTimer = null;
  function saveActivity() {
    if (activityTimer) clearTimeout(activityTimer);
    activityTimer = null;
    try {
      writePrivate(activityFile, JSON.stringify(moduleActivity));
    } catch {
      // the log is a convenience
    }
  }
  // `by` is who the line is about (the asker, for a request someone else's page carried out); `carriedBy` is that page's person.
  function noteActivity(module, what, by, scopeKey, carriedBy) {
    moduleActivity.push({ at: Date.now(), module, what, by: by || null, scope: scopeKey || null, ...(carriedBy && carriedBy !== by ? { carriedBy } : {}), ...(store.whoseAgent(by) ? { whose: store.whoseAgent(by) } : {}) });
    // A full list gives up the oldest line of whoever has the most (a person's agents count as them), so no one's push out another's.
    if (moduleActivity.length > 300) { const { oldest } = dropFromMost(moduleActivity, (a) => a.whose?.person || a.by); moduleActivity.splice(moduleActivity.indexOf(oldest), 1); }
    if (!activityTimer) { activityTimer = setTimeout(saveActivity, 5000); if (activityTimer.unref) activityTimer.unref(); }
  }
  moduleData.on('change', (c) => noteActivity(c.module, `${c.deleted ? 'deleted' : 'saved'} ${c.key}`, c.asker || c.by, c.scopeKey, c.asker ? c.by : null));
  // A request someone else's page carried out: one line naming the asker and that page, as the writes it made do.
  moduleBus.on('actionDone', (a) => { if (a.doneBy && a.doneBy !== a.by && a.result && a.result.ok) noteActivity(a.provider, `carried out ${a.action}`, a.by, a.scopeKey, a.doneBy); });
  moduleData.on('changes', (c) => noteActivity(c.module, `${c.restored ? 'put back' : 'cleared'} ${c.changes.length} ${c.changes.length === 1 ? 'key' : 'keys'}`, c.by, c.scopeKey));
  moduleBus.on('event', (e) => noteActivity(e.module, `published the event ${e.name}`, e.by, e.scopeKey));
  moduleBus.on('action', (a) => noteActivity(a.from, `asked ${a.provider} to ${a.action}`, a.by, a.scopeKey));
  // The upload sweep (plan-object-handoff.md, "Send to...", pictures): Chat uploads a picture into the target module's
  // uploads, then asks for the action with the file's id. A request that went without being carried out (seven days
  // unclaimed, or pushed out by the cap) takes its picture with it, only when the file is in the request's own place,
  // was uploaded by the person who asked, and the module's data there does not name it (some other request used it).
  moduleBus.on('actionsDropped', (list) => {
    for (const a of list) {
      const ids = Object.values(a.input || {})
        .filter((v) => v && typeof v === 'object' && v.kind === 'image' && typeof v.details?.upload === 'string')
        .map((v) => v.details.upload);
      for (const fid of ids) {
        try {
          const meta = moduleUploads.meta(a.provider, a.scopeKey, fid);
          if (!meta || meta.by !== a.by) continue;
          if (JSON.stringify(moduleData.list(a.provider, a.scopeKey)).includes(fid)) continue;
          if (moduleHolds.holdsFile(a.provider, a.scopeKey, fid)) continue; // a Clear's Undo may still bring it back
          if (moduleUploads.remove(a.provider, a.scopeKey, fid)) noteActivity(a.provider, `removed a picture sent to it that was never added (${meta.name || fid})`, a.by, a.scopeKey);
        } catch {
          // a place that no longer reads: the file stays, as any upload does
        }
      }
    }
  });
  moduleSettings.on('change', (c) => {
    if (c.scope === 'person') return;
    const where = c.scope === 'space' ? ` for ${store.spaceById(c.spaceId)?.name || store.word('space', { a: true })}` : '';
    noteActivity(c.module, `changed the ${store.word(c.scope)} settings${where}: ${c.keys.join(', ')}`, c.by, null);
  });
  regionCutJobs.on('done', (id) => { const j = regionCutJobs.jobs.get(id); if (j) noteActivity(j.moduleId, `cut a map region: ${j.name}`, j.by, null); });
  regionCutJobs.on('error', (id, error) => { const j = regionCutJobs.jobs.get(id); if (j) noteActivity(j.moduleId, `could not cut a map region: ${error}`, j.by, null); });

  return {
    slug, dataDir,
    store, modules, moduleData, moduleHolds, moduleHooks, chatHistory, asideChat, asideLife, attention, facts, visits, tags, comments, moduleLinks, moduleBus, moduleSettings, ai, moduleUploads, vault, pageLinks, bookingPages, bookings,
    geocodeCache, regionCutJobs, moduleLimits, limiter, live, liveEvents, moduleLive, invites, inviteEvents, themeEvents, moduleEvents, chatPictures, chatPictureOf, chatPosts, chatPreviewsAsked, iconSvgs,
    moduleActivity, noteActivity, saveActivity, externalCalendars, guestAgreements, accessRequests, accessAddresses, guestRegister, guestLimits, newGuestSessions,
    tokens, agentLog, agentRecords, agentsMade, endAgentsWaysIn, endSetupWaysIn, endOwnerReach, issuePulls, serverLog,
  };
}

// How long a Clear can be undone, in seconds (CLEAR_UNDO_SECONDS): a whole number from 1 to 600, else 30.
function undoSeconds(raw) {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 600 ? n : HOLD_SECONDS;
}

// Every write this environment might still owe the disk, at shutdown or when it is set aside (suspended, or
// moved to environments-deleted/): each singleton here already writes synchronously on every change except these
// four, which only debounce and flush on the way out, and an agent token's last use (server/tokens.js).
function flushEnvironment(env) {
  env.chatHistory.flush();
  env.ai.flush();
  env.geocodeCache.flush();
  env.saveActivity();
  if (env.tokens.touchTimer) env.tokens.writeUses(); // a token's newest use, still waiting for its minute
}

// An environment set aside for good (deleted, or about to be replaced by a backup's files): what it owes the disk is
// written, and the timers that would still act on its old data stop. A Clear waiting for its Undo is left on disk as it
// is: the environment built next from that folder finishes it (server/module-holds.js, sweep).
function setAsideEnvironment(env) {
  flushEnvironment(env);
  env.moduleHolds.stop();
  env.comments.stop();
  env.asideLife.stop();
}

module.exports = { buildEnvironment, flushEnvironment, setAsideEnvironment };
