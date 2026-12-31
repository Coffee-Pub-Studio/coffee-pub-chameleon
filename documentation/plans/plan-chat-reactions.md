# Chat Reactions Plan

**Audience:** Thomas decides; server-development and experience-design build; content-manager documents.

**Status:** Proposed; waits for Thomas's decisions (2026-12-31, GitHub issue #2197). Nothing is built. Thomas, with a
screenshot of the message menu in his other software (Reply; React, which opens Like, Dislike, Love, Laugh, Huh?; Send
to Foundry Chat; Delete Message): "in our chat we need to add an option for "react" like i did in my other software. So
users can react to a message from someone." The four questions at the end are the only ones; the rest is a lean, listed
under "Leans", that Thomas can change.

In short: a message's **More** menu gets **React**. The reaction shows as a small chip with a count under the message,
for everyone, and stays there. Pressing a chip adds yours or takes it off.

What follows was read as code on `main` at `2e3dde4f`, not run.

## What it is today

**The message.** `server/chat-history.js` keeps a space's messages in one list, in `DATA_DIR/chat.json` (public) and
`chat-private.json` (private): 500 public messages a space, 200 private ones a person, none older than 30 days. A
message has `id`, `at`, `by` (an account's key, or `guest` for every guest), `who`, `text` and optional fields. Two of
those, `preview` and `kept`, are already added to a message after it was posted (`setPreview`, `setKept`), told live, and
go with the message when it is deleted. Reactions follow that pattern. The words of a message can't be edited; only who
sees it can change (`PATCH .../chat/:messageId`).

**Pictures** are not in that store. The server holds one in memory for a short while, with a small record (`chatPictures`:
the space, who sent it, when) kept up to 24 hours and lost at a restart.

**Telling other pages.** `tellChat` sends each change to every open page that may read that chat, on the live stream
(`GET /api/live`), as one object for every reader. Nothing is replayed: a page that lost its connection reads the
history again (`catchUpLiveChat`, `mergeChatHistory`), which today adds and removes messages but does not update one it
already shows.

**The menu.** `frameMessage` in `public/space.js` draws a message. **Reply** and **More** show on hover, on keyboard
focus and after a tap. **More** opens the shared menu (`openHostMenu`, `public/host-menu.js`): the date, **Copy**,
**Reply**, **Share** or **Make private**, **Send to...**, **Delete**. That menu already has submenus: a flyout beside the
row, or on a phone the same menu with **Back** first. One level only. A row draws a Font Awesome icon, not an emoji.

**The reactions.** An environment has one list, `settings.reactions` (`{ id, glyph, label }`), 105 to start with
(`server/default-lists.js`), up to 300, edited on **Manage**, **Environment**, **Reactions and Icons**. A space's template can add
more. `store.lookOf(space)` gives the space's whole list, with no emoji twice. The first six are the call's keys 1 to 6;
as shipped they are Heart, Black Heart, 100%, Hi, Thumbs up and Thumbs down. Laugh is seventh; there is no Huh?.

**Where the list is used.** The call's tray (`renderReactionTray`) and Chat's **Emoji** button (`renderChatEmoji`), which
puts an emoji in the text. In a call a reaction floats up from the person's tile, is never stored and goes over
LiveKit. So the call's list can be reused for Chat, but not how it draws or sends one.

**Who may.** A role permission `react`, **Use reactions**, is on for moderators, members and guests. The switch
**Allow reactions** (`allowReactions`) is with the Conference module's call features. For the call both are checked only by the page.
An agent can never have `react`: it is not among the rows its column may tick (`AGENT_BUILT_IN`,
`server/agent-routes.js`), and an agent can call only the routes listed there.

**Already drawn.** Chat's chosen layout, **Page**, was shown with a reaction **under the words**
(`public/design-system/options-chat-layout.html`). The Chat design approved 2026-10-21 says a reaction is a tag chip with a
count, yours in the selected fill. The Chat user guide says "There are no reactions on a message"; that line goes when this ships.

## Decisions

From Thomas:

1. **A person can react to a message in Chat, from the message's menu,** with **React** opening the reactions
   (2026-12-31, #2197). Reason: it works that way in his other software.
2. **The reactions are the environment's list, and a template only adds to it**
   ([plan-templates-redesign](plan-templates-redesign.md), decision 12). Chat makes no list of its own unless question 1 is
   answered C.
3. **A reaction sits under the words as a tag chip with a count, yours in the selected fill** (the Chat design approved
   2026-10-21, and the **Page** layout chosen 2026-12-28).
4. **An emoji is drawn by the device, and what is stored is the emoji and its label, not only an id**
   ([plan-module-emoji](plan-module-emoji.md), decision 2 and contract 2). Reason: it still draws the same after the
   owner changes the list.
5. **Agents don't react.** [plan-agent-matrix](plan-agent-matrix.md) puts reactions among the rows an agent never has.
   That was written about the call; this plan reads it as covering Chat too.

## Leans

Taken so the build is not held up. None is Thomas's decision; each is easy to change now.

- **One permission and one switch for the call and Chat.** **Use reactions** decides who may react in both, and **Allow
  reactions** off stops both. Cost: an owner can't have one without the other. The switch stays where it is, with a
  hint: "In a call and in Chat."
- **You can react if you can read the chat,** even if you can't post. Needed: `chatRead` and `react`.
- **Only on a message everyone sees:** ordinary messages, pictures, shared AI answers and an agent's posts, your own
  included. A private message has no **React**.
- **A reaction taken off the environment's list stays on old messages.** The owner's change is about new ones.
- **The AI is not told about reactions,** an agent does not read them, and **Save the chat** leaves them out. Reason: a
  thumbs up must never be taken for an approval by software.
- **A name on a reaction is the one the person had then,** as a message's is.

## What a person sees

- **The menu.** **React** (icon `face-smile`) comes after **Reply**. It opens the first six reactions, each with its
  emoji and label, then **More reactions...** (only when there are more than six). One you already gave has a tick;
  picking it again takes it off. On a phone the same rows come up in the menu with **Back** first.
- **More reactions...** closes the menu and opens the emoji picker at the message: every reaction in the list, with a
  search by label.
- **The chips.** Under the words, in a row that wraps, in the order they were first given: the emoji and the count. On
  your own message the row is on the right. Yours has the selected fill. A message with none has no row.
- **One press** on a chip adds yours, or takes it off. When the last one goes, so does the chip.
- **Who.** Hover, or focus with the keyboard: "Thumbs up: Ana, Ben and you". Over ten names: "Thumbs up: Ana, Ben (then
  the next eight) and 4 more", with you always named. On a touch screen hold the chip for the same words; holding does not press it.
- **Keyboard and screen reader.** Each chip is a button named "Thumbs up, 3", pressed or not (`aria-pressed`). Someone
  else's reaction is not read out. After a press, focus stays on the chip, or goes to **More** if the chip went.
- **If you may read but not react,** the chips show and can't be pressed; the tooltip still says who. There is no
  **React**.
- **A reaction no longer on the list** keeps its chip. You can take yours off; nobody can add to it.
- **Nothing else moves.** A reaction does not raise the unread number, does not bring an old message down, and a reader at the
  end of the list stays there.

Exact sentences, shown in Chat's status line when something is refused:

| When | Words |
|---|---|
| Reactions are off here | "Reactions are turned off here." |
| Not allowed by role | "Your role can't use reactions." |
| Taken off the list meanwhile | "That reaction is no longer on the list." |
| Your sixth on one message | "You can give a message 5 reactions at most." |
| The message is full | "This message can't take any more reactions." |
| Too fast | "Too many reactions. Wait a moment and try again." |
| Message gone | "That message is gone." |
| Anything else | "Could not change that reaction. Try again." |

## The contract

### Stored on the message

```json
"reactions": [
  { "glyph": "<the emoji>", "label": "Thumbs up", "by": [{ "key": "<account key>", "who": "Ana" }] }
]
```

- Absent when there are none. The emoji is what tells two reactions apart (the list never has one twice), so an id the
  owner reuses for another emoji can't change what an old reaction says.
- `label` is the list's at the time it was first given. `key` is an account's key, or `guest:<id on their pass>` for a guest.
- **Limits:** 5 reactions a person on one message, 20 different ones on a message, 200 in all on a message.
- For a picture, the same `reactions` sits on its record in memory, and goes when the record goes.

### The route

`PUT /api/spaces/:id/chat/:messageId/reaction` with `{ "glyph": "<the emoji>", "on": true | false }`. A guest adds
`?guest=` and `&pass=` as on the other chat routes. It says what should be so, not "toggle", so sending it twice does
no harm.

| Answer | When |
|---|---|
| 200 `{ reactions }` | done, or already so |
| 400 | no `glyph`, or `on` is not true or false; or `on: true` for one not on this space's list (`store.lookOf`) |
| 403 | not in the space; no `chatRead`; no `react`; `allowReactions` off; a guest without a valid pass; an agent (its gate) |
| 404 | no such message, an aside, or any private message (one answer, so a private one is not revealed) |
| 409 | one of the three limits |
| 429 | over 30 reactions in 10 seconds for a person; for guests, the guest post limits, counted apart from messages |

- The server checks `react` and `allowReactions` itself. It never takes a name, a key or a label from the page.
- Taking yours off works for a reaction no longer on the list.
- In the store: `ChatHistory.setReaction(spaceId, messageId, { glyph, label, key, who, on })`, saved with `save()` (gathered
  for two seconds), not `flush()`. `copy()` copies `reactions` in depth.

### Told to other pages

- After a change: `tellChat(space, { type: "chat-reactions", id, reactions })`, the message's whole list (`[]` for
  none). A page redraws that one row and works out "yours" from `key`.
- The page that pressed draws from this event too, not from the answer, so two people pressing at once can't leave an
  old row on screen. If its live stream is down, it uses the answer.
- `GET /api/spaces/:id/chat` carries `reactions` on each message. `mergeChatHistory` updates the row of a message
  already shown, so a page that was away catches up.
- `agentReadsChat` takes `reactions` out of what an agent reads.

### When something else changes

| What happens | The reactions |
|---|---|
| The message is deleted, cleared or past 30 days | Go with it. A reaction never keeps a message longer. |
| **Clear yours** ([plan-chat-clear](plan-chat-clear.md)) | Your messages go, with everyone's reactions on them. Yours on other people's messages stay. |
| A message is made private | Kept but not shown or pressed; back when it is shared again |
| The owner changes a label or an emoji, or removes one | Old ones keep their emoji and label. A changed emoji is a new reaction. |
| **Use reactions** or **Allow reactions** is turned off | The chips stay, not pressable |
| A person leaves or their account goes | Their reaction and name stay, as their messages do |
| A guest comes back with a new pass | They are a new guest: they can't take off the old one |
| An environment's copy | Goes in the copy, inside `chat.json` |

No message can be edited today. If editing comes, its plan decides whether reactions stay.

## Reuse check

1: core does it, use it. 2: core does part of it, extend it once. 3: only this needs it.

| Piece | What core has | Which |
|---|---|---|
| The menu and submenu | `openHostMenu`, with `items` for a submenu | 1 |
| An emoji on a menu row | Rows draw a Font Awesome icon only | 2: a `glyph` on a row, in the icon's place, hidden from a screen reader |
| The list | `settings.reactions` through `store.lookOf`; already on the page | 1 |
| The emoji picker | Approved in [plan-module-emoji](plan-module-emoji.md), not built. Chat has a hand-drawn grid (`#chat-emoji-popup`) with no search and no arrow keys | 2: build that picker once, for the page; **Emoji** and **More reactions...** both use it, and the hand-drawn grid goes. `host.ui.emojiPicker` then uses the same code for modules |
| The chip | The tag chip, `button.sdk-chip-tag`, in `public/sdk/system.css`: 24px, 44px to press on a touch screen. Its selected fill exists only on the choice chip | 2: a pressed state on the tag chip that is a button |
| Who reacted | The shared tooltip (`data-tip`), on hover, focus and a hold | 1, but check that a hold does not also press |
| Store, live event, limits | `ChatHistory`, `tellChat`, `chatPostLimited`, `guestPostWait` | 2: one method, one event, own counters |
| Permission and switch | `react`, `allowReactions` | 1, now checked by the server for Chat |
| The call's floating emoji and LiveKit message | Not stored, drawn on a tile | Not used |
| Reactions on comments | [plan-comments](plan-comments.md) leaves them out | Not built; the chip and the picker would serve them |

**Design System entries owed,** in the same pull request as each piece: **Chips, badges and counts** (a tag that is pressed); **Menus** (a row with
an emoji); the emoji picker (new); **Chat messages** (the row of chips on both sides, and **React** in the note on
More); and "Chat messages" in [design-theme](../designsystem/design-theme.md).

## Left to build, in order

| Step | Who | Size | What |
|---|---|---|---|
| 1. The server | server-development | Medium | `setReaction`, the route, the event, pictures' records, the agent's read, `tools/route-table.json`, a new `tools/check-chat-reactions.mjs` |
| 2. The shared pieces | experience-design | Medium | The emoji on a menu row, the pressed tag chip, the picker with **Emoji** moved onto it, their Design System entries |
| 3. Chat | experience-design | Medium | **React**, **More reactions...**, the chips, the event, the catch-up, the sentences, the switch's hint, the Chat entry |
| 4. The words | content-manager | Small | The Chat, accounts and environment settings guides, [api-modules](../api/api-modules.md) (Chat routes), the CHANGELOG. In a try build, only once Thomas asks for docs |

Steps 1 and 2 do not wait for each other. Step 3 needs both. All of it is core, not a module, so no module version changes.
Step 2 does the page's half of plan-module-emoji first; that plan's own steps then have less to do.

## Risks

- **The size of `chat.json`.** It is written whole at each save. At the very most (500 messages with 200 reactions each)
  reactions would add about 6 MB a space; a real chat adds a few KB. The 200 limit and the two-second gathering are there for this.
- **Every reader is sent the names** of who reacted, guests included. They already see who posts.
- **A hold on a touch screen** shows the tooltip but may also press the chip on lifting. Step 3 must stop that.
- **The guest limits are shared by everyone on one link** (20 a minute by default), so a busy group of guests may meet them.
- **`public/space.js` is busy.** #2200 changed Chat's box there today; step 3 starts from the newest `main`.

## Verify

- **Checked by a tool, step 1** (`check-chat-reactions`): add and take off, twice each; two people on one; every answer in the route's
  table; the three limits; a label or key sent by the page is ignored; a private message is 404 for everyone; kept through private and back; gone after delete and
  clear; kept after a restart; an emoji off the list can be taken off and not added; the event reaches a second reader
  and nobody without `chatRead`; an agent gets 403 and reads no `reactions`. Neighbours: `check-chat-model`,
  `check-agent-chat`, `check-live`, `check-route-table`, `check-environment-export`.
- **Checked by a tool, steps 2 and 3:** `check-host-menu`, `check-design-system`, `check-design-system-catalog`,
  `check-touch`, `check-chat-page`, `check-chat-layout`, `check-reaction-tray`.
- **In a browser, two people, no call needed:** a chip appears for the other person at once; the count, the names and
  yours; a narrow column; light and dark; the keyboard alone; a page brought back after its connection dropped.
- **By a person on a real phone:** the menu, the picker, a press and a hold on a chip.
- **A real LiveKit call** is needed only to see that the call's own reactions still work as before.

## Open questions

1 changes steps 1 and 3 if the answer is C. 2 and 3 change step 1. 4 blocks nothing unless the answer is B or C.

1. **Which reactions does React show?**
   - **A (lean).** The first six of the environment's list, then **More reactions...** for the rest. An owner picks the six
     by moving them to the top, which also sets the call's keys 1 to 6.
   - B. The whole list at once, in the picker. One step fewer for a rare one, one more look for a common one.
   - C. A short list just for Chat, set by the owner, starting as yours: Like, Dislike, Love, Laugh, Huh?. A second list
     to look after.
2. **How many reactions may one person give one message?**
   - **A (lean).** Several, up to 5.
   - B. One: picking another replaces it.
3. **May guests react?**
   - **A (lean).** Yes, while **Use reactions** is ticked for guests, as it is today for the call.
   - B. No: they see the chips and can't press them.
4. **Is the person who wrote the message told?**
   - **A (lean).** No. The chip is enough; Chat sends nothing to the bell today, not even for a new message.
   - B. A quiet mark on Chat while it is closed, with no number.
   - C. A notice in the bell, one for each message however many react.
