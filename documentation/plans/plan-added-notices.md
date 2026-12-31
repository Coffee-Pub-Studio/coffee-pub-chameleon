# Added Notices Plan

**Audience:** Thomas, who decides when a person is told and how. Then server-development (the notices, the mail service, the routes and the checks), experience-design (Profile's **Notices** section and the bell opening the new notices), the Goals and Project module agents (one call each when a person is named), and content-manager (the guides).

**Status:** Drafted 2026-12-20 by product-planner from Thomas's request of the same day: "when we add users to something, they should get notifications." Asked by the project manager with clickable answers, Thomas chose: a notice when someone is added to a space (the answer read "A project"; it means a space, not the Project module), when their role changes, and when they are named on an object in a module; and that it reaches them by the bell **and by email**, not only while they are online. Thomas answered the open questions of the email steps on 2026-12-20 (decisions 5 to 8); one question, which other notices also go by email, stays open and blocks nothing. Built since, read as code by content-manager on 2026-12-23: step 1, the bell notices for added, taken off and role changes (#1936, `server/added-notices.js`), and step 5, the mail service and a person's address (#1938, `server/mail.js`); the others are not built. The two built steps are documented ([architecture-overview](../architecture/architecture-overview.md), "Email and notices of access"; [api-modules](../api/api-modules.md), "A person's own email address"; [userguide-accounts](../userguides/userguide-accounts.md), "What you are told about your access"; [userguide-settings-reference](../userguides/userguide-settings-reference.md), "Email"), read as code on 2026-12-23. Read as code on `main` at the branch point of `claude/n-addednotice`; no check was run for this plan and nothing was looked at live.

## Why

Today a person added to a space finds out only by seeing it on Home the next time they sign in. Nobody is told when they are made a moderator, an owner, or taken off a space, and a module that names someone on a goal or a piece of work says nothing to them. Thomas wants each of these to reach the person, including when they are not online.

## What it is today

- **The bell.** `moduleHooks.announce(people, { title, body, href, about })` in `server/module-hooks.js` stores a host notice on each person and tells the live stream (`put`, the `notification` event). It always stores `spaceId: null`. `put` can group (`note.group`, used by `server/comments.js`): an unread notice of the same source, space and group is replaced, with a `count`. Each person keeps at most 50 notices.
- **What the bell lists.** `bellList` in `server/index.js` (shared with Today) drops a module's notice when the module is off and a host notice that `noticeIsSettled` says is no longer news (the `about` kinds `new`, `update`, `agents`, `token`). The bell in `public/brand.js` opens a host notice only when its `href` is one of three known forms (`/admin#<tab>`, `/?setup=<space>#members`, `/?agents=<space>...`); any other notice is text only.
- **Notices that exist for joining.** A request to enter tells the owners ("Request to enter <space>"); its approval or decline tells the person ("You can enter <space>", `POST /api/spaces/:id/access-requests/:requestId`). An aside invite is a live toast only (`inviteEvents`, the stream's `invite` event); it is not stored and is not part of this plan.
- **Where people are added to or taken off a space, and where roles change** (every path, read as code):
  - `PATCH /api/spaces/:id` with `members` (Set up > Members, and Manage > Users' spaces), owners only.
  - `POST /api/spaces` with `members` (an owner making a space with people in it). The maker is added as `creator`; a member who makes a space is made its moderator.
  - `POST /api/invites/:token/accept`: the new account is put in the invite's spaces.
  - `POST /api/spaces/:id/join`: a person enters an open space on their own (`joinSpace`, by `self` or `request`).
  - An agent added to spaces when it is made (`addAgent`'s route, around line 6908).
  - A set-up agent's ask approved by an owner (`ask: 'add'`, `'remove'` or the moderator tick, around line 7063).
  - `DELETE /api/spaces/:id/members/:key`: taken off a space.
  - `PATCH /api/users/:key/spaces/:spaceId` with `permissions.moderator`: the moderator tick for one space.
  - `PATCH /api/users/:key` with `role`: owner or member for the whole environment.
  - The Lobby holds everyone, always; nobody is added to it.
- **Modules notifying.** `host.notify({ to, title, body })` (`POST /api/modules/:id/notify`, needs the `notify` hook): `to` is `space`, `environment` or **one** person's key. The stored notice has no link to an object and no kind. It is limited to 20 a minute per module per person. A server-carried action may return one `notify` effect. Polls, Calendar, To-do and Timesheets use it (a new poll, reminders).
- **People named on objects.** Goals has `owners` on a goal; Project (the `schedule` module) has `owners` on work. Neither tells anyone. To-do has no person field on a task. Comments already tell the people mentioned (`server/comments.js`).
- **Email.** The server cannot send email. There is no mail code in `server/`, no mail library in `package.json`, and no email address on an account (`addUser` in `server/store.js`). `server/booking.js` only checks a visitor's address shape. Two earlier decisions touch it:
  - [plan-environments](plan-environments.md), phase 1: "Email is the host's SMTP with the tenant's sender name (<Environment name> via <product>, replies to an owner); tenants set nothing up."
  - [plan-product-site](plan-product-site.md), decision 2: no email link and no shared sign-in across environments, because there is no email sending and no email on accounts, and the host deliberately does not know who anyone is. "Both stay out of scope until Thomas asks."
- **Today.** `GET /api/today` carries `notices` (the unread bell list, for spaces the person may enter); the page does not draw them. A new space shows on Home as a row once the person is a member.
- **The phone.** No push of any kind ([plan-ios-app](plan-ios-app.md), "Notifications", options A to D, not decided).
- **The owner's copy.** `server/environment-export.js` lists every account field as kept or left out (`USER_FIELDS`, `USER_LEFT_OUT`); a new field must go on one list or its check fails.

### How this sits with the earlier decisions

- Thomas's answer "bell and email" is the ask that product-site decision 2 waited for, for notices only. Signing in by email and one sign-in across environments stay out of scope: an address is kept on the account inside its environment, and the host still keeps no index of people.
- The mail follows plan-environments: the host's mail server, the environment's name as the sender, nothing for an owner to set up. Its "replies to an owner" is kept (see the contract).

## Reuse check

| Piece | What core has | Which of the three | Why |
| --- | --- | --- | --- |
| Storing and showing a notice | `announce`, `put`, `bellList`, the stream, the bell | 1, use it | The bell already does everything a notice needs. |
| A notice tied to a space, replaced by the next one | `put` has `group`; `announce` fixes `spaceId: null` and takes no group | 2, extend core once | `announce` gains `spaceId` and `group`. Today's filter by space then works for these notices too. |
| A notice that stops being news | `noticeIsSettled` with `about` kinds | 2, extend core once | New kinds `added` and `role`. |
| Opening the notice | The bell's three `href` forms; `tileRefTarget(ref)` in `public/primary-nav.js` opens an object | 2, extend core once | The bell learns `/#join=<space>` and an object `ref`, using `tileRefTarget`. Comment notices can use it later too. |
| Telling a person named on an object | `host.notify` to one key, no link, no kind | 2, extend core once | Goals and Project both need it, and To-do would; one form of `host.notify` rather than each module writing its own loop of single notices. |
| Finding who was added | Each route above changes members or roles itself | 2, extend core once | One helper, `server/added-notices.js`, that every route calls with before and after; no route writes its own wording. |
| Sending email | Nothing | 2, new core capability | Notices need it now; access requests, comments and bookings ([plan-booking-pages](plan-booking-pages.md), option B) could use it later. It is one service, never a module's. |
| A person's address and switches | Nothing on the account; Profile has sections | 2, new core fields | They belong to the account. |

Nothing here is built in a module except the one call each module makes when its own people field changes (kind 3, because only that module knows its fields).

## Decisions

Thomas, 2026-12-20, by clickable answers relayed by the project manager (decisions 1 to 4 asked first, 5 to 8 after).

1. **A person is told when they are added to a space.** Reason: they should not have to find it on Home.
2. **A person is told when their role changes:** made or unmade a moderator, an owner or a member, and taken off a space. Reason: the same request; a change to what someone may do should not be silent.
3. **A person is told when they are named on an object in a module** (a goal, a piece of work, a to-do and the like). Each module says who is named. Reason: the same request.
4. **These reach the person by the bell and by email,** so they arrive when the person is not online. The kinds that go by both are being added to a space, a role or level change, and being named on a module object. Reason: the bell alone reaches only someone who opens the product.
5. **Mail is sent with the `nodemailer` library** (Thomas, 2026-12-20). Reason: SMTP has many corners and this is the well-worn way. It is one new dependency with none of its own.
6. **An email goes only for a notice still unread after 10 minutes, gathered into one message** (Thomas, 2026-12-20). Reason: no mail for what the person already saw in the product, and a bulk add is one message.
7. **The person sets their own address, in Profile (Account), and confirms it by a link. Nothing is sent to an address before it is confirmed** (Thomas, 2026-12-20). Reason: nobody is mailed at an address they did not prove. An owner does not set it.
8. **To-do gets an "assigned to" field, planned in To-do** ([plan-todo-list](plan-todo-list.md)), so a task can name someone and send a named notice (Thomas, 2026-12-20). Reason: the to-do is the commonest thing to be named on.

## Small choices taken on the planner's lean

Recorded so they are not asked again; Thomas may overturn any of them.

- **Who is never told:** the person who made the change (joining on their own, making a space, an owner adding themselves); agents and set-up agents (no bell, no email); guests (no account); a host admin's stand-in; demo accounts (`demo: true`, so a demo load sends nothing); anyone, for the Lobby. A new account that accepted an invite is not told about the invite's spaces (they chose it).
- **One notice per person per change.** Adding 30 people to a space makes 30 notices, one each. One person added to four spaces makes four bell notices (each opens a different place) and, by email, one message.
- **Already-approved requests are not told twice.** The existing "You can enter <space>" notice stays as it is and counts as an `added` notice for email.
- **Replaced and settled:** a newer role notice for the same space replaces an unread older one (group `role:<space or environment>`). An "added" notice is settled (leaves the bell) once the person is no longer a member; a "taken off" notice once they are a member again. A "named" notice is replaced by a newer one for the same object (group per object).
- **Profile > Notices:** three rows (Added to or taken off a space; My role changes; Named on something) with two switches each (Bell, Email). All on by default; the Email column is greyed out until the person has a confirmed address.
- **Today:** nothing new. Today's `notices` carries them already; a new space appears as a Home row.
- **Plain-text email**, no HTML template: nothing to theme, nothing to break in a mail reader.
- **The address is kept in the owner's copy** like the rest of the account (`USER_FIELDS`); the confirm and unsubscribe tokens are not stored at all (they are signed).

## The contract

### Wording

Words come from `word(...)` (space, moderator, owner, member) and the names in `CLAUDE.md`. `<by>` is the display name of the person who did it, with the agent mark when a set-up agent's ask was approved ("Claude (Thomas's set-up agent)"); the approving owner is `by`.

| Kind | Title | Body | Opens |
| --- | --- | --- | --- |
| Added to a space | You were added to <space> | <by> added you. | `/#join=<space>` |
| Taken off a space | You were taken off <space> | <by> took you off it. | nothing |
| Made moderator | You are now a moderator in <space> | <by> made you one. | `/#join=<space>` |
| Moderator removed | You are no longer a moderator in <space> | <by> changed it. | `/#join=<space>` |
| Made owner | You are now an owner of <environment> | <by> made you one. | `/` |
| Made member | You are now a member of <environment> | <by> changed your role. | `/` |
| Named on an object | <by> added you to <object title> | <module's shown name> in <space>. | the object (`tileRefTarget(ref)`) |

The bell shows them with the host's source; the icon is `user-plus` for added and named, `user-minus` for taken off, `user-shield` for role.

### Server: bell notices (step 1)

- `announce(people, { title, body, href, about, spaceId, group })`: `spaceId` and `group` are new and optional; without them it behaves as today.
- `server/added-notices.js`, a pure helper: `membersChanged({ space, before, after, by })` and `roleChanged({ person, space | null, from, to, by })` answer the notices to send, after dropping the people who are never told (above). Every route in "What it is today" that adds, removes or changes a role calls it after the store call succeeds; `joinSpace`, invite acceptance and the agent's own routes call nothing.
- `about`: `{ kind: 'added', space, change: 'added' | 'removed' }`, `{ kind: 'role', space | null, role, on }`, `{ kind: 'named', module, ref }`.
- `noticeIsSettled` gains `added` (settled when membership no longer matches `change`) and `role` (settled when the role no longer matches `on`).
- No new route. A failure to tell is logged and never fails the change.

### Server and SDK: named on an object (step 2)

- `host.notify({ named: [<key>...], ref, title })`: a new form of the existing call, needing the same `notify` hook. `named` is 1 to 20 person keys, `ref` this module's own object in this space (the same rule as a schedule's `ref`), `title` the object's title (up to 100 characters). Core writes the words (table above).
- Core drops each key that is the caller, an agent, not a member of the space, or may not read the module there; it answers `{ delivered: n }`. 400 for a bad shape or a `ref` not the module's own; 429 as today. The whole list counts as one call against the limit.
- The module sends only the people newly named (it compares before and after itself). Taking someone off sends nothing.
- A server-carried action's `notify` effect accepts the same form, so an agent naming someone tells them too (`by` the agent, shown as "Claude (agent)").
- Notices from `host.notify` without `named` are unchanged and never go by email.

### Server: email (steps 4 and 5)

- **Configuration, from environment variables only:** `SMTP_URL` (for example `smtps://user:password@mail.example.com:465`) and `MAIL_FROM` (the sending address). Unset means no email at all: no address field, no Email column, everything else as today. A single install without `BASE_DOMAIN` reads the same two variables. The server log says "Email is on (mail.example.com)" or "Email is off" at start, never the password.
- **The message:** From "<Environment name> via <product name>" `<MAIL_FROM>`; Reply-To an owner's confirmed address when one has one, else none (plan-environments). Subject: the notice's title, or "<n> new notices in <environment>". Body: each notice's title and body, a link to the environment's address (taken from the request that made the change) and its `href`, and a footer: "You get this because email is on in Profile > Notices. Turn it off: <link>." Never an object's content beyond its title, never another person's address.
- **Gathered and only if unseen:** a notice of a kind with Email on waits 10 minutes; then one message is sent with every such notice of that person still unread. If all were read, nothing is sent. At most one message per person per 10 minutes and 20 a day; at most 500 a day per environment. A failed send is retried for 24 hours, then dropped with a server log line (person key, never the address).
- **The queue:** `DATA_DIR/mail-queue.json` per environment (notice ids and the address to link to, no message text), left out of the owner's copy, dropped with the person.
- **Tests:** the mail service takes its transport as an argument, so the checks use a fake one; no environment variable for testing.

### Routes: the address and the switches (step 4)

- `GET /api/me` gains `mailOn` (true when the server can send), `email` (`{ address, confirmed }` or `null`, only to the person themselves) and `notices` (`{ added: { bell, email }, role: { bell, email }, named: { bell, email } }`).
- `PUT /api/me/email` `{ address }`: 200 `{ email: { address, confirmed: false } }` and a confirm message is sent; 400 "Give your email address, such as ana@example.com."; 409 "Email is not set up on this server."; 429 after 3 in an hour. `DELETE /api/me/email`: 200, the address and its confirmation go.
- `GET /email/confirm/<token>`: a signed token for that account and address, 24 hours, used once. Confirms and opens `/profile#notices` with "Your email is confirmed." An old or wrong token: "This link has ended. Send a new one from Profile."
- `PATCH /api/me/notices` `{ <kind>: { bell?, email? } }`: 200 with the new `notices`; 400 for anything else. Email cannot be turned on without a confirmed address (400).
- `GET /email/off/<token>` (a page with one button) and `POST /email/off/<token>` (the one-click `List-Unsubscribe` header): turns every email switch off for that account; "Email notices are off. Turn them on again in Profile."
- Guests and agents get 403 on all of these. Nobody else can read or set a person's address: not an owner, not the admin.
- An address is never looked up: two accounts may share one, and no answer depends on whether an address is known.

### Pages (steps 3 and 6)

- **The bell** opens `/#join=<space>` and an object `ref` notice (through `tileRefTarget`), as it opens the three forms today.
- **Profile > Notices**, a new section in `public/profile.html`: the email address field with **Save** and its state ("Waiting for you to confirm. Send again" or "Confirmed"), **Remove**, and the three-by-two switches. With `mailOn` false only the Bell column shows and there is no address field. A guest has no Notices section.

### The phone

No push now. Email covers a person who is away. When a push plan is decided ([plan-ios-app](plan-ios-app.md)), Profile > Notices gains a third column, Phone, and the same kinds go there.

## Left to build, in order

1. **Bell notices for added, taken off and role changes.** `announce` gains `spaceId` and `group`; `server/added-notices.js`; every route above calls it; `noticeIsSettled` for `added` and `role`; `tools/check-added-notices.mjs`. Size M. server-development. Not blocked.
2. **Named on an object.** The `named` form of `host.notify` and of the action `notify` effect; the SDK and its document. Size M. server-development. Not blocked.
3. **The bell opens the new notices** (`/#join=<space>`, an object `ref`). Size S. experience-design. After 1 and 2.
4. **Goals and Project send named notices** when owners are added. Size S each. The Goals and Project module agents (via `/module`), one patch bump each. After 2. To-do too, once its "assigned to" field is built (decision 8; its own step in [plan-todo-list](plan-todo-list.md), which product-planner adds there).
5. **The mail service and the address.** `SMTP_URL`, `MAIL_FROM`, the transport, the account's `email`, `emailConfirmed` and `notices` fields (on the export's lists), the routes, confirm and unsubscribe, the limits, the log lines, `tools/check-mail.mjs`. Size L. server-development. Not blocked (decisions 5 and 7): the transport is `nodemailer`, and no message goes to an address before it is confirmed.
6. **Notices to email.** The queue, the 10-minute gathering and the unread rule, the per-kind switches applied to bell and email. Size M. server-development. After 5. Not blocked (decision 6).
7. **Profile > Notices.** Size M. experience-design. After 5.
8. **Documentation:** a user guide section (Profile > Notices, what you are told), the API pages, the environment variables in the architecture overview. content-manager, for a feedback or production build only.

## Verify

- Step 1, checked by a tool: each route tells the right person once and never the doer, an agent, a guest, a demo account or anyone for the Lobby; the wording uses the template's words; a newer role notice replaces an older unread one; added-then-removed settles the first.
- Step 2, checked by a tool: the caller, agents, non-members and people who may not read the module are dropped; a `ref` that is not the module's own is refused; the list counts as one call.
- Steps 3 and 7: looked at live on a local server at 1280 and 390 px wide, two accounts in two browsers.
- Steps 5 and 6, checked by a tool with a fake transport: nothing sent with `SMTP_URL` unset; a read notice is not mailed; four adds in ten minutes make one message; the limits; confirm and unsubscribe tokens end; no address in any log line or in the owner's copy's left-out list by mistake.
- **Not checkable here:** a real message reaching a real inbox, and whether it lands in spam. That needs a real mail server with SPF and DKIM set up for the sending domain, which is the host's job. No LiveKit is involved anywhere in this plan.

## Open questions for Thomas

1. **Which other notices also go by email.** (a) Only the three kinds in this plan, plus the existing "You can enter <space>" (lean, a suggestion: start small, and add kinds once people say what they miss). (b) Also comment replies and mentions. (c) Every bell notice. Does not block; it widens step 6 later.

Answered 2026-12-20 and moved to Decisions: how the server sends mail (decision 5), when an email goes (6), who sets an address (7), To-do and people (8).
