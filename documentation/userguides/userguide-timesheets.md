# Timesheets

**Audience:** a member of a space who logs the hours they work, a moderator who fixes anyone's hours, and an owner who turns the module on.

Timesheets keeps the hours spent in a space: each person logs their own, one entry at a time, either by typing how long
they worked or by running a clock, with a day, a length, a note, and, if you like, the task and the phase it was spent on. It works in any space, whether it is a project, a class
or a small business. Nothing in it names money or clients. The words here are the defaults; an environment may show the
module under another name (see [Modules](userguide-modules.md)).

## Set it up (owner)

1. On the Modules tab, choose **Install** beside Timesheets under **Available with this server**, then **Approve and
   enable**.
2. Once enabled it is available in every space, but no template shows its tab yet. A space that has it hidden shows **Timesheets**
   in its tabs once someone sets the tabs up (see "Configuration" in [Spaces](userguide-spaces.md)).
3. On the Roles tab, under **Module: Timesheets**, choose who may **See hours**, **Log your own hours** and **Change
   anyone's hours**.
4. Timesheets asks to schedule and send notices, which is how the clock can ask "Still working?" while Timesheets is
   closed. Approve it to allow that. Without it the clock still works, and "Still working?" appears while Timesheets is
   open in the space.

**Who can:** members and moderators may see hours and log their own. Only moderators may change anyone's. Guests may do
none of these. Owners and the admin may do all three.

## Log time

1. Open Timesheets and press **+** in its titlebar, then choose **Log time**.
2. In **How long**, say how long you worked. See "How long can be written" below. Under the field, Timesheets says how it
   read what you typed: "Reads as 1 h 30 m."
3. Check the **Day**. It starts as today, or as the first day of the week you are looking at.
4. In **Note**, say what you did. It is optional.
5. To say what the time was spent on, choose **Pick a task** and pick a task or a plan from the list, or choose a
   **Phase**. A phase can be chosen only in a space that shows phases. Both are optional.
6. Choose **Save**.

An entry is at least 1 minute and at most 24 hours. A typed entry belongs to one day, so to log work that runs past
midnight, use the clock (below), or type it as two entries. If you save an entry on a day outside the week you are
looking at, Timesheets shows that week.

A moderator, and anyone else who may change anyone's hours, also sees **Whose hours** when logging time, to log it for
someone else. An entry's person cannot be changed afterwards.

### How long can be written

Any of these work, and a decimal comma is read too.

- `1:30`, `1h 30m`, `1h30` or `1.5h` for an hour and a half.
- `90m`, `90 min` or `1.5` for the same.
- `45m` or `45 min` for three quarters of an hour.
- A plain whole number up to 24 is hours, and a bigger one is minutes: `2` is 2 hours and `90` is 90 minutes.

Part minutes are rounded to the nearest minute. Anything it cannot read is refused with the way to write it: "Write it as
1:30, 1.5 or 90m."

## The clock

The clock records how long you worked while you work, so you do not have to remember it later.

1. Press **+** in the titlebar and choose **Start the clock**. The status line shows "Clock running since 7:19 PM, 4 h 30
   m" and keeps counting while Timesheets is open.
2. When you are done, press **+** and choose **Stop the clock**.
3. The form opens with the day you started, how long the clock ran, and the line "Clocked from Sat, Dec 19, 7:19 PM to
   Sat, Dec 19, 11:49 PM." Add a note, a task or a phase if you like, and choose **Save**.

The saved entry is an ordinary entry. You change it, delete it and see it in the views like any other, and its hours are
the length of the time it ran. The form keeps the "Clocked from" line, which records when you worked and is not what is
added up. If you change the length, the line stays as it was.

**Work that runs past midnight.** Midnight is not a boundary. A clock started at 10 PM and stopped at 2 AM is one entry of
4 hours, on the day it started. The hours are what count.

**One clock at a time.** You have one clock, in every space. If you start a second one, Timesheets asks first: **Keep it
running**, or **Throw it away and start here**. The clock runs in the space where you started it, and you stop it there,
so to keep its time, open that space and stop it. Throwing it away loses what it had run.

**Cancel keeps it running.** If you choose **Stop the clock** and then close the form, the clock keeps running. It is
removed only when you save the entry. A clock stopped within half a minute of starting logs nothing, and Timesheets says so.

**Longer than 24 hours.** An entry holds at most 24 hours. If a clock ran longer, the form opens with 24 hours and says
"The clock ran past 24 hours, which is the most one entry can hold. Trim it to what you worked." Change the length, then
save.

### Still working?

A clock left running asks "Still working?" after a set time, and again the same time after each answer. Choose **Still
working** to keep it going, or **Stop the clock** to open the form as above, where the clock keeps running until you save.
The question shows while Timesheets is open in the space where the clock runs. If it is closed, a notice is sent instead,
provided the owner approved it (see "Set it up").

You choose how long to wait on your profile page, under Module settings, then **Timesheets**, then **Ask "Still working?"
after**: 30 minutes, 1, 2, 3 or 4 hours. It starts at 2 hours. It is your own choice and does not change anyone else's.

## Change or delete an entry

1. Open an entry by pressing it in any view.
2. Change what you like and choose **Save**, or choose **Delete**, then **Really delete?** to confirm.

You may change and delete your own entries. Someone with **Change anyone's hours** may change and delete anyone's. Anyone
else who opens another person's entry sees it read-only: "You can look at someone else's time entry but not change it."

If someone else saved the entry while you had it open, Timesheets says so, and **Save** again keeps your changes. Closing
a form you have changed asks "Discard your changes?"

## The views

Choose a view with the switch at the top of the module.

- **Week.** Your own entries for one week, from Monday to Sunday, with the week's total, grouped by day with each day's
  total. Today is always shown. Use **Week before**, **This week** and **Week after** to move around.
- **Everyone.** A table of people against days for the week, with each person's total and a row of totals at the bottom.
  It uses the same week buttons. In a narrow window it scrolls sideways and the names stay.
- **By task or phase.** Every entry, grouped by the task it points at, else by its phase, else under **No task or
  phase**, each group with its total. Choose **Everyone** or **Only mine** to say whose hours to count.

Totals are written as hours and minutes, such as "12 h 30 m". The status line under the module says what you have logged:
"3 h 30 m today · 12 h this week".

Members see everyone's hours in Timesheets. They do not see rates or amounts: Timesheets has none.

## Tasks and phases

An entry that points at a task keeps a pointer, not a copy. If the task is renamed, the entry shows the new name. If you
may not see the task, the entry says "A task you can't see". If the phase is later removed from the space, the entry
keeps it, shown as "Booking (removed)", or "A phase that is gone" when its name is no longer known. With phases hidden
no phase name shows; the entry keeps it.

An entry with a note shows its note as its title, and the task's name beside it. An entry with no note shows the task's
name, else the length.

## Billable

When another module in the space reads billable time, for example one that makes invoices, a **Billable** switch appears
on each entry, and billable entries are marked **Billable**. An entry that is on an invoice is marked **Invoiced**, and
the form says "This time entry is on an invoice. The invoice keeps the hours it was sent with." An entry on an invoice you
may not see says "On an invoice you can't see". With no such module on in the space, the switch and the marks do not show.

## Agents

An agent, such as Claude, may log hours and change the entries it logged. The entry is in the agent's own name, not in the
name of the person who asked it. An agent gives either a number of minutes or a number of hours, never both, and the same
limits apply: at least 1 minute and at most 24 hours. An agent has no clock. It deletes an entry it made only if the owner has let it delete in
Timesheets; otherwise it asks, and a person approves. See [Agents](userguide-agents.md).
