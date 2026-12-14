# Documents Pictures Plan

**Audience:** Thomas decides what a document's picture is, how it is written and what ships. experience-design (the
Documents module agent) builds the module's side; server-development builds the one shared core piece named in step 1
(decision 4); quality-assurance reads the add and the stored text as the plan marks; content-manager documents once
a step lands.

**Status:** all questions answered (decisions 1 to 8) and the plan approved for the build by Thomas's decisions. The plan
was merged on 2026-12-04 and Thomas answered the last question that day. GitHub issue #1483 ("Documents: Pictures in a document"); Thomas, 2026-12-04, asked the
Documents module agent to plan it. He answered three questions with his clickable choices the same day (decisions 1 to
3), four more later that day (decisions 4 to 7) and the last, on guests, after the plan was merged (decision 8).
Built so far (Documents module agent): step 2, add and show (0.12.11); size and alignment (0.12.12, decisions 9 to 11);
the tidy-up of unused pictures (0.12.15, decision 12); captions (0.12.16, decision 13); the Markdown download with pictures (0.12.17, decision 14). Vault pick (0.12.22, decision 15). Still to come, on Thomas's word: an agent's `addPicture`, and moving the Whiteboard and Research onto the shared
preparation.

**What was read.** `CLAUDE.md`; [plan-documents](plan-documents.md) (decisions 5 and 9);
[plan-documents-rich-editor](plan-documents-rich-editor.md) (source nodes, the read-back rule);
[plan-documents-coediting](plan-documents-coediting.md); [plan-documents-paper-layout](plan-documents-paper-layout.md)
("Images, later, stay whole too");
[plan-agent-documents-whiteboard](plan-agent-documents-whiteboard.md) (decision 6, contract 6, step 8);
[plan-attachments-vault](plan-attachments-vault.md); [api-modules](../api/api-modules.md) ("Module uploads");
`public/sdk/host.js` (`host.uploads`, `host.files`); `modules/whiteboard/src/whiteboard-lib-i-pictures.js`;
`modules/documents/src/documents-lib-d-reader.js`, `-l-schema.js`, `-actions.js`;
`documentation/known-issues.md` (the Whiteboard's picture items). Facts are marked **(code)** or **(docs)**; nothing was
run.

## Why

A person writing a trip document can't put a picture in it. Today a Markdown picture, `![](...)`, reads as plain text:
the reader's rule is that raw HTML, pictures and unsafe links come out as text **(code: the reader keeps them as a
source node whose Markdown it writes back word for word)**. `plan-documents.md` put pictures "in a later step" and
decision 9 there forbids outside image fetching at render time, so the picture must be one the server holds.

## What it is today

- **A document is Markdown**, stored as a small record `doc:<id>` and text chunks `text:<id>:<chunk>`. The Markdown is
  the one stored form; the rich editor and the reading view both read it, and a save must read back exactly
  (the rich editor's read-back rule) **(docs)**.
- **A picture in the text** is a source node: shown as its Markdown text, kept exactly, never drawn **(code)**.
- **Documents declares no `uploads`** **(code: `module.json`)**.
- **The Whiteboard keeps pictures** with the manifest's `uploads` and `host.uploads` (`put`, `thumb`, `url`, `list`,
  `remove`), per space. Its page prepares a picture itself (sniff the type from the first bytes, shrink to about 2000 px,
  make a 400 px thumbnail, retry on a 429) in `whiteboard-lib-i-pictures.js`, 206 lines **(code)**. **Research** also
  calls `host.uploads.put` with its own preparation **(code)**.
- **The server** checks each upload from its own bytes, takes out what rides along (text, comments, thumbnails, maker
  notes, editing history and, unless asked, the position), serves it with its picture type only, and limits it:
  JPEG, PNG or WebP, at most 10 MB a file and 500 files a scope by default, 30 uploads a minute a person and module
  **(docs: api-modules, "Module uploads")**.
- **Known gaps from the Whiteboard that apply here:** a picture's file stays when the picture is deleted (undo, copies
  and other people's undo may need it) and still counts toward the file cap; in a sandboxed module frame a picture shows
  "Picture not found" (the frame's origin is `null`); a removed member may still load a picture for up to an hour
  **(docs: known-issues)**.

## Reuse check

What core already has, and what each piece of the feature does about it (CLAUDE.md, "Reuse before building").

| Piece | Core has | Which | Why |
|---|---|---|---|
| The file's store, the sniff and clean of the bytes, the route, the limits | The `uploads` manifest declaration and `/api/modules/:id/uploads` | **Use it** | Decision 1. Documents declares `uploads` as the Whiteboard does; nothing new in core for storing. |
| Drawing the picture from an address | `host.uploads.url(id, { scope: 'space' })` | **Use it** | Returns the address the frame loads. |
| Preparing a picture in the page (sniff, shrink, thumbnail, retry on a 429) | Nothing shared. The Whiteboard has 206 lines of it; Research has its own | **Extend core once, and move the copies onto it** (decision 4) | Two modules have built it already. CLAUDE.md says logic that two modules have each built is filed as a `Core:` issue and planned, never copied a third time. A shared SDK piece (for example `host.uploads.prepare(file)` answering the ready main and thumbnail) is used by Documents, the Whiteboard and Research. |
| The picture's place in the text | The Markdown; the reader's and the editor's source node | **Build in the module** | Only Documents writes a picture into Markdown. |
| Picking a file from the Vault | `host.files.pick`, `host.files.link` | **Not used** in this plan | Decision 1 chose the module's own uploads. A Vault pick stays a later possibility (see What is not decided). |
| An agent adds a picture | The agent picture route and the `add_picture` tool (agent plan step 8) | **Use it later** | Documents adds an `addPicture` action only after step 8 is built. Not in this plan's first build (decision 3). |
| Print and Save as PDF, and a Markdown download | The module's own output library (`documents-lib-u-output.js`, `-e-export.js`) | **Build in the module** | |

## Decisions

Thomas, 2026-12-04, answering the planner's questions with clickable choices:

1. **The picture's file lives in Documents' own uploads**, declared in the manifest as the Whiteboard declares its own
   (option A, the planner's lean). *Reason:* nothing new to store; paste and drop work straight into the text; core
   already serves, sniffs and cleans it.
2. **A picture is written in the text as `![alt](upload:<picture id>)`** (option A, the planner's lean). *Reason:* a short
   address only Documents knows. The page asks the host for the real address, so the text holds no route and no
   space id, and a copy of a document into another space still reads.
3. **The first build is "Add and show".** A bar button, paste and drop add a picture; it shows in the reading view, the
   rich editor and print; it stays whole across a Paper page break; it works in a shared document and the text stays
   exact. Size and alignment, captions, an agent's `addPicture`, and a Markdown download that carries the pictures are
   later steps.
4. **Core gets one shared picture preparation first** (the planner's lean). *Reason:* the Whiteboard and Research each
   built their own, and the reuse rule says a third copy is not built. Documents, the Whiteboard and Research all use it.
5. **The alt text is an optional field after the add** (the planner's lean). Empty is allowed and shows as "Picture".
6. **The limits stay at the defaults** (the planner's lean): 10 MB a file, 500 files a space.
7. **A Markdown download leaves a placeholder for each picture** in the first build (the planner's lean), written
   as `![alt]()`. A download that carries the pictures is a later step.
8. **A guest sees a document's pictures exactly when they can read the document** (option A, the planner's lean,
   "Same as the text"; Thomas, 2026-12-04). It follows the module's `read` permission, the same as the text. *Reason:*
   one rule for the text and the pictures, with nothing new to build or explain.

Thomas, 2026-12-04, step 3 (size and alignment), answering with clickable choices:

9. **A picture's size is set by dragging a handle to any width** (not named sizes). *Reason:* Thomas's choice. The width
   is kept as a whole percent of the text width, 5 to 100, so it holds on Fluid, on Paper and in print.
10. **Size and alignment are kept in the picture's title slot**: `![alt](upload:<picture id> "45% right")` (the
    planner's lean). The title is words in any order: a width `5%` to `100%`, and `left`, `center` or `right`. A picture with
    neither keeps today's form, so nothing stored changes. A title that is anything else keeps the picture a source node, as
    today.
11. **Alignment is left, center or right, the picture on a line of its own, with no text wrapped around it** (the planner's
    lean). A picture with an alignment draws as a block; one with none stays in the line of words as today.
12. **The tidy-up of unused pictures** (Thomas, 2026-12-05, "Tidy-up of unused pictures"; the three open questions were left
    to the planner's lean and are written here): a picture is *unused* when no stored text has its address (the trash and
    old copies count as having it) and it was added more than a week ago. **Remove unused pictures** is an item of the list's
    menu: it counts them, says the space it frees and asks once; it reads again before removing. Each person removes the
    ones they added; an owner or admin any (the server's rule). A file a Clear or an agent holds is refused by the server and
    reported as staying.
13. **Captions** (Thomas, 2026-12-07, with clickable choices): a caption is kept in the picture's title slot after the size
    and place, `![alt](upload:<id> "45% right: Words under it")`, or `": Words"` with neither; the first colon splits them.
    *Build note:* the planner's example used a bar, but a bar splits a table cell, so the build uses a colon. A caption is
    plain words on one line, at most 200 characters, with no double quote, backslash or bar (they are taken out); any other
    title stays a source node as before. It is written from the picture's menu (**Add a caption**, **Change the caption**,
    **Remove the caption**) and shows under the picture, centred and quiet, in the reading view, the editor and print. A
    picture with a caption is a block (left unless it has a place). The Markdown download writes the caption as an italic
    line under the picture's words. Search reads the caption.
14. **The Markdown download with pictures** (Thomas, 2026-12-07, with clickable choices): a document that holds pictures
    downloads as `<title>.zip`: `<title>.md` and a `pictures/` folder (`pictures/1.jpg`, `2.png`, in order of first
    appearance, one file per picture however often it is used); the Markdown points at them, so other tools open it
    whole. A document with no pictures still downloads as a plain `.md`. The page fetches the pictures with the address
    the `<img>` uses, four at a time; one that cannot be fetched stays `![words]()` and the person is told how many.
    The zip is stored (not squeezed) and written by a small function in the lib; no library is added.

15. **A Vault picture (Thomas, 2026-12-14, answering with clickable choices).** A picture picked from the Vault is written as a picture whose address is `object:<module>:file:<id>`, the address a link to that Vault file already uses, with the same title slot for size, place and caption; no new address. The document links the file (`host.files.link`) and keeps those links true as its text changes, up to 20 Vault pictures a document (`setLinks` takes 20). It is shown with `host.files.src`; core's rules decide who sees it. The manifest consumes `vault:file`, which an owner approves.

## The contract

Specific enough to build from. Where a fact needs the build to confirm it, it says so.

### Manifest

- `uploads: { types: ["image/jpeg", "image/png", "image/webp"], maxBytes, maxFiles }`. The defaults (10 MB, 500 files
  for a space) hold (decision 6). A document's text still holds only the id.
- A version bump, and the module's `THIRD-PARTY.md` unchanged (no library is added).

### The text

- **A picture is written `![alt](upload:<picture id>)`.** The alt text is plain text, and the id is the one the upload route
  answered. It is an inline form, as Markdown makes it: it can stand inside a paragraph, a list row or a table cell.
- A picture with any other address (a web address, a data address, a path) stays what it is today: a source node,
  shown as text, kept exactly. Nothing outside the server's own uploads is ever fetched (plan-documents decision 9).
- The size limit of a document (150,000 characters) is unchanged; a picture costs the length of its Markdown.

### The reader and the views

- `documents-lib-d-reader.js` reads the picture form above into a picture token `{ id, alt }` instead of a source node.
  Every other picture stays a source node.
- The reading view draws an `img` whose address it asks of `host.uploads.url(id, { scope: 'space' })`, with `alt` as its
  text, at most the page's width, with no outside address. A picture that is not there (removed, or a sandboxed frame)
  shows a plain box with its `alt` and "Picture not found", never a broken image.
- The rich editor gets one new inline node, `picture` (attrs `id`, `alt`), an atom that is selected and deleted as one
  character. It writes back exactly the picture form above. **To confirm in the build:** that the read-back rule holds
  with the node, including in a list row and a table cell, over the module's corpus plus pictures, and that the
  Markdown box shows the same text. A picture that does not read back exactly stays a source node, as anything the
  editor cannot keep.
- In a shared document the node is part of the Yjs document like any other; two people adding a picture at once both
  keep theirs. **To confirm in the build:** the writer's save and the snapshot keep the text exact with pictures in it.
- Paper layout: a picture stays whole across a page break (the paper layout plan, "Images, later, stay whole too"); a
  picture taller than a page is scaled to fit the page. **To confirm in the build:** the measure waits for a picture to
  load, since its height is not known before.
- Print and Save as PDF show the pictures. The thumbnail tiles and the list's excerpt do not (the excerpt drops the
  picture's Markdown).

### Adding

- A **Picture** button in the rich editor's bar, and paste and drop of an image into the rich editor. The Markdown box
  keeps what it has: typing the Markdown by hand works if the person knows the id.
- The page prepares the picture with the shared piece of step 1, sends it with `host.uploads.put`, then its thumbnail with
  `host.uploads.thumb`, and only then puts the node in the text, so a failed add leaves nothing in the document. Several
  pictures added together are one step of undo. A refusal for now (a 429) waits the time the server names.
- The person gives the picture's `alt` after adding it (a short field; empty is allowed and shows as "Picture").
- GIF becomes a PNG of its first frame, as in the Whiteboard (the server keeps JPEG, PNG and WebP).

### Removing and keeping

- Deleting a picture from the text never removes its upload, for the Whiteboard's reasons (undo, copies and other
  people's undo history may need it; only the adder or an owner may remove it). The file stays with the space until the
  space goes. This is the known gap above; a tidy-up that lists unused uploads is a later step.
- Who can see it: whoever the space's `read` permission lets see the module's uploads. A guest's view of a document
  follows the same `read` rule (decision 8); the build still confirms it with a guest check, but it is not a question.

### Not in this contract

A Vault pick, captions, an agent's `addPicture`, the Markdown download with pictures, and
Whiteboard-style cropping or blurring.

## Left to build, in order

1. **A shared picture preparation** (server-development with experience-design, core, 1; decision 4). One SDK piece for sniffing, shrinking, making the thumbnail and retrying, used by Documents; the
   Whiteboard and Research move onto it. A `Core:` issue is filed for it first (CLAUDE.md, Reuse before building).
   *Check:* a core test for the piece; each module's own checks still pass.
2. **Add and show** (Documents agent, module lane, 2; built in Documents 0.12.11, 2026-12-04, as a try build, merge on Thomas's word). The manifest's `uploads`, the reader token, the reading view's
   `img`, the rich editor's `picture` node, the bar button, paste and drop, `alt`, print, the Paper layout rule, and the
   shared-document checks. Needs step 1.
3. **Later, each on Thomas's word:** size and alignment (done, 0.12.12); captions (done, 0.12.16); a Vault pick; the tidy-up of unused uploads (done, 0.12.15); the
   Markdown download with pictures; an agent's `addPicture` (after agent plan step 8).

## Verify

Checked by tool: the reader and the editor's round trip with pictures over the module's corpus and fuzz (exact text
back, a picture in a list row and a table cell, an unknown id, a picture with another address); the stored text of a
shared document with a picture; the manifest's limits; the add's order (upload, thumbnail, then the text) with a fake
host that refuses and rate-limits; the paper measure with a picture of a known size. Seen live with a real browser:
paste, drop and the button; a picture in a shared document with two people; print. **Cannot be verified here:** a
sandboxed module frame, Safari and Firefox, a phone, a real print dialog, a guest, and anything needing LiveKit (nothing
here does).

## What is not decided

- A Markdown download that carries the pictures (a zip, or inline data); the first build leaves a placeholder.
- A Vault pick for a picture already in the Vault (decision 1 chose uploads only; the planner suggested it as a second
  step).
- Captions.
- A tidy-up of unused uploads.
- Cropping, blur or other edits (the Whiteboard has them; the plan does not).

## Open questions

None open. The one question of the draft, and the decision that answers it: whether a guest may see a document's
pictures is answered by decision 8 (a guest sees them exactly when they can read the document).
