# Vault Drop Plan

**Audience:** Thomas decides how a file from the Vault gets onto another module's object. A builder (experience-design)
adds the one core call to the SDK; each module agent then uses it in its own module (Vault, Documents, Whiteboard,
Itinerary); content-manager documents it.

**Status:** decided (2026-12-15); steps 1 to 6 are built as try builds (content-manager, 2026-12-16, read as code and the merge log: core `host.files.take` #1702, the Vault's drag #1707, Documents #1713, the Whiteboard #1719 and #1723, Itinerary #1712) and step 7, the documents, is written; the Whiteboard's **+** has no **Paste** while it holds more than eight choices (GitHub #1720). Thomas asked (2026-12-14) for a
plan for dropping a Vault file onto a module's object: "This should all be unified code". Dropping on a document, on the
Whiteboard and on an Itinerary (a travel document on a booking) is one piece of core that every module uses, never a copy
per module. It answers GitHub #458 (Whiteboard: drag a file from the Vault onto the Whiteboard) and builds on
[plan-drop](plan-drop.md), [plan-attachments-vault](plan-attachments-vault.md),
[plan-vault-picture-address](plan-vault-picture-address.md) (#1600, built as #1618) and
[plan-documents-pictures](plan-documents-pictures.md) (#1483). Everything below about the code is **read as code only**;
nothing was run.

## Decisions

Thomas, 2026-12-15, on the planner's questions:

1. **Both, the drag and the button, through one call.** The drop, the "Add from the Vault" button and the phone route are
   all `host.files.take`. The drag costs a few lines per module once the transport exists (it does), and a phone has only
   the button.
2. **A dropped picture points at the Vault file.** It is linked and shown with `host.files.src`, never copied into the
   module: no second copy, it follows renames and removals, and it keeps the Vault's privacy rule.
3. **Documents and the Whiteboard take any file, not only pictures.** Thomas chose the bigger build (the planner had
   leaned to pictures only). A picture shows as a picture. Any other file shows as a link in a document and as a file
   card on a whiteboard. Itinerary already takes any file on a booking.
4. **A file dropped on an Itinerary day, not on a stay or journey, does nothing.** Only bookings (stays and journeys)
   take files. This is not what Itinerary does today (a foreign drop on a day becomes a link entry), so Itinerary changes.

## Correction to the earlier record

GitHub #458 and the comment on #1483 are behind the code. Documents 0.12.22 already has a Vault pick for pictures
(`pickVaultPictures`, the "Picture from the Vault" button). The Documents step does not build a pick: it moves
`pickVaultPictures` onto `take`, adds a drop target, and adds the link line for files that are not pictures.
[plan-documents-pictures](plan-documents-pictures.md) (#1483) already covers pictures in a document; this adds only the
link line and the drop.

## What exists today

The hard part is already built. A drag between two sandboxed module frames does not carry data, so the host relays it,
and has done so for every module's objects since [plan-drop](plan-drop.md):

- **The drag.** `host.objects.draggable(root, resolve)` (`public/sdk/host.js`) starts a pointer-driven drag of a pointer
  `{ module, kind, id, scope, space }`. The host (`public/module-host.js`, `ptrBegin`, `ptrMove`, `ptrDrop`) draws the
  label at the pointer, finds the module frame on top under it, and sends that frame `objectdrag` over, leave and drop in
  its own coordinates. Mouse and pen only; touch is ignored on purpose.
- **The drop.** `host.objects.dropTarget({ over, leave, drop })` receives it; `host.objects.dropMenu` decides what the
  drop does, with the target's own offers first (one offer runs at once with nothing asked).
- **Files from other modules.** `host.files.pick` (the object picker kept to files), `host.files.resolve` (name, group,
  type, size, and the state `removed`, `missing` or `hidden`), `host.files.link`, `host.files.open`, `host.files.src`
  (a `blob:` address for a linked Vault picture, #1618) and `host.ui.fileChips`.
- **The server's checks.** `POST /api/objects/resolve` runs `fileSight` (who may see the file) and `consumerMayLink` (the
  asking module consumes `vault:file` and is approved); `setLinks` checks the same; `files.src` shows only a file the
  module links. A guest never sees the Vault (`libraryAccess`).

What modules do with it now:

| Module | Drag source | Drop target | Vault files |
|---|---|---|---|
| Vault 0.4.11 | no (`host.objects.draggable` not used; its own drop zone takes files from the computer) | no | the source |
| Documents 0.12.22 | no | no (`host.objects.dropTarget` not used) | consumes `vault:file`; "Picture from the Vault" button (`pickVaultPictures`: pick, resolve, keep pictures, link, insert); pictures only |
| Whiteboard 0.2.7 | no | no | does not consume `vault:file`; pictures only from the computer (`host.uploads.put`); no block for a file |
| Itinerary (`travel`) 0.16.51 | yes | yes, with `dropMenu` | consumes `*`; a stay or journey has files (`host.files.pick` in the editor, linked on Save, drawn by `host.ui.fileChips`); a foreign drop on a day becomes a link entry through `dropMenu` |

So what is missing is small: the Vault's rows are not draggable, and the step after a drop (is this a file, is it the
right kind, may this person and module use it, link it) would be written once per module. Documents already wrote it once
for its button (pictures only).

## The design

Two pieces, both on what exists. No new route, no new message between frames, no server change.

1. **The Vault's rows become draggable** with the existing `host.objects.draggable`. The drag carries the file's pointer
   `{ module: 'vault', kind: 'file', id, scope: 'space', space }`, never the bytes. Vault module lane.
2. **One SDK call turns a dropped or picked file into a checked file**: `host.files.take`. Every module calls it, from its
   drop and from its button, and gets the same answer. Core lane (`public/sdk/host.js` only).

### The contract

```
host.files.take(object, { dropped?, accept?, multiple?, title?, refuse? })
  -> [{ pointer, name, group, type, size }]
host.files.isFile(ref) -> boolean
```

- `dropped` is what `dropTarget` handed the module (`{ ref }`). With it, `take` uses that pointer. Without it, `take`
  opens the picker (`host.files.pick`, with `multiple` and `title`). So the button and the drop are one call, and a phone
  uses the button.
- `accept` is a list of file groups (`['image']`), or none for any file. Documents and the Whiteboard pass none (decision 3);
  a module that wants only pictures passes `['image']`.
- `refuse` is a sentence. A target that does not take a file in this spot (Itinerary on a bare day) passes it; `take`
  resolves nothing, links nothing and throws that sentence, so the target shows it as it shows every other refusal. The
  target may also test `isFile` first and show nothing at all in `over`.
- `take` resolves every pointer through `host.files.resolve`, which the server answers with the person's and the module's
  own rights. It drops a file that is `removed`, `missing` or `hidden`, or not in `accept`, and throws a plain sentence
  when nothing is left: "Only pictures can go here." (only when `accept` is given), "File removed.", "Not available to you."
- When `object` is given (a pointer from `host.objects.make`), `take` links the files to it (`host.files.link`) before it
  answers, so `host.files.src` and `host.ui.fileChips` work at once. Without `object` it only answers, for a module that
  links later (Itinerary's editor links on Save).
- `isFile(ref)` says whether a dragged pointer is a file (its kind is `file` and its module is a library module), for a
  module's `over` highlight. It asks nothing of the server.

**Who checks.** The server, always. A pointer from a drag is never trusted: any module can start a drag of any pointer
(`objects.ptrStart` checks only its shape), so `take` resolves it with the target module's own rights, and the link and
the picture are refused again by the server if the person or the module may not see the file.

### What each module does with it (each its own small step)

- **Documents:** `pickVaultPictures` moves onto `take` (the button, now "Add from the Vault", takes any file). A dropped
  picture goes in where it lands, as the button already does it (a picture whose address is `object:vault:file:<id>`).
  Any other file goes in as a link line that names the file and opens it with `host.files.open`. Documents keeps its
  `syncFileLinks` and its cap on file pictures, and counts the links too, so a removed picture or link drops its link.
- **Whiteboard:** a dropped picture becomes a picture block that points at the Vault file and draws with
  `host.files.src`. Any other file becomes a **file card** block: the file's name, type and size, drawn by
  `host.ui.fileChips` (the one core piece that draws a linked file; a click calls `host.files.open`). An "Add from the Vault"
  choice for a phone calls `take` with nothing dropped. The manifest gains `"refs": { "consumes": ["vault:file"] }`,
  which an owner approves.
- **Itinerary:** a file dropped on a stay or a journey is linked to it and shows in its file chips; its editor's
  **Add files** moves onto `take` (no `object`, linked on Save as now). A file dropped on a **day** (no stay or journey
  under it) does nothing: before `dropMenu`, the drop calls `take` with `refuse` ("Files go on a stay or a journey.") or
  tests `isFile`, so the day no longer turns a file into a link entry. Other objects dropped on a day keep working.
- **The next module** writes a `dropTarget` that calls `take` on a file and a button that calls `take` with nothing
  dropped, and decides only what to show.

**Which core piece draws a file.** `host.ui.fileChips` (`public/sdk/host.js`) draws a linked file as a chip: a type icon,
the name and the size, a click that opens the file window, and "File removed", "File missing" or "Not available to you" for
a file that is gone or hidden. It listens for renames and removals itself. Itinerary already draws a booking's files with
it (an editor's list and a card's line). Documents' link line and the Whiteboard's file card use it too; neither builds its
own chip. If the Documents editor cannot host a drawn chip inside its text, the link line is plain text that opens through
`host.files.open` and takes its "Not available" words from `host.files.resolve`; the builder says which on the pull request.

## Reuse check

| Piece | Core has | Which | Why |
|---|---|---|---|
| Drag across frames, hit-testing, the label | `host.objects.draggable`, `dropTarget`, the host's relay | 1, use it | built for all modules in plan-drop; a second drag system would be a copy |
| What the drop does | `host.objects.dropMenu` | 1, use it | Itinerary already routes drops through it; a file offer is an own offer |
| Pick, resolve, check the kind, link | `files.pick`, `files.resolve`, `files.link`, each on its own | 2, extend core once: `host.files.take` | Documents' `pickVaultPictures` already strings them together; Itinerary's editor half does; Whiteboard would be the third copy. Both move onto `take` |
| Who may see the file | `fileSight`, `consumerMayLink`, resolve and `setLinks` | 1, use it | no server change |
| Show a picture, a file chip, open a file | `files.src`, `ui.fileChips`, `files.open` | 1, use it | built (#1618, plan-attachments-vault); `fileChips` already draws Itinerary's booking files, so the file card and the link line use it, no per-module chip |
| A "not here" answer for a target | nothing | 2, in `take` (`refuse`) | Itinerary needs it now; any target may |
| A picture block and a file card on a board, a picture and a link line in a document's text | nothing | 3, in the module | only that module places them |

## Left to build, in order

1. **Core: `host.files.take` and `host.files.isFile`** (`public/sdk/host.js`), with a check
   `tools/check-sdk-file-take.mjs` against a stubbed `call`. Try build, core lane. experience-design.
2. **Vault: rows draggable** with `host.objects.draggable` (in the list and the grid; a space file only). Patch bump. Vault
   module agent.
3. **Documents: a drop target, any file.** `pickVaultPictures` onto `take`; a dropped or picked picture goes in as a
   picture (as now), any other file as a link line; `syncFileLinks` and the cap count both. Patch bump. Documents
   module agent. Bigger than a picture-only step: it adds the link line (the pictures themselves are #1483, built).
4. **Whiteboard: a drop target, a Vault picture block, an "Add from the Vault" choice**, `consumes: vault:file`. Patch
   bump; the refs change is said on the pull request. Whiteboard module agent. Closes #458.
   **4b. Whiteboard: the file card block** (drawn with `host.ui.fileChips`, open through `host.files.open`, saved and
   synced like other blocks, its link dropped when the block is deleted). Its own pull request, patch bump, after 4.
   This is the biggest step: a new block kind.
5. **Itinerary: a file dropped on a stay or journey is linked**, and **Add files** onto `take`. Patch bump. Itinerary
   module agent.
6. **Itinerary: a file dropped on a bare day does nothing** (`take` with `refuse`, or `isFile`, before `dropMenu`). Its own
   module-lane step and pull request, patch bump, small. Itinerary module agent.
7. **Documentation:** api-module-sdk ("Linking files from your objects", "Dragging"), the user guides of the four
   modules. content-manager.

Steps 2 to 6 each need only step 1, and can go in any order (4b after 4).

## Verify

- Step 1, **checked by a tool:** `take` with a drop, with a pick, with each refusal state, with `accept` and with none (any
  file), with `refuse` (nothing resolved or linked), with and without `object` (link called or not), a pointer that is not
  a file.
- Steps 2 to 6, **checked by a tool:** each module's own tests (`npm run check:module -- <id>`).
- **Seen live** in a browser on a throwaway server, no LiveKit needed (a drag is not part of a call): drag a Vault row
  onto Documents, the Whiteboard and an Itinerary stay, in sandboxed frames and in the page, each with a picture and with
  a file that is not a picture (a PDF): a link line in the document, a file card on the board, both opening the file; a file
  dropped on an Itinerary day does nothing and shows the sentence, while another object dropped on that day still works; a file shown to Only me
  dragged by its adder onto a shared document or board shows "Not available to you." to a second member; a removed file shows "File removed." on the link and the card; a document or board holding many file links; the
  button route on a narrow window.
- **Not verifiable here:** a real phone or tablet, Safari, a pen.

## Risks

- **The drag across frames.** Already in use by every module; the Vault adds a source, not a new path. A drop on a
  module that is not a file target does what it does today with any object (often nothing).
- **Touch.** `draggable` ignores touch, so a phone has no drag. The button route (`take` with nothing dropped) is the
  phone route, and every target module gets one.
- **A file hidden or removed later.** The pointer stays; `files.src` and `fileChips` already show "File removed." or the
  hidden state to whoever cannot see it.
- **A file someone else cannot see, or that was removed.** A file shown to Only me on a shared board or document shows as
  "Not available to you." to the others; a removed or hidden file stays as a pointer and reads "File removed." or
  "Not available to you." in the link line and the card. That is the Vault's privacy rule working, but it may surprise.
- **Many file links.** A document or board holding many files draws many chips, each of which resolves its file. Documents'
  cap on file pictures stays; the builder checks that a long document and a busy board still draw (and counts links as
  well as pictures against a sensible cap, which the module agent sets and says on the pull request).
- **Huge files.** Only a pointer moves; nothing is copied into the module. A picture is drawn through `files.src` (Vault
  pictures are at most 25 MB; its cache is bounded); other files are opened in the file window, never loaded by the module.
- **Guests.** A guest cannot see the Vault, so cannot drag from it, and sees a Vault picture as unavailable. A
  "my files" (person scope) Vault file is not draggable onto a space's object (small choice, below).
- **Links left behind.** A picture, a link line or a file card deleted from a board or a document must drop its link, as
  Documents' `syncFileLinks` does. Whiteboard needs the same (module lane).
- **Itinerary's change.** Refusing a file on a bare day changes what a drop does today there. It is confined to the
  drop of a file; other objects on a day, and files on a stay or journey, are untouched.

## Small choices taken (the planner's lean, written down)

- The call is named `host.files.take` and lives in the SDK only; no host handler, because it only strings existing calls.
- Only space files are draggable; a person-scope file would be private on a shared object.
- One drop takes one file (the drag carries one pointer); the button may take several.
- Dragging a file from other places (a file chip on a booking, into a document) is not now; Vault rows only. If wanted
  later, `host.ui.fileChips` becomes a drag source in core once, for every module (2026-12-15, the planner's lean taken).

## Open questions

None that block the build. The two points the builders settle and say on their pull requests are the Documents link line
(a drawn chip or plain text, see "Which core piece draws a file") and the cap on file links in one document or board.
