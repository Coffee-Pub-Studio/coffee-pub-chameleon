# Comments Plan: a thread on any part of a module's content

**Audience:** Thomas, who decides; server-development (the store, the routes, the permissions, the notices, the checks); experience-design (the SDK piece and the thread column the host draws, the bell opening a thread); the Documents and Whiteboard module agents (each module's adapter, module lane); quality-assurance (an independent read, because this is core and touches permissions and privacy); content-manager (the documents once it is built).

**Status:** Agreed in design, 2026-12-01. Built (status corrected 2026-12-31 by content-manager from the code on `main`; decisions unchanged): the store, routes, `comment` and `manageComments` rights and notices (`server/comments.js`, `server/store.js`; step 1 and the server half of step 2), `host.ui.comments` and the column (`public/module-comments.js`; step 3), the Whiteboard adapter (Whiteboard 0.1.93; comment pins from 0.2.3) and the Documents adapter (Documents 0.11.57), and agents starting and reading comments (`tools/check-agent-comments.mjs`; Documents 0.12.9, Whiteboard 0.2.6). Not checked: the bell opening a comment notice at its thread (step 2b). Thomas answered Q1 to Q4 and Q7 (his clickable choices, all the leans); Q5 and Q6 follow his Q3 answer; Q8 to Q12 were not answered and the project manager took the planner's leans as small choices, flagged for him to correct. Drafted by product-planner from two GitHub issues: #499 "Whiteboard: Comments on blocks" (Thomas approved it as a priority on 2026-11-09; the issue asks "Is this a shared piece for every module ... or Whiteboard-only?" and "Where are comments stored?") and #1405 "Documents: Comments, highlight or point at something and discuss it in context" (Thomas's idea, 2026-12-01: "A person highlights words (or points at a place), adds a comment, and other people reply to it in context"). The Documents module agent proposed a shared thread (a comment, replies, resolve, mention and notify) with each module supplying its own anchor and how to draw and scroll to it, like the find bar's adapter. By the rule "Reuse before building" (`CLAUDE.md`), two modules asking for one thing means core is extended once. Facts are marked **(code)** (read on `origin/main` at `aa9c2b2e`) or **(docs)** (read in the documentation).

**What was read.** `CLAUDE.md`; #499 and #1405 with their comments; [plan-documents-coediting](plan-documents-coediting.md); [plan-chat-model](plan-chat-model.md); [plan-tags](plan-tags.md); [plan-share-link](plan-share-link.md); [architecture-documents](../architecture/architecture-documents.md); [architecture-whiteboard](../architecture/architecture-whiteboard.md); [architecture-agent-access](../architecture/architecture-agent-access.md); [api-modules](../api/api-modules.md) (manifest, Data guards, Tags, the live stream). In code: `host.ui.findBar`, `host.objects`, `host.notify`, `host.people`, `host.ui.peoplePicker`, `host.util.markdown` in `public/sdk/host.js`; `objects.open` in `public/module-host.js`; `server/module-hooks.js`; `server/module-notices.js`; the notification routes in `server/index.js`; the bell in `public/brand.js`; `ROLE_PERMISSIONS` in `server/store.js`; `server/chat-history.js`; `server/space-erase.js`; `server/page-share.js`; `public/shared-document.js`; the Whiteboard's and Documents' `module.json`.

## What it is today

- **No comment piece exists in core.** The only comment calls in the SDK are `host.issues.comment`, `editComment` and `deleteComment`, which write to GitHub issues for Planner - Projects **(code)**. They live on GitHub, not here, so they are not a base for this.
- **Chat has no threads and no mentions.** A chat message is one entry in `chat.json` (`id`, `at`, `by`, `who`, `text`, and `visibility`, `kind`, `replyTo` for AI answers), 1000 characters, the last 500 per space, 30 days **(code, `server/chat-history.js`; docs, plan-chat-model)**. A reply quotes the original as a Markdown quote in a new message; nothing links a reply to what it answers. No code in `server/` or `public/` parses `@` mentions **(code)**. What Chat has that comments can use: the safe Markdown subset (`host.util.markdown`, also `window.hostText.markdown`, which Chat draws its messages with), the pattern of a capped text store with limits by kind, and the people list.
- **Notifications exist and reach a person who is not looking.** `host.notify({ to, title, body })` (needs the manifest's `notify` hook) stores a notice for each person in `DATA_DIR/modules/notifications.json` (50 per person; title 100, body 400 characters) and tells them at once over `/api/notifications/stream`, which draws a toast and the bell's count **(code, `server/module-hooks.js`)**. Agents are never sent one; guests have no bell **(docs, code)**. **A module's notice opens nothing when pressed:** the bell makes a notice a link only for host notices with a Manage, Set up or agent review address **(code, `noticeHtml` in `public/brand.js`)**.
- **Opening an object from elsewhere exists.** `host.objects.open(ref)` opens the owning module on the canvas and calls its `host.objects.onOpen` handler, even when the module was not open yet (`pendingOpen`) **(code)**. Neither Documents nor the Whiteboard declares `refs`, so neither has a kind that can be opened this way today **(code, both `module.json`)**.
- **A shared per-space store with module opt-in exists: tags.** `"tags": true` in a manifest; one list per space in core (`server/tags.js`); reading needs the module's `read` right, adding its `write` right; renaming and deleting need the Roles permission `manageTags` (Moderation group, never for guests); a `tags` event on the module stream; `tags.json` in the export and in the space's erase **(docs, code)**. It is the closest model for comments.
- **The adapter pattern exists: the find bar.** `host.ui.findBar({ matches, mark, clear, replace?, ... })`: the host draws the bar in the module's frame; the module only knows its own content and never sees the bar's state **(code)**.
- **The anchors.** A Whiteboard block is the key `block:<board>:<id>`; the board is `board:<id>` (a space with no `board:main` record reads as one board named "Board 1"); the Whiteboard has its own field-wise undo, which can bring a deleted block back **(docs, architecture-whiteboard)**. A Documents document is `doc:<id>` with its text in `text:<id>:<chunk>`; a shared document's Yjs state is rebuilt from the text when its stored copy is stale, so a Yjs relative position does not survive every session **(docs, architecture-documents)**.
- **Roles.** `ROLE_PERMISSIONS` in `server/store.js` is the Roles grid (groups `{Modules}`, `In the {Space}`, `{Asides}`, `Moderation`, `AI`, `Images`) with defaults per role **(code)**. Both modules have `view` (members, guests, moderators) and `edit` (members, moderators; not guests) **(code)**.
- **Public pages.** A shared page (`/shared/<token>`) serves a stored copy the module builds as a plain document, checked against one shape (`server/page-share.js`); the booking page and the embed read nothing from a module's data **(code)**. Nothing in them reads a store other than their own.

## Reuse check

What core has for each piece, and which of the three it is: (1) use it, (2) extend core once and move the copies onto it, (3) build it in the module.

| Piece | What core has | Which | Why |
|---|---|---|---|
| The thread: comment, replies, resolve, who and when | Nothing. Chat has flat messages; GitHub comments live on GitHub. | 2, new core piece | Two modules need it now (#499, #1405), and the Planner, Maps and Calendar would gain. Built once; neither module has a copy to move. |
| Where threads are kept | `server/tags.js` (a per-space core store with module opt-in); `server/chat-history.js` (capped text) | 2, a new store shaped like tags | The same opt-in, the same read and write rights, the same erase and export path. |
| The text and how it is drawn | `host.util.markdown` (the safe subset Chat uses) | 1, use it | One safe renderer; no HTML. |
| Mentions: choosing a person | `host.people()`, `host.ui.peoplePicker` | 1 for the list, 2 for an `@` picker in the comment box | The list exists; an inline `@` picker does not. It is drawn once, in the thread column. Chat could adopt it later. |
| Notices for mentions and replies | `moduleHooks.put`, the bell, the toast, the stream | 1 for delivery, 2 for opening | Delivery is there. A notice that opens its thread is new: the bell gains one kind of target (below). |
| Opening the module at the thread | `host.objects.open` and `onOpen`, `pendingOpen` | 2, extend | The same path, with a thread to show instead of an object ref. |
| The drawn column, the box, the menus | `host.menu.show`, `host.ui.moreButton`, `host.ui.confirm`, the tooltip, the profile picture (`host.images.get`) | 1, use them | No new menu or dialog. |
| The adapter seam | `host.ui.findBar`'s adapter | 1, use the pattern | Same shape: the host draws, the module answers about its content. |
| Live updates | The module stream and its `changes` and `tags` events | 1, use it | One more event type, filtered by the module's read right. |
| The anchor, its marks and scrolling | Nothing; each module's own | 3, in each module | Only the module knows a block or a text range. |

## Options

### 1. Where it lives

- **A. A core piece with module adapters (lean).** Core keeps the threads, checks the rights, sends the notices and draws the thread column; each module gives an adapter for its anchors. *Costs:* a core change (store, routes, Roles, SDK, the host page), so the core rules apply: no review for a try build, but `main` stays green. *Rules out:* nothing; a module that wants none simply does not opt in.
- **B. Each module builds its own.** *Costs:* two copies at once and a third later, against "Reuse before building"; two notice paths; two privacy reads. Not recommended.
- **C. Chat's thread.** Chat has no thread to reuse: no reply link, no resolve, no mentions, a 30-day window and 500 messages per space. Making Chat carry anchored threads would change Chat's model for a different job. Not recommended.

*Lean: A.* It is what both module agents asked for, and it is the rule.

### 2. Where the thread is drawn

- **A. A column the host draws in the module's frame (lean).** Like the find bar, the host draws it beside the module's content, at its right edge; on a narrow frame or a phone it is a sheet over the module. It lists the threads of the object shown (open first, then resolved, then detached) with the current one open. *Gains:* one drawing for every module; other people's comment text never enters the module's own page, so an uploaded module cannot read or forge it; the `@` picker and the people list are the host's.
- **B. A popover at the anchor.** Like FigJam's pin. *Costs:* the host must place it over the module's content from coordinates the module gives, and keep it there through zoom and scroll; a long thread does not fit.
- **C. Both, the popover first.** More work in the first build.

*Lean: A,* with a popover as a later step if people ask. The module still draws the marks on its content (a highlight, a badge on a block); a press on a mark opens the column at that thread.

### 3. Where threads are stored

- **A. A core store, one file per space (lean):** `DATA_DIR/comments/space-<id>.json`, written by `server/comments.js`. *Gains:* the rights, limits, notices and erase are core's and cannot be bypassed by a page; a thread outlives its block, so the Whiteboard's undo brings back a block with its thread (the block's id is the same). *Costs:* a new file on the erase list and in the export.
- **B. In each module's data,** as keys like `comment:<id>`. *Costs:* the server takes any key an editor writes (the Whiteboard's own rule), so a person with `edit` could forge or delete anyone's comment; a commenter without `edit` could not write at all; a Clear would take the threads.

*Lean: A.* One file per space rather than one per environment (as `tags.json`), because threads can grow far past a tag list.

### 4. Who may comment, resolve and delete

- **A. A new core Roles permission `comment` with the module's read right (lean).** "Comment on what they can see" in the `In the {Space}` group: on for members and moderators, off for guests. Commenting needs it and the module's `read` right in the space (so a person who may view a document but not edit it can still comment, as the teacher and student case in #499 wants). Resolving and reopening: anyone who may comment. Editing and deleting one's own comment: its author. Deleting someone else's comment or a whole thread: a new `manageComments` ("Delete other people's comments", Moderation group), on for moderators and owners, always for the admin, never for guests.
- **B. The module's `write` right only.** No new permission, but someone who may only read can never comment.
- **C. A `comment` permission in each module's manifest.** Each module decides; a manifest permission change is core by `CLAUDE.md`, and Roles grows by one line per module.

*Lean: A.* One switch for the owner, the same for every module. Guests: no comments and no threads shown to them in the first build (they have no key of their own: guests share one stored sender in Chat, so "my comment" means nothing for them, and they have no bell). Agents: never write in the first build (the gate does not let them); reading comes in a later step (section 8).

### 5. Mentions and who is told

- **Mentions.** Typing `@` in the comment box opens the host's people list (the space's people from `host.people()`, filtered to those who may read the module there). A chosen person is kept as a key in the comment's `mentions` and drawn as a name chip; the text keeps `@Name` only as words. The server keeps a mention only for a person who may read the module in that space; anyone else is dropped silently, so a mention never tells someone about a thing they cannot open.
- **Who is told (lean: small).** (a) The people mentioned, always. (b) The people who wrote earlier in the thread, when someone replies or resolves it. Not the object's maker, not everyone in the space. Never the writer, a guest or an agent.
- **One notice per thread (lean).** While a person has an unread notice about a thread, a new reply replaces it ("3 new replies") rather than adding one; a mention always adds its own. This needs a small extension of `moduleHooks.put`: a `group` key that replaces an unread notice with the same key.
- **Preferences.** None in the first build beyond the bell's existing read and clear. A per-person "Tell me about replies" switch is a later step.

### 6. Live updates and conflicts

- The server sends a `comments` event on the module stream, `{ op: 'added' | 'changed' | 'removed', thread, spaceId }` with the whole thread, to people who may read the module in that space, like the `tags` event. The column redraws; the adapter's `mark` is called again.
- Conflicts are few by design: a reply is an append (no conflict); resolve and reopen set one field with who and when (the last write wins, both are seen); editing a comment is compare-and-set on its `rev` (409, and the page shows the newer text).

### 7. Privacy and security

- **Text:** plain text drawn by `host.util.markdown` (the subset Chat uses: bold, italic, code, lists, quotes, http and https links); never HTML. At most 2,000 characters a comment; control characters removed.
- **Limits:** 30 comments a minute for one person in one space (429 with `Retry-After`); 100 comments in a thread; 200 threads on one object; 5,000 threads in a space; an anchor at most 1 KB as JSON; a quote at most 200 characters; a request body at most 8 KB.
- **Never out of the server's signed-in routes.** Comments are never in a shared page (`/shared/<token>`), the booking page, the embed, an OBS or keyed page, Print or a module's own export (Save as Markdown, Save as image). The shared-page copy is built by the module from its own content and checked against a shape with no comment field, and the module never sees comment text (option 2A), so it cannot put any in. `check-comments` checks that no public route reads the store.
- **Who reads a thread:** anyone with the module's `read` right in that space, guests excepted, the same as who reads the object. A module whose objects have finer read rules (per-person or hidden objects) does not opt in until core learns them; Documents and the Whiteboard have none.
- **An object the reader may not open:** the routes ask about a space and a module, never "every thread I may see", so a thread is only reached through its module in a space the person may read it in.
- **The notice text** is core's ("<name> mentioned you", "2 new replies"), with a short plain quote of the comment and the `where` the poster's page gave (at most 80 characters). Nothing in it is HTML.

### 8. AI and agents

- **Reading (lean: a later step).** The agent gate lets an agent read a module's threads in a space it works in, through `GET /api/spaces/:id/comments?module=&object=`, so the Assistant can be asked about a thread. It reads what a member of that space reads, as the agent's other read routes do.
- **Writing.** Not in the first builds. Whether an agent may comment (as "Claude (agent)") is a question for later.

### 9. Out of scope for the first version

Reactions; attachments and pictures; rich text beyond the Markdown subset; email; suggestions (tracked changes); a list of every thread across modules; comments in an aside; per-person notification settings; a popover at the anchor; agent comments; comments for guests.

## Decisions

Thomas, 2026-12-01 (his clickable choices, all the leans):

1. **Core piece, each module its own adapter.** Comments is one core piece; each module supplies its anchor and how to draw and scroll to it. Reason: two modules ask for it, so core is extended once.
2. **Threads kept in a core file per space.**
3. **A new Roles permission `comment`,** plus the module's read right, on for members and moderators. The owner can change it in Roles.
4. **Guests:** no comments and no threads shown in the first version.
5. **Resolve and reopen: anyone who may comment.** Not asked on its own; it follows the Q3 answer. Flagged for Thomas to correct.
6. **Deleting others' comments: moderators and owners, by a Moderation permission `manageComments`.** Not asked on its own; it follows the Q3 answer. Flagged for Thomas to correct.
7. **The thread is a column at the module's right edge, and a sheet on a phone.**

Taken by the project manager as small choices, because Thomas did not answer Q8 to Q12. Each is the planner's lean, and Thomas may correct any of them:

8. Threads are removed 7 days after their object goes.
9. A reply tells the people who wrote earlier in the thread, and anyone mentioned.
10. A person may edit their own comment; it shows as "edited".
11. Comments on a locked document are allowed.
12. Agents may read threads through the agent routes in a later step, and never write.

Build kind: not named. Nothing is built until Thomas says go and names the kind.

## The contract (on the leans)

### Stored (core, one file per space)

`DATA_DIR/comments/space-<space id>.json`, kept by `server/comments.js` (one writer, a whole-file write to a temporary file and a rename, as `module-hooks.js` does):

```json
{
  "threads": {
    "<thread id>": {
      "id": "t-k3j9x2", "module": "documents", "object": "doc:a1b2", "anchor": { },
      "quote": "the words it was about", "where": "Session notes",
      "by": "<person key>", "who": "<name>", "at": 1790000000000,
      "resolved": null,
      "comments": [
        { "id": "c-...", "by": "<person key>", "who": "<name>", "at": 1790000000000, "text": "...", "mentions": ["<person key>"], "rev": 1, "edited": null }
      ],
      "rev": 3, "detachedAt": null
    }
  }
}
```

- `module` and `object`: the module's id and the storage key of the object the thread is on, in the module's data in that space (`doc:<id>`, `board:<id>`). The server checks, when the thread is made, that the module uses comments, is on in the space, and holds that key there.
- `anchor`: the module's own, opaque to core, at most 1 KB of plain JSON (no functions, no deeper than 4 levels). Core never reads into it.
- `quote`: what the module's `describe(anchor)` said when the thread was made, so a detached thread still says what it was about.
- `resolved`: null, or `{ by, who, at }`.
- `who`: the name when written, so a thread reads the same after an account is deleted.
- **When the object goes.** Each day the server looks, per space, for threads whose `object` key is no longer in the module's data; one gone for 7 days is removed with its thread. A Clear's Undo (30 seconds) and a Whiteboard board in the trash (7 days, the key stays with `deleted` set) keep their threads. A block deleted inside a board that still exists is the module's business: its thread stays and shows as detached (below).
- **Erase:** the file goes with the space (`server/space-erase.js` gains it, and `tools/check-space-erase.mjs` finds it). A module uninstalled or turned off: its threads stay hidden (the module is off) and go when it is uninstalled, as its data does.
- **Export and restore:** the file is in the environment's export and backup, like `tags.json` and `chat.json`.

### Server routes (`server/comments.js`, mounted in `server/index.js`)

All signed in, never a guest, never the access key. `:id` is the space. Each needs the module to have `"comments": true`, to be on in the space and available to the person, and the module's `read` right; writes need `comment` too.

- `GET /api/spaces/:id/comments?module=&object=` 200 `{ threads }` for that object, oldest first. `?module=` alone: every thread of that module in the space (for a count on a list), at most 500, without the comments' text (`{ id, object, resolved, count, at }`).
- `POST /api/spaces/:id/comments` `{ module, object, anchor, quote, where, text, mentions }` 201 `{ thread }`: a new thread with its first comment.
- `POST /api/spaces/:id/comments/:thread` `{ text, mentions }` 201 `{ thread }`: a reply.
- `PATCH /api/spaces/:id/comments/:thread` `{ resolved: true | false }` or `{ anchor, quote }` (the module re-found its words) 200 `{ thread }`.
- `PATCH /api/spaces/:id/comments/:thread/:comment` `{ text, mentions, rev }`: its author only. 200, or 409 `{ current }` when `rev` is old.
- `DELETE /api/spaces/:id/comments/:thread/:comment`: its author, or `manageComments`. Deleting the first comment of a thread with replies leaves "Comment deleted." in its place; deleting the only comment removes the thread.
- `DELETE /api/spaces/:id/comments/:thread`: `manageComments` only.
- Refusals, one plain sentence each: 400 a bad body (`A comment needs some words.`, `A comment can be at most 2,000 characters.`), 403 `You can't comment here.` (before the server says whether the thread exists), 404 `There is no such comment.`, 409 `Someone changed this comment. Here is the newer text.`, 413 over a limit (`This thread is full. Start a new one.`), 429 with `Retry-After`.
- Each write sends the `comments` event and, for a new comment, the notices (below).

### Manifest

`"comments": true` beside `"tags": true`. Refused at install without a `space` scope (`module.json: comments needs the "space" scope`). It asks the admin for no approval, as `tags` does not.

### Roles

Two new entries in `ROLE_PERMISSIONS`:

- `comment`, "Comment on what they can see", group `In the {Space}`: member on, moderator on, guest off (and never on for a guest, whatever the grid says).
- `manageComments`, "Delete other people's comments", group `Moderation`: moderator on, member off, guest off (never on).

### Notices

- Through `moduleHooks.put` with the module as the source, so the bell shows the module's name and icon, `scope: 'space'` and the space id. New fields: `about: { kind: 'comment', module, object, thread }` and `group: '<thread id>'`.
- A mention: title "<name> mentioned you", body the first 120 characters of the comment's plain text and "in <where>". A reply or a resolve, to the earlier writers: "<name> replied" or "<name> resolved a thread", grouped per thread while unread.
- **The bell opens it.** A notice with `about.kind === 'comment'` is a link: the bell opens the space (if another page is shown), opens the module on the canvas, and asks the module's frame to show that thread (the `objects.open` path, with a thread in place of a ref). The SDK piece hears it, waits for the module's adapter to be ready for that object, calls `scrollTo(anchor)` and opens the column at the thread.

### The SDK piece (`public/sdk/host.js`, bridged in `public/module-host.js`; the column drawn by the host)

```text
host.ui.comments({
  anchorAt()           -> anchor | null           // the anchor for what is selected now, or null (Add comment is then off)
  describe(anchor)     -> string                  // a short plain quote of what it points at (at most 200 characters)
  where()              -> string                  // the object's name for a notice ("Session notes", "Board 1")
  isAlive(anchor)      -> boolean                 // false when what it pointed at is gone (a deleted block, words removed)
  mark(threads, current)                          // draw a mark for each live thread; `current` is the one open, or null
  clear()                                         // take every mark away
  scrollTo(anchor)                                // bring it into view (may be async)
  refind?(anchor)      -> anchor | null           // optional: a fresher anchor for the same place (Documents' words moved)
}) -> { show(object), open(threadId?), add(), count(), isOpen(), onToggle(fn), refresh(), destroy() }
```

- `threads` handed to `mark` are `{ id, anchor, resolved, count, alive }`. The module never gets the text, the names or the mentions.
- `show(object)` says which object the module shows now (`doc:<id>`, `board:<id>`); the column lists its threads. `add()` starts a thread on `anchorAt()`. `open()` opens the column, at a thread if given. `count()` is the open threads on the object, for the module's title-bar icon.
- A module has one; a second call replaces the first. Where the module has no frame of its own (a dashboard widget, a destination's part), `open()` resolves false.
- **The column:** a header with the count and a filter (Open, Resolved, All); each thread with its quote, its comments (picture, name, time, text, "edited"), a reply box, **Resolve** or **Reopen**, and a `host.ui.moreButton` menu (Edit and Delete for the author, Delete thread with `manageComments`). A detached thread shows "What this was about is gone." with its quote. Keyboard: Escape closes; Enter sends; Shift+Enter is a new line. Colours from theme tokens only.

### What each module does (module lane, after the core steps)

- **Documents.** The anchor is `{ quote, prefix, suffix, start, end, y? }`: the words, a few words before and after, their place in the saved text, and with co-editing on a Yjs relative position pair. `isAlive` and `refind` find the words by the Yjs pair when the session's lineage matches, else by quote and context in the text. Marks are ProseMirror decorations (a tinted highlight from theme tokens) and a count in the margin; the reader view marks the same ranges. A comment on a locked document is allowed (a comment is not an edit; a small choice for Thomas). Comments are not in Print or Save as Markdown. `"comments": true` and a version bump.
- **Whiteboard.** The anchor is `{ block: '<id>' }` on the object `board:<board id>` (the Whiteboard writes `board:main` when the first thread is made on a space that has none). `isAlive` is whether the block exists; a deleted block's thread is detached, and the block's return by undo makes it live again with nothing to write. The mark is a small badge with the count at the block's top right, drawn on the board's own layer, off while presenting. Comments are not in Save as image or Print. `"comments": true` and a version bump.

## Left to build, in order

Each step is one small pull request, a try build unless Thomas names another kind, and leaves `main` green.

1. **The store and routes (server-development).** `server/comments.js`, the routes, `"comments": true` in `cleanManifest`, the two Roles entries, the `comments` stream event, the daily sweep, erase and export. `tools/check-comments.mjs`. No page change. Core.
2. **Notices (server-development, then experience-design).** 2a: mentions filtered to readers, the notices, `group` in `moduleHooks.put`, checks. 2b: the bell opens a comment notice at its thread (`public/brand.js`, `public/module-host.js`). Core.
3. **The SDK piece and the column (experience-design).** `host.ui.comments`, the column in the host page (`public/module-host.js`, `public/module-frame.js`, `/sdk/host.css`), the `@` picker, the phone sheet. `tools/check-comments-sdk.mjs` (the adapter's checks, the column's words and ids). Can be built against step 1 before step 2. Core.
4. **The Whiteboard adapter (Whiteboard module agent, module lane).** The simpler anchor first, to prove the seam. Module tests in `modules/whiteboard/test/`.
5. **The Documents adapter (Documents module agent, module lane).** The text anchor, re-finding, the highlights. Module tests in `modules/documents/test/`.
6. **Agents read threads (server-development).** The read route in the agent gate. Later, and only if Thomas wants it.

**Least work first version:** steps 1, 3 and 4 with mentions stored and drawn but told only through the existing bell without opening (2a without 2b). That is threads on Whiteboard blocks, replies, resolve, and a notice for the people mentioned.

## Verify

- **Checked by a tool** (step 1, `check-comments`): a guest is refused every route; a person without `comment` cannot write but can read with `read`; without `read`, 403 before anything about a thread is said; `manageComments` deletes another's comment and a member cannot; an author edits with `rev` and gets 409 on an old one; limits and 429; a mention of someone who cannot read the module is dropped; text with HTML comes back as the same plain text; a thread on an object key that is not there is refused; the sweep removes threads after 7 days of a missing key and keeps them through a Clear's Undo; the space's erase removes the file; the export carries it; no public route (`/api/shared`, booking, embed, keyed) reads the store; a single-environment install behaves as before.
- **Checked by a tool** (step 2a): who gets a notice for a mention, a reply and a resolve; never the writer, a guest or an agent; replies grouped while unread.
- **Checked by a tool** (step 3, `check-comments-sdk`): an adapter missing a function is refused with a sentence; the module never receives text or names in `mark`; ids and words of the column.
- **Verified live, two Playwright pages against the local server (no LiveKit needed):** a comment and a reply appear on the other page at once; resolve and reopen; a mention gives the other person a toast and a bell line, and (2b) the bell opens the module at the thread; a block deleted shows its thread as detached and undo brings it back; Documents' highlight follows the words while the other page types; a shared page link of the same space shows no comment.
- **Not verified here:** phones and Safari (the sheet, the `@` picker with a phone keyboard), many threads on a large board, and a long-lived Documents session whose Yjs lineage changes; Thomas tests these by hand.

## Risks

- **Documents' anchors drift.** Words edited away, or a session rebuilt from text, can leave a thread pointing nowhere or at the wrong words; quote and context make a wrong match rare, never impossible. The fallback is "detached".
- **The column is wide** for a narrow module; the sheet on a phone covers the content while it is open.
- **One file per space** is rewritten whole on each comment; at 5,000 threads that is a few megabytes a write. If it binds, the file splits by module.
- **Notices are capped at 50 per person**; a busy thread with grouping still pushes older notices out.

## Open questions for Thomas

Answered on 2026-12-01; see Decisions. The questions are kept as asked. Q5, Q6 and Q8 to Q12 were not answered by Thomas and stand on the leans, flagged for him to correct.

1. **Blocks.** Is comments a core piece with each module's adapter (lean), or each module's own?
2. **Blocks.** Where are threads kept: a core file per space (lean), or each module's data?
3. **Blocks.** Who may comment: a new Roles permission `comment` plus the module's read right, on for members and moderators (lean); or only people with the module's `edit`?
4. **Blocks.** Guests: no comments and no threads shown in the first version (lean), or guests read them?
5. **Blocks.** Who may resolve and reopen: anyone who may comment (lean), or the thread's author and moderators only?
6. **Blocks.** Deleting someone else's comment: a new Moderation permission `manageComments`, moderators and owners (lean), or owners only?
7. **Blocks step 3.** The thread drawn in a column at the module's right edge, a sheet on a phone (lean), or a popover at the anchor?
8. When the object goes (a document deleted, a board purged): threads removed 7 days after (lean), or kept for good as detached?
9. Who is told about a reply: the people who wrote earlier in the thread (lean), mentions only, or also the object's maker?
10. Editing one's own comment in the first version, shown as "edited" (lean), or no editing?
11. A comment on a locked document: allowed (lean), or not?
12. Agents: read threads through the agent routes in a later step, never write (lean); or never read either?

## Not decided

Everything above. Later, outside this plan: reactions, attachments, email, a list of every thread across modules, per-person notification settings, a popover at the anchor, agent comments, and other modules (Planner, Maps, Calendar) adopting the piece.
