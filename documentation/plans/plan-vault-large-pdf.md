# Vault Large PDF Plan

**Audience:** Thomas decides. server-development builds the scan, the record and the routes; experience-design builds the viewer's words, the file's row and the button; quality-assurance reviews the scan steps as a security change; content-manager documents.

**Status:** Decided by Thomas 2026-12-31. Built: steps 2 to 8 (the reasons and words, #2181 and #2186; the limit, files inside and locked files, #2228; check again and the clock, #2235) and step 9, the documentation. Step 1, confirming that Thomas's file is the handbook, is not recorded as done, and his file has not been tried on his server. "What it is today" describes `main` before the build. Issue #2163. Thomas, 2026-12-30: "Plan the large PDF check." It began with his question "What happened to viewing PDFs?" and a file that said "This PDF can't be opened here. Download it. Vault could not check this file, so it is kept for download only."

**Related plans:** [plan-attachments-vault](plan-attachments-vault.md) (decisions 9, 16 and 18: what a PDF may hold, and what happens to one the scan can't judge) stays the contract for everything not said here. [plan-vault-office-files](plan-vault-office-files.md) proposes a `checked: false` field; see The contract, 2.

## The short version

- **Size is probably not the problem.** The scan reads a plain 64 MB PDF in under a tenth of a second.
- **The handbook the issue names is locked, not slow.** It is locked against changes but opens without a password. The scan can't read a locked file, so it gives up within 3 thousandths of a second. More time or memory would change nothing.
- **The handbook would meet two more limits after that:** it has 205 packed parts and the scan reads at most 200, and it carries a small file inside it, which today's rule refuses.
- **Not confirmed:** that Thomas's file is this handbook. The issue guessed it from the size. Step 1 settles it.
- **Evidence from Thomas, 2026-12-31:** he set `VAULT_SCAN_SECONDS` to 30 and the file still said "kept for download only" at once. That fits the measurement (locked, not slow): a longer clock changes nothing for a file the scan can't read.

So the plan does: say why a file was kept, teach the scan to read this kind of lock, let a file with another file inside open, raise the limit of 200, let an owner check a file again, and scale the clock up to 30 seconds.

## Decisions

Thomas, 2026-12-31, on the four questions. They are decided; the suggestions and options below are kept as the reasoning.

1. **A PDF locked against changes that opens without a password:** Vault reads it, runs the same check and opens it if it passes. A PDF that asks for a password stays download only. Reason: the empty password opens it for any reader, so reading it judges nothing the reader doesn't already see.
2. **A PDF with another file inside it:** it opens if nothing else is wrong. The inner file is never opened, and the viewer says it is there. This changes decisions 9 and 16 of [plan-attachments-vault](plan-attachments-vault.md), which refused embedded files.
3. **Check again:** owners and the admin may press it.
4. **More time for bigger files:** yes, now. The clock scales up to 30 seconds (option A2). The planner's lean was "not yet"; Thomas knows the cost in Risks and chose it. Step 8 is in the build.

## What it is today

Read as code on `main` at `9d6e9519`, unless a line says measured.

**The scan** (`server/pdf-scan.js`, run by `server/vault-scan-worker.js`):

- It reads the PDF's own structure from front to back, 1 MB at a time, and looks for names that make a PDF act: scripts, programs it opens, forms that send, files inside it, links to anything but the web or email.
- It skips over pictures, fonts and page contents, apart from a quick search for hidden objects. That is why size costs little.
- It unpacks one kind of part, the "object stream", where newer PDFs pack their structure. At most 200 of them, 16 MB out of one, 64 MB out of all.
- It spends its time on densely written structure and on unpacking, not on megabytes.

**The limits** (`server/vault-scan.js`):

- The clock is `VAULT_SCAN_SECONDS`, 5 by default. It is the same for every file, and starts when the check starts, not while it waits.
- The memory limit is `MEMORY_MB`, 256, fixed in the code. It covers JavaScript objects only; the buffers that hold a file's bytes are outside it and are bounded by the scan's own limits above.
- One check fewer than the machine's processors runs at once, at least one and at most four, for the whole server. Pictures, audio and video wait in the same line.
- One person may have 2 uploads running and one environment 8. A PDF may be 100 MB.

**What each answer does** (`server/index.js`, the library upload):

| The scan's answer | When | What happens |
|---|---|---|
| ok | nothing found | kept, opens in the viewer |
| `pdf-unchecked` | the file is locked; over 200 object streams or another of the scan's own limits; a part it can't unpack; a link or a length it can't follow | kept, download only (`viewable: false`) |
| `unsafe` | the clock or the memory ran out, or the worker stopped | a PDF is kept, download only; any other file is refused |
| `pdf-active` | it holds something refused | refused: "That PDF holds scripts, so it can't be added." and the like |
| `pdf-damaged` | no proper end, or no objects | refused: "That PDF is damaged or cut short." |

So a damaged PDF is refused, not kept. Only `unsafe` writes a line in the server's log; `pdf-unchecked`, the likelier answer, writes nothing. The reason is then thrown away in both cases: the record keeps only `viewable: false`.

**What a person sees** (`public/file-viewer-views.js`, `public/shared.js`):

- In the viewer: "This PDF can't be opened here. Download it." and "Vault could not check this file, so it is kept for download only. Your own PDF reader opens it." with **Download**. (The module's shown name stands where "Vault" is.)
- Someone who may not download: "This PDF can't be opened here, and your role can't download it."
- On a share link: the first sentence alone, or "This PDF can't be opened here." with "The person who shared it has not allowed downloads."
- While adding: "Added", as for any file. On the file's row and card: nothing. Decision 18 says the row shows it; that part was not built (`modules/vault/src/vault.js`).
- Nobody can ask for a second check. Removing the file and adding it again runs the same check.

## What was measured

Run on 2026-12-31 with the scan's code unchanged, in a cloud container (4 processors, 2.3 GHz, Node 22). A small server may be several times slower. "Made" files were generated for this.

| File | Size | Time in the worker | Answer |
|---|---|---|---|
| The California handbook (DL 600), from the DMV's site, 92 pages | 10.7 MB | about 30 ms, 3 of them the scan | `pdf-unchecked` |
| The 2020 handbook, 132 pages, not locked | 5.4 MB | 27 ms | refused, a file inside it |
| Made: 92 pages with pictures and fonts | 6.7 MB | 36 ms | ok |
| Made: 900 pages with pictures and fonts | 64 MB | 84 ms | ok |
| Made: 199 object streams | 10.2 MB | 58 ms | ok |
| Made: 205 object streams | 10.5 MB | 57 ms | `pdf-unchecked` |
| Made: all structure, no pictures | 104 MB | 1.15 s | ok |
| Made: strings inside strings, built to be slow | 10.5 MB | 0.78 s | ok |
| Made: the same | 104 MB | 3.2 s | `pdf-unchecked`, over the object limit |
| Made: 490,000 small number objects | 13 MB | 0.65 s | ok |

- **Memory:** the whole process peaked at about 50 MB for ordinary files, 95 MB for one that unpacks to 64 MB, and 156 MB for the worst one made.
- **Eight at once** (what one environment may send, three checks running): the slow 104 MB file finished in 10 s in all. The worst memory seen was about 440 MB for the process.
- **No made file ran out of 5 seconds or 256 MB here.** That does not prove none can, or that a slower server never does.

**Why the handbook stops**, looked at with separate tools:

1. It is locked (AES-256) with an owner's password. An empty password opens it, so any reader does. The app's own viewer code opened it here, run outside a browser, counted its 92 pages and read the words on page 10.
2. It has 205 object streams, over the 200. With the lock opened, reading all of them took 30 ms and gave 3.5 MB.
3. It holds one file inside it, `accreport.html`, an 8 KB report that Adobe Acrobat leaves behind when someone checks a PDF for accessibility. The 2020 handbook has one too. **If the scan only learned to read the lock, this handbook would go from "download only" to refused.** Question 2 is about this.
4. Nothing else in it is on the refused list; its page links are web and email links.

## The rule that does not move

**Nothing is opened that was not judged.** The app opens a PDF only when the scan read all of it to the end, within its limits, and found nothing refused. "Took too long", "too many parts" and "could not read" are never a yes. No button, role or setting opens an unjudged file. The sandboxed viewer (decision 18) stays the second guard, not a reason to skip the first. None of the options below bends this.

## Reuse check

| Piece | What core has | Use |
|---|---|---|
| Running a check with a clock and a memory limit | `createScanner` in `server/vault-scan.js` | use it, also for checking again |
| The PDF scan | `server/pdf-scan.js` | extend once: reasons, the lock, the limit |
| Opening a lock | Node's `crypto`; nothing in `server/` reads PDF locks | build in core, beside the scan. No new dependency |
| The viewer's state with an icon, words and a button | `viewState` and `downloadOnlyView`, `public/file-viewer-views.js` | use them; the shared page moves onto the same words |
| The mark on a row | `visEl` and `visMarks` in the Vault module | use them; only the Vault draws these rows |
| The menu entry and the message after | `host.menu.show`, `host.ui.toast` | use them |
| Counting requests | `server/module-limits.js` | use the `library` count |
| Who is an owner or the admin | `hasOwnerRights` in `server/index.js` | use it |

## Options

### A. More time and memory for bigger files

- **A1. Leave the clock at 5 seconds and the memory at 256 MB, and write every reason in the log.** *(suggested)* Costs nothing. If the log ever shows a real file that ran out of time, build A2. An operator can raise `VAULT_SCAN_SECONDS` today.
- **A2. Scale the clock with the size.** 5 seconds, plus a quarter of a second for each MB, never over 30. A 10 MB file gets 7.5 seconds, a 100 MB file 30. Memory stays fixed, since the scan reads 1 MB at a time and does not need more for a bigger file.
- **A3. A flat 15 or 30 seconds.** Simple, but a small file built to be slow also gets it.

The server's worst case, if every file used its whole clock and one environment sent its 8 uploads at once (worked out, not measured):

| | Three checks at once (4 processors) | One check at once (1 or 2 processors) |
|---|---|---|
| Today, 5 s | about 15 s | 40 s |
| A2, 30 s | about 90 s | 4 minutes |

Everyone's uploads on the server wait in that line, pictures too, and a second busy environment adds as much again. That is the cost of A2, and why it waits for proof that it is needed. The pages themselves stay quick: the checks run off the main thread.

### B. A better scan

- **B1. Raise the limit of 200 object streams to 5,000.** *(suggested)* The limits on bytes (16 MB from one, 64 MB from all) stay and are what protect the server. Measured with the limit raised in a copy: 1,000 streams in 0.11 s, 5,000 giving 56 MB in 0.78 s, 53 MB of memory.
- **B2. Read PDFs that are locked against changes but open without a password.** *(suggested, question 1)* The scan opens the lock with the empty password, in the worker, and judges the file as any other. The stored file is not changed. A PDF that asks for a password stays download only.
- **B3. A quick check now and a slow one later, in stages.** Not suggested. The whole scan already takes a fraction of a second, and a file whose answer changes by itself is harder to explain.

### C. Checking a file again

- **C1. Check again, for one file, by someone with the right.** *(suggested, question 3)* Needed when the scan gets better: files already kept stay download only until someone asks.
- **C2. The server checks every kept file again after an update.** Nobody has to act, but it is work on every start and files change with nobody asking.
- **C3. None.** People remove the file and add it again, which loses its links from other modules.

### D. Saying why

- **D1. One plain reason in the viewer, and a short mark on the row.** *(suggested)*
- **D2. In the viewer only.** The row stays silent, and people find out when they open the file.

## The contract

Written to Thomas's decisions above, which follow the suggestions on questions 1 to 3 and choose A2 on question 4.

### 1. Settings

| Name | Default | Change |
|---|---|---|
| `VAULT_SCAN_SECONDS` | 5 | none |
| `VAULT_SCAN_MAX_SECONDS` | 30 | new (decision 4): the ceiling. The clock is `VAULT_SCAN_SECONDS` plus 0.25 s for each MB, never over this. A value below `VAULT_SCAN_SECONDS` counts as `VAULT_SCAN_SECONDS` |
| `MEMORY_MB` | 256 | none; it stays in the code |
| `LIMITS.decodedStreams` | 200, becomes 5,000 | in the code, not a setting |

### 2. The record

One new field, `uncheckedWhy`, only beside `viewable: false`:

| `uncheckedWhy` | When |
|---|---|
| `password` | it asks for a password, or its lock is a kind the scan can't open |
| `time` | the clock ran out |
| `big` | over one of the scan's limits, or out of memory |
| `part` | a part it can't unpack or follow |
| `stopped` | the check itself failed |
| `holds` | checked again, and it holds something refused (section 4) |

- **No migration.** The product is not released. A file kept before this has no `uncheckedWhy`; it shows today's sentence until it is checked again.
- `uncheckedWhy` travels wherever `viewable: false` does: the file list, the file's summary for other modules, and a share link's file list.
- The scan answers the reason with `pdf-unchecked`; the worker's `unsafe` gets `time`, `big` or `stopped`.
- A locked file is named `password` even when the scan stopped before it reached the lock's own entry. The scan looks for that entry first, from the end of the file. That look picks the words and the key; it never makes a file pass.
- **The log:** one line for every PDF kept this way, with the reason, size and time taken, never the file's name.
- **With the Office plan:** if Thomas approves it, it should use `uncheckedWhy` instead of its own `checked: false`, so there is one field, not two.

### 3. What a person reads

The title stays "This PDF can't be opened here. Download it." "Vault" is the module's shown name.

| `uncheckedWhy` | The sentence in the viewer |
|---|---|
| `password` | "This PDF is locked with a password, so Vault could not check it." |
| `time` | "Checking this PDF took too long, so Vault stopped." |
| `big` | "This PDF has too much in it for Vault to check." |
| `part` | "Part of this PDF is damaged or made in a way Vault can't read." |
| `stopped` | "Something went wrong while Vault checked this PDF." |
| `holds` | "This PDF holds something Vault doesn't open, such as a script." |
| none | "Vault could not check this file, so it is kept for download only." (today's) |

- With download, each is followed by "Your own PDF reader opens it." and **Download**. `holds` is followed by "Download it only if you trust who added it."
- Without download, the title is today's "This PDF can't be opened here, and your role can't download it." and the reason still shows.
- **On the row and the card:** a mark with an icon and "Download only", its tooltip the reason's sentence. The words are there, not only the icon.
- **After adding:** "Added · 10.2 MB · Download only" in the list of files being added.
- **On a share link:** the title and the reason, without the module's name: "so it could not be checked", "took too long, so the check stopped", and so on. Never who added it.
- The sentences live once, in `public/file-viewer-views.js`; the shared page uses the same table.

### 4. Check again

- **Where:** **Check again** in the viewer beside **Download**, and in the file's menu, only on a file with `viewable: false` and only for someone who may use it.
- **The route:** `POST /api/modules/:id/library/:fid/check?space=`, no body. 200 `{ file }` with the new state; 403 for someone who may see the file but not check it; 404 for a file they can't see or whose bytes are gone; 409 when the file is not download only, or is being checked already; 429 with `Retry-After` when another check again is running in the environment (one at a time).
- **It is the same scan**, with the same clock and line as an upload, on the stored bytes. It never takes an answer from the page.
- **What can happen:**
  - It passes: `viewable` and `uncheckedWhy` are removed, the file opens, and "It opens now." shows.
  - It still can't be judged: `uncheckedWhy` is updated, and "Vault still can't check it." shows with the reason.
  - It holds something refused: the file stays, download only, as `holds`. It is not deleted: other modules may link to it, and removing it is a person's choice.
- While it runs the button reads "Checking" and can't be pressed.
- An agent can't use this route; it is not on the agents' list.

### 5. PDFs that are locked but open (question 1)

- The scan reads the file's one lock entry, opens it with the empty password and reads object streams and link addresses through it. The common locks are covered: RC4, AES-128 and AES-256.
- Any doubt means download only: two different lock entries, a lock kind it doesn't know, a part with its own lock, or the empty password not opening it.
- The key and the unlocked bytes stay in the worker and are never written or logged.

### 6. A PDF with a file inside (question 2)

With the suggested answer, a file inside (`/EmbeddedFiles`, `/EmbeddedFile`, `/EF`, `/AF`) no longer refuses the PDF, and the scan reads on to the end:

- If nothing else is refused, the PDF is kept and opens. The record gets `holdsFiles: true`, and **Properties** says "This PDF has files inside it. Vault doesn't open them."
- The viewer never lists, opens or saves the file inside. It draws only web links and links to a page today, and that stays.
- Still refused, as now: scripts, programs, forms that send, links to files, portfolios (`/Collection`), and film, sound and 3D parts.
- The file inside is not checked. Someone who downloads the PDF has it, as they do today with a locked one.

This changes decisions 9 and 16 of the Vault plan. Thomas decided it (decision 2).

## What changes for each role

| Role | Sees |
|---|---|
| Admin, owner | the reason, the mark on the row, and **Check again** |
| Moderator, member | the reason and the mark; no **Check again** (question 3) |
| Guest | the same, where the space lets guests see files |
| Someone with a share link | the reason; if a file passes later, it opens on the link too, also on a view-only link |
| Agent | `uncheckedWhy` in the answer to its upload; no **Check again** |

## Left to build, in order

| # | Step | Agent | Size |
|---|---|---|---|
| 1 | **Confirm Thomas's file.** It is not yet confirmed to be the handbook. Ask Thomas to upload it so we read the log line, or reproduce from the public handbook, and compare. The server's log also tells: "A library PDF could not be checked" at the time it was added means time, memory or a failed check; no such line means the scan could not read it. Files made by the check itself cover each case in `tools/check-vault.mjs`: locked but opens, locked with a password, 205 object streams, a file inside, over the clock. No government file goes in the repository | server-development | S |
| 2 | **The reasons:** `uncheckedWhy` from the scan to the record, the lists and the share link; the log line | server-development | S |
| 3 | **The words:** the viewer, the shared page, the mark on the row and card, the list of files being added, the Design System page; the Vault's version bump | experience-design | S |
| 4 | **The limit of 200 becomes 5,000** (B1) | server-development | S |
| 5 | **Files inside a PDF** (decision 2), the scan and the line in **Properties** | server-development, then experience-design | M |
| 6 | **Locked PDFs that open** (decision 1). After step 5, or the handbook is refused | server-development | M |
| 7 | **Check again** (decision 3, owners and the admin): the route, then the button and the menu entry | server-development, then experience-design | M |
| 8 | **The clock that scales** (A2, decision 4): in the build | server-development | S |
| 9 | **Documentation:** the Vault user guide, api-modules, architecture-modules, the settings reference | content-manager | S |

**Order:** steps 2 and 3 come first, so a person sees why a file was kept; they answer "why" for every file and need no decision. Steps 5 and 6 (the inner file, the lock) plus step 4 (the limit of 200) are what open the handbook, so all three must land for it to open. Steps 4 to 6 change what the scan lets through, so a security read by quality-assurance before they reach people is advised.

## Verify

- **By a tool** (`tools/check-vault.mjs`, `tools/check-vault-share.mjs`): each reason, with a file made for it; a script, a launch and a `file:` link inside a locked PDF, in a plain object and in an object stream, each still refused; two lock entries, an unknown lock and a real password, each download only; the slow files within their clock with 5,000 streams allowed; **Check again** for each outcome, by each role, on a missing file, and twice at once.
- **In a browser on a local server:** the sentences, the row's mark, both share link kinds, a phone's width.
- **Only Thomas can verify:** his own file, on his own server. A slow server's times can only be read there, from the log.
- No LiveKit call is needed.

## Risks

- **Reading locks is new security code.** A mistake could let the scan and the viewer read a file differently. The rule "any doubt means download only" and the hostile files under Verify are the guard, with the sandboxed viewer behind them.
- **Reading more finds more.** Locked files with a script were kept for download only when the scan could not see it. Once it can, a new one is refused. That is the rule working, but it will look new.
- **A longer clock slows everyone** (option A's table). Worst case, if every file used its whole 30 seconds and one environment sent 8 uploads at once: about 90 seconds in the line on 4 processors, 4 minutes on 1 or 2, with everyone's uploads, pictures too, waiting behind. Worked out, not measured. Thomas knows this and chose it (decision 4); step 2's log line will show whether it ever happens.
- **Only two real files were measured.** Other files may stop for other reasons; the log line from step 2 will show which.

## What is not decided

- Whether the viewer should hide **Print** for a PDF whose lock forbids printing. The handbook's lock forbids changes and copying, not printing. *Suggestion: not in this plan.*
- The reuse of `uncheckedWhy` by the Office files plan, which has its own questions waiting.

## Questions for Thomas

Answered 2026-12-31: 1A, 2A, 3A and 4B (see Decisions). Kept as asked.

1. **A PDF that is locked against changes but opens without a password, like the handbook?**
   A) Vault reads it, checks it, and opens it if it passes. *(suggested)*
   B) Download only, as today, but it says the PDF is locked.
2. **A PDF with another file inside it, like the handbook's leftover report?**
   A) Kept and opened if nothing else is wrong. Vault never opens the file inside, and says it is there. *(suggested; the handbook opens only with 1A and 2A)*
   B) Kept for download only, and it says why.
   C) Refused, as today. With 1A, the handbook could then not be added at all.
3. **Who may press Check again?**
   A) Owners and the admin. *(suggested)*
   B) Moderators and the person who added the file as well.
   C) Nobody; leave it out.
4. **More time for bigger files?**
   A) Not yet. Write the reasons in the log, and add it if a real file needs it. *(suggested)*
   B) Now: up to 30 seconds for the biggest files, knowing other uploads may wait longer.
