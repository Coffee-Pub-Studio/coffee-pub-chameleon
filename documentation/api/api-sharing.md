# Shared pages and booking pages API

**Audience:** a developer calling the routes behind a Calendar share link or booking page, or building a module that shares a page.

A module can give a person a link anyone may open without an account. There are three kinds of link, all opened on `/shared/:token` and answered by `/api/shared/:token`:

- A **Vault link** shares files. Its routes are in [api-modules](api-modules.md).
- A **shared page** shares a read-only copy of a page a module built.
- A **booking page** lets a visitor book a time. A booking is a second kind of link, the one the visitor keeps to move or cancel.

The plans are [plan-shared-pages-rich](../plans/plan-shared-pages-rich.md), [plan-share-link](../plans/plan-share-link.md) and [plan-booking-pages](../plans/plan-booking-pages.md). Each route was read from `server/page-share.js`, `server/booking.js` and `server/share-links.js`. None was called live for this page.

Every `:id` below is a module's id. The token in a link is in the answer that makes it, and after that only in the answer to its maker's `GET .../address`. No list, export or other answer holds it. It is kept as its SHA-256 and sealed with the server's secrets key.

## The signed-in routes

Routes for people use a session. Common refusals:

| Status | Error | When |
|---|---|---|
| 401 | `Sign in first.` | No session. |
| 403 | `The access key can't ...` | The request used a stream key. |
| 403 | `Guests can't ...` | A guest. |
| 403 | `An agent can't do that.` | An agent's token. |
| 404 | `There is no such module.` | The module is off or does not offer this. |

### Shared pages

A module that declares `share.page` in its manifest offers these. They need `?space=<space id>` and the module's `share` permission in that space. 403 `Your role can't do that in <module>.` without it; 404 `There is no such space.` for a space the person cannot enter.

| Route | What it does |
|---|---|
| `GET /api/modules/:id/shared-pages?space=&about=` | 200 `{ links: [link] }`. `about` keeps only links about one object (an id of letters, digits and `_ : . -`). |
| `POST /api/modules/:id/shared-pages?space=` | Body `{ name, days?, password?, about?, included, leftOut, document }` as JSON up to 1 MB. `days` is 7, 30, 90 or `null` for never (default 30). `document` is checked field by field against the one shape, then every block whose kind is not in `included` and every row in `leftOut` is dropped. 201 `{ link, token, url }`, where `url` is `/shared/<token>`. 400 with the sentence for what is wrong, 413 over 1 MB, 429 `There are already 20 links here. Turn one off first.` |
| `PUT /api/modules/:id/shared-pages/:lid?space=` | Updates a link: `included`, `leftOut` and `document` are required; `name` and `about` are optional. Only the person who made the link. 200 `{ link }`. 403 `Only the person who made this link can update it.`, 404 `There is no such share link.` |
| `GET /api/modules/:id/shared-pages/:lid/address?space=` | **Copy link**: the address of a link already made. Only the person who made the link, and only while it opens. 200 `{ url }`, where `url` is `/shared/<token>`, with `Cache-Control: private, no-store`. 403 `Only the person who made this link can copy it.` for anyone else, an owner, the admin and a moderator included. 404 `There is no such share link.`, also once it has ended or is turned off. 409 `This link can't be copied again. Make a new link to get one you can copy.` for a link made before addresses were sealed, or whose sealed copy can't be read with this server's key. 409 `This link doesn't open right now, so it can't be copied.` |
| `DELETE /api/modules/:id/shared-pages/:lid?space=` | Turns a link off. The maker, an owner or the admin, or a moderator of the space. 200 `{ ok: true }`. 403 for anyone else, 404 `There is no such share link.` |

A `link` is `{ id, name, about, by, at, updated, ends, hasPassword, opened, included, leftOutCount, canTurnOff, canCopy }`. `canCopy` is true when the person asking made the link and its address can be copied again. The password and the token are never returned.

### Booking pages

A module that declares `booking` offers these, while **booking pages** is on in the environment's settings and the module's booking hook is approved. The person may publish when they are an owner or the admin, or a member with the module's `booking` permission; never a guest or an agent. Pages and bookings belong to the person: nobody else's are listed. `?space=<id>` narrows a list to one space the person is in.

| Route | What it does |
|---|---|
| `GET /api/modules/:id/booking-pages?space=` | 200 `{ pages: [page] }`. |
| `POST /api/modules/:id/booking-pages` | Body: the page fields below; `title` and `showAs` are required. 201 `{ page, url, embed }`, where `url` is `/shared/<token>` and `embed` is `/embed/<token>`. 400 with the sentence, 429 at 10 pages. |
| `PUT /api/modules/:id/booking-pages/:pid` | Changes the fields sent. The page's `space` cannot change after it is made. 200 `{ page }`. 404 `There is no such booking page.` |
| `GET /api/modules/:id/booking-pages/:pid/address` | 200 `{ url, embed }`. 409 when the address can't be shown again; make a new one. |
| `POST /api/modules/:id/booking-pages/:pid/new-address` | Makes a new address; the old one stops working. 200 `{ url, embed }`. |
| `DELETE /api/modules/:id/booking-pages/:pid` | 200 `{ ok: true }`. |

The page fields: `title` (80 characters), `description` (1,000), `showAs` (60), `space` (on make only; `null` for none), `on` (true or false), `lengths` (1 to 4 meetings of 10 to 240 minutes in steps of 5), `step` (15, 30 or 60), `tz`, `hours` (up to 4 spans a day for each of `mon` to `sun`, as `HH:MM`), `before` and `after` (0 to 120 minutes), `notice` (0 to 14 days, in minutes), `ahead` (1 to 90 days), `perDay` (1 to 20, or `null`), `blocks` (`{ external, spaces }`: the person's other calendars and spaces that block time), `place` (300), `questions` (up to 5 of `{ id?, label, long, needed }`) and `origins` (up to a few websites, each `https://host`, that may frame the embed). A page answers with these, plus `id`, `at`, `updated`, `opened` and `coming` (bookings still ahead).

### Bookings

| Route | What it does |
|---|---|
| `GET /api/modules/:id/bookings?from=&to=&space=` | 200 `{ bookings: [{ id, page, pageTitle, space, start, end, name, email, answers, state, by, note }] }`, soonest first. `from` and `to` are days, `YYYY-MM-DD`. 400 for a bad date or `to` before `from`. |
| `DELETE /api/modules/:id/bookings/:bid` | The person cancels a booking; the body may carry `{ note }` (300 characters) for the visitor. 200 `{ ok: true }`. 404 `There is no such booking.`, 409 `This meeting is cancelled.` |

A visitor's details are kept for 30 days after the meeting or its cancelling.

## The routes a visitor uses

These need no sign-in. Anything the token does not match, or a link that has ended, answers 404 `{ error: "This link has ended.", ended: true }` the same way, and a stranger who keeps guessing is counted and gets 429. A link with a password answers 401 `{ error: "This link needs its password.", password: true }` until `POST /api/shared/:token/unlock` (see [api-modules](api-modules.md)). Another kind's route on the wrong link answers as an ended one.

| Route | What it does |
|---|---|
| `GET /shared/:token` | The page a visitor sees. |
| `GET /embed/:token` | The same booking page for a person's own website, framed only by the websites in its `origins`. Anything else gets the same 404 as an ended link. |
| `GET /embed.js` | The script a website adds to place that frame. Public, cached for a week. |
| `GET /api/shared/:token` | For a shared page: 200 `{ kind: "page", name, by, made, ends, document }`, and the link counts as opened. For a booking page: `{ kind: "booking-page", title, description, showAs, lengths, step, tz, ahead, questions, origins, stamp }`. For a visitor's booking: `{ kind: "booking", title, showAs, start, end, place, length, state, cancelledBy, note, name, canChange, canMove, stamp }`. `by` is the maker's first name. |
| `GET /api/shared/:token/slots?from=&to=&length=&tz=` | Free times: 200 `{ slots: [ISO time] }`. `from` and `to` are days, at most 42 days apart. `length` is one the page offers (a booking page only; a visitor's own booking uses its own length and counts its own time as free, and gets none once it can no longer be moved). `tz` changes the zone the days are read in. 400 `from and to are dates, such as 2026-12-01.`, 429 over 60 asks a minute from one address. |
| `POST /api/shared/:token/book` | Body `{ start, length, name, email, answers?, tz?, stamp, website }`. `stamp` is the signed value the page answer gave, which must be 3 seconds to an hour old; `website` is a hidden field a person never fills and must be empty. `answers` is an object by question id. 201 `{ booking: { title, showAs, start, end, place }, manage, calendarFile }`: `manage` is the visitor's own link, `calendarFile` its `.ics`. 400 `That could not be booked. Reload the page and try again.` for a bad stamp or field, 409 `That time was just taken. Pick another.`, 429 over 5 an hour from one address or 30 a day for the page. |
| `POST /api/shared/:token/move` | On a visitor's own booking. Body `{ start, stamp }`. 200 `{ booking }`. 403 `This meeting can no longer be changed here.` once the page's notice time has passed, 409 when it is cancelled or the page is gone, as for `book` otherwise. |
| `POST /api/shared/:token/cancel` | On a visitor's own booking. 200 `{ ok: true }`. Same 403 and 409. Moves and cancels are limited to 10 an hour for one link. |
| `GET /api/shared/:token/calendar.ics` | A calendar file with the one meeting, as a download. 409 `This meeting is cancelled.` |

The person who owns the page gets a bell line for a new, moved or cancelled booking, when the module's `notify` hook is approved.
