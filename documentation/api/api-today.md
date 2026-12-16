# Today API

**Audience:** a developer changing Today (`server/today.js`, `server/today-rules.js`, `public/today.js`), and a module author who wants a kind of object to show on Today.

Today is the top of Home: the date, one next step, what needs the signed-in person and what is on today. The server reads the objects the person may see and works everything out; the page only draws it. The plan is [plan-today](../plans/plan-today.md). What a person sees is in [Spaces](../userguides/userguide-spaces.md), "Today". This page is what is built: the read and the page, the first of the plan's five phases.

Every error is `{ "error": "<sentence>" }`.

## `GET /api/today?tz=<IANA zone>`

For a signed-in person's session. One request answers the whole page. The answer is never cached (`Cache-Control: no-store`).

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
  "needs": [ { "...": "rows, as above" } ],
  "on": [ { "...": "rows, as above" } ],
  "start": null
}
```

| Field | What it holds |
|---|---|
| `day` | The person's today, `YYYY-MM-DD`, in `tz`. |
| `next` | The one next step, or `null` when no rule matches. `{ why, text, row }`: `why` says which rule matched, `text` is the sentence the page shows, `row` is what the button opens. |
| `needs` | What needs this person: overdue first (the oldest first), then due today, then answers (closing soonest, else the oldest made). At most 50. |
| `on` | What is on today: whole-day entries first, then the rest by time. At most 50. |
| `start` | `null` when there is a next step. Otherwise `{ "reason": "nothing" }` (the person is in at least one space and nothing needs them) or `{ "reason": "no-spaces" }` (they are in none). This is the one place a first-run guide will be drawn. |

### A row

`{ title, why, when, end, allDay, days, space, module, kind, ref }`.

| Field | What it holds |
|---|---|
| `title` | The object's title. |
| `why` | `overdue`, `due`, `answer` (in `needs`) or `on` (in `on`). A row that is the next step can also say `next`: the next thing on after today. |
| `when` | `YYYY-MM-DD` for a whole day, else an ISO time. For `answer`, the closing time, or `null` when the object has none. |
| `end` | For `on`: the last day of a whole-day entry that runs more than one day, or the end of a timed entry's ISO time, else `null`. Always `null` for `overdue`, `due` and `answer`. |
| `allDay` | `true` for a whole-day row. |
| `days` | Whole days from today to the row's day: `-2` two days ago, `0` today, `3` in three days. `null` for an answer with no closing time. |
| `space` | `{ id, name, icon }` of the space the object is in. |
| `module` | `{ id, name, icon }` of the module that holds it, as this space shows it. |
| `kind`, `ref` | The kind of object, and a pointer `{ module, kind, scope: "space", space, id }` the page opens as a Home tile does. |

A next step with no object (a call is running, no row names it) carries `row: { space: { id, name, icon } }` and the button enters that space.

### The next step: rules, first match wins

The same rows always give the same answer, and no AI is involved. The rules are in `server/today-rules.js` (`pickNext`), pure, with the moment handed in. The nine are:

| # | `why` | Matches when | The sentence |
|---|---|---|---|
| 1 | `now` | Another person is on a call in one of the person's spaces; the most people first. Else something on starts within the hour, or is on right now; the soonest first. | "2 people are in a call in The Salt Crown now." "Weekly check-in starts at 9:30 AM in Linden Bakery." "Weekly check-in is on now in Linden Bakery." |
| 2 | `overdue` | Something overdue needs this person; the oldest first. | "Proofread the menu page is overdue by 2 days in Linden Bakery." |
| 3 | `due` | Something is due today; the first. | "Exchange some euros is due today in Portugal." |
| 4 | `answer` | A vote or answer is open and this person has not given it; closing soonest, else the oldest. | `Answer "Where do we eat?" in Portugal. It closes at 6:00 PM.` (or "It closes Friday." when more than a day off; nothing when it has no closing time) |
| 5 | `ask` | An ask only this person can settle. | Not fed yet: nothing builds `ask` rows. |
| 6 | `catch-up` | The space with the most new since the last visit. | Not fed yet: there is no visits record. |
| 7 | `next` | The next thing on after today, up to 92 days ahead. | "Flight to Lisbon, Saturday in Portugal." The day reads "tomorrow", then the weekday up to six days off, then a short date. |
| 8 | `back` | The space entered last. | Not fed yet: there is no visits record. |
| 9 | none | Nothing above. | `next` is `null` and `start` says why. |

Rules 5, 6 and 8 are in the file and checked there, but the route does not give them anything yet, so today they never match. They wait on the plan's later phases. Until then a person with nothing for rules 1 to 4 and 7 gets `next: null`.

### Who sees what

- Only the spaces the person is a member of and may enter are read. A space closed to them gives no row, no count and no name. The Lobby is never read. A module that is off in a space, or that the person's role may not read there, gives nothing from it. Hidden fields stay hidden, and a copy whose original the person may not see is left out. A pair (a dated object and its Calendar twin) is offered once.
- "Needs this person" is per kind (below). A kind with no `people` field sends its `due` rows to everyone who can write in that module in that space, because a task with no assignee needs everyone there. Answers need only people who can write there.
- A call is counted from other people's open pages (the live register); the call service is not asked.
- Each space's rows of a kind are kept in memory until that module's data in that space is written, or for 10 minutes, so a person with many spaces costs one pass over kept rows. A library's files are never kept, since which of them a person may see is theirs alone.

### Errors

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

Three bundled kinds use it: Calendar's event (`"today": { "on": true }`, 1.24.66), To-do's task (`"today": { "due": true }`, 1.15.44; a task has no assignee, so it needs everyone who can write in To-do there) and Polls' poll (`"today": { "answer": "vote:{id}:{person}" }`, 1.15.43; a vote cast clears its row). A change to a manifest's `refs` is a core change. The manifest's other `refs` fields are in [api-modules](api-modules.md).

## The page

`public/today.js` draws the answer as a section at the top of Home's middle column (`#today` in `public/space.html`). It reads `GET /api/today` when Home comes into view, when the browser tab becomes visible again and when the bell's notification arrives while Home shows. There is no timer. It draws with the shared pieces (the banner, the row, the group head, the badge, the skeleton and the empty line) and the theme's tokens, and opens a row as a Home tile does (`openRef` in `public/dashboard.js`). A guest, the access key and an agent are refused by the route, and the page then draws nothing and shows no error. The start slot, `#today-start`, holds the plain line "You're not in any <spaces> yet." (no spaces) or "Nothing needs you today." (`start` is set), until onboarding fills it.

## Not built yet

From [plan-today](../plans/plan-today.md), phases 2 to 5 wait for Thomas's go: the visits record and `POST /api/today/seen`, `since`, `changed` and `notices` in the answer, the space rows with phase, pace and facts, `ask` rows for owners, the manifest line for Itinerary, Project and Goals, retiring the Due soon and Need your vote tiles, and the optional **Brief me** and an agent's `read_today`.

## Checked

`tools/check-today.mjs` (the rules as pure cases; the route on throwaway servers; the manifest refusals) and `tools/check-today-page.mjs` (the page). This page was written from `server/today.js`, `server/today-rules.js`, `public/today.js` and `server/modules.js` on `0f1a78af`, read as code. The two checks were not run for it.
