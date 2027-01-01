'use strict';

// Get started on Today (GitHub #2270): the short list of what a new person, and a new owner, still has to set up. It is part of
// GET /api/today (`getStarted`); GET /api/me carries only how many are left, for the account menu; one route keeps what the person did
// with the list itself.
//
//   view(user) -> { hidden, left, scene, icon, rows: [{ id, group, state, optional?, google?, notices? }] }, or null for who has no list: a guest (no account), an
//     agent, the host admin's stand-in and a demo account.
//       group     'everyone' (what an owner sets up for everyone here; owners and the admin only) or 'you'
//       state     'open', 'done' or 'skipped'; `optional` rows may be skipped, and doing one later counts as done
//       left      how many are open
//       scene     the picture the page draws, the one the environment's template names (server/templates.js, SCENES), else the shopfront
//       icon      the home icon for the sign in it: the owner's, else the template's, or null with neither
//       google    on the email row while this server offers Sign in with Google
//       notices   on the app row while mail is set up here: the row also offers Profile > Notices, which everyone with a list has
//   A row whose feature is off here is not in the list at all: the terms with no text to agree to, Connect your AI with Agents off, the
//   profile for a role that may not change its picture.
//   What is done is read from what is really there (a picture, a note, a space, another person), never from a click, except the app:
//   only the person's own browser knows it is installed, so the page says so (`app`).
//
//   PATCH /api/me/get-started   one of { "hidden": true|false }, { "skip": "<row>" }, { "app": true }; answers { getStarted }.
//
// Kept on the account as `getStarted: { hidden?, skipped?, app? }` (cleanGetStarted), left off while empty.

const { personGate } = require('./person-gate');

const SCENE = 'shopfront'; // with no template, or one that names none
const OPTIONAL = Object.freeze(['welcome', 'email', 'ai', 'app']);

// What is stored, cleaned: only what is set, or null when there is nothing to keep.
function cleanGetStarted(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const skipped = Array.isArray(raw.skipped) ? OPTIONAL.filter((id) => raw.skipped.includes(id)) : [];
  const out = { ...(raw.hidden === true ? { hidden: true } : {}), ...(skipped.length ? { skipped } : {}), ...(raw.app === true ? { app: true } : {}) };
  return Object.keys(out).length ? out : null;
}

// deps: store() -> this environment's store; hasOwnerRights(user); terms(user) -> null (nothing to agree to here) or whether they
// agreed; agents(user) -> null (they can't connect one here) or whether one of theirs is connected; mayPicture(user) -> whether their role lets
// them change their picture; mailOn() -> whether this environment can send
// email; mailAccount() -> null (no mail can be set here) or { ready, google }: whether the account set can send now, and whether this
// server offers Sign in with Google; and personGate's own.
function getStarted(deps) {
  const { store, hasOwnerRights, terms, agents, mayPicture, mailOn = () => false, mailAccount = () => null } = deps;

  function view(user) {
    if (!user || user.agent || user.hostAdmin || user.demo) return null;
    const s = store();
    const kept = cleanGetStarted(user.getStarted) || {};
    const rows = [];
    const add = (id, group, done) => {
      if (done === null) return; // off here
      const optional = OPTIONAL.includes(id);
      const state = done ? 'done' : optional && (kept.skipped || []).includes(id) ? 'skipped' : 'open';
      rows.push({ id, group, state, ...(optional ? { optional: true } : {}) });
    };
    if (hasOwnerRights(user)) {
      add('look', 'everyone', s.settings.lookSaved === true || Boolean(s.iconPath()));
      add('welcome', 'everyone', Boolean(s.welcomeNote));
      add('space', 'everyone', s.spaces.length > 0);
      add('people', 'everyone', s.users.some((u) => u.key !== user.key && u.role !== 'admin' && !u.agent && !u.hostAdmin && !u.demo)); // a person beside whoever runs the server
      const mail = mailAccount(); // Manage > Email is an owner's alone, as this group is
      add('email', 'everyone', mail ? mail.ready : null);
      if (mail?.google) rows[rows.length - 1].google = true;
    }
    add('terms', 'you', terms(user));
    add('profile', 'you', mayPicture(user) ? Boolean(user.images && user.images.profile) : null);
    add('ai', 'you', agents(user));
    add('app', 'you', kept.app === true);
    if (mailOn()) rows[rows.length - 1].notices = true;
    return { hidden: kept.hidden === true, left: rows.filter((r) => r.state === 'open').length, scene: s.envTemplate?.scene || SCENE, icon: s.settings.homeIcon || s.templateHomeIcon || null, rows };
  }

  function mount(app) {
    const personOf = personGate(deps, { guest: () => `${deps.word('guest', { many: true, cap: true })} have no list to get started.`, key: 'The access key has no list to get started.' });
    app.patch('/api/me/get-started', (req, res) => {
      const user = personOf(req, res);
      if (!user) return undefined;
      if (!view(user)) return res.status(403).json({ error: 'This account has no list to get started.' });
      const body = req.body;
      const keys = body && typeof body === 'object' && !Array.isArray(body) ? Object.keys(body) : [];
      const ok = keys.length === 1 && ((keys[0] === 'hidden' && typeof body.hidden === 'boolean') || (keys[0] === 'skip' && OPTIONAL.includes(body.skip)) || (keys[0] === 'app' && body.app === true));
      if (!ok) return res.status(400).json({ error: `Send one of { "hidden": true }, { "skip": "<${OPTIONAL.join(', ')}>" } or { "app": true }.` });
      const kept = cleanGetStarted(user.getStarted) || {};
      const next = keys[0] === 'skip' ? { ...kept, skipped: [...(kept.skipped || []), body.skip] } : { ...kept, ...body };
      return res.json({ getStarted: view(store().setGetStarted(user.key, next)) });
    });
  }
  return { view, mount };
}

module.exports = { getStarted, cleanGetStarted, OPTIONAL };
