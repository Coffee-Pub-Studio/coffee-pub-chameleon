# Today API

**Audience:** a developer changing Today (`server/today.js`, `server/today-rules.js`, `public/today.js`), and a module author who wants a kind of object to show on Today.

Today is the top of Home: the date, one next step, what needs the signed-in person, what is on today and the week ahead; the same read draws each space's card. The server reads the objects the person may see and works everything out; the page only draws it. The plan is [plan-today](../plans/plan-today.md). What a person sees is in [Spaces](../userguides/userguide-spaces.md), "Today". This page is what is built: the read, the visits mark and the page (phases 1 to 3 of the plan's five), the week and each space's doors ([plan-home-vision](../plans/plan-home-vision.md), phases 5 and 7), the manifest line on Itinerary, Project and Goals (phase 4's module part), and phase 5: **Brief me** and an agent's `read_today`.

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
  "week": [ { "...": "see The week" } ],
  "changed": [ { "...": "see Changed" } ],
  "notices": [ { "...": "see Notices" } ],
  "mentions": [ { "id": "n1", "title": "Lee mentioned you", "text": "@Mia can you bring the tickets?", "at": "2026-10-15T09:01:00.000Z", "why": "mention", "href": "/?chat=s1#message-m1", "space": { "id": "s1", "name": "Lisbon", "icon": "folder" } } ],
  "spaces": [ { "...": "see The space rows" } ],
  "start": null,
  "counts": { "todo": { "open": 12, "late": 2 } },
  "brief": true,
  "getStarted": { "...": "see Get started" }
}
```

| Field | What it holds |
|---|---|
| `day` | The person's today, `YYYY-MM-DD`, in `tz`. |
| `since` | When the person last left Home (ISO time), or `null` before the first mark. |
| `next` | The one next step, or `null` when no rule matches. `{ why, text, row }`: `why` says which rule matched, `text` is the sentence the page shows, `row` is what the button opens. |
| `needs` | What needs this person: overdue first (the oldest first), then due today, then answers (closing soonest, else the oldest made), then asks. At most 50. |
| `on` | What is on today: whole-day entries first, then the rest by time. At most 50. |
| `week` | The next seven days, today first, entries by day. See The week. |
| `changed` | What is new, a space at a time. At most 50. See Changed. |
| `notices` | The person's unread bell notices. At most 50. See Notices. |
| `mentions` | The Chat messages that name the person or answer one of theirs, and that they have not seen, newest first, at most 10: `{ id, title, text, at, why, href, space: { id, name, icon } }`. `why` is `mention`, `reply` or `everyone`; `text` is the message as it reads now; `id` is the notice's. Opening the bell leaves them, seeing the message takes them off (`POST /api/notifications/read` with `seen`). Home shows the newest two at the top of Then. Not in the agent read. |
| `spaces` | One row for each space the person is in and may enter, in the order Home draws them. At most 100. See The space rows. |
| `counts` | The left column's numbers. See Counts. |
| `brief` | `true` when the person may use **Brief me** (see below); the page draws the button only then. |
| `start` | `null` when there is a next step. Otherwise `{ "reason": "nothing" }` (the person is in at least one space and nothing needs them) or `{ "reason": "no-spaces" }` (they are in none). The page draws it only while Get started is not shown. |
| `getStarted` | What this person still has to set up, or `null` for an account with no list. See Get started. |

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
| `kind`, `ref` | The kind of object, and a pointer `{ module, kind, scope: "space", space, id }` the page opens in its space with the module open on it (`openRef` in `public/dashboard.js`). |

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

## The week

`week` is always seven days, today first, for the week strip: `[{ day, entries, more }]`. `day` is `YYYY-MM-DD` in `tz`. An entry is `{ space, module, title, kind, time, allDay, ref }`: `space` is `{ id, name, icon }`, `module` is `{ id, name, icon }`, `ref` is the same pointer a row has, and `time` is an ISO time, or `null` for a whole-day entry (`allDay` is `true`).

| `kind` | What it is |
|---|---|
| `event` | A dated object on that day (what `on` lists for today, for each of the seven days). A repeating object is read in its own zone. A whole-day entry that began earlier and runs on is shown on today. |
| `due` | An object that is not done and due that day, for this person (the same rule as `needs`' due rows). Late rows stay in `needs`; `week` holds the day itself and the six after. |
| `decision` | A vote or answer this person has not given, on the day it closes. |

Within a day, whole-day entries come first, then by time, then by title. A day carries at most 5 entries; `more` counts the rest (`0` when none were left out). Only the spaces and modules the person may read, as `on` is. A pair (a dated object and its Calendar twin) is offered once. An agent's `GET /api/agent/today` has no `week`.

`more` is for the whole day, across every space, so no part of a space can say how many of a day's hidden entries are its own (#1817).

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

`notices` is the bell's own list (the same `bellList` `GET /api/notifications` uses), unread only, newest first, at most 50. Each is shaped as that route gives it (`id`, `module`, `scope`, `spaceId`, `title`, `body`, `at`, `read`, `by`, `moduleName`, `icon` and the rest). A notice about a space the person may not enter is left out; Home's own stay. The page does not draw them again; the bell lists them.

## The space rows

`spaces` is where things stand, one row for each space the person is in and may enter (the same set as `changed`), at most 100. The order is the order Home draws: spaces with something for the person (a need or something new) first, the most needs first, then the most new; then the rest by `visited`, the latest first and never visited last; then by name. Only the first 100 are worked out.

```json
{ "id": "a1b2c3d4", "name": "Portugal", "icon": "plane", "here": 2, "inCall": 1, "faces": [ { "key": "k3m9", "name": "Ana", "onCall": true } ],
  "phases": { "...": "see below" }, "facts": [ { "module": "budget", "icon": "wallet", "text": "EUR 800 of 1,200" } ],
  "factsAt": "2026-12-16T09:00:00.000Z", "doors": [ { "module": "todo", "name": "To-do", "needs": 2 }, { "module": "calendar", "name": "Calendar", "needs": 0 } ],
  "needs": 2, "changed": 5, "visited": "2026-12-15T20:10:00.000Z" }
```

| Field | What it holds |
|---|---|
| `here`, `inCall` | How many other people are in the space now, and on its call. From the live register; never the person. |
| `faces` | Up to five of them, the people on the call first, then the rest, the first come first: `[{ key, name, onCall }]`. Never a guest. |
| `phases` | `null` when the space has no phases; else what the status strip says, from the same rule (`public/phases.js`) on the person's today. |
| `facts` | Up to two chips the space's modules last reported (`host.facts`), only from modules the person may read there. A fact's day is put in words and a past one is left out: `{ module, icon, text, value?, progress? }`. |
| `factsAt` | The oldest report's time among them (ISO), or `null`. A fact is as fresh as its module's last report, so the page may say its age. |
| `doors` | The modules that are on in the space and that the person may read, in install order (not a space's own order, #1815): `[{ module, name, needs }]`. `name` is the name this space shows the module as; `needs` is how many of that module's rows in `needs` are in this space. The page draws a button for each. |
| `needs` | How many of `needs` (before the cap of 50) are in this space. |
| `changed` | How many new things there are (messages and objects, as `changed` counts them); `0` with no mark yet. |
| `visited` | When the person last entered the space (ISO), or `null`. |

`phases`, in a sequential measure: `{ measure, words, label, tally, pace, next, countdown, said, segments }`. `words` is the status strip's chip ("Booking · day 2 of 3", "Trip · 12 days to go"); `label` is `{ of, name, color }` ("Phase 2 of 5"); `tally` is "3 of 9 done" or `''`; `pace` is `{ state, days, left, words, said, tone }` for that phase, or `null`; `next` is "Trip in 3 days" or `''`; `countdown` is `{ days, words }` or `null`; `said` is the whole line for a screen reader; `segments` are the strip's, for the thin track. In the parallel measure it is `{ measure: "parallel", words, label, tally, pace, said, bars }`, with the strip's bars.

## Counts

`counts` is `{ "todo": { "open": 12, "late": 2 } }`, for the number on To-do in the left column. It is `{}` while the To-do destination is not shown to this person (its option is off, no module gives it, or their role may not read that module at environment level). The agent read has no `counts`.

The module is the destination's main one (`server/destinations.js`), and its kinds with `today.due` are counted (`openDue` in `server/today-walk.js`):

- `open`: objects not done that are this person's by the rule for `due` rows (with a `people` field, those it names; else everyone who can write there). An object with no day counts.
- Read from the spaces the rest of Today reads, the environment's own list and, for a module with a personal scope, the person's own. Nothing the person cannot read is counted.
- A copy is not counted when its original is.
- `late`: of the open ones, those whose due day in `tz` is before `day`. Due today is not late.

## `POST /api/today/brief`

**Brief me.** For a signed-in person's session; the same refusals as the read. Body: `{}` or `{ "tz": "<IANA zone>" }`, nothing else. It works out the person's own Today (the same answer `GET /api/today` gives) and has the environment's AI service say it as one short paragraph (two to four sentences, at most 80 words, plain text). Answers `{ "text": "<paragraph>" }`. Nothing is kept but the AI's call record, which holds counts and never words.

- **Offered only when it can work.** `brief` on `GET /api/today` is `true` when the one AI policy lets this person use AI now: the AI Assistant is on and has a service, the allowance is not used up, and the role's **Use AI** is on. With no AI service there is no button.
- **What is sent.** Row-level facts only: the next step's sentence, and for each row its title, space name, module name and when in words ("overdue by 2 days", "due today", "all day", "9:30 AM"), and the counts of what is new in each space. At most 15 rows in each list, with the totals of what was sent. Never a chat message, an object's body or a person's name (an ask row says only "Someone asks to enter"). Only rows from a space where the AI may see them: the space's AI switch is on, the person's **Use AI** there, and the owner's **What AI may see** for that module. Every text is redacted as any text sent to the AI is ([architecture-ai](../architecture/architecture-ai.md), "Redaction").
- **Nothing to say.** When no row survives, the answer is `{ "text": "Nothing needs you today." }` and the AI is not called or counted.
- **Limits.** The AI's own: the rate limit, the month's allowance, the host's calls cap and the call record, as for every AI route. On top, one brief a person every 30 seconds. A brief that fails before the service did any work, or on the server's side, gives its turn back.

| Status | Error | When |
|---|---|---|
| 400 | `Send {}, or { "tz": "<time zone>" }.` | Any other body. |
| 400 | `tz is a time zone, such as Europe/Lisbon.` | `tz` is not a zone the server knows. |
| 401, 403 | As the read | No session, the access key, a guest, an agent. |
| 403, 429 and the rest | The AI policy's own sentence | AI is off for this person or space, or a limit is reached (`Retry-After` is set where one applies). |
| 429 | `One brief every 30 seconds. Try again in <n> seconds.` (with `Retry-After`) | A second brief inside 30 seconds. |
| 503 | `AI is not set up here.` | The environment has no AI service. Other 503 sentences are the AI service's own, as for every AI route. |

The paragraph comes from the prompt `brief@1` (`server/prompts/brief.js`), under the AI purpose `today`; its golden files are in `tools/golden/prompts/brief@1/`. The model is told the facts are data, to invent nothing and to give no advice. Markdown the model adds anyway is taken out and the text is cut at 700 characters.

## `GET /api/agent/today?tz=&since=`

An agent's own Today, read only. For an agent's token only; it is the MCP tool `read_today` ([api-agents](api-agents.md)). It is on the agent gate's list as a read that needs the module's read row, so it counts as one read against the agent's limits and the owner's log reads "Read its Today".

`tz` is as above. `since` is an ISO time that has passed (the agent keeps it, such as when it last asked); `changed` counts what others did after it, and is empty without it. An agent has no visits marks, and this route never reads or writes one, the owner's or its own.

```json
{ "day": "2026-12-16", "since": "2026-12-16T09:00:00.000Z", "next": { "...": "as above, or null" }, "needs": [], "on": [], "changed": [] }
```

The rows are shaped as above, with these differences from a person's answer:

- Only the spaces the agent is a member of and may enter; never a closed space. In each, only modules its Agent column may read.
- No ask rows, no `notices`, no `spaces` and no `start`.
- `since` is `null` when the agent sent none.

| Status | Error | When |
|---|---|---|
| 400 | `tz is a time zone, such as Europe/Lisbon.` | `tz` is not a zone the server knows. |
| 400 | `since is a time that has passed, such as 2026-12-16T09:00:00Z.` | `since` is not a time, or is in the future. |
| 401 | `sign in first` | No token or session. |
| 403 | `This is for an agent's token only.` | A person's session. |
| 403 | `An agent can't do that.` | A set-up agent. |

## Get started

`getStarted` in the answer (`server/get-started.js`, GitHub #2270) is the list the page draws first while something on it is open. `null` for an agent, the host admin's stand-in and a demo account. A guest is refused by the read itself.

```json
{ "hidden": false, "left": 2, "scene": "camper-van", "icon": "suitcase-rolling", "rows": [
  { "id": "look", "group": "everyone", "state": "done" },
  { "id": "welcome", "group": "everyone", "state": "skipped", "optional": true },
  { "id": "profile", "group": "you", "state": "open" },
  { "id": "notices", "group": "you", "state": "done", "optional": true },
  { "id": "app", "group": "you", "state": "open", "optional": true }
] }
```

- `hidden`: the person put the card away. `left`: how many rows are `open`; `GET /api/me` carries the same number as `getStartedLeft` (`null` with no list), for the account menu.
- `scene`: the picture the page draws, the one the environment's template names ([architecture-environments](../architecture/architecture-environments.md)), else `shopfront`. `icon`: the home icon for the sign in it, the owner's or the template's, or `null` with neither.
- `rows`, in the order they are drawn. `group` is `everyone` (sent to owners and the admin only), `you` or `join`. `hello` and `around` carry `space`, the space the row's Start opens. `state` is `open`, `done` or `skipped`. The page has the words.

| Row | Group | Done when | Left out when |
|---|---|---|---|
| `look` | `everyone` | The environment has an icon, or an owner has saved its name, home icon, theme or default mode once (`settings.lookSaved`). | |
| `welcome` (optional) | `everyone` | There is a welcome note. | |
| `space` | `everyone` | There is a space. | |
| `people` | `everyone` | There is another person: not an agent, a demo account, the admin or the host admin's stand-in. | |
| `email` (optional) | `everyone` | The environment's mail account can send: an SMTP account, or a connected Gmail that is not stopped. | |
| `terms` | `you` | They agreed to the current texts. The agreement step comes before Today, so a person who sees the row has. | The server has no text to agree to. |
| `devices` (optional) | `you` | The person said it works in the camera and microphone check, which the page opens outside any call; kept as `getStarted.devices`. | They can't join a call anywhere here: no call service, the conference off, or neither their role nor a space of theirs allows it. |
| `profile` | `you` | They have a profile picture. | Their role may not change it. |
| `address` (optional) | `you` | Their own email address is confirmed (`emailConfirmed`); saving it is not enough. | This environment cannot send email now: no account, or a stopped Gmail. |
| `notices` (optional) | `you` | They have set a notice switch themselves (`PATCH /api/me/notices`, or the turn-off link in a notice email), even if it now reads as before; kept on the account as `getStarted.notices`. Opening Profile > Notices is not enough, so someone content with every switch on uses Skip. | |
| `mode` (optional) | `you` | They have chosen light or dark (`PATCH /api/me` with `themeMode`, from the row or the top bar's switch), `null` for the default included; kept on the account as `getStarted.mode`. | |
| `ai` (optional) | `you` | One of their agents has a way in, or has made a call. | Agents is off here or on the server, or an owner turned theirs off. |
| `app` (optional) | `you` | The page said it is installed. | |
| `hello` (optional) | `join` | They have posted a message in a space's chat (`getStarted.hello`, kept after the chat drops the message; or one of theirs is still there). | They are in no space, or may not post in any. |
| `around` (optional) | `join` | The page said a module was open on the canvas in a space (`getStarted.around`). | They are in no space, or there is no module they can open in any of theirs. |
| `friend` (optional) | `join` | They have a friend, or have sent or accepted a request (`getStarted.friend`, so a declined request does not open the row again). | Nobody to add: there is nobody else they can find and have not blocked. |

While this server offers Sign in with Google, the `email` row has `"google": true`. A demo account has no list, and so no `email` row.

### `PATCH /api/me/get-started`

For the signed-in person's own list. The body is exactly one of `{ "hidden": true }` (or `false`), `{ "skip": "<id>" }` for an optional row, `{ "unskip": "<id>" }` for an optional row (a skipped one is `open` again; a row that is not skipped is left as it is, and nothing takes a `done` row back), or one of `{ "app": true }` (the page runs as the installed app), `{ "devices": true }` (the person says the camera and microphone check works) and `{ "around": true }` (a module was open in a space). Answers `{ "getStarted": { ... } }`. 400 for any other body; 401 signed out or with the access key; 403 for a guest, an agent or an account with no list. It is kept on the account as `getStarted` (`hidden`, `skipped` and the marks `app`, `devices`, `around`, `notices`, `mode`, `hello`, `friend`; only what is set) and left out of an owner's copy.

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

- Only the spaces the person is a member of and may enter are read. A space closed to them gives no row, no count and no name. A module that is off in a space, or that the person's role may not read there, gives nothing from it. Hidden fields stay hidden, and a copy whose original the person may not see is left out. A pair (a dated object and its Calendar twin) is offered once.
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
| `finished: "<field>"` | The stored field that holds when the object became done, a time in milliseconds or a day (`YYYY-MM-DD`), written by the module. The space rows count the objects finished in the last seven days (`finished`), and the Dashboard shows them. It gives Today no rows. | `summary.done` |
| `ready: { field, is, label }` | An object not done whose stored `field` holds one of `is` (1 to 8 values: words of up to 40 characters, numbers, or `true` or `false`) is waiting for someone to check, test, confirm or pay. The Dashboard groups those under `label` (up to 40 characters; it may name `{name}`, the module's shown name, and level words such as `{space}`). It gives Today nothing. | none |

A bad block refuses the install (400) with one sentence:

- `module.json: refs "<kind>" today must be an object`
- `module.json: refs "<kind>" today.<name> is not used` (a name other than `on`, `due`, `answer`, `people`, `finished`, `ready`)
- `module.json: refs "<kind>" today.on must be true or false`, and the same for `today.due`
- `module.json: refs "<kind>" today.on needs "dated"`
- `module.json: refs "<kind>" today.due needs a summary.done`
- `module.json: refs "<kind>" today.due needs a summary.when or summary.end`
- `module.json: refs "<kind>" today.answer must be a stored key like "vote:{id}:{person}", with {id} and {person} once each`
- `module.json: refs "<kind>" today.people must name a stored field`
- `module.json: refs "<kind>" today.people needs today.due`
- `module.json: refs "<kind>" today.finished must name a stored field` and `... today.finished needs a summary.done`
- `module.json: refs "<kind>" today.ready` followed by what is wrong: it must be an object with `field`, `is` and `label`; `.<name> is not used; use field, is and label`; `.field must name a stored field`; `.is must list 1 to 8 values: words of up to 40 characters, numbers, or true or false`; and the label's own refusal (see `cleanReady` in `server/modules.js`)

The block is read by [Search](api-search.md) and the [Dashboard](api-dashboard.md) as well as Today; how a kind joins is in [architecture-walk](../architecture/architecture-walk.md). Bundled kinds that use it (the manifest lines as of `90a875cf`; a version column is not kept here, see `tools/module-versions.json`):

| Module | Kind's `today` block | Meaning |
|---|---|---|
| Calendar | `{ "on": true }` | Its events, on their day. |
| To-do | `{ "due": true, "finished": "doneAt" }` | A task not done whose day has come. A task has no assignee, so it needs everyone who can write in To-do there. |
| Polls | `{ "answer": "vote:{id}:{person}" }` | An open poll the person has not voted in; a vote cast clears its row. |
| Itinerary | `{ "on": true }` | Its dated entries, on their day. |
| Project | `{ "due": true, "people": "owners", "finished": "doneOn" }` | Work past its end and not done, for the people in its `owners` field. |
| Goals | `{ "due": true, "finished": "doneAt" }` | A goal past its date and not done, for everyone who can write in Goals there. |

No bundled kind gives a `ready` line yet; module agents add them ([plan-project-dashboard](../plans/plan-project-dashboard.md)).

(Itinerary's module folder is `modules/travel`, Project's is `modules/schedule`.) A change to a manifest's `refs` is a core change. The manifest's other `refs` fields are in [api-modules](api-modules.md).

## The page

`public/today.js` draws the answer as a section at the top of Home (`#today` in `public/space.html`). It reads `GET /api/today` when Home comes into view, when the browser tab becomes visible again and when the bell's notification arrives while Home shows. There is no timer. It draws with the shared pieces (the banner, the row, the group head, the badge, the marks, the skeleton and the empty line) and the theme's tokens, and opens a row in its space with the module open on it (`openRef` in `public/dashboard.js`); an ask row opens its `ask.href`. A guest, the access key and an agent are refused by the route, and the page then draws nothing and shows no error. From top to bottom it draws:

- **The head**: the date (the region's name), a greeting by the time of day with the person's first name and one or two sentences made from the counts of `needs`, `on` and each space row's `phases.pace.state`. Nothing in them is a field of its own.
- **The next step**, headed **Start here** (**Happening now** when `next.why` is `now`), a banner whose colour follows the rule (a live call ok, something late danger, something due today or a vote closing today warn, the rest info). Under its sentence, **Why now**, built only from the row and the space's `phases`: an overdue row's lateness line (`.sdk-lateline`: one late mark a day up to seven days, past that one mark and the number in words) and "Due Sun, Dec 13 · 5 days late", "Due today", when a vote closes, the space's pace and its next phase. Where the read says none of these nothing is drawn; a live call has none.
- **Brief me**, drawn under the next step only when the answer says `brief: true`. It reads **Brief me**, then "Writing the brief..." while it waits, then the paragraph with **Close**; a failure says "Couldn't write the brief. Try again." with **Try again** (a limit, such as the 30 seconds, says its own sentence). It never changes the rows or the next step, and Today's own read never waits for it.
- **Then**, beside the next step (under it on a narrow screen): up to three rows, the other `needs` rows first and then `on` rows not over yet, never the next step's own row, each with its status and its space's pace or next phase; **All N that need you** when `needs` holds more than the next step and Then show, a disclosure that opens every row of `needs` under Then, each with its link and its lateness ("N days late").
- **This week**, from `week` and the overdue rows of `needs`: a **Late** column first when any row has `why: "overdue"` (the oldest first, three shown, then "+N more"), then seven columns, today first, each entry a `.sdk-mark` for its `kind`, its time, title and space, three shown a day, then "+N more" (the rest of the day's entries plus `more`). One list at 900 pixels and below, with empty days left out. Not drawn when nothing is late and every day is empty, or the person is in no space.
- The space cards (below), then Who's around.

The separate **Needs you**, **Today** and **New since** lists are no longer drawn on Home (#1828); `needs`, `on` and `changed` are still in the answer and feed the sentences and the cards.

**The marks.** The page sends `POST /api/today/seen` with `{}` when Home is left for a space and when the page is closed (`pagehide`, with `keepalive`), and with `{ space }` when a space is entered (`markSpaceSeen`, called from `enterSpace` in `public/space.js`). It never sends a mark when Home is first drawn, so what is new on the cards is there to be read, and a tab switch is not leaving. A mark that fails is dropped.

**The space cards.** `today.js` hands the answer's `spaces` to `public/space.js` (`takeSpaceRows`), which draws one card for each from them (`renderSpaces`, `paintSpaceCard`), in the server's order, after the person's own spaces the ones they may join, then their asides. If the read fails or is refused the cards are the spaces' names alone, so every space can still be entered. A card shows the space's picture or initial, its name (the card's one link), one sentence from `needs`, `changed` and the pace, the phase words from `phases` with the pace and the thin track, the Budget bar where a fact has a `progress`, an **Overview** link in its head, "N new since <day>" and the faces of those there now, and last the buttons for the first four `doors` (those with `needs` first, then **More**), as an even grid of two or three columns by width (one on a phone). A space with no needs, nothing new and no late or behind pace is one quiet line. A space the person may only ask to enter shows its name, its description and **Request access** (or **Requested** with **Withdraw**, **Declined**, **Closed for set up**) and nothing from the read. The drawing is in [design-theme](../designsystem/design-theme.md), "Home's space cards and the thin track".

**The overview is gone.** Home's address `/?overview=<space id>` was removed with the landing on a space's Dashboard (#1980, [api-dashboard](api-dashboard.md)); a space's card enters the space onto the Dashboard.

## Not built yet and known gaps

Home's tiles (Coming up, Due soon and Need your vote) are gone, and with them the plan's phase 4 retiring of them. Today's read carries no space-level buckets: a version that sorted whole spaces into three buckets (`PUT /api/today/bucket`, `bucket`, `raised`) was built and then taken out, because the buckets are to sort actions inside a project, not whole spaces.

Known gaps in what is built:

- An agent's request to delete something is not an ask row. Only requests to enter a space are.
- Faces, call counts and `here` are Today's read, so they change when Today reads again. Since #2014 that includes a nudge when someone comes, leaves or moves (`app:presence`, [architecture-navigation](../architecture/architecture-navigation.md), "Where people are"), but a card shows at most three faces and does not say who is on the call (#2008).
- Goals' steps have no owners (#1781), so they give no `due` rows.
- The Calendar copy of a done object still shows on Today (#1780).
- `hereCount`, `isHere` and `offStream` in `public/primary-nav.js` have no page user now that the cards carry no counts or marks (#1786).
- `doors` come in install order, not a space's own (#1815), and the week's `more` is not split by space (#1817).

## Checked

`tools/check-today.mjs` (the rules as pure cases; the route, the marks, Brief me, `read_today` and the manifest refusals on throwaway servers), `tools/check-prompts.mjs` (`brief@1`) and `tools/check-today-page.mjs` (the page). This page was written from `server/today.js`, `server/visits.js`, `server/today-rules.js`, `public/today.js`, `public/space.js`, `public/journey-layout.js` and the three module manifests on `cda0c715`, read as code. Phase 5 was written from the diff of #1792 (`efd8a309`), read as code. The week, `doors`, the page and the overview were updated on 2026-12-18 from `server/today.js`, `public/today.js` and `public/space.js` on `16ebe1eb`, read as code. The checks were not run for any of it, and Brief me was not tried against a real AI service.
