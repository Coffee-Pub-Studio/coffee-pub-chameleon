// Presence by membership (plan-primary-nav.md, decision 6 and "Phase 2: the online people widget", built as step 3).
// GET /api/presence answers each viewer only what their own spaces let them see of where people are. Pure: the
// route hands in the store's records and LiveKit's participants, so a check can run the rules on their own.
//
// A viewer is one of:
//   { all: true }                     the access key (OBS, Studio): everything, as before;
//   { key, owner }                    a signed-in person; `owner` for owners and the admin, who belong to every
//                                     space and every aside (as `mine` and POST /api/call/join already treat them) but
//                                     a private conversation, which is its own people's (Thomas, 2026-12-31);
//   { guestSpace }                    a guest, by their guest link's space.
//
// Where a person is, to a viewer:
//   - in a space the viewer belongs to: `space` is its id;
//   - in an aside the viewer belongs to: `space` is the aside's id, `aside: true`;
//   - in an aside from a space the viewer belongs to (its origin): `space` is the origin's id, `aside: true`, never
//     on the call there;
//   - either way `asidePrivate` says whether that aside is a private conversation (never who else is in it);
//   - anywhere else: `space: null`, `elsewhere: true`, never on the call (online, with no place);
//   - which call they are on is a fact of its own (they may be Away on it from another space, or from Home): `callSpace` is
//     that space's or aside's id only when the viewer belongs to it, else null, and nothing else in the answer hints at it;
//     `inCall` says it is the call of the `space` told;
//   - online shows only for friends and people in a shared space (plan-members.md, decision 7): `tied(key)` says who those are
//     (the route's; it marks them `tied: true` in the answer), and anyone else who is nowhere the viewer may see reads as not
//     online. An owner, who runs the environment, is not held to it here; the Members page is (GET /api/members);
//   - a guest is told nothing of people outside their own space: they are left out, or, for that space's members,
//     shown as not online.
'use strict';

const { mayEnter, isClosed, closedFor, closedView } = require('./space-access');

function belongsToSpace(viewer, space) {
  if (!space) return false;
  if (viewer.all) return true;
  // A closed space (for set up) belongs only to its owners, the admin and its moderators: nobody else is told who is in it.
  if (isClosed(space)) return mayEnter(viewer, space);
  if (viewer.guestSpace) return space.id === viewer.guestSpace;
  return Boolean(viewer.owner) || (space.members || []).includes(viewer.key);
}

function belongsToAside(viewer, aside) {
  if (!aside) return false;
  if (viewer.all) return true;
  if (viewer.guestSpace) return false;
  return (Boolean(viewer.owner) && !aside.private) || (aside.members || []).includes(viewer.key);
}

const NOWHERE = Object.freeze({ space: null, aside: false, asidePrivate: false, elsewhere: false, inCall: false, callSpace: null });
const ELSEWHERE = Object.freeze({ space: null, aside: false, asidePrivate: false, elsewhere: true, inCall: false, callSpace: null });

// Where the person with `key`, in the call `p` (a participant from LiveKit, or undefined when in none), is to
// `viewer`. `spaceById` and `asideById` find the records.
function placeFor(viewer, key, p, find) {
  return { ...spaceFor(viewer, key, p, find), callSpace: callFor(viewer, key, p, find) };
}
// The call they are on, to someone who belongs to its space or aside; null to anyone else.
function callFor(viewer, key, p, { spaceById, asideById }) {
  const id = p && p.callSpace;
  if (!id) return null;
  const aside = asideById(id);
  if (aside) return viewer.key === key || belongsToAside(viewer, aside) ? id : null;
  const space = spaceById(id);
  return space && (viewer.key === key || belongsToSpace(viewer, space)) ? id : null;
}
function spaceFor(viewer, key, p, { spaceById, asideById }) {
  if (!p || !p.space) return NOWHERE;
  const inCall = Boolean(p.inCall);
  const aside = asideById(p.space);
  if (aside) {
    // `asidePrivate` says which kind ("In a private conversation" or "In an aside"), never with whom.
    const asidePrivate = Boolean(aside.private);
    if (viewer.key === key || belongsToAside(viewer, aside)) return { space: aside.id, aside: true, asidePrivate, elsewhere: false, inCall };
    const origin = aside.origin ? spaceById(aside.origin) : null;
    if (origin && belongsToSpace(viewer, origin)) return { space: origin.id, aside: true, asidePrivate, elsewhere: false, inCall: false };
    return ELSEWHERE;
  }
  const space = spaceById(p.space);
  if (space && (viewer.key === key || belongsToSpace(viewer, space))) return { space: space.id, aside: false, asidePrivate: false, elsewhere: false, inCall };
  return ELSEWHERE;
}

// The space the stream hears (activeSpaceId), as the viewer may read it: a place they cannot see, an aside they are
// not in included, reads as null, so the page marks everyone it shows as off stream (the stream is not where they are).
function activeSpaceFor(viewer, id, { spaceById, asideById }) {
  if (!id) return null;
  if (viewer.all) return id;
  const aside = asideById(id);
  if (aside) {
    return belongsToAside(viewer, aside) ? id : null;
  }
  return belongsToSpace(viewer, spaceById(id)) ? id : null;
}

// The private conversations an owner is not in, which they may only end (POST /api/asides/recall): the space each was
// pulled from (null: started by invitation, or that space is gone) and who is in it. `left`: asideView's.
function endablePrivate({ asides, spaces, asideView }, key) {
  return asides
    .filter((a) => a.private)
    .map((a) => {
      const left = asideView(a.id).left || [];
      return { id: a.id, origin: spaces.some((s) => s.id === a.origin) ? a.origin : null, members: (a.members || []).filter((k) => !left.includes(k)) };
    })
    .filter((a) => a.members.length && !a.members.includes(key));
}

// The users, spaces and asides of GET /api/presence for `viewer`.
//   users, spaces, asides: the store's records; online: key -> participant (LiveKit's, this request);
//   present(key): the page heartbeat; describeUser(u) and describeSpace(space): what the answer carries of each;
//   tones: the environment's eight colours (store.spaceTones()), for a closed space's own.
function presenceView(viewer, { users, spaces, asides, online, present, describeUser, describeSpace, activeSpace, tones, asideView = () => ({}), tied = null }) {
  const spaceById = (id) => spaces.find((s) => s.id === id) || null;
  const asideById = (id) => asides.find((a) => a.id === id) || null;
  const find = { spaceById, asideById };
  const guestSpace = viewer.guestSpace ? spaceById(viewer.guestSpace) : null;
  const shownUsers = [];
  for (const u of users) {
    const p = online.get(u.key);
    let place = placeFor(viewer, u.key, p, find);
    // On a call and in no space (Home): online only to those who may know of the call; to the rest they are on Home.
    const isOnline = Boolean(p && (p.space || place.callSpace));
    if (viewer.guestSpace) {
      // A guest is told nothing of elsewhere: someone Away on their space's call reads as in it.
      if (place.callSpace && place.callSpace === viewer.guestSpace) place = { ...NOWHERE, space: place.callSpace, inCall: true, callSpace: place.callSpace };
      const here = place.space === viewer.guestSpace;
      const member = Boolean(guestSpace && (guestSpace.members || []).includes(u.key));
      if (!here && !member) continue;
      if (!here) {
        shownUsers.push({ ...describeUser(u), online: false, present: false, ...NOWHERE });
        continue;
      }
    }
    const known = tied && viewer.key && viewer.key !== u.key ? { tied: Boolean(tied(u.key)) } : {};
    if (known.tied === false && !viewer.owner && !place.space && !place.callSpace) {
      shownUsers.push({ ...describeUser(u), ...known, online: false, present: false, ...NOWHERE });
      continue;
    }
    shownUsers.push({ ...describeUser(u), ...known, online: isOnline, present: isOnline || present(u.key), ...place });
  }
  return {
    users: shownUsers,
    spaces: spaces
      .filter((s) => mayEnter(viewer, s))
      .map((s) => ({ ...describeSpace(s), mine: belongsToSpace(viewer, s) }))
      .concat(spaces.filter((s) => closedFor(viewer, s)).map((s) => closedView(s, tones))),
    asides: asides.filter((a) => belongsToAside(viewer, a)).map((a) => ({ ...a, mine: true, ...((a.members || []).includes(viewer.key) ? asideView(a.id) : {}) })),
    // An owner is told a private conversation of others exists and who is in it (and the space it was pulled from, when
    // there is one), so they can end it (POST /api/asides/recall; Thomas, 2026-12-31). Not its id, nor anything else of it.
    ...(viewer.owner ? { privateAsides: endablePrivate({ asides, spaces, asideView }, viewer.key)
      .map(({ origin, members }) => (origin ? { origin, members } : { members })) } : {}),
    activeSpace: activeSpaceFor(viewer, activeSpace, find),
  };
}

module.exports = { belongsToSpace, belongsToAside, placeFor, activeSpaceFor, endablePrivate, presenceView };
