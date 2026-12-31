# Vault Picture Address Plan

**Audience:** Thomas decides how a module shows a picture someone picked from the Vault, and what that may cost in
safety. server-development builds the small server half and its checks; experience-design builds the SDK call and the
host's half in `public/module-host.js`; quality-assurance reads the result as a security change; content-manager
documents it. The Documents module agent then uses it in Documents, which is its own work and not part of this plan.

**Status:** decided by Thomas, 2026-12-07: option C (the host fetches, the module gets a `blob:` address) and a link
first (decisions 1 to 3). The guest difference and the other points were taken on the planner's leans as small choices.
Steps 1 and 2 are built (status corrected 2026-12-31 by content-manager from the code on `main`; the decisions are unchanged): a file's summary carries `hasThumb` and `linked` (`server/index.js`), and `host.files.src` is in the SDK and the module host (`public/sdk/host.js`, `public/module-host.js`, `tools/check-sdk-file-src.mjs`; GitHub #1618, closed). Step 3, the documentation in api-module-sdk, is not there yet, and Documents' own Vault pick is outside this plan. GitHub #1600 ("Core: Show a picked Vault picture in
another module"), filed by the Documents module agent; Thomas "said this is likely core". The need, in the issue's words:
"A core call for any module that consumes `vault:file` ... that resolves an address an `<img>` can load for a picked
picture, for the signed-in person only, honouring who may see the file ... It should work in a page and in a sandboxed
frame, as `host.uploads.url` does." It builds on [plan-attachments-vault](plan-attachments-vault.md) (sections 4 and 5)
and [plan-vault-privacy](plan-vault-privacy.md) and changes neither. It is the core piece the "Vault pick" step of
[plan-documents-pictures](plan-documents-pictures.md) waits for.

**What was read.** `CLAUDE.md`; issue #1600 (it has no comments); the four Vault and pictures plans named above and
[plan-vault-office-files](plan-vault-office-files.md); [api-module-sdk](../api/api-module-sdk.md) ("Files", "Linking
files from your objects", "Uploaded pictures"); [architecture-modules](../architecture/architecture-modules.md) ("Run
modes", the frame); [known-issues](../known-issues.md); `public/sdk/host.js`; `public/module-host.js`;
`public/file-viewer.js`; `server/index.js` (the library routes, `moduleSpaceCtx`, `fileSight`, `resolveRef`,
`fileSummaryExtras`, the module page route); `server/auth.js` (the session cookie); `server/module-limits.js`.
Everything below is **read as code only**; nothing was run, and no browser was used.

## The problem

A module that consumes `vault:file` can pick a file (`host.files.pick`), link it (`host.files.link`), learn its facts
(`host.files.resolve`: name, group, type, size, and the state `removed`, `missing` or `hidden`) and open it in the host's
file window (`host.files.open`). It cannot draw the picture itself. Documents wants a Vault picture inside a document's
text, and the Planner's files, Places and the Whiteboard would want the same.

Copying the picture into the module's own uploads is ruled out (the issue says why): a module cannot read the Vault's
bytes today, and a copy in a module's uploads follows that module's `read` permission, so a picture shown to "Only me"
or "Chosen people" in the Vault would be shown to everyone who reads the document.

## What core has today

### The Vault's own routes

- `GET /api/modules/:id/library/:fid/content?space=` and `.../thumb?space=` (`sendLibraryFile`, `server/index.js`)
  stream a file to the signed-in person. `:id` is the Vault's own id. Every request runs `libraryAccess`
  (`moduleSpaceCtx`): signed in, not the access key, not a guest, the space exists and is open to the person, the person
  is a member (or an owner or the admin), the Vault is on there, and the person's role holds the Vault's `view`. Then the
  record must pass `fileSight` (the one visibility rule of plan-vault-privacy: the adder, owners and the admin, then
  members by `everyone`, `see_all`, or `people`). A refusal is always 404 with the same text, so a hidden file looks
  missing.
- The headers on every file sent (`libraryHeaders`): the stored type only, `nosniff`, `Cache-Control: private,
  no-store`, `Cross-Origin-Resource-Policy: same-origin`, `Referrer-Policy: no-referrer`, and `Content-Security-Policy:
  sandbox; default-src 'none'`.
- The content route takes one of twelve open streams per person (a hundred per environment), answering 429 past that;
  the thumbnail route takes none. A thumbnail exists only when the page that added the file made one (`hasThumb` in the
  Vault's own list).
- The Vault never holds SVG, HTML or anything that runs. Its pictures are JPEG, PNG, WebP and GIF, at most 25 MB, each
  checked from its bytes, and a picture over 100 million pixels is refused at the door
  ([plan-attachments-vault](plan-attachments-vault.md), section 1).

### The SDK and the host

- `host.library.url(id, { thumb, download })` and `host.library.blob(id, { thumb })` (`public/sdk/host.js`, answered by
  `library.url` and `library.blob` in `public/module-host.js`) build the address from the asking module's own id
  (`libraryUrl` uses `base`, the module's own routes). So they only work for the Vault itself, as the issue says.
- `host.library.blob` already hands a `Blob` across the frame bridge: the host page fetches with the session and the
  frame gets the bytes. That is the one precedent for a picture reaching a sandboxed frame.
- `host.uploads.url(id, ...)` (`uploads.url` in `public/module-host.js`) only builds a relative address,
  `/api/modules/<id>/uploads/<fid>?scope=...`, and hands it back. It does **not** work in a sandboxed frame today:
  [known-issues](../known-issues.md) records the Whiteboard showing "Picture not found" when an owner runs it sandboxed.
  The reason, read from the code: the frame has an opaque origin (`sandbox="allow-scripts allow-forms"` and the page
  route's own `sandbox` policy), so a request from it is cross-site and the session cookie (`SameSite=Lax`,
  `server/auth.js`) is not sent. So the issue's "as `host.uploads.url` does" is a wish, not what happens.
- The frame's own policy (the module page route in `server/index.js`) is `img-src 'self' data: blob:` and
  `connect-src 'none'`. A `blob:` address made inside the frame loads; the frame cannot `fetch` anything.
- `host.files.open` (`files.open` in `public/module-host.js`) shows how a consumer is checked today: the pointer must be
  a file of the mount's own space, and for a module other than the Vault the host first asks `POST /api/objects/resolve`
  with `from: <module id>`; the server's `consumerMayLink` refuses a module whose manifest does not consume `vault:file`
  (or `*`) or whose owner did not approve it. The file window then loads the picture in the host's page, from the Vault's
  content route, with the person's session (`public/file-viewer.js`).
- `host.files.url(name, { folder })` already exists and means something else: a file an operator placed in the
  module's own folder. The new call must not reuse that name.
- `host.on('library', ...)` tells a module approved to link Vault files when a file is added, renamed, removed, given a
  thumbnail or given a new visibility, and only tells people who could see the file before or after the change.
- `fileSummaryExtras` (`server/index.js`) gives a file's summary its icon, size, group, type, `viewable` and `missing`.
  It does not give `hasThumb`.

### Run modes

A bundled module (Documents, the Planner, Places, the Whiteboard) runs **in the page** by default, inside a shadow root
with the page's own power (`runModeOf`, architecture-modules, "Run modes"). An uploaded module runs in a **sandboxed
frame**, and an admin may switch a bundled one to the frame. So both paths are real, but the frame path is the one that is
rarely seen, which is how the Whiteboard's frame bug went unnoticed.

### What could not be checked

- Whether `'self'` in the frame's `img-src` matches the app's own address from an opaque origin (it matters only for
  option A below). Browsers have differed; it needs a real browser.
- Whether `agentGate` lets an agent's token reach the Vault's content route. `libraryAccess` lets an agent through
  (`agents: true`). Nothing in this plan changes that, and an agent has no page, so the new call gives it nothing.
- Whether Documents' Print path (a print frame) keeps a `blob:` address working. Documents' own work checks that.

## Reuse check

What core already has, and what each piece does about it (CLAUDE.md, "Reuse before building").

| Piece | Core has | Which | Why |
|---|---|---|---|
| Who may see the file | `fileSight` and the one door on the library routes; `resolveRef` for pointers | **Use it** | The rule is written once (plan-vault-privacy). The new call goes through it and adds no rule of its own. |
| Whether this module may touch Vault files | `refs.consumes: ["vault:file"]`, the owner's approval, `consumerMayLink` | **Use it** | The same gate as `host.files.pick`, `resolve` and `open`. Nothing new in the manifest. |
| The file's state (removed, missing, hidden) | `host.files.resolve` and `fileFacts` | **Use it** | The new call answers the same states, from the same resolve. |
| The bytes, streamed with the person's session | The Vault's content and thumbnail routes | **Use it** | No new route for the bytes in the recommended option. |
| Handing a picture to a sandboxed frame | `library.blob` (the host fetches; the frame gets a `Blob`) | **Extend core once** | The same move, for a pointer to another module's file instead of the Vault's own id. |
| A thumbnail when one exists | The thumbnail route; `hasThumb` in the Vault's list | **Extend core once** | The file's summary gains `hasThumb`, so the host can choose without a second request. |
| An address an `<img>` can load, for any consumer | Nothing | **Extend core once**: `host.files.src` | Documents needs it now; the Planner's files, Places and the Whiteboard would use the same call. No module has built its own yet, so there is nothing to move. |
| The Whiteboard's own "Picture not found" in a frame (`host.uploads.url`) | A relative address only | **Not in this plan** | The same fix would suit `host.uploads.url`; a separate `Core:` issue after this lands (Small choices taken). |

## Decisions

Thomas, 2026-12-07, choosing from the options offered:

1. **Option C: the host fetches the picture, the module gets a `blob:` address, in the page and in a frame alike.**
   *Reason:* one path, no new route, token or secret, nothing a person can copy that opens the picture for someone else,
   and the host keeps the stream budget.
2. **A module must link a Vault file before it can show it.** `host.files.src` answers only for a file the module links
   from one of its own objects; the file's summary gains `linked` for the asking module, and the host checks it.
   *Reason:* every picture a module shows appears in the Vault's **Where it is used** and its Remove question, and an
   approved module cannot quietly show any file the person can see through the object search.
3. **A module in a sandboxed frame can read the pixels of a picture it shows; this is accepted.** It follows from
   decision 1. The owner's approval of `vault:file` is the trust step, as it already is for finding, linking and opening
   files, and the API page carries the rule that a module never passes a Vault picture's bytes on.

## The options

The options as they were offered; decision 1 chose C.

Three real ways to get a picture to an `<img>` in a module. Each is safe against a person who may not see the file; they
differ in what can be copied out, how they fit a sandboxed frame, and what they cost.

### Option A: a signed, short-lived address

The host asks the server for an address that carries a signed token: `/api/files/picture/<token>`, the token naming the
person, the asking module, the space, the file, thumbnail or not, and an end a minute away. The new route needs no
cookie, so it loads in a sandboxed frame, provided the frame's `img-src 'self'` matches (not checked). It must be sent
with `Cross-Origin-Resource-Policy: cross-origin`, as a module's own files are.

- **Safe for:** a person who may not see the file (the route rechecks the signer's sight on every load, so a visibility
  change or a removal takes effect at once).
- **Not safe for:** a copied address. Until it ends, anyone who has it opens the picture, signed in or not, from any
  site. It can leave through a person copying it, a log, a screen shared with developer tools, or a module storing the
  string where others read it.
- **Keeps:** in a frame the picture is cross-origin, so the module cannot read its pixels (a canvas it draws on is
  tainted).
- **Costs:** a new public route, a signing key and a clock, rate limits for a route with no session, and the check that
  the frame's `'self'` matches, in Chrome, Safari and Firefox. Largest of the three.

### Option B: the Vault's own address in the page, the bytes handed over in a frame

In the page, the host answers the Vault's own content (or thumbnail) address, after the same checks as
`host.files.open`. The browser loads it with the session cookie, the server checks the person on every request, and
`no-store` keeps no copy. In a sandboxed frame, where the cookie never goes, the host fetches the bytes and hands the
frame a `Blob`, and the SDK turns it into a `blob:` address there.

- **Safe for:** a person who may not see the file, and a copied address (in the page it needs the person's own session
  and rights, and anyone else gets 404; a `blob:` address dies with the frame and opens nowhere else).
- **Costs:** two paths to build and to test. Bundled modules run in the page, so the frame path is the one rarely
  exercised, as with the Whiteboard's bug.
- **Risk:** a document with many full pictures loads them all at once. Each takes one of the person's twelve streams
  (fewer than that over HTTP/1.1, where the browser opens about six at a time, but more is possible over HTTP/2). Past
  twelve, a picture answers 429 and the `<img>` breaks, and the module cannot retry an image load it did not make.

### Option C: the host fetches, the module gets a picture held in its page, everywhere

In the page and in a frame alike, the host fetches the picture with the person's session (after the same checks) and
the SDK hands back a `blob:` address made in the module's own document. One path.

- **Safe for:** a person who may not see the file, and a copied address (a `blob:` address opens only in the document
  that made it, and dies with it).
- **Keeps the stream budget:** the host fetches at most four at a time, waits out a 429 by its `Retry-After`, and keeps a
  small cache, so a document of thirty pictures never trips the limit.
- **The one path is the everyday path,** so the frame works whenever the page works.
- **Costs:** the bytes are held in the browser while the picture is shown (a phone photo kept whole in the Vault can be 5
  to 10 MB; thumbnails are 300 KB at most). No progressive drawing of a large picture. The cache needs bounds and must be
  dropped when the file changes.

### What all three share: the module can see the pixels

In the page, any module already has the page's power and can read whatever the person can. In a sandboxed frame,
options B and C hand the module a picture from its own document, so it can draw it on a canvas and read the pixels, and
could then send them on (to its own uploads, an export, a share page). Option A avoids that, but hands the module a
bearer address instead, which it could store where others read it, and which opens for them until it ends. So in every
option the line of defence against a module that misuses a picture is the owner's approval of `vault:file`, which is
also what lets it find, link and open the files today. This plan says so plainly, and adds a rule and a narrowing
(below).

### Chosen: option C (decision 1)

The planner's lean, which Thomas chose. Option C: one path in the page and in a frame, no new route, no token, no secret,
nothing a person can copy that opens the picture for someone else, and the stream budget kept by the host. Its cost is
memory in the browser, bounded by the cache. Option B is the fallback if the memory cost turns out to matter on a phone.
Option A was not suggested: a bearer address is the only option that can leak a restricted picture to someone outside the
app.

## The security analysis

Written to option C (decision 1). Where B or A would differ, it says so.

- **Who can load it.** Only the signed-in person, through the host's own request, with their session. The server
  answers by the Vault's rules alone: signed in; not the access key; not a guest; a member of the space (or an owner or
  the admin); the Vault on in that space; the person's role holds `view`; and `fileSight` passes for that file. Every
  refusal is the same 404, so the host cannot tell hidden from gone by the bytes route; it learns the state from resolve.
- **Which module may ask.** One whose manifest consumes `vault:file` (or `*`), approved by an owner (`consumerMayLink`).
  The host asks resolve with `from: <module id>` first, exactly as `host.files.open` does; an unapproved module is
  refused with 403 "this module may not open files" and nothing is fetched.
- **Which file.** Only a file of the mount's own space (403 otherwise, as `open`), only a picture (`group` `image`;
  anything else is refused with "That file is not a picture."), and only a file the module has linked from one of its own
  objects (decision 2).
- **How long.** The address lives as long as the module's document holds it. The SDK keeps each picture at most ten
  minutes and drops it at once when it hears `library` with `removed` or `visibility` for that file, so the next draw asks
  the server again. A picture already drawn on the screen stays on the screen until the module draws again; the module
  must redraw when it hears `library` (Documents' part). That is the same as the Vault's own viewer window today.
- **After the file's visibility changes.** A person who loses sight hears the `library` event (they could see it before);
  the SDK drops the picture, and the next `src` call answers `hidden`. A person who never could see it was never given
  it. The server's `no-store` means the browser keeps no copy of its own.
- **After the file is removed.** The same, with the state `removed` (shown only to people who could see the file, as
  plan-vault-privacy decision 10 sets out once it is built; until then resolve's own rule applies), or `missing` when its
  bytes are gone.
- **Pasted elsewhere.** A `blob:` address opens only in the document that made it; in another tab, another browser or
  for another person it opens nothing. In option B the page's address needs the person's own session, so it opens only
  for someone who may see the file anyway. In option A it opens for anyone until it ends.
- **Rate and size.** At most four fetches at once per module on the page (a small choice, below), so the twelve-stream
  budget holds. A 429 is waited out by its `Retry-After`, then the call rejects with `err.status === 429` and
  `err.retryAfter`, as every host call does. The SDK's cache per module is bounded (a small choice: 300 pictures or 150 MB,
  whichever comes first; the oldest is dropped). The Vault's own limits hold: 25 MB a picture, 100 million pixels at
  most.
- **Content type and active content.** The Vault refuses SVG, HTML and anything that runs, at the door. The host checks
  the answer's type once more and refuses anything that is not JPEG, PNG, WebP or GIF, so a `blob:` address is never made
  for any other type. An `<img>` never runs script in any case. The served headers (`nosniff`, the sandbox policy,
  `no-store`, `no-referrer`) stay as they are.
- **Only me and Chosen people.** Covered by `fileSight`, which already answers both: the adder, owners, the admin, people
  with **See every file**, and listed people who are current members. Nothing in this plan reads `visibility` itself.
- **Guests.** The Vault refuses guests outright (plan-attachments-vault, section 6), so a guest's `src` answers
  `hidden`. Note for Documents: a document a guest may read shows a Vault picture to them as "Not available to you",
  which differs from Documents' decision 8 (a guest sees a document's uploaded pictures when they can read it). That is
  the Vault's rule, and this plan does not change it.
- **The access key, keyed pages, OBS views, published pages and public share pages.** No session, so no picture. A module
  must never put a Vault picture's bytes into anything other people read (a share page, an export, its own uploads, a
  chat attachment); the API page says so in one line, and Documents' own plan carries it for its export and share page.
- **Agents.** An agent has no page, so `src` gives it nothing. What an agent's token may read on the Vault's routes is
  unchanged.
- **Download permission.** `src` needs `view` only, as the Vault's own viewer window shows a picture to someone without
  `download`. The Vault already says "view-only is not copy protection" (decision 3 and section 7 of its plan).

## Permissions

Nothing new. The consuming module declares `"refs": { "consumes": ["vault:file"] }` (or `"*"`) and an owner approves it
when enabling the module, as for `host.files.pick`, `link`, `resolve` and `open`. The person needs the Vault's `view` in
the space and must be able to see the file. No new manifest field, no new Vault permission.

## The contract (decisions 1 and 2)

### The SDK call

```js
const src = await host.files.src(pointer, { thumb: true });   // a blob: address for an <img>; rejects with a sentence
img.src = src;
```

- `pointer` is a file pointer (`{ module, kind: 'file', id, scope: 'space', space }`), as `host.files.pick` answers.
- `thumb: true` asks for the small picture; when the file has none, the whole picture comes instead, without a second
  error. Without `thumb`, the whole picture.
- It resolves a `blob:` address made in the module's own document, in the page and in a frame alike.
- It rejects with `err.status` and the sentence:
  - 400 "That is not a file." for anything that is not a file pointer;
  - 403 "That file is not in this {space}." for another space's file; 403 "This {module} may not open files." for a
    module not approved for `vault:file` (the words are `host.files.open`'s); 403 "Link the file first." for a file this
    module does not link from one of its objects (decision 2);
  - 404 with `err.state` `removed`, `missing` or `hidden`, the same states and the same meaning as `host.files.resolve`;
  - 415 "That file is not a picture." for any group but `image`;
  - 429 with `err.retryAfter`, after one wait has already been tried.
- Call it every time you draw: the answer is cached, so a second call is cheap, and a cached picture is dropped when the
  file changes. Do not keep the string and set it again later; it may have been let go.
- `host.files.src` names no module, like the rest of `host.files`. The name follows the Documents agent's lean (a small
  choice, below); `host.files.url` is taken by operator files.

### The host's half (`public/module-host.js`, a handler `files.src`)

1. Check the pointer's shape and that it is a file of this mount's space (as `files.open`).
2. Ask `POST /api/objects/resolve` with `from: module.id` for that pointer (concurrent calls within one moment go in
   one batch of up to 50). A 403 is the module not approved; a state is passed on as `err.state`; a summary without
   `linked` is 403 "Link the file first." (decision 2); a group other than `image` is 415.
3. Fetch the Vault's thumbnail route when `thumb` was asked and the summary says `hasThumb`, else the content route, at
   most four at a time for this mount, with the person's session, waiting out one 429.
4. Refuse a body whose type is not one of the four picture types.
5. Hand the `Blob` to the module (in a frame by the bridge, as `library.blob` does; in the page directly).

### The SDK's half (`public/sdk/host.js`)

- `host.files.src` makes the `blob:` address with `URL.createObjectURL` in the module's own document, and keeps it in a
  cache keyed by the pointer and `thumb`: at most 300 pictures or 150 MB, ten minutes each; the oldest goes first and is
  let go (`URL.revokeObjectURL`).
- It listens for `library`: on `removed` or `visibility` for a file it holds, it drops that file at once. On `thumb` it
  drops the file's small picture.

### The server's half (`server/index.js`)

- A file's summary (`fileSummaryExtras`) gains `hasThumb: true` when the record has a thumbnail. A `hidden` answer
  still carries only `ref` and `state`.
- A file's summary for an asking module (`from`) also says `linked: true` when that module links to the file in that
  space from one of its objects (from `server/module-links.js`), and the host refuses `src` for a file that is not
  linked, with 403 "Link the file first." (decision 2).
- No new route. The content and thumbnail routes and their headers stay exactly as they are.

### What a person sees

Nothing new from core. The module draws the picture, or its own placeholder for a refusal (Documents' "Picture not
found" box, or its words for `hidden` and `removed`). The Vault's **Where it is used** lists the module's object, because
a module must link a file before it shows it (decision 2).

## Left to build, in order

| # | Step | Size | Agent | Kind |
|---|---|---|---|---|
| 1 | **Server:** `hasThumb` and `linked` in a file's summary; checks for both, including that a hidden file's answer carries neither | S | server-development | try build (Thomas names the kind) |
| 2 | **SDK and host:** `host.files.src`, the `files.src` handler, the batch of resolves, the four-at-a-time fetches and the 429 wait, the type check, the cache and its drops on `library`; a check | M | experience-design | Thomas names the kind (What is not decided) |
| 3 | **Documentation:** api-module-sdk ("Linking files from your objects" gains `src`), the one line on never passing a Vault picture's bytes on | S | content-manager | after step 2 |
| - | **Documents' Vault pick** (its linked picture form in the text, the reader, the editor, export, tidy-up, `refs.consumes`, the link on insert and the unlink on its tidy-up (decision 2), the guest note above) | | Documents module agent | **not part of this plan**; plan-documents-pictures, after step 2 |

Step 2 needs step 1 for `hasThumb` (without it, `thumb` falls back to the whole picture, which still works).

## Verify

- **Checked by a tool, step 1:** a new or extended check (`tools/check-vault-visibility.mjs` holds the matrix of viewers
  and visibilities today; the summary fields join it): `hasThumb` present only with a thumbnail; a hidden file's
  summary carries only `ref` and `state` for every viewer in the matrix; `linked` is true only for the module
  that links it, and never says anything about a hidden file.
- **Checked by a tool, step 2:** `tools/check-sdk-file-src.mjs`, the handler and the SDK half with a fake `api` and
  `fetch`: another space refused; an unapproved module refused before any fetch; `removed`, `missing` and `hidden`
  passed on as `err.state`; a file the module does not link refused before any fetch; a non-picture refused; `thumb` with and without `hasThumb`; never more than four fetches at
  once; one 429 waited out by its `Retry-After`; a body of another type refused; the cache's bounds, its ten minutes,
  and its drop on `library` `removed` and `visibility`.
- **Verified live in a browser on a local server** (no LiveKit needed): a test module (or Documents, once it has its
  part) shows a picked Vault picture in the page; the same with the module switched to a sandboxed frame by the admin's
  run mode; a member outside a Chosen people list gets `hidden`; changing the file to Only me while it is shown, then
  redrawing, shows the refusal; removing the file shows `removed`; a `blob:` address copied into another tab opens
  nothing; the four-at-a-time limit with a document of twenty pictures.
- **Cannot be verified here:** Safari and Firefox, a phone's memory with many full pictures, Print in each browser.
  Nothing here needs a real LiveKit call.

## Small choices taken (the planner's lean, written down)

Recorded on the planner's leans, 2026-12-07, after Thomas's decisions 1 to 3; none of them needs his answer to build.

- The call is `host.files.src(pointer, { thumb })`, as the Documents agent proposed; `host.files.url` is already taken.
- Pictures only (`group` `image`). Video and audio stay in the file window.
- `thumb` with no thumbnail gives the whole picture, not an error.
- At most four fetches at once per module on the page; one 429 is waited out before the call rejects.
- The cache: 300 pictures or 150 MB per module on the page, ten minutes a picture.
- No change to the Vault's routes, headers or stream limits.
- **Guests:** the Vault's rule stays. A guest who may read a document sees its Vault pictures as "Not available to
  you", since the Vault never shows a guest a file; Documents says so in its guide. This differs from Documents'
  decision 8, which covers the module's own uploaded pictures only.
- **The Whiteboard's own frame bug** (`host.uploads.url` has the same opaque-origin problem for a module's own uploads,
  known-issues): a separate `Core:` issue after this lands, not in this plan.

## What is not decided

- **The kind of build.** This is a core change to `public/sdk/` and `public/module-host.js` touching who sees what.
  Thomas names the kind when he says go; a try build gets no independent review (CLAUDE.md). Nothing else blocks the
  build.
