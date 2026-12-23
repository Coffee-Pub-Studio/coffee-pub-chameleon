# Left Nav Cards Plan

**Audience:** Thomas, who decides how the left column looks. Then server-development (the project colour on a space, its
route and its check), experience-design (the tokens, the shared cover card and deck, the Design System entry, the left
column in and out of a project, Configuration's colour choice, the phone drawer and Find), and content-manager (the
design theme document and the guides, once each step lands).

**Status (content-manager, 2026-12-23, read as code):** Steps 1 to 6 are built and merged (#1952, #1955, #1959, #1960, #1963, #1961); step 7, the wide cover picture, is not built. Changed since by Thomas's decisions below: one card style where the more a project needs you the bigger it is (#1984), the open project's own card at the medium size (#2001), and Configuration's colour choice on the shared colour picker in its named mode (#2003). The faces on Today's cards are open (#2008, #2009). The left column is documented in [architecture-navigation](../architecture/architecture-navigation.md) and [userguide-spaces](../userguides/userguide-spaces.md). The pinning idea (end of this plan) is not decided or built.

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
spread and the separate cover-card and deck styles; that build is in progress. An idea from 2026-12-23, not decided: "Pinning a project", near the end. Drafted by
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
7. **Each project has a colour, one of the eight tones**, shown as a cover fill, a tinted row or a filled initial, never
   as an edge stripe ([design-theme](../designsystem/design-theme.md) rule 8, "no coloured edge").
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

### The stored colour (server, step 1, in review)

- **Field:** `tone` on a space record. One of `gold`, `blue`, `green`, `teal`, `purple`, `red`, `orange`, `pink` (the
  theme's own list, `TONES` in `public/theme-colour.js`). Planner's lean on the name, taken as a small choice: `tone`, not
  `color`, because `color` elsewhere holds a picked `#rrggbb`, and `tone-*` is the theme's word for these eight.
- **No migration:** a space with no `tone` reads as a default worked out from its id: a fixed hash of the id (FNV-1a)
  over the eight in the order above. The same id always gives the same tone. Nothing is written until someone picks one.
- **Who may set it:** owners, the admin and the project's moderators (decision 11). A member is refused.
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
  clears it; a bad value is 400; a moderator of that project may set it and a moderator of another project and a member
  are refused 403; presence and Today carry it, and a space the person may not see gives no row (the existing sight
  rules, unchanged).

### The tokens (`public/sdk/system.css`, `design-theme.md`)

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

In Configuration's details, beside the icon and the picture: **Colour**, a row of eight swatches (the Pickers family's
`.sdk-swatch`, a radio group named "Colour", each named by its tone: "Teal"), the current one chosen, saved with the
details as `tone`. A small preview of the cover card and a deck row beside it. Shown to whoever may set it: owners, the
admin and the project's moderators.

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
| The project colour | Nothing per space; the eight `--tint-*` and `TONES` | (2) extend core once: `tone` on a space, `spaceTone()` beside `spaceIcon()` | Home, the column and later Today's rows all read it |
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

## Pinning a project (idea, 2026-12-23, not decided)

**Status:** nothing here is decided and nothing is built. Thomas is toying with letting a person pin a project to the top of
the rail, bypassing the rules that order it. Everything below the idea is the planner's suggestion, for him to accept, change
or drop. Read as code only.

**The idea.** A person pins a project, and it stays at the top of their rail whatever the live order (decision 14) says.

**The conflict to settle.** The rail has one principle: the more a project needs you, the bigger it is, and size is the only
urgency cue (decisions 21 and 23). A pin that also made a project big would make a big card mean two things.

**Planner's lean: a pin decides place only, never size.**

- Pinned projects form a short **Pinned** group above **Needs you**. With nothing pinned the group is not drawn.
- Size keeps its meaning inside the group: a big card if the project needs the person or a call is live there, else the
  short row. The pin never makes a card big, and a quiet pinned project does not take the medium card.
- The group keeps the order the person pinned in. It does not re-sort live, so a pinned project is always in the same spot.
- It is each person's own, and capped at about three, so the group cannot push Needs you out of sight.
- The control is **Pin** and **Unpin** in the project's "..." menu (decision 29), on its row or card and on the open
  project's card. No new button on the card.

**What it costs.** A third group on a rail that has two, and a big card can then sit in two places. The live order already
raises what needs the person, so a pin mostly helps with a quiet project someone opens often.

**Reuse check, if it goes ahead.** The cards and rows (`public/space-card.js`), the "..." menu (`host.menu.show`'s menu) and
the order (`columnSpaces` in `public/primary-nav.js`) exist: use the first two and extend the third once. No core list of
pinned projects exists. "Pin" is already the word for showing a workspace in the bar for everyone (Configuration, Layout), so
the words must make clear that this pin is only yours.

**Open questions**, each with a lean, none decided:

1. **Should it be built at all?** Lean: use the new rail for a while first, and add it if a project a person wants is often
   hard to reach.
2. **Per person, or per environment (an owner pins for everyone)?** Lean: per person. What matters most differs, and an
   owner's pin would override everyone's own order.
3. **What is the cap?** Lean: three. At the cap, Pin is shown but off, with "Unpin one first."
4. **Does a pinned project that needs you show twice, or only in Pinned?** Lean: only in Pinned, as a big card there. Shown
   twice, the counts stop adding up. **Needs you** would then count only what is under it, and "Nothing needs you" must not
   show while a pinned project does need the person; it could say "Nothing else needs you".
5. **Does Today's project list also honour the pin?** Lean: no at first. Today answers what needs the person now. The cost:
   the rail and Today no longer share one order.
6. **Phones?** Lean: the same group in the drawer, which draws the same column, with Pin in the same menu. This needs the
   pin to be kept on the server, so a phone and a computer agree.
7. **What is stored, and where?** Lean: on the server with the person, per environment, as an ordered list of space ids
   (`pinnedSpaces`), dropped when the space is deleted and not shown while the person may not see it. Not in the browser,
   where the choice of places is kept today (`PLACES_KEY`), and not in `visits.json`, which holds only when someone was
   where. No migration: the product is not released, and no list means nothing is pinned.

## Open questions

On what is decided: none, except one lean Thomas did not rule on: when nothing needs you, the first of the rest is still the medium card
(decision 23). Thomas answered the three that were open on 2026-12-21 (decisions 15, 16 and 17).
