# Left Nav Cards Plan

**Audience:** Thomas, who decides how the left column looks. Then server-development (the project colour on a space, its
route and its check), experience-design (the tokens, the shared cover card and deck, the Design System entry, the left
column in and out of a project, Configuration's colour choice, the phone drawer and Find), and content-manager (the
design theme document and the guides, once each step lands).

**Status (content-manager, 2026-12-23, read as code):** Steps 1 to 6 are built and merged (#1952, #1955, #1959, #1960, #1963, #1961); step 7, the wide cover picture, is not built. Changed since by Thomas's decisions below: one card style where the more a project needs you the bigger it is (#1984), the open project's own card at the medium size (#2001), and Configuration's colour choice on the shared colour picker (in its named mode at first, #2003; any colour since, #2024). The faces on Today's cards are open (#2008, #2009). The left column is documented in [architecture-navigation](../architecture/architecture-navigation.md) and [userguide-spaces](../userguides/userguide-spaces.md). Any colour for a project is built (#2024) and pinning a project (end of this plan) is built, the server half in #2030 and the page half in #2031; both are documented in [architecture-navigation](../architecture/architecture-navigation.md), [userguide-spaces](../userguides/userguide-spaces.md) and [api-pinned-spaces](../api/api-pinned-spaces.md).

**Status (product-planner, 2026-12-23):** Thomas decided that a project's colour is any colour, chosen with the full shared
colour picker (decision 7, replaced). The plan for it is "Any colour for a project" below. Built since (#2024, content-manager, 2026-12-25, read as code): `tone` is a `#rrggbb`, one recipe makes the header and the icon, the quick picks follow the theme, and the picker's named mode is gone. Two differences from the plan, both Thomas's: the quick picks follow the environment's theme rather than being eight fixed colours, and a project nobody coloured gets one of the theme's eight.

**Status when decided:** Decided 2026-12-21: cover cards for the projects that need you and a deck for the quiet ones, out of a project;
one cover card holding the modules, in a project. This supersedes the earlier decision the same day for exploration 4,
"Cards that open in place". Thomas chose it from a second exploration page (the cover cards of option 1 and the deck of
option 3 on the cards page, joined on the "cover and stack" page), in his words: "the stack was this one... when you
moused over they expanded", "so these together", and on the tweaks: "It should grow but keep the focus on the card you
chose. I would expect the stacked cards to retain their color like on the one I referenced", and "I would expect the card
in the 'not in a project' to have the same white padding in the 'in a project' view. That is much cleaner." The request
came on 2026-12-20, in his words: "I was hoping to see an overall change to the entire visual design of the left nav
(note I said visual, not UX)", then "maybe when you're not in a project instead of a drop-down picker ... we put little
cards for each project you belong to down the left", and "we may need to extend our current system if needed, I do not
want to box us in." The structure is still Model 6 of [plan-top-level-models](plan-top-level-models.md) (one column,
your places above, the projects below); this plan changes how the project part looks and works, and replaces Model 6's
dropdown switcher. Steps 1 to 6 are built and merged. The column is 248px wide (Thomas, 2026-12-21), with small corners kept (no pills). The deck
and rail changes of decisions 18 to 20 (2026-12-21, after he tested the build) are in a try build. On 2026-12-22 he
chose one organising principle for the cards ("Yeah, let's try it"; decisions 21 to 26), which replaces the deck's look and
spread and the separate cover-card and deck styles; that build is in progress. "Pinning a project", near the end, was an idea on 2026-12-23 and was decided on 2026-12-24. Drafted by
product-planner, read as code only against `main` at `00d08694`; no page in the product was looked at live.

The drawn contract is the exploration pages Thomas chose from (single HTML pages the project manager handed him, not in
the repository). Their values are written into "The contract" below, so this plan stands without them.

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
| Last visit, per person, per project | Today's `spaces` rows: `visited` (the visits record) |
| The order | Today's `spaces` rows are ordered already: needs first, then most new, then by `visited`, latest first |
| The eight tones | `--tint-gold` to `--tint-pink`, set per theme through the `tone-*` roles (`design-theme.md`, "Tints"); a module's manifest names one as `color` |

What did not exist: a colour per project. Step 1 adds it (built, in review as PR 1952).

## Decisions

1. **Cover cards and a deck, out of a project** (Thomas, 2026-12-21, "so these together"). With no project open the
   column shows a full cover card for each project that needs the person, then the quiet projects as a deck: overlapping
   tinted rows that spread out when the person reaches for them (replaced: decision 20 reveals one row; decisions 21 to 24
   make the rows short versions of the one card and drop the deck's own tint). Reason: what needs you is loud and whole, the rest is
   there and in its colour, and the list is the switcher, the "little cards for each project" he described. This
   supersedes exploration 4, "Cards that open in place" (decided earlier the same day).
2. **The deck keeps each project's colour** (Thomas, 2026-12-21, "I would expect the stacked cards to retain their
   color"). A quiet row is tinted with its project's colour, not grey. (Replaced by decision 22: a row is a short version of the one
   card, in the same tone cover, not a separate tinted style.)
3. **Replaced by decision 20.** ~~The deck grows but keeps the focus on the card chosen~~ (Thomas, 2026-12-21, "It should grow but keep the focus on
   the card you chose"). When the deck spreads, the card under the pointer or with focus stays where it is; the others
   move around it.) The whole deck no longer spreads, so this no longer applies; decision 20 replaced it.
4. **In a project, one cover card holds its modules, and there is no deck** (as chosen). A plain **All projects** row,
   shown only in a project, above the card goes back to the not-in-a-project view and is how a person changes project from inside one.
5. **The cards replace the dropdown switcher.** The switcher's button and "Choose a <space>" go. What the switcher's
   menu held stays reachable (see "The contract").
6. **Replaced by decision 19 (the one white padded Projects card is gone).** Both states sat in the same white padded card (Thomas, 2026-12-21, "the same white padding ... much cleaner"):
   one `--surface-card` surface with the same inner padding in and out of a project; no card is clipped at the right
   edge; a slim scrollbar that does not eat the padding.
7. **A project's colour is any colour, chosen with the full shared colour picker** (Thomas, 2026-12-23, answering "Should a
   project's colour be any colour, using the full colour picker?" with "Yes, any colour"). The eight themed colours stay as
   quick picks. Reason: the colour screen showed only eight swatches, and he asked "WHere is the REAL color picker?". It is
   the picker used everywhere else. It replaces "one of the eight tones" (2026-12-21). Kept from that decision: the colour is
   a cover fill or a filled mark, never an edge stripe ([design-theme](../designsystem/design-theme.md) rule 8, "no coloured
   edge"). The contract is "Any colour for a project".
8. **One layout for the first release** (Thomas, 2026-12-21). Chameleon picks it; a per-person choice of layout may come
   later, not now.
9. **Light and dark are both designed**, as the exploration draws them.
10. **The design reaches the design system** (Thomas, 2026-12-21, `CLAUDE.md`): the tokens, the cover card and the deck
    go into `public/sdk/system.css`, the Design System pages and `documentation/designsystem/` in the same pull requests
    that build them.
11. **A moderator may also set a project's colour** (Thomas, 2026-12-21). `tone` is added to `MODERATOR_SPACE_FIELDS`,
    so owners, the admin and the project's moderators may set it. Reason: the colour is how the project reads to
    everyone in it, and the people who run it should be able to pick it.
12. **The card's mark is the project's existing square picture**, else the filled initial in its colour (Thomas,
    2026-12-21). The wide cover picture stays later (step 7).
13. **Home's project cards take the same mark and cover only, not the whole card** (Thomas, 2026-12-21), so a project's
    colour reads the same on both.
14. **The order of the cards changes live** (Thomas, 2026-12-21): a card rises the moment something needs it, but never
    moves a card under the pointer or focus. How it stays usable is in "The contract", "Live order".
15. **With many quiet projects, the column scrolls as one** (Thomas, 2026-12-21). The deck has no cap and no "N more".
    Find shows from about 12 projects (replaced by decision 26: from 30). Reason: nothing is hidden, and Find handles a long list.
16. **A project is a full cover card only when it needs the person or a call is live there** (Thomas, 2026-12-21).
    Everything else is in the deck, including a project where others are just here. Reason: the cover stays a signal.
17. **Find is in the first build; the wide cover picture comes later** (Thomas, 2026-12-21). Step 6 is in the first
    build. Step 7 is not.
18. **The first deck row is open at rest** (Thomas, 2026-12-21, after testing the build). In the deck of quiet projects
    the first row, the most relevant by the live order (decision 14), shows in full at rest. Reason: if the order says
    which project matters most, that one should be open.
19. **No white padded card around the Projects area** (Thomas, 2026-12-21, after testing the build; replaces decision 6's
    one white padded Projects card). The cover cards, the deck rows, the heading, Find and the open project's card sit
    directly on the rail. The Today (places) area is told apart from the Projects area by a divider line, never a coloured
    edge (the different background tone is replaced by decision 28: the rail is one tint). The column still scrolls as one (decision 15). Reason: a card that holds other
    cards made no sense; every card should be right on the rail.
20. **Hovering a deck row reveals only that row** (Thomas, 2026-12-21, after testing the build; replaces the spread
    behaviour in decisions 1 and 3 and in "The deck"). Hovering, focusing or tapping a row moves down only the rows that
    overlap it, just enough to show it in full. The rows above it and the rest stay stacked. The whole deck no longer
    spreads. The first row stays open (decision 18). Reason: with the whole deck moving, every card shifted around. Kept by decision 23.
21. **One principle: the more a project needs you, the bigger it is** (Thomas, 2026-12-22, "Yeah, let's try it", on the
    planner's proposal). Size is the one thing a person has to learn; the cards no longer carry several unrelated cues
    (size, style, order, layout) that needed explaining. This replaces the two styles of "cover cards" and "deck" in
    decisions 1 and 16.
22. **One card style for every project** (Thomas, 2026-12-22). Every project is the same card: the tone cover with the big
    faint icon, inside the 4px white inset (decision 27). A deck row is a short version of that card, not a separate tinted
    row with an initial mark. This replaces decision 2 and the `--space-wash` deck tint and initial marks in "The deck" and
    "The mark" where they conflict.
23. **Size is the only urgency cue** (Thomas, 2026-12-22). A project that needs you or has a call live is a big card. The
    first of the rest is a medium card, open at rest, and shows its "Seen ..." line. The rest are short rows, stacked.
    Hovering or focusing a row reveals that one row at a time (decision 20 stands). When nothing needs you, the first of
    the rest is still the medium card. That last point is the planner's lean, taken as a small choice: Thomas did not rule
    on it.
24. **Two group labels, always shown** (Thomas, 2026-12-22): "Needs you" with its count, and "Everything else" with its
    count. When none need you, "Needs you" still shows, with count 0 and the words "Nothing needs you". This replaces the
    "Other projects" label.
25. **The count badge and the live-call dot stay as facts** (Thomas, 2026-12-22). They say how many and that a call is
    live; they are not part of the organising principle, which is size.
26. **Find stays hidden until 30 projects** (Thomas, 2026-12-22). This replaces "from about 12" in decision 15 and in the
    contract.
27. **Standing: cover cards sit inside a 4px white inset on every card** (Thomas, 2026-12-21; built in #1979). Recorded
    here as standing, not new.
28. **Standing: the rail is one tint, and the cards on it are white** (Thomas, 2026-12-21). The Today area and the Projects
    area are no longer different backgrounds. Recorded here as standing.
29. **Standing: hover "..." menus replace caret buttons** (Thomas, 2026-12-21), on rows and on the open project's card.
    Recorded here as standing.
30. **Standing: the Dashboard row comes first in the workspace list** (Thomas, 2026-12-21). Recorded here as standing.

Kept from [plan-top-level-models](plan-top-level-models.md), Model 6 (Thomas, 2026-12-20): your places at the top as
chosen on the profile; with no project open no project is shown as current (nothing remembered as "last project used");
a mark when other projects need the person; picking a project opens it where the person left off; the column folds to
56 px as today. Kept from [plan-left-nav-layout](plan-left-nav-layout.md): no module rows (decision 14). The exploration
calls the rows in the cover card "modules"; in the product they are the project's workspaces, as the nav lists them now.

## The contract

### The stored colour (server, step 1, built)

Built as one of eight names under `tone` (#1952). **Replaced by "Any colour for a project", "What is stored"** (decision 7):
the key, the route, who may set it and where it is returned stay; what the key holds changes.

### The tokens (`public/sdk/system.css`, `design-theme.md`)

**Replaced in part by "Any colour for a project", "The one recipe"** (decision 7): `--space-tone` holds the picked colour,
`--space-ghost` is new, `--space-wash` goes, and the contrast check covers any colour, not eight.

Each value is written from existing roles where it can be, so every theme and mode gets one. The exploration's own hex
values were drawn on approximations of the light tints; the theme's real values are what count, and
`tools/check-theme-contrast.mjs` holds the pairs below in every built-in theme.

| Token | Value | Use |
|---|---|---|
| `--space-tone` | `var(--tint-<tone>)`, set on the card by `data-tone="<tone>"` (eight rules), never an inline colour | The project's colour |
| `--space-cover` | `color-mix(in srgb, var(--space-tone) 18%, var(--surface-card))` | A cover card's fill |
| `--space-wash` | `color-mix(in srgb, var(--space-tone) 10%, var(--surface-card))` (planner's lean on the share; tuned against the exploration on the Design System page) | A deck row's tint |
| `--text-on-tone` | `var(--text-on-accent)` (light `#ffffff`, dark `#0e1a2b` in the default theme, the exploration's values) | The initial on a solid tone |
| `--nav-card-shadow` | Light: `0 1px 3px` black 10% and a 1 px ring of `--edge-hairline` at 60%. Dark: `0 1px 3px` black 35% | A card at rest |
| `--nav-card-lift` | Light: `0 4px 14px` black 14% and the same ring. Dark: `0 4px 14px` black 45% | Hover, focus, and the deck row under the pointer |

The column's white card is `--surface-card` on `--surface-page`, with `--radius-large` and `--space-2` inner padding; no
new token.

Contrast to hold: text and muted text on every tone's `--space-cover` and `--space-wash`; `--text-on-tone` on every solid
tone. The first exploration measured 11.9:1 and 5.8:1 light, 7.4:1 and 4.9:1 dark on the cover, and found orange and pink
at 4.4:1 with white in light mode on its approximate tints; on the theme's real light values (orange `#b35a00`, pink
`#ad3a78`) white reads about 4.8:1 and 5.8:1 by the planner's sum, which passes for the 14 px initial. The check decides;
a theme whose tone fails gets a floor in `check-theme-contrast-allow.json` and a known issue, as now.

### The column surface

**Replaced in part by decision 19:** the white padded card around the Projects area is gone; its contents sit on the rail, and the
Places area differs by background tone and a divider line. The rules on clipping and the slim scrollbar still hold.

- Both states, in and out of a project, draw the project part inside one white padded card (decision 6): the same
  surface, the same `--space-2` inner padding, the same radius.
- No card or row is clipped at the right edge: widths are worked out inside the padding, and a lifted card's shadow
  stays inside the column.
- The column scrolls inside the card with a slim scrollbar (`scrollbar-width: thin` and the WebKit equivalent) placed so
  the right padding is kept (a `scrollbar-gutter: stable` gutter, or padding that allows for it). The builder says on the
  pull request which.

### Not in a project

From top to bottom, inside the column:

1. **Your places:** Today and the destinations the person keeps on, in their own white card, as Model 6 has them.
2. **The Projects heading:** the space word's plural, a link to Home's cards, with the mark "N need you"
   (`otherNeedWords`'s rule) when any project needs the person.
3. **Find** (step 6, in the first build), shown from 30 projects (decision 26): a field, "Find among N", that filters the cards and the deck by name in the
   page. No new route.
4. **Needs you** (decision 24): a label with its count, then big cards only for the projects that need the person or have a
   call live (decision 16), in attention order; with none, count 0 and "Nothing needs you". Each is a big card (decision 22):
   the project's colour as the cover fill (`--space-cover`), its icon faint in the cover, the mark, the name in Fraunces,
   one line ("2 need you · Behind by 4 days", or "Call live"), a count badge, and who is here (a green dot,
   `--status-ok-fill`, and up to three faces).
5. **Everything else**, a label with its count (replaces "Other projects"), then the rest: the first as a medium card, open,
   with its "Seen ..." line (from `visited`), then the others as short stacked rows (decisions 22 and 23). Each is the same
   tone cover with the big faint icon, only shorter; no separate tinted row style and no initial mark.
6. **+ New <space>** after the deck, for anyone who may make one (`mayMakeSpace`); with no projects, an empty card: "No
   <spaces> yet", one line on what a <space> is, and **New <space>**.
7. **You can join**: quiet one-line rows for spaces the person may join (**Join**) or ask to enter (Request access,
   Requested · Withdraw, or Declined, as `askRows` words them).

With no cover cards, the deck follows the heading; with no quiet projects, there is no label and no deck.

### The deck

**Replaced in part (decisions 18, 20 and 22 to 24):** the first of the rest is open at rest, a hovered, focused or tapped row
reveals only itself (the rows that overlap it move down), and the rows are short versions of the one card. Where the text
below says the whole deck spreads, read decision 20; where it says tinted rows or initial marks, read decision 22.
The column surface below is replaced in part by decision 19: no white padded Projects card.

- **At rest (replaced by decisions 22 and 23):** the first of the rest is a medium open card with its "Seen ..." line;
  the others are short rows of the same card, stacked, each overlapping the one above (the 56 px and 24 px figures are the
  builder's to set against the design).
- **Spreading:** the deck spreads (rows 4 px apart, every row showing in full) on hover, on keyboard focus inside it,
  and on one tap on touch. It folds back when the pointer leaves, focus leaves, or the person taps elsewhere. On touch a
  first tap spreads the deck; a tap on a spread row opens that project.
- **Keeping the focus on the chosen card (decision 3):** spreading never slides the row under the pointer or with focus
  away from it. The builder anchors the spread on that row: rows above it move up and rows below it move down, and the
  column's scroll position is adjusted in the same frame so the anchored row's top does not move on screen. Folding back
  anchors the same way.
- **Hover and focus on a row:** `--nav-card-lift` and drawn above its neighbours; no movement of its own.
- **Many projects (decision 15):** the deck is never capped and never says "N more". The column scrolls as one, and Find
  (from 30 projects) narrows it.
- **Reduced motion:** under `prefers-reduced-motion` the deck spreads and folds at once, with no animation; the anchor
  rule still holds.

### In a project

1. **Your places**, as above.
2. **All projects:** a plain row (no card, no colour) with the mark "N need you" when other projects need the person. It
   opens the not-in-a-project view of the column in place (the cover cards and the deck), without leaving the page; a
   second press, Escape, or choosing a project closes it. It is the way to change project from inside one.
3. **The cover card** of the project the page is in: the cover (`--space-cover`, the faint icon, a 34 px mark, the name
   in Fraunces 16 px, free to wrap, its line and who is here), a menu button (a chevron, as a workspace row has; also
   right-click and Shift+F10) holding **Leave <space>**, then the project's workspace rows inside the card.
4. The foot: fold, the plus and Configuration, unchanged.

No deck and no other project's card is drawn in a project.

### Folded (56 px)

- **Not in a project:** the cover cards as marks with their count badges and the green dot; the deck as overlapping
  initials (34 px, overlapping by 6 px) with their badges. Focus or a tap spreads them; names are tooltips (`data-tip`)
  and accessible names.
- **In a project:** All projects as an icon with its mark, then the project's mark in a small card with its workspace
  icons under it.

### The mark

28 px (22 px in a deck row, 34 px on the cover card in a project), `--radius-medium`: the space's picture where it has
one (`hasImage`, as Home draws it), else its first letter (a leading "The " skipped) in Fraunces bold on `--space-tone`
with `--text-on-tone`. Colour is a fill, a cover, a tinted row or a filled mark only: no edge stripe, no coloured border,
no ring (rule 8).

### Keyboard and screen reader (planner's lean, taken as a small choice)

- The column stays one `<nav>` ("Your places and <spaces>"). The cover cards are a `<ul>`, the deck another `<ul>` named
  "Other <spaces>"; each card or row is an `<li>` holding one link to the project, which opens it where the person left
  off (Model 6 decision 4).
- A card's accessible name is its words: "Linden Bakery, 1 needs you, 2 here". Counts, dots and faces are `aria-hidden`.
- The deck is spread by focus, so it needs no toggle button: Tab into it spreads it, Tab out folds it.
- In a project, All projects is a button with `aria-expanded`; the cover card's link carries `aria-current="true"`. Its
  workspace rows are a nested `<ul>` named "<name> workspaces", and the workspace shown keeps `aria-current="page"`.
- Focus order: your places, the Projects heading's link, Find, the cover cards, the deck rows, New, the join rows, then
  the foot. In a project: your places, All projects, the cover card's link, its menu button, its workspace rows, the foot.
  Tab and Shift+Tab; no roving focus.
- On touch, nothing depends on hover: cover cards need no hover, the deck spreads on a tap, and every target is at least
  44 px on a coarse pointer.

### Live order (decision 14)

The cover cards and the deck are in attention order (Today's order) and re-sort as soon as the column learns something
changed (a refresh of Today and presence). A quiet project that comes to need the person moves from the deck to the
cover cards. The move must not cost the person their place:

- **Animate the move.** A card slides to its new place (a short transform, about 200 ms); the others slide aside.
- **Keep the pointer target stable.** While the pointer is over a card or row, or one has keyboard focus, or the deck is
  spread, that card is not moved: the re-sort waits until the pointer leaves or focus moves out, then applies at once.
- **Keep keyboard focus on the same card.** Re-sorting moves the existing elements (keyed by project id), never redraws
  them, so focus and an open menu stay on the same card.
- **Announce little.** A polite live region says one line only for a project that rose to need the person ("Linden
  Bakery needs you"). Nothing is announced for other moves or on first load.
- **Reduced motion.** No animation; the hold rules still apply.

### What the switcher's menu held, and where it goes

| Today, in the switcher's menu | With cards |
|---|---|
| The person's spaces, with status and who is there | Not in a project: the cover cards and the deck. In a project: through All projects |
| The mark "N other need you" | The Projects heading ("N need you") and the All projects row ("N need you") |
| **All <spaces>** | The Projects heading is a link to Home's cards |
| **New <space>** | "+ New <space>" after the deck, or the empty card |
| Spaces the person may join, and asking to enter (`askRows`) | The "You can join" rows, as the menu words them |
| **Leave <space>** | The cover card's menu button in a project |

`openSwitcher`'s callers move onto these; nothing is kept for a page that no longer draws it. `switcherEntries` and
`spaceStatusWords` (pure, in `public/primary-nav.js`) feed the cards.

### What happens to the code

- `public/space-nav.js`: the head (the switcher button, `showChooser`) is replaced by the cover cards and the deck out of
  a project, and by All projects and the cover card in one; `showProject` becomes the Projects heading; `hold` places the
  open project's workspaces inside its cover card. The fold, the foot, the drawer and `app.spaceNav` are unchanged.
- `public/left-column.js`: reads presence as well as Today (for who is here, join and ask rows), splits the list into
  cover cards and deck, and keeps the live order.
- `public/brand.js`: the switcher's menu goes wherever the column is drawn. Whatever still calls it afterwards (the
  phone, step 5) is listed by the builder in the pull request.
- `public/space.js`: the `space-switcher` element goes; `check-nav` and `check-left-column` follow in the same pull
  request.
- **Home's project cards** (`/`, #1915) keep their own piece and take the mark and cover only (`.sdk-space-mark`,
  `--space-cover`), decision 13.
- **Pop-out windows, the OBS view and the conference** are unchanged: a pop-out and the OBS view draw no column; the
  Conference workspace draws the column as any workspace does.

### Shared drawn pieces

Styles in `public/sdk/system.css`: the `space-card` family (`.sdk-space-card` for the cover card, `.sdk-space-mark` for
the mark) and the `space-deck` family (`.sdk-space-deck`, `.sdk-space-deck-row`). Builders in `public/space-card.js`,
their pure parts (the split into cover and deck, the order, the words) exported for the checks. Nothing draws a project
card or deck by hand.

### Configuration's colour choice

**Replaced by "Any colour for a project", "What a person sees"** (decision 7). Built first as eight swatches, then as the shared
picker in its named mode (#2003).

### Phone

The drawer from the top bar's menu button draws the same column (`setDrawer(true)`), full width of the drawer, nothing
folded, every target 44 px. The deck spreads on a tap, as on any touch screen. The app bar and the space bar are
unchanged (plan-phone-app decisions 2 and 6). The phone menu's space entries (`refreshMenuSpaces` in `public/brand.js`)
are replaced by the drawer's cards.

## Reuse check

| Piece | What core has | Which of the three | Why |
|---|---|---|---|
| The column, fold, drawer | `public/space-nav.js`, `public/left-column.js` | (1) use it, changing its head | One nav piece; no second column |
| The card's data | Today's `spaces` rows (`needs`, `here`, `inCall`, `faces`, `visited`), presence, `switcherEntries`, `spaceStatusWords` | (1) use them | No new read |
| The project colour (as built in step 1; for any colour see "Any colour for a project", "Reuse check") | Nothing per space; the eight `--tint-*` and `TONES` | (2) extend core once: `tone` on a space, `spaceTone()` beside `spaceIcon()` | Home, the column and later Today's rows all read it |
| The picture | The space picture route and `paintMono` | (1) use it as the mark | No new upload in the first build |
| The cover card and deck | Nothing; Home's cards are their own | (2) extend core once: `space-card` and `space-deck` in `system.css`, `public/space-card.js` | A fix lands once; Home takes the mark and cover |
| The colour choice | `.sdk-swatch` (Pickers family) | (1) use it | No new picker |
| Leave | `host.menu.show`'s menu (`openHostMenu`) | (1) use it | As the switcher does now |
| Find | Nothing in the column; the list is already in the page | (3) build it in the column | Only the column filters its own list; no route |
| Contrast | `tools/check-theme-contrast.mjs` | (1) extend its pairs | The check already holds tints |

## Left to build, in order

The kind of build is Thomas's to name. Every step that evolves the design updates the Design System pages and
`documentation/designsystem/` in the same pull request (`CLAUDE.md`, 2026-12-21).

1. **The colour on a space** (server-development, size S, Opus: stored data). Built: `tone`, its
   default, the route, `tone` in `MODERATOR_SPACE_FIELDS`, the reads, `tools/check-space-tone.mjs` and its line in
   `package.json`. Stays as it is. No page changes. Built and in review (PR 1952); moderators may set the colour.
2. **The tokens, the shared cover card and deck, the contrast pairs and the Design System entry** (experience-design,
   size M, Sonnet). The six tokens, the `space-card` and `space-deck` families and `public/space-card.js`, the pairs in
   `check-theme-contrast`, and a Design System entry showing every state, light and dark, open and folded, the deck at
   rest and spread, with 1, 3, 12 and 30 projects. Drawn only on the Design System pages, so the product does not change
   yet. Content-manager adds the tokens and the pieces to `design-theme.md`.
3. **The left column in and out of a project** (experience-design, size M to L, Opus: layout). The white padded card;
   cover cards and the deck out of a project; All projects and the cover card in one; the moves in "What the switcher's
   menu held"; the fold; the live order; Home's cards take the mark and cover. `check-nav` and `check-left-column`
   follow.
4. **Configuration's colour choice** (experience-design, size S, Sonnet).
5. **The phone drawer** (experience-design, size S to M, Opus: layout). The column in the drawer; the phone menu's space
   entries go.
6. **Find** (experience-design, size S), in the first build: the field from 30 projects, filtering the cover cards
   and the deck in the page.
7. **A wide cover picture** for the cover cards, later and not in the first build (a new picture beside today's square
   one, its route and its place in Configuration; server-development and experience-design, size M).

## Verify

- Step 1 by `tools/check-space-tone.mjs` (checked by a tool), and `check-environment-export` still green.
- Step 2 by `check-theme-contrast` for every new pair in every built-in theme, and seen live on the Design System page in
  headless Chromium, light and dark.
- Step 3 seen live in headless Chromium at 1920, 1280, 1000 and 641 px, light and dark, with 0, 1, 3, 12 and 30 projects:
  out of a project the cover cards and the deck show; the deck spreads on hover, focus and tap and folds on leave, blur
  and a tap elsewhere; the row under the pointer keeps its place on screen as the deck spreads (its bounding box measured
  before and after); in a project only All projects and the cover card show, with `aria-current`; both states have the
  same padding and nothing is clipped at the right edge; every switcher action is reachable from the keyboard; the fold
  gives the 56 px strip and is remembered; a guest sees no column. Live order: a card rises when a need appears, the card
  under the pointer or focus holds, focus stays on the same card, reduced motion moves it at once. `check-nav` and
  `check-left-column` green.
- Step 4 live: picking a colour changes the cards on the next read; a moderator of the project sees the choice and a
  member does not.
- Step 5 live at 390 px, the deck spreading on a tap.
- Step 6 live with 29 and 30 projects (Find shows at 30).
- Not checkable here: "Call live" and its count, which need a real LiveKit call; "here now" can be seen with two browsers
  signed in as two people. How the deck feels under a real hand on a touch screen, and with thirty real projects, only
  Thomas can tell.

## Any colour for a project (decided 2026-12-23)

The build section for decision 7. Read as code only, against `main` at `e394e35e`; nothing was looked at live. The contrast
figures were worked out with a script over the four built-in themes, both modes, and 216 colours spread over the whole range
(black, white and the pure hues among them). Points marked **lean** are the planner's, taken as small choices so the build is not
held up; Thomas may change any of them.

### What changes from today

| Part | Today | After |
|---|---|---|
| Choosing | A small popover of eight swatches | The full picker: area, Hue, Hex, the eyedropper where the browser has one, the eight quick picks, Recent |
| Stored `tone` | A name, `teal` | A colour, `#00796b` |
| Light and dark | A different value of the tone in each mode | One picked colour; the recipe makes both modes |
| Header fill | The tone at 18% over the card | The same formula, from the picked colour |
| Faint icon | Two recipes: the tone at 32% (cards) and at 26% (Today, Dashboard) | One, `--space-ghost`, made from the header fill |
| You card | Its own recipe: the accent at 14%, its icon at 22% | The same recipe, with the accent as its colour |
| Folded mark | The tone, with an initial in one fixed ink per mode | The picked colour, with a white or near-black initial, whichever reads better |

### What is stored (server)

- **The key stays `tone`; what it holds changes.** `tone` on a space is `#rrggbb`, lower case, six digits, no opacity. The word
  no longer fits perfectly, but `CLAUDE.md` says not to rename stored keys unasked, and every read already carries it.
- **Setting it:** `PATCH /api/spaces/:id` with `{ "tone": "#00796b" }`. Upper-case digits are taken and stored lower case, as
  `cleanColor` in `server/tags.js` does. `{ "tone": null }` clears it.
- **Anything else is 400, "Pick a colour, such as #00796b."** That includes the old names, `""`, three-digit and eight-digit hex,
  a hex without `#`, a number, a list and markup. The Lobby stays 400, "The Lobby has no colour."
- **Who may set it** is unchanged: owners, the admin and that project's moderators (decision 11); others get 403.
- **The eight names already stored are not read.** Loading drops any `tone` that is not a six-digit hex, and the space shows its
  default colour. No migration and no lookup of old names (`CLAUDE.md`: not released).
- **The default colour (lean).** A space with none stored still gets one of the eight quick picks from its id, by the same hash
  and order, now answered as a hex. So a project nobody coloured keeps its hue. Nothing is written until someone picks.
- **Templates and agent-made projects.** A template carries no project colour today, and none is added. A project made from a
  template, or by a set-up agent, gets the default like any other. An agent still cannot set the colour.
- **Reads:** the same as today, always a resolved hex: `GET /api/spaces`, `GET /api/spaces/:id`, the `POST` and `PATCH` answers,
  presence, Today's `spaces` rows and a search group's `space`. The export and import carry a chosen one as stored.

### The eight quick picks

- **They are eight fixed colours, each with its name (lean).** They are the values the eight tones have in light mode when a theme
  sets none (`TONE_FILLS.light` in `public/theme-colour.js`): Gold `#94680a`, Blue `#2a62b0`, Green `#2e7d32`, Teal `#00796b`,
  Purple `#6a3fb0`, Red `#b3372b`, Orange `#b35a00`, Pink `#ad3a78`.
- **Why fixed.** A picked colour is data and looks the same in every theme (plan-colour-picker, decisions 7 and 25). Reading the
  theme's token at the moment of the pick would store a different "Teal" for someone in dark mode than for someone in light.
- **One list.** It lives once in `public/theme-colour.js`, which the server already requires, and is used for the default and for
  the picker. `space.html` loads that file for Configuration.
- **The themes' `--tone-*` and `--tint-*` tokens stay.** Modules, calendars and markers still use them. A theme's own tones just no
  longer change a project's colour.

### The one recipe (`public/sdk/system.css`)

One block, on one selector list (`.sdk-space-card`, `.sdk-space-mark`, `.space-choice`, `.sdk-dash`, `.sdk-dash-card`), replaces
the two blocks and the sixteen `data-tone` rules there now.

| Token | Value | Use |
|---|---|---|
| `--space-tone` | The picked `#rrggbb`, set on the element by the shared helper; with none, the formulas fall back to `--text-muted` | The base of the rest, and the small dots in an insight's list |
| `--space-cover` | `color-mix(in srgb, <tone> 18%, var(--surface-card))`, as today | The header fill: rail cards, Today's cards, the Dashboard's Project card |
| `--space-ghost` | `color-mix(in oklab, var(--space-cover) 82%, var(--text-primary))` in light, 88% in dark | The faint icon, everywhere, as a solid colour |
| `--space-solid`, `--space-ink` | The picked colour as it is, and white or near-black from `readableOn` | The folded mark and its initial |
| `--space-muted` | Muted text at 35% over the primary text (45% today) | The label and the line on a header |

- **The icon can no longer clash.** It is the header's own colour moved a step toward the text colour: darker in light mode,
  lighter in dark. Today a white icon on a near-white header disappears; with this it does not. It will be fainter in light mode
  than now, and a little greyer.
- **`--space-wash` goes.** `design-theme.md` says the card and deck do not use it.
- **You card:** `data-kind="you"` sets `--space-tone: var(--accent-fill)` and drops its own two formulas.
- **Today and the Dashboard:** both draw `createCardHead` (#2002), so they follow with no rule of their own.
- **The rail's own background does not take a project's colour**, today or after: it is one tint from the theme
  (`--space-nav-fill`, decision 28). Only the cards on it do.
- **One helper sets the colour:** `paintSpaceTone(el, hex)` in `public/space-card.js`. It takes only a six-digit hex, sets
  `--space-tone` and the ink, and clears both for anything else. It replaces every `dataset.tone = space.tone` for a project
  (`space-card.js`, `space-dashboard-pieces.js`, `space-dashboard.js`, `space.js`, `space-nav.js`) and the two copies of `TONES`.
  This replaces the older rule "never an inline colour", which cannot hold for a free colour.
- **What `data-tone` still means:** a status (`ok`, `warn`, `danger`, `info`, `neutral`) on chips, badges and pace. Those, and
  `data-tint`, are not touched.

### How the words stay readable

The picked colour is never the ground under the title. Only 18% of it is, over the theme's card, so any colour gives a pale header
in light mode and a deep one in dark. Worst cases found (AA needs 4.5):

| Words | Light | Dark |
|---|---|---|
| Title on the header | 6.77 | 5.96 |
| Label and line on the header, with `--space-muted` at 35% | 4.72 | 4.79 |
| Title where it runs over the faint icon | 4.99 | 4.65 |

- `--space-muted` has to change: at today's 45% the worst case is 4.25.
- The header's small label uses `--text-muted` today, which falls to 3.93 on a white project in the default dark theme, and lower
  in others. It moves to `--space-muted`.
- The line would fall below 4.5 over the icon, so the label and the line stop before it, at every width.
- **The initial on a folded mark** is white or near-black, whichever is better. About 1% of colours leave it between 4.45 and 4.5
  (`#c841a0` is the worst found). Accepted (**lean**): the letter is hidden from a screen reader and the name is the tooltip.
- **Very pale and very dark colours are allowed.** Near-white in light mode gives a header almost the colour of the card, and
  near-black in dark mode one close to it. The name and the icon still read. Nothing is refused or shifted.

### What a person sees

- **Where:** Configuration, Basics for owners and the admin, Layout for a moderator. This is the only field for it; Manage has no
  project colour today and gains none.
- **The field** is the shared colour chip (`host.ui.colorField`, through `window.hostColour.field` on `#setup-tone`) named
  "Colour", with `opacity: false` and the eight as its `palette`. The picker then shows the area, Hue, Hex, the eyedropper, the
  eight in their palette row and Recent. No SDK change is needed for that.
- **The person's own colour grid is not shown here.** A `palette` takes its place (plan-colour-picker, decision 26). Recent is.
- **The preview** beside it (a big card and a medium one) follows live while dragging (`onInput`) and goes back on Escape.
- **Use the default** stays beside the chip. While it waits for Save the chip is empty (`none`) and the preview keeps the last
  saved colour, as today.
- **Saving** sends `tone` only when it changed. A refusal shows the server's sentence beside the field, as now.

### Reuse check

| Piece | What core has | Which of the three | Why |
|---|---|---|---|
| Choosing the colour | The colour picker, `host.ui.colorPicker` and `host.ui.colorField`, with `palette`, `opacity: false`, `none`, `onInput` | (1) use it | It does all of this now |
| The picker's named mode (`named`, `colourNamedCheck`, `colourNamedHex`) | Built for this one field (#2003); no module uses it | Remove it (**lean**) | With its only user gone it is unused code; the product is not released |
| Checking a hex on the server | `cleanColor` in `server/tags.js` is the nearest; it also lets "" mean plain | (2) extend once: share the strict hex part, used by both | Two copies of one rule otherwise |
| The eight colours | `TONES` and `TONE_FILLS` in `public/theme-colour.js`; `TINTS` in `server/tints.js` | (2) extend once: one named list, read by server and page | `TINTS` stays for modules' `color` |
| The header fill | `--space-cover`, written twice | (2) extend once: one block | The two copies are how the recipes drifted |
| The faint icon | Two shares in two places | (2) extend once: `--space-ghost` | The clash comes from this |
| The initial's ink | `readableOn` in the SDK, the same maths as `pickOn` | (1) use it, exposed on `window.hostColour` beside `paintTag` | No third copy of the maths |
| The header itself | `createCardHead`, `drawSpaceCard`, `drawSpaceMark` | (1) use them | Every place already draws these |

### The Design System and the documents

In the same pull request as the step that changes each:

- **Design System pages** (`public/design-system/components-3.js`): the marks, cards, deck, card head and dashboard take hex
  colours. A new specimen shows one header, icon and mark for each of the eight and for pure yellow, pure blue, near-white and
  near-black, in light and dark. The live picker's third field shows a project colour with the eight quick picks, in place of the
  named mode.
- **`design-theme.md`:** "Colour" and its token table under the project cards; "Contrast" with the figures above; the You card's
  sentence and "No new colour tokens" under the Dashboard; "Named colours" in the picker part goes; the `tone-*` row says a project
  no longer follows it.
- **content-manager, after the build:** `api-modules.md` ("A space's colour"), `api-search.md`'s example, `api-module-sdk.md`
  (`named` goes), `architecture-navigation.md` ("The colour"), `userguide-spaces.md` (the eight colours), and the named mode's
  line in `known-issues.md`.

### The checks that change

| Check | Change |
|---|---|
| `check-space-tone` | A hex is stored lower case; the old names and bad shapes are 400 with the new sentence; an old stored name reads as the default; the default is one of the eight hexes |
| `check-today`, `check-access`, `check-request-access` | `check-today` asks for a hex, not a name; the other two read `spaceTone` and should follow without edits |
| `check-setup-tabs` | The colour test: the area and Hex are there, the eight are the palette, a typed hex saves and survives a reload, the default clears it |
| `check-nav` | `setupPatch`'s colour cases use hexes; a bad value is never sent |
| `check-left-column` | Its sample spaces take hexes; the icon's rule is `--space-ghost` |
| `check-theme-contrast` | Header, label, line and title over the icon for the 216 colours in every built-in theme, on the card colour the theme really sets (today it works the card out even where a theme sets one). It also holds a least step between icon and header. It reads the shares from `system.css`, so a changed share is measured |
| `check-colour-picker` | Nothing for the named mode, which has no case; #2007's missing case is no longer needed. Its failures on `main` are separate |
| `check-space-dashboard` | One case: the Project and You heads both use `--space-cover` and `--space-ghost` |
| `check-shared-pieces` | No new entry. If a count falls, lower it with `--update` |

### Left to build, in order

Thomas names the kind of build; a try build is the default. This is a core change. Steps 1 and 2 go in **one pull request**: once
the server answers a hex, today's pages would draw every project grey.

| Step | What | Agent | Model | Size |
|---|---|---|---|---|
| 1 | **The stored value.** The one list of eight, the shared hex check, `spaceTone` answering a hex, the load rule, the `PATCH` rule and its sentence, `check-space-tone`, `check-today` | server-development | Opus (stored data) | S |
| 2 | **The recipe.** The one token block, `--space-ghost`, `--space-muted`, `paintSpaceTone`, the callers moved, the You card, the label and line clear of the icon, the Design System specimens, `design-theme.md`, `check-theme-contrast`, `check-left-column`, `check-space-dashboard`. Configuration's field and preview keep working by the smallest change that sends a hex | experience-design | Opus (one recipe under every project surface) | M |
| 3 | **The field.** The full picker with the eight as quick picks, the live preview, the named mode removed from the SDK and the Design System, `check-setup-tabs`, `check-nav` | experience-design | Sonnet | S |
| 4 | **The documents** listed above | content-manager | Sonnet | S |

Step 3 can join the same pull request if one builder does both.

### Verify

- **By a tool:** the checks above, run by name, not the whole suite.
- **Seen live**, in headless Chromium, in the default theme and Strong Coffee, light and dark, for pure yellow `#ffff00`, pure blue
  `#0000ff`, near-white `#fafafa` and near-black `#0a0a0a`: the rail's big, medium and short cards, the open project's card, the
  folded rail's marks, Home's cards, Today, the Dashboard's Project and You cards, a project in the search dropdown and window, and
  Configuration's preview. Each time the title and line read, the icon shows and is the header's own hue, and only the title and the
  chips (which have their own ground) run over the icon. At 1280 and 390 px.
- **The field live:** pick from the area, type a hex, press a quick pick, choose from Recent, Escape, Use the default; save, reload,
  and see the same colour as a second person. A moderator can and a member cannot.
- **An old name:** start a throwaway server on data holding `"tone": "teal"`; the project shows its default and nothing fails.
- **Not checkable here:** the eyedropper on Thomas's own screen, and whether the colours feel right to him. No step needs a LiveKit
  call, except seeing "Call live" on a coloured card.

### Open questions

None blocks the build; each is built on its lean.

1. **Should the eight quick picks be fixed, or follow the environment's theme?** Lean: fixed. Two things will look different. In the
   default theme's light mode the tones are the studio's muted hues (its Purple is a taupe), so an uncoloured "Purple" project
   becomes a real purple. In dark mode the eight are deeper than today's dark tones, so those headers are quieter (about half to
   two thirds of today's step from the card). Following the theme would keep light mode as it is, but the server would have to
   know the theme on every read, and uncoloured projects would change when the theme does.
2. **Opacity?** Lean: none, as for tags and phases. The recipe already decides how strong the colour is.
3. **Is the readability guarantee right: always pale, never refuse a colour?** Lean: yes. The alternative, nudging a very pale or
   very dark pick until its header stands out, would show a colour the person did not choose.
4. **Where do the eight sit in the picker?** Lean: in the palette row, under the area and Hex, where every picker has its palette. The
   decision note says "at the top of the picker"; moving the row up would change the shared picker for everyone.
5. **Remove the picker's named mode?** Lean: yes, in step 3, since nothing else uses it.

## Pinning a project (decided 2026-12-24)

**Status:** decided and built (#2030 the server half, #2031 the page half; content-manager, 2026-12-25, read as code). The idea is Thomas's (2026-12-23). On 2026-12-24 he answered "Build with the leans", so each
open question took its lean, and those are the decisions below. Drafted by product-planner, read as code only against `main` at
`277f3460`.

**The idea.** A person pins a project, and it stays at the top of their rail whatever the live order (decision 14) says.

### Decided (Thomas, 2026-12-24)

1. **It is built now**, without waiting to see how the new rail does.
2. **Per person.** Each person pins for themselves; an owner cannot pin for everyone. What matters most differs, and an owner's
   pin would override everyone's own order.
3. **At most three pinned projects**, so the group cannot push Needs you out of sight. At three, Pin is shown but off, with
   "Unpin one first."
4. **A Pinned group above Needs you.** With nothing pinned it is not drawn. It keeps the order the person pinned in and does
   not re-sort live, so a pinned project is always in the same spot.
5. **A pin decides place, never size.** A pinned project that needs the person or has a call live is a big card, as in decision
   23; a quiet one is a short row and does not take the medium card.
6. **A pinned project shows once, in Pinned**, also when it needs the person. Needs you and Everything else count only what is
   under them. When only pinned projects need the person, Needs you says "Nothing else needs you".
7. **Pin and Unpin are in the card's "..." menu.** No button of their own on the card.
8. **Today does not follow pins at first.** Today answers what needs the person now. The cost: the rail and Today no longer
   share one order.
9. **Phones show the same group** in the drawer, with the same menu, so the pins are kept on the server.
10. **Stored as `pinnedSpaces`, per person**, an ordered list of space ids on the server. Accounts belong to one environment,
    so a person in two environments has a list in each. No migration: no list means nothing is pinned.

**The word: keep "Pin"** (planner's small choice, on the go-ahead above). "Pin" already means showing a workspace in the bar for
everyone (Configuration, Layout). It stays the word here because it is the one people know for "keep this at the top", and the two
never share a menu or a screen area. To keep them apart: this one is used only on a project's card and its group, and never says
"for everyone"; the workspace pin always does ("Pinned: shown in the bar for everyone"). Neither is reworded.

### What is stored (server)

- `pinnedSpaces: [<space id>, ...]` on the person's record in `server/store.js`, beside `colorRecent`, oldest pin first. Left off
  while empty, and never on an agent. On load, anything that is not a space id, a repeat, and anything past three is dropped.
- `removeSpace` takes a deleted space's id out of every person's list. Deleting the person deletes the list with the record.
- It is in no other person's answer: `publicUser` does not carry it, and an owner cannot read or set it.
- An owner's copy of the environment leaves it out, as it does `visits.json` and a person's last place (personal state). The
  host's backup has it.

### The routes

| Route | Answer |
|---|---|
| `GET /api/me/pinned-spaces` | 200 `{ "pinnedSpaces": ["<id>", ...] }`, `[]` with none. Only spaces the person is in now |
| `PUT /api/me/spaces/:spaceId/pin` (no body) | 200 with the same answer, the space added last. Already pinned: 200, nothing changes. A fourth: 409 "You can pin 3 <spaces>. Unpin one first." |
| `DELETE /api/me/spaces/:spaceId/pin` | 200 with the same answer. Not pinned: 200, nothing changes |

- All three: 401 with no session, 403 for a guest, and not on the agents' list (`server/agent-routes.js`). `Cache-Control: no-store`.
- `PUT` takes only a space the person is in (`requireOwnSpace`, 403 otherwise), never the Lobby or an aside. `DELETE` needs no
  membership, so a pin can always be taken off.
- A space the person has left is not answered. The next `PUT` drops such ids before it counts to three, so a pin nobody can see
  never uses up a place.
- One space per call, not the whole list, so a page left open in another tab cannot undo a pin made since.

### What a person sees

- **Order of the column:** Find (when shown), **Pinned** with its count, **Needs you**, **Everything else**. Find filters all three.
- **In the group:** big cards and short rows in one list, in pin order. The rows are not stacked over each other (there are at most
  three). Hovering or focusing a short row shows it in full, as in the deck. A tap opens it at once, since nothing covers it.
- **Everything else is unchanged:** its first project is still the medium card, chosen from the projects that are not pinned.
- **The "..." menu on every card and row.** Today only the open project's card has one (it holds Leave), so this is new on the
  others: the same button, shown on hover, on keyboard focus and always on touch. Right-click and Shift+F10 open it too, which is
  the only way in when the column is folded. It holds **Pin** or **Unpin**. The open project's card holds that, then **Leave <space>**.
- **On a pick:** the card moves at once, although the pointer is on it. This is the one exception to the hold in "Live order",
  because the person asked for the move. Keyboard focus follows the card's menu button. A polite line says "<name> pinned" or
  "<name> unpinned". If the save fails, the card stays put and the line gives the reason.
- **All projects keeps its count:** "N need you" still counts pinned projects.
- **Folded:** the pinned marks come first, with their badges.
- **Another tab or device** follows when it next refreshes (a load, coming back into view, or someone moving). No live event.

### Which pieces change

| Piece | Change |
|---|---|
| `server/store.js`, `server/index.js`, `server/environment-export.js` | The list, its load rule and `removeSpace`; the three routes; a line saying the owner's copy leaves it out |
| `public/space-card.js` | `splitSpaces(list, pinned)` answers `{ pinned, cover, deck }`; a list that draws big cards and short rows together; an optional menu button on a card |
| `public/space-nav.js` | The Pinned label and list, its place in the order, the hold, Find and the "rose to need you" line; the menu button for every card |
| `public/left-column.js` | Reads the pins in `refresh`, splits by them, and saves a pick. It opens the menu itself, so the Calendar, To-do and Map pages have it too |
| `public/space.js` | The open project's menu gets Pin or Unpin above Leave |
| `public/sdk/system.css`, `public/style.css` | The mixed list. The card's "..." style moves from `style.css` into the shared card |
| `public/design-system/`, `documentation/designsystem/` | The group and the card with its menu, in the same pull request |

`columnSpaces` in `public/primary-nav.js` does not change: search uses its list, and the pins are split out after it.

### Reuse check

| Piece | What core has | Verdict |
|---|---|---|
| Keeping a list per person | `colorGrid` and `colorRecent`: a checked list on the person's record with `GET` and `PUT /api/me/...` | Follow the pattern. A new field, since no list of spaces exists |
| Other per-person state | The column's fold and choice of places are in the browser (`app.spaceNav`, `app.columnPlaces`). The last place is in `server/layouts.js` (`last`) and visits in `server/visits.js`, one entry per space | Not used: the first does not reach a phone, the others hold no order across spaces |
| Is the person in this space | `requireOwnSpace` | Use it |
| Cards, rows, showing one row | `drawSpaceCard`, `drawSpaceDeckRow`, `showDeckRow` | Extend once, for a list holding both |
| The split into groups | `splitSpaces` | Extend once |
| The "..." and its menu | `menuMoreHtml`, `openHostMenu` (a row can be off and carry a hint), the open project's card button | Use the first two; move the button into the shared card |
| The say-it line, the slide, the hold | `space-nav-said`, `paintOrder`, `orderHeld` | Use them |

No module needs any of this, so nothing goes in the SDK's `host.*`.

### The checks

| Check | What it gains |
|---|---|
| `check-pinned-spaces` (new, a real server as `check-colour-grid` does) | Round trip and order; a repeat; the fourth is 409; not in the space, the Lobby and an aside refused; 401, 403 and the agent gate; nobody else's answer carries it; a space left is hidden and frees its place; kept across a restart; a bad stored list is cleaned |
| `check-space-erase` | A deleted space's id is in no one's list |
| `check-environment-export` | The owner's copy has no `pinnedSpaces` |
| `check-route-table` | The three routes, in `tools/route-table.json` |
| `check-left-column` | The split (a pinned project once, pin order, size by need), the counts, "Nothing else needs you", no group with none, the menu's words, Pin off at three. Its rules "no other read" and "the column writes nothing" now allow the pin routes only |
| `check-nav`, `check-system-css` | Follow the moved menu button and styles |

### Left to build, in order

A core change; Thomas names the kind, and a try build is the default.

| Step | What | Agent | Size |
|---|---|---|---|
| 1 | The stored list, the routes and their checks. Nothing shows yet, so it can merge alone | server-development | S |
| 2 | The group, the menu on every card, the phone drawer, the Design System and `check-left-column` | experience-design | M |
| 3 | The user guide, the navigation and API documents, once step 2 lands (not in a try build) | content-manager | S |

### Verify

- **By a tool:** the checks above, by name, not the whole suite.
- **Seen live** in headless Chromium, light and dark, at 1280 and 390 px: pin a quiet project and one that needs you; reach three and
  see Pin off; unpin; reload; the same group in the phone drawer and on the Calendar page; the folded column; the menu by keyboard
  alone; a second person's rail unchanged.
- **Not checkable here:** a big pinned card for a live call needs a LiveKit call. The split's own case covers the rule.

### Open questions

None blocks the build. Not decided, and not to be built: Today following pins (decision 8 says "at first"), and reordering pins by
hand (unpin and pin again moves one to the end).

## Open questions

For a project's colour: five, each with a lean and none blocking, at the end of "Any colour for a project". On the rest of what is
decided: none, except one lean Thomas did not rule on: when nothing needs you, the first of the rest is still the medium card
(decision 23). Thomas answered the three that were open on 2026-12-21 (decisions 15, 16 and 17).
