# Booking Pages Plan

**Audience:** Thomas decides every open question below. server-development builds the booking engine, the public routes, the embed headers, the WordPress plugin's build tool and the checks; experience-design builds the public booking page, the SDK calls and the embed snippet; the Calendar module agent builds the set-up view and draws bookings on the Calendar; quality-assurance reads the public routes as a security change; content-manager documents.

**Status:** steps 1 to 9 are on `main` (server, public page, SDK, the Calendar's set-up view, the embed and the WordPress plugin; steps 1 to 4 in #1394, the embed in #1400, the plugin in #1402, the Calendar's set-up view from 1.24.58, #1403). Agreed 2026-12-01 for steps 1 to 7 as try builds; steps 8 and 9 were built after. On 2026-12-05 Thomas decided that booking is per space (decision 5): steps 10 and 11 below are agreed and not built. The mail plan stays later and is not decided. Drafted by product-planner from Thomas's request of 2026-12-01: "I think we have a new bit of functionality that we need to add to our server. I think this will be an extension of the calendar module. We need a way for a user to be able to post some sort of a schedule time with me tool to their own websites, via an email link that would load something on our site, possibly, and as a WordPress plug-in." In this plan the feature is called **booking pages**: a person publishes when they are free, and a visitor with no account picks a time and books it. It goes into [TODO](../TODO.md) with the build.

**What was read.** `CLAUDE.md`; [plan-share-link](plan-share-link.md) and its code on `main` (`server/share-links.js`, `server/page-share.js`, `public/shared.js`); [plan-google-calendar](plan-google-calendar.md) (Part 2, other calendars); [plan-space-calendars](plan-space-calendars.md) (busy times, decisions 5, 7, 9 and 14; steps 6 and 7 not built); [plan-calendar-destination](plan-calendar-destination.md); [plan-environments](plan-environments.md) (the decision on email); [api-modules](../api/api-modules.md) ("Share links", "Actions the server carries", "Calendar feeds"); [api-module-sdk](../api/api-module-sdk.md) ("Storage", "Reminders and notifications", "A person's other calendars"); [architecture-modules](../architecture/architecture-modules.md) (permissions and the Roles grid); [architecture-overview](../architecture/architecture-overview.md) (`TRUST_PROXY_HOPS`). In code: `server/external-calendars.js`, `server/ics.js`, `server/ics-read.js`, `server/access-requests.js`, the framing rules and `feedEvents()` in `server/index.js`, and the Calendar's `module.json` (1.24.55).

## What it is today

- **Nothing takes a booking.** No route accepts a write from someone with no account. Every public route today only reads: the shared door (`/shared/<token>`), the calendar addresses (`/feed/<token>.ics`) and the keyed pages.
- **A public, no-account link exists** (`server/share-links.js`, on `main` since #1379). It has the token (32 random bytes, kept only as a hash), `LinkRecords` (one file per module and space), the end or no end, **Turn off**, the opened count, the limits per address and per link (`Window`), the headers that forbid indexing, framing, caching and a referrer, and the one answer "This link has ended." for every link that does not open. A kind of link adds its own routes under `/api/shared/<token>/...` through `mountSharedDoor`'s `routes`. Two kinds use it: the Vault's files and a module's shared page (`server/page-share.js`). Its records are held per space; nothing is held per person.
- **The public page is never framed.** `PAGE_CSP` ends in `frame-ancestors 'none'` and every shared page sends `X-Frame-Options: DENY`. Nothing on the server lets another site frame a page of ours: the shell is `DENY`, and the framed pages are `SAMEORIGIN`.
- **A person's other calendars** (`server/external-calendars.js`): up to five private calendar addresses per person, read every 30 minutes into memory only, 30 days back to 180 days ahead, and only for someone seen in the last 14 days. A module reaches them through the `external` hook, for the person themselves only. The rule in [plan-google-calendar](plan-google-calendar.md) is that their events are "never seen by anyone else"; [plan-space-calendars](plan-space-calendars.md) decision 5 made one exception, busy blocks with no detail, shared into a space.
- **Busy times are planned, not built.** [plan-space-calendars](plan-space-calendars.md) step 6 (reading `TRANSP`, merging and rounding busy blocks, the `busy` hook) is not on `main`. Booking pages need the same merging.
- **The Calendar's events** are module data in the environment and in each space. An event has `title`, `start`, `end`, `allDay`, `tz`, `repeat` and `by`; it has no people invited. The server already reads every event a person may read, across spaces, for their calendar address (`feedEvents()` and `readFeed()` in `server/index.js`). The Calendar has no personal scope for events.
- **Calendar files.** `server/ics.js` writes a calendar file (`buildCalendar`, time zones, escaping); `server/ics-read.js` reads one.
- **Notices.** The `notify` hook gives a toast and an unread count to a person in the product (`host.notify`, kept up to 50 for people away). The Calendar has it.
- **No mail.** The server has no code that sends email. [plan-environments](plan-environments.md) decided, for later, that email goes out through the host's mail server under the environment's own sender name; nothing of it is built.
- **No proof that a form was filled by a person.** No captcha, honeypot or proof of work exists anywhere. The strict page policy forbids outside scripts, so an outside captcha service cannot load on the public page without widening it.
- **No WordPress code** and no folder for anything that is not a module.

## Thomas's direction

Not yet decisions; recorded so they are not lost.

- **It extends the Calendar** ("I think this will be an extension of the calendar module"). Question 1 asks him to confirm the split this plan leans to: the person's side in the Calendar, the engine in core.
- **Three ways in:** a link a person can send by email (a page on our site), something on their own website, and a WordPress plugin.

## Decisions

Thomas, 2026-12-01, by his clickable choices (each the planner's lean):

1. **Where it lives (question 1):** the engine in core, the set-up and drawing in the Calendar. It matches his direction, and the public writes, frames and limits must be core anyway.
2. **What blocks time (question 8):** bookings, the other calendars the person ticks, and the timed events of the spaces the person ticks. This includes his yes to a second exception to the rule in [plan-google-calendar](plan-google-calendar.md) that other calendars are seen by nobody else: only free or busy leaves, never details (see "Where this meets earlier decisions").
3. **How long visitor details are kept (question 6):** 30 days after the meeting or its cancelling.
4. **Build kind (question 12):** try builds, steps 1 to 7, with the link only. No email, no embed and no WordPress plugin yet; steps 8 and 9 and the mail plan stay later and are not decided.

5. **Booking is per space, reading A (Thomas, 2026-12-05, recorded on #1389 by the Calendar module agent; "Go for it" on the lean for other calendars).** Each space's Calendar gets its own booking pages, set up from that space's Calendar and not from the aggregated environment view. The page is still the person's own and starts from that space. Why: a person in three mentoring spaces (early career, leaders, friends) needs people to book with them in the right one, and the environment view does not know which. This reverses three lines this plan had: "Nothing in any space", "a page is a person's, not a space's" and "a page for a space" as later scope. What it commits to:
   - A page has an optional `space`: a space id the person is in, checked as `blocks.spaces` is. It is set when the page is made and not changed after, and refused for the Lobby and for a space the person is not in. It is kept on the page and on each booking record.
   - A page made with a `space` and no `blocks.external` gets the person's own other calendars as its default, as a page made on the environment page does today. The rule in [plan-google-calendar](plan-google-calendar.md) stands for what a space's frame can read: other calendars are shown nowhere inside a space.
   - `host.booking.pages({ space })` answers one space's pages, and `host.booking.bookings` takes the same filter. Without it, both answer as today.
   - Left out, still later: the guest way into the space on booking (question 11).

**Taken by the project manager as small choices, flagged for Thomas to correct.** Thomas did not answer questions 2, 3, 4, 5, 7, 9, 10 and 11, so under his rule (for a small choice take the planner's lean, write it down and say so) the leans stand:

- Question 2: no mail in the first version; a notice to the person, plus a calendar file and the private link for the visitor.
- Question 3: a meeting is drawn on the person's Calendar from the booking records and in their own calendar address.
- Question 4: an owner's switch, off at first, plus a Calendar permission off for members.
- Question 5: the address is `/shared/<token>`.
- Question 7: framing only for sites the person lists, up to five (affects step 8, later).
- Question 9: a honeypot, a time stamp and limits; no proof of work now.
- Question 10: the plugin as a zip on a GitHub release (affects step 9, later).
- Question 11: the place is text the person writes.

## Reuse check

What core has for each piece, and which of the three it is: (1) use it, (2) extend core once and move the copies onto it, (3) build it in the module.

| Piece | What core has | Which | Why |
|---|---|---|---|
| The public address, its token, **Turn off**, the opened count, "This link has ended." | `server/share-links.js`: `LinkRecords`, `mountSharedDoor`, `newToken`, `tokenHash` | 2, extend | Records are held per space today. A booking page is a person's, even when it starts from a space (decision 5): `LinkRecords` gains a holder that is a person (`person-<key>.json`), once, and the two new kinds of link use it. A third token store would be a third copy of security code. |
| Showing the address again to its maker | Calendar addresses and share links show a token once only; other calendars keep an address sealed (`open(sealed)` in `server/external-calendars.js`) | 2, extend | A booking page's address is meant to be pasted again and again (a signature, a site). Keep the token sealed beside its hash so its maker can copy it again, with the existing sealing; lookup stays by hash. |
| Limits per address and per link | `Window` and `TRIES` in `server/share-links.js`; `TRUST_PROXY_HOPS` | 1, use | Booking counts are new keys in the same windows, so a stranger gets no extra tries for there being several kinds. |
| No indexing, no caching, no referrer | `PAGE_HEADERS`, `API_HEADERS` | 1, use | As they are. |
| Being framed by the person's own site | Nothing: every public page is `frame-ancestors 'none'` | 2, extend | One embed answer in the shared piece: the same page file with `frame-ancestors` set to the origins the person listed, for booking page links only. Any later kind that may be embedded uses it. |
| The public page | `public/shared.html` and `public/shared.js`, drawing by `kind` | 2, extend | Two new kinds, `booking-page` and `booking`. No module code runs on a public page (the page policy forbids it), so the page is core's. |
| Free and busy | Busy merging is planned in [plan-space-calendars](plan-space-calendars.md) step 6, not built; the zone helpers in `server/ics.js` (`instantOfWall`, `offsetAt`) | 2, build once in core | One pure `server/busy-times.js` turns calendars into busy blocks and blocks plus working hours into free times. Busy times step 6 uses the same file, so it is written once. |
| The person's other calendars | `server/external-calendars.js` (`eventsFor`) | 2, extend | Use `eventsFor` as it is. One change: a person with a live booking page is read on the timer as if seen, or their free times go stale after 14 days away. |
| The person's events in the product | `readFeed()` with their rights, as their calendar address reads them | 1, use | It already reads every event a person may read, space by space, with the module's own rules. |
| Writing the visitor's calendar file | `server/ics.js` `buildCalendar` | 1, use | One event, the same escaping and zones. |
| Telling the person a booking came in | The `notify` hook's notice to one person | 1, use | Already a toast and an unread count, kept while they are away. |
| A check and a write that cannot be split by a second visitor | The synchronous check-then-write pattern in `server/access-requests.js`; synchronous `writeAtomic` in `server/share-links.js` | 1, use the pattern | Node runs one request's synchronous code to the end, so a check and a write with no wait between them cannot interleave. |
| Who may publish | Module permissions in the Roles grid; owner switches in the Calendar's **Calendar sharing** section | 1, use | A new Calendar permission and a new switch in the section that exists. |
| The set-up form | `host.ui.editor`, `host.ui.timeField`, `.sdk-switch`, `host.menu.show`, `host.toolbar.set` | 1, use | No new drawn pieces for the form. |
| Drawing bookings on the Calendar | The Calendar's drawing of other calendars (muted, tagged, only to the person) | 3, in the Calendar | Only the Calendar draws its own grid. The SDK call that answers the bookings is core. |
| Mail | None | Not in the first version (question 2) | See "What happens after a booking". |
| The WordPress plugin | None | Its own folder outside `modules/` | It is not a module and never runs on our server. |

## The options

### 1. Where it lives

- **A. Engine in core, set-up and drawing in the Calendar.** Core holds the records, the public routes, free times, the lock, the limits, the embed headers and the public page. The Calendar holds the set-up view and draws bookings, through new SDK calls. Costs: most of the work is core and gets the core rules (checks green on `main`, a security read before a feedback or production build). Rules out: nothing; any module could later offer booking pages through the same manifest key.
- **B. A new Booking module.** The same core work (public routes and records are core whatever the module), plus a module with its own set-up and its own list. Costs: a second place a person looks for their meetings; Thomas's direction is the Calendar.
- **C. All in core, no module.** Set-up on Profile's Calendars tab. Costs: Profile grows a large form; the meetings still have to show on the Calendar.
- **Lean: A.** It matches Thomas's direction, and the parts that must be core (public writes, frames, limits) are core in every option.

### 2. The person's side: what a booking page holds

- **A first version:** a title and a short description; the name visitors see (their first name at first); one to four lengths (for example 30 and 60 minutes); start times every 15, 30 or 60 minutes; working hours per weekday, one or more spans a day, in the page's own time zone; a gap before and after each meeting; the least notice (for example 4 hours); how far ahead (up to 90 days); at most N meetings a day (optional); which calendars block time; a place (free text: an address, a phone number or a call link they paste); up to five questions for the visitor (short or long answer, needed or not). Name and email are always asked.
- **Later:** single days off or extra hours on a date; a different set of hours per length; a page a space owns for a group (a page that starts from a space but stays a person's is decision 5).
- **Lean: the first version as above.** Days off are covered meanwhile by an all-day event marked busy in another calendar.

### 3. What blocks time

- **A. The person's bookings, plus the other calendars they tick on the page (all ticked at first).** Costs: other calendars are read every 30 minutes, so a meeting added in Google 10 minutes ago may still show free (the visitor gets the slot; the person sees both). It needs Thomas's yes to an exception to [plan-google-calendar](plan-google-calendar.md)'s rule, as busy times had: free times shown to strangers are shaped by those calendars, never their detail.
- **B. A plus the Calendar's events in spaces the person ticks** (none ticked at first). Timed events block; all-day events do not, as [plan-space-calendars](plan-space-calendars.md) decision 9 says for other calendars' default all-day events. Costs: an event in a shared space is not always the person's own commitment, since events have no people invited; the person chooses the spaces.
- **C. Bookings only.** Least work. Costs: the person is booked over their real meetings.
- **Lean: B.** It is A plus a list the person controls, and the reader exists (`readFeed`).

### 4. The visitor's side

- **The public page:** the title, the name, the description, the lengths, then a month with the days that have a free time, and the free start times of the chosen day, shown in the visitor's own zone (from the browser, with a zone picker that says "Times in Lisbon time"). Picking a time asks name, email and the questions, then **Book**. The confirmation shows the meeting, the place, **Add to my calendar** (a calendar file) and the private link to change or cancel, with **Copy** and "Keep this link to change or cancel."
- **Two visitors, one time.** The server checks and writes in one synchronous run per person, across all of that person's pages, so exactly one wins; the other gets 409 "That time was just taken. Pick another." and fresh times. The check also counts the person's other calendars as last read.
- **Cancel and change** by the private link, which is a second kind of link (`booking`) with its own token. Changing keeps the same link. Both end at the meeting's start minus the least notice; after that the page says "This meeting can no longer be changed here."
- **Lean: as above.** The private link is the only way back for the visitor while there is no mail (question 2).

### 5. What happens after a booking

What the product can send today: a notice in the product to the person, and a calendar file and links to the visitor. It cannot send email.

- **A. In the product only, plus a calendar file and the private link.** The person gets a notice ("New booking: Ana, Tue 3 Dec 10:00") and sees the meeting on their Calendar. The visitor downloads a calendar file and keeps the private link. Costs: when the person cancels, the visitor learns it only by opening their link or from the person directly; a visitor who loses the link cannot cancel. Least work and least risk: nothing leaves the server.
- **B. An optional outgoing mail setting** (`SMTP_URL`, `MAIL_FROM`; off when unset), in line with [plan-environments](plan-environments.md)'s decision on email. The visitor gets a confirmation with the calendar file and the private link, and notices when the meeting is moved or cancelled. Costs: a mail library as a new dependency, deliverability set-up by the person who runs the server, and a new abuse path (anyone can make the server mail any address by booking with it), which needs its own limits and its own plan.
- **C. Mail through an outside sending service.** Costs: visitor data goes to a third party, a key to keep, terms to accept.
- **Lean: A for the first version, B as its own later plan.** Question 2.

**Where the meeting shows for the person:**

- **A. Drawn on the Calendar from the booking records**, muted and tagged like other calendars, only to the person, on their environment page; and in their own calendar address, so it reaches Google. Costs: it is not a Calendar object, so it cannot be linked or edited as one (cancel and change from its menu instead). The record is the one truth, so nothing can drift.
- **B. A real event in the Calendar's personal scope** (the Calendar gains one). Costs: a new scope for the Calendar; an edit to the event and the booking can drift apart.
- **C. A real event in a space the person picks per page.** Costs: every member of that space sees it; good for a team, wrong for a person's own meetings.
- **Lean: A.** Question 3.

### 6. Putting it on a person's own website

- **(a) A link** anyone can paste in an email signature or a message: `https://<environment's address>/shared/<token>`. Nothing to build beyond the page. Lean: the first way, and always there.
- **(b) An embed.**
  - **An iframe snippet** the set-up view gives to copy: `<iframe src="https://<address>/embed/<token>" title="Book a time" width="100%" height="720" loading="lazy" style="border:0"></iframe>`. `/embed/<token>` serves the same page file with `frame-ancestors` set to the origins the person listed on the page (exact `https://` origins, up to five) and no `X-Frame-Options` (it cannot list origins). Any other link, and any booking page without listed origins, answers `frame-ancestors 'none'` as today. `/shared/<token>` is never framed. The page needs no cookie, so browsers that block third-party cookies change nothing.
  - **A small script** (`/embed.js`) that places the iframe and lets it grow to its content: the page posts only its height to the parent, and the script accepts it only from our origin. Costs: some sites' own page policy blocks outside scripts; the iframe always works.
  - **Lean: the iframe first, the script later.** Listed sites only (question 7).
- **(c) A WordPress plugin.**
  - **Where:** `integrations/wordpress/coffee-pub-booking/`, outside `modules/` (it is not a module): `coffee-pub-booking.php`, `readme.txt`, `block.json` and `block.js`. The brand may appear in its name; the product's name may not.
  - **What it does:** a shortcode `[coffee_pub_booking url="https://<address>/shared/<token>"]` and a block with one field, the address. Both check the address is `https://` and ends in `/shared/<token>` or `/embed/<token>`, then write the iframe for `/embed/<token>`, escaped with WordPress's own functions. The block is plain JavaScript using WordPress's globals, with no build step.
  - **What it needs from the server:** only the public embed route and the listed origins. It holds no key, makes no call to our server from PHP, stores nothing but the address, and works for any server running the product.
  - **How it is built and shipped:** `tools/build-wordpress-plugin.mjs` zips the folder, as `tools/build-module.mjs` zips a module. Its version is in the plugin header and in `readme.txt`'s stable tag, and a check fails when they differ; it is not in `tools/module-versions.json`. A changed plugin bumps its version. Shipped as a zip on a GitHub release; the WordPress plugin directory is a later choice (question 10).
  - **Lean: the shortcode and the block together,** after the embed route.

### 7. Privacy and security

- **What a visitor's booking keeps:** their name, email, answers, the time, their zone and the state. Kept in core records beside the booking page, never in the Calendar's data, never in an owner's export of the environment. Lean: erased 30 days after the meeting ends or is cancelled (question 6). Erased at once when the person is deleted.
- **Who sees it:** the booking page's maker only. Not the environment's owners, not the admin, not an agent. An owner can turn a page off (below) but not read its bookings.
- **What a visitor sees of the person:** the page's title, description, the name the person chose, the lengths, the free start times, the zone, and the place only after booking. Never an event's title, calendar name, a count of events or anything about other visitors. Free times are start times only, every 15, 30 or 60 minutes, inside working hours; someone watching the page over weeks can still learn roughly when the person is busy. That is in the nature of the feature, and the person limits it with how far ahead and the least notice.
- **No account oracle:** a visitor's email is never matched to an account; every answer is the same whoever books. Every link that does not open answers "This link has ended." The maker shows only as the name they chose.
- **Spam and abuse:**
  - A hidden field a person never fills (a honeypot), and a signed stamp from when the page was loaded: a booking sent less than three seconds or more than an hour after it is refused ("That could not be booked. Reload the page and try again.").
  - Limits by address (`Window`): 5 bookings an hour, 60 asks for free times a minute; by page: 30 bookings a day; by private link: 10 changes an hour. Past them, 429 with `Retry-After`.
  - The person's own **At most N a day**.
  - Proof of work (a small sum the visitor's browser works out, from our own script, no outside service) is a later option if abuse is seen. An outside captcha is not offered: it would widen the page policy and send visitors' data to a third party.
- **Who may publish:** lean, both an owner's switch **Booking pages** in the Calendar's **Calendar sharing** section (off at first; publishing is a different risk from reading, as [plan-space-calendars](plan-space-calendars.md) decision 7 says) and a Calendar permission **Publish booking pages** in the Roles grid (off for members, never for guests or agents). Owners and the admin may always. Turning the switch off stops every page at once; turning it on again brings them back. Question 4.
- **Approval:** the Calendar declares a hook `booking`, approved once by the admin on the Calendar's update, with the line "Let people publish booking pages: strangers see when they are free, never what they are doing." Same reason as [plan-space-calendars](plan-space-calendars.md) decision 14: the admin consents to what is actually shared.
- **Logs:** tokens are never written to a log; a booking is named by its id. The server log notes a booking made, changed and cancelled, with no name or email.
- **Later scope:** group and team booking (round robin, several people's free times), a page a space owns for a group, the guest way into the space on booking.

### 8. The address form

- **A. `/shared/<token>`,** the one public door. Nothing new to guard; not guessable; the person rotates it with **New address**.
- **B. A chosen name, `/book/<name>`.** Nicer in a signature. Costs: a second public prefix; a chosen name can be guessed and tells a stranger the person exists (an account oracle); names must be unique and policed.
- **Lean: A.** Question 5.

## The contract

Written for the leans. It changes where Thomas answers differently.

### What a person sees

- **In a space's Calendar** (decision 5), the toolbar's menu gains **Booking pages**, shown only when the switch is on, the hook approved and the person has the permission. It is not on the environment page's aggregated view. It opens a list of that space's pages (the person's own, the ones made from this space): each with its title, on or paused, how many bookings are coming, **Copy link**, **Copy embed code**, **Edit**, **Pause**, **New address**, **Delete**. **New booking page** opens the editor window with this space named in its title, this space ticked as a calendar that blocks time, and the fields of option 2, grouped: About, Times, Calendars that block time, Place, Questions, Your website (the listed sites). A plain line at the top says what strangers will see: "Anyone with the link sees your free times on weekdays 9:00 to 17:00 (Lisbon time), up to 60 days ahead. They never see what you are doing."
- **Bookings on the Calendar:** on that space's Calendar, for the bookings of that space's pages. Muted, tagged with the page's title, only to the person, with the visitor's name in the title. Its menu: **Details** (name, email, answers), **Cancel booking** (with an optional short note the visitor sees on their link).
- **A notice** when a booking is made, moved or cancelled by the visitor.
- **Only the person sees them.** Pages and bookings are shown to their maker alone, in the Calendar of the space they belong to (decision 5), and to no one else, not even other members of that space. Other calendars are never shown in a space: the editor in a space does not list them, and a page made there gets the person's own other calendars as its default blocking calendars, filled in by the server.

### Server half

- **Manifest:** the Calendar declares `"booking": true` (a module without it gets 404 on the routes below), a permission `{ "key": "booking", "label": "Publish booking pages", "default": { "member": false, "guest": false, "moderator": false } }`, and the hook `"booking": true`. A patch version bump of the Calendar; the manifest change is a core step.
- **Setting:** `settings.bookingPages`, boolean, default `false`, in `GET` and `PATCH /api/settings` for owners and the admin, and in the templates' `SETTINGS`. A single install with nothing set behaves as before.
- **Signed in** (`:id` the module; the person's own pages only; each needs the switch, the approved hook and the `booking` permission or owner or admin; never a guest, the access key or an agent):
  - `GET /api/modules/:id/booking-pages`: 200 `{ pages: [page] }`.
  - `POST /api/modules/:id/booking-pages` with the page's fields: 201 `{ page, url: "/shared/<token>", embed: "/embed/<token>" }`. 400 with one plain sentence; 403; 429 past 10 pages per person.
  - `GET /api/modules/:id/booking-pages/:pid/address`: 200 `{ url, embed }`, its maker only (the sealed token opened).
  - `PUT /api/modules/:id/booking-pages/:pid`: 200 `{ page }`. Changing hours never moves or cancels a booking already made.
  - `POST /api/modules/:id/booking-pages/:pid/new-address`: 200 `{ url, embed }`; the old address ends at once.
  - `DELETE /api/modules/:id/booking-pages/:pid`: 200 `{ ok: true }`. Bookings already made stay, and their private links still work.
  - `GET /api/modules/:id/bookings?from=&to=`: 200 `{ bookings: [{ id, page, pageTitle, start, end, name, email, answers: [{ label, text }], state, by: "visitor" | "person" | null }] }`, the person's own.
  - `DELETE /api/modules/:id/bookings/:bid` with `{ note? }` (at most 300 characters): 200 `{ ok: true }`; the visitor's link then shows "Cancelled by <name>." and the note.
- **The space** (decision 5), in the same signed-in routes:
  - `POST /api/modules/:id/booking-pages` may carry `space` (a space id). 400 with one plain sentence for the Lobby or a space the person is not in. With a `space` and no `blocks.external`, the server sets `blocks.external` to all of the person's own other calendars (as an environment page's default does today). `blocks.external` given is kept as given.
  - `PUT` refuses a `space` that differs from the page's (400, one plain sentence): it is set once.
  - `GET /api/modules/:id/booking-pages?space=<id>` and `GET /api/modules/:id/bookings?space=<id>&from=&to=` answer only that space's pages and bookings; a space the person is not in is refused as above. Without `space`, both answer as today.
  - A booking record keeps its page's `space`; the booking in the answer has `space`.
- **`page`:** `{ id, space, title, description, showAs, on, lengths: [minutes], step, tz, hours: { mon: [["09:00", "17:00"]], tue: ..., sun: [] }, before, after, notice, ahead, perDay, blocks: { external: [calendar id], spaces: [space id] }, place, questions: [{ id, label, long, needed }], origins: [origin], at, updated, opened, coming }`. Limits: `title` 80, `description` 1000, `showAs` 60, `place` 300 characters; `lengths` 1 to 4 of 10 to 240 minutes in steps of 5; `step` 15, 30 or 60; `before` and `after` 0 to 120 minutes; `notice` 0 to 14 days; `ahead` 1 to 90 days; `perDay` empty or 1 to 20; up to 5 questions of 120 characters; up to 5 origins, each exactly `https://host[:port]`. `tz` must be a zone `Intl` accepts.
- **Public** (no session; a session cookie that comes along is never read; on a hosted install only on the environment's own host). The page kind `booking-page`:
  - `GET /shared/<token>`: the same page file for every token, as today.
  - `GET /embed/<token>`: the same page file; `frame-ancestors` the page's listed origins for a live booking page, else `'none'`; no `X-Frame-Options`. Otherwise `PAGE_HEADERS`.
  - `GET /api/shared/<token>`: 200 `{ kind: "booking-page", title, description, showAs, lengths, step, tz, ahead, questions: [{ id, label, long, needed }], stamp }`.
  - `GET /api/shared/<token>/slots?from=YYYY-MM-DD&to=YYYY-MM-DD&length=`: 200 `{ slots: [ISO instant] }`, at most 42 days per ask, inside `ahead`. 400 for a length the page does not offer.
  - `POST /api/shared/<token>/book` with `{ start, length, name, email, answers: { <question id>: text }, tz, stamp, website }` (`website` the honeypot, must be empty): 201 `{ booking: { title, showAs, start, end, place }, manage: "/shared/<booking token>", calendarFile: "/api/shared/<booking token>/calendar.ics" }`. 409 "That time was just taken. Pick another."; 400 one plain sentence (name 1 to 100 characters, email up to 254 and shaped like one, needed answers, answers up to 1000 characters each); 429.
- **Public, the visitor's own kind `booking`:**
  - `GET /api/shared/<token>`: 200 `{ kind: "booking", title, showAs, start, end, place, state: "booked" | "cancelled", cancelledBy, note, name, canChange }`.
  - `GET /api/shared/<token>/slots?...`: as above, the booking's own time counted as free.
  - `POST /api/shared/<token>/move` with `{ start, stamp }`: 200 `{ booking }`; 409 as above.
  - `POST /api/shared/<token>/cancel`: 200 `{ ok: true }`.
  - `GET /api/shared/<token>/calendar.ics`: the calendar file, one event, `text/calendar`, as a download.
- **Stored** in `DATA_DIR/modules/<id>/booking-pages/person-<key>.json` (`{ <page id>: { ...page, tokenHash, tokenSealed } }`) and `DATA_DIR/modules/<id>/bookings/person-<key>.json` (`{ <booking id>: { id, page, start, end, length, name, email, answers, tz, at, state, cancelledBy, note, moves, tokenHash, ends } }`). Never in the module's data or an owner's export. Erased: a booking 30 days after its end or its cancelling; all of a person's when the person is deleted; all of them when the Calendar is uninstalled. Turning the Calendar off or the switch off stops the public routes and keeps the records.
- **Free times:** `server/busy-times.js`, pure, no routes. In: the page, the person's bookings, their ticked other calendars' events (`eventsFor`), their ticked spaces' timed events (`readFeed` with their rights), now. Out: start times. Busy blocks are merged; `TRANSP` free events are left out (the step 6 reader change); gaps before and after count as busy; daylight saving changes are handled in the page's zone with the helpers in `server/ics.js`.
- **The lock:** `book`, `move` and the owner's cancel check and write in one synchronous run per person, with no wait between the check and the write.
- **Other calendars kept fresh:** a person with a live booking page is read on the 30-minute timer as if seen.

### Pages half

- **`public/shared.js`** draws `booking-page` (month, day, times, form, confirmation) and `booking` (the meeting, **Change time**, **Cancel**, **Add to my calendar**), from the theme tokens, at 320 px and up. When framed, it posts `{ type: "booking-height", height }` to its parent and nothing else.
- **The SDK:** `host.booking.pages({ space })`, `host.booking.create(page)`, `host.booking.update(id, patch)`, `host.booking.remove(id)`, `host.booking.remember(id)`, `host.booking.newAddress(id)`, `host.booking.bookings({ from, to, space })` and `host.booking.cancel(id, note)`, as built (the first draft of this plan named some of them `save`, `address` and `list`). `space` is optional on `pages` and `bookings`; without it they answer as today. Present only with the approved hook, on an environment mount and, since decision 5, in a space where the Calendar is on.
- **The Calendar** (module lane): the **Booking pages** menu entry in each space's Calendar, the list, the editor, the copy buttons, drawing bookings and their menu, each for that space. A version bump.

## Left to build, in order

Each step can be a try build and is checked by itself. Thomas names the kind.

1. **Person-held link records** (server-development; core). `LinkRecords` gains a person holder and a sealed token beside the hash. The Vault's and shared pages' links do not change.
2. **Free times** (server-development; core). `server/busy-times.js` and its check, and the `TRANSP` reading in `server/ics-read.js`. No routes. Busy times step 6 of [plan-space-calendars](plan-space-calendars.md) then builds on it.
3. **Booking pages, signed in** (server-development; core). The setting, the Calendar's manifest key, permission and hook, the signed-in routes, the records, erasing, other calendars kept fresh. A new check.
4. **Booking, public** (server-development; core, security). The two kinds of link, free times, book, move, cancel, the lock, the honeypot and stamp, the limits, the calendar file, the notice. A new check.
5. **The public page** (experience-design; core). Both kinds in `public/shared.js`.
6. **The SDK** (experience-design; core). `host.booking.*` and the event.
7. **The Calendar** (Calendar module agent; module lane). The set-up view and the bookings on the Calendar. A version bump.
8. **The embed** (server-development for `/embed/<token>` and its headers; experience-design for **Copy embed code** in the SDK's copy text and the height message). Core.
9. **The WordPress plugin** (server-development for `tools/build-wordpress-plugin.mjs` and its check; experience-design for the shortcode and the block). Core lane for the tool.
10. **A space on a page** (server-development for the field, the default and the filters; experience-design for the SDK filter; core lane, a try build; decision 5). `space` on the page and the booking record, the default other calendars, `?space=` on the two list routes, the `space` filter on `host.booking.pages` and `host.booking.bookings`, and the SDK mount in a space. Its check is added to `tools/check-booking-pages.mjs` and `tools/check-booking.mjs`.
11. **The Calendar, per space** (Calendar module agent; module lane; follows step 10, and can be built against its contract first). The **Booking pages** entry moves from the environment page into each space's Calendar; the list, the editor (this space named and ticked) and the bookings drawn are that space's only. A version bump.
12. **Later:** the embed script; proof of work; outgoing mail (its own plan); days off; team booking; a page a space owns; the guest way into the space on booking.
13. **Review and documentation** for a feedback or production build: quality-assurance reads steps 1, 3, 4 and 8 as a security change; content-manager writes [api-modules](../api/api-modules.md), [api-module-sdk](../api/api-module-sdk.md), [architecture-access](../architecture/architecture-access.md), the Calendar's user guide, the CHANGELOG and this plan's status.

Agreed: steps 1 to 7 as try builds, with the link only. Steps 8 and 9 add the website ways and are later, not decided.

## Verify

- **Step 1, checked by a tool:** `tools/check-vault-share.mjs` and the shared page check pass unchanged; a person-held link opens, ends, rotates and is erased with its person.
- **Step 2, checked by a tool** (`tools/check-busy-times.mjs`): working hours across a daylight saving change in the page's zone; gaps before and after; the least notice and how far ahead; overlapping busy blocks from two calendars; a "Show as free" event and a default all-day event make no block; a busy all-day event blocks the day; at most N a day.
- **Step 3, checked by a tool** (`tools/check-booking-pages.mjs`): each refusal (switch off, hook not approved, no permission, a guest, the access key, an agent); field limits; another person's page is 404; the address answer is the maker's only; a single install with nothing set behaves as before.
- **Step 4, checked by a tool** (`tools/check-booking.mjs`): no session and a stranger's session answer alike; unknown, ended, paused and rotated tokens give the same answer; no event title, calendar name or other visitor in any answer; two bookings sent at once for one time give one 201 and one 409; the same across two pages of one person; the honeypot and a stamp too new or too old are refused; each limit answers 429; a move keeps the link; the owner's cancel shows on the visitor's link; the calendar file reads back with `server/ics-read.js`; tokens, names and emails are not in the log; erasing after 30 days.
- **Step 5 and 7, by looking** in a dev browser at 1280, 390 and 320 px, light and dark: the visitor's zone and the picker; a day with no times; the confirmation; changing and cancelling.
- **Step 8, checked by a tool** (`tools/check-booking-embed.mjs`): `/embed/<token>` lists exactly the page's origins and sends no `X-Frame-Options`; a page with none, a shared page link, a files link and an unknown token get `'none'`; `/shared/<token>` stays `DENY`. By looking: a local page on another port frames it, and one not listed is refused by the browser.
- **Step 9, checked by a tool:** the zip holds only the plugin's files; the header's and the readme's versions agree; the PHP escapes every value it writes and makes no outgoing request (read as text, since PHP may not be on the machine).
- **Step 10, checked by a tool** (added to `tools/check-booking-pages.mjs` and `tools/check-booking.mjs`): a `space` of the Lobby, of a space the person is not in and of an unknown id are each refused with one plain sentence; a page made with a `space` and no `blocks.external` holds all the person's other calendars, and one with `blocks.external` given keeps it; a `PUT` with a different `space` is refused and one without it leaves it; `?space=` and `space` return only that space's pages and bookings, and without it every one, as before; a booking record carries its page's `space`; another person's pages never appear under any `space`.
- **Step 11, by looking** in a dev browser, as step 5 and 7, with two spaces: each space's Calendar lists only its own pages and bookings; the environment page has no **Booking pages** entry; no other calendar is named anywhere in a space's frame.
- **Not checked here:** a real WordPress site; a real outside site framing the page in Safari and Firefox; a real Google calendar as a blocking calendar; a hosted install's own-host rule behind a real proxy with `TRUST_PROXY_HOPS`. Nothing in this plan touches a LiveKit call.

## Where this meets earlier decisions

- **[plan-share-link](plan-share-link.md):** one public door, `/shared/<token>`, kept. Its shared pages are never framed; this plan frames booking pages only, only at `/embed/<token>`, only for listed origins. Its `share` permission is not reused: publishing a booking page is a different act from sharing a page of a space.
- **[plan-google-calendar](plan-google-calendar.md), Part 2, and a page made in a space (decision 5):** the rule is unchanged and the two plans agree. A page made in a space gets the person's other calendars as its default blocking calendars, filled in by the server; the editor in a space does not list them, and no other calendar's name or event is read by a space's frame. The page and its list of blocking calendars are kept in the person's own records, never in the space's store. Visitors still see only free times, the exception already recorded below.
- **[plan-google-calendar](plan-google-calendar.md), Part 2:** other calendars' events are never seen by anyone else. Option 3B shapes free times shown to strangers from them, never their detail. That is a second exception, after busy times, and Thomas said yes on 2026-12-01 (question 8). Only free or busy leaves, never details; the rule's note in [plan-google-calendar](plan-google-calendar.md) is amended to say so.
- **[plan-space-calendars](plan-space-calendars.md):** decision 7 (a switch per risk) and decision 14 (a hook the admin approves for what is shared) are followed; step 6's merging is built here once, in step 2; its 14-day read rule gains one exception for people with a live booking page.
- **[plan-environments](plan-environments.md):** email goes out through the host's mail server under the environment's own sender name. Not built; option 5B follows it when mail comes.

## Out of scope for a first version

Payments; making a meeting in an outside video service; writing bookings back into the person's outside calendars (two-way sync); text messages; reminders to the visitor; group and team booking; a page a space owns for a group; the guest way into the space on booking; days off by date; the embed script; proof of work; outgoing mail.

## Open questions

Questions 1, 6, 8 and 12 are decided (see Decisions). Questions 2, 3, 4, 5, 7, 9, 10 and 11 stand on the planner's lean, taken as small choices and flagged for Thomas to correct. The lean is marked. Blocking means a step cannot start without the answer.

1. **Where it lives:** engine in core, set-up and drawing in the Calendar (lean) / a new Booking module / all in core on Profile. **Blocks** steps 3, 6 and 7.
2. **Mail in the first version:** none, a notice to the person plus a calendar file and the private link for the visitor (lean) / an outgoing mail setting now, as its own plan first. Does not block steps 1 to 7 on the lean.
3. **Where a meeting shows for the person:** drawn on their Calendar from the booking records and in their own calendar address (lean) / a real event in a new personal scope / a real event in a space they pick. **Blocks** steps 6 and 7.
4. **Who may publish:** an owner's switch, off at first, plus a Calendar permission off for members (lean) / the permission only / every member. **Blocks** step 3.
5. **The address:** `/shared/<token>` (lean) / a chosen name, `/book/<name>`. **Blocks** step 4.
6. **How long a visitor's details are kept:** 30 days after the meeting or its cancelling (lean) / 90 days / until the person deletes them. **Blocks** step 3.
7. **Framing:** only sites the person lists, up to five (lean) / any site. **Blocks** step 8 only.
8. **What blocks time:** bookings, ticked other calendars and ticked spaces' timed events (lean, and a yes to the exception in "Where this meets earlier decisions") / bookings and other calendars only / bookings only. **Blocks** step 2.
9. **Spam:** honeypot, time stamp and limits (lean) / also proof of work now. Does not block.
10. **WordPress plugin:** a zip on a GitHub release (lean) / also the WordPress plugin directory. **Blocks** step 9 only.
11. **The place for a meeting:** text the person writes, such as a call link they paste (lean) / later, a call in the product the visitor joins as a guest. Does not block.
12. **The build kind** for each step. Nothing is built until Thomas says "go" and names it. **Blocks** every step.

**Open after decision 5** (none blocks step 10; each has a lean, taken as a small choice unless Thomas says otherwise):

13. **Changing the blocking calendars from a space:** the editor in a space does not list other calendars, so a person cannot untick one there; a page made in a space keeps the default until it is changed somewhere else. Lean: accept this for now, since the person can still choose which spaces block time. Thomas decides whether a space's editor may show only which of their own other calendars block time (a list of names shown to their maker alone), which would need a change to the rule in [plan-google-calendar](plan-google-calendar.md). Does not block step 10; it decides what the editor in step 11 offers.
14. **A person who leaves the space, or a space that is deleted:** lean, the page and its bookings keep working and still answer to their maker, shown in no space; the `space` filter refuses a space the person is no longer in.
15. **Which space a frame may ask for:** lean, a space's frame asks for its own space only; the environment page may ask for any space the person is in.
16. **Does the server tick the page's own space in `blocks.spaces`?** Lean: no, the Calendar's form ticks it and the person may untick it; the server only checks what it is sent.

Taken as small choices unless Thomas says otherwise: up to 10 booking pages per person; the visitor sees the person's first name at first; free start times every 30 minutes at first; the page opens on the first day with a free time; the visitor's private link ends at the meeting's start minus the least notice.
