# Search API

**Audience:** a developer changing global search (`server/search.js`, `public/header-search.js`, `public/search-query.js`, `public/search-controls.js`, `public/search-window.js`, `public/search-dropdown.js`), and a module author who wants a kind of object found by its words.

Search finds objects by their title and by the words inside them, across the spaces a signed-in person is in. It is one read, `GET /api/search`. The plan is [plan-global-search](../plans/plan-global-search.md). What a person sees is in [Search](../userguides/userguide-search.md). How the read finds objects without naming a module is in [architecture-walk](../architecture/architecture-walk.md).

Every error is `{ "error": "<sentence>" }`.

## `GET /api/search?[q=<words>][&space=<id>|&space=yours][&kind=…][&state=…][&when=…][&person=me][&after=<space id>]`

For a signed-in person's session. The answer is never cached (`Cache-Control: no-store`) and nothing is written.

| Query | Meaning |
|---|---|
| `q` | The words to find. White space is folded and the ends are trimmed. 2 to 100 characters. May be left out when a filter is set; words that are typed are still checked. |
| `space` | Optional. A space's id narrows the search to that space. `yours` narrows it to what is in no space. Left out, everything the person may read is searched. |
| `kind` | Optional filter. A kind's id as a row's `kind`. |
| `state` | Optional filter. `open` or `done`, from the summary's `done`. A kind that cannot be done is left out when a state is set. |
| `when` | Optional filter. `today` or `week`: the object's `when` (or the span from `when` to `end`) touches today, or today and the six days after, as Today's week does. `any` is no filter. Only the summary's dates are read, so a date kept from the person decides nothing. |
| `person` | Optional filter. `me`: the object is on the person (the kind's `today.people`). |
| `after` | Optional. A space id from a previous answer's `next`: reads the next block from that space (see "Keep searching"). |

A filter may be repeated or take a comma list (`kind=task,note`). Inside one filter the values are OR; between filters, and with the words, AND. With no words, the matches are the newest `when` first, the objects with none last in the order they were read.

### What is matched

Every word of `q` must be found in the same object. Case and accents are ignored. A word counts if it is in the object's:

- title or subtitle,
- kind's name, category or place's name,
- own words (a note's body), but only for a kind whose manifest names `summary.text` (see [api-modules](api-modules.md), "`refs.produces`").

What is matched is the summary the server makes after the fields kept from the person are taken out, so a word that is only in a field they may not read finds nothing and is in no snippet. A stored field a summary does not carry is never read.

Rows are ordered by how well they match, best first: the words as one phrase in the title, every word in the title, in the title and subtitle, with the kind's name, category and place, then in the object's own words. Within a match, an object not done comes before a done one, then one that is on the person (the kind's `today.people`), then the nearest day to today (an object with no day is last), then the title.

A copy and its original (a Calendar twin of a task, say) are one row: the original.

### The answer

```json
{
  "q": "menu",
  "yours": { "rows": [ { "...": "rows, as below" } ], "more": 0 },
  "groups": [
    { "space": { "id": "a1b2c3d4", "name": "Linden Bakery", "icon": "bread-slice", "tone": "#94680a" },
      "rows": [ { "...": "rows, as below" } ], "more": 3 }
  ],
  "moreGroups": 0,
  "cut": false,
  "homesTotal": 1,
  "read": 1,
  "facets": { "kinds": [ { "kind": "task", "kindName": "Task", "module": { "id": "todo", "name": "To-do", "icon": "list-check" }, "count": 4 } ], "states": { "open": 3, "done": 1 } },
  "textKinds": [ { "module": { "id": "documents", "name": "Documents", "icon": "file-lines" }, "kind": "document", "kindName": "Document" } ]
}
```

| Field | What it holds |
|---|---|
| `q` | The words as searched (trimmed, white space folded). |
| `yours` | What is in no space: the environment's objects and the person's own. Left out when nothing there matches. |
| `groups` | At most 12 spaces, each with up to 5 rows (and `yours` up to 5). The space with the best first row comes first, then the one visited last, then by name. `more` is how many matches in that space are left out. With `space`, only that one group comes back, with up to 50 rows. |
| `moreGroups` | How many more spaces match, left out past the 12. |
| `cut` | `true` when the search stopped at its limit with more still to read (see "The limit"). |
| `homesTotal` | How many spaces the person may search (one with `space`). |
| `read` | How many spaces this request read. |
| `next` | A space id: the first space not read when the search stopped at its limit. Left out when everything was read. |
| `facets` | `{ kinds: [{ kind, kindName, module, count }], states: { open, done } }`: the matches counted before `kind` and `state` are applied (the words, `when` and `person` are), so a page can show a count beside each choice. `states` counts only kinds that can be done. |
| `textKinds` | The kinds whose own words were searched, so a page can say so. Every other kind is found by its title and the summary's short fields only. |

**A row** is `{ ref, title, subtitle?, kind, kindName, module, when?, end?, allDay?, done?, open, on?, match? }`:

| Field | What it holds |
|---|---|
| `ref` | The object's pointer, as in [api-module-sdk](api-module-sdk.md), "Objects". |
| `title`, `subtitle` | As the summary has them. |
| `kind`, `kindName` | The kind and what it is called here. |
| `module` | `{ id, name, icon }` of the module as it is shown here. |
| `when`, `end`, `allDay` | A day (`YYYY-MM-DD`) or a time (ISO), when the object has one. |
| `done` | `true` or `false` where the kind has a `summary.done`; left out otherwise. |
| `open` | Whether the module can open this object itself. |
| `on` | `true` when the object is on the person. |
| `match` | `{ where: "text", snippet, at: [[start, end], ...] }`, only when no word is in the title or subtitle and one is in the object's own words. `snippet` is one line around the first match; `at` are offsets into `snippet` (JavaScript string indexes). The snippet is untrusted text: set it as text, never as markup. |

### Who sees what

The search reads only what Today reads, as the same person ([architecture-walk](../architecture/architecture-walk.md)):

- the spaces the person is in and may enter (an owner or the admin searches only the spaces they are in),
- in each, only the modules on there that the person's role may read,
- every object through the same scope and copy rules, and a field kept from the person is never read.

Nothing in the answer says how many matches the person may not read.

### The limit

One request looks at no more than 50,000 stored objects (`SCAN_MAX` in `server/today-walk.js`). The person's own objects with no space are read first, then the spaces. Past the limit the read stops, the rest are not looked at, `cut` is `true` and `next` says where to go on; the matches found so far are still answered. Nothing is an error.

### Keep searching

The spaces are read one at a time, in the order Today reads them. When the limit is reached between two spaces, `next` is the first one not read and `cut` is `true`. `after=<next>` reads the next block of up to 50,000 objects from that space, and answers only that block's rows, with its own `next`. What is in no space is read in the first block only. Rows are never ordered across blocks. A space that does not fit what is left is not read at all, except the first of a block, which is read as far as the limit allows (so a space of more than 50,000 objects is cut and the search moves on after it). Nothing new is read: the same spaces, modules and scope rules apply to every block.

### Errors

| Status | Error | When |
|---|---|---|
| 400 | `Type at least 2 characters to search for.` | `q` is shorter than 2 characters, or has no word; or it is left out and no filter is set. |
| 400 | `That is too long to search for. Use up to 100 characters.` | `q` is longer than 100 characters. |
| 400 | `That is not the id of <a space>.` | `space` is not a space's id or `yours`. |
| 400 | `That is not the id of <a space> to continue from.` | `after` is not a space the person may search (not there, not readable, or not a space id: the same answer for each). |
| 400 | `That is not the id of a kind.` | A `kind` is not a kind id. |
| 400 | `The state is open or done.` / `The when is today, week or any.` / `The person is me.` | A filter value is not one of those. |
| 401 | `sign in first` or `The access key has no search. Sign in to search.` | Signed out, or the access key. |
| 403 | `Search is for people with an account.` | A guest or an agent. |
| 404 | `There is no such <space>.` | `space` names a space the person is not in or may not enter. |

## The page

The global header's search box and Ctrl+K (Cmd+K on a Mac) use this read, on every page with the shared header except the guest page, the host console, a page over a call and a popped-out module window (`public/header-search.js`). While a person types, `public/search-dropdown.js` asks for it 250 ms after the last key and shows at most two rows a group in a small list under the box. **Open full search**, or **N more in <space>** (which sends `space`), opens the window (`public/search-window.js`) with the words. The window draws the same answer; its keys and highlight are the shared `public/pick-list.js`. Everything the server sends is set as text.

What the page sends and does with the new parts:

- **Scope.** The Project filter (the first row of the Filters menu) sets `space` (`yours`, or one project's id). Inside a project the question starts as that project.
- **Filters.** The Filters menu sets `kind` (a comma list from the Kind rows and the Module flyout), `person=me` (**On me**), `state` (**Open**, **Done**) and `when` (**Today**, **This week**), and shows the `facets` counts beside its rows. Made by, Changed and a module as a parameter are not drawn: they wait for a manifest's `summary.by` and `summary.changed`. With filters and no words the page sends no `q`, and the list says "No words typed".
- **Keep searching.** When the answer has `next`, the foot says "Searched `read` of `homesTotal` projects" and offers **Keep searching**, which sends the same question with `after=<next>` and adds each block's rows at the end of the list, without sorting across blocks, until an answer has no `next` or the person presses **Stop**. **Search one project** opens the scope menu.
- **A new question.** The scope, the filters and the run start again when the box is cleared, when the window closes and when the open project changes. See [architecture-navigation](../architecture/architecture-navigation.md), "The header's search", and [design-theme](../designsystem/design-theme.md), "The search window".

## Checked

`tools/check-search.mjs` (the read: matching, order, privacy, the filters and Keep searching on throwaway servers; the limit is lowered through `scanMax`) and `tools/check-search-window.mjs` (the window, the Project filter and the Filters menu and Keep searching, with the answer stubbed to stop early). A real walk of 50,000 objects was not run. This page was written from `server/search.js` and the pages above, read as code (content-manager, 2026-12-25); the checks were not run for it.
