# Agent Vault Plan: an agent adds files to the Vault

**Audience:** Thomas decides. server-development builds step 1 (the gate, the upload route's agent checks, the MCP tool,
the records and the checks; core, security); the Documents and Whiteboard module agents build step 2 (module lane);
experience-design builds step 3 (the pages); content-manager documents once a step lands.

**Status:** Decisions 1 to 3 are made (below); the open questions at the end are not, and none blocked a step. Steps 1
to 4 are built, 2026-12-16 (read as code on `main` at `0f1a78af`): step 1 (#1754), step 2's Documents half (#1757, and
`group` on the file fact, #1761, Documents 0.12.28), step 3 (#1758) and step 4, the documentation (see Progress). Step 2's
Whiteboard half, `whiteboard:addFile` (Whiteboard 0.2.12), is in the open pull request #1767 and is not on `main` yet.
**Progress, 2026-12-16.** What is built is documented in [api-agents](../api/api-agents.md) ("Adding a file to the Vault", `add_file`), [architecture-agent-access](../architecture/architecture-agent-access.md) ("A file in the Vault"), [userguide-agents](../userguides/userguide-agents.md) ("Let it add files"), [userguide-vault](../userguides/userguide-vault.md), [userguide-documents](../userguides/userguide-documents.md) and [userguide-whiteboard](../userguides/userguide-whiteboard.md). Where the code differs from the draft or adds to it:

- **`group` on the file fact.** The fact an action gets for a Vault file (`ctx.refs`, `actionRefFact`) carries the file's `group` (`image`, `audio`, `video` or `document`), so a module tells a picture from another file by it and uses the name's ending only when there is none. Not in the draft; added in #1761.
- **Whiteboard `addFile` also takes `h`.** The draft had `{ board?, file, alt?, x?, y?, w? }`; the built one adds `h?`, and a picture is 320 by 240 unless `w` and `h` say otherwise (the module cannot see the picture's own shape).
- **The agent's `me` answer** carries `limits.files` (the most one file may be, the day's files and bytes, and what is used), and the agent's page draws two lines from it under **Limits**.
- **Known issues recorded** for the missing thumbnail, for the picture nobody looks at and for the size a real Claude can send ([known-issues](../known-issues.md), "Agents: what is not there yet").

Thomas, 2026-12-16: "If you can add images and so forth to the vault, we need to change that", and then, asked whether
he meant that agents should be able to add files, he chose **"Let agents add files"**. Facts about the code are read as
code only on `main` at `bc7c27d0`; nothing was run.

## Decisions

1. **An agent may add files to the Vault** (Thomas, 2026-12-16). The reason: the agent writes documents and whiteboard
   blocks into his tracking space (Bug Squash) and wants to put sketches, pictures and exports beside them. This
   changes [plan-agent-access](plan-agent-access.md), "What a leaked token can do", which said an agent "cannot ...
   upload".
2. **One way in: the Vault route replaces the separate agent picture route** (Thomas, 2026-12-16, taking the lean).
   [plan-agent-documents-whiteboard](plan-agent-documents-whiteboard.md) decision 6, contract 6 and step 8 (never built)
   will not be built; an agent adds a picture to the Vault and a module points at it. The reason: one door for bytes, under
   the Vault's checks, as people's drops already work ([plan-vault-drop](plan-vault-drop.md) decision 2).
3. **An agent's file with no visibility given is seen by everyone in the space,** as a person's file is (Thomas,
   2026-12-16, taking the lean). The reason: the document or board that points at it is seen by everyone, and a hidden
   picture there would read "Not available to you". This unblocks step 1.

Everything else below is the planner's draft for Thomas to decide.

## What it is today

**The Vault.** A bundled module (`modules/vault`, 0.4.12) that declares `"library": true`. Its store is core
(`server/vault-store.js`); its routes are in `server/index.js` (`/api/modules/:id/library...`).

- **Adding a file:** `POST /api/modules/:id/library?space=&name=[&visibility=&people=]`, the raw bytes with a
  Content-Length. It streams to a part file, sniffs the type from the first bytes, checks the name and type agree, scans
  pictures, PDFs and structured files in a worker (`server/vault-scan.js`), strips where a picture was taken, and counts
  the space, the person, the environment and the server against their quotas before and after.
- **Types taken** (`server/vault-types.js`): JPEG, PNG, WebP, GIF (25 MB); MP3, OGG, WAV, M4A (200 MB); MP4, WebM, MOV
  (2 GB); PDF (100 MB, refused when it holds scripts, launch links, forms that send or files of its own); Markdown (1 MB).
  No SVG, no HTML, nothing that runs. Office files are a separate draft ([plan-vault-office-files](plan-vault-office-files.md)).
- **Serving:** always with `Content-Security-Policy: sandbox; default-src 'none'`, `nosniff`, `no-store`; a PDF always as
  an attachment (`libraryHeaders`).
- **Quotas:** a space 5 GB, a person 2 GB (counted by the record's `by`), the server 20 GB (`VAULT_SPACE_MAX_GB`,
  `VAULT_PERSON_MAX_GB`, `VAULT_MAX_GB`); an owner may lower the first two (the Vault's `spaceMaxGb`, `personMaxGb`).
- **Who sees a file** ([plan-vault-privacy](plan-vault-privacy.md), `fileSight`): Everyone in the space (the default),
  Only me, or Chosen people. The adder, owners and the admin always see it.
- **Share links:** an agent can never make one (`shareMakerHolds` refuses `user.agent`).
- **Where a file lives:** one flat list per space, plus a person's own files (scope `person`). No folders, no tabs.
  **No tags:** only Documents declares `"tags": true`.
- **Thumbnails** are made by the page that added the file (`PUT .../thumb`, only by the adder). A file without one
  shows a type tile in the Vault's list (`thumb()` in `modules/vault/src/vault.js`).

**Agents.** Every route an agent may reach is in `AGENT_ROUTES` (`server/agent-routes.js`). No library route is on it, so
an agent's upload is 403 "An agent can't do that." today. The Vault's `view` and `add` rows already show in the Agent
column (`agentModuleRows`), at the member default (on), but they guard nothing an agent can reach except search and
resolve. MCP tool calls are JSON only: `dispatch` in `server/mcp.js` sends a JSON body, and `/mcp` takes at most 64 KB.

**Pointing at a file.** Already built, for people:

- Documents (0.12.26) consumes `vault:file` and writes a picture as a Markdown picture whose address is `object:vault:file:<id>`, and any
  other file as a link line, at most 20 in one document (`DL_FILES_MOST`).
- The Whiteboard (0.2.11) consumes `vault:file`: an image block with `file: { module, id }`, and a file block for other
  files.
- Both link the file (`host.files.take`, [plan-vault-drop](plan-vault-drop.md)) and draw it with `host.files.src` or
  `host.ui.fileChips`, never copying the bytes. The server runner's `links` effect (`server/action-effects.js`) already
  lets an agent's action link an object to something the agent can see.

**The earlier picture plan.** [plan-agent-documents-whiteboard](plan-agent-documents-whiteboard.md), decision 6 and
contract 6 (a planner's lean, flagged for Thomas, not built): an agent's own picture route into a module's uploads,
`POST /api/spaces/:id/pictures`, behind an **Add pictures** row, 20 a day, MCP `add_picture`. This plan offers the Vault
instead (decision 2).

## How the bytes get there

| Option | What it costs | What a leak could do | Lean |
|---|---|---|---|
| **A. The Vault's own upload route, on the gate**, plus an MCP tool that carries small files as base64 or Markdown as text | One gate entry, agent checks in the route, the MCP door taught to send raw bytes | Fill storage up to the caps; place files people see | **Yes** |
| B. A web address the server fetches | A new outbound door: private addresses, redirects and DNS rebinding to guard (SSRF) | Use the server to reach inside its network | No |
| C. A short-lived upload ticket the agent then sends bytes to | A second credential, in a web address, with its own life and checks | The same as A, plus a leaked ticket | No |
| D. Text only (Markdown), or a picture drawn from text (SVG, Mermaid) | Small; but SVG can carry script, and a sketch is not a photo | Little | Only as part of A (Markdown as text) |

Why A: it reuses every check the Vault already has (the stream, the sniff, the scan, the quotas, privacy, safe serving),
adds no new door for bytes and no new credential. A is also one door for every module: a document or a board then points
at the file, as people's drops already do.

What A is honest about: an MCP tool call is written by the model, so base64 is practical only for small files (a chart or
a sketch a script made, tens to hundreds of KB). A large file goes by the direct route, which Claude Code can call with
`curl` and the agent's token. An agent connected by sign-in ([plan-mcp-oauth](plan-mcp-oauth.md)) has no token for a
direct call (its access token works only on `/mcp`), so it can add only what fits the tool.

## The contract (the draft)

### Core: the agent's upload (step 1)

- **The route.** `POST /api/modules/:id/library` joins `AGENT_ROUTES`: `counts: 'write'`, a new place check `spaceQuery`
  (the `space` in the query must be one of the agent's spaces, else the unknown space's 404), `needs: 'agentFiles'`. The
  route's own check then asks the Vault's `add` row in the Agent column, as for anyone.
- **The row.** A new agent-only row `agentFiles`, "Add files to {the Vault}", in the Agents group, **off** by default
  (`AGENT_DEFAULTS`). One row for all the environment's agents, as every agent right is since
  [plan-agent-matrix](plan-agent-matrix.md) decision 2 (open question 1).
- **What else the route does for an agent:**
  - At most **25 MB a file**, whatever the type allows (413 "An agent can add files of at most 25 MB.").
  - At most **20 files and 200 MB a day** for each agent (429 "The agent has added as many files as it may today."),
    counted in the agent log like its other day counts. In code, as the set-up agent's day caps are
    ([plan-agent-limits](plan-agent-limits.md) decision 8).
  - Its total kept is the Vault's existing person quota (2 GB, or the owner's lower `personMaxGb`), since the agent is
    the file's `by`. Nothing new.
  - Where a picture was taken is always removed (`keepPosition` is ignored).
  - `visibility` and `people` work as for a person; left out, **Everyone in the space** (decision 3).
  - The answer is the person's answer plus the file's pointer:
    `201 { file: { id, name, type, group, size, ... }, pointer: { module: "vault", kind: "file", id, scope: "space", space } }`.
- **The label.** The record's `by` is the agent's key, so the Vault shows "Claude (agent)" as the adder wherever it names
  one (the pages add "(agent)" from `agent: true`, as elsewhere). The activity line for an Everyone file names the agent.
- **Undo for 7 days.** Each file is an `added` change in the agents' records (`server/agent-records.js`) with the file's
  pointer, one review line, and an Undo that removes the file (`vault.remove`). Core's Undo learns this one new kind of
  object, a library file. A person may also remove it from the Vault at any time, as anyone's file.
- **The log.** One line an upload: time, agent, token id, space, module `vault`, the file id and size, status. Never the
  name or the bytes.
- **What an agent still can't do:** read or download a file's bytes, remove or rename a file, change who sees it after
  adding, make a share link, add to a person's own files, or add a thumbnail. It finds its files with `search_objects`
  (the Vault's `file` kind) and `resolve_objects`, which already respect `fileSight`.
- **MCP: `add_file`.** `{ space, name, text?, data?, visibility?, people? }`, exactly one of `text` (Markdown; the name
  must end `.md`) or `data` (base64). It is dispatched to the route above as raw bytes, so every check is the route's.
  `dispatch` learns to send a raw body with its type. `/mcp` takes a message up to **3 MB** for `add_file` only (about 2 MB
  of file); any other message over 64 KB is still refused. Answers the route's `file` and `pointer`. Counts as one write.

### Modules: putting the file in a document or on a board (step 2)

Each a module-lane change with a patch bump, using what people's drops already store:

- **Documents `addFile`:** `{ document, file (a Vault pointer), after? (a heading's words), alt? }`. A picture goes in as a
  Markdown picture at `object:vault:file:<id>`, any other file as a link line, at the end or under the heading. The handler answers a
  `links` effect so the document links the file. Refused over the 20 files a document holds, or when the agent can't see
  the file. An open document takes it through the hand-over, as `appendText` does.
- **Whiteboard `addFile`:** `{ board?, file, alt?, x?, y?, w? }`. A picture becomes an image block with `file`; any other
  file a file block. Placed in free space when no position is given. With a `links` effect.

So "add a picture beside the document" is two calls: `add_file`, then `ask_for_change` with `documents:addFile` and the
pointer it answered.

### Pages (step 3)

- The Roles grid shows the new row in the Agents group (drawn from the list, no new page code expected).
- **What it did** reads "Added a file to Vault in <space>", and a refused one "Refused file in <space>".
- **What it changed** shows "Claude (agent) added the file <name> in Vault" with Undo, read by people who may see the file.

## What a leaked token could do with this

Until it is revoked or the row is unticked: add up to 20 files and 200 MB a day in the agent's spaces, of the Vault's
types only, up to its 2 GB in all, each labelled as the agent's, logged and undoable for 7 days.

- **Storage fill:** bounded by the day cap, the person quota, the space quota and the server total.
- **Malware hosting:** no executable, HTML or SVG is taken; types are sniffed, PDFs scanned, every file served sandboxed
  and never sniffed by the browser.
- **Public links:** none. An agent can't make a share link; a person with **Make share links** could still share an
  agent's file by choice.
- **Illegal or harmful pictures:** a leak could show them to the space's members. The day cap, the label, the log and
  Undo limit it. **No content scanning** (for example matching known abuse images) is in this plan; it is out of scope,
  said plainly.
- **Kill switches,** smallest first: untick **Add files** on the Roles grid, **Revoke**, **Turn off**, **Agents** off,
  `AGENT_TOKENS=false`.

## Reuse check

| Piece | What core has | Case | Why |
|---|---|---|---|
| Taking and checking bytes | The Vault's upload route, sniff, scan, quotas, privacy, safe serving | 1, use it | Every check already exists; an agent goes through the same route. |
| The gate, its rows, limits and log | `AGENT_ROUTES`, `AGENT_ONLY_PERMISSIONS`, `AgentLog` | 2, extend once | One entry, one place check, one row, one day count. |
| Undo of an agent's add | `agent-records.js`, Undo groups | 2, extend once | Core Undo learns a library file; every library module gains it. |
| MCP carrying bytes | `dispatch` (JSON only) | 2, extend once | A raw body in `dispatch` serves any later bytes tool. |
| An agent's picture in a module | plan-agent-documents-whiteboard contract 6: a separate picture route into module uploads | replaced (decision 2) | One door for bytes; modules point at the Vault, as people's drops do. |
| A file in a document or on a board | Documents' `object:vault:file` pictures and link lines; the Whiteboard's image and file blocks; the runner's `links` effect | 1, use it (in each module) | Only each module places its own objects. |
| Tags on a file | `server/tags.js`, `host.tags` (Documents only) | not in this plan | The document carries the tag (`setTags`); see open question 2. |

## Left to build, in order

Each a try build unless Thomas names another kind. Sizes in builder-days.

1. **An agent adds one file to a space's Vault** (server-development, core, security, 1.5). The gate entry and
   `spaceQuery`, the `agentFiles` row, the per-file and day caps, the pointer in the answer, the record and Undo, the log
   fields, `add_file` and `dispatch`'s raw body. Checks: `check-agent-tokens` (the route walk), `check-agent-matrix` (the
   row), `check-mcp` (`add_file`, the 3 MB case), `check-agent-review` (Undo of a file), `check-vault` and
   `check-vault-visibility` (an agent's file and its default), `check-route-table`, `check-access`.
2. **Documents and Whiteboard `addFile`** (each module's agent, module lane, 0.5 each, patch bump). Each module's own tests.
3. **The pages** (experience-design, 0.5): the log words, the review line, the row's label checked on the grid.
4. **Documentation** (content-manager, 0.5): [api-agents](../api/api-agents.md),
   [architecture-agent-access](../architecture/architecture-agent-access.md),
   [userguide-agents](../userguides/userguide-agents.md), [userguide-vault](../userguides/userguide-vault.md), the
   Documents and Whiteboard guides, a known-issues line for "an agent's picture has no thumbnail", and status notes in
   plan-agent-access and plan-agent-documents-whiteboard.

About 3.5 builder-days in all.

## Verify

- **Checked by a tool (step 1):** row off gives 403; on, a picture lands with `by` the agent and no position; a 26 MB
  file, a 21st file and the 201st MB are refused; an SVG, HTML or an executable renamed `.png` is refused; a space the
  agent is not in is 404; visibility left out is Everyone, Only me works; the log line has no name or bytes; Undo
  removes the file and is refused for someone who can't see it; the agent still can't read bytes, remove, rename or
  share; `add_file` with text and with base64 lands the same file; a 3 MB message that is not `add_file` is 413.
- **Checked by a tool (step 2):** each module's handler run on page and server alike; a picture and a PDF placed; the
  21st file in a document refused; a file the agent can't see refused.
- **Seen live, no LiveKit needed:** a real Claude through MCP adds a small PNG and puts it in a document; the picture
  shows to a member.
- **Not verifiable here:** how large a file a real Claude can send through the tool in practice; a phone.

## Open questions

1. **One switch for all agents, or one per agent?** The request asked for a switch per agent; every agent right is now
   one Agent-column row for the environment (plan-agent-matrix decision 2). Lean: the row, off by default, to keep one
   way. Does not block: the row can be built either way first.
2. **Tags on Vault files** for Bug Squash-style tracking? Lean: not now; the agent tags the document that holds the file.
   Adding `"tags": true` to the Vault would be its own small core-and-module plan.
3. **The numbers:** 25 MB a file, 20 files and 200 MB a day, 3 MB MCP messages. Lean: as written, in code; changed later
   with plan-agent-limits if needed. Does not block.

Small choices on the planner's lean, written down: no thumbnail for an agent's file (a type tile in the Vault; the file
window still shows the picture); the agent adds only to a space, never to a person's own files; no agent remove, rename
or visibility change in this plan.
