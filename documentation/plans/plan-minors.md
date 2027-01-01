# Members Aged 13 to 17 and the Progress Page Plan

**Audience:** Thomas, who decides. Then server-development (age, consent, limits, the links), experience-design (the
sign-up step, the parent's pages, the progress page), and the To-do, Calendar and Study Guide module agents (who an
object is for). quality-assurance reads steps 1 to 6 as a security change whatever the build kind. A lawyer reads
"For the lawyer" before any of it is turned on.

**Status:** Draft, 2027-01-01, for issues #2346 and #2347. Thomas has decided the shape (see "Decisions"); the open
questions at the end are his. Nothing is built. Facts about the product were read as code on `main` at `bf32f318`;
nothing was run.

**This is not legal advice.** The planner is not a lawyer. Nothing here says what a law requires, or that a way of
asking is enough. Where the answer depends on the law, it is in "For the lawyer" and the plan waits for it.

## The idea

Much of the tutoring use is students from about grade 8 to the end of high school. Thomas wants them able to join with
a parent's consent, and kept from being alone with an adult in the product. Under 13 is not supported. A parent should
also be able to open a page, without an account, that shows how their child is doing and what comes next. That page is
useful for any goals, so it is not only for minors.

## Decisions

Thomas, 2027-01-01:

1. **Under 13 is not supported.** The benefit is for grade 8 to high school.
2. **Age is learned by asking a birth date at sign-up.**
3. **Consent is by email to a parent.** They read and agree by a link before the account opens.
4. **Limits for a minor:** no private one-to-one with an adult, no friend requests, and a parent can see their child's
   spaces and messages.
5. **One progress page per student, in core, not a new module.** It gathers from Goals, To-do, Study Guide and the
   Calendar, and uses core's share links. Any template can use it.
6. **It shows** goals and their steps, homework and test scores, the tutor's notes, sessions, and recommendations or
   next steps drawn from all of that.
7. **A parent opens it by a private link emailed to them.** It is live and can be turned off (#2347).

Earlier decisions this plan meets:

- **Friends, private calls and their chat** ([plan-members](plan-members.md)): a private call may be asked of a friend
  or someone in a shared space, and its chat is read by nobody else, owners included, and never saved. Decision 4 here
  is why minors are kept out of private calls: nobody could ever look.
- **Agreements** ([plan-legal-signup](plan-legal-signup.md)): a changed text asks everyone again at once; agents wait
  for their person. Its question for the lawyer on what age to ask is taken up here by decisions 1 and 2.
- **Study Guide** ([plan-study-guide](plan-study-guide.md), decision 4): everyone in the space sees every learner's
  results, "for the first try". Its step 4 (private results before anyone outside a family uses it) is still to build,
  and matters here.

## What it is today

- **Three doors make an account:** `POST /api/register`, `POST /api/invites/:token/accept` and an owner's
  `POST /api/users`. All go through `Store#addUser`. None asks an age. A guest comes in by a guest link
  (`POST /api/guest-join`) or the guest door (`POST /api/guest-door`) with only a typed name.
- **One gate** stands ahead of every route: `agreementGate` in `server/index.js`. It already holds an account back
  until it has agreed, and holds an ordinary agent back until its person has.
- **There is no message between two people** outside a private call. A Chat message marked private is seen only by its
  own author (`server/chat-history.js`). Space chat is text, kept 30 days and at most 500 public messages a space; its
  pictures are kept only for minutes.
- **A member can make a space and add people** they are friends with or share a space with (`mayAddPerson`). So any
  adult in a class can make a space holding only themselves and one student. That space has its own chat, call and
  modules, and nothing marks it as private.
- **The product records nothing of a call:** no video, no sound, and no lasting note of who was on it or when. OBS can
  record it, through the view links and the access key.
- **Email goes out** only where an owner has set up a mail account, and only to a person's own address.

## Every way an adult and a minor could be alone

This is the list to check the build against. "Closed" means the server refuses, whatever the role: an owner, a
moderator and the host admin are refused like anyone else.

| Way | Today | In this plan |
|---|---|---|
| A private call from Members (`POST /api/asides/invite`) | friends and shared spaces | Closed, in `callRefusal` |
| A private conversation from a call (`POST /api/asides`, `private: true`), of two or more | the same rule | Closed for any group with a minor in it: others can leave, and two are left |
| An aside that is not private, started by an owner or moderator | allowed | Closed for a minor: same reason, and it has its own chat and call that no parent sees |
| **The call in an ordinary space where only the two are on it** | allowed | **Question 1.** This is what a tutoring session is |
| **A space holding only the two,** made that way or left that way when others go | any member can make one | Only an owner puts a minor in a space (question 4). Becoming one adult and one minor is told to the parent |
| An adult joins a space by its "anyone with an account" entry, or is let in by request | allowed | A space with a minor is by invitation only; its entry cannot be opened |
| Friend requests, either way, and friendships made before | allowed | Closed; older ones are removed when the person is found to be a minor |
| A guest, by link or at the door: an adult nobody knows | allowed | Closed (question 5): a space with a minor takes no guests, and a guest link there stops working |
| Members page: finding a minor, seeing them online | everyone, where the owner shows everyone | A minor is shown only to people in a space they share, with no Call or Add friend |
| Booking pages ([plan-booking-pages](plan-booking-pages.md)) | a person publishes times a stranger can book | A minor cannot publish one. A tutor's page can still be booked by anyone with a typed name, and the meeting is then wherever it says |
| Share links and calendar addresses made by a minor | with the module's permission | Closed for a minor: they put a child's first name and words outside |
| Writing to each other in Documents, comments, the Whiteboard, a To-do's notes | open to all in the space | Stays, like chat, but is **not** in the parent's messages. The parent's page says so |
| An agent in the space | reads and posts | Never counts as the other adult in the room |

**What no build can stop,** to be said plainly in the texts: two people swapping a phone number in chat and talking
somewhere else; an adult signing up with a false birth date, as a child or not; a child giving their own second email
address as the parent's; someone filming a screen. That a stated "minor" could be an adult is the reason the lean is no
private calls for minors at all, not only with adults (question 2).

## Options on the real choices

### 1. One tutor and one student in an ordinary space

- **A. Allow it.** An ordinary space is not private: owners can enter it and the parent can see its messages. *Costs:*
  nothing. *But* a call between two is seen and kept by nobody, which is hard to tell apart from what decision 4 stops.
- **B. Never one adult and one minor on a call.** The second to join is refused, and a call left with just the two ends
  after a minute. *Rules out* one-to-one tutoring unless a parent or another adult sits in every time.
- **C. Allowed once the parent says yes for that space (the lean).** When a space is down to one adult and one minor,
  its call and chat stay closed until the parent ticks "One-to-one sessions with Ana in Algebra". The parent is emailed
  once for each such space, can take it back at any time, and their page lists each session: who, when, how long. In a
  bigger space, a call with only the two of them on it needs the same yes. *Costs:* a small record of calls a minor is
  on, which the progress page needs for past sessions anyway.

### 2. How the parent sees spaces and messages

- **A. On the parent's own page, by the emailed link, with a code (the lean).** Progress opens from the link alone, as
  decided. Messages also ask for a six-digit code sent to the parent's address, because a forwarded link would
  otherwise open a child's messages to anyone. *Costs:* one more short step.
- **B. The link alone opens everything.** Simplest; whoever has the link has the messages.
- **C. A visitor account for the parent.** The level exists in the ladder ([plan-space-roles](plan-space-roles.md)) and
  shows everything in the space live, calls included. *But* it shows them every other family's child too. Good for a
  parent who wants to sit in on a one-to-one space; wrong as the only way.

### 3. Whose messages

A class space holds other children. **Lean:** the parent reads their own child's messages and the adults' in full; a
message by another minor shows only as "Another learner wrote here". *The other way,* the whole chat, is simpler and
gives every parent every child's words.

### 4. How work is told apart in a shared space

| Source | What it knows today | Needed |
|---|---|---|
| Goals | `owners`, a list of people, on a goal; its steps and notes sit under it | Nothing stored; say so in the manifest |
| Study Guide | each attempt and deck progress is stored by person | Nothing stored; a way for core to read it |
| To-do | no assignee; `by` is a display name only | a **For** field |
| Calendar | no people, no attendance | a **For** field |

**Lean:** the objects' shared summary (`objectSummary`, `refs.produces`) gains one field, `people`: the keys an object
is for. Goals points it at `owners`; To-do and Calendar add **For**. In a space with a single learner, an object with
nobody named is theirs. In a shared space it is left off the page, never guessed, because a title may name another
child. *The other way,* one space per student with no new field, is cheaper and leaves group classes without a page.

### 5. Who writes the next steps

- **A. AI drafts, the tutor approves (the lean).** Nothing an AI wrote reaches a parent unread. Where AI is off or not
  consented to, the same box is written by hand.
- **B. Plain rules only** ("2 tasks are late", "Fractions test: 60%, try again"). No AI, always there, shallow. These
  lines can also start the tutor's draft, so B is built first and A is added to it.
- **C. AI straight to the parent.** Not advised: a wrong statement about a child, with no one to answer for it.

## The contract

Written on the leans. A line marked (Q*n*) changes with that answer. Route and file names are the builder's.

### Age

- **Asked once, of every new account,** and of an account that has no date when it next opens a page. One form, one
  sentence: "When were you born?" It does not say which ages pass. The server works out the age, never the page.
- **Under 13:** no account is made and the date is not kept. "You can't make an account here." The browser is refused
  for a day so the next try is not simply another year; this is a nudge, not a lock.
- **18 or over:** carries on as today.
- **13 to 17:** the account is made and waits (see "Consent").
- **Stored:** `born` on the account, a day. It is answered only to the person themselves. Others get at most a yes or
  no, `minor`, and only the owners and the moderators of that person's spaces get it, shown as **Under 18**. An adult
  refused a call reads "You can't call this person." with no reason.
- **Changing it:** not by the person. An owner can correct it; a change that makes a minor an adult asks for a
  confirmation, is written to the activity list, and is emailed to the parent.
- **An account an owner makes** asks for nothing then; the person is asked at first sign-in. The host admin's stand-in,
  agents and demo people are never asked and read as adults. An owner must be an adult.
- **Guests** (Q5): asked the same date, and nothing but the answer "18 or over" is kept. Under 18 reads "Ask for an
  account to join." because a guest cannot wait for a parent.

### Consent

1. The teen gives a parent's name and email: not their own address, nor one on another minor's account. They see
   "We'll ask your parent or guardian. You can come in once they agree", with **Send again** and **Change address**.
2. The account is **held**: the gate that holds someone who has not agreed answers the same way, `{ held: true }`, and
   a page goes to the waiting page. A held person is in no space's people and not on the Members page.
3. The email says who asked, which environment, and what is asked. Opening the link never agrees to anything (mail
   scanners open links); a button does.
4. **The parent's page** shows one text at a time: the parent's consent text, then the terms and privacy notice. Then
   the parent types their full name, says what they are to the child, sets the choices below, and agrees.
5. **Choices,** each its own switch, off until ticked, changeable later: AI may be used and may read my child's work
   (Q7); my child may be shown on a stream or recording (Q8). One-to-one sessions are asked for each space when needed.
6. **The record,** per environment, added to and never rewritten: the child's key, the text and its version, the time,
   the typed name, the relation, the address, each choice and each change of one. The exact text of each version is
   kept too, or the record names words nobody can show.
7. **The teen still agrees to the terms themselves,** as everyone does.
8. **No answer:** a reminder after 3 days; after 14 days the waiting account and the parent's address are deleted.
9. **Withdraw:** one button on the parent's page. The account is held again at once: sessions and live streams end, and
   they are taken off any call. What happens to their work is Q9.
10. **A changed consent text** (Q9): the parent is emailed. The teen is not stopped for 14 days, then held.
11. **Turning 18:** worked out from the date, in the environment's time zone. That day the limits lift, every parent
    link stops and the person is told. They agree to the terms again in their own right. A week before, both are told.

### Limits

- **One rule in one place:** `server/minors.js`, pure, asked by every door in the table above. It is never a Roles
  permission, because an owner could tick that back on.
- **Streams** (Q8): a viewer's token covers a whole call and cannot leave one person out. So for a call in a space
  with a minor whose parent has not ticked streaming, no viewer token is made, and the per-person view answers as
  empty. Someone recording their own screen cannot be detected.
- **When someone becomes known as a minor** (their date is given or corrected): friendships, requests, private calls,
  guest links and entry of their spaces, share links, booking pages and calendar addresses change in the same moment.
  The owner gets one list of what was changed.

### AI

- **A minor's work reaches an AI two ways:** the in-app AI (Chat's `/ai`, the Assistant, a module's own AI), and an
  outside agent such as Claude reading the space by its token (`read_data`, `read_chat`, `search_objects`). Both leave
  the server. Another member asking the in-app AI sends the child's words as surely as the child asking.
- **Lean (Q7): by space.** While a space has a minor whose parent has not ticked AI, the in-app AI is off there for
  everyone, and agents are answered as for a space they are not in. Hiding only the child's own objects is not reliable:
  To-do, for one, stores an author's display name, not their key.
- **A minor connects no agent of their own,** ticked or not. An agent is a way in and out that no parent sees.
- Whether a provider accepts content by or about minors is for each provider's terms and the lawyer
  ([plan-release](plan-release.md), "AI provider terms").

### The parent's page

- **Three parts:** Progress, **Spaces and messages**, and **Consent** (what was agreed, the choices, Withdraw).
- **Spaces and messages:** each space by name, the adults in it, the sessions, and the messages as Q3 says. Chat's 30
  days and 500 messages hold here too. A picture shows as "A picture was sent". A message deleted by an adult stays
  readable to the parent, marked deleted, until the 30 days are up (Q6).
- **The teen is told,** on the waiting page and always in Profile: "Your parent can read your messages here."
- **The address can be replaced** by the parent (**New link**) or an owner. The old one stops at once.
- **A second parent or guardian** can be added by the first, with their own link. Who may consent, and what happens
  when two disagree, is for the lawyer.

### The progress page

- **Who has one:** a learner, marked with a flag. Flags exist ([plan-space-roles](plan-space-roles.md)) and say who
  something is for without changing rights. Education declares `learner`; any template may declare its own.
- **In the product:** a page per learner in a space, read by that learner, the space's moderators and owners. Not by
  other members. Anyone outside opens it only by link.
- **What it shows,** each part left out when empty:
  - **Goals:** each goal for this person, its progress, its steps, done or not.
  - **Homework:** the tasks for this person: due, done, late.
  - **Tests:** each practice test they took: the last score and best, when, never a question or an answer, and never
    another learner's score or a class average.
  - **Notes from the tutor:** written on this page for the parent, dated. A new small record in core; notes elsewhere
    (Goals, Documents, comments) are never pulled in, because they were not written for a parent.
  - **Sessions:** coming ones from the Calendar; past ones from the record of calls if Q1 is C, otherwise "planned",
    never "attended".
  - **Next steps:** up to five short lines, approved by a tutor, with who and when. A draft is never in what a link
    answers.
- **The link:** a new kind on core's public door, held by the person, live and never a stored copy. The server builds it
  at each open from a fixed list of fields. It is drawn by the page that draws shared documents now.
- **Who can send it:** for a minor, the parent's link has it from the start. An adult learner sends and turns off their
  own; a tutor cannot send an adult's progress out. It ends when the person leaves the space, or at 18 for a minor.
- **Email:** the link once. A weekly summary is not in this plan.

## Reuse check

(1) use what core has; (2) extend core once; (3) build it in a module.

| Piece | What core has | Which |
|---|---|---|
| Holding an account back | `agreementGate`, `mustAgree`, `AGREEMENT_OPEN` in `server/index.js` | 2: one gate with an ordered list of reasons (birth date, parent, agreements), not a second gate |
| The texts and versions | `server/agreements.js`, `DOCS`, versions by hash | 2: a text may be for parents only (`PARENT_CONSENT_FILE`), not asked of everyone |
| The consent record | `GuestAgreements`, added to only | 2: lift its file handling into one append-only record both use |
| Showing a text | `/agree` and its steps (`public/agreement-steps.js`), formatted and one text at a time since #2348 | 1: the same reader and steps, no second one |
| The emailed links | `server/share-links.js`: hashed token, sealed copy, end, turn off, limits, headers, `LinkRecords` held by a person | 2: two new kinds on `mountSharedDoor`, the consent ask and the parent's page |
| The code before messages | the link's own password unlock and its signed cookie | 2: the emailed code unlocks the same way |
| Sending mail | `server/mail.js`, its caps and server log lines | 2: a kind `parent`, to an address that is no account's, under the same five a day for one address. Without that cap the sign-up form mails strangers |
| A date, a switch, a question before acting | the form standard, `.sdk-switch`, `confirmDialog` (`public/confirm.js`) | 1 |
| Private calls and friends | `callRefusal`, `mayAddPerson`, `findsMember`, `server/friends.js` | 1: each asks the new rule; no second list of who may call whom |
| Who may enter | `mayEnter` in `server/space-access.js` | 2: one condition there, so every route follows |
| Who was on a call | the live register (`server/live.js`), in memory only | 2: a small record, for calls with a minor or a learner |
| Chat for the parent | `server/chat-history.js` | 2: a reading for one child, and deleted messages kept until their time for these spaces |
| Goals | `owners`, `doneAt`, `progress` | 1, through the summary |
| Who an object is for | nothing shared; Goals has `owners` | 2: `people` in `objectSummary`, and one **For** picker in the SDK for To-do and Calendar, which Goals' owner picker moves onto |
| To-do, Calendar | the objects | 3: the stored **For** field, patch version each |
| Test scores | Study Guide's `attempt:{test}:{person}:{n}` with `score` and `total` | 2: a module may declare results by person for core to read; no module is named in core |
| Who is a learner | flags | 1 |
| The page's drawing | `public/shared-document.js`'s sections, rows, tasks, tables and stamps, and the shared empty state | 1; a progress bar is the one block it lacks, so 2, looking as `host.ui.progress` does |
| AI allowed in a space | `server/ai-policy.js`, the space's AI switch; the agents' gate | 2: one more reason to refuse in each |
| Drafting next steps | `host.ai` and the prompt layer | 2: one task; approval is this page's own |

## For the lawyer

None of these has an answer here, and nothing goes on for real people before they do.

1. Whether an emailed link and a typed name is enough proof that a parent agreed, for 13 to 17, where the students
   live. Whether the lowest age differs by place, and whether the product must know the place.
2. The parent's consent text, and the terms and privacy notice as they apply to minors. The privacy draft says today
   that no age is asked and no email is sent; the second is already out of date and the first would be.
3. Whether a minor can agree to the terms at all, and to the beta NDA.
4. Who counts as a parent or guardian; two who disagree; a school or tutor agreeing instead.
5. Whether school records rules apply when a tutor works for a school.
6. How long the consent record, the parent's address and the birth date are kept, after withdrawal, deletion and 18.
7. What must be deleted on withdrawal, including words in shared chat and documents; and for an account found to be
   under 13.
8. Showing a minor's messages to a parent: what the teen must be told, and the words of others in the same chat.
9. A minor's work going to an AI provider, and each provider's own terms.
10. A minor on a stream or recording, including when the recording is made by the owner's own software.
11. Who answers for it on a server someone else runs; and any duty to act or report when harm is seen or reported.
12. Tutors: whether checks on adults are needed. The product does none and must not seem to.

## Existing accounts

- **Everyone is asked once,** the next time they open a page, by the same gate a changed text uses. An open page is
  stopped for it, so the switch goes on outside session hours.
- **13 to 17:** held until a parent agrees. Their work stays where it is. The owner sees who is waiting, and can resend.
- **Under 13:** closed at once and the owner told. Deletion waits on the lawyer's answer.
- **Nobody is guessed to be a minor** from a template, a space or a name.
- There is no data migration: an account with no date is simply one that has not been asked.
- **A restored copy** drops consents, as it drops agreements today, so parents are asked again on another server; the
  host's own backup keeps them.

## Left to build, in order

Sizes: **S** one file or page and its check; **M** a few files in one layer; **L** server and pages together with new
stored data. Each step leaves `main` green. Steps 1 to 6 sit behind one switch that stays off until the lawyer has
answered and step 6 is in, because a half-built set would either lock teenagers out or let them in without limits.

| Step | What | Who | Size | Needs |
|---|---|---|---|---|
| 0 | The option pages and mocks below | experience-design | M | Q1 to Q4 |
| 1 | The birth date, the one gate, the switch, existing accounts, the owner's correction | server-development, then experience-design | L | Q5, Q10 |
| 2 | The limits: `server/minors.js` and every row of the table | server-development, then experience-design for the refusals | L | 1, Q1, Q2, Q4, Q5 |
| 3 | The parent: text, email, link, record, choices, withdraw, 18 | server-development, then experience-design | L | 1, mocks, Q9, Q11 |
| 4 | The record of calls, and the one-to-one yes for a space | server-development | M | 2, 3, Q1 |
| 5 | The parent's **Spaces and messages**, with the code | both | M | 3, Q3, Q6 |
| 6 | AI, agents and streams | server-development | M | 3, Q7, Q8 |
| 7 | `people` in the summary, the **For** picker, results by person | server-development, experience-design | M | Q12 |
| 8 | **For** in To-do; **For** in Calendar; Goals and Study Guide declare theirs | module agents | S each | 7 |
| 9 | The progress page inside the product, with the tutor's notes and next steps by hand and by rule | both | L | 7, 8, mocks |
| 10 | The progress link, for an adult learner and on the parent's page | both | M | 9; 3 for parents |
| 11 | The AI draft of next steps, with approval | server-development | M | 6, 9, Q13 |
| 12 | Documents, and the facts for the lawyer's privacy notice | content-manager | M | each step |

Steps 7 to 10 do not need minors: they can go first and be useful to adult learners while the lawyer reads.

### Option pages and mocks before building

Each shows the live version beside it where one exists, at desktop and phone widths, with real lengths of text.

1. **The birth date step** on sign-up, an invite, the guest form and for an existing account; and the refusal.
2. **The waiting page** the teen sees, and the parent's email as plain text.
3. **The parent's consent page,** one text at a time, the switches, the typed name. Two or three layouts.
4. **The parent's page after:** Progress, Spaces and messages, Consent. Two or three layouts; the one that matters most.
5. **The progress page** as the tutor sees it, with a draft of next steps to approve, for one learner and for a class.
6. **Small ones:** the **Under 18** mark, the one-to-one yes, the owner's list of who is waiting.

## Verify

- **Checked by a tool:** every row of "Every way an adult and a minor could be alone", tried as a member, moderator,
  owner, host admin, guest and agent, by route and not by page; each birthday edge (the day before 13 and 18, 29
  February, time zones); a held account refused on every route in the route table but the named few; a GET of the
  consent link agreeing to nothing; withdrawal ending sessions and streams; the mail cap; a second learner's name,
  score or message never in a first learner's answer; a draft never in a link's answer; the birth date in no answer but
  the person's own; with the switch off, every answer as before.
- **Verified live, a local server:** sign up as 12, 15 and 30; agree as a parent with a test mail account; withdraw.
- **Cannot be checked here:** a real call: being taken off it on withdrawal, the one-to-one rule as people come and go,
  and a stream with a minor in it need LiveKit and two or three people. Whether any of this is enough in law.

## Open questions

The planner's lean is given with each. "Blocks" names the steps that cannot start without the answer.

1. **One tutor and one student on a call in an ordinary space** (blocks 2 and 4): allowed, never, or once the parent
   says yes for that space? *Lean: once the parent says yes,* with each session listed for them.
2. **Two minors in a private call** (blocks 2): decision 4 names adults only. *Lean: no private calls for minors at
   all,* because an adult can sign up as 15.
3. **Whose messages a parent reads in a shared space** (blocks 5). *Lean: their child's and the adults';* other
   minors' are hidden. And a code by email before messages open? *Lean: yes.*
4. **Who may put a minor in a space** (blocks 2). *Lean: owners only;* a minor does not make spaces.
5. **Guests** (blocks 1 and 2). *Lean: a guest under 18 is turned away and told to ask for an account;* and no guests
   in a space that has a minor.
6. **A message an adult deletes** (blocks 5). *Lean: the parent can still read it, marked deleted,* until its 30 days
   are up.
7. **AI where a minor is** (blocks 6). *Lean: off for that space, agents too, until each minor's parent ticks it.*
8. **Streams and recording** (blocks 6). *Lean: no view links for that space's call until each parent ticks it.*
9. **Withdrawing, and a changed consent text** (blocks 3). *Lean: withdrawing holds the account at once and deletes it
   after 30 days; a changed text gives the parent 14 days.* This differs from "everyone agrees again at once", because
   the parent is not there when the teen is stopped. The lawyer's answer comes first.
10. **Where the birth date is asked** (blocks 1): every environment, or where it is switched on? *Lean: every
    environment on a hosted server; on a single-environment install only when the host sets a variable,* so those keep
    behaving as now. Games groups may have teenagers too, so not by template.
11. **An environment with no email set up** (blocks 3): a parent cannot be asked. *Lean: people aged 13 to 17 are told
    to ask the owner, and the owner sees why.* No consent on paper in the first version.
12. **Who a task or a session is for** (blocks 7). *Lean: a **For** field in To-do and Calendar.* Without it a page is
    right only where a space has one learner.
13. **Who writes the next steps** (blocks 11). *Lean: the AI drafts, the tutor approves;* by hand where AI is off.
14. **Telling someone something is wrong** (blocks turning it on): there is no way to report a person today, and
    [Report a problem](plan-report-a-problem.md) is about the product. *Lean: a small "Tell the owner" for a minor and
    a parent, planned on its own.* If the worry is about the owner, it needs to reach the host.

Small choices taken on the lean unless Thomas says otherwise: code says `guardian`, because `parent` already means
other things there, and people read "parent or guardian"; the mark reads **Under 18**; a minor cannot be an owner or
moderator; the parent does not see the teen's `/ai` questions.
