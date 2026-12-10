# Rich Shared Pages Plan

**Audience:** Thomas decided questions 1, 4, 8 and 10 on 2026-12-10; the rest are small choices he can change (see "Questions for Thomas"). server-development builds the document's new
shape, its check on the server, the picture copies, the picture route and the checks; experience-design builds the
drawing piece for the shared page, the share sheet's preview and the core Markdown helper, and moves the Itinerary and
Invoices onto the new shape; each module agent then adds its own **Share** entry; quality-assurance reads the server
steps as a security change; content-manager documents.

**Status:** agreed in shape 2026-12-10; a try build; steps 1 to 3 are starting, nothing is built yet. Steps 4 onward wait
on steps 1 to 3 being on `main`. Thomas answered questions 1, 4, 8 and 10 that day, in the project manager session (decisions
3 to 6); the other questions are small choices taken on the planner's lean, each still open to him. Drafted by product-planner
from GitHub #1654 ("Core: A shared page can carry formatted text and pictures"), where Thomas's words are recorded:
"this is critical for every module, not only Documents. Sharing by link must work for all of them." The issue's scope:
"the shared page must fit every module's content (rich text, pictures, tables, lists), not one module at a time; each
module then adds its own Share entry and its 'what is included' list." It also folds in #1652 ("Core: a shared page can
mark rows that cannot be left out"). It touches #1600 ([plan-vault-picture-address](plan-vault-picture-address.md))
only at the question of Vault pictures (question 4, now decision 4). #1650 (guards) is not part of this plan. It is not in
[TODO](../TODO.md) yet.

**What was read.** `CLAUDE.md`; issues #1654, #1600 and #1652; [plan-share-link](plan-share-link.md) in full;
[plan-documents-pictures](plan-documents-pictures.md) (decisions 1 to 14);
[plan-documents-rich-editor](plan-documents-rich-editor.md) (decisions 3, 7 and 22);
[plan-attachments-vault](plan-attachments-vault.md) (sections 7 and 12, decisions 3 and 15);
[plan-vault-picture-address](plan-vault-picture-address.md) (decisions 1 to 3); [plan-booking-pages](plan-booking-pages.md)
(the same public door). In code: `server/page-share.js` (`cleanDocument`, `LIMIT`), `server/share-links.js`
(`mountSharedDoor`, `PAGE_CSP`, `API_HEADERS`, a kind's own `routes`), `server/vault-share.js` (how a files link serves
bytes), `server/module-uploads.js`, `server/image-clean.js`, `host.share.page` and `host.util.markdown` in
`public/sdk/host.js`, `public/share-sheet.js`, `public/shared-document.js` and `.css`, `public/shared.js` (with the
light and dark switch of #1547), `tools/check-third-party-licences.mjs`, the `module.json` of every module in `modules/`,
`modules/travel/src/travel-lib-share.js` and `modules/invoices/src/invoices-lib-print.js` (`shareDocument`). Everything
below is **read as code only**; nothing was run.

## Why

A shared page today is plain text: sections of rows of labelled lines. That fits a day plan and an invoice, but not a
document with headings, bold words, links, task lists, tables and pictures, nor a budget's table or a to-do list's
checklist. Thomas wants every module to be able to share by link, so the page has to fit every module's content once,
in core, rather than each module bending its content into lines.

## What core and the modules have today

- **The link mechanics are done and stay as they are.** `server/share-links.js` holds the token and its hash, the end
  (Never, 7, 30 or 90 days), the password and its cookie, **Turn off**, the opened count, the limits and the headers;
  `server/page-share.js` is the page kind of link. Nothing in this plan changes them.
- **The page's shape** (`cleanDocument`): `{ title, when?, sections: [{ heading, note?, rows: [{ id, time?, icon?,
  title, lines: [{ kind, label?, text }] }] }] }`. Text only; anything that reads as an HTML tag is refused
  (`HTML_RE`); 2000 characters a line, 20 lines a row, 2000 rows, 400 sections, 256 KB a request. A line whose kind is
  off and a row in `leftOut` are dropped by the server whatever the module sent.
- **The public page and its policy.** `/shared/<token>` is served with `PAGE_CSP`, which already allows pictures from
  this site only (`img-src 'self' blob: data:`), no outside sources and no inline script. `public/shared-document.js`
  draws the document with `textContent` only, for the public page, the sheet's preview and print. The page has a light
  and dark switch and prints in the light colours (`print-paper.js`).
- **A link kind may already serve bytes.** The files kind adds `/api/shared/<token>/files/<id>/content` and `/thumb`
  through the door's `access` (headers, token, password), with a stream limit per address. A picture route for pages
  follows the same pattern.
- **Who uses `host.share.page` today:** the Itinerary (`travel` 0.16.50) and Invoices (0.1.2). Both swap a `<` before a
  letter, `/`, `!` or `?` for `‹` so the server does not refuse it (`travel-lib-share.js` line 313,
  `invoices-lib-print.js` `shareLine` and `shareMany`). That changes what a person wrote ("a <b" reads "a ‹b"). Invoices
  also adds a note to its totals because any line can be left out (#1652).
- **Pictures are cleaned on the way in.** `server/image-clean.js` sniffs JPEG, PNG and WebP from the bytes and keeps
  only what draws the picture (the orientation stays; the position stays only if the person keeps it, for the Vault).
  Module uploads live in `DATA_DIR/modules/<id>/uploads/<scope>/`. Documents, Research, the Whiteboard and Invoices
  declare `uploads`.
- **Core already turns a small Markdown subset into safe output.** `host.util.markdown` (headings, bold, italic, code,
  fenced code, lists, links for http, https and mailto, quotes, paragraphs) is used by Research, the Itinerary and the
  Whiteboard. Documents stores Markdown too (rich-editor decision 3) and reads it with its own lexer (`dlDescribe`),
  which also knows tables, task lists and its picture form `![alt](upload:<id> "45% right: caption")`.
- **No module but the two above shares a page.** Modules that could: Documents, Research, To-do, Goals, Project
  (`schedule`), Budget, Timesheets, Calendar, Polls, Maps (places) and the Whiteboard. There is no Forms module in
  `modules/`.

## Reuse check

| Piece | What core has | Which | Why |
|---|---|---|---|
| Token, end, password, **Turn off**, limits, headers, "This link has ended." | `server/share-links.js`, the page kind in `server/page-share.js` | 1, use it | Done and checked; the new shape changes only what is inside the copy. |
| The page's document shape and its check | `cleanDocument` (rows of lines) | 2, extend core once | Every module needs the same richer shape; the Itinerary and Invoices move onto it in the same change, so there is one shape. |
| Drawing the page | `public/shared-document.js`, used by the public page, the preview and print | 2, extend core once | One drawing piece stays the rule (plan-share-link, "Pages half"). It gains the new blocks. |
| The share sheet, the "what is included" switches, Leave out | `public/share-sheet.js`, `host.share.page` | 1, use it; 2 for required rows | The sheet stays; rows a module marks as required lose Leave out (#1652). |
| Serving pictures on a link | The files kind's byte routes in `server/vault-share.js` | 2, extend core once | Same door, same `access`, same stream limit; a page kind gains a picture route. No second public door. |
| Cleaning a picture | `server/image-clean.js` | 1, use it | Run again on each copy, with the position always taken out. |
| Turning Markdown into the new blocks | `host.util.markdown` (to HTML only); Documents' own lexer | 2 for the common subset; 3 for Documents' extras | Research, the Itinerary's notes, the Whiteboard's notes and To-do's notes write the same subset; one core helper turns it into blocks. Documents' tables, task lists and picture form are its own dialect (question 3). |
| Each module's "what is included" list and its Share entry | Nothing; the module knows its content | 3, in each module | Only the module knows what its objects hold and what should start off. |
| The links of one page (an invoice, a document), not the whole module | Nothing: "Links already made" lists every link of the module in the space (#1652) | 2, extend core once | Documents and Invoices both need it; an optional `about` id on a link. |

## Decisions

Recorded on #1654, Thomas, 2026-12-10:

1. **Sharing by link is critical for every module, not only Documents.** Reason, in his words: "Sharing by link must
   work for all of them."
2. **It is built in core, with one shape for every module** (the issue's scope: "the shared page must fit every
   module's content ... not one module at a time; each module then adds its own Share entry and its 'what is
   included' list").

Thomas, 2026-12-10, answering questions 1, 4, 8 and 10 in the project manager session:

3. **The shape is the block model (option 1A), and it must scale to visually complex pages such as an invoice and an
   itinerary.** In his words: "I assume this will scale for more visually complex things like invoicing and itineraries,
   right? (we already share itineraries)". Reason: the Itinerary and Invoices already share and must not look worse
   after the move. The block list therefore carries the visual structure those two need (see "The contract", "What
   invoices and itineraries need"), as a requirement of steps 1 and 2.
4. **Pictures: a module's own uploads only, at first.** Vault pictures are a later decision (question 4, option a).
   Reason: the Vault's own links are made only by an owner or moderator, and a module never passes a Vault picture's
   bytes on ([plan-vault-picture-address](plan-vault-picture-address.md), decision 3).
5. **A module's Share entry is module-lane work once core steps 1 to 5 are on `main`** (question 8, option b). At that
   time the project manager adds one line to `CLAUDE.md`: a manifest `share` addition for sharing is module-lane.
   Reason: the server checks and filters everything on the page whatever the module sends.
6. **The build kind is a try build; steps 1 to 3 start now** (question 10). Steps 4 onward wait until steps 1 to 3 are
   on `main`.

Carried from [plan-share-link](plan-share-link.md) and not changed by this plan: the link serves a stored copy its
maker updates (decision 3); the `share` permission (decision 4); the ends (decision 5); each module's defaults; the
maker's rule; the limits; the public page's headers.

## The options

### 1. What shape fits every module's content

- **A. A small block model, checked field by field.** The document keeps its sections and rows (they stay the unit a
  person leaves out), and a row's `lines` become `blocks`: heading, paragraph, field (today's labelled line), list,
  task list, table, picture with caption, quote, code and divider. Text inside a block is a list of runs with marks
  (bold, italic, strike, code) and an optional link. The server checks every field against the shape and refuses
  anything else; there is never HTML anywhere, and the drawing piece sets only `textContent`, element names it chooses
  and checked `href` and `src` values. Each module builds the blocks from its own content (a pure function, as today);
  the common Markdown subset goes through one core helper. *Costs:* a module writes a small converter; the model is
  core's to keep small. *Rules out:* anything the model does not name (colours, fonts, embeds, layout); that is the
  point. *Fits:* every module listed above, the stored copy, the "kind of detail" filter and Leave out, which all need
  structure the server can read.
- **B. Sanitised HTML.** Modules send HTML; the server passes it through an allow-list sanitiser. *Costs:* Node has no
  DOM, so a sanitiser is a new run-time dependency (for example `sanitize-html`, MIT, with its own dependencies; or
  DOMPurify, Apache-2.0 or MPL-2.0, which needs a DOM such as `jsdom` on the server). Each dependency must pass the
  licence rule (MIT, Apache-2.0, BSD, ISC, MPL-2.0 only) and is a large attack surface; sanitiser bypasses (mutation
  XSS, parser differences between the server and the browser) are a known class of fault. The preview is drawn inside
  the signed-in page, where a bypass reaches a session, not only the public page's strict policy. The server can no
  longer drop a "kind of detail" or a left-out row without parsing the HTML. *Rules out:* nothing, which is the
  problem.
- **C. A rendered snapshot.** The module renders its page to static HTML, a PDF or a picture, and core stores and
  serves the file. *Costs:* HTML has every risk of B with no structure at all. A PDF needs a PDF writer (none in the
  project; a new dependency). A picture of a page is not text: no search, no copy, no screen reader, no phone reflow, a
  large file, and dark mode does not apply. Every module's shared page looks different. The server cannot check what
  is on it, so "only what the person switched on" rests wholly on the module. *Fits:* only the Whiteboard, whose board
  is already a picture; that case is a picture block (see step 9), not a page snapshot.
- **D. Extend rows and lines only.** Add a picture line and a table line and stop there. *Costs:* flowing text
  (Documents, Research notes) does not fit rows of labelled lines; lists and marks would need a markup inside `text`,
  which is B by another name; each new need adds another special line, which is A built in pieces without a plan.
- **Lean: A.** It is the only option where the server can check every field, drop what is switched off and refuse what
  it does not know, with no new dependency, and where the public page and the preview stay safe by construction.

### 2. How pictures reach the stored copy

- **A. The module names the picture; the server copies it.** The document lists `pictures: [{ id, from }]`, where
  `from` is one of the module's own uploads (`upload:<id>`). When the link is made or updated, the server reads that
  upload from the module's folder for that space, cleans it again, and keeps a copy with the link. No bytes travel
  from the page. *Costs:* only stored pictures can be shared this way.
- **B. The page sends the bytes.** The sheet uploads each picture with the document. *Costs:* a large request; the
  server must clean pictures it has never seen; nothing ties them to the module's content. *Fits:* pictures a module
  makes on the spot (a Whiteboard board, a chart), which have no stored file.
- **C. The link points at the source picture** and serves it live. *Costs:* breaks the stored copy (decision 3 of
  plan-share-link); a deleted or changed picture changes the shared page; Turn off cannot remove anything.
- **Lean: A first, B later only for made-on-the-spot pictures** (step 9), both kept with the link.

## The contract

Written for option 1A (decision 3) and option 2A. Words a person reads are placeholders where marked.

### The document, as the server accepts it

```
{ title, when?, sections: [{ heading, note?, required?, rows: [{ id, time?, icon?, title?, required?, blocks: [block] }] }],
  pictures?: [{ id, from }] }
```

- `title`, `when`, `heading`, `note`, `time`, `icon`, row `id`: as today. A row's `title` becomes optional, so a
  document's flowing text can be a row with no title.
- `required: true` on a section or a row (#1652): the sheet offers no **Leave out** for it, and the server refuses a
  `leftOut` that names a required row or a row of a required section (400, "This part can't be left out."
  [placeholder]).
- Every block has `type` and `kind` (one of the ids in `included`, as a line's `kind` is today). The server drops a
  block whose kind is off and a row in `leftOut`, as it does now. A row left with no blocks and no title is dropped.
- **Inline text** (`text` below): a string, or a list of runs `[{ text, marks?, link? }]`. `marks` a subset of
  `bold`, `italic`, `strike`, `code`. `link` an absolute `https:`, `http:` or `mailto:` address, at most 2000
  characters, with no user name or password in it; anything else is refused. Drawn with `rel="noopener noreferrer
  nofollow"` and opened in a new tab.
- **Blocks:**
  - `heading` `{ level: 1 | 2 | 3, text }`, drawn below the row's own heading level.
  - `paragraph` `{ text }`. A line break inside is allowed.
  - `field` `{ label?, text }`, today's labelled line. The Itinerary's and Invoices' lines become fields.
  - `list` `{ ordered?, items: [{ text, items? }] }`, nested at most 3 deep.
  - `tasks` `{ items: [{ done, text }] }`, drawn as a list with a tick or an empty box and the words "Done" or "Not
    done" for a screen reader; never a live checkbox.
  - `table` `{ head?: [text], rows: [[text]], align?: ['left' | 'center' | 'right'] }`, every row as long as the head.
  - `picture` `{ picture, alt?, caption?, width?, align? }`. `picture` names an entry of `pictures`; `width` a whole
    percent 5 to 100 and `align` left, center or right (Documents' decisions 9 to 11); `alt` empty reads as "Picture"
    (Documents' decision 5); `caption` plain text, one line, at most 200 characters (Documents' decision 13).
  - `quote` `{ blocks: [paragraph | list] }`, one level.
  - `code` `{ text }`, a plain string shown as written, in monospace.
  - `divider` `{}`.
  - The blocks below, and the changes to `table` and `picture`, come from decision 3: see "What invoices and
    itineraries need".
- **Limits** (all placeholders for server-development to settle, except where a question asks Thomas): 2000
  characters a run and 10,000 a block; 200 runs a block; 100 blocks a row; 20 columns and 1000 rows a table; 500 list
  items a list; the existing section and row counts; the request at most 1 MB (question 9).
- **Text rule.** Control characters and the invisible characters that turn text around stay refused. Whether text that
  reads as an HTML tag is still refused is question 2.
- Anything else in the body is refused, not ignored, as today.

### What invoices and itineraries need

Decision 3 (Thomas, 2026-12-10): the block model must scale to visually complex pages such as an invoice and an
itinerary. The list above is not enough for them, so the following is a requirement of **step 1** (the server accepts and
checks each field and each limit) and **step 2** (the drawing piece draws each one, on the page, in the preview and in
print). Shapes are placeholders for server-development and experience-design to settle with the same checks as the
other blocks; every field is checked, nothing is free-form.

- **a. `columns`** `{ columns: [[block]] }`: two or three columns of blocks, side by side on a wide screen and stacked on
  a phone. For parts that sit beside each other, such as an invoice's business and billed-to. One level only; a column
  holds no `columns`.
- **b. Tables for money and totals.** `table` keeps its per-column `align` and gains an optional emphasised footer row or
  `totals` rows (a final total drawn heavier) and a `compact` density (`compact?: true`). Money is aligned right by the
  module's `align`; the table never guesses.
- **c. `stamp`** `{ text, tone: 'neutral' | 'ok' | 'warn' | 'danger' }`, as a block or as an inline mark, for Paid,
  Draft, Void and an itinerary's status words. It is always drawn with the words, never with colour alone; the tone only
  adds an outline and a theme colour.
- **d. A picture block at the top of a section or column** (a logo) with a small fixed width: the `picture` block's
  `width` already allows it, and a column or a section's first block may be one. The logo comes from the module's own
  uploads (decision 4), so it lands with step 4 and step 5.
- **e. `field` groups.** When several `field` blocks follow each other, the page draws them as a two-column label and
  value grid, with the label first; the server needs no new shape for it.
- **f. Print.** A page break is avoided inside a table row; a total is kept with its table; a `columns` block that fits
  a page is not split.

What blocks do not give, said plainly: pixel-exact layout, custom fonts or brand colours, and free positioning of
anything. The shared page stays one consistent look, drawn from the theme tokens, and the same for every module. A
module's richer look beyond that (an invoice in a company's own colours and typeface, say) is out of scope here and would
be a separate decision for Thomas.

### Pictures

- `pictures` lists `{ id, from }`: `id` the document's own short name for it (`p1`), `from` `upload:<upload id>`, an
  upload of this module in this space's scope (or the environment's scope for a module that keeps uploads there). A
  `vault:<file id>` is not allowed (decision 4).
- **On Make link and Update the shared copy**, the server, for each picture a kept block still names (one whose kind is
  on and whose row is not left out): checks the upload exists and that the maker may read the module there; copies its
  bytes; runs `cleanImage` again with the position always taken out; refuses anything that is not JPEG, PNG or WebP;
  and keeps it as `DATA_DIR/modules/<id>/shared-pages/space-<space id>/<link id>/<random id>.<ext>`. Pictures no
  block names are not copied. An update replaces the folder's pictures with the new set.
- **Limits** (question 5): 10 MB a picture, 50 pictures a link, 50 MB a link [placeholders]. Over a limit: 413 with one
  plain sentence.
- **The stored copy** keeps the random id in each picture block in place of `p1`; no upload id, file name, space id or
  route of the source is in the stored copy or in the answer.
- **The public answer** gives each picture block a `src` of `/api/shared/<token>/pictures/<random id>`.
- **The route** `GET /api/shared/<token>/pictures/<random id>`, a kind's own route through the door's `access`, so the
  token, the end, the maker's rule and the password cookie all apply (the cookie's path is `/api/shared/<token>`
  already). Headers: the door's `API_HEADERS` (no indexing, no referrer, `Cache-Control: private, no-store`), the
  sniffed `Content-Type`, `X-Content-Type-Options: nosniff`, `Content-Disposition: inline; filename="picture.<ext>"`,
  and `Cross-Origin-Resource-Policy: same-origin` so another site cannot show the picture in its own page. A picture
  the link does not hold, or any miss, answers as the files kind's does and counts as a miss. The stream limit per
  address is the files kind's.
- **Removal.** Turn off, the end passing, the space's erase, the module turned off or uninstalled, and the maker losing
  the right all stop the route at once (the door already refuses those links). The folder itself is removed on Turn
  off, on erase and uninstall, and by a sweep of ended links (on each list or make, as `dropEnded` already runs, and
  once a day [placeholder]).

### The links of one page

- A link may carry `about`, a module-chosen id of what it shares (an invoice's id, a document's id). `GET
  /api/modules/:id/shared-pages?space=&about=` lists only those. `host.share.page({ about, ... })` passes it, and the
  sheet's "Links already made" shows only that page's links. Without `about`, as today.
- What happens to an object's links when the object is deleted is question 6.

### The SDK and the sheet

- `host.share.page({ title?, list, build, words?, about? })` as today; `build({ included, leftOut })` answers the new
  document. The sheet draws `required` rows without **Leave out**.
- The preview draws pictures before any link exists: the sheet asks the host for each `upload:` picture's address, as
  `host.uploads.url` does for the module, and draws it from there. The public page draws from `src`.
- `host.share.blocks(markdown, { kind })` [placeholder name]: the core helper that turns the `host.util.markdown`
  subset into blocks, for any module whose objects hold that subset (question 3).
- The sheet's sentence counts pictures too ("It shows 3 parts and 4 pictures." [placeholder]).

### The drawing piece and the public page

- `public/shared-document.js` draws every block type, with `textContent` for every word and only the element names it
  chooses. An `href` is set only from a link the server already checked; a `src` only from the `/api/shared/<token>/
  pictures/` route on the public page and from the host's own picture address in the preview.
- **Tables** sit in a wrapper that scrolls sideways on a phone and can be reached by the keyboard, with header cells
  marked as headers. **Pictures** never wider than the text, with their `alt`, their caption under them and their
  width and alignment kept on a wide screen; full width at phone widths [placeholder].
- **Print:** the same light colours as today; a picture, a table row, a task and a heading with its next block are not
  split across pages; a table's head repeats on each page; links print their address after the words.
- Colours come from the theme tokens; the light and dark switch applies to the new blocks.

### What a person sees

- In a module that shares: **Share** in the title bar menu, the same sheet as today, with that module's "what is
  included" list and a preview that now shows formatted text, tables, lists and pictures exactly as a reader will.
- A reader sees the same page they see today, now with the module's formatting and pictures. Pictures load only from
  this site.

### Moving the two users across

The product is not released, so the old shape is replaced, not kept beside the new one (`CLAUDE.md`, Rules). In the
same change as the server's new check: the Itinerary's and Invoices' `shareDocument` build `blocks` of `field` (and,
for the Itinerary's notes, the core helper's blocks); Invoices marks its totals section `required` and drops its "Some
lines are left out" note; both drop the `‹` swap (question 2, taken as b); both get a patch version bump. Links made
before the change hold the old shape: the server answers them as ended, and test data is reset. Nothing reads the old
shape after the change.

### Which modules, and in what order

- **First, with core:** the Itinerary and Invoices (moved across, above).
- **Next, the request:** Documents (text, pictures, captions, tables, task lists; plan-documents-pictures decision 8
  holds: a guest never shares, and a reader sees a picture only when the person switched pictures on). Its converter
  per question 3.
- **Then, each on Thomas's word, each a small module change:** Research (notes, links, photos with captions), To-do and
  Goals (lists and task lists), Budget and Timesheets (tables), Project (milestones and work as a table or list),
  Polls (a result as a table; who voted starts off), Calendar (a list of events; it already has the published
  calendar and booking pages, so it may not need this), Maps (places as rows with their address and notes).
- **Later, its own step:** the Whiteboard (a picture of the board, made on the spot; step 9).
- **Out of scope:** a live or drawn map (the page policy allows no outside tiles, and a map service's terms would apply);
  video, audio and embeds; the Vault (it has its own file links); Chat, the Assistant, Weather and Stream.
- Each module's entry: `"share": { "page": true }` and a `share` permission in `module.json`, a "what is included"
  list, a pure `build`, and **Share** through `host.standard.set`. By `CLAUDE.md` a manifest's permissions are core,
  so the lane for this is question 8.

## Left to build, in order

Steps 1 to 3 merge as one pull request, so `main` never has a shape the two modules do not send (`CLAUDE.md`, Core
stability). Each other step can be built and checked by itself.

1. **The block model on the server** (server-development; core, security; M). `cleanDocument` for the new shape,
   `required`, `about`, the limits, the drop rules for kinds and left-out rows, and the visual structure of decision 3
   (`columns`, table totals and `compact`, `stamp`, `field` groups); `tools/check-share-page.mjs` grows to cover them.
2. **The drawing piece, the preview and the core Markdown helper** (experience-design; core; M). Every block in
   `shared-document.js` and its stylesheet, print rules, required rows in the sheet, `about` in the SDK and the sheet,
   the helper, and the drawing of decision 3's structure (columns, totals, stamps, field grid, print rules);
   `tools/check-share-page-ui.mjs` grows.
3. **The Itinerary and Invoices moved across** (experience-design in the same pull request; S each; patch version
   bumps). As "Moving the two users across", using decision 3's structure so neither looks worse than today.
4. **Pictures on the server** (server-development; core, security; M to L). `pictures`, the copy and its cleaning, the
   folder, the limits, the picture route and its headers, the removal and the sweep; a new
   `tools/check-share-page-pictures.mjs` [placeholder name].
5. **Pictures in the preview and the public page** (experience-design; core; S to M).
6. **Documents' Share entry** (the Documents module agent; M; patch version bump). Its list, its converter, `about`
   per document, required parts if any.
7. **Each further module's Share entry** (that module's agent; S each), in the order Thomas names (question 7).
8. **The deleted-object rule** (server-development and experience-design; S), per question 6.
9. **Made-on-the-spot pictures** (server-development and experience-design; core, security; M). The sheet sends a
   picture's bytes with the document (option 2B); the same cleaning, limits and folder. Then the Whiteboard's Share
   (its agent; S).
10. **Review and documentation** (quality-assurance reads steps 1, 4 and 9 as security changes in a feedback or
    production build; content-manager: [api-module-sdk](../api/api-module-sdk.md), [api-modules](../api/api-modules.md),
    [architecture-access](../architecture/architecture-access.md), the module guides, this plan's status).

## Verify

- **Step 1, checked by a tool:** every block type accepted at its limits and refused one over; an unknown block type,
  an unknown field, a `javascript:`, `data:` or relative link, a link with a password in it, and a table row of the
  wrong length are refused; a block whose kind is off and a left-out row are not in the stored copy or the answer even
  when the module sent them; a `leftOut` naming a required row is refused; `about` filters the list; the old shape is
  refused.
- **Step 2, checked by a tool:** a test that `shared-document.js` never sets `innerHTML`, `outerHTML` or
  `insertAdjacentHTML` and sets `href` only from checked links; a document with text such as `<img src=x
  onerror=alert(1)>` in every field draws as those characters. **By looking**, in a dev browser at desktop width, 390
  px and 320 px, light and dark: every block, a wide table scrolling sideways, and the print preview.
- **Step 3, checked by a tool:** `npm run check:module -- travel` and `-- invoices`; **by looking:** each module's
  sheet and public page show what they show today.
- **Step 3, decision 3, by looking:** the Itinerary's and Invoices' current shared documents render at least as well as
  today after step 3. The invoice shows its logo block (once pictures land, steps 4 and 5), a two-column header, aligned
  money and an emphasised total; the itinerary keeps its days, times and status words. Checked in a dev browser at
  desktop width, 390 px and 320 px, light and dark, and in print.
- **Step 4, checked by a tool:** a picture opens with the token and not without; a password link's picture needs the
  cookie; a turned off, ended or erased link's picture answers as ended and its folder is gone; an upload of another
  module or space is refused; a picture that is not JPEG, PNG or WebP is refused; a JPEG with a position in its EXIF
  comes out with none; the answer holds no upload id or file name; the headers are as listed; the limits answer 413
  and the stream limit 429.
- **Step 5 to 7, by looking**, as step 2, with pictures; and each module's own checks. Under decision 6 these are try builds, with no independent review.
- **Not checked here:** a hosted install behind a real proxy; what a real chat app's link preview fetches; a real
  screen reader; a real phone. **Not checkable without a real LiveKit call:** nothing here touches a call.

## Risks

- **Script in the page.** The block model has no HTML, the server refuses unknown fields, the drawing piece sets only
  text and checked addresses, and the page policy forbids inline script and outside sources. The preview runs in the
  signed-in page, which is why HTML (option B) is the larger risk.
- **Links as a trap.** A shared page can carry a link to anywhere a member wrote one. It shows the address on print and
  opens in a new tab with no referrer; it is no worse than the member's own text.
- **Leaks through pictures.** A copy carries no position, camera or time; no file name or source id; the served name is
  `picture.<ext>`. A picture goes out only when a block that names it is kept.
- **Size and abuse.** Pictures add bytes per open: the stream limit per address, the per-link cap and `no-store`.
  Guest links are not affected (a guest never shares). A password and Turn off work for pictures as for text.
- **A copy outlives its source.** A deleted document's shared copy, pictures included, stays readable until the link
  ends or is turned off (question 6).
- **Every module converts.** A module that builds blocks wrongly shows its own content wrongly; it cannot show what was
  switched off, because the server drops it.
- **The two modules break if the steps split.** Steps 1 to 3 land together.

## Questions for Thomas

Questions 1, 4, 8 and 10 are answered (Thomas, 2026-12-10, decisions 3 to 6). The others are small choices, taken on the
planner's lean by the rule in `CLAUDE.md` ("Decisions stick"), and each is still open to Thomas to change.

1. **What shape does a shared page take?** a) A small block model the server checks field by field (headings, text
   with bold and links, lists, task lists, tables, pictures with captions, quotes, code, dividers); no HTML. b)
   Cleaned HTML, which needs a new library on the server and is a known source of security faults. c) A finished
   page, PDF or picture made by the module, which the server cannot check and a screen reader cannot read. d) Add a
   picture line and a table line to today's rows and stop there. **Recommend a.** **Blocks** every step.
   **Answered 2026-12-10, option a** (decision 3), with the requirement that it scales to invoices and itineraries.
2. **May shared text hold a `<` as written?** Today the server refuses anything that looks like an HTML tag, so the
   Itinerary and Invoices change "a <b" into "a ‹b". a) Keep refusing; modules keep changing the character. b) Stop
   refusing, because the page draws every word as plain text, and add a tool check that the drawing piece never treats
   text as HTML. c) Keep refusing, but core changes the character for the modules. **Recommend b:** a person's words
   stay exact, and the safety lives in one place that is checked. **Blocks** step 1.
   **Taken on the planner's lean (Thomas not asked, 2026-12-10): b.** The server stops refusing `<`, and a tool check
   proves the drawing piece never treats text as HTML. Steps 1 and 3 drop the `‹` swap.
3. **Who turns a module's Markdown into blocks?** a) Each module, its own converter. b) Core, for the small Markdown
   most modules write (bold, italic, links, lists, quotes, code); Documents turns only its own extras (tables, task
   lists, its pictures) into blocks itself. c) Core, for all of Documents' Markdown too. **Recommend b:** Research,
   the Itinerary, the Whiteboard and To-do write the same small Markdown, so a third copy is not built; Documents'
   dialect is only Documents'. **Blocks** step 2.
   **Taken on the planner's lean (Thomas not asked, 2026-12-10): b.** Core does the small Markdown `host.util.markdown`
   handles; Documents turns its own extras itself.
4. **May a picture from the Vault go on a shared page?** The Vault's own links are made only by an owner or moderator
   and end within 30 days, and the Vault picture plan says a module never passes a Vault picture's bytes on. a) Not
   at first: only a module's own uploaded pictures; Vault pictures are left out and the sheet says so. b) Yes, under
   the page link's rules (anyone with `share`, Never allowed). c) Yes, but only for someone who could make a Vault
   link, and the link then ends within 30 days. **Recommend a,** with b or c planned once Documents' Vault pick
   exists. **Blocks** step 4 only.
   **Answered 2026-12-10, option a** (decision 4).
5. **How large may a shared page's pictures be?** a) 10 MB a picture, 50 pictures and 50 MB a link [placeholders].
   b) Smaller: each picture shown at a reading size only (the small copy, at most 400 KB). c) No picture limit beyond
   the module's own upload limits. **Recommend a:** the same picture a person sees, with a cap that keeps one link
   from filling the disk. **Blocks** step 4.
   **Taken on the planner's lean (Thomas not asked, 2026-12-10): a.** 10 MB a picture, 50 pictures and 50 MB a link, as
   placeholders; over a limit answers 413.
6. **When a person deletes an object that has share links (a document, an invoice):** a) the links keep working until
   they end or are turned off, as today. b) The links are turned off with it, and the delete question says so ("Its 2
   share links stop working." [placeholder]). c) The delete question asks whether to turn them off. **Recommend b:** a
   deleted thing stops being public, and the person is told. **Blocks** step 8 only.
   **Taken on the planner's lean (Thomas not asked, 2026-12-10): b.** Links are turned off with their object, and the
   delete question says so.
7. **Which modules come after Documents?** a) Each on your word, one at a time. b) Research, To-do and Goals next, as
   one batch. c) Every module in the list above, as soon as each agent is free. **Recommend a,** after Documents.
   **Blocks** step 7.
   **Taken on the planner's lean (Thomas not asked, 2026-12-10): a.** One module at a time, on Thomas's word, after
   Documents.
8. **Is a module's Share entry module-lane work?** It adds `share` to the manifest's permissions, which `CLAUDE.md`
   counts as core. a) Keep it core: each Share entry is reviewed as a core change. b) Make adding `"share": { "page":
   true }` and the `share` permission module-lane work once steps 1 to 5 are on `main`, because the server checks and
   filters everything on the page whatever the module sends. c) The project manager adds the manifest lines in a small
   core change; the module agent does the rest in its own lane. **Recommend b.** **Blocks** step 6 and on, as a process
   rule.
   **Answered 2026-12-10, option b** (decision 5): once steps 1 to 5 are on `main`.
9. **How large may a shared page's text be?** a) 1 MB a request, so a long document fits. b) Keep 256 KB. c) 4 MB.
   **Recommend a.** **Blocks** step 1.
   **Taken on the planner's lean (Thomas not asked, 2026-12-10): a.** 1 MB a request.
10. **The build kind** for steps 1, 4 and 9, which change a public route and what it serves. Nothing is built until you
    say "go" and name it. **Blocks** every step.
    **Answered 2026-12-10: a try build** (decision 6); steps 1 to 3 start now.

## Where this meets earlier plans

- **[plan-share-link](plan-share-link.md), "Where this meets earlier decisions" and "The one list":** it says a shared
  page "draws text", that "no file, file name or file count is ever in a shared page", and that the document is "text
  only, no HTML, no addresses to fetch, no file". This plan keeps no HTML and no file names, but puts pictures and
  checked links on the page. Once agreed, plan-share-link's lines need a note pointing here (content-manager).
- **[plan-attachments-vault](plan-attachments-vault.md), section 12:** "the only way in from outside is a share link"
  for files. A picture on a page link is a second way a file's bytes leave. Kept to the module's own uploads by
  decision 4; the Vault's files are untouched.
- **[plan-vault-picture-address](plan-vault-picture-address.md), decision 3** and its rule that a module never passes
  a Vault picture's bytes on: kept as decision 4 says.
- **[plan-documents-pictures](plan-documents-pictures.md), decision 8:** a guest sees a document's pictures when they
  can read it. Not changed; a guest never shares (plan-share-link decision 4).
- **`CLAUDE.md`, the module lane:** the request says each module adds its Share entry as a module-lane change; a
  manifest's permissions are core. Decision 5 settles it: module-lane once steps 1 to 5 are on `main`.

## What is not decided

- The small choices under "Questions for Thomas" (2, 3, 5, 6, 7 and 9), taken on the planner's lean and open to Thomas.
- The exact shapes of decision 3's added blocks, which server-development and experience-design settle against the
  checks.
- Whether a module's richer look beyond the one shared look is ever wanted (decision 3 puts it out of scope).
- The exact limits marked as placeholders, and the helper's name.
- How Documents splits a document into rows (one row, or one row a heading's part so a part can be left out): the
  Documents agent's, in its own plan.
- Each module's "what is included" list and defaults: each module's, with Thomas.
- Whether the Calendar needs a shared page at all beside its published calendar and booking pages.
- When made-on-the-spot pictures (step 9) are wanted, and whether a chart (Budget, the Project's burndown) is one.
