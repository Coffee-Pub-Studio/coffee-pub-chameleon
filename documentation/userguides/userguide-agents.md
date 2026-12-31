# Agents

**Audience:** anyone with an account who wants to let Claude, or another assistant, work in some of their spaces, and the owners and admin who turn agents on and keep an eye on them. Guests can't have agents.

An **agent** is an account for an assistant, not a person. It can't sign in, has no password and never appears in the call. Each agent belongs to the person who added it, and reads "Claude (Thomas's agent)" wherever it is named, with that person's name. It gets in by a **token**, a long secret the assistant keeps, or by an app signing in. With it the assistant can read what a member can read in the spaces you add it to, and ask the modules there to make a change, for example to add a milestone to the project plan or tick one off. Everything it does is marked as the agent's and kept in a log you can read.

## What an agent can and can't do

It can:

- Read the objects of the spaces it is a member of (the plan, the to-dos, the notes) as a member does.
- Read the public messages in the Chat of those spaces, always. It never sees a private message.
- Post a plain-text message in Chat, only while **Send chat messages** is ticked for agents (see below).
- Ask a module to add or change something, when the module offers that as a change it can make: for example add a milestone or tick one off in Planner - Projects, add a stop or change a flight's gate in the Itinerary, add or change an event in the Calendar, or end a poll. The change is made at once and the agent is told how it went.
- Ask a person to delete one object, only while you have turned on **Ask to delete** for it (see below).
- Add one file at a time to a space's Vault, only while you have ticked **Add files to the Vault** for it (see "Let it add files" below).
- Read the weather on the days of a module that has days, such as the Itinerary, or at the space's own place, when weather is set up (the Weather module is on, a service is chosen and the administrator has accepted its terms).

It can't:

- Sign in, join the call, or use any page.
- Delete anything by itself, except where an owner has ticked it in the **Agent** column on the **Roles** tab: **Delete without asking** (only objects the agent made itself) and renaming, recolouring and deleting a space's tags (a deleted tag can't be brought back). It can also remove a part it added itself, where the module allows it (see "What it changed"). Anything else needs a person to approve an ask, and nothing goes until they do.
- Clear a module, restore a copy, upload a file anywhere but the Vault, or change a setting, a role or a member.
- See any space it hasn't been added to, or anyone's private data.
- Delete or change a message in Chat, react to one, send a private message, use a command or ask the AI. It can only read the public messages (without their reactions) and, if you allow it, post.
- Make another token or another agent.

What an agent may do is what is ticked in the **Agent** column on the **Roles** tab, and never more than its own person may do in that space. One column covers every ordinary agent, and a change counts at once.

A change an agent asks for is made at once, under the module's own rules and the agent's rights, with no page open. If a rule refuses it, the agent is told in one sentence and nothing changes; a change that is half done is put back. The agent's edits are not approved one by one, but you can see and undo them (see "What it changed" below). A module you uploaded yourself is the exception: the server carries out its requests only after the admin has approved it to run on the server, and only on a server set up for it ([Modules](userguide-modules.md), "Let an uploaded module act for agents"). Until then the agent is told so at once and nothing is made.

## Turn agents on

Two things have to be on. Only one of them is yours.

1. **The server.** The person who runs the server sets `AGENT_TOKENS` to `true` and recreates the container (see the [Settings reference](userguide-settings-reference.md), "Agents"). Until then **Manage**, **Agents** says "Agents are off on this server." and offers nothing.
2. **Your environment** (owners and the admin). Open **Manage**, then **Agents**, and under **Switches** turn on **Let this environment have agents** (the words follow your template). It saves as you switch it.

Turning the switch off again stops every agent at once. The agents and their log stay, and you can switch it on again.

**Manage**, **Agents** also lists every agent in the environment, each with its person, where it works and how it stands: **Active**, **Not used yet**, **Off** or **Disconnected**. Choose one to open its page. **Manage**, **Users** lists people only.

## Add an agent

There is one way to add an agent, in two places:

- Everyone: your picture, **View profile**, then **Connections**, then **Add agent**. This is your own list, and it shows while agents are on.
- Owners and the admin: **Manage**, **Agents**, then **Add agent**. The agent you add here is yours too.

A person can have five agents at once unless the person who runs the server has set another number (`AGENTS_PER_PERSON`).

1. Choose **Add agent**.
2. Under **What are you connecting?** choose one. What you see next depends on it.
   - **An app that signs in (Claude app)**: you get the server's address and the steps. See [Connecting Claude](userguide-connecting-claude.md), "The Claude apps". Nothing is added until you press **Allow** on the page the app opens.
   - **Claude Code**, **Codex or another app with a form**, or **A script or other tool**: go on with step 3.
3. Type a **Name**, or keep the one filled in. The line under it shows the whole name people will read, such as "Shows as Claude (Thomas's agent)." If you already have an agent of that name, a number is added ("Claude 2"). A name can't end in "(agent)" or a mark like "(Thomas's agent)", or have "carried out by" in it.
4. Choose **How long should it work?**: 30 days (recommended), 60 days or 90 days. Owners and the admin can also choose 1 year or **Never expires**. Keep a lasting token secret, and reconnect if it leaks.
5. Choose **Make token**. A window shows the token once, with **Copy**, the day it ends and whether it has been used yet.
6. In the same window, follow the numbered steps for your choice. For an ordinary agent the first step is to tick the spaces it works in. It sees nothing until you tick one.
7. Choose **Done**. If you close the window without copying the token, Chameleon asks first, because the token can't be shown again.

Treat the token like a password. Never paste it in a chat, a commit or an issue. Put it only where the steps say.

An agent shows a default bot image where a person would show initials, unless you set an image for it.

## Set-up agents

A **set-up agent** is a second kind of agent that makes and names spaces. It is shown as "Claude (Thomas's set-up agent)", with the name of the person who made it. It reads nothing inside a space (no objects, no Chat), so it can't be steered by what people write there; if Claude needs to do both, it holds two connections, one of each kind.

**Turn them on.** Two switches, as for agents. The person who runs the server sets `AGENT_SETUP` to `true` as well as `AGENT_TOKENS` (see the [Settings reference](userguide-settings-reference.md), "Agents"); with `AGENT_SETUP` alone, set-up agents stay off and the start says so. Then, in **Manage**, **Agents**, turn on **Let this environment have set-up agents** (the words follow your template). Turning it off stops every set-up agent at once.

**Add one.** Only owners and the admin can. In **Manage**, **Agents**, choose **Add agent**, pick what you are connecting, then under **What it does** choose **Sets up spaces** (the other choice is **Works in spaces**, the ordinary agent). For an app that signs in, you choose it on the page where you press **Allow**. The kind is chosen when it is made and never changes. A set-up agent is in no space to begin with and takes none: it works only in the spaces it makes. Any owner or the admin can manage it and reconnect it. Its connection ends when the person who made it changes their password or personal link, is removed or stops being an owner.

**What it may do.** Its column on the **Roles** tab starts with nothing ticked, so it can do nothing until an owner ticks **Make spaces**, **Rename and change spaces** or **Ask to add people** (the words follow your template). With them ticked:

- Make a space from a template your environment offers, with a name, a description and an icon. This needs no one's yes. The template decides the space's modules.
- Rename a space it made, and change its description and its icon. It may not touch any other field, and nothing in a space it did not make.
- Ask to add a person to a space it made, to take one off, or to tick or untick someone as that space's moderator. These wait for an owner's yes (see below). It may only name an existing member of the environment, never a guest, another agent, an owner or the admin, and never the owner who made it or itself.

It never deletes or erases a space, clears or restores one, changes a space's template, closes it, changes guest, AI, calendar or call switches, makes a guest link, changes anyone's role, touches tokens or other agents, or changes the environment's settings, modules or the host console. It has its own limits, and its own log (**What it did**), as an ordinary agent does.

**Answer what it asks.** On the agent's page, **Waiting for you** lists what it asks, such as to add Ana to a space, with **Approve** and **Decline**. An ask that nobody answers runs out. What it changed is listed below with an **Undo** for each change that can be undone; see "What it changed" below.

**Keep a space it made.** Under **Manage**, **Spaces**, a space a set-up agent made reads "Made by Claude (Thomas's set-up agent)" with **Keep**. Choose **Keep** to say the space is yours; the set-up agent can no longer change it. This section was written from the code, not from using it; the plan is [plan-admin-agent](../plans/plan-admin-agent.md).

## Choose where it works

An ordinary agent works only in the spaces it is in, and it is in none until you tick one. Only the agent's own person can add it.

1. Open the agent's page (**Connections**, or **Manage**, **Agents**).
2. Under **Works in**, tick the spaces. Each saves as you tick it. You can tick only spaces you are in yourself, and a space that has turned agents off can't be ticked.

To take it out of a space, untick it. An owner or the admin can also take any agent off a space: open the space's **Configuration**, then **People**, and choose **Take off** beside it. **Let agents work here** on the same tab turns every agent off for that space; they keep their places.

## The agent's page

At the top are the agent's name, how it stands and its owner (the person it belongs to). Change the name and choose **Save name**. Under **Connection** you see how it gets in ("Has a token, made ..." or "Signed in from <app> on ..."), when it was last used and from where, and how long that lasts.

### Reconnect

**Reconnect** replaces the way the agent gets in. Use it when a token is lost, has ended or may have leaked. Only the agent's own person can reconnect it (any owner, for a set-up agent), and not while it is off.

1. Under **Connection**, choose **Reconnect**.
2. For a token, say **What are you connecting?** and how long it should work, then choose **Make new token**. The old connection stops at once. A window shows the new token once, with the same steps as before.
3. For an app that signs in, the window says how: in the app, connect again, and on the page that opens choose the agent under **Connect as**. The old connection stops when you press **Allow**.

There is no separate button to end a token. To stop an agent, turn it off or delete it (below).

### When a connection is about to end

A token, or an app's sign-in, ends on its own. Chameleon tells you before it does.

- **The bell.** Owners and the admin, and the agent's own person, get a notice when its token or sign-in ends within 7 days, and another once it has ended. Each way in is told once at each of those two points, and an agent at most once a day. Making a new token or signing in again replaces the way in, so its old notice leaves the bell. The same notices show among Home's notices.
- **The agent's page.** Under **Connection**, its own person reads "Ends in 3 days (Dec 23, 2026). Reconnect before then." After the end it reads "The token ended Dec 23, 2026." (or "The sign-in ended ...") and "<name> can't get in.", with **Reconnect** and **Delete**.
- **The lists.** An agent's row says "Token ends in N days" or "Sign-in ends in N days", and reads **Disconnected** once it has ended.

A new password or personal link for a person also ends their agents' connections.

## Let it post in Chat

An agent reads the public messages in the Chat of its spaces (while **Open and read the chat** is ticked for agents, which it is to begin with). It can write there only when an owner allows it, and that is off to begin with.

1. Open **Manage**, then the **Roles** tab.
2. In the **Agent** column, tick **Send chat messages**. It applies to every agent in the environment.
3. To stop it, untick the row. That stops posting only: agents can still read Chat and ask modules for changes.

The agent's own person must be able to send chat messages too.

Its messages show the agent's name and a small mark saying whose it is, so nobody takes them for a person's. A message is plain text, up to 1000 characters; a longer one is refused, not cut. The same limit on messages a minute that a person has applies to it. The AI Assistant also reads an agent's message with the same name, such as "Claude (Thomas's agent)".

Anything people write in Chat, guests included, can reach the assistant that reads it. Someone could write words meant to steer it. Nothing on the server stops that. What stops the harm is that it can only write through a module's own rules, or in a labelled message, within its limits, and everything it does is in its log. Add an agent only to spaces whose Chat you are happy for it to read.

## Connect Claude

A token does nothing until the assistant has it. The window that shows the token has the steps for what you chose. [Connecting Claude](userguide-connecting-claude.md) says more, how to check it works and what to ask.

## When agents gain a module

When a module that is on gains an action an agent may ask for (it is added, updated or turned on), and **Agents** is on and the module's row is ticked in the **Agent** column of the **Roles** tab, owners and the admin get one bell line: "Agents can now use new actions in <module>". It says agents can now change that module in the spaces they are in and how to stop it: untick the module in the **Agent** column on the **Roles** tab. Choose the line to open **Manage** on the **Roles** tab. You are told once for each module version. Nothing is sent while **Agents** is off, and members and guests never get it.

## Turn an agent off

On the agent's page, under **Turn off or delete**, choose **Turn off**. The agent shows **Off** and can do nothing until you choose **Turn on**. It can't be reconnected while it is off.

If an owner or the admin turns off another person's agent, only an owner or the admin can turn it on or delete it, and that person can't connect a new agent until then. In **Manage**, **Users**, their row reads "can't connect agents", with **Let them connect agents**; the agent stays off.

The quickest stops, smallest first: **Turn off** the agent, switch **Agents** off for the environment, and, for the person running the server, set `AGENT_TOKENS` back to `false`.

## Delete an agent

Under **Turn off or delete**, choose **Delete** and type the agent's name to confirm. Its connection stops. What it added keeps its name. Remove it from the app too.

## Let it add files

An agent can put a picture, a sound, a video, a PDF or a Markdown note in a space's Vault, for example a sketch or a chart beside a document it is writing. It is off for a new agent.

1. Open **Manage**, then the **Roles** tab.
2. In the **Agents** group, tick **Add files to the Vault** in the **Agent** column. It applies to every agent in the environment.
3. Check that the Vault's own **Add files** row in the **Agent** column is ticked too (it is, to begin with). The agent needs both.

What it can and can't do with it:

- It adds a file only to a space it is a member of, one file at a time. The Vault checks it as it checks yours: only the kinds the Vault takes (never SVG, a web page or a program), looked at inside the file, and the same limits on room.
- A file may be at most 25 MB, and the agent may add 20 files and 200 MB a day (the day starts again at midnight UTC). Through Claude's tool a file has to be small, about 2 MB, because the assistant writes it out itself.
- Unless the agent says otherwise, everyone in the space sees the file. It may make a file for only itself or for people it names.
- Where a picture was taken is always taken out of it.
- It shows in the Vault as added by the agent. The agent can't read or download a file, rename or remove one, change who sees it, or share it by a link.
- It can then ask Documents to put the file in a document, or the Whiteboard to put it on a board (see [Documents](userguide-documents.md) and [Whiteboard](userguide-whiteboard.md)).

You can see each file under **What it changed** and take it back with **Undo** for 7 days (see below). The Vault does not look at what a picture shows, so add an agent only to spaces whose people you trust it with. To stop it, untick the row or **Turn off** the agent.

## Let it ask to delete

An agent never deletes by itself. To let it ask:

1. Open **Manage**, then the **Roles** tab.
2. In the **Agents** group, tick **Ask to delete** (it names your environment's word for objects) in the **Agent** column. It is off to begin with.

With it on, the agent can ask a person to delete one object, for example one poll or one task, and give a short reason. Nothing is deleted until an owner, the admin or that space's moderator approves that one ask. The agent can have 10 asks waiting and make 30 a day; after you decline an ask it can't ask about that object for 7 days. An ask not answered in 7 days ends.

### Answer an ask

You are told in three places: the bell shows "N asks from agents wait for you" (and one line for each ask), a space shows an **Agents** entry beside **Configuration** with a badge, and the agent's page shows **Waiting for you**. The **Agents** entry is shown only to that space's owners, the admin and its moderators, and only while something waits or changed in the last 7 days.

1. Open the bell line, or choose **Agents** in the space.
2. Under **Waiting for you**, choose **Approve** or **Decline** on an ask.
3. **Approve** opens "Delete the <kind> "<title>"?": what it is, where it is, who asked, what goes with it, how many objects link to it and the agent's reason. Choose **Delete** to delete it, or **Decline**. Close or Escape answers nothing.

If you can't approve it (the module's own rules don't let you delete that object), the reason shows greyed where **Approve** would be, and you can still **Decline**. If the object changed after the agent asked, the ask ends with "That changed since <agent> asked. Nothing was deleted." Each ask is answered once.

### What it changed

Under **What it changed** (on the space's **Agents** view and on the agent's page) is everything an agent added, edited, deleted or commented on in the last 7 days, newest first, each with **Undo**. A file it added to the Vault is a line too ("Claude (Thomas's agent) added a file "sketch.png" in Vault"), shown only to people who may see that file. Undo puts the earlier value back, or the deleted object back with what went with it, and works only if nobody changed it since; if it can't, the reason shows in grey ("That has been changed since, so undo would lose that change."). A change can be undone by someone who could have made it themselves.

Everything an agent does in one request is one line, so a request that adds 15 blocks to a board is one line about the board ("Claude (Thomas's agent) changed the board "Plan" in Whiteboard") with one **Undo** for all of it. **Undo** is all or nothing: if any part of the request was changed since, none of it is undone. **Undo** on an added file asks "Remove this file from <Vault>?" first, because it takes the file out for good: "Everyone in the <space> loses it. It can't be put back." It works for an owner, the admin, or a moderator who may remove other people's files and may see the file; any place in a document or on a board that pointed at it then reads "File removed". An agent may remove what it added itself, in a module that allows it, as long as nobody has changed it since; that removal is in the same line and **Undo** puts it back, unless something new has been written in its place ("Something new is there now."). Removing anything else, such as a whole object or something a person wrote, still needs a person to approve it.

## What it did

At the bottom of the agent's page, **What it did** lists what the agent has done, newest first, in plain words, each with the time and the address it came from:

- "Ask for add milestone in <space>": it asked a module for a change.
- "Connected through MCP (4 messages)": Claude opened a connection; its opening messages are folded into this one line.
- "Read <module name> data in <space>" (the module as your environment names it), "Searched objects", "Listed what it can ask for", "Checked on a request": it read.
- "Read Chat in <space>": it read the Chat. "Posted in Chat in <space>": it wrote a message. "Refused post in <space>": it tried to post and the server said no (for example **Send chat messages** is not ticked for agents). The log never shows what was written or read.
- "Added a file to Vault in <space>": it added a file (its name is never shown). "Refused file in <space>": the Vault would not take it, for its kind, its size, a full space or the day's count; the status beside it says which.
- "Over its limit": it did more than it may in a minute or a day.
- "Token refused": it called with a token that no longer works (replaced, ended, or the agent is off).
- "Refused: GET /api/users/:x" and the like: a call to something an agent may not use, or with a method that route does not allow, with the status the server gave. The address is shown as a shape, never as the path the agent asked for.
- A line that says "didn't work" with a number is a call the server refused.

The list shows 100 lines; choose **Show older** for more. Lines are kept for 30 days. The log never holds what the assistant read or wrote, only what it did and where.

In Manage's module activity list, a change an agent asked for reads, for example, "Claude (Thomas's agent), carried out by Mia's page", naming the agent and the person whose page made the change.

## Limits

An agent may make 60 reads and 20 changes a minute, and 3,000 reads and 300 changes a day. A Chat post counts as a change, even when it is refused; reading a page of Chat counts as one read. Past that, the server answers "The agent has done as much as it may for now." and the log says "Over its limit". The day's count starts again at midnight (UTC). Files have their own limits (25 MB a file, 20 files and 200 MB a day). The agent's page shows what is left under **Limits**: "Files left today: 19 of 20, up to 25 MB each" and "File size left today: 190 MB of 200 MB". A refused file says "The agent has added as many files as it may today."

## Good to know

- A member can't see another person's agents, tokens or logs, and an agent's token can't reach Manage.
- A change an agent asks for is made when it asks, not when someone opens the module (an uploaded module the admin has not approved is refused, not made later). If a plan looks unchanged, check **What it did** and **What it changed**.
- What the assistant does with what it reads is up to it. Anything people write in a space can end up in front of it, so add an agent only to spaces whose content you are happy for it to read.
- Next, [Connecting Claude](userguide-connecting-claude.md).
- The routes are in the [Agents API](../api/api-agents.md); how it is built is in [Agent access architecture](../architecture/architecture-agent-access.md).
