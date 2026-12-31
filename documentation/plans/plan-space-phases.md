# Space Phases Plan

**Audience:** Thomas, who decided what a space may do with its phases. server-development builds the stored set, the rules and the
routes; experience-design builds Configuration, the strip's live update and the shared pieces; the module agents of Goals, Project,
Itinerary, To-do, Timesheets, Calendar and Budget each build their own step.

**Status:** Built, steps 1 to 10, as try builds (2026-12-31); see "Progress". Decided by Thomas 2026-12-31 (four decisions). The plan's two open questions were taken at the
planner's lean by the project manager, 2026-12-31 (small choices 6 and 7); Thomas may change them.
Issue #2192, "Settings: a space sets its own phases, and can hide them". Thomas, 2026-12-31: "a space should be able to set its own
phases. is there a reason it can't?" and "Add a question about if it should be able to be not showed." The facts below, written before the build, were read as
code on `main` at `3b65baaf`; nothing was run.

## The idea in one paragraph

A space starts with its template's phases. In Configuration > Phases an owner may add, remove, rename and reorder them, and change the icon,
the colour and how they are measured. From then on the space has its own set, and everything that shows or counts phases there reads
that set. One switch hides phases altogether; the set, its dates and the work that names it are kept, and come back with the switch.

## What it is today

- **The template owns the set.** `phases` (at most 12, each `id`, `label`, `main`, `icon`, `color`) and `phaseMeasure` are template
  fields (`server/templates.js`). [plan-templates-redesign](plan-templates-redesign.md), decision 11: "The template defines the set, the
  space's Set up holds the dates, modules read them." [plan-progress-tracks](plan-progress-tracks.md), small choice 10, said the same and
  that "a list a space edits for itself would be its own plan". This is that plan, and it replaces both on this point.
- **So there is no technical reason a space can't.** It was a choice, and the code reads the set through one place.
- **The space holds two things**, by phase id: `space.phases`, the dates and skips (`{ trip: { start, end } }`, `{ booking: { skipped: true } }`),
  and `space.phaseDone`, the Done switches. The key `phases` is therefore taken: it is the dates, not the set.
- **One resolver.** `Store#lookOf(spaceId)` gives a space its phases and measure, read live from its template. Two small copies,
  `phasesOfDraft` and `measureOfDraft`, do it for a record not saved yet. Home and an aside read the environment's template.
- **The rule is one file**, `public/phases.js`, used by the server, the pages and the SDK: `problemOf`, `timelineOf`, `barSpansOf`, `paceOf`.
  `statesOf` and `tallyOf` (`server/phase-measure.js`) add the state and the count of work.
- **There are four measures**, not three: `dates`, `goals`, `progress` and `parallel` (**Side by side**, [plan-phase-pace](plan-phase-pace.md)).
- **An unknown phase id is kept, never cleaned up.** Dates and Done switches for an id the template lacks stay stored and are ignored.
- **Work names a phase by id**, in the module's own data: goals, Project's work, To-do tasks, time entries, Itinerary entries. To-do and
  Timesheets already keep an id they can't find, shown as "A phase that is gone".
- **Two modules lose it.** Saving a goal in the Goals form, or work in the Project form, while its phase is not in the list writes no phase.
  The Itinerary does the same for an entry with no day. Rare today; with sets that change it would be ordinary. Fixed in steps 5 to 7.
- **Configuration's Phases tab** edits dates, skips and Done switches only, for owners, the admin and the space's moderators. It is not there
  when the template has no phases.
- **Changing a space's template** asks "Change this {space} to {name}?" and says its phases change now.

## Decisions

Thomas, 2026-12-31, all four chosen from options.

1. **A space may add, remove, rename and reorder its phases**, with name, icon, colour and the measure, starting from the template's set.
   Reason: the phases of one space are its own business; a whole template for one different phase is too much.
2. **When the owner later changes the space's template, ask:** keep the space's set, or use the new template's. Reason: neither answer
   is safe to assume.
3. **Goals, Project, Itinerary, the strip and the pace count all read the space's own set.** Reason: one space, one set.
4. **A space can hide phases altogether with one switch in Configuration:** no bar, no strip, no Phase choice. Turning it on restores the set.
   Reason: some spaces have no use for phases, and hiding must not cost the set.

## The rules

### What is stored

Three new keys on the space, each absent by default. An absent `phaseSet` means "the template's, live", as today.

```
phaseSet:   { measure: "dates", phases: [{ id, label, main?, icon?, color }] }
phasesOff:  true
phasesGone: [{ id, label }]
```

- `phaseSet` is the whole set, not a list of differences. An empty list is allowed.
- `phasesGone` remembers the names of phases that left, newest first, at most 50, so work that names one can say which.
- `phases` (dates) and `phaseDone` keep their names and shapes.
- `color` is always written, because a phase with none takes the colour of its place and would change colour when moved.
- A set saved the same as the template's (ids, names, order, main, icons, drawn colours, measure) is not stored: the space goes on
  following the template.

### Ids: work is never lost silently

1. **An id never changes.** Renaming, recolouring and moving keep it, so all work, dates and Done switches stay.
2. **A new phase gets a new id**, made from its name and never one in the set, in `phasesGone` or in the template. A new "Booking" does
   not quietly pick up the old Booking's work; **Bring back** is the way to do that.
3. **Removing a phase deletes nothing else.** Its dates, its Done switch and the id on every object stay stored. The work stops counting
   toward any phase, and shows "Booking (removed)" where it showed "Booking".
4. **Bring back** puts the phase back with its id, so its dates, Done switch and work are there again.
5. **Editing an object never drops its phase.** A form shows a removed phase as the current choice, "Booking (removed)", and offers it on
   no other object. With phases hidden there is no field, and a save keeps the stored id.
6. **The person is told first**, with the count of work, when they remove a phase that work names.

### Dates when the set changes

- **Rename, recolour, icon:** nothing moves.
- **Remove:** the others keep their dates. The phase before it runs on to the next start, as when a phase is skipped.
- **Add:** the new phase is "Not scheduled" until given dates.
- **Move, under dates, goals or progress:** each phase keeps its length and the dated ones are laid end to end again from the same first
  day, in the new order. A phase with no end that is moved off the last place becomes "Not scheduled". The rows show the new dates
  before Save. A skipped phase moved to first place loses its skip, because the first phase can't be skipped today
  ([plan-agent-space-settings](plan-agent-space-settings.md), decision 3, will allow it).
- **Move, side by side:** dates stay as they are; bars may overlap.
- **Change of measure:** dates and Done switches stay. If bars that overlap go back to phases in order, Save is refused with the phase
  rule's own sentence until the dates fit.

### Hidden

The set in force is an empty list, so each reader behaves as in a space whose template has no phases.

| Where | With phases hidden |
|---|---|
| The strip | No label, track or pace. It still shows for the "needs you" count, as in a space without phases |
| Home, Today and the Dashboard | No phase words, track, pace or next phase for this space |
| Goals, Project, To-do, Timesheets | No Phase field or filter. The stored phase is kept |
| Itinerary | No rails or caps. Its days are its own (small choice 7) |
| Calendar | No wash and no phase names |
| Budget | The burndown has no bands and does not take its range from the phases' dates |
| Weather | As in a space without phases |
| AI and agents | The context holds no phases; an action that names one is refused with the module's sentence for no phases |
| Configuration | The Phases tab stays, with only the switch and its line |

Dates and Done switches are kept and cannot be edited while hidden. New work names no phase.

### The template

- **The space's template is changed (decision 2).** With a set of its own the space is asked. **Keep** changes only the words and names.
  **Use the template's** removes `phaseSet`; phases that leave go to `phasesGone`; dates stay on the ids both sets have. With no set of
  its own, today's question and behaviour stay. The switch stays as it was either way.
- **The template itself is edited.** A space with its own set does not follow. A space without one follows at once, as today. The
  template offer's line changes (words below).
- **The environment's template is switched.** Spaces keep their own template, so nothing changes in them.
- **Starter spaces and new spaces** start with no `phaseSet`. Starter content names template ids, and is written before anyone can edit.
- **Home and asides** are unchanged: an aside does not read a space's set.

### Who may

| Person | May |
|---|---|
| Admin, owner | Change the set, the measure and the switch; choose what a template change does |
| Moderator of the space | Change the set, the measure and the switch (small choice 6). Not the template |
| Member, guest | See the phases as today; change nothing |
| Agent | Read the phases in force. Never the set or the switch (planner's lean) |
| Set-up agent | Nothing new |

Why agents not: removing or hiding phases changes what everybody sees and what is counted. This does not touch the dates, which
[plan-agent-space-settings](plan-agent-space-settings.md) lets an agent set once it is built (it is not on `main`). That plan's right
covers "Set up's choices"; `phaseSet` and `phasesOff` join its never list, its dates check reads the space's set, and while phases are
hidden it refuses with "Phases are off in this {space}."

## The contract

### Server

No new routes.

**`lookOf(spaceId)`** gives, for a space: `[]` when `phasesOff`; else `phaseSet`'s phases and measure; else the template's. `phasesOfDraft`
and `measureOfDraft` become one function that `lookOf` also uses. They answer the set even when it is hidden, for checking a save.

**`GET /api/spaces/:id`** (owners, the admin, the space's moderators) gains, beside `space` and `look`:

```
phaseSetup: { own: true, off: false, measure: "dates",
  phases: [{ id, label, main?, icon?, color, named: 4 }],
  gone: [{ id, label, named: 2 }],
  template: { name: "Travel", measure: "dates", phases: [...] } }
```

`phases` is the set even when hidden. `named` is how many objects in modules that report a phase and a done state name it (Goals, Project,
To-do). Itinerary and Timesheets do not report that, so the words never claim it is everything.

**`PATCH /api/spaces/:id`** gains two fields; both join `MODERATOR_SPACE_FIELDS`.

- `phaseSet`: `{ measure, phases }`, the whole set, or `null` for the template's. Checked by the rule the templates use, taken out of
  `server/templates.js` and shared: at most 12, a name of 1 to 40 characters, one main, a known icon, a `#rrggbb` colour, a known measure.
- `phasesOff`: `true` or `false`.
- With `phaseSet` and `phases` (dates) in one save, the dates are checked against the new set. With `phaseSet` alone, the stored dates are
  checked against it. All or nothing: one refusal, 400 with its sentence, changes nothing.
- `template` alone keeps the space's own set, so nothing is lost by a caller that did not ask. `template` with `phaseSet: null` takes the new
  template's.
- The server writes `phasesGone`: what was in force and is not in the new set goes on it; what came back comes off. A client can't send it.
- A dates save while hidden is 409: "Phases are off in this {space}. Turn them on in Configuration."

**`GET /api/spaces/:id/phases`** answers `phases: []` while hidden. Its answer, and the module context, gain `gone` (`[{ id, label }]`). The
Done route answers the same 409 while hidden; the cover route answers 204, as with no phases.

**The module context** and the `phases` event send only the dates of phases the space shows. Today they send every stored date, and Budget
reads them raw, so a removed or hidden phase would still stretch its chart.

**Everyone else in the space.** Today only the person who saves reads the look again. The space's presence record gains `phaseStamp`, a
short hash of the set in force; a page whose stamp differs reads the look again. No new poll.

**The export** (`SPACE_FIELDS` in `server/environment-export.js`) gains `phaseSet`, `phasesOff` and `phasesGone`.

### SDK

- `host.phases()` answers the space's set, with a `gone` list on it beside `measure`.
- **`host.util.phaseChoices(held)`**, new: what a Phase field offers. `[{ id, label }]` in order, skipped phases left out, the object's own
  phase always kept ("Booking (skipped)", "Booking (removed)", or "A phase that is gone" with no name left). `null` when there is no field
  to draw, and the module then keeps the stored id.
- When the set changes, a module hears `phaseStates` and then `phases`, even if no date changed. Today Calendar and Itinerary listen only to
  `phases`, so a rename would not reach them.
- `public/module-host.js` stops asking for the context once a space has no phases, so an open module would never hear the switch turned back
  on. It must keep asking in every space.

### Configuration > Phases

The tab always shows for owners, the admin and moderators, so a space whose template has no phases can add some. Everything is a draft until
**Save**. The layout is decided, kept as built (#2229, Design System entries included): Thomas looked at screenshots of it on
2026-12-31 and chose "Keep the layout".

1. **Show phases**, the switch, first.
2. A line saying whose phases these are, and **Use the template's phases** when they are the space's own.
3. **Measured by**: Dates, Goals, Progress, Side by side, in the template page's words.
4. The phases, one row each: icon, colour, name, dates, what is done, **Move up**, **Move down**, and a menu with **Make this the main phase**,
   **Skip** or **Unskip**, and **Remove**.
5. **Add a phase**, off at 12.
6. **Removed**, folded, only when there are some: each name with **Bring back**.

### What a person reads

`{space}` and `{module}` are the environment's words.

| Where | Words |
|---|---|
| The switch | **Show phases**. "Off, nobody sees phases in this {space}. They are kept for when you turn them on." |
| Following | "These are the {Travel} template's phases. Change them and this {space} has its own." |
| Own set | "This {space} has its own phases." and **Use the template's phases** |
| No phases yet | "No phases yet." and **Add a phase** |
| Twelve | "A {space} can have 12 phases." |
| Remove, named by work | "Remove Booking?" "4 goals and tasks name it. They keep it, and count again if you bring it back." **Remove** |
| Remove, the main phase | Adds: "It is the main phase. Choose another so the plan knows its days." |
| Use the template's | "Use the Travel template's phases?" "This {space}'s own phases are replaced. Dates stay on the phases both have." **Use them** |
| Turning off, with an Itinerary | "Hide phases?" "The Itinerary then shows its own days, from its first entry to its last." **Hide** |
| Changing template, own set | "Change this {space} to Project?" "Its words and {module} names change now. Nothing is deleted. This {space} has its own phases." **Keep our phases**, **Use the template's phases**, Cancel |
| Template offer's line | "Words already follow the template, in every {space}. Phases do too, except where a {space} has its own." |
| A removed phase on work | "Booking (removed)" |

The Itinerary's name in these words is the one the space shows. The "Turning off" question follows small choice 7.

## Every reader that moves to the space's set

"Follows" means it reads `lookOf` or the SDK already, so it changes with no edit beyond a check.

| Reader | File | Change |
|---|---|---|
| The resolver, dates check, Done switch | `server/store.js` | The core change |
| Set rule; template offer's line | `server/templates.js` | Share the rule; new words |
| Look, phases, Done, cover, space routes; module context; presence | `server/index.js` | As the contract |
| States and counts | `server/phase-measure.js` | Counts for removed phases |
| Export | `server/environment-export.js` | Three fields |
| AI context, the AI's document | `server/ai-context.js`, `server/prompts/document.js` | Follows |
| Home, Today, Dashboard | `server/today-walk.js`, `server/today.js`, `server/space-dashboard.js` | Follows |
| Module actions' facts, a phase's end | `server/module-actions.js`, `server/action-effects.js` | Follows |
| Closed issues' cutoff; weather's main days | `server/issues.js`, `server/index.js` with `server/weather-space.js` | Follows |
| Demo loader | `server/demo-loader.js` | Follows; its "template has no phase" sentences are still true, as a demo space is new |
| The rule | `public/phases.js` | New: move, new id |
| The strip and its sheet | `public/space.js`, `public/phase-sheet.js` | Read the look again on `phaseStamp`; the rest follows |
| Configuration; template question | `public/space-setup.js`, `public/template-choice.js` | The new tab; the third button |
| Template editors | `public/template-pages.js`, `public/host-templates.js` | Move onto the shared editor |
| Home's cards, Today, Dashboard pieces | `public/space.js`, `public/today.js`, `public/space-dashboard-pieces.js` | Follows |
| SDK and module host | `public/sdk/host.js`, `public/module-host.js` | As the contract |
| Goals | `modules/goals/src/goals.js` | Phase field keeps the id; redraw on change (it listens to neither event) |
| Project | `modules/schedule/src/schedule.js`, `schedule-lib.js` | Phase field keeps the id; `scPhaseOptions` goes |
| Itinerary | `modules/travel/src/travel.js`, `travel-lib-plan.js` | Phase field keeps the id; redraw when phases go or return (`refreshPhases` stops when there are none) |
| To-do | `modules/todo/src/todo.js` | Its own choice list goes |
| Timesheets | `modules/timesheets/src/timesheets.js` | Its own choice list goes; "A phase that is gone" gets the name |
| Calendar | `modules/calendar/src/calendar.js` | Follows, once the core sends `phases` on a set change |
| Budget | `modules/budget/src/budget.js` | Redraw on `phases` (it listens only to `space`) |

## Reuse check

Kinds: 1, core does it, use it; 2, extend core once; 3, build it in a module. Nothing here is kind 3.

| Piece | What core has | Kind |
|---|---|---|
| Which phases a space reads | `lookOf` | 2: the space's set first |
| Checking a set | The phases part of the template check in `server/templates.js` | 2: one function for templates and spaces |
| Editing a set | Two hand-built rows: `phaseRow` in `public/template-pages.js` and in `public/host-templates.js` | 2: one page piece, `public/phase-set.js`, for Configuration and both template editors; both copies go |
| A new phase's id | `readPhases` in `public/template-pages.js` | 2: moves to `public/phases.js` |
| Dates in the rows | `setPhaseDate`, `addDatesFor`, `skipPhase` | 1, plus one new `movePhase` in `public/phases.js` (2) |
| Colour | The colour picker, `host.ui.colorPicker`, through its field `host.ui.colorField` (`public/colour-field.js` on a page). Design System: Pickers | 1 |
| Icon | No shared picker. The `.icon-grid` is hand-drawn in `list-rows.js`, `space-setup.js`, `space.js`, `template-fields.js` and `admin.js`; the template's phase rows take a typed name | 2: one icon picker, with its Design System entry. Phase rows use it now; the other five move onto it in the same step |
| The switch | `.sdk-choice-row` with `.sdk-switch`, switch on the left. Design System: Tick boxes, choices and switches | 1 |
| Move up, Move down | `moveButtonsHtml` in `public/tab-row.js` | 1 |
| The row's menu | `public/host-menu.js`. Design System: Menus and popovers | 1 |
| Rows, the Main and now tags | Design System: Cards, panels and rows; Chips, badges and counts | 1 |
| Questions | `confirmDialog`, whose `choices` already allow two answers. Design System: Confirm | 1 |
| Removed, folded | The More disclosure, `.sdk-more` | 1 |
| A Phase field's choices | Five modules each build their own | 2: `host.util.phaseChoices` |

**Design System entries owed**, in the same pull requests: the icon picker (Pickers: date, kind, colour); the phase set rows, following and own,
with Removed open and with phases hidden (Journey: the status strip and phases); and in `documentation/designsystem/design-theme.md`, "Phase
colours", that a space may set them too.

## Small choices the planner took

Say so if any is wrong; none blocks the build.

1. **Side by side is offered to a space**, though the question named only dates, goals and progress: a template may use it, so a space that starts from one must be able to keep it.
2. **A moved phase keeps its length**, and the dates are laid out again. The other way, clearing dates, loses work.
3. **A space with its own set is not told when its template's phases are edited.**
4. **Agents can't change the set or the switch.**
5. **No migration.** The product is not released, and an absent key already means today's behaviour.
6. **Owners, the admin and the space's moderators may change a space's phases and hide them.** Moderators already set the dates, skips
   and Done switches on this tab. The other way: owners and the admin only, with moderators keeping the dates. Taken at the planner's
   lean by the project manager, 2026-12-31; Thomas may change it.
7. **With phases hidden, the Itinerary shows its first entry to its last, or the dates typed in the plan**, as a space without phases
   does. Hidden then means the same everywhere; empty days at either end go until phases are back. The other way: the main phase's
   dates still set the days, though nobody sees or can change them. Taken at the planner's lean by the project manager, 2026-12-31;
   Thomas may change it.

## Risks

- **A phase dropped by a form.** The worst one, because nobody sees it happen. The module steps that stop it (5 to 7) land before Configuration can change
  a set (step 4 is merged last).
- **No main phase.** The Itinerary takes its first and last day from it. With none, it shows from its first entry to its last. The question says so.
- **Two people editing the set at once.** The last Save wins, as for the rest of Configuration.
- **A module that keeps its own copy of the list.** Each module step checks a rename while the module is open.
- **Five icon grids moving at once** touches Manage, Configuration, layouts and template pages. It is its own step, so it can be undone alone.

## Steps

| Step | What | Who | Size | Lane |
|---|---|---|---|---|
| 1 | **The set on the space.** Stored keys, `lookOf`, the shared set rule, `phaseSetup`, the PATCH fields, `phasesGone`, hidden, the export, `phaseStamp`; `movePhase` and the new id in `public/phases.js`; `tools/check-space-phases.mjs` | server-development | L | Core |
| 2 | **Modules hear it.** `gone`, `host.util.phaseChoices`, the event order, the context asked in every space, only shown dates; the page reads the look again on `phaseStamp` | experience-design | M | Core |
| 3 | **The icon picker**, its Design System entry, and the five grids moved onto it | experience-design | M | Core |
| 4 | **Configuration > Phases**: the shared set editor, the switch, Removed, the questions, the template change; both template editors moved onto it; Design System entries. Built after 3, merged after 5 to 7 | experience-design | L | Core |
| 5 | **Goals**: the Phase field, redraw | the Goals module agent | S | Module |
| 6 | **Project**: the Phase field, filter, redraw | the Project module agent | S | Module |
| 7 | **Itinerary**: the Phase field, its days with no phases, redraw when they go or return | the Itinerary module agent | M | Module |
| 8 | **To-do** and **Timesheets**: onto `phaseChoices` | each one's module agent | S each | Module |
| 9 | **Budget** redraws; **Calendar** is checked and changed only if it must be | each one's module agent | S each | Module |
| 10 | **Documentation**: userguide-spaces, userguide-templates, api-modules, api-module-sdk, architecture-canvas; status lines in plan-templates-redesign and plan-progress-tracks | content-manager | S | Docs |

## Progress

| Step | State | Pull request |
|---|---|---|
| 1 The set on the space | Built and merged | #2206 |
| 2 Modules hear it | Built and merged | #2213 |
| 3 The icon picker | Built and merged | #2220 |
| 4 Configuration > Phases | Built and merged | #2229 |
| 5 Goals | Built and merged (0.1.21) | #2215 |
| 6 Project | Built and merged (0.1.72) | #2217 |
| 7 Itinerary | Built and merged (0.16.62) | #2216 |
| 8 To-do and Timesheets | Built and merged (0.1.5, 1.15.49) | #2218 |
| 9 Budget and Calendar | Built and merged (Budget 0.1.40; Calendar unchanged, a test added) | #2219 |
| 10 Documentation | Written | this change |

Verification, as the pull requests report it, not repeated here: steps 1 to 4 were checked by tool, and steps 2 and 4 were also
seen in headless Chromium; the module steps (5 to 9) were checked by tool and not opened in a browser. No real call was tried.
Configuration > Phases' layout: Thomas looked at screenshots on 2026-12-31 and it is kept as built.

## Order

Step 1 comes first, then 2. Steps 3 and 5 to 9 can then run side by side. Every module step bumps that module's patch version.

## Verify

Checked by a tool:

- **`check-space-phases`** (new): following the template live; a set of its own not following; an equal set not stored; add, remove, rename, move,
  bring back; the id rules; dates with each; both template answers, and `template` alone; hidden and back with set, dates and Done switches
  the same; a moderator allowed; a member, a guest and an agent refused; one refusal changes nothing.
- **`check-phases`**: `movePhase` with undated, skipped, open-ended and side by side phases; the new id avoids every taken one.
- **`check-phase-measure`**: work of a removed phase counts in no phase and is reported apart.
- **Neighbours**: `check-template-lens`, `check-space-templates`, `check-template-switch`, `check-template-pages-b`, `check-setup-tabs`, `check-nav`,
  `check-today`, `check-space-dashboard`, `check-module-host`, `check-environment-export`, `check-shared-pieces`.
- **Each module's own tests**: an object that names a removed phase, and one saved while phases are hidden, keep the id.

In a browser, on a local server: rename a phase with Goals, Project, Itinerary and Calendar open and see each change; a second person sees the
strip change without entering again; hide and show; remove Booking with work on it and bring it back; Configuration at phone width and by keyboard.

Not checkable locally: nothing here needs a LiveKit call. Pop-out windows during a real call are worth one look.

## Open questions

None. The two there were are small choices 6 and 7.
