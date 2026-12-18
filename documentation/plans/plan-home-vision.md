# Home Vision Plan

**Audience:** Thomas, who decides what Home becomes and what leaves it. Then experience-design (the page, the cards, the layout) and server-development (the new fields in `GET /api/today` and a read for the project overview).

**Status:** A vision for Thomas to react to, 2026-12-18. Nothing is built from it; what Thomas has agreed is under "Decisions". Drafted by product-planner from Thomas's words of the same day: "Before I retire anything I need to see a vision for the future state of the dashboard. I know we will remove the chat, but right now it is mostly a bunch of rows. It is still hard to know where to focus. Also, 'projects' are treated like rows of data and these are gateways into projects." Here "the dashboard" is Home, and "projects" are spaces (a trip, a campaign, a client job). Read against `main` at `3f251fff` (#1794, Today's clearer hierarchy and small charts). A designer is making a static picture of it: the mock, `home-vision/index.html` in the session's scratchpad (not in the repository; the first draft was written without it, the revision below was read against its second version). It builds on [plan-today](plan-today.md), whose decisions stand.

**Revised 2026-12-18.** Thomas checked the vision against an article on project dashboards, liked the direction and agreed three changes, now drawn in the revised mock (same file, second version) and written in below: only marks that change a decision (fewer charts), one accent with status colours, and a project overview page that a space card leads to. See "Review notes".

**Revised again 2026-12-18.** Thomas gave two organizing ideas by voice: three buckets a person sorts their work into, and projects as iterative rather than a line of phases (decisions 6 and 7). They are written in below as proposals: "Three buckets (a widget inside a project)", corrected the same day, and "Phases are too linear". The mock does not draw them yet. His goal, in his words, trimmed: a person drops in, comes up to speed fast, decides where to focus, carries what they need to decide, defer or delegate, then dips out and back in; "what changed since I was last here", "picking up where I left off", "what is the critical path, what can wait". "There shouldn't be anything on a dashboard that isn't delivering value." And he has to scroll up a stream of text and ask for status again and again; the page should make status always there and relevant.

**Corrected 2026-12-18.** Thomas corrected how the buckets were read (decision 8): they sort the actionable efforts and tasks inside a project, as a small widget, not whole projects on Home. Home stays projects as gateways, one card each, ordered by attention. "Three buckets (a widget inside a project)", the principles and the phases below are rewritten to match; the first reading is kept only as history in decision 6.

**See also** "Dashboards differ by template (a direction)", 2026-12-18: Home and the overview may say different things for a trip and for a project, through the template. A direction to consider, not a decision.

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

**Kept as spot on.** Thomas did not name the parts; the planner reads these as the ones he meant, for him to correct: the one hero focus; doorway cards ordered by attention; the week strip; the phase strip with "you are here"; the project overview as the gateway; one accent; status shapes. The spine changes what each of these says, not their shape. One of them changes with decision 7: the phase strip is kept only for a space that runs in a line (a trip), while an iterative space shows what is in flight.

## Decisions

Thomas, 2026-12-18. Only these; the rest of the vision is still for him to react to.

1. **The direction stands.** He likes it, and some of it is "pretty spot on".
2. **Decision support is the spine.** Home and the overview exist to support decisions, each with its context (his words above).
3. **Only marks that change a decision.** The seven-day activity bars and the progress ring go; the lateness line, the week strip and the phase strip stay (principle 7).
4. **One accent and status colours**, each status with a shape; no per-space tones, covers or tinted badges (principle 8). The phase colours on the strip are taken on the planner's lean for now (see "Small choices on the planner's lean").
5. **A space card is a gateway to a project overview**, a new page (phase 6). What the card's click does exactly is taken on the planner's lean for now (see "Small choices on the planner's lean").

Thomas, 2026-12-18, later the same day.

6. **Three buckets are one organizing principle, and a baseline.** What a person is hands on with, what they keep an eye on, and what they have handed off. His words: "it may not be the model that everyone wants to use, but it is at least a good baseline." *Replaced by decision 8.* The planner read this as sorting whole spaces on Home; that reading was wrong.
7. **Projects are iterative, so phases are not the only model.** "There's no such thing as a design phase where all you do is design." What an iterative space shows is proposed below and still for him to decide.

Thomas, 2026-12-18, correcting decision 6.

8. **Corrected: the buckets sort the work inside a project, as a widget.** The three buckets (hands on, watching, handed off) sort the actionable efforts or tasks inside a project, as a small widget that gives context. They are not the model of Home, and may not belong on Home at all. Whole projects are not bucketed. His words: "You have entire projects being grouped into those three buckets, and that is not what I suggested. What I suggested is within many projects that I manage as a leader, I have efforts or tasks that I'm managing, so down a level. These are actionable things. Not something so meta at a project level. If I'm a leader over seven projects, unless I have delegated completely one of the projects, that is too high a level to start bucketing. When I think of the three buckets, for me that is a widget. That's a way to contextualize some information. I'm not even sure if it belongs on this dashboard. It's definitely not the entire model here."

## Three buckets (a widget inside a project)

Thomas, 2026-12-18: "As a senior leader, one thing that has helped me survive is a mindset with three buckets. In the first bucket are things I am actively involved in, actively deciding, very close to. The second is probably important stuff, but I have marginal awareness; I'm relying on others or AI to wrangle that body of work. The third is things I'm not involved in much, other than a readout from time to time; I have delegated them and trust someone to run with them or deprecate them. The first bucket needs to be fairly small. The second slightly larger, because it benefits from momentum others deliver. The third is the biggest."

Corrected the same day (decision 8): the buckets sort the actionable efforts and tasks inside a project, not whole projects. What follows is a proposal; only decision 8 is agreed.

**What is sorted.** The actions inside one project: the efforts and tasks a person leads or follows there. Not spaces, and not Home's cards.

**Where it shows.** A small widget that gives context, on the project overview (phase 6) to start with. Whether it also appears on Home is open (decision 8: "I'm not even sure if it belongs on this dashboard"). Home does not group, size or order its cards by bucket.

**The names.** Proposed words, kept: **Hands on**, **Keeping an eye on**, **Handed off**. Proposed stored values, named by kind: `hands-on`, `watch`, `handed-off`. Question 1.

**What the widget shows** (proposed): the three buckets with a count each, the Hands on actions named, and in Handed off only what needs a look (late or overdue). One line per action; the widget opens the module that holds it.

**Where the actions live.** In the modules, not in core: Project's and To-do's objects (and Goals' steps). A quick search of `modules/goals/src` and `modules/todo/src` found no field for who holds an object (read as code only, not checked further). So how an action gets its bucket, by the person sorting it or read from who holds it, waits on where actions live. Question 2.

**A project delegated completely.** Thomas's words allow one exception: "unless I have delegated completely one of the projects". Such a project may show on Home as a quiet one-line card. That is a property of the project, not a fourth bucket, and how it is set is open (see "What was built", below, and question 2).

**What was built, and is now at the wrong level.** The server step of the first reading merged in #1799: `server/visits.js` keeps `buckets: { "<space id>": "hands-on" | "handed-off" }` per person, `PUT /api/today/bucket` sets it, each `spaces` row in `GET /api/today` carries `bucket` and `raised`, and `next` skips a Handed off space unless raised. That stores a bucket per space, which decision 8 says is the wrong level. It needs to be reconsidered, and Thomas decides which way:

- (a) remove it: the field in the visits record, the route, `bucket` and `raised` on each row, and the skip in `next`;
- (b) reduce it to one flag per person per space for a project delegated completely (`delegated: true` in place of `buckets`), which draws that project as a quiet line and keeps it out of the hero unless it is late.

No page was built on it. [api-today](../api/api-today.md) is content-manager's to update once Thomas has chosen.

## Phases are too linear

Thomas, 2026-12-18: "we think of a project as having a start, a middle and an end, broken into phases (design, build, test). But the reality is projects are iterative. There's no such thing as a design phase where all you do is design."

What follows is a proposal. Only decision 7 is agreed.

**What exists today.** Phases are core, not a module: the template's `phases` and `phaseMeasure` (`server/templates.js`), the per-space dates and Done switches, the shared rules in `public/phases.js` (`timelineOf`, `phaseTrack`, `phaseBars`, `paceOf`), the strip's drawing in `public/journey-layout.js`, the sheet (`public/phase-sheet.js`), and Set up's Phases tab. The measure is one of `dates`, `goals`, `progress` and `parallel`, set by the template, live, and never copied onto a space. Three of these read as a line (one phase is now). One already reads side by side: `parallel` ([plan-progress-tracks](plan-progress-tracks.md), used by School), where every phase is a bar of its own with `work: { done, total }` counted from the Goals, Project and To-do objects that name it (`phaseTallyOf` in `server/index.js`), and, per [plan-phase-pace](plan-phase-pace.md) decision 4, bars may have their own overlapping spans.

**The proposal.** A space runs either **in a line** (phases, as today) or **in rounds** (iterative). In rounds, the page shows what is in flight now, not "phase 3 of 5":

- **Kinds of work open at once, as counts.** The template's phases become kinds of work that run together: "Design 3 open · Build 5 open · Test 2 open". This is the `parallel` reading and its tally as they are.
- **A round counter.** "Round 4, ends Fri". A round is a fixed length (a week or two) counted from a start date; nothing else is stored.
- **Milestones on real dates.** "Client review, Thu Jan 8". From Project's dated objects, shared as phase 6 already plans.

Phases stay right for something truly linear: a trip's before, during and after. So the phase strip with "you are here" is kept for a space in a line, and an iterative space's card and overview show the in-flight line in its place.

**Who chooses.** Today the template alone sets the measure. The proposal: the template gives the default, and the owner (or a moderator, as for the phase dates) may switch one space in Set up's Phases tab. That is a per-space setting the core does not have yet. Question 3.

**What it would take.** Reuse check:

| Piece | Core has | Which of the three |
|---|---|---|
| Kinds of work as counts | `parallel`, `phaseTallyOf`, `phaseBars`, `work: { done, total }` | (1) use it |
| Pace for a kind | `paceOf` and `barSpansOf` (plan-phase-pace) | (1) use it, where a kind has dates |
| The round counter | Nothing | (2) extend core once: a round length and start in the space's phase settings, and `roundOf()` in `public/phases.js` beside `timelineOf`, so the strip, the sheet, Home and Today share one rule |
| Linear or rounds per space | The measure, per template only | (2) extend core once: the space may hold its own choice over the template's (question 3) |
| Milestones on dates | Project's dated `plan` objects (inside Project) | (2) the shared dated refs of phase 6 |
| Today's read | `phases` with `segments`, `pace`, `next` | (2) for a space in rounds, `phases` carries `round` and `open` (the counts) in place of `segments` |

No module changes for the first three rows; Goals, Project and To-do already name a phase on their objects.

## Dashboards differ by template (a direction)

Thomas, 2026-12-18: "as we're noodling on these dashboards, we probably will want to consider that, just like with the rest of our templates, the dashboard we would deliver for a project template is going to be different than the dashboard we would deliver for a travel template."

A direction to consider, not a decision. What follows is a proposal.

**What a template sets today.** A template is data: nothing in the code knows which template names which module (`server/templates.js`, [plan-templates-redesign](plan-templates-redesign.md), [plan-environment-templates](plan-environment-templates.md)). It sets the words (`space`, `member`, and `home`, the Home word), the `phases` and `phaseMeasure`, the home icon (`icons.home`), the modules a space offers and their names and icons, labels, settings, the call, the Lobby, reactions and icons, and what a new space or environment starts with. Words, phases, the home icon and module names follow the template live (`useLive`); the rest is applied once. The bundled ones are Travel, Projects, Gaming, Education, Mentoring, School and Social (`templates/*.json`, with demo data in `templates/demo/`). A space may use its own template (`space.template`, while `settings.spaceTemplates` is on), resolved by `store.lookOf(spaceId)`; Home and the Lobby always read the environment's default template. Today's rules (`server/today-rules.js`) are the same for every template; what a module puts on Today comes from its manifest's `today` blocks (Polls' `answer`, To-do's `due`, Calendar's `on`), not from the template.

**What could vary per template.**

| Part | A trip (Travel) | A project (Projects) | A class (School, Education) |
|---|---|---|---|
| Decision context | What must be booked or done before a phase starts (before leaving) | What holds up the next phase or round | Who is behind (needs per-person progress, which core does not have) |
| The hero's wording | "Book by Fri, the trip starts Mon" | "Holds up Tiling" | "3 students behind in Chemistry" |
| Line or rounds, by default | In a line | In rounds | Side by side (`parallel`, as now) |
| Which module doors lead | Itinerary, Budget, Polls | Project, To-do, Documents | To-do, Documents, Calendar |
| The card's facts | Days to go, spent of budget | Next milestone, pace | Work done of total per subject |
| The overview's parts | Journey, bookings, budget, people | Journey, needs, changed, budget | Subjects, who is behind, changed |
| The week strip | Flights and bookings | Milestones and due dates | Classes and due work |
| Empty states | "No trips yet" | "No projects yet" | "No classes yet" (already the `space` word) |

**What stays the same in every template.** The three questions, one focus, the cards ordered by attention, the buckets widget on the overview (its words may follow question 1), one accent with status colours and shapes, the card as a gateway to the overview, and Today's rules and their order. A template chooses what is said, not how the page is built.

**How it would be delivered.** A template gains one small block of choices from a fixed menu, not free layout. The core checks it as it checks every template field, the server applies it in Today's read and the overview's read, and the page only draws what it is given. A new template then needs no new page code. The name `home` is already taken by the Home word, so the block needs another name; the planner's lean is `homeView`.

The menu (each one optional; with none, the page reads as it would with no template):

- `context`: which decision context leads: `before-phase` (what must be done before a named phase starts), `holds` (what waits on it, phase 3), or `behind` (who is behind; later, since core has no per-person progress).
- `run`: `line` or `rounds` by default. This is the template default question 3 already proposes, not a second setting.
- `doors`: up to four module ids, in order, that lead a card's doors where they are on.
- `facts`: which modules' facts a card shows first, in order.
- `overview`: which of the overview's parts it shows, in order, from a fixed list (`status`, `journey`, `needs`, `changed`, `budget`, `people`).
- `week`: what the week strip marks: `on`, `due` and `milestones`, any of them.
- `words`: the hero's and the empty states' few words, from a fixed list of keys, each checked as the template's words are.

**Several templates in one environment.** Each card, its overview and the hero's line for that space follow the space's own template (`lookOf`), so a trip's card leads with Itinerary and a project's with Project on the same Home. The page itself, its week strip, empty states and bucket words, follows the environment's default template, as the Home word already does.

**Reuse check.**

| Piece | Core has | Which of the three |
|---|---|---|
| Declaring, checking and freezing a template field | `FIELDS`, the checks and `deepFreeze` in `server/templates.js`; `tools/check-templates.mjs` | (2) extend core once: one more field |
| Choosing per space | `store.lookOf(spaceId)`, which already answers words, phases and modules per space | (2) extend core once: `lookOf` also answers `homeView` |
| Following the template live | `useLive` | (1) use it: the block is live like the words, never copied onto the environment |
| Applying the choices | Today's read (`server/today.js`) and the overview's read (phase 6) | (2) extend core once: the server picks doors, facts and parts from the choices, so no page knows a template |
| Decision context kinds | `holds` and `slip` (phase 3), `phases.next` | (1) use them: `before-phase` and `holds` read what phase 3 builds |
| Who is behind | Nothing per person | Not now: it needs per-person progress in core first |

No module changes: modules keep their `today` blocks and facts, and the template only orders and picks among them.

**Where it fits.** After the focus (phase 2), because it is the same in every template and the menu chooses among what they draw. Then each later phase (context, cards, overview, week) adds its menu entry as it is built, instead of hard-coding one choice. The first two templates to fill in are Travel and Projects, so the vision is tested on two different shapes: a trip in a line toward a fixed date, and a project in rounds. This is phase 10, below. Question 6.

## The problem

- Home is a stack of rows of nearly equal weight: Today's groups, Who's around, then one row per space.
- There is no single place for the eye to land. The next step is a banner, but the rows below it compete with it.
- A space is drawn as a data row (name, thin track, chips, counts), the same shape as a task. It reads as a record, not a door.
- Three columns (Chat, the middle, the Modules tiles) split the attention three ways before the person has read anything.

## The vision

Home answers one question first, "what should I do now?", with one big thing, and then shows each space as a doorway into its story. The top of the page is a **focus**: the single next step (a live call, the most overdue thing, the next thing due), with two or three smaller "then" lines under it. Below it, a **week ahead** strip runs across all spaces, so the person sees the shape of the next seven days at a glance. Then the **spaces**, as cards, not rows: each card tells where that space is on its journey (the strip with a "you are here" mark), its single next milestone, whether it is on pace, what in it needs the person, who is in it, what changed, and one-click doors into its modules. The cards are ordered by how much they need the person and come in three sizes: a large card for the one or two that need attention, a medium card for the rest that are moving, and a single folded line for the quiet ones. (Corrected, decision 8: there are no group headings and no per-project **Move to**; a project delegated completely may show as a quiet one-line card. The three buckets are a widget inside a project, not Home's model.) There is no chat column. The Modules column becomes a slim rail of icons or folds into the cards' doors. The page is calm: one accent colour, used only for the focus and for what needs the person. A card leads to the space's **project overview**, a new page between Home and the canvas that says where the project stands, what needs the person and which module to open.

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
2. **Spaces are doorways.** A card tells the space's story and opens into it. The whole card enters the space's project overview; the small module buttons on it open that module in the space directly (the planner's lean, see "Small choices on the planner's lean").
3. **Ordered by attention, not grouped.** One card per project, what needs the person first, in the server's order (needs, then new, then last visit). No group headings and no per-project **Move to**: whole projects are not bucketed (decision 8).
4. **Three sizes, by attention.** Large for the one or two that need the person, medium for the rest that are moving, one line for the quiet ones. A project delegated completely may show as a quiet one-line card (decision 8; how it is marked is question 2).
5. **The week, not only today.** One strip across all spaces for the next seven days.
6. **No chat column.** The modules column shrinks to a rail or folds into the doors.
7. **Only marks that change a decision.** Kept: the lateness line (how late, so how urgent), the week strip (which day is heavy) and the phase strip (where a project is). Dropped from the first version: the seven-day activity bars on each card (they told nobody what to do; "4 new since Wed" in words says it) and the progress ring (its percentage hid the one fact that matters; "Behind by 5 days" in words says it). Every mark has words beside it. No motion.
8. **One accent, and status colours that mean one thing each.** Teal, the accent, is the Primary button, today, and the phase a project is in. Red is late, amber is due today or behind, green is on track or live, and each also has a shape: a triangle for late, a clock for due or behind, a check for on track. Everything else is neutral. No per-space tones, striped covers or tinted badges: a space shows its name and its initial on a neutral disc, and a status is words in its colour with its icon. On the phase strip the current phase takes the accent, past phases are grey and future ones faint (question 3). The week strip's marks keep their shapes (a circle for an event, a square for a due date, a triangle for late) in neutral grey, and only a late one is red. To check in the theme: in dark mode the red and the amber text can read alike at small sizes, which is one reason each status also has its shape.

## What it takes

Most of it exists. Today's read already gives the hero (`next`), the "then" lines (`needs`, `on`), and per space the journey (`phases` with `segments` and `pace`), facts, faces, call counts, needs and changed counts ([api-today](../api/api-today.md)). The journey strip is a shared drawing (`journeyBands` in `public/journey-layout.js`, `.sdk-journey`). The new parts are the card shape, the week strip, the doors, three server fields, and the project overview page with what it needs from the server.

| Piece | Exists | New |
|---|---|---|
| Hero and "then" | `next`, `needs`, `on`; `.sdk-banner-lead` (#1794) | Picking the two or three "then" lines (page) |
| Journey with you-are-here (a space in a line) | `phases.segments`, `journeyBands`, `.sdk-journey` (full and `data-thin`) | A medium height for a card, added to the shared piece once |
| Health | `phases.pace` (`on`, `behind`, `late`, with words and tone) | Nothing for spaces with phases; a space with none has no health |
| Next milestone | `phases.next` ("Trip in 3 days") | One per-space `next` object: the next phase start or the next `on` row there (server) |
| What needs you | `spaces[].needs` (a count) | The count split by reason, overdue, due, answer, ask (server) |
| Who is in it, what changed | `faces`, `here`, `inCall`, `changed`, and the mark it counts from (`since`) | Nothing: "N new since Wed" is `changed` in words, so no per-space seven-day activity is needed |
| Status colours and shapes | `--status-danger-fill`, `--status-warn-fill`, `--status-ok-fill` and the accent (`design-theme.md`) | Nothing new in the theme; the phase strip's colours on Home change (see "Small choices on the planner's lean") |
| Doors into modules | `openInSpace` and `openRef()` in `public/dashboard.js` | Per space, the modules on there that the person may read, with a count each (server) |
| Week ahead | `on` (today only), `.sdk-dayline` (#1794) | `week`: the next seven days of `on` rows across spaces, capped (server); a seven-day form of the day line (page) |
| Three card sizes | `.sdk-card`, `.sdk-card-home` | A size attribute on the shared card (page, once in `system.css`) |
| Order by attention | `spaces` is already ordered by needs, then new, then last visit | Nothing |
| Buckets widget | Per space, not per action: `buckets` in `server/visits.js`, `PUT /api/today/bucket`, `bucket` and `raised` (#1799), now at the wrong level | Reconsider the per-space store (remove it, or one delegated flag); the widget on the overview once actions have a home (phase 11) |
| In flight, for a space in rounds | `parallel`, `phaseTallyOf`, `phaseBars`, `paceOf`, `barSpansOf` | A per-space choice, the round counter (`roundOf`), `round` and `open` in Today's `phases` (server and `public/phases.js`); the in-flight line on a card and the overview (page) |
| Project overview | `phases` (`segments`, `pace`, `next`), `needs` rows, `changed` lines by module with `since`, `visited`, `faces` and `here`, `facts` (Budget's spent of target), Brief me | The page, and per space: milestones with dates, health with its reason, a budget summary (planned by now against spent), and what changed since the last visit as named objects, not only counts (phase 6) |
| Decision context | `next.why` and Today's rules, the `needs` rows (overdue, due, answer, ask) with their dates, `phases.pace` and `phases.next`, Project's "Waits on" links (inside Project's data, not shared), Polls' vote rows (`today.answer`) | Per need: what it holds up, what slipping costs, and the options or the data to choose by (phases 2 and 3) |
| No chat column, slim rail | the three columns (`#join`, plan-home-lobby step 3) | A layout change; the chat's new home is open (question 4) |

### Phases

Each is one builder, one pass, a try build unless Thomas names another kind. The focus first, then the smallest useful decision context, from data Today already has; new server fields after. Rounds come late: they change what a card says for some spaces, not the page's shape, and they wait on question 3. The buckets widget comes last (phase 11), inside the project overview.

1. **The buckets on Home: replaced** (decision 8). Whole projects are not bucketed, so the page step (three sections, **Move to**, the Handed off fold) is dropped and is not built. The server step already merged in #1799 and stores a bucket per space, which is now the wrong level: `buckets` in the visits record, `PUT /api/today/bucket`, `bucket` and `raised` on each `spaces` row, and `next` skipping a Handed off space. It needs to be reconsidered: (a) removed, or (b) reduced to one "delegated completely" flag per person per space. Thomas decides (question 2); until then nothing is built on it. Whichever he chooses is one server-development step, size S, with `tools/check-today.mjs` changed to match.
2. **The focus, with its context** (experience-design, page only, size S). The hero with up to three "then" lines from `needs` and `on`. The hero and each "needs you" row say what Today already knows: how late, the space's pace ("Behind by 5 days") and its next phase's date ("Tiling in 17 days"), and for a vote when it closes. Status colours and shapes as principle 8. Who's around moves below the spaces or into the rail. Reuse check: core has `next`, the rows, `phases.pace`, `phases.next` and `.sdk-banner-lead`, so use them (1); nothing new on the server.
3. **Decision context from the server** (server-development, size M; then experience-design, size S). Each `needs` row gains `holds` (what waits on it: the objects linked to it as "Waits on", and the phase or milestone it sits in), `slip` (what a day's delay costs: days added to the finish at this pace, or the next date put at risk) and, for a vote, `options` (the choices and how they stand, where the person may see results). Then the hero and the rows draw them. Reuse check: Project keeps "Waits on" links inside its own data and Polls keeps its choices inside its own; core has no shared way to say what an object holds up. Extend core once (2): a manifest field a module fills to share an object's dependants and options, read by Today, with Project and Polls moved onto it (question 5). The pace rules in `server/today.js` give `slip`.
4. **Doorway cards from today's data** (experience-design, page only, size M). Space rows become cards: name and a neutral initial, a medium journey strip with you-are-here, `phases.next`, the pace words, facts in words, faces, needs and "N new since Wed". Three sizes by attention (principle 4), in the server's order, with no group headings; a project delegated completely, if question 2 keeps that flag, is one quiet line. The journey strip only for a space in a line. Reuse check: `.sdk-card-home`, `journeyBands` and `.sdk-journey` exist, so use them (1); the medium strip height and the card's size attribute are added once to the shared pieces (2), since a module's own cards gain from them too.
5. **What each card needs from the server** (server-development, size M; then experience-design, size S). Add to each `spaces` row: `milestone` (the next phase start or the next dated thing there, one only), `needsBy` (the count split by reason) and `doors` (up to four modules on in that space the person may read, each with its needs count). No per-space seven-day activity, and a progress share only where a module's fact already carries one (Budget's `progress`). Reuse check: the phase rules, the `today` rows and the module permission checks exist in `server/today.js` and `server/index.js`; this extends Today's read once (2), and no module changes.
6. **The project overview** (server-development, size M; then experience-design, size L, larger model). A new page a space card leads to, between Home and the canvas, as drawn above. The server gives, for one space the person may enter: milestones with dates; health with its reason (the pace, and the late thing that holds it up, from phase 3); a budget summary, planned by now against spent; what changed since their last visit, by module, naming the objects; people here now and in the project; and the doors. Reuse check: `phases`, the `needs` rows, `changed` with `since`, `visited`, `faces`, `here`, `facts` and the doors from phase 5 exist, so one per-space read is built from `server/today.js`'s pieces, not a second copy (2). Milestones: Project keeps them inside its data (its `plan` kind is dated, a milestone is not shared on its own), so Project shares them through the dated refs it already uses (2). Budget summary: Budget already reports spent of target through `host.facts`; it adds planned by now the same way, and Budget's hidden fields (`planned`, `actual`) still decide who sees amounts (1). Naming changed objects is new: Today's `changed` never carries an object's words, so this needs the same read checks as opening the object (2).
7. **The week ahead** (server-development then experience-design, size S each). `week` in the read: the next seven days of `on` rows across spaces, at most a few a day. The page draws a seven-day strip with a mark per thing (shapes as principle 8) and the main events named. Reuse check: the `on` rows and `.sdk-dayline` exist; extending both once (2). Calendar's own Coming up tile is not copied.
8. **The layout** (experience-design, size L, larger model). The chat column leaves Home; the Modules column becomes a slim rail of module icons, or goes; the phone tabs change to match. Blocked on question 4. Reuse check: the three-column layout and the nav registry exist (1); the rail is a narrower form of `#dashboard`, built once.
9. **Spaces in rounds** (server-development, size M; then experience-design, size M). The per-space choice in Set up's Phases tab, `roundOf()` in `public/phases.js`, `round` and `open` in Today's `phases`, and the in-flight line on a card and on the overview in place of the strip. Blocked on question 3. Reuse check: as in "Phases are too linear": the `parallel` tally and `phaseBars` are used as they are (1); the round rule and the per-space choice extend core once (2).
10. **What a template chooses for Home** (server-development, size S; then content for two templates). Numbered last only so the numbers above stay; if Thomas takes the direction, it is built after phase 2. `homeView` in the template format, checked and frozen with the other fields, answered by `lookOf`, read live; Today's read applies `doors` first, and each later phase adds its own entry. Then the Travel and Projects templates fill theirs in. Waits on question 6. Reuse check: as in "Dashboards differ by template": `server/templates.js`, `lookOf` and `useLive` are extended once (2); no module changes.
11. **The buckets widget inside a project** (a module or experience-design, then server-development if core reads it; sizes once question 2 is answered). On the project overview, a small widget that sorts that project's actions into **Hands on**, **Keeping an eye on** and **Handed off**, with a count each, as "Three buckets (a widget inside a project)" proposes. Blocked on where actions live (question 2) and on the overview (phase 6). Reuse check: core has no shared notion of an action or of who holds one; Project, Goals and To-do each keep their objects in their own data, and Today's `needs` rows already gather due and overdue objects across modules. Lean: (2) extend core once, so a module shares an object's holder and the person's bucket through the same kind of manifest field as question 5, read by the overview, rather than each module drawing its own widget.

**Verify.** Phases 2, 4, 6 (page), 8, 9 (page) and 11 live in headless Chromium at 1920, 1280, 1000 and 390 px with demo spaces, light and dark (dark for the red and amber check). Phases 1, 3, 5, 6, 7, 9 and 11 (server) by `tools/check-today.mjs` (phase 1: if removed, no row carries `bucket` or `raised` and the route answers 404; if reduced to a flag, the flag is per person, a deleted space or person drops it, and a delegated space leads the hero only when late; phase 11: one person's sorting never shows for another, and an action in a module the person cannot read is not counted; a space in rounds gives `round` and `open`, and a space in a line `segments` as now; a closed space gives no door, no milestone, no week row and no overview; a module the person cannot read gives no door, no `holds` and no changed object; Budget amounts follow its hidden fields; a vote's `options` follow Polls' result rules). The round rule by a case in the phases check beside `timelineOf`'s. Not verifiable here: a real call as the hero, a real phone, a screen reader, and whether the buckets widget fits how Thomas actually works, which only living with them for a while will tell.

## What it does to the open items

- **Tile retirement** ([plan-today](plan-today.md), decision 5). The vision settles it, if Thomas takes it: Due soon and Need your vote leave Home, since the focus and each card's "needs you" show the same rows. Coming up also leaves Home's middle, since the week strip shows the week; the Calendar module keeps its own page, reached from the rail. Decision 5 said to keep Coming up, so its leaving is Thomas's call (question 4).
- **The Lobby direction** (plan-today, "Direction, 2026-12-17"). With no chat column, Home's chat (the Lobby's chat, [plan-home-lobby](plan-home-lobby.md) decision 6) needs a new place. The vision's suggestion: the Lobby becomes a place a person chooses to enter, shown as one doorway card (or a rail button) that opens its chat and call. That answers plan-today's Lobby questions 2 and 3 in one move, and reverses plan-home-lobby decisions 1, 2 and 4, which only Thomas can do.
- **The Calendar, Due soon and Need your vote tiles.** All three leave Home in the vision. Their module pages stay, reached from the rail.
- **Who's around.** Not a section of its own: faces sit on each card, and the rail can hold the full list.

## Review notes

Thomas checked the vision against an article on project dashboards by Lark, a vendor of such tools. It was used as a check, not copied. What it confirmed or changed:

- **Purpose first.** A dashboard is built around the decisions it supports. This became the spine above.
- **Only marks that drive a decision.** The activity bars and the progress ring went; the lateness line, the week strip and the phase strip stayed (principle 7).
- **Limited colour.** One accent and status colours, each with a shape (principle 8).
- **Views by audience.** The article suggests a view per audience. Later, not now: an owner's or moderator's view would put the asks first. Today's read already puts asks among the needs of those who answer them.
- **A project performance view.** The project overview is that view, one space at a time (phase 6).
- **Who is overloaded.** The article shows workload by person. Today's read has nothing about anyone else's load, so it is left out.

## Open questions for Thomas

Each has the planner's lean. Question 2 blocks phases 1 and 11, question 3 blocks phase 9, question 4 blocks phase 8 and question 6 blocks phase 10; the rest can be built on the lean and changed after. Not asked again: when nothing needs the person, the focus follows Today's rules 7 and 8 as built; Home's cards are ordered by attention, as the read orders it now, and whole projects are not bucketed (decision 8).

1. **The bucket words, and whether the widget is also on Home.** Words: (a) **Hands on**, **Keeping an eye on**, **Handed off**, the same in every environment; (b) the same as defaults, with a template giving its own words, as the Home word works; (c) other words Thomas prefers. Place: (a) on the project overview only; (b) also on Home, as one small widget across projects. Lean: words (a) for now, (b) later if a template asks; place (a), since decision 8 doubts it belongs on Home and the overview is where a project's actions are already read. Neither blocks a build.
2. **Where the sorting lives, and what happens to the per-space buckets.** Actions: (a) the person sorts each action, stored per person per object in core (the visits record, keyed by module and object); (b) read from what the module knows: mine is Hands on, someone else's I follow is Keeping an eye on, someone else's I don't is Handed off, which needs the modules to share who holds an object; (c) each module keeps its own sorting and draws its own widget. The per-space store from #1799: (a) remove it; (b) reduce it to one "delegated completely" flag per person per space. Lean: (b) then (a) for actions, read from who holds it first so nobody has to sort by hand, with the person's own move as an override later, and not (c), which would copy the same logic into Project, Goals and To-do; and (a) for the per-space store, since a quiet project already shows as one line by attention, and a flag can be added later if a project delegated completely still crowds Home. Blocks phase 1 (what to do with #1799) and phase 11.
3. **Linear or iterative, and what an iterative space shows.** Who chooses: (a) the template only, through a new measure; (b) the template gives the default and a space may switch in Set up. What it shows: (a) kinds of work open at once as counts, a round counter and dated milestones, as proposed; (b) the counts and milestones only, no rounds. Lean: (b) for who chooses, since one template (Projects) holds a kitchen remodel and a software job; (a) for what it shows, since "Round 4, ends Fri" is what tells a person where an iterative project stands. Blocks phase 9.
4. **What leaves Home: the chat, the Modules column and the tiles.** Chat and Modules: (a) the chat into the Lobby, entered from one card or a button, and the Modules column becomes a slim rail; (b) both go, and each card's doors are the only way into a module, as the revised mock draws; (c) a chat button in the top bar, and a module row under the week strip. Tiles: Due soon and Need your vote leave either way; Coming up (i) leaves too, once phases 2 and 7 are built, or (ii) stays in the rail, as plan-today decision 5 says. Lean: (a) and (i), since the cross-space pages (Calendar, To-do) still need a way in and the week strip shows the week. Blocks phase 8.
5. **How do modules share what an object holds up and its options?** (a) one manifest field any module fills, read by Today (Project and Polls first); (b) Today reads Project's and Polls' data itself. Lean: (a), so To-do and others can join later without a third copy. Needed by phase 3.
6. **Should Home differ by template, and when?** (a) yes, through a small block of choices from a fixed menu, as "Dashboards differ by template" proposes, built after phase 2; (b) yes, but later, once the vision is built and lived with for one template; (c) no: one Home for every template, with only the words changing, as now. Lean: (a), with Travel and Projects first, since building each later phase with its choice in place costs less than adding the choices afterwards, and two shapes test the vision better than one. Blocks phase 10 only.

### Small choices on the planner's lean

Asked before and folded here to keep the questions few. Not decisions: Thomas may reverse any of them.

- **What a card opens.** The whole card opens the project overview, and its module buttons open a module directly; the overview is where the decision context is.
- **Phase colours on Home and the overview.** The current phase takes the accent, past phases grey and future ones faint, as the mock draws, on these two pages only; elsewhere each phase keeps its own colour, as `design-theme.md` says ("Phase colours"). Since the strip is now only for spaces in a line, this touches fewer spaces than before.
- **The name of the template's block for Home.** `homeView`, since `home` is already the Home word in the template format. Only needed if Thomas takes question 6 (a) or (b).
