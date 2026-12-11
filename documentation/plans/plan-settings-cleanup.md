# Settings Cleanup Plan

**Audience:** Thomas, who decided how settings are organised on 2026-12-11. experience-design builds the shared
settings place and moves each level onto it; server-development extends the form check; each module's agent is told
when its settings move; content-manager documents once Thomas calls for it.

**Status:** decided 2026-12-11; steps 1 to 4 merged, and three decisions changed after Thomas used them live (7, 9 and 10, the same day). Decisions 11 to 15 (the Layout section, Opens first, remembering the last tab, "Your" in titles, the setting also in the tabs sheet) were added the same day after he used the live Configuration panel; they are one try build, in "Build: Layout and You", not yet built. Decision 16 (Manage, Profile and the host console fill the page, not a centred column) was added the same day after he saw Manage at 2000 px; it is one try build, in "Build: pages fill the width", not yet built. From Thomas, 2026-12-11, with a screenshot of the
space Configuration panel's Details tab: "Core: Settings: I would like to clean this panel (all of them) up", then the
same day: "the details page is just part of the issue. I want the whole thing reorganized." He settled the organising
principle after seeing a mockup (the Space, Environment and Host places at 420 px, wide and phone; the panel is now about 640 px, decision 9). Builds on
[plan-form-standard](plan-form-standard.md) (the field pieces, its step 1 built) and replaces the tabs of
[plan-setup-panel](plan-setup-panel.md) (the locked Save bar stays).

**Scope:** the whole settings system: the space's Configuration panel, Manage (the environment), the host console,
and the Profile, module and template settings pages brought onto the same skeleton.

## What it is today

The field look is shared already: `.sdk-field`, `.sdk-label`, `.sdk-hint`, `.sdk-section`, `.sdk-choice-row`,
`.mf-switch` (the segmented switch) and `.sdk-switch` (`public/sdk/system.css:2604-3060`, the form block in
`public/style.css:885-1060`), and the locked Save bar is `public/action-bar.js`. The settings panels mostly do not use
the field pieces; they draw their own.

| Panel | Where | Field pieces used | Its own |
|---|---|---|---|
| Configuration (Set up), all six tabs | `public/space-setup.js` | `.sdk-choice-row`, `.sdk-switch`, action bar | `.setup-section`, `.setup-heading` as the label, `.setup-field`, 48 `.hint` lines |
| Manage (owner) | `public/admin.html`, `public/admin.js`, `public/manage-tabs.js` | action bar | `.panel`, `.fields`, 87 + 45 `.hint` lines |
| Profile | `public/profile.html`, `public/profile.js` | a few `.sdk-field` | `.panel`, `.fields`, 36 `.hint` lines |
| Host console | `public/host.html`, `public/host.js` | `.sdk-choice-row` | `.fields`, its own disclosures |
| Module settings | `public/module-settings.js`, `public/module-config.html` | `.sdk-choice-row` | `.module-setting`, 38 `.hint` lines, two `<details>` |
| Template settings, overridable words, permissions, Modules page | `public/template-pages.js`, `public/template-fields.js`, `public/host-templates.js`, `public/admin.js` | `.sdk-choice-row` | `.tp-*`, `.tf-*`, 27 `.hint` lines, two `<details>` |

The problems, seen in the Details tab:

- **A helper under every field, most of them saying nothing new.** "Shown with its name on Home."
  (`space-setup.js:502`), "Shown in the bar and on Home." (`:503`), "A line or two about this project." (`:504`),
  "The icon on the launch link's button." (`:518`).
- **Explanations a paragraph long.** The welcome note's help is four clauses with a markup guide (`:506`); How often's
  explains every choice in three sentences (`:513`); the Layout tab's is five sentences (`:693`).
- **Two helper styles.** `.hint` is `--text-dim` at `--text-12` with `pre-line` (`style.css:1720`); `.sdk-hint` is
  `--text-muted` at `--label-size` (`system.css:3040`). The panels use the first, the forms the second.
- **Labels in capitals.** `.setup-heading` (`style.css:8797`) is a section title used as each field's label, so every
  field looks like a new section, and the line between each one (`style.css:8788`) cuts the tab into slices.
- **How often is five rows**: four radios, a number on the fourth, and its own paragraph (`:507-513`).
- **The preview is a button under the help**, far from the text it previews (`:506`).
- **A note at the top of each tab** ("Saved with Save. Delete happens at once.", `space-setup.js:84-90`) says what the
  bar already shows.
- **Six disclosures, each its own**: `.credit-text`, `.module-findings-more`, `.follows-public`, `.follows-install`,
  `.tp-fold` and `.te-module-display` (`style.css:4748`, `5149`, `5356`; `module-settings.js:106`, `:141`;
  `host.html:391`).

## Decisions

All Thomas, 2026-12-11.

1. **Three kinds of settings, the same three at every level** (Space, Environment, Host): the thing overall; each
   module in it, with one place per module holding that module's settings, wherever they are stored; and the person,
   in it ("You"). Module and Me are not levels; they are kinds inside each level. **The name test:** a person looks
   for a setting under the name of the thing it belongs to, so a setting with a module's name in it lives under that
   module. Reason, in Thomas's words: nobody thinks "I need a Calendar setting, I'll look in Phases". A person's
   settings for everywhere (picture, sign-in, look, pictures in the call, their own calendars) stay on the Profile
   page, linked from the You group.
2. **The space's own sections:** Basics, People, Phases, Layout, Tags and AI.
   - Phases holds names and dates only; how a phase is measured is a setting of the module that measures it.
   - Layout keeps that name (not Tabs). AI is its own section. Layout lists the tabs, each with its pin (decision 11);
     it has no Opens first and no First visit part (decision 12).
   - Delete is not a section: it is a button in the locked bar, at the left end, with Cancel and
     Save at the right, with its own confirmation, on every settings place where deleting exists (see decision 10).
   - The call settings go under Conference; Budget's target and currency under Budget; the published-calendar switch
     under Calendar; Project's, Goals' and Polls' settings under their own modules.
   - Calendar's and Goals' "Open on" stay under their modules, headed "Just for you", not under You.
3. **The layout:** a side list of sections, one section shown at a time, the locked bar at the bottom; on a phone the
   list becomes a selector at the top. It replaces the tabs. The list has headed groups: the thing's own sections;
   "Lists" (Environment and Host only); "Modules" (one row per module that has settings); "You".
4. **The first view shows everything, tidier, with no "Advanced" hiding.**
5. **Long help goes behind a shared "More" disclosure**, not a tooltip and not cut. Reason: it opens on tap and
   keyboard, so it works on a phone and with a screen reader.
6. **A helper is one sentence of at most 60 characters, and a tool checks it** (`tools/check-forms.mjs`). Reason:
   without a check, the paragraphs come back.
7. **Field labels are sentence case; How often is a segmented switch; the welcome note has a Preview button.** The
   button opens the real welcome dialog, as a member sees it, from the current draft text (unsaved included), and
   closing it does not mark it seen. Changed 2026-12-11 from Write | Preview, which only flipped the note to read-only.
   Thomas: "preview used to actually launch it and show it in the system... that was great... now it just flips the
   note to read only... that is useless."
8. **This plan takes over [plan-form-standard](plan-form-standard.md)'s steps 10 and 12** (Set up; Manage, the
   profile, the host console, module settings and the AI settings), so they are not built twice. The Phases sheet
   stays that plan's step 11.
9. **The places are roomier (2026-12-11).** The space Configuration panel is about 640 px wide on a desktop window,
   not 420 px, with a wider list column, and no section name in the list is cut off with an ellipsis. Thomas: "there
   is no reason to '...' on Conference and also to have the settings panel so slim. it feels claustrophobic."
10. **The Delete button names the thing and sits at the left (2026-12-11).** In the space Configuration panel's locked
    bar it says "Delete" plus the template's word for a space (default "Delete space"; the travel template "Delete
    trip"), at the left end of the bar, with Cancel and Save at the right. Thomas: "the delete button should say
    'Delete Space' and be left justified".

11. **Layout section, one control per tab (2026-12-11).** A tab row in Layout has its name, a pin icon button and
    the two arrows. The arrows lose the words "Move up" and "Move down" (they stay icon buttons, with an accessible
    name). The "Show in the bar" switch and the sentence "Pinned: kept in the bar for everyone" go. "Show in the bar"
    and "pinned" were the same thing (a tab the owner shows is pinned for everyone), so the pin icon is the one
    control, with two states: pinned (shown in the bar for everyone) and not pinned. Thomas: "the modules page looks
    a little chaotic. i do not think we need the words 'move up/down'. also, we have the pin icon... just give it two
    states and lose the sentence below and the switch -- having both is odd." The same goes for the tabs sheet
    (`public/manage-tabs.js`, where a person arranges their own tabs): its arrows are icon-only too, for consistency,
    and the pages lane has already done it.
12. **Opens first goes away (2026-12-11).** The first tab in the bar opens first. The per-tab "Opens first" radio, the
    "None: the first tab opens first" row and the whole "First visit" part of Layout are removed, and with them the
    space's stored `defaultLayout`. A template's order of tabs decides what opens first (`workspace.tabs`; Gaming
    already lists the Conference first). Thomas: "Opens first... is confusing. is that literally just the very first
    time someone joins? then after we remember their last view? That is a lot of code and UI for little value...
    Instead: first position opens first."
13. **Remembering the last tab is a person's setting, off by default, in the You group and in the tabs sheet (2026-12-11).** In the space
    panel's You group, under Tabs, and also in the tabs sheet (decision 15): "Remember the last tab I used", one line, long help behind More if any. Off: every
    entry opens the first tab in the bar. On: entry opens the tab the person last used in that space (today's
    behaviour, which is always on for a signed-in person). A guest has no remembered tab and always opens the first.
    It is stored per person per space, not on the global Profile page. Thomas first said "profile setting", then
    corrected: "sorry, not profile, i meant the 'you' section." No migration (the product is not released): old
    stored `defaultLayout` values are dropped on load. A template's `workspace.opensFirst` is already refused today
    (`workspace takes only shared and tabs.`, `server/templates.js:344`, after
    [plan-template-tab-list](plan-template-tab-list.md)), so templates need no change.
14. **"Your" is dropped from the You group's titles (2026-12-11).** It is implied. In the space panel "Your tabs"
    becomes "Tabs" and "Your call" becomes "Call" (Profile stays "Profile"); in Manage and the host console "Your
    account" becomes "Account". A lede or helper may still say "your" where a sentence reads naturally; only titles and
    list labels change. Thomas: "we can lose the 'your' in the titles... it is implied".
15. **"Remember the last tab I used" is also in the tabs sheet (2026-12-11).** Decision 13's setting is reachable by
    everyone, because a member has no Configuration panel and so cannot reach the You group's Tabs. It is also in the
    tabs sheet (`public/manage-tabs.js`, where a person arranges their own tabs): the same switch, drawn from one
    shared piece in both places, and saved at once through `PUT /api/spaces/:id/remember-last`. Thomas picked "Also in
    the tabs sheet" over the Profile page or leaving it as it was.
16. **Manage, Profile and the host console fill the page (2026-12-11).** The section list sits flush at the left edge
    of the window under the top bar, sticky; the section area takes the rest of the width; and a section's own content
    keeps a readable width, left-aligned beside the list. They are not a centred column. At 2000 px wide the 1120 px
    centred column left empty bands on both sides. It is one rule in the shared place CSS (`public/sdk/system.css`,
    with the `.admin:is(.manage, .profile-page)` block in `public/style.css`), not one per page. The space
    Configuration panel does not change: it is a dialog that fills its own frame. Thomas: "this layout makes zero
    sense. Why is it not like the rest of the site?" and "a centered left rail is odd".

Taken on the planner's lean (Thomas can change any of them):

- Tags and Service terms stay with the thing overall: tags are shared by every module, and the terms cover several.
- No personal settings are invented for a space (notifications, "where I open first"): the code has none today.
- A module setting stored one level up (Budget's categories, when polls close) shows in the space's module place as
  a link to its place one level up, never as a copy. Only owners and the admin are shown that link; a moderator is not
  (Thomas, 2026-12-11).
- The bar hides on a section with nothing to save (only actions that happen at once, such as an invite link).
- The note at the top of each tab ("Saved with Save") goes; an action that happens at once says so on itself.
- "(optional)" stays on labels for now (the form standard left it as an assumption).
- **The Environment's list** (24 rows in the mockup) is shortened three ways: **Turn on** moves to the top of the
  Modules group, since it is about modules (the name test); **Welcome** joins Basics, as in the space; **Theme** and
  **Reactions** become one **Look** section. Its own group is then Basics, Sign-in, Joining, Language, Look, Roles,
  Agents, Template and AI; modules without a place of their own stay under **Others**.

## The design

**One settings place, the same skeleton at every level:**

```
+--------------+--------------------------------------+
| BUG SQUASH   | Basics                               |
|  Basics      | What this space is, and what people  |
|  People      | see first.                           |
|  Phases      |                                      |
|  Layout      | ABOUT                                |
|  Tags        |   Picture  [img] Choose   Remove     |
|  AI          |   Name     [Bug Squash          ]    |
| MODULES      | WELCOME NOTE          [Preview]       |
|  Conference  |   [text ...                     ]    |
|  Calendar    |   599 of 4000. Bold, italic... More  |
|  Budget      |   How often Off|Once|Every visit|... |
|  Project ... | TEMPLATE ...   LAUNCH LINK ...       |
| YOU          |                                      |
|  Tabs        |                                      |
+--------------+--------------------------------------+
| Delete space             Cancel   Save              |
+-----------------------------------------------------+
```

- **The places:** the Space (the Configuration panel, about 640 px, and a wide page), the Environment (Manage) and the Host
  (the console). Each level's three kinds are the list's groups. Profile and the module and template settings pages
  use the same section skeleton without a list of levels.
- **A section:** its name, a one-line lede, then `.sdk-section` groups of `.sdk-field` rows.
- **A module place:** that module's settings for this level; a "Just for you" group for the person's own choice; a
  link to the same module one level up when part of it is set there.
- **Pieces:** `.sdk-hint` for helpers (`.hint` leaves settings); `.sdk-more` for long help; `.mf-switch` for two to
  four short choices; `.sdk-choice-row` and `.sdk-switch` for switches; a Preview button on the welcome note.
- **On a phone:** the list is a selector at the top, the section below, the bar at the bottom; fields keep the form
  standard's 44 px; a segmented switch that doesn't fit wraps and never scrolls sideways.

**The helper rule:** one sentence, at most 60 characters (one line in the section's column). None where the label says enough.
Never repeat the label, and never say where something shows unless people couldn't guess it. Longer words go behind
More. Words follow CLAUDE.md, "Words a person reads".

## The contract

- **The settings place** (`public/sdk/system.css`, the form block in `public/style.css` and `public/sdk/host.css`, and
  one shared script in `public/`): the side list with its headed groups and the phone selector; the section skeleton
  (name, lede, groups); `.sdk-more`; the Preview button (all that is left of Write | Preview); the locked bar from
  `public/action-bar.js` with a Delete slot.
  It goes on the Design System page beside Forms.
- **Where a setting is stored does not change.** Space fields stay on `PATCH /api/spaces/:id`, module settings keep
  their scope (`space`, `environment`, `person`) in each module's `module.json`, and Manage and the host console keep
  their routes. Only where a setting is drawn moves. No route, field or status code changes.
- **Who sees what does not change:** a moderator still sees only what the server lets them change today.
- **The check:** `tools/check-forms.mjs` gets two rules for a place that has moved: a helper holds at most 60
  characters of fixed text (a template word counts as its default), and no `.hint`, `.setup-heading` or `.setup-field`
  is left. A module's own setting hints in `module.json` join the rule when that module has been fixed (a "not yet"
  list, as the check has for forms).

### Reuse check

| Piece | Core has | Which | Why |
|---|---|---|---|
| Field, label, helper, group | `.sdk-field`, `.sdk-label`, `.sdk-hint`, `.sdk-section` | 1, use it | Built for the form standard |
| Choice of a few, switches | `.mf-switch`, `.sdk-choice-row`, `.sdk-switch` | 1, use it | Already the standard pieces |
| Module settings drawn from a manifest | `renderModuleSettings` in `public/module-settings.js` | 1, use it | It already draws each module's settings by scope; it is called per module place |
| Locked bar | `public/action-bar.js` | 2, extend it once | It has Save, Cancel and Discard; it gains the Delete slot (at the left, named for the thing) and hiding when nothing can be saved |
| Side list of sections | Tabs in each panel (`space-setup.js`, `manage-tabs.js`, the console's own) | 2, extend core once | Three copies of section switching become one piece |
| "More" disclosure | Six local copies (`style.css:4748`, `5149`, `5356`; `module-settings.js:106`, `:141`; `host.html:391`) | 2, extend core once | Every place needs it; the copies move onto it |
| Preview button | `public/welcome-note.js` shows the welcome dialog from the saved note and marks it seen | 2, extend core once | It gains a way to show the dialog from given draft text without marking it seen; the two welcome notes (space and environment) use it |
| Helper length check | `tools/check-forms.mjs` | 2, extend it | It already reads moved forms |
| One pin control for a tab, a remembered tab | `tabs.hide`, `store.layouts` (`last`), `PUT .../last-layout`, the `.sdk-switch` | 1, use it | The pin is the same write as Show in the bar; the flag sits beside `last` in `layouts.json` and the same switch in the You group and the tabs sheet; one shared piece, nothing else new is drawn |
| Tooltip for help | `public/tooltip.js` | Not used for help | It labels controls and doesn't open on tap |

## Left to build, in order

Each step is a try build of its own pull request, all core, with the scoped checks named.

1. **The settings place and the Space's own sections.** The shared piece (side list with groups and the phone
   selector, section skeleton, field row, More, the welcome Preview button, segmented switch, the bar with its Delete slot), its
   Design System page, and the helper rule in `check-forms.mjs`. The Configuration panel moves onto it with Basics,
   People, Phases, Layout, Tags and AI, and Delete in the bar. experience-design; server-development for the check.
2. **The Space's module places and You.** Conference (the call settings), Calendar (the published calendar, Open on),
   Budget (target and currency), Project, Goals, Polls and the others with settings move off the old tabs; links one
   level up where part is set there; the phase measure moves to the measuring module. The forms are drawn by core from
   the manifests, so no module code changes; a module whose setting words break the helper rule is told through its
   module agent and fixes them in its own lane with a patch bump. You: Tabs, Call (your pictures and call in this
   space) and the link to Profile (titles as decision 14). experience-design.
3. **The Environment (Manage)** on the same piece: its own sections (grouped as above), Lists, Modules (with Turn on,
   Stream's access key moving to Stream) and You. experience-design.
4. **The Host console** on the same piece: Host, Host admins, AI, Service terms; Lists; Modules (Maps files, the flight
   schedule under Itinerary); You. experience-design.
5. **Profile, and the module and template settings pages** brought onto the section skeleton; the old classes and the
   local disclosures go. experience-design.

## Build: Layout and You (decisions 11 to 15)

One try build, two lanes built at once from the contract below. Core, so no module changes and no independent review.

**The contract between the lanes**

- **The setting.** A boolean, `rememberLast`, per person per space, default `false`. Only the signed-in person sets
  it, for themselves; the person comes from the session, never from the request.
- **Where it is stored.** In `layouts.json` (`server/layouts.js`), beside the person's `last`, which it governs:
  `spaces[<space id>].remember[<user key>] = true`, written only while true. Reason: `last`, `lastLayoutFor` and the
  route that writes it already live there, and `forgetPerson`, `forgetSpace`, `remove` and `exportLayouts` already clean
  or leave out `last`; `remember` joins each of them (personal state, so it stays out of an environment's copy). The
  other place a per-space preference lives, `user.spaces[<id>]` (`setSpacePrefs`), is for pictures and permissions, and
  its route is gated on picture rights.
- **`PUT /api/spaces/:id/remember-last` `{ remember: boolean }`** answers `200 { remember }`. A guest gets `403`; a
  non-boolean gets `400`; an Aside, a missing space and a space the person is not in answer as the other layouts routes
  do. Turning it off also deletes the person's stored `last` for that space. No DELETE and no way to read anyone else's.
- **`GET /api/spaces/:id/layouts`** gains `rememberLast: boolean` (left out for a guest), answers `last` only while it
  is true, and loses `defaultLayout`. `firstVisit: { layout }` stays and now means "the first tab in this viewer's
  bar" (for a guest, the first shared workspace shown), the same as `layout` for `GET /api/modules/for-space`, which
  also loses `defaultLayout`.
- **`PUT /api/spaces/:id/last-layout`** while the setting is off writes nothing and answers `409`
  (`Remembering the last tab is off.`); the page does not send it while off, and drops a refusal quietly as today.
- **`PATCH /api/spaces/:id`** no longer takes `defaultLayout`; `tabs` stays. A body with `defaultLayout` is
  ignored for an owner and `403` for a moderator (it leaves `MODERATOR_SPACE_FIELDS`).
- **The page's order of what opens** (`firstVisitLayout()` in `public/opens-with.js`) does not change: the person's
  `last` wins, else `firstVisit.layout`. It works because the server now sends `last` only while the setting is on.

**(A) server-development, `server/`, the shipped templates and their checks**

- Remove `defaultLayout`: its handling in `Store#updateSpace`, the stored key and its load (`store.js`, the
  `defaultLayoutOf` helper), `workspaceSeed()` and the template reset (`templates.js` `resetTabs`) returning it, the
  deletion of a default in `DELETE .../layouts/:id`, the `'default'` kind of workspace notice, `MODERATOR_SPACE_FIELDS`,
  and the `SPACE_FIELDS` list in `server/environment-export.js`. Old stored values are simply not read.
- `firstVisitFor()` (`server/index.js`) answers the first tab in the viewer's bar.
- Add `remember` to `server/layouts.js` (load, `tidy`, `forgetPerson`, `forgetSpace`, `remove`, the export), the
  `remember-last` route, and `rememberLast` / the gated `last` in `GET .../layouts`.
- `workspace.opensFirst` is already refused (`WORKSPACE_KEYS`); no template data changes. The seven shipped templates
  already list their first tab first (Gaming, Mentoring and Social the Conference; Education, Projects, Travel and School
  their shared workspace), and the seed gave that tab as the default, so the order stays as it is. The seven demo
  templates have no `workspace`.
- The checks that read the old fields: `check-layouts`, `check-layout-tabs`, `check-pinned-workspaces`,
  `check-reset-tabs`, `check-template-seed`, `check-template-switch`, `check-templates`, `check-workspace-notice`,
  `check-environment-export`, `check-restore-layout`, `check-space-erase`, `check-space-templates`, and any other
  `tools/check-*.mjs` that names `defaultLayout` (found with `grep`). New cases: the flag's route, its default, the
  guest `403`, `last` hidden while off, the first tab in the bar as the first visit.

**(B) experience-design, `public/`**

- `public/space-setup.js`: the Layout section's rows become name, pin icon button (two states, `aria-pressed`, a
  tooltip "Pinned: shown in the bar for everyone" / "Not pinned") and two arrow icon buttons with accessible names;
  the "Show in the bar" switch, the "Pinned: kept..." sentence, the "Move up" and "Move down" words, the Opens first
  radios, the None row and the First visit group go, with `defaultLayout` in the draft, the patch, the moderator field
  list and the field map. The pin writes `tabs.hide` as the switch did.
- The You group: "Tabs" gets the "Remember the last tab I used" switch (`.sdk-switch`, saved at once through
  `PUT .../remember-last`, not by the locked bar, since a person's own choice is not the space's draft). The tabs
  sheet (`public/manage-tabs.js`) gets the same switch (decision 15), one shared piece drawn in both places that reads
  `rememberLast` from `GET .../layouts` and writes through the same route, so a member without a Configuration panel
  can reach it. "Your call" becomes "Call"; the Manage and host console list labels "Your account" become "Account" (`public/host.js`,
  `public/admin.js`).
- `public/space.js`: read `rememberLast` from `GET .../layouts`; send `PUT .../last-layout` only while it is true; drop
  `defaultLayout` from the list and from the refresh after a save. `public/opens-with.js`, `public/canvas.js`,
  `public/composites.js` and `public/tab-list.js` lose their comments and fields about Opens first.
- `public/host-templates.js` and Manage's template editor (`public/template-pages.js`) lose any Opens first words
  (their tab list already decides the order). The Design System page example of a tab row follows the new row.
- The checks that read the old interface: `check-setup-tabs`, `check-layout-tabs`, `check-nav`, `check-canvas`,
  `check-restore-layout`, `check-projects-tab`, `check-template-pages-b`, `check-facts`, plus `check-forms.mjs` and the
  design-system scenario.

**The manage-tabs sheet** (`public/manage-tabs.js`, where a person arranges their own tabs): its arrows become
icon-only with accessible names, like the Layout section's (decision 11; the pages lane has already done this), and it
gains the remember switch (decision 15). Nothing else in it changes.

## Build: pages fill the width (decision 16)

One try build, experience-design, core (`public/`), no server change and no independent review. The rule goes in the
shared place CSS once, so Manage, Profile and the host console all get it.

- The 1120 px cap on `.admin:is(.manage, .profile-page)` (`public/style.css`) goes. The page does not centre a column.
- The list (`.sdk-place-nav`) sits flush at the left edge of the window under the top bar, sticky, at its own width;
  the section area (`.sdk-place-body`) takes the rest of the width. The page scrolls, as now.
- A section's own content keeps a readable width (a maximum on the section, in the shared place CSS) and is left-aligned
  beside the list, so a wide window leaves empty space at the right and not in two bands.
- The host console (`public/host.html`, `public/host.js`) gets the same rule through the shared place; nothing is set
  per page.
- The space Configuration panel and the Design System example of it do not change.
- A phone keeps the selector at the top, as decision 3.

## Verify

- Every step: `node tools/check-forms.mjs`, `node tools/check-spacing.mjs`, `node tools/check-type-scale.mjs`,
  `node tools/check-no-raw-colours.mjs`, `node tools/check-action-bar.mjs`, and `npm run check:forms` where Chromium is
  present.
- Step 1 also: `node tools/check-design-system.mjs --scenario=1280:light`, `node tools/check-setup-tabs.mjs`,
  `node tools/check-setup-links.mjs`, `node tools/check-welcome-note-page.mjs`, `node tools/check-phases.mjs`,
  `node tools/check-layout-tabs.mjs`, `node tools/check-tags.mjs`, `node tools/check-space-erase.mjs`.
- Step 2 also: `node tools/check-call-setup.mjs`, `node tools/check-call-settings.mjs`, `node tools/check-budget.mjs`,
  `node tools/check-phase-measure.mjs`, and `npm run check:module -- <id>` for any module told to change.
- Steps 3 and 4 also: `node tools/check-admin-load.mjs`, `node tools/check-ai-manage-tab.mjs`,
  `node tools/check-host-console.mjs`, `node tools/check-template-pages-b.mjs`.
- Step 5 also: `node tools/check-person-theme.mjs`, `node tools/check-secret-setting.mjs`.
- Decisions 11 to 15 (the try build): the checks named in lanes A and B, then `node tools/check-forms.mjs`, `node
  tools/check-design-system.mjs --scenario=1280:light` and `npm run check:docs`. Seen in a browser on the local server:
  the pin toggles and saves with Save; with the setting off a return visit opens the first tab, with it on the last
  one; a guest opens the first. The switch is in the tabs sheet too, shown to a member who has no Configuration panel, and
  flipping it in either place shows in the other and saves at once (`PUT .../remember-last`; `check-layouts` for the
  route, `check-forms.mjs` for the one shared piece). Two browsers are needed to see the setting follow a person, and a real call is not
  needed.
- The welcome Preview button opens the real dialog from unsaved text, and closing it does not mark the note seen
  (`node tools/check-welcome-note-page.mjs`, then seen in a browser).
- Seen in a browser on the local server at a desktop width (the Configuration panel about 640 px, no section name cut
  off in the list), wide and 390 px, light and dark, against the mockup.
- Decision 16: `node tools/check-forms.mjs`, `node tools/check-spacing.mjs`, `node tools/check-admin-load.mjs`,
  `node tools/check-host-console.mjs`, `node tools/check-design-system.mjs --scenario=1280:light` and
  `npm run check:docs`. Seen in a browser on the local server at 2000 px, 1280 px and 390 px, light and dark, on Manage,
  Profile and the host console: the list flush at the left edge and sticky, the section content left-aligned at a
  readable width, no centred column.
- Nothing here needs a LiveKit call. Conference's settings are checked as settings, not in a real call.

## What is not decided

Nothing blocks the build. For later, and not part of these steps:

- **The moderator's view:** decided and drawn. Thomas, 2026-12-11 (recorded in [plan-timesheets-invoicing](plan-timesheets-invoicing.md), decision 7): a moderator cannot read environment-level data, owner and admin only. A moderator's module places show space and person settings only, never environment ones, and the "For the whole environment" link is for owners and the admin. The view shipped: Phases, Layout, Tags, the module places and You; no Basics, People, AI or Delete. Still open: whether the server, and not only the page, refuses a moderator an environment-scope key of a module (today it counts a moderator as a member there). For Invoices, what a moderator can then do is decided: draft lines only (decision 8 of the timesheets plan).
- **Template editors** that span Manage and the host console.
