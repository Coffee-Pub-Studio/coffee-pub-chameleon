# Legal Texts at Sign-up Plan

**Audience:** Thomas, who decides where each legal text appears and what is kept. server-development builds the server
half (the texts, the records, the admin's list); experience-design builds the pages (the agreement page, the reading
page, Profile, Manage); quality-assurance reads the agreement gate again after any change to it (it is security-sensitive);
content-manager documents once a step lands. The texts themselves are not this plan's work: they belong to a lawyer.

**Status:** Draft for Thomas to decide, 2026-12-02. Nothing is decided and nothing is built. It comes from the request to
plan where the three legal drafts in [`documentation/legal/`](../legal/) appear: at sign-up, in a person's Profile or
Settings, what is stored, what happens when a text changes, guests, agents and the admin's view. Facts are marked
**(code)**, read on `origin/main` at `0479ba05`, or **(docs)**. Nothing was run.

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
| The privacy notice | Nothing | 2 | A third text read like the other two (decision to come, option 1). |
| Who is asked the NDA | `NDA_FILE`, a server-wide variable | 1 or 2 | Option 2: as it is, or a per-environment switch in the host console. |
| The admin's view | Manage's Users list, the host console's environment card, the owner's export | 2 | A mark on each person, counts, and a download of the records, for owners and the admin. |
| Keeping the exact text a person agreed to | Nothing | 2 | A copy of each version written once at start (option 4). |
| The agent's gate | `agreementExempt`, [plan-agent-access](plan-agent-access.md) | 1 | Whatever Thomas decides (option 6) is a few lines in the gate. |

## Where each text appears

Proposed, on the planner's leans. Changes with Thomas's answers below.

| Who | Terms of service | Privacy notice | Beta NDA |
|---|---|---|---|
| **A person with an account, first time** (after `/register`, an invite or a personal link) | Shown on `/agree`; agrees by typing first and last name and **Agree**. | Shown on the same page, under the terms, with the line "How we handle your data". No click for it of its own. | Shown and agreed in the same step, where the server asks for it (option 2). |
| **The same person, a text has changed** | `/agree` again, with a line saying which text changed. | Shown again; nothing to agree to. | As the terms. |
| **A person who wants to read them again** | Profile, a **Terms and notices** panel: each text with the version agreed and the date, and **Read**. | Same panel, **Read**. | Same panel, only where it applies. |
| **A visitor, before an account** | The public reading page, linked from the sign-in and sign-up pages. | Same page. | Not shown (it is for people already let in). |
| **A guest by link or at the door** | On the guest form with a name field, as today. | A line and a link on that form. | Where the server asks for it, as today. |
| **An agent** | Not asked (option 6). | Reachable through its owner's page. | Not asked. |

## Options

### 1. The privacy notice: shown, or agreed to

Thomas's words are to accept the terms and see the privacy notice. Whether a notice must be accepted is for counsel; the
options differ in what the product keeps.

- **A. Shown, never agreed to (the planner's lean, and Thomas's wording).** A third text, `PRIVACY_FILE`, read at start like
  the other two, shown on `/agree` and the guest form, on the reading page and in Profile. A change to it asks nobody
  again. *Costs:* the product keeps no record that a person was shown a version. *Rules out:* proving who saw which
  notice.
- **B. A third text agreed to with the others.** One **Agree** covers all three; a change to the notice asks everyone
  again and every person's record names its version. *Costs:* a fix to the notice, even a typo, stops every session until
  people agree. *Gains:* the record counsel may want.
- **C. A link only, no text in the product.** The notice lives on a website. *Rules out:* reading it in the product and a
  version the product can name. Not recommended: the terms draft (clause 12.1) and the NDA draft already point at an
  address and none exists.

### 2. Who is asked the beta NDA

Today `NDA_FILE` is one file for the whole server, and everyone on it agrees: every account, and every guest.

- **A. As it is: the NDA is asked of everyone on a server where `NDA_FILE` is set (the planner's lean for now).** The host
  sets it on the beta server and takes it off when the beta ends. *Costs:* nothing to build. *Rules out:* beta testers
  and non-testers on one server; when the variable is removed nobody is asked, and the records stay.
- **B. A per-environment switch in the host console** ("Ask for the beta NDA"), for a hosted server with some environments
  in the beta and some not. *Costs:* a field in the host's record of each environment, the console control and the gate
  reading the environment (security-sensitive, about one builder-day). *Gains:* the right choice once a hosted server
  holds both.
- **C. A per-person mark** ("beta tester"), set by an owner or the admin. *Costs:* the most (a mark, its screen, rules
  for guests, who may change it) and a person could be unmarked. The NDA draft says an invited guest must agree too, so a
  per-person mark cannot cover guests. Not recommended.

### 3. A text changes

- **A. As built: everyone agrees again at once (the planner's lean).** The next request of every account goes to `/agree`
  and every guest session ends. *Costs:* a typo in the file stops everyone, an open call included; the host changes the
  text outside play. The page should say why ("The terms have changed. Read them, then agree.").
- **B. Ask at the next sign-in.** An open session carries on until it ends (sessions last 30 days). *Costs:* a change takes
  up to a month to reach everyone, which counsel may not accept; a server change in the gate.
- **C. The host writes a version label in the text and only a new label asks again.** A typo fix does not ask everyone.
  *Costs:* a record names a label and not the exact words, so the product could no longer show that a person agreed to
  those exact words (see option 4).

### 4. What is stored

The account's record `agreed: [{ doc, version, at }]` and the guest file stay as they are: small JSON, no database.
Two small additions are open, each worth a counsel answer:

- **Keep the typed name** (account records gain `name`, as a guest's already has). *Gains:* the draft texts treat the typed
  name and the click as a signature, and today an account's name is not sent. *Costs:* one more piece of personal data,
  which the privacy notice must then list. The planner's lean: keep it.
- **Keep the text of each version.** At start the server writes each text it reads once to a folder under `DATA_DIR`
  (`agreement-texts/<text>-<version>.md`, never overwritten), so a record can be shown with the words it names. *Costs:* a
  few hundred kilobytes. *Without it:* a replaced file leaves records that name words nobody can show. The planner's
  lean: keep it.

### 5. The admin's view

- **A. A small view in Manage and the host console (the planner's lean).** In Users, a mark on each person: "Agreed to
  the current texts", or "Not yet" with the date they last agreed; guests are counted, not listed by name on the page.
  A **Download the records** control for owners and the admin, one file of the accounts' and guests' records for counsel.
  The host console's environment card shows the same counts.
- **B. No view; the records stay in the files.** *Costs:* nothing, and an owner cannot tell who is stuck at `/agree`.

### 6. Agents

- **A. Stay exempt, as decided on 2026-11-16 (the planner's lean until Thomas revisits).** The owner who made the agent
  has agreed; the terms (clause 8.4) say so.
- **B. Refuse an agent while the person who made its token has not agreed to the current texts.** The design is already in
  [plan-agent-access](plan-agent-access.md): 403 with one sentence naming the maker, counted and logged like any call.
  *Costs:* a few lines in the gate and three check cases. *Gains:* an agent never keeps working under a text its maker
  has not accepted. This does not make the agent a party to the terms; counsel decides whether that matters.

### 7. Agreeing before or after the account exists

- **A. After, as today (the planner's lean).** The account exists with only a login, a name and a password hash, and
  nothing else is reachable until the person agrees.
- **B. On the sign-up form, before the account is made.** `/register` and the invite page show the texts and record the
  agreement when the account is made. *Costs:* a change in the sign-up routes, and a second place that must draw and
  check the texts. Counsel may prefer it; the planner does not know.

## Decisions

None yet. Earlier decisions this plan follows, and does not reopen:

- The texts are the host's files, read at start, versioned by their hash; the gate is on the server ahead of every route;
  a guest's agreement records a typed name and proves nothing about who they are (Thomas, 2026-11-11, requirement 5 and
  decision 1 on the draft, [plan-access-bundle](plan-access-bundle.md)); the texts' files and the exemption of the host
  admin's stand-in and the access key were the project manager's, under Thomas's delegation (decision 5 there).
- Agents are exempt for the private invited release (Thomas, 2026-11-16, [plan-agent-access](plan-agent-access.md)).
- A named lawyer confirms the legal texts before Thomas signs them off, and the host admin's reach into every environment
  is said in the terms and the notice ([plan-release](plan-release.md), decisions 12 and 15).

## The contract (proposed, on the planner's leans)

Specific enough to build from once Thomas answers; a different answer changes the matching line.

### Server

1. **A third text.** `PRIVACY_FILE`, read at start by the same rules as the other two (UTF-8, 256 KB, a set file that cannot
   be read stops the start). `GET /api/agreements` answers it in a new list `notices: [{ id: "privacy", title, version,
   text }]` beside `docs`; `required`, `mustAgree`, `versionsMatch` and the records ignore it. With none of the three set,
   nothing changes and nobody is asked.
2. **An account's record keeps the typed name.** `POST /api/agreements/accept` takes `{ versions, name }`; the name is
   cleaned as a guest's is (`cleanGuestName`), at least two words, and kept as `agreed: [{ doc, version, at, name }]`. An
   old record without a name stays valid.
3. **The texts kept.** At start, for each text read, the server writes `DATA_DIR/agreement-texts/<id>-<version>.md` if it is
   not there, mode 0600, never overwritten.
4. **What a person has agreed to.** `GET /api/agreements/mine` (signed in, any role but an agent): `{ agreed: [{ doc,
   title, version, at, current }] }`, so Profile can say which version and whether it is the current one.
5. **The public reading page.** `GET /legal` (a page) and the same `GET /api/agreements`, both in the gate's open list and
   rate-limited as the agreement read already is. Never a path from a request.
6. **The admin's view.** `GET /api/agreements/records` (owners and the admin): `{ texts: [{ id, version, agreed, pending }],
   people: [{ key, name, agreed: [...] }], guests: <count> }`, and the same as a download. The host console's environment
   card gets `agreed` and `pending` counts.
7. **The NDA per environment** (only if option 2B): a field on the environment's record in `host.json` and the host
   console's switch, read by the gate and by the guest routes.
8. **Agents** (only if option 6B): the gate refuses an agent's call while its maker has not agreed to the current texts.

### Pages

1. **One drawer for the texts.** The safe Markdown reader moves to a small file the gate leaves open
   (`public/markdown.js` or similar; the builder confirms the fit with `public/sdk/host.js`); `/agree`, the guest form, the
   reading page and Profile draw a text through it. A text is never drawn as HTML.
2. **`/agree`** shows the terms, then the notice, then the NDA where asked, with a line saying why the person is here
   ("Welcome. Please read these." or "The terms have changed. Read them, then agree."), the typed-name field, and
   **Agree**. A long page: each text can fold; the builder decides how, from the Design System.
3. **Profile**, Profile tab: a **Terms and notices** panel under the account facts. One row per text: its title, "Agreed
   on <date>, version <first 8 characters>" or "Not agreed", and **Read** (a dialog with the text). For the privacy notice,
   **Read** only.
4. **The reading page** (`/legal`) for anyone: the texts one under the other, with a short contents list; linked from the
   sign-in and sign-up pages and from the guest form.
5. **Manage, Users:** the mark of option 5A on each person, and **Download the records** in a short **Agreements** section
   (shown only when a text is set).
6. **Words a person reads** follow the template's words for person, guest and space; "agreement" is not renamed.

## Left to build, in order

Each step is its own try build unless Thomas names another kind, leaves `main` green and is useful alone. None starts
before Thomas answers the questions below and a lawyer has reviewed the texts. Sizes in builder-days.

1. **One drawer for the texts** (experience-design, core, 0.5). Pages 1. Useful alone: the drafts' headings and bullets
   read properly on the agreement page and the guest form. Needs nothing else.
2. **The notice and the typed name** (server-development, core, security, 1; then experience-design, 0.5). Server 1 to 3 and
   pages 2. The gate does not change shape, but a changed `accept` body is a security read.
3. **Reading again** (server-development, 0.25; experience-design, 0.5). Server 4 and 5, pages 3 and 4: Profile's panel and
   the public reading page.
4. **The admin's view** (server-development, 0.5; experience-design, 0.5). Server 6, pages 5.
5. **Per-environment NDA** (server-development, core, security, 1) only if option 2B; and **the agents' gate** (server-
   development, 0.5) only if option 6B.
6. **The texts go live** (Thomas, not a build): the reviewed texts are saved as plain Part A files outside the repository
   (the drafts hold Part B, the lawyer's notes, in the same file), their paths set in `TERMS_FILE`, `PRIVACY_FILE` and
   `NDA_FILE`, and the three links in the drafts replaced with the reading page's address.

## Verify

- **Checked by a tool:** a text with headings, bullets, bold and a link is drawn as such on the agreement page and the guest
  form, and a `<script>` in it as text; `GET /api/agreements` carries `notices` and `required` ignores them; accepting
  with a name keeps it, one word is refused; a changed text asks again, a changed notice does not; the texts are written
  once and never overwritten; Profile lists the right version and "current"; the records route is owners and the admin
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

For Thomas, as short choices (the planner's lean first; mark one per line):

1. **Privacy notice:** (a) shown only, no agreement; (b) agreed to with the terms; (c) a link only.
2. **Beta NDA:** (a) the whole server, as now; (b) per environment in the host console; (c) per person.
3. **A text changes:** (a) everyone agrees again at once, as now; (b) at the next sign-in; (c) a host-written version label.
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

What blocks the build: answers 1 to 3 shape step 2; none of this should go live before counsel's review and Thomas's
sign-off (plan-release decision 12). Step 1 blocks on nothing.
