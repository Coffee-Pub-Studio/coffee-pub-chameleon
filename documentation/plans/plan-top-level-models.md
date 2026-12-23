# Top Level Models Plan

**Audience:** Thomas, who decides what the level above a space is for and how a person moves between the levels. Then,
only for the model he takes: experience-design (the bars, the left nav, the pages above a space, the phone's app bar),
server-development (any longer cross-space read and its checks in `tools/`), and the module agents only where a model
asks a module for a new part.

**Status:** Decided 2026-12-20: Model 6, built (content-manager, 2026-12-23, read as code: one left column with a person's places, Today first, then the Calendar, Map and To-do an owner switches on under Manage > Left nav and each person may hide in Profile, and the project cards and deck in place of the switcher; #1912, #1922, #1959 and the later passes; documented in [architecture-navigation](../architecture/architecture-navigation.md) and [userguide-spaces](../userguides/userguide-spaces.md), "The left column"), as a try build. Thomas's words: "build model 6. It is at least a
step in the right direction." On 2026-12-21 he chose cards in place of Model 6's switcher
([plan-left-nav-cards](plan-left-nav-cards.md)). The other models stay below as the record of what was weighed. He then answered Model 6's
four questions himself (2026-12-20), changing two of the planner's leans (see "Decided 2026-12-20" under Model 6). Before the decision this was an
exploration, 2026-12-19. Drafted by product-planner after Thomas's answers to
[plan-top-level](plan-top-level.md) the same day. His words: "have an agent explore the models that might work for our
product and present me options, including visual representations", and "the top level might now even be the best
option". Earlier the same day: "We are trying to determine what the top level is for... we need to think through the
larger model and information architecture. Right now it serves as a project switcher and a path into
settings/profile/notification. The sidebar is the nav for project level. My thought might possibly make sense one level
up." And, of the master view: "a dedicated view that spans all of the users projects and gives them insights specific to
the work to be done". This document lays out five models for him to react to (six since 2026-12-20). It asks him nothing; every lean in it is
the planner's, marked as such. Read as code only, against `main` at `5c44b986`; nothing was run and no page was looked
at live. A drawn version of every sketch, light and dark, is a single HTML page the project manager hands Thomas with
this plan (not in the repository).

Updated 2026-12-20 after Thomas reviewed the five models. He decided that every model assumes the left nav can fold as it
does today (decision below), and asked for a sixth model, which this update adds as Model 6. His words on the fold: "for
any of these options, I want it to be able to be collapsed like it does today. So assume that that left rail can
collapse." His concern with Model 5, as the project manager relayed it: the rail's letter icons have to be learned, and
with many projects that gets hard. Model 6 is drawn from his description and is not yet explored beyond this document;
nothing about it is decided.

## Why

Chameleon has four levels a person moves through: the **environment** (what they sign in to), a **space** (a trip, a
project, a campaign), the **canvas** inside a space (its workspaces, as tabs or left nav rows), and a **module** on the
canvas (Chat, Project, Budget). Each level has grown its own navigation at a different time, and the one above a space
has grown least. Before a cross-project view can be placed, the levels need one model: what each level is for, where a
person lands, where the switcher, settings, profile and notices sit, and what the sidebar does at each level.

## What it is today

Read as code and from the architecture document ([architecture-navigation](../architecture/architecture-navigation.md)).

| Level | Where it is drawn | What it holds |
|---|---|---|
| Environment | The top bar (`renderTopbar()` in `public/brand.js`; slots in `public/primary-nav.js`) and Home (`/`, `public/space.html`, `public/today.js`) | The logo and the environment's name (one link Home); outside a space, the Home word with its switcher caret (`spaces-slot`) and the page's anchor; the bell; your picture and the profile menu. Home is Today's greeting, one next step with **Then** lines, **This week**, and one card per space ordered by attention, each leading to its overview (`/?overview=<space id>`) |
| Environment pages | The profile menu | **Global Calendar**, **Global Map**, **Global To-do** (the destinations, `server/destinations.js`, `public/destination.html`), **Manage** for owners and the admin, View profile, Dark mode, Sign out |
| Space | The full-width top bar, and the left nav (`public/space-nav.js`, [plan-left-nav-layout](plan-left-nav-layout.md)) | The switcher at the nav's top (the spaces, **New <space word>**, **Leave**), the workspaces, **New workspace**, Set up at the foot; folds to a 56 px icon strip. The status strip (phases) across the work area; Chat on the right |
| Canvas | Inside a space | The workspace shown: its modules in panels or windows |
| Module | On the canvas, popped out, or its own page (`/modules/<id>`) | Its objects; its tools in the top bar's right end |
| Phone | Decided, not built ([plan-phone-app](plan-phone-app.md), decisions 2 and 6) | Outside a space an **app bar**: Today, the Home word, (+) Add, Inbox, Me. Inside a space the **space bar** (four module buttons and a switcher, plan-phone-experience decision 16) |

What is already cross-space: `GET /api/today` (`server/today.js`) returns the person's `next`, `needs`, `on`, `week`,
`changed`, `notices` and a row per space (phases, pace, facts, doors, needs, changed, finished), and the three
destinations read across the person's spaces. Every one of them reads through `readableSpacesOf` and `refScope`.

Three things stand out:

1. **The environment's own pages are hidden.** Calendar, Map and To-do across spaces are three lines in the profile
   menu, after Dark mode, under the word "Global" (plan-one-bar decision 6). A person who does not open that menu does
   not know they exist.
2. **The two levels have different shapes.** Inside a space there is a left nav; on Home there is none (plan-left-nav-layout
   decision 6, "fine for now"). So moving from Home into a space changes the whole frame of the page, not just its
   content.
3. **The switcher lives in two places.** Outside a space it is the caret beside the Home word in the top bar; inside a
   space it is the row at the top of the left nav.

## Decisions

No model is chosen by this document. One decision was made while reviewing it:

- **Every model assumes the left nav can fold, as it does today** (Thomas, 2026-12-20). Whatever column a model puts on
  the left (a space's nav, the hub's nav, the tree, the rail, Model 6's single column) folds the way the space's nav folds
  now (plan-left-nav-layout decision 2 and step 5): the fold button narrows it to a 56 px icon strip with tooltips, the
  choice is remembered in the browser (`app.spaceNav`), and from 641 to 1200 px it starts folded until the person chooses
  (decision 9). Reason: Thomas wants the canvas width back on demand in any model, as now. Each model's cost below says what
  folding gives and takes away in it.

These, made earlier, bind every model below:

- **An owner sees only the spaces they are in** (plan-top-level, decision 1, 2026-12-19). Every cross-space view in
  every model reads through `readableSpacesOf` and `refScope`: a space the person is not a member of never shows, a
  module their role cannot read there names nothing, and guests have no top level.
- **The environment is "just the entity that holds a collection of users"** (plan-top-level, decision 2). No model
  treats it as a company with a portfolio.
- **One place to land, not two** (plan-today decision 1): Today is the middle of Home.
- **Projects are gateways, and a card leads to the project overview** (plan-home-vision, the status line's words and
  decision 5).
- **Decision support is the spine; only marks that change a decision** (plan-home-vision decisions 2 and 3).
- **The left nav in a space** (plan-left-nav-layout decisions 1, 2 and 14): the switcher, the workspaces, no module rows,
  Set up at the foot, folding to an icon strip. **Home has no left nav, "fine for now"** (decision 6).
- **The phone has two levels** (plan-phone-app decision 2): the app bar outside a space, the space bar inside. **The app
  bar's places are Today, the Home word, (+) Add, Inbox, Me** (decision 6). **A template's phone profile** chooses `lead`
  (`next`, `needs` or `on`) and `add` (decision 9), and is built (`PHONE_KEYS` in `server/templates.js`).

Where a model would change one of these, its section says so.

## How to read the sketches

Every model is drawn with the same environment so they compare: the environment is named **Studio**, the Home word is
**Projects**, and the person, Mia, is in four spaces: **Kitchen remodel** (behind, 2 need her), **Linden Bakery** (1
late), **Portugal** (a trip, flights Saturday) and **The Salt Crown** (a campaign, a call live now). `(K)` is a space's
initial on a neutral disc, `(me)` is your picture, `[ ]` is a button, `>` opens something, `v` is a menu. Desktop
sketches are about 1280 px wide; phone sketches are 390 px. The figures are sample words, not data.

## Model 1: A switcher and a thin top level (today, as the baseline)

The top level is a doorway. A person lands on Home, which tells them the one next thing and shows their spaces as cards;
they pick a space and do their work inside it. The environment's own pages stay in the profile menu, and the switcher
stays in two places. This is what is built, finished as plan-home-vision plans (named changes, the overview, the visual
pass) and, if wanted, with plan-top-level's list view of the cards. Nothing about the levels changes.

**Desktop, on Home:**

```
+------------------------------------------------------------------------------+
| (S) Studio  | Projects v                                     bell  (me) v    |
+------------------------------------------------------------------------------+
|   Friday, December 19. Good morning, Mia. 3 things need you.                 |
|   +----------------------------------------------------------------------+   |
|   | NEXT  The Salt Crown: 3 people are in a call             [ Join ]    |   |
|   | Then  Approve the quote, due today . Kitchen remodel             >   |   |
|   | Then  Proofread the menu page, 2 days late . Linden Bakery       >   |   |
|   +----------------------------------------------------------------------+   |
|   THIS WEEK   Fri    Sat [Flight]   Sun    Mon    Tue    Wed    Thu         |
|   +--------------------------------+  +--------------------------------+     |
|   | (K) Kitchen remodel 2 need you |  | (L) Linden Bakery  1 late      |     |
|   | Plan | Demo |[Rough-in]| Tiling |  | 3 finished this week           |     |
|   | Behind by 5 days               |  | [To-do 1] [Docs] [Calendar]    |     |
|   | [Project] [Budget] [Docs]      |  +--------------------------------+     |
|   +--------------------------------+  Quiet: Portugal . The Salt Crown  v    |
+------------------------------------------------------------------------------+
   (me) v opens: View profile . Dark mode . Global Calendar . Global Map .
                 Global To-do . Manage . Sign out
```

**Desktop, in a space:**

```
+------------------------------------------------------------------------------+
| (S) Studio                              (faces) 3 here  bell  (me)  gear     |
+------------------+-----------------------------------------------+-----------+
| (K) Kitchen re.. v| Plan | Demolition |[Rough-in]| Tiling | Finish |          |
|------------------+-----------------------------------------------+   Chat    |
| > Workspace      |                                               |           |
|   Calendar       |                 the canvas                    |           |
|   Documents      |            (modules in panels)                |           |
| + New workspace  |                                               |           |
|                  |                                               |           |
| Set up        << |                                               |           |
+------------------+-----------------------------------------------+-----------+
```

**Phone (390 px), the app bar as decided:**

```
+----------------------------------+
| (S) Studio              (me)     |
| NEXT  The Salt Crown: in a call  |
| [ Join                         ] |
| Then  Approve the quote        > |
| Then  Proofread the menu page  > |
| THIS WEEK  F [S] S M T W T       |
| +------------------------------+ |
| | (K) Kitchen remodel  2 need  | |
| | Behind by 5 days           > | |
| +------------------------------+ |
| | (L) Linden Bakery  1 late  > | |
+----------------------------------+
| Today | Projects | (+) | Inbox | Me |
+----------------------------------+
```

**What lives at each level:**

| Level | Holds |
|---|---|
| Environment | Home (Today plus the cards); the destinations and Manage in the profile menu; the bell |
| Space | The overview (between Home and the canvas), the left nav, the status strip, Chat |
| Canvas | The workspace shown |
| Module | Its objects and tools |

**Moving between levels.** Into a space: a card, its overview's **Open**, a module button on the card, the Home word's
caret, or a row in Today that opens an object in its space. Back: the logo or the environment's name. Between spaces: the
switcher at the top of the left nav.

**Per template:** the same in every template; Home's words follow the template (Trips, Campaigns), and plan-home-vision's
`homeView` direction (not decided) would let each template choose what its cards say.

**Cost from what exists:** none for the model itself. Its remaining steps are already planned elsewhere
(plan-home-vision phases, #1823, the list view in plan-top-level). The fold is as built: the space's nav folds from
232 px to its 56 px strip; Home has no left nav, so there is nothing to fold there.

**Risks:** Thomas has called the top level "an empty promise", and this model leaves it as it is. The cross-space pages
stay hidden in a menu. A dedicated cross-project view has no place in it except as another card or another menu line.

**Strengths:** nothing to build or relearn; one landing; the canvas keeps every pixel; matches the phone app bar.
**Weaknesses:** the level a person lands on has no navigation of its own; the frame changes on entering a space; the
switcher is in two places; the cross-project view Thomas described does not fit.

## Model 2: The top level as the person's work hub

The top level becomes a place with its own left nav, the same piece and the same width as a space's. At the top of it,
**the person's own pages**: Today (the landing, as now), **My work** (the dedicated view across every space the person
is in, about the work to be done), Calendar, To-do and Map (the destinations, out of the profile menu). Below them, the
person's spaces, one row each with what needs them. A space's row opens its overview, and entering a space swaps the hub's
nav for the space's own nav, with **< All work** at its top. So the sidebar is the navigation at both levels, and at each
level it lists only that level's places.

**My work, what it would carry** (only what `GET /api/today` reads now or plan-home-vision already plans):

- **At risk:** the spaces behind pace (`spaces[].pace`), each with why (late objects, the phase it holds up when phase 3
  of plan-home-vision lands).
- **Needs you:** every open thing across spaces, grouped by space or by day, not capped at the hero's few rows.
- **Coming up:** the next two weeks of what is due and what is on (`week`, `on`).
- **Moving:** finished this week per space, against last week only where last week had a count (plan-home-vision
  decisions 11 and 13).
- **Changed since your last visit:** named changes per space, once #1823 lands.

Not possible today, and not drawn: "waiting on others" (To-do has no assignee, plan-today decision 6) and any sum of money
across spaces (each space has its own currency).

**Desktop, on My work:**

```
+------------------------------------------------------------------------------+
| (S) Studio                                                   bell  (me) v    |
+------------------+-----------------------------------------------------------+
|  Today           |  My work                       [ By project | By day ]    |
| >My work      5  |                                                           |
|  Calendar        |  AT RISK                                                  |
|  To-do        4  |  (K) Kitchen remodel  Behind by 5 days                    |
|  Map             |      Floor tiles ordered 5 days late; holds up Tiling   > |
|                  |                                                           |
|  PROJECTS        |  NEEDS YOU  5                                             |
|  (K) Kitchen r. 2|  Kitchen remodel   Approve the quote      due today     > |
|  (L) Linden B.  1|                    Order the floor tiles  5 days late   > |
|  (P) Portugal    |  Linden Bakery     Proofread the menu     2 days late   > |
|  (C) Salt Crown *|  Portugal          Vote: Where do we eat? closes tonight> |
|  All projects    |                                                           |
|                  |  COMING UP  Sat  Flight to Lisbon 08:40 . Portugal        |
|                  |             Mon  Tiling starts . Kitchen remodel          |
|  Manage          |  MOVING     Linden Bakery 3 finished, 1 more than last wk |
+------------------+-----------------------------------------------------------+
```

`*` is a live call. **All projects** is Home's cards (the Home word's page).

**Desktop, in a space** (the nav swaps; the rest is plan-left-nav-layout as built):

```
+------------------------------------------------------------------------------+
| (S) Studio                              (faces) 3 here  bell  (me)  gear     |
+------------------+-----------------------------------------------+-----------+
| < All work       | Plan | Demolition |[Rough-in]| Tiling | Finish |           |
| (K) Kitchen re.. v+-----------------------------------------------+   Chat    |
| > Workspace      |                                               |           |
|   Calendar       |                 the canvas                    |           |
|   Documents      |                                               |           |
| + New workspace  |                                               |           |
| Set up        << |                                               |           |
+------------------+-----------------------------------------------+-----------+
```

**Phone (390 px).** The app bar is decided and has no place for My work, so it sits inside Today as a second view:

```
+----------------------------------+
| (S) Studio              (me)     |
| [ Now | My work ]                |
| AT RISK                          |
| (K) Kitchen remodel  behind 5d > |
| NEEDS YOU  5                     |
| Approve the quote  today       > |
|   Kitchen remodel                |
| Proofread the menu  2d late    > |
|   Linden Bakery                  |
| Vote: Where do we eat?         > |
|   Portugal . closes tonight      |
+----------------------------------+
| Today | Projects | (+) | Inbox | Me |
+----------------------------------+
```

**What lives at each level:**

| Level | Holds |
|---|---|
| Environment | A left nav: Today, My work, Calendar, To-do, Map, then the spaces, All projects, Manage at the foot. The bell and the profile stay in the top bar |
| Space | The space's left nav with **< All work** at its top; the overview; the status strip; Chat |
| Canvas | The workspace shown |
| Module | Its objects and tools |

**Moving between levels.** Into a space: its row in the hub's nav (to its overview), a card on All projects, or any row in
My work (into that space with only that module open, as `openRef` does now). Back: **< All work** at the top of the
space's nav, or the logo. Between spaces: the switcher in the space's nav, as now.

**Per template:**

| Template | My work leads with | Notes |
|---|---|---|
| Projects | At risk and Needs you | The strongest fit: a leader over several projects |
| Travel | Coming up (the next trip's days) | A family has one or two trips; My work is short |
| Gaming | Coming up (the next session) | Little to do between sessions; the hub is mostly a calendar |
| School, Education | Needs you (work due across classes) | Fits well; "who is behind" needs per-person progress, which core lacks |
| Mentoring | Coming up (next sessions), steps due | Fits |
| Social | Almost nothing | The hub would be nearly empty; Today and the spaces are enough |

**Cost from what exists:** the hub's nav reuses `public/space-nav.js` as a second list (size M, experience-design, core
lane since it is `public/`). The destinations move from the profile menu into it (`destinationTools()` in
`public/primary-nav.js` already builds their entries; size S). My work is a page drawn from `GET /api/today` (size M); if
its rows must go past what Today returns, the read gains a longer form, the same rule (size S, server-development). No
new sight. Folding: both navs (the hub's and the space's) are the same piece, so both fold to the 56 px strip as today;
folded, the hub's space rows become initials on discs, so the names are lost until the person unfolds it.

**Risks:** it changes plan-left-nav-layout decision 6 (Home has no left nav). My work and Today say much the same thing in
two places unless their jobs are kept apart (Today: what now; My work: everything open and what is at risk), which
strains plan-today decision 1. My work overlaps the To-do destination (To-do is one module's tasks; My work is every
module's open things). On a phone it hides behind a second view in Today.

**Strengths:** gives Thomas's cross-project view a real place; the sidebar has the same job at both levels; the hidden
destinations become visible; all built from reads that exist; no new sight. **Weaknesses:** two summary pages (Today, My
work) risk saying the same thing; the hub's nav repeats the space list that All projects also shows; thin for Social and
Gaming.

## Model 3: The top level is where work happens, and spaces are lenses

The top level stops being a way in and becomes the main place a person works. There is one work area for the whole
environment, with views across modules (a list of everything open, a calendar, a board, a map), and a row of lenses
along the top: **All** and one per space. Picking a lens filters every view to that space; it does not take the person
anywhere. A space as a place (its call, Chat, whiteboard, its canvas of workspaces) is still there, but it is reached on
purpose, for working together live, through **Go to <space>** on a lens. This is the shape of tools such as Linear's "My
issues" or Asana's "My tasks", carried across every module. The destinations (Calendar, Map, To-do) are already this
model in a small way: one module's view across spaces, with a filter per space.

**Desktop:**

```
+------------------------------------------------------------------------------+
| (S) Studio  [ List | Calendar | Board | Map ]                bell  (me) v    |
+------------------------------------------------------------------------------+
| Lens: [All] [Kitchen remodel 2] [Linden Bakery 1] [Portugal] [Salt Crown *]  |
+------------------------------------------------------------------------------+
|  OPEN, ALL PROJECTS                                          [ + Add  v ]    |
|  ( ) Approve the quote            Kitchen remodel   Project   due today      |
|  ( ) Order the floor tiles        Kitchen remodel   To-do     5 days late    |
|  ( ) Proofread the menu page      Linden Bakery     Documents 2 days late    |
|  ( ) Vote: Where do we eat?       Portugal          Polls     closes tonight |
|  ( ) Book the Lisbon hotel        Portugal          Itinerary Fri            |
|  ( ) Session prep: the Tide Court The Salt Crown    To-do     Mon            |
|                                                                              |
|  (lens = one space: the same views, plus [ Go to Kitchen remodel > ])        |
+------------------------------------------------------------------------------+
```

**Phone (390 px).** The app bar's Home-word place becomes the work list; this changes plan-phone-app decision 6:

```
+----------------------------------+
| (S) Studio              (me)     |
| [All][Kitchen 2][Linden 1][Po..> |
| [ List | Calendar | Map ]        |
| ( ) Approve the quote    today > |
|     Kitchen remodel . Project    |
| ( ) Order the floor tiles  5d  > |
|     Kitchen remodel . To-do      |
| ( ) Proofread the menu   2d    > |
|     Linden Bakery . Documents    |
+----------------------------------+
| Today | Work | (+) | Inbox | Me  |
+----------------------------------+
```

**What lives at each level:**

| Level | Holds |
|---|---|
| Environment | The work area: views across modules and spaces, the lens row, Add (which must ask which space), Today |
| Space | A lens on the environment's work, plus the place for working together: the call, Chat, the canvas |
| Canvas | Only for live and deep work: a whiteboard, a document, the call |
| Module | Each module needs a view that reads across spaces, not only one that reads one space |

**Moving between levels.** A lens is a filter, not a move: the person stays on the same page. **Go to <space>** (or
joining a live call) enters the space. Back: the logo, or the **All** lens.

**Per template:**

| Template | Fit |
|---|---|
| Projects | Good: work across clients and jobs in one list |
| School | Good for a student (homework across classes); poor for a teacher, whose class is a place |
| Travel | Mixed: a trip is a world of its own (its days, its people, its currency); a list across trips is rarely the job |
| Education, Mentoring | Mixed: sessions are together, steps are personal |
| Gaming | Poor: a campaign is a place you go to play; the session is a call |
| Social | None: there is no work |

**Cost from what exists:** the largest by far (size XL, across server, pages and every module). Each module needs a
part that reads across spaces; only Calendar, Maps, Places and To-do have one (`surfaces.destination`). A Board or List
across modules needs every module's objects in a shared shape (the objects search with its summary fields is a start).
Add needs a space picker. The canvas, the call and Chat stay as they are. Folding: the work area has no left nav (the
lenses run across the top), so there is nothing to fold there; inside a space the space's nav folds as today.

**Risks:** it reverses the direction Thomas set on 2026-12-18, that projects are gateways and a card leads to the
project overview. It reverses plan-phone-app decision 6. Modules built to own one space's view would each need a second,
cross-space form; Chameleon's group work (the call, Chat, the whiteboard, the canvas) is in a space, so a person would
still go into spaces for the half of the product that is together. Mixing currencies, phases and words across templates
in one list loses each space's meaning.

**Strengths:** the most direct answer to "the top level as the main place a person works"; a person with many projects
never hunts; the destinations prove the pattern works for one module. **Weaknesses:** it splits the product in two (work
up here, together down there); it fits Projects and a student's School and little else; it is the most expensive and
touches every module.

## Model 4: One sidebar for both levels, always visible

There is one left nav on every page, a tree. Its top section is the environment: Today, Calendar, To-do, Map. Below, a
**Projects** section lists every space the person is in; the space open now is expanded in place to show its workspaces
and **New workspace**; the others stay folded to one row with their attention count. Settings sit at the foot. This is
the shape of Slack, Notion and Linear's sidebars. The top level does not change its pages (Home stays Today plus the
cards, or gains My work as in Model 2); it changes how a person sees where they are, since both levels are always in
view.

**Desktop, in a space:**

```
+------------------------------------------------------------------------------+
| (S) Studio                              (faces) 3 here  bell  (me)  gear     |
+--------------------+---------------------------------------------+-----------+
|  Today          5  | Plan | Demolition |[Rough-in]| Tiling | Fin..|           |
|  Calendar          +---------------------------------------------+   Chat    |
|  To-do          4  |                                             |           |
|  Map               |               the canvas                    |           |
|  PROJECTS        + |                                             |           |
|  v (K) Kitchen r. 2|                                             |           |
|     > Workspace    |                                             |           |
|       Calendar     |                                             |           |
|       Documents    |                                             |           |
|     + New workspace|                                             |           |
|  > (L) Linden B.  1|                                             |           |
|  > (P) Portugal    |                                             |           |
|  > (C) Salt Crown *|                                             |           |
|  Set up  Manage << |                                             |           |
+--------------------+---------------------------------------------+-----------+
```

**Phone (390 px).** The app bar is unchanged; the tree is a drawer from the top bar's menu button:

```
+----------------------------------+
| = (S) Studio            (me)     |
+-----------------------+          |
| Today              5  |  (page   |
| Calendar              |   behind,|
| To-do              4  |   dimmed)|
| Map                   |          |
| PROJECTS              |          |
| v Kitchen remodel  2  |          |
|    > Workspace        |          |
|      Documents        |          |
| > Linden Bakery    1  |          |
| > Portugal            |          |
+-----------------------+----------+
| Today | Projects | (+) | Inbox | Me |
+----------------------------------+
```

**What lives at each level:**

| Level | Holds |
|---|---|
| Environment | The tree's top section and the Projects heading (which opens Home's cards); Today as the landing |
| Space | Its row in the tree, expanded while open: its workspaces, New workspace; Set up at the foot |
| Canvas | The workspace shown |
| Module | Its objects and tools |

**Moving between levels.** Every level is one press away in the tree: a space's row enters it (and expands it), a top
row leaves the space. No back button is needed; the tree shows where you are. The switcher's menu is no longer needed
wider than a phone.

**Per template:** the same tree in every template. It suits a person with three to ten spaces (Projects, School, a
travel business). With one space (a family's single trip, a gaming group's one campaign) the tree is mostly empty
headings; with thirty spaces it is a long scroll unless spaces can be pinned or folded.

**Cost from what exists:** size M, experience-design. `public/space-nav.js` gains the environment section and the space
rows; Home gains the nav; the destinations move out of the profile menu (`destinationTools()`); the switcher's menu is
kept for the phone only. Counts come from Today's `spaces` rows. No new read, no new sight. Folding: the tree folds to
the 56 px strip as today, but a folded tree is a column of initials (the top rows, every space, the open space's
workspaces), so it keeps the levels and loses the names; the folded tree is close to Model 5's rail.

**Risks:** it changes plan-left-nav-layout decision 6 (Home has no left nav) and the switcher of decision 1. The nav is
232 px on every canvas page, beside Chat on the right, so the canvas is narrower everywhere (it folds to 56 px, decision
2, but then the tree is icons only and loses the space names). A tree is about places, not work: it shows where to go, not
what needs doing, so it does not by itself give Thomas's cross-project view.

**Strengths:** the plainest answer to "the sidebar might make sense one level up"; a person always sees both levels; no
back button; cheap. **Weaknesses:** costs canvas width on every page; scales poorly at both ends (one space, thirty
spaces); does not answer what the top level is for, only how to reach it.

## Model 5: The app rail, the same places on every screen (the planner's own)

The phone's app bar, already decided, becomes the model for every screen. Wider than a phone it is a 56 px **rail** down
the left edge with the same places in the same order: **Today**, the Home word, **(+) Add**, **Inbox**, then a divider
and one icon per space (its initial or picture, with a dot when it needs you and a mark when a call is live), and **Me**
at the foot. The rail is always there. Inside a space, the space's own left nav (plan-left-nav-layout, as built) sits
beside the rail; it is the space level's navigation, and the rail is the environment's. On a phone the rail is the app
bar along the bottom, and inside a space the space bar takes its place (decision 2), so the phone and the desktop are the
same two levels drawn for their screens. **Today** grows into the hub: what leads is the template's choice
(`phone.lead`, already built: `next`, `needs` or `on`), and below it the cross-project view of the work, as Model 2's My
work. Calendar, Map and To-do become views inside Today (Now, Work, Calendar, Map), not menu lines.

**Desktop, on Today (the hub):**

```
+------------------------------------------------------------------------------+
|    | (S) Studio                                              bell  (me)     |
+----+-------------------------------------------------------------------------+
| T  |  Today      [ Now | Work | Calendar | Map ]                            |
| P  |                                                                         |
|(+) |  NEXT  The Salt Crown: 3 people are in a call              [ Join ]     |
| In3|                                                                         |
|----|  AT RISK   (K) Kitchen remodel  Behind by 5 days; holds up Tiling   >   |
|(K)o|  NEEDS YOU  Approve the quote, today . Kitchen remodel             >   |
|(L)o|             Proofread the menu page, 2 days late . Linden Bakery   >   |
|(P) |             Vote: Where do we eat?, closes tonight . Portugal      >   |
|(C)*|  THIS WEEK  Fri   Sat [Flight to Lisbon]   Sun   Mon [Tiling]   Tue    |
|    |  MOVING     Linden Bakery 3 finished this week                         |
| Me |                                                                         |
+----+-------------------------------------------------------------------------+
  T Today . P Projects (the Home word) . (+) Add . In Inbox . (K) a space,
  o needs you, * a live call . Me: profile, Manage, Dark mode, Sign out
```

**Desktop, in a space** (the rail stays; the space's nav beside it):

```
+------------------------------------------------------------------------------+
|    | (S) Studio                          (faces) 3 here  bell  (me)  gear    |
+----+----------------+------------------------------------------+-------------+
| T  | Kitchen remodel| Plan | Demolition |[Rough-in]| Tiling | Fi.|             |
| P  |----------------+------------------------------------------+    Chat     |
|(+) | > Workspace    |                                          |             |
| In3|   Calendar     |              the canvas                  |             |
|----|   Documents    |                                          |             |
|[K]o| + New workspace|                                          |             |
|(L)o|                |                                          |             |
|(P) |                |                                          |             |
|(C)*| Set up      << |                                          |             |
| Me |                |                                          |             |
+----+----------------+------------------------------------------+-------------+
```

`[K]` is the space you are in.

**Phone (390 px)** (the app bar as decided; Today's views as a switch):

```
+----------------------------------+
| (S) Studio                       |
| [ Now | Work | Calendar | Map ]  |
| NEXT  The Salt Crown: in a call  |
| [ Join                         ] |
| AT RISK                          |
| (K) Kitchen remodel  behind 5d > |
| NEEDS YOU                        |
| Approve the quote  today       > |
| Proofread the menu  2d late    > |
+----------------------------------+
| Today | Projects | (+) | Inbox | Me |
+----------------------------------+
```

**What lives at each level:**

| Level | Holds |
|---|---|
| Environment | The rail (Today, the Home word, Add, Inbox, the spaces, Me); Today as the hub with its views; the Home word's page as the cards |
| Space | The space's left nav beside the rail; the overview; the status strip; Chat |
| Canvas | The workspace shown |
| Module | Its objects and tools |

**Moving between levels.** Into a space: its icon in the rail (to its overview the first time, to where the person left
it after that), or any row in Today. Back: **Today** or the Home word in the rail. Between spaces: the rail's icons, which
are the switcher made visible; the left nav's switcher menu stays for the phone and for anyone with more spaces than the
rail holds.

**Per template** (the rail is the same; Today's lead and views follow the template):

| Template | Today leads with (`phone.lead`) | Views offered |
|---|---|---|
| Projects | `needs` | Now, Work, Calendar |
| Travel | `next` (the next trip's next thing) | Now, Calendar, Map |
| Gaming | `next` (the next session, or the live call) | Now, Calendar |
| School, Education | `needs` (work due across classes) | Now, Work, Calendar |
| Mentoring | `on` (today's sessions) | Now, Calendar |
| Social | `on` (who is around, what is on) | Now |

**Cost from what exists:** size M to L. The rail and the phone's app bar are one shared piece drawn from one list of
places (plan-phone-app already plans `public/phone-bar.js` this way; building it once for both is the reuse). Today gains
a view switch (`host.ui.viewSwitch`'s look, as the destination page's bar uses); Calendar and Map as views reuse the
destination parts (`mountModule` with `destination`). The space icons and their marks come from Today's `spaces` rows
(`needs`, `faces`, a live call). The template's choice is the built `phone.lead`, read for desktop as well. No new read
and no new sight; the Work view is Model 2's My work. Folding: the rail is already 56 px, the width of today's folded
strip, so it has nothing to fold into; the space's nav beside it folds from 232 px to 56 px as today. Open in a space, the
left chrome is 288 px (56 plus 232); folded, 112 px (56 plus 56). Whether the rail itself can also hide is not decided.

**Risks:** it changes plan-left-nav-layout decision 6 and moves the destinations out of the profile menu. Three columns
of navigation chrome in a space (rail, space nav, Chat) is the most of any model; the space nav folding (decision 2)
eases it. A rail of icons alone is hard to read with many spaces whose initials match; names show only on hover. Reusing
`phone.lead` for desktop widens a block named for the phone.

**Strengths:** one model across the phone and the desktop, already decided for the phone; the switcher becomes visible
and carries status; the sidebar's job is one level up (the rail) while the space keeps its own nav; Today becomes the hub
without a second summary page; templates choose what leads with a block that exists. **Weaknesses:** the most chrome in a
space; icons over names; Today carries more, so its views must stay distinct.

## Model 6: One column, your places above and one project below (Thomas's, 2026-12-20)

Asked for by Thomas on 2026-12-20, after Model 5; drawn here from his description, not yet explored further. There is one
left column on every page, the width of today's space nav (232 px), and it folds to the 56 px strip as today. It has two
parts, and they never swap:

- **Your places**, fixed at the top and chosen by the person in their profile: **Today** is always on (it is the person's
  own dashboard, the Home page designed earlier); **Calendar** and **To-do** are on by default; **Map** and any other
  module's place are off by default. Only places the person may read are offered. The destinations move here out of the
  profile menu.
- **The project**, below a divider: a **project switcher** that shows one project at a time by its name, with that
  project's own nav beneath it: its workspaces, **New workspace**, and **Set up** at the foot. This is today's space nav
  (plan-left-nav-layout decisions 1, 2 and 14), unchanged except that it sits under your places. The switcher's menu lists
  the other projects by name, with their marks, and holds **All projects** (Home's cards), **New <space word>** and
  **Leave**, as the switcher's menu does now.

So the environment level and the space level share one column: the top part is the environment's, the bottom part is one
space's. Nothing replaces anything when a person enters or leaves a space; only the highlighted row moves.

**Desktop, in a space:**

```
+------------------------------------------------------------------------------+
| (S) Studio                              (faces) 3 here  bell  (me)  gear     |
+--------------------+---------------------------------------------+-----------+
|  Today          5  | Plan | Demolition |[Rough-in]| Tiling | Fin..|           |
|  Calendar          +---------------------------------------------+   Chat    |
|  To-do          4  |                                             |           |
|  Map               |               the canvas                    |           |
|--------------------|                                             |           |
|  PROJECT       o2  |                                             |           |
|  Kitchen remodel v |                                             |           |
|  > Workspace       |                                             |           |
|    Calendar        |                                             |           |
|    Documents       |                                             |           |
|  + New workspace   |                                             |           |
|                    |                                             |           |
|  Set up         << |                                             |           |
+--------------------+---------------------------------------------+-----------+
  o2: two other projects need you (a planner's suggestion, see the risks).
  << folds the whole column to the 56 px strip.
```

**Desktop, the switcher open** (names, not icons; the projects ordered by what needs you, as Home's cards are):

```
|  Kitchen remodel v |
+--------------------+-------------------------------+
|  Find a project                                    |
|  Kitchen remodel        2 need you        (open)   |
|  Linden Bakery          1 late                     |
|  Portugal               Vote closes tonight        |
|  The Salt Crown         * call live now            |
|  ------------------------------------------------  |
|  All projects                                      |
|  + New project                                     |
|  Leave Kitchen remodel                             |
+----------------------------------------------------+
```

**Desktop, on Today** (the same column; with no project open the switcher shows no project, only its prompt to pick one,
and the page is the person's own dashboard; the planner's sketch below still draws a project under the divider and is to be
read without it):

```
+------------------------------------------------------------------------------+
| (S) Studio                                                   bell  (me) v    |
+--------------------+---------------------------------------------------------+
| >Today          5  |  Friday, December 19. Good morning, Mia.                |
|  Calendar          |  NEXT  The Salt Crown: 3 people are in a call  [ Join ] |
|  To-do          4  |  Then  Approve the quote, due today . Kitchen r.     >  |
|  Map               |  Then  Proofread the menu page, 2 days late . Linden >  |
|--------------------|  THIS WEEK  Fri  Sat [Flight]  Sun  Mon [Tiling]  Tue   |
|  PROJECT       o2  |  +-----------------------------+ +--------------------+ |
|  Kitchen remodel v |  | (K) Kitchen remodel  2 need | | (L) Linden Bakery 1| |
|    Workspace       |  | Behind by 5 days            | | 3 finished         | |
|    Calendar        |  +-----------------------------+ +--------------------+ |
|    Documents       |                                                         |
|                    |                                                         |
|  Set up         << |                                                         |
+--------------------+---------------------------------------------------------+
```

**Desktop, folded** (56 px, as today's strip; icons with tooltips):

```
+----+------------------------------------------------------------+-----------+
| T 5| Plan | Demolition |[Rough-in]| Tiling | Finish              |           |
| Ca |------------------------------------------------------------+   Chat    |
| Td4|                                                            |           |
| Mp |                     the canvas                             |           |
|----|                                                            |           |
|(K)v|  the open project's disc: its switcher, its menu by name   |           |
| W  |                                                            |           |
| Ca |                                                            |           |
| Dc |                                                            |           |
|    |                                                            |           |
| >> |                                                            |           |
+----+------------------------------------------------------------+-----------+
```

Folded, the open project shows as one disc, as the folded space nav does now; its menu still lists every project by name, so
the only letter a person reads is the one for the project they are in.

**Phone (390 px).** The app bar stays as decided (Today, the Home word, (+) Add, Inbox, Me) and the space bar inside a
space. The column is the drawer from the top bar's menu button, which already draws the space nav with its switcher at the
top (plan-left-nav-layout step 6); Model 6 adds your places above it:

```
+----------------------------------+
| = (S) Studio            (me)     |
+-----------------------+          |
| Today              5  |  (page   |
| Calendar              |   behind,|
| To-do              4  |   dimmed)|
| Map                   |          |
|-----------------------|          |
| PROJECT           o2  |          |
| Kitchen remodel     v |          |
|   > Workspace         |          |
|     Calendar          |          |
|     Documents         |          |
| + New workspace       |          |
| Set up                |          |
+-----------------------+----------+
| Today | Projects | (+) | Inbox | Me |
+----------------------------------+
```

**What lives at each level:**

| Level | Holds |
|---|---|
| Environment | The column's top part (Today, Calendar, To-do, Map); Today as the landing; All projects (Home's cards) through the switcher's menu; the bell and the profile in the top bar |
| Space | The column's bottom part: the switcher showing its name, its workspaces, New workspace, Set up at the foot; the overview; the status strip; Chat |
| Canvas | The workspace shown |
| Module | Its objects and tools |

**Moving between levels.** Into a space: the switcher's menu (the person opts into a project there), a card on All
projects, or any row in Today. Back: a row in the top part (Today, Calendar). Between spaces:
the switcher's menu, two presses (open it, pick a name). No back button: the highlighted row says where the person is.

**Per template:** the same column in every template; the switcher's heading and **All projects** take the template's
words (Trips, Campaigns). With one space (a family's single trip, a gaming group's one campaign) the switcher is simply
that space's name and the column reads as today's space nav with four rows above it. With thirty spaces the column does not
grow: the menu gains a search field.

**Cost from what exists:** size M, experience-design (core lane, `public/`). `public/space-nav.js` already draws the
bottom part, the switcher and its menu; it gains the top part, and Home and the destination pages draw it too. The
destinations' entries come from `destinationTools()` in `public/primary-nav.js`; counts and the switcher's marks from
Today's `spaces` rows. No new read, no new sight. Folding: the whole column folds to the 56 px strip as today, so the canvas
width in a space is exactly today's (232 px open, 56 px folded); Home and the destination pages lose 232 px (or 56) they do
not lose now.

**Risks:**

- The other projects' state is behind the switcher. Models 4 and 5 show every project's mark in the column; Model 6 shows
  only the open one, so a call starting or a late task in another project is seen only in Today, the bell, or a mark on the
  switcher (the `o2` above is the planner's suggestion for that).
- Switching is two presses, not one. A person who moves between several projects many times a day pays that every time.
- With no project open (on Today, Calendar, To-do or Map) the project part shows no project: the switcher only invites a
  pick, and nothing is remembered as the last project used. Decided (Thomas, 2026-12-20).
- The top part pushes the workspaces down by four rows; a space with many workspaces scrolls sooner on a short screen.
- On the phone, the drawer's Today repeats the app bar's Today.

**Strengths:** names, not icons, so nothing to learn and nothing that grows hard with many projects; one column on every
page, so the frame never changes and nothing swaps; the least chrome of the models that change the left side (the same as
today in a space); the closest to what is built (today's space nav with a part above it). **Weaknesses:** one project in
view at a time; switching takes two presses; it does not by itself give Thomas's cross-project view, which still has to
live in Today (as Model 5's Work view) or as a row in the top part (as Model 2's My work).

**Decisions it touches:**

- plan-left-nav-layout decision 6 (Home has no left nav): **changes**, as in Models 2, 4 and 5.
- plan-left-nav-layout decisions 1, 2 and 14 (the switcher, the workspaces, Set up at the foot, the fold, no module rows):
  **kept**; the switcher moves down under the top part.
- plan-one-bar decision 6 (the destinations in the profile menu): **changes**; they move to the top part.
- plan-phone-app decisions 2 and 6 (two levels, the app bar's places): **kept**.
- plan-home-vision (projects are gateways; a card leads to the overview) and plan-today decision 1 (one landing): **kept**.

**How it compares to Models 2, 4 and 5.** It is closest to Model 4 and Model 2, and differs from each in one plain way:

- **Against Model 4 (the tree):** both keep both levels in one column at once. Model 4 lists every project and expands the
  open one in place; Model 6 shows one project at a time, the rest in the switcher's menu. So there is no tree to expand or
  fold, and the column is the same length with one project or thirty. Model 4 shows every project's status; Model 6 does not.
- **Against Model 2 (the work hub):** both put your places at the top and show names. Model 2 swaps the hub's nav for the
  space's nav on entering a space (with **< All work** to go back); Model 6 shows both parts together, so nothing swaps.
- **Against Model 5 (the app rail):** both keep your places always there and the space's nav beside them. Model 5 uses two
  columns (a 56 px rail of icons, then the space's nav) and a letter per project; Model 6 uses one column and names, so
  less chrome in a space (232 px against 288) and nothing to learn. Model 5 shows every project's mark and switches in one
  press; Model 6 shows one and switches in two. Model 5's desktop follows the phone's app bar; Model 6's desktop follows
  the phone's drawer, and the app bar stays as decided beside it.

**Decided 2026-12-20.** Thomas chose Model 6 and answered its four questions himself, changing two of the planner's leans:

1. With no project open (Today, Calendar, To-do, Map) the switcher shows no project. The page is the person's own
   dashboard (Today, the Home page designed earlier), and the person opts into a project with the switcher. Nothing is
   remembered as "last project used". Reason, in his words: "Would it not open to the users dashboard? ... You have your
   top level nav then can opt into a project with the switcher."
2. The top part is the person's choice, set in their profile. Today is always on, because it is the dashboard. Calendar and
   To-do are on by default. Map and any other module's place are off by default. Only places the person may read are
   offered. Inbox, My work and Manage are not added to it.
3. The switcher carries a mark when other projects need the person ("2 other need you", the `o2` above).
4. Picking a project opens it where the person left off.

**Decided 2026-12-21: the project part's look.** Thomas chose "Cards that open in place" ("build floating cards, option
4"): one card per project below your places, and in a project its card opens in place into its workspaces. The cards
replace the switcher drawn above; Model 6 stays the structure, and its four answers stand. The contract is
[plan-left-nav-cards](plan-left-nav-cards.md). Later the same day he replaced option 4 with cover cards and a deck out of a project, and one cover card
in a project; that plan holds the current design.

## Also considered: no top level

Thomas's "the top level might now even be the best option" is read in this document as openness to the top level
becoming the main place a person works (Models 2, 3 and 5). Another reading is that there should be no page above a space at all:
a person lands in the space they last used, or the one that needs them most, and everything across spaces is a panel
inside it (the bell, a "your other projects" strip). It is not drawn as a model because it contradicts plan-today
decision 1 and the phone's two levels (plan-phone-app decision 2), and because it fails the person with several spaces,
who is exactly the leader Thomas described. It works only where a person has one space, and Model 5 already lands well
there (Today's lead is that space's next thing).

## The models side by side

| | 1. Thin top level | 2. Work hub | 3. Spaces as lenses | 4. One sidebar tree | 5. The app rail | 6. One column, one project |
|---|---|---|---|---|---|---|
| What the top level is for | A doorway into spaces | The person's work across spaces, with its own nav | The main place to work | The top of one tree | The person's places, the same on every screen | The person's places, above the open project |
| Where a person lands | Home (Today and cards) | Today | The work list | Today | Today (the hub) | Today |
| The cross-project view | No place for it | My work, its own page | It is the whole top level | Not given by the model | Today's Work view | Not given by the model; Today or a top row |
| The switcher | Two places | Space rows in the hub's nav | Lenses | The tree | The rail's icons | One switcher, names, one project shown |
| The sidebar's job | Space level only | Both levels, swapped | None at top | Both levels at once | Rail for the environment, nav for the space | Both levels at once, one project |
| Destinations | Hidden in the menu | In the hub's nav | Views of the work area | In the tree | Views of Today | In the column's top part |
| Phone | As decided | As decided; My work inside Today | Changes decision 6 | As decided, plus a drawer | As decided, the same model | As decided, plus the drawer |
| Decisions it changes | None | Left nav decision 6 | Gateways (home-vision), phone decision 6 | Left nav decisions 1 and 6 | Left nav decision 6 | Left nav decision 6, one-bar decision 6 |
| Canvas width in a space | Full less the space nav (232 px, 56 folded) | The same as Model 1 | The same as Model 1 (the work area has no nav) | Less on every page (232 px, 56 folded) | Less by 56 px (288 open, 112 folded) | The same as Model 1 |
| Folded | The space nav's strip | Either nav's strip | Nothing to fold at the top | A strip of initials | The rail is already 56 px; the space nav folds | One strip; one project's disc |
| Size to build | None | M | XL, every module | M | M to L | M |
| New sight | None | None | None, but every module needs a cross-space part | None | None | None |
| Best fit | Any, thinly | Projects, School | Projects | Three to ten spaces | Every template | Any number of spaces, by name |
| Poorest fit | A leader of many projects | Social, Gaming | Gaming, Social, Travel | One space, or thirty | Many spaces with like names | A person switching between projects all day |

## The planner's honest read

This is analysis for Thomas to react to, not a decision.

There were five models only because five were drawn; the numbers are the order of drawing, not a ranking, and the
planner's lean happens to be Model 5 because the planner drew its own model last.

**Updated 2026-12-20, with Model 6.** Model 6 answers the two weaknesses this read gave Model 5: the icons (it uses names)
and the chrome in a space (one column, the same width as today). It is also the closest to what is built, since its bottom
part is today's space nav. What it gives up against Model 5 is every project's mark in view and one-press switching, and the
desktop no longer mirrors the phone's app bar (it mirrors the phone's drawer instead). The planner now reads Models 5 and 6
as level, and which leads turns on one question for Thomas: does a person need to see and reach every project at a glance
(Model 5), or is one project at a time, by name, enough (Model 6)? For a leader with a handful of projects who checks them
through Today, Model 6 is the plainer of the two; for one who hops between projects all day, Model 5. In either, Model 2's
My work belongs in Today as its Work view. The text below is the read as first written, before Model 6.

**Fits best: Model 5, with Model 2's My work as its Work view.** The phone's two levels and its app bar are already
Thomas's decisions; Model 5 is the only one where the desktop follows the same model instead of a different one, so a
person learns the product once. It puts the sidebar's job one level up without taking the space's own nav away, turns the
hidden switcher into a visible one that carries status, and gives the cross-project view a home inside Today rather than
a second summary page. Its pieces all exist or are already planned (`GET /api/today`, the destination parts, `phone.lead`,
the planned app bar). Its cost is chrome in a space, and that is where a first build should be looked at hardest.

**Close second: Model 2.** It carries the same hub and is easier to read (names, not icons), but the desktop and the phone
would be two models, and the swap of navs on entering a space keeps the "the frame changes" feeling that Model 1 has.

**Would rule out Model 3.** It answers "the top level as the main place a person works" most directly, and its useful part
already exists as the destinations. As a whole model it reverses the gateway direction Thomas set on 2026-12-18 and the
phone's app bar, needs a cross-space part from every module, and splits the product into work up here and working
together down there. It fits Projects and little else among the seven templates.

**Would rule out Model 4 as the model, and keep its idea.** Seeing both levels at once is good, but the tree costs canvas
width on every page and shows places, not work; Model 5's rail gives the same always-there levels in 56 px. Model 6 keeps
the same idea without the tree: both levels at once, one project at a time, at today's width.

**Would rule out Model 1 as the end state.** It is the baseline and costs nothing, but it leaves the top level as Thomas
described it, an empty promise, and has no place for the view he asked for.

## Reuse check

| Piece | What core has | Which of the three | Why |
|---|---|---|---|
| The cross-project read | `GET /api/today`, `readableSpacesOf`, `refScope` (`server/today.js`, `server/index.js`) | (1) use it; (2) a longer form of the same read only if My work must pass Today's rows | Every model reads the same rows under the same sight |
| A left nav at the top level (Models 2, 4) | `public/space-nav.js`, the left nav in a space | (2) extend core once: the same piece draws the top level's list | One nav piece, not a second sidebar |
| One column with your places above the project (Model 6) | `public/space-nav.js` draws the switcher, its menu, the workspaces, Set up and the fold; the phone drawer draws it (plan-left-nav-layout step 6) | (2) extend core once: the same piece gains the top part and is drawn on Home and the destination pages | The bottom part is built; no second nav |
| The rail and the app bar (Model 5) | Nothing built; `public/phone-bar.js` planned in plan-phone-app | (2) extend core once: one piece, drawn as a rail wide and as a bar on a phone | The phone's bar is being built anyway |
| The destinations' entries | `destinationTools()` in `public/primary-nav.js`, `GET /api/destinations` | (1) use them, drawn in a new place | No module change |
| Calendar and Map as views (Models 3, 5) | The destination parts (`surfaces.destination`, `mountModule` with `destination`) | (1) use them | Calendar, Maps, Places and To-do already have parts |
| A view switch on Today | The look of `host.ui.viewSwitch` (the destination page's bar uses it) | (1) use it | A shared drawn piece |
| What leads, per template | `phone.lead` in `server/templates.js` | (1) use it; (2) if it must say more for desktop, extend the block once | Built and checked by `tools/check-templates.mjs` |
| Space marks (needs, live call) | Today's `spaces` rows (`needs`, `faces`); `GET /api/presence` | (1) use them | Home's cards draw the same |
| Cross-space parts for every module (Model 3) | Only four modules have one | (3) each module's own, which is why Model 3 is costly | Only each module knows its objects' views |

## Left to build, in order

Nothing until Thomas picks a model. For whichever he picks, the build would start in the same order:

1. **Move the destinations out of the profile menu** into the chosen model's place (experience-design, size S). Every model
   but Model 1 does this, and it can be tried on its own.
2. **The navigation piece** of the chosen model: the hub's nav (2), the tree (4), the rail with the phone's app bar (5) or
   the one column with the top part (6) (experience-design, size M). In every model it folds as the space nav does today
   (decision above). For Model 6 the column shows no project when none is open, and the switcher's mark counts the other
   projects that need the person.
2a. **The profile setting for the top part (Model 6)**: a per-person setting, kept with the person's other profile
   preferences, listing the places the person may turn on or off. Today is always on and cannot be turned off; Calendar and
   To-do default on; Map and any other module's place default off; only places the person may read are offered
   (server-development for the stored field and its check, size S; experience-design for the profile control and the column
   reading it, size S).
3. **The cross-project view** (My work, or Today's Work view): a page drawn from `GET /api/today` (experience-design, size
   M), with a longer read only if needed (server-development, size S).

Model 3 would need a plan of its own, with a step per module.

## Verify

- Step 1 seen live in headless Chromium at 1280 and 390 px with a seeded environment: each destination is reachable from
  the new place in one press, and the profile menu no longer lists it.
- Step 2 seen live at 1920, 1280, 1000 and 390 px, light and dark, with one space and with at least ten: the level a person
  is on is marked (`aria-current`), every space in the nav is one the person is a member of, a guest sees none of it, and
  the canvas keeps its width rules; the fold works as today (the 56 px strip, remembered, folded by default from 641 to
  1200 px).
- Step 3 by `tools/check-today.mjs` for any read it adds: a space the person is not a member of gives no row, a module
  their role cannot read there names nothing, a guest gets 403; and seen live: every row opens its object in its space.
- Not checkable here: whether a model makes the top level feel like a place to work rather than an empty promise, which
  only Thomas using it can tell. No LiveKit call is involved; a live call's mark on a space was not seen in a real call.

## What is not decided

Model 6 is chosen (2026-12-20) and Thomas answered its four questions himself (see "Decided 2026-12-20" under Model 6);
they can be changed. Every other lean in this document is still only a lean, and Models 1 to 5 are kept as the record of what was
weighed. What the mark in the switcher counts (question 3) is left to the builder to follow `needs` as Home's cards do.
