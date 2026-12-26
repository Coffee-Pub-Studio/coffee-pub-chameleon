# Agent Use of Documents and the Whiteboard Plan

**Audience:** Thomas, who decides. server-development builds the core pieces (object parts in the agent's records and
Undo, the agent's picture route, agent comments, the runner's new facts and effects, the checks); the Documents and
Whiteboard module agents build each module's actions library (module lane); quality-assurance reads the core steps
marked security; content-manager documents once a step lands.

**Status:** agreed in design, 2026-12-02; brought up to date the same day. Built and merged to `main`: step 1 (#1433,
with the own-part removal #1438 and comments reading `refs.produces` parts #1440), step 2 (#1432) and step 6, the
Whiteboard's blocks and boards (#1439, with `removeBlocks` and `"comments": true` in #1446; the harness follows in
#1447). Open pull requests: step 3, Documents 0.12.0 (#1434), and step 4, the hand-over, Documents 0.12.1 (#1436, stacked
on #1434). Steps 5, 7, 8 and 9 are not started. Thomas answered five questions with his clickable choices on
2026-12-02 (see Decisions): two took the planner's lean (removing blocks, comments) and two did not (an open document,
when it ships). Pictures, who a comment tells and writes per request were not asked and stand on the planner's leans,
flagged for Thomas. He answered the follow-up on the hand-over the same day (decision 9), and later that day three more
(decisions 10 to 12), and then decision 13 (build the hand-over's two core gaps). Steps 1 and 2 (object parts; the bell
line) were approved to build as try builds (Thomas, 2026-12-02: go); the other steps follow in order. Step 11 is approved
(decision 13) and starts after step 4 (#1436) is on `main`. Step 10 is a small cleanup the planner took on the lean;
Thomas was not asked.
Drafted by product-planner from Thomas's request of
2026-12-02: "Documents: an agent should be able to fully manage, contribute to, modify and add comments to documents.
Whiteboard: an agent should be able to add flows, images, and fully use the tool, including adding comments to things."
Facts are marked **(code)**, read on `origin/main` at `383474d0` (the corrections of 2026-12-02 were read at `0479ba05`), or **(docs)**, read in the documentation. Nothing was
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
  module with `"tags": true` **(code)**. The space's tag names are on the agent's `read_context` for a module that says `"tags": true` (#1668); nothing else of a tag is.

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
| An object made of several keys | Comments' `"comments": { "parts": { "board": "block" } }` and `objectAlive`; delete's `childrenOf` | 2 (built, #1433, #1440) | One `parts` declaration on a `refs.produces` kind (`server/object-parts.js`), read by comments, the agent's records and holds, Undo and the delete path. Comments' own `parts` moved onto it; its old form is deleted in step 10. |
| An agent taking back its own part | `server/delete-path.js`, the agents' records (`agentRecordsHere`) | 2 (built, #1438) | An action's `ownParts` lets its handler answer `{ key, delete: true }`; the server re-checks every removal from the records (decision 11). |
| A list in a module's settings longer than 20 rows | The `list` setting type | 2 (a core builder is on it, branch `core/list-max-rows`) | Decision 10. Not a step of this plan. |
| A write that shows no Undo, and a record that names who asked | `agent-records.js`, `agentChangeOut` | 2 (approved, step 11) | Issue #1437: any module that hands work to an open page needs both. |
| One review line per request | `agent-records.js`, `public/agent-review.js` | 2 (built, #1433) | A flow adds 15 blocks; one line and one Undo per request helps every module. |
| More than 10 writes in one request | The runner's cap | 2 | Decision 8: an action may declare up to 50. |
| A document edit while people type | Nothing | 3 | Decision 1, the hand-over: only Documents has a live Yjs state. |
| Tags | `server/tags.js`, `host.tags` | 2 | The runner's facts gain the space's tag list for a module with `"tags": true`. |
| An agent's picture | The upload store and its cleaning (`module-uploads.js`, `image-clean.js`) | 2 | One agent route onto the same store; any module with `uploads` can then take a picture from an agent. |
| Agent comments | `server/comments.js`, `host.ui.comments`, the agent mark (`.sdk-status`, as in Chat) | 2 | The gate gains the read, reply and resolve routes; the runner gains a `comment` effect so each module checks its own anchor. |
| A comment's change in the review list | `commented` records with Undo (GitHub issue comments) | 2 | The same change kind, now for core comments too. |
| The flow syntax and layout | Nothing | 3 | Only the Whiteboard draws flows. |
| The bell line when agents gain a module | The bell's host notices with a Manage address, its module-update check for owners | 2 (built, #1432) | Decision 4: one notice kind, for any module that gains agent actions. |
| Refusing an Undo while a document is being edited | `undoGroupProblem` and `UNDO_WHY` in `server/delete-path.js`; Documents' lease `ydoc:<id>:w:<person>` | not settled | Decision 12. Core has no way for a module to refuse an Undo today (read as code); step 12 says what the builder must find out. |

## Options

### 1. Changing a document people have open

Chosen by Thomas: **C** (decision 1). A and B are kept as they were offered.

- **A. Refuse while anyone has it open.** The handler reads the `ydoc:<id>:w:*` leases (and `_lock:<id>` with
  co-editing off) and refuses: "Someone is editing this document now. Try again when they are done." *Costs:* little.
  *Rules out:* changing a document that stays open all day.
- **B. Refuse now; then the open session takes the change in (the planner's lean).** As offered: a first step ships A as a guard; a second teaches the
  page to take in a text saved from outside: when it hears a `doc:<id>` save it did not make, it compares the stored text
  with the text its session last saved, block by block, and applies the blocks that changed only outside as one Yjs
  change through the gate; a block changed both in the session and outside keeps the session's words, and the page says
  "A change by Claude (agent) to a paragraph being edited was not kept." Then the guard is lifted. *Gains:* the review
  list's Undo is safe in an open document too. *Costs:* a three-way block merge in the module and live tests with two
  pages.
- **C. Hand every agent edit to the open page (chosen).** The server leaves the edit in a key the writer page applies.
  *Costs, plainly:* while a document is open, the edit waits on a person's page to apply it, which goes against
  plan-agent-edit-delete decision 8 ("no action waits for a page to be open"). The wait is short because the page is
  open by definition, but it is a wait, and if the page dies the edit expires. The review list's Undo of a document
  change while the document is open has the same problem as A and B left open (see Risks). The design within this
  choice is in the contract, "Documents: the hand-over".

### 2. Removing Whiteboard blocks

Chosen by Thomas: **B** (decision 2). Decision 2 of plan-agent-edit-delete: an agent deletes nothing without a right and
a person's approval of each delete.

- **A. Every removal is a delete ask.** *Costs:* tidying a flow it just drew means asks a person must approve one by one.
- **B. Blocks it added itself, directly; others by ask (chosen; the lean).** Taking back its own work is like Undo: it is listed with
  Undo in **What it changed**. A block anyone else added or changed since needs an ask. *Rules out:* nothing kept.
- **C. A block is a part of the board, so removing one is an edit of the board, with Undo and no ask.** *Costs:* reads
  as a way round decision 2.

A whole board or a document is deleted only by ask in every option; Clear and the board's purge never.

### 3. Comments by agents

Chosen by Thomas: **B** (decision 3).

- **A. None** (plan-comments decision 12 as it stands).
- **B. Start threads, reply, resolve and edit its own; read every thread (chosen; the lean).** It never resolves another's thread
  and never deletes a comment; a person removes an agent's comment with Undo or **Delete**.
- **C. As a member:** resolve any thread too.

### 4. Pictures

Not asked: **B** taken on the lean, flagged for Thomas (decision 6).

- **A. None.**
- **B. Its own picture route, behind an Agent-column row off by default (lean).** `POST /api/spaces/:id/pictures`,
  JPEG, PNG or WebP, the module's own size limit, cleaned as a person's, 20 a day; then `whiteboard:addPicture`.
- **C. Only pictures already in the space** (the Vault), placed by reference. *Costs:* a core copy between modules'
  uploads; Claude can't add a picture it made.

### 5. How a flow is given

Not asked: **A** taken on the lean as a small choice (see "Small choices").

- **A. A small Mermaid flowchart subset in one `text` input (lean).** Claude writes it well; the module parses it
  (nodes, shapes `[]` `()` `{}` `([])` `[/ /]`, `-->` with `|label|`, `TD` or `LR`) and lays it out. Case 3.
- **B. Lines of our own** (`Step`, `A -> B: label`). Easy to parse; a new syntax to teach.
- **C. A core `list` input type.** Every module could take lists. *Costs:* a change to the bus, the catalog and the AI's
  tool schemas.

### 6. Writes in one request

Not asked: **B** taken on the lean, flagged for Thomas (decision 8).

- **A. 10, as now.** A flow of 5 steps or more takes several requests and several review lines.
- **B. An action may declare up to 50 writes (lean).** The request still costs one of the agent's writes; the module's
  own write limit (240 a minute) counts each key.
- **C. Up to 50, each key counted as one of the agent's 300 writes a day.**

### 7. When these actions ship

Chosen by Thomas: **C** (decision 4), not the lean.

- **A. The Agent column's Documents and Whiteboard rows stay at their member default (on).** An agent already in a
  space can change documents the day the build lands.
- **B. These two modules' `edit` rows start off for agents until an owner ticks them (the planner's lean).** Keeps decision 5's reason,
  "nothing an agent can do changes until an owner ticks something". Needs a small core change: a manifest permission
  default may name `agent`.
- **C. On, with one bell line to owners saying what agents can now do (chosen).** Keeps plan-agent-matrix decision 5
  as written (each module row at its member default). Needs a core bell line (contract 5).

## Decisions

Thomas, 2026-12-02 (his clickable choices):

1. **An open document: the agent's edit is handed to the open page to apply** (option 1C, not the planner's lean).
   When nobody has the document open, the edit goes straight to the stored text, as every other agent edit does.
   Recorded as he chose it; its cost against plan-agent-edit-delete decision 8 is said in option 1C and asked about once
   in For Thomas, not reversed here.
2. **Removing Whiteboard blocks: blocks the agent added itself go directly, with Undo; anyone else's by ask** (option
   2B, the lean). A block someone changed since the agent added it counts as someone else's.
3. **Agent comments: it starts threads, replies, resolves and edits its own, and reads every thread; it never deletes a
   comment or resolves another's thread** (option 3B, the lean). This corrects plan-comments decision 12 ("never
   write"), a project manager's small choice that was flagged for Thomas to correct.
4. **When it ships: the Documents and Whiteboard rows stay at their member default, so agents have them on, and owners
   get one bell line saying so** (option 7C, not the planner's lean). Plan-agent-matrix decision 5 stands as written.

Taken on the planner's lean, not asked, flagged for Thomas to correct:

5. **Who an agent's comment tells:** as a person's comment does: the people mentioned and the earlier writers of the
   thread; never the agent.
6. **Pictures:** (Replaced by [plan-agent-vault](plan-agent-vault.md), decision 2, Thomas 2026-12-16: an agent adds
   pictures to the Vault; this route, contract 6 and step 8 will not be built.) The agent's own picture route behind an **Add pictures** row in the Agent column, off at first, 20
   pictures a day, and the MCP tool `add_picture` taking up to 7 MB (option 4B).
7. **The flow is given as a small Mermaid subset** (option 5A).
8. **Writes in one request:** an action may declare up to 50 writes, and the request counts as one of the agent's
   writes (option 6B).

Thomas, 2026-12-02, answering the follow-up on decision 1:

9. **The hand-over is kept as planned, and its cost is accepted:** while a document is open an agent's edit waits up to
   30 seconds on a person's page, against plan-agent-edit-delete decision 8, and a handed-over edit has no Undo in the
   review list. He chose "Keep it as planned".

Thomas, 2026-12-02, his clickable answers after the first steps were built:

10. **A `list` setting may declare its own `maxRows`.** The default stays 20, so no existing list changes. The reason:
    the Itinerary's full airline list can then live in settings. A core builder is on it (branch `core/list-max-rows`).
    It is a related core piece, not a step of this plan.
11. **An uploaded module may declare `ownParts`.** It is narrower than the writes an upload already has: it can only
    remove a part the asking agent added itself and nobody changed since, and the server re-checks every removal from the
    agents' records, whatever the module says. Unlike `lookups`, `skipLookupWhen` and `phaseEnd`, which only a bundled
    module may declare, nothing in the install refuses `ownParts` for an upload (read as code, `cleanBus`).
12. **Undo of an agent's Documents change is refused while an editing lease on the document is fresh.** The review list
    answers with a plain sentence and the person tries again when the page is closed. This closes the item that was
    "Not decided" (the lean: "Someone has this document open. Undo it when it is closed."). The sentence should stay
    that short: it names the cause (someone has the document open) and the way out (when it is closed); the builder may
    only tighten it. Documents' own agent builds it, with step 4 or right after it (step 12 below). Fresh means the same
    15-second lease the hand-over uses.
13. **Build the hand-over's two core gaps** (issue #1437, contract 10, step 11), Thomas, 2026-12-02, answering "build it
    or ship without it". A write can say it has no Undo and why, and a record can name the agent as the one who asked.
    It starts after step 4 (#1436) is on `main`, so the hand-over merges first and its pull request says the two gaps.

Earlier decisions this plan follows, and does not reopen:

- An agent is a member narrowed by the gate, scoped to its spaces, with the Agent column choosing within the gate
  (plan-agent-access decisions 3 and 4; plan-agent-matrix decision 1).
- Edits are direct, labelled, listed in **What it changed** with Undo for 7 days (plan-agent-edit-delete decisions 3
  and 6). Deletes need the **Ask to delete** row and a person's approval of each (decisions 1 and 2).
- Every agent action runs on the server at once; nothing waits for a page (decision 8).
- Limits: 60 reads and 20 writes a minute, 3,000 and 300 a day; the log keeps no content (plan-agent-access 12, 15).
- Comments: a core piece, a core file per space, the `comment` Roles permission, no guests (plan-comments 1 to 4).

## The contract (on the decisions)

### Core

1. **Object parts.** A `refs.produces` kind may say `parts: ["<prefix>"]`: keys `<prefix>:<object id>:<rest>` belong
   to that object. Documents: `document` at `doc:{id}` with parts `text`; the Whiteboard: `board` at `board:{id}` with
   parts `block`. Read by: comments' `objectAlive` (built: `"comments": true` is all a manifest says, #1440; the Whiteboard
   switched in #1446, and the old `comments: { parts }` form, accepted only until then, is deleted in step 10);
   `agentChangesBefore` (a part key's write is a change of its object, and the hold keeps the object's record and every
   part the request writes, all or nothing); Undo (puts back record and parts together, or removes added parts); the
   delete path (parts go and come back with the object). A hold over 256 KB is listed "Too large to undo", as today.
2. **One line per request.** **What it changed** shows one line per request and per object, as built: "Claude (agent)
   changed the board "Plan" in Whiteboard", with `count` only when the request touched more than one object ("added 3
   tasks in To-do"), never a count of blocks. One Undo for all its keys, refused whole when any key has changed since.
3. **Writes per request** (decision 8): an action may declare `writes: <11 to 50>`; refused at install above 50.
4. **Tags in the runner.** For a module with `"tags": true`, `ctx.tags` is the space's tag list `[{ id, name }]`; a
   write to `tags:<id>` is checked to hold only those ids. New tag names are not made by an agent.
5. **The bell line when agents gain a module** (decision 4). The Agent column's rows stay at their member default.
   When a module's installed version (bundled or uploaded, new or updated) offers an agent action that its previous
   version did not, and in that environment **Agents** is on and the Agent column has the module's write row ticked,
   the server sends one host notice to each owner and the admin, once per module version: "Agents can now change
   <Module name> in the <spaces> they are in. To stop it, untick <Module name> in the Agent column on the Roles tab."
   It opens Manage at Roles, using the bell's existing host notices with a Manage address (`noticeHtml` in
   `public/brand.js` already makes those a link) and the module-update check the bell runs for owners. Nothing is sent
   while **Agents** is off. A check: the line comes once, names the module, and never reaches a member or an agent.
   As built (#1432, `announceAgentActions`): the line goes to everyone with owner rights (`hasOwnerRights`); only a module
   that is on is looked at, and one turned on later is read against what was recorded for it; the actions counted
   include a module's delete actions (an agent may ask for those), so a module that gains only a delete action also
   tells; the first look in an environment tells nothing; the title is "Agents can now use new actions in <Module name>".
6. **Pictures** (decision 6; security). `POST /api/spaces/:id/pictures?module=<id>` on the gate, needs the new
   agent-only row `agentPictures` ("Add pictures", Agents group, off) and the module's `write` row; the module must
   declare `uploads`. Body: the bytes, at most the module's `maxBytes`; sniffed and cleaned by `image-clean.js` (position
   always dropped); stored with `by` the agent. Answers 201 `{ upload: { id, type, size, width, height } }`. Counts as
   one write; at most 20 pictures a day for each agent (429 "The agent has added as many pictures as it may today.").
   No thumbnail: the page draws the picture itself where it has none (to confirm in the build). MCP: `add_picture`
   (`space`, `module`, `name`, `data` as base64), and `/mcp` takes up to 7 MB for this one tool only, else 64 KB. The log
   line keeps the upload id and size, never the bytes. An agent still can't read or delete an upload.
7. **Agent comments** (decision 3; security).
   - The Agent column gains the `comment` row (in `AGENT_BUILT_IN`, off for agents).
   - On the gate: `GET /api/spaces/:id/comments` (a read), `POST /api/spaces/:id/comments/:thread` (a reply; a write),
     `PATCH /api/spaces/:id/comments/:thread` with `{ resolved }` only, on a thread the agent started (a write), and
     `PATCH .../comments/:thread/:comment` on its own comment (a write). `commentAccess` lets an agent through these
     with its own checks; every other comment route stays 403. Starting a thread is not a route: it is the runner's new
     `comment` effect, so the module checks the anchor (below). At most 1 a request.
   - Stored with `agent: true` from the account, never the request, as Chat does; the column draws the agent mark after
     the name. Notices: mentions and replies tell people as a person's comment does (decision 5); the
     title reads "Claude (agent) mentioned you". An agent is never told.
   - Each new comment is a `commented` change in **What it changed**; its Undo removes it. Comments count against the
     agent's writes and the store's 30 a minute; at most 50 agent comments a day in a space.
   - MCP: `read_comments` (`space`, `module`, `object?`), `reply_comment`, `resolve_comment`, `edit_comment`.
8. **An agent removes its own parts** (decision 2 and decision 11; built, #1438, #1447). An action's manifest says
   `ownParts: true`; its handler may then answer `{ key, delete: true }` for a part of one of the module's objects. The
   server carries it out only when the agents' records show this agent added that part and every later write to it was
   the agent's own, recorded and not undone (`agentOwnPartRefusal`); any other removal is 403 "An agent may remove only
   what it added itself and nobody changed since; anything else needs a person's approval." The removal is a `deleted`
   change with `part`, held 7 days and in the request's one line. Only a `write` that is not `local`, in a module whose
   kinds name parts. A person's open page cannot carry such a removal (known-issues).
9. **The old comments form goes** (small cleanup; step 10; the planner's lean, Thomas was not asked). Comments now read what can be commented on from
   `refs.produces[].parts` (#1440). `server/comments.js` (`cleanComments`, `objectAlive`) still accepts the earlier
   `"comments": { "parts": { "<kind>": "<part>" } }` form, kept only until the Whiteboard switched. It switched
   (`"comments": true`, #1446), so core deletes the old form and its sentence in `module.json`'s refusal. No bundled
   module uses it; an uploaded module that did gets the install's refusal sentence, as the rules say.
10. **The hand-over's two gaps** (decision 13; issue #1437; step 11). Found while building step 4. Plainly, what it does,
   in two small parts: (a) **A write can say it has no Undo.** The review list shows a change with the
   words "This was applied in an open document; change it there." and no Undo button, instead of an Undo that only
   takes the hand-over key off. Core carries the flag (a handler's write may say `undo: false` with a reason; the record
   keeps it; `agentChangeOut` shows it as `undoable: false` with `why`). (b) **A record can name who asked.** When a
   page writes on an agent's behalf, the record's `editedBy` stays the page's person (that is who wrote it), and a new
   `askedBy` on the record names the agent; the review list and the log name the agent. Every module that hands work to
   an open page would use both, so it belongs in core. The shape is the builder's to work out. Until it lands, the
   hand-over ships with the Undo that takes only the key off and the page's person as the editor, and the review list is
   wrong in those two ways.

### Documents (module lane; Documents 0.12.x)

`refs.produces`: `document`, key `doc:{id}`, summary title and excerpt, parts `text` and `handover`. `actions.server`:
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

- An edit to a document **nobody has open** reads the record and chunks, writes the new chunks and the record under
  the version read, raises `textRev`, and keeps the 150,000-character cap and every block through the Markdown round
  trip, as a save does. A locked document refuses: "That document is locked." With co-editing off, a document whose
  `_lock` is held refuses: "<name> is editing this document now. Try again when they are done." (the one-at-a-time
  editor has no shared state to apply into).
- `renameDocument` and `setPage` always write the record: a live save writes a title or page field only when its own
  value changed, so they are not lost (read as code; to confirm in the build).

### Documents: the hand-over (decision 1)

An edit that changes the text of a document **someone has open** (`appendText`, `replaceText`, `replaceSection`) is
handed to the open page.

- **Open** means a `ydoc:<id>:w:<person>` lease written in the last 15 seconds (three renewals; the build confirms
  whether the stored write time or the lease's own `at` is the one to trust across clocks).
- **The handler** writes no text. It writes one key, `handover:<doc id>:<request id>` = `{ action, input, by, at,
  expires, state: "waiting" }` with `expires` 30 seconds on, and answers `ok` with `data: { handover: "<key>", state:
  "waiting" }` and the note "Handed to the open document. It is applied in a few seconds." At most 5 hand-overs wait on
  one document; a sixth is refused: "This document has 5 changes waiting. Try again in a moment."
- **The page.** The open session's writer (the page `dlSyncElect` chooses) hears the key, takes it by compare-and-set so
  it is applied once, runs the same library function on the Markdown of its current state, puts the result into the
  shared document as one change through the gate, saves at once, and sets `state` to `applied` with the `textRev` it
  saved, or `refused` with the library's sentence ("Those words aren't in the document any more."). Hand-overs are
  applied in the order of their request ids. Everyone in the document sees the change arrive, and the editors list
  shows "Claude (agent) changed this" for a few seconds.
- **What the agent sees.** `read_data` of the hand-over key: `waiting`, `applied`, `refused` with `why`, or `expired`.
  A key still `waiting` after `expires` counts as expired; the next page or the agent's next request on that document
  writes `expired`. Each look is one read.
- **When the page does not answer** (it closed or lost its connection), the hand-over expires and nothing is written.
  The agent asks again: if the lease has gone stale by then, nobody has the document open and the edit goes straight
  to the stored text. No further guard is needed for this case.
- **Records.** The hand-over is listed in **What it changed** as "changed the document <title> (applied in the open
  document)" once `applied`, with no Undo and the `why` "This was applied in an open document; change it there.",
  because the text was written by the page, not the server. A hand-over key is a `handover` part of the document, swept
  by the page after a day. Core cannot show "no Undo" or name the agent as the one who asked today (issue #1437); that
  is contract 10, step 11. Until it lands, the line has an Undo that only takes the key off, and the page's person is
  the editor.
- **The cost, as Thomas chose it:** this waits on a person's page while one is open, against plan-agent-edit-delete
  decision 8, and a handed-over edit has no Undo in the review list; Thomas accepted both (decision 9).
- **Undo while the document is open** (decision 12). The review list's Undo of an agent's Documents change is refused
  while a lease on that document is fresh (a `ydoc:<id>:w:<person>` key written in the last 15 seconds, the same test as
  the hand-over). The person reads: "Someone has this document open. Undo it when it is closed." (plain, short; the
  builder may tighten it, not lengthen it) and tries again after the page closes. Nothing is written when it is refused.
  How the module makes the refusal is open: core has no way for a module to refuse an Undo today (`undoGroupProblem` in
  `server/delete-path.js` knows only the keys, versions and holds). The Documents agent works out the smallest way and
  says in its pull request whether it needs a core line; if it does, that is one more small core step, brought to
  Thomas first. Step 12.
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
| `removeBlocks` | `board?`, `blocks` | Only blocks the agent added and nobody changed since (option 2B), through `ownParts`. A connector the agent drew to a removed block goes with it; a connector a person drew to its block stays, and the answer says so ("left 1 connector"). Refused whole when any named block is someone else's or locked. |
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
   Status: built, merged as #1433 (documented in [api-modules](../api/api-modules.md), [api-agents](../api/api-agents.md) and [architecture-agent-access](../architecture/architecture-agent-access.md)).
2. **The bell line** (server-development, core, 0.5). Contract 5. It lands before step 3, the first step that gives
   agents a new module's actions, so owners hear of it the day those ship.
   Status: built, merged as #1432.
3. **Documents: read, make and change** (Documents agent, module lane, 1.5). `refs`, the library, every action but
   `comment`, the direct write for a document nobody has open. Until step 4 lands, a text edit to an open document is
   refused ("Someone has this document open. Try again later."); this stand-in goes in step 4. Needs step 1 for Undo;
   `deleteDocument` needs it for the chunks.
   Status: open pull request #1434 (Documents 0.12.0); not merged.
4. **Documents: the hand-over** (Documents agent, module lane, 2). Decision 1: the hand-over key, the writer page
   applying it, the states, expiry, the records line. Live tests with two pages.
   Status: open pull request #1436 (Documents 0.12.1), stacked on #1434; not merged. Its two core gaps are step 11 below
   (issue #1437).
5. **Tags in the runner** (server-development, core, 0.5; then Documents `setTags`, 0.25). Contract 4.
6. **Whiteboard: blocks, connectors, tables, boards, arrange, removing its own blocks** (Whiteboard agent, module lane, 2).
   Status: built, merged as #1439 (`removeBlocks` and `"comments": true` in #1446, after #1438 and #1440; the harness
   follows `ownParts` since #1447). Not seen with a real Claude; no LiveKit is involved.
7. **Whiteboard: flows** (core contract 3, 0.5; then the Whiteboard agent, 1.5). `addFlow`, the parser, the layout.
8. **Pictures** (server-development, core, security, 1.5; then `addPicture`, 0.5). Contract 6.
9. **Comments** (server-development, core, security, 2; then each module's `comment` action, 0.5 each). Contract 7.

10. **Delete the old comments form** (server-development, core, 0.25). Contract 9. Taken on the planner's lean; Thomas was
    not asked. Needs nothing else; the Whiteboard has switched. `check-comments` loses its old-form cases and gains one that the old form is refused.
11. **The hand-over's two gaps** (server-development, core, 1). Approved by Thomas (decision 13); starts after step 4
    (#1436) is on `main`. Contract 10, issue #1437. The Documents agent then changes the hand-over's records line to use
    it (module lane, 0.25). Step 4 merges first with the two gaps said in its pull request.
12. **Undo refused while a document is open** (Documents agent, module lane, 0.5; with step 4 or right after it). Decision
    12. If core needs a line for a module to refuse an Undo, that is raised first as its own small core step, not built
    inside Documents.

Smallest useful first: steps 1 to 3 give an agent that writes documents nobody has open; 1, 2 and 6 one that draws on
a board.

## Verify

- **Checked by a tool, core:** a part write is one change and Undo puts record and parts back whole; Undo refuses when a
  part changed since; a request's lines fold to one; `writes` over 50 refused at install; `ctx.tags` and a foreign tag
  id refused; the bell line (once per version, owners and admin only, none while **Agents** is off); the picture
  route (no row, wrong type, too large, 21st of the day, no position kept,
  bytes never in the log, a person's route still 403); every comment route an agent may not use is 403; an agent
  resolves only its own thread; `agent: true` comes from the account; a guest sees no agent comment; an agent is never
  told.
- **Checked by a tool, modules:** each handler run on the page and the server with identical writes (as every module's
  test does); `replaceText` found twice or not at all refused; a locked document refused; the 150,000 cap; a flow over
  `writes` refused whole; `removeBlocks` refuses a block someone changed and leaves a person's connector to a block it removed; an edit with a fresh lease writes only a
  hand-over key, without one writes the text; a sixth waiting hand-over refused; an expired one never applied; the Undo of a Documents change is refused with the
  sentence while a lease is fresh and works once it is stale (step 12); the old comments form is refused at install
  (step 10).
- **Verified live, two Playwright pages against a local server (no LiveKit needed):** step 4, an agent's edit handed to a
  document two people have open is applied once, by one page, nobody's typing is lost, and the agent reads `applied`;
  the page closed before it answers gives `expired`, and the next ask writes the stored text; step 6, blocks appear live
  on an open board.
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

- **The hand-over waits on a page** (decision 1). An open page that is slow or broken holds an agent's edit for up to
  30 seconds and then drops it; the agent must ask again.
- **Undo in an open document.** The review list's Undo of a Documents change writes the stored text; a live session
  then saves its own state over it, as it would over any outside write (read as code). Settled by decision 12: the Undo
  is refused while the document is open. The cost: a person cannot undo an agent's change while anyone is in the
  document, and a document that stays open all day cannot be undone from the review list.
- **A handed-over edit has no Undo in the review list.** People in the document change it there.
- **Big documents can't be undone.** A hold over 256 KB reads "Too large to undo"; a long document's edit near the cap
  may be one.
- **Last write wins on a block.** A person dragging a block while the agent changes it loses one change, as between two
  people.
- **A picture route is a new door for bytes.** Bounded by the row, the type check, the size and 20 a day.
- **Noise.** A busy agent's comments and blocks can crowd a space; the caps and Undo are the answer.

## For Thomas

Answered on 2026-12-02: decisions 1 to 4, the follow-up on the hand-over (decision 9) and decisions 10 to 13; 5 to 8
stand on the planner's leans, flagged for Thomas to correct.

- Nothing blocks the build. Step 11 is approved (decision 13) and waits only on step 4 reaching `main`.
- **Step 10, deleting the old comments form,** is a small cleanup the planner took on the lean; Thomas was not asked, and
  can say if it should not go.

Small choices on the planner's lean, not asked (Thomas may change any): the flow is a Mermaid subset; tags only from the
space's list; no lock or unlock; the new actions are kept out of the in-app AI (`aiChat: false`); no freehand strokes; a
hand-over expires after 30 seconds and at most 5 wait on one document.

## Not decided

- **How a module refuses an Undo** (decision 12 says that it is refused, not how). Step 12 finds out.
- Later, outside this plan: an agent reading pictures; making new tags; Documents version history beyond the trash and
  the 7-day Undo; a per-document "keep from agents" switch.
