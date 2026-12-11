# Project Billing Plan

**Audience:** Thomas, who decides whether Project work can be billed; the Project module agent, Timesheets' module agent and Invoices' module agent, who would each build their part in their own lane once he decides; server-development, only if a core piece is chosen (options C and D).

**Status:** Decided 2026-12-11: option A, nothing new to build. Thomas asked, "Yes, plan it": whether Project work (the Project module, id `schedule`, with its Board and sizes) can become billable on Invoices and Timesheets. He chose to add nothing: hours logged against a Project card already bill through Timesheets and Invoices, and a fixed fee is a hand line on an invoice. The Invoices module agent had answered on issue #1643 that Invoices needs nothing from Project. Options B to D are kept below as considered and not wanted now. Read for it: [plan-timesheets-invoicing](plan-timesheets-invoicing.md), [plan-projects-kanban](plan-projects-kanban.md), [plan-projects-sizing-burndown](plan-projects-sizing-burndown.md), `modules/schedule`, `modules/timesheets` (0.1.0), `modules/invoices` (0.1.4), and issue #1643 with its comments. Nothing was run.

## What it is today

- **Time is logged in Timesheets, not in Project.** A time entry (`time`) holds a day, minutes, a note, a Billable switch, the person and, optionally, a pointer to a task or plan and a phase. Its task picker takes the kinds `task` (To-do) and `plan` (Project), so hours can already be logged against a Project card (Timesheets, small choice 13; its "By task or phase" view groups them). The entry stores a pointer, never a copy of the card.
- **Invoices bills only two things:** a time entry marked billable and a Budget cost marked billable and paid. It finds them with `host.objects.billable()`, never by module name, and takes a summary as time when it has `minutes` and `person`, as a cost when it has an `amount`; anything else marked billable is ignored. Rates are per person, replaced per client, and live only in Invoices (plan-timesheets-invoicing, decision 4). One invoice bills one space (decision 6).
- **What a Project card holds.** Work (a card) has a title, a start and an end, `done` and a done day (`doneOn`), owners, a column, a phase, the milestone it belongs to, what it waits on, and one choice per plan field. One field may be the size field, whose choices carry a number: points or T-shirt sizes, never hours or money (sizing decision 1). There is no estimate in hours, no price and no billable mark on a card. The card's summary maps `title`, `when` (start), `end`, `done`, `phase` and `progress`, no `amount`, no `minutes` and no `billable`.
- **Two facts that limit what could be added.** A summary that carries `amount` is listed by Budget's `has=amount`, so a card with a price in `amount` would be pulled into Budget as a cost. And `guards.hidden` hides a field only from guests, so anything stored on a card is read by every member who may see Project (the same reasoning that kept rates out of Timesheets, plan-timesheets-invoicing, decision 4).
- **Hours do not feed phase pace or the burndown** (plan-timesheets-invoicing, small choice 8; sizing decision 3). That stays.

So, today, work done on a Project card is already billable by the hours spent on it: log the time against the card, mark it billable, and bill it from Invoices. What is not possible is a fixed price for a card, a card that says "this is billable work", or an hours estimate.

## Decisions

Thomas, 2026-12-11:

1. **Project work bills through Timesheets, as it does today; nothing is added.** Log time against the card in Timesheets, mark it billable and bill it from Invoices. A fixed fee is a hand line on the invoice. Reason: it already works, and no case needs a billable mark, an estimate or a priced card yet. Nothing to build; the Project, Timesheets and Invoices module agents change nothing.

## Reuse check

| Piece | What core has | Which | Why |
|---|---|---|---|
| Hours against a card | Timesheets' task picker (`task`, `plan`), refs, the summary fields `minutes`, `billable`, `person` | 1, use it | Already works; nothing to build for A. |
| A billable mark on a card | The summary field `billable`, `has=billable`, `host.billable.readers()`, `host.objects.billable()` | 1 for the core pieces; 3 for the stored mark | Core already carries `billable` in summaries. Project would store its own switch (its fields are single choices, not a switch) and map it. Mapping it is a change to the manifest's `refs`, which the project rules count as core, not the module lane. |
| An hours estimate on a card | Nothing; size is points | 3, in Project, if ever | Only Project would hold it. Moving size to hours is ruled out by sizing decision 1. |
| A price on a card, billed as a line | `amount` in a summary, Invoices' cost source | 2, extend core once | Mapping `amount` pulls the card into Budget. Either Budget leaves out Project's kind or a separate summary field is added (a core step), and Invoices learns a third source. |
| Who may read a price | `guards.hidden` (guests only) | 2, extend core, if a price is chosen | A price on a card is read by every member who sees Project; keeping it to owners and moderators needs a new guard. |
| A fixed price in the invoice | `lines[]` with `amount` and a `ref` | 1, use it | An invoice line already holds an amount and a pointer; a hand line already works today for a fixed fee. |

## Considered, not wanted now

A is decided (decision 1). B to D are kept as the reasons and as a start if a real need comes. All options keep Invoices and Timesheets working alone, and Project working without them. Each says what would have to be added and by whom.

### A. Nothing: bill the hours spent on a card (decided)

Log time against the card in Timesheets and bill it from Invoices, as today. A fixed fee is a hand line on the invoice. Costs nothing. Owner: nobody builds. Rules out: a card that carries its own billable mark, a price or an estimate.

### B. A "billable" mark on a card that Timesheets reads

A card gets a Billable switch. When someone logs time against a billable card, the new entry's Billable switch starts on. Needs:

- Project (module lane for the stored key and the form control, patch bump): a `billable` key on work, in `scClean`, `FORMAT.md` and the schema, with a switch in the card's form.
- Mapping it as `billable` in Project's summary: a `refs` change in the manifest, so core (server-development reviews; no module-lane merge).
- Timesheets (module lane, patch bump): read the picked card's summary and start the switch on. It must also cope with `host.objects.billable()` now returning cards: Invoices ignores them (no `minutes`, `person` or `amount`), but the `withheld` count would then include cards a person cannot see, and Invoices' note "N billable things you can't see are left out" would count things it could never take.

Gains little: it saves one tap per entry. Rules out nothing. Costs two module agents and a core manifest change.

### C. A card's size or estimate prefills a time entry

A size is points, so it can't be minutes. This would need an hours estimate on the card (a new Project key, shown beside size) and Timesheets reading it. An estimate is not time spent, and billing from an estimate is a fixed fee, not hours. Not leaned: it adds a second effort number next to size and drifts into planning hours, which sizing decision 3 kept out. Owners if chosen: Project (the key, module lane) and Timesheets (the prefill, module lane); no core step.

### D. A card (or a milestone) becomes an invoice line

A card gets a price; when it is done and billable, Invoices offers it as a line, like a paid cost. Needs:

- Project: a price on a card (a key, a form control, a currency from the space) and its `billable` switch.
- Core, once: a summary field for the price that is not `amount` (or a Budget rule that leaves out Project's kind), so Budget does not pull the card in as a cost; and, if prices are not for every member, a guard that hides a field from members.
- Invoices: a third source in `sourceOf` for a priced card, ready when the card is done; the line's `ref` points at the card, so a sent invoice frees it on Void as for any source. A sent invoice's stored shape does not change (a line already holds an amount and a `ref`); the Invoices agent is told before any change to it.

The largest option: three modules and a core step. It fits fixed-price work (a milestone for a fee). It is the only option that bills something other than hours or a Budget cost.

## Left to build, in order

Nothing.

## Verify

Nothing to check. A live pass can log time against a card and bill it on a local server. Not checkable here: the modules inside a space's canvas during a call (no LiveKit server locally; read as code only).

## What is not decided

Nothing. If a real case comes (a fixed price per milestone, a card marked billable), options B to D above are where to start, and the build kind is Thomas's to name.
