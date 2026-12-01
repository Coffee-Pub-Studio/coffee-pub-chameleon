# Share Link Plan

**Audience:** Thomas decides; one question is still his (the build kind). server-development builds the link, the routes, the stored copy and the checks; experience-design builds the share sheet, the preview, the public page and the SDK call; the Itinerary module agent wires the Itinerary to them; quality-assurance reads the public routes as a security change; content-manager documents.

**Status:** agreed 2026-12-01, nothing built. Thomas answered questions 1, 2, 4 and 6 on 2026-12-01 (see "Decisions"), and changed the link's end and the defaults in a later comment on #339 the same day (2026-12-01 18:02Z). He did not answer questions 3, 5 and 7 to 14; the project manager took the planner's leans as small choices, by his rule, and they are listed under "Taken as small choices" for him to correct. The build kind is still open: nothing is built until Thomas says "go" and names it. Drafted by product-planner from GitHub #339, where Thomas's words are recorded: "extend the idea of print view so a user could share a dedicated, read-only version they could share out with a link, e.g. 'share this itinerary', and it should not require someone have an account. We will need to make it clear to the user what they are sharing and let them 'not share' specific things." The split recorded on #339: the print view and its "what is included" choices are module-lane work for the Itinerary; the public link is core and a privacy and security change, so it gets this plan first. It is not in [TODO](../TODO.md) yet.

**What was read.** #339 and its comment; #211; `CLAUDE.md`; [plan-attachments-vault](plan-attachments-vault.md) (sections 7, 11 and 12, decisions 3 and 15); [plan-vault-privacy](plan-vault-privacy.md) (decision 8); [plan-space-calendars](plan-space-calendars.md) (the published calendar); [plan-itinerary-phases-markers](plan-itinerary-phases-markers.md); [plan-core-parts](plan-core-parts.md); [plan-github-pull](plan-github-pull.md); [architecture-access](../architecture/architecture-access.md) and [architecture-overview](../architecture/architecture-overview.md) (guest links, the address a request came from, the server log); [api-modules](../api/api-modules.md) (`guards`). In code: `server/vault-share.js`, the share functions of `server/vault-store.js`, `server/guest-door.js`, `server/module-guards.js`, `public/share-sheet.js`, `public/shared.js`, `public/switch-list.js`, `host.standard` and `host.library` in `public/sdk/host.js`, `share.show` and `print.run` in `public/module-host.js`, and the Itinerary's `module.json`, `travel-lib.js` and `CONTRACT.md`.

## What it is today

- **The Itinerary has no print view and no share.** It is the `travel` module, 0.16.36. It does not call `host.standard.set`, so its title bar menu has no Share and no Print. Its `CONTRACT.md` lists "a print or share view" as not covered. The print builder's work, with its "what is included" list, is not on `main` or on any pushed branch as of 2026-12-01, so this plan could not read it. See "The one list".
- **A public, no-account link already exists, for files only.** The Vault's share link (`server/vault-share.js`, records in `server/vault-store.js`, [plan-attachments-vault](plan-attachments-vault.md) section 7) opens `/shared/<token>` with no session. It has: a 32-byte token kept only as a hash; an end of 1, 7 or 30 days; an optional password with a signed cookie; **Turn off**; a list of live links with how many times each was opened; limits per address and per link; headers that forbid indexing, framing, caching and a referrer; one answer for every link that does not open ("This link has ended."); and the rule that a link is its maker's and ends when the maker leaves or loses the permission. All of it is written for files and lives inside the Vault's code.
- **The sheet a person makes a link with exists, for files only** (`public/share-sheet.js`): name, end, password, **Make link**, **Copy**, and the list of links with **Turn off** and **Edit**.
- **A module can already offer Share and Print** (`host.standard.set({ share, print })`). Share shows the host's one dialog with an address and **Copy link**; the module must hand it an address. Print prints the module's content area in the light colours. Documents and the Whiteboard use Print. No module uses Share.
- **Some Itinerary fields are already kept from guests.** `guards.hidden` in the Itinerary's manifest names `cost`, `estimate`, `confirm` and `paidBy`; the server strips them for a guest and for the published calendar. It is a list of what to leave out, not a list of what may go out.
- **Other ways in from outside, none of which fit.** A guest link (`/guest/<token>`) and the guest door make a guest: a person in the space, counted against the guest caps, who can join the call and sees the space's name and people. The published calendar (`/feed/<token>.ics`) is one address per environment, made by owners, behind the owner's switch `settings.publishedCalendar`.
- **#211 is open:** "Core: A published view of a space, for sharing and printing". This plan covers the same ground for one module. Taken as small choice 12: this plan is its first step.

## Decisions

Thomas, 2026-12-01. Decisions 1 and 2 are from #339; 3 to 6 are his answers to open questions 1, 2, 4 and 6; his later comment on #339 (18:02Z) replaced decisions 5 and 6 with the text below and added decision 7.

1. **A person can share the itinerary as a dedicated, read-only version behind a link, and opening it needs no account.** Reason, in his words: "share this itinerary".
2. **It must be clear to the person what they are sharing, and they can choose not to share specific things:** objects, and kinds of detail such as booking references, notes, costs and people.
3. **The link serves a stored copy, and its maker updates it** (question 1, option 1A). Reason: the preview is exactly what leaves the server, which is what decision 2 asks for.
4. **Who may share: a `share` permission in Roles, off for members by default, never for guests or agents** (question 2). Reason: an owner chooses who may send the plan outside the space, with the tool that already exists for that.
5. **The person chooses when the link ends as they make it: Never, 7, 30 or 90 days, with 30 chosen at first. They can turn it off at any time** (question 4, as changed at 18:02Z). Never is allowed; this drops "never without an end". Reason: a trip can be months away, and the person stays in control because **Turn off** always works.
6. **The shared view starts with days, times, places and phases only. Booking references and confirmation codes, notes, costs and people start off.** The person turns any object or detail on or off and must see plainly what is shared (question 6, as changed at 18:02Z). Objects from other modules are not in that list, so they start off too.
7. **Print has its own defaults, but print and share use one include rule.** Print starts with booking references and people on, costs and notes off. One rule decides what is included for both, a pure model in the module (a function with no side effects). Reason: one rule cannot drift; the defaults differ because a printout stays with the group.

## Taken as small choices

Thomas did not answer these. The project manager took the planner's lean on each as a small choice, by Thomas's rule ("for a small choice take the planner's lean, write it down and say so"). Thomas can correct any of them.

- **Question 3:** no owner's switch for the whole environment; the `share` permission is enough.
- **Question 5:** a link may have a password, optional, as the Vault's does.
- **Question 7:** replaced. Places are on by default (decision 6). Whether a stay's full address counts as a place is still open for Thomas (open question 16).
- **Question 8:** objects the Itinerary points at in other modules can be shared as title and time only, off by default (as decision 6).
- **Question 9:** the public page shows "Shared by <first name>".
- **Question 10:** several links per space, each with its own choices, up to 20.
- **Question 11:** a link ends when its maker leaves the space or loses the `share` permission, and opens again if they get it back before it ends.
- **Question 12:** this plan is the first step of #211; #211 stays open for other modules.
- **Question 13:** a reader can print the shared page, with a **Print** button.
- **Question 14:** a link is reusable until it ends or is turned off, not single use.

## Reuse check

What core has for each piece, and which of the three it is: (1) use it, (2) extend core once and move the copies onto it, (3) build it in the module.

| Piece | What core has | Which | Why |
|---|---|---|---|
| The link itself: token, hash, end, **Turn off**, the maker's rule, opened count | `server/vault-share.js` and `server/vault-store.js`, for files only | 2, extend core once | A second link kind would be a second copy of security code. Lift it into one shared piece; the Vault's link moves onto it with no change a person can see. |
| Limits per address and per link, the password queue and cookie | `Window`, `TRIES`, `checkPassword`, `cookieMac` in `server/vault-share.js` | 2, the same lift | The limits must count across both kinds of link, or a stranger gets twice the tries. |
| The public page's headers and the "has ended" answer | `PAGE_HEADERS`, `PAGE_CSP`, `API_HEADERS`, `missed()` in `server/vault-share.js` | 1, use as they are | They already forbid indexing, framing, caching and outside sources. |
| The public address | `/shared/<token>`, `/api/shared/<token>`, `public/shared.html` and `shared.js`; anything else under `/api/shared` answers as ended | 2, extend | One address for every share. The answer gains a `kind`, and the page draws files or a page. A new prefix would be a second public door to guard. |
| The sheet: name, end, password, **Make link**, **Copy**, the list of links | `public/share-sheet.js` | 2, extend | Those parts are the same. The files part stays the Vault's; the "what is included" part is new. |
| The "what is included" switches, as drawn | `.sdk-switch` and `public/switch-list.js` (a list of module switches) | 2, extend | The switch look exists; a list of switches with a label and a note, in groups, is drawn once in the SDK so print and share use one piece. |
| The "what is included" list, its content | Nothing in core. The print builder is making the Itinerary's in `modules/travel`. | 3 for the content, 2 for the shape | What an Itinerary holds is only the Itinerary's to say. The shape of the list is core, because Documents, Budget and the Whiteboard will want the same sheet. |
| Share in the title bar menu | `host.standard.set({ share })` | 1, use it | The entry, its word and its icon exist. Its dialog only copies an address, so the sheet above opens from it. |
| Print | `host.standard.set({ print })`, `.sdk-printing` in `public/sdk/system.css` | 1, use it | The public page uses the same print rules, so a reader can print it. |
| Who may share | Module permissions and the Roles grid; the Vault's `share` permission; `shareMakerCan` in `server/index.js` | 1 for permissions, 2 for `shareMakerCan` | A `share` permission on the module is the existing way. `shareMakerCan` is written for a library module and is widened to any module. |
| Fields a person may not see | `guards.hidden` (`server/module-guards.js`) | 1, as a floor | A detail the sharer cannot see is never offered to them to share. |
| Making and hashing a token | `newFeedToken` and `feedHash` in `server/index.js` (calendar addresses), and the Vault's own | 2, the same lift | Two copies exist today. The shared piece becomes the one place; moving the calendar addresses onto it is a small later step, filed as a `Core:` issue, not part of this plan. |
| Activity and logs | `noteActivity`, the server log (`server/server-log.js`) | 1, use them | "made a share link" and "turned off a share link" are already noted for the Vault. |
| Guest links and the guest door | `server/guest-door.js`, `/guest/<token>` | Not used | A guest is a person in the space who sees its name and people and can join the call. A reader of a shared page must be nobody in the space. |
| Server parts | [plan-core-parts](plan-core-parts.md) is a draft; `server/parts/` does not exist | Follow its shape | The new code is one `mount...(app, deps)` file, as `mountVaultShares` is, so it becomes a part later without a rewrite. |

## Where this meets earlier decisions

- **[plan-attachments-vault](plan-attachments-vault.md), decision 15:** a file link ends after 1, 7 or 30 days, never without an end. A page link may also never end (decision 5). The shared link piece takes the choice of ends from each kind of link, so a link with no end is allowed only for page links; the Vault's stay as they are.
- **The same plan, decision 3:** file links are made by an owner or a moderator. A page link is made by anyone given the module's `share` permission (decision 4). The Vault's rule does not change.
- **The same plan, section 12:** "the only way in from outside is a share link" for files. This plan keeps that: no file, file name or file count is ever in a shared page.
- **The same plan, section 11:** a Journal's "own public page" was left to be "planned with #40 and #211". This plan builds that public page mechanism; the Journal can use it later.
- **[plan-vault-privacy](plan-vault-privacy.md), decision 8:** a link holds only what its maker can see, checked on every open. This plan keeps the maker's rule for the link. With a stored copy (decision 3) the content is fixed when made, which is a different guarantee.
- **The strict page policy** (`PAGE_CSP`): no outside sources and no inline script. So the public page cannot show a map, weather from a service, or a module's own code. It draws text.

## Options

Kept as the record of what was weighed. Option 1 is decided (decision 3); options 3 and 4 were taken as small choices (questions 14 and 10). Options 2 and 5 had no question of their own; the contract below is written for their leans, and they are Thomas's to correct.

### 1. What the link serves: a stored copy, or the live itinerary

- **A. A stored copy.** When the person presses **Make link**, the server keeps the exact page they previewed. Later changes to the itinerary do not appear until the maker presses **Update the shared copy**, which shows the preview again. Costs: a reader can see an out-of-date plan; the page says "As of 3 December". Rules out: family following changes as they happen.
- **B. Live.** Each open reads the itinerary as it is now and applies the maker's choices. Costs: a note someone adds tomorrow goes out without the maker seeing it, so "clear what they are sharing" holds only for kinds of detail, not for content. The server must build the page itself, so the Itinerary's ordering and layout rules are written a second time on the server.
- **C. A stored copy that updates itself** on every change by anyone. The same privacy cost as B, and the same second copy of the rules.
- **Lean: A.** It is the only one where the preview is exactly what leaves the server, which is what decision 2 asks for.

### 2. Who builds the page, and what the allow-list is

- **A. The module builds a plain document; core checks, keeps and draws it.** The Itinerary turns its objects and the person's choices into a small document: a title, sections (days), rows (objects) and labelled lines of text, each line tagged with the kind of detail it is. Core accepts only that shape: text, no HTML, no addresses to fetch, no file, bounded sizes. The allow-list is the document's shape plus the module's list of kinds of detail. No stored object is ever sent out, whole or in part. Costs: core trusts the module to tag a line truthfully; the preview is the guard, because the person sees every line. Fits option 1A only.
- **B. The manifest names the fields that may leave; the server reads the stored objects and sends only those.** The server enforces the field names itself. Costs: the public page then needs the Itinerary's drawing rules, either as module code on a public page (which the page policy forbids for good reason) or rewritten in core; pointers to other modules' objects need their own rule.
- **Lean: A.** One builder serves print and share, core gains one drawing piece any module can use, and no module code runs on a public page.

### 3. Single use or reusable

- **A. Reusable until it ends or is turned off.** The Vault's rule.
- **B. Single use.** Costs: a link sent to a family group opens once; a chat app that fetches the address for a preview uses it up.
- **Lean: A,** with an optional password for a link that needs more care.

### 4. One link per space, or several

- **A. Several live links per space, each with its own name and choices** ("Family", "The dog sitter"), up to a cap (lean: 20).
- **B. One link per space.** Simpler, but changing the choices for one reader changes them for all.
- **Lean: A.** The Itinerary holds one trip per space, so "per space or per trip" is the same thing today.

### 5. Where the "what is included" list lives

See "The one list" below.

- **A. The module holds the list's content and hands it to a core sheet;** print and share both open that sheet.
- **B. Each of print and share keeps its own list.** Costs: two lists drift, and a person learns two screens.
- **Lean: A.**

## The one list

Print and the share link use one list of what is included. The Itinerary's print builder is making it now. This plan asks that it has this shape, so the same list can drive both; the builder and this plan are reconciled once the print work is pushed.

- **Kinds of detail,** each with an id, a plain label, a one-line note and a default. For the Itinerary, most to least open (share defaults: decision 6; print defaults: decision 7):

| Kind of detail | What it holds | Print default | Share default |
|---|---|---|---|
| The plan | Days, times, titles, kinds, places (place names, journeys' from and to), phase names | on | on |
| Addresses | `address`; the note says it shows where the group sleeps | on | not decided (open question 16) |
| Notes | `notes` | off | off |
| Booking references and confirmation codes | `confirm` | on | off |
| Costs | `cost`, `estimate` | off | off |
| People | who each object is for (`owners`), who paid (`paidBy`) | on | off |
| From other modules | Calendar events, tasks and polls the Itinerary points at: title and time only | on | off |

- **Single objects.** Any object can be left out by itself, whatever its kind. The preview has a switch on each row; the count is said in plain words ("3 things left out").
- **Never in a shared page, with no switch:** files, file names and counts; who added or changed an object (`by`); people's logins, keys and addresses; suggestions and the Decisions view; done, pinned and other working marks; the space's name unless it is the plan's own title; other spaces; chat; weather and maps.
- **A detail the sharer cannot see** (the `guards.hidden` fields for a guest) is not offered.
- **The module's side:** one function, `build({ included, leftOut })`, a pure model (decision 7), answers the document. Print draws that document; share sends it. If the print view instead prints the module's live page, the two cannot share a list, and that is a conflict to settle with the Itinerary agent before step 5.

## The contract

Written for decisions 3 to 6 and the small choices above.

### What a person sees

- **Sharing.** Title bar menu, **Share**. A sheet opens over the page with two halves. On the left, "What is included": the kinds of detail as switches, each with its note. On the right, the preview: the page exactly as a reader will see it, drawn from the same document. Turning a switch off removes those lines from the preview at once. Each row in the preview has its own "Leave out". Above the preview, one plain sentence that is always true, such as: "Anyone with the link can read this. It shows 7 days and 23 things. It leaves out notes, booking references, costs, people and 3 things."
- **Then:** a name for the link, when it ends (Never, 7, 30 or 90 days, 30 chosen at first), an optional password, **Make link**. The address is shown once with **Copy**. Under it: "This is a copy as of today. Changes to the itinerary do not appear until you update it."
- **The list of links** (from the same sheet): each link's name, who made it, when it was made and last updated, when it ends, whether it has a password, how many times it was opened, and what it leaves out in words. **Update the shared copy** (its maker; shows the preview again; the address stays the same), **Turn off** (its maker, an owner, a moderator of the space).
- **A reader** opens `/shared/<token>` and sees the plan's title, "Shared by <first name> · As of 3 December · Ends 2 January" (no end date for a link that never ends), and the days. No space name, no people unless included, no sign-in prompt, no other link. The page prints cleanly. An ended, turned off, unknown or wrong link all read "This link has ended."

### Server half

- **The shared piece** (lifted from `server/vault-share.js` and `server/vault-store.js`): making a token and its hash, finding a link by token in constant time, the end, **Turn off**, the opened count, the limits, the password queue and cookie, the headers, the "has ended" answer. The Vault's routes, answers and sentences do not change.
- **Manifest:** a module that may share a page says so, `"share": { "page": true }`, and declares a permission named `share`. The Itinerary's manifest gains both. A module without it gets 404 on the routes below.
- **Signed in** (`:id` the module, `?space=` the space; each needs the module's `share` permission; never a guest pass, the access key or an agent):
  - `GET /api/modules/:id/shared-pages?space=`: 200 `{ links: [link] }`. `link`: `{ id, name, by, at, updated, ends, hasPassword, opened, included, leftOutCount, canTurnOff }`.
  - `POST /api/modules/:id/shared-pages?space=` with `{ name, days, password?, included, leftOut, document }`: 201 `{ link, token, url: "/shared/<token>" }`, the token only here, once. `days` is 7, 30, 90 or `null` for Never (decision 5); 30 when absent; `ends` is then `null`. 400 with one plain sentence for a document that is not the shape; 403 without `share`; 413 over the size limit (lean: 256 KB); 429 past the cap of live links.
  - `PUT /api/modules/:id/shared-pages/:lid?space=` with `{ included, leftOut, document, name? }`: its maker only; 200 `{ link }`.
  - `DELETE /api/modules/:id/shared-pages/:lid?space=`: its maker, an owner or a moderator of the space; 200 `{ ok: true }`.
- **The document, as the server accepts it:** `{ title, when?, sections: [{ heading, note?, rows: [{ id, time?, icon?, title, lines: [{ kind, label?, text }] }] }] }`. Text only, each field with a length limit; `icon` an icon name; `kind` one of the ids in `included`. The server drops any line whose kind is off and any row in `leftOut`, so a module mistake cannot send what the person switched off. Anything else in the body is refused, not ignored.
- **Stored** with the module's space data: `{ id, name, by, at, updated, ends, tokenHash, passwordHash?, opened, included, leftOut, document }`. Left out of an owner's export, as the Vault's links are; erased with the space; deleted when the module is turned off or uninstalled.
- **Public** (no session; a session cookie that comes along is never read; on a hosted install only on the environment's own host):
  - `GET /shared/<token>`: the same page for every token.
  - `GET /api/shared/<token>`: for a page link 200 `{ kind: "page", name, by: <first name>, made, ends, document }`; a files link gains `kind: "files"` and is otherwise as today. 401 needs its password; 404 "This link has ended."; 429.
  - `POST /api/shared/<token>/unlock`: as today.
- **A link is its maker's:** it stops opening when the maker is gone, out of the space, or no longer has `share` in that module there, and opens again if they get it back before it ends.

### Abuse and privacy

- **Limits:** the Vault's, counted across both kinds of link: a hundred misses per address in fifteen minutes; five wrong passwords per link and address, thirty per link, twenty per address; the per-environment unlocks a minute. A link that opens is never held up by other people's misses. Making links: the cap per space.
- **No indexing and no previews:** `X-Robots-Tag: noindex, nofollow`, `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer`, no framing, and no page title or description that names the trip before the page's own script has the answer, so a chat app's link preview shows nothing of the plan.
- **No account oracle:** every link that does not open gets the same answer and the same page. No answer holds a login, a person's key or an address. The maker shows as a first name only (small choice 9). The public routes never read a session, so they answer the same for a member and a stranger.
- **Logs:** the token is never written to a log; the server log names the link by its id. The record keeps how many times it was opened and nothing about who or from where. Making, updating and turning off are in the space's activity with the person's name.
- **Deployment:** the per-address limits read `req.ip`, so `TRUST_PROXY_HOPS` must be right, as for the Vault's links.

### Pages half

- **One drawing piece for the document** (in `public/sdk/`, used by the sheet's preview, the public page and print), from the theme tokens, in the light colours when printed.
- **The sheet** grows from `public/share-sheet.js`: the included list, the preview, the plain sentence, then the parts it already has.
- **The SDK:** `host.share.page({ title, list, build })`: `list` the kinds of detail, `build({ included, leftOut })` the module's function that answers the document. The host draws the sheet in the page's own document, so **Copy** works. `host.share.links()` opens the list. The module hears `sharechanged`.
- **The public page:** `public/shared.js` draws `kind: "page"` with the drawing piece and offers **Print**.
- **The Itinerary:** `host.standard.set({ share, print })`, both through its one builder; a patch version bump.

## Left to build, in order

Thomas names the build kind (open question 15). Each step can be built and checked by itself.

1. **The shared link piece** (server-development; core, security). Lift the link mechanics out of the Vault's files; the Vault uses it; nothing a person sees changes.
2. **Page links on the server** (server-development; core, security). The manifest's `share`, the Itinerary's `share` permission, the routes, the document check, the stored copy, the public answer's `kind`, erase, export and module-off rules, and a new check.
3. **The drawing piece and the public page** (experience-design; core).
4. **The sheet, the preview and the SDK call** (experience-design; core).
5. **The Itinerary** (the Itinerary module agent; module lane). Share and Print through the one builder and the one list. Needs the print work landed.
6. **Review and documentation** (quality-assurance reads steps 1 to 4 as a security change; content-manager: [api-modules](../api/api-modules.md), [api-module-sdk](../api/api-module-sdk.md), [architecture-access](../architecture/architecture-access.md), the Planner's user guide, the CHANGELOG, this plan's status).

## Verify

- **Step 1, checked by a tool:** `tools/check-vault-share.mjs` and `check-vault-visibility` pass unchanged.
- **Step 2, checked by a tool** (a new `tools/check-share-page.mjs`): a link opens with no session and with a stranger's session alike; unknown, ended, turned off and wrong tokens give the same answer; a line whose kind is off and a left-out row are not in the answer even when the module sent them; HTML, a file and an unknown field are refused; the token is not in the stored record or the log; a link made with Never opens until it is turned off, and Never is refused for a files link; the limits answer 429; the link stops when its maker loses `share`; a guest, the access key and an agent cannot make one; the space's erase and the module turned off remove it.
- **Steps 3 to 5, by looking** in a dev browser at desktop width, 390 px and 320 px, light and dark: the preview and the public page show the same lines; each switch removes its lines; the plain sentence matches; **Update the shared copy** keeps the address; print preview of the public page.
- **Not checked here:** a hosted install's own-host rule behind a real proxy with `TRUST_PROXY_HOPS`; what a real chat app's link preview fetches. A real screen reader run is not done here.
- **Not checkable without a real LiveKit call:** nothing in this plan touches a call.

## Open questions

Questions 1, 2, 4 and 6 are decisions 3 to 6. Questions 3, 5 and 7 to 14 are under "Taken as small choices". Two are still Thomas's:

15. **The build kind** for steps 1 to 4, which change public routes. Thomas has not named it. Nothing is built until he says "go" and names the kind. **Blocks** every step.

16. **A stay's full address.** Places are shared by default (decision 6). Does a stay's full street address count as a place, and so start on, or is it a detail that starts off? The Addresses switch's note says it shows where the group sleeps either way. **Blocks** step 5 only.

Not for Thomas, to settle between agents: the list's exact shape with the Itinerary's print builder once that work is pushed; where the link records are kept on disk; the document's length limits.
