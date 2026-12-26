# Search

**Audience:** anyone with an account who wants to find an object in any of their spaces: a task, a note, an event, a document.

Search finds objects by their title and by the words inside them, across every space you are in. It shows only what you may read. Guests and agents have no search.

## Searching from the header

1. Click the **Search** box in the middle of the top bar, or press **Ctrl+K** (**Cmd+K** on a Mac). The box is a real field: type in it and it keeps the focus.
2. Type at least two characters. After a moment a list drops down under the box with the best matches, at most two for each space.
3. Press **Down** and **Up** to move through the list. The first row is already chosen. Press **Enter** to open it.
4. **Esc** closes the list. A second **Esc** clears the box. Clicking outside closes it too.

Each row shows the module's icon, the title, a quiet line (what kind of object it is, its module and more) and its day, or **Done**. Choosing a row opens the object in its space, with its module open on it. Hold **Ctrl** or **Cmd** to open it in a new tab.

Every word you type must be found in the same object. Capitals and accents do not matter. A word is looked for in the title and subtitle, then in the kind's name and place, then inside the object's own words, for the modules that let their words be searched. The matched words are marked. When the only match is inside the object's own words, a second line shows a few words around it.

## Where to look: the Project filter

Where Search looks is a filter, the first one in the **Filters** menu. It is called **Project** (the environment's word for spaces) and searches **All projects** at first. Open it to choose **All projects**, **Yours** (what is in no space) or one project. A project you pick shows as the first chip under the words, with an **x**; press the **x** to search everything again. Inside a project Search already looks in that project, so the Filters button shows a 1.

## Filters

Press the **Filters** button at the end of the box (a funnel; a small number on it counts what is applied) to narrow the results.

- **Project**: where to look, as above.
- **Kind**: the kinds of object found, such as tasks or notes, each with how many there are. A **Module** list groups the kinds by module.
- **Person**: **Anyone**, or **On me** for what is assigned to you.
- **State**: **Any**, **Open** or **Done**. A state leaves out the things that cannot be done, and the menu says so.
- **Date**: **Any time**, **Today** or **This week**.

Every filter you apply shows as a small chip with an **x**, under the words, and **Clear** removes them all. The words and every filter must all match. You can use filters without typing any words: the list then shows the newest matches and says "No words typed".

Your filters, the project too, start again when you clear the box, close the full search window or open another project.

## The dropdown's last rows

- **N more in <space>** appears when a space has more matches than the list shows. It opens the full search with only that space.
- **Open full search** is the last row. It opens the full search with your words.

If nothing is found the list says so, and **Open full search** is still there.

## The full search window

The window shows more than the dropdown: first any space whose name matches, then **Yours** (what belongs to no space), then a group for each space with up to five results. A line under the box says which kinds are searched inside their own words. Under a group, **N more in <space>** searches that space alone. A chip beside the box says so; press its **x**, or **Backspace** in the empty box, to search everything again. The chip and the **Filters** button sit under the box, with the applied filters. At the foot, a note says when more spaces matched than are shown: narrow your words to see them.

## On a phone

There is no box. The **Search** button (a magnifier) in the top bar opens the full search as a sheet.

## What you will not find

- Anything in a space you are not in, a module your role may not read, or a field kept from you.
- Words in a module that does not let its words be searched: those objects are found by title only.
- On very large environments a search stops after looking at 50,000 stored objects. The foot then says "Searched 14 of 20 projects. There may be more in the other 6." See "Keep searching" below.

## Keep searching

When a search stops early, the foot of the list says how many projects it read. Press **Keep searching** to read the next ones; their results are added at the end of the list, not mixed in. A bar shows how far it has got, and **Stop** ends it where it is. When every project has been read, the foot says "Searched all 20 projects. 7 found." **Search one project** opens the Filters menu, so you can pick a Project in a single project instead.

## Where the box is

The box is on every page with the top bar: Home, a space, the Calendar, To-do and Map pages, Profile, Manage and a module's own pages and configuration. It is not on the guest page, the host console, a page opened over a call, or a module popped out into its own window, which has no top bar. **Ctrl+K** works wherever the box is.

## Not checked

Written from the code (`server/search.js`, `public/header-search.js`, `public/search-controls.js`, `public/search-query.js`, `public/search-dropdown.js`, `public/search-window.js`) on `origin/main` at pull request 2031, read as code, and from the pull requests' own accounts of what they saw in headless Chromium. Not walked through by the content-manager in a browser.
