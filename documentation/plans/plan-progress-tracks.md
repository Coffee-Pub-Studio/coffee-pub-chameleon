# Progress Tracks Plan

**Audience:** Thomas, who decides whether a space can show parallel progress bars and how; server-development (the measure, the count, the checks), experience-design (the strip, the phone line, the Phases pages) and the To-do module agent (a task naming its bar). The count and the template format are core, so the core steps are not module-lane work.

**Status:** Drafted 2026-12-06 by product-planner. Decided the same day by Thomas, who chose from the offered options: option B, the phases read side by side through a new `phaseMeasure` value `parallel` (decision 1), and To-do tasks count under `goals` as well, one rule for all work (decision 2). The other questions (2 and 4 to 7) are taken on the planner's leans as small choices, recorded under "Small choices taken on the planner's lean"; Thomas may reverse any. Ready to build when Thomas says go. Nothing is built. Nothing in this plan was run: every fact below was read as code or read in the documents, and none was tried live. It comes from GitHub issue #1572 ("Phases: What makes a phase's needle move?"). Thomas's words, 2026-12-06: "we call it phases... but a project might just be a single progress indicator... or a series of progress indicators they measure progress against several things... e.g. design, dev, product... all making their own indicator fill as work gets completed." And: "or in learning... math, english, and chemistry all filling as work for each is completed." And: "those might be driven by todos instead of plans even." Small choice 10 (the template alone defines the bars) is replaced by [plan-space-phases](plan-space-phases.md) (built 2026-12-31): a space may have its own set.

**See also**, 2026-12-18: [plan-home-vision](plan-home-vision.md), "Phases are too linear", proposes letting a space run in rounds, reading this plan's `parallel` measure and its count as the kinds of work in flight. Nothing in this plan changes.

## The idea

Today a space has phases: one after another, and one of them is "now". Thomas wants a space to be able to show **parallel bars** instead: several named bars at once (Design, Development, Product; Math, English, Chemistry), or just one, each filling as its own work is done. The work that fills a bar may be To-do tasks, not only planner entries.

This plan calls one such bar a **track** in its prose only. A person reads "Phases", and the code says `parallel` (small choice 9).

**What this plan does not redo.** Thomas decided option 1 of #1572 on 2026-12-06: the space says in plain words what moves its phases ("Set by dates", "3 of 5 goals done", "Marked done by hand"). Another builder is building that now. This plan only adds the words that reading needs for parallel bars, and says where they meet (see "Where it meets the other work").

## What it is today

All read as code on `main` at `449dfa02`, 2026-12-06, and in the documents named. Not tried live.

**The measure.** A template has `phases` (at most 12, `[{ id, label, main?, icon?, color? }]`) and `phaseMeasure`, one of `dates`, `progress` or `goals` (`server/templates.js`, `FIELDS` and the `PHASE_MEASURES` check; [plan-templates-redesign](plan-templates-redesign.md), "Phases and their measure", decisions 37 and 38). `server/phase-measure.js` is pure: `cleanDone()` reads the Done switches (`space.phaseDone`, `{ <phase id>: true }`), `tallyOf()` counts `{ done, total }` per phase from object summaries, and `statesOf()` gives each phase `done`, under `goals` a `goals: { done, total }`, and marks the first phase not done as `current`.

**What is counted.** `phaseTallyOf()` in `server/index.js` reads only modules whose refs produce the kind `plan` with a `summary.phase`. Today that is Planner - Goals (`goals`) and Planner - Projects (`schedule`). It keeps the count for 5 seconds (`moduleData.memo`) and reads at most 5000 entries a planner. `objectSummary()` takes `phase` (a phase id) and `progress` (0 to 100) from any module's summary, but the tally ignores every kind but `plan`.

**To-do carries no phase.** The issue says "To-do and Planner already carry a phase in their refs summary". For To-do that is not so: its `task` summary is `title`, `subtitle`, `when`, `done` (`modules/todo/module.json`, version 1.15.41), and a task holds `title`, `notes`, `due`, `done` and links, no phase. To-do's own page also lists tasks of many spaces at once, and its per-space helper answers `phases: () => []` (`modules/todo/src/todo.js`), so a phase picker has no list there today.

**The strip.** `public/phases.js` `phaseTrack()` draws one segmented bar: one segment per phase in order, "Phase 2 of 3", the dates, "now", and a closing count ("1 of 3 goals done" or "2 of 3 phases done"). It is built around one current phase. On a phone the strip is a slim line under the top row: the label and the bar as a 2 px line (`public/space.js`). The page asks for the states (`GET /api/spaces/:id/phases`) only for a signed-in non-guest, and again on each attention poll.

**The SDK.** `host.phases()` answers the template's phases with their state and `.measure`; `host.on('phaseStates')` says when they change; `host.util.phaseTimeline()` gives the dated bands (`public/sdk/host.js`). `host.ui.progress(el, { done, total })` already draws a small bar with "2 of 4" (used by the planners).

**The pages.** Manage's template Phases page and the console's editor (`public/template-pages.js`, `public/host-templates.js`) edit the list (label, icon, colour, Main, order) and the measure, as one select, "What tells a phase is done". Set up's Phases tab sets dates and, under `progress` and `goals`, the Done switches (`PUT /api/spaces/:id/phases/:phase/done`, owners, the admin and that space's moderators).

**Live, not seeded.** `phases` and `phaseMeasure` are live parts of a template: read from the template every time, never copied onto a space ([plan-template-tab-list](plan-template-tab-list.md), "Words, phases and the home icon are read live"). A space cannot have its own list of phases. It can only read a different template (a space's own template, `space.template`).

**Parallel bars already exist, inside one module.** Planner - Goals draws one card per goal with a progress bar from its steps (`goalState()`, `modules/goals/src/goals-lib.js`). A Learning space can have goals Math, English and Chemistry today, each with steps, and see three bars in the Goals view. What it lacks: the bars are not in the space's strip, and To-do tasks do not fill them. Planner - Projects has fields with choices (for example an Area field: Design, Development, Product) and rows by field, but no bar per choice.

**The shipped templates.** Projects: Plan, Design, Build (main), Test, Release, measured by `dates`. Learning: Learn, Practice (main), Review, by `goals`. Mentoring: Developing (main), Proficient, Accomplished, Mastered, by `goals`. Games: Ideation, Planning, Creation, by `progress`. Travel: Planning, Booking, Pre-Trip, Trip (main), Post-Trip, with no measure written (so `dates`). Social: no phases.

## Reuse check

| Piece | What core has | Which | Why |
|---|---|---|---|
| The list of bars, their names, colours, icons, order | The template's `phases`, its editors, `colorOf()`, the icon picker | 1, use it (option B); a second copy under option A | Every field a bar needs is there. Option A would build a second copy. |
| How an object names its bar | The `phase` field of the refs summary, checked by `objectSummary()` | 1, use it | Already shaped (a phase id, 40 characters) and already read by the count. A second field would split one idea in two. |
| What fills a bar | `tallyOf()` (`{ done, total }` per phase) and `phaseTallyOf()` | 2, extend once | It reads only the `plan` kind. Widen it to any module whose summary maps `phase` and `done`; then To-do, and later others, count with no copy. |
| Bar state per phase | `statesOf()` | 2, extend once | One more branch: under the parallel reading every phase gets its count and none is "current". |
| A task naming its bar | Nothing in To-do | 3, in To-do | Only To-do's own editor knows its task; it reads the list from `host.phases()`. The manifest's refs change is core by the rule, so it is reviewed as core. |
| Drawing a bar | `host.ui.progress` (pages in a module); the strip's own drawing in `public/space.js` and `phaseTrack()` | 2, extend once | The strip is drawn by the host, not by a module. A pure `phaseBars()` beside `phaseTrack()` in `public/phases.js` gives the words and fractions; the strip draws them with the same `sdk-progress` classes. |
| The state route and the SDK | `GET /api/spaces/:id/phases`, `host.phases()`, `phaseStates` | 1, use them | They carry `measure` and per-phase state already; the new reading only adds a value. |
| Who may see and change | The phases route's rule, the template's editors | 1, use them | No new right. |
| Per-module bars with no space strip (option C) | Goals' cards; `host.ui.progress` | 1 | Already built for Goals; To-do could draw them with the shared piece. |

## The options

### A. Tracks beside phases

A new template field, for example `tracks: [{ id, label, icon?, color? }]`, its own editor page, its own strip row under the phase bar, its own summary field, its own state route and `host.tracks()`. A space may have phases and tracks at once (a project with Plan, Build, Release in time, and Design, Development, Product as work).

- **Costs:** large. A second list, editor, validation, summary field, count, route, SDK call, strip row and phone line, and a check for each. The strip gets taller or more crowded on a phone.
- **Rules out:** nothing. It is the most capable.
- **Against it:** it copies the phases machinery almost line for line, which the reuse rule asks us not to do, and nothing shows yet that one space needs both.

### B. The phase list read side by side (the planner's lean)

The same `phases` list, with one new reading: the phases run side by side instead of one after another. Each phase is drawn as its own bar that fills as the work naming it is done. One phase in the list gives a single indicator.

- **Costs:** medium. One new value for the measure, one branch in `statesOf()`, the count widened to any module, a `phaseBars()` for the strip, To-do's phase field, and the Phases pages hiding what has no meaning side by side (dates, Main, the Done switches).
- **Rules out, for now:** a space with both a timeline of phases and parallel bars. If one is needed later, option A can be built on top, and everything here (the count, To-do's field, the bars) carries over.
- **For it:** Thomas's own words treat it as the same thing read differently ("we call it phases... but a project might just be a single progress indicator"). Every template, editor, colour, icon, picker and summary field is used as it is.

### C. Bars inside modules only

No space strip. Goals keeps its cards; To-do gains a progress bar per group of tasks (for example by a tag or a list), drawn with `host.ui.progress`.

- **Costs:** small, module lane only.
- **Rules out:** the space showing its progress anywhere but inside a module, and work from two modules filling one bar (Thomas's "driven by todos instead of plans even" means To-do and the planners must feed the same bar).
- **When it fits:** if Thomas only wants To-do to show progress inside itself.

**Lean: B.** It answers both of Thomas's examples with the least new code, it is where the count must go in any case (A needs the same widened count and To-do field), and it leaves A open as a later addition. Thomas chose B (decision 1).

## The contract, under option B

### The template

- `phaseMeasure` gains one value, `parallel` (decision 1). A template with `parallel` and no phases is valid, as today; it shows no strip.
- Under `parallel`, `main` is ignored and the editors hide the Main choice. A saved `main` is kept, not refused, so switching back loses nothing.
- Nothing is seeded or offered: `phases` and `phaseMeasure` stay live parts. A template edit reaches every space that reads it at once, as today, and the offer keeps its fixed line that words and phases follow the template.

### What fills a bar

- The count reads every module on in the space whose refs produce a kind with `summary.phase` and `summary.done`, not only the `plan` kind. The same count serves `goals` and `parallel` (decision 2): a To-do task naming a phase moves a phase measured by goals too. Each object that names one of the template's phases and has `done` true or false counts once. An object with no done state (a note) counts for nothing, as today. The 5000 cap applies per module, and the 5 second memo keys on every counted module's stamp.
- A bar is `{ done, total }`: done objects over objects naming it. Not weighted by size or by a goal's own `progress` (small choice 11).
- A bar with no work naming it reads **No work yet**, drawn empty. It is never shown as done.
- A bar is done when `total > 0` and `done === total`. There is no Done switch under `parallel`, and no current phase.
- Only a space-scope object counts. A To-do task on the environment's own list names no space's phase.

### The server

- `server/phase-measure.js`: `statesOf()` under `parallel` gives each phase `done` and `work: { done, total }` (see small choice 7 on the field's name) and no `current`.
- `server/index.js`: `phaseTallyOf()` widened as above; `phaseStatesOf()` counts under `goals` and `parallel`.
- `PUT /api/spaces/:id/phases/:phase/done` under `parallel`: 400 `This template's phases fill from their work; there is no Done switch.`
- `GET /api/spaces/:id/phases` answers `{ measure: 'parallel', phases: [{ id, label, icon?, color, done, work }] }`. Who may read it is unchanged.
- `server/templates.js`: `PHASE_MEASURES` gains the value.
- **The line that says what moves the phases** (option 1 of #1572, built by another builder now): step 1 changes it too. Under `goals` its count reads "3 of 5 done", not "3 of 5 goals done", because tasks now count and a task is not a goal (decision 2). Under `parallel` it reads "Fills as work is done" with the total ("12 of 30 done"). If that builder's line has landed, step 1 edits it where it lives; if not, it lands with the new words.

### To-do (core, because its manifest's refs change; then module lane)

- A space-scope task may name one phase: a stored `phase` (a phase id), shown in the task editor as a choice of the space's phases from `host.phases()`, with **None** first. The choice shows only while the template has phases and the measure is `goals` or `parallel`.
- On To-do's own page, which lists many spaces' tasks, the choice is not shown for now (it has no space's phases there). A task's phase is set when To-do is open in its space. See small choice 13.
- The manifest's `task` summary maps `"phase": "phase"`.
- The `addTask` and update actions take an optional `phase`, so an agent can name it. A phase the template does not have is refused with one sentence.
- To-do gets a version bump.

### The strip, wider than a phone

- Under `parallel` the strip draws one short bar per phase, in the template's order: the phase's icon, its name, the bar in the phase's colour, and "4 of 9". A done bar says "done". An empty one says "No work yet".
- The closing words are option 1's line for this reading: **Fills as work is done**, with the total, for example "12 of 30 done". Step 1 sets the words (see "The server"); this step draws them.
- When the bars do not fit, they give way as the segments do today: first the counts, then the names, keeping the bars. A press opens the list of all bars with their counts.
- With one phase, the strip is one bar with its name: the single indicator.
- `public/phases.js` gains `phaseBars(measured)`, pure, answering `{ bars: [{ id, label, color, icon, done, total, fraction, words }], close, said }`, so the server checks and the page read the same words.

### The phone

- The slim line under the top row: the label reads the overall count ("12 of 30 done"), and the 2 px line is split into one equal segment per bar, each filled by its own fraction in its own colour. A long press on a segment says its name and count, as today. Tapping the strip opens the list of bars, as the chip opens the phases today.

### The Phases pages and Set up

- The measure select gains the choice: **Side by side: each fills as its work is done**. Under it, the Main choice and Set up's dates and Done switches are hidden; the saved dates and switches stay stored.
- The page's hint, under `parallel`: "Each phase is its own bar. Tasks and planner entries that name it fill it."

### The SDK

- `host.phases()` answers `.measure === 'parallel'` and each phase's `done` and `work`. `phaseStates` fires as now. No new call.
- `host.util.phaseTimeline()` under `parallel` gives undated bands, so the Calendar wash, the Planner's rails and Budget's bands draw nothing, with no change in those modules.

### Who sees and who edits

- Sees: as the phases today. Anyone who may enter the space may read the route; the strip asks for it for signed-in people other than guests. Only counts leave the server, never an object's words.
- Edits the list: whoever edits the template (the host, and an owner on a single install), as today. A space cannot change its own list (small choice 10).
- Fills a bar: anyone who may mark the work done in its module.

## Left to build, in order (option B)

| Step | What | Who | Size |
|---|---|---|---|
| 1 | **The count and the reading.** `PHASE_MEASURES`, `statesOf()` under `parallel`, `phaseTallyOf()` widened to any module with `phase` and `done` for `goals` and `parallel`, the Done route's refusal, and the #1572 option-1 line's words ("3 of 5 done" under `goals`, "Fills as work is done" under `parallel`) | server-development (core) | M |
| 2 | **To-do names a phase.** The stored field, the editor choice in a space, the summary mapping, the actions, the version bump | the To-do module agent, after step 1 (the manifest change is core) | S |
| 3 | **The bars.** `phaseBars()` in `public/phases.js`; the strip and the phone line under `parallel` | experience-design (core) | M |
| 4 | **The pages.** The measure's new choice, Main, dates and switches hidden; the hint | experience-design (core) | S |
| 5 | **A template that uses it**, when Thomas names one (small choice 12) | server-development | S |

Steps 1 and 2 can be checked without the strip. Step 3 needs step 1. Step 4 can go with step 3.

## Verify

- **Step 1, by a tool:** `tools/check-phase-measure.mjs` (the neighbour): `statesOf()` under `parallel` gives each phase its count, none current, no Done switch read; an empty phase is not done; a To-do-shaped summary with `phase` and `done` counts; a summary with no `done` does not; an unknown phase id does not; `goals` spaces now count tasks too (decision 2), and the option-1 line reads "3 of 5 done" under `goals`. `tools/check-templates.mjs`: the new value is accepted and an unknown one refused.
- **Step 2, by a tool:** To-do's own tests: a task keeps a known phase, refuses an unknown one, and its summary carries it. `npm run check:module -- todo`.
- **Step 3, by a tool and by looking:** a new case file or `tools/check-phases.mjs` for `phaseBars()` (one bar, three bars, an empty bar, all done). By looking, on a throwaway server in a browser, at desktop width, 390 px and 320 px: three bars filling as tasks are ticked, light and dark themes.
- **Step 4, by looking:** the choice on Manage's and the console's Phases pages; Set up hides dates and switches under `parallel`.
- **Not checkable here:** nothing in this plan touches a call, so no LiveKit is needed. A real phone and a screen reader are not available here; the phone line is checked only at 390 px in a desktop browser.

## Where it meets the other work

- **Option 1 of #1572 (being built now).** Its line says what moves the phases. Since tasks count under `goals` (decision 2), its words "3 of 5 goals done" become "3 of 5 done", and this plan adds the `parallel` case ("Fills as work is done"). The step-1 builder (server-development: the count and the `parallel` reading) changes that line as part of step 1. The option-1 builder can be told before it lands; if not, step 1 changes it after.
- **#1572 question 2, should other content count.** Answered for To-do by decision 2, with the rule for the rest: any module counts once its summary maps `phase` and `done`. A poll closed or a document marked final counts only when that module adds both; no core change is needed then. The rule holds under `goals` as well as `parallel`, so it changes what moves Learning's and Mentoring's phases.
- **#1572 question 3, mixed rules.** Left open. Option B keeps one measure per template. A mix (dates for the start, goals for done) would later be a second field beside `phaseMeasure`, and nothing here blocks it.

## Small choices taken on the planner's lean

Recorded so the builders do not guess. Thomas may reverse any.

1. Under `parallel` there is no Done switch; a bar is only its work.
2. A bar counts objects, not size or a goal's own `progress`.
3. An object names at most one phase.
4. Under `parallel`, Main, the dates and the switches are hidden, not deleted.
5. A bar with no work reads "No work yet" and is never done.
6. The bars keep the template's order.
7. The state field for a bar's count is `work: { done, total }`, not the existing `goals`, because tasks are not goals. Under `goals` the existing `goals` field stays as it is.
8. The code avoids the word "track": LiveKit's `Track` is used in `public/space.js`, and `phaseTrack()` already names the strip's segmented bar.

Taken on the lean on 2026-12-06, when Thomas decided 1 and 2 below and left these as they were proposed (the former open questions 2 and 4 to 7, kept below as the record):

9. **The word.** A person reads "Phases" everywhere, with **Side by side** as the measure's choice; the code value is `parallel`. Templates do not rename the word.
10. **Who defines the bars.** The template only, live, as phases today. A space with different bars reads its own space template. A list a space edits for itself would be its own plan.
11. **No weighting.** A bar counts objects, not Planner - Projects' size or a goal's own progress (the same as small choice 2).
12. **No shipped template uses it at first.** It is tried on a template edited by hand; step 5 waits for Thomas to name one.
13. **To-do's own page** does not offer a task's phase for now; it is set when To-do is open in the task's space.

## Decisions

Thomas, 2026-12-06, chosen from the offered options.

1. **Option B: the phases read side by side.** A template's `phases` can be read as parallel bars through a new `phaseMeasure` value, `parallel`. Each phase is its own bar that fills as the work naming it is done; one phase gives a single indicator. Reason: it is the same list read differently, as Thomas put it ("we call it phases... but a project might just be a single progress indicator"), and it reuses the whole phases machinery; tracks beside phases (option A) stay possible later.
2. **To-do tasks count under `goals` as well: one rule for all work.** Any object that names a phase and has a done state counts, under `goals` and under `parallel`, whichever module holds it. Reason: one rule is easier to explain, and it answers #1572 question 2 for To-do. It changes what moves Learning's and Mentoring's phases, and the option-1 line's "3 of 5 goals done" becomes "3 of 5 done".

The related decision, recorded on #1572: option 1, the space says what moves its phases (Thomas, 2026-12-06).

## Open questions for Thomas

None blocks the build. The questions below were answered or taken on the lean on 2026-12-06 and are kept as the record.

1. **Which option: A, B or C?** Answered: **B** (decision 1).
2. **The word a person reads, and the code name.** (a) "Phases" everywhere, with "Side by side" as the measure's choice; code value `parallel`. (b) A person reads "tracks" under that reading; code value `parallel`. (c) The template names the word, which needs a new overridable word (templates take only `space` and `member` today, plan-templates-redesign decision 6). Lean: **(a)** for the first build: the strip shows each bar's own name (Design, Math), so the generic word is rarely read. Taken on the lean (small choice 9).
3. **Do To-do tasks also count for phases measured by goals?** (a) Yes, one rule for every reading. (b) Only under `parallel`. Answered: **(a)** (decision 2).
4. **Who defines the bars: the template only, or each space?** Learning's subjects may differ per learner. (a) The template only, live, as phases today; a space with different subjects reads its own space template. (b) The template seeds a list a space then edits in Set up (a new stored list on the space; the stored key `phases` already holds the dates, so it needs a new name). Lean: **(a)** now, (b) as its own plan if spaces need it. Taken on the lean (small choice 10).
5. **Should a bar weigh work?** (a) Count objects. (b) Use Planner - Projects' size, or a goal's own progress. Taken on the lean, **(a)** (small choice 11).
6. **Should a shipped template use it?** For example Projects with Design, Development, Product, or Learning with subjects. Taken on the lean, **none at first** (small choice 12). Step 5 waits for Thomas to name a template.
7. **Naming a task's phase from To-do's own page**, where tasks of many spaces are listed. (a) Not there for now. (b) The page fetches each space's phases. Taken on the lean, **(a)** (small choice 13).
