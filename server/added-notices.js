'use strict';

// Who is told, and what, when someone is added to a space, taken off one, or has a role changed
// (documentation/plans/plan-added-notices.md, step 1). Pure: it reads nothing and writes nothing. The route that made the
// change calls one of these after the store call succeeded and hands each answer to moduleHooks.announce (server/index.js,
// tellAdded). Each answer is { to: [key], title, body, href?, spaceId, group?, about }.
//
// Never told: the person who made the change (`by`), an agent, a host admin's stand-in, a demo account, or an account that
// is gone. A bulk add is one notice per person.
//
// What a notice may say: the space's name goes only to a person who is a member of it now (added, role) or was one a moment
// ago (taken off); never to anyone else. A taken-off notice carries no spaceId, so it is not dropped for being about a space
// the person may no longer enter (the bell and Today filter on spaceId); its `about.space` lets noticeIsSettled follow it.
//
// `about`: { kind: 'added', space, change: 'added' | 'removed' } and { kind: 'role', space | null, role, on }.
const { word: currentWord } = require('./words');

// May this account be told? `userByKey(key)` answers the account or null.
function tellable(key, by, userByKey) {
  if (!key || key === by) return null;
  const u = userByKey(key);
  if (!u || u.agent || u.hostAdmin || u.demo === true) return null;
  return u;
}

const LEVELS = ['moderator', 'member', 'visitor'];
const spaceOk = (space) => Boolean(space);

// The people who joined or left a space, one notice each. `before` and `after`: the member keys either side of the change.
// `by`: the key of the person who did it (never told); `byName`: how to name them in the words.
function membersChanged({ space, before, after, by = null, byName = 'Someone', userByKey, word = currentWord }) {
  if (!spaceOk(space)) return [];
  const was = new Set(Array.isArray(before) ? before : []);
  const now = new Set(Array.isArray(after) ? after : []);
  const out = [];
  const name = space.name || word('space');
  for (const key of now) {
    if (was.has(key) || !tellable(key, by, userByKey)) continue;
    out.push({
      to: [key],
      title: `You were added to ${name}`,
      body: `${byName} added you.`,
      href: `/#join=${space.id}`,
      spaceId: space.id,
      about: { kind: 'added', space: space.id, change: 'added' },
    });
  }
  for (const key of was) {
    if (now.has(key) || !tellable(key, by, userByKey)) continue;
    out.push({
      to: [key],
      title: `You were taken off ${name}`,
      body: `${byName} took you off it.`,
      spaceId: null,
      about: { kind: 'added', space: space.id, change: 'removed' },
    });
  }
  return out;
}

// One person's role changed. In a space (`space` set): `from` and `to` are their level there ('moderator', 'member' or
// 'visitor'). For the whole environment (`space` null): `from` and `to` are the role, 'owner' or 'member'; a change to or from anything else (the
// admin, a guest) tells nobody. [] when nothing changed.
function roleChanged({ person, space = null, from, to, by = null, byName = 'Someone', environmentName = '', userByKey, word = currentWord }) {
  if (from === to || !tellable(person, by, userByKey)) return [];
  if (space) {
    if (!spaceOk(space) || !LEVELS.includes(from) || !LEVELS.includes(to)) return [];
    const name = space.name || word('space');
    const stopped = from === 'moderator' && to === 'member'; // said as what ended
    return [{
      to: [person],
      title: !stopped ? `You are now ${word(to, { a: true })} in ${name}` : `You are no longer ${word('moderator', { a: true })} in ${name}`,
      body: to === 'moderator' ? `${byName} made you one.` : `${byName} changed it.`,
      href: `/#join=${space.id}`,
      spaceId: space.id,
      group: `role:${space.id}`,
      about: { kind: 'role', space: space.id, role: stopped ? from : to, on: !stopped },
    }];
  }
  if (to !== 'owner' && to !== 'member') return [];
  const env = environmentName || `this ${word('environment')}`;
  return [{
    to: [person],
    title: to === 'owner' ? `You are now ${word('owner', { a: true })} of ${env}` : `You are now ${word('member', { a: true })} of ${env}`,
    body: to === 'owner' ? `${byName} made you one.` : `${byName} changed your role.`,
    href: '/',
    spaceId: null,
    group: 'role:environment',
    about: { kind: 'role', space: null, role: to, on: true },
  }];
}

// Is a stored notice of these kinds no longer news? `state`: { space(id) -> space | null, isMember(spaceId, key), level(key,
// spaceId) -> their level there, role(key) -> the account's role | null }. Anything that is not one of these kinds is not settled here.
function settled(note, key, state) {
  const about = note && note.about;
  if (!about) return false;
  if (about.kind === 'added') {
    const space = state.space(about.space);
    if (!space) return true;
    const member = state.isMember(about.space, key);
    return about.change === 'added' ? !member : member;
  }
  if (about.kind === 'role') {
    if (about.space) {
      const space = state.space(about.space);
      if (!space || !state.isMember(about.space, key)) return true;
      return (state.level(key, about.space) === about.role) !== about.on;
    }
    return state.role(key) !== about.role;
  }
  return false;
}

module.exports = { membersChanged, roleChanged, settled, tellable };
