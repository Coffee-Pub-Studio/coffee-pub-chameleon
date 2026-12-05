# Left Nav Layout Plan

**Audience:** Thomas, who decided the direction and the details below; experience-design, which builds every
step (`public/space.html`, `public/space.js`, `public/nav-bar.js`, `public/primary-nav.js`, `public/style.css`, a new
`public/space-nav.js`); server-development only for the checks in `tools/` (`tools/check-nav.mjs`, `tools/check-canvas.mjs`);
quality-assurance and content-manager when Thomas names the build kind. No server route or stored key changes.

**Status:** steps 1 to 6 are built and merged as a try build (2026-12-04), not yet documented or QA'd. Pull requests: step 1
#1511 (wording #1512), step 2 #1513, step 3 #1507, step 4 #1514, step 5 #1515, step 6 #1516, and the Conference fix
#1517. Decisions 11 to 14 were taken after the build began (see Decisions, and "Built, and what the builder decided"
under "Left to build, in order"). Decision 14 (2026-12-04) removed the module rows from the nav after Thomas saw it built;
that was done as a try build too. Approved by Thomas 2026-12-04; his words: "approve it, then build step 1". Drafted 2026-12-04 by product-planner from what Thomas decided on 2026-12-04 after a design
pass of layout mockups (the board canvas is at https://claude.ai/artifact/H7pgm4Hh9aASVLVGi6pZ6k, private to Thomas; this plan
names the boards by letter and title). On the boards: Version A (board A,
"Left nav") "is the closest" to what he described, and he chose board G, "Left nav, full-width top bar". Where this
changes earlier plans, he said: "just call them out; it comes with testing and evolving." Updated the same day: Thomas chose the segmented
track for the phase bar (decision 7), took the planner's leans on the phone and the shared-workspaces question
(decisions 8 and 10), and answered the fold on narrow windows (decision 9). Then he approved it.

**What was read.** `CLAUDE.md`; [plan-one-bar](plan-one-bar.md), [plan-workspaces](plan-workspaces.md) (decisions 29 to 49),
[plan-shared-workspaces](plan-shared-workspaces.md) (decisions, "The space switcher and the tabs", question 1),
[plan-space-status-strip](plan-space-status-strip.md), [plan-home-lobby](plan-home-lobby.md),
[plan-phone-experience](plan-phone-experience.md) (decision 16, question 26), [plan-agent-limits](plan-agent-limits.md) for the
house format; [architecture-navigation](../architecture/architecture-navigation.md) and
[design-theme](../designsystem/design-theme.md). In code, read: `public/space.html` (the header, `#join`, `#work`,
`#side-column`, `#canvas`), `public/style.css` (the always-on column at line 9240, the status strip at 7449, the tokens at
51), `public/space.js` (the column record `readColumnPref` and `app.column.<space>` at 1698, `placeColumnTools` at 1607, the
Set up tool at 3376, `measuredStory` at 3054), `public/theme-head.js`, `server/store.js` (the default theme, 492 to 527). The
mock boards A, C, D, E, F, G, H, G phone and A phone nav, read as their HTML.

**Checked live** on a throwaway server (port 3030, its own `DATA_DIR`, headless Chromium through Playwright, a Mentoring
space, stopped after): the geometry under "What it is today" at 1280 x 800 and 390 x 844, dark, and the light theme's
contrast numbers under "Found on the way". No LiveKit: nothing about a running call was seen.

## Why

Thomas, 2026-12-04, choosing between the boards: board G is the direction, and "Version A ... is the closest" to what he
had described.

**The testers' feedback.** The prevailing feedback from testers, in Thomas's words as he sent them on 2026-12-03 and
2026-12-04 (typos fixed only):

1. "They think the navigation should be left-hand nav, not across the top. This would make it easier to correlate the
   current areas with the workspace." Answered by decision 1.
2. "They think the chat should be on the right, not left." Answered by decision 3.
3. "They feel there is very little visual hierarchy." Parked with the font decision (decision 4).
4. "They feel the fonts are all the 'same', e.g. size, and it is not clear what to look at." Parked with the font decision
   (decision 4).
5. "They love the phase bar but it seems compact and they are unclear of what it is saying." Answered by decision 7.

Thomas's earlier finding, "they had a hard time knowing that the workspace chooser was driving the tabs" (2026-12-03,
[plan-shared-workspaces](plan-shared-workspaces.md) decision 10), is the same problem as point 1.

## What it is today

Checked live at 1280 x 800, dark, in a Mentoring space with phases:

- **The header is two rows.** The top bar (`.topbar`, `renderTopbar()` in `public/brand.js`) is 44 px tall: the logo and
  the environment's name; the space switcher (`space-switcher`, the space's name and a caret); the workspace tabs
  (`layout-tabs`, `layoutTabs()` in `public/primary-nav.js`, each with its face stack and its chevron menu); on the right the
  Workspace's tools and a module's tools, the bell, your picture, Manage (`manage-tool`), Set up (`setup`, owners, the admin
  and moderators only: `setupShown = () => canSetUp()`, `public/space.js:3220`), Full screen and Pop out. Who is here is not
  drawn in the desktop bar while tabs show faces ([plan-workspaces](plan-workspaces.md) decision 47).
- **The second row is the status strip** (`#subnav`, inside `.topbar`), 57 px: the phase chip ("Getting started · 0 of 3"),
  the journey bar with today's pin, the countdown, the fact chips and the needs-action count. It spans the whole window.
- **The call and chat column is on the LEFT.** `#work` sits under the whole header (top 101 px) and holds `#side-column`
  first (x 0, 320 px wide), then `#canvas` (x 320, 960 px wide). The column's border is on its right
  (`border-right: 1px solid var(--border)`), its fold button points left (`fa-angles-left`), and it folds to a 44 px rail
  remembered per space in this browser (`localStorage` `app.column.<space id>`, which also holds Call position).
- **So the chat already starts under the header and the strip.** The strip already spans the chat column today. An
  earlier note from the design pass said the full-width bar makes the chat "lose about 50 px of height" and that the call
  "is no longer at the top"; that was wrong, and Thomas's reading is right. What changes is the side, not the height
  (see "What changes in space").
- **The mocks drew the chat column on the right and noted "today on the left".** That matches the code. Boards A, C, F,
  G and H all move it right.
- **Phones** (checked live at 390 px): the top row is the logo, the switcher, the bell and the menu button (73 px with the
  slim strip line under it); there is no column and no tabs; the tab bar at the foot holds Chat, Start, Online and Leave.
  [plan-phone-experience](plan-phone-experience.md) decision 16 (four module buttons and a switcher, the call in the top
  bar) is not built.
- **Home** (`#join`, `.home`) is its own three columns under the top bar: Home's chat on the left, the spaces in the
  middle, the Modules column of tiles on the right ([plan-home-lobby](plan-home-lobby.md) decision 2).
- **The workspace kinds** of [plan-shared-workspaces](plan-shared-workspaces.md) steps 1 to 6 are built (#1473 to #1476,
  #1489): module, shared and personal workspaces as tabs, each with one chevron and one menu.

### What changes in space

At 1280 x 800, with the top bar kept at 44 px (board G draws it 52 px; that is the mock's, not a decision):

| | Today | Board G, rail open | Board H, rail folded |
|---|---|---|---|
| Chat column top | 101 px | 101 px | 101 px |
| Chat column height | 699 px | 699 px | 699 px |
| Left nav top | none | 44 px (beside the strip) | 44 px |
| Status strip width | 1280 px | 1048 px (1280 less 232) | 1224 px (1280 less 56) |
| Canvas width | 960 px | 728 px | 904 px |

The chat column gains nothing and loses nothing in height. The left nav starts right under the top bar, beside the strip,
so it is 57 px taller than a column under the strip would be. The real cost is the canvas's width: with the nav open the
canvas loses 232 px at 1280, about a quarter. That is why the fold (decision 2) matters.

## Decisions

Thomas, 2026-12-04. Only these are his; everything marked "Lean (suggestion)" is the planner's.

1. **Board G is the direction.** A full-width top bar across the very top, above the left nav and the chat column. Below
   it: a left nav (the space switcher at its top, then the workspaces, with the current workspace's modules listed under
   it (superseded by decision 14: no module rows), **New workspace**, and Set up at the foot) and, to its right, the phases strip across the top of the work area,
   then the canvas, and the chat column on the right. "Version A ... is the closest." The word "Workspace" is not needed as
   a title in the top bar at all; the nav shows where you are. The brand and Home sit at the left end of the top bar; who
   is here, the bell, the profile, Full screen and Pop out at the right.
2. **The left nav folds to a narrow icon strip** (board H). The space's icon is the switcher; names show on hover; the
   canvas takes the freed width. The folded state is remembered per person, in this browser, as the chat column's own fold
   is today.
3. **Chat goes on the right.** Its width stays draggable: the splitter stays.
4. **Hold off on font changes** until the layout is settled. Today's type stays. Board E ("Type and hierarchy") and the
   "one type in the bars" rule (Thomas, 2026-10-14) are parked, not decided.
5. **The phases strip spans over the chat column, as today.** His words: "it spans the chat today and hasn't confused
   anyone". It does not stop at the canvas.
6. **Home has no left nav,** only the full-width top bar. His words: "fine for now".
7. **The phase bar becomes the segmented track** (board D, treatment 2). His words: "go with the segmented track for
   phases". The track has the phase names, the current phase marked, the dates, and "Phase N of M". It stays where
   decision 5 puts it, across the top of the work area and over the chat column. Earlier the same day he had said he was
   not convinced about the phases, then that he "really is liking the phase bar ideas"; this is his choice among them.
8. **On a phone, picking a workspace in the menu drawer makes the bottom tabs that workspace's modules,** and writes it as
   the person's last layout, as a press on a workspace does wider than a phone. (The planner's lean for the old open
   question on phones, taken by Thomas.)
9. **The left nav starts folded on a narrow desktop window, until the person chooses.** Once someone folds or opens it
   themselves, their choice wins, at every width, remembered per person in this browser. (The planner's question on
   narrow windows, answered by Thomas against the lean, which was "no".)
10. **The left nav is the answer to [plan-shared-workspaces](plan-shared-workspaces.md) question 1** (testers could not tell
    that the workspace chooser drove the tabs). That plan's step 8, "The space switcher and the tabs", which was blocked
    on it, is unblocked: it is built as this plan's step 4.

Taken after step 1 was built and testing began (Thomas, 2026-12-04):

11. **The chat stays on the right on the Conference layout too.** Thomas reported "the chat jumps back to the left in
    conference mode" after step 1. Now "Beside the chat" (the default) draws the call on the left and the chat on the
    right; the mirrored choice is "Right of the chat" (its id is `right`, it was `left`); Call only's rail is on the right.
    Fixed in #1517. This answers the open question on the Conference layout's default.
12. **On a phone, the bottom tabs of a workspace a person made themselves show every module they may open,** because a tab
    is how a phone opens a module. A locked or shared workspace shows only its own modules. Thomas chose this over
    open-modules-first (the tabs would jump whenever a module is opened) and over open-only (a module not open could not
    be opened from a tab). It refines decision 8.
13. **The folded nav's tooltip stays above or below the icon,** not to the right as board H draws it. The shared tooltip
    (`public/tooltip.js`, `public/sdk/system.css`) has no right placement, and adding one is not worth touching every
    tooltip.
14. **The left nav has no module rows, anywhere.** Thomas, after he saw the built nav: "Why are we showing the contents of
    the space in the left rail? They are not actionable and provide no value as far as I can see." He chose, from the
    options offered, to remove the module rows everywhere. The nav lists the space switcher, the workspaces (faces and a
    chevron menu), **New workspace**, and at the foot Set up (wide) and Leave (the phone's drawer). Nothing is listed under
    the workspace shown, wide, folded or in the drawer. Why: a row only brought a module into view, the modules are already
    on the canvas (or in the phone's bottom tabs), and in a one-module workspace (Research, Calendar, Maps) the row only
    repeated the workspace's name. The other choices offered and turned down: hide the rows only in one-module workspaces,
    and keep them as drawn. This reverses the part of decision 1 that drew the current workspace's modules under it (board
    G). The phone's bottom tabs are unchanged (decisions 8 and 12), and `navModules()` and `moduleRows()` stay for them.

## Earlier decisions this changes

Each is checked against the plan's own text. "Changes" means this plan reverses or replaces it; "touches" means this plan
moves or reshapes something it covers without reversing it; "answers" means this plan is a candidate answer to an open
point. They are listed, not argued (Thomas: "just call them out").

| Plan and number | What it says | This plan |
|---|---|---|
| [plan-one-bar](plan-one-bar.md) decision 1 | "the space's name with a switcher at left; Workspace, Calendar, Map and the other views in the middle" of one title bar | **Changes.** The switcher and the workspaces leave the top bar for the left nav. |
| [plan-one-bar](plan-one-bar.md) decision 2 | Chat, Assistant and Conference "always on, in every view, in a permanent left column" | **Changes** the side: the column moves right. Always on, the fold to a 44 px rail and never closing stay. |
| [plan-one-bar](plan-one-bar.md) decision 5 | Set up: "a member sees no button" | **Touches.** Set up moves to the nav's foot. Lean (suggestion): a member still sees none, as the code does today. |
| [plan-one-bar](plan-one-bar.md) decision 8 | the chip reads "● Booking · day 2 of 3 ▾" and opens the timeline sheet | **Changes** (decision 7). The chip's words give way to "Phase N of M" and the phase's name; "day N of M" moves into the current segment. Already changed in part by [plan-space-status-strip](plan-space-status-strip.md) (no caret, goals tally). Opening the phase sheet on a press stays. |
| [plan-workspaces](plan-workspaces.md) decision 46 | "No new bar anywhere": "we will NOT be adding yet another bar to the tool" | **Changes.** The left nav is a new place. It takes the switcher, the tabs, their overflow menu and Set up out of the top bar, so the count of places to look stays about the same, but it is a new surface. |
| [plan-workspaces](plan-workspaces.md) decision 47 | with faces on the tabs, "the 'Just you' control leaves the desktop bar" | **Changes.** Decision 1 puts who is here back at the top bar's right. (Found while checking; not in the list Thomas was given.) |
| [plan-shared-workspaces](plan-shared-workspaces.md) decision 10 and question 1 | testers "had a hard time knowing that the workspace chooser was driving the tabs"; the fix needs design work and blocks that plan's step 8 | **Answers** (decision 10). The space's switcher sits at the top of the nav and its workspaces are listed straight under it, so the list reads as the space's. That plan's step 8 is unblocked and is this plan's step 4. |
| [plan-phone-experience](plan-phone-experience.md) decision 16 | "The bottom bar is four module buttons and a switcher; the call is in the top bar" (not built) | **Touches.** The bottom bar is not changed here. The drawer behind the menu button lists the workspaces, New workspace and Leave; since decision 14 it lists no modules, so it no longer overlaps the switcher's full-screen list of modules. |
| [plan-phone-experience](plan-phone-experience.md) question 26 | where the bottom bar's switcher sits, end or middle | **Touches.** (Superseded by decision 14: the drawer lists no modules, so it does not stand in for the bottom bar's switcher.) Not decided here. |
| [plan-space-status-strip](plan-space-status-strip.md) decision 5 | "One line only; the layout does not jump" | **Touches** (decision 7). The track is one row, so the strip stays one line, but each segment holds two lines of words (its name, then its dates), and board D draws the row about 68 px tall against today's 57 px. Whether the height changes is left to the build ("The phase bar", below). |
| [plan-space-story-strip](plan-space-story-strip.md) decision 3 | "Visual B: a taller journey bar", "about 44 px": each phase's name and icon in its band, "a big today marker, the days to go"; "this is a try, not a final look" | **Changes** (decision 7). The track replaces the journey bar's look: today is a thin line with no number, and the days to go become "<next phase> in N days". Its own words allowed for this. |
| [plan-home-lobby](plan-home-lobby.md) decision 2 | Home is "[Chat] [Spaces] [Modules]" and uses the page's width; its Modules column is the 300 px column of tiles (`#dashboard`, "What it is today") | **Touches.** Home keeps its own columns (decision 6), so Home's chat stays on the left while a space's moves right. |
| The one-type rule: [design-theme](../designsystem/design-theme.md), "The nav text", and [architecture-navigation](../architecture/architecture-navigation.md), "Rules" | "One type for every word in the top bar and the status strip" (Thomas, 2026-10-14) | **Parked** (decision 4). It stays in force as written; the left nav's rows wear today's nav text too, so nothing new breaks it. |

## Reuse check

| Piece | What core has | Choice |
|---|---|---|
| The list of workspaces, in order, with the one shown | `layoutTabs()` in `public/primary-nav.js` (pure, held by `check-nav`) | **Use it.** The nav draws the same list the tabs draw. |
| The current workspace's modules | the canvas's open modules (`public/canvas.js`), the module names and icons the tabs and Set up already show | **Extend core once:** a pure `navModules()` beside `layoutTabs()` in `primary-nav.js`. Planned for the nav's module rows and the phone's drawer; since decision 14 the nav and the drawer draw no module rows, so only the phone's bottom tab bar reads it (with `moduleRows()`). |
| The switcher and its menu | `space-switcher`, `switcherEntries()`, `switchPick()`, the shared menu (`openHostMenu()`) | **Use them.** The control moves; its menu, entries and Leave stay. |
| Each workspace's menu and faces | `openTabMenu` (one chevron and one menu, #1489), `createFaceStack` and `makePortrait` (`public/space-people.js`) | **Use them.** A nav row carries the same chevron, menu and faces as a tab. |
| New workspace, Manage tabs, Bring everyone here | the tabs' **...** menu, `openManageTabs` (`public/manage-tabs.js`), `bringEveryone` | **Use them.** New workspace becomes a nav row; Manage tabs moves into it (lean, below). |
| Set up | the `setup` tool, `enterSetup()`, its badge (`nav.setBadge('setup', ...)`) | **Use it,** placed at the nav's foot. The badge moves with it. |
| Who is here | `createWhoHere()`, `whoHereTop` | **Use it,** registered in the top bar's right zone. |
| Folding and remembering | the column's fold (`side-column-toggle`, `localStorage` `app.column.<space>`), the 44 px rail | **Use the pattern;** the nav keeps its own key. Nothing to share: one fold is a boolean. |
| Tooltips on the folded nav | `data-tip` (the shared tooltip the bars use) | **Use it.** |
| The phone drawer | the menu panel (`#nav-toggle`, `phoneZones()`, `phoneFold()`, `menu-space-<id>`) | **Extend core once:** the drawer draws the same `public/space-nav.js` piece as the wide nav, so there is one nav, not two. |
| Colours | theme tokens: `--nav-primary-bg`, `--header-text`, `--fill-chosen`, `--text-on-chosen`, `--border` | **Use them.** No new token unless a builder finds a gap, and then in `design-theme.md` first. |

Nothing here is a module's: every step is core and goes to experience-design.

## The contract

### The top bar (full width, every page in a space)

- **Left:** the logo and the environment's name, one link Home (`#brand-home-link`), as today. Nothing else.
- **Right, in this order:** a module's tools and the Workspace's tools (Pull participants back, and the **...** that folds
  them), who is here (`who-here`, back in the top bar), the bell, your picture, Manage (owners and the admin), Full screen,
  Pop out. In an aside, **Rejoin call**. A page opened over a call keeps **Back to <space>**.
- **Gone from the top bar wider than a phone:** the space switcher, the workspace tabs and their **...**, Set up.
- **Height:** 44 px, as today. Lean (suggestion); board G's 52 px is not a decision.
- **The middle is empty.** The bar's grid stays two zones (`minmax(0, 1fr) auto`); on a wide screen the gap is just space.

### The left nav (a space, wider than a phone)

A `<nav>` named "<space's name> and workspaces", under the top bar on the left, from the top bar's foot to the window's
foot, beside the status strip and the work area. From top to bottom:

1. **The switcher:** the space's icon, its name and a caret, as one button (`space-switcher`, `aria-haspopup="menu"`), the
   whole nav's width. Its menu is today's: the spaces, **New <space word>**, and **Leave** last.
2. **The workspaces,** one row each, in `layoutTabs()` order: icon, name, faces, a chevron for its menu. The one shown has
   `aria-current="page"` and the chosen fill. A press shows it, exactly as a tab press does today.
3. ~~**Under the workspace shown, its modules,** indented, one row each.~~ Removed by decision 14: nothing is listed under
   the workspace shown. (Built in step 4, then taken out.)
4. **New workspace,** a row with a plus, for anyone who may make one (not guests or agents). It opens today's name sheet
   and then the two-step picker.
5. A gap, then **the foot:** Set up (for owners, the admin and moderators, with its badge) and the fold button
   ("Collapse the left nav", `aria-expanded`).

The list scrolls inside the nav when it is longer than the window; the switcher and the foot stay put. Nothing in the nav
folds into a **...**. Rows wear today's nav text (`.nav-text` or `.core-link`, decision 4). Width: 232 px, as board G.

### Folding (decision 2)

- The fold button narrows the nav to a 56 px icon strip (board H): the switcher is the space's icon (its menu unchanged),
  then each workspace's icon, New workspace's plus, and at the foot Set up and the open button ("Expand the left nav").
  (The old line "Module rows are not drawn when folded" is moot: no module rows are drawn at all, decision 14.)
- Each icon carries its name as a tooltip (`data-tip`) and as its accessible name. The workspace shown keeps its chosen
  fill. Faces show as a small count dot, not portraits.
- The canvas takes the freed width at once, through the canvas's own resize path.
- **Where it starts** (decision 9): folded on a narrow desktop window, open on a wider one, until the person folds or opens
  it themselves. "Narrow" is read in the code's own widths: the product answers to three widths, 640, 900 and 1200 px
  (`tools/check-breakpoints.mjs`, [plan-design-system](plan-design-system.md)); a desktop window is wider than a phone
  (641 px and up), and the planner reads "narrow desktop" as 641 to 1200 px, the line Home already uses to move its Modules
  column under the cards. At 1200 px an open nav leaves the canvas 648 px; at the 900 line it would leave 348 px. Thomas
  may name the 900 line instead; it changes one media query.
- **Remembered in this browser, for this person, across all spaces:** one key, `app.spaceNav`, `{ folded: true|false }`,
  written only when the person presses the fold or open button. With no key, the width decides (above); with a key, the
  key decides at every width. Lean (suggestion): one setting for every space, because decisions 2 and 9 say "per person";
  the chat column's fold stays per space as it is.
- The fold does not carry to a phone.

### The chat column (decision 3)

Moves to the right of the canvas. Its border, splitter and fold button move to its left edge; the fold arrow points right.
Everything else stays: the call's title bar, Start call, Discussion | Assistant, the 44 px folded rail, the remembered width
and Call position. Call position's choices keep their meaning, mirrored with the column (decision 11): "Beside the chat" puts the call on the
left and the chat on the right, "Right of the chat" (`right`, was `left`) mirrors it. Pop out carries
the left nav and the column with the canvas, as it carries the header and the column today.

### The status strip (decision 5)

It now starts at the left nav's right edge and runs to the window's right edge, over the canvas and the chat column. Its
right end (the countdown, the fact chips, the needs-action count) now sits above the chat column. With less width, its
facts give way sooner (`fitFacts`, all gone below 760 px), by today's rules. Its phase part becomes the segmented track
(decision 7, next).

### The phase bar (decision 7)

**What board D's treatment 2 draws** (`D-Phase-bar.dc.html`, "2. Segmented track", a Mentoring space on Dec 4), left to
right in one row:

- A label block: "Phase 2 of 3" (small capitals), then the phase colour's dot and the phase's name, "Growing".
- The track, one segment per phase, each with its name and, under it, its dates:
  - a past phase, "Getting started", "Oct 21 to Nov 3, done", in a faint tint;
  - the current phase, "Growing, now", "Nov 4 to Jan 28 · day 31 of 86", filled from the left as far as today (about a
    third) with a thin today line at the fill's edge, no number on it;
  - a phase ahead, "Review", "Jan 29 to Feb 22".
- A closing block: "1 of 3 goals done", and under it "Review in 56 days".

Pressing any part opens the Phases sheet, as today ("All three open the same Phases sheet on a click").

**How it answers each confusion** testers had with today's bar (board D, treatment 1):

| Confusion | What answers it |
|---|---|
| The tally "1 of 3" reads as step 1 of 3; it means goals done (`measuredStory()`, `public/space.js:3054`) | The tally says what it counts: "1 of 3 goals done". "Phase 2 of 3" is the only "N of M" about phases. |
| The pin's number is the day of the month | No number on the today line. The day is said in words in the current segment ("day 31 of 86") and the dates are in each segment. |
| Band widths follow time, but the tally counts goals | Time and goals are said apart: the fill and "day 31 of 86" are time, inside the track; "1 of 3 goals done" is goals, outside it. |
| Every word in the bar is the same 13 px, 600 weight | Held with the font decision (decision 4): the mock's sizes (small capitals for "Phase 2 of 3", a 16 px name, 12 px dates) are not taken now. What changes without a type change: words that say what they mean, the order (where, then when, then how far), two lines per segment (name, then dates), the dates and "done" in the muted text colour (`--text-muted`), and the tints of past, current and ahead. |
| Nothing says whose progress it is | Only in part: "goals done" names the kind of progress, and the strip belongs to the space. Board D does not say whose goals; the words for it are left to the build (below). |

**What the mock draws that the product does not have today** (read as code: `public/phases.js`, `public/space.js` "the
status strip", `public/journey-layout.js`):

- **"Phase N of M".** Not drawn anywhere today.
- **The segment's dates as words** ("Oct 21 to Nov 3"). Today the dates are in the band's tooltip, the day grid's ticks and
  the Phases sheet.
- **"done" on a past phase.** Today a past phase is told apart only by its fill. Under the goals measure, a phase's
  `done` exists in the phase states (`phaseStates.phases[].done`).
- **", now" on the current phase** and **"day N of M" for any phase with an end.** `chipWords()` gives "day 2 of 3" today,
  on the chip, not in the band.
- **"<next phase> in N days".** Today's countdown counts only to the main phase ("35 days to Trip") and hides once it is
  under way.
- **"N of M goals done" in words.** Today it is "1 of 3".
- Board D's treatment 2 has no "Today, ..." words; it marks today by the fill's edge and ", now". (Treatment 1's heading
  is "1. Today", meaning today's bar.)

**Left to the build** (experience-design's call, said in its pull request, not decided here):

- **Widths.** Board D draws the past and next phases at fixed widths and only the current one by its days. The built bar
  makes every band as wide as its phase is long (`journeyLayout()`, "every day is an equal slice"). Which rule the track
  keeps, and each segment's least width with up to 12 phases, a one-day phase, gaps between phases and undated phases.
- **Height.** Board D's row is about 68 px; the strip is 57 px (`--status-strip-h`). Whether two lines of today's nav text
  fit in 57 px, or the token changes.
- **"Phase N of M"** when a phase has no dates, when there are gaps, and before the first phase or after the last.
- **The closing block under each measure.** Board D shows the goals measure. Under the dates measure there are no goals,
  and under the progress measure the count is phases done (`measuredStory()`).
- **The countdown, the facts and the needs-action count.** Board D does not draw them. They stay, because nothing decided
  removes them; where they sit beside the track is the designer's call.
- **The phone's 28 px line** (`--status-strip-slim-h`). Board D draws no phone. What the slim line says is the designer's
  call, within decision 7's words.
- **Whose progress.** The words, if any, that say whose goals they are.
- **The Design System.** The journey bar is the Journey bar family (`public/sdk/system.css`, design system step 30), and
  `journey-layout.js` must match the Proposed page word for word (`tools/check-nav.mjs`). The track changes the shared
  piece once, and the Design System's page with it, not the space page alone.

### Phones (640 px and below)

- No left nav on screen. The top row is the logo, the space's name as the menu button (board G phone: it carries the name
  and opens the drawer), the bell and your picture.
- **The drawer** is the left nav, drawn by the same piece: the switcher at its top (board A phone nav shows it open), then
  the workspaces (no module rows, decision 14), New workspace, Leave. The menu's other entries (profile, Manage, Sign out)
  follow, as today.
- A folded state on a wider screen never folds the drawer.
- **Picking a workspace in the drawer** (decision 8) makes the bottom tabs that workspace's modules and writes it as the
  last layout. What this replaces: today's tab bar (checked live at 390 px: Chat, Start, Online, Leave) draws the module
  tabs from the modules open on the canvas (`module-chooser`, `phoneTabs()`), then **Join** (Start call), Online's count,
  **Rejoin call** in an aside, the **...** and **Leave** (`phoneFold()`). Only the module tabs change source: they become the
  picked workspace's modules.
- **An item for step 6, as the boards draw it and no further:** Chat, Start (Join) and Online stay in the bottom bar
  beside the workspace's modules, as board G phone draws them ("Chat", "Start", "2 here"); Leave moves into the drawer, as
  board A phone nav draws it ("Leave mentorship"); what does not fit folds into the **...** as today. Board G phone also
  draws a "More" tab; what it holds is the builder's call, said in the pull request.
  [plan-phone-experience](plan-phone-experience.md) decision 16 (the call in the top bar, four module buttons) stays unbuilt
  and is not part of this plan.
- The status line stays as today (the phase bar's phone line is under "The phase bar", "Left to the build").

### Asides, guests, agents and Home

- **An aside:** no left nav. Its bar stays as today: the switcher at the top bar's left, Rejoin, your picture; the column
  is the whole screen ([plan-one-bar](plan-one-bar.md) decision 10). Lean (suggestion).
- **A guest:** no left nav and no switcher, as today (no tabs: [plan-shared-workspaces](plan-shared-workspaces.md) decision
  14). Lean (suggestion).
- **An agent** does not use the page; nothing changes.
- **Home** (decision 6): the full-width top bar only, no nav, Home's own columns. Home shown over a space hides the nav.

## Left to build, in order

Each step is one build of the kind Thomas names, leaves `main` green, and is core (`public/` and `tools/`), so not a
module or part lane. Size: S a short sitting, M about half a day, L a day or more.

| Step | Job | Agent | Size | Waits on |
|---|---|---|---|---|
| 1 | **Chat on the right.** `#side-column` after `#canvas` in `#work`; its border, splitter and fold button on its left edge; the fold arrow flipped; the drag direction of the width splitter flipped; Call position checked for left and right. Home untouched. Can land alone. | experience-design | M | Nothing |
| 2 | **The phase bar: the segmented track** (decision 7). The strip's phase part redrawn as "The phase bar" says: `public/phases.js` (the words: "Phase N of M", "N of M goals done", "<next phase> in N days", each segment's dates, "done", ", now"), `public/journey-layout.js` and the Design System's Proposed page with it, the Journey bar block in `public/sdk/system.css`, the drawing in `public/space.js`. Same element, same place, same type. | experience-design | M to L | Step 1 (none in substance; see below) |
| 3 | **The nav's list, pure.** `navModules()` in `public/primary-nav.js`; `check-nav` cases for it beside `layoutTabs()`. No visible change. (Since decision 14 the nav does not use it; the phone's bottom tabs do.) | experience-design | S | Nothing |
| 4 | **The left nav, open.** `public/space-nav.js` (one drawn piece); `space.html` puts the strip and `#work` in a right-hand area beside the nav, so `#subnav` leaves `.topbar` wider than a phone; the switcher, `layout-tabs` and `setup` leave the top bar's registry wide; who is here registers in the right zone; the tabs' overflow code for the top bar goes; `check-nav` rules on the second row updated. | experience-design | L, high risk (layout) | Steps 1, 2 and 3 |
| 5 | **Folding.** The 56 px strip, tooltips, `app.spaceNav`, folded by default from 641 to 1200 px until the person chooses (decision 9), the canvas resize. | experience-design | M | Step 4 |
| 6 | **The phone drawer.** The menu panel draws `space-nav.js`; the switcher at its top; Leave in it; a workspace picked there sets the bottom tabs to its modules (decision 8, and the item under "Phones"). | experience-design | M | Step 4 |

### Built, and what the builder decided

Steps 1 to 6 are built and merged as a try build (2026-12-04): #1511 and #1512 (step 1 and its wording), #1513 (step 2),
#1507 (step 3), #1514 (step 4), #1515 (step 5), #1516 (step 6), #1517 (the Conference fix, decision 11). Not documented or
QA'd yet. The module rows under the workspace shown were built in step 4 and removed after Thomas saw them (decision 14),
removed as a try build, 2026-12-04; the project manager names the pull request. Two things on the phone the plan left to the builder, which Thomas did not object to:

- **"More"** (board G phone's tab) is the existing **...** (`#subnav-more`). It shows only when something folds into it.
- **Leave** moved from the phone's tab bar into the drawer, as "Leave <space word>" (as board A phone nav draws it).

**Why the phase bar comes before the nav** (the planner's lean). The strip is the one element step 4 moves out of the
header. Either order keeps `main` green if the two are built one after the other, never at once, because both change the
strip's code in `space.js` and `style.css`. Before is the safer order: step 2 changes only what the strip draws, in today's
place, where the existing checks and today's layout can test it; step 4 then moves a finished strip and its diff stays
about placement. After would mean step 4 moves the old bar and step 2 redraws it in a new place at a new width, with two
changes to check at once. Step 2 must fit both widths anyway (1280 today, 1048 beside the open nav at 1280).

## Verify

- **Steps 1 to 6, by the builder, live** in headless Chromium at 1280 x 800 and 390 x 844, dark and light, as an owner, a
  moderator, a member and a guest, in a space with phases and one without, and in an aside. Stated as "verified live".
- **The design check** at 390 and 1280, dark and light: the nav, the folded nav, the chat on the right, the strip's right
  end over the chat, the drawer, and the phase bar (step 2) in a space with phases under each measure (dates, goals,
  progress), before the first phase, during the main phase and after the last.
- **Playwright cases** (experience-design adds them to the page checks): the nav lists the same workspaces as
  `layoutTabs()`; pressing a row shows that workspace and writes the last layout; the fold survives a reload and a change of
  space; the canvas is wider after a fold; the chat column sits right of the canvas and its splitter still drags; the strip
  starts at the nav's right edge; no nav on Home, in an aside or for a guest; at 390 the drawer opens from the menu button
  with the switcher first, and picking a workspace there sets the bottom tabs to its modules; with no remembered choice the nav
  starts folded at 1000 px and open at 1280 px, and after a press it stays as the person left it at both; the nav draws no
  module rows, wide, folded or in the drawer (decision 14), while the phone's bottom tabs still show the workspace's modules; the phase bar reads "Phase N of M" and "N of M goals done", has no number on the today line,
  and opens the Phases sheet on a press.
- **Checked by a tool:** `npm run check:docs` for this plan; `check-nav` (steps 2, 3, 4 and 6; it holds `journeyLayout()` and its match with the Design System's
  page), `check-phases` and `check-phase-measure` (step 2: each new sentence, under each measure), `check-facts` and
  `check-strip-weather` (step 2, the strip's other parts), `check-type-scale` (step 2: no size off the scale),
  `check-design-system` (step 2, the Journey bar family), `check-canvas` (steps 1 and 5),
  `node tools/check-names.mjs` for every step (no old names in new words or code, `CLAUDE.md`, Names).
- **Only Thomas, on a real server with LiveKit:** the call tiles in the right-hand column during a real call, a screen
  share lifting into the workspace, Pop out with the nav and the column, a real phone, Firefox and Safari.

## Risks and what stays hard

- **The strip leaves the header** (step 4). Today `#subnav` is inside `.topbar`; to start at the nav's edge it must move
  into the right-hand area, or the header must be indented by the nav's width. Pop-out moves the header with the canvas,
  `placeSubnav()` moves the strip on a phone, and `check-nav` holds "nothing clips the second row". All three assume the
  strip is in the header. Lean (suggestion): move it, and update those three in the same step.
- **The canvas loses 232 px at 1280** with the nav open. Shapes with three columns get narrow, and the docked limit
  ([plan-docked-limit](plan-docked-limit.md)) floats modules sooner. The fold is the answer, and from 641 to 1200 px it starts folded
  (decision 9).
- **The call tiles and the chat in the right column.** The width drag, the call's own splitter (`side-column-call-splitter`)
  and Call position were built for the left side. Each drag direction must be flipped and checked.
- **The strip's right end over the chat.** The countdown, the fact chips and the needs-action count move from above the
  canvas to above the chat. Nothing in the code ties them to the canvas, but it reads differently.
- ~~**Modules listed under the workspace, and the canvas's own controls.**~~ Gone with decision 14: the nav has no module
  rows, so it cannot become another way to open or close modules.
- **A long list of spaces** stays in the switcher's menu, which scrolls, as today. **A long list of workspaces** scrolls in
  the nav (up to 8 from the owner and 10 personal).
- **The empty middle of the top bar** on a wide screen. It is only space; nothing should be added to fill it.
- **Two things called a rail.** The chat column's folded state is already `side-column-rail` in code and "rail" in plan-workspaces
  decision 31. Lean (suggestion): the new piece is `space-nav` in code and "left nav" in words, never "rail".

## Open questions

None blocks a step; all six are built. The phase bar's details listed under "The phase bar", "Left to the build" are the
builder's call, not questions for Thomas. The question on the Conference layout's default (which side the chat takes there)
is answered: decision 11.

**Small choices taken** (the planner's leans, built unless Thomas says otherwise): the top bar stays 44 px; a member sees no
Set up; the fold is one setting for every space; "narrow desktop" is 641 to 1200 px; no nav in an aside or for a guest; (a module row only brought its module into
view: no module rows now, decision 14); Manage tabs moves into New workspace's row menu; Home's chat stays on the left; the code name is `space-nav`; the phase
bar is built before the left nav (step 2). The phase bar's own details are not leans taken here; they are the builder's
call, listed under "The phase bar", "Left to the build".

## Found on the way (not part of this plan)

- **Light theme contrast.** Measured from a running page with the default light theme (`data-theme-mode="light"`, the
  tokens as `getComputedStyle` gives them), as text over a fill, WCAG ratio, needing 4.5:1: the accent `#0b7a84` on the
  brand area `#f7f0e0` is 4.48:1; the accent on the chosen fill `#f3e9d4` is 4.22:1; tone-gold `#8c6d2c` on the cream page
  `#fbf6ec` is 4.49:1; tone-green `#2f7f77` on the page is 4.41:1. The accent on the page is 4.72:1 and passes. These are
  token pairs; whether each pair is used for text on a real page was not checked. They match the design pass's numbers.
- **The strip's height is written two ways.** `public/style.css` sets `--status-strip-h: 57px` (line 54, "the row's 1px rule
  and the 56px grid") and the live row measured 57 px; [design-theme](../designsystem/design-theme.md) and
  [architecture-navigation](../architecture/architecture-navigation.md) say 44px.
- **Set up for members.** [architecture-navigation](../architecture/architecture-navigation.md), "Set up", says the tool is
  drawn for everyone in a space through `canOpenSetup()`; that function is not in `public/`, and the code shows Set up only
  to those who may set the space up (`setupShown`, `public/space.js:3220`, "a member has none").
