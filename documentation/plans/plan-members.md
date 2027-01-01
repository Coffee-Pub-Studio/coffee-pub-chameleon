# Members and Private Call Plan

**Audience:** Thomas, who decides, and server-development, experience-design and content-manager, who build.

**Status:** decided 2026-12-31; the private call screen is being built, the Members page and friends are not started
(#2242, #2244). Thomas: "Something requested and hard to use now is opening a private conversation. I think we need to
add a 'members' page that is a grid of all members in the environment", and of the private call screen, "it should
leverage our actual layout with the left nav". The screens were drawn and he decided on them; the sheets are not in the
repository.

## Why

- A private conversation is hard to start. `POST /api/asides/invite` (`server/index.js`) already takes anyone who is
  online when the caller may start one, shared space or not; the way to reach it is what is hard to find.
- The private call screen has no left nav, shows empty space under the call, and has no chat
  ([plan-names](plan-names.md), decision 5, took it out of asides).
- There are no friends, blocks or missed calls.

## Decisions

Thomas, 2026-12-31.

The Members page and friends:

1. **A Members page**, a grid of the environment's members, in the left nav under To-do.
2. **Filters:** All, Shared (people in spaces you belong to) and Friends; and All or Online.
3. **Friends are new.** You can ask anyone to be a friend, and you can call any friend whatever the space.
4. **A private call can be asked of** friends and people in a space you share.
5. **A card shows** the picture, whether they are online, the friend state, the name and the shared spaces, marking the
   one they are in.
6. **The All filter shows everyone, and an owner can hide it.** On by default, off for school templates.
7. **Online shows only for friends and people in a shared space.**
8. **The first version has everything drawn:** friends, block, remove friend, missed calls, the private chat and the
   new call screen.
9. **Direct messages** are for later.

The private call screen:

10. **The normal layout with the left nav**, with a temporary card for the conversation.
11. **Its own chat, with no assistant.** This changes [plan-names](plan-names.md), decision 5, for private
    conversations.
12. **No other tools**, and no empty area under the call.
13. **Join the call is in the centre**, as in a space.
14. **It lasts until both people have left.** Away and a dropped connection are not leaving. Then it is gone.
15. **The chat is read by the two people only.** Owners, the admin and agents cannot, and it is never saved.
    Changed for calls between two people under 18 (Thomas, 2027-01-01): that chat is saved so their parents can read it
    ([plan-minors](plan-minors.md), decision 12). Not built.
16. **A person Away alone on a call:** the call ends after 10 minutes with nobody else on it.
17. **Keeping a private space** so people always have one is not for now.

## Reuse check

| Piece | What core has | What to do |
|---|---|---|
| Left nav entry | the nav registry and the left nav (`public/primary-nav.js`, `public/space-nav.js`) | use it |
| Temporary card | the space cards (`public/space-card.js`) | use it; a lock mark and the status line go into that piece |
| View switch, filter chip, search field | the shared view switch, `.sdk-chip` and the search field | use them |
| Card menu, block question | the shared menu (`host.menu.show`, `public/menu-flyout.js`) and `confirmDialog` (`public/confirm.js`) | use them |
| Pictures and online dot | `makePortrait` (`public/space-people.js`) | use it; a state it lacks goes into it |
| Member card | no person card exists | extend core: one shared card, shown in the Design System |
| Who is online and where | `GET /api/presence`, `server/presence-view.js` | use its rules; add the friend case once, there |
| Call asks, toasts, bell | `POST /api/asides/invite`, `actionToast` (`public/brand.js`), `moduleHooks.announce` | use them; extend the invite's rules |
| Word for members | `member` in `server/words.js` | use it |
| Call | the call column and toolbar, `server/call-names.js` | use them |
| Chat | the message list, drawing and input (`public/chat-list.js`, `public/chat-input.js`) | use them for the private chat, with its own store, not `server/chat-history.js` |
| Friends and blocks | nothing | build in core (`server/`, `app.json`) |

No module's own copy moves: all of this is core.

## The contract

### The private call screen

- The left nav shows a card, "Private with <name>", saying it is gone when both leave. While a person is Away the card
  says so, and the top bar keeps today's Away entry.
- The middle is the call, with **Join the call** until they are on it. The chat is beside it and open before joining.
  No workspaces, Assistant or modules. On a phone the bottom bar is Call, Chat and Leave.
- The chat says who can read it and that it is deleted when both leave. When one leaves, the other stays with it and is
  told. When both have left, the card and messages go and a notice says so.
- **Server:** read and send are allowed only to the conversation's members, checked against the member list itself.
  `server/presence-view.js` counts owners as belonging to every aside; the chat must not use that rule. Everyone else,
  including an agent's token and the access key, gets 404. Messages are never written to disk and are not in search, an
  export, Studio's reads or the server log.
- **Leaving** is pressing Leave. Today `pruneAsides` (`server/store.js`) removes an aside after 20 seconds with nobody
  on it or in it, so it has to change for decision 14.
- The 10-minute rule of decision 16 applies to any call.

### Members and friends

- **Page:** All, Shared and Friends as one switch, an Online chip beside it, a search field and a count. One card per
  person, never yourself. With All hidden, Shared is the first choice.
- **Card:** **Call** only for a friend or a shared-space person. **Add friend** where there is no tie, **Request
  sent**, or **Asked you** with **Accept** and **Decline**. The menu has Call, Add friend or Remove friend or Cancel
  request, and Block, which asks first.
- **Online** is sent by the server only for friends and shared-space people; the page does not get it and hide it.
- **All hidden** is enforced by the server: the list holds shared-space people, friends and those who have asked you.
  A friend request then only reaches someone you can see.
- **Friend request:** a toast and a bell notice; accepting tells the person who asked. Friendship is both ways.
- **Block:** the blocked person can no longer call you or ask to be friends, and is not told. You still see each other
  in shared spaces.
- **Calls:** the server checks friend or shared space on every ask, on top of today's `privateCall` permission and
  `allowPrivate` setting. A call to someone offline makes no aside; they get a missed call notice.
- **Stored:** friends, requests and blocks, per environment; removed with the account.
- **Routes (names are the builder's):** read the list; ask, accept, decline, cancel and remove a friend; block and
  unblock. A guest or agent gets 403.
- **Empty states**, with the shared one: no friends yet, no shared spaces yet, nobody online, only you so far.

## Leans, not decisions

Ours. Thomas can change any of them.

- The page's name takes the environment's or template's word for members.
- Guests and agents are not listed.
- Friend requests and call asks are capped, so nobody can be flooded.
- A blocked person gets the same answer as for someone unavailable.
- "Shared" means being on the same space's member list, for owners too, or every owner would share with everyone.
- The messages are held in the server's memory, so a dropped connection does not lose them; a restart does.
- The owner's switch is **Show everyone on Members**, beside the call switches.
- The offline notice reads "They will see that you called", not the drawing's "She".

## Left to build, in order

1. **The private call screen** (building now): server-development (the chat, how long the conversation lasts, the
   10-minute rule), then experience-design (the layout, the card, the chat, the phone).
2. **Friends, the server:** server-development (the records, the rules, the routes, the notices, the owner's switch,
   the invite's new rules and missed calls).
3. **The Members page:** experience-design (the nav entry, the page, the card, the Design System).
4. **Documents:** content-manager (architecture, api and user guides).

## Verify

- Step 1: a check that only members read and send, and that nothing is on disk; a check of when a conversation ends.
  The screen in a browser without a call. Joining, Away, the drop and the 10 minutes need a real call with two people.
- Steps 2 and 3: checks of every rule above, including what a blocked person, a guest and an agent are answered and
  that online is absent for others; the page at desktop and phone widths. Being rung needs two signed-in people.

## Open questions

None blocks step 1's screen; the first two settle how it behaves at the edges.

1. When does a conversation end if one person never comes, declines, or closes the browser without leaving? Lean: when
   nobody has been connected for 10 minutes, or at once when the only person who came leaves.
2. Does a recorded aside, or a private conversation of more than two started from a call, get this screen and chat?
   Lean: both get the screen; only private ones get the chat, read by their members.
3. Does the private chat take pictures and reactions? Lean: not in the first version.
4. Which templates are school templates, for decision 6?
5. Is an unanswered call to someone online a missed call too? Lean: yes.
