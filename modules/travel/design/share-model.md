# What to include: the one rule for print and a share link

**Audience:** the project manager planning "Share this itinerary" (a read-only link, no account; issue #339), and whoever
changes the Itinerary's print view. Code: `src/travel-lib-share.js`. Test: `test/check-travel-share.mjs`.

The print view uses this rule today. A share link should use the same rule, so that "what the person chose" means the same
thing on paper and behind a link. The file is pure (no page, no host, no network) and is one of the module's `travel-lib-*.js`
libraries, so the server's action runner already loads it beside the page's copy: a server route could run the same code.

## Input: `plan`

```
{
  items:   [object],        // the plan's objects as the viewer holds them (cleanItem), each with
                            //   date: the day it is on (a pointer: its object's day) or null (on the line, Unscheduled)
                            //   time: its time (a pointer: its object's time) or null
  days:    ['YYYY-MM-DD'],  // the plan's days in order
  linked:  { [id]: { title, sub, module, icon } },  // ONLY the pointers whose summary this viewer could read
  names:   { [personKey]: 'Name' },
  markers: { [markerType]: 'Label' | { label, icon } },
  bands:   [phase band]     // host.util.phaseTimeline(), [] without phases
}
```

## Input: `choice`

```
{ leave: [objectId], details: { refs, people, notes, costs }, from: 'YYYY-MM-DD' | null, to: 'YYYY-MM-DD' | null }
```

- `shareDefaults()`: nothing left out; `refs` and `people` on, `notes` and `costs` off (Thomas, 2026-12-01); every day.
- `shareChoice(raw)` reads a choice strictly: a detail that is missing or not `true` is off; odd ids and days are dropped.
  Keep a stored choice in this shape.
- `leave` lists what is left out, so an object added later is included. For a standing link this may be the wrong way round
  (see Open questions).

## Output

- `shareList(plan, choice)` is what the sheet lists: `{ from, to, allDays, days: [{ day, objects }], joints: [{ after, place, next, objects }], unscheduled }`,
  each object `{ id, title, label, time, day }`.
- `shareView(plan, choice)` is what is printed:
  `{ from, to, dayCount, total, details, days: [{ day, n, phase: { id, label } | null, phaseStarts, entries }], joints: [{ after, place, next, entries }], unscheduled: [entry], people, count, left }`.
  `n` is the day's place in the plan ("Day 3 of `total`"); `people` the names on the printed objects (only with Who is on it on).
  An entry is `{ id, kind, type, icon, label, title, span?, time, until, untilDays, minutes, route, checkIn?, checkOut?, checkOutTime?, nights?, place, carrier, facts, ref?, reservedAs?, notes?, cost?, people? }`.
  `route` is `{ fromCode, from, toCode, to }` for a journey, else null. `icon` is the SDK icon the app uses for that kind.
  Times are `HH:MM`, worded by the caller on the viewer's clock; `cost` is `{ amount, estimate, paidBy }` (a name).
- **Markers between the days** (`lane`) are in `joints`, in line order: `place` is `head` (before the first day), `between`
  (`after` and `next` are the days either side) or `end` (after the last day). A joint is in the range when the days on both
  sides of it are; the head when the plan's first day is; the end when its last day is. They can be unticked like any object.
- A stay's kind of accommodation ("Double") is put after its place, on its first day. It reads the stored `roomType`, which
  `check-names` flags until an allowance is added in `tools/check-names-allow.json` (the project manager's).

## What the rule never lets out

- A pointer to another module's object whose summary the viewer could not read (gone, hidden, unreadable): never listed.
- Files (tickets, confirmations): never included, not even a pointer or a name.
- A detail kind that is off, on every object. A note's own words count as the note, not as a "note on" it, so they stay.
- A round trip's return repeats its outbound's reference but never its cost.
- It only narrows. The caller must hand it only what the viewer may read: on a page, the server has already removed the
  fields kept from guests (`guards.hidden`: cost, estimate, confirm, paidBy). A server route for a link must do the same
  cut for the person who made the link, and must never hand it more than that person could read.

## Open questions for the plan

1. A standing link: should objects added after the link was made be shared (`leave`, as now) or not until chosen (an
   `only` list)? The second is the safer default for privacy.
2. Whose view does a link show: the view of the person who made it, frozen, or theirs at the time it is opened?
3. Objects added later are ticked by default (Thomas, 2026-12-01): the sheet always starts with everything ticked. For a
   standing link the same `leave` list keeps that rule.

## The document: one structure for paper and a share page

The printed page is built from these templates in `src/travel.html` and styled by `src/travel-lib-print.css` (theme tokens,
the app's fonts, light on paper). Nothing in the look depends on print, so a share page can use the same markup and stylesheet
and only leave out the `@media print` block. A share page should take the stylesheet and the templates as they are.

```
section.tdoc                                       the document (max 760 px wide; below 520 px the phone layout)
  div.tdoc-head                                    tpl-print-head
    p.tdoc-eyebrow   h1.tdoc-title   p.tdoc-dates   p.tdoc-meta     (room after it for a later "Shared by ..." line)
  div.tdoc-divider[data-place=head|between|end]    tpl-print-lane: a marker between the days
    span.tdoc-divider-mark > .ic, .tdoc-divider-where, b.tdoc-divider-title, .tdoc-divider-note
  section.tdoc-day[data-day]                       tpl-print-day (.tdoc-day-undated for Unscheduled)
    div.tdoc-dayhead
      div.tdoc-date > b.tdoc-date-num, .tdoc-date-mo
      div.tdoc-dayinfo > p.tdoc-dayline (.tdoc-daypos "Day 3 of 10", .tdoc-phase), h2.tdoc-dayname, p.tdoc-daysum
    ol.tdoc-entries > li.tdoc-entry[data-kind][data-span]     tpl-print-entry
      div.tdoc-when > b (time), span (until)
      div.tdoc-rail > span.tdoc-badge > .ic (the kind's icon)
      div.tdoc-body > .tdoc-kind, h3.tdoc-name, p.tdoc-sub,
                      div.tdoc-pass (a journey: .tdoc-end, .tdoc-flight, .tdoc-end-to),
                      div.tdoc-stay (a stay's first day: .tdoc-stay-cell, .tdoc-nights, .tdoc-stay-out),
                      div.tdoc-chips > span.tdoc-chip (.tdoc-chip-code for a booking reference) > .tdoc-k, .tdoc-v
                      p.tdoc-people, p.tdoc-notes
```

On paper: days flow one after another, and a day moves to the next page only when it would not fit in what is left of this one; the header, a day's heading, an object and a divider are never split,
and a day's heading is kept with its first object.

## Share link (built 2026-12-02)

The link uses this rule through `shareDocument(view, wording)`, which words `shareView`'s answer as the server's document (plan-share-link.md):
sections for each day (with the markers between days in their place and "Not on a day yet" last), rows for each object, lines tagged
`plan`, `address`, `refs`, `people`, `notes` or `costs`. `shareKinds()` is the sheet's list; `shareDefaults('share')` starts a link with
only the plan. Two details were added for it and print uses them too: **Street addresses** (`address`, apart from the place) and
**From other modules** (`links`, the pointers). A ticket's seat and class are booking references, not the plan. Open: whether a stay's
street address should start on for a link (it starts off).
