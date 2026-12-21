# Left Nav Cards Plan

**Audience:** Thomas, who decides how the left column looks. Then server-development (the project colour on a space, its
route and its check), experience-design (the tokens, the shared project card, the Design System entry, the left column in
and out of a project, Configuration's colour choice and the phone drawer), and content-manager (the design theme document
and the guides, once each step lands).

**Status:** Decided 2026-12-21: exploration 4, "Cards that open in place", with exploration 1's cover and its green "here
now" dot. Thomas's words: "build floating cards, option 4". The request came the day before, in his words: "I was hoping
to see an overall change to the entire visual design of the left nav (note I said visual, not UX). Like the background
color, the 'today' area vs the project area." He also asked for variations of the switcher. Then: "I was thinking that
maybe when you're not in a project instead of a drop-down picker, which is great as a switcher we put little cards for
each project you belong to down the left. Interestingly number four is the beginnings of that." And: "we may need to
extend our current system if needed, I do not want to box us in." The structure is still Model 6 of
[plan-top-level-models](plan-top-level-models.md) (one column, your places above, the projects below); this plan changes
how the project part looks and works, and replaces Model 6's dropdown switcher. Nothing is built. Drafted by
product-planner, read as code only against `main` at `00d08694`; nothing was run and no page was looked at live.

The drawn contract is the exploration page Thomas chose from (a single HTML page the project manager handed him, not in
the repository): five takes, each light and dark, open at 232 px and folded at 56 px, with 0, 1, 3, 12 and 30 projects.
Its values for exploration 4 are written into "The contract" below, so this plan stands without the page.

## What it is today

Model 6 is built (#1912): `public/space-nav.js` draws the one left column on Home, the Calendar, To-do and Map pages and in
a project; `public/left-column.js` fills it from `GET /api/today` and the destinations. From top to bottom:

- **Your places:** Today, then the destinations the person keeps on (`PLACES_KEY`, set on their profile).
- **The project's heading:** the space word, with the mark "N other need you" (`otherNeedWords`).
- **The head:** in a project, the switcher (`space-switcher` in `public/space.js`: the space's icon, its name and a caret);
  with no project open, "Choose a <space>" (`showChooser`). Either opens the shared switcher's menu (`openSwitcher` in
  `public/brand.js`): the person's spaces ordered as Today orders them, each with a status tag (`spaceStatusWords`: "Call
  live", "2 late", "2 need you") and who is there; spaces they may join; spaces they may ask to enter (`askRows`: Request
  access, Requested · Withdraw, Declined); **All <spaces>**; **New <space>**; **Leave <space>** last.
- **The workspaces** of the open project, then the foot: the fold button, the plus (New workspace, New workspace for
  everyone, Manage tabs) and Configuration.

What a card needs is mostly there already:

| Piece | Where it is |
|---|---|
| A space's icon | `linkIcon`, read through `spaceIcon()` (`server/index.js`), set in Configuration's details |
| A space's picture | `PUT` and `DELETE /api/spaces/:id/image`, `GET /img/space/:id`, `hasImage`; Home and the overview draw it as a square through `paintMono` (`public/space.js`) |
| Needs you, call live, who is here | Today's `spaces` rows: `needs`, `here`, `inCall`, `faces` (`server/today.js`); presence's `people` per space (`switcherEntries`) |
| Last visit, per person, per project | Today's `spaces` rows: `visited` (the visits record). The exploration lists it as new; it is not |
| The order | Today's `spaces` rows are ordered already: needs first, then most new, then by `visited`, latest first |
| The eight tones | `--tint-gold` to `--tint-pink`, set per theme through the `tone-*` roles (`design-theme.md`, "Tints"); a module's manifest names one as `color` |

What does not exist: a colour per project.

## Decisions

1. **Exploration 4, "Cards that open in place", is the left column's look** (Thomas, 2026-12-21, "build floating cards,
   option 4"). With no project open the column lists one card per project the person belongs to, in attention order;
   waiting ones are raised and in colour, quiet ones pale and flat. In a project that project's card opens where it is,
   into its cover and its rows, and the other cards stay where they were. Reason: one model to learn, and the list is the
   switcher, which is the "little cards for each project" he described.
2. **The cards replace the dropdown switcher** (part of decision 1: "No switcher: the list is the switcher"). The
   switcher's button and "Choose a <space>" go. What the switcher's menu held stays reachable (see "The contract").
3. **Each project has a colour, one of the eight tones**, shown as a card's cover or a filled initial, never as an edge
   (exploration 4 as chosen; [design-theme](../designsystem/design-theme.md) rule 8, "no coloured edge").
4. **Exploration 1's cover and green "here now" dot carry over** into the cards (as chosen).
5. **Light and dark are both designed**, as the exploration draws them.
6. **The design reaches the design system** (Thomas, 2026-12-21, `CLAUDE.md`): the tokens and the card go into
   `public/sdk/system.css`, the Design System pages and `documentation/designsystem/` in the same pull requests that build
   them.

7. **A moderator may also set a project's colour** (Thomas, 2026-12-21). `tone` is added to `MODERATOR_SPACE_FIELDS`, so
   owners, the admin and the project's moderators may set it. Reason: the colour is how the project reads to everyone in
   it, and the people who run it should be able to pick it.
8. **The card's mark is the project's existing square picture**, else the filled initial in its colour (Thomas,
   2026-12-21). The wide cover picture stays later (step 7).
9. **Home's project cards take the same mark and cover only, not the whole card** (Thomas, 2026-12-21), so a project's
   colour reads the same on both.
10. **The order of the cards changes live** (Thomas, 2026-12-21): a card rises the moment something needs it. The
    planner's lean, "only on load and refresh", was not taken. How it stays usable is in "The contract", "Live order".

Kept from [plan-top-level-models](plan-top-level-models.md), Model 6 (Thomas, 2026-12-20): your places at the top as
chosen on the profile; with no project open no card is open (nothing remembered as "last project used"); a mark when other
projects need the person; picking a project opens it where the person left off; the column folds to 56 px as today.
Kept from [plan-left-nav-layout](plan-left-nav-layout.md): no module rows (decision 14). The exploration calls the rows
in an open card "modules"; in the product they are the project's workspaces, as the nav lists them now.

## The contract

### The stored colour (server)

- **Field:** `tone` on a space record. One of `gold`, `blue`, `green`, `teal`, `purple`, `red`, `orange`, `pink` (the
  theme's own list, `TONES` in `public/theme-colour.js`). Planner's lean on the name, taken as a small choice: `tone`, not
  `color`, because `color` elsewhere holds a picked `#rrggbb`, and `tone-*` is the theme's word for these eight.
- **No migration:** a space with no `tone` reads as a default worked out from its id: a fixed hash of the id (FNV-1a)
  over the eight in the order above. The same id always gives the same tone. Nothing is written until someone picks one.
- **Who may set it:** owners, the admin and the project's moderators (decision 7). A member is refused.
- **Route:** `PATCH /api/spaces/:id` with `{ "tone": "teal" }`; `{ "tone": null }` clears it back to the default. Through
  `store.updateSpace`, beside `linkIcon`. Anything else is 400 with "Pick one of the eight colours." `tone` is added to
  `MODERATOR_SPACE_FIELDS`, so a moderator of that project may send it; a member sending it is refused 403, as for
  `linkIcon`.
- **Where it is returned, always resolved** (stored, else the default), through one helper `spaceTone(r)` next to
  `spaceIcon(r)`:
  - `GET /api/presence`'s spaces (`describeSpace`), for every space row the person sees, including spaces they may join
    or ask to enter;
  - `GET /api/today`'s `spaces` rows;
  - `GET /api/spaces/:id` and the `PATCH` answer (`answeredSpace`).
  Other rows that carry `space: { id, name, icon }` (Today's needs, week, changed) do not gain it in step 1.
- **Travels with the space:** the environment export and import carry it as stored; a set-up agent does not set it in
  step 1.
- **Check:** `tools/check-space-tone.mjs`: the default is stable and is one of the eight; an owner sets, reads back and
  clears it; a bad value is 400; a moderator of that project may set it and a moderator of another project and a member are refused 403; presence and Today carry it, and a space the person may
  not see gives no row (the existing sight rules, unchanged).

### The tokens (`public/sdk/system.css`, `design-theme.md`)

Each value is written from existing roles where it can be, so every theme and mode gets one. The exploration's own hex
values were drawn on approximations of the light tints; the theme's real values are what count, and
`tools/check-theme-contrast.mjs` holds the pairs below in every built-in theme.

| Token | Value | Use |
|---|---|---|
| `--space-tone` | `var(--tint-<tone>)`, set on the card by `data-tone="<tone>"` (eight rules), never an inline colour | The project's colour |
| `--space-cover` | `color-mix(in srgb, var(--space-tone) 18%, var(--surface-card))` | The open card's head and a waiting card's cover |
| `--text-on-tone` | `var(--text-on-accent)` (light `#ffffff`, dark `#0e1a2b` in the default theme, which are the exploration's values) | The initial on a solid tone |
| `--nav-card-shadow` | Light: `0 1px 3px` black 10% and a 1 px ring of `--edge-hairline` at 60%. Dark: `0 1px 3px` black 35% | A card at rest |
| `--nav-card-lift` | Light: `0 4px 14px` black 14% and the same ring. Dark: `0 4px 14px` black 45% | Hover, and the open card |
| `--nav-card-quiet` | `color-mix(in srgb, var(--surface-card) 50%, var(--surface-page))` (the exploration's light `#fdfbf6`, dark `#182840`) | A quiet project's card |

Contrast to hold: text and muted text on every tone's `--space-cover` (the exploration measured 11.9:1 and 5.8:1 light,
7.4:1 and 4.9:1 dark); muted text on `--nav-card-quiet`; `--text-on-tone` on every solid tone. The exploration found
orange and pink at 4.4:1 with white in light mode, but on its approximate tints; on the theme's real light values (orange
`#b35a00`, pink `#ad3a78`) white reads about 4.8:1 and 5.8:1 by the planner's sum, which passes for the 14 px initial.
The check decides; a theme whose tone fails gets a floor in `check-theme-contrast-allow.json` and a known issue, as now.

### The project card (a shared drawn piece)

Styles in `public/sdk/system.css` as the `space-card` family (`.sdk-space-card`, `.sdk-space-mark` for the filled
initial or picture); the builder in `public/space-card.js`, its pure parts exported for the checks. The column draws it;
nothing draws a project card by hand.

**Parts:**

- **Mark** (28 px, `--radius-medium`): the space's picture where it has one (`hasImage`, as Home draws it), else its first
  letter (a leading "The " skipped) in Fraunces bold on `--space-tone` with `--text-on-tone`. A count badge on its corner
  only when folded.
- **Name:** 13 px bold, one line with an ellipsis; on the open card Fraunces 16 px, free to wrap.
- **Line:** one quiet line: "2 need you · Behind by 4 days" when it needs the person, else its phase, else "Seen 2 days
  ago" from `visited`.
- **Here now:** a green dot (`--status-ok-fill`) and up to three faces when others are there; "Call live" in the line
  when `inCall` is above 0.

**States:**

| State | Look |
|---|---|
| Waiting (needs the person, or a call is live) | `--surface-card`, `--nav-card-shadow`, its cover, the count in words |
| Quiet | `--nav-card-quiet`, no shadow, muted name; on hover `--surface-card` and `--nav-card-shadow` |
| Hover | `--nav-card-lift` (no movement) |
| Open (the project the page is in) | Grows to fill the column; `--nav-card-lift`; its head is `--space-cover` inside the card with a `--space-1` margin and `--radius-medium`, 60 px least height, 34 px mark; its workspace rows below, then nothing else in the card |
| Closed, beside an open card | One line, 38 px (44 px on a coarse pointer), 22 px mark, no second line, count kept |
| Many (above 12), not in a project | The quiet ones drop their second line |
| Many (above 7), in a project | Only the open card, the waiting cards and a row "N more" stay drawn; "N more" opens the rest by name in the shared menu (`host.menu.show`'s look, as the switcher's menu is now) |
| Folded (56 px) | Marks in order with corner counts and the dot; the open one sits in a small card with its workspace icons under it; names as tooltips (`data-tip`) and accessible names |

Colour is a fill, a cover or a filled mark only: no edge stripe, no coloured border, no ring (rule 8).

**Keyboard and screen reader** (planner's lean, taken as a small choice):

- The column stays one `<nav>` ("Your places and <spaces>"). The cards are a `<ul>`; each card is an `<li>` holding one
  link to the project, which opens it where the person left off (Model 6 decision 4).
- A card's accessible name is its words: "Linden Bakery, 1 needs you, 2 here". Counts, dots and faces drawn beside it are
  `aria-hidden`.
- The open card's link carries `aria-current="true"` (the project the page is in), not `aria-expanded`: a press on it does
  not fold it, so it is not a disclosure. Its workspace rows are a nested `<ul>` named "<name> workspaces", and the
  workspace shown keeps `aria-current="page"`, as now.
- Focus order: your places, the Projects heading's link, the cards in order, and inside the open card its head, its menu
  button and its workspace rows, then the next card, then the foot. Tab and Shift+Tab, as the column works now; no roving
  focus.
- Under `prefers-reduced-motion` the card opens with no height animation and hover changes only the shadow.
- On touch, nothing depends on hover: a waiting card is already raised, and every target is at least 44 px on a coarse
  pointer.

### Live order (decision 10)

The cards are in attention order (Today's order) and re-sort as soon as the column learns something changed (a refresh of
Today and presence). The move must not cost the person their place:

- **Animate the move.** A card slides to its new place (a short transform, about 200 ms); the other cards slide aside.
  Nothing jumps.
- **Keep the pointer target stable.** While the pointer is over a card, or a card has keyboard focus, that card is not
  moved: the re-sort waits until the pointer leaves or focus moves out, then applies at once. A card that rises past the
  pointer's card may do so; the one under the pointer stays.
- **Keep keyboard focus on the same card.** Re-sorting moves the existing elements (keyed by project id), never redraws
  them, so focus and an open menu stay on the same card.
- **Announce little.** A polite live region says one line only for a card that rose to need the person ("Linden Bakery
  needs you"). Nothing is announced for other moves, for a card that only changed place, or on first load.
- **Reduced motion.** Under `prefers-reduced-motion` there is no animation: the card is in its new place at once. The
  hold rules above still apply.

### What the switcher's menu held, and where it goes

| Today, in the switcher's menu | With cards |
|---|---|
| The person's spaces, with status and who is there | The cards |
| The mark "N other need you" | The Projects heading: "N need you" with no project open, "N other need you" in a project (`otherNeedWords`) |
| **All <spaces>** | The Projects heading is a link to them (Home's cards) |
| **New <space>** | A "+ New <space>" row after the last card, for anyone who may make one (`mayMakeSpace`); with no projects, an empty card: "No <spaces> yet", one line on what a <space> is, and **New <space>** |
| Spaces the person may join | Quiet one-line rows after their cards, headed "You can join", each with **Join** |
| Asking to enter (`askRows`) | The same rows, with Request access, Requested · Withdraw, or Declined, as the menu words them |
| **Leave <space>** | The open card's menu button (a chevron, as a workspace row has; also right-click and Shift+F10): Leave <space> |

`openSwitcher`'s callers move onto these; nothing is kept for a page that no longer draws it. `switcherEntries` and
`spaceStatusWords` (pure, in `public/primary-nav.js`) feed the cards.

### What happens to the code

- `public/space-nav.js`: the head (the switcher button, `showChooser`) is replaced by the card list; `showProject` becomes
  the Projects heading; `hold` places the open project's workspaces inside its card. The fold, the foot, the drawer and
  `app.spaceNav` are unchanged.
- `public/left-column.js`: reads presence as well as Today (for who is here, join and ask rows) and gives the list to the
  cards. The order is live (see "Live order"): each refresh re-sorts the cards, holding the one under the pointer or focus.
- `public/brand.js`: the switcher's menu goes wherever the column is drawn. Whatever still calls it afterwards (the phone,
  step 5) is listed by the builder in the pull request.
- `public/space.js`: the `space-switcher` element goes; `check-nav` and `check-left-column` follow in the same pull request.
- **Home's project cards** (`/`, #1915) are a different surface (phases, facts, module buttons) and keep their own piece.
  They take the same mark and cover only (`.sdk-space-mark`, `--space-cover`), not the whole card, so a project's colour
  reads the same on both (decision 9).
- **Pop-out windows, the OBS view and the conference** are unchanged: a pop-out and the OBS view draw no column; the
  Conference workspace draws the column as any workspace does.

### Configuration's colour choice

In Configuration's details, beside the icon and the picture: **Colour**, a row of eight swatches (the Pickers family's
`.sdk-swatch`, a radio group named "Colour", each named by its tone: "Teal"), the current one chosen, saved with the
details as `tone`. A small preview of the card beside it. Shown to whoever may set it: owners, the admin and the project's moderators (contract above).

### Phone

The drawer from the top bar's menu button draws the same column with the cards (`setDrawer(true)`), full width of the
drawer, nothing folded, every target 44 px. The app bar and the space bar are unchanged (plan-phone-app decisions 2 and 6).
The phone menu's space entries (`refreshMenuSpaces` in `public/brand.js`) are replaced by the drawer's cards.

## Reuse check

| Piece | What core has | Which of the three | Why |
|---|---|---|---|
| The column, fold, drawer | `public/space-nav.js`, `public/left-column.js` | (1) use it, changing its head | One nav piece; no second column |
| The card's data | Today's `spaces` rows (`needs`, `here`, `inCall`, `faces`, `visited`), presence, `switcherEntries`, `spaceStatusWords` | (1) use them | No new read |
| The project colour | Nothing per space; the eight `--tint-*` and `TONES` | (2) extend core once: `tone` on a space, `spaceTone()` beside `spaceIcon()` | Home, the column and later Today's rows all read it |
| The picture | The space picture route and `paintMono` | (1) use it as the mark | No new upload in the first build |
| The card piece | Nothing; Home's cards are their own | (2) extend core once: `.sdk-space-card` and `.sdk-space-mark` in `system.css` | A fix to the card lands once |
| The colour choice | `.sdk-swatch` (Pickers family) | (1) use it | No new picker |
| The "N more" list and Leave | `host.menu.show`'s menu (`openHostMenu`) | (1) use it | As the switcher does now |
| Contrast | `tools/check-theme-contrast.mjs` | (1) extend its pairs | The check already holds tints |

## Left to build, in order

The first build is steps 1 to 5. The kind of build is Thomas's to name.

1. **The colour on a space** (server-development, size S, Opus: stored data). `tone`, its default, the route, `tone` in
   `MODERATOR_SPACE_FIELDS`, the reads, `tools/check-space-tone.mjs` and its line in `package.json`. No page changes, so `main` stays as it is.
2. **The tokens, the card piece and its Design System entry** (experience-design, size M, Sonnet). The six tokens, the
   `space-card` family and `public/space-card.js`, the contrast pairs in `check-theme-contrast`, and a Design System entry
   showing every state, light and dark, open and folded, with 1, 3, 12 and 30 projects. Drawn only on the Design System
   pages, so the product does not change yet. Content-manager adds the tokens and the card to `design-theme.md`.
3. **The left column in and out of a project** (experience-design, size M to L, Opus: layout). The cards replace the
   switcher and the chooser; the moves in "What the switcher's menu held"; the fold; `check-nav` and `check-left-column`
   follow. The live order. Home's cards take the mark and cover only.
4. **Configuration's colour choice** (experience-design, size S, Sonnet).
5. **The phone drawer** (experience-design, size S to M, Opus: layout). The cards in the drawer; the phone menu's space
   entries go.

Later, each only when Thomas asks:

6. **Find** above the cards from 12 projects: a field filtering the list the column already holds, in the page; no new
   route (experience-design, size S).
7. **A wide cover picture** for the open card's head and waiting cards (a new picture beside today's square one, its route
   and its place in Configuration; server-development and experience-design, size M).

## Verify

- Step 1 by `tools/check-space-tone.mjs` (checked by a tool), and `check-environment-export` still green.
- Step 2 by `check-theme-contrast` for every new pair in every built-in theme, and seen live on the Design System page in
  headless Chromium, light and dark.
- Step 3 seen live in headless Chromium at 1920, 1280, 1000 and 641 px, light and dark, with 0, 1, 3, 12 and 30 projects:
  on Today no card is open; in a project its card is open with its workspaces and `aria-current`; every switcher action
  above is reachable from the keyboard; the fold gives the 56 px strip and is remembered; the canvas keeps its width
  rules; a guest sees no column. `check-nav` and `check-left-column` green.
- Step 4 live: picking a colour changes the card on the next read; a moderator of the project sees it and a member does not.
  Live order seen in headless Chromium: a card rises when a need appears, the card under the pointer or focus holds,
  focus stays on the same card, and reduced motion moves it at once.
- Step 5 live at 390 px.
- Not checkable here: "Call live" and its count, which need a real LiveKit call; "here now" can be seen with two browsers
  signed in as two people. How it feels with thirty real projects only Thomas can tell.

## Open questions

The planner's lean is marked on each; none blocks step 1 or step 2. Questions on the moderator's colour, the mark, Home's
cards and the live order were answered on 2026-12-21 (decisions 7 to 10).

1. **Is "N more" in a project, above 7 projects, right**, or should every card stay drawn as one-line rows and the list
   scroll? Lean: as drawn in the exploration ("N more"). Blocks step 3.
2. **Is Find (step 6) wanted in the first build?** Lean: later; with 30 projects the quiet one-line rows scroll in about
   the height of the open column.
