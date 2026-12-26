# Dashboard API

**Audience:** a developer changing a project's Dashboard (`server/space-dashboard.js`, `public/space-dashboard.js`, `public/space-dashboard-pieces.js`), and a module author who wants a kind of object to show on it.

The Dashboard is a project's landing page: a project version of Today that is the same for everyone who reads it, drawn from what that person may read. It answers three questions: what is the state of the project now, what changed since the person was last there, and what do they need to do next. The plan is [plan-project-dashboard](../plans/plan-project-dashboard.md), steps 1 to 8. What a person sees is in [The Dashboard](../userguides/userguide-dashboard.md). The shared read it stands on is in [architecture-walk](../architecture/architecture-walk.md).

Every error is `{ "error": "<sentence>" }`. Nothing on the page is written by an AI: every count and sentence comes from a rule.

## `GET /api/spaces/:id/dashboard?tz=<IANA zone>`

For a signed-in person who may enter the space. The answer is never cached (`Cache-Control: no-store`). Reading it moves no mark.

`tz` is the person's time zone, such as `Europe/Lisbon`; left out, the server's zone is used.

```json
{ "day": "2026-12-23", "since": "2026-12-21T17:40:00.000Z",
  "head": { }, "insights": { }, "you": { }, "project": { }, "wide": { }, "tail": { } }
```

| Field | What it holds |
|---|---|
| `day` | The person's today, `YYYY-MM-DD`, in `tz`. |
| `since` | When the person last left this space (ISO), or `null` on a first visit. It comes from the visits record ([api-today](api-today.md), `POST /api/today/seen`). It is the same for the whole visit. |
| `head` | `{ here, inCall, faces: [{ key, name, onCall }], last }`: the others here now and on the call (never the person, never a guest's face). `faces` holds up to five, the people on the call first; `onCall` says who is, and `last`, `{ workspace }` the person's last workspace here while it can still be opened, else `null`. |
| `insights` | `{ stands, changed, next }`, below. |
| `you` | Today's rules on this space only: `{ next: { why, text, row } or null, needs: [row], more, week: [{ day, finished }] }`. `needs` holds up to three rows that wait on the person (overdue, due today, answers, and for owners and the admin, asks to enter) and `more` is the rest. `week` is the seven days to today, oldest first, with how many objects the person finished each day. |
| `project` | `{ phases, pace, work, areas }`, below. |
| `wide` | `{ coming, working, facts, factsAt, attention, story }`, below. |
| `tail` | `{ doors: [{ module, name, icon, needs, late }], files: [...] }`, below. |

A row is Today's row (`{ title, why, when, end, allDay, days, space, module, kind, ref, ask? }`; see [api-today](api-today.md), "A row").

### `insights`

- `stands`: `{ phases, work: { open, inFlight, done }, finished }`. The phases are Today's `phases`; `finished` is how many objects anyone finished today or in the six days before.
- `changed`: what others did after `since` (never the person's own). `{ total, people, messages, lines }`: `total` objects made or changed, `people` how many people did it, `messages` Chat messages, and one line a kind, most first: `{ module, kind, added, changed, finished, by }` with up to three names in `by`. All zero and `[]` when `since` is `null`.
- `next`: `{ ready, dated, phase }`. `ready` is a group for each kind whose manifest gives a `today.ready` line: `{ module, kind, label, count, rows }`, the objects not done whose stored field holds one of the line's values, `count` all of them and up to five `rows`. `dated` is the next dated object for anyone (an event on, or work due, today or later) or `null`. `phase` is `{ name, starts }` for the next phase, or `null`.

### `project`

- `pace`: `{ from, to, planned: [[day, n]], done: [[day, n]], bands }`, or `null` with fewer than three dated objects. `planned` counts the objects of kinds with `today.due` due on or before each day, weekly from `from`; `done` counts those finished by then, up to today. `bands` are the phases in `host.ui.burndown`'s shape.
- `areas`: up to four `{ module, kind, name, done, total }`, each a module's kind that has a `summary.done`, the most objects first.

### `wide`

- `coming`: the next seven days by day, as Today's `week`, for everyone's events and work due, with the person's own left out.
- `working`: `[{ person: { key, name } or "anyone", open, titles }]`: open work by whom it is on (the kind's `today.people`), the most first, `"anyone"` last, up to two titles each. Never the person.
- `facts`, `factsAt`: the fact chips, as Today's space rows.
- `attention`: everyone's late and due-this-week work, the person's own left out, overdue first. Each row also has `who` (`[name]` or `"anyone"`). At most 50.
- `story`: `[{ day, text }]`, newest first, at most 10, by three rules: a phase started, a phase's work finished early, on time or late against its end, and the space's first and latest finished object.

"The person's own" means a row in `you`, or work that names them. It is in `you` and never in `coming`, `working` or `attention`.

### `tail`

- `doors`: the modules on in the space that the person may read, in module order. `needs` is their rows in `you` and `late` is everyone's overdue work there.
- `files`: the space's five newest files (a library's, the Vault's) the person may see, newest first: `{ title, module, kind, ref, by, mine, at, what, icon, subtitle }`.

## `GET /api/spaces/:id/dashboard/activity?before=<cursor>`

The space's changes, newest first, 20 a page, for the Activity fold. `{ rows, next }`:

- `rows`: `[{ title, module, kind, ref, by, mine, at, what }]`. `by` is a name or `""`, `at` an ISO time and `what` is `added` or `changed`.
- `next`: the cursor to send as `before` for the next page, `null` at the end.

The same gate and reading rules apply: a module the role cannot read gives no row, and a field kept from the person is never a title. Chat messages are not rows.

## Who sees what

Only a space the person may enter. In it, only the modules on there that the person's role there may read, so a module they cannot read gives no row, count, area or door. A stored field kept from the person is never read: who an object is on, when it finished. Others' work shows by title, state and who it is on, never its contents. Someone who may enter a space without being in it (a space open to every account) reads no module there.

## Errors

| Status | Error | When |
|---|---|---|
| 400 | `tz is a time zone, such as Europe/Lisbon.` | A bad `tz`. |
| 400 | `before is the cursor an earlier page gave.` | A bad `before` on Activity. |
| 401 | `sign in first` or `The access key has no Dashboard. Sign in to see one.` | Signed out, or the access key. |
| 403 | `<Guests> have no Dashboard.` | A guest or an agent. |
| 404 | `There is no such <space>.` | A space the person may not enter, with no name. |

## Who is here, and how the page stays current

`head` is a snapshot at the time of the read. The page then takes who is here and on the call from the people the space page already follows through the space's live stream ([architecture-navigation](../architecture/architecture-navigation.md), "Where people are"), so the faces change as people come and go without another read (`followPeople` in `public/space-dashboard.js`). Everything else arrives through the modules' event stream (`GET /api/modules/stream`): when a module's data in the space changes, the page waits 1.5 seconds for more, then reads again, and never more often than every 5 seconds (`public/space-dashboard-live.js`). It redraws in place; the Activity fold keeps the pages already shown and offers **Refresh** for the new changes.

## What a module gives it

Nothing is registered with the Dashboard. A kind takes part through its manifest: `summary`, `summary.done`, `dated` and the `today` block (`on`, `due`, `answer`, `people`, `finished`, and `ready`), in [api-today](api-today.md), "The manifest's `today` block". The server reads the objects when the page asks. See [architecture-walk](../architecture/architecture-walk.md).

## Checked

`tools/check-space-dashboard.mjs`, `tools/check-space-dashboard-activity.mjs` and `tools/check-space-dashboard-live.mjs`. This page was written from `server/space-dashboard.js` and `public/space-dashboard.js` on `90a875cf`, read as code. The checks were not run for it.
