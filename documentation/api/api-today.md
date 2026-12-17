# Today API

**Audience:** a developer changing Today (`server/today.js`, `server/today-rules.js`, `public/today.js`), and a module author who wants a kind of object to show on Today.

Today is the top of Home: the date, one next step, what needs the signed-in person and what is on today. The server reads the objects the person may see and works everything out; the page only draws it. The plan is [plan-today](../plans/plan-today.md). What a person sees is in [Spaces](../userguides/userguide-spaces.md), "Today". This page is what is built: the read, the visits mark and the page (phases 1 to 3 of the plan's five), and the manifest line on Itinerary, Project and Goals (phase 4's module part).

Every error is `{ "error": "<sentence>" }`.

## `GET /api/today?tz=<IANA zone>`

For a signed-in person's session. One request answers the whole page: Today, the New group and the rows Home draws for its spaces. The answer is never cached (`Cache-Control: no-store`).

`tz` is the person's own time zone, such as `Europe/Lisbon`. It decides what "today" is and the words for times. Left out, the server's zone is used.

```json
{
  "day": "2026-12-16",
  "next": {
    "why": "overdue",
    "text": "Proofread the menu page is overdue by 2 days in Linden Bakery.",
    "row": { "title": "Proofread the menu page", "why": "overdue", "when": "2026-12-14", "end": null, "allDay": true, "days": -2,
             "space": { "id": "a1b2c3d4", "name": "Linden Bakery", "icon": "bread-slice" },
             "module": { "id": "todo", "name": "To-do", "icon": "list-check" },
             "kind": "task", "ref": { "module": "todo", "kind": "task", "scope": "space", "space": "a1b2c3d4", "id": "k3m9x2" } }
  },
  "since": "2026-12-16T18:04:11.000Z",
  "needs": [ { "...": "rows, as below" } ],
  "on": [ { "...": "rows, as below" } ],
  "changed": [ { "...": "see Changed" } ],
  "notices": [ { "...": "see Notices" } ],
  "spaces": [ { "...": "see The space rows" } ],
  "start": null
}
```

| Field | What it holds |
|---|---|
| `day` | The person's today, `YYYY-MM-DD`, in `tz`. |
| `since` | When the person last left Home (ISO time), or `null` before the first mark. |
| `next` | The one next step, or `null` when no rule matches. `{ why, text, row }`: `why` says which rule matched, `text` is the sentence the page shows, `row` is what the button opens. |
| `needs` | What needs this person: overdue first (the oldest first), then due today, then answers (closing soonest, else the oldest made), then asks. At most 50. |
| `on` | What is on today: whole-day entries first, then the rest by time. At most 50. |
| `changed` | What is new, a space at a time. At most 50. See Changed. |
| `notices` | The person's unread bell notices. At most 50. See Notices. |
| `spaces` | One row for each space the person is in and may enter, in the order Home draws them. At most 100. See The space rows. |
| `start` | `null` when there is a next step. Otherwise `{ "reason": "nothing" }` (the person is in at least one space and nothing needs them) or `{ "reason": "no-spaces" }` (they are in none). This is the one place a first-run guide will be drawn. |

### A row

`{ title, why, when, end, allDay, days, space, module, kind, ref }`.

| Field | What it holds |
|---|---|
| `title` | The object's title. |
| `why` | `overdue`, `due`, `answer`, `ask` (in `needs`) or `on` (in `on`). A row that is the next step can also say `next`: the next thing on after today. |
| `when` | `YYYY-MM-DD` for a whole day, else an ISO time. For `answer`, the closing time, or `null` when the object has none. |
| `end` | For `on`: the last day of a whole-day entry that runs more than one day, or the end of a timed entry's ISO time, else `null`. Always `null` for `overdue`, `due` and `answer`. |
| `allDay` | `true` for a whole-day row. |
| `days` | Whole days from today to the row's day: `-2` two days ago, `0` today, `3` in three days. `null` for an answer with no closing time. |
| `space` | `{ id, name, icon }` of the space the object is in. |
| `module` | `{ id, name, icon }` of the module that holds it, as this space shows it. `null` for an ask row. |
| `kind`, `ref` | The kind of object, and a pointer `{ module, kind, scope: "space", space, id }` the page opens as a Home tile does. |

### An ask row

Only an owner of the space, or the admin, gets these: a request to enter a space that waits for their answer, oldest first, after the answers in `needs`. It is a row with `why: "ask"`, `module: null`, `kind: "access"` and `ref: null`. `title` is "Mia asks to enter" (the page reads the space's name after it), `when` is the moment the person asked, and `end` is `null`. In place of `ref` it carries `ask: { kind: "access", id, href }`, where `href` is where the request is answered (`/?setup=<space id>#members`, as the bell links it). The page opens `href`. An agent's request to delete something is not an ask row; it is still only on the bell.

A next step with no object (a call is running, no row names it) carries `row: { space: { id, name, icon } }` and the button enters that space.

### The next step: rules, first match wins

The same rows always give the same answer, and no AI is involved. The rules are in `server/today-rules.js` (`pickNext`), pure, with the moment handed in. The nine are:

| # | `why` | Matches when | The sentence |
|---|---|---|---|
| 1 | `now` | Another person is on a call in one of the person's spaces; the most people first. Else something on starts within the hour, or is on right now; the soonest first. | "2 people are in a call in The Salt Crown now." "Weekly check-in starts at 9:30 AM in Linden Bakery." "Weekly check-in is on now in Linden Bakery." |
| 2 | `overdue` | Something overdue needs this person; the oldest first. | "Proofread the menu page is overdue by 2 days in Linden Bakery." |
| 3 | `due` | Something is due today; the first. | "Exchange some euros is due today in Portugal." |
| 4 | `answer` | A vote or answer is open and this person has not given it; closing soonest, else the oldest. | `Answer "Where do we eat?" in Portugal. It closes at 6:00 PM.` (or "It closes Friday." when more than a day off; nothing when it has no closing time) |
| 5 | `ask` | An ask only this person can settle (an owner's or the admin's request to enter a space). | "Mia asks to enter The Salt Crown." |
| 6 | `catch-up` | The space with the most new since the last visit. | "3 new messages and 2 changes in Portugal." (`changedText`) |
| 7 | `next` | The next thing on after today, up to 92 days ahead. | "Flight to Lisbon, Saturday in Portugal." The day reads "tomorrow", then the weekday up to six days off, then a short date. |
| 8 | `back` | The space entered last, from the visits record. | "Back to Portugal." |
| 9 | none | Nothing above. | `next` is `null` and `start` says why. |

All nine rules are fed. A person with a mark on Home and nothing for rules 1 to 7 gets rule 8 when they have entered a space, else `next: null`. A `catch-up` or `back` next step carries `row: { space }`, so the button enters that space.

## Changed

`changed` is the New group: one entry for each space with something new, the most first, at most 50 entries.

```json
{ "space": { "id": "a1b2c3d4", "name": "Portugal", "icon": "plane" }, "since": "2026-12-16T18:04:11.000Z", "messages": 3,
  "lines": [ { "module": { "id": "todo", "name": "To-do", "icon": "list-check" }, "kind": "task", "added": 2, "changed": 1, "by": ["Ana", "Ben"] } ] }
```

| Field | What it holds |
|---|---|
| `since` | What this space is counted from: the later of Home's mark and the space's own mark. |
| `messages` | Chat messages by other people after `since`; `0` when the person's role may not read Chat there. |
| `lines` | One for each kind of object with something new, the most first. `added` is objects others made after `since`, `changed` objects others changed that were made before it, `by` up to three names of who did it. A line never holds an object's words. |

A space with no mark yet (neither Home's nor its own) gives no entry, since there is nothing to compare with, so `changed` is empty before the first mark. The person's own changes are not counted. Every kind a module produces counts; no manifest line is needed. The count reads each record's `updatedAt` and `by` from memory, at most 50,000 records in one request; Chat's count walks back from the newest message only as far as the mark (`ChatHistory.countSince`).

## Notices

`notices` is the bell's own list (the same `bellList` `GET /api/notifications` uses), unread only, newest first, at most 50. Each is shaped as that route gives it (`id`, `module`, `scope`, `spaceId`, `title`, `body`, `at`, `read`, `by`, `moduleName`, `icon` and the rest). A notice about a space the person may not enter is left out; Home's own and the Lobby's stay. The page does not draw them again; the bell lists them.

## The space rows

`spaces` is where things stand, one row for each space the person is in and may enter (the same set as `changed`; the Lobby never), at most 100. The order is the order Home draws: spaces with something for the person (a need or something new) first, the most needs first, then the most new; then the rest by `visited`, the latest first and never visited last; then by name. Only the first 100 are worked out.

```json
{ "id": "a1b2c3d4", "name": "Portugal", "icon": "plane", "here": 2, "inCall": 1, "faces": [ { "key": "k3m9", "name": "Ana" } ],
  "phases": { "...": "see below" }, "facts": [ { "module": "budget", "icon": "wallet", "text": "EUR 800 of 1,200" } ],
  "factsAt": "2026-12-16T09:00:00.000Z", "needs": 2, "changed": 5, "visited": "2026-12-15T20:10:00.000Z" }
```

| Field | What it holds |
|---|---|
| `here`, `inCall` | How many other people are in the space now, and on its call. From the live register; never the person. |
| `faces` | Up to three of them, the first come first: `[{ key, name }]`. Never a guest. |
| `phases` | `null` when the space has no phases; else what the status strip says, from the same rule (`public/phases.js`) on the person's today. |
| `facts` | Up to two chips the space's modules last reported (`host.facts`), only from modules the person may read there. A fact's day is put in words and a past one is left out: `{ module, icon, text, value?, progress? }`. |
| `factsAt` | The oldest report's time among them (ISO), or `null`. A fact is as fresh as its module's last report, so the page may say its age. |
| `needs` | How many of `needs` (before the cap of 50) are in this space. |
| `changed` | How many new things there are (messages and objects, as `changed` counts them); `0` with no mark yet. |
| `visited` | When the person last entered the space (ISO), or `null`. |

`phases`, in a sequential measure: `{ measure, words, label, tally, pace, next, countdown, said, segments }`. `words` is the status strip's chip ("Booking · day 2 of 3", "Trip · 12 days to go"); `label` is `{ of, name, color }` ("Phase 2 of 5"); `tally` is "3 of 9 done" or `''`; `pace` is `{ state, days, left, words, said, tone }` for that phase, or `null`; `next` is "Trip in 3 days" or `''`; `countdown` is `{ days, words }` or `null`; `said` is the whole line for a screen reader; `segments` are the strip's, for the thin track. In the parallel measure it is `{ measure: "parallel", words, label, tally, pace, said, bars }`, with the strip's bars.

## `POST /api/today/seen`

The visits record's mark. For a signed-in person's session; the same refusals as the read.

| Body | Marks |
|---|---|
| `{}` (or no body) | Home seen now. This is `since` on the next read. |
| `{ "space": "<id>" }` | That space entered now: it moves that space's own count on, and the space marked last is rule 8's `back`. |

Answers `{ "seen": "<ISO time>" }`. Errors:

| Status | Error | When |
|---|---|---|
| 400 | `Send {} for Home, or { "space": "<id>" } for the <space> entered.` (the environment's word) | Any other body, or an id that is not shaped like a space's. |
| 403, 404 | The space's own refusal | A space the person may not enter, or that does not exist. Only a space they may enter is marked. |

The marks are in `DATA_DIR/visits.json`, one file for each environment (`server/visits.js`): `{ "people": { "<user key>": { "home": <ms> | null, "spaces": { "<space id>": <ms> } } } }`, written whole through a temporary file so a crash leaves the old file or the new one. It is dropped with the person when their account is deleted and with a space when it is deleted. An owner's copy of the environment leaves it out as personal state; the host's backup, which zips the whole data folder, keeps it.

### Who sees what

- Only the spaces the person is a member of and may enter are read. A space closed to them gives no row, no count and no name. The Lobby is never read. A module that is off in a space, or that the person's role may not read there, gives nothing from it. Hidden fields stay hidden, and a copy whose original the person may not see is left out. A pair (a dated object and its Calendar twin) is offered once.
- "Needs this person" is per kind (below). A kind with no `people` field sends its `due` rows to everyone who can write in that module in that space, because a task with no assignee needs everyone there. Answers need only people who can write there.
- A call is counted from other people's open pages (the live register); the call service is not asked. The same goes for `here`, `inCall` and `faces` on a space row.
- An ask row goes only to an owner of that space and the admin. `changed` and `notices` follow the same rule as the rows: nothing about a space the person may not enter.
- Each space's rows of a kind are kept in memory until that module's data in that space is written, or for 10 minutes, so a person with many spaces costs one pass over kept rows. A library's files are never kept, since which of them a person may see is theirs alone.

### Errors (the read)

| Status | Error | When |
|---|---|---|
| 400 | `tz is a time zone, such as Europe/Lisbon.` | `tz` is not a time zone the server knows. |
| 401 | `sign in first` | No session. |
| 401 | `The access key has no Today. Sign in to see yours.` | The OBS access key. |
| 403 | `Guests have no Today.` | A guest (the word follows the environment's). |
| 403 | `An agent can't do that.` | An agent's account. The route is not on the agent gate's list either. |

## The manifest's `today` block

A module gives Today objects with a `today` block on a kind in `refs.produces[]`, beside `summary` and `dated`. The server reads the module's stored objects itself, so no module code runs, a space nobody opened today still counts and an uploaded module takes part the same way. Core names no module. Every part is optional; a kind with no `today` gives Today nothing.

```json
"today": { "on": true, "due": true, "answer": "vote:{id}:{person}", "people": "assignees" }
```

| Part | Meaning | Needs |
|---|---|---|
| `on: true` | The kind's dated objects are listed on their day, and the next one after today feeds rule 7. A repeating object is read in its own zone (its `tz` field, else the person's). A done object is left out. | `dated` |
| `due: true` | An object that is not done needs doing once its day comes: overdue before today, due today. The day is the summary's `end` when mapped, else `when`. | `summary.done`, and `summary.when` or `summary.end` |
| `answer: "<key>"` | An object that is not done needs each person who can write there until that stored key exists. `{id}` is the object's id and `{person}` the person's key, once each. A summary's `doneAt` that has passed counts as done. | A key shaped like `vote:{id}:{person}` |
| `people: "<field>"` | The stored field that holds whom the object is for, one key or a list. With it, `due` rows go only to those people. Without it they go to everyone who can write in the module in that space. | `due` |

A bad block refuses the install (400) with one sentence:

- `module.json: refs "<kind>" today must be an object`
- `module.json: refs "<kind>" today.<name> is not used` (a name other than `on`, `due`, `answer`, `people`)
- `module.json: refs "<kind>" today.on must be true or false`, and the same for `today.due`
- `module.json: refs "<kind>" today.on needs "dated"`
- `module.json: refs "<kind>" today.due needs a summary.done`
- `module.json: refs "<kind>" today.due needs a summary.when or summary.end`
- `module.json: refs "<kind>" today.answer must be a stored key like "vote:{id}:{person}", with {id} and {person} once each`
- `module.json: refs "<kind>" today.people must name a stored field`
- `module.json: refs "<kind>" today.people needs today.due`

Six bundled kinds use it:

| Module | Kind's `today` block | Meaning |
|---|---|---|
| Calendar 1.24.66 | `{ "on": true }` | Its events, on their day. |
| To-do 1.15.44 | `{ "due": true }` | A task not done whose day has come. A task has no assignee, so it needs everyone who can write in To-do there. |
| Polls 1.15.43 | `{ "answer": "vote:{id}:{person}" }` | An open poll the person has not voted in; a vote cast clears its row. |
| Itinerary 0.16.55 | `{ "on": true }` | Its dated entries, on their day. |
| Project 0.1.61 | `{ "due": true, "people": "owners" }` | Work past its end and not done, for the people in its `owners` field. |
| Goals 0.1.16 | `{ "due": true, "people": "owners" }` | A goal past its date and not done, for its `owners`. Goals' steps have no owners, so they give no rows of their own. |

(Itinerary's module folder is `modules/travel`, Project's is `modules/schedule`.) A change to a manifest's `refs` is a core change. The manifest's other `refs` fields are in [api-modules](api-modules.md).

## The page

`public/today.js` draws the answer as a section at the top of Home's middle column (`#today` in `public/space.html`). It reads `GET /api/today` when Home comes into view, when the browser tab becomes visible again and when the bell's notification arrives while Home shows. There is no timer. It draws with the shared pieces (the banner, the row, the group head, the badge, the skeleton and the empty line) and the theme's tokens, and opens a row as a Home tile does (`openRef` in `public/dashboard.js`); an ask row opens its `ask.href`. A guest, the access key and an agent are refused by the route, and the page then draws nothing and shows no error. The start slot, `#today-start`, holds the plain line "You're not in any <spaces> yet." (no spaces) or "Nothing needs you today." (`start` is set), until onboarding fills it.

**New since.** A group headed "New since <weekday>" (or "New since earlier today") lists `changed`, a row for each space, with what is new in words ("3 messages · 2 new in To-do · 1 changed in Itinerary · by Ana, Ben"). It is drawn only when `since` is set, so before the first mark there is none. The notices are not drawn again: the bell lists them.

**The marks.** The page sends `POST /api/today/seen` with `{}` when Home is left for a space and when the page is closed (`pagehide`, with `keepalive`), and with `{ space }` when a space is entered (`markSpaceSeen`, called from `enterSpace` in `public/space.js`). It never sends a mark when Home is first drawn, so the New group is there to be read, and a tab switch is not leaving. A mark that fails is dropped.

**The space rows.** `today.js` hands the answer's `spaces` to `public/space.js` (`takeSpaceRows`), which draws Home's rows from them (`renderSpaces`, `paintSpaceRow`), in the server's order, after the person's own spaces the ones they may join, then their asides. If the read fails or is refused the rows are the spaces' names alone, so every space can still be entered. A row shows the space's picture or icon, its name (the row's one link), the phase words from `phases` over the thin track, up to two fact chips (with their age when older than a day), "N need you" and "N new" badges, and the faces of those there now. On a phone (640 pixels and below) the fact chips and the faces are hidden. A space the person may only ask to enter shows its name, its description and **Request access** (or **Requested** with **Withdraw**, **Declined**, **Closed for set up**) and nothing from the read. The drawing is in [design-theme](../designsystem/design-theme.md), "Home's space rows".

## Not built yet and known gaps

From [plan-today](../plans/plan-today.md), waiting for Thomas: phase 4's retiring of the Due soon and Need your vote tiles, and phase 5, the optional **Brief me** and an agent's `read_today`. Nothing in this page is built for them.

Known gaps in what is built:

- An agent's request to delete something is not an ask row. Only requests to enter a space are.
- Faces, call counts and `here` change only when Today reads again, not on Home's 5 second poll of who is online.
- Goals' steps have no owners (#1781), so they give no `due` rows.
- The Calendar copy of a done object still shows on Today (#1780).
- `hereCount`, `isHere` and `offStream` in `public/primary-nav.js` have no page user now that the rows carry no counts or marks (#1786).

## Checked

`tools/check-today.mjs` (the rules as pure cases; the route, the marks and the manifest refusals on throwaway servers) and `tools/check-today-page.mjs` (the page). This page was written from `server/today.js`, `server/visits.js`, `server/today-rules.js`, `public/today.js`, `public/space.js`, `public/journey-layout.js` and the three module manifests on `cda0c715`, read as code. The two checks were not run for it.
