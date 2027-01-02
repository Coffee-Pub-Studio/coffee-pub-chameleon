'use strict';

// Get started on Today (GitHub #2270): the short list that sets a new person (and a new owner) up, shows them round and gets them
// started. It is part of GET /api/today (`getStarted`); GET /api/me carries only how many are left, for the account menu; one route
// keeps what the person did with the list itself.
//
//   view(user) -> { hidden, left, scene, icon, rows: [{ id, group, state, optional?, google?, space? }] }, or null for who has no list:
//     a guest (no account), an agent, the host admin's stand-in and a demo account.
//       group     'everyone' (what an owner sets up for everyone here; owners and the admin only), 'you' (set yourself up) or 'join'
//                 (join in); the rows come in that order
//       state     'open', 'done' or 'skipped'; `optional` rows may be skipped, and doing one later counts as done
//       left      how many are open
//       scene     the picture the page draws, the one the environment's template names (server/templates.js, SCENES), else the shopfront
//       icon      the home icon for the sign in it: the owner's, else the template's, or null with neither
//       google    on the email row while this server offers Sign in with Google
//       space     on Say hello and Look around a space: the space the row's Start opens
//   A row whose feature is off for them is not in the list at all: the terms with no text to agree to, Connect your AI with Agents
//   off, the profile for a role that may not change its picture, the camera check for who can't join a call, your email while none
//   can be sent, Say hello and Look around for who is in no space (Say hello also where they can't post, Look around where there is no
//   module to open), Add a friend with nobody
//   to add.
//   What is done is read from what is really there (a picture, a note, a space, another person, a confirmed address, a message, a
//   friend), never from a click. Where nothing else stored says so the account keeps a mark: a switch or a mode set (Store#markStarted),
//   a first message or friend request (kept after the message or the request is gone, so a declined request is never shown by the
//   row opening again), and what only the person's own browser knows, which the page says: the app installed, the camera and
//   microphone check passed, a tool opened in a space.
//
//   PATCH /api/me/get-started   one of { "hidden": true|false }, { "skip": "<row>" }, { "unskip": "<row>" } (the skipped row open
//                               again), { "app": true }, { "devices": true }, { "around": true }; answers { getStarted }. Nothing
//                               takes a done row back.
//
// Kept on the account as `getStarted: { hidden?, skipped?, app?, devices?, around?, notices?, mode?, hello?, friend? }`
// (cleanGetStarted), left off while empty.

const { personGate } = require('./person-gate');

const SCENE = 'shopfront'; // with no template, or one that names none
const OPTIONAL = Object.freeze(['welcome', 'email', 'devices', 'address', 'notices', 'mode', 'ai', 'app', 'hello', 'around', 'friend']);
const FROM_PAGE = Object.freeze(['app', 'devices', 'around']); // what only the person's browser knows
const MARKS = Object.freeze([...FROM_PAGE, 'notices', 'mode', 'hello', 'friend']);

// What is stored, cleaned: only what is set, or null when there is nothing to keep.
function cleanGetStarted(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const skipped = Array.isArray(raw.skipped) ? OPTIONAL.filter((id) => raw.skipped.includes(id)) : [];
  const out = { ...(raw.hidden === true ? { hidden: true } : {}), ...(skipped.length ? { skipped } : {}), ...Object.fromEntries(MARKS.filter((m) => raw[m] === true).map((m) => [m, true])) };
  return Object.keys(out).length ? out : null;
}

// deps: store() -> this environment's store; hasOwnerRights(user); terms(user) -> null (nothing to agree to here) or whether they
// agreed; agents(user) -> null (they can't connect one here) or whether one of theirs is connected; mayPicture(user) -> whether their role lets
// them change their picture; canCall(user) -> whether they can join a call here; canMail() -> whether this environment can send
// email now; mailAccount() -> null (no mail can be set here) or { ready, google }: whether the account set can send now, and whether this
// server offers Sign in with Google; spaces(user) -> the spaces they are in and may enter, [{ id, post, said, tools }]: whether they may
// post there, whether its chat holds a message of theirs and whether there is a module there they can open; friends(user) -> { made: a friend or a request of theirs, others: how
// many they could ask }; and personGate's own.
function getStarted(deps) {
  const { store, hasOwnerRights, terms, agents, mayPicture, canCall = () => false, canMail = () => false, mailAccount = () => null, spaces = () => [], friends = () => ({ made: false, others: 0 }) } = deps;

  function view(user) {
    if (!user || user.agent || user.hostAdmin || user.demo) return null;
    const s = store();
    const kept = cleanGetStarted(user.getStarted) || {};
    const rows = [];
    const add = (id, group, done, more = {}) => {
      if (done === null) return; // off here
      const optional = OPTIONAL.includes(id);
      const state = done ? 'done' : optional && (kept.skipped || []).includes(id) ? 'skipped' : 'open';
      rows.push({ id, group, state, ...(optional ? { optional: true } : {}), ...more });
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
    add('devices', 'you', canCall(user) ? kept.devices === true : null);
    add('profile', 'you', mayPicture(user) ? Boolean(user.images && user.images.profile) : null);
    add('address', 'you', canMail() ? Boolean(user.email && user.emailConfirmed) : null);
    // A stored switch or mode is a choice; one set back to how it was leaves only the mark.
    add('notices', 'you', Boolean(kept.notices || user.notices));
    add('mode', 'you', Boolean(kept.mode || user.themeMode));
    add('ai', 'you', agents(user));
    add('app', 'you', kept.app === true);
    const mine = spaces(user);
    const posts = mine.filter((sp) => sp.post);
    add('hello', 'join', posts.length ? Boolean(kept.hello) || mine.some((sp) => sp.said) : null, { space: posts[0]?.id });
    const toolful = mine.find((sp) => sp.tools);
    add('around', 'join', toolful ? kept.around === true : null, { space: toolful?.id });
    const f = friends(user);
    const made = Boolean(kept.friend) || f.made;
    add('friend', 'join', made || f.others > 0 ? made : null);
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
      const ok = keys.length === 1 && ((keys[0] === 'hidden' && typeof body.hidden === 'boolean') || ((keys[0] === 'skip' || keys[0] === 'unskip') && OPTIONAL.includes(body[keys[0]])) || (FROM_PAGE.includes(keys[0]) && body[keys[0]] === true));
      if (!ok) return res.status(400).json({ error: `Send one of { "hidden": true }, { "skip": "<${OPTIONAL.join(', ')}>" }, { "unskip": "<the same>" } or one of ${FROM_PAGE.map((m) => `{ "${m}": true }`).join(', ')}.` });
      const kept = cleanGetStarted(user.getStarted) || {};
      let next = { ...kept, ...body };
      if (keys[0] === 'skip') next = { ...kept, skipped: [...(kept.skipped || []), body.skip] };
      if (keys[0] === 'unskip') next = { ...kept, skipped: (kept.skipped || []).filter((id) => id !== body.unskip) };
      return res.json({ getStarted: view(store().setGetStarted(user.key, next)) });
    });
  }
  return { view, mount };
}

module.exports = { getStarted, cleanGetStarted, OPTIONAL };
