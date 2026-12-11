# Timesheets and Invoicing Plan

**Audience:** Thomas, who decides what the two modules do and who may see money; server-development, which builds the core extensions (summary fields, the search filter) and their checks; experience-design, which builds the two modules' first versions; Budget's module agent, which adds the billable mark in its own lane; and, once each module exists, its own module agent (started by Thomas). quality-assurance reads the money arithmetic and the issue step; content-manager documents once built.

**Status:** Agreed 2026-12-08: Thomas answered all four questions the same day, each on the planner's recommendation (decisions 3 to 6). Thomas said go on 2026-12-10, as a try build (one builder, one pass, its own checks, no QA, docs or CHANGELOG). Built and merged on `main` so far: step 1 (the core summary fields `minutes`, `billable` and `person` and the `has=billable` filter, PR #1636; guests are refused `has=billable` as they are `has=amount`, a choice beyond the plan), step 2 (Timesheets 0.1.0, PR #1642, not turned on in any template) and step 3 (Budget 0.1.36, the Billable switch, PR #1638). Being built: a core step so a module can learn whether another module reads billable work (a manifest flag `"billable": true`, `GET /api/modules/for-space` carrying it, `host.billable.readers()`, a per-ref `withheld` count on backlinks, then Budget's and Timesheets' switches follow it), tracked in issue #1640. Not built: Invoices (steps 4 to 6). Decisions 7 and 8 added 2026-12-11 (a moderator cannot read environment-level data; a moderator works only on a draft's lines). Drafted 2026-12-08 by product-planner. Thomas, 2026-12-08: "we have budget for money. do we have any way to track time or hours? I've also been asked to add an 'invoicing' module." He then chose to plan timesheets and invoicing together, as two modules that work as a pair, and that invoicing is for a business billing its clients (decisions 1 and 2). Someone else asked him for invoicing, so the real use case is not fully known; the questions were written so he could answer them without that person. This plan is the "later timesheets module" that [plan-projects-sizing-burndown](plan-projects-sizing-burndown.md) decision 3 left hours to.

**What was read.** Nothing was run. Read from plans: [plan-projects-sizing-burndown](plan-projects-sizing-burndown.md) (decision 3), [plan-templates-redesign](plan-templates-redesign.md) (decision 21), [plan-budget-module](plan-budget-module.md), [plan-share-link](plan-share-link.md) (decision 4), [plan-attachments-vault](plan-attachments-vault.md), [plan-vault-picture-address](plan-vault-picture-address.md), [plan-object-handoff](plan-object-handoff.md), [plan-linked-objects](plan-linked-objects.md), [plan-agent-access](plan-agent-access.md), [plan-module-agents](plan-module-agents.md), and plan-phase-pace on branch `claude/plan-phase-pace` (not on `main`). Read as code, on `main` at `d758ffef`: `public/sdk/host.js` (`host.standard`, `host.share.page`, `host.files`, `host.library`, `host.uploads`, `host.objects.setLinks` and backlinks, `host.util.money`, `host.locale()`, `host.ui.currencySelect`), `public/module-actions.js` (`printFrame`), `server/module-guards.js`, `server/modules.js` (`SUMMARY_FIELDS`), the objects search in `server/index.js` (`has=amount`, `withheld`), `server/page-share.js`, `server/store.js` (the budget target and its currency), `modules/budget` (0.1.35), `modules/todo` (1.15.42), `modules/schedule` (Project, 0.1.59), `modules/goals`, `modules/calendar`, `modules/documents` (its Print and Markdown output) and `templates/*.json`. A search of GitHub issues for "invoice" and "timesheet" found none.

## Why

Budget counts money and only money (sizing-burndown decision 3). Projects counts effort as a size. Nothing counts hours: there is no way to say "I spent 3 hours on this task" and nothing turns work into a bill for someone outside the space. Thomas was asked for invoicing, and hours are the usual thing a studio or freelancer bills for, so the two are planned as a pair.

## What core and the modules have today

- **Money.** Budget keeps `cost` objects with `planned`, `actual`, `paidBy`, `sharedBy`, a category and a date, in the space's one currency, positive, rounded to cents and worked in whole cents (`toCents`, `fromCents` in `budget-lib.js`). A cost has no "billable" mark and no client. Budget's amounts are kept from guests by `guards.hidden`, and only from guests: `hidden` is a guest rule, not a member rule (`server/module-guards.js`).
- **Currency and locale.** The space's currency is `space.budget.currency` (a three-letter code, settable with no target, budget-plan decision 7), else the environment's `host.locale().currency`. `host.util.money(amount, code)` formats it; `host.ui.currencySelect` chooses one. Days are stored as `YYYY-MM-DD`; times follow `host.locale().clock`.
- **Work.** To-do's `task` and Project's `plan` carry `title`, `done` and `phase` in their summaries; Goals' plan too. Phase pace (draft) counts every object whose summary maps `phase` and `done` as work.
- **Who wrote what.** `guards.keys[].owner` makes the server set and keep who added an object; `others.change` and `others.delete` name the permission needed to change someone else's (`server/module-guards.js`). That is exactly "a member edits only their own hours; a moderator fixes anyone's".
- **Pointers between modules.** Summaries (`SUMMARY_FIELDS`: title, when, done, amount, paidBy, phase and others; no hours, no billable, no person) and `GET /api/objects/search` with `has=amount` and a `withheld` count, which is how Budget pulls in the Itinerary's costs without copying them. `host.objects.setLinks` links objects, and a kind with `"backlinks": true` can ask what points at it (Calendar, Goals and Maps use it).
- **Print.** `host.standard.set({ print: { run } })` puts Print in the title bar; the module draws its own print page, the host prints the frame on white paper (`printFrame`). Documents does this. The browser's print dialog offers Save as PDF. There is no PDF maker on the server or in the SDK.
- **Saving a file.** Only a library module (the Vault) may add files to the Vault (`host.library.add`). Documents' Save as Markdown falls back to a download link because `host.files.save` does not exist (#469). So no module can save a PDF into the Vault today.
- **A page for someone with no account.** `host.share.page` (`server/page-share.js`, [plan-share-link](plan-share-link.md)) makes a link anyone can open: a stored copy as of the day it was made, an end, an optional password, Turn off. The page is a plain document of sections, rows and labelled lines: no HTML, no pictures. Only people with the module's `share` permission may make one, off for members by default and never for guests or agents (share-link decision 4). Only the Itinerary uses it today.
- **Pictures.** `host.files.src` shows a Vault picture the module links from one of its objects, inside one space. `host.uploads` keeps a module's own files and takes a `scope`, so a picture can belong to the environment.
- **Email.** None. The server sends no mail (no SMTP, no mail library).
- **Agents.** An agent is a member narrowed by a gate: it changes data only through actions, never deletes, never shares, and records name the person who asked (agent-access decisions 4, 5, 7, 9).

## Reuse check

| Piece | What core has | Which | Why |
|---|---|---|---|
| Hours logging (the form, the list) | The editor window, the form standard, `host.add.set`, `host.ui.viewSwitch`, `host.toolbar.set`, `host.menu.show` | 1, use them | Nothing new is drawn but a minutes field. |
| A duration field ("1:30", "1.5", "90m") | Nothing; Calendar uses start and end | 3, in Timesheets | Only Timesheets needs typed durations today. If a second module wants one, it moves to `host.ui`. |
| Own entries only | `guards.keys[].owner` and `others.change` | 1, use it | The server already enforces it. |
| Linking time to a task or phase | Refs (`consumes: ["*"]`), `host.objects.pick`, phases | 1, use them | An entry holds a pointer, never a copy of the task. |
| Invoicing reading hours and costs | Summaries and `objects/search` (`has=amount`, `withheld`) | 2, extend core once | Add `minutes`, `billable` and `person` to `SUMMARY_FIELDS`, and a `has=billable` filter. Budget's billable costs and Timesheets' entries then reach Invoicing the way the Itinerary's costs reach Budget. Built (step 1, PR #1636). |
| "Already invoiced" shown on an entry | `setLinks` and backlinks | 1, use them | The invoice links to what it billed; Timesheets asks its backlinks. Nothing is written into Timesheets. |
| Rates | Nothing | 3, in Invoicing | Only Invoicing needs them, and keeping them there keeps them out of Timesheets' readers (below). |
| Line items | Nothing | 3, in Invoicing | Stored inside the invoice, not objects of their own. |
| Numbering | Storage versions (a write with a stale version is refused) | 1, use them | A counter key written with its version gives one number per issue, never two. |
| Tax | Nothing | 3, in Invoicing | Rates the person enters; arithmetic only. |
| Currency | `space.budget.currency`, `host.locale()`, `host.util.money`, `currencySelect` | 1, use them | No conversion anywhere. |
| Money arithmetic in cents | `toCents` and the settle-up rounding in `budget-lib.js` | 3 now, 2 later | Two modules would then each have cents arithmetic. Filed as #1626 ("Core: A shared money helper for whole-cent arithmetic"), rather than copying a third time. |
| Printable page and PDF | `host.standard` Print, the browser's Save as PDF | 1, use it | A PDF file in the Vault needs core work that does not exist (question 3). |
| Sharing with a client | `host.share.page` | 1, use it | A stored copy as of the day is what a sent invoice should be. Its rows and labelled lines carry an invoice without a new shape; a logo or a table layout on the shared page would be a core extension, not taken here. |
| A client list | Nothing (booking pages keep visitors, not clients) | 3, in Invoicing | Only Invoicing needs it today. |
| Payments recorded | Nothing | 3, in Invoicing | Part of the invoice. Budget has no income side, so payments do not flow to Budget. |
| Your business's details and logo | Module settings (environment scope), `host.uploads` with `scope: 'environment'` | 1, use them | A Vault picture belongs to one space; an invoice header belongs to the business. |

## Decisions

Thomas, 2026-11-28, recorded in [plan-projects-sizing-burndown](plan-projects-sizing-burndown.md):

0. **Budget is money everywhere; hours wait for a later timesheets module.** This plan is that module. Budget gains no unit and no hours.

Thomas, 2026-12-08:

1. **Timesheets and invoicing are planned together, as two modules that work as a pair.** People log hours against a task or a phase; invoicing turns hours, and Budget costs, into an invoice. Reason (the project manager's, which he chose): time stays useful to spaces that never invoice, such as School, Learning and Mentoring.
2. **Invoicing is for a business billing its clients:** a studio or freelancer sending invoices to people outside the space, with a client name, an invoice number, a due date, tax and a printable page.

Thomas, 2026-12-08, answering the plan's four questions, each on the planner's recommendation:

3. **Each person logs their own hours; a moderator can fix anyone's; no timer for now.** Option 1A. Reason: logging your own work is why a team keeps timesheets, and the server's owner guard already enforces it; a timer adds a stored start, a closed page and time zones for little gain on day one.
4. **Hourly rates are per person, and a client may have its own rate that replaces it. Rates live only in Invoices.** Option 2A. Reason: it covers a studio (a rate per person) and a freelancer (a rate per client), and keeping rates out of Timesheets keeps them from every member who can read hours.
5. **Day one: Print (Save as PDF from the print window) and a share link a client opens with no account. No email, no saved PDF in the Vault.** Option 3A. Reason: both exist in core (`host.standard` Print, `host.share.page`); core sends no mail, and a PDF file in the Vault would be a week of new core work.
6. **One invoice bills one space's hours and costs; clients and invoice numbers are shared across the environment.** Option 4A. Reason: a space is a job for a client, the objects search reads one space, and a business needs one client list and one number sequence.

Thomas, 2026-12-11, asked whether a space moderator may read what is kept for the whole environment:

7. **A moderator cannot read environment-level data: owner and admin only.** Thomas: "No, owner and admin only." That is the clients and their rates, the people's hourly rates, the invoice counter and the business's details in Invoices, and every other setting that Timesheets, Invoices and Budget keep at environment scope. Reason: a moderator is chosen for one space; the client list, the rates and the number sequence belong to the whole business. What follows:
   - **What a moderator sees.** The module places in the space's settings panel show space-scope and person-scope settings only, never environment ones. The "For the whole environment" link in a module place is for owners and the admin; a moderator is not shown it ([plan-settings-cleanup](plan-settings-cleanup.md), "Open for later").
   - **What the server must do.** Today the server counts a moderator as a member at environment scope, so a moderator would read a key that members may read. Environment-scope keys of these modules must be closed to a moderator by the server, not only hidden by the page. How is left to the build (see What is not decided).
   - **What it does to Invoices.** The text under "Permissions" in the Invoices contract that gave moderators the clients, rates and business details is replaced: owners and the admin only. A moderator cannot pick a client, see a rate or take the next invoice number.

Thomas, 2026-12-11, asked what a moderator can then still do in Invoices:

8. **A moderator works only on the lines of a draft invoice; an owner or the admin picks the client, prices it and sends it.** Option (a), "draft lines only". Reason: it keeps the invoice number and the rates out of a moderator's reach and leaves a moderator useful for gathering the work. In permissions:
   - `edit` ("Make draft invoices"): moderator stays on, for a draft's lines only (which time entries and costs are on it, and hand lines). It does not let a moderator set the client, a rate or the business's details.
   - `issue` ("Send and void invoices"): moderator off. A moderator cannot issue an invoice or take a number.
   - `view` and `share` keep their defaults above.
   - **The server must hold this**, not only the page: a moderator cannot set a client or a rate, cannot issue and cannot take a number. How (a separate permission for the client and prices, with the moderator default off, or field guards on the invoice) is for the Invoices module agent and server-development. **Not built yet:** a build for the Invoices module agent plus a core check.

## The options

Decided: 1A, 2A, 3A and 4A (decisions 3 to 6). The others are kept as the reasons.

### 1. Who logs time, and how (decision 3)

- **A. Each person types their own hours; a moderator may add or fix anyone's (decided).** A day, a duration, a note, billable or not, and optionally a task or phase. Uses the owner guard as it is. Rules out a running timer on day one.
- **B. A, plus a start and stop timer.** Needs a stored start instant, a timer that survives a closed page and a second device, and a time zone for an entry that crosses midnight. About two more days and a new kind of bug.
- **C. Only moderators log, for everyone.** Simplest permissions, but nobody logs their own work, which is the usual reason to have timesheets.

### 2. Where rates live (decision 4)

All options keep rates in Invoicing, never in Timesheets: Timesheets is readable by every member (its `view` is on for members), `guards.hidden` hides only from guests, so a rate stored in Timesheets would be read by every member.

- **A. A rate per person, which a rate per client may replace (decided).** Covers a studio (each person has a rate) and a freelancer (one person, a rate per client).
- **B. A rate per client only.** Simplest; one rate for everyone's hours for that client.
- **C. A or B, plus a rate per kind of work** (design, meetings). Needs a work-kind field on every entry. Later, if asked.

### 3. What an invoice does on day one (decision 5)

- **A. A printable page and a share link (decided).** Print draws the invoice on paper; the browser's Save as PDF makes the file. Share makes a link the client opens with no account, a copy as of the day it was made. Both exist in core.
- **B. A printable page only.** Least work; the person sends the PDF from their own mail.
- **C. A or B, plus a PDF file saved in the Vault.** Needs a PDF maker (a library in the page, or one on the server) and a way for a non-library module to add a file to the Vault. Both are new core work, about a week; a separate plan.

Email is not an option: core sends no mail. The person copies the link or attaches the PDF in their own mail.

### 4. How far an invoice reaches (decision 6)

- **A. An invoice belongs to one space; clients and numbering belong to the environment (decided).** A space is a job for a client; its invoices bill its hours and costs. One client list and one number sequence for the whole business. Simple permissions (the space's moderators).
- **B. An invoice may gather hours from several spaces of the same client.** Fits a freelancer with one space per project and a monthly bill per client. Needs an environment-scope invoice reading other spaces' objects, which the objects search does not do for a module today (it reads one space). Larger, and a core change.

### 5. One module or two

Decided by decision 1 (two). Kept as the reason: a single module would bring rates, clients and invoices into every School or Mentoring space that only wants hours, and its `view` permission could not both show hours to members and hide rates from them.

## The contract

### Names

- **Timesheets**, module id `timesheets`, icon `clock`. Its object is a time entry, kind `time`, shown as "a time entry". Not "Time": Learning and Mentoring already rename Budget to "Time" (`templates/learning.json`, `templates/mentoring.json`), though Budget counts money there. That is a leftover from the reversed decision 21; this plan does not change it, but Thomas may want to rename it, since a space with both would show "Time" for money beside "Timesheets" for hours.
- **Invoices**, module id `invoices`, icon `file-invoice-dollar`. Its objects are `invoice` ("an invoice") and `client` ("a client"). "Client" is plain English for the person or business billed, not an environment level or a role.
- A template may rename either through `moduleNames`, as every module.

### Timesheets (`modules/timesheets`, space scope)

- **Stored.** `time:{id}`: `{ day: "YYYY-MM-DD", minutes: 1..1440, note, billable: bool, ref?: pointer to a task or plan, phase?: phase id, byKey, by }`. `byKey` is set by the server (`guards.keys[].owner`); `others.change` and `others.delete` are `manage_any`. Minutes are whole numbers; the page accepts "1:30", "1.5" and "90m" and stores 90.
- **Permissions.** `view` "See hours" (member on, moderator on, guest off); `edit` "Log your own hours" (member on, moderator on, guest off); `manage_any` "Change anyone's hours" (member off, moderator on, guest off). Owners and the admin have all, as everywhere.
- **Views.** Week (this person's days, the default), Everyone (by person and day, totals), By task or phase. Totals in hours and minutes ("12 h 30 m"). Each entry already on an invoice shows "Invoiced" (from backlinks; "On an invoice you can't see" when hidden). Changing it then shows "This time entry is on an invoice. The invoice keeps the hours it was sent with."
- **Summary for refs.** `title` (the note, else the task's title), `when` (day), `minutes`, `billable`, `person` (byKey), `phase`. It maps no `done`, so phase pace never counts a time entry as work.
- **Actions.** `addTime` (`effect: write`; an agent may call it, and the entry names the person who asked), `updateTime`, `deleteTime` (`effect: delete`, so never an agent). Inputs follow Budget's: day, minutes or hours, note, billable, ref.
- **Works alone.** Without Invoices, nothing in Timesheets names money or clients. The billable switch shows only while a module that reads billable time is on in the space (found by its manifest, not by id), as Budget's flag is found today.

### Invoices (`modules/invoices`, environment and space scope)

- **Stored, environment scope.** `client:{id}`: `{ name, contact?, email?, address?, taxId?, currency?, rate? }` (text only; the email is shown, never sent to). `rate:{personKey}`: `{ amount }` per hour. `counter:invoice`: `{ next }`. Settings (environment, owners): the business's name, address, tax id, the number's prefix (default `INV-`), the default days to pay (30), and a logo uploaded with `host.uploads` at environment scope.
- **Stored, space scope.** `invoice:{id}`: `{ state: "draft" | "sent" | "paid" | "void", client, number?, issued?, due?, currency, lines: [{ id, text, minutes?, rate?, amount, ref? }], taxes: [{ label, percent }], totals: { subtotal, tax, total }, payments: [{ day, amount, note }], notes }`.
- **Draft.** Pick a client and a date range; Invoices lists the space's billable time entries and billable Budget costs in that range that no unvoided invoice links to. Each chosen one becomes a line: hours times the rate in force (the client's rate if it has one, else the person's), or the cost's `actual`. Lines may be edited or added by hand. A draft is worked out again from its sources until it is sent.
- **Send (issue).** One step, with "Send this invoice? Its number and amounts can't change after this." It takes the next number (a write to `counter:invoice` with its version; a refused write tries again), freezes the lines, rates, taxes, totals, currency, the client's details and the business's details into the invoice, and links the invoice to each source (`setLinks`). From then on nothing on the invoice is worked out again: a later rate change, a changed time entry or a renamed client does not touch it.
- **After sending.** Record a payment (day, amount, note); it reads Paid when payments reach the total. Void keeps the number and the record ("Void" across it) and frees its sources for another invoice. A sent invoice is never deleted and its number is never reused. Corrections are a void and a new invoice; credit notes are not in the first version.
- **Numbers.** Prefix, the year, a running number: `INV-2026-0014`. The running number never restarts in the first version (one sequence for the business, no gaps but voids). Drafts have no number, so deleting a draft leaves no gap.
- **Money.** All arithmetic in whole cents. A time line is `round(minutes × rate in cents / 60)`; tax is worked out once per tax rate on the subtotal and rounded; the total is the subtotal plus the taxes. Rounding is half away from zero. Amounts follow Budget's limits (positive, at most 12 digits). An invoice has one currency, the client's if set, else the space's; a rate or cost in another currency cannot be added ("This invoice is in USD. Chameleon does not convert currencies." with the product's name from `PRODUCT_NAME`).
- **Tax.** Zero or more named percentages the person types ("VAT", 20). The module does arithmetic only and gives no tax or legal advice. It never says an invoice is "compliant" or "valid"; it says "Tax is worked out from the rates you enter. Check what your business must charge."
- **Print.** `host.standard` Print draws the invoice on paper: the business's name, address and logo, the client's, the number, the issue and due days, the lines, the taxes, the total and what is paid. A draft prints with "Draft" across it.
- **Share.** `host.share.page` with the sent invoice as its document: one section for the details, one row per line, a last section for the totals. Offered for sent invoices only. The shared copy has no logo (the shared page carries no pictures).
- **Permissions.** `view` "See invoices and rates" (member off, moderator on, guest off); `edit` "Make draft invoices" (member off, moderator on, for a draft's lines only, decision 8); `issue` "Send and void invoices" (member off, moderator off, decision 8); `share` "Share invoices by link" (member off, moderator on; never guests or agents, per share-link decision 4). Clients, rates, the invoice counter and the business details are environment-scope data: owners and the admin only, never a moderator (decision 7).
- **Agents.** An agent is a member, so with the defaults it sees nothing of Invoices. If an owner gives members `view`, an agent may read; it never sends, voids or shares (no action is offered for those).
- **Summary for refs.** `title` (the number, else "Draft for <client>"), `when` (issued), `amount` (the total), `done` (paid). Its `amount` makes `has=amount` find invoices, so Budget would pull them in as costs. Budget must leave out the `invoices` kind (an invoice is money coming in, not a cost): a one-line rule in Budget, or a summary field that marks income. The builder settles which; noted under What is not decided.

### Core (server-development, one step)

- `SUMMARY_FIELDS` gains `minutes`, `billable` and `person`. `GET /api/objects/search` gains `has=billable` (summaries with `billable: true`), reading as the asking person, with the `withheld` count as for `has=amount`. `tools/check-*` cases for both.

### Budget (its module agent, module lane)

- A cost gains `billable` (a switch, shown only while a module that reads billable objects is on), and its summary maps it. Patch bump.

### Words, placeholders marked

- Timesheets: "Log time", "3 h 30 m today", "12 h this week", "No time logged this week.", "Billable", "Invoiced", "On an invoice you can't see".
- Invoices: "New invoice", "Draft", "Sent", "Paid", "Void", "Due {day}", "{n} days late", "Send this invoice? Its number and amounts can't change after this.", "Record a payment", "Paid {amount} of {total}", "Nothing to bill in these dates.", "Tax is worked out from the rates you enter. Check what your business must charge."

## Taken on the planner's lean

Small choices, written down so the build has no gaps; Thomas may overturn any.

1. The ids and names above (`timesheets` shown "Timesheets"; `invoices` shown "Invoices").
2. Members see everyone's hours in Timesheets (not rates or amounts).
3. A time entry is at most 24 hours on one day; no entry spans days.
4. One number sequence per environment, `INV-YYYY-NNNN`, never restarting.
5. Voids keep their number; no credit notes in the first version.
6. Payments do not flow into Budget; Budget has no income side.
7. No template turns either module on yet; that is a later template step.
8. Hours do not feed phase pace; a time entry is not work with a done state. Hours as a measure of a phase's work is a later idea, not in this plan.

The builder's small choices for Timesheets (2026-12-10, try build):

9. A plain number of 24 or less is hours and above 24 is minutes: "2" is 2 h and "90" is 90 m. The field also reads "1h 30m", "1h30", "1.5h", "45 min" and a decimal comma ("1,5"). Part minutes are rounded to the nearest minute. The field says what it reads the text as while you type.
10. The refusals read: "Say how long. Write it as 1:30, 1.5 or 90m."; "A time entry is at least 1 minute."; "A time entry can't be less than zero."; "A time entry is at most 24 hours on one day."; "That isn't a length of time. Write it as 1:30, 1.5 or 90m."
11. Weeks run Monday to Sunday.
12. Someone with `manage_any` gets a "Whose hours" choice when adding an entry. An entry's owner never changes afterwards.
13. The task picker takes the kinds `task` and `plan`.
14. The phase choice shows whenever the space has phases.
15. The stored title is the note's first line, else the task's title, else the length.
16. An action's entry with no day is logged for today.
17. `updateTime` clears `note` and `phase` when given "".
18. The reader of billable work is found by a manifest flag `"billable": true`, as Budget's `"budget": true` is, and not by module id. This is the planner's lean; Thomas was not asked. Filed as #1640.

## Left to build, in order

Each module gets its own module agent once it exists (Thomas starts it). The first version of each is built by experience-design.

1. **Core: summary fields and the billable search** (server-development, core; about 1 day). Checks for each field and the filter.
2. **Timesheets 0.1.0** (experience-design, then its module agent; about 3 to 4 days). Stored entry, the owner guard, the three views, the duration field, the actions, `modules/timesheets/test/`. Can start beside step 1; its summary needs step 1 to be useful to Invoices. Unblocked by decision 3 (typed hours, no timer).
3. **Budget's billable mark** (Budget's module agent; module lane; patch bump; about half a day). Needs step 1.
4. **Invoices 0.1.0: clients, rates, drafts** (experience-design; about 3 days). Needs steps 1 to 3. Unblocked by decisions 4 (rates per person, replaced per client) and 6 (one space per invoice; clients and numbers per environment).
5. **Invoices: send, numbers, payments, void** (experience-design; about 3 days; quality-assurance reads the arithmetic and the issue step). Needs 4.
6. **Invoices: Print and Share** (experience-design; about 2 days). Needs 5. Unblocked by decision 5 (Print and a share link; no email, no PDF in the Vault).
7. **A shared money helper** (#1626, "Core: A shared money helper for whole-cent arithmetic", planned separately), then Budget and Invoices move onto it.

Honest scale: about two and a half to three weeks of building for the first versions, plus QA and documentation. Invoices is the larger and riskier half.

## Verify

- Step 1: the new cases in the objects check; a member without the source module's `view` gets a `withheld` count and no titles.
- Step 2: `npm run check:module -- timesheets`: durations parsed ("1:30", "1.5", "90m", refusals), a member cannot change another's entry, a moderator can, an agent's `addTime` names the asker, the summary maps no `done`.
- Step 3: `npm run check:module -- budget`.
- Steps 4 to 6: `npm run check:module -- invoices`, with cases for: cents rounding (a rate of 85.50 for 50 minutes; three taxes), a rate changed after sending leaves the invoice as sent, two sends at once get two different numbers, a void frees its sources and keeps its number, an entry on a sent invoice is not offered again, a currency mismatch is refused, Budget does not count an invoice as a cost. Then live on a local server in headless Chromium: Print to the print preview at 1280 and 390, light and dark, and a share link opened signed out.
- Not checkable here: the module inside a space's canvas during a call (no LiveKit server locally; read as code only); a real PDF from every browser's Save as PDF (only headless Chromium's print preview here); whether any invoice meets a country's tax or invoice law. The product gives no tax or legal advice, so its words never claim an invoice is valid or compliant, and the person enters every tax rate.

## Risks

1. **Money rounding.** Hours times rate times tax gives fractions of a cent. Worked in whole cents with one rounding rule and tested; any float arithmetic on amounts is a defect.
2. **A sent invoice being rewritten.** If a sent invoice read its rates, hours or client from where they live, a later change would silently change a bill a client already has. Everything is frozen into the invoice at send, and the tests prove it.
3. **Tax.** People will expect the product to know tax rules. It does not, and must not appear to. The person enters rates; the words say so.

## Questions for Thomas, answered

All four were answered on 2026-12-08 with the recommended answer (a); see decisions 3 to 6. Kept as asked.

1. **Who logs time?** (a) Each person types their own hours; a moderator can fix anyone's (recommended). (b) The same, plus a start and stop timer from day one. (c) Only moderators log, for everyone.
2. **Where do hourly rates live?** (a) A rate per person, and a client may have its own rate that replaces it (recommended). (b) One rate per client only. (c) As (a), plus a rate per kind of work.
3. **What does an invoice do on day one?** (a) Print it (Save as PDF from the print window) and share a link the client opens with no account (recommended). (b) Print only. (c) Also save a PDF file in the Vault (about a week more of core work). Emailing is not offered: Chameleon sends no mail.
4. **How far does an invoice reach?** (a) One invoice bills one space's hours and costs; clients and invoice numbers are shared across the environment (recommended). (b) One invoice can gather a client's hours from several spaces (larger; a core change).

## What is not decided

- The build kind: a try build (Thomas, 2026-12-10).
- How the server closes environment-scope keys to a moderator (a guard on read, or a permission whose moderator default is off), and whether Timesheets and Budget have any such keys today. The Invoices agent and server-development settle it; it does not change decision 7.
- How Budget leaves invoices out of its pulled-in costs (a rule in Budget, or a summary field for income). The builder settles it at step 4; neither touches Thomas's decisions.
- Whether Learning's and Mentoring's "Time" name for Budget should change. Not this plan's to fix; flagged for Thomas.
- Which templates turn the modules on (later).
- Later, if asked: a running timer, credit notes, recurring invoices, partial invoicing of one entry, a logo and a table layout on the shared page, a PDF file in the Vault, income in Budget, hours in phase pace.
