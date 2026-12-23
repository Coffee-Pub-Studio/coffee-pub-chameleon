# Project Dashboard Plan

**Audience:** Thomas, who decides what a person sees when they enter a project. Then server-development (the read for one
space, the "since you left" mark, the manifest's `ready` line and the checks), experience-design (the page in a project,
its row in the left column, the shared pieces and the Design System entry, the phone) and content-manager (the API, design
theme and user guide pages once each step lands). Module agents add their own `ready` line later.

**Status:** Decided by Thomas, 2026-12-21; nothing is built. Thomas's words the same day: "a project version of the 'today'
page, but not specific to the user, specific to the project. It would be the landing page and we'd call it 'dashboard'."
He answered eight open questions (decisions 4 to 11). Later that day he set how the page thinks: "For me it is what is the
state of now, what changed as I was last [here], and what do I need to do next ... It's not just about action. It's about
understanding." He described zones of awareness, "from specificity in context in the top zone to a broader understanding in
the middle zone and then the longer tail stuff in the third zone", and, after the zones page, chose arrangement 3: "Insights
across the top, then You and Project" (decisions 12 to 16). This replaces the earlier "For you on top" order and layout 2.
Drafted by product-planner, read as code only against `main`; no page was looked at live.

Added 2026-12-23, a proposal waiting for Thomas: "Proposed: what a project opens with", near the end. It would let a
template or an owner choose something other than decision 2's landing.

Here "project" is a space (the code name is `space`); a person reads the template's space word.

## What it is today

- **Today** ([plan-today](plan-today.md), built): the person's own page across every space, at the top of Home. One read,
  `GET /api/today` (`server/today.js`, rules in `server/today-rules.js`), drawn by `public/today.js`. It filters every row
  to the person (`forMe` in `server/today.js`). A kind takes part through the `today` block in its manifest's
  `refs.produces[]` (`on`, `due`, `answer`, `people`, `finished`; checked by `cleanToday` in `server/modules.js`). Goals,
  Project (`schedule`, with `people: "owners"`), To-do, Calendar, Polls and Itinerary (`travel`) have one.
- **The visits record** (`server/visits.js`, `DATA_DIR/visits.json`): per person, `home` (when they last left Home) and
  `spaces[<id>]` (when they last entered each space). `POST /api/today/seen` writes it; `markSpaceSeen` in `public/today.js`
  sends `{ space }` on entering (`public/space.js`). Today shows `visited` from it and counts a space's New from the later
  of the two marks. Nothing records when a person left a space.
- **The project overview** ([plan-home-vision](plan-home-vision.md), phase 6, #1811): `/?overview=<space id>`
  (`openOverview`, `paintOverview` in `public/space.js`; `overviewHtml` in `public/today.js`), drawn only from Today's read,
  so every list in it is the person's own. Decision 4 removes it.
- **The widget contract** ([plan-dashboard](plan-dashboard.md)): `surfaces.widget`, `GET /api/modules/widgets`, hosted by
  `public/dashboard.js`, unused on Home (#1812). Decision 11 removes it.
- **Inside a project** the left column ([plan-left-nav-cards](plan-left-nav-cards.md)) holds one cover card whose rows are
  the project's workspaces (plan-left-nav-layout decision 14).
- **Charts that exist:** `host.ui.burndown` (`public/sdk/host.js`, `.sdk-burndown` in `public/sdk/system.css`; used by
  Budget and Project) draws step lines over time with phase bands and a sentence that is also its accessible text;
  `.sdk-tally`, `.sdk-journey[data-thin]`, `.sdk-pace`, `.sdk-progress`.
- **Data per space that exists:** phases and pace (`phaseStatesOf`, `public/phases.js`), facts (`server/facts.js`, Budget),
  attention (`server/attention.js`), presence, finished times (a kind's `today.finished`), who a Project step is on
  (`owners`), changed counts per module with up to three names. **Not stored:** what holds what up ("blocked"), owners on
  Goals steps (#1781), assignees in To-do, a "ready to test" state, a "needs confirming or paying" state.

## Decisions

1. **It is called Dashboard** (Thomas, 2026-12-21). One per project.
2. **Entering a project lands on its Dashboard** (Thomas, 2026-12-21). This replaces, for a plain entry, "picking a project
   opens it where the person left off" (plan-left-nav-cards) and "the first tab opens first" (plan-settings-cleanup decision
   12).
3. **It has two jobs** (Thomas, 2026-12-21): what this person needs to know and do in this project, and the overall state
   of the project. "It's not just about action. It's about understanding."
4. **The Dashboard replaces the project overview** (Thomas, 2026-12-21). Home's links enter the project onto its Dashboard.
5. **A link to an object or a module goes straight to it** (Thomas, 2026-12-21), from Today, Home's module buttons or the
   bell, skipping the Dashboard.
6. **The head has a "Continue in <workspace>" button** (Thomas, 2026-12-21), when the person has a last workspace there.
7. **A person's own rows show in their own part only** (Thomas, 2026-12-21; asked as "under For you only"). In the zones
   page that part is the You card: the project's lists show everyone else's, so nothing repeats.
8. **Arranging: fixed for everyone now** (Thomas, 2026-12-21). Later the template picks the parts and their order, and
   owners and moderators may hide one for their project. No per-person arranging.
9. **Live: a small `data-changed` nudge** on the space's stream, and the Dashboard re-reads at most every 5 seconds
   (Thomas, 2026-12-21).
10. **"Dashboard" is a fixed word** (Thomas, 2026-12-21). A template cannot rename it.
11. **The unused widget surface is removed now** (Thomas, 2026-12-21, #1812).
12. **The page is built in three zones of awareness, arrangement 3** (Thomas, 2026-12-21). Zone 1, the glance: three
    insight cards across the top (where the project stands now; what changed since you left; what is next), then under them
    a **You** card and a **Project** card. Zone 2, broader understanding: schedule, who is working on what, budget, what is
    blocked, the project's story. Zone 3, the long tail: history, full lists, files, reference. The You card is
    action-oriented (the next step, what waits on the person, a small picture of their own work); the Project card is about
    understanding and carries a real data visualization (phase track, pace against plan, progress by area). Both are cards,
    not columns, and "they both need to be beautiful". This replaces "For you on top" and layout 2.
13. **No AI-written text in the first pass** (Thomas, 2026-12-21). Nothing is generated by itself, because it could cost
    money for text nobody reads. Every sentence on the page is made by rules from counts and stored fields. A "Summarise"
    button a person clicks may come later; it is not built now.
14. **"What changed" means since the person last left the project** (Thomas, 2026-12-21): from the moment they left to the
    moment they came back. Opening a module and coming back to the Dashboard does not reset it.
15. **The cards answer the questions Thomas asks on arrival** (Thomas, 2026-12-21): where are we, what changed, what do I
    do next, and what can I test. "The model would be similar for travel but not exactly the same." The table under "The
    questions" sets the two versions.
16. **The insight cards come from the project's module data**, so a module can give the software or travel version of
    "what is next" (Thomas, 2026-12-21, in the brief for this plan). The contract for it is the smallest one below.

## The questions the page answers

| Question | Card | A software project | A travel project |
|---|---|---|---|
| Where are we? | Insight 1, "Where it stands" | Phase 3 of 5, Build, behind by 4 days; 24 open, 8 in flight | Booking, 12 days to go; 9 of 14 plans booked |
| What changed? | Insight 2, "Since you left" | Mia finished 3 steps, added 2; 2 documents changed; 12 messages | Ana booked the hotel; 2 places added; Budget up 340 |
| What do I do next? | You card | Proofread the menu page, overdue by 2 days | Pay your share of the ferry, due Friday |
| What can I test? / What is next? | Insight 3, "Next" | 3 ready to test (Project steps in "Review") | 2 to confirm, 1 to pay (Itinerary plans) |

The project-wide answers sit in zone 1; the deeper "why" is zone 2. Insight 3 shows the `ready` rows when a module gives
them (the contract below), else the project's next dated objects and the next phase.

## The contract

### What the page shows, and in what order

Wider than a phone:

```
+--------------------------------------------------------------------------------+
| (mark) Linden Bakery                                 [Continue in Kitchen plan]|
| Build · Behind by 4 days · 3 here · Call live [Join]                           |
+--------------------------------------------------------------------------------+
| ZONE 1                                                                         |
| +------------------------+ +------------------------+ +------------------------+|
| | WHERE IT STANDS        | | SINCE YOU LEFT (Tue)   | | NEXT                   ||
| | Phase 3 of 5 · Build   | | 7 changes by 3 people  | | 3 ready to test        ||
| | Behind by 4 days       | | Project 5 · Docs 2     | | Phase 4 starts Mon     ||
| +------------------------+ +------------------------+ +------------------------+|
| +-------------------------------------+ +-------------------------------------+ |
| | YOU                                 | | PROJECT                              | |
| | NEXT Proofread menu · 2 days late   | | ===|====---  phase track             | |
| |   [Open]                            | | [pace: planned vs done, by week]     | |
| | (o) Vote: Opening date  Fri    >    | | Work: 24 open · 8 in flight · 31 done| |
| | (o) Mia asks to join           >    | | By area: Project ####-- Docs ###---  | |
| | Your week [7 small bars] 4 done     | |                                      | |
| +-------------------------------------+ +-------------------------------------+ |
+--------------------------------------------------------------------------------+
| ZONE 2  Coming up · Who is on what · Budget · Needs attention · Story          |
+--------------------------------------------------------------------------------+
| ZONE 3  Activity · All modules · Files · Reference                             |
+--------------------------------------------------------------------------------+
```

1. **The head** (unchanged): the project's mark and name on `--space-cover`, one status sentence (phase, pace, who is
   here, a live call with **Join**), and **Continue in <workspace>** (decision 6).
2. **Zone 1, the glance.**
   - **Where it stands:** the phase and pace in words ("Phase 3 of 5, Build. Behind by 4 days."), the work split in one
     line. Without phases: the work split and "N finished this week".
   - **Since you left:** the day and time of the mark ("Since Tuesday 16:40"), a total ("7 changes by 3 people"), then up
     to three lines by module, then "N messages". Others' changes only. First visit: "Your first time here." Nothing new:
     "Nothing changed since you left."
   - **Next:** the `ready` groups first ("3 ready to test", "2 to confirm"), each a link to its list; then the next dated
     object for anyone and the next phase's start. Nothing: "Nothing coming up."
   - **You** (job 1, decision 7): Today's rules on this project only: the next step (banner, one accent) and up to three
     rows that wait on the person (overdue, due, votes, asks for owners and moderators), then "N more"; under them "Your
     week", seven small bars of what the person finished each day with a count in words. Empty: "Nothing needs you here."
   - **Project** (job 2): the thin phase track (`.sdk-journey[data-thin]`), pace against plan as a chart (planned and done
     by week, through `host.ui.burndown`'s drawing), the work split (`.sdk-tally`), and progress by area (up to four
     areas, each a bar with "done of total"). Each chart has its words beside it.
3. **Zone 2, broader understanding.** **Coming up** (the next seven days of dated objects, by day); **Who is on what**
   (each person with open rows on them, a count and their first two titles; "Anyone" for rows on nobody); **Budget** (the
   facts bar, where Budget is on); **Needs attention** (everyone's late and due-this-week objects, minus the person's own,
   each with who it is on); **Story** (rule-made lines from phase dates and finishes: "Build started 12 December", "Design
   finished 3 days late"). "Blocked" joins Needs attention once something stores what holds what up; nothing is invented.
4. **Zone 3, the long tail.** **Activity** (the project's changes, newest first, paged); **All modules** (every module the
   person may read, as doors with a count badge); **Files** (recent Documents and Vault files); **Reference** (pinned
   Documents, when pinning exists; until then not drawn).

A part with nothing to say is not drawn, except the empty lines named above. States: **loading** with skeleton cards at
a fixed height; **error** with one line and **Retry** (the head and All modules still draw); **a new project**: the head,
the three insights with their empty lines, You's empty line, "Nothing here yet. Open a module to start." in the Project
card, and the doors; **many modules**: doors wrap, those with a count first.

### Since you left: the mark

- **Stored:** the visits record gains `left`: `{ "people": { "<user key>": { "home", "spaces", "left": { "<space id>": <ms> } } } }`.
  `spaces` stays the moment entered (Today's `visited`); `left` is the moment left. `forgetPerson` and `forgetSpace` drop it.
- **Written:** `POST /api/today/seen { "space": "<id>", "left": true }`, sent by `public/today.js` (beside `markSpaceSeen`)
  when the person leaves the project: enters another space, goes Home, signs out, or closes the tab or window (`pagehide`,
  with `keepalive`). Opening a workspace, a module or the Dashboard is not leaving; switching to another browser tab is not
  leaving (as Today's Home mark already treats it).
- **Read:** the Dashboard's `since` is `left[id]`. If the leave mark was lost (a crash, a phone that killed the page), so
  `left` is missing or older than the entry before this one, `since` is that earlier entry. The read does not move any mark,
  so `since` stays the same for the whole visit (decision 14). First visit: `since` is null.
- **Today:** Today's New for a space counts from the same `since` rule, so Home and the Dashboard agree (open question 2).

### Where its data comes from

One read: **`GET /api/spaces/:id/dashboard?tz=<zone>`**. 401 signed out; 403 for a guest; 404 for a space the person may
not enter. Activity is its own paged read, `GET /api/spaces/:id/dashboard/activity?before=<cursor>`, so the first read
stays small.

```
{ day, since,                                   // since: ISO or null (above)
  head:     { here, inCall, faces, last: { workspace } | null },
  insights: {
    stands:  { phases, work: { open, inFlight, done }, finished },
    changed: { total, people, messages, lines: [{ module, kind, added, changed, finished, by }] },
    next:    { ready: [{ module, kind, label, count, rows: [row] }], dated: row | null, phase: { name, starts } | null } },
  you:      { next: { why, text, row } | null, needs: [row], more, week: [{ day, finished }] },
  project:  { phases, pace: { from, to, planned: [[day, n]], done: [[day, n]], bands } | null,
              work: { open, inFlight, done }, areas: [{ module, kind, name, done, total }] },
  wide:     { coming: [entry], working: [{ person: { key, name } | "anyone", open, titles }],
              facts, factsAt, attention: [row & { who: [name] | "anyone" }], story: [{ day, text }] },
  tail:     { doors: [{ module, needs, late }], files: [ref] } }
```

- **The walk is Today's.** The builder lifts `server/today.js`'s walk into one function that takes a scope: one person
  across their spaces (Today) or one space for everyone (Dashboard). The rules (`server/today-rules.js`) run unchanged on
  the person's rows. The route is a mounted part beside `mountToday`. No module code runs.
- **Pace** (lean, recorded): `planned` counts objects whose due day (`end`, else `when`) is on or before each day; `done`
  counts those finished by then (`today.finished`); `bands` are the phases. Only kinds with `today.due` count. Null with
  fewer than three dated objects; the card then shows the work split alone.
- **Areas** (lean, recorded): an area is a module's kind with `summary.done`; the four with the most objects. Splitting by
  Goals goal or Project phase is later.
- **Who a row is on** comes from `today.people` where the kind names it, else "Anyone" (Today decision 6).

### The `ready` line: what a module adds (decisions 15 and 16)

The smallest contract: one optional key in the existing `today` block on a kind, read by the same walk.

```json
"today": { "due": true, "people": "owners", "finished": "doneOn",
           "ready": { "field": "status", "is": ["review"], "label": "Ready to test" } }
```

- `field` is a stored field; `is` the values that mean "waiting for someone to check, test, confirm or pay"; `label` the
  words for the group, which a template's module words may theme like any module word. `cleanToday` refuses a missing field,
  as for `people`.
- Ready rows are the project's, shown in Insight 3 and, when they are on the person (`people`), also as You rows, never
  both on one screen for the same person (decision 7: the You card wins).
- **First build:** core only, with no module's line, so Insight 3 shows the dated fallback. Each module's line is a small
  core pull request (a manifest's `refs` change) with a patch bump, done later by its module agent: Project (`schedule`) for
  "Ready to test" once it stores a review state; Itinerary (`travel`) for "To confirm" and "To pay" once it stores booked
  and paid states. Neither state is stored today.

### Who sees what

- **Member:** everything above, for each module on there that their role may read (`moduleCan` read). A module they cannot
  read gives no row, count, name, area or door. Hidden fields stay hidden (`hiddenFor`).
- **Moderator, owner, admin:** the same, plus ask rows (requests to enter) in the You card.
- **Guest:** no Dashboard; a guest enters as today.
- **Agent and set-up agent:** no page. A `read_dashboard` tool is later.
- Other people's work shows by title, state and who it is on, never its contents. Names show to anyone who may read that
  module there.

### Live

Decision 9: the space's stream gains `data-changed` with the module id only, sent when a module's data in that space is
written; the Dashboard reads again at most every 5 seconds after one, and when it comes into view or on the bell's
`notification` event. Here now follows presence. Rows and cards that change are redrawn in place, keyed, so focus stays.
`since` does not move while the person is in the project.

### In the left column and on Home

- **A Dashboard row** is the first row in the project's cover card, above the workspaces, with its own icon. It is not a
  workspace: it cannot be hidden, reordered or deleted. `aria-current="page"` while shown.
- **The cover card's head and its "needs you" line** open the Dashboard.
- **Home's cards:** Overview and More enter the project onto its Dashboard; a module button opens that module directly.
- **The overview goes** (decision 4): `/?overview=`, `openOverview`, `paintOverview`, `#overview` removed; `overviewHtml`'s
  parts move into the Dashboard's builders. No redirect.
- **The call column and the chat** stay as on every workspace; the Dashboard takes the canvas's place only.

### Arranging (decision 8)

First build: one fixed order. Later: a template picks which parts show and in what order from a fixed list, and owners and
moderators may hide a part for their project. Zone 1 stays whole.

### Phone

One column: the head (Continue full width), then zone 1 stacked: the three insights, then You, then Project; then zone 2's
parts; then zone 3's parts each folded to its heading and a count. How the three insights sit is open question 1. The
Project card's charts keep their words; the pace chart drops to its sentence below 360 px. Every target is 44 px. The
drawer's cover card lists Dashboard first.

### Keyboard and screen reader

- The page is one region named "<name> dashboard"; the name is its `h2`. Each zone is a `section` with an `h3` ("At a
  glance", "The wider picture", "Everything else"; the first visually hidden); each card or part an `h4`, each list a list,
  each row one link and one tab stop. Focus on entering goes to the name.
- Order: the head (Continue, Join), the three insights left to right, You, Project, then zones 2 and 3 top to bottom.
- Charts are `aria-hidden` with their sentence beside them (the burndown's own words; "Your week: 4 finished, most on
  Tuesday"; "By area: Project 12 of 20 done ..."). Status is words and a shape, never colour alone.
- One polite live region says only "N need you" when the You count changes, and "New changes" when Since you left grows.
  Reduced motion: nothing animates.

### Names and words

- "Dashboard" is a plain word, `dashboard` in code where it names this page; not a Name or a level, not renameable
  (decision 10). Card titles are fixed words: "Where it stands", "Since you left", "Next", "You", and the template's space
  word for the Project card (a project shows "Project"; a trip shows "Trip"). The `ready` labels come from the manifest.
- Code names: the route under `/api/spaces/:id/`, `public/space-dashboard.js`, `server/space-dashboard.js`,
  `tools/check-space-dashboard.mjs`. `public/dashboard.js` (Who is around, `openRef`) keeps its name.
- Never room, table, stage, pane, tenant or item. The Project module keeps its own name; the Project card is the space's.

### Colours, tokens and the Design System

- **No new colours.** The head uses `--space-cover` and `--space-tone` (plan-left-nav-cards step 2); status uses the
  status tokens and shapes; one accent for You's next step; charts use the accent and the phase colours as
  `.sdk-burndown` does.
- **Used as they are:** `.sdk-banner`, `.sdk-row`, `.sdk-list-group`, `.sdk-badge`, `.sdk-tally`, `.sdk-journey[data-thin]`,
  `.sdk-pace`, `.sdk-progress`, `.sdk-burndown`, `.sdk-avatar-stack`, `.sdk-skel`, `.sdk-empty-line`, `.sdk-card-icon`.
- **New drawn pieces, added once to `public/sdk/system.css`:** `.sdk-insight` (a small card: title, one large line, up to
  three short lines, one link; states empty and loading); `.sdk-dash-card` (the You and Project cards' frame, with a head
  and a body; the Project variant holds charts); `.sdk-week-bars` (seven small bars with day letters, for "Your week");
  `.sdk-area-bars` (labelled done-of-total bars); `.sdk-door` (the module door, moved from Home's `.space-choice-doors`);
  `.sdk-dash` (the page grid: head, zone 1's three-up row and two-up row, zones 2 and 3, one column on a phone). If
  `host.ui.burndown`'s drawing lives only behind the module API, it is lifted once into a function the page and the SDK
  both import.
- **Design System, same pull request as each piece** (`CLAUDE.md`, 2026-12-21): a Dashboard entry in the Layout group of
  `public/design-system/` showing the page light and dark, each insight full and empty, You full and empty, the Project
  card with and without phases, 1, 6 and 15 modules, a new project and the phone; each new piece in its family's entry; a
  short "The Dashboard" section in `documentation/designsystem/design-theme.md`. The zones page Thomas looked at is not the
  design system; arrangement 3 is built into it as it is built into the product.

## Reuse check

| Piece | What core has | Which of the three | Why |
|---|---|---|---|
| Reading a project's objects | Today's walk, `moduleData.memo`, `moduleCan`, `hiddenFor` | (2) extend once: the walk takes a scope | One walk for Today and the Dashboard |
| The You card | `server/today-rules.js` (`pickNext`), `forMe` | (1) use it on this space's rows | Same answer as Today |
| Since you left | the visits record, `POST /api/today/seen`, `markSpaceSeen` | (2) extend once: a `left` mark | Today's New gains the same rule |
| "Ready" in Insight 3 | the manifest's `today` block, `cleanToday` | (2) extend once: an optional `ready` key | Any module can give it; no module code runs |
| Pace chart | `host.ui.burndown`, `.sdk-burndown` | (1) use it, lifting its drawing once if needed | Budget and Project already use it |
| Phase, work, budget, finished | `phaseStatesOf`, `.sdk-journey`, `.sdk-tally`, facts | (1) use them | Already per space |
| Insight, dash card, week bars, area bars | nothing | new shared pieces in `system.css` | Home's cards could use the insight and area bars later |
| The overview's drawing | `overviewHtml`, `paintPhase`, `paintWork`, `paintMoney` | (2) move into the Dashboard's builders; the overview goes | One drawing |
| Module widgets | `surfaces.widget` (#1812) | not used; removed (decision 11) | Never told one space |
| Module doors | Home's card buttons | (2) move the look into `.sdk-door` | Home and the Dashboard |
| Opening a row | `openRef`, `openInSpace` | (1) use them | As Today |
| Live | the space stream (`public/space-live.js`) | (2) extend once: `data-changed` | Today and modules could use it |

## Left to build, in order

The build kind is Thomas's to name. Each step that changes a drawn piece updates the Design System in the same pull request.

1. **Remove the unused widget surface** (#1812; server-development then experience-design, size S, Sonnet). Needs nothing
   else; can go first.
2. **The read and the mark** (server-development, size L, Opus: permissions). Lift Today's walk to take a scope;
   `GET /api/spaces/:id/dashboard` with zones 1 and 2 and the doors; the `left` mark and the `since` rule; pace, areas,
   working and story by rule; `tools/check-space-dashboard.mjs`. `check-today` stays green.
3. **The `ready` key** (server-development, size S, Sonnet). `cleanToday` accepts and checks it; the walk groups ready rows.
   No module line yet.
4. **The shared pieces and the Design System entry** (experience-design, size M, Opus: drawn pieces and charts).
   `.sdk-insight`, `.sdk-dash-card`, `.sdk-week-bars`, `.sdk-area-bars`, `.sdk-door`, `.sdk-dash`, the burndown lift if
   needed; drawn on the Design System page only.
5. **The page in a project and the landing** (experience-design, size L, Opus: layout). The Dashboard in the canvas's
   place; entering lands on it; Continue; the Dashboard row; Home's links; the overview removed; the leave mark sent.
   Needs plan-left-nav-cards step 3 for the row.
6. **Zone 3 and Activity** (server-development size S, then experience-design size S, Sonnet). The paged activity read,
   files, the folded parts.
7. **Live** (server-development size S, then experience-design size S, Sonnet). `data-changed` and the re-read.
8. **The phone** (experience-design, size M, Opus: layout).
9. **Later:** each module's `ready` line (module agents: Project, Itinerary); template-chosen parts and per-project hiding
   (decision 8); "Blocked" once stored; Reference once pinning exists; a "Summarise" click (decision 13); `read_dashboard`.

content-manager documents each step after it lands: `documentation/api/` for the routes and the `ready` key,
`design-theme.md`, and `userguide-spaces.md`.

## Verify

- Step 2 checked by a tool: since comes from `left`, falls back to the earlier entry when `left` is lost, is null on a first
  visit and does not move on a second read; others' changes only; a module the role cannot read gives no row, count, area
  or door; a hidden field stays hidden; a guest is 403; a space the person may not enter is 404 with no name; the person's
  own rows are in `you` and not in `attention` or `working`; pace and areas match a seeded project; `check-today` unchanged.
- Step 3 checked by a tool: a bad `ready` field is refused; ready rows group with their label.
- Steps 4 to 8 seen live in headless Chromium on a throwaway server with demo spaces, at 1920, 1280, 1000 and 390 px,
  light and dark: entering lands on the Dashboard; opening a module and coming back keeps Since you left; leaving for Home
  and coming back moves it; Continue opens the last workspace; a deep link opens its module; 0, 1, 6 and 15 modules; every
  empty line; keyboard order as written; nothing clipped.
- Live with two browsers as two people: one finishes a task; the other's Dashboard changes within about 5 seconds.
- Not checkable here: "Call live" and Join (need a real LiveKit call); whether a closed tab's leave mark arrives on a real
  phone; a real screen reader; and whether the cards are beautiful and balanced, which only Thomas can tell.

## Proposed: what a project opens with (2026-12-23)

**Status:** a proposal by product-planner for Thomas. Nothing here is built, and nothing is decided except his direction
below. Read as code only.

**Thomas's direction** (2026-12-23). He asked "Did we lose the ability to default to a space like conference?" and then
said "I think this needs to be driven by the template or an option". Everything else in this section is a suggestion.

**In short.** The template says whether its projects open on the Dashboard or on their first workspace. An owner can
change that for one project, in Configuration, Basics. A template that says nothing opens on the Dashboard, as now. If
Thomas agrees, decision 2 becomes the default instead of a rule for every project.

### What it is today

- **Yes, it was lost.** `enterSpace()` (`public/space.js`) calls `showDashboard()` on every plain entry by a member. The
  workspace the visit would have opened on waits behind it.
- **The order of the tabs still names a first workspace.** `firstVisitFor()` (`server/index.js`) answers the first tab in
  the person's bar, and `firstVisitLayout()` (`public/opens-with.js`) puts the person's remembered tab ahead of it. Neither
  decides what a member sees on entering any more. Guests still open on it.
- **Three bundled templates list the Conference first:** `games`, `mentoring` and `social`. All three also join the call on
  entry (`call.joinOnEntry`), so today a person joins the call while looking at the Dashboard.
- **"Remember the last tab I used" no longer does what it says.** With it on, a person still lands on the Dashboard, and
  their last tab is only offered as **Continue in <workspace>**.
- **An earlier choice of this kind was removed.** [plan-settings-cleanup](plan-settings-cleanup.md) decision 12 dropped
  "Opens first" and the stored `defaultLayout`: "first position opens first." This proposal keeps that: it chooses between
  the Dashboard and the first workspace, and the order of the tabs still says which workspace is first.

### What is stored

| Where | Key | Values | Absent means |
|---|---|---|---|
| A template, top level | `opensOn` | `"dashboard"` or `"workspace"` | `dashboard` |
| A space's record | `opensOn` | the same | the template's, read live |
| A person's last tab (`layouts.json`, `last.<user key>`) | `dashboard` | `true` | their last place was a workspace |

- **No migration.** The product is not released. A missing key reads as the table says.
- **Live, not copied.** It follows the template as `call.joinOnEntry` does (`lookOf` in `server/store.js`): a project with
  no choice of its own changes when its template changes.
- **Not inside the template's `workspace`.** `workspaceFingerprint` hashes that whole object, so a new key there would tell
  every existing project that its tabs are behind its template.
- **A new name.** `opensWith` and `defaultLayout` are retired keys that several checks assert are gone. `opensOn` avoids
  both, and "Open on" is already how Calendar and Goals name the same kind of choice.

### The contract

**Server.**

- `problemsOf` and `cleanTemplate` (`server/templates.js`) accept `opensOn`. A bad value is refused with: `"opensOn" must
  be "dashboard" or "workspace".`
- `PATCH /api/spaces/:id { opensOn: "dashboard" | "workspace" | null }`: an owner and the admin only; `null` goes back to
  the template's. Anything else is 400 with the same sentence. It is not in `MODERATOR_SPACE_FIELDS`, so a moderator gets
  the usual 403. The Lobby and an aside take none.
- `lookOf()` answers the value in force, and `GET /api/spaces/:id/look` carries it as `opensOn`, beside `call`.
- `firstVisit`, in `GET /api/spaces/:id/layouts` and `GET /api/modules/for-space`, gains `opensOn` for a signed-in person.
  It is `dashboard` when the project says `workspace` but this person can open none. A guest's answer has no `opensOn`.
- `PUT /api/spaces/:id/last-layout` also takes `{ dashboard: true }`, under the same rules (409 while remembering is off).
  It keeps the stored `layout`, so **Continue in <workspace>** still has one. Sending a `layout` clears it.
  `GET .../layouts` answers `lastDashboard: true` beside `last`.

**Page.** One pure function in `public/opens-with.js` decides, and `enterSpace()` asks it. The first line that applies wins:

1. A link to a module or an object: straight to it (decision 5). The project's choice and the remembered tab are skipped.
2. A link that names the Dashboard, such as Home's Dashboard link and More (decision 4): the Dashboard.
3. A guest, or an aside: as today. A guest gets the first shared workspace shown, else the call and the chat.
4. The person's own last place, while their "Remember the last tab I used" is on and it can still be opened (question 1).
5. The project's `opensOn`: the Dashboard, or the first tab in the person's bar.
6. No workspace to open, or the layouts could not be read: the Dashboard.

- **What counts as remembered.** Only a person's own pick: a workspace, the Dashboard row or the cover card's head. Landing
  somewhere by itself is never written.
- **A reload is an entry**, as now, so it follows the same list.
- **Going back to a project one is already in** is not an entry. The cover card's head still opens the Dashboard.
- **The Dashboard stays the first row** in the project's list whatever this says, and cannot be hidden ("In the left
  column", above). A project that opens on the Conference is one press from it. "Since you left" is marked on entering, so
  it is right whenever the Dashboard is opened.
- **Joining the call on entry** is a separate setting and does not change. Opening on the Conference does not join the call.

**Phone.** The same choice applies. When it is a workspace, the phone shows that workspace's module, or the call's view for
the Conference, and not the chat it would otherwise start on. The Dashboard stays first in the drawer.

**Agents.** No change: an agent and a set-up agent have no page. An agent may not set `opensOn`.

### The words a person reads

| Where | Words |
|---|---|
| Configuration, Basics, About, under Template: the label | Opens on |
| Its choices | Same as the template / Dashboard / First workspace |
| Its hint | What people see first when they enter. |
| Under it, while it is Same as the template | Now: Dashboard. (or) Now: first workspace, Conference. |
| Its More | A link to something in this project still goes straight to it. The first workspace is the first pinned one in Layout. People who remember their last tab go back to that instead. |
| Template editor, Default Workspace page, above Tabs | Opens on: Dashboard / First workspace, with the same hint |
| Layout's More and the template's Tabs More, in place of "The first one opens first" | The first one is the first workspace. |

"project" is the template's space word. "Remember the last tab I used" keeps its label. The last sentence of More is true
only under the lean on question 1.

### Reuse check

| Piece | What core has | Which of the three | Why |
|---|---|---|---|
| A template value a space may override, read live | `call` in `lookOf`, "Same as the template" and "Now: ..." in `public/space-setup.js` | (1) use the pattern | Same behaviour, same words |
| The field itself | the form standard's select (`.sdk-field`), `hintHtml`, `moreHtml`, Save's draft | (1) use them | No new control is drawn |
| Which workspace is first | `firstVisitFor`, the bar's order | (1) use it | Decision 12 of plan-settings-cleanup |
| Which place opens | `firstVisitLayout` in `public/opens-with.js` | (2) extend once | One rule, tested without a page |
| The remembered place | `setLast`, `PUT .../last-layout`, the switch in `public/tab-row.js` | (2) extend once | The Dashboard becomes a place to remember |
| A link that skips the choice | `landOnModule` in `public/space.js` | (2) extend once | The Dashboard link needs the same |

Nothing is built in a module. Nothing new is drawn, so the Design System pages do not change; the pull request says so.

### Checks to change

- `check-templates`, `check-template-seed`: `opensOn` accepted, refused when wrong, absent reads as the Dashboard; it does
  not make a project's tabs read as behind.
- `check-template-switch`: a project with no choice follows its new template; one with its own keeps it.
- `check-access`: an owner may set it; a moderator, a member, a guest and an agent may not.
- `check-layouts`, `check-layout-tabs`: exact `firstVisit` answers gain `opensOn`; a guest's do not.
- `check-last-layout`: `{ dashboard: true }` is kept beside the last workspace, and is refused while remembering is off.
- `check-canvas`, `check-restore-layout`: every line of the order above. `check-restore-layout` asserts today that every
  entry lands on the Dashboard; it gains a project that opens on the Conference and a person who remembers.
- `check-setup-tabs`, `check-template-pages-b`, `check-forms`: the new field, its words and lengths.
- `check-today-page`: Home's Dashboard link and More reach the Dashboard in a project that opens on a workspace.
- `tools/template-versions.json`: a version bump for each template that gains the key.

### Left to build, in order

1. **The value and its rules** (server-development, size S, Sonnet). The template key, the space key, `PATCH`, the look,
   `firstVisit.opensOn`, and the bundled templates' own choice (question 4). Nothing a person sees changes yet.
2. **Remembering the Dashboard** (server-development, size S, Sonnet). `last.dashboard`, the route and `lastDashboard`.
   Not needed if Thomas answers no to question 1.
3. **Entering follows it** (experience-design, size M, Opus: layout and the phone). The one function, `enterSpace()`, the
   Dashboard link's own way in, and the phone's view.
4. **The two fields** (experience-design, size S, Sonnet). Basics in Configuration, the template's Default Workspace page, and the
   words in the table.

Steps 3 and 4 should land together, so an owner can change what step 3 starts doing. content-manager then updates
`api-modules.md`, `architecture-canvas.md`, `architecture-environments.md` and the user guide.

**Verify.** Steps 1 and 2 are checked by a tool. Steps 3 and 4 are seen live in headless Chromium at 1280 and 390 px: a
project that opens each way, with remembering on and off, by a link to an object, as a guest, after a reload, and with no
workspace to open. Not checkable here: landing on the Conference while a real LiveKit call joins on entry.

### Open questions on this proposal

1. **Does a person's own remembered tab win over the project's choice?** Lean: yes. The switch is off by default, so only
   someone who asked for it is affected, and today it does not do what it says. The Dashboard counts as a place to
   remember. The cost: those people do not land on the Dashboard unless they were last on it, which narrows decision 2.
   The other way, the project's choice always wins and the switch only decides which workspace **Continue** names.
2. **Is the choice "Dashboard or the first workspace", or "Dashboard or any workspace by name"?** Lean: the first workspace.
   The order already says which that is, and a named one brings back the "Opens first" Thomas removed on 2026-12-11. The
   cost: to open on the Conference, an owner puts the Conference first in Layout.
3. **Is the option set per project, or by each person for themselves?** Lean: per project, set by an owner. A person already
   has their own switch, so a second personal setting would overlap with it.
4. **What do the existing templates choose?** Lean: `games`, `mentoring` and `social` open on their first workspace, because
   the Conference is first there and they join the call on entry. `project`, `travel`, `learning` and `school` open on the
   Dashboard. Existing projects follow their template at once.
5. **May a moderator change it?** Lean: no, an owner only, since it sits in Basics, which a moderator does not have. A
   moderator can already reorder the tabs, so they do decide which workspace is first.

Questions 1 and 2 shape what is stored, so they are needed before step 1. Question 4 is needed before step 1 finishes.
Questions 3 and 5 can go on the lean.

## Open questions

1. **Phone: the three insights as a swipeable row or a stack?** Lean: a stack of three short cards, because a swipe hides
   two of the three answers the glance exists for.
2. **Should Today's New for a space count from the same "since you left" mark?** Lean: yes, so Home and the Dashboard never
   disagree about what is new.
3. **Is going idle leaving?** A person who leaves the project open overnight and comes back sees nothing as changed.
   Lean: no idle rule in the first build; add one (for example two hours hidden) only if it is missed.
4. **Who writes the "ready" words: the module's manifest, or the template?** Lean: the manifest's `label`, themed by the
   template's module words where it has them; no new template field.
5. **Zone 3's parts folded or open on a wide screen?** Lean: open on a wide screen, folded on a phone.
6. **Does "Story" earn its place in the first build?** Lean: yes, with three rules only (phase started, phase finished
   early or late, the project's first and latest finish); more later.

Decided, not open: the arrangement (decision 12), no AI text (13), what "since" means (14), the questions (15), module-fed
insights (16), and decisions 1 to 11. None of the open questions blocks steps 1 to 4; question 2 is needed before step 2
finishes, and question 1 before step 8.
