# Home Vision Plan

**Audience:** Thomas, who decides what Home becomes and what leaves it. Then experience-design (the page, the cards, the layout) and server-development (the new fields in `GET /api/today` and a read for the project overview).

**Status:** A vision for Thomas to react to, 2026-12-18. Nothing is built from it; what Thomas has agreed is under "Decisions". Drafted by product-planner from Thomas's words of the same day: "Before I retire anything I need to see a vision for the future state of the dashboard. I know we will remove the chat, but right now it is mostly a bunch of rows. It is still hard to know where to focus. Also, 'projects' are treated like rows of data and these are gateways into projects." Here "the dashboard" is Home, and "projects" are spaces (a trip, a campaign, a client job). Read against `main` at `3f251fff` (#1794, Today's clearer hierarchy and small charts). A designer is making a static picture of it: the mock, `home-vision/index.html` in the session's scratchpad (not in the repository; the first draft was written without it, the revision below was read against its second version). It builds on [plan-today](plan-today.md), whose decisions stand.

**Revised 2026-12-18.** Thomas checked the vision against an article on project dashboards, liked the direction and agreed three changes, now drawn in the revised mock (same file, second version) and written in below: only marks that change a decision (fewer charts), one accent with status colours, and a project overview page that a space card leads to. See "Review notes".

## The spine: support decisions

Thomas, 2026-12-18: "the largest part of projects is really decision support. Period. You're constantly having to decide between things, and context is king. Right? Data really helps understand." And: "we should let these decisions guide where we head with this work. But I don't want to lose sight of the fact that some of what you have done is pretty spot on."

Home and the project overview exist to support decisions, and every decision shown carries its context. A decision is anything the person must choose or act on: an overdue or due object, a vote, an ask, a choice between options. For each one the page shows:

- **What it holds up**: the phase, milestone or other objects that wait on it.
- **What it costs if it slips**: days added to the finish, money, or a date missed.
- **What to choose by**: the options (a vote's choices and how they stand), or the data (budget against plan, the next phase's date, who else is affected).

This is plan-today's three questions ("what has changed since I was last here, what do I need to do, and what do I need to know to decide well", Thomas, 2026-12-16) put to work. Where each is answered:

| Question | Answered by |
|---|---|
| What changed since I was last here | "N new since Wed" on each card; "Since your last visit" by module on the overview |
| What do I need to do | The hero and its "then" lines; "needs you" on each card; "Needs you" on the overview |
| What do I need to know to decide well | The lateness line, the week strip, the phase strip and pace; on the overview, the journey with "at this pace", the reasons, the budget |

The third question is the weakest in the current mock. Only the hero and the overview's "Needs you" rows give a reason ("It holds up Tiling"), and those words are written by hand in the mock: no data behind them exists yet. A vote shows no options, and a card's needs show no cost. The phases below put this first.

**Kept as spot on.** Thomas did not name the parts; the planner reads these as the ones he meant, for him to correct: the one hero focus; doorway cards ordered by attention; the week strip; the phase strip with "you are here"; the project overview as the gateway; one accent; status shapes. The spine changes what each of these says, not their shape.

## Decisions

Thomas, 2026-12-18. Only these; the rest of the vision is still for him to react to.

1. **The direction stands.** He likes it, and some of it is "pretty spot on".
2. **Decision support is the spine.** Home and the overview exist to support decisions, each with its context (his words above).
3. **Only marks that change a decision.** The seven-day activity bars and the progress ring go; the lateness line, the week strip and the phase strip stay (principle 7).
4. **One accent and status colours**, each status with a shape; no per-space tones, covers or tinted badges (principle 8). The phase colours on the strip are still open (question 3).
5. **A space card is a gateway to a project overview**, a new page (phase 5). What the card's click does exactly is still open (question 1).

## The problem

- Home is a stack of rows of nearly equal weight: Today's groups, Who's around, then one row per space.
- There is no single place for the eye to land. The next step is a banner, but the rows below it compete with it.
- A space is drawn as a data row (name, thin track, chips, counts), the same shape as a task. It reads as a record, not a door.
- Three columns (Chat, the middle, the Modules tiles) split the attention three ways before the person has read anything.

## The vision

Home answers one question first, "what should I do now?", with one big thing, and then shows each space as a doorway into its story. The top of the page is a **focus**: the single next step (a live call, the most overdue thing, the next thing due), with two or three smaller "then" lines under it. Below it, a **week ahead** strip runs across all spaces, so the person sees the shape of the next seven days at a glance. Then the **spaces**, as cards, not rows: each card tells where that space is on its journey (the strip with a "you are here" mark), its single next milestone, whether it is on pace, what in it needs the person, who is in it, what changed, and one-click doors into its modules. The cards are ordered by how much they need the person and come in three sizes: a large card for the one or two that need attention, a medium card for the rest that are moving, and a single folded line for the quiet ones. There is no chat column. The Modules column becomes a slim rail of icons or folds into the cards' doors. The page is calm: one accent colour, used only for the focus and for what needs the person. A card leads to the space's **project overview**, a new page between Home and the canvas that says where the project stands, what needs the person and which module to open.

### Wider than a phone

```
+------------------------------------------------------------------------------+
| (logo) Trips                                               bell  (me)        |
+----+-------------------------------------------------------------------------+
| ## |  Thursday, December 18                                                  |
| C  |  +-------------------------------------------------------------------+  |
| T  |  |  NOW   3 people are in a call in The Salt Crown        [ Join ]   |  |
| P  |  |  then  Proofread the menu page, 2 days late · Linden Bakery   >   |  |
| .. |  |        Vote: Where do we eat? closes tonight · Portugal       >   |  |
|    |  +-------------------------------------------------------------------+  |
|rail|                                                                         |
|    |  THIS WEEK   Thu   Fri   Sat        Sun   Mon   Tue   Wed            |
|    |              o     oo    [Flight]   .     o     .     o              |
|    |                                                                         |
|    |  +--------------------------------+  +--------------------------------+ |
|    |  | (P) PORTUGAL           2 need you | | (L) LINDEN BAKERY  Behind 2 days | |
|    |  | Pre-Trip ===|=======---- Trip    | | Build ====|======----- Open    | |
|    |  |       you are here               | | Next: Menu final, Fri            | |
|    |  | Next: Flight to Lisbon, Sat      | | 1 needs you · 4 new since Wed    | |
|    |  | EUR 4,092 of 6,500 spent         | | [To-do 1] [Docs] [Calendar]      | |
|    |  | 12 new since Wed · 1 in the call | +--------------------------------+ |
|    |  | [Itinerary] [Polls 1] [Budget]   |  +--------------------------------+ |
|    |  |                       [ Enter ]  | | THE SALT CROWN   Level 4 · live  | |
|    |  +--------------------------------+  | (faces) 3 in the call  [ Join ]  | |
|    |                                      +--------------------------------+ |
|    |  Quiet: Spring garden · Book club · 2 more                    show  v   |
+----+-------------------------------------------------------------------------+
```

The rail on the left holds the module pages that read across spaces (Calendar, To-do and the others), as icons. The large card is the space that needs the person most; medium cards sit beside it; quiet spaces are one line. `(P)` is the space's initial on a neutral disc. Status reads as words with a shape: "2 need you" and "Behind 2 days" are drawn in their status colour with their icon, not as filled badges. (The revised mock has no rail at all: question 4.)

### On a phone (390 px)

```
+--------------------------------+
| (logo) Trips        bell  (me) |
| Thursday, December 18          |
| +----------------------------+ |
| | NOW  3 people in a call    | |
| | The Salt Crown             | |
| | [ Join                   ] | |
| | then Proofread the menu  > | |
| | then Vote: Where do we eat>| |
| +----------------------------+ |
| THIS WEEK  T F [S] S M T W     |
| +----------------------------+ |
| | (P) PORTUGAL    2 need you | |
| | ===|=====---  Trip in 3 d  | |
| | Next: Flight to Lisbon, Sat| |
| | [Itinerary][Polls 1][ > ]  | |
| +----------------------------+ |
| | LINDEN BAKERY  behind 2d > | |
| Quiet: 3 more              v   |
+--------------------------------+
| Home | Calendar | To-do | ...  |
+--------------------------------+
```

One column. The large card stays a card; medium cards become one tall row each; quiet spaces stay folded.

### Where a card leads: the project overview

A new page, not built: the space's overview, between Home and the canvas. The mock draws it for a home project, Kitchen remodel, on the same day.

```
+------------------------------------------------------------------------------+
| < Spaces                                                                     |
| (K) Kitchen remodel            Home project · Phase 3 of 5, Rough-in         |
| (clock) Behind by 5 days; the next phase waits on the tiles     [Brief me]  |
|                                                                              |
| THE JOURNEY   Nov 2 to Feb 12 · you are in Rough-in        Open in Project > |
|  Nov        Dec           |today      Jan            Feb                     |
|  Plan | Demolition | Rough-in | Tiling | Finish                              |
|        (!) Floor tiles ordered, 5 days late                                  |
|                          Tiling starts, Mon Jan 4                            |
|                          Finished, Fri Feb 12 · at this pace Wed Feb 17      |
|                                                                              |
| NEEDS YOU  3 things                    | SINCE YOUR LAST VISIT  Wed 9:40     |
| (!) Order the floor tiles, 5 days late | Budget · 3 changed                  |
|     It holds up Tiling.      [Open] >  | Documents · 2 new                   |
| (clock) Approve the quote, due today   | Project · 1 changed                 |
|     Rough-in can't close without it.   |                                     |
|                                        | BUDGET  $18,400 spent of $30,000    |
| PEOPLE  Here now: Sam, in Documents    |  planned by now $16,000; $2,400 over|
|         In the project: Mia, Priya     |                                     |
|                                                                              |
| OPEN  [Project 1 late] [Budget over plan] [Documents 2 new] [Calendar] [Chat]|
+------------------------------------------------------------------------------+
```

Six parts, each one a decision the person can act on: the status line (on track or behind, and why); the journey on real dates, with today, the milestones and where the finish lands at this pace; what needs the person, each with its reason and the module to open; what changed since their last visit, by module; the budget, planned by now against spent (where the space has Budget and the person may read its amounts); and the people here now and in the project. The last row is the doors into each module.

### Principles

1. **One focus.** One hero at the top, from Today's rules (`next`), with at most three "then" lines. Nothing else on the page is as loud.
2. **Spaces are doorways.** A card tells the space's story and opens into it. The whole card enters the space's project overview; the small module buttons on it open that module in the space directly (a lean, question 1).
3. **Ordered by attention.** What needs the person comes first; quiet spaces fold away but are one click from open.
4. **Three sizes.** Large (needs you, or live now), medium (moving), folded (quiet).
5. **The week, not only today.** One strip across all spaces for the next seven days.
6. **No chat column.** The modules column shrinks to a rail or folds into the doors.
7. **Only marks that change a decision.** Kept: the lateness line (how late, so how urgent), the week strip (which day is heavy) and the phase strip (where a project is). Dropped from the first version: the seven-day activity bars on each card (they told nobody what to do; "4 new since Wed" in words says it) and the progress ring (its percentage hid the one fact that matters; "Behind by 5 days" in words says it). Every mark has words beside it. No motion.
8. **One accent, and status colours that mean one thing each.** Teal, the accent, is the Primary button, today, and the phase a project is in. Red is late, amber is due today or behind, green is on track or live, and each also has a shape: a triangle for late, a clock for due or behind, a check for on track. Everything else is neutral. No per-space tones, striped covers or tinted badges: a space shows its name and its initial on a neutral disc, and a status is words in its colour with its icon. On the phase strip the current phase takes the accent, past phases are grey and future ones faint (question 3). The week strip's marks keep their shapes (a circle for an event, a square for a due date, a triangle for late) in neutral grey, and only a late one is red. To check in the theme: in dark mode the red and the amber text can read alike at small sizes, which is one reason each status also has its shape.

## What it takes

Most of it exists. Today's read already gives the hero (`next`), the "then" lines (`needs`, `on`), and per space the journey (`phases` with `segments` and `pace`), facts, faces, call counts, needs and changed counts ([api-today](../api/api-today.md)). The journey strip is a shared drawing (`journeyBands` in `public/journey-layout.js`, `.sdk-journey`). The new parts are the card shape, the week strip, the doors, three server fields, and the project overview page with what it needs from the server.

| Piece | Exists | New |
|---|---|---|
| Hero and "then" | `next`, `needs`, `on`; `.sdk-banner-lead` (#1794) | Picking the two or three "then" lines (page) |
| Journey with you-are-here | `phases.segments`, `journeyBands`, `.sdk-journey` (full and `data-thin`) | A medium height for a card, added to the shared piece once |
| Health | `phases.pace` (`on`, `behind`, `late`, with words and tone) | Nothing for spaces with phases; a space with none has no health |
| Next milestone | `phases.next` ("Trip in 3 days") | One per-space `next` object: the next phase start or the next `on` row there (server) |
| What needs you | `spaces[].needs` (a count) | The count split by reason, overdue, due, answer, ask (server) |
| Who is in it, what changed | `faces`, `here`, `inCall`, `changed`, and the mark it counts from (`since`) | Nothing: "N new since Wed" is `changed` in words, so no per-space seven-day activity is needed |
| Status colours and shapes | `--status-danger-fill`, `--status-warn-fill`, `--status-ok-fill` and the accent (`design-theme.md`) | Nothing new in the theme; the phase strip's colours on Home change (question 3) |
| Doors into modules | `openInSpace` and `openRef()` in `public/dashboard.js` | Per space, the modules on there that the person may read, with a count each (server) |
| Week ahead | `on` (today only), `.sdk-dayline` (#1794) | `week`: the next seven days of `on` rows across spaces, capped (server); a seven-day form of the day line (page) |
| Three card sizes | `.sdk-card`, `.sdk-card-home` | A size attribute on the shared card (page, once in `system.css`) |
| Order by attention | `spaces` is already ordered by needs, then new, then last visit | The page picks sizes from it |
| Project overview | `phases` (`segments`, `pace`, `next`), `needs` rows, `changed` lines by module with `since`, `visited`, `faces` and `here`, `facts` (Budget's spent of target), Brief me | The page, and per space: milestones with dates, health with its reason, a budget summary (planned by now against spent), and what changed since the last visit as named objects, not only counts (phase 5) |
| Decision context | `next.why` and Today's rules, the `needs` rows (overdue, due, answer, ask) with their dates, `phases.pace` and `phases.next`, Project's "Waits on" links (inside Project's data, not shared), Polls' vote rows (`today.answer`) | Per need: what it holds up, what slipping costs, and the options or the data to choose by (phases 1 and 2) |
| No chat column, slim rail | the three columns (`#join`, plan-home-lobby step 3) | A layout change; the chat's new home is open (question 4) |

### Phases

Each is one builder, one pass, a try build unless Thomas names another kind. Smallest useful decision context first, from data Today already has; new server fields after.

1. **The focus, with its context** (experience-design, page only, size S). The hero with up to three "then" lines from `needs` and `on`. The hero and each "needs you" row say what Today already knows: how late, the space's pace ("Behind by 5 days") and its next phase's date ("Tiling in 17 days"), and for a vote when it closes. Status colours and shapes as principle 8. Who's around moves below the spaces or into the rail. Reuse check: core has `next`, the rows, `phases.pace`, `phases.next` and `.sdk-banner-lead`, so use them (1); nothing new on the server.
2. **Decision context from the server** (server-development, size M; then experience-design, size S). Each `needs` row gains `holds` (what waits on it: the objects linked to it as "Waits on", and the phase or milestone it sits in), `slip` (what a day's delay costs: days added to the finish at this pace, or the next date put at risk) and, for a vote, `options` (the choices and how they stand, where the person may see results). Then the hero and the rows draw them. Reuse check: Project keeps "Waits on" links inside its own data and Polls keeps its choices inside its own; core has no shared way to say what an object holds up. Extend core once (2): a manifest field a module fills to share an object's dependants and options, read by Today, with Project and Polls moved onto it (question 2). The pace rules in `server/today.js` give `slip`.
3. **Doorway cards from today's data** (experience-design, page only, size M). Space rows become cards: name and a neutral initial, a medium journey strip with you-are-here, `phases.next`, the pace words, facts in words, faces, needs and "N new since Wed". Three sizes from the order the server already gives; quiet spaces fold to one line. Reuse check: `.sdk-card-home`, `journeyBands` and `.sdk-journey` exist, so use them (1); the medium strip height and the card's size attribute are added once to the shared pieces (2), since a module's own cards gain from them too.
4. **What each card needs from the server** (server-development, size M; then experience-design, size S). Add to each `spaces` row: `milestone` (the next phase start or the next dated thing there, one only), `needsBy` (the count split by reason) and `doors` (up to four modules on in that space the person may read, each with its needs count). No per-space seven-day activity, and a progress share only where a module's fact already carries one (Budget's `progress`). Reuse check: the phase rules, the `today` rows and the module permission checks exist in `server/today.js` and `server/index.js`; this extends Today's read once (2), and no module changes.
5. **The project overview** (server-development, size M; then experience-design, size L, larger model). A new page a space card leads to, between Home and the canvas, as drawn above. The server gives, for one space the person may enter: milestones with dates; health with its reason (the pace, and the late thing that holds it up, from phase 2); a budget summary, planned by now against spent; what changed since their last visit, by module, naming the objects; people here now and in the project; and the doors. Reuse check: `phases`, the `needs` rows, `changed` with `since`, `visited`, `faces`, `here`, `facts` and the doors from phase 4 exist, so one per-space read is built from `server/today.js`'s pieces, not a second copy (2). Milestones: Project keeps them inside its data (its `plan` kind is dated, a milestone is not shared on its own), so Project shares them through the dated refs it already uses (2). Budget summary: Budget already reports spent of target through `host.facts`; it adds planned by now the same way, and Budget's hidden fields (`planned`, `actual`) still decide who sees amounts (1). Naming changed objects is new: Today's `changed` never carries an object's words, so this needs the same read checks as opening the object (2).
6. **The week ahead** (server-development then experience-design, size S each). `week` in the read: the next seven days of `on` rows across spaces, at most a few a day. The page draws a seven-day strip with a mark per thing (shapes as principle 8) and the main events named. Reuse check: the `on` rows and `.sdk-dayline` exist; extending both once (2). Calendar's own Coming up tile is not copied.
7. **The layout** (experience-design, size L, larger model). The chat column leaves Home; the Modules column becomes a slim rail of module icons, or goes; the phone tabs change to match. Blocked on question 4. Reuse check: the three-column layout and the nav registry exist (1); the rail is a narrower form of `#dashboard`, built once.

**Verify.** Phases 1, 3, 5 (page) and 7 live in headless Chromium at 1920, 1280, 1000 and 390 px with demo spaces, light and dark (dark for the red and amber check). Phases 2, 4, 5 (server) and 6 by `tools/check-today.mjs` (a closed space gives no door, no milestone, no week row and no overview; a module the person cannot read gives no door, no `holds` and no changed object; Budget amounts follow its hidden fields; a vote's `options` follow Polls' result rules). Not verifiable here: a real call as the hero, a real phone, a screen reader.

## What it does to the open items

- **Tile retirement** ([plan-today](plan-today.md), decision 5). The vision settles it, if Thomas takes it: Due soon and Need your vote leave Home, since the focus and each card's "needs you" show the same rows. Coming up also leaves Home's middle, since the week strip shows the week; the Calendar module keeps its own page, reached from the rail. Decision 5 said to keep Coming up, so its leaving is Thomas's call (question 5).
- **The Lobby direction** (plan-today, "Direction, 2026-12-17"). With no chat column, Home's chat (the Lobby's chat, [plan-home-lobby](plan-home-lobby.md) decision 6) needs a new place. The vision's suggestion: the Lobby becomes a place a person chooses to enter, shown as one doorway card (or a rail button) that opens its chat and call. That answers plan-today's Lobby questions 2 and 3 in one move, and reverses plan-home-lobby decisions 1, 2 and 4, which only Thomas can do.
- **The Calendar, Due soon and Need your vote tiles.** All three leave Home in the vision. Their module pages stay, reached from the rail.
- **Who's around.** Not a section of its own: faces sit on each card, and the rail can hold the full list.

## Review notes

Thomas checked the vision against an article on project dashboards by Lark, a vendor of such tools. It was used as a check, not copied. What it confirmed or changed:

- **Purpose first.** A dashboard is built around the decisions it supports. This became the spine above.
- **Only marks that drive a decision.** The activity bars and the progress ring went; the lateness line, the week strip and the phase strip stayed (principle 7).
- **Limited colour.** One accent and status colours, each with a shape (principle 8).
- **Views by audience.** The article suggests a view per audience. Later, not now: an owner's or moderator's view would put the asks first. Today's read already puts asks among the needs of those who answer them.
- **A project performance view.** The project overview is that view, one space at a time (phase 5).
- **Who is overloaded.** The article shows workload by person. Today's read has nothing about anyone else's load, so it is left out.

## Open questions for Thomas

Each has the planner's lean. Only question 4 blocks a phase (7). Two earlier questions are not asked again: when nothing needs the person, the focus follows Today's rules 7 and 8 as built; and spaces stay ordered by attention, as the read orders them now.

1. **What does a card open?** (a) the whole card opens the project overview, and its module buttons open a module directly; (b) the card opens the canvas as now, and the overview is a button on it. Lean: (a), since the overview is where the decision context is.
2. **How do modules share what an object holds up and its options?** (a) one manifest field any module fills, read by Today (Project and Polls first); (b) Today reads Project's and Polls' data itself. Lean: (a), so To-do and others can join later without a third copy. Needed by phase 2.
3. **Phase colours on Home and the overview.** (a) the current phase takes the accent, past grey, future faint, as the mock draws; (b) each phase keeps its own colour, as `design-theme.md` says ("Phase colours"). (a) departs from that rule for these two pages only, or for every strip if Thomas wants one look. Lean: (a) on Home and the overview only.
4. **Where do Home's chat and the Modules column go?** (a) the chat into the Lobby, entered from one card or a button, and the Modules column becomes a slim rail; (b) both go, and each card's doors are the only way into a module, as the revised mock draws; (c) a chat button in the top bar, and a module row under the week strip. Lean: (a), since the cross-space pages (Calendar, To-do) still need a way in. Blocks phase 7.
5. **Do all three tiles leave Home, Coming up included?** (a) yes, once phases 1 and 6 are built; (b) Due soon and Need your vote only, as plan-today decision 5 says, and Coming up stays in the rail. Lean: (a).
