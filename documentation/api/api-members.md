# Members API

**Audience:** a developer changing the Members page (`public/members.js`, `public/member-card.js`) or the server side of it (`server/friends.js`, `server/index.js`).

The Members page lists the people of the environment, and lets two of them be friends. The plan is [plan-members](../plans/plan-members.md). This page is the routes, the stored record and the rule for private calls.

Every error is `{ "error": "<sentence>" }`. The words for a member and a space are the environment's own.

## A tie

Two people have a tie when they are friends, or are both on the member list of one space (a closed space counts only when both may enter it). An owner has no tie by being an owner. A tie decides three things:

- **Online.** Only a tie says whether someone is online. `GET /api/members` leaves `state` out for anyone else. In `GET /api/presence` each other person carries `tied`; someone with no tie reads as not online, unless they are in a place the viewer may see. Two people in one conversation are told each other, until either leaves it or says no to it. Owners still see everyone in `GET /api/presence`.
- **Private calls.** Only a tie may be called; see below.
- **New spaces.** Someone who is not an owner may put only a tie in a space they make; see below.

## GET /api/members

Answers `{ showEveryone, members: [...] }`, sorted by name. It never lists the person asking, a guest or an agent.

| Field | What it holds |
|---|---|
| `key`, `name` | Who it is. |
| `friend` | `none`, `sent` (I asked), `asked` (they asked me), `friend`, or `blocked` (I blocked them). |
| `mayCall` | Whether this person may start a private call with them. |
| `spaces` | `{ id, name, here? }` for each space both are in; `here` when they are there now. |
| `state` | `online`, `away`, `call` or `offline`. Only for a tie. |

With the setting `showEveryone` off, the list holds only the people of my spaces, my friends, and whoever has a request or a block with me. The routes below then answer 404 for anyone else.

## The actions

Each answers `{ "friend": "<the new state>" }`.

| Route | What it does |
|---|---|
| `POST /api/members/:key/request` | Asks to be friends. If they had asked already, you are friends at once. |
| `DELETE /api/members/:key/request` | Takes back my request, or declines theirs. Nobody is told. |
| `POST /api/members/:key/friend` | Accepts their request. |
| `DELETE /api/members/:key/friend` | Ends the friendship, for both. |
| `PUT /api/members/:key/block` | Blocks them; a friendship or a request between the two ends. |
| `DELETE /api/members/:key/block` | Takes my block off. |

### Refusals

| Status | When |
|---|---|
| 401 | No session. |
| 403 | A guest or an agent. |
| 404 | Nobody by that key that I can see, myself, an agent; or no request or friendship of mine to act on. |
| 409 | Already friends, already asked, or I blocked them. |
| 429 | More than 20 requests an hour, or the same person more than three times a day. The counts are in memory and start again with the server. |

A blocked person is told nothing: asking still reads as `sent`, and a call answers as if the other were offline.

## Private calls

`POST /api/asides/invite`, and `POST /api/asides` with `private: true`, are the two ways to start one. Both refuse with 403 when there is no tie, and 409 when I blocked the person.

An invite to someone offline, or who blocked me, answers 409 with `"offline": true` and makes no call. Someone offline gets a "Missed call" notice in the bell, as does someone who never answered an invite.

## People in a new space

Being in one space opens chat and private calls between two people, so `POST /api/spaces` checks who is in `members`.

| Who makes it | Whom they may add |
|---|---|
| An owner or the admin | Anyone, agents too. |
| Anyone else | Themselves and their ties, never someone who blocked them. An agent is refused with its own sentence. |

If one person in the list may not be added, the answer is 403 and no space is made. The sentence is the same for a stranger, a key nobody has and someone who blocked the person asking, and it names nobody.

`GET /api/members/addable` answers `{ people: [{ key, displayName }] }`, sorted by name: whom the person asking may add, by the same rule, without agents or themselves. The Add form lists these people. It is 401 with no session, and 403 for a guest or an agent.

Two people who share a space can still work out a block: the blocker is missing from the list, while others in that space are there.

Every other way to put a person in an existing space (its `members`, an invite, a request to enter, a set-up agent's ask) needs an owner. The exception is a space an owner opened to anyone signed in, which people enter on their own.

## Guest links in a member's space

A guest link lets anyone in with just a name. With `showEveryone` off, a space that no owner made has no guest link but an owner's own.

- For anyone who is not an owner, `POST` and `DELETE /api/spaces/:id/guest-link` answer 403 there. Their `effective.canInvite` for that space is false, whatever their role ticks, so the page hides the controls. An owner's link there reads as `guestToken: null` to them.
- Turning `showEveryone` off removes the links others made there, and their guests are out at once. Turning it on again doesn't bring them back.
- An owner makes, reads and changes links everywhere. A moderator of a space an owner made keeps what that owner allowed.
- Who can enter (`entry`), `allowGuests` and `requestAccess` are the owners' to set, always.

The space record keeps `ownerMade` (an owner, the admin, a set-up agent or a template made it) and `guestLinkByOwner`. Only owners read them. A space stored before they were kept counts as not an owner's.

## Events and storage

- The stream `GET /api/notifications/stream` sends `event: friends` when a friend, a request or a block of mine changes. The page hears it as `app:friends`.
- The record is `friends` in `app.json`: `pairs`, `requests` and `blocks`. Removing an account removes it from all three. The owner's copy of the environment leaves it out, with the bell's notices about a friend or a missed call; the host's backup has both. A restore drops `friends` unless the file is the host's backup.
- `showEveryone` is an environment setting (`PATCH /api/settings`, owners only), on by default. The Education and School templates start with it off. Off also limits guest links; see above.
- `GET /api/destinations` lists `members` last for everyone signed in who is not an agent.

## Checks

`tools/check-members.mjs` runs a real server through these rules. `tools/check-members-page.mjs` drives the page in a browser at 1280 and 390.
