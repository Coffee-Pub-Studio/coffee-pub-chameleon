# Phase Pace Plan

**Audience:** Thomas, who decides how a space tells whether its work is on pace for its dates; server-development (the count, the shared rule, the route, the AI context and the checks), experience-design (the strip, the phone line, the sheet, Set up and the Phases pages) and the module agents of To-do, Goals and Project (each its own lane, filed as issues). The rule, the route and the template's reading are core, so the core steps are not module-lane work.

**Status:** Drafted 2026-12-08 by product-planner. Decided the same day: Thomas made decision 1, then answered the plan's three questions on the planner's recommendation (decisions 2 to 4). Built (status corrected 2026-12-31 by content-manager from the code on `main`; decisions unchanged): steps 1 to 5 (`paceOf()` and `barSpansOf()` in `public/phases.js`, work counted under every measure with no `goals` field (`tools/check-phase-measure.mjs`), the AI context's `work` and `pace` (`server/ai-context.js`), the strip's "Behind by N days" and `host.util.phasePace()`, and bar dates under side by side in Set up), and To-do's phase choice from step 6. Not checked: Goals and Project under step 6, which were optional. Nothing in this plan was run when it was written: every fact below was read as code on `main` at `bbd8262d` or read in the documents named, and none was tried live. It comes from GitHub issue #1572, question 3 ("Should one space be able to mix rules?"). Thomas's answer, 2026-12-08: "i think it has to be a combo. how can you know if you are going to miss a date unless you track work against the dates?"
2. **Pace shows wherever a phase has dates and work, under any measure, with no new setting** (question 1, option A). The measure still decides done and current; pace is a reading beside it. Reason: no new setting and no rename of the measure, and every template with dates gets it, Projects included.
3. **The strip says "Behind by N days" while a phase runs and "Late" after its end; no forecast for now** (question 2, option (a)). Reason: it is steady from a phase's first day and needs no guess about speed.
4. **Side by side bars may have their own start and end, overlapping allowed** (question 3, option (a)). Their spans come from a separate `barSpansOf()` and are kept out of `timelineOf()`, so the modules that draw bands keep drawing nothing under `parallel`.

## The idea

A phase has dates and also fills from the work done against it, and the space says whether that work is on pace for the dates: ahead, on pace, behind, or past its end with work still open. Today a template picks one rule for the whole space, so a space sees either its dates or its work, never one judged against the other.

## What was read

- [plan-progress-tracks](plan-progress-tracks.md): its decisions (the `parallel` reading; To-do tasks count under `goals` too) and its steps 1 to 4, which are on `main` though that plan's status line still says nothing is built (content-manager's to correct).
- [plan-templates-redesign](plan-templates-redesign.md), "Phases and their measure", decisions 37 and 38.
- Issue #1572 and its comment of 2026-12-06 (option 1: the space says what moves its phases).
- The code cited below.

## What core has today

- **The measure.** `phaseMeasure` is one of `dates`, `goals`, `progress`, `parallel` (`server/templates.js`, `PHASE_MEASURES`). It is a live part of the template, never copied onto a space. Shipped: Projects `dates`, Learning and Mentoring `goals`, Games `progress`, School `parallel`, Travel none (so `dates`).
- **The count.** `phaseTallyOf()` in `server/index.js` counts, per phase, every space-scope object in a module on in the space whose refs summary maps `phase` and `done` (today Goals, Project and To-do), at most 5000 a module, kept 5 seconds. `phaseStatesOf()` counts **only under `goals` and `parallel`**.
- **The states.** `server/phase-measure.js` `statesOf()`: under `goals` a phase with work gets `goals: { done, total }`; under `parallel` every phase gets `work: { done, total }`; under `progress` and `goals` the first phase not done is `current`. `skippedOf()` marks phases skipped on purpose.
- **The timeline.** `public/phases.js` `timelineOf()` gives each phase its dated band and `current` by today, under every measure but `parallel`, where every band is undated (so the Calendar wash, Project's and Itinerary's rails and Budget's bands draw nothing). Only the main phase and the last phase hold an end of their own; every other phase ends the day before the next dated one starts.
- **The strip.** `phaseTrack()` already draws, in the current segment, a fill from the left as far as today with a thin line at its edge (`segments[].progress`, `.sdk-band-progress` in `public/sdk/system.css`). Under `goals` the dates place the segments and the measure says which is done and now. `tallyWords()` says "3 of 5 done" for the current phase; `ruleWords()` says what moves the phases. `phaseBars()` draws the `parallel` bars, which have no dates.
- **The phone.** The strip is a 2 px line with a dot at today (`system.css`, the narrow rules).
- **The sheet and Set up.** `public/phase-sheet.js` lists the timeline's rows, or under `parallel` the bars, read only. Set up's Phases tab (`public/space-setup.js`) sets dates under every measure but `parallel`, and the Done switches under `progress` and `goals`.
- **The Phases pages.** Manage (`public/template-pages.js`, `MEASURES`) and the host console (`public/host-templates.js`, `MEASURES`) offer the measure as one select, "What tells a phase is done".
- **The SDK.** `host.phases()` gives the states and `.measure`; `host.util.phaseTimeline()` gives the bands.
- **The AI context.** `server/ai-context.js` sends each phase's name, start, end and `current`, skipped phases left out. It calls `timelineOf` without the measure and sends no work count.
- **The done window.** `server/issues.js` `cutoffOf()` reads the current band's start from the timeline. Pace does not touch it.
- **Modules that carry `phase`:** Goals, Project and To-do (their refs summaries). To-do shows its phase choice only under `goals` and `parallel` (`modules/todo/src/todo.js`). Modules that read the phases: Goals, Project, Itinerary, To-do, Calendar, Budget.

**Skipped phases.** A skipped phase has no dates, is never done or current, counts no work, and is not drawn or counted in "Phase N of M" or the tally. So it has no pace and never pulls the space's pace down. Work that still names a skipped phase drops out of every count silently; small choice 6 says how the sheet tells it.

## Reuse check

| Piece | What core has | Which | Why |
|---|---|---|---|
| A phase's dates | `timelineOf()` bands, Set up's date rows, `space.phases` | 1, use it (phases in order) | The sequence's start and end are already there. |
| Dates for side by side bars | Nothing: `parallel` drops the dates | 2, extend once (only if question 3 is yes) | One pure `barSpansOf()` in `public/phases.js` beside `timelineOf()`, so the modules that draw bands keep drawing nothing under `parallel`. |
| A phase's work | `phaseTallyOf()`, `tallyOf()`, `statesOf()` | 2, extend once | Count under every measure, and give every phase one field, `work: { done, total }`. The `goals: { done, total }` field is the same count under another name and is replaced (no alias). |
| The judgement | Nothing | 2, extend core once | A pure `paceOf()` in `public/phases.js`, read by the server (AI context), the strip, the sheet and the SDK, so no module computes pace itself. |
| Drawing it | `phaseTrack()`'s current-segment fill and today line; `phaseBars()`; `host.ui.progress`; `.sdk-status` with `data-tone` | 1, use them | The fill changes meaning (work, not time); the today line stays as the needle. The word is a status chip with the theme's ok, warn and danger tones. |
| Modules showing pace | `host.util.phaseTimeline()` | 2, extend once | Each band carries `pace`, so Goals and Project read it instead of each building its own. |
| A setting | `phaseMeasure` and its select | 1 under option A below (no new setting) | Pace shows wherever dates and work both exist. |

## Decisions

Thomas, 2026-12-08. Decision 1 on #1572 question 3; decisions 2 to 4 chosen from the plan's questions, each the recommended option.

1. **Dates and work together.** A phase can have dates and also fill from the work done against it, and the space tells whether the work is on pace for the dates. Reason, in his words: "how can you know if you are going to miss a date unless you track work against the dates?"

## The options

### How it sits with the four measures (question 1)

- **A. Pace is a reading, not a measure (the planner's lean).** No new setting. The measure still says what makes a phase done and which is current. Wherever a phase has a start, an end and at least one object of work naming it, the space shows its pace, under any measure. Costs: the count runs for every space with phases (it is memoised, so one read per 5 seconds per space at most); To-do's phase choice shows under every measure. Rules out: a template that has dates and work but wants no pace shown (a space with no dates or no work shows none).
- **B. As A, but only under `goals` and `parallel`.** Spaces measured by dates or by hand never show pace. Costs: the least change. Rules out: Projects (`dates`) seeing pace unless its template changes measure.
- **C. A fifth measure, `pace`.** Phases in order, done by work, judged against the dates. Costs: one value, but it nearly copies `goals`, and side by side bars still cannot have dates. Rules out: pace on bars.
- **D. Two settings.** `phaseMeasure` split into "what makes a phase done" (dates, hand, work) and "dates on or off", with the order (in turn or side by side) as a third. Costs: the most: a stored key renamed in every template, two editors, more combinations to check. Rules out nothing.

Lean: **A**; Thomas chose A (decision 2). It needs no setting and no rename of the measure, and it answers Thomas's point for every template that has dates, Projects included.

### How "on pace" is computed (question 2)

The share of the phase's work done is set against the share of its days gone, and the difference is said in days.

- A phase is judged only when it has a start, an end, and work (`total > 0`). A phase with no dates, an open end, or no work shows no pace: its dates and "No work yet" read as today.
- **Before its start:** not judged. A phase cannot be behind before it begins.
- **Between start and end:** `D` is its days (end and start counted), `k` the day it is on (1 on its first day). Expected share is `(k - 0.5) / D`, the same point the today line marks. Done share is `done / total`. The gap in days is `(expected - done share) * D`, rounded. Within the slack (small choice 2) it is **On pace**; above it **Behind by N days**; below it **Ahead by N days**.
- **All done:** **Done**, at any time.
- **After its end with work open:** **Late**, with what is left.
- Work added during a phase lowers the done share at once; that is the honest reading and is not smoothed.

Two ways to say "will miss the date":

- **(a) Behind by N days, then Late (the planner's lean).** "Behind by 3 days" already says the date is at risk; it is steady from the first day and needs no guess about speed.
- **(b) A forecast at the current rate.** From the work done per day so far, the day it will be finished: "At this rate, done Mar 14, 5 days late". It swings early in a phase and says nothing while nothing is done, so it would show only after a quarter of the phase.

### Dates for side by side bars (question 3)

- **(a) Yes (the planner's lean).** Under `parallel`, Set up gives each bar its own start and end. Bars may overlap (Math, English and Chemistry share one term). The band modules (Calendar, Project, Itinerary, Budget) keep drawing nothing under `parallel`: the bars' spans come from a new `barSpansOf()`, not from `timelineOf()`.
- **(b) Not now.** Pace only for phases in order; the bars stay undated.

### What the strip shows

Not asked: taken as small choices 3 to 5, on the lean.

## The contract (decisions 2 to 4)

### The shared rule, `public/phases.js`

- `paceOf(span, work, today)`, pure. `span` is `{ start, end }` (a band, or a bar's span), `work` is `{ done, total }`. Answers `null` when not judged, else `{ state, days, left, words, said, tone }`: `state` one of `ahead`, `on`, `behind`, `late`, `done`; `days` the whole days ahead or behind (0 when on pace); `left` the work not done; `tone` `ok`, `warn`, `danger` or `neutral` (small choice 4).
- `barSpansOf(phases, dates)`, pure: under `parallel`, each bar's own `{ start, end }` from the space's stored dates, `null` for a bar without both. No contiguity, no fallback to the day the space was made.
- `problemOf(phases, dates, { measure })` under `parallel`: only a real day for start and end, an end not before its start, a skipped bar has no dates. The sequence's rules do not apply.
- `phaseTrack()`: the current segment's fill is the work's share when the phase has work (else as today, time); its today line stays. Each segment carries `pace`. `close` gains `pace` (the label phase's words) and `said` reads it.
- `phaseBars()`: each bar carries `pace` and a `today` fraction (where today falls in its span, `null` without one). The label's closing words name the worst bar (small choice 5).
- `tallyWords()` reads `work` under every measure (no `goals` field).

### The server

- `phaseStatesOf()` counts the work under every measure while the template has phases.
- `statesOf()`: every phase that has work carries `work: { done, total }` under every measure; under `goals` that count also decides `done`, as decision 38 says. The `goals` field is removed, and `tallyWords()`, Set up and any reader of `.goals` move to `work` in the same change.
- `GET /api/spaces/:id/phases` answers `{ measure, phases }` as now, with `work` as above. The server sends counts, not pace: pace depends on the reader's today, so the page computes it with `paceOf()`.
- `PATCH /api/spaces/:id` with phase dates under `parallel` is checked by `problemOf(..., { measure: 'parallel' })` (400 with its sentence).
- The Done route is unchanged.
- `server/ai-context.js`: passes the measure to `timelineOf`, and each phase gains `work` ("3 of 9 done") and `pace` (`paceOf`'s words, with today in the asker's time zone). Under `parallel`, each bar's own span. Skipped phases stay out.
- `server/issues.js` `cutoffOf()`: unchanged.

### The SDK

- `host.phases()`: each phase's `work`, under every measure.
- `host.util.phaseTimeline()`: each band carries `pace` (`paceOf`'s answer, or `null`). Under `parallel` the bands stay undated, so band modules draw nothing; a module that wants a bar's pace reads `host.phases()` and a new `host.util.phasePace(id)`, which answers `paceOf` for that phase under any measure. Both use the shared rule; no module computes pace.

### The strip, wider than a phone

- Phases in order: the current segment fills by work, in the phase's colour, and the thin line marks today, so a fill short of the line reads as behind at a glance. After the label and the count, one status chip with the pace words in its tone (words, never colour alone): "Build · 4 of 9 done · Behind by 3 days".
- Side by side: each bar gets a thin today line where it has a span, and its pace words replace "4 of 9" when judged (the count moves to the tip and the sheet). The closing words name the worst bar.
- Theme tokens only: the fill is the phase's colour (`--tint`), the line `--jr-pin-fill`, the chip `.sdk-status` with `data-tone`.

### The phone

- The 2 px line: the current segment's fill shows the work's share, the dot stays at today. The slim label reads "Build · Behind by 3 days" (the pace words in place of the count). Side by side: the label reads the worst bar's words.

### The sheet

- Each row (or bar) gains its pace words after its dates or count. A phase that is not judged says nothing more.

### Set up, Manage and the host console

- Set up under `parallel` shows a start and an end for each bar (question 3 (a)), with the hint "Give a phase dates to see if it is on pace."
- Manage's and the console's measure hints gain one sentence under `dates`, `goals` and `progress`: "Work that names a phase shows whether it is on pace for its dates." No new select.

### Modules (each its own module agent; filed as issues, not built here)

- **To-do:** show the phase choice whenever the template has phases, under any measure, so tasks count for pace. Patch bump. Needed for the feature.
- **Goals** and **Project:** show the phase's pace beside its name where they group or rail by phase, from `host.util.phasePace()`. Optional; no copy of the rule.
- **Itinerary, Calendar, Budget:** no change. Itinerary's entries carry no `phase` in their summary, so they do not count.

## Words a person reads

All placeholders for Thomas to change; plain and short.

| Where | Words |
|---|---|
| On pace | "On pace" |
| Behind | "Behind by 3 days", "Behind by 1 day" |
| Ahead | "Ahead by 2 days" |
| Past its end | "Late: 4 left" |
| All done | "Done" |
| Not judged | nothing added |
| A bar, screen reader | "Chemistry, 4 of 9 done, behind by 3 days" |
| Set up hint | "Give a phase dates to see if it is on pace." |
| Manage and console hint | "Work that names a phase shows whether it is on pace for its dates." |
| Skipped phase with work (sheet) | "2 tasks name a skipped phase." |
| Forecast, only under question 2 (b) | "At this rate, done Mar 14, 5 days late" |

## Left to build, in order

| Step | What | Who | Size |
|---|---|---|---|
| 1 | **The rule.** `paceOf()`, `barSpansOf()`, `problemOf` under `parallel`, `tallyWords()` on `work`, the words; cases in `tools/check-phases.mjs` | server-development (core) | S |
| 2 | **The count and the route.** Work counted under every measure, `work` on every phase, `goals` removed and its readers moved, parallel dates accepted; `tools/check-phase-measure.mjs` | server-development (core) | M |
| 3 | **The AI context.** Measure passed, `work` and `pace` per phase; its check | server-development (core) | S |
| 4 | **The strip, phone line and sheet**, and `host.util.phaseTimeline()`'s `pace` and `host.util.phasePace()` | experience-design (core) | M |
| 5 | **Set up and the Phases pages.** Bar dates under `parallel`; the hints | experience-design (core) | S |
| 6 | **Module issues.** To-do (needed), Goals and Project (optional) | each module agent | S each |

Step 1 first, with `barSpansOf()` (decision 4). Steps 2 and 3 after 1. Step 4 after 1 and 2. Step 5 after 2 (unblocked by decision 4). Step 6 after step 4 (Goals and Project need `phasePace`); To-do's issue can go after step 2 (unblocked by decision 2). Nothing waits on Thomas but go and the build kind.

## Verify

- **Step 1, by a tool:** `paceOf()`: before the start (null), first day, mid-phase on pace, behind by 3, ahead by 2, all done early, past the end with work open, no end (null), no work (null), a one-day phase, the slack at its edge. `barSpansOf()`: overlapping bars, a bar with only a start. `problemOf` under `parallel`: an end before its start refused, overlap allowed.
- **Step 2, by a tool:** `statesOf()` gives `work` under each of the four measures; a skipped phase has none; no `goals` field anywhere; `goals` still decides done from `work`. A parallel bar's dates saved and refused as the rule says.
- **Step 3, by a tool:** the AI context's phases carry `work` and `pace`, skipped phases left out, `parallel` bars with their own spans.
- **Steps 4 and 5, by looking**, on a throwaway server in a browser at desktop width, 390 px and 320 px, light and dark: a Projects space with dated phases and To-do tasks ticked to make it on pace, behind and late; School with dated bars. Screen-reader text read from the page, not heard.
- **Not checkable here:** nothing touches a call, so no LiveKit is needed. No real phone or screen reader is available; the phone line is checked only at 390 px in a desktop browser. Pace over real weeks is checked only by giving `today` to the rule.

## Small choices taken on the planner's lean

Thomas may reverse any.

1. Pace is computed on the page with the reader's today, and on the server with the asker's time zone for the AI; the route sends counts only.
2. The slack for "On pace" is one day, or a twentieth of the phase's days when that is more (5 days in a 90-day phase).
3. In the current segment the fill is work and the line is today; the fill is never both.
4. Tones: On pace and Ahead `ok`, Behind `warn`, Late `danger`, Done `neutral`. Words always beside the tone.
5. Side by side, the strip's closing words name the worst bar: the one furthest behind, else late, else on pace; two or more behind read "2 behind".
6. Work naming a skipped phase is not counted anywhere, and the sheet says how many objects name a skipped phase so they are not lost silently.
7. The measure keeps the name `goals`: it is shown as "Goals" on the Phases pages, and renaming it is not part of this plan.
8. A phase in order with an open end (the last one with no end) has no pace, as a phase with no dates.

## Questions for Thomas

All three answered 2026-12-08 on the recommendation (decisions 2 to 4); kept as the record.


1. **Where does pace show?** (a) Wherever a phase has dates and work, under any measure, with no new setting. (b) Only under the measures that fill from work (`goals`, side by side). (c) A fifth measure, "Pace". (d) Two settings: how a phase is done, and dates on or off. **Recommended: (a).**
2. **How does the strip warn that a date will be missed?** (a) "Behind by 3 days" while the phase runs, "Late" after its end. (b) Also a forecast from the work done so far: "At this rate, done Mar 14, 5 days late". **Recommended: (a).**
3. **Can side by side bars have dates?** (a) Yes, each bar its own start and end, overlapping allowed. (b) Not now: pace only for phases in order. **Recommended: (a).**

## What is not decided

- Nothing blocks the build. Go and the build kind are Thomas's to give.
- A forecast ("At this rate, done Mar 14") is left for later (decision 3).
- Whether "done early" or "done late" should be said: the summaries carry no day an object was done, so it cannot be told today.
- Weighting work by size or a goal's own progress stays off, as plan-progress-tracks small choice 2.
