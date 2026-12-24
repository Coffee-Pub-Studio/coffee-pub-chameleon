# Pinned projects API

**Audience:** a developer changing how the left column orders projects (`public/left-column.js`, `public/space-card.js`, `public/space-nav.js`), or the server side of it (`server/store.js`, `server/index.js`).

A person pins up to three projects, and they stay at the top of their own left column whatever the live order says. The list is kept per person on the server, so a phone and a second tab see the same pins. The plan is [plan-left-nav-cards](../plans/plan-left-nav-cards.md), "Pinning a project". What a person sees is in the same plan; this page is the routes and the stored list.

Every error is `{ "error": "<sentence>" }`. Every answer is never cached (`Cache-Control: no-store`). In these sentences, "spaces" is the environment's word for them.

## The list

`pinnedSpaces` is an ordered list of space ids on the person's own record, oldest pin first, at most three. It is left off while empty and never on an agent. When the server loads, anything that is not a space id, a repeat, the Lobby and anything past three is dropped.

- It is in no other person's answer: the person's record in `GET /api/me`, the listing of people and an owner's view of a person do not carry it.
- Deleting a space takes its id out of every person's list; deleting the person deletes the list with the record.
- The owner's copy of the environment leaves it out, as it does the visits record: it is personal state. The host's backup has it.
- An account belongs to one environment, so a person in two environments has a list in each.

## The routes

All three answer `200 { "pinnedSpaces": ["<space id>", ...] }`, `[]` with none. The answer holds only spaces the person is in now; one they have left is not answered.

| Route | What it does |
|---|---|
| `GET /api/me/pinned-spaces` | Answers the list. |
| `PUT /api/me/spaces/:spaceId/pin` | No body. Adds the space last. Already pinned: 200, nothing changes. A pin on a space the person has since left is dropped before the count, so it never uses up a place. |
| `DELETE /api/me/spaces/:spaceId/pin` | Takes the space off. Not pinned, or an id that is nothing: 200, nothing changes. It needs no membership, so a pin can always be taken off. |

One space per call, not the whole list, so a page left open in another tab cannot undo a pin made since.

### Refusals

| Status | When | Sentence |
|---|---|---|
| 401 | No session | `sign in first` |
| 403 | A guest, on any of the three | `Guests can't pin spaces.` |
| 403 | An agent's token: the routes are not on the agents' list | `An agent can't do that.` |
| 403 | `PUT` for a space the person is not in, the Lobby, an aside or an id that is nothing | `You can only pin spaces you are in.` |
| 409 | `PUT` for a fourth space | `You can pin 3 spaces. Unpin one first.` |

A refusal changes nothing.

## Checks

`tools/check-pinned-spaces.mjs` runs a real server: the round trip and order, a repeat, the fourth, each 401, 403 and 409, the agent gate, that no other answer carries the list, a space left and its place freed, a deleted space, a restart and a bad stored list cleaned. `tools/check-space-erase.mjs` covers the deleted space in every list, and `tools/check-environment-export.mjs` the owner's copy leaving it out.
