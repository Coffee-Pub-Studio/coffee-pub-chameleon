# Agent Use of Documents and the Whiteboard Plan

**Audience:** Thomas, who decides. server-development builds the core pieces (object parts in the agent's records and
Undo, the agent's picture route, agent comments, the runner's new facts and effects, the checks); the Documents and
Whiteboard module agents build each module's actions library (module lane); quality-assurance reads the core steps
marked security; content-manager documents once a step lands.

**Status:** draft, 2026-12-02. Nothing decided, nothing built. Drafted by product-planner from Thomas's request of
2026-12-02: "Documents: an agent should be able to fully manage, contribute to, modify and add comments to documents.
Whiteboard: an agent should be able to add flows, images, and fully use the tool, including adding comments to things."
Facts are marked **(code)**, read on `origin/main` at `383474d0`, or **(docs)**, read in the documentation. Nothing was
run.

**What was read.** `CLAUDE.md`; [plan-agent-access](plan-agent-access.md); [plan-agent-matrix](plan-agent-matrix.md)
(Decisions); [plan-agent-edit-delete](plan-agent-edit-delete.md) (Decisions, "The contract" 1 and 4);
[plan-comments](plan-comments.md); [plan-documents-coediting](plan-documents-coediting.md);
[architecture-agent-access](../architecture/architecture-agent-access.md); [api-agents](../api/api-agents.md);
[userguide-agents](../userguides/userguide-agents.md); [architecture-documents](../architecture/architecture-documents.md);
[architecture-whiteboard](../architecture/architecture-whiteboard.md); [api-modules](../api/api-modules.md) ("Actions the
server carries"); the Documents and Whiteboard user guides. In code: `server/agent-routes.js`; `commentAccess` and
`commentReaders` in `server/index.js`; `server/comments.js`; `ownRefAt`, `agentChangesBefore`, `agentChangesAfter`,
`busInput` and the upload routes in `server/index.js`; `cleanRefs` and `INPUT_TYPES` in `server/modules.js`;
`server/delete-path.js`; `server/action-catalog.js`; `server/image-clean.js`; `server/mcp.js` (the message limit);
`agentSetRaw` in `server/store.js`; both `module.json`s; `modules/documents/src/documents-lib-v-coedit-save.js`,
`-x-coedit-meta.js`, `-a-records.js`; the Research manifest's `actions` as a model.

## What it is today

**What an agent can do in these two modules now.**

- **Read raw data only.** With the module's `view` row ticked in the Agent column, `read_data` returns every stored key:
  Documents' `doc:<id>` records and `text:<id>:<c>` chunks (and the bookkeeping `_lock`, `_trash`, `ydoc:*` keys), the
  Whiteboard's `board:<id>` records and `block:<board>:<id>` blocks **(code, `AGENT_ROUTES`)**. It can't see a picture:
  the upload routes are not on the gate **(code)**.
- **No search, no links, no Undo records.** Neither module declares `refs` **(code, both `module.json`)**, so
  `search_objects` and `resolve_objects` find nothing of theirs, and an agent's write there would not be recorded for the
  review list: `agentChangesBefore` records only keys that `ownRefAt` maps to a `refs.produces` kind **(code)**.
- **No changes.** Neither declares `actions`, so `list_actions` offers nothing and `ask_for_change` has nothing to ask
  for **(code)**. No delete action either: api-agents lists Documents and the Whiteboard among the modules with none
  **(docs)**.
- **No comments.** `/api/spaces/:id/comments` is not on the gate, and `commentAccess` refuses `req.agent` with 403 "You
  can't see comments here." in case it ever were; `commentReaders` never counts an agent, so it is never told
  **(code, `server/index.js`)**. Plan-comments decision 12 (a project manager's small choice, flagged for Thomas to
  correct) says agents may read threads later "and never write" **(docs)**. Thomas's request corrects it.

**Documents, the parts that matter here.**

- A document is the record `doc:<id>` plus up to 6 text chunks; at most 150,000 characters of Markdown. The record is
  the commit: chunks are written first, the record last, under the version read **(docs)**. The record carries `lock`
  (who locked it) when co-editing is on **(code, `documents-lib-a-records.js`)**. Deleting moves a document to the
  module's own trash, `_trash:<id>`, for 7 days **(docs)**. There is no version history beyond that trash.
- **Co-editing is on by default** (plan-documents-coediting decision 9). While a document is open, the live state is a
  Yjs document in each page; one page, the writer, saves its merged state as Markdown. The save's own header says: when
  the stored record has changed since this page last read it, "this page's state is the merged one ... so it is written
  under the new version" **(code, `documents-lib-v-coedit-save.js`)**. So a text written from outside the live session
  (an agent's server write, or an Undo from the review list) is not taken into the Yjs state and would be overwritten by
  the next live save. Read as code; a test must confirm it.
- A person who has a document open for editing holds `ydoc:<id>:w:<person>`, renewed every 5 seconds and dead after 60
  **(code, `DL_LEASE`)**. The server can read it, so it can tell "someone is editing this now".
- Tags are core's (`"tags": true`, `server/tags.js`); a document's tag ids sit in `tags:<id>`. Documents is the only
  module with `"tags": true` **(code)**. The space's tag list is not on the gate.

**The Whiteboard, the parts that matter here.**

- Each block is its own key, `block:<board>:<id>`, written whole; last write wins with no version **(docs)**. Types:
  note, text, shape (rectangle, ellipse and the flowchart shapes), line, connector, stroke, highlight, timer, table,
  image, frame. A connector joins two blocks by id and its route is worked out when drawn, so it needs no positions
  **(docs)**. Pages hear every write through the module stream, so a server write shows live.
- Undo is each person's own, in page memory, field-wise and three-way **(docs)**. An agent's change is in nobody's page
  history.
- A picture is an upload (JPEG, PNG or WebP, 5 MB, 500 files a space) plus an image block holding its id **(docs)**.
  The page resizes and makes the thumbnail; the server only checks and strips the bytes (`server/image-clean.js`, "Resizing
  and a thumbnail are made by the page") **(code)**.
- Removing a board is a write (`deleted` and `trashedAt` on `board:<id>`); removing a block is a data `DELETE` **(docs)**.

**The core pieces an agent's change runs through.**

- **The runner** carries a request at once, as the agent: at most 10 writes a request, input at most 64 KB, text inputs at
  most 8,000 characters (`ACTION_TEXT_MAX`), input types `string, text, date, datetime, boolean, number, ref, object`
  (no list type), 16 actions a module, 20 inputs an action **(code, docs)**. Its effects are `writes`, `links`,
  `schedules`, `notify` and `phaseEnd` **(docs)**.
- **Records and Undo:** each added or edited object key is a review-list line with Undo for 7 days; an edit holds only
  that one key's earlier value (`holdEdit`), at most 256 KB **(code)**. A delete holds the object and its children
  (`moduleGuards.childrenOf`) **(code, `server/delete-path.js`)**.
- **The AI catalog** takes every described `write` action on an existing object unless it says `aiChat: false`, and
  `tools/check-catalog.mjs` compares it with a golden file **(code)**.
- **Agent column defaults:** each module row starts at its member default (plan-agent-matrix decision 5), and Documents'
  and the Whiteboard's `edit` are on for members **(code, `agentSetRaw`)**.
- **MCP:** one message is at most 64 KB **(code, `server/mcp.js`)**.

## The problem

"Fully manage" Documents and "fully use" the Whiteboard need, beyond reading: making, renaming, writing and changing a
document; tags; deleting by ask; adding and changing blocks of every type; flows (shapes joined by connectors, inside a
frame); tables; pictures; boards; arranging; removing; and comments on both. Three things are hard:

1. **A document people have open.** A plain server write is lost under co-editing (above), and the same is true of the
   review list's Undo today.
2. **An object made of several keys.** A document is a record and its chunks; a board is a record and its blocks. Core's
   records, holds and Undo know one key per object, so an agent's change there could not be undone whole.
3. **Many writes at once.** A flow of 8 steps is 8 shapes and 7 connectors: 15 writes, over the runner's 10.

## Reuse check

What core has for each piece, and which case it is: (1) use it, (2) extend core once and move copies onto it, (3) build
it in the module.

| Piece | What core has | Case | Why |
|---|---|---|---|
| Carrying the changes | The runner, `actions.server`, `ask_for_change`, `list_actions`, `object_format` | 1 | Every bundled module with agent actions uses it; nothing new. |
| Cleaning and storing a document or block | Documents' `a-records`, `b-chunks`; the Whiteboard's `wbClean` and block types | 1 (module's own) | The same library runs on the page and the server, so the agent's writes pass the module's own rules. |
| An object made of several keys | Comments' `"comments": { "parts": { "board": "block" } }` and `objectAlive`; delete's `childrenOf` | 2 | One `parts` declaration on a `refs.produces` kind, read by comments, the agent's records and holds, Undo and the delete path. Comments' own `parts` moves onto it. |
| One review line per request | `agent-records.js`, `public/agent-review.js` | 2 | A flow adds 15 blocks; one line and one Undo per request helps every module. |
| More than 10 writes in one request | The runner's cap | 2 | Only if Thomas wants it (question 6). |
| A document edit while people type | Nothing | 3 | Only Documents has a live Yjs state. |
| Tags | `server/tags.js`, `host.tags` | 2 | The runner's facts gain the space's tag list for a module with `"tags": true`. |
| An agent's picture | The upload store and its cleaning (`module-uploads.js`, `image-clean.js`) | 2 | One agent route onto the same store; any module with `uploads` can then take a picture from an agent. |
| Agent comments | `server/comments.js`, `host.ui.comments`, the agent mark (`.sdk-status`, as in Chat) | 2 | The gate gains the read, reply and resolve routes; the runner gains a `comment` effect so each module checks its own anchor. |
| A comment's change in the review list | `commented` records with Undo (GitHub issue comments) | 2 | The same change kind, now for core comments too. |
| The flow syntax and layout | Nothing | 3 | Only the Whiteboard draws flows. |

## Options

### 1. Changing a document people have open

- **A. Refuse while anyone has it open.** The handler reads the `ydoc:<id>:w:*` leases (and `_lock:<id>` with
  co-editing off) and refuses: "Someone is editing this document now. Try again when they are done." *Costs:* little.
  *Rules out:* changing a document that stays open all day.
- **B. Refuse now; then the open session takes the change in (lean).** Step 2 ships A as a guard. Step 3 teaches the
  page to take in a text saved from outside: when it hears a `doc:<id>` save it did not make, it compares the stored text
  with the text its session last saved, block by block, and applies the blocks that changed only outside as one Yjs
  change through the gate; a block changed both in the session and outside keeps the session's words, and the page says
  "A change by Claude (agent) to a paragraph being edited was not kept." Then the guard is lifted. *Gains:* the review
  list's Undo is safe in an open document too. *Costs:* a three-way block merge in the module and live tests with two
  pages.
- **C. Hand every agent edit to the open page.** The server leaves the edit in a key the writer page applies. *Costs:*
  an edit that waits for a page, against plan-agent-edit-delete decision 8.

### 2. Removing Whiteboard blocks

Decision 2 of plan-agent-edit-delete: an agent deletes nothing without a right and a person's approval of each delete.

- **A. Every removal is a delete ask.** *Costs:* tidying a flow it just drew means asks a person must approve one by one.
- **B. Blocks it added itself, directly; others by ask (lean).** Taking back its own work is like Undo: it is listed with
  Undo in **What it changed**. A block anyone else added or changed since needs an ask. *Rules out:* nothing kept.
- **C. A block is a part of the board, so removing one is an edit of the board, with Undo and no ask.** *Costs:* reads
  as a way round decision 2.

A whole board or a document is deleted only by ask in every option; Clear and the board's purge never.

### 3. Comments by agents

- **A. None** (plan-comments decision 12 as it stands).
- **B. Start threads, reply, resolve and edit its own; read every thread (lean).** It never resolves another's thread
  and never deletes a comment; a person removes an agent's comment with Undo or **Delete**.
- **C. As a member:** resolve any thread too.

### 4. Pictures

- **A. None.**
- **B. Its own picture route, behind an Agent-column row off by default (lean).** `POST /api/spaces/:id/pictures`,
  JPEG, PNG or WebP, the module's own size limit, cleaned as a person's, 20 a day; then `whiteboard:addPicture`.
- **C. Only pictures already in the space** (the Vault), placed by reference. *Costs:* a core copy between modules'
  uploads; Claude can't add a picture it made.

### 5. How a flow is given

- **A. A small Mermaid flowchart subset in one `text` input (lean).** Claude writes it well; the module parses it
  (nodes, shapes `[]` `()` `{}` `([])` `[/ /]`, `-->` with `|label|`, `TD` or `LR`) and lays it out. Case 3.
- **B. Lines of our own** (`Step`, `A -> B: label`). Easy to parse; a new syntax to teach.
- **C. A core `list` input type.** Every module could take lists. *Costs:* a change to the bus, the catalog and the AI's
  tool schemas.

### 6. Writes in one request

- **A. 10, as now.** A flow of 5 steps or more takes several requests and several review lines.
- **B. An action may declare up to 50 writes (lean).** The request still costs one of the agent's writes; the module's
  own write limit (240 a minute) counts each key.
- **C. Up to 50, each key counted as one of the agent's 300 writes a day.**

### 7. When these actions ship

- **A. The Agent column's Documents and Whiteboard rows stay at their member default (on).** An agent already in a
  space can change documents the day the build lands.
- **B. These two modules' `edit` rows start off for agents until an owner ticks them (lean).** Keeps decision 5's reason,
  "nothing an agent can do changes until an owner ticks something". Needs a small core change: a manifest permission
  default may name `agent`.
- **C. On, with one bell line to owners saying what agents can now do.**

## Decisions

None yet. Earlier decisions this plan follows, and does not reopen:

- An agent is a member narrowed by the gate, scoped to its spaces, with the Agent column choosing within the gate
  (plan-agent-access decisions 3 and 4; plan-agent-matrix decision 1).
- Edits are direct, labelled, listed in **What it changed** with Undo for 7 days (plan-agent-edit-delete decisions 3
  and 6). Deletes need the **Ask to delete** row and a person's approval of each (decisions 1 and 2).
- Every agent action runs on the server at once; nothing waits for a page (decision 8).
- Limits: 60 reads and 20 writes a minute, 3,000 and 300 a day; the log keeps no content (plan-agent-access 12, 15).
- Comments: a core piece, a core file per space, the `comment` Roles permission, no guests (plan-comments 1 to 4).

## The contract (on the leans)

### Core

1. **Object parts.** A `refs.produces` kind may say `parts: ["<prefix>"]`: keys `<prefix>:<object id>:<rest>` belong
   to that object. Documents: `document` at `doc:{id}` with parts `text`; the Whiteboard: `board` at `board:{id}` with
   parts `block`. Read by: comments' `objectAlive` (the manifest's `comments.parts` goes; `"comments": true` again);
   `agentChangesBefore` (a part key's write is a change of its object, and the hold keeps the object's record and every
   part the request writes, all or nothing); Undo (puts back record and parts together, or removes added parts); the
   delete path (parts go and come back with the object). A hold over 256 KB is listed "Too large to undo", as today.
2. **One line per request.** **What it changed** shows one line per request ("Claude (agent) added 15 blocks to the
   board "Plan" in Whiteboard"), with one Undo for all its keys, refused whole when any key has changed since.
3. **Writes per request** (question 6, lean B): an action may declare `writes: <11 to 50>`; refused at install above 50.
4. **Tags in the runner.** For a module with `"tags": true`, `ctx.tags` is the space's tag list `[{ id, name }]`; a
   write to `tags:<id>` is checked to hold only those ids. New tag names are not made by an agent.
5. **Agent defaults** (question 7, lean B): a manifest permission's `default` may hold `agent: false`; `agentSetRaw`
   reads it before the member default.
6. **Pictures** (question 5, lean B; security). `POST /api/spaces/:id/pictures?module=<id>` on the gate, needs the new
   agent-only row `agentPictures` ("Add pictures", Agents group, off) and the module's `write` row; the module must
   declare `uploads`. Body: the bytes, at most the module's `maxBytes`; sniffed and cleaned by `image-clean.js` (position
   always dropped); stored with `by` the agent. Answers 201 `{ upload: { id, type, size, width, height } }`. Counts as
   one write; at most 20 pictures a day for each agent (429 "The agent has added as many pictures as it may today.").
   No thumbnail: the page draws the picture itself where it has none (to confirm in the build). MCP: `add_picture`
   (`space`, `module`, `name`, `data` as base64), and `/mcp` takes up to 7 MB for this one tool only, else 64 KB. The log
   line keeps the upload id and size, never the bytes. An agent still can't read or delete an upload.
7. **Agent comments** (question 3, lean B; security).
   - The Agent column gains the `comment` row (in `AGENT_BUILT_IN`, off for agents).
   - On the gate: `GET /api/spaces/:id/comments` (a read), `POST /api/spaces/:id/comments/:thread` (a reply; a write),
     `PATCH /api/spaces/:id/comments/:thread` with `{ resolved }` only, on a thread the agent started (a write), and
     `PATCH .../comments/:thread/:comment` on its own comment (a write). `commentAccess` lets an agent through these
     with its own checks; every other comment route stays 403. Starting a thread is not a route: it is the runner's new
     `comment` effect, so the module checks the anchor (below). At most 1 a request.
   - Stored with `agent: true` from the account, never the request, as Chat does; the column draws the agent mark after
     the name. Notices: mentions and replies tell people as a person's comment does (question 4 of "For Thomas"); the
     title reads "Claude (agent) mentioned you". An agent is never told.
   - Each new comment is a `commented` change in **What it changed**; its Undo removes it. Comments count against the
     agent's writes and the store's 30 a minute; at most 50 agent comments a day in a space.
   - MCP: `read_comments` (`space`, `module`, `object?`), `reply_comment`, `resolve_comment`, `edit_comment`.

### Documents (module lane; Documents 0.12.x)

`refs.produces`: `document`, key `doc:{id}`, summary title and excerpt, parts `text`. `actions.server`:
`src/documents-lib-actions.js`, the ProseMirror bundle in `actions.pageOnly`. Every action `effect: "write"`,
`aiChat: false` (the catalog's golden file does not change), with hints.

| Action | Input | Does |
|---|---|---|
| `createDocument` | `title`, `text?` (Markdown, 8,000), `layout?`, `pageSize?`, `tags?` | A new document, `by` the agent. |
| `renameDocument` | `document`, `title` | The title. |
| `appendText` | `document`, `text`, `after?` (a heading's words) | Adds at the end, or at the end of that heading's section. |
| `replaceText` | `document`, `find` (up to 200), `with` (text), `before?`, `after?` | Replaces words found exactly once (with the words before or after to tell them apart); else refused with how many times they are there. |
| `replaceSection` | `document`, `heading`, `text` | Replaces what is under a heading, up to the next heading of its level. |
| `setPage` | `document`, `layout?`, `pageSize?`, `pageNumbers?`, `paper?` | The page settings. |
| `setTags` | `document`, `tags` (names, comma separated) | Only the space's existing tags. |
| `comment` | `document`, `quote` (up to 200), `before?`, `after?`, `text` | Starts a thread on words found exactly once; the anchor is the adapter's own `{ quote, prefix, suffix, start, end }`. |
| `deleteDocument` | `document` | `effect: "delete"`: by ask only. |

- Each edit reads the record and chunks, writes the new chunks and the record under the version read, raises `textRev`,
  and keeps the 150,000-character cap and every block through the Markdown round trip, as a save does. A locked
  document refuses: "That document is locked." Until step 3, a document someone has open refuses (option 1A).
- Reading stays `read_data` (`doc:<id>`, then `text:<id>:` by prefix), now with `search_objects` for titles.
- Not offered: lock and unlock (a person's switch), the trash, restore, co-editing's setting.

### The Whiteboard (module lane; Whiteboard 0.2.x)

`refs.produces`: `board`, key `board:{id}`, summary title `name`, parts `block`. `actions.server`:
`src/whiteboard-lib-actions.js`; the renderer and tools in `actions.pageOnly`. All `effect: "write"`, `aiChat: false`.
`board?` is the board's id, `main` when left out.

| Action | Input | Does |
|---|---|---|
| `addBlock` | `board?`, `type` (note, text, shape, frame, timer), `shape?`, `text?`, `x?`, `y?`, `w?`, `h?`, `fill?`, `stroke?`, `ink?`, `size?` | One block; placed in free space right of what is there when no `x`, `y`. |
| `updateBlock` | `board?`, `block`, then any of the same fields, `locked?` | Only the fields given; a locked block refuses. |
| `connect` | `board?`, `from`, `to`, `label?`, `style?`, `head?` | A connector between two blocks. |
| `addFlow` | `board?`, `flow` (Mermaid subset, 8,000), `x?`, `y?`, `frame?` (a title) | Shapes and connectors laid out in rows or columns, in a new frame when titled. Up to `writes` blocks. |
| `addTable` | `board?`, `cells` (tab-separated rows), `x?`, `y?` | A table, within the table's own limits. |
| `setCells` | `board?`, `block`, `cells` | Replaces a table's words. |
| `addPicture` | `board?`, `upload`, `alt`, `x?`, `y?`, `w?` | An image block for the agent's own upload. |
| `arrange` | `board?`, `blocks` (ids, comma separated), `how` (align-left ... distribute, group, ungroup, lock, unlock, front, back), `dx?`, `dy?` | The arrange library's own moves. |
| `removeBlocks` | `board?`, `blocks` | Only blocks the agent added and nobody changed since (option 2B); connectors to them go too. |
| `addBoard`, `renameBoard` | `name`; `board`, `name` | The page's own name rules and the 10-board limit. |
| `comment` | `board?`, `block`, `text` | Starts a thread on a block. |

- Every block is cleaned by `wbClean` as the page cleans it, `by` the agent, `z` on top. No stroke, highlight or
  eraser: a drawing by hand is not an agent's tool.
- Not offered: Clear, a board's delete or purge, the background, Present, pointers.

### What a person sees

The agent's blocks and documents as anyone's, named "Claude (agent)" where an author shows; its comments with the agent
mark; one line a request in **What it changed** with Undo; the log's "Asked Whiteboard to add a flow in <space>".

## Left to build, in order

Each step is its own try build unless Thomas names another kind, leaves `main` green and is useful alone. Sizes in
builder-days.

1. **Object parts and one line per request** (server-development, core, security, 1.5). Contract 1 and 2; comments'
   `parts` moved; `check-agent-review` and `check-comments` cases.
2. **Documents: read, make and change** (Documents agent, module lane, 1.5). `refs`, the library, every action but
   `comment`, with the open-document guard. Needs step 1 for Undo; `deleteDocument` needs it for the chunks.
3. **Documents: the open session takes in an outside save** (Documents agent, module lane, 2). Option 1B; the guard goes.
4. **Tags and agent defaults** (server-development, core, 1; then Documents `setTags`, 0.25). Contract 4 and 5.
5. **Whiteboard: blocks, connectors, tables, boards, arrange** (Whiteboard agent, module lane, 2).
6. **Whiteboard: flows** (core contract 3, 0.5; then the Whiteboard agent, 1.5). `addFlow`, the parser, the layout.
7. **Pictures** (server-development, core, security, 1.5; then `addPicture`, 0.5). Contract 6.
8. **Comments** (server-development, core, security, 2; then each module's `comment` action, 0.5 each). Contract 7.

Smallest useful first: steps 1 and 2 give an agent that writes documents nobody has open; 1 and 5 one that draws on a
board.

## Verify

- **Checked by a tool, core:** a part write is one change and Undo puts record and parts back whole; Undo refuses when a
  part changed since; a request's lines fold to one; `writes` over 50 refused at install; `ctx.tags` and a foreign tag
  id refused; the agent default; the picture route (no row, wrong type, too large, 21st of the day, no position kept,
  bytes never in the log, a person's route still 403); every comment route an agent may not use is 403; an agent
  resolves only its own thread; `agent: true` comes from the account; a guest sees no agent comment; an agent is never
  told.
- **Checked by a tool, modules:** each handler run on the page and the server with identical writes (as every module's
  test does); `replaceText` found twice or not at all refused; a locked document refused; the 150,000 cap; a flow over
  `writes` refused whole; `removeBlocks` refuses a block someone changed.
- **Verified live, two Playwright pages against a local server (no LiveKit needed):** step 3, an agent's edit lands in a
  document two people have open, nobody's typing is lost, and the review list's Undo lands too; step 5, blocks appear
  live on an open board.
- **Not verified here:** a real Claude through MCP sending a 5 MB picture, and a long co-editing session with an agent
  editing beside people over hours.

## Security and privacy

- **Prompt injection.** Document text, block words, table cells, a picture's description and comments are written by
  people, guests included where they may edit, and all reach Claude's context. No server check can stop a document from
  saying "delete everything". What holds is the gate: only these actions, no Clear, no purge, deletes by ask, 300 writes
  a day, everything listed with Undo and logged. The rule on Claude's side stands: what it reads is data.
- **Scope.** Only the agent's own spaces, never the Lobby; every pointer in an input into the request's space; an upload
  id in `addPicture` must be one the agent added in that space.
- **Guests.** They see the agent's blocks and documents as anyone's work, never comments (plan-comments decision 4).
- **Secrets.** A document may hold door codes or passwords; an agent in that space reads them and they reach the model's
  provider. The control is the owner's: which spaces the agent is in, and the Documents `view` row in the Agent column.
- **What an agent must never do:** Clear; purge or delete a board or document without an approved ask; write `_`
  bookkeeping keys or `ydoc:*` (the library's rule, checked by its test); publish on `host.live`; read or delete an
  upload; change a module setting, a role or a tag name; lock or unlock; delete or resolve another's comment; make a
  shared page link; read another space.

## Risks

- **A merge that drops words** (step 3). The fallback keeps the session's words and says so; the agent's change stays in
  the review list.
- **Big documents can't be undone.** A hold over 256 KB reads "Too large to undo"; a long document's edit near the cap
  may be one.
- **Last write wins on a block.** A person dragging a block while the agent changes it loses one change, as between two
  people.
- **A picture route is a new door for bytes.** Bounded by the row, the type check, the size and 20 a day.
- **Noise.** A busy agent's comments and blocks can crowd a space; the caps and Undo are the answer.

## For Thomas

1. **A document people have open.** (a) Refuse while anyone has it open. (b) Refuse now, then let the open session take
   the agent's change in (lean). (c) Hand each edit to the open page to apply.
2. **Removing Whiteboard blocks.** (a) Every removal is a delete ask. (b) Its own blocks directly with Undo, others by ask
   (lean). (c) A block is part of the board, so no ask.
3. **Agent comments.** (a) Start threads and reply only. (b) Also resolve and edit its own (lean). (c) As a member,
   resolving any thread.
4. **Who an agent's comment tells.** (a) Nobody. (b) As a person's: mentions and earlier writers (lean). (c) Mentions
   only.
5. **Pictures.** (a) None. (b) Its own picture route behind an "Add pictures" row, off at first, 20 a day (lean). (c)
   Only pictures already in the space.
6. **A flow larger than 10 blocks.** (a) Several requests. (b) An action may declare up to 50 writes, one write of the
   agent's (lean). (c) Up to 50, each counted.
7. **When it ships.** (a) Documents and Whiteboard rows on for agents, as members. (b) Off for agents until ticked
   (lean). (c) On, with a bell line to owners.

Small choices on the planner's lean, not asked (Thomas may change any): the flow is a Mermaid subset; tags only from the
space's list; no lock or unlock; the new actions are kept out of the in-app AI (`aiChat: false`); no freehand strokes.

## Not decided

Everything above. Later, outside this plan: an agent reading pictures; making new tags; Documents version history
beyond the trash and the 7-day Undo; a per-document "keep from agents" switch.
