# Print Own Page Plan

**Audience:** Thomas decided the approach and the sandbox on 2026-12-11 (decisions 1 and 2). The
builders: experience-design builds the print flow in `public/sdk/host.js`, `public/module-host.js`,
`public/module-actions.js` and `public/sdk/system.css`; server-development changes the module frame's
`Content-Security-Policy` in `server/index.js` and writes the check in `tools/`; each module's own agent (Invoices
first) makes its own print page use what this opens up; content-manager documents once Thomas calls for it.

**Status:** decided 2026-12-11. Steps 1 to 3 are built (status corrected 2026-12-31 by content-manager from the code on `main`; decisions unchanged): the page-mode `@page` and the frame printing its own page (`print.begin` and `print.end` in `public/sdk/host.js`, `allow-modals` in `public/module-host.js`, `tools/check-module-print.mjs`) and Invoices' page breaks (`modules/invoices/src/invoices.css`). Not shown done: step 4 (the other modules' print check) and step 5 (documentation). From GitHub #1657 ("Print cuts a module off; rows sliced across page
breaks; blank trailing pages"). Thomas reported that Documents prints cut "mid-sentence, with the top half on one page
and the bottom half on the next", and Invoices stopped after the "Billed to" label. PR #1658 (merged) fixed the
150 px frame and the space page that printed only its first sheet. Two things stay open on #1657: a row cut across a
page break in a module that runs in a frame, and blank pages at the end of a long invoice. Thomas chose option (a) on
2026-12-11: the module prints its own page. The same day he allowed the browser's own dialogs in a sandboxed frame
(decision 2), so no step is blocked. Drafted by product-planner the same day. In [TODO](../TODO.md) under Planned.

**What was read.** `CLAUDE.md`; issue #1657 and its three comments; PR #1658 and PR #1659 (Invoices 0.1.3, open on
2026-12-11); [plan-timesheets-invoicing](plan-timesheets-invoicing.md) (decision 5, step 6);
[plan-shared-pages-rich](plan-shared-pages-rich.md) for the format. In code, on `main` at `59b45cd1`: `printFrame` in
`public/module-actions.js`; `public/print-paper.js`; the print block and the `.sdk-printing` rules at the end of the
moduleframe block of `public/sdk/system.css`; the print rules in `public/style.css` (the paper colours); `host.standard`
and its `standard` and `printed` handlers in `public/sdk/host.js`; `createFrameBands` (`print`, `answering`),
`print.run`, `startInPage` and the frame's `sandbox` attribute in `public/module-host.js`; `printBlob` in
`public/file-viewer.js`; `runModeOf` in `server/modules.js`; the module file route and its `Content-Security-Policy` in
`server/index.js`; the print code of Documents (0.12.17), Invoices (0.1.2), the Itinerary (`modules/travel`, 0.16.50)
and Whiteboard (0.2.7); `tools/check-print-paper.mjs`. Everything below is **read as code only**; nothing was run.

## Why

A module that runs in a frame prints as one tall picture of its page. The host makes the frame as tall as the page the
SDK measured (`--mf-print-h`) and prints the host's own page, so the paper's edge falls wherever it falls: through the
middle of a table row, through the "Draft" stamp. The module's own `break-inside: avoid` and `@page` rules do nothing,
because its document is laid out once, at full height, and never as pages. The measure is also wrong when the module's
print page is hidden on screen (Invoices shows its sheet only under `@media print`), so a long invoice ends in blank
pages.

A module that runs in the page (every bundled module, by default) prints well already: Documents, 150 lines, breaks
cleanly (verified in headless Chromium on #1658). The broken case is a module in a sandboxed frame: every uploaded
module, and a bundled one an admin has switched to sandboxed.

## What core has today

- **Print, the entry point.** `host.standard.set({ print: { run } })` puts Print in the title bar's menu
  (`public/module-frame.js`, the `module` standard actions). It is the only way Print starts. A pick goes to the module
  as the `standard` event; `run()` draws the module's print page (or answers `false`); the SDK then calls `print.run`.
  The host answers only within a minute of the pick, or ten minutes while the person has just clicked in the page
  (`answering` in `createFrameBands`), so a module cannot print unasked. Ctrl or Cmd P is the browser's own and prints
  the host page as it is.
- **Who uses it.** Documents (its document in `#dl-print`, with an `@page` rule from its page settings in the document's
  head), Invoices (`#inv-print`, shown only under `@media print`), the Itinerary (a sheet to choose what prints, then
  `#print`), Whiteboard (the board as an SVG the width of the paper). None calls `window.print()` itself.
- **The host's print.** `printFrame` marks the frame's ancestors (`.mf-print-path`), hides everything beside them
  (`[data-mf-print-hide]`), puts the page and the frames on white paper in their light mode (`putOnPaper`, the
  `app:theme` event), sets `--mf-print-h` on a frame, calls the host window's `print()`, and puts everything back on
  `afterprint` or on the next pointer or key. The print block of `system.css` does the hiding and the sizing.
- **In the frame.** The SDK adds `.sdk-printing` to its document, measures `documentElement.scrollHeight` and sends it
  as `height`; `system.css` lets `:root.sdk-printing` and `.sdk-slot` run on so the measure is the full page.
- **The sandbox.** A frame is `sandbox="allow-scripts allow-forms"` (`module-host.js`), and the module's files come
  with `Content-Security-Policy: sandbox allow-scripts allow-forms; ...; form-action 'none'` (`server/index.js`). Both
  set the frame's sandbox flags; a flag is lifted only when both allow it.
- **A module in the page** runs in a shadow root of a container (`startInPage`): its `<style>` goes into the shadow
  root. A shadow root's stylesheet does not apply `@page`; Documents works around this by putting its `@page` style in
  the document's head itself.
- **A hidden print frame.** `printBlob` (`public/file-viewer.js`, the Vault's Print) already prints a picture or a PDF
  from a hidden, same-origin frame of the host page, with its own `@page { margin: 10mm }`.

## Reuse check

| Piece | What core has | Which | Why |
|---|---|---|---|
| The Print entry | `host.standard` Print, the menu entry, the `answering` gate | 1, use it | A module's code does not change: `run()` stays its one call. |
| Printing a frame's own page | `print.run`, which prints the host page | 2, extend core once | The SDK prints its own document instead; every framed module gains it, no module carries its own. |
| White paper, light ink | `putOnPaper` and the `.sdk-printing` paper rules in `style.css` | 1, use it | The frame's document goes on paper by the same attributes; the host page is no longer put on paper for a frame. |
| A module's `@page` in the page | Documents' own head style | 2, extend core once | The host lifts a page-mode module's `@page` rules into the head while it prints, so Documents' workaround is no longer needed for a fixed rule. |
| The height measure, `--mf-print-h` | the SDK measure and the `iframe` rule | removed | Replaced cleanly; no module reads it. |
| Testing a print | headless Chromium `page.pdf()` (#1658), the live harness of `check-print-paper.mjs` | 1, use it | A new check borrows the harness. |

Nothing here is module-only: Invoices' own work is its print page's CSS, not print machinery.

## Decisions

1. **The module prints its own page** (Thomas, 2026-12-11, option (a) on #1657). The host asks the frame, by a message
   through the SDK, to call its own `window.print()`. The browser then lays the module's document out as pages: it
   breaks natively, and the module's `@page`, `break-inside: avoid`, `break-before` and repeated table heads work.
   Nothing is measured. Rejected: (b) Invoices alone fixes its blank pages (the stopgap in PR #1659), which leaves rows
   cut; (c) core pads to page boundaries itself, which is fragile.
2. **A module in a sandboxed frame may show the browser's own dialogs** (Thomas, 2026-12-11, way A under "The sandbox
   decision"). `allow-modals` goes on the frame's `sandbox` attribute and on the `sandbox` directive of the module file
   route's `Content-Security-Policy`, so the frame can call its own `print()`. Reason: it is decision 1 as Thomas put
   it, it prints exactly what the module drew, and the modules it affects are ones the admin installed, which can
   already draw any lookalike inside their frame. Accepted with it: such a module can also show `alert`, `confirm`,
   `prompt` and a "Leave site?" prompt. Not chosen: way B, the host printing a copy in a hidden frame of its own.

## The contract

### What a module calls

Nothing new. `host.standard.set({ print: { run } })` stays as it is. `run()` draws the print page and answers when it is
ready (or `false` to stop); the module hears `printed` when the page is back. The module's print page is styled with
ordinary CSS, which now works in both run modes:

- `@media print { ... }` for what shows on paper and what does not.
- `@page { size: ...; margin: ... }` for the paper's size and margins. Without one, core's default margin applies
  (small choice 2) and the size is the printer's.
- `break-inside: avoid` on a row, a block or a stamp; `break-before` and `break-after` for its own page breaks.
- `<thead>` repeats on every page by itself; `<tfoot>` likewise.
- Pictures must be loaded before `run()` answers (Documents already waits for them).

### The SDK, in a frame

On the `standard` event for Print:

1. Runs the module's `run()`; stops on `false`.
2. Asks the host `print.begin`. The host answers `true` only inside the `answering` window; `false` stops here.
3. Puts its own document on paper: `.sdk-printing` plus the light mode and the paper attributes `putOnPaper` sets
   (small choice 3).
4. Waits two frames, then calls its own `window.print()`. Only the frame's document prints, laid out as pages.
5. On the frame's `afterprint`, or when the host says the person did something else (step 3 of the host side), it takes
   the paper attributes off, emits `printed` to the module and tells the host `print.end`.

No height is measured and none is sent.

### The SDK, in the page

The module's document is the host page, so the host prints it as today: `run()`, then `print.run` with no height.

### The host

- **A module in a frame.** On `print.begin` inside the window: nothing on the host page changes. No `.mf-print-path`,
  no `[data-mf-print-hide]`, no `putOnPaper` on the host page, no `app:theme` to the other frames: the host page is not
  what prints. It answers `true`. If the frame has not said `print.end` and the person presses a key or a pointer in
  the host page, the host sends the frame `printed` (the phone case, where `print()` returns before printing is done).
- **A module in the page.** `printFrame(frameEl)` as today, without `iframe` and `height`. Added: while it prints, the
  host copies the `@page` rules of the module's own stylesheet into a `<style>` in the document's head and removes it
  afterwards (step 1). The chrome, the rest of the page and its colours are handled as today.
- **The sandbox.** Decision 2: `allow-modals` is added to the frame's `sandbox` attribute in
  `module-host.js` and to the `sandbox` directive of the module file route's `Content-Security-Policy` in
  `server/index.js`. Without it the browser ignores `window.print()` in the frame (the HTML Standard: `print()` returns
  at once when the document's sandboxed modals flag is set; Chrome logs "Ignored call to 'print()'"). The host cannot
  call the frame's `print()` from outside either: the frame has an opaque origin, and `print` is not one of the
  properties a cross-origin window exposes.

### What is removed (clean replacement, no compatibility layer)

- `--mf-print-h`, the `iframe` rule in the print block of `system.css`, and the `iframe` and `height` parameters of
  `printFrame` and of `createFrameBands`' `print`.
- The SDK's `scrollHeight` measure and the `height` field of `print.run`. `print.run` is the page-mode call only;
  `print.begin` and `print.end` are the frame's.
- The `.sdk-printing` rules stay, moved under `@media print`: the frame's document must still run on over the pages
  rather than scroll inside a fixed-height body. Their job changes from "measurable" to "printable".

### What a person sees

- Print in the title bar's menu opens the browser's print dialog showing only the module's print page, as today, on
  white paper in light ink, with a margin round it (today a frame prints to the edge of the paper).
- Rows, stamps and blocks the module marks `break-inside: avoid` move whole to the next sheet; a long table repeats its
  head. No blank sheets at the end.
- Save as PDF is in the same dialog, as today. On a phone the system print sheet opens; the page is put back when the
  person comes back to it.
- Nothing changes on the host page on screen while it prints.

### The modules after

- **Invoices.** Its sheet already shows only under `@media print`, so the blank pages end with step 2 in a frame and
  never happened in the page. Its own step: `break-inside: avoid` on each line and on the Draft stamp, the lines as a
  real `<table>` with a `<thead>` if they are not, and an `@page` margin if it wants one other than core's. PR #1659's
  stopgap (the sheet laid out on screen while it prints, so the measure matches) has no purpose once nothing is
  measured (small choice 6).
- **The Itinerary.** No change expected: its sheet and the ten-minute window work as they are. Checked in step 4.
- **Documents.** In the page: unchanged, and its own `@page` head style keeps working (a document's page settings
  change, so it stays dynamic). In a frame: its head style becomes the frame's own and works natively. Documents draws
  nothing in a sandboxed frame today (the side finding on #1657); that is its own issue, not this plan.
- **Whiteboard.** No change expected. Checked in step 4.
- **The Vault's Print** (`host.library.print`) is a different path and is not touched.

## The sandbox decision

`window.print()` in the frame needs `allow-modals`; there is no flag for print alone. What `allow-modals` permits
besides print: `alert()`, `confirm()` and `prompt()`, and the "Leave site?" prompt on `beforeunload`. It does not permit
popups, top navigation, downloads, same-origin access or form submission, which stay off. The cost falls only on
modules in a frame, which are uploaded modules the admin installed (and bundled ones an admin switched to sandboxed):
bundled modules in the page already have the page's whole power. An uploaded module could then show a native dialog at
any time, not only at Print: one that looks like the browser's own, can ask for a password with `prompt()`, and can
nag with dialogs or a "Leave site?" prompt. The browser marks such a dialog as coming from an embedded page (read, to be
seen live). The host's `answering` gate still governs Print from the menu, but it cannot stop the module calling
`print()` or `alert()` itself. Overriding `alert` in the SDK is not a fence: the module's code runs in the same
document and can get the originals back.

Ways to build decision 1, weighed:

- **A. `allow-modals` on the module's frame (decided, decision 2).** The frame calls its own `print()`. Faithful: exactly the
  module's document, its fonts, its pictures (including `blob:` addresses the frame made), its canvas, its form values.
  Smallest code: one word in two places, plus the SDK flow. Cost: the dialogs above.
- **B. A copy printed by the host in a hidden helper frame.** The SDK sends the host the print page's markup (with its
  styles inlined and its pictures turned into `data:` addresses), and the host prints it in a hidden frame of its own,
  as `printBlob` does: `sandbox="allow-same-origin allow-modals"` without `allow-scripts`, so the host may call its
  `print()` and no module script ever runs with modals, plus a `Content-Security-Policy` in the copy that loads nothing
  from the network (the copy is same-origin, so an image could otherwise fetch from the API with the person's cookie).
  Decision 1 still holds: the copy is a whole document laid out as pages. Cost: more code in the SDK and the host, and
  less faithful: a canvas, form values, a shadow root and fonts the frame loaded need converting or are lost, and each
  module's print page must be self-contained. More to go wrong for every module, to fence one dialog kind.
- **C. Turning `allow-modals` on only while printing.** Not possible: a frame's sandbox flags are fixed when it loads,
  and changing them means reloading the module mid-print.

## Left to build, in order

Each step is sized for a try build and leaves `main` green.

1. **A page-mode module's `@page` reaches the paper** (experience-design; core; about half a day). Not blocked. First
   confirm live that a shadow root ignores `@page` (read, not seen). Then `printFrame` lifts the module's `@page` rules
   into the head while printing and takes them away; core's default margin (small choice 2) goes in the print block.
   `tools/check-module-print.mjs`, new: the static cases and a page-mode fixture with a long table, printed by
   `page.pdf()`.
2. **A frame prints its own page** (experience-design for `public/`, server-development for the
   `Content-Security-Policy` line; core; about a day). Not blocked (decision 2). The SDK flow, `print.begin` and
   `print.end`, the host's frame path, `allow-modals` in both places, the default `@page` margin in the
   frame's base styles, and every piece listed under "What is removed". The check gains the frame cases.
3. **Invoices prints by pages** (Invoices' module agent; module lane; a patch bump). Needs 2. `break-inside: avoid` on
   lines and the stamp, a `<thead>`, its `@page` if any; the PR #1659 stopgap removed if it was merged.
4. **The other printing modules are checked** (each module's agent; module lane). Needs 2. The Itinerary, Documents
   and Whiteboard printed in both run modes; a fix only where something is found, with a patch bump.
5. **Documentation** (content-manager; when Thomas calls for it). The Print text of `host.standard` in
   `documentation/api/api-module-sdk.md`, what a module may style for print in `api-writing-modules.md`, the frame's
   flags in `architecture-modules.md`.

## Verify

- **`tools/check-module-print.mjs`** (steps 1 and 2), static, no browser: `--mf-print-h` appears nowhere in `public/`;
  `printFrame` has no `iframe` or `height` parameter; the frame's `sandbox` attribute and the module file route's
  `sandbox` directive carry the same flags, `allow-modals` among them; the print block of `system.css` holds
  no colour (as `check-print-paper` already asks).
- **The same check, live** (headless Chromium, a throwaway server, the harness of `check-print-paper.mjs`):
  - Page mode: a fixture module with an 80-row table whose rows are `break-inside: avoid`, printed by `page.pdf()` on
    A4; every row appears once and whole on one page, the head repeats, no blank last page, and its `@page` margin is
    used.
  - Frame: `page.pdf()` prints only the top page, so it cannot press the frame's own Print. Two cases instead: the
    host's flow with the frame's `window.print` replaced by a recorder (Print picked, `print.begin` answered, `print()`
    called once in the frame and never on the host page, `printed` heard after `afterprint`); and the frame's document
    opened as a top-level page with print media and `page.pdf()`, which is how the browser lays it out when the frame
    prints itself (rows whole, head repeated, no blank page).
- Steps 3 and 4: `npm run check:module -- <id>`, then live with an 80-line invoice, a long itinerary and a long
  document, in both run modes, `page.pdf()` as above.
- **Not checkable here:** a real print dialog and its preview, Save as PDF from the dialog, Firefox and Safari, a
  phone's print sheet, whether Safari prints only the frame when the frame calls `print()`, whether any browser wants a
  click inside the frame first (the pick is a click in the host page, which does not pass into a cross-origin frame),
  and how a native dialog is labelled. Thomas checks these in a real browser after step 2. No LiveKit call is involved.

## Small choices

Taken on the planner's lean, recorded here, each open to Thomas.

1. **No new SDK call.** `host.standard` Print keeps its one `run()`; modules need no change to get native breaks.
2. **A default margin of 12 mm** on every side, in both run modes, from core's styles; a module's own `@page` replaces
   it. 12 mm is what the Invoices test on PR #1659 used. No default paper size: the printer's.
3. **The frame goes on paper by itself.** The SDK sets on its own document the attributes `putOnPaper` sets; the host
   page is not put on paper for a frame. `check-print-paper` is extended to cover the frame's own print.
4. **Put back** on the frame's `afterprint`, else on the person's next key or pointer in the host page, as today.
5. **No SDK override of `alert`, `confirm` or `prompt`.** It would not hold (see the sandbox decision).
6. **PR #1659** (Invoices 0.1.3, open on 2026-12-11): closed unmerged if step 2 lands first, since its stopgap only
   corrects a measure that goes away; removed in step 3 if it was merged.
7. **A new check, `tools/check-module-print.mjs`**, rather than more cases in `check-print-paper.mjs`, which is about
   colours; it borrows that check's live harness.
8. **Documents' blank sandboxed frame** is filed as its own `Documents:` issue, not built here.

## What is not decided

- Whether the uploaded-module validator warns about `alert`, `confirm` and `prompt` in a module's code.
  Not needed for this plan.
- A Print button or key of a module's own (Whiteboard notes it): only the menu starts Print today, and this plan keeps
  that.
