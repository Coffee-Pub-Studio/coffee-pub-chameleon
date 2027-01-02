# Theme and Design Tokens

**Audience:** anyone styling a page, a panel or a module against Coffee Pub Chameleon, who needs the
colors to follow whatever theme the admin has chosen.

Admins can re-theme Chameleon from the Theme tab of the Manage page, including light themes. A theme
changes colors only, never layout. Anything drawn with a fixed color will be unreadable on some
server, so every color must come from the tokens below.

## How a theme reaches a page

Every page links `/theme.css` after `style.css`. The server renders it from the active theme (`server/theme-css.js`)
with both of the theme's sets, the light one under `html[data-theme-mode="light"]` and the dark one under
`html[data-theme-mode="dark"]`, as overrides of the seven base tokens and of each optional token the theme sets. An
untouched server sends only the default theme's light set, so it looks exactly like the defaults in `style.css`.
`public/theme-mode.js` sets `data-theme-mode` from the person's own choice (their account's `themeMode`, or
`app.themeMode` in the browser for a guest), else the environment's default, and swaps it without a reload when
either changes; `branding()`'s `themeMode` and `themeVersion` and the notifications stream's `theme` and `mode`
events tell an open page. A person's own choice is `PATCH /api/me` `{ themeMode: 'light' | 'dark' | null }` (`null` follows the environment's default again; anything else answers 400 "the mode is light or dark, or null to follow the environment's default"), shown as `user.themeMode`. Draw every colour from the tokens and both modes follow. A theme is shared as a `.theme.json` file (`{ format: "theme", formatVersion: 1, name, author?, light, dark }`, each set with the 16 stored keys); the routes are in [architecture-overview](../architecture/architecture-overview.md), "Themes", and the owner's steps in [userguide-themes](../userguides/userguide-themes.md). Because it is an ordinary stylesheet link, the popped-out
call window picks the theme up too, when the page clones its stylesheets into the new window.

## The tokens

The theme editor sets the first seven, and may also set the optional ones in the second group and in "The default theme and the optional roles" below. Every token in the second
group follows the base colors until a theme sets it (**Auto**), so a theme that never touches one keeps
working. The rest are derived with `color-mix`.

| Token | Use |
|---|---|
| `--bg` | page background (labeled Page background in the theme editor) |
| `--bg-section` | section background: panels, popovers, the active tab (labeled Section background in the theme editor) |
| `--border` | outlines and dividers |
| `--text` | body text |
| `--text-dim` | secondary text |
| `--accent` | links, highlights and primary buttons |
| `--on-accent` | text and icons drawn on an `--accent` background |
| `--bg-card` | card background: the small items inside a section, such as member tiles, facts and thumbnails; Auto is `--bg-input` |
| `--header-bg` | header background, drawn as a soft gradient from this color; Auto is `--bg` |
| `--header-text` | header text, the server name, breadcrumb and signed-in name; Auto is `--text` |
| `--nav-brand-bg` | the top bar's branding area (the logo and the environment's name), labeled Branding area background; Auto is `--nav-primary-edge-bg` |
| `--nav-brand-text` | text in the branding area, labeled Branding area text; Auto is `--header-text` |
| `--nav-right-bg` | the top bar's right zone (the light or dark button, the bell and your picture), labeled Right side background; Auto is `--nav-primary-edge-bg` |
| `--nav-right-text` | text in the right zone, labeled Right side text; Auto is `--header-text` |
| `--nav-primary-bg` | the top bar's left zone (Calendar, Map, the home word and where you are, up to the right zone); Auto is `--header-bg`. Not set by a theme |
| `--nav-primary-edge-bg` | the shared Auto of the branding area and the right zone, a whisper darker than the header: `color-mix(in srgb, var(--header-bg) 97%, black)`, opaque so the editor's colour box shows it truthfully. Not set by a theme |
| `--nav-secondary-bg` | the header's second row, in one colour: the status strip in a space; Auto is a 2% black overlay on the header colour. Not set by a theme |
| `--icon` | icons in the page, chat and header; Auto is dim text on the page and a softened header text in the header |
| `--icon-hover` | icon hover; Auto is `--accent` |
| `--primary-hover` | Primary buttons on hover; Auto is a lighter `--accent` |
| `--secondary` | Secondary buttons, and the toolbar buttons in the call; Auto is `--surface` |
| `--secondary-text` | text on Secondary buttons; Auto is `--text` |
| `--secondary-hover` | Secondary buttons on hover; Auto is `--surface-hover` |
| `--bg-input` | inputs |
| `--surface`, `--surface-hover` | raised surfaces and their hover state |
| `--shade` | recessed areas |
| `--ok`, `--danger` | status colors |
| `--on-danger` | the glyph or text on a solid `--danger` or `--ok` button (the call's leave button, dial back in); `#fff`, and the theme editor does not set it |
| `--selected-bg` | the fill of a selected, on, active or current control: 28% of `--accent` over what is behind it, `color-mix(in srgb, var(--accent) 28%, transparent)`. Derived, so it follows a theme's accent |
| `--danger-text`, `--accent-hover` | lightened forms of danger and accent |

## Rules

1. Take every color from these tokens. For a see-through tint use `color-mix`, for example
   `color-mix(in srgb, var(--text) 8%, transparent)`, never `rgba(255, 255, 255, .08)`.
2. Text on an `--accent` background uses `--on-accent`, not white or black.
3. Never assume a dark background. Test every new surface with a dark and a light theme.
4. Scrims and shadows may stay black, because they darken whatever is behind them rather than
   standing in for a theme color.
5. A button is Primary (`--accent` with `--on-accent`) or Secondary (`--secondary` with `--secondary-text`); do not invent a third look. Hover comes from `--primary-hover` and `--secondary-hover`. The square icon button of the bottom row is the action button (see "The action button" below), not a button of its own.
6. A fixed color is acceptable only where it carries a meaning the theme must not change, such as the
   red of a muted badge, and then its text is fixed too so the pair stays readable.
7. Anything drawn on its own, such as a canvas or SVG, reads the tokens with `getComputedStyle` and
   redraws when the theme changes.

8. **A selected, on, active or current state is a fill, never a border.** Show it with `--selected-bg` (and the text colour the control already has), not with an added border, outline or ring. No tab underline, no coloured edge, no inset shadow. See "Selected states" below.

A fixed dark background under theme-colored text is the classic failure: it looks correct on the
default theme and unreadable on a light one.

**The top bar's three areas.** The branding area, the left zone and the right zone each have a background and a text colour; each area sets `--header-text` to its own text token for what is inside it, so names, carets and icons that fall back on the header text follow. Until a theme sets them, the branding area and the right zone are `--nav-primary-edge-bg` with the header text, which is how the bar always looked. In the narrow layout only the branding area keeps its colour. How the bar is built is in [architecture-navigation](../architecture/architecture-navigation.md).

**One top bar, and the page's heading under it.** Every page wears the same top bar, with the same controls in the same places, and nothing of the page's own in it. Manage, Profile and a module's configuration name themselves in a heading on the page, right under the bar: `.page-bar`, on the page's own background with a hairline under it, the name in the page title's type (`.sdk-dash-head-name`), the page's tabs beside it, and **Back to** the space at the right while the page is open over one. Over a space the space's own top bar stays, and the page opens under it. Wider than the narrow layout the heading stays in view as the page scrolls. The Design System page shows it as **Page heading**. The host console keeps its own bar.

## Corner radii

A corner is never written as a number. Every `border-radius` is one of five tokens, defined once on `:root` in `public/style.css` and again in `public/sdk/host.css` for a module's page (the two must match), so a change to a corner is a change to one token.

| Token | Value | Use |
|---|---|---|
| `--radius-min` | 3px | tiny tags, scrollbar thumbs, `kbd`, checkboxes, the ends of bars |
| `--radius-small` | 5px | buttons, inputs, tabs, chips, menu items, the segments of a view switch |
| `--radius-medium` | 7px | cards, menus, popovers, list rows that are boxes |
| `--radius-large` | 11px | panels, windows, dialogs, sheets, the kind list |
| `--radius-round` | 999px | avatars, dots, badges, pills, the call toolbar's buttons; on a square box it is a circle |

Pick the token for the kind of thing, not the size it happens to be. Two shapes follow from this: the call tile's portrait when the camera is off is a circle (it was a rounded square), and the call toolbar's buttons are circles.

`tools/check-radius.mjs` (part of `npm run check`) fails on any `border-radius` that is not `var(--radius-*)`, `0`, `inherit` or `unset`, in every stylesheet and in the inline styles in scripts and pages, and when either file lacks a token. Its allow-list holds two things: the map pin, a teardrop drawn as `50% 50% 50% 4px` in the Maps and Planner stylesheets (a circle with one square corner, which a `999px` radius would round away), and MapLibre's own library files. SVG `rx` and `ry` are not read.

## The segmented switch

A switch of up to twelve choices in a module's toolbar (`.mf-switch`; `host.ui.viewSwitch`). Each choice shows its icon and its word, and only its icon when the row is too narrow for the words; the word stays as the tooltip and the name. When the row is still too narrow, the switch folds its last choices into the toolbar's **More** menu, which lists them under the switch's name; the chosen choice always stays in the row, and the whole switch moves into **More** only when even the chosen choice alone does not fit. A switch is named **Tools** to a screen reader and in **More** unless the module names it (**Whose**, **Show**, **View**, **Layout**). A module may put a switch, or an icon button, at the right end of the row (`zone: 'end'`); see [architecture-module-window](../architecture/architecture-module-window.md). Its selected choice follows "Selected states" below.

In a settings place the same switch is one choice of two to four (`segmentedHtml` and `pickSegment`, `public/settings-place.js`). A person's role in a space is drawn with it everywhere: under their name in Configuration's **People** (`.setup-member-role`, indented past the name, only while they are in the space), as **Role** on their page, and with two choices in **New people join as** and **Join as**. The choices and their words come from `public/space-levels.js`, in that space's own words. An owner and the admin have no switch, and on your own page it is off.

## Selected states

A control that is selected, on, active or current (a layout tab, a view switch, a pressed tool, a chosen day, a checked
option) shows it with a fill: `background: var(--selected-bg)`. It never adds a border, an outline or a ring to say so
(Thomas, 2026-10-14: "I found ANOTHER button border. Stop adding them."). A fill follows the theme's accent on a dark
and a light theme alike.

`tools/check-nav.mjs` enforces it. It reads `public/style.css`, the SDK's styles and every bundled module's styles, and
fails on any rule whose selector names a state (`.on`, `.active`, `.selected`, `.current`, `.today`, `[aria-pressed]`,
`[aria-selected]`, `[aria-current]`, `:checked` and the like) and that declares a border, an outline colour, or an inset
or ring shadow. A border colour that is the same as the rule's own fill does not count, since the fill covers it. These
stay allowed:

- **Focus rings.** `:focus` and `:focus-visible` keep their outline; it is how the keyboard shows where it is.
- **Hover borders.** A border that appears on hover is not a state.
- **Drag targets.** A drop target shows where a thing will land.
- **The phase band for today** (`.phase-band.current`) on the phase timeline. A band is a chart mark, not a control; its
  fill already carries the phase colour, so the ring is the only thing left to say "now".
- **The Maps selected pin** (`.pin.selected .pin-body`). A pin is drawn on a map, not a control; its ring picks it out on
  a busy map.

Anything else that needs an exception is added to the check's list with its reason, and Thomas decides.

**The Calendar's days.** Today and the chosen day are told apart. The chosen day is a solid accent fill with the on-accent text in the dark modes (`--cal-sel-bg`, `--cal-sel-text`) and a lighter fill (32% accent over the field) with the primary text in the light mode, so the brown is not the heaviest thing on the page. On the chosen day an event's chip is mixed toward the opposite of the day's text (`--cal-sel-chip`), so a light-text day gets a darker chip and stays readable in a dark theme. Today wears a 1px inset ring in both (`--cal-today-ring`) over its own fill. The focus ring on the chosen day is a double ring, the text colour outside and the on-fill colour inside, each 3 to 1 or more. A task still to do that is late is not dimmed like a past event: it takes `--text-danger`, which reads 4.5 to 1 on a raised step in the dark modes too.

The Calendar's sizes and shares are tokens in the `calendar` block of `public/sdk/system.css`: `--cal-cell-h` (74px, a cell's least height), `--cal-chip-h` (18px, an event chip), `--cal-hover` and `--cal-press` (10% and 16% of the text colour over a cell), `--cal-today` (14% of the accent), `--cal-tint` (22%, an event's tone over its cell), `--cal-out` (0.55, a day outside the month), `--cal-bar` (3px, the kept bar), `--cal-ph-wash` (16%, a phase's wash) and `--cal-dim` (muted text on a fill). The chosen day is `--cal-sel-bg`, `--cal-sel-bg-hover` and `--cal-sel-text`, and today's ring is `--cal-today-ring`.

## Tints

Eight named colours mark what a message or a module is from: a module's own colour (its manifest's `color`), and gold for the AI. They also mark a **phase**: each phase of a space's timeline wears one, by its place in the template's list. Each has a dark and a light value, tested on both, and a theme may set its own through the `tone-*` roles (see "The default theme and the optional roles" below); the values here are what each is until a theme sets it. On a light page the darker value is used: under the stylesheet's light set (`data-theme-mode="light"`), or the environment's light default when the person has made no choice (`data-mode-shown="light"`, set by `public/theme-mode.js`).

| Token | Dark | Light |
|---|---|---|
| `--tint-gold` | `#d9a93c` | `#94680a` |
| `--tint-blue` | `#6aa6e8` | `#2a62b0` |
| `--tint-green` | `#6fbf73` | `#2e7d32` |
| `--tint-teal` | `#4fbfb2` | `#00796b` |
| `--tint-purple` | `#b18be0` | `#6a3fb0` |
| `--tint-red` | `#e07a6e` | `#b3372b` |
| `--tint-orange` | `#e8964a` | `#b35a00` |
| `--tint-pink` | `#e58ab8` | `#ad3a78` |

**The brand name.** The product's name in the start page's header and in the top bar's lockup is drawn in `--ink-brand`, a theme role (the accent until a theme sets it; Chameleon sets coral). It is for large text only, 24 px and up (a lockup marked `data-size="large"`), never body text. The start page does not read it: it has its own palette (below). `--brand-coral` is removed.

`data-tint="<name>"` on an element sets `--tint` to that token. A tint colours an icon and a thin edge only (a message's portrait and its icon, a module's icon in its titlebar and the Layout menu); text and backgrounds keep their usual tokens. The tokens are in `public/style.css` and in `/sdk/host.css`, so a module's page has them too.

**Phase colours.** Each phase has its own colour, `color`, a `#rrggbb` the owner sets on the template's Phases page with the colour picker ([plan-colour-picker](../plans/plan-colour-picker.md), decision 32). A space with its own phases sets them in Configuration, Phases, with the same picker: the editor of a set is one shared piece, `phaseSetEditor()` in `public/phase-set.js` (`.sdk-phase-set`, on the Design System page's Journey entry; both template editors draw a template's set with it too; [plan-space-phases](../plans/plan-space-phases.md), step 4). A phase added there starts in the first of the eight no other phase wears. A phase with none takes the colour its place in the template's list gives, in this order: blue, green, teal, purple, orange, pink, yellow, red, and round again after the eighth (`Phases.colorOf()` and `COLORS` in `public/phases.js`). The same phase has the same colour in the status strip, the timeline sheet, Configuration's phase rows, Budget's chart (each band's `color`) and a module that draws `host.util.phaseTimeline()`'s bands (each band's `color` is the colour). A phase's colour is a fill and a dot, never a coloured border (Thomas, 2026-10-14: "no colored borders"): a band is a wash of `var(--tint)` mixed into transparent (`color-mix(in srgb, var(--tint) 22%, transparent)` ahead of today, 12% behind it, and 34% for the phase now, with 14% more over the days gone or the work done) inside a neutral `--edge-hairline` edge. The phase now keeps its own colour, never the theme's highlight (Thomas): it is marked by that stronger mix, bold words and the line at today, in the text colour. For that fill the colour is held between two lightnesses (`oklch(from var(--tint) clamp(0.45, l, 0.78) c h)`, hue and chroma kept), so the words read at 4.5:1 or more with any picked colour in light and dark; the dot beside the phase chip is solid `var(--tint)`; and the timeline sheet's band takes the same washes. The colour never carries the meaning alone: every band is named, and today's band says "now".

## A project's card and deck

The shared pieces for showing the projects a person belongs to (`public/space-card.js`, styles in the `spacecard` block of `public/sdk/system.css`, drawn on the Design System page "A space's card and deck"). The left column draws its projects with them ([architecture-navigation](../architecture/architecture-navigation.md), "The left column's projects"), and Home's project cards use the same mark and cover; this section describes the pieces, not the column. Nothing draws one by hand: call `drawSpaces`, `drawSpacePins`, `drawSpaceCovers`, `drawSpaceCard`, `drawSpaceDeck` or `drawSpaceMark`.

**The data.** A project is plain data: `id`, `name`, `tone`, `mark` (a picture URL, else a letter), `icon` (a Font Awesome name), `line` (the words under the name), `needs` (how many things need the person), `count` (the badge, `needs` by default), `here` and `faces` (who is there now: `[{ key, name }]`, up to five, drawn by the shared face stack `createFaceStack` in `public/space-people.js`, the same one Today's card head uses: the person's portrait (`profilePortraitUrl`, or the `portraitUrl(key)` option) when they have one, else their first letter, the same 20px face and ring; the name on hover; then "+N" for the rest), `inCall` and `href`. `splitSpaces` puts a project among the big cards when it needs the person or a call is live there; every other project goes to the deck. The order given is kept.

**One rule.** The more a project needs you, the bigger it is (Thomas, 2026-12-22). Every project is the same card: white, with its colour as a cover inset 4px in it (small corners, `--radius-medium`), its icon as a large faint picture bleeding off the cover's right edge (`--space-ghost`), and its name over that. Size is the only sign of urgency; there is no second card style and no small corner icon.

| Size | Which project | Cover | What it shows |
|---|---|---|---|
| Big | It needs the person, or has a call live | 64px, name 16px, picture 62px | The count at the cover's top left, and the line (**1 needs you**, then the words) |
| Medium | The first of the rest; any of the rest while it is reached for | 48px, name 15px, picture 48px | The line ("Seen yesterday"); no count |
| Short | The others | 36px (44px in all), name 14px at the cover's top, picture 44px | No line; a green dot and how many are here, after the name |

A card with no words and no one here has no line. On a big or medium card, who is here shows on the line as a green dot and up to five initials, then "+N" for the rest (the same five Today's card head draws). The mark is drawn only in the folded column.

**The open project's card** in the left column is the same card at its medium size (a 48px cover, the same white frame and inset cover as every cover card, the name in the display face), with no count and no line, then its workspaces. Its menu holds **Pin** or **Unpin**, then **Leave**. The name read aloud is built from the parts, for example "Linden Bakery, 1 needs you, 2 here"; the count, dot and faces are hidden from a screen reader so nothing is said twice.

**A card's menu.** Every card and row in the left column has a "…" (`drawSpaceCardMenu`, `.sdk-space-card-menu`; a card drawn with the `onMenu` option) at the cover's foot on the right, under the picture: a 24px white square with small corners, shown while the pointer or the keyboard is on the card or the button and while its menu is open, and always on a touch screen, where its target is 44px round the same square. On a short row it is on the name's line. The name keeps clear of it. A right-click and Shift+F10 on the card open the menu too, which is the way in when the column is folded and the button is not drawn. The menu is the page's shared one (`openHostMenu`) and holds **Pin** or **Unpin**; with three pinned, **Pin** is off with the hint "Unpin one first."

**Pinned.** The projects a person pins, up to three, are one list over the others (`drawSpacePins`, `.sdk-space-covers.sdk-space-pins`), in the order pinned. A pin decides the place, never the size: a pinned project that needs the person or has a call live is a big card, and a quiet one a short row (`.is-pinned`), the first too. The rows are 8px apart, none over another. The one reached for with the pointer or the keyboard shows in full, as in the deck, and on touch the first tap opens the project. A pinned project is in no other group (`splitSpaces(list, pinned)`).

**The mark.** The project's picture, else its first letter (a leading "The " skipped) in the display font, bold, on its colour. Sizes: 22px (`-sm`, a deck row in the folded column), 28px and 34px (`-lg`, and a big card in the folded column).

**The deck.** Every other project, in the order given: the first is medium, the others are short rows, each over the foot of the one above it by 8px.

**Showing a row.** The row under the pointer, the row with keyboard focus, or a row tapped once on touch becomes medium (`.is-shown`, `showDeckRow`), one row at a time besides the first. It grows from its top, and the rows after it move down by as much and stop 8px under it; the rows above it do not move and the other rows stay short. Everything that moves takes one time and curve (`--deck-t`), so the row reached for stays under the pointer. On touch the next tap on a shown row opens the project. The deck stacks again when the pointer leaves, focus leaves, on Escape, or when the person taps elsewhere. With reduced motion the rows move at once with no slide.

**Folded.** In the 56px column a card is its mark alone, the one place the initial shows: 34px for a big card, 22px and overlapping for the deck. The count becomes a badge on the mark and "someone is here" a green dot; the project's name shows as a tooltip. The ring that parts a mark from what is under it takes `--space-ring` (the card colour unless the place sets it; the left column's projects area sets the rail's fill). On touch the folded targets are at least 44px.

**In the left column.** The whole rail is one slightly tinted fill (`--space-nav-fill`: the wash ink at 14% over the page colour), with no hairline between its areas and one rule on its right edge. At the top one white card (`--surface-card`, `--nav-card-shadow`) holds your places (Today first), a divider, then **All projects** with its "N need you" mark, last. All projects stays in that place in and out of a project. Out of a project it is the selected row, and Today is not. **Pinned**, with its count, is over what the person pinned, first, and is not drawn with none. Two labels are always shown, each with its count: **Needs you** over the big cards and **Everything else** over the deck. When nothing needs the person, **Needs you** keeps its label with 0 and a muted line, **Nothing needs you**, or **Nothing else needs you** when a pinned project does. The projects' cards and the deck sit straight on the same fill under it, and the foot is a white card at the bottom. The phone drawer and the folded rail take the same fill. A workspace row's menu is a "…" at the row's end, shown while the pointer or the keyboard is on the row and always on a touch screen; it keeps its place when not shown.

**Keyboard and screen reader.** Each cover and row is one link with the name above as its label. The lists are named by the `label` option ("Pinned" for the pinned list, "Needs you" for the big cards, "Everything else" for the deck). The focus ring is `--focus-ring`, inside the link.

**A temporary card.** A conversation (an aside) is drawn as a big card with `temporary: true` (`.is-temporary`): a lock for its icon, one quiet colour of its own made in the `spacecard` block (45% `--tint-blue` in `--text-muted`), no count, and the line "Temporary. Gone when you both leave.". While the person is Away on its call the line starts with a small moon and **Away** (`leadIcon`, `lead`).

**Colour.** A project's colour is any colour, `#rrggbb` with no opacity, picked in Configuration (Thomas, 2026-12-23). It is set on the card or mark by one helper, `paintSpaceTone(el, hex)` in `public/space-card.js`, and nowhere else; it takes only a six-digit hex and clears itself for anything else. One recipe, in the `spacecard` block of `public/sdk/system.css`, makes the rest, for every place that draws a project: the left column, Today, the Dashboard and Configuration's preview. Colour is a cover or a filled mark, never a coloured edge, border or ring (rule 8). A project with no colour is neutral.

| Token | Dark | Light | For |
|---|---|---|---|
| `--space-muted` | muted text 35% over the primary text | the same formula | The label and the line on a header, and a card's second line: strong enough to read on a header of any colour |
| `--nav-card-shadow` | 1px 3px, black at 35% | 1px 3px, black at 10%, with a hairline ring at 60% | A card at rest |
| `--nav-card-lift` | 4px 14px, black at 45% | 4px 14px, black at 14%, with a hairline ring at 60% | Hover, focus, and the deck row under the pointer |
| `--space-tone` | the picked colour | the same colour | The base of the rest, and the small dots in an insight's list |
| `--space-cover` | `--space-tone` at 18% over `--surface-card` (muted text's 18% with no colour) | the same | The header: a card's cover, and the card head |
| `--space-ghost` | `--space-cover` at 88% mixed in oklab with the primary text | at 82% | The faint icon on the header, everywhere, as a solid colour: the header's own hue, a step lighter in dark and darker in light, so it never clashes and never disappears |
| `--space-solid`, `--space-ink` | the picked colour as it is; white or near-black | the same | The folded mark and its initial, whichever ink reads better (`host.util.readableOn`) |

`--space-muted`, `--space-ghost-share` (the 88% and the 82%) and the two shadows are on `:root`, with the light values set under the light mode. `--space-tone` and `--space-ink` are set on the card, the mark or the Dashboard by `paintSpaceTone`; `--space-cover` and `--space-ghost` are made on each card, so they resolve against that card's own colour. The You card has no recipe of its own: it sets `--space-tone` to the accent. The picked colour is the same in light and dark and in every theme; the recipe makes both modes from it.

**The quick picks and the default.** The picker's palette row for a project shows the theme's own eight tones as they are at that moment (`themeTones()` in `public/space-card.js`, the `--tint-*` values, in the light or dark showing). A pick is kept as its colour, so a project someone coloured does not change when the theme does. A project nobody coloured follows the theme: the server gives it one of the same eight by its id, read from the environment's theme in the mode the environment opens in.

**Contrast.** The picked colour is never the ground under words, only 18% of it is, so nothing a person picks is refused or changed. `tools/check-theme-contrast.mjs` measures 216 colours over the whole range (black, white and the pure hues among them), the theme's eight tones and the accent, in the four built-in themes, light and dark, with the shares read from `system.css`. The worst found: the name on a header 6.77 light and 5.96 dark; the label and the line 4.72 and 4.79; the name where it runs over the faint icon 4.99 and 4.65 (each needs 4.5). The label and the line of a card head stop before the icon. The icon is held to at least 1.2 to 1 off its header (1.36 and 1.28 at worst). The initial on a mark is held to 4.45: about 1 colour in 100 falls a hair under 4.5, and the letter is hidden from a screen reader, with the name as its tooltip. Near-white in light mode, and near-black in dark, give a header close to the card's own colour; its name and icon still read.

## The map

The Maps module draws the map from the theme's tokens, so a light theme gives a light map and a dark theme a dark one. The tokens are in `public/sdk/system.css`, and the module reads them to build its style (`modules/maps/src/maps-lib-d-style.js`). They follow the SDK's own names (`--text-primary`, `--surface-panel` and the tints), not the older `--bg` and `--text` of the table above.

| Token | Use |
|---|---|
| `--map-land` | the land: dark, a hair off the panel (4% of the text colour over `--surface-panel`); light, the panel itself |
| `--map-water` | water: the blue tint, 72% over the page (dark, so it keeps a hue of its own against a navy land on every dark theme) or 38% over the panel (light) |
| `--map-park`, `--map-wood` | parks and woods: the green tint over the land, 16% and 9% |
| `--map-road-minor`, `--map-road-medium`, `--map-road-major` | roads, one ladder of the text colour over the land. Dark 20%, 30% and 42%; light 27%, 39% and 50% |
| `--map-building` | buildings: 10% (dark) or 12% (light) of the text colour over the land |
| `--map-label` | small place names: the text colour 40% over muted text |
| `--map-boundary` | borders between countries and regions: muted text |

**The guard.** A theme may set any of these badly, or have colours that put two of them together. So the Maps style moves every colour, last, until it holds a minimum against the land (`MAP_MIN` in `maps-lib-d-style.js`; the ratio is WCAG's, lighter plus 0.05 over darker plus 0.05). A colour that already holds is not touched.

| Part | Minimum against the land |
|---|---|
| Place names | 4.5 to 1 (3 to 1 on water, where the halo is thin) |
| Roads | minor 1.7, medium 2.3, major 3, and each class at least 1.1 times stronger than the one below |
| Water | 1.5, and a blue of its own: a visible distance in hue from the land, whatever the land's tint |
| Parks, woods, buildings | 1.15, 1.06 and 1.15 |
| Boundary line | 2, as drawn |

`tools/check-maps.mjs` holds every shipped theme to these. `tools/check-maps-live.mjs` checks the Maps and Places pair in a browser and says SKIPPED when there is no Chromium.

**The pin.** A pin's body has a thin ring (`--pin-ring`, the text colour 60% over the panel) so it reads on any land. The selected pin's wider ring is an allowed exception to the rule on selected states below. At low zoom only the selected pin and the one under the pointer or focus show their names.

## Layout tokens of the bars

Sizes and type that are not colours; no theme sets them, and they live in `:root` in `public/style.css`.

| Token | Use |
|---|---|
| `--status-strip-h` | the space's status strip, the header's second row wider than the narrow layout: 57px (`public/style.css`). The strip is one fixed line, so its words arriving never change the header's height |
| `--status-strip-slim-h` | the same strip in the narrow layout, a slim line of the header under the top row: 28px |
| `--mf-status-h` | the status bar at the foot of a module's window (`host.status.set`): 24px. It is not the status strip. The module frame's other sizes are below |
| `--nav-font-size` | the size of the nav text: 13px |
| `--nav-font-weight` | the weight of the nav text: 600 |
| `--nav-letter-spacing` | the nav text's letter spacing: `normal` |
| `--nav-line-height` | the nav text's line height: `normal` |

**The nav text.** One type for every word in the top bar and the status strip (Thomas, 2026-10-14: "the correct one is the Workspace, Calendar, etc."). The layout tabs and links (`.core-link`) are the reference, and every other element in the bars that carries words wears the class `.nav-text` (the space switcher, Who is here, your name, **Join the call**, the phase chip, a band's name, a labelled button the registry draws). `.nav-text` and `.core-link` read the four tokens above, with the page's own font family, and take the bar's link colour at rest (`--icon`, else the header text softened); what is current, such as the tab shown, the phase chip and today's band, says `--header-text` in its own rule. `.btn.nav-text` outweighs the button's own type and keeps the button's colours. No element restates a size or weight of its own. The exceptions are the environment's name (the wordmark, larger), the "days to <phase>" caption under the countdown (a small caption) and the narrow layout's menu rows and tab bar. The class is for the app's own bars, not for a module.

## The module frame

Every module window is one frame, `createModuleFrame` (`public/module-frame.js`), in four levels top down: the title bar, the toolbar (one row), the content and the status bar. Its styles are the moduleframe block of `public/sdk/system.css` (classes `mf-*`); no module draws or styles them. Every size and surface is a token at the top of the block, so changing one changes every window. The pieces live on the **Prototype** page of the design system pages ([architecture-module-window](../architecture/architecture-module-window.md) says how the host draws them).

| Token | Use |
|---|---|
| `--mf-title-h` | the title bar: 36px |
| `--mf-band-h` | the toolbar: 40px |
| `--mf-status-h` | the status bar: 24px |
| `--mf-ctl-h` | a control in the toolbar or title bar (a button, the switch, the search, a tab): 28px; 44px on a phone (see "Taps on a phone") |
| `--mf-chip-h` | the Filters button and a chip: 24px |
| `--mf-inset` | the toolbar's sides and the content's padding: 12px |
| `--mf-search-w`, `--mf-search-min` | the search field's width, 220px, and the least it gives way to before it folds to a magnifier, 120px |

On a touch screen (`@media (pointer: coarse)`, not a width) `--field-font` is 16px and the search field (`.mf-search-input`) is 16px, so iOS does not zoom when one is focused. A title bar with no actions hides its empty tools group (`.mf-titlebar-tools`), so its title ends 4px from the edge.

The title bar and the status bar are the same, darker surface (`--mf-surface-title`, the panel colour mixed 70% with black); the toolbar is a step lighter than the panel and the content is the panel colour. An object's row in the content is a gentle tint of the theme's accent (`--mf-surface-row`, a little more on hover): a hint, not a card. A count anywhere in the frame (the Filters button, a tab, a menu entry) is the one shared `.sdk-badge`, and it shows the real number. The badge is a circle for one digit and a small rounded corner for two or more (a CSS `clip-path`). A chip (`.mf-chip`) takes its corners from `--radius-small`. The status bar is words with a dot between, never pills. A filter is not shown as a row of chips: the toolbar has one Filters button, and its menu holds the groups and **Clear filters**.

`node tools/check-surface-steps.mjs` measures it: neighbouring surfaces differ by at least deltaE 2.0 in every theme and mode, and the status bar equals the title bar. A theme below the minimum is named in the check's known list, never fixed by lowering the minimum.

## The banded card

The card a module draws for an object (the shared banded card, `.sdk-card-banded` in `public/sdk/system.css`) has a band at the top and a body under it.

- **The stacked head.** The band holds the kind label above the title. The title is 16px bold and wraps; it is never cut. The kind label is 11px, capitals, bold, in the kind's colour (`--tint`), and never cut. A plain head, with no icon and no kind label, keeps the 30px band for one line and gets 4px of padding above and below when the title wraps.
- **The icon is a solid circle** (`.sdk-card-icon`), not a tinted tile. The disc is the kind's colour at a fixed lightness, and the icon on it takes the page colour (`--surface-page`), dark in a dark theme and light in a light one. It is 36px in a banded head and 28px in a row (`.sdk-row`), set by `--card-icon`. Two tokens keep the contrast at 4.5:1: `--card-disc-l` for the disc (0.74 in dark mode, 0.5 in light) and `--card-kind-l` for the kind label (0.88 in dark mode, 0.38 in light). With no `--tint` the circle is neutral (`--text-muted`).
- **Narrow cards.** The banded head is an inline-size container. Below 300px it puts the icon above the text, then the kind label, then the title, for every module, so the title keeps the card's whole width.
- **Bars on a phone.** On a phone (the top page 640px wide or narrower), the shared title-bar and toolbar buttons, the view switch and the toolbar search are drawn 44px (the folded search's **Close search** back arrow and its **Clear** cross too), not only given a 44px hit area: the title bar is 52px, the toolbar 56px and the switch track 50px. `public/theme-head.js` sets `<html data-phone>` from the top page's width, so a page inside a frame follows the top page, and `system.css` sizes the bars from it. Desktop sizes are unchanged. A page that does not load `theme-head.js` (the design-system prototype pages, `keyed.html`) keeps the desktop sizes.
- **Taps on a phone.** A small button or icon button keeps its look and gets a 44px hit area: `::after` grows the area past the box by `--btn-hit`, which counts the 1px border (`(--btn-h-small - 2px - 44px) / 2`). A module narrower than 720px does the same for its own controls (the Planner, see [architecture-modules](../architecture/architecture-modules.md)). On a phone, a switch (`input.sdk-switch`), the paste button on an image slot (`.slot-paste`) and a chip in the status strip (`.sdk-strip-chip`) keep their look and get a centred `::after` hit area of `--mf-hit` (44px); the layout, Configuration and subpage tabs (`.sdk-tabs-small`, `.tb-tabs`, `.layout-tabs`, `.setup-tabs`) grow their hit area by 8px above and below. `tools/check-phone-targets.mjs` (in `npm run check`) measures these in headless Chromium at 375px with a touch screen and fails a control under 44px by its box or its `::after`, or the brand link clipped by the left edge; with no Chromium it says SKIPPED and exits 0. Read from code and the check's header; the check was not rerun for this document.

The banded card's kind label and disc follow the light values (`--card-kind-l` 0.38, `--card-disc-l` 0.5) whenever the page is shown in light: under the stylesheet's light set (`data-theme-mode="light"`) and also when the environment's default is Light and the person has made no choice (`data-mode-shown="light"`). Before this the second case kept the dark values, and the kind labels were hard to read on a light card. `tools/check-light-default.mjs` checks it in a browser.

## Home's space cards and the thin track

A space on Home is one shared card, `.space-choice` with `.sdk-card-home` (`public/space.html`, the `space-choice` template; its layout is in `public/style.css`), so it takes the card's surface, padding, hover and focus ring from `public/sdk/system.css`, "Cards". The cards sit in an even grid (`layoutCards` in `public/space.js`): three columns at 960px of the list's width and above, two from 600px, one below, each column two tracks so a short last row shares the width and no card is alone on a row; the first card that needs the person (`data-size="large"`) spans two columns only where that fills the rows, and a quiet card, a card for a space the person may only join or ask for, an aside and the dashed **Add <space>** card each take the whole width, one line. A project's card (one the person may enter, `.space-choice-door`) is white with no border or padding of its own, and holds, top to bottom: the shared card head (`createCardHead`, below), the same as its Project card on its Dashboard; one sentence, "2 need you · 1 late" (what is late in the danger colour, led by the lateness line) or "Nothing needs you here", with the quiet **Dashboard** link at its end; the description; the phase words with the pace as `.sdk-pace` (an arrow down for behind or late, up for ahead, then the words); the thin track with "Phase N of M" under it; the Budget bar (`.sdk-progress-sm`, with its words, its age when older than a day, and the danger fill when the value says "over"); who is in it and the last visit; the foot, "N new since <day>"; and last, under a hairline, the module buttons (the shared door, `btn btn-small sdk-door`, a count in an `.sdk-badge`, at most four then a quiet **More**). Its one link is an empty `.sdk-open` over the whole card. The tone fills the head only, never the card. A card for a space the person may only ask to enter keeps the description line, `Request access` and the state, and has no track, buttons or faces. Nothing is drawn that the read does not carry: no sample figures, no "asked", "holds up" or "who has the ball". At 640px and below the cards are one column and the module buttons are 44px high.

A person on the Members page is one shared card, `.sdk-card-member` in a `.sdk-member-grid`, drawn by `drawMemberCard` (`public/member-card.js`). Online shows as a dot on the portrait, `.sdk-avatar-dot`: filled with `--status-ok-mark` for online or in a call, a ring in `--accent-fill` for away. `makePortrait` (`public/space-people.js`) draws it from its `online` option, and the state is always said in words beside it.

**Marks, pace and the part over the target** are shared pieces in `public/sdk/system.css` (the progress family), with entries in the Design System's Progress and meters. `.sdk-mark` is one small shape for each kind of thing, the same on every page, set with `data-kind`: `event` a circle, `due` a square, `late` a triangle in the danger fill, `decision` a diamond, `safe` a hollow ring in the OK colour (safe to leave) and `look` a ring with a dot in the warn colour (needs a look). The shape says the kind, so the colour is never the only cue; a mark is never alone (words beside it and the mark `aria-hidden`, or its own `role="img"` and `aria-label`, or a `.visually-hidden` word after it). `--mk` sets its size (10px, 12px beside a heading). `.sdk-pace` is an arrow (`.sdk-pace-arrow`, hidden from a screen reader) and its words (`.sdk-pace-words`): `data-dir="down"` is behind (the warn colour), `"up"` is ahead (the OK colour), none is on pace; `data-tone` (`danger`, `warn`, `ok`) sets the colour when the status says otherwise, as late is danger. `.sdk-progress-over` is the part of a bar past its target: inside a `.sdk-progress` it runs from `--at` to the end in a danger hatch, so the shape and not only the colour says "over"; `.sdk-progress.over` stays for a bar that does not know where its target sits. The lateness line, `.sdk-lateline`, is a row of the `late` mark, one for each day late up to a week (`LATE_WEEK` in `public/today.js`); past a week it holds one mark and the words beside it give the number ("84 days late"). It is a picture (`aria-hidden`) and always has its words next to it. Home's status labels use the late mark in place of a Font Awesome triangle; the clock and the check stay.

**The week strip** (`#today-week`, `public/today.js`) is a **Late** column first when something is overdue (the oldest first, three shown, then "+N more"), then seven columns, today first ("Today", then "Sat 19"), three entries a day then "+N more", each entry a `.sdk-mark` for its kind (event, due, decision) with its time, title and space; the key above it names only the kinds present. At 900px and below it is one list and days with nothing are not drawn; on a phone an entry is 44px high. It is not drawn when nothing is late and the whole week holds nothing.

**The thin track** is `.sdk-journey[data-thin]` (`public/sdk/system.css`, "the thin track"): the phone's 2px line, wanted anywhere and at any width. It is the status strip's track (the Journey bar family) with the names, dates and gaps left off: each phase's band is a 2px line (`--jr-line`) in its own tint at 55% (28% once past), the phase being lived is the strong one (its own tint, solid) and a 7px dot (`--jr-dot`) stands at today. It is not a stop for the keyboard and is hidden from a screen reader; the card's link says the phase.

**A segment's least width** (`journeyLayout`) is room for its name and dates when every phase can have that, else for its whole name with its icon, else for its whole name alone (the icon is left off), so a long phase's days never cut another's name while all the names fit. Only a track too narrow for all the names cuts them.

**A joined list in a card** (`.sdk-list[data-joined]` run to the card's sides, Today's Then) is clipped to the card's rounded corners. `data-wrap` on the list reads each row's title and second line whole. Then sets it with one or two rows (a third would make it the taller of the two cards); at 900px and below, where the cards are stacked, every Then row is read whole.

**`journeyBands`** (`public/journey-layout.js`, beside `journeyLayout`) is the one drawing of a laid-out track, for the status strip and for Home's cards: `journeyBands(doc, segments, lay, { focus })` returns one `.sdk-band` or `.sdk-gap` element for each segment, with its state, its phase's colour as `--tint`, its name and dates as the layout says they fit, the work's fill and the line at today. `focus: false` leaves the bands out of the keyboard and out of the accessibility tree, as the cards need. A fix to how a track is drawn goes there once. Home lays each card's track out at its own width with a least of 6px per segment and 3px per gap, and again when the list's width changes.

## The Dashboard

A project's landing page ([plan-project-dashboard](../plans/plan-project-dashboard.md), arrangement 3). Its pieces are in the `dashboard` block of `public/sdk/system.css` and are drawn by `public/space-dashboard-pieces.js` from the read as it comes (`GET /api/spaces/:id/dashboard`), with the space's name, tone, icon and space word. The Design System page shows it under Layout, "The Dashboard", with live pages for a software project, a travel project, a new project and the phone. Nothing draws a part by hand.

**The page** (`.sdk-dash`) is the head, then three zones. The head is the name, one status line (the phase, the pace, who is here, a live call), **Join** while a call is live and **Continue in <workspace>**. Zone 1, the glance: three insight cards in a row, then the **You** card and the **Project** card side by side (5 to 7). Zone 2, the wider picture: Coming up, Who is on what, Budget, Needs attention and Story, as shared cards in a grid that wraps. Zone 3, everything else: All modules as doors (the whole row), then files. A part with nothing to say is not drawn, except Coming up and the empty lines below. The page is as wide as the canvas, not the window, so it steps by container queries: under 900px the You and Project cards are one above the other; under 700px the insights are a stack of three short cards with the large line beside its words, and Join and Continue take the full width at 44px.

**On a phone** (and in any container under 700px): in an insight the unit sits under the large line, which is at least 88px wide so the words beside it start at one line down the stack, and a quiet answer (`data-empty`) is its line with the sentence under it. A row's title takes a second line before it is cut. A long workspace name puts Continue on its own row and then wraps. The week is 48px tall, and only its letters' height with nothing finished. Each fold is a slim 52px row that is a press all over. On any touch screen a door keeps its 30px look with its 44px hit area, and the doors stand 16px apart so no hit area lies over another; links in an insight's list are 44px each. While the Dashboard shows, no tab of the phone's tab bar is current, because the tabs are views of the canvas; pressing one leaves the Dashboard for that view, and the drawer's Dashboard row brings it back. The side insets of the screen are kept clear. `tools/check-phone-targets.mjs` measures this at 360, 390 and 430.

**An insight** (`.sdk-insight`) is a small card on `--surface-card` with `--nav-card-shadow`: a title with its icon in a round chip, one large line in the display font (a number or a name, with a short unit beside it), one sentence, up to three short lines (each a link when it opens something) and, for Where it stands, the pace as `.sdk-pace`. `data-empty` draws the large line quiet. The three are **Where it stands** (the phase, "phase 3 of 5", the work split, the countdown to the main phase and what was finished this week; with no phases, the open count), **Since you left** (others' changes since the person last left, a line a module, then messages; "Your first time here." on a first visit, "Nothing changed since you left." when nothing did) and **Next** (the ready groups a module gives, such as "3 ready to test" or "2 to confirm" and "1 to pay", then the next dated object and the next phase; "Nothing coming up." with none). Software and travel use the same rules; the words come from the template's phases and the modules' ready labels.

**The card head** (`.sdk-dash-card-head`, `createCardHead` in `public/space-dashboard-pieces.js`) is one piece for the You and Project cards and for a project's card on Today; no page draws its own. A small label, the name in the display face (22px) and an optional line, on the project's colour (`--space-cover`), inset 4px in the white card with `--radius-medium` corners (as the left column's covers are), the project's icon large and faint off its right edge (`--space-ghost`); the label and the line stop before it. At its right end are three slots, each drawn only when it holds something: the marks (`-marks`: the count of what needs the person, then what the page puts there: You're here, the made mark with **Keep**), who is there now (`-who`: a camera while a call is live, up to five faces, `HEAD_FACES`, then "+N" at the faces' own height; never a bare number in the call), and a place for a small chart (`-glance`, nothing drawn yet). In a card 440px wide or less (the query container `dash-card`) the marks and the faces take rows of their own under the name, so the name is never squeezed. One rule for the line of words: a card has one. On the Dashboard it is the phase, in the head; on Today it is the sentence of what needs the person, right under the head, and the phase is said at its track.

**The You and Project cards** (`.sdk-dash-card`, `data-kind` you or project) are the card head and a body of parts, each part headed by a small label. Both heads are the one recipe (`--space-cover`, `--space-ghost`, "A project's card and deck"): the Project card's from the project's colour, the You card's from the accent. The You card is for action: the next step (`.sdk-dash-next`, the one accent fill on the page, with **Open**), up to three rows that wait on the person and "N more", and the week. Empty, it says "Nothing needs you here." The Project card is for understanding: the thin phase track (`.sdk-journey[data-thin]` at 8px, with the phase names under their own segments, laid out by `layoutDash`), pace against plan drawn by `host.ui.burndown` (what is left, the plan dashed and what is done solid, the phases behind; its sentence under it), the work split (`.sdk-tally`) and up to four areas. With no work it says "Nothing here yet. Open a module to start." Under 336px of card (a screen narrower than 360px) the pace chart shows its sentence alone. A phase too short for a name (under 24px) shows none.

**The week** (`.sdk-week-bars`) is seven small bars with day letters, today last in the accent, a day with nothing a hairline stub, and its words beside it ("Your week: 8 finished, most on Wednesday."), which are what a screen reader hears. **By area** (`.sdk-area-bars`) is a list of labelled bars: the name, the shared thin `.sdk-progress` and "done of total"; the list is named by its sentence. **A door** (`.sdk-door`) is a small button with the module's icon, its name, the late mark when something there is late and a `.sdk-badge` count of what needs the person; the doors wrap, those with a count first. Home's module buttons are the same door, without the icon.

**Zone 3** (Activity, All modules, Files) is three folds (`.sdk-dash-fold`, a `<details>` on the shared card): the heading, an h4 inside the summary, and a count, with a chevron at the end and a 44px target. Each is open on a wide screen and folded under 640px (open question 5's lean; Thomas has not ruled), and a person's own press is kept while the page shows. **Activity** (`drawActivity`) is the project's changes newest first, 20 a page from `GET /api/spaces/:id/dashboard/activity`: the shared `.sdk-dash-row` (the module's icon, the title, "Mia changed · To-do", and the time, or the day) and **Show more** (`.sdk-dash-show-more`, a small button) while there is a next page; focus lands on the first new row. It has its own loading, error (one line with Retry) and empty ("Nothing has changed here yet.") lines. **Files** is the space's five newest files as the same rows, with the file's icon and size. A part with nothing to say is not drawn, except Activity and All modules. **Live** (step 7): the page reads again by itself when a change is made in the project and is redrawn in place (scroll, folds and the keyboard stay; an answer that is the same draws nothing). When the person has paged Activity, their pages stay and a quiet line, **New changes · Refresh** (`.sdk-dash-stale`: one short sentence and a small button, `opts.activityStale`), sits above the rows; Refresh gives the first page again. The polite line says "3 new changes". No new tokens.

**Loading** is the head's place and skeleton cards at a fixed height (`drawDashLoading`); **an error** is one line with **Retry** (`drawDashError`).

No colour tokens of its own. The Dashboard uses `--surface-card`, `--nav-card-shadow`, `--space-tone` (set on `.sdk-dash` by `paintSpaceTone`), `--space-cover` and `--space-ghost`, `--space-muted`, `--accent-fill` with `--text-on-accent` for the next step, `--fill-selected`, `--edge-hairline` and the status tokens. Colour is a fill, a cover or a tint, never an edge (rule 8). Every sentence on it is made by rules from counts and stored fields; nothing is written by an AI.

## Icon buttons and danger text

An icon-only button (`.sdk-icon-btn`) is a square the same height as a button of its size. On a touch screen (`@media (pointer: coarse)`) a small one (`.sdk-icon-btn.btn-small`) is at least 44px by 44px; the icon stays small. A module that draws such a button gets the rule with the SDK stylesheet.

`--text-danger` is danger as text on a row or a chip, for an overdue date or an overdue task's marker. It is lighter than `--status-danger-text` in the dark modes (40% of the danger fill mixed into the text colour, against 70%), which reads 4.5 to 1 on the raised step where the other is 3.5 to 4.3, and the same as it in the light mode. Use `--text-danger` for danger text on a card or row, and `--status-danger-text` for danger text on the page.

## The time field

A time input (`host.ui.timeField`, [api-module-sdk](../api/api-module-sdk.md), "Time fields") is drawn as a text field in the Fields family, with tabular figures (`.sdk-timefield`), so "10:30 PM" and "22:30" line up in a column of them. On a touch screen it is at least 44px tall with 16px text. It is invalid (`aria-invalid`) the way any field is, and takes no colour of its own. The block is `timefield` in `public/sdk/host.css`.

## The confirm

The question dialog (`public/confirm.js`, `dialog.sdk-dialog-confirm`) is 360px wide (`--dlg-w-confirm`), on a phone too, with Cancel and one action: `.btn-primary` (plain), `.btn-danger` (destructive) or `.btn-danger.solid` (final). A page may offer more than one yes (`choices`, never a module): each is a button after Cancel, coloured by its own kind. The buttons stack at full width where they do not fit one line (`data-choices="stacked"`), and always on a phone, 44px high. Focus starts on Cancel. A choice that is refused keeps the dialog open with the reason (`.sdk-error`) under the message.

While the action works (`run`), nothing closes the dialog: Cancel and the close button are off with the action, and Escape, a click outside and a phone's Back do nothing. What is under the title can't be changed either. It closes when the work is done, or can be used again when it was refused.

A page may put its own element under the message (`body`), such as a select or a box to copy. Focus then starts on what it marks `data-focus`, and a click outside the window does not close it. `guard` is asked before the window closes, by any way out: when its answer is no, the window stays. Both are a page's own; a module's `host.ui.confirm` does not have them.

## Agents

Manage > Agents and Profile > Connections use the same pieces.

- **The list.** Each agent is a shared row (`agentRow` in `public/agent-page.js`): its name, a line about it and one status. The status is **Active** (it has been used and can get in), **Not used yet**, **Off** or **Disconnected** (its token or sign-in ended, or it has none). The line also says when a token or sign-in is about to end.
- **Connect your AI** (`connectFirst` in `public/agent-add.js`). With no agents yet, Profile > Connections shows a card marked **Example** and a joined list with one row for each app, in place of **Add agent**. A row opens Add agent with its app chosen. An app that connects from its maker's servers says **Needs a server on the internet** and opens nothing when this server's address is plain `http`, local, private or on another port.
- **The apps** are one list, `public/agent-apps.js`: names, links, steps and what the person's account must allow. There is no ChatGPT: only Codex connects, with a ChatGPT account. Change an app's steps there and nowhere else.
- **Add agent** (`mountAgentAdd` in `public/agent-add.js`, `.agent-add`). One question, **What are you connecting?**, then only what that choice needs. An app that signs in gets a second question, **Which app?** (Claude, Codex or Another app), and that app's own link and steps. Anything else gets the name, how long it should work and **Make token**.
- **The token's window** (`showToken`, `.agent-token-dialog`) is a confirm with a `body`: the token once, whether it has been used yet, and the steps of the chosen way only. Closing it before the token is copied asks first.
- **Reconnect** (`reconnectDialog`, `.agent-reconnect`) is a confirm too. An agent with a token gets a new one after a warning. An agent that signed in is connected again from inside its app, and the window says how.
- **An agent's page** starts with its name and its status (`.agent-head`). The status goes under a name that leaves it no space, and is never cut.

## The Away entry and the Away mark

While you are Away on a call you are not looking at, the top bar has one entry beside the theme button and the bell (`.call-away-entry`, `public/call-away.js`): the shared small button in the nav text (`.btn.btn-small.nav-text`) with a moon in `--accent`, "Away", the space's name (at most 18 characters wide, then cut short) and the time. At 900px and below it is "Away 4:12", and on a phone it has no moon, since the light or dark button beside it is one. The search field gives way to it, so the two never meet. A press opens the shared menu. The mark on an Away person's tile (`.tile-away-overlay`) follows the tile's own size, `--text-22` down to `--text-12`, and leaves its message out on the smallest.

## The object picker

The window that chooses another module's object (`host.objects.pick`, [api-module-sdk](../api/api-module-sdk.md), "Picking an object") is a dialog in the Dialogs family: 560px wide (`--dlg-w-form`), at most 640px tall, `--surface-panel` on a hairline, `--radius-large`, `--shadow-3`, with the Dialogs head, title and foot. Under the head is a search box and a status line (`.sdk-pick-status`, 12px `--text-muted`: searching, nothing found, could not search), then the results in a scrolling list of shared rows (`.sdk-row`, the kind's icon in a disc, the title, the subtitle and the module). The row the keys are on is `--fill-selected`; a ticked row (when several may be chosen) shows a check. At 640px and below it is a full-height sheet with 44px rows and a 16px search box, and rows are 44px on any touch screen. The block is `objectpick` in `public/sdk/system.css`. The window itself, its rows and its keyboard are `public/pick-window.js`, which the search window draws too.

## The search window

What **Search** opens: the search box in the global header's middle, or Ctrl+K (Cmd+K on a Mac), which focuses it. The box (`#topbar-search`, `public/brand.js`) is the shared search field (`.sdk-search`) with the magnifier, the hint "Search" and its keys inside it (`.topbar-search-keys`, 11px `--text-muted`, only where there is a keyboard), centred on the window and growing up to 432px. It is a real field: you type in it and it keeps the focus. It is the shared field at the height of the bar's other controls (`--btn-h-small`, 30px, set through `--field-h`), so the bar has room above and below it. From two characters (250 ms after the last key) the best results drop down under it (`.topbar-search-drop`, a `.sdk-popover.sdk-popover-dense`; `public/search-dropdown.js`): at most two rows a group in the window's own rows and group heads, then "N more in <space>" (opens the window narrowed to that space) and a last row "Open full search" (opens the window with the words). The first row is highlighted; Up and Down move, Enter opens it, Esc closes the list (Esc again clears the field), an outside press closes it. The keys and the highlight are the window's own (`public/pick-list.js`). It is a combobox: `role=combobox` on the field, `role=listbox` on the list, `aria-activedescendant`, the count in a polite live line. A line says "Searching...", `Nothing found for "x"` (with Open full search) or "Type at least 2 characters.". On a phone there is no dropdown: the magnifier button opens the window. It is a row of three slots (`public/search-controls.js` fills them, one set of pieces for the box and the window): `.topbar-search-lead` before the field is kept empty and hidden (Thomas, 2026-12-26: where to look is a filter, not a chip beside the box), the field, and `.topbar-search-tail` after it holds the **Filters button**.

- **Where to look is the Project filter**, the first row of the Filters menu (the environment's word for a space, "Project"): one row with a caret that opens a flyout of All projects (the default), Yours and each project, the chosen one a radio row, its name as the row's hint. It is drawn by `filterItems` from a single group with `flyout: { label, icon }`, so it is the same row pattern as the others. Picked, it counts in the Filters button and is the first applied chip (an ordinary `.sdk-chip-removable` with an x that searches all again). Inside a project it starts as that project, so the button shows 1; on Home and Today it is All projects and no count.
- **The Filters button** is an `.icon-link` (the filter icon, `data-tip` "Filters") with a `.sdk-badge-micro` count of what is applied. Its menu is the shared Filters menu (`public/filters-menu.js`, the one the module frame's Filters button uses): Clear filters, then **Project** (the flyout above), **Kind** (a switch for each kind the answer holds, with its count after it, and a **Module** flyout), **Person** (Anyone, On me), **State** (Any, Open, Done, with counts; a state leaves out kinds that cannot be done, and the menu says so) and **Date** (Any time, Today, This week). Made by and Changed are not drawn: they wait for fields in the module manifest.
- **Applied filters** are `.sdk-chip-removable` chips with Clear (`.search-chips`), at the top of the dropdown (`.topbar-search-chips`) and under the window's field. The words and every filter must match. With filters and no words the list is the newest matches and the line says "No words typed".
- **Search is a question, not a view:** the scope and the filters start again when the box is cleared, when the window closes and when the page changes.
- **The foot of a read that stopped early** (`.search-cut`; `.topbar-search-foot` in the dropdown, the dialog foot in the window): "Searched 14 of 20 projects. There may be more in the other 6." with **Keep searching** (`.btn-primary`) and **Search one project** (opens the Filters menu). Keep searching reads the next blocks and adds their rows at the end, never re-sorted; it shows "Searching project 15 of 20..." with the shared `.sdk-progress` (`.sdk-progress-sm`) and a **Stop** button, and ends "Searched all 20 projects. 9 found." The buttons are 44px on a phone. From 640px down the box is one magnifier button (`#topbar-search-button`, a 44px target) that opens the window. The guest page and the host console have none; a page with no left column does not show it yet. The left column has no Search row. It is the object picker's window (`public/search-window.js`, drawn with `public/pick-window.js`, `.sdk-dialog-pick`) with these parts added, all in the `objectpick` block:

- **The help line** (`.sdk-pick-help`, 12px `--text-muted`) under the field says what is searched. It is written from the server's answer: it names the kinds whose own words are searched, and says everything else is found by title.
- **Groups** (`.sdk-pick-group`, `--space-3` apart) with a head (`.sdk-pick-group-head`, 13px, strong): the spaces whose name matches, under the environment's word for them; **Yours**, for what is in no space; then each space, its mark (`.sdk-space-mark-sm`, in its tone) beside its name.
- **A row** is the shared `.sdk-row`: the module's icon, the title, a quiet line (the kind, the module, the subtitle), and at the end its day or **Done**. A done row's title is `--text-muted`.
- **The words found** are a `<mark>`: a tint (`--ink-chosen` at 26%) behind the word, which keeps `--text-primary`. When no word is in the title or subtitle, a second quiet line (`.sdk-pick-line`) shows the object's own words around the first match, on one line. On a phone it starts nearer the match, so the word is in view.
- **The rest of a group** is one quiet row (`.sdk-pick-more`, "7 more in Kitchen remodel"), which searches that space alone. The first applied chip under the field says so (`.search-window-row`: the labelled Filters button with its count, the applied chips; they wrap to a second line on a phone); its x, or Backspace in an empty field, searches all again. The window's old list of every project to pick from, when the read stopped early, is gone: the foot's Search one project opens the Filters menu instead.
- **A note** at the foot (`.sdk-pick-note`) says what the list leaves out ("4 more projects match. Narrow your words to see them.").

The states are before typing, searching (the last results stay), nothing found and could not search, each in the status line. A screen reader hears the count once the results are there. Focus stays in the field; Down and Up move through every group. On a phone it is the full-height sheet with 44px rows.

## File chips

A file a module's object is linked to (`host.ui.fileChips`, [api-module-sdk](../api/api-module-sdk.md), "Linking files from your objects") is the Chips block's tag (`.sdk-chip-tag`) with a type icon, the name, truncated with an ellipsis, and the size in `--text-muted` (`.sdk-file-chip`). The chips wrap in a row with `--space-2` between them (`.sdk-file-chips`). A file that was removed or whose bytes are gone is a muted tag that is not pressed ("File removed", "File missing"); a missing one has its name struck through and its icon and word in `--status-warn-text`. A file this person may not see reads "Not available to you" with a lock. **Remove link** and **Unlink** are small quiet buttons beside the chip (`.sdk-file-chip-remove`). The block is in `public/sdk/host.css`.

A tag that is a link (`a.sdk-chip-tag`) opens what it names. It has the same 44px hit area on a phone as a button tag.

A tag that is a button can be pressed (`button.sdk-chip-tag[aria-pressed="true"]`): the same selected fill and text as a choice chip (`--fill-selected`, `--text-selected`, a step darker on hover and press), never an edge. It holds an emoji, `.sdk-chip-glyph` (text in the device's own emoji font, `aria-hidden`; the size of the tag's text), and the shared count, `.sdk-badge`; the button's name says both ("Thumbs up, 3"). It is how a reaction under a message is drawn (the Chat design approved 2026-10-21; [plan-chat-reactions](../plans/plan-chat-reactions.md)). On a touch screen its hit area is 44px, as a choice chip's. The Design System's **Chips, badges and counts** page shows it as **Pressed tag, a reaction**.

## The share sheet and the public page

The sheet that makes a share link and the list of links (`public/share-sheet.js`, styles in `public/share-sheet.css`) are dialogs in the Dialogs family, 480px wide for the sheet, 520px for editing a link and 560px for the list, never wider than the screen less `--space-6`. They use the form fields, the three-way switch for the days a link lasts, a choice row with the shared switch for **Allow download**, and the action bar. A link in the list is a banded card with its actions in a row: **Copy link** first, on the person's own links only, then **Edit** or **Update the shared copy**, then **Turn off**. Where a link of theirs was made before it could be copied again, a plain line says so instead of the button. What Copy link did ("Copied.", or the server's reason) is a hint at the end of the row, not a toast, which the dialog would cover. The public page of a link (`public/shared.html`, `public/shared.css`) takes the environment's theme from `/theme.css` and uses only tokens: `--surface-page` for the page, a grid of cards (`--surface-card` on a hairline, `--radius-medium`) at least 150px wide, and the file windows' own views (`public/file-viewer-views.js`) for a file opened on it. Read as code; the Prototype's "Sharing outside" and "The public page" are the drawings.

## Toasts

A toast is `.sdk-toast` in the one stack `.sdk-toasts` (drawn by `public/brand.js`, styled in `public/sdk/system.css`); the Design System page shows each kind under Toasts and banners. The stack sits at the top centre of the canvas, under the top bar: `brand.js` sets `--toast-x`, `--toast-top` and `--toast-cw` on it to follow the canvas, and `:root` defines the same variables for a page with no canvas (`--toast-x: 50%`, `--toast-top` under the top bar). Newest is nearest the top, three show at most, and a toast that opens something is a button. An Undo note stays along the bottom of the screen instead.

- **Kinds** are `data-kind`: `info` (the default), `ok`, `warn` and `danger`, which take the status roles' `fill`, `text`, `tint` and `on-fill`. A module asks with `host.ui.toast(text, { kind })` and the words `info`, `success`, `warning` and `danger` ([api-module-sdk](../api/api-module-sdk.md), `host.ui`).
- **Look.** A neutral card with a hairline and `--shadow-2`. The kind shows on the icon chip and as a subtle border in the kind's colour. Icons: `circle-info`, `circle-check`, `triangle-exclamation`, `circle-xmark`.
- **Time.** `info` and `success` 4.5 seconds, `warning` 6, `danger` 7; progress notes up to a minute; an Undo note until its undo time. A notice from the page itself (`noticeToast`, such as why a call did not start) stays 9 seconds and may carry a second, muted line (`text`; the call's failure Detail). That second line is the toast's existing one, not a new piece.
- Read from code (`public/brand.js`, `public/sdk/system.css`); not rendered for this document.

## Menu scroll cue

A menu taller than the room it has scrolls, and while more entries are below it a soft fade shows along its bottom edge (`system.css`, the shared menu, `host.menu.show`). It is made of the menu's own background: a layer fixed to the bottom edge (`background-attachment: scroll`, a gradient from `--text-primary` at 16% to clear, 20px high) and a layer in `--surface-menu` that scrolls with the entries (`local`) and covers the fade once the end is reached. It needs no script and follows the keyboard. It takes no colour of its own. Read from code; not rendered for this document.

## Menu plain line

A module's menu (`.sdk-menu`, `host.menu.show`) can carry a plain line of words, `{ text }`, drawn as `.sdk-menu-text`: the heading's place and its muted colour (`--text-muted`, 12px), but kept as written (a heading is drawn in capitals) and wrapping, with a long address with no spaces broken to fit (`overflow-wrap: anywhere`). It is not a row: it takes no press, is skipped by the keyboard and has no hover. Use `{ heading }` for a label and `{ text }` for words a person typed. The Design System's **Menus** page shows it as **Plain line .sdk-menu-text** (`public/design-system/components-2.js`).

A menu row can carry an emoji where its icon goes: `{ glyph }` on a row of `host.menu.show` and of the page's menu (`openHostMenu`), drawn as `.sdk-menu-glyph`: text in the device's own emoji font, as wide as an icon (1.25em), hidden from a screen reader, since the row's label says it. A row with an `icon` draws the icon. The Design System's **Menus** page shows it as **A row with an emoji .sdk-menu-glyph**.

**The emoji picker** (`.sdk-emoji-picker`, `public/emoji-picker.js`, [plan-module-emoji](../plans/plan-module-emoji.md)) is a popover (the dense popover's surface and padding) at a button or an element, under it or over it when there is no room: a grid of the environment's reactions, six across, 36px each (44px on a touch screen), and above it the shared search field (`.sdk-search`, "Search") when the list is longer than 30, filtering by label with "Nothing found" when none match. Arrow keys move in the grid (Up from the first row goes to the search), Enter or Space picks, Escape closes and puts focus back on the button, Tab leaves and closes it. On a phone (640px and below) it is a sheet along the bottom, 44px emoji filling its width, with one history entry so Back closes it. Chat's **Emoji** button uses it. The Design System's **Menus** page shows it as **Emoji picker .sdk-emoji-picker**.

**The icon picker** (`.sdk-icon-picker`, `.sdk-icon-pop`, `public/icon-picker.js`, [plan-space-phases](../plans/plan-space-phases.md), step 3) is the one grid of Font Awesome icons to choose from. It comes in two forms of the same piece. On a page or a sheet (`iconPicker(root, ...)`) the grid is a radio group of 36px icons (44px on a touch screen), the chosen one in the chosen fill (`--fill-chosen`, `--text-on-chosen`), with one Tab stop: the arrow keys, Home and End move the choice, and each arrow picks. Manage's Home Icon, Configuration's link icon and Change icon's sheet use it. In a popover (`openIconPicker({ anchor, ... })`, the dense popover's surface, shown from the trigger `.sdk-icon-trigger`: 34 by 30px, the icon now in the accent colour) it is eight across, the arrow keys only move, Enter, Space or a click picks, Escape puts the focus back on the button, Tab leaves and closes it; on a phone (640px and below) it is a sheet along the bottom with one history entry, as the emoji picker's is. A list row's icon in a module's list setting and the Modules page's "Shown as" use it. Above the grid is the shared search field (`.sdk-search`, "Search") when the list is longer than 30 (always on Change icon), filtering by an icon's name or its id, with "No icon matches." when none do. A choice that stands for "none of these" ("The usual icon", "Its own icon") has a dashed edge (`.sdk-icon-cell-apart`). Each icon's name is its tooltip and its name for a screen reader. The Design System's **Menus** page shows both as **Icon picker .sdk-icon-picker** and **Icon picker in a popover .sdk-icon-pop**.

## Placeholder pictures

A person with no profile photo, and a guest, get a picture the server draws as an SVG (`initialsSvg`, `guestSvg` in `server/index.js`). An image served as a picture cannot read the page's tokens, so the server reads the theme's stored values instead: the plate is `surface-page` and the letters or the figure are `accent-fill`, from the theme the person sees (their own light or dark choice, else the environment's default mode). A set missing a value falls back to the bundled theme's. No colour is fixed in code. Read from code; not rendered for this document.

## The default theme and the optional roles

**The default theme** is Chameleon, named by the product's short name. It is the Coffee Pub studio's design system read into the theme roles (`DEFAULT_THEME` in `server/store.js`): cream, navy and teal, with coral for the lockup's second word. The dark set is the navy ground (`#0e1a2b`) with cream ink and a teal accent (`#5cc8cf`); it is also the palette `public/style.css` starts from (`tools/check-theme.mjs` holds the two equal). The light set is the studio's page: a cream ground, white panels, cards, menus and fields on a tan hairline, teal (`#0b757e`, darkened from `#0b7a84` so it reaches 4.5:1 on the brand zone and a chosen row; the light gold is `#8b6c2c` and the light green `#2e7d75`, for the same reason) only on primary buttons, a switch that is on, the focus ring and links. It is the theme a server with no saved theme sends. Titles and heading icons are ink, not teal; the accent stays on actions. **Strong Coffee**, the default before, is now one of the built-in themes, unchanged, beside Calming Teal and Burnt Orange. The Design System pages list Chameleon first.

**Light mode is designed, not inverted.** Every neutral wash (a hover, a press, a card's head band, a track) is mixed from one ink, so in Chameleon's light set they read as cream and sand, never grey. Soft tints mark the eight tones, your own chat bubble is a warm sand, and the icons are ink navy, turning teal on hover. The text colours are checked against their surfaces by `tools/check-theme-contrast.mjs`.

**The optional roles** below are set in the theme editor on Manage > Theme. Each follows the base colours until a theme sets it (**Auto**), so a theme that never touches one keeps working. They are stored and sent like the others (`THEME_OPTIONAL` in `server/store.js`; the Auto formulas are in `public/theme-colour.js`).

| Role (`--token`) | Row in the editor | Use, and what Auto is |
|---|---|---|
| `fill-chosen` | Chosen fill (segment, day) | The fill of a chosen segment or day, and the base of the tints under a chosen, hovered or pressed thing. Auto is the accent. |
| `text-on-chosen` | Text on chosen fill | Text on that fill. Auto is the text colour on the accent. |
| `ink-chosen` | Chosen text ink | The ink chosen text is mixed from. Auto is the accent. |
| `ink-brand` | Brand name ink (large text only) | The second word of the lockup, 24 px and up. Auto is the accent. |
| `ink-neutral` | Neutral wash ink (hover, press, quiet fills) | The ink every neutral wash is mixed from. Auto is the text colour. |
| `tone-gold`, `tone-blue`, `tone-green`, `tone-teal`, `tone-purple`, `tone-red`, `tone-orange`, `tone-pink` | Tone: gold, and so on (eight rows) | The eight colours that tint modules, phases and kinds (`--tint-*` follow them). They are also the quick picks for a project's colour and its default until someone picks one; a colour picked for a project does not follow them afterwards. Auto is the Tints table above. |
| `icon-bar` | Top bar icons | The icons and links in the top bar. Auto is the bar text at 75%. |
| `surface-message` | Chat message background | Nothing at the moment: it was the box of a chat message, and Chat's messages have none now ("Chat messages" below). Auto is a 5% wash of the neutral ink. |

Removed: nothing a theme file holds. A theme saved before these roles keeps working, since each is optional.

## The start page's own palette

The start page (`public/start.css`) does not use the app's theme. It has its own palette from the studio's design system, the `--sp-*` names, written once in three `:root` blocks at the top of the file (light, the picked dark, and the browser's dark; the two dark blocks must hold the same values). `tools/check-no-raw-colours.mjs` allows raw colours only there. No environment's theme reaches it.

## Muted text and Strong Coffee in light

The text colours are checked against their surfaces by `tools/check-theme-contrast.mjs`. In Strong Coffee's light mode, muted text is `#55534b` (7.1:1 on a panel) and the accent fill is `#9a5518` (white text on it is 5.7:1). In the default theme's light mode the accent, gold and green text and the muted text on a phase's tint and on a poll's voted bar all reach 4.5:1, and the check holds them. Some pairs in the other built-in themes and two tone colours are still under 4.5:1; the check records them as floors in `tools/check-theme-contrast-allow.json`, and they are listed in [known-issues](../known-issues.md).

## The settings place

`createSettingsPlace` (`public/settings-place.js`) draws the side list of sections with its groups, which becomes a selector on a phone. Its `links` option, `[{ id, label, href }]`, adds quiet rows at the foot of the list that open another page in a new tab, such as the Design System. They are not sections: they do not change the address or the section shown. On a phone the same links sit beside the selector.

## The design system pages

`/design-system/` serves four pages with the same links at the top (the pages and how they fit are described in `public/design-system/README.md`):

- **Design System**: what is in production, each family drawn from the product's own stylesheets. The core stylesheets and icons are in the generated `public/design-system/sources.js`, which holds nothing from `modules/`; the modules' stylesheets and icons come at run time from `GET /design-system/module-sources.js`, so a change inside a module never makes that file stale. `tools/check-design-system-catalog.mjs` (in `npm run check`) fails when an example uses a class no stylesheet defines, when a block of `system.css` has no family, and when the moduleframe family does not link to the Prototype page. `tools/check-design-system.mjs` opens the page in headless Chromium, served and as its snapshot from disk, and fails on a console error, an example frame that does not load, a sideways scroll or a page that does not finish drawing; it runs per scenario (`--scenario=1280:light`, `1280:dark`, `390:light`, `390:dark`). `npm run check` runs 1280:light; `npm run check:design` runs all four, and so does `.github/workflows/design-check.yml`, as parallel jobs on every push to main and every pull request.
- **Proposed**: changes staged for the design system, each with what, why and its status. Nothing is staged now.
- **Prototype**: the module frame drawn by the real `createModuleFrame` in four states, in each shipped theme, Light or Dark, at a width chosen at the top. A tweak made here is staged on Proposed, then built into production. The **Planner** section runs the Planner's own markup and stylesheets (`public/design-system/sources.js`, written by `node tools/design-system-snapshot.mjs --sources`, and `prototype-planner.js`) on a sample week, with a jump list to each part. A **Maps** section (design-process only; nothing in it ships) draws the map themes and the Maps module's **Map options** panel from [plan-map-options](../plans/plan-map-options.md), step 0, on a picture of a map made from the map tokens, in the app's dark and light themes side by side, for Thomas to judge before anything is built; its decisions of 2026-11-04 are drawn as decided and one question stays open. The pages are `prototype-maps.js` and `map-screen.html`. A **Light** switch, for Strong Coffee in light only, shows the current light mode and four candidates on the same screen: Paper, Cool mist, Cream and Contrast (`?look=`). The candidates are not shipped. `tools/check-prototype-parity.mjs` (in `npm run check`) starts a throwaway server with the screenshot seed, opens the real Planner and the Prototype's Planner at the same width in headless Chromium and fails when: the strip, Unscheduled, the phase bars, the day card and head, the cards, the joint and its +, the suggestions, the empty-day box or the more buttons differ in left edge, right inset or height by more than 1px (at 1280 light and dark, 700 and 390); the parts of a column do not share one left and right edge; the gap above and below a joint's + differs by more than 2px; a button at a real 390px viewport is under 44px; the Prototype at `?w=390` in a wide window does not draw as a real 390 window; or the Prototype's templates are not character for character those of `modules/travel/src/travel.html`, or `sources.js` is not what the stylesheets produce. With no Chromium it says SKIPPED and exits 0, and it fails when `CI` is set.
- **Legacy**: frozen records (the app's inventory before the design system, and System v1). System v1 is only checked to load: no console error, every frame drawn.

## The action button

`.action-btn` is the one square icon button of the bottom row: the call's controls and the chat's Send, and a module's own buttons that belong in such a row. (A module's add actions are the titlebar's **+** now, not a bar along the bottom.) It is Secondary, or Primary with `.primary`, and red for **Leave the call** (`.danger` on the call's toolbar). Two layout tokens size it; they are not colours and no theme sets them:

| Token | Use |
|---|---|
| `--action-btn-h` | the button's width and height: `--bar-control-h` (38px) on the app's pages, 38px on a module's page; a compact call toolbar and the narrow layout's sizes set it smaller (40, 34 or 30px) |
| `--action-icon-ratio` | the icon's size as a share of the button, `calc(20 / 38)`: a 20px icon in a 38px button, the same share at every size |

A smaller button sets `--action-btn-h` only, never the icon's size. The rules are written once in `public/style.css` and once, word for word, in `public/sdk/host.css` (between `action-btn:start` and `action-btn:end`); `tools/check-buttons.mjs` holds the two copies equal, the call controls and Send on `.action-btn`, and the bundled modules from sizing it or setting the tokens.

## The action bar of a page

The Save and Cancel bar of a settings or edit surface (`.action-bar`, from `actionBar()` in `public/action-bar.js`; [architecture-canvas](../architecture/architecture-canvas.md), "Configuration") is locked to the bottom of its surface: `--bg-section` with a 1px `--border` line above, 12px by 16px of padding (the bottom padded by the safe-area inset), and `position: sticky; bottom: 0` so the content above it scrolls (`.action-content`, `overflow-y: auto`). Its status line ("Saved", a refusal) is `--text-dim`, 13px, semibold. **Save** is Primary and **Cancel** Secondary (small buttons); Save is disabled until something changed. The "Discard changes?" row replaces the buttons in the same place, with **Keep editing** and a danger-styled **Discard**. It uses no colour of its own. It is for the app's pages; a module's form uses the editor window's button row (`.sdk-editor-actions`), which looks the same.

## Drawings and celebration

A drawing (`.sdk-art`, an svg; the `art` block of `public/sdk/system.css`, GitHub #2298) is line work with flat fills, and its colours are roles made from the theme's own, so every theme and mode draws it again. Get started's eight pictures (`public/get-started-scenes.js`) are the first; the template's `scene` picks one.

| Token | Class | What it is |
|---|---|---|
| `--drawing-line` | `l` (a line), `k` (a fill) | the text colour |
| `--drawing-main` | `a` | the accent at 34% over the card |
| `--drawing-accent` | `b` | `--ink-brand`, Chameleon's coral |
| `--drawing-paper` | `c` | the card |
| `--drawing-light` | `d` | lamplight and faces: the gold tint, lifted to `--drawing-light-l` |
| `--drawing-ground` | `g` | the ground, and the fill behind the drawing: `--wash-ink` at 20% over the panel |

A piece that is earned is `.sdk-art-piece` with `data-on`: `no` (a faint dotted outline; `data-hint` darkens it), `yes` or `none`. A drawing is hidden from a screen reader, because the words beside it say the same.

**Motion for something finished**: `--motion-slow` (400ms) for a thing that arrives once, and `--ease-pop`, a little past the end and back. **A celebration** is `celebrate()` in `public/celebrate.js`: bits of the studio's mark thrown from a point, 10 for a group of steps and 34 for a whole list, for a real finish only. Nothing waits for it, the first press, key or scroll ends it, and with reduced motion there is none.

**Steps** (`.sdk-progress-steps`) is the progress track cut in one part a step, for a few named steps; an open step is `--pg-step-track`. **The soft icon** (`.sdk-card-icon-soft`) is the card's icon in its tint on a pale 32px square of it, for a list that is to stay calm.

## The outline and the small progress line

The shared outline (`host.ui.outline`, [api-module-sdk](../api/api-module-sdk.md), "The shared outline pieces") is an ordered, nested list the module fills, in the `outline` block of `public/sdk/system.css`: `.sdk-outline` (the container) with `.sdk-outline-body` (its list, or its empty line `.sdk-outline-empty`), `.sdk-outline-list` (a level; a nested level steps in by `--space-6` with a hairline `--edge-hairline` on its start side, rows `--gap-card-rows` apart), `.sdk-outline-item` and `.sdk-outline-row` (an entry and its line), `.sdk-outline-fold` (the fold button; `.sdk-outline-fold-gap` holds its place on an entry with no children), `.sdk-outline-content` (the module's own row) and `.sdk-outline-handle` (the grip that drags, or the "..." that opens the menu on a phone). `.sdk-outline-live` is the polite line a screen reader hears a move in; it is not drawn. Every colour is a theme token. On a phone or a touch screen (640px and narrower, measured on the outline itself, not the window, which sets `.is-stacked`; or a coarse pointer) there is no dragging, a row is at least 44px tall, the fold's place is 44px wide and the handle is the "..."; the fold's turn stops under reduced motion. The small progress line (`host.ui.progress`, "2 of 4" beside a bar) is `.sdk-progress-line` with `.sdk-progress-words`, on the shared progress bar (`.sdk-progress`). `host.ui.peoplePicker` draws the same choice chips as the rest. The design system pages show them as the **Outline and progress** component and a live one (`public/design-system/components-3.js`).

## The switch

A view or filter switch (**Month | Week | Day | Agenda**, **Open | Done | All**, **All | Private | Public**) is one row of segments, each an icon beside its word, the chosen one marked. It is one radio group: the row is `role="radiogroup"`, each segment `role="radio"` with `aria-checked` (not `aria-pressed`), and only the chosen segment is a Tab stop. The arrow keys move to the next segment and choose it, **Home** and **End** go to the first and last, **Space** and **Enter** choose, and **Tab** leaves the row. The same switch (`.mf-switch`) is used by the module frame's view switch, Chat's **Discussion | Assistant** and a choice in a form (the Planner's **How you get there**); the keyboard is one listener in `public/sdk/host.js` (`hostSwitch.keydown`, `hostSwitch.rove`). When the row is too narrow for the words, every segment shows its icon only (`.tb-tabs-compact`), and the word stays the tooltip and the accessible name; a segment with no icon always shows its word. It takes its colours from the tokens above and needs no tokens of its own. The rules are in `public/style.css` for the app's pages and in `public/sdk/host.css` for a module's (`.tb-tabs`, `.tb-tab`, `.tb-tab-glyph`, `.tb-tab-word`, `.tb-tabs-compact`); a module draws one with `host.ui.viewSwitch` ([api-module-sdk](../api/api-module-sdk.md)) and never sizes it, which `tools/check-switches.mjs` holds.

## Chat messages

Chat is laid out as **Page** (Thomas, 2026-12-28): option B of the three on `public/design-system/options-chat-layout.html`, which stays as the record of what was chosen from. The rules are the Chat block of `public/sdk/system.css`; `frameMessage` in `public/space.js` draws a message, and `public/chat-list.js` finds the runs and the days. The Design System shows it under Content, "Chat messages".

- **Sides.** Your own messages are on the right in a quiet bubble (`--surface-chat-own`, 28% of the wash ink over the window; `--radius-large`), with no name or face drawn; the name stays for a screen reader. Everyone else's are on the left, plain words on the page with a face, a name and a time.
- **Agents.** An agent's message has a status chip after its name that says whose agent it is (**Thomas's agent**; `.message-agent`, `agentMark` in `public/agent-name.js`). The name stays as it was when it was posted; the chip follows the person's name now. A long one is cut with an ellipsis.
- **Runs.** Messages from one person at most 5 minutes apart are joined: the face and the name once, 8px between them, 24px before the next speaker. A command or an AI answer stands alone.
- **Lines.** A day (**Today**, **Yesterday**, a date) and **You opened Chat** are a small word in the middle, with no rule.
- **Reply and More** show on hover, on keyboard focus and after a tap, on the message's top edge with its time; each is 44px on a touch screen. Share and Make private are in More.
- **Reply** puts a line above the box (`.chat-about`: **Replying to Sam Okafor** and the first words, a cross to put it away) and leaves the box alone. In the sent message the quote (`button.message-quote`) is who and two lines at most; pressing it goes to the original, which is marked for two seconds (`.jumped`: the selected fill behind it, a ring on your own bubble), and **Latest** (`.chat-latest`) leads back. With the original gone it is one plain line: **The message this answers is gone.** Not on a private message. `public/chat-about.js` draws all of it.
- **Edit** is in More on your own message for 15 minutes, with the minutes left; greyed with **Sam replied** once someone did. The same line above the box reads **Editing your message** with **Save**, and the message is marked (`.editing`). **Edited** (`.message-edited`) stands after the words.
- **Naming someone** (`public/mentions.js`, shared with comments): "@" opens a list above the box, as wide as the box, with the command list's menu and rows (`.chat-command-menu.mention-menu`): a face, the name with the typed part in bold, and **Away** at the end for someone not online. **everyone** comes last, for an owner or a moderator. The arrows move, Enter or Tab takes the name, Escape closes the list alone. In the words a name is `.cm-mention`, the reader's own is filled (`.mention-you`: `--accent-fill`, `--text-on-accent`), and in your own bubble it takes the bubble's ink.
- **The count of messages for you** is "@1" in place of the unread number on Chat (the rail, a phone's tab, the Layout menu), until each message has been in view.
- **React** is in More, after Reply: a row that opens the environment's first six reactions (each a row with its emoji, ticked when you gave it), then **More reactions...**, which opens the shared emoji picker. Not on a private message, and not for a role without **Use reactions** or where reactions are off.
- **Reactions.** Under the words of a public message, a row of tag chips (`.message-reactions`, `.sdk-chip-tag` with the emoji and a count) in the order they were first given; yours is pressed (the selected fill), and one press adds or takes off yours. The tooltip names who. Your own message's row is at the right. Where this person may not react the chips are plain tags (the same tooltip, not pressed). A message with none has no row. 44px to press on a touch screen; a hold shows who and does not press.
- **Who sees it.** Only a shared answer carries the people icon.
- **Not sent** is a line under the bubble: the word, **Send again**, and why when it is known.
- **Widths.** The list is a container (`chat-list`). Under 480px the face (28px, then 24px) joins the name's line and the words take the whole width; in a wide chat the talk keeps to 680px, centred. Your bubble is at most 82% of the column and 520px.

## Chat box

The box under the messages (`.chat-bar`, `chat-input.js`; Thomas, 2026-12-31).

- **The +.** A quiet icon button (`.chat-plus`, `--field-h` square, 44px on a touch screen; tooltip and name **Add**) inside the text box, at its left. It stays on the box's bottom line as the text grows, the words start after it on every line, and the box's focus ring goes around both. It opens the shared menu (`openHostMenu`) with the commands (`/ai`, and each module's) and **Add picture**. Typing `/` still opens the list of commands.
- **Pictures waiting.** A picture added by the **+**, a paste or a drop is not sent: it shows in a row of 56px thumbnails (`.chat-pics`, `.chat-pic-thumb`; `--radius-small`, a hairline) above the text box, each with an **x** (the quiet small icon button, `.chat-pic-x`, 44px on a touch screen). Send sends them, in order, before the words; Escape in the box or an x takes them off.
- **The row of tools** above the box keeps **Bold**, **Italic**, **Code**, **List**, **Emoji** and the help; it no longer has the picture or Commands buttons.

## Study Guide

Study Guide is laid out as **Page** with the answer side of **Bold** (Thomas, 2026-12-30): options B and C of `public/design-system/options-study-guide.html`, which stays as the record of what was chosen from. The rules are the module's own, `modules/studyguide/src/studyguide.css`; the list is the shared Object list (`host.ui.objectList`, as in Documents); the choices, bars and buttons are the shared pieces. The Design System shows it under Content, "Study Guide: decks, flash cards and tests".

- **One view at a time.** The list, then a deck's or test's page, then studying. **Back** in the title bar goes one step out, and the name beside it is a menu of the others. There is no left column.
- **The sheet.** For a deck's or test's page, studying and a result, not the list: `--surface-panel` on `--surface-page` with a hairline and `--shadow-1`, `--radius-medium`, at most 960px wide and centred. Titles are in `--font-display`.
- **The list.** No sheet and no width limit: it fills the window as Documents' list does (`.wide`, `--space-3` inside the window's `--mf-inset`, so the rows are 24px from each edge). The shared Object list: the look (List, Thumbnails), **Organise** (Type to start, A to Z, Tag, Author, Edit date), the search and **Filters** (Sort by, Show, Tags), with headings that fold. **Waiting for you** is the first heading. A row is the shared row; the module draws inside it an icon and what it holds (`.line-sub`) over the tags (`.says`), and at the end how far you are (`.state`, 168px, below the words under 600px): words, and a thin bar only while you are partway. A thumbnail is the shared card; its picture is `.first`, what the deck or test starts with, in `--font-display` on `--surface-page` and never an answer: a deck's first front, a test's first question, or a picture shown whole (`.pic-first`) with its words under it. The Design System shows the row, the thumbnails and the tags under "Study Guide: decks, flash cards and tests".
- **The top of a deck or test.** Where you are, a bar, one sentence and the buttons, between two hairlines. Start or **Continue** is the only primary button. The buttons are 44px at every width.
- **The flash card.** The front is a sheet with the words centred in the display face. The answer side is centred too, filled 14% of `--tint-teal` in `--surface-panel`, with a small **Answer** above the answer in 40px strong. Both faces share one place, so nothing moves when it turns. Words over 120 letters are smaller.
- **A card with a picture.** A picture from the Vault (`.pic`) is shown whole, never cut (`object-fit: contain`), on the front only. On the card it is large (`.pic-large`): it takes the room the front has, at least 180px, with the words, if any, under it and a step smaller on a phone (22px). In a deck's page it is a 96 by 72 thumbnail (`.pic-small`), aligned left above its words, and the row centres its columns on it. A card with a picture and no words is just the picture. A picture that is gone or not yours to see shows the reason in its place, in `--text-muted`. The form's picture field is the shared file chip and one **Add a picture** or **Remove picture** button. The Design System shows these under "Study Guide: decks, flash cards and tests" (a picture card front, with words, the answer, and pictures in a deck).
- **Tags.** A deck or test can carry the space's tags (`host.tags`, shared). They are the shared tag chip (`.sdk-chip-tag`, drawn by `host.tags.chip`: a fill in the tag's colour with readable words, or the neutral chip when it has none), in a wrapping row (`.tags`) under the row's count in the list (`--space-1` apart) and under the title on the page. A deck with no tags shows no row. Someone who may change the deck or test sees a **Tags** button in the toolbar while its page is open: the shared `host.ui.toolbarButton`, icon-only (`.mf-icon-btn`, name and tip "Tags"), which opens the shared tag picker. A tag deleted from the space is not shown. The list's **Filters** lists the space's tags with a count; that piece is shared and drawn under Search. The Design System shows tags on a line and on a page, with the button, under "Study Guide: decks, flash cards and tests".
- **Right and wrong.** Said straight after each answer, always as a fill, an icon and a word: **Right**, **Your pick**, **Right answer**. The other choices go quiet.
- **The result.** The score large, one square for each question, then the wrong ones with your answer, the right one and why. While anything is wrong, **Retest missed** is the main button, with **Try again** and **Back to the test** beside it; with every one right it is not shown and **Try again** is the main button.
- **Retest missed** (plan-study-guide.md, decisions 18 to 20). On a test's page, while anything is missed from the last finished go, it is the main button (`btn-primary`) with **Start** beside it, and the sentence says "6 to look at again from your last score". While the whole test is unfinished, **Continue** stays the main button and **Retest missed** sits after it, before **Start over**. With nothing missed it is not shown. Going over the missed ones is the test's own page: choices shuffled, right or wrong said at once, and the top reads "6 to go" over **Retest missed** (not "Question 1 of 5"). It is practice, not a score: its end page has no squares and no best score, only "1 right, 1 to look at again. This was practice, so your scores stay as they are." With some left the main button is **Go again**; with none left the title is "Nothing left to look at again" and the main button is **Take the whole test** (**Continue the test** while one is unfinished). Both ends have **Back to the test**. The Design System shows these under "Study Guide: decks, flash cards and tests".
- **Widths.** The view is a container (`study`). Under 600px a line puts its state below its name, the sheet's padding and the type step down, and the buttons fill the row.

## Choice rows and the on and off switch

A setting that is a tick box, a radio or an on and off switch is a **choice row** (`.sdk-choice-row` in the Choice rows block of `public/sdk/system.css`): a whole-row label around the input and its words, `--check-h` high (32px; 44px on a phone), with the quiet fill on hover and the neutral selected fill when checked. The words are `.sdk-choice-text`, `.sdk-choice-label` and `.sdk-choice-desc` (the line under the label); a group of rows is `.sdk-choice-list`; `.sdk-choice-boxed` is the card row, used only where each option has a description, or where an option is one of a few answers to pick between on a page (Study Guide's test question: a boxed row with no description).

**The on and off switch sits on the left of its label** (Thomas, 2026-12-20; #1923). A row whose input is `.sdk-switch` draws the switch first and the words and their description beside it, in every settings row of every page and module. The one rule is in the shared row: the switch takes `order: -1` and no auto margin, so a row whose markup writes the words first still shows the switch first, and every switch in a list stands on one left edge. An icon in a switch list (a module's icon) keeps its width, so the labels line up. The label wraps the one input, so the screen reader and the Tab order are unchanged by the drawn order. On or off is the switch itself, so the row takes no fill. Two to six short options as one control are the segmented switch (above), not a row. A fix to the look of a row goes into this shared rule once, never per page.

## The board

The shared board (`host.ui.board`, [api-module-sdk](../api/api-module-sdk.md), "The shared outline pieces") is the `board` block of `public/sdk/system.css`. `.sdk-board` holds `.sdk-board-body`, a row of columns `--space-3` apart that scrolls sideways; a column (`.sdk-board-col`, 220px to 340px wide) is a bordered panel on `--surface-panel` with an `--edge-hairline` border and `--radius-medium`, and a card (`.sdk-board-card`) a smaller one on `--surface-card`, which is the column's surface mixed a little toward the text colour, so a card is one step from its column in every theme. A column's heading is `.sdk-board-head` with the fold button (`.sdk-board-fold`, holding `.sdk-board-label` and `.sdk-board-count`), a check for a column that counts as done (`.sdk-board-done`, in `--status-ok-fill` and also the words, never colour alone), the **+** (`.sdk-board-add`) and the **...** (`.sdk-board-colmore`). A card hovers to `--fill-hover`; the one being dragged is half faded; a column a card is dragged over (`.is-drop`) takes `--fill-selected` with a 2px `--accent-fill` outline. A folded column (`.is-folded`) is a 44px strip with its name running down it. The keyboard ring is the 2px `--focus-ring`. At 640px and narrower, or on a coarse pointer, the columns stack, targets are 44px and nothing drags; the turn of the fold's chevron stops under reduced motion. The Projects module draws inside a card with its own classes (`.bd-*` in its stylesheet): a two-line title, muted meta text, **Late** in `--danger`. The design system pages show it as the **Board** component and a live one (`public/design-system/components-3.js`). Nothing in the board's styles tunes the light theme: how far a card sits from its column there follows from the theme's own `--surface-panel` and `--text-primary`, so a theme whose text colour is close to its panel gives cards and columns close in tone. This was read from the styles and was not rendered for this document.

## The object list

The shared list of a module's objects (`host.ui.objectList`, [api-module-sdk](../api/api-module-sdk.md), "The object list") is the `objectlist` block of `public/sdk/system.css`; its folding heading is in the Cards block. **Use it when** a module shows all its objects in one list that a person groups, sorts and searches (Documents is the first). A short list inside something else, a tree (`host.ui.outline`), columns (`host.ui.board`) and a calendar are not this list.

**The toolbar's order** is the same in every module: the look (**List**, **Thumbnails**; no switch with one look), **Organise** (**None**, **A to Z**, **Tag**, **Author**, **Edit date**; the module picks which), then the module's own buttons; at the right the search and one **Filters** button, whose menu holds **Sort by** (**Newest edit**, **Oldest edit**, **A to Z**), then **Tags**, then the module's own. Organise makes the headings and Sort by orders the objects under each one. In a narrow module the host folds Organise into **More**.

**A heading** (`.sdk-group-head-folds` with a `.sdk-group-fold` button) is plain strong text with a small caret before it and the count after it in `--text-muted`, over a hairline: no fill and no capitals. All of it is one button that folds the group; it is 44px high on a phone. A pinned heading (something waiting for the person) is first whatever the grouping, and "No tag" and records that could not be read are last.

**A row** is the shared `.sdk-row` and **a thumbnail** the shared `.sdk-card` in a grid of columns at least 14rem wide, one column on a phone. The piece draws the frame, the title and the **...**; the module draws the words under the title, what stands at the row's end and the thumbnail's picture. The whole row opens the object. The count is one quiet line at the foot ("5 documents"; "Showing 2 of 5 documents" with a search or a filter on). Nothing yet and nothing matching are one line each (`.sdk-empty-line`), under the same toolbar.

## Whiteboard: the list of boards

The Whiteboard shows its boards in the shared Object list (`host.ui.objectList`, as in Documents and Study Guide); **Back to all boards** in the title bar is the shared leading Back, not a new piece. The list fills the window: no sheet and no width limit (`.wb-boards` pads it `--space-3` by `--space-4`; `plan-organise-objects.md`, decision 11). A row is the shared row: the board's name over one quiet line (how many blocks, who made it, when it last changed), its tags under that in the shared chip (`.sdk-chip-tag`), and **...** (Tags, Rename, Delete). **Organise** is None, A to Z, Tag, Author and Edit date. For someone who may edit, **Filters** also holds **Show** (Boards, Deleted boards, All); a deleted board shows "Deleted, 5 days left" and a **Restore** button (`.btn-small`) at the row's end, has no tags or **...**, and does not open.

**A board's picture** (Thumbnails) is the module's own small SVG (`.wb-thumb`, `modules/whiteboard/src/whiteboard.css`), 160 by 112, kept in shape in the shared card's picture slot, on `--surface-page` with a `--edge-bar` edge and a `--radius-small` radius. It has no words. The board's background fills it (the page's colour, a wash of a tint, or a colour chosen for the board); each block is a box in its own colour (`.wb-thumb-block`, a theme tint or the colour chosen); a picture or file block is a plain box (`.wb-thumb-plain`, `--text-muted` at 30% with a `--text-muted` edge); a frame is an outline (`.wb-thumb-frame`); an empty board is its background alone. It takes no new token, and the Design System shows it under "Whiteboard: the list of boards".

## The editor window

A module's Add or Edit form opens as a window over the whole page: a modal `<dialog class="sdk-editor">` drawn by the SDK (`host.ui.editor`, [api-module-sdk](../api/api-module-sdk.md), "An editor window"). It has three widths: `small`, 420 px (`--dlg-w-small`, `.sdk-editor-small`), for a few short fields such as a rename or a payment; `medium`, 560 px (`--dlg-w-form`), the default, for a form; and `large`, 880 px (`--dlg-w-browse`, `.sdk-editor-large`), for a long form such as the Itinerary's object form. An unknown size is `medium`, with a warning in the console. It is at most the window less 48 px tall, centered, and a full-screen sheet at 640 px and below. It takes `--bg-section`, `--text` and `--border`, a `--radius-large` radius and a shadow; its backdrop is `color-mix(in srgb, var(--bg) 70%, transparent)`, the tint the modules' own overlays used before, and plain `--bg` in the narrow layout. The close button in the corner (`.sdk-editor-close`) is `--text-dim`, `--text` on hover with a 10% text tint behind it, and an `--accent` focus ring; the button row a module marks `.sdk-editor-actions` and the "Discard your changes?" row (`.sdk-editor-discard`) stick to the bottom on `--bg-section` with a `--border` line above. In the narrow layout the close button and the row's buttons are 44 px tall (the row sets `--action-btn-h`). No theme sets any of this, and the rules use no colour of their own (`tools/check-module-window.mjs` fails a fixed colour there). A module's form inside it sets only the layout of its fields, never a box, a width or a background of its own. The rules are in `public/sdk/host.css` between `editor:start` and `editor:end`.

## The kind picker

The field a form asks what a thing is with (`host.ui.kindPicker`, [api-module-sdk](../api/api-module-sdk.md), "Choosing a kind"; the Planner's **What is it**) is one row, `--bar-control-h` (38 px) tall, drawn as a field: `--bg-input` on a 1 px `--border` with a `--radius-small` radius, `--text`, and when focused an `--accent` border with a 2 px ring of the accent at 30%. A disabled picker is at 60% opacity. The chosen kind's icon sits on a 26 px round (`--radius-round`) chip at the start of the row, and each option in the list carries the same chip: its colour is `--kind-color`, a custom property the SDK sets on the chip and on the row from the option's `color` (any CSS colour; the accent until a kind has one), the chip's background `color-mix(in srgb, var(--kind-color) 22%, var(--bg-card))` and its icon `--kind-color`. The chosen option's chip is filled with `--kind-color` and its icon `--on-accent`, and its name is semibold. A marker type's colour is the owner's, not the accent, so on a light theme the chosen marker's icon can be low-contrast (white on a yellow); an open point for Thomas. The Planner's colours are its cards' own: the accent's hue turned by the kind's family (`TURNS` in `modules/travel/src/travel-lib.js`, with `oklch(from var(--accent) ...)` where the browser has relative colours, else a 65% mix of the accent and `--text`), and a marker type's own colour from the Planner's settings, so the kind in the field and its card on the plan look alike under any theme. The chevron is `--text-dim`.

The list (`.sdk-kind-list`) is `--bg-card` on a 1 px `--border` with a `--radius-large` radius, a shadow and 4 px padding, at most 360 px tall; group titles are `--text-dim`, 10 px, bold, upper-case, letter-spaced, and groups are divided by a `--border` line. The active option (the one the keys are on) is a 14% accent tint; "Nothing matches" is `--text-dim`. At 640 px and below the open picker is a sheet fixed to the bottom of the screen (`.sdk-kind.open .sdk-kind-sheet`): `--bg-section` with a `--border` line above, 12 px top corners, a shadow and the safe-area insets, over a tint of `--bg` at 60%; the field grows to 44 px and the input to 16 px so a phone does not zoom, and each option is at least 44 px tall. The chevron turns when the list is open, with a short transition unless `prefers-reduced-motion` is set. No theme sets any of this, and the rules use no colour of their own except the shadows' black (`tools/check-module-window.mjs` fails a fixed colour there). The rules are in `public/sdk/host.css` between `kind:start` and `kind:end`.

## The colour picker

The colour picker (`host.ui.colorPicker` and `host.ui.colorField`, [api-module-sdk](../api/api-module-sdk.md), "Choosing a colour"; [plan-colour-picker](../plans/plan-colour-picker.md)) is the one way a person picks a colour, in a module and on the host's own pages. No page or module draws the browser's `<input type="color">` for a person to use; the theme editor's fields are the one exception, unchanged for now (`tools/check-no-colour-input.mjs` holds this for `public/`).

**Picked colours are data, not tokens.** A colour a person picks is stored as `#rrggbb` and must look the same in every theme and mode, so the colours inside the picker (its palette, the area, the hue run, the chosen colour) are not theme tokens and never follow the theme. Everything around them is: the popover's surface, its edges, the headings, the words, the check disc and the focus ring. The person's colours reach the page only as custom properties set by the SDK (`--sw` on a swatch; `--cp-hue`, `--cp-color`, `--cp-alpha`, `--cp-area`, `--cp-hue-track`, `--cp-x`, `--cp-y` on the popover and `--cp-at` on a slider), never as declarations in a stylesheet. Even the area's white and black and the hue run are worked out from the colour maths in `host.js`, so no colour is written in a stylesheet. A module that draws a picked colour does the same: it sets it as data and draws words on it with `host.util.readableOn`. The theme's eight tints, which change with the mode, are not in the palette; they come only through the named colours below.

**The default palette.** Three named groups of 8, each a row of the swatch grid under its heading. It is the plan's proposal, built as proposed; Thomas has not yet confirmed the names and values (open question 1). The list is `COLOUR_PALETTE` in `public/sdk/host.js`, between `colour:start` and `colour:end`, and `tools/check-colour-picker.mjs` holds each group to its contrast figures.

| Group | What it is for | Name | Colour |
|---|---|---|---|
| **Light** | Pale fills and backgrounds. Dark words (`#1c2024`) on each reach 12.8:1 or more. | White | `#ffffff` |
| | | Cream | `#f5eedb` |
| | | Light grey | `#e4e6ea` |
| | | Light blue | `#dce9f6` |
| | | Light green | `#ddeedd` |
| | | Light yellow | `#fbf4c8` |
| | | Light pink | `#f8e0e9` |
| | | Light purple | `#e8e0f5` |
| **Dark** | Dark fills and backgrounds, and words on a light ground. Light words (`#eceff3`) on each reach 10.3:1 or more; each reaches 11.9:1 or more as words on white. | Black | `#000000` |
| | | Slate | `#2b3440` |
| | | Dark grey | `#34373c` |
| | | Navy | `#14274b` |
| | | Forest | `#163a2b` |
| | | Wine | `#4a1b2b` |
| | | Plum | `#2f2050` |
| | | Brown | `#3d2b1f` |
| **Strong** | Marks, lines, borders and bold fills. White words on each reach 4.8:1 or more, and each reaches 3:1 or more against a white surface and against the default dark ground (`#0e1a2b`), so it reads as a mark in either mode. | Red | `#c0392b` |
| | | Orange | `#b8560f` |
| | | Gold | `#8a6a00` |
| | | Green | `#2e7d32` |
| | | Teal | `#00796b` |
| | | Blue | `#2f6cbf` |
| | | Purple | `#7c55c8` |
| | | Pink | `#b23f7f` |

A new row in a list setting (the Planner's marker types, Research's tags) starts with the Strong colours in turn. A module may pass its own groups in place of these; it cannot read the default yet.

**The look.** The picker is the Pickers family's dense popover (`.sdk-popover .sdk-popover-dense .sdk-picker-pop`, with `.sdk-cp`) on the menu surface, top down:

1. **The area** (`.sdk-cp-area`, 140 px tall): the hue, white to the left, black at the bottom, on a hairline with `--radius-small`, and a round 16 px handle in the colour with a ring of the surface and a hairline of `--text-primary`.
2. **Hue** and **Opacity** (`.sdk-cp-slider`): a 12 px track on a hairline and a round thumb like the handle. Opacity's track runs from clear to the colour over a checked ground, two see-through mixes of `--text-primary` (16% and 4%) over the surface, so clear is visible. Where the opacity is not kept, the slider is drawn at 100 at half strength with `cursor: not-allowed`, and the line "Opacity isn't kept here." (`.sdk-cp-note`, 12 px `--text-muted`) is under it.
3. **The row** (`.sdk-cp-row`): the colour as it is (`.sdk-cp-current`, half of it over the checked ground when the opacity is under 100), **Hex** (a 12 px `--text-muted` word before a field with tabular figures), and **Pick from the screen** (a small quiet icon button), hidden where there is no eyedropper. The hex error line is `--status-danger-text` mixed 80% with `--text-primary`, because the plain role is 4.4:1 on the dark menu surface of the default theme; the mix reaches 4.5:1 in both modes.
4. **The palette**, then **Recent**: each group's heading (`.sdk-cp-head`, 11 px, strong, upper case, letter-spaced, `--text-muted`) over a grid of 8 swatches (`.sdk-swatch-grid`, `.sdk-swatch`, the Pickers family's 24 px swatch in a 28 px cell).

- **Selected** is the check on a neutral disc over the swatch, never an accent border ("Selected states" above).
- **Pale and dark swatches.** Every swatch keeps its hairline edge; a swatch with less than 3:1 against the menu's surface (worked out with the contrast helper when it is drawn, against the real surface) gets a stronger edge, `--text-muted` mixed 75% into the hairline (`.sdk-cp-faint`). So White on a light menu and Black on a dark one can both be seen.
- **Focus** on the area and the sliders is a 2 px `--focus-ring` outline, 2 px out.
- **Phone** (640 px and below): the area is 160 px tall, the sliders, the hex field and the eyedropper 44 px, the thumb 24 px, the hex 16 px text, and each swatch cell 44 px. A cell narrows (never under its 24 px swatch) when the box is less than eight 44 px cells wide, so at 360 px the cells are about 42 px wide and nothing scrolls sideways. Only the area and the sliders have `touch-action: none`.
- **A short box.** The picker is kept inside the module's box and scrolls inside itself when the box is too short.

The trigger of `colorField` is the Pickers family's (`.sdk-picker`: a 22 px swatch, the hex in words, a chevron). The rules are the colour picker part of the Pickers block in `public/sdk/system.css`. The Design System page draws the picker and its states in its Pickers entry (focus on the area, a bad hex, a pale swatch with its stronger edge, the eyedropper hidden, Opacity switched off) and a live one under Live SDK pieces.

## The layout picker

The piece a layout is set with (`public/layout-picker.js`, class `.layout-picker`, [architecture-canvas](../architecture/architecture-canvas.md), "Layout shapes and the picker"). It is shown in the Design System's Pickers family ("Live: layout picker") and nowhere else yet. Step 1 draws ten small shapes, rows of three, as radio buttons; step 2 draws the chosen shape large, each area a button. In a drawing the chat and call column on the left is a band tinted from `--tint-pink` over `--bg-card`, and each area is `--tint-green` over `--bg-card`, numbered, at the shape's own percentages; the chosen shape and the pressed step take `--accent` (`--on-accent` for text on it). Text is `--text` and `--text-dim`, spacing is `--space-*`, and the bar is the shared action bar. At 520 px of the picker's own width and below (a phone, a narrow editor) step 2 is a list with one row per area. Colours come from the tokens only; `check-no-raw-colours` holds it. Read from the stylesheet (`layout-picker:start` in `public/style.css`), not seen drawn for this entry.

## Modules

A module runs in a sandboxed frame, so it cannot see Chameleon's stylesheet. The host reads the current theme from the page's computed style and hands it to the module on start, and the module SDK sets it on the frame's `:root` as CSS custom properties. A module written to the rules above follows the theme with no code. Chameleon also adds a small base stylesheet to each module page (`.btn`, `.btn-primary`, `.action-btn`, `.card`, styled inputs) built from the same tokens. The rules apply to module authors too; see [api-module-sdk](../api/api-module-sdk.md).
