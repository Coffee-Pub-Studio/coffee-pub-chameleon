# Storage Scheme Plan: how private data is kept, read and sent

**Audience:** Thomas decides what is sealed, where the key lives, what a backup carries and what a hosted server
insists on for HTTPS. server-development builds the server half and the checks; content-manager writes the inventory
page and the operator's words; quality-assurance reads the result as a security change. No page work is needed beyond
one line in the host console (step 5).

**Status:** draft for Thomas, 2026-12-20. Thomas asked for this plan on 2026-12-19 ("schedule planning") for GitHub #36,
"Decide and document how private data is stored, retrieved and transported (encryption and storage scheme)". The issue
says: "Before any module handles sensitive data such as passwords, decide how it is stored and transported. Standing
rule so far: modules never handle secrets; anything needing a key is a server-side hook the owner configures." The
[release plan](plan-release.md) lists #36 as release work for data protection (Track 2, decision 9): "#36 gets one
written answer: what is stored as plain JSON and why." Nothing in this plan is approved or built.

## Why

Chameleon already seals some secrets and hashes others, but the rules grew one feature at a time (two-step sign-in,
the AI key, calendar addresses, booking pages, agent tokens). No one document says what is private, what protects
each piece, and which threats are left to the operator. The release needs that answer, the daily backups of decision
21 need it before they leave the machine, and the next module that wants to hold something sensitive (a passport
number, a door code) needs a rule to follow instead of inventing one.

## What was read

`CLAUDE.md`; issue #36; [plan-release](plan-release.md) (decisions 9 and 21, Track 1 "Secrets", Track 2); [plan-mfa](plan-mfa.md)
(decision on secrets at rest); [plan-google-calendar](plan-google-calendar.md) (the standing rule from #36);
[plan-vault-privacy](plan-vault-privacy.md); [architecture-environments](../architecture/architecture-environments.md)
(backup and restore); [architecture-overview](../architecture/architecture-overview.md) (the reverse proxy);
[userguide-getting-started](../userguides/userguide-getting-started.md); and the code named below. Everything under
"What it is today" was read as code only, on `main` at the time of writing; none of it was run.

## What it is today

### Earlier decisions this plan builds on (not asked again)

- **Disk encryption is the host's choice**, outside the app (release decision 21).
- **Backups:** daily, the last seven kept, one copy on another machine, **the secrets key kept apart from the backups**
  (release decision 21). Not built yet (#427).
- **Secrets are sealed at rest with a key the host keeps**, never inside an environment's own data: AES-256-GCM, a
  random nonce per value ([plan-mfa](plan-mfa.md), decisions).
- **Modules never handle secrets**; anything needing a key is a server-side hook the owner configures (#36, recorded in
  [plan-google-calendar](plan-google-calendar.md)). The one exception is the write-only `secret` module setting (#784):
  people set and clear it, nothing reads it back, and only server code uses it.
- **Data files stay `0600`**, and no secret or password hash appears in an owner's export, a log or a backup meant to be
  shared (release plan, Track 2, "Secure at rest").
- **Every hosted environment is reached over HTTPS**, with no plain-HTTP option for a hosted server in the install guide
  (release plan, Track 2, "Secure in transit").
- **A single-environment install keeps behaving exactly as before** (`CLAUDE.md`, Rules).

### Where data lives

- `DATA_DIR` (`/app/data` in the image): on a single install, `app.json` (settings, people, spaces), `chat.json`,
  `chat-private.json`, `tokens.json`, `agreements.json`, `access.json`, `modules/<id>/data/*.json` (every module's
  objects), `modules/<id>/uploads/` (pictures in modules), `modules/secrets.json`, `server-log/`, `agent-log/` and
  `secrets.key`. On a host with environments, the same per environment under `DATA_DIR/environments/<slug>/`, plus the
  host's own `host.json`.
- `VAULT_DIR` (`/app/vault`): the Vault's file bytes, per environment. No in-app backup carries it today.
- Both are Docker volumes. The image has no `USER` line, so the server runs as root inside the container.

### What protects each kind of private data

| Data | Where | How it is kept | Code |
|---|---|---|---|
| Passwords | `app.json`, `host.json` | scrypt hash, Node's default cost | `server/auth.js` `hashPassword` |
| Two-step secrets | `app.json`, `host.json` | sealed (AES-256-GCM) | `server/auth.js` `encryptSecret` |
| Recovery codes | `app.json` | hashed | `server/auth.js` |
| The AI key, module `secret` settings | `modules/secrets.json` | sealed, file `0600` | `server/module-secrets.js` |
| A host's managed AI keys | `host.json` | sealed | `server/host-registry.js` |
| Another calendar's address | `app.json` | sealed | `server/index.js` (`addExternalCalendar`) |
| Calendar feed addresses | `app.json` | SHA-256 only | `tools/check-secrets.mjs` covers it |
| Agent tokens, sign-in connection tokens | `tokens.json` | SHA-256 only | `server/tokens.js` |
| Booking page addresses | share link files | SHA-256, plus a sealed copy so the maker can copy it again | `server/share-links.js` |
| Share link passwords | share link files | scrypt hash | `server/share-links.js` |
| **Session signing secret, stream key** | `app.json` `secrets`, `host.json` `secrets.session` | **plain** | `server/store.js` `sessionSecret`, `streamKey` |
| **Personal link** (`linkToken`, a sign-in in itself) | `app.json` | **plain** | `server/store.js` |
| **Guest link** (`guestToken`) | `app.json` | **plain** | `server/store.js` |
| **The secrets key** | `DATA_DIR/secrets.key` (single), `host.json` `secrets.key` (hosted) | plain, `0600`, **inside the data folder** | `server/index.js` `secretsKeyBuf` |
| Chat, module objects, documents, comments, people's names and pictures | `DATA_DIR` | plain JSON | many |
| Vault files | `VAULT_DIR` | plain bytes, `0600`, cleaned and scanned on the way in | `server/vault-store.js` |
| Host-level service keys (GitHub app, LiveKit, billing) | environment variables or a key file | outside the data | `server/issue-app.js` (`ISSUES_GITHUB_APP_KEY_FILE`) |

### File modes

`app.json`, `chat-private.json`, `chat.json`, `tokens.json`, `agreements.json`, `access.json`, `modules/secrets.json`,
the server log and `secrets.key` are written `0600`, and so are the Vault's bytes (`receiveUpload` in `server/index.js`
opens the part file `0600`). By a rough count, about 22 `writeFileSync` calls in `server/` pass `0o600` and about 28 do
not; each store repeats the temp-file-and-rename itself. Among those that do not: every module's objects
(`server/module-data.js` `persist`), pictures in modules (`server/module-uploads.js`), and a module's shared files
folder (`PUT /api/modules/:id/files/:folder`, a write stream with no mode). With the usual umask those files are
`0644`: readable by any account on the machine that can reach the volume (a NAS's other users, another container
mounting the same share).

### Retrieval

Who may read what is already decided elsewhere and enforced in one place each: the role and module permissions, the
Vault's per-file sight ([plan-vault-privacy](plan-vault-privacy.md)), the object chokepoint (`resolveRef`), the agent
gate ([plan-agent-access](plan-agent-access.md)), the owner export's allow-lists (`server/environment-export.js`,
checked by `tools/check-environment-export.mjs`), and `tools/check-secrets.mjs` for the sign-in secrets. This plan
changes none of those rules. Modules reach data only through `host.*` in a sandboxed frame and never see a secret.

### Transport

- **Browser to server:** the reverse proxy terminates TLS (the guide uses Nginx Proxy Manager with Let's Encrypt and
  Force SSL). The app itself speaks plain HTTP on port 3000 behind it.
- **Cookies** are `httpOnly`, `SameSite=Lax`, and `Secure` only when the request came over HTTPS (`isSecure` in
  `server/auth.js` reads `X-Forwarded-Proto`). A hosted server reached over plain HTTP would set cookies without
  `Secure` and work.
- **No `Strict-Transport-Security`** header is set by the app (read as code; a proxy may add one).
- **Media:** LiveKit encrypts media on the wire (WebRTC's DTLS-SRTP). The LiveKit server itself can read the media;
  LiveKit's end-to-end option is not used.
- **Out to other services** (AI, geocoding, flights, calendars, map regions): HTTPS, with `AI_ALLOW_HTTP` as the one
  exception an operator can turn on.

### Backups and copies today

- **An owner's export** (`GET /api/environment/export`) is built from allow-lists and leaves out every sign-in secret,
  private chat and each person's own data. Safe to hand over.
- **The host's backup** (`POST /api/host/environments/:slug/backup`) is the environment's folder, unfiltered: password
  hashes, the plain session secret and stream key, plain personal and guest links, and sealed secrets. On a single
  install turned into an environment, the old `secrets.key` sits in that folder too (kept on purpose by
  `secretsToHostKey`), so a backup of that environment carries the key that opens its older sealed values.
- **The whole-server daily backup** of decision 21 is not built (#427).

## The threats, most likely first

1. **A backup copy leaks.** Decision 21 sends a copy to another machine every day. Today that copy would carry
   password hashes (open to slow guessing), plain personal and guest links (each one a way in), and the plain session
   secret (anyone holding it can make a session cookie for any person, without a password, until the secret changes).
   If it also carries the secrets key, every sealed value opens too. This is the gap that matters most.
2. **Someone else on the same machine reads the volume.** A NAS account, another container, a support person. File
   modes are the only guard; some data files are `0644`.
3. **The disk itself is taken** (a stolen or sold NAS). Left to the host's disk encryption (decision 21).
4. **Someone listens on the network.** HTTPS at the proxy covers it, if every request goes through HTTPS. A hosted server
   does not insist on it today.
5. **A module reads what it should not.** Covered by the sandbox and the standing rule; nothing new needed.
6. **The operator reads members' data.** On a hosted server, the host admin can read every environment's files. Only
   end-to-end encryption would stop that, at a large cost (below). Today the honest answer is to say so.
7. **The server itself is taken over** (code running as the app). Nothing at rest helps then; it belongs to the
   security track (release plan, Track 1) and the penetration test.

## The options

### A. How much the app encrypts at rest

- **A1. Seal only secrets, and seal every one (lean).** Keep the scheme already built (one host key, AES-256-GCM),
  and close the four plain gaps: the session secrets, the stream key, the personal links and the guest links. Personal
  and guest links follow the booking page pattern: a SHA-256 to find them, a sealed copy so an owner can copy them
  again. Everything else stays plain JSON, protected by file modes and the host's disk encryption. Cost: small (one
  stored format change in `app.json` and `host.json`, reusing `encryptSecret` and the share link code). Rules out
  nothing later.
- **A2. Seal every data file.** Every JSON file and Vault file sealed with the host key. Protects a leaked backup fully,
  but so does sealing the backup itself (option C2) at a fraction of the cost. Every read and write pays for it, a
  damaged file is much harder to recover by hand, and it duplicates what disk encryption already does (decision 21).
  Not recommended.
- **A3. End-to-end: a person's own passphrase seals their data in the browser.** The only option that keeps the
  operator out (threat 6). It breaks search, the AI assistant, sharing with other members, previews, and recovery of a
  forgotten passphrase. Not recommended for the first release; at most, later, for one narrow kind of object (a locked
  note) if Thomas wants it.

### B. Where the secrets key lives

Decision 21 says the key is kept apart from the backups. Today it is inside the data folder (`secrets.key`, or a field
of `host.json`), so a backup of the whole folder carries it.

- **B1. The backup leaves the key out.** The key stays where it is; the backup job skips `secrets.key` and writes
  `host.json` without `secrets.key`. The operator must save the key somewhere else once, or a restore on a new machine
  loses the sealed values (people set up two-step sign-in again, the AI key is entered again). Cost: small. Risk: an
  operator who never saved it.
- **B2. The key comes from outside the data folder (lean, with B1).** A new `SECRETS_KEY_FILE` (a path, as
  `ISSUES_GITHUB_APP_KEY_FILE` already works) lets the operator keep the key on another volume or as a Docker secret.
  Unset, the key is made and kept where it is today, so a single install behaves exactly as before. The backup leaves
  the key out in both cases (B1). Cost: small; one variable, one line in the guide and the compose sample.
- **B3. Leave it as it is.** Breaks decision 21 as soon as #427 is built.

### C. What a backup carries, and how it is protected

- **C1. A filtered backup.** The backup leaves out the key, and everything else stays as the folder is. With A1, what is
  left in it that opens a door is only the password hashes.
- **C2. The backup archive is sealed as a whole (lean, with C1).** The daily backup is sealed before it leaves the
  machine, with a backup key from an environment variable (`BACKUP_KEY`), kept by the operator apart from the copy. A
  leaked copy then shows nothing at all: no names, no chat, no files. Cost: medium, inside #427; plus a small command
  to open a backup by hand, and a restore that asks for the key. A public-key variant (the server can seal but not open
  its own backups) is stronger against a server that is taken over, but costs a key pair and a separate tool; not
  worth it for a first release.
- **C3. No sealing; trust where the copy is stored.** Cheapest; leaves threat 1 open.

### D. Modules that want to hold sensitive data

The issue's own trigger. A trip might want passport numbers, a booking reference or a door code.

- **D1. Keep the standing rule (lean).** Modules never hold secrets. A sensitive document goes in the Vault, which already
  has per-file sight ("Only me", chosen people). A key a module needs is a write-only `secret` setting (#784) used only by
  server code. Cost: none. If a named module later needs a sensitive field, that is its own plan.
- **D2. A sealed field in core.** A manifest marks a field of a module's object as sealed; the server seals it with the
  host key on write and opens it only for people the module's read rule allows. Protects that field in a leaked backup
  and on disk, not against the operator or a server that is taken over. With C2 built, the extra gain is small. Cost:
  medium (a manifest field, the data layer, search and the AI pool must skip it, the export rule). Only worth it when a
  module asks.
- **D3. A locked object sealed in the browser** (A3, for one kind of object). Not recommended now.

### E. Transport on a hosted server

- **E1. The app insists on HTTPS when it is hosted (lean).** With `BASE_DOMAIN` set: cookies are always `Secure`, every
  answer carries `Strict-Transport-Security`, and a request that did not come over HTTPS is refused with one plain line
  (or sent to the HTTPS address). A single install (no `BASE_DOMAIN`) keeps behaving as before. Cost: small.
- **E2. Leave it to the proxy and the guide.** Cheapest; a hosted server with a wrong proxy setting works quietly over
  plain HTTP.
- **The hop from the proxy to the app** stays plain HTTP inside the machine or the Docker network. Recommended as is,
  written down in the inventory.
- **LiveKit's end-to-end media encryption** would keep the media from the LiveKit server. Not recommended for the first
  release (it needs a key shared among people in the call, and it changes how OBS sources and recording work); recorded
  as open.

### F. One key, or a key per environment

- **F1. One host key for every environment (today; lean).** Simple, already built.
- **F2. A key per environment, itself sealed with the host key.** Lets an environment's sealed values be made unreadable
  everywhere by dropping its key (useful when an environment is deleted and old backups still exist), and moves an
  environment to another host by sealing one key again instead of every value. Cost: medium, and a stored format change.
  Its gains are small while only secrets are sealed; worth reopening if D2 or A2 is ever chosen.

## Reuse check

What core already has, and what each piece does about it (`CLAUDE.md`, "Reuse before building").

| Piece | Core has | Which | Why |
|---|---|---|---|
| Sealing a value | `encryptSecret`, `decryptSecret` in `server/auth.js`; the key from `secretsKeyBuf` | **Use it** | The same AES-256-GCM scheme seals the session secrets, the stream key and the links. No second scheme. |
| A token found by hash and copied again | `server/share-links.js` (hash plus sealed copy, booking pages) | **Extend core once** | Personal links and guest links take the same shape. If the helper is private to share links, lift the two functions into `server/auth.js` and move share links onto them. |
| Private files | Each store writes its own `0600` temp file and renames it; no shared helper | **Extend core once** | One helper (write a temp file `0600`, rename, folders `0700`) for every store; the 28 writes that miss the mode move onto it, and so do the 22 that repeat it. |
| A key from a file outside the data | `ISSUES_GITHUB_APP_KEY_FILE` in `server/issue-app.js` | **Use the pattern** | `SECRETS_KEY_FILE` reads the same way: a path, read once at start, a bad file stops the start with one line. |
| What leaves an export | The allow-lists in `server/environment-export.js` and their check | **Use it** | Already leaves out every sign-in secret. Unchanged. |
| The backup | The host's backup and restore routes | **Extend** | Leave out the key (B1) now; the sealed whole-server backup (C2) lands with #427. |
| Who sees a secret | `tools/check-secrets.mjs` | **Extend** | It gains the new cases (no plain session secret, link or key in `app.json`, `host.json` or a backup). |
| A sealed module field (D2) | The write-only `secret` setting (#784) | **Not now** | Only if Thomas chooses D2 and a module asks. |

## Decisions

None yet. Thomas decides the open questions below; his answers go here, each with its reason.

## The contract (as the leans stand; changes with Thomas's answers)

### Server

- **Private writes.** One helper in `server/` writes a data file as a `0600` temp file renamed into place, and makes
  folders `0700`. Every store under `DATA_DIR` and `VAULT_DIR` writes through it. On start, the server
  sets `0600` on existing data files it owns, as it already does for `secrets.key`.
- **Sealed sign-in secrets** (open question 3). `app.json`'s `secrets.session` and `secrets.stream`, and `host.json`'s
  `secrets.session`, are kept sealed with the secrets key and opened once at start. A person's `linkToken` becomes
  `linkHash` (SHA-256, used to find the person at `/j/<token>`) plus `linkSealed` (shown again to the person and to an
  owner, as today); a space's `guestToken` the same, as `guestHash` and `guestSealed`. Test data is reset; no migration
  (`CLAUDE.md`, Rules). A value that will not open (a restore onto another host) is made again, and the start log says
  so in one line per kind, as `secretsToHostKey` already does.
- **The key.** `SECRETS_KEY_FILE` (open question 1): a path to a file holding the 32-byte key as hex. Set, it is the
  key for the whole server, and `secrets.key` or `host.json`'s field is neither read nor written. Unset, today's place.
  A file that is missing, unreadable or not 32 bytes stops the start with one line naming the variable.
- **Backups.** The host's backup leaves out `secrets.key` and never writes the key into anything it carries. The daily
  backup of #427 is sealed as a whole with `BACKUP_KEY` (open question 2), and a restore of a sealed backup needs the
  same key. A small command opens a backup by hand.
- **Transport** (open question 5). With `BASE_DOMAIN` set: `Secure` on every cookie, `Strict-Transport-Security:
  max-age=31536000` on every answer, and a request whose `X-Forwarded-Proto` is not `https` (and that is not a local
  health check) gets `400` and the line "This server is reached over HTTPS only." Without `BASE_DOMAIN`, nothing
  changes.
- **The checks.** `tools/check-secrets.mjs` gains: no plain session secret, stream key, personal link or guest link in
  `app.json` or `host.json`; a personal link and a guest link still work and are still shown only to whom they are shown
  today; a backup carries no key; every data file the server wrote is `0600`. A new check covers the hosted HTTPS rule.

### Pages

- The host console's Server section shows one line when `SECRETS_KEY_FILE` is unset on a hosted server: "The secrets key
  is kept in the data folder. Keep a copy of it somewhere else, or set `SECRETS_KEY_FILE`." No other page changes; the
  links people copy look the same.

### Documentation (content-manager)

- A new architecture page, `architecture-storage.md`: the inventory (each file, what it holds, how it is kept, why it is
  plain where it is plain), the threats above and who covers each, and the transport path.
- The getting-started guide and the compose sample: `SECRETS_KEY_FILE`, `BACKUP_KEY`, and where to keep both.
- The privacy notice and the terms for a hosted server say plainly that the operator can read what is stored (open
  question 6). The beta NDA's line "No decision on this is recorded (#36)" is replaced by a link to the new page.

## Left to build, in order

Each step can be built and checked on its own.

1. **Private writes.** The shared helper, every store moved onto it, folder modes, the start-up fix of
   old modes, the check. server-development. Needs no decision: it carries out "data files stay `0600`" (release plan,
   Track 2).
2. **The key out of the backups.** The host's backup leaves out `secrets.key`; `SECRETS_KEY_FILE`; the console line.
   server-development (console line: experience-design). Needs open question 1.
3. **Sealed sign-in secrets.** Session secrets, stream key, personal and guest links as hash plus sealed copy, the
   shared hash-and-seal helper, the check. server-development. Needs open question 3.
4. **Hosted HTTPS.** Always-`Secure` cookies, the HSTS header, the refusal, the check. server-development. Needs open
   question 5.
5. **The sealed daily backup.** With #427, not before it: the backup sealed with `BACKUP_KEY`, the restore and the
   command that open it. server-development. Needs open question 2.
6. **The inventory and the operator's words.** `architecture-storage.md`, the guide, the compose sample, the legal
   lines. content-manager, after steps 1 to 4 land, so the page says what is built.

## Verify

- **Step 1:** checked by a tool: a throwaway server writes each kind of file (an object in a module, an upload, a
  Vault file, chat) and the check reads every mode under `DATA_DIR` and `VAULT_DIR`.
- **Step 2:** checked by a tool: a backup zip holds no file named `secrets.key` and no 64-hex value equal to the key; a
  server started with `SECRETS_KEY_FILE` reads its sealed values and writes no key file; a bad path stops the start.
- **Step 3:** checked by a tool: `app.json` and `host.json` hold no plain session secret or link; signing in with a
  personal link and entering by a guest link still work; an owner still sees both links; a backup restored onto a
  server with another key makes new ones and says so.
- **Step 4:** checked by a tool, with a forged `X-Forwarded-Proto`; a single install is checked to answer as before.
  The real proxy in front of a hosted server is verified live by Thomas, not here.
- **Step 5:** checked by a tool once #427 exists: a sealed backup shows no readable JSON, opens with the key and not
  without it, and restores.
- **Nothing here touches the call.** LiveKit is unchanged, so no real call is needed; the media path's encryption is
  described, not verified.

## Small choices taken (the planner's lean, written down)

- **Password hashing stays scrypt with Node's defaults.** Its cost is a security-track question for the penetration
  test, not a storage scheme question.
- **The proxy-to-app hop stays plain HTTP** inside the machine or the Docker network, and the inventory says so.
- **The server still runs as root in its container.** Changing the image's user is a separate hosting change; it does
  not change what file modes protect against on the host side.

## Open questions

Each with the planner's lean. Questions 1, 2, 3 and 5 block the step named; the rest block nothing.

1. **Where does the secrets key live, so a backup never carries it?** (a) Stays in the data folder, the backup leaves it
   out (B1); (b) the same, plus `SECRETS_KEY_FILE` to keep it elsewhere (B2); (c) as today. **Lean: (b).** Blocks step 2.
2. **Is the daily off-machine backup sealed, and with what?** (a) Sealed with `BACKUP_KEY`, a key the operator keeps
   apart (C2); (b) sealed with a public key, so the server cannot open its own backups; (c) not sealed (C3). **Lean:
   (a).** Blocks step 5.
3. **Are the session secrets, the stream key, personal links and guest links sealed like the other secrets?** (a) Yes,
   links as hash plus sealed copy (A1); (b) only the session secrets; (c) leave them plain and rely on the backup being
   sealed. **Lean: (a).** Blocks step 3.
4. **Does a module ever hold sensitive data such as passwords or passport numbers?** (a) No: the standing rule stays,
   sensitive files go in the Vault with per-file sight, keys are write-only settings (D1); (b) a sealed field in core
   (D2), built when a module asks; (c) a locked object sealed in the browser (D3). **Lean: (a)**, and reopen with a
   plan when a named module needs a field. Blocks nothing.
5. **Does a hosted server insist on HTTPS itself?** (a) Yes: `Secure` cookies always, HSTS, plain HTTP refused (E1); (b)
   leave it to the proxy and the guide (E2). **Lean: (a)**, hosted only. Blocks step 4.
6. **Do the hosted terms say plainly that the operator can read what is stored?** (a) Yes, in the privacy notice and
   the terms; (b) offer end-to-end encryption for some data instead (A3). **Lean: (a)**; the lawyer confirms the words
   (release plan, Track 4). Blocks nothing in the build.
7. **LiveKit's end-to-end media encryption:** (a) not for the first release; (b) plan it now. **Lean: (a).** Blocks
   nothing.
8. **One key per environment** (F2): (a) not now, one host key as today (F1); (b) build it now. **Lean: (a)**, reopen if
   question 4 goes to (b). Blocks nothing.
