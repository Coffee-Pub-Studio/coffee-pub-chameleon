# Project Dashboard Plan

**Audience:** Thomas, who decides what a person sees when they enter a project. Then server-development (the read for one
space, its rules and its check), experience-design (the page in a project, its row in the left column, the shared pieces and
the Design System entry, the phone) and content-manager (the API, design theme and user guide pages once each step lands).
Module agents only tune what their own module gives, later.

**Status:** Decided by Thomas, 2026-12-21; waiting for the design page review. Nothing is built. Thomas's words the same
day: "a project version of the 'today' page, but not specific to the user, specific to the project. It would be the landing
page and we'd call it 'dashboard'." And later: "so when entered a project space, I'd get that page. It needs to answer
similar question as today for the user, but with a project scope, and while we should call out things the user needs to know
and do, we also need to make them aware of the overall state of the project." He then answered the eight open questions
(decisions 4 to 11). No question is open. Drafted by product-planner, read as code only against `main` at `5c35b2bb`; no
page was looked at live.

Here "project" is a space (the code name is `space`); a person reads the template's space word.

## What it is today

- **Today** ([plan-today](plan-today.md), built): the person's own page across every space, at the top of Home. One read,
  `GET /api/today` (`server/today.js`, rules in `server/today-rules.js`), drawn by `public/today.js`. It filters every row
  to the person (`forMe` in `server/today.js`: the people a row names, else everyone who may write in that module).
- **The project overview** ([plan-home-vision](plan-home-vision.md), phase 6, first cut, #1811): a page at
  `/?overview=<space id>` shown in Home's place, reached from a Home card's **Overview** link and its **More** button
  (`openOverview`, `paintOverview` in `public/space.js`; the `#overview` section in `public/space.html`; its lists from
  `overviewHtml` in `public/today.js`). It shows the name and the card's sentence, **Enter**, the phase and pace with the
  thin track, the work bar and the Budget bar, Needs you (with `.sdk-tally`), This week, New since by module (counts), Here
  now and every module button. It is drawn only from `GET /api/today`, so every list in it is the person's own, not the
  project's. It sits outside the project: a person sees it before entering. There is no "Overview" row in the left column
  or in a project.
- **The widget contract** ([plan-dashboard](plan-dashboard.md)): `surfaces.widget` in a manifest, `GET /api/modules/widgets`
  (`server/index.js`), hosted by `public/dashboard.js`. A widget must have the `environment` scope (`server/modules.js`)
  and reads across all of a person's spaces; it is never told one space. Calendar, To-do and Polls declare one, but Home no
  longer draws them (plan-home-vision decision 9), and #1812 is open to remove the unused surface. `public/dashboard.js`
  still serves Who is around and opening a pointer (`openRef`).
- **Inside a project** the left column ([plan-left-nav-cards](plan-left-nav-cards.md), being built) holds one cover card
  whose rows are the project's **workspaces**, not modules (plan-left-nav-layout decision 14: no module rows). The first
  tab in the bar opens first, or the person's last workspace (plan-settings-cleanup decision 12, plan-shared-workspaces
  decision 20). Workspaces are module workspaces (`surfaces.workspace`), Conference (a built-in module in
  `server/builtin-modules.js`) and shared ones.
- **Data that exists per space:** phases and pace (`phaseStatesOf`, `public/phases.js`), facts (`server/facts.js`, for
  Budget's bar), attention (`server/attention.js`), who is here and in the call (presence), the visits record with the last
  time the person entered each space (`server/visits.js`), finished this week (`finished` in Today's read), and changed
  counts per module with up to three names. Not existing: what a thing holds up ("blocked"), owners on Goals steps (#1781),
  assignees in To-do.

## Decisions

1. **It is called Dashboard** (Thomas, 2026-12-21). One per project.
2. **Entering a project lands on its Dashboard** (Thomas, 2026-12-21, "when entered a project space, I'd get that page").
   This replaces, for a plain entry, Model 6's "picking a project opens it where the person left off" (kept in
   plan-left-nav-cards) and "the first tab opens first" (plan-settings-cleanup decision 12). A deep link is decision 5.
3. **It has two jobs** (Thomas, 2026-12-21): call out what this person needs to know and do in this project (the same
   needs-you logic as Today and the cover card), and make them aware of the overall state of the project, not only their
   own work.
4. **The Dashboard replaces the project overview** (Thomas, 2026-12-21). The overview goes and Home's links enter the
   project onto its Dashboard. One thing, not two; the cost is no look at a project without entering it.
5. **A link to an object or a module goes straight to it** (Thomas, 2026-12-21): from Today, Home's module buttons or the
   bell, it skips the Dashboard, because the person asked for that thing.
6. **The head has a "Continue in <workspace>" button** (Thomas, 2026-12-21), when the person has a last workspace there.
7. **A person's own rows show under "For you" only** (Thomas, 2026-12-21). The project's lists show everyone else's, so
   nothing repeats.
8. **Arranging: fixed for everyone now** (Thomas, 2026-12-21). Later the template picks the parts and their order, and
   owners and moderators may hide one for their project. No per-person arranging.
9. **Live: a small `data-changed` nudge** on the space's stream, and the Dashboard re-reads at most every 5 seconds
   (Thomas, 2026-12-21).
10. **"Dashboard" is a fixed word** (Thomas, 2026-12-21). A template cannot rename it; only `space`, `home` and `member`
    change today.
11. **The unused widget surface is removed now** (Thomas, 2026-12-21, #1812). If modules want to draw their own part later,
    a project-scoped one is planned then.

## The contract

### What the page shows, and in what order

The rule that keeps the two jobs apart: **"For you" is short and always on top; the project's state is the body.** For you
shows at most one next step and three rows, then "N more". It never repeats a row the project part shows: a row of the
person's appears under For you only, and the project's lists leave it out. With nothing for the person, For you is one line,
so the project's state is never pushed down.

First screen, wider than a phone (proposed order):

```
+--------------------------------------------------------------------------+
| (mark) Linden Bakery                       [Continue in Kitchen plan]  |
| Build · Behind by 4 days · 3 here · Call live [Join]                     |
+--------------------------------------------------------------------------+
| FOR YOU                                                                  |
| NEXT  Proofread the menu page · Overdue by 2 days            [Open]     |
| (o) Vote: Opening date               closes Friday               >      |
| (o) Mia asks to join                 (owners only)               >      |
+------------------------------------+-------------------------------------+
| WHERE IT STANDS                    | CHANGED SINCE TUESDAY               |
| Phase 3 of 5, Build  ===|====---   | Project: Mia finished 3, added 2    |
| Work: 24 open · 8 in flight · 31   | Documents: 2 changed · Sam           |
|   done  [tally]                    | Chat: 12 messages                    |
| Budget: 4,092 of 6,500  [bar]      |                                     |
| 5 finished this week               | HERE NOW                            |
+------------------------------------+ (faces) Mia, Sam, Ana                |
| NEEDS ATTENTION  6                 |                                     |
| Late  Order tiles      Sam   >     | COMING UP                           |
| Late  Sign lease       Anyone >    | Thu  Weekly check-in  9:30          |
| Due Fri  Paint sample  Mia   >     | Sat  Delivery                       |
+------------------------------------+-------------------------------------+
| MODULES                                                                  |
| [Project 2 late] [Documents] [Budget] [Calendar] [Chat] [To-do 1] ...    |
+--------------------------------------------------------------------------+
```

1. **The head.** The project's mark and name on its colour (`--space-cover`, from plan-left-nav-cards), the project's one
   status sentence (phase, pace, who is here, a live call with **Join**), and **Continue in <workspace>** when the person
   has a last workspace there (picking up where they left off, decision 2 kept one click away; decision 6).
2. **For you** (job 1). Today's rules run on this project only: the next step (banner) and up to three rows (overdue,
   due, votes, asks for owners and moderators), then "N more". Empty: "Nothing needs you here."
3. **Where it stands** (job 2). Phase and pace with the thin track (or the in-flight line for a project in rounds, when
   built); the work split open, in flight and done (`.sdk-tally`, #1844); the Budget bar where Budget is on; "N finished
   this week". Each with words, never a bare chart.
4. **Needs attention** (job 2). The project's late and due-this-week objects for everyone, each with who it is on
   ("Sam", "Anyone"); the person's own are under For you. "Blocked" joins this list once something stores what holds
   what up (plan-home-vision phase 3); nothing is invented before then.
5. **Changed since <day>.** By module, counts and up to three names, since the person last entered this project (the
   visits record). This one part is per person, because "what changed since I was last here" is.
6. **Here now** and **Coming up**: who is in the project and the call; the next seven days of dated objects in this
   project, by day.
7. **Modules**: every module on in the project that the person may read, as compact doors (icon, name, a count badge for
   late or needing them). A door opens that module's workspace, or the module in the current workspace when it has none.

States: **loading** with skeleton rows at a fixed height; **error** with one line and **Retry** (the head, Here now and
Modules still draw); **a new project with nothing in it**: the head, For you's empty line, and one line in place of the
state, "Nothing here yet. Open a module to start." with the doors; **one module**: the same page, the parts it cannot fill
not drawn; **many modules (12 and more)**: the doors wrap, those with a count first, then in the project's module order,
none hidden. A part with nothing to say is not drawn, except For you's one line.

### Where its data comes from

One read for the page: **`GET /api/spaces/:id/dashboard?tz=<zone>`**. 401 signed out; 403 for a guest; 404 for a space the
person may not enter (as every space route answers). Answer:

```
{ day, since,
  forYou:  { next: { why, text, row } | null, needs: [row] },
  state:   { phases, work, facts, factsAt, finished, finishedBefore },
  attention: [row & { who: [name] | "anyone" }],   // everyone's, minus the person's own
  week:    [entry],                                // seven days, this project only
  changed: { messages, lines: [{ module, kind, added, changed, by }] },
  here:    { here, inCall, faces },
  doors:   [{ module, needs, late }],
  last:    { workspace } | null }
```

- **The walk is Today's.** `server/today.js` reads each kind with a `today` block, in each space, through
  `moduleData.memo`. The builder lifts that walk into one function that takes a scope: one person across their spaces
  (Today) or one space for everyone (Dashboard). The rules (`server/today-rules.js`) run unchanged on the person's rows
  of this space. The route is a mounted part beside `mountToday`.
- **Who a row is on** comes from the kind's `today.people` field where it names one; else "Anyone" (Today decision 6).
- **`since`** is the person's previous entry to this space, read before entering moves it.
- **No module code runs**, as in Today (decision 2 there): manifests and stored data only.

### Who sees what

- **Member:** everything above, for each module that is on there and that their role may read (`moduleCan` read). A
  module they cannot read gives no row, count, name or door. Hidden fields stay hidden (`hiddenFor`); a Vault file hidden
  from them is not counted.
- **Moderator, owner, admin:** the same, plus ask rows for this project (requests to enter) under For you.
- **Guest:** no Dashboard; a guest enters as today (the first workspace).
- **Agent and set-up agent:** no page. A `read_dashboard` tool is later and not in this plan.
- Other people's work is shown by title, state and who it is on, never its contents. Names are shown to anyone who may read
  that module there, as the module itself shows them.

### Live

Decision 9: the space's stream gains one small nudge, `data-changed` with the module id and nothing else, sent
when a module's data in that space is written; the Dashboard reads again at most every 5 seconds after one. Here now follows
presence as the column already does. It also reads again when it comes into view and on the bell's `notification` event.
Nothing moves under the pointer: rows that change are redrawn in place, keyed by object, so focus stays.

### In the left column and on Home

- **A Dashboard row** is the first row inside the project's cover card, above the workspace rows, with its own icon. It is
  not a workspace: it cannot be hidden, reordered or deleted, and it does not count for "keep at least one workspace on".
  It carries `aria-current="page"` while shown.
- **The cover card's head and its "needs you" line** open the Dashboard (the line goes to For you).
- **Out of a project**, a cover card or a deck row enters the project onto its Dashboard (decision 2).
- **Home's cards:** the **Overview** link and **More** enter the project onto its Dashboard; a module button still opens
  that module directly.
- **The project overview goes** (decision 4): `/?overview=`, `openOverview`, `paintOverview` and `#overview` are removed,
  and `overviewHtml`'s parts move into the Dashboard's shared pieces. No redirect (`CLAUDE.md`, no compatibility layers).
- **A link to an object or a module** skips the Dashboard (decision 5).
- **The call column and the chat** stay where they are on every workspace; the Dashboard takes the canvas's place only.

### Arranging and hiding (decision 8, in phases)

- **First build:** one fixed order, the same for everyone (as Today and plan-dashboard phase 1).
- **Later:** a template chooses which parts show and in what order from a fixed list (plan-home-vision's
  `homeView.overview` direction), and owners and moderators may hide a part for their project in Set up. No per-person
  arranging.

### Phone

One column, in the order above: head, For you, Where it stands, Needs attention, Changed, Here now, Coming up, Modules.
The drawer's cover card lists Dashboard first. The head's **Continue** button is full width. Every target is 44 px. The
bottom tab bar ([plan-phone-app](plan-phone-app.md)) is the builder's to check: the planner's lean is that on the Dashboard
it shows the last workspace's modules, so one tap gets to work.

### Keyboard and screen reader

- The page is one region named "<name> dashboard"; the name is its `h2` and each part an `h3`, each list a list, each row
  one link and one tab stop. Focus on entering goes to the name.
- Order: the head (Continue, Join), For you's next step, its rows, then the parts top to bottom, left column before right.
- Charts (the track, the tally, the bars) are `aria-hidden` with their words beside them; status is words and a shape,
  never colour alone.
- One polite live region says only "N need you" when For you's count changes. Reduced motion: nothing animates.

### Names and words

- **"Dashboard"** is a plain word on the page and in the row, `dashboard` in code where it names this page. It is not a
  Name or a level. Only `space`, `home` and `member` may be changed per template (`CHANGEABLE` in `server/words.js`,
  plan-templates-redesign decision 6), so making Dashboard renameable would add a fourth; it is not (decision 10).
- Code names use the level: the route is under `/api/spaces/:id/`, the page script is `public/space-dashboard.js`, the
  server part `server/space-dashboard.js`, the check `tools/check-space-dashboard.mjs`. `public/dashboard.js` (Who is
  around and `openRef`) keeps its name; it is not this page.
- Words a person reads use the space word ("Linden Bakery dashboard", "Other <spaces>"), and object and module, never
  room, table, stage, pane, tenant or item. "Project" in a person's words only where the template's space word is project;
  the Project module keeps its own name.

### Colours, tokens and the Design System

- **No new colours.** The head uses `--space-cover` and `--space-tone` from plan-left-nav-cards step 2; status uses the
  status tokens and shapes; one accent for For you's next step (plan-home-vision principle 8).
- **Shared pieces used as they are:** `.sdk-banner`, `.sdk-row`, `.sdk-list-group`, `.sdk-group-head`, `.sdk-badge`,
  `.sdk-tally`, `.sdk-journey[data-thin]`, `.sdk-pace`, `.sdk-progress`, `.sdk-avatar-stack`, `.sdk-skel`,
  `.sdk-empty-line`, `.sdk-card-icon`.
- **Pieces added to `public/sdk/system.css` once:** the module door (today `.space-choice-doors` in Home's own styles,
  moved to `.sdk-door` and used by Home and the Dashboard), and the Dashboard's grid (`.sdk-dash`: the head, the For you
  band, two columns that become one).
- **Design System pages:** a Dashboard entry in the Layout group of `public/design-system/` showing the page light and dark,
  For you full and empty, 1, 6 and 15 modules, a new project, and the phone; the door added to its family's entry.
  `documentation/designsystem/design-theme.md` gains a short "The Dashboard" section beside "Home's space rows". Same pull
  requests as the pieces (`CLAUDE.md`, 2026-12-21).

## Reuse check

| Piece | What core has | Which of the three | Why |
|---|---|---|---|
| Reading a project's objects | Today's walk in `server/today.js`, `moduleData.memo`, `moduleCan`, `hiddenFor`, `readableSpacesOf` | (2) extend core once: the walk takes a scope (a person, or one space for everyone) | Today and the Dashboard read the same rows; no second walk |
| The next step and For you | `server/today-rules.js` (`pickNext`) | (1) use it on this space's rows | Same answer as Today |
| Phase, pace, work, budget, finished | `phaseStatesOf`, `public/phases.js`, facts, `finished` | (1) use them | Already per space |
| Changed since, Here now | the visits record, `ChatHistory.countSince`, presence | (1) use them | Per space already |
| The overview's drawing | `overviewHtml` (`public/today.js`), `paintPhase`, `paintWork`, `paintMoney` (`public/space.js`) | (2) move into shared pieces once; the overview goes | One drawing for Home's cards and the Dashboard |
| Module widgets | `surfaces.widget`: environment scope only, across spaces, unused on Home (#1812) | Not used. Core draws every part from manifests and stored data; the surface is removed now (decision 11) | A widget is never told one space; frames per module would cost a frame per part |
| Module doors | Home's card buttons (`doors` in Today's read) | (2) move the look into `.sdk-door` | Home and the Dashboard |
| Opening a row | `openRef`, `openInSpace` | (1) use them | As Today |
| The row in the column | the cover card's workspace rows (`public/space-nav.js`) | (1) one more row, drawn first | No new nav piece |
| Live | the space stream (`public/space-live.js`: presence, chat, workspace-changed) | (2) extend core once: a `data-changed` nudge (decision 9) | Today, the status strip and modules could use it too |

## Left to build, in order

The build kind is Thomas's to name. Each step that changes a drawn piece updates the Design System in the same pull request.

1. **The read** (server-development, size M, Opus: permissions). Lift Today's walk to take a scope;
   `GET /api/spaces/:id/dashboard`; who a row is on; `since` per space; `tools/check-space-dashboard.mjs`. Today's answer
   must not change (`check-today` green).
2. **The shared pieces and the Design System entry** (experience-design, size M, Sonnet). `.sdk-door`, `.sdk-dash`, the
   parts moved out of the overview into `public/space-dashboard.js`'s pure builders; drawn on the Design System page only.
3. **The page in a project and the landing** (experience-design, size L, Opus: layout). The Dashboard in the canvas's
   place; entering lands on it; **Continue in <workspace>**; the Dashboard row in the cover card; Home's Overview and More
   enter onto it; the overview removed. `check-nav`, `check-left-column`, `check-today-page` follow. Needs plan-left-nav-cards
   step 3 for the row.
4. **Live** (server-development size S, then experience-design size S, Sonnet). The `data-changed` nudge and the re-read
   (decision 9), plus a re-read on view and on the bell.
5. **The phone** (experience-design, size S to M, Opus: layout).
6. **Remove the unused widget surface** (#1812; server-development and experience-design, size S, Sonnet). Take out
   `surfaces.widget` and its use in the Calendar, To-do and Polls manifests, `GET /api/modules/widgets` and the widget
   host in `public/dashboard.js`, keeping Who is around and `openRef` (decision 11). It needs nothing from the steps above
   and can go first.
7. **Later:** parts chosen by the template and hidden per project (decision 8); "Blocked" once the data exists; an agent's
   `read_dashboard`; a project-scoped module part if modules ask for one (decision 11).

content-manager documents each step after it lands: `documentation/api/` for the route, `design-theme.md`, and
`userguide-spaces.md`.

## Verify

- Step 1 checked by a tool: a member sees others' late objects with who they are on; a module the role cannot read gives
  no row, count or door; a hidden field stays hidden; a guest is 403; a space the person may not enter gives 404 and no
  name; the person's own rows are under For you and not under attention; `check-today` unchanged.
- Steps 2 to 5 seen live in headless Chromium on a throwaway server with demo spaces, at 1920, 1280, 1000 and 390 px,
  light and dark: entering lands on the Dashboard; Continue opens the last workspace; a deep link opens its module; 0, 1,
  6 and 15 modules; For you full and empty; keyboard order as written; nothing clipped.
- Live updates with two browsers signed in as two people: one finishes a task, the other's Dashboard changes within
  about 5 seconds.
- Not checkable here: "Call live" and **Join**, which need a real LiveKit call; a real phone and a real screen reader; and
  whether For you and the project's state feel balanced, which only Thomas can tell.

## Open questions

None open. The design page review is the next step for Thomas.
