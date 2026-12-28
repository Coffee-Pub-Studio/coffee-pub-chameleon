# The shared walk

**Audience:** a developer changing how Today, Search or a project's Dashboard read objects, or a module author who wants to know how a kind of object gets onto them.

Today, Search and the Dashboard all need the same thing: the objects a person may read, in the spaces they may enter, as short summaries. They read it through one piece, `server/today-walk.js` ("the walk is Today's", [plan-project-dashboard](../plans/plan-project-dashboard.md), "Where its data comes from"). This page is its shape and the reasons. The contracts are in [api-today](../api/api-today.md), [api-search](../api/api-search.md) and [api-dashboard](../api/api-dashboard.md).

## A read at request time, not data pushed by modules

No module sends Today, Search or the Dashboard anything. There is no registry that modules write to, no index and no copy of anyone's data. When a page asks, the server reads the modules' stored objects itself, works out the answer and sends it. Nothing is read when nobody asks, and no module code runs.

## A module joins by its manifest

Core names no module. A kind of object takes part because its `module.json` says so, under `refs.produces[]` ([api-modules](../api/api-modules.md), "`refs.produces`"):

- `summary` maps the stored fields to the summary's fields: `title`, `subtitle`, `when`, `end`, `allDay`, `done`, `doneAt`, `category`, `place`, `text` and the others in that list.
- `summary.done` says which stored field is "done". Work for Today's overdue and due rows, the Dashboard's work split, its areas and its pace all need it. `doneAt` makes the object done once a time has passed.
- `dated` says the kind's objects have days (and a repeat), so Today can list them on their day.
- `today` says what the kind gives: `on`, `due`, `answer`, `people`, `finished` and `ready` ([api-today](../api/api-today.md), "The manifest's `today` block").
- `summary.text` makes a kind's own words searchable.

A module installed later, or uploaded, takes part the same way, with no change to core. A kind with none of these gives nothing. A bad block refuses the install, so the walk never meets one.

## What the walk does

`makeWalk(deps)` gives each reader the same pieces. The main one is `walk(user, { only, kinds }, visit)`: for every readable object of the wanted kinds it calls `visit.row` once, and `visit.door` once for each module the person may read in a space. Each reader chooses what it keeps:

- **Today** (`server/today.js`) walks every space the person may enter, for the kinds with a `today` block.
- **Search** (`server/search.js`) walks the same spaces for every kind, with the objects' own words for kinds that name `summary.text`, and the person's own objects that are in no space.
- **The Dashboard** (`server/space-dashboard.js`) walks one space twice: as Today does, for the person (the You card), and for everyone's objects there (the project's state, who is on what, what needs attention).

Because they share the walk, they cannot disagree about what a person may see.

The same piece also reads who is in each space now (`hereOf`, from the live register): `{ here, inCall, faces }` for each space, never the person themselves or a guest's face, at most five faces with the people on the call first, then the rest in the order they came, each face saying `onCall`. Today and the Dashboard use it, and the left column's cards draw those five faces (`FACE_MAX` in `public/space-people.js`; #2039, #2042). `tools/check-today.mjs` runs the real `hereOf` for this (#2046).

## Who sees what

The scoping is done in the walk, per person, and no reader decides it again:

- Only spaces the person may enter, and only modules on there that their role reads (`readableSpacesOf`, `refScope`).
- A stored field kept from the person (`hiddenFor`) is never read, so a summary, a title or a snippet cannot carry it.
- A copy whose original the person may not see is left out (`copySight`), and a copy and its original count once.

A space they cannot enter, or a module their role cannot read, gives nothing to any reader.

## The row cache

Reading every object of every kind on every request would be slow, so `keptRows` keeps a kind's summaries for one place (a space, the environment or the person's own) with `moduleData.memo`. A kept set is thrown away when that module's data in that place is written, when the module's version, the kind's key or its `today` block change, or after 10 minutes at most (`KEEP_MS`). The summaries are made after the person's hidden fields are taken out, and the list of those fields is part of what the kept set is checked against, so one person's set is never handed to someone who may read more or less. A library's files are never kept, since which of them a person may see is theirs alone. Rows that carry the objects' own words are kept apart, so Today and the Dashboard never hold them.

## The limit

One request looks at no more than 50,000 stored objects (`SCAN_MAX`) when it is a search or reads what changed. Past it the rest is not read. Search says so with `cut`, and also answers `next`, the first project not read; the page asks again with `after=<next>`, which reads the next block of up to the same limit and answers only that block's rows (**Keep searching**, [api-search](../api/api-search.md)). The objects in no project are read in the first block only.

## Search speed

`node tools/search-speed.mjs [--size small|medium|large]` measures `GET /api/search`. It is a measurement, not a check: it is not in `npm run check` and asserts nothing. It makes a throwaway data folder under the system temp directory (20 spaces; 200, 1,000 or 4,000 made-up objects in each, over To-do, Research, Documents, Travel and Project), starts the server on it on a spare port, signs in as a member, times a common word, a rare word, a word only in an object's own text and a word nothing has (first page, and the whole Keep searching chain), and stops the server by its process id. `--keep` keeps the folder, `--port N` picks the port.

The numbers below are from synthetic data on a 4-core cloud container, not a real data folder; a real install, with longer texts and other modules, will differ. Median of 5, milliseconds, a warm server (the row cache is filled).

| Objects | Common | Rare | Text only | No match | Whole chain (common) | First search after start | Memory after |
|---|---|---|---|---|---|---|---|
| 4,000 | 173 | 159 | 165 | 156 | 173 | 257 | 162 MB |
| 20,000 | 223 | 180 | 189 | 177 | 223 | 400 | 194 MB |
| 80,000 | 225 | 172 | 177 | 165 | 374 (2 blocks) | 574 | 299 MB |

What it shows: a search costs about 160 ms before it reads one object. The no-match word at 4,000 objects (156 ms) costs about the same as at 50,000 objects read (165 ms). The cost is per space and module, not per object: a profile of 15 searches shows the time in `modules.manifestOf` (it stringifies the environment's words for its cache key on every call), `words.resolve` and `store.resolvedWords`, reached from the walk's `shownModule` for each space and module. `space=yours` answers in 4 ms, so the walk's setup is the cost. See the report for the proposed fix; it is not built.

## Checked

`tools/check-today.mjs`, `tools/check-search.mjs` and `tools/check-space-dashboard.mjs`. This page was written from `server/today-walk.js`, `server/search.js` and `server/space-dashboard.js` on `90a875cf`, and read again against `main` at `3c17743c` for the limit and `hereOf`, as code. The checks were not run for it.
