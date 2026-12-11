# Settings Cleanup Plan

**Audience:** Thomas, who decided the three questions on 2026-12-11. experience-design builds the shared pieces and moves
each panel onto them; server-development extends the form check; content-manager documents once Thomas calls for it.

**Status:** decided 2026-12-11 (Thomas took the planner's lean on all three questions); nothing built. Widened
the same day to the whole settings system (see Scope); the build waits for Thomas's reaction to the mockup. From Thomas, 2026-12-11, with a
screenshot of the space Configuration panel's Details tab: "Core: Settings: I would like to clean this panel (all of
them) up". He asked for it simple and fast: one small design, built once in shared pieces, then panel by panel. Builds
on [plan-form-standard](plan-form-standard.md) (the field pieces, step 1 built) and
[plan-setup-panel](plan-setup-panel.md) (tabs and the locked Save bar, built).

**Scope:** widened by Thomas on 2026-12-11: "the details page is just part of the issue. I want the whole thing
reorganized." The plan now covers the whole settings system by level (decisions 4 to 6), not only the Details tab. The
audit and the design below were written for the panels; the build order and the step list will be rewritten after
Thomas reacts to the mockup.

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

Thomas, 2026-12-11, each taking the planner's lean:

1. **Long help goes behind a shared "More" disclosure** (`.sdk-more`), not a tooltip and not cut. Reason: it opens on
   tap and keyboard, so it works on a phone and with a screen reader, and nothing is lost.
2. **A tool checks the helper rule:** one sentence of at most 60 characters (`tools/check-forms.mjs`). Reason: without
   a check, the paragraphs come back.
3. **This plan takes over [plan-form-standard](plan-form-standard.md)'s steps 10 and 12 for the settings panels** (Set
   up; Manage, the profile, the host console, module settings and the AI settings), so they are not built twice. The
   Phases sheet stays that plan's step 11.

Thomas, 2026-12-11, widening the plan ("I want the whole thing reorganized"):

4. **Settings are organised by level.** Settings live where the thing lives: Host, Environment, Space, Module and Me.
   Each level has one settings place, and every one has the same skeleton. Reason: a person finds a setting by
   asking what it belongs to, and one skeleton is learned once.
5. **The layout: a side list of sections, one section shown at a time, the locked Save bar at the bottom.** On a
   phone the side list becomes a selector at the top. This replaces the tabs.
6. **The first view shows everything, tidier, with no "Advanced" hiding.** Decisions 1 to 3 and the small choices
   below stand: long help behind "More", a helper of one line of at most 60 characters, sentence-case labels, How
   often as a segmented switch, Write | Preview.

Taken on the planner's lean (small; Thomas can change any of them):

- The note at the top of each tab goes.
- Field labels are sentence case; only section titles stay in capitals.
- How often is a segmented switch, with the number shown only for "Every".
- The preview is a Write | Preview switch on the field, not a button under it.
- "(optional)" stays on labels for now (the form standard left it as an assumption).

## The design

One look for every settings panel, made of pieces that mostly exist.

- **Field:** `.sdk-field` with a sentence-case `.sdk-label`. No capitals per field.
- **Section:** `.sdk-section` with its capital title groups related fields. A tab has two to four sections, not one
  section per field.
- **Helper:** `.sdk-hint` only; `.hint` leaves the settings panels. The helper rule is below.
- **More:** one shared disclosure, `.sdk-more`, a quiet "More" link under a helper that opens the longer words in
  place. It works by tap and keyboard, so it suits a phone, which a tooltip does not. The six disclosures above move
  onto it.
- **Choice of a few:** `.mf-switch` (segmented) for two to four short choices; `.sdk-choice-row` for switches.
- **Write and Preview:** a text field that can be previewed carries a Write | Preview `.mf-switch` on its label line;
  the preview replaces the field in place.
- **Save bar:** `action-bar.js` as it is. The note at the top of each tab goes. Anything that happens at once says so
  on its own control.

**The helper rule:** a helper is one sentence of at most 60 characters (about one line in a 420 px panel). There is no
helper where the label already says enough. Never repeat the label, and never say where something shows unless people
couldn't guess it. Longer words go behind More. Words follow CLAUDE.md, "Words a person reads".

**On a phone:** the panel is already a full-screen sheet. The pieces keep their phone sizes from the form standard
(44 px fields); a four-way `.mf-switch` that doesn't fit wraps to two lines and never scrolls sideways.

### The Details tab, before and after

Before: ten slices, one per field. Each has a capital label, a helper under it, and a line under that. The welcome
note has two paragraphs of help and a Preview button. How often is five rows and a paragraph.

After:

```
ABOUT
  [picture]  Choose a picture   Remove
  Name          [Bug Squash                    ]
  Description   [                              ]
WELCOME NOTE                         Write | Preview
  [ text ...                                   ]
  599 of 4000. Bold, italic, lists and links.  More
  How often   Off | Once | Every visit | Every [5]
TEMPLATE
  Template      [Projects                    v ]
  Its words, phases and module names.          More
LAUNCH LINK
  Link          [https://...                   ]
  Icon          [] [] [] [] [] [] []
---------------------------------------------------
                                  Cancel   Save
```

The number box shows only when "Every" is chosen. The markup guide and the How often details sit behind More. The
picture, name and description lose their helpers.

## The contract

- **Shared pieces** (`public/sdk/system.css`, the form block in `public/style.css` and `public/sdk/host.css`):
  `.sdk-more` added (a styled native `<details>`); the Write | Preview pattern drawn from `.mf-switch` and the welcome
  note's renderer (`public/welcome-note.js`); nothing else new. They go on the Design System page beside Forms.
- **Each panel:** `.sdk-section` and `.sdk-field` in place of its own classes; `.hint` becomes `.sdk-hint` that keeps
  to the rule, or goes; long words move behind `.sdk-more`; ids, routes, API fields and stored keys stay as they are.
- **The server:** nothing changes. No route, field or status code moves.
- **The check:** `tools/check-forms.mjs` gets two rules for a panel that has moved (its markup says `sdk-form`): a
  `.sdk-hint` holds at most 60 characters of fixed text (a word from the template counts as its default), and no
  `.hint` or `.setup-heading` is left.

### Reuse check

| Piece | Core has | Which | Why |
|---|---|---|---|
| Field, label, helper, section | `.sdk-field`, `.sdk-label`, `.sdk-hint`, `.sdk-section` | 1, use it | Built for the form standard; the panels only need to move onto it |
| Choice of a few, switches | `.mf-switch`, `.sdk-choice-row`, `.sdk-switch` | 1, use it | Already the standard pieces |
| Locked Save bar | `public/action-bar.js` | 1, use it | Already on every settings surface |
| Disclosure ("More") | Six local copies, no shared piece | 2, extend core once | Every panel needs it; the six copies move onto `.sdk-more` |
| Write and Preview | `public/welcome-note.js` renders; no shared switch-to-preview | 2, extend core once | The welcome note first; template words and module settings with text fields would use it too |
| Helper length check | `tools/check-forms.mjs` | 2, extend it | The form check already reads moved forms; a new check would read the same files |
| Tooltip for help | `public/tooltip.js` | Not used for help | It is for control labels and doesn't open on tap; help on a phone needs a tap |

## Left to build, in order

Each step is a try build: one builder, one pass, its scoped checks, no module version changes (all core).

1. **The pieces and the Details tab.** Add `.sdk-more` and the Write | Preview pattern; extend `check-forms.mjs` with
   the two rules; move the Configuration Details tab as above and drop the tab notes. experience-design, then
   server-development for the check.
2. **The rest of Configuration:** Members, Phases, Call, Layout, Modules. experience-design.
3. **Manage, Profile, the AI settings and the host console.** experience-design.
4. **Module settings, template settings, overridable words, permissions, the Modules page**; the six local disclosures
   go. experience-design.

## Verify

- Each step: `node tools/check-forms.mjs`, `node tools/check-spacing.mjs`, `node tools/check-type-scale.mjs`,
  `node tools/check-no-raw-colours.mjs` and `npm run check:forms` (measured, where Chromium is present). Step 1 also runs
  `node tools/check-design-system.mjs --scenario=1280:light`, `node tools/check-welcome-note-page.mjs` and
  `node tools/check-setup-tabs.mjs`. Steps 3 and 4 also run `node tools/check-host-console.mjs` and
  `node tools/check-template-pages-b.mjs`.
- Seen in a browser on the local server at 1280 px and 390 px, light and dark: the Details tab against the sketch.
- Nothing here needs a LiveKit call.

## What is not decided

- **The sections of each level, starting with Space**, come from a mockup being made for Thomas now.
- **The build order and the step list** under "Left to build, in order" are from before the plan was widened. They
  will be rewritten once Thomas reacts to the mockup; until then they are not the order to build in.

The small choices under Decisions stand until Thomas changes one.
