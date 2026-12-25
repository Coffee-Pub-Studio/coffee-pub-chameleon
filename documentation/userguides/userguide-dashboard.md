# The Dashboard

**Audience:** anyone who is a member of a space (a project, a trip, a campaign: whatever your environment calls it) and wants to know where it stands.

The Dashboard is the page a space opens on when you enter it. It answers three things: where the space stands now, what changed since you were last there, and what you need to do next. It is made from what the space's modules hold, and only from what your role may read there. Chameleon writes every line from rules; no AI writes it. Guests have no Dashboard. The design is in [plan-project-dashboard](../plans/plan-project-dashboard.md); the pieces are in [Theme and design tokens](../designsystem/design-theme.md), "The Dashboard".

## Getting to it

- **Entering a space** lands you on its Dashboard unless the space opens on a workspace: an owner can choose that in Configuration under **Opens on**, and the Gaming, Mentoring and Social templates open on the Conference. The workspace you last used waits behind the Dashboard and is one press away. With **Remember the last tab I used** on, you land on your own last place, the Dashboard included. The whole order is in [Spaces](userguide-spaces.md), "What opens when you enter".
- A link or a notice that opens one object skips the Dashboard and opens the object.
- **Dashboard** is the first row in the space's workspace list in the left column. It is not a workspace: it cannot be hidden, moved or deleted. On a phone it is the first row in the menu's drawer.
- On Home, the small Dashboard link on a space's card, and **More** under its module buttons, enter the space on the Dashboard.

## The head

At the top: the space's name and one line about it (the phase it is in, whether it is on pace, who is here and whether a call is live). Under it:

- the faces of up to five other people who are here now, and who is on the call. They change by themselves as people come and go;
- **Join**, while a call is live;
- **Continue in <workspace>**, which takes you to the workspace you last used in this space. It shows only while you remember one that can still be opened.

## The first part: where it stands

Three small cards and then two larger ones.

1. **Where it stands.** The phase you are in ("phase 3 of 5"), how the work splits into open, in flight and done, how long to the next phase, and how many things were finished this week. A space with no phases says how many things are open.
2. **Since you left.** What other people did after you last left the space: a line for each module, then the number of Chat messages. It says "Your first time here." on a first visit and "Nothing changed since you left." when nothing did. Your own changes are never counted.
3. **Next.** What a module marks as waiting for someone, such as "3 ready to test" or "2 to confirm", then the next dated thing and the next phase. It says "Nothing coming up." when there is nothing.
4. **You.** What is yours to do here: the next step (**Open** takes you to it), up to three things that wait on you and "N more", and your week, seven small bars of what you finished each day. It says "Nothing needs you here." when that is true.
5. **Project.** The space's shape: the phases as a thin track, the pace against the plan (a chart, once at least three things have dates), the work split and up to four areas with how much of each is done. With no work it says "Nothing here yet. Open a module to start."

## The wider picture

Cards for everyone else's side of the space. A card with nothing to say is not drawn, except Coming up.

- **Coming up.** The next seven days: events and work due, by day, other people's and the space's own. Your own are in You.
- **Who is on what.** The open work by person, the most first, with up to two titles each. Work on nobody is under "anyone".
- **Budget** and other facts, as on Home's cards.
- **Needs attention.** Late and due-this-week work, overdue first.
- **Story.** Up to ten short lines, newest first: a phase started, a phase finished early, on time or late, and the first and latest finished things.

Others' work shows by its title, its state and who it is on. You never see its contents.

## Everything else

Three parts you can open and close (open on a wide screen, closed on a narrow one; your choice is kept while you are on the page):

- **Activity.** What was added or changed in the space, newest first, 20 at a time, with who did it and when. **Show more** brings the next 20. While you are paging, new changes show as **New changes** with **Refresh**.
- **All modules.** Every module on in the space that you may read, as a button. A count shows what needs you there, and a late mark shows late work.
- **Files.** The space's five newest files you may see.

## It stays current

The page reads again by itself when something changes in the space. It redraws in place, so your scroll, your open parts and the control you were on stay where they are. It does not read more often than every few seconds.

## What you see depends on your role

You see only modules your role in the space may read. A module you cannot read gives no row, count or button. Someone who may enter a space without being a member (a space open to anyone with an account) sees its head but no module's work.

## Not checked

This guide was written from the code (`server/space-dashboard.js`, `public/space-dashboard.js`, `public/space-dashboard-pieces.js`, `public/space.js`) on `90a875cf`, read as code. It was not walked through in a browser.
