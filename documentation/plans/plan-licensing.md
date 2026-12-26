# Licensing Plan: the product licence, a locked server and a purchased key

**Audience:** Thomas decides the licensing model, what a key covers and what a locked server still does, and takes the
legal parts to a lawyer. server-development builds the key check, the lock and the routes; experience-design builds the
locked page, the key entry and the About lines; content-manager places the `LICENSE` file once its words are settled and
writes the documentation.

**Status:** draft for Thomas, 2026-12-20. Nothing here is decided beyond what earlier plans decided (listed under
"Decisions"); every choice below is a suggestion until Thomas answers the open questions. Requested in issue #72
("lock the server until a purchased key unlocks it; change the license and the About page"); Thomas decided on
2026-12-19 to schedule the planning. The issue's words: "Without a valid license, the server must not run as a working
product", "The admin enters a key and the server unlocks", and the About page should "say [the product] is a commercial
product and show the license state (licensed to..., expiry)". The issue was written under the old product name; the
product's name comes only from `PRODUCT_NAME` (`server/product-name.js`).

**Claude gives no legal advice.** This plan says what the repository shows and what to ask. The section "For the
lawyer" lists what Thomas should take to one. This plan drafts no legal text.

## What it is today

- **The product's own licence.** `package.json` says `"license": "UNLICENSED"` (done in `b08d558`). The README says
  "Proprietary: Chameleon is commercial software, not open source; all rights reserved (the license terms are coming,
  #72)". There is no `LICENSE` file. No bundled module's `module.json` has a `license` field, so no manifest claims MIT.
- **The About tab** (Manage > About, `public/admin.html`, `data-part="about"`) prints the product's name and version
  (`data-brand`, from `GET /api/branding`), a short description, "It is still in development and is not live yet", and
  "Proprietary software. All rights reserved." The issue's note that it still says MIT is out of date; so is the
  same note in [plan-rename-chameleon](plan-rename-chameleon.md) ("The licence"). The host console has no About.
- **The credits.** Manage > About lists the open-source software and open data the product uses
  (`public/credits.json`, drawn by `showCredits()` in `public/admin.js`, kept complete by `tools/check-credits.mjs`).
  `tools/check-third-party-licences.mjs` accepts only MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC and MPL-2.0 for
  vendored libraries, and fails GPL, AGPL, LGPL and source-available texts. Those are the licences that allow use in a
  closed, sold product, on their conditions (keeping the notices, and for MPL-2.0 the source of any changed MPL file).
  LiveKit's server runs as its own container from its own image (Apache-2.0) and is not part of this product's code.
- **Plans and caps.** On a host with environments (`BASE_DOMAIN` set), `server/host-registry.js` keeps each
  environment's `plan` (a catalog name and five caps: `modules`, `members`, `storageBytes`, `aiCallsPerMonth`, `calls`)
  and a `status` (`active`, `pastDue`, `suspended`). Billing is `POST /api/host/billing`, signed with `BILLING_SECRET`
  (HMAC); a lapse is 14 days `pastDue`, then the free plan's caps, and nothing is ever deleted
  ([plan-environments](plan-environments.md), phase 5). The relay from a payment provider to that webhook is #49, not
  built. A single install (no `BASE_DOMAIN`) has no registry, no plans and no caps.
- **Gates that already exist.** `agreementGate` in `server/index.js` runs ahead of every environment route: an account
  that has not agreed to the current terms gets only an open list (`AGREEMENT_OPEN`, `AGREEMENT_OPEN_FILE`: sign-in,
  sign-out, branding, the health check, the pages' scripts, fonts and icons), and everything else answers 403 or
  redirects to `/agree`. `public/environment-banner.js` draws the owner's banner for `pastDue` and `suspended` with
  `pageBanner` (`public/page-banner.js`, `.sdk-banner-wide`).
- **Exports.** An owner can download an environment (`GET /api/environment/export`); a host admin can back one up
  (`POST /api/host/environments/:slug/backup`).
- **Where the code is.** The repository `Coffee-Pub-Studio/coffee-pub-chameleon` is public, and the image is published
  to `ghcr.io/coffee-pub-studio/coffee-pub-chameleon` (`.github/workflows/image.yml`). The server is plain JavaScript
  with no build step.

## What a lock can and cannot do here

Said plainly, because it decides how much to build:

- **A lock in plain JavaScript is a fence, not a safe.** The server's source is readable in every image, and today in a
  public repository too. Anyone who wants to can delete the check in a minute. A lock keeps honest buyers honest, makes
  the terms visible, and shows who the copy was sold to. The real protection is the licence itself, which is the
  lawyer's work. Nothing in this plan should be judged by whether a determined person can get past it: they can.
- **Self-hosted means nobody can switch it off from outside** unless the server is made to phone home. The product
  promises today that "nothing about your calls is sent to anyone else" (Manage > About), and
  [plan-environments](plan-environments.md) says the self-hosted product works with no host at all.
- **The first release is hosted by Thomas** (plan-release, decision 1: "a private, invited release to named customers on
  a hosted server that Thomas runs"). On that server Thomas is the only operator, so the lock protects nothing there.
  The lock only matters once a copy is sold to run on someone else's server. Building it before then costs work on
  every check and every development server (below) for no protection.
- **It changes a rule in `CLAUDE.md`.** "A single-environment install (no `BASE_DOMAIN`) must keep behaving exactly as
  before." A server that refuses to work without a key does not. Thomas's decision on #72 overrides the rule for this one
  thing, and the rule's text should say so when the lock is built (the project manager or Thomas edits `CLAUDE.md`).
- **Development and the checks.** The local server (`npm run dev`), the throwaway servers the checks start, the try
  builds and GitHub's checks all start servers. Once the lock exists, each needs a key, or the whole suite fails on
  `main`. This is the largest hidden cost and has its own question (question 7).
- **No data is ever lost by the lock.** Whatever is chosen, a locked server never deletes or rewrites anyone's data;
  it only stops serving. That follows billing's rule ("Nothing is ever deleted by billing") and the issue's words
  ("without losing anyone's data").

## Reuse check

What core already has for each piece, and which of the three it is (`CLAUDE.md`, Reuse before building):

| Piece | What core has | Which, and why |
| --- | --- | --- |
| Checking a key's signature | Node's own `crypto.verify` with Ed25519 keys; no package needed. The billing webhook's HMAC (`BILLING_SECRET`) is the wrong kind: a buyer would have to hold the secret that signs keys. | Use Node's `crypto`. One new pure file, `server/licence.js`, so a check can run it on its own (as `server/domains.js` is for `check-host-registry`). |
| Refusing everything but an open list | `agreementGate`, `AGREEMENT_OPEN` and `AGREEMENT_OPEN_FILE` in `server/index.js` | Extend core once: lift the open-file pattern and the "is this path open" test out of `agreementGate` into one helper both gates use, rather than copying it into a second gate. Only core uses it; no module has a copy. |
| A server-wide state the host console shows | The host console's Server section (`data-part="host"` in `public/host.html`, `GET /api/host/settings`) | Use it: the licence state and the key box go there on a host. |
| The key box on a single install | Manage's Server tab | Use it, with the existing panel, fields and `ctx.say` status line. No new drawn piece. |
| The warning before and after expiry | `environment-banner.js` with `pageBanner` and `placeBanner` | Extend it: a second reason for the same banner, shown to the admin (single install) or the host admin and owners (host). |
| The page a locked server shows | The `/agree` page and its open files | Build one plain page in the same way, from the same shared pieces (`theme.css`, `system.css`, the site icon). |
| Licence state on About | The About panel, `data-brand` lines, `GET /api/branding` | Use it: add the state to an admin-only answer, not to `branding()`, which anyone can read. |
| Making and signing keys | Nothing | Build a small tool, `tools/licence-sign.mjs`, run by Thomas only, with the private key kept off the repository. Only the issuer needs it. |
| Keeping data safe while locked | `GET /api/environment/export`, `POST /api/host/environments/:slug/backup` | Use them: both stay open to the admin while locked. |

## Decisions

Only what earlier plans already decided and this plan builds on. Nothing new is decided yet.

1. **The product is proprietary, all rights reserved, with a `LICENSE` file** (plan-release, decision 13, Thomas,
   2026-11-14). The words of the `LICENSE` file are for Thomas and the lawyer (plan-release, decision 12: content-manager
   drafts legal texts for the lawyer, a named lawyer confirms in writing, Thomas signs).
2. **The first release is hosted by Thomas** for invited customers (plan-release, decision 1).
3. **Billing never deletes anything, and a lapse has a 14-day grace** before an environment drops to the free plan's
   caps ([plan-environments](plan-environments.md), phase 5).
4. **Configuration goes in environment variables, never in code** (`CLAUDE.md`, Rules).
5. **Identifiers are named by kind, never by the product** (`CLAUDE.md`, Names; [plan-kind-names](plan-kind-names.md)).
   So the variable is `LICENCE_KEY`, the file `licence.json`, the key's format marker `licence`, never the product's
   name.
6. **Spelling in code (the planner's lean, a small choice, written down here).** The repository already spells it
   "licence" in code and words (`check-third-party-licences`, "Licence text" on About), so new code names do too:
   `LICENCE_KEY`, `server/licence.js`, `/api/licence`. The file at the root stays `LICENSE`, as decision 13 names it and
   as tools expect. Thomas can change this before step 2.

## Options

### A. How a key is checked

- **a. Offline, signed.** A key is a short text: what it covers, signed with Thomas's private key (Ed25519). The
  server checks it with the public key built into the code. Costs: one small file and a signing tool. Works on a server
  with no internet, sends nothing anywhere, keeps the promise on About. Rules out: taking a key back before it expires;
  a leaked key works until it expires.
- **b. Online, a licence server.** The server asks a service Thomas runs, at start and then daily. Costs: a service to
  run and keep up forever, a privacy line in the terms, and a decision for when that service is down (a server must not
  stop because Thomas's service did). Allows revoking a key and counting installs. Rules out the "nothing is sent"
  promise for self-hosted copies.
- **c. Offline, with an optional check-in.** As (a), plus an occasional check that only reports and never locks.
  Costs the service of (b) without its benefit.
- *Lean: (a).* It matches a self-hosted product, needs no service, and with an expiry date the expiry stands in for
  revoking. A list of revoked key ids can ship inside each new image version, so a leaked key stops working on the next
  update.

### B. What a key covers

The key's signed contents. Every field is optional except the first four.

- `format: "licence"`, `formatVersion: 1`, `id` (a short random id, printed on About), `holder` (who it was sold to, as
  shown: "Licensed to ...").
- `kind`: `server` (one single install) or `host` (a host with environments).
- `environments`: on a `host` key, the most environments the registry may hold (null for no limit). On a `server` key,
  always one.
- `expires`: a date, or null for a key that never expires.
- `updatesUntil`: a date; an image built after it does not accept the key (a "perpetual with a year of updates" model).
- Not tied to a machine. A container's identity changes on every rebuild, and tying a key to one would lock out an
  honest buyer who moves servers.

Three ways to sell it, each a different use of the same fields:

- **a. A yearly key:** `expires` one year on. Simple, and expiry is the only way to take a key back.
- **b. Perpetual with updates for a period:** `expires` null, `updatesUntil` one year on. The buyer keeps the version
  they have forever; a newer image refuses the key until they renew. Needs the build date written into the image.
- **c. Both, per sale.** The fields allow either; the signing tool asks.
- *Lean: (c) in the format, and (a) as the first thing sold.* The format costs nothing extra to allow both; selling only
  yearly keys first keeps the support story simple.

### C. What happens at expiry

- **a. A grace period, then the same lock as a server with no key.** From 30 days before expiry, a warning banner. On
  expiry, a grace period with the banner in red. After the grace, the server is locked, the data stays, the admin can
  still sign in, enter a new key and download a backup.
- **b. Read-only after the grace.** Everyone can sign in and read, nobody can change anything, no calls. Kinder to
  members, but it means a read-only rule on every write route in core and in every module's storage, Chat, the live
  channel and the Vault. That is a large, risky change across the whole server, and a missed route is a hole.
- **c. Nothing locks; only updates stop.** A key that expires only stops newer images (option B.b). No lock at all once
  a version is installed.
- *Lean: (a), with a 30-day grace.* It reuses the one lock, keeps data, and avoids building read-only everywhere. 30
  days rather than billing's 14 because a self-hosted renewal is a manual purchase and a new key, not a payment retried;
  Thomas may prefer 14 to match billing (question 4).

### D. What a locked server still lets people do

- **Everyone:** the health check (`GET /healthz`), the locked page, the pages' scripts, styles, fonts and icons (the
  same open files as `agreementGate`), branding, and the credits list (the open-source notices; question 9).
- **The admin** (single install) or **a host admin** (host): sign in and out, read the licence state, enter a key,
  download a backup or an environment's export, read the server log.
- **Nobody:** calls (`POST /api/token` refused, so no LiveKit token is ever made), modules, spaces, Chat, the Vault,
  agents' tools, sign-up on the product pages, and every other route.
- **Members, owners and guests** see one plain page: "This server needs a licence key. Ask its admin." Owners on a
  host see the same; the host admin is the one who fixes it.
- *Lean: the lists above.* Exporting stays open so a lock can never hold anyone's data hostage.

### E. How the key is set

- **a. An environment variable only:** `LICENCE_KEY`. Fits "configuration goes in environment variables". The admin
  must edit the compose file and restart.
- **b. Entered on the page only**, kept in `DATA_DIR/licence.json`. Easy for a buyer; a backup restored elsewhere carries
  it.
- **c. Both: the variable wins when set**, else the page's key. The page shows which one is in use and does not let the
  page's key be changed while the variable is set (as the AI keys on the host console work today).
- *Lean: (c).* The variable for people who run servers as configuration; the page for the admin the issue describes
  ("The admin enters a key"). A key is not a secret in the usual sense (it unlocks only the product, and is signed),
  so it is kept plain, not sealed with `secrets.key`.

### F. The hosted product and billing (#49)

- **a. The licence is per server, the plan per environment.** Thomas's hosted server carries a `host` key like any
  other (one code path, no exception for "our own" server). Plans, caps and billing stay exactly as they are, per
  environment, in the registry. The licence answers "may this server run"; the plan answers "what does this
  environment get". #49 is untouched.
- **b. The hosted server needs no key** (a variable switches the lock off). Simpler for Thomas, but a variable that
  switches the lock off is a variable every buyer can set too.
- *Lean: (a).* No switch that turns the lock off may exist, or the lock is one line in a compose file.

### G. When to build the lock

- **a. Before the first release**, as plan-release's issue list has #72 (gating row 6).
- **b. Before the first self-hosted copy is sold.** The `LICENSE` file and the About page come before the first
  release; the key and the lock come when Thomas first sells a copy to run elsewhere.
- *Lean: (b).* On the first release's hosted server, the lock protects nothing and costs every check and development
  server a key. The `LICENSE` file and the About words are needed for the first customer either way.

## The contract

Written for the leans above, so the builders can see the shape. Each piece changes if Thomas answers otherwise.

### The key

- Text in two parts joined by a dot: `base64url(JSON of the contents)` `.` `base64url(Ed25519 signature of those bytes)`.
  Spaces and line breaks in a pasted key are ignored.
- The contents are those in option B. Unknown fields are ignored (a newer key on an older server still reads).
- The public key is a constant in `server/licence.js`. There is no variable to replace it.
- A list of revoked key ids is a constant beside it, added to when Thomas revokes one.

### Server (server-development)

- **`server/licence.js`**, pure: `readKey(text)` returns the contents or a reason it is refused ("not a key", "not
  signed by us", "revoked", "for a newer image", "for a host" or "for a single install"); `licenceState(contents, now,
  { hosted, environmentCount, builtAt })` returns `{ state, holder, id, kind, expires, graceEndsAt, environments }`,
  where `state` is `none`, `valid`, `expiring` (30 days or fewer left), `grace`, `locked` or `refused`.
- **Where the key is read from:** `LICENCE_KEY`, else `DATA_DIR/licence.json` (`{ key, setAt, setBy }`). On a host the
  file sits beside `host.json`, never inside an environment's folder, so an environment's export never carries it.
  Read at start and re-read when the page sets a key; the state is worked out again once an hour (the hourly sweep
  already runs for billing on a host).
- **The lock:** one gate ahead of every route, before `agreementGate`, on a single install and on a host (the console,
  the product pages and every environment). When `state` is `none`, `locked` or `refused`, only the open list in option
  D passes. Anything else: 403 `{ error, licenceRequired: true }`; a page a browser asks for is redirected to
  `/locked` (or the console's own locked view on the host's address).
- **Routes:**
  - `GET /api/licence`: the admin (single install) or a host admin. `{ state, holder, id, kind, expires,
    graceEndsAt, environments, environmentsUsed, from: "variable"|"page"|null }`. Never the key's text.
  - `PUT /api/licence` `{ key }`: the same people. 200 with the new state; 400 with the reason from `readKey`; 409
    "The key is set by `LICENCE_KEY`. Change it there." when the variable is set. Rate-limited as sign-in is.
  - `DELETE /api/licence`: removes the page's key (to move it to another server).
  - On a host these live on the console's address (`/api/host/licence`) and need a host admin.
- **The environment count:** on a host, adding an environment past the key's `environments` is refused, 409, "This
  licence covers N environments." Existing environments are never removed.
- **Logs:** setting, removing and a refused key each write one server log line, with the key's id and never its text.

### Pages (experience-design)

- **The locked page** (`/locked`): the product's name, one line ("This server needs a licence key."), and for the admin
  a **Sign in** link; once signed in, the key box. Drawn from the shared pieces, no new drawn piece.
- **The key box**: Manage > Server on a single install, the host console's Server section on a host. A text area,
  **Unlock** (or **Change key**), the state in one line, **Remove key**. When the variable is set, the line says so and
  the box is read-only.
- **About** (Manage > About): the line "Proprietary software. All rights reserved." becomes the commercial line Thomas
  chooses (question 10) and the state: "Licensed to <holder>. Valid until <date>." or "Licensed to <holder>. Does not
  expire." The key's id in small print. The admin and owners see it; members see only the commercial line. The
  sentence "It is still in development and is not live yet" is content-manager's to update at release, not this plan's.
- **The banner:** `environment-banner.js` gains the licence: from 30 days before expiry, a warning ("The licence ends on
  <date>."), and in the grace, a danger banner ("The licence has ended. This server locks on <date>; nothing is
  deleted.") with **Enter a key**. Shown to the admin, and on a host to host admins and owners.

## For the lawyer

Questions to take to a lawyer, not answers:

1. The words of the `LICENSE` file, and whether a separate end-user licence agreement is needed for a self-hosted copy
   (the draft terms of service already ask this: `documentation/legal/legal-terms-of-service.md`, "These terms may be
   wrong for that case, which may need a software licence instead").
2. Whether a public repository and a public image are compatible with "proprietary, all rights reserved", and what a
   public repository means for the licence's protection.
3. What the open-source licences in `public/credits.json` require of a sold, closed product: keeping notices, the
   Apache-2.0 `NOTICE` files, MPL-2.0's source for changed files, and whether the credits must stay readable on a locked
   server (#780 is the licence re-check already planned).
4. Whether locking a server that a customer paid for, at expiry, is allowed where the customers are, and what the
   terms must say about the grace and the data.
5. Whether a key that names a holder is personal data, and what the privacy notice must say.
6. Refunds, renewal and pricing (the draft terms leave 11.4 empty for this).

## Left to build, in order

1. **The `LICENSE` file and the About words.** Thomas and the lawyer settle the words; content-manager adds `LICENSE`
   at the root and checks the README, the wiki and the user guides for any open-source claim about the product itself;
   experience-design changes the About line. No lock. Needed before the first customer whatever else is decided.
2. **The key and the signing tool.** `server/licence.js` (pure), `tools/licence-sign.mjs` (makes a key pair once,
   signs a key from flags, never reads a private key from the repository), `tools/check-licence.mjs` with a test key
   pair injected in-process. server-development. Nothing locks yet.
3. **Reading and setting the key.** `LICENCE_KEY`, `licence.json`, the three routes on a single install and on a host,
   the log lines, the environment count on a host. server-development. Nothing locks yet; the state is only shown.
4. **The pages that show the state.** The key box, About's licence line, the banner. experience-design.
5. **Keys for development and the checks** (question 7), landed in the same change as step 6 so `main` stays green.
   server-development.
6. **The lock.** The gate, its open list (shared with `agreementGate`), `/locked`, `POST /api/token` refused. Core and
   security-sensitive: a production build gets its independent review. server-development, then experience-design
   for `/locked`.
7. **Documentation.** The admin's guide (buying, entering and moving a key), the settings reference (`LICENCE_KEY`),
   the architecture page for the gate, and the `CLAUDE.md` rule on single installs updated by Thomas or the project
   manager. content-manager.

## Verify

- Step 1: read the `LICENSE` file and About in a browser on a local server; `npm run check:docs`; a search of the
  repository for "MIT" claims about the product itself.
- Step 2: `tools/check-licence.mjs`: a good key; a changed byte; a key signed by another key; a revoked id; an expired
  key; each state at its boundary (31, 30 and 0 days left, the last day of grace, the day after); a `server` key on a
  host and the reverse; `updatesUntil` before and after the build date; unknown fields ignored.
- Step 3: on a throwaway server (`DATA_DIR=/tmp/<name>`), set, read and remove a key by the routes; the variable wins;
  a host refuses an environment past the count; the log line carries no key text.
- Step 4: in a browser on a throwaway server, each state's About line and banner, with a test key from step 2's pair.
- Step 6: with no key, every route not on the open list is refused (a check walks every route, as
  `check-route-table` does); export and backup still work; `/healthz` answers; nothing in `DATA_DIR` changes; with a
  key, nothing is refused.
- Cannot be checked here: that a real call refuses to start on a locked server and starts again once unlocked, since
  there is no LiveKit server locally. Only `POST /api/token`'s refusal can be checked; the call itself needs a real
  LiveKit and a real server.

## What is not decided

Every option above. The plan keeps the leans visible so Thomas can answer each with a letter.

## Open questions

1. **When is the lock built?** (G) *Lean: (b), before the first self-hosted copy is sold; the `LICENSE` file and About
   (step 1) before the first release.* Blocks: whether steps 2 to 7 are scheduled now.
2. **Offline signed keys or a licence server?** (A) *Lean: (a), offline, with expiry and a revoked list in each image.*
   Blocks step 2.
3. **What a key covers, and the first thing sold?** (B) *Lean: the format allows both a yearly key and perpetual with
   updates; sell yearly keys first; a `host` key carries an environment count.* Blocks step 2.
4. **At expiry: a grace then the lock, read-only, or nothing?** (C) *Lean: (a), 30 days' warning, a 30-day grace, then
   the lock; or 14 days to match billing.* Blocks step 6.
5. **What stays open while locked?** (D) *Lean: the lists in D, with export and backup open to the admin.* Blocks
   step 6.
6. **How the key is set?** (E) *Lean: (c), `LICENCE_KEY` wins, else the page.* Blocks step 3.
7. **Keys for development and the checks.** Every server the checks and `npm run dev` start would lock. Options: (a) a
   development key signed with the real key, which never expires and marks every page "Development copy", kept in the
   repository's tools for the checks and the dev command; (b) a variable that replaces the public key, which is a
   one-line way past the lock for anyone; (c) the checks inject a test key pair in-process and only `npm run dev` uses a
   development key. *Lean: (a) with (c): checks of `server/licence.js` inject a test pair; servers the checks start, and
   the dev command, use the development key. A public development key adds nothing a person could not already do by
   editing one line of the plain-JavaScript source.* Blocks step 5, and so step 6.
8. **Does Thomas's own hosted server carry a key like any other?** (F) *Lean: yes, a `host` key; no variable that
   turns the lock off.* Blocks step 3 on a host.
9. **Do the open-source credits stay readable on a locked server?** *Lean: yes, they hold nothing of anyone's, and the
   lawyer may say they must.* Ask the lawyer (For the lawyer, 3). Blocks step 6's open list.
10. **The commercial line on About.** It replaces "Proprietary software. All rights reserved." *Lean: the lawyer's
    words for the `LICENSE` file, shortened to one sentence, with "Licensed to ..." under it.* Blocks step 1's About
    change, not the `LICENSE` file.
11. **Does the repository stay public?** Not a build question, but it changes what the lock and the licence protect.
    *No lean: a business and legal choice for Thomas and the lawyer.* Blocks nothing in this plan.
