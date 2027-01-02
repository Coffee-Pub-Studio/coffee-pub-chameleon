# Legal Texts at Sign-up Plan

**Audience:** Thomas, who decides where each legal text appears and what is kept. server-development builds the server
half (the texts, the records, the admin's list); experience-design builds the pages (the agreement page, the reading
page, Profile, Manage); quality-assurance reads the agreement gate again after any change to it (it is security-sensitive);
content-manager documents once a step lands. The texts themselves are not this plan's work: they belong to a lawyer.

**Status:** Draft, 2026-12-02. Thomas has decided three of the questions (decisions 1 to 3 below: the privacy notice is
agreed together with the terms, the beta NDA stays for the whole server, a changed text asks everyone again at once); the
rest are open for him (the questions at the end). Nothing goes live before counsel's review and
Thomas's sign-off. It comes from the request to
plan where the three legal drafts in [`documentation/legal/`](../legal/) appear: at sign-up, in a person's Profile or
Settings, what is stored, what happens when a text changes, guests, agents and the admin's view. Facts are marked
**(code)**, read on `origin/main` at `0479ba05`, or **(docs)**. Nothing was run.

**Progress, read from the code on 2027-01-02:** built are the third text, `PRIVACY_FILE` (titled **Privacy**; decision
1), the texts shown formatted and one at a time (#2348), reading them again from **Legal** in the profile menu and the
three rows on Connections (#2361). The rest of this plan was not checked against the code; "What it is today" describes
the code before these.

**The drafts are not legal advice.** `legal-terms-of-service.md`, `legal-privacy-notice.md` and `legal-beta-nda.md` are
first drafts by an assistant that is not a lawyer, with many `[Counsel: ...]` gaps. They need a lawyer's review before any
use, as [plan-release](plan-release.md) decision 12 already says (Thomas signs after a named lawyer confirms in writing).
This plan decides where texts go and what the product keeps, not what the texts say, and nothing in it says a way of
asking or recording is legally enough. Every such point is a question for counsel and is marked so.

## What it is today

The product already has an agreement step. It was built for the terms and the beta NDA ([plan-access-bundle](plan-access-bundle.md),
step 1; [architecture-access](../architecture/architecture-access.md), "Agreements"). This plan builds on it and does not
start over.

- **The texts.** `TERMS_FILE` and `NDA_FILE` name two text files on the server, one pair for every environment on it, read
  once at start, UTF-8, at most 256 KB. A text's version is the first 16 hex characters of its SHA-256, so any change, even
  a typo, is a new version. With neither set nobody is asked. A file that is set and cannot be used stops the start
  **(code, `server/agreements.js`)**. There is no privacy notice slot.
- **Sign-up.** `/register` and `/invite/<token>` make an account and send the person to `/`; a personal link (`/j/<token>`)
  signs in. The account exists before anything is agreed **(code, `public/register.js`)**.
- **The gate.** `agreementGate` in `server/index.js` refuses every route except a short list (the agreement routes, sign-in,
  sign-out, branding, `/healthz`, the guest door) with 403 `{ agreementRequired: true }`, and sends a page request to
  `/agree?next=<where it was going>`. A page that is already open and meets the 403 goes to `/agree` too
  (`public/agreement-redirect.js`; `api()` in `public/brand.js`) **(code)**. Raw `fetch()` calls in about 47 places do not
  follow it yet (known-issues, #684).
- **The agreement page.** `/agree` (`public/login-step.js`) reads `GET /api/agreements` (public; it answers every text,
  `required` true only for someone who still has to agree), shows each text, asks the person to type a first and last name
  (the page checks two words) and presses **Agree**, which sends only `{ versions }` to `POST /api/agreements/accept`
  **(code)**. The typed name is checked on the page and is not sent, so it is not kept for an account **(code; the
  draft notes for counsel say they did not check this)**.
- **What is drawn.** The agreement page and the guest form (`public/space.js`, `showGuestDocs`) split a text on blank lines
  and draw each part as plain text, never as markup, because the safe Markdown reader (`markdown()` in `public/sdk/host.js`)
  is in a file the gate keeps closed until the person has agreed **(code)**. The drafts' Part A is written in headings,
  bold, bullets and links ("so it fits the safe reader"), so on this page it would show `##`, `**` and `-` as typed. Both
  pages draw a text by their own copy of the same few lines.
- **Records.** An account keeps `agreed: [{ doc, version, at }]` in the environment's `app.json` (`Store#recordAgreement`;
  at most 200, older ones first to go). A guest keeps `{ guest, name, doc, version, at }` in the environment's
  `agreements.json`, added to only, up to 100,000 **(code)**. The record holds the version's hash, not the text: when a
  file is replaced, the text an old record points at is gone from the server.
- **When a text changes.** Every account is sent to `/agree` on its next request, open pages included; every guest session
  ends because its versions no longer match **(code)**.
- **Guests.** A guest link (`POST /api/guest-join`) and the guest door (`POST /api/guest-door`) both refuse without the
  current versions and a typed name, and record them **(code)**.
- **Agents.** `agreementExempt` lets an agent and the host admin's stand-in past. Thomas decided on 2026-11-16 that agents
  stay exempt for the private invited release, to be revisited, and [plan-agent-access](plan-agent-access.md) (the open
  question on the agreement gate) already sketches the other way: refuse an agent while the person who made its token has
  not agreed to the current text **(docs, code)**.
- **Reading again.** Nothing. The Profile page (`public/profile.html`, tabs Profile, Conference, the spaces tab,
  Calendars) has no place for the texts, the sign-in page links to none, and a person who has agreed cannot see what they
  agreed to **(code)**.
- **The admin's view.** None. Nobody in Manage or the host console can see who has agreed to what; the records are in
  `app.json` and `agreements.json` only **(code)**.

## Reuse check

What core already has for each piece, and which case it is: (1) use it, (2) extend core once and move copies onto it,
(3) build it in the module.

| Piece | What core has | Case | Why |
|---|---|---|---|
| Asking before use, the gate, the records for accounts and guests | `server/agreements.js`, `agreementGate`, `Store#recordAgreement`, `GuestAgreements` | 1 | Built and used; this plan changes only what it asks and keeps. |
| The agreement page | `/agree`, `public/login-step.js`, `public/agreement-redirect.js` | 1, with 2 for the drawing | The page stays; its text drawer changes (next row). |
| Drawing a text with headings, bold, bullets and links | The safe reader `markdown()` (`public/sdk/host.js`, also `window.hostText`), and two copies of a plain-paragraph drawer (`login-step.js`, `space.js`) | 2 | The reader must be usable by the agreement page and the guest form before anyone has agreed, so it moves to a small file the gate leaves open; both pages' copies move onto it. |
| Reading a text again from Profile | `GET /api/agreements` (public), the Profile page's panels, `confirmDialog` (`public/confirm.js`) and the shared overlay pieces | 1 | One new panel on the Profile tab. The builder confirms which dialog piece suits a long scrolling text. |
| A page anyone can read, signed in or not | The gate's open list, `GET /api/agreements` | 2 | A small public reading page and its routes, so the drafts' links (`[PRIVACY URL]`, `[TERMS URL]`) have an address, and a visitor can read before signing up. |
| The privacy notice | Nothing | 2 | Decision 1: a third text in the same list as the terms and the NDA (`DOCS` in `server/agreements.js`), so the existing gate, page, records and guest routes carry it with no new mechanism. |
| Who is asked the NDA | `NDA_FILE`, a server-wide variable | 1 | Decision 2: as it is; nothing to build. |
| The admin's view | Manage's Users list, the host console's environment card, the owner's export | 2 | A mark on each person, counts, and a download of the records, for owners and the admin. |
| Keeping the exact text a person agreed to | Nothing | 2 | A copy of each version written once at start (option 4). |
| The agent's gate | `agreementExempt`, [plan-agent-access](plan-agent-access.md) | 1 | Whatever Thomas decides (option 6, open) is a few lines in the gate. |

## Where each text appears

On Thomas's decisions 1 to 3, and the planner's leans for what is still open.

| Who | Terms of service | Privacy notice | Beta NDA |
|---|---|---|---|
| **A person with an account, first time** (after `/register`, an invite or a personal link) | Shown on `/agree`; agrees by typing first and last name and **Agree**. | Shown on the same page, under the terms; one **Agree** covers both (decision 1). | Shown and agreed in the same step, where the server asks for it (the whole server, decision 2). |
| **The same person, a text has changed** | `/agree` again, with a line saying which text changed, for every account at once (decision 3). | The same: a change to it asks everyone again. | As the terms. |
| **A person who wants to read them again** | Profile, a **Terms and notices** panel: each text with the version agreed and the date, and **Read**. | Same panel, with the version agreed and the date. | Same panel, only where the server asks for it. |
| **A visitor, before an account** | The public reading page, linked from the sign-in and sign-up pages. | Same page. | Not shown (it is for people already let in). |
| **A guest by link or at the door** | On the guest form with a name field, as today. | On that form, agreed with the terms by the same typed name. | Where the server asks for it, as today. |
| **An agent** | Not asked (option 6). | Not asked (option 6, open). | Not asked. |

## Options

### 1. The privacy notice: shown, or agreed to (decided: B)

Thomas's earlier words were to accept the terms and see the privacy notice. Whether a notice must be agreed to is for
counsel; he chose B on 2026-12-02 (decision 1).

- **A. Shown, never agreed to.** *Not chosen.* A third text read at start and shown, with no agreement; a change to it
  would ask nobody again. *Costs:* the product keeps no record that a person was shown a version.
- **B. A third text agreed to with the others (chosen).** One **Agree** covers all of them; a change to the notice asks
  everyone again and every person's record names its version. *Costs:* a fix to the notice, even a typo, stops every
  session until people agree (see decision 3). *Gains:* the record counsel may want.
- **C. A link only, no text in the product.** *Not chosen.* It leaves nothing the product can name or show.

### 2. Who is asked the beta NDA (decided: A)

Today `NDA_FILE` is one file for the whole server, and everyone on it agrees: every account, and every guest.

- **A. As it is: asked of everyone on a server where `NDA_FILE` is set (chosen).** The host sets it on the beta server and
  takes it off when the beta ends. *Costs:* nothing to build. *Rules out:* beta testers and non-testers on one server;
  when the variable is removed nobody is asked, and the records stay.
- **B. A per-environment switch in the host console.** *Not chosen.* For a hosted server with some environments in the
  beta and some not; a field in the host's record of each environment, the console control and the gate reading the
  environment (security-sensitive, about one builder-day). Kept here in case a hosted server one day holds both.
- **C. A per-person "beta tester" mark.** *Not chosen.* The most to build, a person could be unmarked, and the NDA draft
  says an invited guest must agree too, which a per-person mark cannot cover.

### 3. A text changes (decided: A)

- **A. As built: everyone agrees again at once (chosen).** The next request of every account goes to `/agree` and every
  guest session ends. *Costs:* a typo in a file stops everyone, an open call included; the host changes a text outside
  play, and the page says why ("The terms have changed. Read them, then agree."). With decision 1 this holds for the
  privacy notice too.
- **B. Ask at the next sign-in.** *Not chosen.* An open session would carry on until it ends (up to 30 days).
- **C. A host-written version label.** *Not chosen.* A record would name a label and not the exact words.

### 4. What is stored (open)

The account's record `agreed: [{ doc, version, at }]` and the guest file stay as they are: small JSON, no database.
Two small additions are open, each worth a counsel answer:

- **Keep the typed name** (account records gain `name`, as a guest's already has). *Gains:* the draft texts treat the typed
  name and the click as a signature, and today an account's name is not sent. *Costs:* one more piece of personal data,
  which the privacy notice must then list. The planner's lean: keep it.
- **Keep the text of each version.** At start the server writes each text it reads once to a folder under `DATA_DIR`
  (`agreement-texts/<text>-<version>.md`, never overwritten), so a record can be shown with the words it names. *Costs:* a
  few hundred kilobytes. *Without it:* a replaced file leaves records that name words nobody can show. The planner's
  lean: keep it.

### 5. The admin's view (open)

- **A. A small view in Manage and the host console (the planner's lean).** In Users, a mark on each person: "Agreed to
  the current texts", or "Not yet" with the date they last agreed; guests are counted, not listed by name on the page.
  A **Download the records** control for owners and the admin, one file of the accounts' and guests' records for counsel.
  The host console's environment card shows the same counts.
- **B. No view; the records stay in the files.** *Costs:* nothing, and an owner cannot tell who is stuck at `/agree`.

### 6. Agents (open)

- **A. Stay exempt, as decided on 2026-11-16 (the planner's lean until Thomas revisits).** The owner who made the agent
  has agreed; the terms (clause 8.4) say so.
- **B. Refuse an agent while the person who made its token has not agreed to the current texts.** The design is already in
  [plan-agent-access](plan-agent-access.md): 403 with one sentence naming the maker, counted and logged like any call.
  *Costs:* a few lines in the gate and three check cases. *Gains:* an agent never keeps working under a text its maker
  has not accepted. This does not make the agent a party to the terms; counsel decides whether that matters.

### 7. Agreeing before or after the account exists (open)

- **A. After, as today (the planner's lean).** The account exists with only a login, a name and a password hash, and
  nothing else is reachable until the person agrees.
- **B. On the sign-up form, before the account is made.** `/register` and the invite page show the texts and record the
  agreement when the account is made. *Costs:* a change in the sign-up routes, and a second place that must draw and
  check the texts. Counsel may prefer it; the planner does not know.

## Decisions

Thomas, 2026-12-02 (his clickable answers):

1. **The privacy notice is agreed together with the terms.** One agreement covers both. The notice is a third text in
   the same list as the terms and the beta NDA, read from `PRIVACY_FILE`, with its own version, and the records name it.
   A change to it asks everyone again (decision 3).
2. **The beta NDA stays for the whole server, as now.** `NDA_FILE` is one file for every environment on a server, and
   everyone on it, guests included, agrees to it. The per-environment switch and the per-person mark are not chosen.
3. **When a text changes, everyone agrees again at once, as now.** Every account on its next request, every guest session
   ends. No grace, no wait for the next sign-in, no version label.

None of this is legal advice; counsel reviews the texts and how they are asked before anything goes live.

Earlier decisions this plan follows, and does not reopen:

- The texts are the host's files, read at start, versioned by their hash; the gate is on the server ahead of every route;
  a guest's agreement records a typed name and proves nothing about who they are (Thomas, 2026-11-11, requirement 5 and
  decision 1 on the draft, [plan-access-bundle](plan-access-bundle.md)); the texts' files and the exemption of the host
  admin's stand-in and the access key were the project manager's, under Thomas's delegation (decision 5 there).
- Agents are exempt for the private invited release (Thomas, 2026-11-16, [plan-agent-access](plan-agent-access.md)).
- A named lawyer confirms the legal texts before Thomas signs them off, and the host admin's reach into every environment
  is said in the terms and the notice ([plan-release](plan-release.md), decisions 12 and 15).

## The contract (decisions 1 to 3; the rest on the planner's leans)

Lines marked (open) depend on a question Thomas has not answered and change with his answer.

### Server

1. **A third text, agreed to** (decision 1). `PRIVACY_FILE`, read at start by the same rules as the other two (UTF-8, 256
   KB, a set file that cannot be read stops the start, with its own sentence in `START_SAY`). `DOCS` in
   `server/agreements.js` gains `{ id: 'privacy', variable: 'PRIVACY_FILE', title: 'Privacy notice' }` between the terms
   and the NDA, so the order a person reads is terms, privacy notice, NDA. Everything that walks `DOCS` then carries it:
   `GET /api/agreements` lists it in `docs`, `mustAgree`, `versionsMatch`, the account's `agreed` list, the guest records
   and the guest session's versions. The account list's limit of 200 and the guests' file need no change. With none of the
   three set, nothing changes and nobody is asked. `docker-compose.yml` shows `PRIVACY_FILE` as a commented line beside
   the other two.
2. **An account's record keeps the typed name** (open). `POST /api/agreements/accept` takes `{ versions, name }`; the name is
   cleaned as a guest's is (`cleanGuestName`), at least two words, and kept as `agreed: [{ doc, version, at, name }]`. An
   old record without a name stays valid.
3. **The texts kept** (open). At start, for each text read, the server writes `DATA_DIR/agreement-texts/<id>-<version>.md` if it is
   not there, mode 0600, never overwritten.
4. **What a person has agreed to.** `GET /api/agreements/mine` (signed in, any role but an agent): `{ agreed: [{ doc,
   title, version, at, current }] }`, so Profile can say which version and whether it is the current one.
5. **The public reading page.** `GET /legal` (a page) and the same `GET /api/agreements`, both in the gate's open list and
   rate-limited as the agreement read already is. Never a path from a request.
6. **The admin's view** (open). `GET /api/agreements/records` (owners and the admin): `{ texts: [{ id, version, agreed, pending }],
   people: [{ key, name, agreed: [...] }], guests: <count> }`, and the same as a download. The host console's environment
   card gets `agreed` and `pending` counts.
7. **Agents** (open; only if option 6B): the gate refuses an agent's call while its maker has not agreed to the current texts.

### Pages

1. **One drawer for the texts.** The safe Markdown reader moves to a small file the gate leaves open
   (`public/markdown.js` or similar; the builder confirms the fit with `public/sdk/host.js`); `/agree`, the guest form, the
   reading page and Profile draw a text through it. A text is never drawn as HTML.
2. **`/agree`** shows the terms, then the notice, then the NDA where asked, with a line saying why the person is here
   ("Welcome. Please read these." or "The terms have changed. Read them, then agree."), the typed-name field, and
   **Agree**. Three texts make a long page: each can fold; the builder decides how, from the Design System.
3. **Profile**, Profile tab: a **Terms and notices** panel under the account facts. One row per text: its title, "Agreed
   on <date>, version <first 8 characters>" or "Not agreed", and **Read** (a dialog with the text).
4. **The reading page** (`/legal`) for anyone: the texts one under the other, with a short contents list; linked from the
   sign-in and sign-up pages and from the guest form.
5. **Manage, Users** (open): the mark of option 5A on each person, and **Download the records** in a short **Agreements** section
   (shown only when a text is set).
6. **Words a person reads** follow the template's words for person, guest and space; "agreement" is not renamed.

## Left to build, in order

Each step is its own try build unless Thomas names another kind, leaves `main` green and is useful alone. None starts
before a lawyer has reviewed the texts, and step 4 (question 6) and step 5 (question 7) wait for Thomas's answers. Sizes in builder-days.

1. **One drawer for the texts** (experience-design, core, 0.5). Pages 1. Useful alone: the drafts' headings and bullets
   read properly on the agreement page and the guest form. Needs nothing else.
2. **The privacy notice joins the agreement** (server-development, core, security, 0.75; then experience-design, 0.5).
   Server 1 and pages 2: `PRIVACY_FILE`, the third entry in `DOCS`, the start-up sentence, the compose line, the existing
   agreement checks extended to three texts, and the page showing three texts under one **Agree**. The gate keeps its
   shape, but it is the agreement gate, so a security read. The typed name and the kept texts (server 2 and 3) join this
   step only if Thomas answers yes to those questions (0.5 more).
3. **Reading again** (server-development, 0.25; experience-design, 0.5). Server 4 and 5, pages 3 and 4: Profile's panel and
   the public reading page.
4. **The admin's view** (server-development, 0.5; experience-design, 0.5). Server 6, pages 5.
5. **The agents' gate** (server-development, 0.5), only if Thomas chooses option 6B.
6. **The texts go live** (Thomas, not a build): the reviewed texts are saved as plain Part A files outside the repository
   (the drafts hold Part B, the lawyer's notes, in the same file), their paths set in `TERMS_FILE`, `PRIVACY_FILE` and
   `NDA_FILE`, and the three links in the drafts replaced with the reading page's address.

## Verify

- **Checked by a tool:** a text with headings, bullets, bold and a link is drawn as such on the agreement page and the guest
  form, and a `<script>` in it as text; `GET /api/agreements` lists the privacy notice among `docs` between the terms and
  the NDA; one **Agree** records all of them for an account and for a guest, and an account that agreed to the terms and
  the NDA but not the notice is sent to `/agree`; a changed text, the notice included, asks everyone again, and a guest
  session of the old version ends; a set `PRIVACY_FILE` that cannot be read stops the start with its own sentence; with
  the typed name kept (open), accepting with a name keeps it and one word is refused; the texts are written once and
  never overwritten (open); Profile lists the right version and "current"; the records route is owners and the admin
  only and a member gets 403; the reading page answers signed out; an agent is exempt (or refused for 6B); a restored
  copy still asks again; the route-table and agreement checks that already exist stay green.
- **Verified live, a local server with `TERMS_FILE` set (no LiveKit needed):** sign up through an invite, agree, read the
  texts again in Profile; change the file and restart, and see `/agree` with the changed-text line; come in as a guest.
- **Not verified here:** whether any of this is enough in law (counsel); a real hosted server with several environments.

## Security and privacy

- The gate stays on the server ahead of every route; the open list gains only the reading page and what it reads.
- A typed name is personal data and joins the privacy notice's list of what is kept (account name, version, time).
- A text is never drawn as HTML, and no request ever names a path to a text file.
- The records route shows people's names to owners and the admin only, who already see the people list.
- Guest records never end (no end is built in; the privacy draft asks counsel to decide). This plan does not change that.

## Open questions

Answered by Thomas on 2026-12-02 (decisions 1 to 3): the privacy notice is agreed with the terms; the beta NDA stays for
the whole server; a changed text asks everyone again at once.

Still open for Thomas, as short choices (the planner's lean first; mark one per line). The numbers stay as first asked:

4. **Keep the typed name on an account's record:** (a) yes; (b) no.
5. **Keep a copy of each version's text:** (a) yes; (b) no.
6. **The admin's view:** (a) a mark in Users, counts and a download; (b) none.
7. **Agents:** (a) stay exempt; (b) refused while their maker has not agreed.
8. **Agreeing:** (a) after the account is made, as now; (b) on the sign-up form.
9. **Small, on the planner's lean unless Thomas says:** the public reading page is at `/legal`; the Profile panel is called
   **Terms and notices**; a changed-text line on `/agree`.

For counsel, not blocking the build: whether a typed name and a click are enough for members and guests; whether the privacy
notice needs agreeing to; whether guests at the door may be asked the NDA at all; how long guest records are kept; what age
to ask for; whether the host admin's reach into every environment and the operator's duties are worded as the law
needs ([plan-release](plan-release.md), Track 4; the drafts' Part B questions).

What blocks the build: nothing blocks steps 1 and 2 (the typed name and the kept texts, questions 4 and 5, can be added
to step 2 or follow it); step 4 waits for question 6 and step 5 for question 7. None of this goes live before counsel's review and
Thomas's sign-off (plan-release decision 12).
