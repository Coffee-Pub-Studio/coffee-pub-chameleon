# Home Vision Plan

**Audience:** Thomas, who decides what Home becomes and what leaves it. Then experience-design (the page, the cards, the layout) and server-development (the new fields in `GET /api/today` and a read for the project overview).

**Status:** A vision for Thomas to react to, 2026-12-18; what Thomas has agreed is under "Decisions". Partly built the same day as try builds, following the designer's 5b design (#1806, #1807, #1808, #1810, #1811, and phase 2 in #1801): Home is project cards with a week strip and module buttons, and a first project overview; the chat, the Modules column and the tiles are gone (decision 9). What each phase has on `main`, and what was left out because no data exists for it, is under "Built so far (2026-12-18)". The visual pass (#1826) and the layout pass (#1828) are built; the open follow-ups are #1829, #1830, #1822 and #1812. **Update 2026-12-23 (content-manager, read as code):** the project overview at `/?overview=<id>` is removed: entering a space, from a card or the left column, lands on its Dashboard ([plan-project-dashboard](plan-project-dashboard.md), #1980), so "the project overview" (phase 6) is replaced by it, not built as drawn here. #1812 is done (the module widget surface was removed, #1974). Home's cards now take the left column's mark and cover ([plan-left-nav-cards](plan-left-nav-cards.md), #1964), and Today's cards and the Dashboard head follow who is where live (#2014). The "Built so far" list below is of 2026-12-18 and is not brought up to date. Drafted by product-planner from Thomas's words of the same day: "Before I retire anything I need to see a vision for the future state of the dashboard. I know we will remove the chat, but right now it is mostly a bunch of rows. It is still hard to know where to focus. Also, 'projects' are treated like rows of data and these are gateways into projects." Here "the dashboard" is Home, and "projects" are spaces (a trip, a campaign, a client job). Read against `main` at `3f251fff` (#1794, Today's clearer hierarchy and small charts). A designer is making a static picture of it: the mock, `home-vision/index.html` in the session's scratchpad (not in the repository; the first draft was written without it, the revision below was read against its second version). It builds on [plan-today](plan-today.md), whose decisions stand.

**Revised 2026-12-18.** Thomas checked the vision against an article on project dashboards, liked the direction and agreed three changes, now drawn in the revised mock (same file, second version) and written in below: only marks that change a decision (fewer charts), one accent with status colours, and a project overview page that a space card leads to. See "Review notes".

**Revised again 2026-12-18.** Thomas gave two organizing ideas by voice: three buckets a person sorts their work into, and projects as iterative rather than a line of phases (decisions 6 and 7). They are written in below as proposals: "Three buckets (a widget inside a project)", corrected the same day, and "Phases are too linear". The mock does not draw them yet. His goal, in his words, trimmed: a person drops in, comes up to speed fast, decides where to focus, carries what they need to decide, defer or delegate, then dips out and back in; "what changed since I was last here", "picking up where I left off", "what is the critical path, what can wait". "There shouldn't be anything on a dashboard that isn't delivering value." And he has to scroll up a stream of text and ask for status again and again; the page should make status always there and relevant.

**Corrected 2026-12-18.** Thomas corrected how the buckets were read (decision 8): they sort the actionable efforts and tasks inside a project, as a small widget, not whole projects on Home. Home stays projects as gateways, one card each, ordered by attention. "Three buckets (a widget inside a project)", the principles and the phases below are rewritten to match; the first reading is kept only as history in decision 6.

**Question 7 decided 2026-12-18.** Thomas, typed: "go with the done kind first". That is option (a): Today counts the objects finished in the last seven days in each space, from a finished date each module names in its manifest (decision 11). The contract is under "Finished this week (decision 11)", phase 12.

**Question 9 decided 2026-12-18.** Thomas, typed: "Goals stores doneAt, leave milestones out". Goals stores `doneAt`, and Project's milestones are not counted.

**Asked 2026-12-18 (#1844), not decided.** Thomas, typed: "Dashboard: there is no indication of progress against project plans. Based on the body of work, how many are open, in flight, closed? Wondering if something like this could help" (a picture of a donut of four nested rings: a total of 86, split 24, 32, 16 and 14). "I want to know what is at risk. Are we going to hit our release date? Are we stalled? etc." Written in as a want beside question 7, the proposal "Progress against the work (question 10)" and question 10.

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

Thomas, 2026-12-18, typed, later the same day.

9. **What leaves Home (question 4).** The Lobby chat, the calendar, the polls and the Needs attention tiles leave Home, and so does the Modules column. He gave permission to remove them from the current Home, and the build did (#1808). A space's modules are reached from its card's module buttons and its overview (#1810, #1811). No rail of module icons was built; the question 4 option of a rail is not taken up by this decision.
10. **Home's visual design is paramount** (#1822). Home is the gateway into the product and the first thing anyone experiences, and an emotional connection is a mark of quality. So Home must be rich and useful, and leave a person feeling: this will help me be better at what I do, I will make progress, I will accomplish things. His words: "I really want to amp up the visual design. One of the indicators of quality to a human is the emotional connection they make with a user experience." It is built on the real page, not a mock, and the first pass uses only data that exists today: no invented figures. What a real sense of progress needs beyond that is question 7.

Thomas, 2026-12-18, typed, later the same day.

11. **Progress starts with what was finished (question 7, option (a)).** His words: "go with the done kind first". A module names, in its manifest's `today` block, where an object's finished date is kept, and Today counts each space's objects finished in the last seven days, so Home can say "3 finished this week". The reason, from the question: it is the plainest feeling of progress and needs no new store in core. The daily record per space (option (b)), and with it momentum and Slowing, stays a later question, to be asked once this has been lived with. Option (c), counting only what the `parallel` tally and `changed` already give, is not taken on its own, since it cannot tell finishing from editing.

Thomas, 2026-12-18, clickable answers in a typed session, about the hero and the week count.

12. **The hero's button names where it goes.** It reads "Open in <space name>" (the destination named, as design 5b draws it), not a bare "Open". The reason: a bare word is not worth a click, and a person should know where the click lands.
13. **"N finished this week" compares only against a real baseline.** When last week has a count above 0, the line says it against last week ("12 more than last week"). Otherwise it shows the count alone and makes no claim of fast or slow. The reason: without a baseline, a number alone cannot be judged and a claim would be invented.
14. **The hero's richer context is not built now; it is planned as a question.** Who asked and since when (Asked), what the object holds up (Holds up) and what it costs if it slips (If it slips) wait for question 11. Until then the hero shows only what Today knows, and the mock's marks for these stay marked as sample.

## Built so far (2026-12-18)

Read from `main` at `16ebe1eb` and the bodies of the merged pull requests. All are try builds, part of #1763. "Design 5b" is the designer's mock the build followed.

- **#1801 (phase 2), with #1803.** The next step with **Why now** and **Then**, built from Today's read only; the lateness line `.sdk-lateline` was added to the shared stylesheet.
- **#1806 (phase 1).** The space-level buckets of #1799 are removed: the bucket store, `PUT /api/today/bucket`, `bucket` and `raised` on each `spaces` row, and the rule that `next` skips a Handed off space. This is option (a) of the per-space part of question 2.
- **#1807 (phases 5 and 7, server).** `GET /api/today` answers `week` (seven days, today first, at most five entries a day with `more`; kinds `event`, `due` and `decision`) and each `spaces` row's `doors` (the modules on there that the person may read, each with its needs count). Not in the agent read.
- **#1808 (phase 4, and decision 9).** Home is one card per space, in the read's order: the space's initial or picture, its name as the link that enters it, one sentence of what needs the person, the phase words with the pace, the thin track, a Budget bar where a fact has a `progress`, "N new since Tue" and the faces. The first card that needs the person spans two columns where the page is wide; a space with nothing for the person is one quiet line, last. The Lobby chat column, the Modules column and its tiles (Coming up, Due soon, Need your vote) are removed. Under the cards one quiet line says "Hours and invoices are not on Trips yet." (in the Home word).
- **#1810 (the marks, the week strip and the module buttons).** Shared marks in `public/sdk/system.css`: `.sdk-mark` (event a circle, due a square, late a triangle, decision a diamond, safe and look), `.sdk-pace` (an arrow and words) and `.sdk-progress-over`, with Design System entries. The week strip (`#today-week`) under the next step, built from `week`, each entry opening its object. Each card's module buttons from `doors`, with a needs badge, opening the module in the space.
- **#1811 (phase 6, a first cut).** A card shows at most four module buttons (those that need the person first), then **More**; a card that is not quiet has an **Overview** link. The project overview is at `/?overview=<space id>`, drawn only from `GET /api/today`: the space's name and sentence, **Enter**, the phase and pace with the track, the Budget bar, Needs you, This week, New since by module (counts only), Here now and every module button.

**Left out, because no data exists for it.** The build drew nothing it would have had to invent. Not on `main`: who asked for a thing; what it holds up (Holds up) and what it costs if it slips (If it slips), which are phase 3; priced choices (a vote's options with their cost); who has the ball; Slowing (pace getting worse over time); rounds (phase 9); hours and invoices; and a fee against time spent. On the overview also: milestones on dates, health with its reason, the budget planned by now, and changed objects by name (the rest of phase 6). The Budget bar still marks the whole track as over, since Budget's fact caps `progress` at 1 and gives no share past the target.

**Built later the same day (2026-12-18), all try builds.**

- **#1826, the visual pass (decision 10).** The greeting, the summary, the hero, the Then lines, a thicker progress track and shadows.
- **#1828, the layout pass.** The order is greeting and summary, then the hero beside Then, then **This week** with a Late column, then the project cards in a grid. Cards are quieter. A disclosure, "All N that need you", holds the rest. The Needs you, Today and New since lists are removed, and Who's around is quieter. It also drew lateness as decided in question 8 (`.sdk-lateline`, below).

- **#1835 (phase 12, step 1).** The `finished` part of a kind's `today` block, the count of objects finished in the last seven days on each `spaces` row, and the manifest lines for To-do (`doneAt`) and Project (`doneOn`). Part of #1822.
- **#1837 (phase 12, step 2).** Home says "N finished this week" on a card, in the summary and on the overview, only when more than 0.

Phase 12's step 3, Goals, is next (question 9 is decided).

Open follow-ups: #1829 (the week strip is long on a phone), #1830 (the overview's sentence has no lateness line), #1822 (Home's visual design, still the umbrella) and #1812.

**One conflict kept as `main` has it, for Thomas to decide.** Neither half of question 8 changes the other.

- **The clock and check status shapes.** Design 5b drops the clock and check icons from the status words. Principle 8 keeps a shape for every status (a triangle for late, a clock for due or behind, a check for on track), and #1801 built them. `main` keeps the clock and the check; only the late shape became the shared `.sdk-mark` triangle (#1810). Still open (question 8).
- **How lateness is drawn: decided 2026-12-18, built in #1828.** Thomas's reaction to the 5b mock settled it. `.sdk-lateline` is now a row of late marks, one per day up to 7; past 7 days it is one mark and the number ("84 days late"). This replaces the square and 14 triangles with "…" that #1801 built. It is the one shared piece, so every page that draws lateness follows.

## Finished this week (decision 11)

The contract for phase 12. Read against `main` at `ef2a5a34`: `server/today.js` (`gather`, `keptRows`, `spaceRows`), `cleanToday` and `SUMMARY_FIELDS` in `server/modules.js`, `objectSummary` in `server/index.js`, `tools/check-today.mjs`, [api-today](../api/api-today.md) and [architecture-today](../architecture/architecture-today.md), and the three modules' stored shapes (To-do `modules/todo`, Project `modules/schedule`, Goals `modules/goals`).

### What exists today

- **Done is shared, when it was finished is not.** A kind's `summary.done` names the stored field that says done, and Today reads it to leave done objects out of `needs`, `on` and `week`. `summary.doneAt` exists, but it means something else: a time after which an object counts as done whatever its flag says (a poll that closes by its time). Nothing in core reads when an object became done.
- **`changed` cannot stand in.** It counts records others added or changed from `updatedAt` and `by`, so a later edit to a finished task looks the same as finishing it.
- **To-do keeps a finished time already.** A task stores `doneAt`, a time in milliseconds, written when it is ticked done and set to `null` when it is unticked (`modules/todo/src/todo.js` and `todo-lib-actions.js`, for the page, the editor, the automation rule and an agent's action).
- **Project keeps a finished day for work only.** Work stores `doneOn`, a day (`YYYY-MM-DD`), written when it turns done by the tick, a board move or a column's Counts as done, kept while done and removed when it is reopened (`scDoneOn` in `modules/schedule/src/schedule-lib.js`). The GitHub pull writes the issue's closed day into it (`server/index.js`). A milestone has no finished date: it is done when ticked or when everything under it is.
- **Goals keeps no finished date.** A goal and a step store only `done` (`modules/goals/src/goals-lib.js`, `valueOf` and `stored`). A goal measured by its steps turns done when its last step does, written by `goalPatch`.

### The manifest line

A new part of a kind's `today` block, `finished`, beside `on`, `due`, `answer` and `people`:

```json
"today": { "due": true, "finished": "doneAt" }
```

- **Shape.** `finished` is a string naming the stored field that holds when the object became done. The field holds either a time in milliseconds (To-do's `doneAt`) or a day as `YYYY-MM-DD` (Project's `doneOn`); core reads both, so neither module changes what it stores.
- **The module records it.** Core never works out a finished date. The module writes the field when the object turns done, keeps it while it stays done, and clears or removes it when the object is reopened, as To-do and Project already do.
- **No finished date, not counted.** An object whose `done` is true but whose finished field is missing, empty or not a valid time or day is not counted. Core never falls back to `updatedAt`, `createdAt` or anything else. A finished date after now (a clock that is wrong) is not counted either.
- **Done is the module's own flag.** The object is counted only while the summary's `done` is true, so a kind with `finished` must map `summary.done`.
- **Refused at install** (400, one sentence each, the same shape as the other parts):
  - `module.json: refs "<kind>" today.finished must name a stored field` (the same rule as `people`, `HOLDS_FIELD_RE`)
  - `module.json: refs "<kind>" today.finished needs a summary.done`
  - The "is not used" sentence lists `finished` among the known names.
- A kind may have `finished` alone; it then gives Today no rows, only the count.

### What Today's read adds

- **One field on each `spaces` row: `finished`**, a whole number, 0 or more: how many objects in that space were finished in the last seven days. The last seven days are today and the six days before, in the zone the read is asked in (`tz`, else the server's zone): a time is put on its day in that zone, a day is taken as it is.
- **Everyone's, not only the person's.** It counts what anyone in the space finished, the person included, since it says how the space is moving. This differs from `changed`, which leaves the person's own changes out.
- **Same sight as the rest of the read.** Only spaces the person is in and may enter (the `spaces` set; never the Lobby), and in each only the modules on there that their role may read, through `refScope` as `needs` does. A module they cannot read there adds nothing. A closed space gives no row, as now.
- **Hidden fields.** Where the owner has hidden a field from this person (`at.hide`), and that field is the kind's `done` field or its `finished` field, its objects are not counted for them. Hidden-field rules otherwise unchanged.
- **Copies.** A copy is counted once, as its original (the same pair rule as `needs` and `week`), so a kind that receives copies and also declares `finished` cannot count twice.
- **Cost.** No new read: the count is a pass over the rows `gather` already keeps per kind and space (`keptRows`, memo keyed on the `today` block, so adding `finished` to a kind refreshes its memo).
- **Not in the agent read** (`GET /api/agent/today`): that answer has no space rows. **Not in Brief me** (`briefFacts`) in this step. Both on the planner's lean (see "Small choices on the planner's lean").
- The answer's other fields do not change.

### The three modules

| Module | Has a finished date today | What phase 12 changes |
|---|---|---|
| To-do | Yes: `doneAt`, a time | The manifest line only: `"today": { "due": true, "finished": "doneAt" }`, and a patch version bump. No stored data changes. |
| Project (`modules/schedule`) | Work only: `doneOn`, a day. Milestones none. | The manifest line only: `"today": { "due": true, "people": "owners", "finished": "doneOn" }`, and a patch version bump. Milestones have no `doneOn`, so they are not counted (question 9, decided). No stored data changes. |
| Goals | No | Question 9 is decided: Goals stores `doneAt`, a time in milliseconds, as To-do does, and adds the manifest line `"today": { "finished": "doneAt" }` with it, in one step (step 3 below). Goals and steps already done carry no date and are not counted; there is no migration. |

### How Home says it

- **On a space's card**, in the line that says "N new since Tue": "3 finished this week", only when the count is more than 0. Never "0 finished".
- **In the summary under the greeting**: one more sentence, "5 things finished this week." from the sum of the rows, only when more than 0.
- **On the project overview**: the same words for that space, beside its phase and pace.
- Plain words only: no new mark, no colour and no icon of its own, since principle 7 keeps only marks that change a decision and principle 8 keeps green and the check for on track.

**Not done by this, and not claimed on the page:** the daily record (option (b)), momentum ("more done than last week"), Slowing, which objects were finished or who finished them, a count by module, and any figure older than seven days. The page says only "this week".

### Reuse check

- **Core has:** the `today` block and `cleanToday` (`server/modules.js`), `gather` and `keptRows` with `refScope`, the hide list and the pair rule (`server/today.js`), and the `spaces` row. No shared notion of a finished date.
- **Decision: extend core once (2).** One manifest part read by Today, so To-do and Project declare a field they already store, Goals and any later module join by one line, and no module counts its own finished objects. Core names no module. Nothing is copied from a module.
- **The page:** uses the summary, the card line and the overview it already has (`public/today.js`); nothing new in `system.css`.

### Left to build, in order

1. **Core and the two manifest lines** (server-development, size M, core lane). `finished` in `cleanToday` with its sentences; the count in `gather`, carried to `spaceRows` as `finished`; To-do's and Project's manifest lines with their patch bumps (`node tools/check-module-versions.mjs --update`); the manifest part and the space row's field in `api-today.md` then go to content-manager. Checked on its own by `tools/check-today.mjs`.
2. **The words on Home** (experience-design, size S, page only). The card line, the summary sentence and the overview line, as "How Home says it". Needs step 1.
3. **Goals** (the Goals module agent or server-development, size S). Unblocked, question 9 being decided; in progress. Goals stores `doneAt`, written when a goal or step turns done (including a goal that turns done when its last step does, by `goalPatch`) and removed when it is reopened. Then the manifest line, a patch bump and Goals' own tests. Goals' `today` block keeps what it has and adds `finished`. Steps 1 and 2 are built (#1835, #1837).

### Verify

Step 1 by `tools/check-today.mjs`, new cases beside the manifest test and the real-server cases:

- The manifest: `finished` that is not a field name is refused with its sentence; `finished` without `summary.done` is refused; a good one is kept; the bundled lines read `{ due: true, finished: 'doneAt' }` for To-do and `{ due: true, people: 'owners', finished: 'doneOn' }` for Project, and Goals' stays as it is.
- The count: tasks ticked today, 6 days ago and 7 days ago give 2; a task done with `doneAt` null, and one with a `doneAt` after now, give 0; a task ticked then unticked gives 0; Project work with `doneOn` today counts, a ticked milestone does not; the seven days follow `tz` (a time just after midnight in New York is on that day there, not on UTC's); someone else's finished task counts for the person, and their own counts too.
- Sight: a member whose role may not read To-do in a space gets no To-do objects in that space's count; a closed space gives no row; a field hidden from the person (`done` or `doneAt`) leaves those objects out for them and not for the owner; the agent read carries no `finished`.

Step 2 seen live in headless Chromium at 1280 and 390 px with a seeded environment: a card with finished objects says "N finished this week", one with none says nothing, and the summary and the overview agree with the rows. Step 3 by Goals' own tests and the bundled line in `tools/check-today.mjs`. Not checkable here: whether the words give the feeling decision 10 asks for, which only Thomas living with it can tell. No LiveKit call is involved.

## Progress against the work (question 10)

Thomas's want of 2026-12-18 (#1844, quoted in the status above). What follows is a proposal for him to decide; nothing in it is agreed. Read against `main` at `f28082c9`: `server/today.js` (`keptRows`, `finished`, `FINISHED_DAYS`), `paceOf`, `timelineOf` and `countdown` in `public/phases.js`, `phaseTallyOf` in `server/index.js`, `tallyOf` in `server/phase-measure.js`, the `today.js` page and `.sdk-tally` in `public/sdk/system.css`, and the three modules' manifests and stored shapes. All of it read as code only.

### What exists today

- **Closed is known.** Every kind that maps `summary.done` says whether an object is done. Seven modules map it: To-do, Project, Goals, Polls, Budget, Invoices and Travel. Only the first three name a finished date (`today.finished`: To-do `doneAt`, Project `doneOn`, Goals `doneAt` since #1839).
- **Open is known, with one catch.** Open is "not done". But Project's `plan` kind holds milestones, work and notes in one kind, and a note is stored with `done: false` (`modules/schedule/src/schedule-lib.js`); Goals' kind holds goals, steps and notes too. A plain count of "not done" counts every note as open work forever. Core can tell them apart only through `summary.category`, which Goals maps (`kind`) and Project does not.
- **In flight is not known.** No shared field says an object has been started. To-do has no started state and no owner on a task. Project's work has `owners` and a board `column`, but the columns are the space's own (the default sets are To do, Doing, Done and Inbox, Now, Next, Later, Done), and only `done` carries a flag. Goals has `owners` and a `progress` from 0 to 100.
- **Finished, in the last seven days.** Each `spaces` row's `finished` (#1835), drawn as "N finished this week" (#1837). The finished dates stay on the objects while they are done, so the same pass could count a longer window (14 or 28 days) with no new store. What it cannot see: an object finished and then reopened or deleted, and how many objects were open on a past day.
- **Pace against a phase.** `paceOf` compares the share of a phase's work done with the share of its days gone ("On pace", "Behind by 5 days", "Late: 4 left"), for the phase the label names, where the phase has dates and objects name it (the `work: { done, total }` of `phaseTallyOf`). It is drawn on each card and the overview today. It is a straight line from start to end, not a forecast from the recent pace.
- **The dates.** A phase's start and end (`timelineOf`), the countdown to the main phase ("35 days to Trip", `countdown`), and Project's milestones on their days (inside Project's data, not shared: phase 6). There is no "release date" field anywhere.
- **The drawing.** `.sdk-tally` (system.css, "the tally"): one bar split into parts by count, each part as long as its share, its key in words under it, the bar hidden from a screen reader. It is built and in use on the overview's Needs you.
- **Not kept.** Nothing is stored from one day to the next (question 7's option (b), not taken). Nothing records when an object was started.

### The three parts of the question

**What open, in flight and closed mean across modules** (question 10, part 1). Closed is `summary.done`. Open is not done. Which objects count at all, and what in flight means, are the choices:

- Which objects count. (a) The kinds that name `today.finished`, so the bar and "N finished this week" count the same set; the categories that are not work left out through `summary.category` (Project maps `category` to its `kind`; Project's notes and milestones and Goals' notes left out, as milestones are by question 9). (b) Every kind that maps `summary.done`, which brings in votes, Budget lines, invoices and bookings. Lean: (a), since a vote closing or an invoice paid is not the body of work, and the two counts must agree.
- In flight. (a) Open and changed by anyone in the last seven days (`updatedAt`, which every record has): no module changes, but a renamed task looks in flight. (b) Started, as each module says: a new part of the `today` block naming the field and the values that mean started (Project's work in a column that is not the board's first; Goals' `progress` above 0 or a step done); a kind with none, such as To-do, has no in flight, only open and closed. (c) Open and in the current phase (`summary.phase` is the phase the label names): no module changes, but only for a space with phases in a line, and a `parallel` space has no current phase. Lean: (b), since only the module knows what started means, and (a) would make "stalled" (part 2) read the same edits it is meant to see past. Extend core once, as `finished` did.

**Stalled** (question 10, part 2). A stall is open work with nothing moving. What can be said without a daily record:

- "Nothing finished in 14 days": from the finished dates already stored, the same pass as `finished` with a longer window.
- "Nothing changed in 9 days": the newest `updatedAt` among the space's counted objects, already in memory for `changed`.
- With in flight decided as (b): "4 in flight, none changed in 10 days".

What cannot be said without the record (question 7's option (b)): whether the pace is slowing week on week with work being added ("Slowing"), how many were open a month ago, and anything about objects reopened or deleted. Options: (a) stalled means open work and nothing finished in N days; (b) open work and nothing changed in N days; (c) both, said as two states, "Stalled" (nothing finished) and "Quiet" (nothing changed). Lean: (a) with N at 14, since finishing is what Thomas asks about and a change is not progress; shown only when the space has open work and is more than N days old.

**Will we hit the date** (question 10, part 3). Which date: (a) the end of the current phase, as `paceOf` uses now; (b) the start of the main phase (the countdown's date, a trip's "Trip"); (c) a date the owner names in Set up's Phases tab (a release date), a new per-space setting; (d) a Project milestone, which waits on phase 6's shared dated refs. How it is judged: the open work in the counted set against the recent finishing pace (finished in the last 28 days, per day), giving the days the open work needs, compared with the days left. How it is said: words and one status shape from principle 8, never a percentage or a computed finish date to the day: "On track", "At risk: 30 open, about 6 weeks at this pace, 4 weeks left" (the clock), "Late" (the triangle). Too little history (fewer than 5 finished in the 28 days, or a space younger than 14 days): nothing on the card, and on the overview "Too early to tell". Lean: (b) where the template has a main phase, else (a), and (c) later if Thomas wants a date that is not a phase; the forecast added beside `paceOf`'s words, not in their place, since `paceOf` answers a phase and the forecast answers the whole body of work.

### The drawing

- **Thomas's picture: nested rings.** Each category is its own ring around one centre. The eye cannot compare the rings: an inner ring is shorter than an outer one at the same share, so the same count looks smaller inside, and angles are read worse than lengths.
- **The plan's earlier drop** (principle 7, decision 3): the progress ring left the first mock because its percentage hid the one fact that matters. A ring of four rings repeats that, four times.
- **One bar per project, split closed, in flight and open,** the numbers in words under it: `.sdk-tally` as it is. Projects line up down the page, so they compare by length, and the words say the counts so the colour is never the only reading. Lean: the bar. Tones, on the planner's lean: closed `ok`, in flight `info`, open `neutral`; until in flight is decided, two parts.

### Where it shows, and what it never shows

- **The card**: one words line, "12 done · 4 in flight · 20 open", with a thin `.sdk-tally` bar; the stall or the date risk, when there is one, as words with its status shape in the line that has the pace.
- **The project overview**: the full bar with its key, beside the phase and pace, and the date sentence (or "Too early to tell").
- **The hero's Why now**: only when the next step is in a space at risk, one clause: "Linden Bakery is at risk: 30 open, 4 weeks left". Not a new rule for `next`; the rules stay as they are.
- **Never** a figure with no data under it: no bar for a space with no counted objects, no in flight until part 1 is decided, no date risk without the date and the history, no percentage, no "0 done".

### Reuse check

| Piece | Core has | Which of the three |
|---|---|---|
| Closed and open counts per space | `summary.done`, `keptRows`, the `finished` pass in `server/today.js` | (2) extend core once: one more count on each `spaces` row from the same pass |
| Which objects count | `today.finished`; `summary.category` (Goals maps it) | (2) extend core once: Project maps `category`, and a `today` part names the categories that are not work |
| In flight | Nothing shared; Project's `column`, Goals' `progress` | (2) extend core once, if part 1 is (b): a `today` part each module fills, read by Today; never Today reading Project's data itself |
| Stalled | The finished dates, `updatedAt` | (1) use them: a longer window in the same pass |
| Date risk | `paceOf`, `timelineOf`, `countdown` | (1) use them for the date; (2) the forecast beside `paceOf` in `public/phases.js`, so Home, the overview and the status strip share one rule |
| The bar | `.sdk-tally` (system.css), used by the overview's Needs you | (1) use it as it is |

No module builds its own progress count.

### Left to build, in order

What can be built now, from data that exists, once Thomas takes part 1's first choice (which objects count): steps 1 and 2. What waits on a decision: steps 3 to 5.

1. **Open and closed per space** (server-development, size M, core lane; Project's manifest line with a patch bump). `work: { done, open }` on each `spaces` row from the counted set, with the same sight, hidden fields and copy rules as `finished`. Not in the agent read.
2. **The bar** (experience-design, size S, page only). `.sdk-tally` on the card and the overview, two parts, the words line. Needs step 1.
3. **In flight** (server-development, size M; then experience-design, size S). Waits on part 1's in flight choice.
4. **Stalled** (server-development, size S; then experience-design, size S). Waits on part 2.
5. **Date risk** (server-development, size M; then experience-design, size S). The forecast in `public/phases.js`, the date per part 3, the words on the card, the overview and Why now. Waits on part 3.

### Verify

Steps 1, 3, 4 and 5 (server) by `tools/check-today.mjs`: a Project note and a milestone are not counted; a vote and an invoice are not counted; a module the person cannot read there adds nothing; a hidden `done` field leaves those objects out for that person; a copy counts once; in flight follows the module's own part; "Nothing finished in 14 days" turns on at 15 days and not before, and not for a space with no open work; the forecast says nothing below the history floor. The forecast rule by a case beside `paceOf`'s in the phases check. Steps 2 to 5 (page) seen live in headless Chromium at 1280 and 390 px with a seeded environment, light and dark. Not checkable here: whether "at risk" matches what Thomas feels about a real project, which only living with it will tell. No LiveKit call is involved.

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

**Built, 2026-12-18:** (a) was built in #1806; the per-space store, the route, the two fields and the skip are gone. Option (b), the "delegated completely" flag, is not built.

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
| Buckets widget | Nothing: the per-space store of #1799 was removed in #1806 | The widget on the overview once actions have a home (phase 11) |
| In flight, for a space in rounds | `parallel`, `phaseTallyOf`, `phaseBars`, `paceOf`, `barSpansOf` | A per-space choice, the round counter (`roundOf`), `round` and `open` in Today's `phases` (server and `public/phases.js`); the in-flight line on a card and the overview (page) |
| Project overview | `phases` (`segments`, `pace`, `next`), `needs` rows, `changed` lines by module with `since`, `visited`, `faces` and `here`, `facts` (Budget's spent of target), Brief me | The page, and per space: milestones with dates, health with its reason, a budget summary (planned by now against spent), and what changed since the last visit as named objects, not only counts (phase 6) |
| Decision context | `next.why` and Today's rules, the `needs` rows (overdue, due, answer, ask) with their dates, `phases.pace` and `phases.next`, Project's "Waits on" links (inside Project's data, not shared), Polls' vote rows (`today.answer`) | Per need: what it holds up, what slipping costs, and the options or the data to choose by (phases 2 and 3) |
| No chat column, slim rail | Built: the chat column, the Modules column and the tiles are gone from Home (#1808, decision 9) | No rail was built |

### Phases

Status on 2026-12-18 (detail under "Built so far"): phases 1, 2, 4, 7 and 8 are built; 5 and 6 in part; 3, 9, 10 and 11 are not; 12 is built in steps 1 and 2 and its Goals step is in progress; 13 is not built and waits on question 10. Home's visual design (decision 10, #1822) is the next pass on the built page.

Each is one builder, one pass, a try build unless Thomas names another kind. The focus first, then the smallest useful decision context, from data Today already has; new server fields after. Rounds come late: they change what a card says for some spaces, not the page's shape, and they wait on question 3. The buckets widget comes last (phase 11), inside the project overview.

1. **The buckets on Home: replaced** (decision 8). Whole projects are not bucketed, so the page step (three sections, **Move to**, the Handed off fold) is dropped and is not built. The server step already merged in #1799 and stores a bucket per space, which is now the wrong level: `buckets` in the visits record, `PUT /api/today/bucket`, `bucket` and `raised` on each `spaces` row, and `next` skipping a Handed off space. It needs to be reconsidered: (a) removed, or (b) reduced to one "delegated completely" flag per person per space. Thomas decides (question 2); until then nothing is built on it. Whichever he chooses is one server-development step, size S, with `tools/check-today.mjs` changed to match. **Built (#1806):** option (a), removed.
2. **The focus, with its context** (experience-design, page only, size S). The hero with up to three "then" lines from `needs` and `on`. The hero and each "needs you" row say what Today already knows: how late, the space's pace ("Behind by 5 days") and its next phase's date ("Tiling in 17 days"), and for a vote when it closes. Status colours and shapes as principle 8. Who's around moves below the spaces or into the rail. Reuse check: core has `next`, the rows, `phases.pace`, `phases.next` and `.sdk-banner-lead`, so use them (1); nothing new on the server. **Built (#1801, #1803).**
3. **Decision context from the server** (server-development, size M; then experience-design, size S). Each `needs` row gains `holds` (what waits on it: the objects linked to it as "Waits on", and the phase or milestone it sits in), `slip` (what a day's delay costs: days added to the finish at this pace, or the next date put at risk) and, for a vote, `options` (the choices and how they stand, where the person may see results). Then the hero and the rows draw them. Reuse check: Project keeps "Waits on" links inside its own data and Polls keeps its choices inside its own; core has no shared way to say what an object holds up. Extend core once (2): a manifest field a module fills to share an object's dependants and options, read by Today, with Project and Polls moved onto it (question 5). The pace rules in `server/today.js` give `slip`. **Not built:** no `holds`, `slip` or `options` exist, so the page draws no Holds up, If it slips or priced choices.
4. **Doorway cards from today's data** (experience-design, page only, size M). Space rows become cards: name and a neutral initial, a medium journey strip with you-are-here, `phases.next`, the pace words, facts in words, faces, needs and "N new since Wed". Three sizes by attention (principle 4), in the server's order, with no group headings; a project delegated completely, if question 2 keeps that flag, is one quiet line. The journey strip only for a space in a line. Reuse check: `.sdk-card-home`, `journeyBands` and `.sdk-journey` exist, so use them (1); the medium strip height and the card's size attribute are added once to the shared pieces (2), since a module's own cards gain from them too. **Built (#1808, #1810):** the cards, the pace words and arrow, the thin track (no medium height was added), the large first card and the quiet line. Not built: a size attribute on the shared card.
5. **What each card needs from the server** (server-development, size M; then experience-design, size S). Add to each `spaces` row: `milestone` (the next phase start or the next dated thing there, one only), `needsBy` (the count split by reason) and `doors` (up to four modules on in that space the person may read, each with its needs count). No per-space seven-day activity, and a progress share only where a module's fact already carries one (Budget's `progress`). Reuse check: the phase rules, the `today` rows and the module permission checks exist in `server/today.js` and `server/index.js`; this extends Today's read once (2), and no module changes. **Built in part (#1807, #1811):** `doors`, drawn as module buttons capped at four with More. Not built: `milestone` and `needsBy`.
6. **The project overview** (server-development, size M; then experience-design, size L, larger model). A new page a space card leads to, between Home and the canvas, as drawn above. The server gives, for one space the person may enter: milestones with dates; health with its reason (the pace, and the late thing that holds it up, from phase 3); a budget summary, planned by now against spent; what changed since their last visit, by module, naming the objects; people here now and in the project; and the doors. Reuse check: `phases`, the `needs` rows, `changed` with `since`, `visited`, `faces`, `here`, `facts` and the doors from phase 5 exist, so one per-space read is built from `server/today.js`'s pieces, not a second copy (2). Milestones: Project keeps them inside its data (its `plan` kind is dated, a milestone is not shared on its own), so Project shares them through the dated refs it already uses (2). Budget summary: Budget already reports spent of target through `host.facts`; it adds planned by now the same way, and Budget's hidden fields (`planned`, `actual`) still decide who sees amounts (1). Naming changed objects is new: Today's `changed` never carries an object's words, so this needs the same read checks as opening the object (2). **Built in part (#1811):** a first overview at `/?overview=<space id>`, drawn only from `GET /api/today` (see "Built so far"). Not built: the per-space read, milestones with dates, health with its reason, the budget planned by now, and changed objects by name.
7. **The week ahead** (server-development then experience-design, size S each). `week` in the read: the next seven days of `on` rows across spaces, at most a few a day. The page draws a seven-day strip with a mark per thing (shapes as principle 8) and the main events named. Reuse check: the `on` rows and `.sdk-dayline` exist; extending both once (2). Calendar's own Coming up tile is not copied. **Built (#1807, #1810).**
8. **The layout** (experience-design, size L, larger model). The chat column leaves Home; the Modules column becomes a slim rail of module icons, or goes; the phone tabs change to match. Was blocked on question 4, now decision 9. Reuse check: the three-column layout and the nav registry exist (1); the rail is a narrower form of `#dashboard`, built once. **Built as decision 9 has it (#1808):** the chat column, the Modules column and the tiles are gone; no rail was built.
9. **Spaces in rounds** (server-development, size M; then experience-design, size M). The per-space choice in Set up's Phases tab, `roundOf()` in `public/phases.js`, `round` and `open` in Today's `phases`, and the in-flight line on a card and on the overview in place of the strip. Blocked on question 3. Reuse check: as in "Phases are too linear": the `parallel` tally and `phaseBars` are used as they are (1); the round rule and the per-space choice extend core once (2). **Not built.**
10. **What a template chooses for Home** (server-development, size S; then content for two templates). Numbered last only so the numbers above stay; if Thomas takes the direction, it is built after phase 2. `homeView` in the template format, checked and frozen with the other fields, answered by `lookOf`, read live; Today's read applies `doors` first, and each later phase adds its own entry. Then the Travel and Projects templates fill theirs in. Waits on question 6. Reuse check: as in "Dashboards differ by template": `server/templates.js`, `lookOf` and `useLive` are extended once (2); no module changes. **Not built.**
11. **The buckets widget inside a project** (a module or experience-design, then server-development if core reads it; sizes once question 2 is answered). On the project overview, a small widget that sorts that project's actions into **Hands on**, **Keeping an eye on** and **Handed off**, with a count each, as "Three buckets (a widget inside a project)" proposes. Blocked on where actions live (question 2) and on the overview (phase 6). Reuse check: core has no shared notion of an action or of who holds one; Project, Goals and To-do each keep their objects in their own data, and Today's `needs` rows already gather due and overdue objects across modules. Lean: (2) extend core once, so a module shares an object's holder and the person's bucket through the same kind of manifest field as question 5, read by the overview, rather than each module drawing its own widget. **Not built.**
12. **Finished this week** (decision 11; server-development size M, then experience-design size S, then Goals size S after question 9). Today's read gives each `spaces` row `finished`, from a `finished` part a module adds to its `today` block; Home says "N finished this week" on the card, in the summary and on the overview. The contract, the reuse check (extend core once, modules declare) and the checks are under "Finished this week (decision 11)". **Built in part:** step 1 (#1835) and step 2 (#1837). Step 3, Goals, is unblocked and in progress.
13. **Progress against the work** (question 10, #1844; sizes and steps under "Progress against the work (question 10)"). Open and closed per space and the `.sdk-tally` bar on the card and the overview, then in flight, stalled and the date risk. **Not built.** Steps 1 and 2 can be built from data that exists once question 10's first choice (which objects count) is made; in flight, stalled and the date risk wait on its three parts.

**Verify.** Phases 2, 4, 6 (page), 8, 9 (page) and 11 live in headless Chromium at 1920, 1280, 1000 and 390 px with demo spaces, light and dark (dark for the red and amber check). Phases 1, 3, 5, 6, 7, 9 and 11 (server) by `tools/check-today.mjs` (phase 1: if removed, no row carries `bucket` or `raised` and the route answers 404; if reduced to a flag, the flag is per person, a deleted space or person drops it, and a delegated space leads the hero only when late; phase 11: one person's sorting never shows for another, and an action in a module the person cannot read is not counted; a space in rounds gives `round` and `open`, and a space in a line `segments` as now; a closed space gives no door, no milestone, no week row and no overview; a module the person cannot read gives no door, no `holds` and no changed object; Budget amounts follow its hidden fields; a vote's `options` follow Polls' result rules). The round rule by a case in the phases check beside `timelineOf`'s. Not verifiable here: a real call as the hero, a real phone, a screen reader, and whether the buckets widget fits how Thomas actually works, which only living with them for a while will tell.

## What it does to the open items

Settled by decision 9 for the tiles and the chat column: they left Home (#1808). The notes below are kept as written before it.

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

Each has the planner's lean. Question 2 blocks phase 11 (its per-space part was settled by #1806), question 3 blocks phase 9, question 6 blocks phase 10, question 10 blocks phase 13 and questions 4, 7 and 9 are decided (decisions 9 and 11, and question 9 below); the rest can be built on the lean and changed after. Not asked again: when nothing needs the person, the focus follows Today's rules 7 and 8 as built; Home's cards are ordered by attention, as the read orders it now, and whole projects are not bucketed (decision 8).

1. **The bucket words, and whether the widget is also on Home.** Words: (a) **Hands on**, **Keeping an eye on**, **Handed off**, the same in every environment; (b) the same as defaults, with a template giving its own words, as the Home word works; (c) other words Thomas prefers. Place: (a) on the project overview only; (b) also on Home, as one small widget across projects. Lean: words (a) for now, (b) later if a template asks; place (a), since decision 8 doubts it belongs on Home and the overview is where a project's actions are already read. Neither blocks a build.
2. **Where the sorting lives, and what happens to the per-space buckets.** Actions: (a) the person sorts each action, stored per person per object in core (the visits record, keyed by module and object); (b) read from what the module knows: mine is Hands on, someone else's I follow is Keeping an eye on, someone else's I don't is Handed off, which needs the modules to share who holds an object; (c) each module keeps its own sorting and draws its own widget. The per-space store from #1799: (a) remove it; (b) reduce it to one "delegated completely" flag per person per space. Lean: (b) then (a) for actions, read from who holds it first so nobody has to sort by hand, with the person's own move as an override later, and not (c), which would copy the same logic into Project, Goals and To-do; and (a) for the per-space store, since a quiet project already shows as one line by attention, and a flag can be added later if a project delegated completely still crowds Home. Blocks phase 1 (what to do with #1799) and phase 11.
3. **Linear or iterative, and what an iterative space shows.** Who chooses: (a) the template only, through a new measure; (b) the template gives the default and a space may switch in Set up. What it shows: (a) kinds of work open at once as counts, a round counter and dated milestones, as proposed; (b) the counts and milestones only, no rounds. Lean: (b) for who chooses, since one template (Projects) holds a kitchen remodel and a software job; (a) for what it shows, since "Round 4, ends Fri" is what tells a person where an iterative project stands. Blocks phase 9.
4. **Decided (decision 9, 2026-12-18): the chat, the Modules column and the tiles leave Home; built in #1808.** Kept as asked: Chat and Modules: (a) the chat into the Lobby, entered from one card or a button, and the Modules column becomes a slim rail; (b) both go, and each card's doors are the only way into a module, as the revised mock draws; (c) a chat button in the top bar, and a module row under the week strip. Tiles: Due soon and Need your vote leave either way; Coming up (i) leaves too, once phases 2 and 7 are built, or (ii) stays in the rail, as plan-today decision 5 says. Lean: (a) and (i), since the cross-space pages (Calendar, To-do) still need a way in and the week strip shows the week. Blocks phase 8.
5. **How do modules share what an object holds up and its options?** (a) one manifest field any module fills, read by Today (Project and Polls first); (b) Today reads Project's and Polls' data itself. Lean: (a), so To-do and others can join later without a third copy. Needed by phase 3.
6. **Should Home differ by template, and when?** (a) yes, through a small block of choices from a fixed menu, as "Dashboards differ by template" proposes, built after phase 2; (b) yes, but later, once the vision is built and lived with for one template; (c) no: one Home for every template, with only the words changing, as now. Lean: (a), with Travel and Projects first, since building each later phase with its choice in place costs less than adding the choices afterwards, and two shapes test the vision better than one. Blocks phase 10 only.
7. **Decided (decision 11, 2026-12-18): option (a), the done kind first.** Built as phase 12. Kept as asked: **What data a real sense of progress needs** (decision 10, #1822). The first visual pass shows progress only from what the read holds: phases done and on pace, the Budget fact, and "N new since". Two things a person would read as progress do not exist. **Things finished this week**: Today's `changed` counts objects others added or changed from each record's `updatedAt` and `by`, and the `parallel` tally counts `work: { done, total }` per phase, but nothing records when an object was finished. **Momentum over time**: nothing is kept from one day to the next, so the page cannot say "more done than last week" or draw Slowing. Options: (a) a `done` kind a module may mark in its manifest's `today` block, so Today counts objects finished in the last seven days per space from each object's own finished date (extend core once; To-do, Project and Goals first); (b) a small daily record per space in core, kept for a few weeks, of how many objects were open and finished, from which the page draws momentum and Slowing; (c) nothing stored: count only what the `parallel` tally and `changed` already give, and say "this week" only for those. Lean: (a) first, since "3 finished this week" is the plainest feeling of progress and needs no new store; then (b) once (a) is lived with, since momentum needs history and history needs a store and a retention rule Thomas should set; not (c) alone, since it cannot tell finishing from editing. Blocks nothing in the first visual pass; blocks any "finished" or momentum figure on Home. Of the options, (b) the daily record stays a later question, to be asked once (a) is lived with; (c) is not taken on its own.
   **A want from Thomas, 2026-12-18 (issue #1823), next to this question.** Home should show what changed in each module across his spaces (documents added, new polls, the itinerary changed), not four fixed module buttons. Not decided; written as an open question. The gap is a rule for "engaged with": which changes count for this person (objects they made, opened, are named on, or follow). For whiteboards there is a second gap: records carry the last editor and time, but the contributors are unknown, so "engaged with" cannot be read there. Options: (a) a changes line per module, from `changed` made by name (phase 6's named objects), where the person has read access, with "engaged with" meaning anything in a space they are in; (b) the same, narrowed to objects the person made, is named on or has opened, which needs a record of what they opened; (c) leave it to each module to say what changed through its `today` block. Lean: (a) first, since it needs nothing new stored and answers "what changed in each module" at once, with (b) added when the page is too noisy; whiteboards show last editor and time only, until contributors are recorded. Blocks the card's change lines; builds on phase 6.
   **A want from Thomas, 2026-12-18 (issue #1844), next to this question.** Home should show progress against each project's body of work, how much is open, in flight and closed, and what is at risk: "Are we going to hit our release date? Are we stalled?" Not decided; written as question 10, with the proposal under "Progress against the work (question 10)".
8. **Half decided: the two conflicts between design 5b and `main`** (see "Built so far"). Lateness is decided and built (2026-12-18, #1828): `.sdk-lateline` is a row of late marks, one per day up to 7, otherwise one mark plus the number ("84 days late"). The clock and check status shapes are still open: (a) `main` as it is, or (b) design 5b's. `main` keeps (a) until Thomas decides. Blocks nothing.
9. **Decided (Thomas, typed, 2026-12-18): Goals stores `doneAt`, and Project's milestones are left out.** "Goals stores doneAt, leave milestones out". Goals stores `doneAt` (a time), as To-do does, written when a goal or step turns done (including a goal that turns done when its last step does) and removed when reopened. Goals and steps already done carry no date and are not counted; there is no migration. Project's milestones are not counted, since a milestone is done when its work is. Built as step 3 of phase 12. Kept as asked: **A finished date for Goals and for Project's milestones** (phase 12). A stored data change, so Thomas's. Goals keeps no finished date on a goal or a step, so it cannot be counted until it stores one; Project's milestones have none either (its work has `doneOn`). Options for Goals: (a) Goals stores `doneAt`, a time in milliseconds, as To-do does, written when a goal or step turns done by a tick, an agent's action or `goalPatch` (a goal done by its last step), kept while done and removed when reopened; (b) a day, `doneOn`, as Project's work does; (c) Goals is left out of the count. For Project's milestones: (a) left out, since a milestone is done when its work is, so counting it counts the same work twice; (b) stamped with `doneOn` when ticked or settled. Lean: Goals (a), since a time gives the right day in any zone and matches To-do, and it is one field in `valueOf` and `stored`, while goals and steps done before it carry no date and are not counted (no data migration; test data may be reset); milestones (a). Blocks only Goals' step of phase 12; To-do and Project build without it.
11. **What data feeds the hero's Asked, Holds up and If it slips?** (Decision 14.) Design 5b draws three lines under the hero: who asked and since when, what the object holds up, and what it costs if it slips. The build draws none of them, since nothing may be invented (the mock's SAMPLE tags mark them).

    What exists today: a due date and whether it is overdue (`days`, `why`: `overdue`, `due`, `answer`, `ask` on each row from `server/today.js`); the space's phase, pace and next phase date (`phases`); the objects an object links to, and the links back to it, where a module sets `backlinks` (Project's `plan` kind does, and its "Waits on" links live in its own data); a comment thread per object where a module opts in with `"comments": true` (`server/comments.js`: each comment has `by`, `who` and `at`); `by` and `updatedAt` on each stored record, which say who last changed it and when, not who asked; and Goals' own "Why it matters" text (`why`) on a goal. What does not exist: any field saying who asked for an object, any shared way to say what an object holds up (phase 3, question 5), and any price or date at risk for a slip. Today's pace words ("Behind by 5 days") are the nearest to a cost, and only for a space in a line.

    Options: (a) new optional fields a module declares on an object in its manifest (`asker`, `holds`, `ifSlips`), Today reads them, the hero shows each only when present, and the module's own form lets a person fill them. Cost: a stored-data change in every module that joins, and a form field each, and a person must fill them or the lines stay empty. (b) Derive them: Holds up from the links to the object (what depends on it, as Project's "Waits on" and `backlinks` already record), Asked from the first comment on it (who and when); If it slips only from the pace rules where a space has them. Cost: no new stored field, but it is only as good as the links and comments people leave, a comment is not always an ask, it works for Project first and for others only once they share links and comments the same way (question 5), and If it slips stays empty for most objects. (c) Leave it to a person: one typed line, "why it matters", on the object, as Goals already has, shown as the hero's one context line. Cost: one field per module and extra typing, and it gives one sentence, not three structured lines. Lean: (b) first for Holds up and Asked, since it needs no one to type anything and no stored change, shown only where the link or the comment exists; then (c) for If it slips, since a cost is a judgment only a person can state, and Goals already shows how; not (a), whose three fields would sit empty unless people fill them. Whatever is chosen, a line with no data is left out, never filled with a sample. Any new stored field is a stored-data change, so Thomas decides it. Blocks the hero's three lines only; nothing else.


10. **Progress against the work: open, in flight, closed, and what is at risk** (#1844; the proposal is "Progress against the work (question 10)"). Five parts.
   - **Which objects count.** (a) The kinds that name `today.finished` (To-do, Project, Goals), leaving out Project's notes and milestones and Goals' notes by category; (b) every kind that maps `summary.done`, votes, Budget lines, invoices and bookings included. Lean: (a). The only part that blocks steps 1 and 2 (open and closed, and the bar).
   - **What in flight means.** (a) Open and changed in the last seven days; (b) started, as each module says through a new part of its `today` block (To-do then has none); (c) open and in the current phase. Lean: (b). Blocks step 3.
   - **What stalled means.** (a) Open work and nothing finished in 14 days; (b) open work and nothing changed in 14 days; (c) both, as "Stalled" and "Quiet". Lean: (a). Possible without the daily record of question 7's option (b); "Slowing" is not. Blocks step 4.
   - **Which date, and how risk is said.** The date: (a) the current phase's end; (b) the main phase's start (the countdown's); (c) a release date the owner sets per space, new; (d) a Project milestone, after phase 6. Said as words and one status shape from open work against the last 28 days' finishing pace, never a percentage or an exact forecast day, and "Too early to tell" below a floor of history. Lean: (b), else (a). Blocks step 5.
   - **The drawing.** (a) Thomas's nested rings; (b) one `.sdk-tally` bar per project, split closed, in flight and open, with the counts in words. Lean: (b), since nested rings cannot be compared by eye (an inner ring is always shorter at the same share) and principle 7 already dropped a ring for hiding the fact that matters. Blocks step 2's shape only.

### Small choices on the planner's lean

Asked before and folded here to keep the questions few. Not decisions: Thomas may reverse any of them.

- **What a card opens.** The whole card opens the project overview, and its module buttons open a module directly; the overview is where the decision context is.
- **Phase colours on Home and the overview.** The current phase takes the accent, past phases grey and future ones faint, as the mock draws, on these two pages only; elsewhere each phase keeps its own colour, as `design-theme.md` says ("Phase colours"). Since the strip is now only for spaces in a line, this touches fewer spaces than before.
- **Finished this week (phase 12).** The manifest part is named `finished`, not `done`, since `done` already names the summary's flag. The count is everyone's in the space, the person included. "This week" means today and the six days before. It is left out of the agent read and of Brief me for now. On Home it is words only, with no mark or colour, and shown only when more than 0.
- **The name of the template's block for Home.** `homeView`, since `home` is already the Home word in the template format. Only needed if Thomas takes question 6 (a) or (b).
