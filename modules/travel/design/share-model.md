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
  linked:  { [id]: { title, sub, module } },  // ONLY the pointers whose summary this viewer could read
  names:   { [personKey]: 'Name' },
  markers: { [markerType]: 'Label' },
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

- `shareList(plan, choice)` is what the sheet lists: `{ from, to, allDays, days: [{ day, objects: [{ id, title, label, time, day }] }], unscheduled }`.
- `shareView(plan, choice)` is what is printed:
  `{ from, to, details, days: [{ day, phase: { id, label } | null, phaseStarts, entries }], unscheduled: [entry], count, left }`.
  An entry is `{ id, kind, type, label, title, span?, time, until, untilDays, checkOut?, nights?, place, from, to, carrier, facts, ref?, reservedAs?, notes?, cost?, people? }`.
  Times are `HH:MM`, worded by the caller on the viewer's clock; `cost` is `{ amount, estimate, paidBy }` (a name).

## What the rule never lets out

- A pointer to another module's object whose summary the viewer could not read (gone, hidden, unreadable): never listed.
- Files (tickets, confirmations): never included, not even a pointer or a name.
- A marker between the days (`lane`).
- A detail kind that is off, on every object. A note's own words count as the note, not as a "note on" it, so they stay.
- A round trip's return repeats its outbound's reference but never its cost.
- It only narrows. The caller must hand it only what the viewer may read: on a page, the server has already removed the
  fields kept from guests (`guards.hidden`: cost, estimate, confirm, paidBy). A server route for a link must do the same
  cut for the person who made the link, and must never hand it more than that person could read.

## Open questions for the plan

1. A standing link: should objects added after the link was made be shared (`leave`, as now) or not until chosen (an
   `only` list)? The second is the safer default for privacy.
2. Whose view does a link show: the view of the person who made it, frozen, or theirs at the time it is opened?
3. A stay's type of accommodation (a hotel's room) is not printed: its stored field's name is one `check-names` keeps out of
   new code.
