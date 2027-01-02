# Members Aged 13 to 17 and the Progress Page Plan

**Audience:** Thomas, who decides. Then server-development (age, consent, limits, the links), experience-design (the
sign-up step, the parent's pages, the progress page), and the To-do, Calendar and Study Guide module agents (who an
object is for). quality-assurance reads steps 1 to 6 as a security change whatever the build kind. A lawyer reads
"For the lawyer" before any of it is turned on.

**Status:** Draft, 2027-01-01, for issues #2346 and #2347. Thomas decided the shape and answered five questions that
day (decisions 8 to 12), and answered most of the rest on 2027-01-02 (decisions 13 to 23). Two points are still open
(see "Open questions"). Nothing is built. Facts about the
product were read as code on `main` at `bf32f318` (who may add people to a space, at `75de75a0`); nothing was run.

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

His answers to questions 1, 2, 4, 5 and 15 of this plan, the same day:

8. **One tutor and one student may be alone on a call in an ordinary space only if a parent agrees.** Reason: that is
   how one-to-one tutoring works.
9. **Two students may have a private call with each other, as part of the parent's agreement.** The planner's lean was
   no private calls for minors at all. *The risk:* someone who signs up with a false age counts as a student, so an
   adult could be alone with a child in a call nobody can hear. What lowers it is under "Private calls between
   students"; nothing here removes it.
10. **Owners and moderators may add a student to a space.** A member who is neither may not.
11. **No guests with students.** A space with a student takes no guests, and nobody under 18 comes in as a guest.
12. **A private call between two students has a chat, and it is saved so a parent can read it.** The planner's lean was
    no chat in these calls. Reason: a parent can see their child's messages (decision 4). It changes
    [plan-members](plan-members.md), decision 15, for calls between minors only.

His answers of 2027-01-02:

13. **In a shared space a parent reads their own child's messages and the adults'.** Other minors' messages are hidden.
14. **A message an adult deletes or edits stays visible to the parent, marked,** until its 30 days are up.
15. **AI and agents are off in a space with a minor until each minor's parent ticks it.**
16. **View links and recording are off for the call of a space with a minor until each minor's parent ticks it.**
17. **Withdrawing consent holds the account at once and deletes it after 30 days.** A lawyer is to confirm this.
18. **The birth date is asked in every hosted environment.** A single-environment install asks only when it is switched
    on, so it otherwise behaves as now.
19. **Where no email is set up, a teen waits:** they are told to ask the owner, and the owner sees why. There is no
    consent on paper.
20. **To-do and Calendar get a For field,** saying who a task or a session is for.
21. **The AI drafts the next steps and the tutor approves them.** Where AI is off they are written by hand.
22. **There is a small "Tell the owner",** planned on its own. It is needed before any of this is turned on.
23. **Both students' parents see the whole chat of a private call between the two.**

Earlier decisions this plan meets:

- **Friends, private calls and their chat** ([plan-members](plan-members.md)): a private call may be asked of a friend
  or someone in a shared space, and its chat is read by nobody else, owners included, and never saved. So an adult and
  a minor never share one (decision 4). Between students it is allowed (decision 9), and there the chat is saved for
  their parents (decision 12). For adults nothing changes.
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
- **Whoever makes a space is its moderator.** They pick its first people as they make it; after that only an owner
  changes who is in it. So decision 10 gives moderators a right they do not have today, and read with the line above it
  reaches every member who makes a space. "Who adds a student" says what stops that being a way to be alone with one.
- **The product records nothing of a call:** no video, no sound, and no lasting note of who was on it or when. OBS can
  record it, through the view links and the access key.
- **Email goes out** only where an owner has set up a mail account, and only to a person's own address.

## Every way an adult and a minor could be alone

This is the list to check the build against. "Closed" means the server refuses, whatever the role: an owner, a
moderator and the host admin are refused like anyone else.

| Way | Today | In this plan |
|---|---|---|
| A private call from Members (`POST /api/asides/invite`) | friends and shared spaces | Closed between an adult and a minor, in `callRefusal`. Open between two minors who share a space (decision 9) |
| A private conversation from a call (`POST /api/asides`, `private: true`), of two or more | the same rule | Closed for any group that holds both an adult and a minor: others can leave, and two are left. Open when all are minors |
| An aside that is not private, started by an owner or moderator | allowed | Closed for a minor: same reason, and it has its own chat and call that no parent sees |
| **The call in an ordinary space where only the two are on it** | allowed | Only with a parent's yes for that adult in that space (decision 8). An owner needs it too |
| **A space holding only the two,** made that way or left that way when others go | any member can make one | Owners and moderators add students (decision 10), but the student is not let into a space of two until the parent says yes. See "Who adds a student" |
| An adult joins a space by its "anyone with an account" entry, or is let in by request | allowed | A space with a minor is by invitation only; its entry cannot be opened |
| Friend requests, either way, and friendships made before | allowed | Closed; older ones are removed when the person is found to be a minor |
| A guest, by link or at the door: an adult nobody knows | allowed | Closed (decision 11): a space with a minor takes no guests, and a guest link there stops working |
| Members page: finding a minor, seeing them online | everyone, where the owner shows everyone | A minor is shown only to people in a space they share, with no Add friend; Call shows only from one minor to another |
| Booking pages ([plan-booking-pages](plan-booking-pages.md)) | a person publishes times a stranger can book | A minor cannot publish one. A tutor's page can still be booked by anyone with a typed name, and the meeting is then wherever it says |
| Share links and calendar addresses made by a minor | with the module's permission | Closed for a minor: they put a child's first name and words outside |
| Writing to each other in Documents, comments, the Whiteboard, a To-do's notes | open to all in the space | Stays, like chat, but is **not** in the parent's messages. The parent's page says so |
| An agent in the space | reads and posts | Never counts as the other adult in the room |

**What no build can stop,** to be said plainly in the texts: two people swapping a phone number in chat and talking
somewhere else; an adult signing up with a false birth date, as a child or not; a child giving their own second email
address as the parent's; someone filming a screen. A stated "minor" could be an adult, and two students may call each other
privately (decision 9), so this is the one place where the product itself leaves that open.

## Options on the real choices

### 1. One tutor and one student in an ordinary space (decided: C)

- **A. Allow it.** *Not chosen.* An ordinary space is not private: owners can enter it and the parent can see its messages. *Costs:*
  nothing. *But* a call between two is seen and kept by nobody, which is hard to tell apart from what decision 4 stops.
- **B. Never one adult and one minor on a call.** *Not chosen.* The second to join is refused, and a call left with just the two ends
  after a minute. *Rules out* one-to-one tutoring unless a parent or another adult sits in every time.
- **C. Allowed once the parent agrees (chosen, decision 8).** The yes names the adult and the space. How it works is in
  the contract, "One tutor and one student". *Costs:* a small record of calls a minor is
  on, which the progress page needs for past sessions anyway.

### 2. How the parent sees spaces and messages (the code is still open)

- **A. On the parent's own page, by the emailed link, with a code (the lean).** Progress opens from the link alone, as
  decided. Messages also ask for a six-digit code sent to the parent's address, because a forwarded link would
  otherwise open a child's messages to anyone. *Costs:* one more short step.
- **B. The link alone opens everything.** Simplest; whoever has the link has the messages.
- **C. A visitor account for the parent.** The level exists in the ladder ([plan-space-roles](plan-space-roles.md)) and
  shows everything in the space live, calls included. *But* it shows them every other family's child too. Good for a
  parent who wants to sit in on a one-to-one space; wrong as the only way.

### 3. Whose messages (decided: the child's and the adults')

A class space holds other children. **Chosen (decision 13):** the parent reads their own child's messages and the
adults' in full; other minors' messages are hidden. The planner suggests each shows only as "Another learner wrote
here". *Not chosen:* the whole chat, which is simpler and gives every parent every child's words.

### 4. How work is told apart in a shared space

| Source | What it knows today | Needed |
|---|---|---|
| Goals | `owners`, a list of people, on a goal; its steps and notes sit under it | Nothing stored; say so in the manifest |
| Study Guide | each attempt and deck progress is stored by person | Nothing stored; a way for core to read it |
| To-do | no assignee; `by` is a display name only | a **For** field |
| Calendar | no people, no attendance | a **For** field |

**Decided (decision 20):** To-do and Calendar get **For**. The planner's way to carry it: the objects' shared summary (`objectSummary`, `refs.produces`) gains one field, `people`: the keys an object
is for. Goals points it at `owners`; To-do and Calendar fill it from **For**. In a space with a single learner, an object with
nobody named is theirs. In a shared space it is left off the page, never guessed, because a title may name another
child. *Not chosen:* one space per student with no new field, is cheaper and leaves group classes without a page.

### 5. Who writes the next steps (decided: A)

- **A. AI drafts, the tutor approves (chosen, decision 21).** Nothing an AI wrote reaches a parent unread. Where AI is off or not
  consented to, the same box is written by hand.
- **B. Plain rules only.** *Not chosen alone.* ("2 tasks are late", "Fractions test: 60%, try again"). No AI, always there, shallow. These
  lines can also start the tutor's draft, so B is built first and A is added to it.
- **C. AI straight to the parent.** *Not chosen.* Not advised: a wrong statement about a child, with no one to answer for it.

## The contract

Written on the decisions, and on the planner's leans where there is none. A line marked (Q*n*) changes with that open
question. Route and file names are the builder's.

### Age

- **Where** (decision 18): every hosted environment asks. A single-environment install asks only when the host switches
  it on with an environment variable, and otherwise behaves as now.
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
- **Guests** (decision 11): asked the same date, and nothing but the answer "18 or over" is kept. Under 18 reads "Ask for an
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
   (decision 15); my child may be shown on a stream or recording (decision 16). One-to-one sessions are asked for each adult and space
   when needed.
   **Private calls between students are not a switch:** they are part of what the parent agrees to (decision 9), so the
   page says them on their own line above the button, never only inside the long text. Words for the lawyer to rework:
   "Your child can have private calls with other students in their spaces. Nobody else can see or hear these calls, and
   we do not record them. What the students type to each other in a private call is saved for 30 days, and you and the
   other student's parent can read it. We ask each student's age but do not check it."
6. **The record,** per environment, added to and never rewritten: the child's key, the text and its version, the time,
   the typed name, the relation, the address, each choice and each change of one. The exact text of each version is
   kept too, or the record names words nobody can show.
7. **The teen still agrees to the terms themselves,** as everyone does.
8. **No answer:** a reminder after 3 days; after 14 days the waiting account and the parent's address are deleted.
9. **Withdraw:** one button on the parent's page. The account is held again at once: sessions and live streams end, and
   they are taken off any call. The account is deleted after 30 days (decision 17; a lawyer is to confirm).
10. **A changed consent text** (Q9): the parent is emailed. The planner's lean: the teen is not stopped for 14 days,
    then held.
11. **No email set up** (decision 19): a parent cannot be asked, so the account waits. The teen is told to ask the
    owner, and the owner sees why. There is no consent on paper.
12. **Turning 18:** worked out from the date, in the environment's time zone. That day the limits lift, every parent
    link stops and the person is told. They agree to the terms again in their own right. A week before, both are told.

### One tutor and one student

Decision 8. "One-to-one" below is exactly one adult and one minor; an agent is not counted as either.

- **The yes** is the parent's, for one adult in one space: "One-to-one sessions with Ana in Algebra". Another adult or
  another space is a new yes. The parent is emailed when it is first needed and can take it back on their page.
- **In a space of two without it,** the student is **waiting**, not in: they see nothing of it, and nobody there can
  write to them, in chat or any module. The tutor reads "Waiting for a parent to agree to one-to-one sessions."
- **In a bigger space without it,** the call never holds just those two. The second to join is refused: "Wait for
  someone else, or ask a parent to agree to one-to-one sessions." When a third person leaves, both are told, and the
  call ends after a minute unless someone joins.
- **No role gets round it.** An owner, a moderator and the host admin need the same yes for themselves. None of them can
  give it, see the parent's link or change the parent's address to their own; an owner's **New link** goes only to the
  address the parent agreed with.
- **The parent's page lists each session:** who, when, how long.

### Who adds a student

Decision 10: owners anywhere, and a moderator in a space they moderate.

- **A moderator gains the right to add a student,** and only one they share a space with already, as `mayAddPerson` asks
  today. A student never makes a space or adds anyone.
- **What stops a moderator being alone with one.** Any member becomes a moderator by making a space, so the role itself
  is no protection. The parent's yes is:
  1. Adding a student to a space where they would be the only other person leaves them waiting until the
     parent agrees.
  2. Adding two people and then removing one brings the space down to two: the student is waiting again until
     the parent agrees, and is told why.
  3. A third account that never shows up does not help on a call, since the call counts who is on it. It does keep the
     space's chat and modules open, which is why the next point is there.
  4. The parent is told of **every** space their child is added to, with the adults in it by name, and the environment's
     owners get a notice when a moderator who is not an owner does it.
- **What it does not stop:** writing to a student in Documents, comments or the Whiteboard of a space with a third
  person in it who never looks. The parent sees that space's chat, not those modules.

### Private calls between students

Decision 9. A private call, or a private conversation from a call, may hold minors only.

- **Who:** students who share a space, both with a parent's agreement in force. There are no friends to call (decision
  4). No adult can be asked in or look in. On the day one of them turns 18, or a date is corrected, the call ends.
- **What lowers the risk** of an adult with a false age: an account reaches another student only after an owner or a
  moderator adds it to their space, where it is marked **Under 18** for them to question; its own parent's address had to
  agree; there are no friend requests to get near a child outside that space; and each parent's page lists every private
  call, with whom and how long. None of these is proof of age.

### The chat in those calls

Decision 12. Today every private call's chat is held in memory only and is gone when the last person leaves. That stays
for adults. For a call between minors:

- **Kept:** each message is written to disk as it is sent, in a file of its own, apart from the space chat and from
  people's private AI messages. If it can't be saved it isn't sent, and the student is told.
- **How long:** as long as space chat, 30 days from each message and at most 500 a call. Ending the call changes nothing
  for the parents. An account deleted, or a consent withdrawn, before then is for the lawyer.
- **The students** see what they see now: the chat goes from their screen when both have left. The line above it says so
  and who can read: "You, Sam, and your parents can read this. It leaves your screen when you both leave. Parents can
  read it for 30 days."
- **Who can read it:** each student's own parent, on their page under **Spaces and messages**, as "Private call with
  Sam", beside the call's time and length, and with the same emailed code if Q3 is a yes. Nobody else in the
  product: not owners, moderators, the host admin, agents or the AI. It is in no search, no server log and not in the
  owner's copy of the environment. Whoever runs the server can reach its files and backups, as with everything kept,
  and the privacy notice has to say so.
- **Both sides are shown** (decision 23). In a class chat another student's words are hidden from a parent
  (decision 13); here half a conversation would hide the very words a parent needs, those of someone who may not be a
  student. So each parent reads another family's child, and both the consent and the students' line say it.
- **Nothing is hidden by deleting or editing.** The parent reads the message as first sent, marked deleted or changed.
- **Text and links only** (the planner's lean). Chat pictures are kept for minutes, so a parent would see only that one
  was sent. The picture button is not there in these calls.
- **When a parent stops being able to read:** the day their own child turns 18, or when their link is turned off. The
  other student's parent keeps reading until the 30 days are up.

### Limits

- **One rule in one place:** `server/minors.js`, pure, asked by every door in the table above. It is never a Roles
  permission, because an owner could tick that back on.
- **Streams and recording** (decision 16): a viewer's token covers a whole call and cannot leave one person out. So for a call in a space
  with a minor whose parent has not ticked streaming, view links and recording are off: no viewer token is made, and
  the per-person view answers as empty. Someone recording their own screen cannot be detected.
- **When someone becomes known as a minor** (their date is given or corrected): friendships, requests, private calls,
  guest links and entry of their spaces, share links, booking pages and calendar addresses change in the same moment.
  The owner gets one list of what was changed.

### AI

- **A minor's work reaches an AI two ways:** the in-app AI (Chat's `/ai`, the Assistant, a module's own AI), and an
  outside agent such as Claude reading the space by its token (`read_data`, `read_chat`, `search_objects`). Both leave
  the server. Another member asking the in-app AI sends the child's words as surely as the child asking.
- **Off by space** (decision 15). While a space has a minor whose parent has not ticked AI, the in-app AI is off there
  for everyone, and agents are off there: the planner suggests they are answered as for a space they are not in. Hiding only the child's own objects is not reliable:
  To-do, for one, stores an author's display name, not their key.
- **A minor connects no agent of their own,** ticked or not. An agent is a way in and out that no parent sees.
- Whether a provider accepts content by or about minors is for each provider's terms and the lawyer
  ([plan-release](plan-release.md), "AI provider terms").

### The parent's page

- **Three parts:** Progress, **Spaces and messages**, and **Consent** (what was agreed, the choices, Withdraw).
- **Spaces and messages:** each space by name, the adults in it, the sessions, and the child's and the adults' messages,
  other minors' hidden (decision 13). Chat's 30 days and 500 messages hold here too. A picture shows as "A picture was
  sent". A message an adult deletes or edits stays readable to the parent, marked, until its 30 days are up (decision
  14). Private calls with other students are listed here too, with their chat (decisions 12 and 23). Whether a code by
  email comes first is open (Q3).
- **The teen is told,** on the waiting page and always in Profile: "Your parent can read your messages here,
  the chat in private calls too."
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
  - **Sessions:** coming ones from the Calendar; past ones from the record of calls, with their
    length; one with no call behind it reads "planned", never "attended".
  - **Next steps:** up to five short lines, drafted by the AI and approved by a tutor, with who and when; written by
    hand where AI is off (decision 21). A draft is never in what a link answers.
- **The link:** a new kind on core's public door, held by the person, live and never a stored copy. The server builds it
  at each open from a fixed list of fields. It is drawn by the page that draws shared documents now.
- **Who can send it:** for a minor, the parent's link has it from the start. An adult learner sends and turns off their
  own; a tutor cannot send an adult's progress out. It ends when the person leaves the space, or at 18 for a minor.
- **Email:** the link once. A weekly summary is not in this plan.

### Telling the owner

Decision 22. A minor and a parent have a small **Tell the owner**. It gets its own plan, not yet written, and the
switch for minors stays off until it is built. That plan has to say what happens when the worry is about the owner;
the planner's lean is that it then needs to reach the host.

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
| The saved chat of a call between students | `asideChat`, the same `ChatHistory` class held in memory; its 30 days and 500 messages | 2: the same class with a file of its own for these calls. Not a second chat |
| Keeping that file out of the owner's copy | `server/environment-export.js`, which already leaves out `chat-private.json` | 1: one more name on its list |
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
7. Whether holding the account at once and deleting it after 30 days is right (decision 17); what must be deleted on
   withdrawal, including words in shared chat and documents; and for an account found to be
   under 13.
8. Private calls between students, and whether the line on the consent page covers them, given that ages are not checked.
   Saving their typed messages and showing them to both parents, so each reads another family's child; how long; and
   what happens to them when one account is deleted, one consent is withdrawn or one student turns 18.
9. Showing a minor's messages to a parent: what the teen must be told, and the words of others in the same chat.
10. A minor's work going to an AI provider, and each provider's own terms.
11. A minor on a stream or recording, including when the recording is made by the owner's own software.
12. Who answers for it on a server someone else runs; and any duty to act or report when harm is seen or reported.
13. Tutors: whether checks on adults are needed. The product does none and must not seem to.

## Existing accounts

- **Where the birth date is asked** (decision 18), everyone is asked once, the next time they open a page, by the same gate a changed text uses. An open page is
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
answered, step 6 is in and "Tell the owner" is built (decision 22), because a half-built set would either lock teenagers out or let them in without limits.
Until step 4 is in, step 2 refuses every one-to-one and every private call for a minor, and only owners add a
student.

| Step | What | Who | Size | Needs |
|---|---|---|---|---|
| 0 | The option pages and mocks below | experience-design | M | none |
| 1 | The birth date, the one gate, the switch, existing accounts, the owner's correction | server-development, then experience-design | L | none |
| 2 | The limits: `server/minors.js` and every row of the table | server-development, then experience-design for the refusals | L | 1 |
| 3 | The parent: text, email, link, record, choices, withdraw, 18 | server-development, then experience-design | L | 1, mocks, Q9 for a changed text |
| 4 | The record of calls, the one-to-one yes, a moderator adding a student, and private calls between students with their saved chat | server-development, then experience-design | L | 2, 3 |
| 5 | The parent's **Spaces and messages**, with the code | both | M | 3, Q3 (the code) |
| 6 | AI, agents and streams | server-development | M | 3 |
| 7 | `people` in the summary, the **For** picker, results by person | server-development, experience-design | M | none |
| 8 | **For** in To-do; **For** in Calendar; Goals and Study Guide declare theirs | module agents | S each | 7 |
| 9 | The progress page inside the product, with the tutor's notes and next steps by hand and by rule | both | L | 7, 8, mocks |
| 10 | The progress link, for an adult learner and on the parent's page | both | M | 9; 3 for parents |
| 11 | The AI draft of next steps, with approval | server-development | M | 6, 9 |
| 12 | Documents, and the facts for the lawyer's privacy notice | content-manager | M | each step |

Steps 7 to 10 do not need minors: they can go first and be useful to adult learners while the lawyer reads.

### Option pages and mocks before building

Each shows the live version beside it where one exists, at desktop and phone widths, with real lengths of text.

1. **The birth date step** on sign-up, an invite, the guest form and for an existing account; and the refusal.
2. **The waiting page** the teen sees, and the parent's email as plain text.
3. **The parent's consent page,** one text at a time, the switches, the typed name. Two or three layouts.
4. **The parent's page after:** Progress, Spaces and messages, Consent. Two or three layouts; the one that matters most.
5. **The progress page** as the tutor sees it, with a draft of next steps to approve, for one learner and for a class.
6. **Small ones:** the **Under 18** mark, the one-to-one yes, a student waiting to enter a space, the owner's list
   of who is waiting.

## Verify

- **Checked by a tool:** every row of "Every way an adult and a minor could be alone", tried as a member, moderator,
  owner, host admin, guest and agent, by route and not by page; a space brought down to two by removing people; a yes
  for one adult or space not counting for another;
  two students allowed a private call and an adult refused it; its chat on disk, read by those two parents and refused to
  everyone else, in no search, log or owner's copy, gone after 30 days; an adults' private chat still never on disk; each birthday edge (the day before 13 and 18, 29
  February, time zones); a held account refused on every route in the route table but the named few; a GET of the
  consent link agreeing to nothing; withdrawal ending sessions and streams; the mail cap; a second learner's name,
  score or message never in a first learner's answer; a draft never in a link's answer; the birth date in no answer but
  the person's own; a withdrawn account held at once and deleted after 30 days; with no email set up, a teen held and the
  owner shown why; a parent seeing an adult's deleted or edited message, marked; with the switch off, every answer as before.
- **Verified live, a local server:** sign up as 12, 15 and 30; agree as a parent with a test mail account; withdraw.
- **Cannot be checked here:** a real call: being taken off it on withdrawal, the one-to-one rule as people come and go,
  and a stream with a minor in it need LiveKit and two or three people. Whether any of this is enough in law.

## Open questions

Two points are left. The planner's lean is given with each. The numbers are the ones the questions have had; the rest
are answered in "Decisions".

- **Q3. A code by email before a parent reads messages?** (blocks 5). *Lean: yes;* a forwarded link would otherwise
  open a child's messages, and the chat of their private calls, to anyone.
- **Q9. A changed consent text** (blocks that part of 3). *Lean: the parent is emailed and has 14 days before the teen
  is held.* This differs from "everyone agrees again at once", because the parent is not there when the teen is
  stopped. The lawyer's answer comes first.

Small choices taken on the lean unless Thomas says otherwise: code says `guardian`, because `parent` already means
other things there, and people read "parent or guardian"; the mark reads **Under 18**; a minor cannot be an owner or
moderator; the parent does not see the teen's `/ai` questions.
