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

## The dropdown's last rows

- **N more in <space>** appears when a space has more matches than the list shows. It opens the full search with only that space.
- **Open full search** is the last row. It opens the full search with your words.

If nothing is found the list says so, and **Open full search** is still there.

## The full search window

The window shows more than the dropdown: first any space whose name matches, then **Yours** (what belongs to no space), then a group for each space with up to five results. A line under the box says which kinds are searched inside their own words. Under a group, **N more in <space>** searches that space alone. A chip beside the box says so; press its **x**, or **Backspace** in the empty box, to search everything again. At the foot, a note says when more spaces matched than are shown: narrow your words to see them.

## On a phone

There is no box. The **Search** button (a magnifier) in the top bar opens the full search as a sheet.

## What you will not find

- Anything in a space you are not in, a module your role may not read, or a field kept from you.
- Words in a module that does not let its words be searched: those objects are found by title only.
- On very large environments a search stops after looking at 50,000 stored objects. Narrow your words, or search one space.

## Known gaps

The box is not on Profile, Manage, a module's configuration or a module popped out into its own window ([known issues](../known-issues.md)).

## Not checked

Written from the code (`server/search.js`, `public/search-dropdown.js`, `public/search-window.js`, `public/brand.js`) on `90a875cf`, read as code. Not walked through in a browser.
